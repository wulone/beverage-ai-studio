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
      "Adorable hand-drawn smiling boba milk tea cups with thick striped straws and glossy brown tapioca pearls, happy bouncy round tapioca pearl characters waving cheerfully, and playful smiling green tea-leaf mascots surrounded by lush watercolor botanical tea leaves, soft cream swirls, and sparkling stars framing the bottom corners and left/right edges.",
    paletteMoodEn:
      "Warm creamy tea-shop watercolor palette harmonized with GOTCHA signature teal green (#4E8D7C), toasted brown-sugar caramel, honey gold, soft sage, and warm milk cream.",
  },
  "christmas-winter": {
    labelEn: "Christmas & Winter Holiday",
    labelZhTW: "聖誕節慶插畫風",
    charactersAndPropsEn:
      "Festive hand-drawn holiday tea-shop wonderland featuring a jolly smiling Santa Claus waving, a cute blushing reindeer with a red nose, a cozy golden roasted turkey feast platter, smiling gingerbread cookies, striped red-and-white candy canes, cheerful snowmen with scarves, pine boughs with holly berries, and adorable smiling boba milk tea cups wearing miniature Santa hats framed along the lower perimeter and outer edges under warm twinkling golden fairy lights and gentle falling snowflakes.",
    paletteMoodEn:
      "Cozy storybook Christmas palette blending warm festive crimson red, evergreen pine, GOTCHA brand teal (#4E8D7C), glowing amber fairy-light gold, and snowy cream.",
  },
  "thanksgiving-harvest": {
    labelEn: "Thanksgiving Harvest",
    labelZhTW: "感恩節慶插畫風",
    charactersAndPropsEn:
      "Charming hand-drawn autumn harvest illustration featuring a cheerful smiling pilgrim turkey wearing a buckled hat, swirling crimson and golden-orange maple leaves, plump pumpkins and gourds, bundles of golden wheat fields, a cozy rustic red barn tucked along the distant horizon line at the lower edge, and a cute smiling iced boba milk tea cup sitting happily in the bottom corner.",
    paletteMoodEn:
      "Warm golden autumn storybook palette with harvest pumpkin orange, burnt maple red, honey wheat gold, cozy sky cream, and tasteful GOTCHA teal (#4E8D7C) accents.",
  },
  "halloween-spooky": {
    labelEn: "Halloween Spooky-Cute",
    labelZhTW: "萬聖節慶插畫風",
    charactersAndPropsEn:
      "Charming spooky-cute hand-drawn Halloween tea-shop night scene featuring a friendly blushing white ghost holding a boba straw, a cute little witch flying on a broomstick near the outer side edge, glowing smiling carved jack-o'-lantern pumpkins, a happy bouncy tapioca pearl mascot wearing a miniature purple witch hat, playful bats, candy corn, and a cheerful smiling boba cup along the bottom corners beneath a warm glowing golden full moon and twinkling stars.",
    paletteMoodEn:
      "Playful twilight storybook Halloween palette with luminous pumpkin orange, cozy midnight indigo-teal (#2A4B4A / #4E8D7C), warm moonlight cream, and whimsical violet highlights.",
  },
  "lunar-custom": {
    labelEn: "Lunar New Year / Custom Holiday",
    labelZhTW: "農曆新年 / 自訂節日插畫風",
    charactersAndPropsEn:
      "Joyful hand-drawn festive tea-shop celebration featuring glowing red-and-gold lanterns, auspicious swirling golden clouds, delicate blooming cherry and plum blossoms, cheerful lucky charms, and adorable smiling boba milk tea cups and happy tapioca pearl mascots celebrating warmly along the bottom and outer edges.",
    paletteMoodEn:
      "Festive celebratory storybook palette combining auspicious vermilion red, warm champagne gold, soft blossom pink, creamy parchment, and GOTCHA signature teal (#4E8D7C) highlights.",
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
    styleLabel: "Sunny Storybook Gouache Poster (Light Sky)",
    styleLabelZhTW: "暖陽手繪水彩繪本插畫版 (明亮淺底)",
    surfaceTone: "light",
    compositionDirectiveEn:
      "Vibrant hand-painted gouache and colored-pencil children's picture-book illustration. Soft luminous warm pastel/cream sky occupying the top 22% and center-middle open space, while cheerful mascots, cute smiling boba cups, and festive characters gather playfully across the lower 30% foreground and bottom-left/bottom-right corners looking happily upward, framed by delicate hand-drawn garlands along the left and right outer edges.",
  },
  {
    variantIndex: 1,
    styleLabel: "Cozy GOTCHA Teal Fairy-Light Edition (Teal Dark)",
    styleLabelZhTW: "GOTCHA 茶青星光夜色插畫版 (#4E8D7C 深底)",
    surfaceTone: "teal-dark",
    compositionDirectiveEn:
      "Enchanting cozy storybook night/evening illustration anchored in rich GOTCHA signature teal-green (#4E8D7C) and deep twilight teal skies. Warm golden twinkling string fairy lights drape gracefully along the very top outer corners (keeping the top-center 22% uncluttered for a crisp white knockout logo) while animated cute boba cups and festive characters celebrate with glowing lanterns/warm highlights around the bottom foreground and outer side borders.",
  },
  {
    variantIndex: 2,
    styleLabel: "Playful Boutique Flyer Illustration (Dynamic Poses)",
    styleLabelZhTW: "活潑手搖店節慶海報插畫版 (生動角色構圖)",
    surfaceTone: "light",
    compositionDirectiveEn:
      "Lively, charming illustrated Taiwanese boba boutique flyer with crisp hand-inked linework and joyful warm watercolor shading. Characters strike dynamic, playful poses—peeking joyfully from the left and right margins and celebrating along the bottom scene with whimsical floating sparkles, petals, or snowflakes—while keeping a generous, calm, brightly lit negative space across the top 22% header sky and central message area.",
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
    "You are an expert commercial children's storybook & boba shop illustration art director.",
    "Convert the user's input into vivid, richly detailed ENGLISH visual illustration directives for an image generation model.",
    "CRITICAL RULES:",
    "1. For `visualSceneEn`: Faithfully include EVERY character, mascot, boba drink, holiday prop, weather element, scenery, and joyful mood mentioned in the user's custom scene. Enrich it into vivid hand-drawn gouache/storybook visual details.",
    "2. STRIP ALL TEXT/DATES/ANNOUNCEMENT NOTICES from `visualSceneEn` (for example, remove phrases like '公告12/24-12/26店休', 'Closed Dec 24-26', 'BUY 1 GET 1', store hours, or titles) so the image generator NEVER tries to paint words or numbers onto the artwork.",
    "3. For `paletteMoodEn`: Suggest a cohesive, vibrant storybook color palette that naturally matches the user's custom scene (for example, snowy festive crimson/pine/gold for Santa & sleigh, warm autumn amber for Thanksgiving, twilight purple/orange for Halloween) harmonized with GOTCHA signature teal (#4E8D7C).",
    "4. If `extraDirection` or `revisionInstruction` is provided in Chinese or English, translate it into concise, clear English visual instructions.",
    `User Custom Scene Input: ${JSON.stringify(params.customSceneRaw)}`,
    `Extra Art Direction Input: ${JSON.stringify(params.bgPromptEnInput)}`,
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
  prioritizeCustomScene: boolean;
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
    prioritizeCustomScene,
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
  const useCustomAsPrimary =
    Boolean(customSceneEn.trim()) &&
    (theme === "lunar-custom" || prioritizeCustomScene);

  const primarySceneBlock = useCustomAsPrimary
    ? `PRIMARY VISUAL SCENE & CHARACTERS (STRICT USER CUSTOM DIRECTIVE — TOP PRIORITY): Illustrate these exact user-requested characters, boba mascots, holiday props, and scenery in an adorable, vibrant hand-drawn cartoon storybook style: ${customSceneEn.trim()}. Follow this user scene faithfully—do NOT substitute or inject unrelated holiday motifs (such as pumpkins, turkeys, or lanterns) unless explicitly requested above.`
    : [
        customSceneEn.trim()
          ? `PRIMARY USER SCENE & MASCOT ELEMENTS (TOP PRIORITY): Faithfully illustrate these exact requested characters, holiday props, and details in an adorable hand-drawn cartoon storybook style: ${customSceneEn.trim()}.`
          : "",
        `SUPPORTING THEME STYLE (${recipe.labelEn}): ${recipe.charactersAndPropsEn}`,
      ]
        .filter(Boolean)
        .join("\n\n");

  const paletteBlock =
    useCustomAsPrimary && customPaletteMoodEn?.trim()
      ? customPaletteMoodEn.trim()
      : useCustomAsPrimary
        ? "Vibrant, joyful storybook illustration color palette naturally matching the user's requested holiday/scene, harmonized gracefully with GOTCHA brand colors."
        : recipe.paletteMoodEn;

  const lines = [
    "TASK: Create a vibrant, charming, full-bleed 1:1 square HAND-DRAWN BOBA & TEA SHOP CARTOON/STORYBOOK ILLUSTRATION POSTER BACKGROUND (NO plain sterile white border frames!).",
    primarySceneBlock,
    `ILLUSTRATION STYLE & COMPOSITION VARIANT: ${variant.compositionDirectiveEn}`,
    `COLOR HARMONY: ${paletteBlock} Harmonize gracefully with GOTCHA brand colors — Primary Teal ${GOTCHA_BRAND_PALETTE.primaryTeal.hex}, Charcoal ${GOTCHA_BRAND_PALETTE.charcoalGrey.hex}, and Crisp White ${GOTCHA_BRAND_PALETTE.pureWhite.hex} (accent preference: ${selectedPaletteHex}).`,
    `POSTER CONTEXT: Store announcement category "${category}", mood "${tone}". ${bgPromptEn ? `Additional creative direction: ${bgPromptEn}` : ""}`,
    "OPEN HEADER & MESSAGE BANNER NEGATIVE SPACE (CRITICAL LAYOUT RULE): Frame the richly illustrated cartoon characters, boba cups, mascots, and festive props along the LOWER 30% FOREGROUND, BOTTOM CORNERS, and OUTER LEFT/RIGHT EDGES. Deliberately keep (1) the TOP 22% sky/header area and (2) the CENTER-MIDDLE horizontal message area calm, softly shaded, and completely uncluttered so an overlaid brand logo and bold ribbon banner pop with high contrast.",
    "STRICT ZERO-TEXT & ZERO-LOGO PROHIBITION (ABSOLUTE RULE): DO NOT draw, paint, write, or hallucinate ANY text, words, greeting letters, numbers, dates, Chinese characters, brand logos, cup labels with words, signs with writing, watermarks, or seals ANYWHERE in the illustration. Every cup and sign must be 100% blank of letters—our lossless Sharp engine composites the exact official GOTCHA PNG logo and display typography separately.",
    "PRINT & MULTI-CROP QUALITY: Rich editorial storybook gouache/watercolor texture, warm inviting lighting, crisp charming character expressions, full-bleed artwork extending smoothly to all four edges with zero white borders, zero mockups, and zero device frames.",
  ];

  if (revisionInstructionEn?.trim()) {
    lines.push(
      `USER ILLUSTRATION REVISION INSTRUCTION (HIGHEST PRIORITY FIX): ${revisionInstructionEn.trim()}. Apply this exact adjustment while keeping the rich hand-drawn boba storybook style, uncluttered top 22% header & center message area, and ZERO AI-drawn text or logos.`
    );
  }

  return lines.filter(Boolean).join("\n\n");
}

/**
 * POST /api/announcement/generate-bg
 * Generates 3 lively, distinct 4K (3840x3840) full-bleed hand-drawn Boba &
 * Festive Holiday Cartoon Illustration backgrounds with clean top 22% header
 * & uncluttered center message banner space, and ZERO AI-drawn logos or text.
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
    const prioritizeCustomScene =
      String(formData.get("prioritizeCustomScene") ?? "").trim() === "true" ||
      (theme === "lunar-custom" && Boolean(customSceneRaw));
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

    // Translate custom scene prompt into vivid visual-only English (stripping dates/notice words)
    // and translate any non-ASCII atmosphere/revision instructions.
    let translatedRevisionEn: string | undefined;
    let resolvedBgPromptEn = bgPromptEnInput;
    let resolvedCustomSceneEn = customSceneRaw;
    let customPaletteMoodEn: string | undefined;

    const shouldTranslateCustomScene =
      Boolean(customSceneRaw) &&
      (containsNonAscii(customSceneRaw) || prioritizeCustomScene);
    const needsOtherTranslation =
      (revisionInstruction && containsNonAscii(revisionInstruction)) ||
      (bgPromptEnInput && containsNonAscii(bgPromptEnInput));

    if (shouldTranslateCustomScene) {
      const { result: sceneRes } = await withModelFallback(
        getTextModelCandidates(),
        (model) =>
          ai.models.generateContent({
            model,
            contents: buildCustomSceneTranslationPrompt({
              customSceneRaw,
              bgPromptEnInput,
              revisionInstruction,
            }),
            config: {
              responseMimeType: "application/json",
              temperature: 0.25,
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
      if (bgPromptEnInput && parsed.extraDirectionEn.trim()) {
        resolvedBgPromptEn = parsed.extraDirectionEn.trim();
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
          prioritizeCustomScene,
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
