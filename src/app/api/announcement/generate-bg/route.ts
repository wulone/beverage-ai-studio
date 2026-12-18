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
      "Joyful 3D-inspired Pixar/Disney storybook tea shop celebration with expressive smiling boba milk tea cups clinking and raising thick striped straws in the foreground edges, bouncy glossy brown tapioca pearl mascots leaping happily in midground, swirling lush green tea leaves, warm floating caramel sparkles, and sunlit golden bokeh across layered depth planes.",
    paletteMoodEn:
      "Warm creamy tea-shop storybook palette harmonized with GOTCHA signature teal green (#4E8D7C), toasted brown-sugar caramel, honey gold, soft sage, and sunlit milk cream.",
  },
  "christmas-winter": {
    labelEn: "Christmas & Winter Holiday",
    labelZhTW: "聖誕節慶插畫風",
    charactersAndPropsEn:
      "Magical 3D-inspired Pixar/Disney Christmas wonderland featuring a kindly, joyful Santa Claus flying across the glowing starry upper sky in a sleigh pulled by cheerful reindeer, snow-dusted pine trees and warm glowing cottages in the midground, twinkling golden fairy lights and swirling snowflakes in depth of field, and adorable expressive smiling boba milk tea cups wearing Santa hats with happy tapioca pearl mascots raising cups in celebration along the foreground left and right edges.",
    paletteMoodEn:
      "Rich cinematic Christmas storybook palette blending warm festive crimson red, snowy evergreen pine, GOTCHA brand teal (#4E8D7C), glowing amber fairy-light gold, and sparkling snow ivory.",
  },
  "thanksgiving-harvest": {
    labelEn: "Thanksgiving Harvest",
    labelZhTW: "感恩節慶插畫風",
    charactersAndPropsEn:
      "Warm 3D-inspired Pixar/Disney autumn harvest celebration featuring swirling crimson and golden-orange maple leaves sweeping dynamically across a golden sunset sky, rolling sunlit wheat hills and a cozy rustic red barn in the glowing midground, plump pumpkins and festive harvest baskets, and a cheerful smiling pilgrim turkey alongside expressive iced boba milk tea cups and happy pearl mascots celebrating in the foreground edges.",
    paletteMoodEn:
      "Rich golden autumn storybook palette with harvest pumpkin orange, burnt maple red, honey wheat gold, luminous sunset cream, and tasteful GOTCHA teal (#4E8D7C) accents.",
  },
  "halloween-spooky": {
    labelEn: "Halloween Spooky-Cute",
    labelZhTW: "萬聖節慶插畫風",
    charactersAndPropsEn:
      "Playful 3D-inspired Pixar/Disney spooky-cute Halloween night scene with a cute little witch soaring diagonally on her broomstick across a huge glowing golden full moon in the upper sky, playful fluttering bats and glowing magic sparkles across the twilight depth, and a friendly blushing white ghost, glowing jack-o'-lantern pumpkins, a smiling tapioca pearl mascot in a miniature witch hat, and joyful boba cups clinking glasses in the foreground edges.",
    paletteMoodEn:
      "Luminous twilight storybook Halloween palette with glowing pumpkin orange, enchanting midnight teal-indigo (#2A4B4A / #4E8D7C), warm golden moonlight, and whimsical violet highlights.",
  },
  "lunar-custom": {
    labelEn: "Custom Holiday / Lunar New Year",
    labelZhTW: "自訂節日元素 / 農曆新年",
    charactersAndPropsEn:
      "Joyful 3D-inspired Pixar/Disney festive celebration featuring glowing red-and-gold lanterns floating upward through auspicious swirling golden clouds, blooming plum and cherry blossoms drifting through shallow depth of field, and adorable smiling boba milk tea cups and cheerful tapioca pearl mascots celebrating energetically along the foreground left and right edges.",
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
      "VARIANT 1 — WARM DAYLIGHT / GOLDEN STORYBOOK: Sunlit golden-hour 3D-inspired Pixar/Disney storybook gouache poster with rich warm volumetric sunbeams, luminous soft amber-and-cream sky, joyful expressive characters arranged dynamically across upper sky action, layered midground scenery, and lively left/right foreground framing, bathed in sparkling golden bokeh and festive warmth.",
  },
  {
    variantIndex: 1,
    styleLabel: "Cozy GOTCHA Teal Starry Night & Fairy Lights (Teal Dark)",
    styleLabelZhTW: "GOTCHA 茶青星夜串燈 3D 版 (#4E8D7C 深底)",
    surfaceTone: "teal-dark",
    compositionDirectiveEn:
      "VARIANT 2 — COZY GOTCHA TEAL STARRY NIGHT WITH GLOWING FAIRY LIGHTS: Magical cinematic starry-night 3D-inspired Pixar/Disney storybook illustration steeped in rich GOTCHA signature teal (#4E8D7C) and deep emerald-midnight twilight skies. Warm glowing golden string fairy lights drape gracefully with shallow depth-of-field bokeh, moonlit rim lighting illuminates joyful airborne/background action and smiling foreground boba mascots, with a softly luminous calm night-sky pocket at top-center so a crisp white knockout GOTCHA logo shines effortlessly.",
  },
  {
    variantIndex: 2,
    styleLabel: "Lively Festive Party Close-Up 3D Poster (Dynamic Perspective)",
    styleLabelZhTW: "熱鬧節慶派對近景 3D 動感版 (生動視角)",
    surfaceTone: "light",
    compositionDirectiveEn:
      "VARIANT 3 — LIVELY FESTIVE PARTY CLOSE-UP: Energetic wide-angle 3D-inspired Pixar/Disney commercial tea-shop poster with joyful dynamic perspective—adorable expressive boba milk tea cups and cheerful pearl mascots raising/clinking drinks with big happy smiles from energetic foreground left and right angles, lively festive action sweeping across the upper background sky, sparkling snow/bokeh/sparkles floating through foreground and midground depth of field, and vivid high-contrast commercial poster polish.",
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
    "Convert the user's custom scene description into a vivid, richly layered ENGLISH 3D-storybook illustration directive.",
    "CRITICAL RULES:",
    "1. `visualSceneEn` MUST 100% faithfully include EVERY character, mascot, boba milk tea cup, tapioca pearl character, vehicle/sleigh, weather, trees/scenery, and joyful holiday mood mentioned in the user's custom input. Elevate it into dynamic multi-depth 3D-storybook visual storytelling (for example, placing flying characters/sleighs soaring across the upper sky, scenery/trees in midground, and cheerful boba/pearl mascots raising cups in lively foreground left/right framing—NEVER a stiff flat bottom row!).",
    "2. STRIP ALL TEXT, DATES, AND STORE NOTICES from `visualSceneEn` (remove phrases like '公告12/24-12/26店休', 'Closed Dec 24-26', store hours, or greeting text) so the image generator NEVER paints words, dates, or numbers.",
    "3. `paletteMoodEn`: Craft a vibrant, cinematic storybook color palette that naturally fits the user's exact custom scene (e.g., snowy festive crimson, pine green, starry teal, and warm golden lights for Santa & sleigh) harmonized with GOTCHA signature teal (#4E8D7C).",
    "4. If `revisionInstruction` is provided in Chinese or English, translate it accurately into clear English visual art direction.",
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
  // with a preset theme's hardcoded characters (such as Halloween witches/pumpkins
  // or Lunar New Year lanterns).
  const hasCustomScene = Boolean(customSceneEn.trim());

  const primarySceneBlock = hasCustomScene
    ? `PRIMARY VISUAL SCENE & CHARACTERS (100% USER CUSTOM PROMPT — ABSOLUTE TOP PRIORITY): Faithfully bring this exact user-requested scene, characters, boba mascots, holiday props, and festive setting to life: ${customSceneEn.trim()}. STRICTLY follow ONLY the user's custom scene—DO NOT inject or substitute unrelated preset holiday themes (no Halloween witches/pumpkins, no Thanksgiving turkeys, no Lunar New Year lanterns unless explicitly described above).`
    : `PRIMARY VISUAL SCENE & CHARACTERS (${recipe.labelEn}): ${recipe.charactersAndPropsEn}`;

  const paletteBlock =
    hasCustomScene && customPaletteMoodEn?.trim()
      ? customPaletteMoodEn.trim()
      : hasCustomScene
        ? "Rich, vibrant cinematic storybook color palette naturally matching the user's custom holiday scene, harmonized with GOTCHA signature teal (#4E8D7C), warm golden bokeh, and glowing festive highlights."
        : recipe.paletteMoodEn;

  const lines = [
    "ART STYLE & VISUAL QUALITY (COMMERCIAL 3D STORYBOOK POSTER): Vibrant 3D-inspired Pixar/Disney storybook gouache illustration, rich warm cinematic lighting, joyful expressive smiling characters, dynamic layered perspective (foreground, midground, background), sparkling golden bokeh and festive atmosphere, commercial tea shop poster quality. Full-bleed 1:1 square artwork extending seamlessly to all four edges with zero white borders, zero mockups, and zero flat clip-art look.",
    primarySceneBlock,
    `COMPOSITION & LIGHTING VARIANT: ${variant.compositionDirectiveEn}`,
    "DYNAMIC MULTI-DEPTH COMPOSITION (NOT STIFF BOTTOM-ROW STICKERS): Compose a lush, energetic, multi-layered 3D storybook scene with genuine depth across foreground, midground, and background! Use natural sky/upper-corner action (such as airborne festive characters, sweeping snow/sparkles, starry skies, glowing fairy lights, or floating ornaments) balanced with lively, expressive foreground boba mascots and holiday characters framing the left and right sides at varied scales and dynamic poses. DO NOT line characters up stiffly in a flat row along the bottom edge, and DO NOT leave a giant empty sterile void. Instead, keep ONLY (1) a softly harmonized top-center logo badge pocket and (2) a gently balanced center-lower focal zone so an overlaid GOTCHA logo and bold festive ribbon typography pop vividly over the rich living illustration.",
    `COLOR HARMONY: ${paletteBlock} Harmonize naturally with GOTCHA brand palette anchors — Primary Teal ${GOTCHA_BRAND_PALETTE.primaryTeal.hex}, Charcoal ${GOTCHA_BRAND_PALETTE.charcoalGrey.hex}, and Crisp White ${GOTCHA_BRAND_PALETTE.pureWhite.hex} (preferred emphasis: ${selectedPaletteHex}).`,
    `POSTER CONTEXT: Commercial boba shop announcement ("${category}", mood "${tone}"). ${!hasCustomScene && bgPromptEn ? `Additional creative direction: ${bgPromptEn}` : ""}`,
    "STRICT ZERO-TEXT & ZERO-LOGO PROHIBITION (ABSOLUTE RULE): DO NOT draw, paint, write, or hallucinate ANY text, words, greeting letters, numbers, dates, Chinese characters, brand logos, cup labels with words, signs with writing, watermarks, or seals ANYWHERE in the illustration. Every boba cup, sign, and banner must be 100% blank of text—our lossless Sharp engine composites the exact official GOTCHA PNG logo and bold festive display typography separately.",
  ];

  if (revisionInstructionEn?.trim()) {
    lines.push(
      `USER ILLUSTRATION REVISION INSTRUCTION (HIGHEST PRIORITY FIX): ${revisionInstructionEn.trim()}. Apply this exact adjustment while maintaining the vibrant 3D-inspired Pixar/Disney storybook gouache style, dynamic multi-depth composition, harmonized top-center logo & lower-center ribbon pockets, and ZERO AI-drawn text or logos.`
    );
  }

  return lines.filter(Boolean).join("\n\n");
}

/**
 * POST /api/announcement/generate-bg
 * Generates 3 lively, distinct 4K (3840x3840) full-bleed 3D-inspired Pixar/Disney
 * storybook commercial beverage poster backgrounds with strict 100% priority for
 * the user's custom scene prompt and ZERO AI-drawn logos or text.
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

    // ALWAYS translate & enrich customSceneRaw via Gemini when provided (stripping
    // dates/store notices so AI never paints text and always honors 100% of custom characters).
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
                temperature: mode === "revise" ? 0.6 : 0.88,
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
