import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { SuggestNameResponse } from "@/types/studio";
import {
  GeminiApiError,
  errorToApiResponse,
  extractJson,
  extractTextFromResponse,
  fileToInlineData,
  getGeminiClient,
  getTextModelCandidates,
  resolveApiModeFromRequest,
  withModelFallback,
} from "@/lib/ai/gemini-client";
import {
  buildSuggestNamePrompt,
  parseProductCategory,
} from "@/lib/ai/prompts";

export const runtime = "nodejs";
export const maxDuration = 300;

const SuggestNameOutputSchema = z.object({
  detectedProductCategory: z.enum(["beverage", "snack"]).optional(),
  suggestions: z
    .array(
      z.object({
        nameZhTW: z.string().min(1),
        nameEn: z.string().min(1),
        nameEs: z.string().optional(),
        rationaleZhTW: z.string().min(1),
        rationaleEn: z.string().min(1),
        rationaleEs: z.string().optional(),
      })
    )
    .min(1),
  bilingualPrompt: z.object({
    zhTW: z.string().min(1),
    en: z.string().min(1),
    es: z.string().optional(),
    reasoningZhTW: z.string().optional(),
    reasoningEn: z.string().optional(),
    reasoningEs: z.string().optional(),
  }),
});

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const apiMode = resolveApiModeFromRequest(req, formData.get("apiMode"));
    const imageEntry = formData.get("image");
    const drinkName = String(formData.get("drinkName") ?? "").trim();
    const ingredients = String(formData.get("ingredients") ?? "").trim();
    const productCategory = parseProductCategory(
      String(formData.get("productCategory") ?? "auto")
    );

    const hasImage = imageEntry instanceof File && imageEntry.size > 0;
    if (!hasImage && !drinkName && !ingredients) {
      throw new GeminiApiError({
        message:
          "Please provide at least a product image, name, or ingredients to suggest names.",
        status: 400,
        retryable: false,
        code: "EMPTY_INPUT",
      });
    }

    const parts: Array<
      { inlineData: { data: string; mimeType: string } } | { text: string }
    > = [];

    if (hasImage && imageEntry instanceof File) {
      const { inlineData } = await fileToInlineData(imageEntry, "image");
      parts.push({ inlineData });
    }

    const promptText = buildSuggestNamePrompt({
      drinkName,
      ingredients,
      hasImage,
      productCategory,
    });
    parts.push({ text: promptText });

    const ai = getGeminiClient(apiMode);

    const { result: response } = await withModelFallback(
      getTextModelCandidates(apiMode),
      (model) =>
        ai.models.generateContent({
          model,
          contents: [{ role: "user", parts }],
          config: {
            responseMimeType: "application/json",
            temperature: 0.75,
          },
        }),
      { operationName: "suggest-name" }
    );

    const rawText = extractTextFromResponse(response);
    const parsed = SuggestNameOutputSchema.parse(extractJson<unknown>(rawText));

    const detectedProductCategory =
      productCategory === "beverage" || productCategory === "snack"
        ? productCategory
        : parsed.detectedProductCategory;

    const payload: SuggestNameResponse = {
      suggestions: parsed.suggestions.slice(0, 4),
      bilingualPrompt: parsed.bilingualPrompt,
      ...(detectedProductCategory ? { detectedProductCategory } : {}),
    };

    return NextResponse.json<SuggestNameResponse>(payload, { status: 200 });
  } catch (err) {
    return errorToApiResponse(err);
  }
}
