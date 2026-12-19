import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type {
  GenerateMasterMode,
  GenerateMasterResponse,
  GeneratedMasterVariantDTO,
} from "@/types/studio";
import {
  GeminiApiError,
  containsNonAscii,
  errorToApiResponse,
  extractImageFromResponse,
  extractJson,
  extractTextFromResponse,
  fileToInlineData,
  getGeminiClient,
  getImageModelCandidates,
  getTextModelCandidates,
  withModelFallback,
} from "@/lib/ai/gemini-client";
import { resizeTo4kSquareMasterPng } from "@/lib/ai/image-utils";
import {
  buildEnglishNormalizationPrompt,
  buildMasterGraphicPrompt,
  buildMasterRevisionPrompt,
  getMasterVariantStyles,
  parseProductCategory,
} from "@/lib/ai/prompts";

export const runtime = "nodejs";
export const maxDuration = 300;

const ModeSchema = z.enum(["initial", "revise"]);

const NormalizedEnglishSchema = z.object({
  drinkNameEn: z.string().default(""),
  ingredientsEn: z.string().default(""),
  translatedRevisionEn: z.string().default(""),
});

function isImageConfigUnsupportedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const lower = msg.toLowerCase();
  return (
    lower.includes("imageconfig") ||
    lower.includes("image_config") ||
    lower.includes("aspectratio") ||
    lower.includes("aspect_ratio")
  );
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();

    const cutoutEntry = formData.get("cutoutImage");
    if (!(cutoutEntry instanceof File)) {
      throw new GeminiApiError({
        message: 'Missing required "cutoutImage" file in multipart/form-data.',
        status: 400,
        retryable: false,
        code: "MISSING_CUTOUT_IMAGE",
      });
    }

    const drinkName = String(formData.get("drinkName") ?? "").trim();
    const ingredients = String(formData.get("ingredients") ?? "").trim();
    const atmosphereEn = String(formData.get("atmosphereEn") ?? "").trim();
    const productCategory = parseProductCategory(
      String(formData.get("productCategory") ?? "auto")
    );
    const includeCopy =
      String(formData.get("includeCopy") ?? "false").toLowerCase() === "true";
    const copyEn = String(
      formData.get("copyText") ?? formData.get("copyEn") ?? ""
    ).trim();
    const rawCopyLang = String(formData.get("copyLanguage") ?? "en").trim();
    const copyLanguage =
      rawCopyLang === "es" || rawCopyLang === "en-es" || rawCopyLang === "en-zh"
        ? rawCopyLang
        : "en";

    const rawMode = String(formData.get("mode") ?? "initial")
      .trim()
      .toLowerCase();
    const parsedMode = ModeSchema.safeParse(rawMode);
    if (!parsedMode.success) {
      throw new GeminiApiError({
        message: 'Invalid "mode". Expected "initial" or "revise".',
        status: 400,
        retryable: false,
        code: "INVALID_MODE",
      });
    }
    const mode: GenerateMasterMode = parsedMode.data;

    const baseVariantEntry = formData.get("baseVariantImage");
    const hasBaseVariantImage =
      baseVariantEntry instanceof File && baseVariantEntry.size > 0;
    const revisionInstruction = String(
      formData.get("revisionInstruction") ?? ""
    ).trim();

    if (mode === "revise" && !revisionInstruction) {
      throw new GeminiApiError({
        message:
          'A non-empty "revisionInstruction" is required when mode is "revise".',
        status: 400,
        retryable: false,
        code: "MISSING_REVISION_INSTRUCTION",
      });
    }

    const ai = getGeminiClient();

    // Ensure 100% pure English inputs before calling the image generation model.
    let drinkNameEn = drinkName;
    let ingredientsEn = ingredients;
    let translatedRevisionEn: string | undefined;

    const needsEnglishNormalization =
      (mode === "revise" && revisionInstruction.length > 0) ||
      containsNonAscii(drinkName) ||
      containsNonAscii(ingredients);

    if (needsEnglishNormalization) {
      const normPrompt = buildEnglishNormalizationPrompt({
        drinkName,
        ingredients,
        revisionInstruction: mode === "revise" ? revisionInstruction : "",
      });

      const { result: normResponse } = await withModelFallback(
        getTextModelCandidates(),
        (model) =>
          ai.models.generateContent({
            model,
            contents: normPrompt,
            config: {
              responseMimeType: "application/json",
              temperature: 0.25,
            },
          }),
        { operationName: "normalize-master-english" }
      );

      const normParsed = NormalizedEnglishSchema.parse(
        extractJson<unknown>(extractTextFromResponse(normResponse))
      );

      drinkNameEn = normParsed.drinkNameEn.trim() || drinkNameEn;
      ingredientsEn = normParsed.ingredientsEn.trim() || ingredientsEn;
      if (mode === "revise") {
        translatedRevisionEn =
          normParsed.translatedRevisionEn.trim() || revisionInstruction;
      }
    }

    const cutoutData = await fileToInlineData(cutoutEntry, "cutoutImage");
    const baseVariantData =
      mode === "revise" && hasBaseVariantImage && baseVariantEntry instanceof File
        ? await fileToInlineData(baseVariantEntry, "baseVariantImage")
        : null;

    const imageModelCandidates = getImageModelCandidates();
    const variantStyles = getMasterVariantStyles(
      productCategory,
      `${drinkNameEn} ${ingredientsEn} ${atmosphereEn}`
    );

    // Generate all 3 commercial visual variants in parallel with retry & model fallback protection.
    const variants: GeneratedMasterVariantDTO[] = await Promise.all(
      variantStyles.map(async (variant) => {
        const promptEn =
          mode === "revise"
            ? buildMasterRevisionPrompt({
                variant,
                translatedRevisionEn:
                  translatedRevisionEn || revisionInstruction,
                drinkNameEn,
                ingredientsEn,
                atmosphereEn,
                includeCopy,
                copyEn,
                copyLanguage,
                hasBaseVariantImage: Boolean(baseVariantData),
                productCategory,
              })
            : buildMasterGraphicPrompt({
                variant,
                drinkNameEn,
                ingredientsEn,
                atmosphereEn,
                includeCopy,
                copyEn,
                copyLanguage,
                productCategory,
              });

        const parts: Array<
          { inlineData: { data: string; mimeType: string } } | { text: string }
        > = [{ inlineData: cutoutData.inlineData }];

        if (baseVariantData) {
          parts.push({ inlineData: baseVariantData.inlineData });
        }
        parts.push({ text: promptEn });

        const { result: response } = await withModelFallback(
          imageModelCandidates,
          async (imageModel) => {
            try {
              return await ai.models.generateContent({
                model: imageModel,
                contents: [{ role: "user", parts }],
                config: {
                  responseModalities: ["IMAGE", "TEXT"],
                  imageConfig: {
                    aspectRatio: "1:1",
                  },
                },
              });
            } catch (err) {
              // Fallback gracefully if a configured image model rejects imageConfig.
              if (isImageConfigUnsupportedError(err)) {
                return await ai.models.generateContent({
                  model: imageModel,
                  contents: [{ role: "user", parts }],
                  config: {
                    responseModalities: ["IMAGE", "TEXT"],
                  },
                });
              }
              throw err;
            }
          },
          { operationName: `generate-master-v${variant.variantIndex}` }
        );

        const extracted = extractImageFromResponse(response);
        const master4k = await resizeTo4kSquareMasterPng(extracted.buffer);

        return {
          variantIndex: variant.variantIndex,
          styleLabel: variant.styleLabel,
          styleLabelZhTW: variant.styleLabelZhTW,
          imageBase64: master4k.buffer.toString("base64"),
          mimeType: master4k.mimeType,
          promptEn,
        };
      })
    );

    const payload: GenerateMasterResponse = {
      variants,
      ...(translatedRevisionEn ? { translatedRevisionEn } : {}),
    };

    return NextResponse.json<GenerateMasterResponse>(payload, { status: 200 });
  } catch (err) {
    return errorToApiResponse(err);
  }
}
