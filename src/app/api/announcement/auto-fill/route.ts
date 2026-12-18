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

const AutoFillRequestSchema = z.object({
  customScenePrompt: z.string().trim().min(2, "Please describe your scene or announcement first."),
  selectedPaletteHex: z
    .string()
    .default(GOTCHA_BRAND_PALETTE.primaryTeal.hex),
});

const AutoFillOutputSchema = z.object({
  festiveHeadlineInput: z.string().default(""),
  ribbonNoticeInput: z.string().default(""),
  detailsInput: z.string().default(""),
  footerInput: z.string().default(""),
  festiveHeadlineZhTW: z.string().default(""),
  festiveHeadlineEn: z.string().default(""),
  ribbonNoticeZhTW: z.string().default(""),
  ribbonNoticeEn: z.string().default(""),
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

export interface AnnouncementAutoFillResponse {
  festiveHeadlineInput: string;
  ribbonNoticeInput: string;
  detailsInput: string;
  footerInput: string;
  polishedCopy: AnnouncementCopyDraft;
}

/**
 * POST /api/announcement/auto-fill
 * Uses Gemini (gemini-3.5-flash-lite) to parse the user's freeform scene +
 * announcement prompt and automatically extract/populate all 4 poster copy
 * fields (Festive Display Headline, Core Ribbon Banner Callout, Store Hours /
 * Event Details, and Footer) in clean bilingual / Traditional Chinese typography,
 * plus a strictly visual-only bilingual illustration prompt (dates/text stripped).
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

    const { customScenePrompt, selectedPaletteHex } = parsedReq.data;

    const prompt = [
      "You are the Creative Director & Bilingual Poster Copywriter for GOTCHA (嗑茶), a modern Taiwanese boba & craft tea shop.",
      `Official GOTCHA Brand Palette: Primary Teal ${GOTCHA_BRAND_PALETTE.primaryTeal.hex}, Charcoal ${GOTCHA_BRAND_PALETTE.charcoalGrey.hex}, Pure White ${GOTCHA_BRAND_PALETTE.pureWhite.hex} (preferred accent: ${selectedPaletteHex}).`,
      `USER FREEFORM PROMPT (may mix illustration characters/scene AND store notice/dates/hours):`,
      JSON.stringify(customScenePrompt),
      "TASK — EXTRACT & AUTO-FILL ALL 4 POSTER COPY FIELDS + VISUAL-ONLY ILLUSTRATION PROMPT:",
      "1. Carefully identify the holiday/theme, any store closure dates, special hours, reopening date, or promotional details mentioned in the user's prompt.",
      "   - Example: If the prompt mentions Santa Claus, reindeer sleigh, snowflakes, AND '公告12/24-12/26店休', extract a joyful Christmas headline ('Merry Christmas!'), a bold closure ribbon ('WE WILL BE CLOSED · 12/24–12/26 聖誕店休'), clear store closure/reopening details ('12/24 – 12/26 聖誕假期全店公休\\n12/27 起恢復正常營業\\n祝您有個溫馨愉快的聖誕佳節！'), and a warm GOTCHA footer.",
      "   - If the user did NOT mention explicit dates or closure info, craft a fitting warm holiday/boba store notice matching the occasion they described.",
      "2. Output clean, ready-to-display values for the 4 UI input boxes (concise bilingual/Traditional Chinese typography) AND separate Traditional Chinese (zh-TW) + English fields:",
      "   - `festiveHeadlineInput`: Bold joyful display greeting (e.g., 'Merry Christmas!', 'Happy Lunar New Year!', '聖誕快樂 · Merry Christmas!'). Keep concise & punchy.",
      "   - `ribbonNoticeInput`: High-contrast ribbon banner callout (e.g., 'WE WILL BE CLOSED · 12/24–12/26 店休'). Keep short so it fits cleanly inside a folded ribbon banner.",
      "   - `detailsInput`: 2–3 clear, well-structured lines separated by \\n preserving EVERY date/time the user gave.",
      "   - `footerInput`: Warm GOTCHA 嗑茶 shop sign-off (e.g., 'GOTCHA 嗑茶 · Wishing You Warm Holidays').",
      "   - Also provide clean separate `festiveHeadlineZhTW`, `festiveHeadlineEn`, `ribbonNoticeZhTW`, `ribbonNoticeEn`, `subtitleZhTW`, `subtitleEn`, `bodyZhTW`, `bodyEn`, `footerZhTW`, `footerEn`.",
      "3. Output `bilingualBgPrompt` (`zhTW` & `en`) strictly describing ONLY the visual 3D-inspired Pixar/Disney storybook gouache characters, boba mascots, props, weather, and dynamic multi-depth setting (foreground, midground, background sky action, sparkling golden bokeh) requested by the user—STRIPPING ALL dates, closure notices, and text phrases so the image generator NEVER paints words or numbers, and keeping only a softly harmonized top-center logo pocket and center-lower ribbon zone cleanly balanced.",
      "Respond ONLY with valid JSON matching this exact schema (no markdown fences):",
      JSON.stringify(
        {
          festiveHeadlineInput: "string",
          ribbonNoticeInput: "string",
          detailsInput: "string",
          footerInput: "string",
          festiveHeadlineZhTW: "string",
          festiveHeadlineEn: "string",
          ribbonNoticeZhTW: "string",
          ribbonNoticeEn: "string",
          subtitleZhTW: "string",
          subtitleEn: "string",
          bodyZhTW: "string",
          bodyEn: "string",
          footerZhTW: "string",
          footerEn: "string",
          bilingualBgPrompt: {
            zhTW: "string (Traditional Chinese 3D Pixar/Disney storybook visual-only illustration description, zero text/dates)",
            en: "string (Vivid English 3D-inspired Pixar/Disney storybook gouache multi-depth illustration prompt faithfully matching the user's requested characters/props, zero text/dates/logos)",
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
            temperature: 0.45,
          },
        }),
      { operationName: "announcement-auto-fill" }
    );

    const parsed = AutoFillOutputSchema.parse(
      extractJson<unknown>(extractTextFromResponse(response))
    );

    const headlineZh =
      parsed.festiveHeadlineZhTW.trim() || parsed.festiveHeadlineInput.trim();
    const headlineEn =
      parsed.festiveHeadlineEn.trim() || parsed.festiveHeadlineInput.trim();
    const ribbonZh =
      parsed.ribbonNoticeZhTW.trim() || parsed.ribbonNoticeInput.trim();
    const ribbonEn =
      parsed.ribbonNoticeEn.trim() || parsed.ribbonNoticeInput.trim();
    const bodyZh = parsed.bodyZhTW.trim() || parsed.detailsInput.trim();
    const bodyEn = parsed.bodyEn.trim() || parsed.detailsInput.trim();
    const footerZh =
      parsed.footerZhTW.trim() ||
      parsed.footerInput.trim() ||
      "GOTCHA 嗑茶 · 感謝您的支持";
    const footerEn =
      parsed.footerEn.trim() ||
      parsed.footerInput.trim() ||
      "GOTCHA · THANK YOU FOR YOUR SUPPORT";

    const payload: AnnouncementAutoFillResponse = {
      festiveHeadlineInput:
        parsed.festiveHeadlineInput.trim() || headlineEn || headlineZh,
      ribbonNoticeInput:
        parsed.ribbonNoticeInput.trim() ||
        (ribbonEn && ribbonZh && ribbonEn !== ribbonZh
          ? `${ribbonEn} · ${ribbonZh}`
          : ribbonZh || ribbonEn),
      detailsInput: parsed.detailsInput.trim() || bodyZh || bodyEn,
      footerInput: parsed.footerInput.trim() || footerZh,
      polishedCopy: {
        festiveHeadlineZhTW: headlineZh,
        festiveHeadlineEn: headlineEn,
        ribbonNoticeZhTW: ribbonZh,
        ribbonNoticeEn: ribbonEn,
        titleZhTW: headlineZh,
        titleEn: headlineEn,
        subtitleZhTW: parsed.subtitleZhTW.trim(),
        subtitleEn: parsed.subtitleEn.trim(),
        bodyZhTW: bodyZh,
        bodyEn: bodyEn,
        footerZhTW: footerZh,
        footerEn: footerEn,
        bilingualBgPrompt: {
          zhTW: parsed.bilingualBgPrompt.zhTW.trim(),
          en: parsed.bilingualBgPrompt.en.trim(),
          reasoningZhTW: parsed.bilingualBgPrompt.reasoningZhTW?.trim(),
          reasoningEn: parsed.bilingualBgPrompt.reasoningEn?.trim(),
        },
      },
    };

    return NextResponse.json<AnnouncementAutoFillResponse>(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return errorToApiResponse(err);
  }
}
