import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  GOTCHA_BRAND_PALETTE,
  type AnnouncementBgVariantDTO,
  type AnnouncementSurfaceTone,
  type GenerateAnnouncementBgResponse,
} from "@/types/announcement";
import {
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
import { buildEnglishNormalizationPrompt } from "@/lib/ai/prompts";

export const runtime = "nodejs";
export const maxDuration = 300;

interface BgVariantSpec {
  variantIndex: 0 | 1 | 2;
  styleLabel: string;
  styleLabelZhTW: string;
  surfaceTone: AnnouncementSurfaceTone;
  directionEn: string;
}

const BG_VARIANT_SPECS: readonly BgVariantSpec[] = [
  {
    variantIndex: 0,
    styleLabel: "Warm Tea-House Paper & Teal Botanical Frame",
    styleLabelZhTW: "溫潤茶韻紙感 × 茶青綠植物邊框 (淺底)",
    surfaceTone: "light",
    directionEn:
      "Refined warm off-white cotton archival paper background (#FAF8F5) framed exclusively around the outer perimeter (outer 20% border margin) with delicate watercolor tea-leaf botanical accents, soft dappled morning window shadows, and ultra-thin minimalist geometric lines in GOTCHA Brand Teal (#4E8D7C) and subtle Charcoal Grey (#595757). The central 60% Safe Zone is completely open, calm, bright, and uncluttered negative space.",
  },
  {
    variantIndex: 1,
    styleLabel: "Signature GOTCHA Teal Editorial Frame",
    styleLabelZhTW: "GOTCHA 品牌茶青綠旗艦深色版 (#4E8D7C)",
    surfaceTone: "teal-dark",
    directionEn:
      "Luxurious matte editorial backdrop anchored in GOTCHA Primary Brand Teal/Green (#4E8D7C) with gentle tonal radial depth, subtle organic tea-leaf shadow silhouettes softly grazing the far outer corners, and delicate crisp white (#FFFFFF) / warm champagne hairline ornamental corner borders strictly within the outer 20% edge margin. The central 60% Safe Zone is smooth, calm, deep matte #4E8D7C negative space optimized for crisp pure white knockout logo and white typography.",
  },
  {
    variantIndex: 2,
    styleLabel: "Modern Architectural Stone & Charcoal Minimal",
    styleLabelZhTW: "現代岩紋 × 炭灰茶綠極簡商務版 (淺底)",
    surfaceTone: "light",
    directionEn:
      "Contemporary luxury architectural light limestone and fine linen backdrop (#F5F5F3) with sculptural soft studio side-lighting, minimalist modernist framing blocks and thin botanical sprig shadows in Charcoal Grey (#595757) and GOTCHA Brand Teal (#4E8D7C) positioned strictly along the outer 20% edges. The central 60% Safe Zone remains clean, airy, bright negative space ready for programmatic logo and copy compositing.",
  },
] as const;

function buildAnnouncementBgPrompt(params: {
  variant: BgVariantSpec;
  category: string;
  tone: string;
  bgPromptEn: string;
  selectedPaletteHex: string;
  revisionInstructionEn?: string;
}): string {
  const {
    variant,
    category,
    tone,
    bgPromptEn,
    selectedPaletteHex,
    revisionInstructionEn,
  } = params;

  const lines = [
    "TASK: Generate a luxury 1:1 square commercial announcement BACKGROUND PLATE & DECORATIVE BORDER FRAME ONLY for a modern Taiwanese craft tea brand.",
    "STRICT ZERO-TEXT & ZERO-LOGO PROHIBITION (CRITICAL — ABSOLUTE RULE): DO NOT draw, write, paint, emboss, or hallucinate ANY text, letters, numbers, Chinese characters, seals, stamps, logos, trademarks, watermarks, or brand marks ANYWHERE on the canvas. The image must be 100% pure graphic background and outer decorative framing with ZERO characters or emblems.",
    `BRAND COLOR HARMONY: Strictly harmonize the palette with GOTCHA official brand colors — Primary Brand Teal/Green ${GOTCHA_BRAND_PALETTE.primaryTeal.hex}, Secondary Charcoal Grey ${GOTCHA_BRAND_PALETTE.charcoalGrey.hex}, and Crisp Pure White ${GOTCHA_BRAND_PALETTE.pureWhite.hex} (preferred emphasis: ${selectedPaletteHex}).`,
    `ANNOUNCEMENT CONTEXT & MOOD: Category "${category}", visual tone "${tone}". ${bgPromptEn ? `Art direction: ${bgPromptEn}` : ""}`,
    `VARIANT VISUAL DIRECTION: ${variant.directionEn}`,
    "60% CENTRAL SAFE-ZONE NEGATIVE SPACE RULE (CRITICAL): Keep all decorative botanical elements, shadows, frames, and textures strictly in the outer 20% perimeter bleed so the entire central 60% square remains calm, clean, low-noise negative space with uniform contrast. Because this 1:1 4K canvas will be center-cropped into extreme landscape (16:9, 1.91:1) and portrait (9:16, 4:5) ratios, the outer edges must extend seamlessly with zero hard cutoffs or awkward borders.",
    "QUALITY: Ultra-crisp commercial editorial print & digital advertising finish, subtle natural studio grain, zero artifacts, zero mockups, zero device frames.",
  ];

  if (revisionInstructionEn?.trim()) {
    lines.push(
      `USER BACKGROUND REVISION INSTRUCTION (HIGHEST PRIORITY): ${revisionInstructionEn.trim()}. Apply this refinement while strictly preserving ZERO text, ZERO logos, and generous clean negative space in the central 60% Safe Zone.`
    );
  }

  return lines.filter(Boolean).join("\n\n");
}

/**
 * POST /api/announcement/generate-bg
 * Generates 3 distinct 4K (3840x3840) Safe-Margin announcement background plates
 * harmonized with GOTCHA's #4E8D7C & #595757 brand palette, with ZERO AI-drawn
 * logos or typography. Supports both initial generation and background revision.
 */
export async function POST(req: NextRequest): Promise<Response> {
  try {
    const formData = await req.formData();
    const mode = String(formData.get("mode") ?? "initial").trim();
    const category = String(formData.get("category") ?? "store-notice").trim();
    const tone = String(formData.get("tone") ?? "warm-minimal").trim();
    const bgPromptEnInput = String(formData.get("bgPromptEn") ?? "").trim();
    const selectedPaletteHex = String(
      formData.get("selectedPaletteHex") ??
        GOTCHA_BRAND_PALETTE.primaryTeal.hex
    ).trim();
    const revisionInstruction = String(
      formData.get("revisionInstruction") ?? ""
    ).trim();
    const baseVariantImageEntry = formData.get("baseVariantImage");
    const baseSurfaceToneRaw = String(
      formData.get("baseSurfaceTone") ?? "light"
    ).trim();

    const ai = getGeminiClient();

    // Auto-translate Traditional Chinese revision or atmosphere notes to English
    let translatedRevisionEn: string | undefined;
    let resolvedBgPromptEn = bgPromptEnInput;

    if (
      (revisionInstruction && containsNonAscii(revisionInstruction)) ||
      (bgPromptEnInput && containsNonAscii(bgPromptEnInput))
    ) {
      const { result: normRes } = await withModelFallback(
        getTextModelCandidates(),
        (model) =>
          ai.models.generateContent({
            model,
            contents: buildEnglishNormalizationPrompt({
              drinkName:
                bgPromptEnInput && containsNonAscii(bgPromptEnInput)
                  ? bgPromptEnInput
                  : undefined,
              revisionInstruction:
                revisionInstruction && containsNonAscii(revisionInstruction)
                  ? revisionInstruction
                  : undefined,
            }),
            config: {
              responseMimeType: "application/json",
              temperature: 0.2,
            },
          }),
        { operationName: "announcement-bg-translate" }
      );

      const parsed = z
        .object({
          drinkNameEn: z.string().default(""),
          translatedRevisionEn: z.string().default(""),
        })
        .parse(extractJson<unknown>(extractTextFromResponse(normRes)));

      if (bgPromptEnInput && containsNonAscii(bgPromptEnInput)) {
        resolvedBgPromptEn = parsed.drinkNameEn.trim() || bgPromptEnInput;
      }
      if (revisionInstruction && containsNonAscii(revisionInstruction)) {
        translatedRevisionEn =
          parsed.translatedRevisionEn.trim() || revisionInstruction;
      }
    } else if (revisionInstruction) {
      translatedRevisionEn = revisionInstruction;
    }

    const baseImageData =
      mode === "revise" &&
      baseVariantImageEntry instanceof File &&
      baseVariantImageEntry.size > 0
        ? await fileToInlineData(baseVariantImageEntry, "baseVariantImage")
        : null;

    const specsToGenerate: BgVariantSpec[] =
      mode === "revise"
        ? BG_VARIANT_SPECS.map((spec) => ({
            ...spec,
            surfaceTone:
              baseSurfaceToneRaw === "teal-dark" ? "teal-dark" : spec.surfaceTone,
          }))
        : [...BG_VARIANT_SPECS];

    const variantPromises = specsToGenerate.map(
      async (spec): Promise<AnnouncementBgVariantDTO> => {
        const promptEn = buildAnnouncementBgPrompt({
          variant: spec,
          category,
          tone,
          bgPromptEn: resolvedBgPromptEn,
          selectedPaletteHex,
          revisionInstructionEn: translatedRevisionEn,
        });

        const parts: Array<
          { inlineData: { data: string; mimeType: string } } | { text: string }
        > = [];
        if (baseImageData) {
          parts.push({ inlineData: baseImageData.inlineData });
        }
        parts.push({ text: promptEn });

        const { result: response } = await withModelFallback(
          getImageModelCandidates(),
          (model) =>
            ai.models.generateContent({
              model,
              contents: [{ role: "user", parts }],
              config: {
                responseModalities: ["IMAGE", "TEXT"],
                imageConfig: { aspectRatio: "1:1" },
                ...(mode === "revise" ? { temperature: 0.55 } : {}),
              },
            }),
          { operationName: `announcement-bg-v${spec.variantIndex}` }
        );

        const extracted = extractImageFromResponse(response);
        const master4k = await resizeTo4kSquareMasterPng(extracted.buffer);

        return {
          variantIndex: spec.variantIndex,
          styleLabel: spec.styleLabel,
          styleLabelZhTW: spec.styleLabelZhTW,
          surfaceTone: spec.surfaceTone,
          imageBase64: master4k.buffer.toString("base64"),
          mimeType: master4k.mimeType,
          promptEn,
        };
      }
    );

    const variants = await Promise.all(variantPromises);

    const payload: GenerateAnnouncementBgResponse = {
      variants,
      ...(translatedRevisionEn ? { translatedRevisionEn } : {}),
    };

    return NextResponse.json<GenerateAnnouncementBgResponse>(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return errorToApiResponse(err);
  }
}
