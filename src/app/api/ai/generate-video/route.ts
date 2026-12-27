import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type {
  GenerateVideoResponse,
  VideoAspectRatio,
  VideoCameraChoreography,
  VideoMotionPreset,
  VideoSpriteTheme,
} from "@/types/studio";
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
  resolveApiModeFromRequest,
  withModelFallback,
  withRetry,
} from "@/lib/ai/gemini-client";
import { cropMasterToVideoFirstFramePng } from "@/lib/ai/image-utils";
import {
  buildEnglishNormalizationPrompt,
  buildVideoMotionTranslationPrompt,
  buildVideoPrompt,
  parseProductCategory,
} from "@/lib/ai/prompts";
import {
  getMotionPresetProfile,
  renderCinematicMotionMp4,
} from "@/lib/media/ffmpeg-video";

export const runtime = "nodejs";
export const maxDuration = 300;

const GEMINI_API_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
const AspectRatioSchema = z.enum(["16:9", "9:16"]);
const MotionPresetSchema = z.enum([
  "golden-sunbeam-fizz",
  "dynamic-hero-sparkle",
  "crisp-mist-glow",
]);
const CameraStyleSchema = z.enum([
  "bottom-up-reveal",
  "diagonal-arc-drift",
  "hero-push-pulse",
  "top-down-glide",
  "sweeping-slider",
]);
const SpriteThemeSchema = z.enum([
  "rose-petals",
  "citrus-zest",
  "tea-leaves",
  "ice-crystals",
  "water-droplets",
  "golden-bokeh",
  "sparkle-stars",
  "berry-mist",
]);

const POLL_INTERVAL_MS = 5_000;
const MAX_POLL_DURATION_MS = 240_000;
const TARGET_DURATION_SECONDS = 5;

interface RestVideoRef {
  uri?: string;
  mimeType?: string;
  bytesBase64Encoded?: string;
  videoBytes?: string;
}

interface PredictLongRunningOperation {
  name?: string;
  done?: boolean;
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
  response?: {
    generateVideoResponse?: {
      generatedSamples?: Array<{ video?: RestVideoRef }>;
      raiMediaFilteredReasons?: string[];
    };
    generatedVideos?: Array<{ video?: RestVideoRef }>;
    videos?: Array<RestVideoRef>;
    raiMediaFilteredReasons?: string[];
  };
}

interface VeoRestParameters {
  aspectRatio: VideoAspectRatio;
  durationSeconds?: number;
  resolution?: "1080p" | "720p";
}

interface GoogleModelListEntry {
  name?: string;
  supportedGenerationMethods?: string[];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Queries the user's Google AI Studio account via `GET /v1beta/models` to see
 * whether any `veo` video generation model is actually enabled on `GEMINI_API_KEY`.
 * Returns:
 * - `availableModels`: prioritized list of enabled Veo model IDs (empty if none enabled)
 * - `checked`: true if the models directory responded cleanly
 * - `reason`: human-readable explanation if Veo models are unavailable
 */
async function discoverAvailableVeoModels(apiKey: string): Promise<{
  availableModels: string[];
  checked: boolean;
  reason?: string;
}> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(`${GEMINI_API_BASE_URL}/models?pageSize=200`, {
      method: "GET",
      headers: {
        "x-goog-api-key": apiKey,
      },
      cache: "no-store",
      signal: controller.signal,
    });

    if (res.status === 401 || res.status === 403 || res.status === 404) {
      return {
        availableModels: [],
        checked: true,
        reason: `Google AI Studio returned HTTP ${res.status} while checking Veo model availability.`,
      };
    }

    if (!res.ok) {
      return {
        availableModels: getVideoModelCandidates(),
        checked: false,
      };
    }

    const data = (await res.json()) as { models?: GoogleModelListEntry[] };
    const entries = Array.isArray(data.models) ? data.models : [];

    const enabledVeoNames = new Set<string>();
    for (const entry of entries) {
      const rawName = entry.name?.replace(/^models\//, "").trim() ?? "";
      if (!rawName || !rawName.toLowerCase().includes("veo")) continue;
      const methods = entry.supportedGenerationMethods ?? [];
      if (
        methods.length === 0 ||
        methods.some((m) => m.toLowerCase().includes("predictlongrunning"))
      ) {
        enabledVeoNames.add(rawName);
      }
    }

    if (enabledVeoNames.size === 0) {
      return {
        availableModels: [],
        checked: true,
        reason:
          "No Veo video models are currently enabled on this Google AI Studio GEMINI_API_KEY.",
      };
    }

    // Preserve preferred candidate ordering first, then append any extra enabled Veo models.
    const preferred = getVideoModelCandidates().filter((m) =>
      enabledVeoNames.has(m)
    );
    const extras = [...enabledVeoNames].filter((m) => !preferred.includes(m));
    return {
      availableModels: [...preferred, ...extras],
      checked: true,
    };
  } catch {
    // If model discovery fails transiently, still allow trying configured candidates
    return {
      availableModels: getVideoModelCandidates(),
      checked: false,
    };
  } finally {
    clearTimeout(timeout);
  }
}

function shouldFallbackToFfmpeg(err: unknown): boolean {
  if (err instanceof GeminiApiError) {
    if (
      err.status === 404 ||
      err.status === 403 ||
      err.status === 401 ||
      err.code === "NOT_FOUND" ||
      err.code === "AUTH_ERROR" ||
      err.code === "PERMISSION_DENIED" ||
      err.code === "MODEL_NOT_FOUND" ||
      err.code === "MISSING_API_KEY"
    ) {
      return true;
    }
    const lower = `${err.message} ${err.details ?? ""}`.toLowerCase();
    if (
      lower.includes("not found") ||
      lower.includes("404") ||
      lower.includes("403") ||
      lower.includes("permission") ||
      lower.includes("not supported for predictlongrunning") ||
      lower.includes("veo") ||
      lower.includes("billing") ||
      lower.includes("quota") ||
      lower.includes("not enabled") ||
      lower.includes("unauthenticated")
    ) {
      return true;
    }
  }
  const msg = (err instanceof Error ? err.message : String(err ?? "")).toLowerCase();
  return (
    msg.includes("404") ||
    msg.includes("403") ||
    msg.includes("not found") ||
    msg.includes("permission") ||
    msg.includes("predictlongrunning")
  );
}

async function parseGoogleRestError(
  res: Response,
  fallbackMessage: string
): Promise<GeminiApiError> {
  const rawText = await res.text().catch(() => "");
  let detailMessage = rawText.slice(0, 600);
  let errorCode = `HTTP_${res.status}`;

  try {
    const parsed = JSON.parse(rawText) as {
      error?: { message?: string; status?: string; code?: number };
    };
    if (parsed.error?.message) {
      detailMessage = parsed.error.message;
    }
    if (parsed.error?.status) {
      errorCode = parsed.error.status;
    }
  } catch {
    // Non-JSON error body
  }

  const retryable =
    res.status === 429 ||
    res.status === 502 ||
    res.status === 503 ||
    res.status === 504;

  if (res.status === 401 || res.status === 403) {
    return new GeminiApiError({
      message:
        "Google AI Studio rejected GEMINI_API_KEY for video generation (403/401).",
      status: res.status,
      retryable: false,
      code: "AUTH_ERROR",
      details: detailMessage || undefined,
    });
  }

  if (res.status === 404) {
    return new GeminiApiError({
      message: `Video model endpoint not found (404): ${detailMessage || fallbackMessage}`,
      status: 404,
      retryable: false,
      code: "NOT_FOUND",
      details: detailMessage || undefined,
    });
  }

  if (res.status === 429) {
    return new GeminiApiError({
      message:
        "Google AI Studio video rate limit or quota reached. Please wait a moment and retry.",
      status: 429,
      retryable: true,
      code: "RATE_LIMITED",
      details: detailMessage || undefined,
    });
  }

  return new GeminiApiError({
    message: detailMessage || fallbackMessage,
    status: res.status >= 400 && res.status < 600 ? res.status : 500,
    retryable,
    code: errorCode,
    details: detailMessage || undefined,
  });
}

function isUnsupportedParameterError(err: unknown): boolean {
  if (err instanceof GeminiApiError && err.status !== 400) {
    return false;
  }
  const msg = (
    err instanceof GeminiApiError
      ? `${err.message} ${err.details ?? ""}`
      : err instanceof Error
        ? err.message
        : String(err ?? "")
  ).toLowerCase();
  return (
    msg.includes("duration") ||
    msg.includes("resolution") ||
    msg.includes("unknown name") ||
    msg.includes("invalid_argument") ||
    msg.includes("not supported") ||
    msg.includes("unsupported")
  );
}

/**
 * Calls the official Google AI Studio Gemini Developer API REST endpoint:
 * POST https://generativelanguage.googleapis.com/v1beta/models/{model}:predictLongRunning
 * authenticating with `x-goog-api-key: GEMINI_API_KEY`.
 */
async function startVeoRestOperation(params: {
  apiKey: string;
  model: string;
  promptEn: string;
  frameBase64: string;
  frameMimeType: string;
  parameters: VeoRestParameters;
}): Promise<PredictLongRunningOperation> {
  const url = `${GEMINI_API_BASE_URL}/models/${encodeURIComponent(params.model)}:predictLongRunning`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": params.apiKey,
    },
    body: JSON.stringify({
      instances: [
        {
          prompt: params.promptEn,
          image: {
            bytesBase64Encoded: params.frameBase64,
            mimeType: params.frameMimeType,
          },
        },
      ],
      parameters: params.parameters,
    }),
  });

  if (!res.ok) {
    throw await parseGoogleRestError(
      res,
      `Failed to start Veo operation on ${params.model} (HTTP ${res.status}).`
    );
  }

  const data = (await res.json()) as PredictLongRunningOperation;
  if (!data.name) {
    throw new GeminiApiError({
      message:
        "Google AI Studio returned a video operation without an operation name.",
      status: 500,
      retryable: true,
      code: "MISSING_OPERATION_NAME",
      details: JSON.stringify(data).slice(0, 400),
    });
  }
  return data;
}

/**
 * Polls a Google AI Studio long-running operation via:
 * GET https://generativelanguage.googleapis.com/v1beta/{operationName}
 */
async function pollVeoRestOperation(
  operationName: string,
  apiKey: string
): Promise<PredictLongRunningOperation> {
  const normalizedPath = operationName.replace(/^\/+/, "");
  const url = `${GEMINI_API_BASE_URL}/${normalizedPath}`;
  const res = await fetch(url, {
    method: "GET",
    headers: {
      "x-goog-api-key": apiKey,
    },
    cache: "no-store",
  });

  if (!res.ok) {
    throw await parseGoogleRestError(
      res,
      `Failed to poll Veo video operation (HTTP ${res.status}).`
    );
  }

  return (await res.json()) as PredictLongRunningOperation;
}

function extractVideoRef(
  operation: PredictLongRunningOperation
): { video?: RestVideoRef; filteredReasons?: string[] } {
  const resp = operation.response;
  const video =
    resp?.generateVideoResponse?.generatedSamples?.[0]?.video ??
    resp?.generatedVideos?.[0]?.video ??
    resp?.videos?.[0];

  const filteredReasons =
    resp?.generateVideoResponse?.raiMediaFilteredReasons ??
    resp?.raiMediaFilteredReasons;

  return { video, filteredReasons };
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

      // Fallback to `key` query param if a redirected download URL rejects header auth.
      if (res.status === 401 || res.status === 403) {
        const separator = uri.includes("?") ? "&" : "?";
        res = await fetch(
          `${uri}${separator}key=${encodeURIComponent(apiKey)}`,
          {
            redirect: "follow",
          }
        );
      }

      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        throw new GeminiApiError({
          message: `Failed to download generated MP4 video (HTTP ${res.status}).`,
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
          message: "Downloaded MP4 video file was empty.",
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

async function tryGenerateWithVeo(params: {
  apiKey: string;
  models: string[];
  promptEn: string;
  frameBase64: string;
  frameMimeType: string;
  aspectRatio: VideoAspectRatio;
}): Promise<{
  videoBase64: string;
  mimeType: string;
  durationSeconds: number;
  modelUsed: string;
}> {
  const { apiKey, models, promptEn, frameBase64, frameMimeType, aspectRatio } =
    params;

  const parameterTiers: VeoRestParameters[] = [
    {
      aspectRatio,
      durationSeconds: TARGET_DURATION_SECONDS,
      resolution: "1080p",
    },
    { aspectRatio, durationSeconds: 8, resolution: "1080p" },
    { aspectRatio, durationSeconds: TARGET_DURATION_SECONDS },
    { aspectRatio },
  ];

  let resolvedDuration = TARGET_DURATION_SECONDS;

  const startWithParameterFallback = async (
    videoModel: string
  ): Promise<PredictLongRunningOperation> => {
    let lastParamError: unknown;
    for (const parameters of parameterTiers) {
      try {
        const op = await startVeoRestOperation({
          apiKey,
          model: videoModel,
          promptEn,
          frameBase64,
          frameMimeType,
          parameters,
        });
        resolvedDuration =
          parameters.durationSeconds ?? TARGET_DURATION_SECONDS;
        return op;
      } catch (err) {
        lastParamError = err;
        if (isUnsupportedParameterError(err)) {
          continue;
        }
        throw err;
      }
    }
    throw lastParamError;
  };

  const { result: initialOperation, modelUsed } = await withModelFallback(
    models,
    (videoModel) => startWithParameterFallback(videoModel),
    { operationName: "start-veo-rest-predictLongRunning" }
  );

  let operation = initialOperation;
  const operationName = operation.name as string;

  // Poll long-running operation every 5s via Gemini Developer REST API until done === true.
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

    operation = await withRetry(
      () => pollVeoRestOperation(operationName, apiKey),
      { operationName: "poll-veo-rest-operation" }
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
      code: operation.error.status || "VIDEO_OPERATION_ERROR",
      details: JSON.stringify(operation.error),
    });
  }

  const { video: generatedVideo, filteredReasons } =
    extractVideoRef(operation);

  if (!generatedVideo) {
    const reasonText = filteredReasons?.join("; ");
    throw new GeminiApiError({
      message: reasonText
        ? `Video generation was filtered by safety policies: ${reasonText}`
        : "Veo completed without returning a video output.",
      status: 500,
      retryable: !reasonText,
      code: "NO_VIDEO_GENERATED",
      details: reasonText,
    });
  }

  let videoBase64: string;
  let mimeType = generatedVideo.mimeType || "video/mp4";

  const inlineBytes =
    generatedVideo.bytesBase64Encoded || generatedVideo.videoBytes;
  if (inlineBytes) {
    videoBase64 = inlineBytes;
  } else if (generatedVideo.uri) {
    const downloaded = await downloadVideoUriToBase64(
      generatedVideo.uri,
      apiKey
    );
    videoBase64 = downloaded.videoBase64;
    if (!generatedVideo.mimeType) {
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

  return {
    videoBase64,
    mimeType,
    durationSeconds: resolvedDuration,
    modelUsed,
  };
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

    const rawMotionPreset = String(
      formData.get("motionPreset") ?? "golden-sunbeam-fizz"
    ).trim();
    const parsedPreset = MotionPresetSchema.safeParse(rawMotionPreset);
    const motionPreset: VideoMotionPreset = parsedPreset.success
      ? parsedPreset.data
      : "golden-sunbeam-fizz";

    const drinkName = String(formData.get("drinkName") ?? "").trim();
    const ingredients = String(formData.get("ingredients") ?? "").trim();
    const atmosphereEn = String(formData.get("atmosphereEn") ?? "").trim();
    const productCategory = parseProductCategory(
      String(formData.get("productCategory") ?? "auto")
    );
    const motionDirectionInput = String(
      formData.get("motionDirectionInput") ?? ""
    ).trim();
    const motionDirectionEnProvided = String(
      formData.get("motionDirectionEn") ?? ""
    ).trim();
    const includeAdCopyOverlay =
      String(formData.get("includeAdCopyOverlay") ?? "false").trim() === "true";
    const adCopyEn = String(formData.get("adCopyEn") ?? "").trim();

    const rawSeed = Number(formData.get("seed") ?? "");
    const seed =
      Number.isFinite(rawSeed) && rawSeed > 0 ? Math.floor(rawSeed) : undefined;

    const rawPreferredCamera = String(
      formData.get("preferredCameraStyle") ?? ""
    ).trim();
    const parsedCamera = CameraStyleSchema.safeParse(rawPreferredCamera);
    const preferredCameraStyle: VideoCameraChoreography | undefined =
      parsedCamera.success ? parsedCamera.data : undefined;

    const rawPreferredSprites = String(
      formData.get("preferredSpriteThemes") ?? ""
    ).trim();
    const preferredSpriteThemes: VideoSpriteTheme[] = rawPreferredSprites
      ? rawPreferredSprites
          .split(",")
          .map((s) => s.trim())
          .map((s) => SpriteThemeSchema.safeParse(s))
          .filter((r): r is { success: true; data: VideoSpriteTheme } => r.success)
          .map((r) => r.data)
      : [];

    const apiMode = resolveApiModeFromRequest(req, formData.get("apiMode"));
    let apiKey: string | null = null;
    try {
      apiKey = getGeminiApiKey(apiMode);
    } catch {
      apiKey = null;
    }

    // Ensure strictly English product name for Veo video prompt & kinetic ad copy when possible.
    let drinkNameEn = drinkName || "Signature Craft Product";
    if (apiKey && drinkName && containsNonAscii(drinkName)) {
      try {
        const ai = getGeminiClient(apiMode);
        const { result: normResponse } = await withModelFallback(
          getTextModelCandidates(apiMode),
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
      } catch {
        // Non-blocking: proceed even if normalization fails
      }
    }

    // Resolve English custom motion direction: prefer explicit English script from
    // AI Auto-Director, or auto-translate user's Chinese custom prompt to English.
    let resolvedMotionDirectionEn = motionDirectionEnProvided;
    let translatedMotionEn: string | undefined;

    if (motionDirectionInput) {
      if (containsNonAscii(motionDirectionInput)) {
        if (apiKey) {
          try {
            const ai = getGeminiClient(apiMode);
            const { result: transResponse } = await withModelFallback(
              getTextModelCandidates(apiMode),
              (model) =>
                ai.models.generateContent({
                  model,
                  contents:
                    buildVideoMotionTranslationPrompt(motionDirectionInput),
                  config: {
                    responseMimeType: "application/json",
                    temperature: 0.2,
                  },
                }),
              { operationName: "translate-video-motion" }
            );
            const parsed = z
              .object({ translatedMotionEn: z.string().default("") })
              .parse(
                extractJson<unknown>(extractTextFromResponse(transResponse))
              );
            if (parsed.translatedMotionEn.trim()) {
              translatedMotionEn = parsed.translatedMotionEn.trim();
              resolvedMotionDirectionEn = translatedMotionEn;
            }
          } catch {
            // Fall back to combining original text for theme keyword extraction
          }
        }
      } else {
        resolvedMotionDirectionEn = motionDirectionInput;
        translatedMotionEn = motionDirectionInput;
      }
    }

    const { buffer: masterBuffer } = await fileToInlineData(
      masterEntry,
      "masterImage"
    );

    const promptEn = buildVideoPrompt({
      drinkNameEn,
      atmosphereEn,
      aspectRatio,
      motionPreset,
      customMotionDirectionEn: resolvedMotionDirectionEn || undefined,
      productCategory,
    });

    // 1. In Paid mode, try Google AI Studio Veo first if GEMINI_API_KEY_PAID has Veo enabled.
    //    In Free mode, Veo is paid-only so we route straight to FFmpeg Commercial Motion Studio.
    let fallbackReason: string | undefined;

    if (apiMode === "free") {
      fallbackReason =
        "Free Testing Mode active — Veo is paid-only, rendered smoothly via built-in FFmpeg Commercial Motion Studio.";
    } else if (!apiKey) {
      fallbackReason =
        "GEMINI_API_KEY_PAID is not configured; rendered with FFmpeg Commercial Motion Studio.";
    } else {
      const discovery = await discoverAvailableVeoModels(apiKey);
      if (discovery.availableModels.length === 0) {
        fallbackReason =
          discovery.reason ||
          "Veo video models are not enabled on GEMINI_API_KEY_PAID.";
      } else {
        try {
          const firstFrame = await cropMasterToVideoFirstFramePng(
            masterBuffer,
            aspectRatio
          );
          const veoResult = await tryGenerateWithVeo({
            apiKey,
            models: discovery.availableModels,
            promptEn,
            frameBase64: firstFrame.buffer.toString("base64"),
            frameMimeType: firstFrame.mimeType,
            aspectRatio,
          });

          const payload: GenerateVideoResponse = {
            videoBase64: veoResult.videoBase64,
            mimeType: veoResult.mimeType,
            promptEn,
            aspectRatio,
            durationSeconds: veoResult.durationSeconds,
            engine: "veo",
            engineLabel: `Google Flow / Veo (${veoResult.modelUsed})`,
            motionPreset,
            includeAdCopyOverlay,
            translatedMotionEn,
          };

          return NextResponse.json<GenerateVideoResponse>(payload, {
            status: 200,
            headers: { "Cache-Control": "no-store" },
          });
        } catch (veoErr) {
          if (!shouldFallbackToFfmpeg(veoErr)) {
            throw veoErr;
          }
          fallbackReason =
            veoErr instanceof Error
              ? veoErr.message
              : "Veo predictLongRunning unavailable on this API key.";
        }
      }
    }

    // 2. Seamless Automatic Fallback: 5-Layer AI-Directed FFmpeg Commercial Motion Studio
    const presetMeta = getMotionPresetProfile(motionPreset);
    console.info(
      `[generate-video] Rendering 5-layer FFmpeg Commercial Motion (${aspectRatio}, preset=${motionPreset}, seed=${seed ?? "random"}): ${fallbackReason}`
    );

    // Combine translated English + raw input for keyword/theme detection (handles both zh-TW & EN cues)
    const combinedDirectionForPlanner = [
      resolvedMotionDirectionEn,
      motionDirectionInput,
    ]
      .filter(Boolean)
      .join(" ");

    const rendered = await renderCinematicMotionMp4({
      masterBuffer,
      aspectRatio,
      motionPreset,
      motionDirectionEn: combinedDirectionForPlanner || undefined,
      drinkNameEn,
      ingredients,
      includeAdCopyOverlay,
      adCopyEn,
      seed,
      preferredCameraStyle,
      preferredSpriteThemes,
    });

    const payload: GenerateVideoResponse = {
      videoBase64: rendered.buffer.toString("base64"),
      mimeType: rendered.mimeType,
      promptEn,
      aspectRatio,
      durationSeconds: rendered.durationSeconds,
      engine: "ffmpeg-cinematic",
      engineLabel: `AI-Directed FFmpeg Studio · ${presetMeta.labelEn} (1080p · 30fps)`,
      fallbackReason,
      motionPreset,
      cameraChoreography: rendered.cameraChoreography,
      spriteThemes: rendered.spriteThemes,
      includeAdCopyOverlay: rendered.includeAdCopyOverlay,
      renderSeed: rendered.renderSeed,
      translatedMotionEn,
    };

    return NextResponse.json<GenerateVideoResponse>(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return errorToApiResponse(err);
  }
}
