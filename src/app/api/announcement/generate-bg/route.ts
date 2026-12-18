import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  GOTCHA_BRAND_PALETTE,
  type AnnouncementBgVariantDTO,
  type AnnouncementIllustrationTheme,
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

interface ThemeIllustrationRecipe {
  labelEn: string;
  labelZhTW: string;
  charactersAndPropsEn: string;
  paletteMoodEn: string;
}

const THEME_RECIPES: Record<
  AnnouncementIllustrationTheme,
  ThemeIllustrationRecipe
> = {
  "classic-boba": {
    labelEn: "Classic Boba Mascot Everyday",
    labelZhTW: "日常可愛手搖插畫風",
    charactersAndPropsEn:
      "3–4 cohesive 3D-inspired Pixar/Disney storybook tea-shop elements framing ONLY the outer left/right edges and bottom corners: (1) two expressive smiling boba milk tea cups with thick straws clinking happily in the bottom-left and bottom-right corners, (2) cheerful bouncy brown tapioca pearl mascots peeking from the outer side borders, and (3) airy watercolor green tea leaves and soft golden sparkles arching around the outer upper corners.",
    paletteMoodEn:
      "Warm creamy tea-shop storybook palette harmonized with GOTCHA signature teal green (#4E8D7C), toasted brown-sugar caramel, honey gold, soft sage, and sunlit milk cream.",
  },
  "christmas-winter": {
    labelEn: "Christmas & Winter Holiday",
    labelZhTW: "聖誕節慶插畫風",
    charactersAndPropsEn:
      "3–4 cohesive 3D-inspired Pixar/Disney Christmas storybook elements framing ONLY the outer borders, bottom corners, and upper sky corners: (1) a kindly joyful Santa Claus riding a reindeer sleigh soaring across the upper-left and upper-right starry sky corners, (2) snow-dusted evergreen pine trees framing the far left and far right outer edges, (3) a cute smiling boba milk tea cup wearing a Santa hat and a cheerful tapioca pearl mascot celebrating in the bottom-left and bottom-right corners, and (4) delicate falling snowflakes and warm twinkling fairy lights along the outer perimeter. NO tables, NO banquet food piles, NO objects in the center.",
    paletteMoodEn:
      "Rich cinematic Christmas storybook palette blending warm festive crimson red, snowy evergreen pine, GOTCHA brand teal (#4E8D7C), glowing amber fairy-light gold, and sparkling snow ivory.",
  },
  "thanksgiving-harvest": {
    labelEn: "Thanksgiving Harvest",
    labelZhTW: "感恩節慶插畫風",
    charactersAndPropsEn:
      "3–4 cohesive 3D-inspired Pixar/Disney autumn harvest elements framing ONLY the outer edges and bottom corners: (1) swirling crimson and golden-orange maple leaves sweeping around the upper-left and upper-right corners, (2) plump pumpkins and golden wheat bundles tucked in the bottom-left corner, (3) a cheerful smiling pilgrim turkey alongside an iced boba milk tea cup in the bottom-right corner, and (4) warm golden sunlit haze across the clean open center.",
    paletteMoodEn:
      "Rich golden autumn storybook palette with harvest pumpkin orange, burnt maple red, honey wheat gold, luminous sunset cream, and tasteful GOTCHA teal (#4E8D7C) accents.",
  },
  "halloween-spooky": {
    labelEn: "Halloween Spooky-Cute",
    labelZhTW: "萬聖節慶插畫風",
    charactersAndPropsEn:
      "3–4 cohesive 3D-inspired Pixar/Disney spooky-cute Halloween elements framing ONLY the outer edges and corners: (1) a cute little witch soaring on a broomstick near the upper-right moonlit corner with tiny playful bats, (2) glowing smiling jack-o'-lantern pumpkins tucked along the far bottom-left edge, (3) a friendly blushing white ghost and smiling boba cup with a tapioca pearl in a witch hat celebrating in the bottom-right corner, and (4) dreamy twilight starlight across the clean open center.",
    paletteMoodEn:
      "Luminous twilight storybook Halloween palette with glowing pumpkin orange, enchanting midnight teal-indigo (#2A4B4A / #4E8D7C), warm golden moonlight, and whimsical violet highlights.",
  },
  "lunar-custom": {
    labelEn: "Custom Holiday / Lunar New Year",
    labelZhTW: "自訂節日元素 / 農曆新年",
    charactersAndPropsEn:
      "3–4 cohesive 3D-inspired Pixar/Disney festive celebration elements framing ONLY the outer edges and corners: (1) glowing red-and-gold lanterns hanging gracefully in the upper-left and upper-right corners, (2) delicate blooming plum blossom branches framing the far left and right margins, and (3) smiling boba milk tea cups and happy tapioca pearl mascots celebrating in the bottom-left and bottom-right corners.",
    paletteMoodEn:
      "Festive celebratory storybook palette combining auspicious vermilion red, warm champagne gold, soft blossom pink, glowing lantern amber, and GOTCHA signature teal (#4E8D7C) highlights.",
  },
};

interface BgVariantSpec {
  variantIndex: 0 | 1 | 2;
  styleLabel: string;
  styleLabelZhTW: string;
  surfaceTone: AnnouncementSurfaceTone;
  compositionDirectiveEn: string;
}

const BG_VARIANT_SPECS: readonly BgVariantSpec[] = [
  {
    variantIndex: 0,
    styleLabel: "Warm Daylight / Golden Storybook 3D Poster (Light)",
    styleLabelZhTW: "暖陽童話 3D 繪本海報版 (明亮金光)",
    surfaceTone: "light",
    compositionDirectiveEn:
      "VARIANT 1 — WARM DAYLIGHT / GOLDEN STORYBOOK: Sunlit golden-hour 3D-inspired Pixar/Disney storybook gouache poster with a clean, softly luminous warm cream-and-gold central sky canvas (top-center 18% and center 45% completely unobstructed), while 3–4 joyful expressive characters and festive boba mascots dynamically frame the outer left/right borders, upper sky corners, and bottom corners with sparkling golden bokeh.",
  },
  {
    variantIndex: 1,
    styleLabel: "Cozy GOTCHA Teal Starry Night & Fairy Lights (Teal Dark)",
    styleLabelZhTW: "GOTCHA 茶青星夜串燈 3D 版 (#4E8D7C 深底)",
    surfaceTone: "teal-dark",
    compositionDirectiveEn:
      "VARIANT 2 — COZY GOTCHA TEAL STARRY NIGHT WITH GLOWING FAIRY LIGHTS: Magical cinematic starry-night 3D-inspired Pixar/Disney storybook poster steeped in rich GOTCHA signature teal (#4E8D7C) and deep emerald twilight. Keep the top-center 18% header and center 45% night sky calm, softly glowing, and completely free of solid objects so white logo & bold poster text pop effortlessly, while warm fairy lights drape along the upper outer corners and 3–4 expressive characters & smiling boba mascots celebrate along the outer left/right edges and bottom corners.",
  },
  {
    variantIndex: 2,
    styleLabel: "Lively Festive Corner Framing 3D Poster (Playful Perspective)",
    styleLabelZhTW: "活潑邊框角色 3D 派對版 (清晰中心文案區)",
    surfaceTone: "light",
    compositionDirectiveEn:
      "VARIANT 3 — LIVELY FESTIVE CORNER FRAMING: Energetic 3D-inspired Pixar/Disney commercial tea-shop poster with expressive close-up smiling boba cups and cheerful mascots peeking and raising drinks playfully from the far left, far right, and bottom corners, plus dynamic sky action tucked into the upper-left and upper-right corners—deliberately opening a bright, clean, serene central 45% text canvas and top-center 18% logo sky with dreamy soft bokeh.",
  },
] as const;

function parseIllustrationTheme(raw: string): AnnouncementIllustrationTheme {
  const valid: AnnouncementIllustrationTheme[] = [
    "classic-boba",
    "christmas-winter",
    "thanksgiving-harvest",
    "halloween-spooky",
    "lunar-custom",
  ];
  return valid.includes(raw as AnnouncementIllustrationTheme)
    ? (raw as AnnouncementIllustrationTheme)
    : "classic-boba";
}

function buildCustomSceneTranslationPrompt(params: {
  customSceneRaw: string;
  bgPromptEnInput: string;
  revisionInstruction: string;
}): string {
  return [
    "You are an elite Pixar/Disney-inspired commercial storybook art director for a modern boba tea brand.",
    "Convert the user's custom scene description into a clean, focused, richly layered ENGLISH 3D-storybook illustration directive.",
    "CRITICAL RULES:",
    "1. `visualSceneEn` MUST faithfully use ONLY the 3–4 cohesive characters, boba mascots, holiday props, and weather/trees the user asked for—DO NOT add extra unrelated clutter like banquet tables, turkey platters, or 8 random objects.",
    "2. Explicitly arrange those 3–4 elements around the OUTER LEFT/RIGHT EDGES, BOTTOM CORNERS, and UPPER-LEFT / UPPER-RIGHT SKY CORNERS (e.g., flying Santa sleigh gliding through the upper sky corners, snow-dusted pine trees framing the far outer sides, smiling boba & tapioca mascots celebrating in the bottom-left and bottom-right corners) so the TOP-CENTER 18% and CENTER 45% stay completely open, softly lit, and uncluttered for overlaid logo and large announcement typography!",
    "3. STRIP ALL TEXT, DATES, AND STORE NOTICES from `visualSceneEn` (remove phrases like '公告12/24-12/26店休', 'Closed Dec 24-26', store hours, or greeting text) so the image generator NEVER paints words, dates, or numbers.",
    "4. `paletteMoodEn`: Craft a vibrant, cinematic storybook color palette matching the user's exact custom scene, harmonized with GOTCHA signature teal (#4E8D7C).",
    "5. If `revisionInstruction` is provided in Chinese or English, translate it accurately into clear English visual art direction.",
    `User Custom Scene Input: ${JSON.stringify(params.customSceneRaw)}`,
    `Optional Extra Art Direction: ${JSON.stringify(params.bgPromptEnInput)}`,
    `Revision Instruction Input: ${JSON.stringify(params.revisionInstruction)}`,
    "Respond ONLY with valid JSON matching this exact schema (no markdown fences):",
    JSON.stringify(
      {
        visualSceneEn: "string",
        paletteMoodEn: "string",
        extraDirectionEn: "string",
        translatedRevisionEn: "string",
      },
      null,
      2
    ),
  ].join("\n\n");
}

function buildIllustrationBgPrompt(params: {
  theme: AnnouncementIllustrationTheme;
  variant: BgVariantSpec;
  category: string;
  tone: string;
  customSceneEn: string;
  customPaletteMoodEn?: string;
  bgPromptEn: string;
  selectedPaletteHex: string;
  revisionInstructionEn?: string;
}): string {
  const {
    theme,
    variant,
    category,
    tone,
    customSceneEn,
    customPaletteMoodEn,
    bgPromptEn,
    selectedPaletteHex,
    revisionInstructionEn,
  } = params;

  const recipe = THEME_RECIPES[theme];
  // STRICT PRIORITY RULE: Whenever the user provides ANY custom scene prompt,
  // it is 100% the sole primary scene directive—NEVER override or pollute it
  // with a preset theme's hardcoded characters.
  const hasCustomScene = Boolean(customSceneEn.trim());

  const primarySceneBlock = hasCustomScene
    ? `PRIMARY VISUAL SCENE & CHARACTERS (100% USER CUSTOM PROMPT — ABSOLUTE TOP PRIORITY): Faithfully illustrate ONLY these user-requested 3–4 cohesive characters, boba mascots, and scenery: ${customSceneEn.trim()}. STRICTLY follow ONLY the user's custom scene—DO NOT add unrelated preset themes or extra clutter (no banquet tables, no random extra toys/food piles).`
    : `PRIMARY VISUAL SCENE & CHARACTERS (${recipe.labelEn}): ${recipe.charactersAndPropsEn}`;

  const paletteBlock =
    hasCustomScene && customPaletteMoodEn?.trim()
      ? customPaletteMoodEn.trim()
      : hasCustomScene
        ? "Rich, vibrant cinematic storybook color palette naturally matching the user's custom holiday scene, harmonized with GOTCHA signature teal (#4E8D7C), warm golden bokeh, and glowing festive highlights."
        : recipe.paletteMoodEn;

  const lines = [
    "ART STYLE & VISUAL QUALITY (COMMERCIAL 3D STORYBOOK POSTER): Vibrant 3D-inspired Pixar/Disney storybook gouache illustration, rich warm cinematic lighting, joyful expressive smiling characters, dynamic layered perspective (foreground corners, midground side framing, dreamy background sky), sparkling golden bokeh and festive atmosphere, commercial tea shop poster quality. Full-bleed 1:1 square artwork extending seamlessly to all four edges with zero white borders, zero mockups, and zero flat clip-art look.",
    primarySceneBlock,
    `COMPOSITION & LIGHTING VARIANT: ${variant.compositionDirectiveEn}`,
    "LIVELY PERIMETER FRAMING + CLEAN CENTER TEXT CANVAS (CRITICAL LAYOUT RULE): Limit the scene to 3–4 cohesive illustrated elements (never cram 8 objects into the middle!). Position ALL characters, boba mascots, sleighs, snowmen, and pine trees dynamically around the OUTER LEFT/RIGHT EDGES, BOTTOM CORNERS, and UPPER-LEFT / UPPER-RIGHT SKY CORNERS. Keep (1) the TOP-CENTER 18% HEADER AREA (for the GOTCHA logo) and (2) the CENTER 45% AREA completely clean, softly lit, and free of solid characters, tables, trees, or cluttered props—filled only with smooth glowing sky/atmosphere and gentle soft-focus bokeh so large overlaid announcement typography is crystal clear and effortless to read!",
    `COLOR HARMONY: ${paletteBlock} Harmonize naturally with GOTCHA brand palette anchors — Primary Teal ${GOTCHA_BRAND_PALETTE.primaryTeal.hex}, Charcoal ${GOTCHA_BRAND_PALETTE.charcoalGrey.hex}, and Crisp White ${GOTCHA_BRAND_PALETTE.pureWhite.hex} (preferred emphasis: ${selectedPaletteHex}).`,
    `POSTER CONTEXT: Commercial boba shop announcement ("${category}", mood "${tone}"). ${!hasCustomScene && bgPromptEn ? `Additional creative direction: ${bgPromptEn}` : ""}`,
    "STRICT ZERO-TEXT & ZERO-LOGO PROHIBITION (ABSOLUTE RULE): DO NOT draw, paint, write, or hallucinate ANY text, words, greeting letters, numbers, dates, Chinese characters, brand logos, cup labels with words, signs with writing, watermarks, or seals ANYWHERE in the illustration. Every boba cup, sign, and banner must be 100% blank of text—our lossless Sharp engine composites the exact official GOTCHA PNG logo and bold festive display typography separately.",
  ];

  if (revisionInstructionEn?.trim()) {
    lines.push(
      `USER ILLUSTRATION REVISION INSTRUCTION (HIGHEST PRIORITY FIX): ${revisionInstructionEn.trim()}. Apply this exact adjustment while keeping the vibrant 3D-inspired Pixar/Disney storybook style, 3–4 cohesive perimeter elements, clean unobstructed top-center 18% & center 45% text canvas, and ZERO AI-drawn text or logos.`
    );
  }

  return lines.filter(Boolean).join("\n\n");
}

/**
 * POST /api/announcement/generate-bg
 * Generates 3 lively, distinct 4K (3840x3840) full-bleed 3D-inspired Pixar/Disney
 * storybook commercial beverage poster backgrounds with 3–4 cohesive perimeter
 * elements, clean top-center 18% & center 45% text canvas, 100% custom prompt
 * priority, and ZERO AI-drawn logos or text.
 */
export async function POST(req: NextRequest): Promise<Response> {
  try {
    const formData = await req.formData();
    const mode = String(formData.get("mode") ?? "initial").trim();
    const theme = parseIllustrationTheme(
      String(formData.get("illustrationTheme") ?? "classic-boba").trim()
    );
    const customSceneRaw = String(
      formData.get("customScenePrompt") ?? ""
    ).trim();
    const category = String(formData.get("category") ?? "holiday-hours").trim();
    const tone = String(formData.get("tone") ?? "festive-editorial").trim();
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

    let translatedRevisionEn: string | undefined;
    let resolvedBgPromptEn = bgPromptEnInput;
    let resolvedCustomSceneEn = customSceneRaw;
    let customPaletteMoodEn: string | undefined;

    const needsOtherTranslation =
      (revisionInstruction && containsNonAscii(revisionInstruction)) ||
      (bgPromptEnInput && containsNonAscii(bgPromptEnInput));

    if (customSceneRaw) {
      const { result: sceneRes } = await withModelFallback(
        getTextModelCandidates(),
        (model) =>
          ai.models.generateContent({
            model,
            contents: buildCustomSceneTranslationPrompt({
              customSceneRaw,
              bgPromptEnInput: "",
              revisionInstruction,
            }),
            config: {
              responseMimeType: "application/json",
              temperature: 0.3,
            },
          }),
        { operationName: "announcement-custom-scene-translate" }
      );

      const parsed = z
        .object({
          visualSceneEn: z.string().default(""),
          paletteMoodEn: z.string().default(""),
          extraDirectionEn: z.string().default(""),
          translatedRevisionEn: z.string().default(""),
        })
        .parse(extractJson<unknown>(extractTextFromResponse(sceneRes)));

      if (parsed.visualSceneEn.trim()) {
        resolvedCustomSceneEn = parsed.visualSceneEn.trim();
      }
      if (parsed.paletteMoodEn.trim()) {
        customPaletteMoodEn = parsed.paletteMoodEn.trim();
      }
      if (revisionInstruction) {
        translatedRevisionEn =
          parsed.translatedRevisionEn.trim() || revisionInstruction;
      }
    } else if (needsOtherTranslation) {
      const { result: normRes } = await withModelFallback(
        getTextModelCandidates(),
        (model) =>
          ai.models.generateContent({
            model,
            contents: buildEnglishNormalizationPrompt({
              ingredients:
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
          ingredientsEn: z.string().default(""),
          translatedRevisionEn: z.string().default(""),
        })
        .parse(extractJson<unknown>(extractTextFromResponse(normRes)));

      if (bgPromptEnInput && containsNonAscii(bgPromptEnInput)) {
        resolvedBgPromptEn = parsed.ingredientsEn.trim() || bgPromptEnInput;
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
        const promptEn = buildIllustrationBgPrompt({
          theme,
          variant: spec,
          category,
          tone,
          customSceneEn: resolvedCustomSceneEn,
          customPaletteMoodEn,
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
                temperature: mode === "revise" ? 0.6 : 0.85,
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
