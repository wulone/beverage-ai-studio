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
  resolveApiModeFromRequest,
  withModelFallback,
} from "@/lib/ai/gemini-client";

export const runtime = "nodejs";
export const maxDuration = 60;

const PolishCopyRequestSchema = z.object({
  apiMode: z.enum(["free", "paid"]).optional(),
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
  festiveHeadlineEn: z.string().default(""),
  festiveHeadlineEs: z.string().default(""),
  festiveHeadlineZhTW: z.string().default(""),
  ribbonNoticeEn: z.string().default(""),
  ribbonNoticeEs: z.string().default(""),
  ribbonNoticeZhTW: z.string().default(""),
  titleEn: z.string().default(""),
  titleEs: z.string().default(""),
  titleZhTW: z.string().default(""),
  subtitleEn: z.string().default(""),
  subtitleEs: z.string().default(""),
  subtitleZhTW: z.string().default(""),
  bodyEn: z.string().default(""),
  bodyEs: z.string().default(""),
  bodyZhTW: z.string().default(""),
  footerEn: z.string().default(""),
  footerEs: z.string().default(""),
  footerZhTW: z.string().default(""),
  bilingualBgPrompt: z.object({
    zhTW: z.string().min(1),
    en: z.string().min(1),
    reasoningZhTW: z.string().optional(),
    reasoningEn: z.string().optional(),
  }),
});

/**
 * POST /api/announcement/polish-copy
 * Polishes raw Traditional Chinese / English / Spanish store notice into
 * trilingual (English, Español, Traditional Chinese) commercial poster copy
 * plus a 3D storybook illustration direction prompt (zero AI-drawn logos/text).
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
      "You are the Creative Director & Trilingual (English, Spanish, Traditional Chinese) Poster Copywriter for GOTCHA Drinks & Dessert (嗑茶), a vibrant Taiwanese boba & dessert shop operating US store locations.",
      `Official GOTCHA Brand Palette: Primary Brand Teal/Green ${GOTCHA_BRAND_PALETTE.primaryTeal.hex}, Charcoal Grey ${GOTCHA_BRAND_PALETTE.charcoalGrey.hex}, Pure White ${GOTCHA_BRAND_PALETTE.pureWhite.hex} (preferred emphasis: ${selectedPaletteHex}).`,
      customSceneDirective,
      `Announcement Category: ${category} | Visual Tone: ${tone}`,
      `User Festive Display Headline: "${festiveHeadlineInput.trim() || titleInput.trim()}"`,
      `User Core Ribbon Banner Callout: "${ribbonNoticeInput.trim()}"`,
      `User Details / Hours: "${detailsInput.trim()}"`,
      `User Footer / Sign-off: "${footerInput.trim()}"`,
      `Extra Atmosphere Notes: "${atmosphereInput.trim()}"`,
      "TASK:",
      "1. Craft warm, cheerful, super-legible holiday/store poster copy in ALL THREE LANGUAGES — English (`En`), natural US Spanish (`Es`), and Traditional Chinese (`ZhTW`):",
      "   - `festiveHeadlineEn` / `festiveHeadlineEs` / `festiveHeadlineZhTW`: Bold joyful display greeting (e.g., 'Merry Christmas!' / '¡Feliz Navidad!' / '聖誕快樂！').",
      "   - `ribbonNoticeEn` / `ribbonNoticeEs` / `ribbonNoticeZhTW`: Punchy high-contrast ribbon banner notice (e.g., 'WE WILL BE CLOSED' / 'ESTAREMOS CERRADOS' / '今日公休'). Keep concise (under 5 English/Spanish words or 10 CJK chars).",
      "   - `subtitleEn` / `subtitleEs` / `subtitleZhTW`: Key date or date-range highlight.",
      "   - `bodyEn` / `bodyEs` / `bodyZhTW`: 2–3 crisp, friendly lines separated by \\n preserving exact dates/hours.",
      "   - `footerEn` / `footerEs` / `footerZhTW`: Warm GOTCHA Drinks & Dessert shop sign-off.",
      "2. Write a rich bilingual art-direction prompt (`bilingualBgPrompt`) for a full-bleed 3D-inspired Pixar/Disney storybook gouache poster strictly matching the user's custom scene & 3–4 cohesive perimeter elements, harmonized with GOTCHA #4E8D7C — stripping all dates/text notices from the visual prompt, keeping the top-center 18% logo zone and center 45% text canvas clean and uncluttered, with ZERO text and ZERO logos drawn by AI.",
      "Respond ONLY with valid JSON matching this exact schema (no markdown fences):",
      JSON.stringify(
        {
          festiveHeadlineEn: "string",
          festiveHeadlineEs: "string",
          festiveHeadlineZhTW: "string",
          ribbonNoticeEn: "string",
          ribbonNoticeEs: "string",
          ribbonNoticeZhTW: "string",
          titleEn: "string",
          titleEs: "string",
          titleZhTW: "string",
          subtitleEn: "string",
          subtitleEs: "string",
          subtitleZhTW: "string",
          bodyEn: "string",
          bodyEs: "string",
          bodyZhTW: "string",
          footerEn: "string",
          footerEs: "string",
          footerZhTW: "string",
          bilingualBgPrompt: {
            zhTW: "string",
            en: "string",
            reasoningZhTW: "string",
            reasoningEn: "string",
          },
        },
        null,
        2
      ),
    ].join("\n\n");

    const apiMode = resolveApiModeFromRequest(req, parsedReq.data.apiMode);
    const ai = getGeminiClient(apiMode);
    const { result: response } = await withModelFallback(
      getTextModelCandidates(apiMode),
      (model) =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            temperature: 0.65,
          },
        }),
      { operationName: "announcement-polish-copy" }
    );

    const parsed = PolishCopyOutputSchema.parse(
      extractJson<unknown>(extractTextFromResponse(response))
    );

    const resolvedHeadlineEn =
      parsed.festiveHeadlineEn.trim() ||
      parsed.titleEn.trim() ||
      festiveHeadlineInput.trim() ||
      titleInput.trim();
    const resolvedHeadlineEs =
      parsed.festiveHeadlineEs.trim() ||
      parsed.titleEs.trim() ||
      resolvedHeadlineEn;
    const resolvedHeadlineZh =
      parsed.festiveHeadlineZhTW.trim() ||
      parsed.titleZhTW.trim() ||
      festiveHeadlineInput.trim() ||
      titleInput.trim();

    const payload: AnnouncementCopyDraft = {
      festiveHeadlineEn: resolvedHeadlineEn,
      festiveHeadlineEs: resolvedHeadlineEs,
      festiveHeadlineZhTW: resolvedHeadlineZh,
      ribbonNoticeEn:
        parsed.ribbonNoticeEn.trim() || ribbonNoticeInput.trim(),
      ribbonNoticeEs:
        parsed.ribbonNoticeEs.trim() ||
        parsed.ribbonNoticeEn.trim() ||
        ribbonNoticeInput.trim(),
      ribbonNoticeZhTW:
        parsed.ribbonNoticeZhTW.trim() || ribbonNoticeInput.trim(),
      titleEn: resolvedHeadlineEn,
      titleEs: resolvedHeadlineEs,
      titleZhTW: resolvedHeadlineZh,
      subtitleEn: parsed.subtitleEn.trim(),
      subtitleEs: parsed.subtitleEs.trim(),
      subtitleZhTW: parsed.subtitleZhTW.trim(),
      bodyEn: parsed.bodyEn.trim() || detailsInput.trim(),
      bodyEs:
        parsed.bodyEs.trim() || parsed.bodyEn.trim() || detailsInput.trim(),
      bodyZhTW: parsed.bodyZhTW.trim() || detailsInput.trim(),
      footerEn:
        parsed.footerEn.trim() ||
        footerInput.trim() ||
        "GOTCHA Drinks & Dessert · Thank You For Your Support",
      footerEs:
        parsed.footerEs.trim() ||
        "GOTCHA Drinks & Dessert · ¡Gracias por su apoyo!",
      footerZhTW:
        parsed.footerZhTW.trim() ||
        footerInput.trim() ||
        "GOTCHA 嗑茶 · 感謝您的支持",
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
