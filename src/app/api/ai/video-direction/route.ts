import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type {
  VideoCameraChoreography,
  VideoDirectionResponse,
  VideoSpriteTheme,
} from "@/types/studio";
import {
  GeminiApiError,
  errorToApiResponse,
  extractJson,
  extractTextFromResponse,
  getGeminiClient,
  getTextModelCandidates,
  resolveApiModeFromRequest,
  withModelFallback,
} from "@/lib/ai/gemini-client";
import { buildVideoDirectionPrompt } from "@/lib/ai/prompts";

export const runtime = "nodejs";
export const maxDuration = 60;

const VideoDirectionRequestSchema = z.object({
  apiMode: z.enum(["free", "paid"]).optional(),
  drinkName: z.string().default(""),
  ingredients: z.string().default(""),
  atmosphereEn: z.string().default(""),
  userMotionInput: z.string().optional().default(""),
  motionPreset: z
    .enum(["golden-sunbeam-fizz", "dynamic-hero-sparkle", "crisp-mist-glow"])
    .optional()
    .default("golden-sunbeam-fizz"),
  aspectRatio: z.enum(["16:9", "9:16"]).optional().default("16:9"),
  productCategory: z.enum(["auto", "beverage", "snack"]).optional(),
});

const VALID_CAMERAS: readonly VideoCameraChoreography[] = [
  "bottom-up-reveal",
  "diagonal-arc-drift",
  "hero-push-pulse",
  "top-down-glide",
  "sweeping-slider",
];

const VALID_SPRITES: readonly VideoSpriteTheme[] = [
  "rose-petals",
  "citrus-zest",
  "tea-leaves",
  "ice-crystals",
  "water-droplets",
  "golden-bokeh",
  "sparkle-stars",
  "berry-mist",
];

const VideoDirectionOutputSchema = z.object({
  bilingualDirection: z.object({
    zhTW: z.string().min(1),
    en: z.string().min(1),
    reasoningZhTW: z.string().optional(),
    reasoningEn: z.string().optional(),
  }),
  suggestedCameraStyle: z.string().optional(),
  suggestedSpriteThemes: z.array(z.string()).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.json().catch(() => null);
    const parsedReq = VideoDirectionRequestSchema.safeParse(rawBody);
    if (!parsedReq.success) {
      throw new GeminiApiError({
        message: "Invalid request payload for AI video motion direction.",
        status: 400,
        retryable: false,
        code: "INVALID_REQUEST",
        details: parsedReq.error.message,
      });
    }

    const apiMode = resolveApiModeFromRequest(req, parsedReq.data.apiMode);
    const ai = getGeminiClient(apiMode);
    const prompt = buildVideoDirectionPrompt(parsedReq.data);

    const { result: response } = await withModelFallback(
      getTextModelCandidates(apiMode),
      (model) =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            temperature: 0.85,
          },
        }),
      { operationName: "video-direction" }
    );

    const rawText = extractTextFromResponse(response);
    const parsed = VideoDirectionOutputSchema.parse(extractJson<unknown>(rawText));

    const cameraStyle = VALID_CAMERAS.includes(
      parsed.suggestedCameraStyle as VideoCameraChoreography
    )
      ? (parsed.suggestedCameraStyle as VideoCameraChoreography)
      : "bottom-up-reveal";

    const spriteThemes = (parsed.suggestedSpriteThemes ?? []).filter(
      (s): s is VideoSpriteTheme =>
        VALID_SPRITES.includes(s as VideoSpriteTheme)
    );

    const payload: VideoDirectionResponse = {
      bilingualDirection: {
        zhTW: parsed.bilingualDirection.zhTW.trim(),
        en: parsed.bilingualDirection.en.trim(),
        reasoningZhTW: parsed.bilingualDirection.reasoningZhTW?.trim(),
        reasoningEn: parsed.bilingualDirection.reasoningEn?.trim(),
      },
      suggestedCameraStyle: cameraStyle,
      suggestedSpriteThemes:
        spriteThemes.length > 0
          ? spriteThemes.slice(0, 3)
          : ["golden-bokeh", "water-droplets"],
    };

    return NextResponse.json<VideoDirectionResponse>(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return errorToApiResponse(err);
  }
}
