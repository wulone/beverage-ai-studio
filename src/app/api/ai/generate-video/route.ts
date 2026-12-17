import { NextRequest, NextResponse } from "next/server";
import type {
  GenerateVideosConfig,
  GenerateVideosOperation,
} from "@google/genai";
import { z } from "zod";
import type { GenerateVideoResponse, VideoAspectRatio } from "@/types/studio";
import {
  GeminiApiError,
  containsNonAscii,
  errorToApiResponse,
  extractJson,
  extractTextFromResponse,
  fileToInlineData,
  getGeminiApiKey,
  getGeminiClient,
  getTextModelCandidates,
  getVideoModelCandidates,
  withModelFallback,
  withRetry,
} from "@/lib/ai/gemini-client";
import { cropMasterToVideoFirstFramePng } from "@/lib/ai/image-utils";
import {
  buildEnglishNormalizationPrompt,
  buildVideoPrompt,
} from "@/lib/ai/prompts";

export const runtime = "nodejs";
export const maxDuration = 300;

const AspectRatioSchema = z.enum(["16:9", "9:16"]);

const POLL_INTERVAL_MS = 5_000;
const MAX_POLL_DURATION_MS = 240_000;
const TARGET_DURATION_SECONDS = 5;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isUnsupportedFieldError(err: unknown, keywords: string[]): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const lower = msg.toLowerCase();
  return (
    (lower.includes("invalid") ||
      lower.includes("unsupported") ||
      lower.includes("unknown") ||
      lower.includes("not allowed") ||
      lower.includes("400")) &&
    keywords.some((kw) => lower.includes(kw))
  );
}

async function downloadVideoUriToBase64(
  uri: string,
  apiKey: string
): Promise<{ videoBase64: string; mimeType: string }> {
  return withRetry(
    async () => {
      let res = await fetch(uri, {
        headers: {
          "x-goog-api-key": apiKey,
        },
        redirect: "follow",
      });

      // Some signed/download URIs expect `key` as a query parameter instead of header.
      if (res.status === 401 || res.status === 403) {
        const separator = uri.includes("?") ? "&" : "?";
        res = await fetch(`${uri}${separator}key=${encodeURIComponent(apiKey)}`, {
          redirect: "follow",
        });
      }

      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        throw new GeminiApiError({
          message: `Failed to download generated video (HTTP ${res.status}).`,
          status: res.status === 429 ? 429 : 503,
          retryable: res.status >= 500 || res.status === 429,
          code: "VIDEO_DOWNLOAD_FAILED",
          details: errBody.slice(0, 300) || undefined,
        });
      }

      const arrayBuffer = await res.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      if (buffer.length === 0) {
        throw new GeminiApiError({
          message: "Downloaded video file was empty.",
          status: 500,
          retryable: true,
          code: "EMPTY_VIDEO_FILE",
        });
      }

      const contentType = res.headers.get("content-type")?.split(";")[0]?.trim();
      return {
        videoBase64: buffer.toString("base64"),
        mimeType:
          contentType && contentType.startsWith("video/")
            ? contentType
            : "video/mp4",
      };
    },
    { operationName: "download-generated-video" }
  );
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();

    const masterEntry = formData.get("masterImage");
    if (!(masterEntry instanceof File)) {
      throw new GeminiApiError({
        message: 'Missing required "masterImage" file in multipart/form-data.',
        status: 400,
        retryable: false,
        code: "MISSING_MASTER_IMAGE",
      });
    }

    const rawAspectRatio = String(formData.get("aspectRatio") ?? "16:9").trim();
    const parsedAspect = AspectRatioSchema.safeParse(rawAspectRatio);
    if (!parsedAspect.success) {
      throw new GeminiApiError({
        message: 'Invalid "aspectRatio". Expected "16:9" or "9:16".',
        status: 400,
        retryable: false,
        code: "INVALID_ASPECT_RATIO",
      });
    }
    const aspectRatio: VideoAspectRatio = parsedAspect.data;

    const drinkName = String(formData.get("drinkName") ?? "").trim();
    const atmosphereEn = String(formData.get("atmosphereEn") ?? "").trim();

    const apiKey = getGeminiApiKey();
    const ai = getGeminiClient();

    // Ensure strictly English drink name for Veo video generation prompt.
    let drinkNameEn = drinkName;
    if (drinkName && containsNonAscii(drinkName)) {
      const { result: normResponse } = await withModelFallback(
        getTextModelCandidates(),
        (model) =>
          ai.models.generateContent({
            model,
            contents: buildEnglishNormalizationPrompt({ drinkName }),
            config: {
              responseMimeType: "application/json",
              temperature: 0.2,
            },
          }),
        { operationName: "normalize-video-english" }
      );

      const parsed = z
        .object({ drinkNameEn: z.string().default("") })
        .parse(extractJson<unknown>(extractTextFromResponse(normResponse)));
      drinkNameEn = parsed.drinkNameEn.trim() || drinkNameEn;
    }

    // Center-crop the 4K master graphic into exact 1920x1080 (16:9) or 1080x1920 (9:16) PNG.
    const { buffer: masterBuffer } = await fileToInlineData(
      masterEntry,
      "masterImage"
    );
    const firstFrame = await cropMasterToVideoFirstFramePng(
      masterBuffer,
      aspectRatio
    );
    const frameBase64 = firstFrame.buffer.toString("base64");

    const promptEn = buildVideoPrompt({
      drinkNameEn,
      atmosphereEn,
      aspectRatio,
    });

    const startVideoOperationWithConfigFallback = async (
      videoModel: string
    ): Promise<GenerateVideosOperation> => {
      const invoke = (config: GenerateVideosConfig) =>
        ai.models.generateVideos({
          model: videoModel,
          prompt: promptEn,
          image: {
            imageBytes: frameBase64,
            mimeType: firstFrame.mimeType,
          },
          config,
        });

      // Attempt with 1080p resolution first; fall back cleanly if the model rejects `resolution` or `durationSeconds`.
      try {
        return await invoke({
          aspectRatio,
          durationSeconds: TARGET_DURATION_SECONDS,
          resolution: "1080p",
        });
      } catch (err) {
        if (isUnsupportedFieldError(err, ["resolution"])) {
          try {
            return await invoke({
              aspectRatio,
              durationSeconds: TARGET_DURATION_SECONDS,
            });
          } catch (durationErr) {
            if (isUnsupportedFieldError(durationErr, ["duration"])) {
              return await invoke({ aspectRatio });
            }
            throw durationErr;
          }
        }
        if (isUnsupportedFieldError(err, ["duration"])) {
          return await invoke({ aspectRatio });
        }
        throw err;
      }
    };

    const { result: initialOperation } = await withModelFallback(
      getVideoModelCandidates(),
      (videoModel) => startVideoOperationWithConfigFallback(videoModel),
      { operationName: "start-generate-videos" }
    );
    let operation: GenerateVideosOperation = initialOperation;

    // Poll long-running Veo operation every 5 seconds until completion (max ~240s).
    const startedAt = Date.now();
    while (!operation.done) {
      if (Date.now() - startedAt >= MAX_POLL_DURATION_MS) {
        throw new GeminiApiError({
          message:
            "Video generation timed out after 4 minutes. Please try again.",
          status: 503,
          retryable: true,
          code: "VIDEO_GENERATION_TIMEOUT",
        });
      }

      await sleep(POLL_INTERVAL_MS);

      const currentOperation = operation;
      operation = await withRetry(
        () => ai.operations.getVideosOperation({ operation: currentOperation }),
        { operationName: "poll-generate-videos" }
      );
    }

    if (operation.error) {
      const errMessage =
        typeof operation.error.message === "string"
          ? operation.error.message
          : JSON.stringify(operation.error);
      throw new GeminiApiError({
        message: `Veo video generation failed: ${errMessage}`,
        status: 500,
        retryable: true,
        code: "VIDEO_OPERATION_ERROR",
        details: JSON.stringify(operation.error),
      });
    }

    const generatedVideo = operation.response?.generatedVideos?.[0];
    if (!generatedVideo?.video) {
      const filteredReasons =
        operation.response?.raiMediaFilteredReasons?.join("; ");
      throw new GeminiApiError({
        message: filteredReasons
          ? `Video generation was filtered by safety policies: ${filteredReasons}`
          : "Veo completed without returning a video output.",
        status: 500,
        retryable: !filteredReasons,
        code: "NO_VIDEO_GENERATED",
        details: filteredReasons,
      });
    }

    let videoBase64: string;
    let mimeType = generatedVideo.video.mimeType || "video/mp4";

    if (generatedVideo.video.videoBytes) {
      videoBase64 = generatedVideo.video.videoBytes;
    } else if (generatedVideo.video.uri) {
      const downloaded = await downloadVideoUriToBase64(
        generatedVideo.video.uri,
        apiKey
      );
      videoBase64 = downloaded.videoBase64;
      if (!generatedVideo.video.mimeType) {
        mimeType = downloaded.mimeType;
      }
    } else {
      throw new GeminiApiError({
        message: "Generated video response contained neither bytes nor URI.",
        status: 500,
        retryable: true,
        code: "MISSING_VIDEO_DATA",
      });
    }

    const payload: GenerateVideoResponse = {
      videoBase64,
      mimeType,
      promptEn,
      aspectRatio,
      durationSeconds: TARGET_DURATION_SECONDS,
    };

    return NextResponse.json<GenerateVideoResponse>(payload, { status: 200 });
  } catch (err) {
    return errorToApiResponse(err);
  }
}
