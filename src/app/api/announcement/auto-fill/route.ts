import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  GOTCHA_BRAND_PALETTE,
  type AnnouncementCopyDraft,
} from "@/types/announcement";
import {
  extractTrilingualFromCopyDraft,
  formatFieldsForLanguage,
  normalizePosterLanguage,
} from "@/lib/announcement/language-utils";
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

const AutoFillRequestSchema = z.object({
  apiMode: z.enum(["free", "paid"]).optional(),
  customScenePrompt: z
    .string()
    .trim()
    .min(2, "Please describe your scene or announcement first."),
  displayLanguage: z.string().optional().default("en"),
  selectedPaletteHex: z
    .string()
    .default(GOTCHA_BRAND_PALETTE.primaryTeal.hex),
});

const AutoFillOutputSchema = z.object({
  festiveHeadlineEn: z.string().default(""),
  festiveHeadlineEs: z.string().default(""),
  festiveHeadlineZhTW: z.string().default(""),
  ribbonNoticeEn: z.string().default(""),
  ribbonNoticeEs: z.string().default(""),
  ribbonNoticeZhTW: z.string().default(""),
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

export interface AnnouncementAutoFillResponse {
  festiveHeadlineInput: string;
  ribbonNoticeInput: string;
  detailsInput: string;
  footerInput: string;
  polishedCopy: AnnouncementCopyDraft;
}

/**
 * POST /api/announcement/auto-fill
 * Uses Gemini (gemini-3.5-flash-lite) to parse the user's freeform prompt
 * (typed in Traditional Chinese, English, or Spanish) and generate complete
 * structured poster copy across ALL 3 languages (`en`, `es`, `zh-TW`) for all
 * 4 fields (Festival Title, Main Banner, Dates/Details, Footer Note), plus a
 * strictly visual-only 3D-storybook background prompt (dates/text stripped).
 */
export async function POST(req: NextRequest): Promise<Response> {
  try {
    const rawBody = await req.json().catch(() => null);
    const parsedReq = AutoFillRequestSchema.safeParse(rawBody);
    if (!parsedReq.success) {
      throw new GeminiApiError({
        message:
          parsedReq.error.issues[0]?.message ||
          "Please enter a custom scene & announcement description first.",
        status: 400,
        retryable: false,
        code: "INVALID_REQUEST",
      });
    }

    const { customScenePrompt, displayLanguage, selectedPaletteHex } =
      parsedReq.data;
    const normalizedLang = normalizePosterLanguage(displayLanguage);

    const prompt = [
      "You are the Creative Director & Trilingual (English, Spanish, Traditional Chinese) Store Poster Copywriter for GOTCHA Drinks & Dessert (嗑茶), a modern Taiwanese boba & dessert brand operating US store locations.",
      `Official GOTCHA Brand Palette: Primary Teal ${GOTCHA_BRAND_PALETTE.primaryTeal.hex}, Charcoal ${GOTCHA_BRAND_PALETTE.charcoalGrey.hex}, Pure White ${GOTCHA_BRAND_PALETTE.pureWhite.hex} (preferred accent: ${selectedPaletteHex}).`,
      `USER FREEFORM PROMPT (may be written in Traditional Chinese, English, or Spanish, mixing visual characters AND store closure dates/hours/promos):`,
      JSON.stringify(customScenePrompt),
      "TASK — GENERATE COMPLETE TRILINGUAL COPY (`en`, `es`, `zh-TW`) FOR ALL 4 POSTER FIELDS + VISUAL-ONLY ILLUSTRATION PROMPT:",
      "1. Accurately extract the holiday/occasion, exact dates, store closure or special hours, reopening date, or promo details from the user's prompt.",
      "   - Example: If the prompt says '2/3-2/26 農曆新年店休', preserve the EXACT dates (Feb 3 – Feb 26 / 3 al 26 de feb / 2/3 – 2/26) in all 3 languages.",
      "2. Generate natural, native-sounding commercial US storefront poster copy in ALL THREE LANGUAGES:",
      "   - **English (`En`)**: Warm, crisp US boba shop tone (e.g., `festiveHeadlineEn`: 'Happy Lunar New Year!', `ribbonNoticeEn`: 'WE WILL BE CLOSED', `bodyEn`: 'Closed Feb 3 – Feb 26 for Lunar New Year\\nNormal hours resume Feb 27\\nWishing you joy & prosperity!', `footerEn`: 'GOTCHA Drinks & Dessert · Happy Holidays').",
      "   - **Spanish (`Es`)**: Natural, warm US Spanish with proper accents & punctuation (e.g., `festiveHeadlineEs`: '¡Feliz Año Nuevo Lunar!', `ribbonNoticeEs`: 'ESTAREMOS CERRADOS', `bodyEs`: 'Cerrado del 3 al 26 de febrero por Año Nuevo Lunar\\nReabrimos el 27 de febrero en horario regular', `footerEs`: 'GOTCHA Drinks & Dessert · ¡Felices Fiestas!').",
      "   - **Traditional Chinese (`ZhTW`)**: Idiomatic Taiwanese boba shop tone (e.g., `festiveHeadlineZhTW`: '農曆新年快樂！', `ribbonNoticeZhTW`: '春節店休公告', `bodyZhTW`: '2/3 – 2/26 農曆新年全店公休\\n2/27 起恢復正常營業，敬祝新春大吉！', `footerZhTW`: 'GOTCHA 嗑茶 · 感謝您的支持').",
      "   - Keep `ribbonNotice*` punchy and concise (under 5 English/Spanish words or 10 CJK chars) so it fits boldly inside a 3D decorative ribbon banner.",
      "   - Keep `body*` to 2–3 crisp, scannable lines separated by \\n.",
      "3. Output `bilingualBgPrompt` (`zhTW` & `en`) strictly describing ONLY the 3–4 cohesive visual 3D-inspired Pixar/Disney storybook gouache characters, boba mascots, props, and scenery requested by the user arranged around the outer borders & corners—STRIPPING ALL dates, closure notices, and text so AI NEVER paints words or numbers, and keeping the top-center 18% logo zone and center 45% text canvas clean and uncluttered.",
      "Respond ONLY with valid JSON matching this exact schema (no markdown fences):",
      JSON.stringify(
        {
          festiveHeadlineEn: "string",
          festiveHeadlineEs: "string",
          festiveHeadlineZhTW: "string",
          ribbonNoticeEn: "string",
          ribbonNoticeEs: "string",
          ribbonNoticeZhTW: "string",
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
            zhTW: "string (Traditional Chinese 3D Pixar/Disney storybook visual-only description, zero text/dates)",
            en: "string (Vivid English 3D-inspired Pixar/Disney storybook gouache perimeter-framed visual-only prompt, zero text/dates/logos)",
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
            temperature: 0.45,
          },
        }),
      { operationName: "announcement-auto-fill" }
    );

    const parsed = AutoFillOutputSchema.parse(
      extractJson<unknown>(extractTextFromResponse(response))
    );

    const headlineEn = parsed.festiveHeadlineEn.trim() || "Happy Holidays!";
    const headlineEs = parsed.festiveHeadlineEs.trim() || headlineEn;
    const headlineZh = parsed.festiveHeadlineZhTW.trim() || headlineEn;

    const ribbonEn = parsed.ribbonNoticeEn.trim() || "STORE NOTICE";
    const ribbonEs = parsed.ribbonNoticeEs.trim() || ribbonEn;
    const ribbonZh = parsed.ribbonNoticeZhTW.trim() || ribbonEn;

    const bodyEn = parsed.bodyEn.trim();
    const bodyEs = parsed.bodyEs.trim() || bodyEn;
    const bodyZh = parsed.bodyZhTW.trim() || bodyEn;

    const footerEn =
      parsed.footerEn.trim() ||
      "GOTCHA Drinks & Dessert · Thank You For Your Support";
    const footerEs =
      parsed.footerEs.trim() ||
      "GOTCHA Drinks & Dessert · ¡Gracias por su apoyo!";
    const footerZh =
      parsed.footerZhTW.trim() || "GOTCHA 嗑茶 · 感謝您的支持";

    const polishedCopy: AnnouncementCopyDraft = {
      festiveHeadlineEn: headlineEn,
      festiveHeadlineEs: headlineEs,
      festiveHeadlineZhTW: headlineZh,
      ribbonNoticeEn: ribbonEn,
      ribbonNoticeEs: ribbonEs,
      ribbonNoticeZhTW: ribbonZh,
      titleEn: headlineEn,
      titleEs: headlineEs,
      titleZhTW: headlineZh,
      subtitleEn: parsed.subtitleEn.trim(),
      subtitleEs: parsed.subtitleEs.trim(),
      subtitleZhTW: parsed.subtitleZhTW.trim(),
      bodyEn,
      bodyEs,
      bodyZhTW: bodyZh,
      footerEn,
      footerEs,
      footerZhTW: footerZh,
      bilingualBgPrompt: {
        zhTW: parsed.bilingualBgPrompt.zhTW.trim(),
        en: parsed.bilingualBgPrompt.en.trim(),
        reasoningZhTW: parsed.bilingualBgPrompt.reasoningZhTW?.trim(),
        reasoningEn: parsed.bilingualBgPrompt.reasoningEn?.trim(),
      },
    };

    const formatted = formatFieldsForLanguage(
      extractTrilingualFromCopyDraft(polishedCopy),
      normalizedLang
    );

    const payload: AnnouncementAutoFillResponse = {
      ...formatted,
      polishedCopy,
    };

    return NextResponse.json<AnnouncementAutoFillResponse>(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return errorToApiResponse(err);
  }
}
