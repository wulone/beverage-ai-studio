import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  GOTCHA_BRAND_PALETTE,
  type AnnouncementCopyDraft,
} from "@/types/announcement";
import {
  GeminiApiError,
  errorToApiResponse,
  extractJson,
  extractTextFromResponse,
  getGeminiClient,
  getTextModelCandidates,
  withModelFallback,
} from "@/lib/ai/gemini-client";

export const runtime = "nodejs";
export const maxDuration = 60;

const PolishCopyRequestSchema = z.object({
  illustrationTheme: z.string().default("classic-boba"),
  customScenePrompt: z.string().default(""),
  category: z.string().default("holiday-hours"),
  tone: z.string().default("festive-editorial"),
  festiveHeadlineInput: z.string().default(""),
  ribbonNoticeInput: z.string().default(""),
  titleInput: z.string().default(""),
  detailsInput: z.string().default(""),
  footerInput: z.string().default(""),
  atmosphereInput: z.string().default(""),
  selectedPaletteHex: z
    .string()
    .default(GOTCHA_BRAND_PALETTE.primaryTeal.hex),
});

const PolishCopyOutputSchema = z.object({
  festiveHeadlineZhTW: z.string().default(""),
  festiveHeadlineEn: z.string().default(""),
  ribbonNoticeZhTW: z.string().default(""),
  ribbonNoticeEn: z.string().default(""),
  titleZhTW: z.string().default(""),
  titleEn: z.string().default(""),
  subtitleZhTW: z.string().default(""),
  subtitleEn: z.string().default(""),
  bodyZhTW: z.string().default(""),
  bodyEn: z.string().default(""),
  footerZhTW: z.string().default(""),
  footerEn: z.string().default(""),
  bilingualBgPrompt: z.object({
    zhTW: z.string().min(1),
    en: z.string().min(1),
    reasoningZhTW: z.string().optional(),
    reasoningEn: z.string().optional(),
  }),
});

/**
 * POST /api/announcement/polish-copy
 * Polishes raw Traditional Chinese / English store notice into vibrant festive
 * poster copy (playful display headline, punchy ribbon banner callout, scannable
 * hours/details, and warm sign-off) plus a hand-drawn Boba & Holiday storybook
 * illustration direction prompt (zero AI-drawn logos/text).
 */
export async function POST(req: NextRequest): Promise<Response> {
  try {
    const rawBody = await req.json().catch(() => null);
    const parsedReq = PolishCopyRequestSchema.safeParse(rawBody);
    if (!parsedReq.success) {
      throw new GeminiApiError({
        message: "Invalid announcement copy request.",
        status: 400,
        retryable: false,
        code: "INVALID_REQUEST",
        details: parsedReq.error.message,
      });
    }

    const {
      illustrationTheme,
      customScenePrompt,
      category,
      tone,
      festiveHeadlineInput,
      ribbonNoticeInput,
      titleInput,
      detailsInput,
      footerInput,
      atmosphereInput,
      selectedPaletteHex,
    } = parsedReq.data;

    if (
      !customScenePrompt.trim() &&
      !titleInput.trim() &&
      !festiveHeadlineInput.trim() &&
      !ribbonNoticeInput.trim() &&
      !detailsInput.trim()
    ) {
      throw new GeminiApiError({
        message:
          "Please enter a Custom Scene description, Festive Headline, Ribbon Notice, or Details before polishing copy.",
        status: 400,
        retryable: false,
        code: "EMPTY_INPUT",
      });
    }

    const customSceneDirective = customScenePrompt.trim()
      ? `USER CUSTOM SCENE & MASCOT ELEMENTS (HIGHEST PRIORITY — FOLLOW THIS SCENE FAITHFULLY, DO NOT OVERRIDE WITH UNRELATED HOLIDAY PRESETS): "${customScenePrompt.trim()}"`
      : `Selected Illustration Theme: ${illustrationTheme} (use theme defaults with cute smiling boba milk tea cups & happy tapioca mascots)`;

    const prompt = [
      "You are the Creative Director & Illustrated Poster Copywriter for GOTCHA (嗑茶), a charming, vibrant modern Taiwanese boba & craft tea shop.",
      `Official GOTCHA Brand Palette: Primary Brand Teal/Green ${GOTCHA_BRAND_PALETTE.primaryTeal.hex}, Charcoal Grey ${GOTCHA_BRAND_PALETTE.charcoalGrey.hex}, Pure White ${GOTCHA_BRAND_PALETTE.pureWhite.hex} (preferred emphasis: ${selectedPaletteHex}).`,
      customSceneDirective,
      `Announcement Category: ${category} | Visual Tone: ${tone}`,
      `User Festive Display Headline: "${festiveHeadlineInput.trim() || titleInput.trim()}"`,
      `User Core Ribbon Banner Callout: "${ribbonNoticeInput.trim()}"`,
      `User Details / Hours: "${detailsInput.trim()}"`,
      `User Footer / Sign-off: "${footerInput.trim()}"`,
      `Extra Atmosphere Notes: "${atmosphereInput.trim()}"`,
      "TASK:",
      "1. Craft warm, cheerful, super-legible holiday/store poster copy in BOTH Traditional Chinese (zh-TW) and natural English:",
      "   - `festiveHeadlineZhTW` / `festiveHeadlineEn`: Bold joyful display greeting (e.g., '感恩節快樂' / 'Happy Thanksgiving!', '聖誕快樂' / 'Merry Christmas!', '萬聖節快樂' / 'Happy Halloween!', '新春快樂' / 'Happy Lunar New Year!', or warm boba shop greeting).",
      "   - `ribbonNoticeZhTW` / `ribbonNoticeEn`: Punchy high-contrast ribbon banner notice (e.g., '今日公休' / 'WE WILL BE CLOSED', '連續三天買一送一' / 'BUY 1 GET 1 FREE', '營業時間調整' / 'SPECIAL HOLIDAY HOURS'). Keep very concise (under 12 CJK chars / 5 English words).",
      "   - `subtitleZhTW` / `subtitleEn`: Key date or date-range highlight.",
      "   - `bodyZhTW` / `bodyEn`: 2–3 crisp, friendly lines separated by \\n (hours, reopening date, or promo details).",
      "   - `footerZhTW` / `footerEn`: Warm shop sign-off.",
      "2. Write a rich bilingual art-direction prompt (`bilingualBgPrompt`) for a full-bleed 3D-inspired Pixar/Disney storybook gouache commercial tea-shop poster illustration strictly matching the user's custom scene & mascots (if provided, NEVER overriding with an unrelated preset), featuring dynamic foreground/midground/background depth, sparkling golden bokeh, and GOTCHA #4E8D7C harmony — stripping all dates/text notices from the visual prompt, keeping only a softly harmonized top-center logo badge pocket and center-lower ribbon zone cleanly balanced, with ZERO text and ZERO logos drawn by AI.",
      "Respond ONLY with valid JSON matching this exact schema (no markdown fences):",
      JSON.stringify(
        {
          festiveHeadlineZhTW: "string",
          festiveHeadlineEn: "string",
          ribbonNoticeZhTW: "string",
          ribbonNoticeEn: "string",
          titleZhTW: "string",
          titleEn: "string",
          subtitleZhTW: "string",
          subtitleEn: "string",
          bodyZhTW: "string",
          bodyEn: "string",
          footerZhTW: "string",
          footerEn: "string",
          bilingualBgPrompt: {
            zhTW: "string (Traditional Chinese 3D Pixar/Disney storybook boba & festive illustration scene description)",
            en: "string (Vivid English 3D-inspired Pixar/Disney storybook gouache multi-depth beverage poster prompt with harmonized logo/ribbon pockets, zero text/logos)",
            reasoningZhTW: "string",
            reasoningEn: "string",
          },
        },
        null,
        2
      ),
    ].join("\n\n");

    const ai = getGeminiClient();
    const { result: response } = await withModelFallback(
      getTextModelCandidates(),
      (model) =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            temperature: 0.72,
          },
        }),
      { operationName: "announcement-polish-copy" }
    );

    const parsed = PolishCopyOutputSchema.parse(
      extractJson<unknown>(extractTextFromResponse(response))
    );

    const resolvedHeadlineZh =
      parsed.festiveHeadlineZhTW.trim() ||
      parsed.titleZhTW.trim() ||
      festiveHeadlineInput.trim() ||
      titleInput.trim();
    const resolvedHeadlineEn =
      parsed.festiveHeadlineEn.trim() ||
      parsed.titleEn.trim() ||
      festiveHeadlineInput.trim() ||
      titleInput.trim();

    const payload: AnnouncementCopyDraft = {
      festiveHeadlineZhTW: resolvedHeadlineZh,
      festiveHeadlineEn: resolvedHeadlineEn,
      ribbonNoticeZhTW:
        parsed.ribbonNoticeZhTW.trim() || ribbonNoticeInput.trim(),
      ribbonNoticeEn:
        parsed.ribbonNoticeEn.trim() || ribbonNoticeInput.trim(),
      titleZhTW: resolvedHeadlineZh,
      titleEn: resolvedHeadlineEn,
      subtitleZhTW: parsed.subtitleZhTW.trim(),
      subtitleEn: parsed.subtitleEn.trim(),
      bodyZhTW: parsed.bodyZhTW.trim() || detailsInput.trim(),
      bodyEn: parsed.bodyEn.trim() || detailsInput.trim(),
      footerZhTW:
        parsed.footerZhTW.trim() ||
        footerInput.trim() ||
        "GOTCHA 嗑茶 · 感謝您的支持",
      footerEn:
        parsed.footerEn.trim() ||
        footerInput.trim() ||
        "GOTCHA · THANK YOU FOR YOUR SUPPORT",
      bilingualBgPrompt: {
        zhTW: parsed.bilingualBgPrompt.zhTW.trim(),
        en: parsed.bilingualBgPrompt.en.trim(),
        reasoningZhTW: parsed.bilingualBgPrompt.reasoningZhTW?.trim(),
        reasoningEn: parsed.bilingualBgPrompt.reasoningEn?.trim(),
      },
    };

    return NextResponse.json<AnnouncementCopyDraft>(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return errorToApiResponse(err);
  }
}
