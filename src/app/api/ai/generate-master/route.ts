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
  resolveApiModeFromRequest,
  withModelFallback,
} from "@/lib/ai/gemini-client";
import { resizeTo4kSquareMasterPng } from "@/lib/ai/image-utils";
import {
  KAWAII_HYBRID_MASTER_VARIANT_STYLES,
  buildEnglishNormalizationPrompt,
  buildMasterGraphicPrompt,
  buildMasterRevisionPrompt,
  buildRevisionDirectorPrompt,
  getMasterVariantStyles,
  isKawaiiHybridStyleText,
  parseProductCategory,
  type MasterVariantStyleSpec,
} from "@/lib/ai/prompts";
import { parseGotchaMotifs } from "@/lib/brand/illustration-motifs";
import { listCustomBrandMotifs } from "@/lib/brand/custom-motifs-storage";

export const runtime = "nodejs";
export const maxDuration = 300;

const ModeSchema = z.enum(["initial", "revise"]);

const NormalizedEnglishSchema = z.object({
  drinkNameEn: z.string().default(""),
  ingredientsEn: z.string().default(""),
  translatedRevisionEn: z.string().default(""),
});

const RevisionDirectorSchema = z.object({
  drinkNameEn: z.string().default(""),
  ingredientsEn: z.string().default(""),
  translatedRevisionEn: z.string().min(1),
  negativeConstraintsEn: z.string().default(""),
  variants: z
    .array(
      z.object({
        variantIndex: z.number().int().min(1).max(3).optional(),
        styleLabel: z.string().min(1),
        styleLabelZhTW: z.string().min(1),
        artDirectionEn: z.string().min(1),
      })
    )
    .min(1)
    .optional(),
});

const FALLBACK_REVISION_VARIANTS: readonly MasterVariantStyleSpec[] = [
  {
    variantIndex: 1,
    styleLabel: "Vibrant Hero Redesign",
    styleLabelZhTW: "明亮主角創意重塑",
    artDirectionEn:
      "Bright, luminous, energetic commercial campaign composition built 100% around the user's revised creative vision with crisp hero focus and zero unwanted dark tabletops or containers.",
  },
  {
    variantIndex: 2,
    styleLabel: "Dynamic Pop-Art Showcase",
    styleLabelZhTW: "活力繽紛動感舞台",
    artDirectionEn:
      "Dynamic, expressive advertising composition featuring playful depth, vibrant harmonious colors, and eye-catching motion accents strictly inside the central 60% safe zone.",
  },
  {
    variantIndex: 3,
    styleLabel: "Radiant Pastel Story World",
    styleLabelZhTW: "陽光粉彩主題世界",
    artDirectionEn:
      "Joyful, glowing commercial story world with airy highlights, clean color harmony, and charming visual details framing the untouched hero product.",
  },
];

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
    const brandMotifs = parseGotchaMotifs(formData.get("brandMotifs"));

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

    const apiMode = resolveApiModeFromRequest(req, formData.get("apiMode"));
    const ai = getGeminiClient(apiMode);

    // Ensure 100% pure English art direction before calling the image generation model.
    let drinkNameEn = drinkName;
    let ingredientsEn = ingredients;
    let translatedRevisionEn: string | undefined;
    let negativeConstraintsEn: string | undefined;
    let revisionVariantStyles: readonly MasterVariantStyleSpec[] | null = null;

    if (mode === "revise") {
      const directorPrompt = buildRevisionDirectorPrompt({
        drinkName,
        ingredients,
        revisionInstruction,
        productCategory,
      });

      const { result: dirResponse } = await withModelFallback(
        getTextModelCandidates(apiMode),
        (model) =>
          ai.models.generateContent({
            model,
            contents: directorPrompt,
            config: {
              responseMimeType: "application/json",
              temperature: 0.65,
            },
          }),
        { operationName: "revision-creative-director" }
      );

      const dirParsed = RevisionDirectorSchema.parse(
        extractJson<unknown>(extractTextFromResponse(dirResponse))
      );

      drinkNameEn = dirParsed.drinkNameEn.trim() || drinkNameEn;
      ingredientsEn = dirParsed.ingredientsEn.trim() || ingredientsEn;
      translatedRevisionEn =
        dirParsed.translatedRevisionEn.trim() || revisionInstruction;
      negativeConstraintsEn = dirParsed.negativeConstraintsEn.trim() || undefined;

      // If the user activated the Kawaii Japanese Mascot & Photo-Real Hybrid preset,
      // guarantee the 3 curated Japanese watercolor/gouache mascot variations!
      if (
        isKawaiiHybridStyleText(revisionInstruction) ||
        isKawaiiHybridStyleText(translatedRevisionEn)
      ) {
        revisionVariantStyles = KAWAII_HYBRID_MASTER_VARIANT_STYLES;
      } else {
        const parsedVariants = dirParsed.variants ?? [];
        revisionVariantStyles = ([1, 2, 3] as const).map((idx) => {
          const matched =
            parsedVariants.find((v) => v.variantIndex === idx) ??
            parsedVariants[idx - 1];
          const fallback = FALLBACK_REVISION_VARIANTS[idx - 1];
          return {
            variantIndex: idx,
            styleLabel: matched?.styleLabel?.trim() || fallback.styleLabel,
            styleLabelZhTW:
              matched?.styleLabelZhTW?.trim() || fallback.styleLabelZhTW,
            artDirectionEn:
              matched?.artDirectionEn?.trim() || fallback.artDirectionEn,
          };
        });
      }
    } else if (containsNonAscii(drinkName) || containsNonAscii(ingredients)) {
      const normPrompt = buildEnglishNormalizationPrompt({
        drinkName,
        ingredients,
        revisionInstruction: "",
      });

      const { result: normResponse } = await withModelFallback(
        getTextModelCandidates(apiMode),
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
    }

    // CRITICAL FIX: ALWAYS generate from the clean, background-free 4K transparent cutout ONLY.
    const cutoutData = await fileToInlineData(cutoutEntry, "cutoutImage");

    const imageModelCandidates = getImageModelCandidates(apiMode);
    const variantStyles: readonly MasterVariantStyleSpec[] =
      mode === "revise" && revisionVariantStyles
        ? revisionVariantStyles
        : getMasterVariantStyles(
            productCategory,
            `${drinkNameEn} ${ingredientsEn} ${atmosphereEn}`
          );

    const customMotifs = brandMotifs.some((m) => m.startsWith("featured:"))
      ? await listCustomBrandMotifs()
      : [];

    // Generate all 3 commercial visual variants in parallel with retry & model fallback protection.
    const variants: GeneratedMasterVariantDTO[] = await Promise.all(
      variantStyles.map(async (variant) => {
        const promptEn =
          mode === "revise"
            ? buildMasterRevisionPrompt({
                variant,
                translatedRevisionEn:
                  translatedRevisionEn || revisionInstruction,
                negativeConstraintsEn,
                drinkNameEn,
                ingredientsEn,
                includeCopy,
                copyEn,
                copyLanguage,
                productCategory,
                brandMotifs,
                customMotifs,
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
                brandMotifs,
                customMotifs,
              });

        const parts: Array<
          { inlineData: { data: string; mimeType: string } } | { text: string }
        > = [{ inlineData: cutoutData.inlineData }, { text: promptEn }];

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
