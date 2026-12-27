import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  extractJson,
  extractTextFromResponse,
  getGeminiClient,
  getTextModelCandidates,
  hasGeminiApiKey,
  resolveApiModeFromRequest,
  withModelFallback,
} from "@/lib/ai/gemini-client";
import {
  createCustomBrandMotif,
  listCustomBrandMotifs,
} from "@/lib/brand/custom-motifs-storage";
import type { ApiErrorResponse, CustomFeaturedMotif } from "@/types/studio";

export const runtime = "nodejs";
export const maxDuration = 60;

const CreateMotifRequestSchema = z.object({
  apiMode: z.enum(["free", "paid"]).optional(),
  input: z
    .string()
    .trim()
    .min(1, "Please describe the character or illustration element to pre-build.")
    .max(240, "Element description is too long (max 240 chars)."),
  emoji: z.string().trim().max(8).optional(),
  category: z
    .enum(["mascots", "food-drinks", "scenic", "festive", "custom"])
    .optional()
    .default("custom"),
});

const EnrichedMotifSchema = z.object({
  labelZh: z.string().min(1),
  labelEn: z.string().min(1),
  shortDescZh: z.string().default(""),
  shortDescEn: z.string().default(""),
  emoji: z.string().default("⭐"),
  promptFragmentEn: z.string().min(1),
});

/**
 * GET /api/brand-motifs
 * Lists all user pre-built featured illustration elements saved on the VPS disk.
 */
export async function GET() {
  try {
    const motifs = await listCustomBrandMotifs();
    return NextResponse.json<{ motifs: CustomFeaturedMotif[] }>(
      { motifs },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const details =
      err instanceof Error ? err.message : "Failed to load saved featured elements.";
    return NextResponse.json<ApiErrorResponse>(
      { error: "Failed to load custom featured elements.", details },
      { status: 500 }
    );
  }
}

/**
 * POST /api/brand-motifs
 * Pre-builds and persists a reusable GOTCHA featured illustration element to
 * `data/brand-motifs/custom-motifs.json`, enriching any Chinese or English
 * description into bilingual labels + a crisp commercial English illustration prompt.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as unknown;
    const parsed = CreateMotifRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json<ApiErrorResponse>(
        {
          error: "Invalid featured element request.",
          details: parsed.error.issues[0]?.message,
        },
        { status: 400 }
      );
    }

    const { input, emoji: requestedEmoji, category } = parsed.data;
    const apiMode = resolveApiModeFromRequest(req, parsed.data.apiMode);

    let labelZh = input.slice(0, 32);
    let labelEn = input.slice(0, 48);
    let shortDescZh = input.slice(0, 80);
    let shortDescEn = input.slice(0, 100);
    let emoji = requestedEmoji || "⭐";
    let promptFragmentEn = `charming commercial-poster illustration of ${input}, harmonized cleanly with the active art style along the outer framing edges or around the hero product (strictly NO garbled text or brand logos)`;

    // Use Gemini to enrich into clean bilingual labels + vivid English visual prompt
    if (hasGeminiApiKey(apiMode)) {
      try {
        const ai = getGeminiClient(apiMode);
        const prompt = [
          "You are an art director for GOTCHA Drinks & Dessert (a cozy, playful craft boba tea & dim sum/bakery brand in Orlando, FL; brand teal #4E8D7C, terracotta #D97A4A, warm cream #F7F4EB).",
          `The user wants to pre-build a reusable illustrated character or visual element for future marketing posters and announcements: "${input}"`,
          "",
          "Return ONLY valid JSON with these exact keys:",
          "{",
          '  "labelZh": "Short catchy Traditional Chinese pill label (4-10 chars, e.g. 抹茶冰淇淋小熊)",',
          '  "labelEn": "Short catchy English pill label (2-6 words, e.g. Matcha Ice Cream Bear)",',
          '  "shortDescZh": "Brief 1-phrase Traditional Chinese visual hint (8-22 chars)",',
          '  "shortDescEn": "Brief 1-phrase English visual hint (5-12 words)",',
          '  "emoji": "1 fitting single emoji character",',
          '  "promptFragmentEn": "1 vivid English illustration directive (20-45 words) describing how to illustrate this character/element charmingly around the poster borders or hero product, explicitly keeping it free of any text or brand logos."',
          "}",
        ].join("\n");

        const rawJson = await withModelFallback(
          getTextModelCandidates(apiMode),
          async (model) => {
            const response = await ai.models.generateContent({
              model,
              contents: prompt,
              config: {
                responseMimeType: "application/json",
                temperature: 0.5,
              },
            });
            const text = extractTextFromResponse(response);
            return extractJson(text);
          }
        );

        const validated = EnrichedMotifSchema.safeParse(rawJson);
        if (validated.success) {
          labelZh = validated.data.labelZh.trim() || labelZh;
          labelEn = validated.data.labelEn.trim() || labelEn;
          shortDescZh = validated.data.shortDescZh.trim() || labelZh;
          shortDescEn = validated.data.shortDescEn.trim() || labelEn;
          emoji = requestedEmoji || validated.data.emoji.trim() || emoji;
          promptFragmentEn = validated.data.promptFragmentEn.trim() || promptFragmentEn;
        }
      } catch {
        // Non-fatal: fall back cleanly to deterministic prompt above
      }
    }

    const motif = await createCustomBrandMotif({
      labelZh,
      labelEn,
      shortDescZh,
      shortDescEn,
      emoji,
      category,
      promptFragmentEn,
    });

    return NextResponse.json<{ motif: CustomFeaturedMotif }>(
      { motif },
      { status: 201 }
    );
  } catch (err) {
    const details =
      err instanceof Error ? err.message : "Failed to save featured element.";
    return NextResponse.json<ApiErrorResponse>(
      { error: "Failed to pre-build featured element.", details },
      { status: 500 }
    );
  }
}
