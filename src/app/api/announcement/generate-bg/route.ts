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
  resolveApiModeFromRequest,
  withModelFallback,
} from "@/lib/ai/gemini-client";
import { resizeTo4kSquareMasterPng } from "@/lib/ai/image-utils";
import { buildEnglishNormalizationPrompt } from "@/lib/ai/prompts";
import {
  buildBrandMotifsPromptBlock,
  parseGotchaMotifs,
  type CustomFeaturedMotif,
  type GotchaIllustrationMotifId,
} from "@/lib/brand/illustration-motifs";
import { listCustomBrandMotifs } from "@/lib/brand/custom-motifs-storage";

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
  "orlando-vintage": {
    labelEn: "Orlando Vintage Line-Art",
    labelZhTW: "奧蘭多在地復古手繪風",
    charactersAndPropsEn:
      "Warm cream (#F7F4EB) vintage editorial poster with a crisp double-line dark forest-green (#284B3E) ornamental inner frame with curved vintage corners, delicate hand-drawn sage-green tea leaf sprigs flanking the upper left and right margins, and a detailed vintage ink line-art + muted sage/terracotta watercolor wash illustration along the BOTTOM 30% depicting Orlando local landmarks: Lake Eola's iconic tiered fountain, the Orlando Ferris wheel, downtown skyline buildings, tropical palm trees, a cheering blank takeaway boba cup, and a dark forest-green wooden park signboard (100% BLANK of text).",
    paletteMoodEn:
      "Boutique editorial print palette on warm cream paper (#F7F4EB), accented with dark forest green (#284B3E), muted sage tea green (#4E8D7C), soft warm terracotta orange (#D97A4A), and fine charcoal-green ink linework.",
  },
  "hand-drawn-doodle": {
    labelEn: "Hand-Drawn Tea Doodle",
    labelZhTW: "手繪 Emoji 可愛茶飲插畫風",
    charactersAndPropsEn:
      "Warm cream (#F7F4EB) charming hand-drawn editorial poster framed along the outer left/right edges, upper corners, and BOTTOM 28% by expressive fine-ink doodles in sage green (#4E8D7C), dark forest green (#284B3E), and warm terracotta orange (#D97A4A): cute smiling boba milk tea cups with straws, a joyful waving round tapioca pearl character, a smiling green tea leaf mascot waving cheerfully, tiny terracotta hearts, golden 4-point sparkles, delicate botanical leaf sprigs, and cute blank speech bubbles (100% EMPTY of text).",
    paletteMoodEn:
      "Cheerful warm editorial stationery palette on soft warm cream (#F7F4EB), with sage green (#4E8D7C), dark forest green (#284B3E), terracotta orange (#D97A4A), warm butter yellow, and crisp hand-inked outlines.",
  },
  "new-year": {
    labelEn: "New Year's Eve & New Year's Day",
    labelZhTW: "跨年元旦派對插畫風",
    charactersAndPropsEn:
      "3–4 cohesive 3D-inspired Pixar/Disney New Year celebration elements framing ONLY the outer borders, bottom corners, and upper sky corners: (1) dazzling golden and champagne-sparkle midnight fireworks bursting gracefully in the upper-left and upper-right sky corners, (2) festive floating gold confetti ribbons and party streamers draping along the far outer margins, (3) cute smiling boba milk tea cups wearing celebratory gold party hats and happy tapioca pearl mascots clinking cups in the bottom-left and bottom-right corners, and (4) a charming ornate countdown clock accent tucked near one bottom corner. Keep the top-center logo zone and central announcement area luminous, clean, and uncluttered.",
    paletteMoodEn:
      "Luminous celebratory New Year storybook palette blending champagne gold, midnight festive teal (#234B45 / #4E8D7C), warm sparkler ivory, and joyful starry bokeh.",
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

const ORLANDO_VINTAGE_BG_SPECS: readonly BgVariantSpec[] = [
  {
    variantIndex: 0,
    styleLabel: "Lake Eola Fountain & Ferris Wheel Double-Border (Cream)",
    styleLabelZhTW: "伊奧拉湖噴泉＋摩天輪雙框復古版 (奶油紙底)",
    surfaceTone: "light",
    compositionDirectiveEn:
      "VARIANT 1 — CLASSIC ORLANDO DOUBLE-BORDER EDITORIAL: Flat warm cream paper (#F7F4EB) poster with an elegant thin dark forest-green (#284B3E) double-line inner border featuring curved vintage corners, delicate botanical tea leaf sprigs flanking the upper left and right sides, and a charming vintage ink line-art + soft sage/terracotta watercolor scene strictly along the BOTTOM 30% showing Lake Eola's tiered fountain at center, Orlando skyline & blank cheering boba cup on the left, and the iconic Ferris wheel, palm trees & a BLANK dark forest-green park sign on the right. Keep the entire TOP 65% pure flat spotless cream (#F7F4EB)!",
  },
  {
    variantIndex: 1,
    styleLabel: "Warm Terracotta Sunset & Orlando Palm Skyline (Cream)",
    styleLabelZhTW: "暖橘微光與奧蘭多棕櫚天際線版 (奶油紙底)",
    surfaceTone: "light",
    compositionDirectiveEn:
      "VARIANT 2 — PALM SUNSET EDITORIAL LINE-ART: Flat warm cream paper (#F7F4EB) poster with a refined vintage botanical border in dark forest green (#284B3E) and muted terracotta (#D97A4A) corner flourishes. Along the BOTTOM 30%, render delicate fine-pen vintage illustrations of Lake Eola fountain, swaying Florida palm trees, the Ferris wheel silhouetted against a whisper-soft peach-cream horizon, and two blank smiling boba cups clinking in the bottom corners. Keep the entire TOP 65% completely empty, flat, spotless warm cream (#F7F4EB)!",
  },
  {
    variantIndex: 2,
    styleLabel: "Minimalist Botanical Tea Sprigs & Lake Eola Vignette (Cream)",
    styleLabelZhTW: "極簡茶葉枝枒與伊奧拉湖素描版 (奶油紙底)",
    surfaceTone: "light",
    compositionDirectiveEn:
      "VARIANT 3 — AIRY BOTANICAL VINTAGE SKETCH: Ultra-clean warm cream (#F7F4EB) artisanal tea-shop print with delicate double-ruled forest-green border, graceful hand-drawn tea leaf sprigs tucking gently along the upper outer margins, and an airy fine-ink architectural sketch of Orlando's Lake Eola fountain, palm trees, Ferris wheel, and downtown skyline tucked neatly across the BOTTOM 28%. Keep the entire TOP 65% 100% spotless warm cream (#F7F4EB) for crisp editorial typography!",
  },
] as const;

const HAND_DRAWN_DOODLE_BG_SPECS: readonly BgVariantSpec[] = [
  {
    variantIndex: 0,
    styleLabel: "Mascot Trio & Playful Tea Doodles (Cream Editorial)",
    styleLabelZhTW: "珍珠、珍奶杯與茶葉三人組手繪版 (奶油紙底)",
    surfaceTone: "light",
    compositionDirectiveEn:
      "VARIANT 1 — KAWAII TEA MASCOT TRIO DOODLE: Clean flat warm cream (#F7F4EB) background with adorable hand-drawn ink & sage-green/terracotta (#4E8D7C / #D97A4A) editorial doodles: along the BOTTOM 28%, draw a cheerful waving round tapioca pearl buddy on the left, a happy smiling blank boba milk tea cup in the middle, and a joyful waving sage-green tea leaf mascot on the right; tuck tiny terracotta hearts, golden 4-point sparkles, dainty botanical tea leaf sprigs, a smiling yellow sun/emoji face, and 1–2 EMPTY blank speech bubbles along the far outer left/right edges and upper outer corners. Keep the ENTIRE TOP-CENTER 65% 100% spotless flat warm cream (#F7F4EB)!",
  },
  {
    variantIndex: 1,
    styleLabel: "Botanical Tea Leaf Garland & Boba Emoji Frame (Cream)",
    styleLabelZhTW: "手繪茶葉花環與可愛 Emoji 邊框版 (奶油紙底)",
    surfaceTone: "light",
    compositionDirectiveEn:
      "VARIANT 2 — WHIMSICAL EMOJI & BOTANICAL DOODLE FRAME: Clean flat warm cream (#F7F4EB) stationery poster framed strictly around the outer margins and bottom 28% with charming hand-drawn ink doodles in sage green (#4E8D7C), dark forest green (#284B3E), and terracotta orange (#D97A4A): cute smiling boba cups peeking from the bottom-left and bottom-right corners, dancing tapioca pearls, dainty tea leaf vines, floating terracotta hearts, golden sparkles, and cute blank speech bubbles. Keep the ENTIRE TOP-CENTER 65% completely clean, flat, empty warm cream (#F7F4EB)!",
  },
  {
    variantIndex: 2,
    styleLabel: "Warm Terracotta Sparkles & Cozy Cafe Doodles (Cream)",
    styleLabelZhTW: "暖橘星芒與療癒茶飲插畫版 (奶油紙底)",
    surfaceTone: "light",
    compositionDirectiveEn:
      "VARIANT 3 — WARM TERRACOTTA & SAGE CAFE DOODLE: Clean flat warm cream (#F7F4EB) poster decorated around the far outer edges and bottom 28% with lively hand-drawn ink illustrations: smiling iced boba milk tea cups, cheering tea leaf & tapioca pearl characters, playful terracotta-orange hearts and starbursts, sage tea leaf sprigs, and cute blank rounded speech bubbles (ZERO text inside bubbles). Keep the ENTIRE TOP-CENTER 65% pure flat spotless warm cream (#F7F4EB)!",
  },
] as const;

function isEditorialCreamTheme(theme: AnnouncementIllustrationTheme): boolean {
  return theme === "orlando-vintage" || theme === "hand-drawn-doodle";
}

function parseIllustrationTheme(raw: string): AnnouncementIllustrationTheme {
  const valid: AnnouncementIllustrationTheme[] = [
    "classic-boba",
    "orlando-vintage",
    "hand-drawn-doodle",
    "new-year",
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
    "You are an elite commercial storybook & editorial illustration art director for a modern boba tea brand.",
    "Convert the user's custom scene description into a clean, focused, ENGLISH illustration directive.",
    "CRITICAL RULES:",
    "1. `visualSceneEn` MUST faithfully use ONLY the cohesive characters, landmarks, boba mascots, doodles, or holiday props the user asked for—DO NOT add extra unrelated clutter.",
    "2. Explicitly arrange those elements around the OUTER LEFT/RIGHT EDGES, BOTTOM 28%–30% BAND, and UPPER-LEFT / UPPER-RIGHT CORNERS so the TOP-CENTER HEADER and CENTER TEXT CANVAS stay completely open and uncluttered for our overlaid official GOTCHA PNG logo and crisp typography!",
    "3. STRIP ALL TEXT, DATES, SIGNS WITH WORDS, AND STORE NOTICES from `visualSceneEn` (remove phrases like '公告12/24-12/26店休', 'ORLANDO FLORIDA', 'HI!', 'THANK YOU!', 'GOTCHA', '嗑茶', dates, or store hours) so the image generator NEVER paints words, letters, or logos.",
    "4. `paletteMoodEn`: Craft a cohesive color palette matching the user's exact custom scene, harmonized with GOTCHA signature teal (#4E8D7C), dark forest green (#284B3E), warm cream (#F7F4EB), or terracotta (#D97A4A).",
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
  brandMotifs?: GotchaIllustrationMotifId[];
  customMotifs?: readonly CustomFeaturedMotif[];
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
    brandMotifs = [],
    customMotifs = [],
  } = params;

  const recipe = THEME_RECIPES[theme];
  const editorialCream = isEditorialCreamTheme(theme);
  const motifsBlock = buildBrandMotifsPromptBlock(brandMotifs, {
    context: "announcement",
    styleHint: editorialCream ? "editorial-cream" : "storybook-3d",
    activeTheme: theme,
    customMotifs,
  });

  // For the two dedicated cream editorial/doodle presets (`orlando-vintage` & `hand-drawn-doodle`),
  // ALWAYS render the clean warm cream (#F7F4EB) editorial illustration aesthetic with top 65% clean
  // (never reverting to dark 3D Pixar storybook backgrounds).
  if (editorialCream) {
    const lines = [
      theme === "orlando-vintage"
        ? "ART STYLE & VISUAL QUALITY (BOUTIQUE EDITORIAL VINTAGE LINE-ART POSTER): Clean, refined flat-lay print editorial poster on solid warm cream paper (#F7F4EB) with delicate dark forest-green (#284B3E) fine-ink vintage line-art and muted sage-green (#4E8D7C) + soft warm terracotta (#D97A4A) watercolor washes. NO 3D CGI, NO dark backgrounds, NO photography mockups, NO paper shadows—pure 1:1 edge-to-edge cream editorial artwork."
        : "ART STYLE & VISUAL QUALITY (BOUTIQUE HAND-DRAWN EMOJI & TEA DOODLE POSTER): Charming, warm hand-drawn editorial stationery illustration on solid warm cream paper (#F7F4EB) with expressive fine dark-ink linework filled with soft sage green (#4E8D7C), dark forest green (#284B3E), warm terracotta orange (#D97A4A), and soft butter yellow. NO 3D CGI, NO dark backgrounds, NO photo mockups—pure 1:1 edge-to-edge cream editorial doodle artwork.",
      `PRIMARY EDITORIAL DESIGN (${recipe.labelEn}): ${recipe.charactersAndPropsEn}`,
      `COMPOSITION VARIANT: ${variant.compositionDirectiveEn}`,
      motifsBlock,
      "STRICT TOP-65% CLEAN CREAM CANVAS & 15%+ TOP-CENTER LOGO SAFE MARGIN RULE (MANDATORY): Reserve at least the TOP 15%–24% TOP-CENTER HEADER completely clean and unobstructed without drawing any brand logo, and leave the ENTIRE TOP 65% CENTER AREA pure, flat, spotless warm cream (#F7F4EB) free of characters, banners, megaphones, lines, or solid illustrations—our lossless two-layer Sharp engine programmatically composites the exact transparent GOTCHA PNG logo at top-center (with >= 6% top padding on every resized aspect ratio) and sharp dark forest-green (#284B3E) & warm terracotta (#D97A4A) editorial serif typography directly onto that clean cream space! Keep all major Orlando landmarks or doodle mascot trios anchored cleanly in the BOTTOM 28%–30% band (leaving the very bottom 5% clean for our Sharp dark forest-green #284B3E footer bar).",
      `COLOR PALETTE: ${recipe.paletteMoodEn}`,
      "STRICT ZERO-TEXT & ZERO-LOGO PROHIBITION (ABSOLUTE BRAND PROTECTION RULE): DO NOT draw, paint, write, or hallucinate ANY text, words, letters, numbers, dates, Chinese characters ('嗑茶' / '嚐茶'), brand names ('GOTCHA'), 'IMPORTANT ANNOUNCEMENT', 'ORLANDO FLORIDA', 'HI!', 'THANK YOU!', footer text, logos, emblems, or watermarks ANYWHERE in the image! Every park sign, speech bubble, boba cup, and top header must be 100% BLANK of text and logos—our server-side Sharp engine composites the exact verified transparent GOTCHA PNG logo and razor-sharp editorial typography separately with zero distortion.",
    ];

    if (revisionInstructionEn?.trim()) {
      lines.push(
        `USER ILLUSTRATION REVISION INSTRUCTION (HIGHEST PRIORITY): ${revisionInstructionEn.trim()}. Apply this exact adjustment while strictly preserving the warm cream (#F7F4EB) editorial illustration style, clean spotless top 65% canvas (including 15%+ top-center logo safe margin), and ZERO AI-drawn text or logos.`
      );
    }

    return lines.filter(Boolean).join("\n\n");
  }

  // STRICT PRIORITY RULE for Storybook/Custom themes: Whenever the user provides
  // ANY custom scene prompt, it is 100% the sole primary scene directive.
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
    motifsBlock,
    "LIVELY PERIMETER FRAMING + 15%+ TOP-CENTER LOGO SAFE MARGIN & CLEAN CENTER TEXT CANVAS (CRITICAL LAYOUT RULE): Limit the scene to 3–4 cohesive illustrated elements (never cram 8 objects into the middle!). Position ALL characters, boba mascots, sleighs, snowmen, and pine trees dynamically around the OUTER LEFT/RIGHT EDGES, BOTTOM CORNERS, and UPPER-LEFT / UPPER-RIGHT SKY CORNERS. Strictly reserve (1) a clean, uncluttered TOP-CENTER 15%–22% SAFE MARGIN without drawing any logo (our two-layer Sharp engine programmatically composites the exact transparent stacked white/primary GOTCHA PNG logo with >= 6% top padding on every resized aspect ratio) and (2) the CENTER 45% AREA completely clean, softly lit, and free of solid characters, tables, trees, or cluttered props—filled only with smooth glowing sky/atmosphere and gentle soft-focus bokeh so large overlaid announcement typography is crystal clear and effortless to read!",
    `COLOR HARMONY: ${paletteBlock} Harmonize naturally with GOTCHA brand palette anchors — Primary Teal ${GOTCHA_BRAND_PALETTE.primaryTeal.hex}, Charcoal ${GOTCHA_BRAND_PALETTE.charcoalGrey.hex}, and Crisp White ${GOTCHA_BRAND_PALETTE.pureWhite.hex} (preferred emphasis: ${selectedPaletteHex}).`,
    `POSTER CONTEXT: Commercial boba shop announcement ("${category}", mood "${tone}"). ${!hasCustomScene && bgPromptEn ? `Additional creative direction: ${bgPromptEn}` : ""}`,
    "STRICT ZERO-TEXT & ZERO-LOGO PROHIBITION (ABSOLUTE RULE): DO NOT draw, paint, write, or hallucinate ANY text, words, greeting letters, numbers, dates, Chinese characters, brand logos, cup labels with words, signs with writing, watermarks, or seals ANYWHERE in the illustration. Every boba cup, sign, and banner must be 100% blank of text—our lossless two-layer Sharp engine composites the exact official GOTCHA PNG logo and bold festive display typography onto every final resized canvas separately.",
  ];

  if (revisionInstructionEn?.trim()) {
    lines.push(
      `USER ILLUSTRATION REVISION INSTRUCTION (HIGHEST PRIORITY FIX): ${revisionInstructionEn.trim()}. Apply this exact adjustment while keeping the vibrant 3D-inspired Pixar/Disney storybook style, 3–4 cohesive perimeter elements, clean unobstructed 15%+ top-center logo safe margin & center 45% text canvas, and ZERO AI-drawn text or logos.`
    );
  }

  return lines.filter(Boolean).join("\n\n");
}

/**
 * POST /api/announcement/generate-bg
 * Generates 3 lively, distinct 4K (3840x3840) full-bleed 3D-inspired Pixar/Disney
 * storybook or warm cream editorial commercial beverage poster backgrounds with
 * optional blended GOTCHA brand illustration motifs and ZERO AI-drawn logos or text.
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
    const brandMotifs = parseGotchaMotifs(formData.get("brandMotifs"));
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

    const apiMode = resolveApiModeFromRequest(req, formData.get("apiMode"));
    const ai = getGeminiClient(apiMode);

    let translatedRevisionEn: string | undefined;
    let resolvedBgPromptEn = bgPromptEnInput;
    let resolvedCustomSceneEn = customSceneRaw;
    let customPaletteMoodEn: string | undefined;

    const needsOtherTranslation =
      (revisionInstruction && containsNonAscii(revisionInstruction)) ||
      (bgPromptEnInput && containsNonAscii(bgPromptEnInput));

    if (customSceneRaw) {
      const { result: sceneRes } = await withModelFallback(
        getTextModelCandidates(apiMode),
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
        getTextModelCandidates(apiMode),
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

    const activeBaseSpecs: readonly BgVariantSpec[] =
      theme === "orlando-vintage"
        ? ORLANDO_VINTAGE_BG_SPECS
        : theme === "hand-drawn-doodle"
          ? HAND_DRAWN_DOODLE_BG_SPECS
          : BG_VARIANT_SPECS;

    const specsToGenerate: BgVariantSpec[] =
      mode === "revise" && !isEditorialCreamTheme(theme)
        ? activeBaseSpecs.map((spec) => ({
            ...spec,
            surfaceTone:
              baseSurfaceToneRaw === "teal-dark" ? "teal-dark" : spec.surfaceTone,
          }))
        : [...activeBaseSpecs];

    const customMotifs = brandMotifs.some((m) => m.startsWith("featured:"))
      ? await listCustomBrandMotifs()
      : [];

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
          brandMotifs,
          customMotifs,
        });

        const parts: Array<
          { inlineData: { data: string; mimeType: string } } | { text: string }
        > = [];
        if (baseImageData) {
          parts.push({ inlineData: baseImageData.inlineData });
        }
        parts.push({ text: promptEn });

        const { result: response } = await withModelFallback(
          getImageModelCandidates(apiMode),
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
