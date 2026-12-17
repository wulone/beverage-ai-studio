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
  category: z.string().default("store-notice"),
  tone: z.string().default("warm-minimal"),
  titleInput: z.string().default(""),
  detailsInput: z.string().default(""),
  footerInput: z.string().default(""),
  atmosphereInput: z.string().default(""),
  selectedPaletteHex: z
    .string()
    .default(GOTCHA_BRAND_PALETTE.primaryTeal.hex),
});

const PolishCopyOutputSchema = z.object({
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
 * Polishes raw Traditional Chinese / English store announcement input into
 * refined bilingual commercial copy + a brand-locked GOTCHA background art
 * direction prompt (strictly zero logos/text in the AI background).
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
      category,
      tone,
      titleInput,
      detailsInput,
      footerInput,
      atmosphereInput,
      selectedPaletteHex,
    } = parsedReq.data;

    if (!titleInput.trim() && !detailsInput.trim()) {
      throw new GeminiApiError({
        message:
          "Please enter an Announcement Title or Details before polishing copy.",
        status: 400,
        retryable: false,
        code: "EMPTY_INPUT",
      });
    }

    const prompt = [
      "You are the Brand Creative Director for GOTCHA (嗑茶), a refined modern Taiwanese craft tea house.",
      `Official GOTCHA Brand Palette: Primary Brand Teal/Green ${GOTCHA_BRAND_PALETTE.primaryTeal.hex} (${GOTCHA_BRAND_PALETTE.primaryTeal.cmyk}), Secondary Brand Charcoal Grey ${GOTCHA_BRAND_PALETTE.charcoalGrey.hex} (${GOTCHA_BRAND_PALETTE.charcoalGrey.cmyk}), and Crisp Pure White ${GOTCHA_BRAND_PALETTE.pureWhite.hex}.`,
      `Announcement Category: ${category}`,
      `Visual Tone: ${tone}`,
      `Preferred Brand Accent Swatch: ${selectedPaletteHex}`,
      `User Announcement Title Input: "${titleInput.trim()}"`,
      `User Announcement Details Input: "${detailsInput.trim()}"`,
      `User Footer / Store Info Input: "${footerInput.trim()}"`,
      `User Background Atmosphere Idea: "${atmosphereInput.trim() || "(auto-recommend tasteful GOTCHA brand aesthetic)"}"`,
      "TASK:",
      "1. Polish and elevate the announcement into crisp, polite, commercial-ready bilingual store copy (Traditional Chinese zh-TW and natural English). Keep titles concise (under 14 CJK chars / 6 English words), extract key dates/hours into `subtitleZhTW` / `subtitleEn`, format `bodyZhTW` / `bodyEn` into 2–4 clean scannable lines separated by newlines, and craft a warm `footerZhTW` / `footerEn`.",
      "2. Write a bilingual visual background art-direction prompt (`bilingualBgPrompt`) harmonized strictly with GOTCHA's #4E8D7C teal green and #595757 charcoal grey palette, specifying generous clean negative space in the central 60% Safe Zone and ZERO logos, ZERO text, and ZERO watermarks (because the exact official GOTCHA PNG logo and typography will be composited programmatically via Sharp).",
      "Respond ONLY with valid JSON matching this exact schema (no markdown fences):",
      JSON.stringify(
        {
          titleZhTW: "string",
          titleEn: "string",
          subtitleZhTW: "string (key date, hours, or promo highlight in zh-TW)",
          subtitleEn: "string (key date, hours, or promo highlight in English)",
          bodyZhTW: "string (2-4 concise announcement lines separated by \\n)",
          bodyEn: "string (2-4 concise announcement lines separated by \\n)",
          footerZhTW: "string",
          footerEn: "string",
          bilingualBgPrompt: {
            zhTW: "string (Traditional Chinese background & decorative frame design description)",
            en: "string (Concrete English background & decorative frame prompt harmonized with #4E8D7C and #595757, zero text/logos)",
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
            temperature: 0.65,
          },
        }),
      { operationName: "announcement-polish-copy" }
    );

    const parsed = PolishCopyOutputSchema.parse(
      extractJson<unknown>(extractTextFromResponse(response))
    );

    const payload: AnnouncementCopyDraft = {
      titleZhTW: parsed.titleZhTW.trim() || titleInput.trim(),
      titleEn: parsed.titleEn.trim() || titleInput.trim(),
      subtitleZhTW: parsed.subtitleZhTW.trim(),
      subtitleEn: parsed.subtitleEn.trim(),
      bodyZhTW: parsed.bodyZhTW.trim() || detailsInput.trim(),
      bodyEn: parsed.bodyEn.trim() || detailsInput.trim(),
      footerZhTW: parsed.footerZhTW.trim() || footerInput.trim() || "GOTCHA 嗑茶 · 感謝您的支持",
      footerEn: parsed.footerEn.trim() || footerInput.trim() || "GOTCHA · THANK YOU FOR YOUR SUPPORT",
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
