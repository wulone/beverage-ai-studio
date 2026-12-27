import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { AtmosphereResponse, StudioTemperature } from "@/types/studio";
import {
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
  buildAtmospherePrompt,
  parseProductCategory,
} from "@/lib/ai/prompts";

export const runtime = "nodejs";
export const maxDuration = 300;

const TemperatureSchema = z.enum(["cold", "hot", "auto"]);

const AtmosphereOutputSchema = z.object({
  detectedProductCategory: z.enum(["beverage", "snack"]).optional(),
  bilingualPrompt: z.object({
    zhTW: z.string().min(1),
    en: z.string().min(1),
    reasoningZhTW: z.string().optional(),
    reasoningEn: z.string().optional(),
  }),
  detectedTemperature: z.enum(["cold", "hot"]),
  trendNotesZhTW: z.string().min(1),
  trendNotesEn: z.string().min(1),
});

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const apiMode = resolveApiModeFromRequest(req, formData.get("apiMode"));
    const imageEntry = formData.get("image");
    const drinkName = String(formData.get("drinkName") ?? "").trim();
    const ingredients = String(formData.get("ingredients") ?? "").trim();
    const userAtmosphere = String(formData.get("userAtmosphere") ?? "").trim();
    const productCategory = parseProductCategory(
      String(formData.get("productCategory") ?? "auto")
    );
    const rawTemp = String(formData.get("temperature") ?? "auto")
      .trim()
      .toLowerCase();

    const parsedTemp = TemperatureSchema.safeParse(rawTemp);
    const temperature: StudioTemperature = parsedTemp.success
      ? parsedTemp.data
      : "auto";

    const hasImage = imageEntry instanceof File && imageEntry.size > 0;
    const parts: Array<
      { inlineData: { data: string; mimeType: string } } | { text: string }
    > = [];

    if (hasImage && imageEntry instanceof File) {
      const { inlineData } = await fileToInlineData(imageEntry, "image");
      parts.push({ inlineData });
    }

    const promptText = buildAtmospherePrompt({
      drinkName,
      ingredients,
      userAtmosphere,
      temperature,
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
            temperature: 0.7,
          },
        }),
      { operationName: "atmosphere" }
    );

    const rawText = extractTextFromResponse(response);
    const parsed = AtmosphereOutputSchema.parse(extractJson<unknown>(rawText));

    // Strictly honor explicit user cold/hot override when not in auto mode.
    const detectedTemperature: "cold" | "hot" =
      temperature === "cold" || temperature === "hot"
        ? temperature
        : parsed.detectedTemperature;

    const detectedProductCategory =
      productCategory === "beverage" || productCategory === "snack"
        ? productCategory
        : parsed.detectedProductCategory;

    const payload: AtmosphereResponse = {
      bilingualPrompt: parsed.bilingualPrompt,
      detectedTemperature,
      ...(detectedProductCategory ? { detectedProductCategory } : {}),
      trendNotesZhTW: parsed.trendNotesZhTW,
      trendNotesEn: parsed.trendNotesEn,
    };

    return NextResponse.json<AtmosphereResponse>(payload, { status: 200 });
  } catch (err) {
    return errorToApiResponse(err);
  }
}
