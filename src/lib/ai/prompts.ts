import type {
  CopywritingRequest,
  CustomFeaturedMotif,
  GotchaIllustrationMotifId,
  MasterVariantIndex,
  PosterCopyLanguage,
  ProductCategory,
  StudioTemperature,
  VideoAspectRatio,
  VideoMotionPreset,
} from "@/types/studio";
import { buildBrandMotifsPromptBlock } from "@/lib/brand/illustration-motifs";

export function parseProductCategory(raw?: string | null): ProductCategory {
  const normalized = (raw ?? "auto").trim().toLowerCase();
  if (normalized === "beverage" || normalized === "snack") {
    return normalized;
  }
  return "auto";
}

function inferSnackFromText(text: string): boolean {
  const lower = text.toLowerCase();
  const snackHints = [
    "egg tart",
    "tart",
    "蛋塔",
    "蛋撻",
    "har gow",
    "shrimp dumpling",
    "dumpling",
    "dim sum",
    "蝦餃",
    "燒賣",
    "港點",
    "點心",
    "waffle",
    "鬆餅",
    "sushi",
    "壽司",
    "roll",
    "cake",
    "蛋糕",
    "pastry",
    "croissant",
    "可頌",
    "dessert",
    "甜點",
    "布丁",
    "pudding",
    "mochi",
    "麻糬",
    "bun",
    "包",
    "steamer",
    "蒸籠",
    "toast",
    "吐司",
    "cookie",
    "餅乾",
    "macaron",
    "tiramisu",
    "scone",
    "muffin",
    "brownie",
  ];
  return snackHints.some((k) => lower.includes(k));
}

export function resolveEffectiveCategory(
  category?: ProductCategory,
  contextText?: string
): "beverage" | "snack" {
  if (category === "snack") return "snack";
  if (category === "beverage") return "beverage";
  if (contextText && inferSnackFromText(contextText)) return "snack";
  return "beverage";
}

/* ========================================================================== */
/* Step 1: Commercial Beverage & Food/Snack Cutout Prompt (English ONLY)      */
/* ========================================================================== */

export interface CutoutPromptOptions {
  productCategory?: ProductCategory;
  revisionInstructionEn?: string;
  hasPreviousCutout?: boolean;
  revisionNonce?: string;
}

/**
 * Strict English-only background removal prompt for Nano Banana.
 * - Beverage mode: cup-only isolation with zero coaster/shadow on pure #FFFFFF.
 * - Snack / Dim Sum / Pastry mode: isolates the hero food item (and its immediate
 *   integral presentation vessel such as a bamboo steamer basket or delicate pastry
 *   liner if directly cradling the food) on pure #FFFFFF while preserving flaky
 *   pastry layers, translucent dim sum skin, waffle grids, and sushi textures.
 * - Auto mode: smartly handles either a beverage cup or a food/snack item cleanly.
 */
export function buildCutoutPrompt(options: CutoutPromptOptions = {}): string {
  const category = parseProductCategory(options.productCategory);
  const revision = options.revisionInstructionEn?.trim();
  const nonce = options.revisionNonce?.trim();

  let lines: string[];

  if (category === "snack") {
    lines = [
      "TASK: Precision commercial food, pastry, dim sum, and dessert product cutout and background removal.",
      "FOOD & INTEGRAL VESSEL EXTRACTION (CRITICAL): Extract the hero food/snack item cleanly — such as egg tarts, shrimp dumplings (har gow), waffles, sushi rolls, cakes, or artisan pastries — keeping its immediate integral presentation vessel ONLY if directly cradling or baking the food (such as a bamboo steamer basket holding dim sum, a delicate fluted paper/foil pastry tart liner, or a minimalist ceramic dish directly beneath sushi). COMPLETELY REMOVE and discard cluttered restaurant backgrounds, extra side dishes, chopsticks, menus, wooden/marble tabletops, hands, napkins, reflections, and dark cast shadows.",
      "PURE WHITE ZERO-SHADOW BACKGROUND REQUIREMENT (CRITICAL): Place the isolated food/snack hero cleanly on a 100% flat, solid pure white (#FFFFFF, RGB 255, 255, 255) background with ZERO cast shadow, ZERO drop shadow, ZERO tablecloth or tabletop surface, ZERO reflection, ZERO gradient, ZERO vignette, and ZERO dark brown, gray, purple, or magenta halo under the food or vessel base.",
      "MICRO-TEXTURE FIDELITY RULE (CRITICAL): Preserve 100% of the original food's exact geometry, caramelized flaky puff-pastry layers, delicate pleated translucent dim sum skin, crisp golden waffle grids, individual glossy sushi rice grains and fillings, powdered sugar, sauces, and natural appetizing colors — ZERO warping, ZERO smoothing, ZERO edge erosion, and ZERO hallucinated food pieces or extra text.",
      "FRAMING & EDGE QUALITY: Center the entire hero snack/dish cleanly inside the frame with comfortable solid pure white (#FFFFFF) breathing margin on all four sides and razor-sharp, clean outer edges.",
    ];
  } else if (category === "auto") {
    lines = [
      "TASK: Precision commercial beverage OR food/pastry/dim sum product cutout and background removal.",
      "SMART SUBJECT ISOLATION (CRITICAL): Inspect the photo carefully:",
      "- IF IT IS A BEVERAGE CUP: Extract ONLY the beverage cup itself (from top lid/straw down to the bottom plastic/paper rim). COMPLETELY REMOVE any coaster, saucer, napkin, tabletop, reflection, or dark cast shadow underneath the cup base, while preserving 100% of cup geometry, liquid layers, ice cubes, toppings, and exact brand logos/text.",
      "- IF IT IS A FOOD, PASTRY, DIM SUM, OR SNACK (such as egg tarts, har gow shrimp dumplings, waffles, sushi rolls, cakes, or desserts): Extract the hero food item cleanly along with its immediate integral vessel ONLY if directly cradling the food (such as a bamboo steamer basket or delicate pastry liner). COMPLETELY REMOVE cluttered restaurant backgrounds, extra plates, chopsticks, tabletops, reflections, and dark cast shadows, preserving flaky pastry layers, translucent dim sum skin, waffle grids, and sushi textures with zero erosion.",
      "PURE WHITE ZERO-SHADOW BACKGROUND REQUIREMENT (CRITICAL): Place the isolated hero subject on a 100% flat, solid pure white (#FFFFFF, RGB 255, 255, 255) background with ZERO cast shadow, ZERO drop shadow, ZERO tabletop surface, ZERO gradient, and ZERO dark brown, gray, purple, or magenta halo around or beneath the base.",
      "ZERO-DISTORTION FIDELITY RULE: Preserve 100% of original proportions, fine food/liquid textures, and any printed brand logo/wordmark with pixel-faithful accuracy — ZERO warping, ZERO redrawing, and ZERO hallucinated text.",
      "FRAMING & EDGE QUALITY: Center the entire hero product cleanly inside the frame with comfortable solid pure white (#FFFFFF) breathing margin on all four sides and crisp outer edges.",
    ];
  } else {
    lines = [
      "TASK: Precision commercial beverage product cutout and background removal.",
      "STRICT CUP-ONLY EXTRACTION (CRITICAL): Extract ONLY the clear plastic beverage cup itself (from the top dome/flat lid down to the bottom plastic rim of the cup). COMPLETELY REMOVE and discard any coaster, saucer, napkin, table surface, reflection, or dark cast shadow underneath the cup base. The bottom of the cup must float cleanly in mid-air against a 100% flat solid pure white (#FFFFFF) background with crisp, clean plastic bottom edges.",
      "SUBJECT ISOLATION: Keep ONLY the beverage cup in the foreground — including its lid, straw (if present), printed cup body, brand logo, liquid layers, foam, toppings, pearls, fruit pieces, and ice cubes. Completely remove every background element, wooden or brown coaster, stone/cork mat, saucer, napkin, tabletop, hand, prop, wall, reflection, and ambient drop shadow.",
      "PURE WHITE ZERO-SHADOW BACKGROUND REQUIREMENT (CRITICAL): Place the isolated beverage cup on a 100% flat, solid pure white (#FFFFFF, RGB 255, 255, 255) background with ZERO cast shadow, ZERO drop shadow, ZERO coaster or saucer under the base, ZERO reflection, ZERO gradient, ZERO vignette, and ZERO dark brown, gray, purple, or magenta halo under the cup base.",
      "ZERO-DISTORTION FIDELITY RULE: Preserve 100% of the original beverage cup's exact geometry, proportions, perspective, rim thickness, liquid color gradient, texture, bubbles, toppings, and ice cubes. Preserve every brand logo, emblem, wordmark, and printed character on the cup EXACTLY as shown in the source image — ZERO warping, ZERO redrawing, ZERO smoothing over letters, ZERO altering logo shapes, and ZERO hallucinated or extra text.",
      "FRAMING & EDGE QUALITY: Keep the entire cup (from the very top of the straw/lid down to the crisp plastic bottom base rim) centered cleanly inside the frame with comfortable solid pure white (#FFFFFF) breathing margin on all four sides and razor-sharp, clean outer edges.",
    ];
  }

  if (revision) {
    lines.push(
      category === "snack"
        ? `USER CUTOUT REVISION INSTRUCTION (HIGHEST PRIORITY FIX): ${revision}. Apply this exact cleanup while isolating the hero food/pastry/dim sum item cleanly against a 100% flat solid pure white (#FFFFFF) background with ZERO cast shadow or cluttered tabletop residue, preserving 100% of flaky layers, dim sum skin, waffle grids, or sushi textures.`
        : `USER CUTOUT REVISION INSTRUCTION (HIGHEST PRIORITY FIX): ${revision}. Apply this exact cleanup while isolating the hero product cleanly against a 100% flat solid pure white (#FFFFFF) background with ZERO coaster, tabletop, or dark/purple cast shadow underneath the base, preserving 100% of original geometry, textures, and any brand logo.`
    );
  }

  if (nonce) {
    lines.push(
      `REFINEMENT PASS TOKEN: ${nonce} (generate a freshly rendered, cleaner cutout directly from the original product photo adhering strictly to the pure #FFFFFF zero-shadow rule above).`
    );
  }

  return lines.filter(Boolean).join("\n\n");
}

/**
 * Gemini text prompt to translate Traditional Chinese (or mixed-language)
 * Step 1 cutout revision instructions into crisp, unambiguous English for Nano Banana.
 */
export function buildCutoutRevisionTranslationPrompt(instruction: string): string {
  return [
    "You are a commercial product & food retouching / background-removal prompt translator.",
    "Translate the user's product cutout revision instruction into clear, concrete, unambiguous English suitable for direct injection into an English-only commercial product background-removal image model.",
    "Focus strictly on what coaster, saucer, plate, bamboo steamer edge, napkin, tabletop, cast shadow, dark base residue, halo, edge artifact, or food/cup detail to remove or preserve.",
    `User Revision Instruction: "${instruction}"`,
    "Respond ONLY with valid JSON matching this exact schema (no markdown fences):",
    JSON.stringify({
      translatedRevisionEn:
        "string (concise, precise English cutout retouching instruction)",
    }),
  ].join("\n\n");
}

/* ========================================================================== */
/* Step 2: Multimodal Commercial Beverage & Snack Naming Prompt               */
/* ========================================================================== */

export interface SuggestNamePromptParams {
  drinkName: string;
  ingredients: string;
  hasImage: boolean;
  productCategory?: ProductCategory;
}

export function buildSuggestNamePrompt(params: SuggestNamePromptParams): string {
  const { drinkName, ingredients, hasImage } = params;
  const category = parseProductCategory(params.productCategory);

  const roleDirective =
    category === "snack"
      ? "You are an elite commercial culinary brand strategist and menu copywriter specializing in artisan bakeries, Cantonese dim sum tea houses, Japanese sushi & waffle cafés, and modern Taiwanese dessert shops."
      : category === "auto"
        ? "You are an elite commercial F&B brand strategist and menu copywriter specializing in BOTH Taiwanese craft bubble tea/specialty drinks AND artisan pastries, Cantonese dim sum, Japanese sushi, waffles, and boutique desserts."
        : "You are an elite commercial beverage brand strategist and menu copywriter specializing in Taiwanese craft bubble tea, specialty cafés, and international modern beverage chains.";

  const visualGuidance =
    category === "snack"
      ? hasImage
        ? "Carefully examine the attached food/snack photo (identify the exact dish — e.g., Portuguese Egg Tart 葡式千層蛋塔, Crystal Shrimp Dumplings/Har Gow 水晶鮮蝦餃, Belgian Waffle 比利時格子鬆餅, Salmon Sushi Roll 炙燒鮭魚壽司捲, cake, or pastry — along with crust flakiness, fillings, bamboo steamer, glazes, and toppings) together with the user inputs below."
        : "Use the food/snack details below to craft mouthwatering, high-converting commercial menu names."
      : category === "auto"
        ? hasImage
          ? "Carefully examine the attached product photo FIRST to determine whether it is a `beverage` (bubble tea, coffee, fruit tea, smoothie) or a `snack` (egg tart, dim sum/har gow, waffle, sushi roll, cake, pastry, dessert), then inspect all visual textures, layers, toppings, and ingredients together with the user inputs below."
          : "Determine from the inputs whether this is a `beverage` or `snack` and craft high-converting commercial menu names."
        : hasImage
          ? "Carefully examine the attached beverage cup photo (visual layering, liquid color, translucency, toppings, foam, fruit pieces, cup aesthetic) together with the user inputs below."
          : "Use the beverage details below to craft high-converting commercial menu names.";

  return [
    roleDirective,
    visualGuidance,
    `Selected Product Category Mode: "${category}"`,
    `User Current Product Name Input: "${drinkName || "(not provided)"}"`,
    `User Ingredients / Key Components: "${ingredients || "(not provided)"}"`,
    "TASK:",
    "1. Detect and output `detectedProductCategory`: either \"beverage\" or \"snack\" (honor explicit \"beverage\" or \"snack\" mode if set; in \"auto\" mode infer accurately from the image and text).",
    "2. Propose EXACTLY 4 distinct, memorable, commercially viable menu names suitable for US & bilingual store menus, Clover POS, Uber Eats/DoorDash, and social campaigns. Cover varied commercial angles (e.g., indulgent signature, artisanal craft heritage, vibrant hero, modern boutique flagship). For snacks, accurately name the dish (e.g., Portuguese Egg Tart / Tarta de Huevo Portuguesa / 葡式千層蛋塔, Crystal Shrimp Dumplings / Empanadillas de Camarón Cristal / 水晶鮮蝦餃, Caramel Belgian Waffle / Waffle Belga de Caramelo / 焦糖比利時鬆餅).",
    "3. Each suggestion MUST provide ALL THREE languages: a crisp, appetizing primary English commercial menu name (`nameEn`), a natural, appetizing US-Spanish hospitality menu name (`nameEs`), and an idiomatic Traditional Chinese name (`nameZhTW`), plus concise rationales in all three languages (`rationaleEn`, `rationaleEs`, `rationaleZhTW`).",
    "4. Provide a trilingual creative brief summary (`bilingualPrompt`) explaining the visual + ingredient cues and naming strategy in English (`en`), US-Spanish (`es`), and Traditional Chinese (`zhTW`), with `reasoningEn`, `reasoningEs`, and `reasoningZhTW`.",
    "OUTPUT FORMAT: Respond ONLY with valid JSON matching this exact schema (no markdown fences, no extra commentary):",
    JSON.stringify(
      {
        detectedProductCategory: "beverage | snack",
        suggestions: [
          {
            nameEn: "string (Primary US commercial English product name)",
            nameEs: "string (Natural, appetizing US-Spanish commercial product name)",
            nameZhTW: "string (Traditional Chinese product name)",
            rationaleEn: "string (Why this name converts well in English)",
            rationaleEs: "string (Why this name appeals in US-Spanish hospitality)",
            rationaleZhTW: "string (Why this name converts well in zh-TW)",
          },
        ],
        bilingualPrompt: {
          en: "string (English summary of naming direction & sensory profile)",
          es: "string (Natural US-Spanish summary of naming direction & sensory profile)",
          zhTW: "string (Traditional Chinese summary of naming direction & sensory profile)",
          reasoningEn: "string (Visual & ingredient rationale in English)",
          reasoningEs: "string (Visual & ingredient rationale in Spanish)",
          reasoningZhTW: "string (Visual & ingredient rationale in zh-TW)",
        },
      },
      null,
      2
    ),
  ].join("\n\n");
}

/* ========================================================================== */
/* Step 3: Smart Atmosphere & Culinary Trend Art-Direction Prompt             */
/* ========================================================================== */

export interface AtmospherePromptParams {
  drinkName: string;
  ingredients: string;
  userAtmosphere: string;
  temperature: StudioTemperature;
  hasImage: boolean;
  productCategory?: ProductCategory;
}

export function buildAtmospherePrompt(params: AtmospherePromptParams): string {
  const { drinkName, ingredients, userAtmosphere, temperature, hasImage } = params;
  const category = parseProductCategory(params.productCategory);

  const roleLine =
    category === "snack"
      ? "You are a senior Michelin-grade commercial food stylist and editorial culinary art director specializing in artisan bakeries, Cantonese dim sum tea houses, Japanese sushi counters, boutique patisseries, and café snack campaigns."
      : category === "auto"
        ? "You are a senior commercial beverage & culinary art director and food stylist with deep expertise in BOTH contemporary specialty beverage campaigns (Suzanne Clements, Joe Pellegrini, Trust, WENYAstudio) AND high-end bakery, dim sum, sushi, waffle, and dessert editorial food photography."
        : "You are a senior commercial beverage art director and food stylist with deep expertise in contemporary bubble tea, specialty coffee, and artisan fruit-tea editorial campaigns (inspired by high-end studio photography from Suzanne Clements, Joe Pellegrini, Trust commercial beverage photography, and WENYAstudio).";

  const criteriaLine =
    category === "snack"
      ? "- Blend the user's desired mood with the dish's culinary heritage, golden pastry/steamed dim sum/waffle/sushi visual textures, and high-end food styling trends (e.g., Warm Artisan Bakery Morning Light on linen & limestone, Authentic Dim Sum Tea House gentle steam & warm cedar wood, Minimalist Japanese Hinoki Sushi Counter, or Boutique Patisserie marble & soft daylight)."
      : category === "auto"
        ? "- First determine whether the subject is a `beverage` or `snack` (`detectedProductCategory`). For beverages, emphasize liquid luminescence, backlit ice/tea glow, and modern specialty drink styling; for snacks/dim sum/pastries/sushi, emphasize mouthwatering culinary atmosphere (artisan bakery morning sunlight, authentic dim sum tea house steam & timber, minimalist Japanese sushi counter, or tactile patisserie stone/linen)."
        : "- Blend the user's desired mood with the drink's visual color palette, ingredient textures, and current specialty bubble tea & artisan beverage marketing trends (clean tactile surfaces, sunlight caustics, crisp backlighting, ingredient storytelling, sculptural minimalism).";

  return [
    roleLine,
    hasImage
      ? "Inspect the attached product cutout image carefully (surface texture, crust/liquid tones, plating/steamer/cup silhouette, garnishes, color harmony, brand vibe) alongside the inputs below."
      : "Synthesize the product profile and inputs below into an art-directed commercial photography scene.",
    `Selected Product Category Mode: "${category}"`,
    `Product Name: "${drinkName || "(unnamed product)"}"`,
    `Ingredients / Key Details: "${ingredients || "(not specified)"}"`,
    `User Atmosphere / Mood Request: "${userAtmosphere || "(auto-propose the highest-converting commercial atmosphere)"}"`,
    `Temperature Preference: "${temperature}" (if "cold" or "hot", strictly honor it; if "auto", infer "cold" or "hot" from the image cues — e.g., freshly baked egg tarts, steamed har gow dim sum, and warm waffles are "hot", while sushi rolls, chilled desserts, and iced boba drinks are "cold").`,
    "EVALUATION CRITERIA:",
    criteriaLine,
    "- The `bilingualPrompt.en` field will be injected DIRECTLY into a 4K commercial image generator, so write it in rich, vivid, concrete English art-direction prose covering: lighting character, color palette harmony, surface textures, subtle natural ingredient styling accents, and spatial mood — WITHOUT describing text overlays or altering the hero product.",
    "- Keep `bilingualPrompt.zhTW` an accurate, natural Traditional Chinese mirror so the user has full prompt transparency before generating 4K imagery.",
    "- Provide concise, insightful `trendNotesZhTW` and `trendNotesEn` citing relevant contemporary beverage or culinary visual merchandising trends.",
    "OUTPUT FORMAT: Respond ONLY with valid JSON matching this exact schema (no markdown fences, no extra text):",
    JSON.stringify(
      {
        detectedProductCategory: "beverage | snack",
        bilingualPrompt: {
          zhTW: "string (Full Traditional Chinese atmosphere & visual styling prompt)",
          en: "string (Full English commercial art-direction prompt for image generation)",
          reasoningZhTW: "string (Art direction reasoning in zh-TW)",
          reasoningEn: "string (Art direction reasoning in English)",
        },
        detectedTemperature: "cold | hot",
        trendNotesZhTW: "string (Current market & visual trend notes in zh-TW)",
        trendNotesEn: "string (Current market & visual trend notes in English)",
      },
      null,
      2
    ),
  ].join("\n\n");
}

/* ========================================================================== */
/* Step 4: Commercial Beverage & Food/Snack Copywriting Prompt                */
/* ========================================================================== */

export function buildCopywritingPrompt(req: CopywritingRequest): string {
  const effectiveCat = resolveEffectiveCategory(
    req.productCategory,
    `${req.drinkName} ${req.ingredients} ${req.atmosphereEn}`
  );
  const domainNoun =
    effectiveCat === "snack"
      ? "artisan food, pastry, dim sum, or dessert"
      : "specialty beverage";

  const modeInstructions =
    req.mode === "translate"
      ? [
          "MODE: TRILINGUAL COMMERCIAL TRANSCREATION (EN + ES + ZH-TW).",
          `User Source Copy (may be in Traditional Chinese, English, or Spanish): "${req.copyInputZhTW ?? ""}"`,
          `Transcreate the user's copy into punchy, mouthwatering, native-sounding commercial ${domainNoun} marketing copy across ALL THREE languages:`,
          "1. `en` (US Primary Default): Crisp, modern commercial English billboard/poster tagline (ideally 2–8 words).",
          "2. `es` (US-Spanish Hospitality): Natural, warm, appetizing US-Spanish hospitality copy with proper Spanish punctuation & accents (e.g., \"¡Crujiente por fuera, suave por dentro!\" or \"¡Refrescante sabor frutal en cada sorbo!\"). NEVER sound robotic or overly literal.",
          "3. `zhTW` (Traditional Chinese): Idiomatic, appetizing Traditional Chinese copy.",
          "4. Also craft ready-to-paste social media captions (`socialCaptionEn`, `socialCaptionEs`, `socialCaptionZhTW`) — 1–2 engaging sentences inviting customers to visit GOTCHA or order on Uber Eats / DoorDash (e.g., Spanish: \"¡Crujiente por fuera, suave por dentro! Prueba nuestra Tarta de Huevo Portuguesa recién horneada.\").",
        ].join("\n")
      : [
          `MODE: AUTO-GENERATE TRILINGUAL COMMERCIAL ${effectiveCat === "snack" ? "CULINARY / SNACK" : "BEVERAGE"} COPY (EN + ES + ZH-TW).`,
          effectiveCat === "snack"
            ? "Create mouthwatering, appetizing, high-craft commercial culinary taglines highlighting texture and aroma (flaky caramelized crust, tender juicy filling, crispy golden grids, fresh handcrafted flavor) across ALL THREE languages: English (`en` — primary), natural appetizing US-Spanish hospitality (`es`), and Traditional Chinese (`zhTW`)."
            : "Create punchy, appetizing, high-craft commercial beverage taglines highlighting freshness, flavor layers, and craft quality across ALL THREE languages: English (`en` — primary), natural appetizing US-Spanish hospitality (`es`), and Traditional Chinese (`zhTW`).",
          "Keep each poster headline (`en`, `es`, `zhTW`) compact and typographically balanced (ideally 2–8 words, max 2 short lines) so it renders cleanly inside a poster's central 60% Safe Zone without crowding the hero product.",
          "Also craft warm, ready-to-paste social media captions (`socialCaptionEn`, `socialCaptionEs`, `socialCaptionZhTW`, 1–2 sentences each) — e.g., for Spanish: \"¡Crujiente por fuera, suave por dentro! Prueba nuestra Tarta de Huevo Portuguesa.\"",
        ].join("\n");

  return [
    `You are an award-winning trilingual (US English, US Spanish, and Traditional Chinese) commercial ${domainNoun} campaign copywriter for a modern US boba tea & artisan snack brand (GOTCHA).`,
    modeInstructions,
    `Product Name: "${req.drinkName || (effectiveCat === "snack" ? "Signature Artisan Treat" : "Signature Craft Beverage")}"`,
    `Ingredients / Highlights: "${req.ingredients || "(artisan ingredients)"}"`,
    `Visual Atmosphere (EN): "${req.atmosphereEn || "(editorial commercial studio)"}"`,
    "OUTPUT FORMAT: Respond ONLY with valid JSON matching this exact schema (no markdown fences):",
    JSON.stringify(
      {
        bilingualCopy: {
          en: "string (Concise punchy US commercial English poster copy, 2-8 words)",
          es: "string (Concise, appetizing US-Spanish hospitality poster copy with proper accents/punctuation)",
          zhTW: "string (Concise Traditional Chinese poster copy)",
          socialCaptionEn:
            "string (1-2 sentence appetizing US English Instagram/Facebook/Uber Eats caption)",
          socialCaptionEs:
            "string (1-2 sentence natural, appetizing US-Spanish hospitality social caption)",
          socialCaptionZhTW:
            "string (1-2 sentence appetizing Traditional Chinese social caption)",
          reasoningEn: "string (Copywriting strategy in English)",
          reasoningEs: "string (Copywriting strategy in Spanish)",
          reasoningZhTW: "string (Copywriting strategy in zh-TW)",
        },
      },
      null,
      2
    ),
  ].join("\n\n");
}

/* ========================================================================== */
/* Step 5: 4K Safe-Margin Master Graphic Prompts (English ONLY)               */
/* ========================================================================== */

export interface MasterVariantStyleSpec {
  variantIndex: MasterVariantIndex;
  styleLabel: string;
  styleLabelZhTW: string;
  artDirectionEn: string;
}

export const MASTER_VARIANT_STYLES: readonly MasterVariantStyleSpec[] = [
  {
    variantIndex: 1,
    styleLabel: "Editorial Sunlit Stone",
    styleLabelZhTW: "日光天然石材編輯風",
    artDirectionEn:
      "Sun-drenched architectural editorial studio setting on a rough honed travertine and pale natural limestone pedestal. Crisp angled late-morning sunlight casts luminous translucent golden caustics and soft architectural shadows across the matte mineral surface, paired with understated, artfully placed natural ingredient cues strictly near the cup base inside the safe zone.",
  },
  {
    variantIndex: 2,
    styleLabel: "Moody Backlit Terrazzo",
    styleLabelZhTW: "劇院逆光水磨石質感",
    artDirectionEn:
      "High-contrast dramatic commercial studio setting on a matte speckled artisan terrazzo tabletop against a richly textured, softly out-of-focus deep atmospheric backdrop. Sculpted studio backlighting and razor-crisp edge rim lighting ignite the beverage's translucent liquid layers, glowing ice facets, and glistening surface texture with theatrical depth.",
  },
  {
    variantIndex: 3,
    styleLabel: "Artisan Raw Wood & Botanicals",
    styleLabelZhTW: "原木植萃自然光感",
    artDirectionEn:
      "Warm tactile boutique tea-house editorial setting on a weathered raw walnut/oak artisan timber tabletop bathed in diffused golden-hour side-and-back light. Subtle organic botanical shadows and fresh raw ingredient accents rest delicately near the cup within the central safe zone, creating rich organic surface contrast against the pristine beverage cup.",
  },
] as const;

export const SNACK_MASTER_VARIANT_STYLES: readonly MasterVariantStyleSpec[] = [
  {
    variantIndex: 1,
    styleLabel: "Warm Artisan Bakery Morning Light",
    styleLabelZhTW: "暖陽烘焙石材晨光風",
    artDirectionEn:
      "Warm sunlit artisan bakery & café editorial studio setting on honed pale limestone and soft natural linen accents. Golden morning window light rakes delicately across flaky pastry layers, crisp textures, and glazes, casting soft warm shadows with subtle natural garnish accents placed strictly near the hero dish inside the central safe zone.",
  },
  {
    variantIndex: 2,
    styleLabel: "Tea House Timber & Dramatic Rim Light",
    styleLabelZhTW: "職人茶樓原木戲劇光影",
    artDirectionEn:
      "Rich atmospheric culinary studio setting on warm weathered walnut/cedar wood against a softly blurred artisanal tea-house backdrop. Sculpted directional side-and-back rim lighting accentuates translucent dim sum skins, caramelized golden edges, and glistening fillings with Michelin-guide editorial depth.",
  },
  {
    variantIndex: 3,
    styleLabel: "Minimalist Japanese Counter & Slate",
    styleLabelZhTW: "日系極簡石板輕食美學",
    artDirectionEn:
      "Refined minimalist Japanese counter and matte artisanal ceramic/slate surface bathed in crisp diffused directional daylight. Clean architectural composition with tactile mineral contrast, delicate natural culinary accents strictly within the central safe zone, and ultra-appetizing macro color accuracy.",
  },
] as const;

export const KAWAII_HYBRID_PRESET = {
  id: "kawaii-japanese-watercolor-hybrid",
  labelEn: "Kawaii Japanese Mascot & Photo-Real Hybrid",
  labelZh: "日系手繪公仔互動美食風",
  badgeText: "Universal · Drink & Snack",
  promptZhTW:
    "混合實拍美食與日系手繪水彩插畫風：讓上傳的飲品或點心維持 100% 擬真誘人質感與光澤細節作為視覺焦點，無縫融入明亮溫暖的日系手繪水彩與水粉繪本背景；可愛的日系動物公仔（微笑小兔、貓咪小主廚與開心珍珠精靈）圍繞主角伸手互動與歡呼慶祝，背景為陽光粉彩日系咖啡街景、飄落櫻花花瓣、暖金陽光與夢幻光斑，嚴禁背景出現亂碼文字或變形商標。",
  promptEn:
    "A vibrant hybrid commercial food & beverage illustration: keep the uploaded hero drink or snack 100% photo-realistic with mouthwatering textures, glistening highlights, and crisp details as the central focal point, seamlessly blended into a bright, warm Japanese hand-drawn watercolor & gouache storybook illustration background. Cheerful kawaii Japanese animal mascots (cute bunny characters, little cat chefs, and smiling tapioca pearl spirits) joyfully interact around the hero product—reaching out, cheering, and celebrating—set against a sunny pastel Japanese cafe street scene with soft cherry blossoms, warm golden sunbeams, and sparkling bokeh. Strictly NO garbled AI text or distorted brand logos anywhere in the background.",
} as const;

export const KAWAII_HYBRID_MASTER_VARIANT_STYLES: readonly MasterVariantStyleSpec[] = [
  {
    variantIndex: 1,
    styleLabel: "Sunny Sakura Cafe & Mascot Party",
    styleLabelZhTW: "暖陽櫻花街景＋公仔歡呼版",
    artDirectionEn:
      "Bright golden morning sunlight streaming through a sunny pastel Japanese cafe street scene with drifting pink cherry blossom petals and sparkling bokeh. Adorable hand-drawn watercolor bunny characters and little cat chefs joyfully reach out and cheer around the 100% photo-realistic hero product, with an unbranded iced boba milk tea softly glowing in the sunlit background. Strictly NO garbled AI text, NO fake storefront lettering, and NO distorted brand logos anywhere in the background.",
  },
  {
    variantIndex: 2,
    styleLabel: "Pastel Watercolor Tea House & Pearl Spirits",
    styleLabelZhTW: "粉彩水彩茶屋＋珍珠精靈版",
    artDirectionEn:
      "Soft warm cream and GOTCHA brand teal (#4E8D7C) hand-drawn Japanese watercolor & gouache wash backdrop inside an airy storybook tea house aesthetic. Playful smiling tapioca pearl spirits and charming little animal chefs proudly present and celebrate around the 100% photo-realistic hero product, accented by delicate watercolor botanical leaves, warm golden sunbeams, and soft luminous glow. Strictly NO garbled AI text or distorted brand logos anywhere in the background.",
  },
  {
    variantIndex: 3,
    styleLabel: "Vibrant Pop-Gouache Festival Frame",
    styleLabelZhTW: "活力水粉慶典＋圍繞互動版",
    artDirectionEn:
      "Energetic, luminous Japanese pop-gouache storybook illustration frame bursting with joyful warmth: cute kawaii bunny mascots, little cat chefs, and smiling tapioca pearl characters peek cheerfully from the framing edges and celebrate the 100% photo-realistic hero product at center with sparkling golden stars, fluttering sakura petals, and warm commercial rim lighting. Strictly NO garbled AI text or distorted brand logos anywhere in the background.",
  },
] as const;

export function isKawaiiHybridStyleText(text?: string | null): boolean {
  if (!text) return false;
  const lower = text.toLowerCase();
  const strongSignals = [
    "hybrid commercial food & beverage illustration",
    "kawaii japanese mascot",
    "photo-real hybrid",
    "japanese hand-drawn watercolor & gouache",
    "tapioca pearl spirits",
    "sunny sakura cafe & mascot party",
    "pastel watercolor tea house & pearl spirits",
    "vibrant pop-gouache festival frame",
    "日系手繪公仔互動美食風",
    "珍珠精靈",
  ];
  if (strongSignals.some((s) => lower.includes(s))) return true;
  const hasKawaiiJp =
    (lower.includes("japanese") || lower.includes("日系") || lower.includes("kawaii")) &&
    (lower.includes("watercolor") || lower.includes("gouache") || lower.includes("水彩") || lower.includes("手繪")) &&
    (lower.includes("mascot") || lower.includes("bunny") || lower.includes("cat chef") || lower.includes("公仔") || lower.includes("吉祥物"));
  return hasKawaiiJp;
}

export function getMasterVariantStyles(
  productCategory?: ProductCategory,
  contextText?: string
): readonly MasterVariantStyleSpec[] {
  if (isKawaiiHybridStyleText(contextText)) {
    return KAWAII_HYBRID_MASTER_VARIANT_STYLES;
  }
  return resolveEffectiveCategory(productCategory, contextText) === "snack"
    ? SNACK_MASTER_VARIANT_STYLES
    : MASTER_VARIANT_STYLES;
}

export interface MasterGraphicPromptParams {
  variant: MasterVariantStyleSpec;
  drinkNameEn: string;
  ingredientsEn: string;
  atmosphereEn: string;
  includeCopy: boolean;
  copyEn: string;
  copyLanguage?: PosterCopyLanguage;
  isHotDrink?: boolean;
  productCategory?: ProductCategory;
  brandMotifs?: GotchaIllustrationMotifId[];
  customMotifs?: readonly CustomFeaturedMotif[];
}

function describeCopyLanguageDirective(lang?: PosterCopyLanguage): string {
  switch (lang) {
    case "es":
      return "Spanish (Español) — preserve every Spanish accent mark and inverted punctuation mark (¡, ¿, á, é, í, ó, ú, ñ) with 100% spelling precision";
    case "en-es":
      return "Bilingual English + Spanish (render English as the bold primary headline line and Spanish directly beneath as a clean secondary line, preserving every Spanish accent mark)";
    case "en-zh":
      return "Bilingual English + Traditional Chinese (render English as the bold primary headline line and crisp, cleanly formed Traditional Chinese characters directly beneath as a secondary line)";
    case "en":
    default:
      return "English";
  }
}

const SHARED_PHOTOGRAPHY_DIRECTION = [
  "PHOTOGRAPHY & LIGHTING BENCHMARK: Ultra-high-end editorial commercial beverage photography inspired by Suzanne Clements, Joe Pellegrini, Trust commercial beverage photography, and WENYAstudio. Shot on medium-format commercial studio optics (90mm macro lens feel, shallow tactile depth of field with crisp edge-to-edge clarity on the entire beverage cup and logo).",
  "LIGHTING & LIQUID LUMINESCENCE: Masterful Backlighting and Rim Lighting that illuminates translucent glow through tea, fruit infusions, milk swirls, smoothies, and crystalline ice cubes, defining crisp specular highlights along the cup silhouette.",
  "SURFACE CONTRAST: Authentic physical grounding with realistic contact shadows and rich tactile contrast between the glistening beverage cup and rough natural stone, raw artisan timber, or matte terrazzo tabletop surfaces.",
].join("\n");

const SHARED_FOOD_PHOTOGRAPHY_DIRECTION = [
  "PHOTOGRAPHY & LIGHTING BENCHMARK: Michelin-grade editorial commercial food & patisserie photography shot on medium-format studio optics (90mm macro lens feel, natural shallow depth of field with razor-sharp edge-to-edge focus across the entire hero dish).",
  "CULINARY TEXTURE & RIM LIGHTING: Sculpted directional side-and-back rim lighting that brings out flaky golden pastry layers, delicate translucent dim sum skin, crisp caramelized waffle pockets, glossy fresh sushi sheen, and rich natural food color fidelity.",
  "SURFACE CONTRAST: Authentic physical grounding with natural soft contact shadows and rich tactile contrast against honed limestone, warm raw walnut/hinoki timber, or matte ceramic/slate surfaces.",
].join("\n");

const SAFE_MARGIN_COMPOSITION_RULE = [
  "CRITICAL 60% CENTRAL SAFE-ZONE & 20% BLEED COMPOSITION RULE (MANDATORY):",
  "- Place ALL focal elements — the entire hero product (cup, food item, or integral steamer/pastry liner), any brand logo, hero toppings, decorative ingredient props, and any optional marketing typography — STRICTLY inside the CENTRAL 60% SAFE ZONE of the 1:1 square canvas (inset at least 20% from the top, bottom, left, and right edges).",
  "- Leave a clean, continuous, natural, extendable 20% BACKGROUND BLEED (outpainting safe margin) along ALL FOUR EDGES (top 20%, bottom 20%, left 20%, right 20%).",
  "- ZERO parts of the hero product, vessel, garnish, props, or text may cross into or get clipped by the outer 20% margin. The outer 20% must consist purely of seamless tabletop extension, natural lighting falloff, and atmospheric backdrop so the master image can be cleanly center-cropped into 16:9 widescreen, 9:16 vertical, 4:5 Instagram, Letter portrait/landscape, and delivery menu banners without cutting off any subject or text.",
].join("\n");

const CUP_AND_LOGO_PRESERVATION_RULE = [
  "CRITICAL CUP & BRAND LOGO PRESERVATION RULE (MANDATORY):",
  "- Use the provided transparent cutout beverage cup as the EXACT hero product. Preserve 100% of its exact silhouette, cup geometry, lid, straw, liquid color layers, toppings, pearls, fruit, and ice structure.",
  "- Preserve every brand logo, emblem, symbol, and printed lettering on the cup with pixel-faithful accuracy: ZERO warping, ZERO distortion, ZERO redrawing, ZERO misspellings, and ZERO hallucinated or invented logos/text.",
  "- Seamlessly integrate realistic studio lighting, reflections, and natural contact shadow beneath the cup base without altering the cup's identity.",
].join("\n");

const FOOD_PRESERVATION_RULE = [
  "CRITICAL HERO FOOD & TEXTURE PRESERVATION RULE (MANDATORY):",
  "- Use the provided transparent food/snack cutout as the EXACT hero product. Preserve 100% of its exact silhouette, piece count, flaky pastry layers, dim sum pleats, waffle grid pattern, sushi fillings, and integral vessel (such as bamboo steamer or tart liner).",
  "- Do NOT alter, melt, replace, or invent extra food pieces, and do NOT hallucinate brand logos or text.",
  "- Seamlessly integrate realistic culinary studio lighting, appetizing specular sheen, and natural contact shadow beneath the dish/vessel without altering the food's identity.",
].join("\n");

function inferIsHotFromEnglishContext(
  atmosphereEn: string,
  drinkNameEn: string,
  ingredientsEn: string,
  isSnack = false
): boolean {
  const combined = `${atmosphereEn} ${drinkNameEn} ${ingredientsEn}`.toLowerCase();
  const hotHints = [
    "hot drink",
    "hot tea",
    "hot coffee",
    "steaming",
    "rising steam",
    "steam wisps",
    "warm mug",
    "served hot",
    "piping hot",
    "egg tart",
    "tart",
    "dumpling",
    "har gow",
    "dim sum",
    "steamer",
    "waffle",
    "baked",
    "oven",
    "croissant",
    "warm pastry",
  ];
  const coldHints = [
    "iced",
    "ice cube",
    "cold drink",
    "condensation",
    "frosty",
    "chilled",
    "smoothie",
    "slush",
    "cold brew",
    "sushi",
    "sashimi",
    "ice cream",
    "gelato",
    "cold dessert",
  ];
  const hasHot = hotHints.some((k) => combined.includes(k));
  const hasCold = coldHints.some((k) => combined.includes(k));
  if (hasHot && !hasCold) return true;
  if (hasCold && !hasHot) return false;
  return isSnack && !hasCold;
}

const CONTAINER_REMOVAL_KEYWORDS = [
  "no container",
  "remove container",
  "remove any container",
  "without container",
  "no basket",
  "remove basket",
  "no wicker",
  "no tray",
  "remove tray",
  "no bamboo",
  "no plate",
  "remove plate",
  "no bowl",
  "no saucer",
  "no liner",
  "no paper liner",
  "no holder",
  "no table",
  "no tabletop",
  "no counter",
  "no countertop",
  "remove counter",
  "remove table",
  "floating",
  "mid-air",
  "mid air",
  "suspend",
  "無容器",
  "不要容器",
  "移除容器",
  "去容器",
  "不要籃子",
  "不要竹籃",
  "移除籃子",
  "不要托盤",
  "不要盤子",
  "不要墊紙",
  "不要桌面",
  "不要檯面",
  "無桌面",
  "移除桌面",
  "移除檯面",
  "懸浮",
  "漂浮",
  "空中",
];

const NO_SURFACE_KEYWORDS = [
  ...CONTAINER_REMOVAL_KEYWORDS,
  "no wood",
  "cartoon",
  "kawaii",
  "mascot",
  "pop-art",
  "pop art",
  "vibrant",
  "bright",
  "pastel",
  "去背",
  "卡通",
  "可愛",
];

function requestsContainerRemoval(text: string): boolean {
  const lower = text.toLowerCase();
  return CONTAINER_REMOVAL_KEYWORDS.some((kw) => lower.includes(kw));
}

function revisionRequestsNoSurfaceOrContainers(text: string): boolean {
  const lower = text.toLowerCase();
  return NO_SURFACE_KEYWORDS.some((kw) => lower.includes(kw));
}

const FOOD_CONTAINER_FREE_EXTRACTION_RULE = [
  "CRITICAL FOOD-ONLY EXTRACTION OVERRIDE (STRIP BASKET / TRAY / LINER FROM CUTOUT — MANDATORY):",
  "- EVEN IF the attached 4K cutout image still contains a wicker basket, bamboo tray, wooden board, paper/foil liner, plate, dish, bowl, saucer, or wrapper underneath or holding the food (such as a golden egg waffle, pastry, or dim sum), COMPLETELY REMOVE, ERASE, AND DISCARD that basket/tray/liner/plate/container!",
  "- Extract ONLY the edible hero food item itself (preserving 100% of its exact golden egg waffle bubbles, flaky pastry layers, dim sum pleats, waffle grids, fillings, and appetizing natural textures with ZERO warping or melting).",
  "- Render ONLY the pure extracted food item floating dynamically in mid-air inside the vibrant new scene — strictly ZERO wicker basket, ZERO bamboo tray, ZERO paper liner, ZERO plate, ZERO bowl, ZERO container, and ZERO wooden/stone tabletop or countertop.",
].join("\n");

const KAWAII_HYBRID_PHOTO_DIRECTION = [
  "HYBRID PHOTO-REALISTIC HERO + JAPANESE WATERCOLOR STORYBOOK BENCHMARK (CRITICAL):",
  "- HERO PRODUCT FIDELITY: Keep the uploaded hero drink or snack 100% PHOTO-REALISTIC with mouthwatering textures, glistening highlights, crisp commercial optics, and true-to-life culinary colors as the central focal point — DO NOT turn the uploaded hero food/drink itself into a flat cartoon!",
  "- ILLUSTRATED MASCOT WORLD: Seamlessly blend the photo-realistic hero product into a bright, warm Japanese hand-drawn watercolor & gouache storybook illustration world where cheerful kawaii Japanese animal mascots (cute bunny characters, little cat chefs, and smiling tapioca pearl spirits) joyfully interact around the hero product — reaching out, cheering, and celebrating.",
  "- ZERO GARBLED BACKGROUND TEXT: Strictly NO garbled AI text, NO fake Japanese/English shop signage lettering, and NO distorted or hallucinated brand logos anywhere in the background.",
].join("\n");

/**
 * Builds a strictly English-directed commercial prompt for generating one of the 3
 * 4K 1:1 Safe-Margin Master Graphic variants (supports Beverages & Snacks + EN/ES/Bilingual copy).
 */
export function buildMasterGraphicPrompt(params: MasterGraphicPromptParams): string {
  const {
    variant,
    drinkNameEn,
    ingredientsEn,
    atmosphereEn,
    includeCopy,
    copyEn,
    copyLanguage,
    productCategory,
    brandMotifs = [],
    customMotifs = [],
  } = params;

  const isSnack =
    resolveEffectiveCategory(
      productCategory,
      `${drinkNameEn} ${ingredientsEn} ${atmosphereEn}`
    ) === "snack";

  const isKawaiiHybrid =
    isKawaiiHybridStyleText(atmosphereEn) ||
    isKawaiiHybridStyleText(variant.styleLabel) ||
    isKawaiiHybridStyleText(variant.artDirectionEn);
  const stripContainers = requestsContainerRemoval(atmosphereEn);

  const isHot =
    params.isHotDrink ??
    inferIsHotFromEnglishContext(atmosphereEn, drinkNameEn, ingredientsEn, isSnack);

  const temperatureDetail = isSnack
    ? isHot
      ? "CULINARY MICRO-DETAILS (WARM FRESHLY PREPARED DISH): Subtle, delicate backlit wisps of warm steam rising gently above the freshly baked pastry, steamed dim sum, or warm waffle inside the central 60% safe zone, highlighting freshly cooked warmth and crisp/tender textures without obscuring the dish."
      : "CULINARY MICRO-DETAILS (FRESH CHILLED DISH): Crisp appetizing freshness — luminous glossy glaze/seafood sheen, pristine chilled culinary highlights, and ultra-sharp natural ingredient texture clarity (NO artificial water condensation droplets on dry pastries)."
    : isHot
      ? "THERMAL MICRO-DETAILS (HOT BEVERAGE): Delicate, wispy, sunlit rising steam ribbons curling gently above the cup rim inside the central 60% safe zone, conveying comforting freshly brewed warmth without obscuring the cup or logo."
      : "THERMAL MICRO-DETAILS (COLD BEVERAGE): Macro Condensation & Droplets — fine frosty chill mist and crisp, realistic heavy water droplets glistening and slowly beading along the exterior of the cold cup, refracting rim light while keeping the brand logo 100% legible and unobstructed.";

  const cleanCopy = copyEn.trim();
  const langDirective = describeCopyLanguageDirective(copyLanguage);
  const typographyBlock =
    includeCopy && cleanCopy.length > 0
      ? [
          "MARKETING TYPOGRAPHY INTEGRATION (ENABLED):",
          `- Target Poster Copy Language: ${langDirective}.`,
          `- Integrate ONLY the exact marketing copy verbatim: "${cleanCopy}"`,
          "- Render it in refined, razor-sharp modern editorial commercial typography with high legibility and balanced contrast against the scene.",
          "- Position the typography STRICTLY inside the central 60% Safe Zone (never entering the outer 20% margin on any edge, and never overlapping or obscuring the hero product or brand logo).",
          "- Do NOT translate, alter, or add any extra words, subtext, prices, badges, or watermarks beyond this exact provided copy.",
        ].join("\n")
      : isSnack
        ? "NO ADDED TYPOGRAPHY: Do NOT add any marketing text, headlines, slogans, labels, logos, badges, or watermarks anywhere in the image. Keep the background completely free of garbled text or signage."
        : "NO ADDED TYPOGRAPHY: Do NOT add any marketing text, headlines, slogans, labels, logos, badges, or watermarks anywhere in the image. The ONLY text visible must be the untouched original brand logo already printed on the beverage cup.";

  const preservationRule = isSnack
    ? stripContainers
      ? FOOD_CONTAINER_FREE_EXTRACTION_RULE
      : FOOD_PRESERVATION_RULE
    : CUP_AND_LOGO_PRESERVATION_RULE;

  const photoDirection = isKawaiiHybrid
    ? KAWAII_HYBRID_PHOTO_DIRECTION
    : stripContainers
      ? "PHOTOGRAPHY & LIGHTING BENCHMARK: Bright, vibrant, high-key commercial advertising photography with razor-sharp edge-to-edge clarity on the floating hero product, crisp specular highlights, and zero tabletops, baskets, trays, or dark heavy shadows."
      : isSnack
        ? SHARED_FOOD_PHOTOGRAPHY_DIRECTION
        : SHARED_PHOTOGRAPHY_DIRECTION;

  const brandMotifsBlock = buildBrandMotifsPromptBlock(brandMotifs, {
    context: "promo",
    styleHint: isKawaiiHybrid ? "kawaii-hybrid" : "editorial-photo",
    customMotifs,
  });

  return [
    `COMMERCIAL 4K MASTER CAMPAIGN GRAPHIC — VARIANT ${variant.variantIndex}: ${variant.styleLabel.toUpperCase()}`,
    `HERO PRODUCT: ${drinkNameEn || (isSnack ? "Artisan specialty pastry / snack" : "Artisan specialty beverage")}${ingredientsEn ? ` featuring ${ingredientsEn}` : ""}.`,
    stripContainers && !isKawaiiHybrid
      ? "FLOATING COMPOSITION OVERRIDE: Ignore any tabletop or wooden/stone surface directives; stage ONLY the pure extracted hero product floating dynamically in mid-air."
      : `VARIANT VISUAL STYLE: ${variant.artDirectionEn}`,
    atmosphereEn
      ? `CUSTOM ATMOSPHERE & MOOD DIRECTION: ${atmosphereEn}`
      : isSnack
        ? "CUSTOM ATMOSPHERE & MOOD DIRECTION: Warm, appetizing, ultra-crisp artisan bakery / culinary editorial campaign mood."
        : "CUSTOM ATMOSPHERE & MOOD DIRECTION: Fresh, luminous, appetizing modern specialty beverage campaign mood.",
    brandMotifsBlock,
    photoDirection,
    temperatureDetail,
    SAFE_MARGIN_COMPOSITION_RULE,
    preservationRule,
    typographyBlock,
    isKawaiiHybrid || brandMotifs.length > 0
      ? "ASPECT RATIO & FINISH: 1:1 square ultra-crisp hybrid commercial campaign artwork keeping the hero product 100% photo-realistic and appetizing, harmoniously blended with any selected GOTCHA illustration motifs, zero garbled AI text, zero distorted logos, zero borders or frames."
      : "ASPECT RATIO & FINISH: 1:1 square ultra-crisp commercial advertising master photograph, clean photorealistic color grading, zero AI artifacts, zero borders or frames.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export interface MasterRevisionPromptParams {
  variant: MasterVariantStyleSpec;
  translatedRevisionEn: string;
  negativeConstraintsEn?: string;
  drinkNameEn: string;
  ingredientsEn: string;
  includeCopy: boolean;
  copyEn: string;
  copyLanguage?: PosterCopyLanguage;
  productCategory?: ProductCategory;
  brandMotifs?: GotchaIllustrationMotifId[];
  customMotifs?: readonly CustomFeaturedMotif[];
}

/**
 * Builds a clean-slate English prompt for Step 5 revisions starting strictly from
 * the background-free 4K transparent cutout. Intentionally DISCARDS old Step 3
 * tabletop/atmosphere prompts and hardcoded stone/wood/terrazzo templates so the
 * user's revision instructions serve as 100% primary creative direction.
 * When container/tabletop removal is requested, explicitly strips any wicker
 * basket, bamboo tray, or paper liner even if baked into cutoutImage4K.
 */
export function buildMasterRevisionPrompt(
  params: MasterRevisionPromptParams
): string {
  const {
    variant,
    translatedRevisionEn,
    negativeConstraintsEn,
    drinkNameEn,
    ingredientsEn,
    includeCopy,
    copyEn,
    copyLanguage,
    productCategory,
    brandMotifs = [],
    customMotifs = [],
  } = params;

  const isSnack =
    resolveEffectiveCategory(
      productCategory,
      `${drinkNameEn} ${ingredientsEn}`
    ) === "snack";

  const combinedRev = `${translatedRevisionEn} ${negativeConstraintsEn ?? ""} ${variant.artDirectionEn}`;
  const isKawaiiHybrid =
    isKawaiiHybridStyleText(combinedRev) ||
    isKawaiiHybridStyleText(variant.styleLabel);
  const stripContainers = requestsContainerRemoval(combinedRev);
  const isFloatingOrNoSurface =
    stripContainers || revisionRequestsNoSurfaceOrContainers(combinedRev);

  const cleanCopy = copyEn.trim();
  const langDirective = describeCopyLanguageDirective(copyLanguage);
  const typographyBlock =
    includeCopy && cleanCopy.length > 0
      ? [
          "MARKETING TYPOGRAPHY INTEGRATION (ENABLED):",
          `- Target Poster Copy Language: ${langDirective}.`,
          `- Integrate ONLY the exact marketing copy verbatim: "${cleanCopy}"`,
          "- Render it in bold, crisp, high-legibility commercial poster typography harmonized with the new revised scene style.",
          "- Position the typography STRICTLY inside the central 60% Safe Zone (never entering the outer 20% margin on any edge, and never covering the hero product or brand logo).",
          "- Do NOT alter, translate, or add extra unsolicited words, prices, or watermarks.",
        ].join("\n")
      : isSnack
        ? "NO ADDED TYPOGRAPHY: Do NOT introduce any marketing headlines, extra text, logos, or watermarks unless explicitly requested in the revision instruction."
        : "NO ADDED TYPOGRAPHY: Do NOT introduce any marketing headlines, extra text, or watermarks unless explicitly requested in the revision instruction. Only the original cup brand logo may appear.";

  const heroPreservationBlock = isSnack
    ? stripContainers || isFloatingOrNoSurface
      ? FOOD_CONTAINER_FREE_EXTRACTION_RULE
      : [
          "CRITICAL HERO FOOD & TEXTURE PRESERVATION RULE (MANDATORY):",
          "- The ONLY reference image attached is the clean, background-free 4K transparent cutout of the hero snack/pastry/dish.",
          "- Preserve 100% of the exact hero food item's silhouette, piece count, flaky layers, waffle grids, dim sum pleats, fillings, and appetizing natural colors — ZERO warping, ZERO melting, ZERO distortion.",
          "- Stage the isolated hero food naturally inside the newly requested environment with cohesive lighting and appetizing editorial crispness.",
        ].join("\n")
    : [
        "CRITICAL CUP & BRAND LOGO PRESERVATION RULE (MANDATORY):",
        "- The ONLY reference image attached is the clean, background-free 4K transparent cutout of the hero beverage cup.",
        "- Preserve 100% of the cup's exact geometry, lid, straw, liquid layers, ice, toppings, and EVERY brand logo/lettering with pixel-faithful accuracy — ZERO warping, ZERO redrawing, ZERO distortion.",
        isFloatingOrNoSurface
          ? "- FLOATING / CONTAINER-FREE RULE: Even if the cutout contains a coaster, sleeve holder, or tray beneath the cup, REMOVE it completely and render ONLY the isolated beverage cup floating dynamically in mid-air inside the new vibrant bright background world — strictly DO NOT add any wooden table, stone counter, coaster, tray, or dark heavy studio shadow."
          : "- Integrate the isolated beverage cup naturally into the newly requested environment with cohesive lighting and crisp highlights.",
      ].join("\n");

  const negativeBlock = [
    "STRICT NEGATIVE CONSTRAINTS (MUST OBEY 100%):",
    negativeConstraintsEn?.trim() ||
      (isKawaiiHybrid
        ? "Strictly NO garbled AI text, NO fake storefront signage lettering, NO distorted brand logos, NO dark gloomy shadows, and NO cartoonizing the photo-realistic hero drink or snack."
        : isFloatingOrNoSurface
          ? "Floating dynamic hero composition in a bright, luminous, colorful world — strictly NO wicker baskets, NO bamboo trays, NO paper liners, NO wooden tables, NO dark wood, NO stone/slate/marble countertops, NO plates, NO bowls, NO containers, NO dark gloomy shadows, NO rigid dark studio backdrops."
          : "Strictly discard any previous unwanted tabletops, baskets, trays, paper liners, plates, dark backgrounds, or rigid studio clutter not requested in the revision instruction."),
  ].join("\n");

  const lightingAndFinish = isKawaiiHybrid
    ? KAWAII_HYBRID_PHOTO_DIRECTION
    : isFloatingOrNoSurface
      ? "LIGHTING & COMMERCIAL FINISH: Bright, luminous, joyful high-key commercial campaign lighting with crisp clean highlights on the floating hero product, rich harmonious vibrant colors, razor-sharp hero clarity, zero murky shadows, zero frames or borders."
      : "LIGHTING & COMMERCIAL FINISH: High-end commercial advertising lighting tailored 100% to the user's revised creative direction, crisp edge-to-edge clarity on the hero product, balanced highlights, zero AI artifacts, zero borders or frames.";

  const brandMotifsBlock = buildBrandMotifsPromptBlock(brandMotifs, {
    context: "promo",
    styleHint: isKawaiiHybrid ? "kawaii-hybrid" : "editorial-photo",
    customMotifs,
  });

  return [
    `FRESH 4K MASTER GRAPHIC REDESIGN FROM CLEAN CUTOUT — VARIANT ${variant.variantIndex}: ${variant.styleLabel.toUpperCase()}`,
    stripContainers
      ? "REFERENCE IMAGE RULE (EXTRACT PURE FOOD ONLY): The attached image is the 4K cutout reference. Extract ONLY the pure edible hero product itself — discard any wicker basket, bamboo tray, plate, or paper liner that may appear beneath it in the cutout — and build an ENTIRELY NEW bright background world from scratch around the floating hero product."
      : "REFERENCE IMAGE RULE: The attached image is the clean, background-free 4K transparent product cutout. Build an ENTIRELY NEW background world from scratch around this exact cutout — ZERO carryover from any previous dark tabletop, tray, or old atmosphere.",
    `PRIMARY CREATIVE DIRECTION (100% OVERRIDE — HIGHEST PRIORITY): ${translatedRevisionEn}`,
    `VARIANT ${variant.variantIndex} ART DIRECTION (${variant.styleLabel}): ${variant.artDirectionEn}`,
    brandMotifsBlock,
    `HERO PRODUCT: ${drinkNameEn || (isSnack ? "Artisan specialty snack / pastry" : "Artisan specialty beverage")}${ingredientsEn ? ` featuring ${ingredientsEn}` : ""}.`,
    negativeBlock,
    lightingAndFinish,
    SAFE_MARGIN_COMPOSITION_RULE,
    heroPreservationBlock,
    typographyBlock,
    "ASPECT RATIO & OUTPUT: 1:1 square 4K ultra-crisp commercial campaign master image.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Gemini text prompt that acts as a Creative Director for Step 5 revisions and
 * direct top-card scene edits: translates the user's Chinese/English prompt into
 * vivid English, extracts strict negative constraints (including stripping baskets,
 * trays, and paper liners even if present in cutoutImage4K), AND dynamically authors
 * 3 cohesive variant titles & art-direction concepts tailored to the user's new vision.
 */
export function buildRevisionDirectorPrompt(params: {
  drinkName?: string;
  ingredients?: string;
  revisionInstruction: string;
  productCategory?: ProductCategory;
}): string {
  const category = parseProductCategory(params.productCategory);
  return [
    "You are an elite commercial F&B creative director and art-direction prompt engineer.",
    "The user wants to COMPLETELY REDESIGN the background and visual world around their 4K product cutout (discarding any previous dark tabletop, bamboo tray, wicker basket, paper liner, stone counter, or rigid studio atmosphere).",
    "TASK:",
    "1. Translate/normalize `drinkName` and `ingredients` into crisp English.",
    "2. Translate and expand `revisionInstruction` into vivid, unambiguous English (`translatedRevisionEn`) that serves as the 100% PRIMARY creative direction.",
    "3. Extract explicit `negativeConstraintsEn` enforcing everything the user wants removed or avoided. CRITICAL: If the user asks for no containers, no trays, no baskets, or no countertops (e.g., \"不要容器、不要檯面\" / \"remove containers and countertops\"), explicitly instruct: \"Extract ONLY the pure edible hero food itself (e.g., golden egg waffle / snack) and render it floating dynamically in mid-air — completely remove any wicker basket, bamboo tray, paper liner, plate, or bowl even if present in the cutout; strictly NO wooden tables, NO stone/marble countertops, NO containers, NO dark shadows.\"",
    "4. Design EXACTLY 3 distinct, exciting visual variant concepts (`variants`, indexed 1, 2, 3) tailored 100% to the user's NEW creative direction (for example, if they asked for Japanese kawaii pearl mascots in a bright colorful scene: Variant 1 'Bright Kawaii Pearl World' / '明亮日系可愛珍珠世界', Variant 2 'Vibrant Pop-Art Floating Hero' / '繽紛波普懸浮主角', Variant 3 'Sunny Pastel Mascot Party' / '陽光粉彩吉祥物派對'). NEVER fall back to wooden tables, slate counters, wicker baskets, or tea house timber unless the user explicitly requested them in `revisionInstruction`!",
    `Product Category: "${category}"`,
    JSON.stringify({
      drinkName: params.drinkName || "",
      ingredients: params.ingredients || "",
      revisionInstruction: params.revisionInstruction,
    }),
    "Respond ONLY with valid JSON matching this exact schema (no markdown fences):",
    JSON.stringify(
      {
        drinkNameEn: "string (clean English product name)",
        ingredientsEn: "string (clean English ingredients list)",
        translatedRevisionEn:
          "string (rich, clear English primary creative direction based 100% on revisionInstruction)",
        negativeConstraintsEn:
          "string (explicit English negative constraints forbidding unwanted surfaces, containers, trays, dark shadows, etc.)",
        variants: [
          {
            variantIndex: 1,
            styleLabel: "string (Short catchy English concept title, 3-5 words)",
            styleLabelZhTW: "string (Short catchy Traditional Chinese concept title)",
            artDirectionEn:
              "string (Vivid 2-3 sentence English visual art direction for Variant 1 matching the user's new world & negative constraints)",
          },
          {
            variantIndex: 2,
            styleLabel: "string (Short catchy English concept title, 3-5 words)",
            styleLabelZhTW: "string (Short catchy Traditional Chinese concept title)",
            artDirectionEn:
              "string (Vivid 2-3 sentence English visual art direction for Variant 2 with a distinct composition/palette)",
          },
          {
            variantIndex: 3,
            styleLabel: "string (Short catchy English concept title, 3-5 words)",
            styleLabelZhTW: "string (Short catchy Traditional Chinese concept title)",
            artDirectionEn:
              "string (Vivid 2-3 sentence English visual art direction for Variant 3 with a distinct composition/palette)",
          },
        ],
      },
      null,
      2
    ),
  ].join("\n\n");
}

/**
 * Gemini text prompt to translate user product name / ingredients into clean,
 * unambiguous English for initial Step 5 generation.
 */
export function buildEnglishNormalizationPrompt(params: {
  drinkName?: string;
  ingredients?: string;
  revisionInstruction?: string;
}): string {
  return [
    "You are a commercial culinary & beverage photography art-direction translator.",
    "Translate and normalize the provided studio fields (beverage or food/snack/dim sum/pastry) into crisp, idiomatic, unambiguous English suitable for direct injection into an English-only commercial image/video generation model.",
    "Preserve exact meaning and intent. Do NOT add markdown formatting.",
    JSON.stringify({
      drinkName: params.drinkName || "",
      ingredients: params.ingredients || "",
      revisionInstruction: params.revisionInstruction || "",
    }),
    "Respond ONLY with valid JSON matching this exact schema:",
    JSON.stringify({
      drinkNameEn: "string (clean English product or dish name)",
      ingredientsEn: "string (clean English ingredients list)",
      translatedRevisionEn:
        "string (clean English art-direction revision instruction, empty string if none provided)",
    }),
  ].join("\n\n");
}

/* ========================================================================== */
/* Step 6: 5-Second HD Video Prompt for Google Flow / Veo (English ONLY)      */
/* ========================================================================== */

export interface VideoDirectionPromptParams {
  drinkName: string;
  ingredients: string;
  atmosphereEn: string;
  userMotionInput?: string;
  motionPreset?: VideoMotionPreset;
  aspectRatio: VideoAspectRatio;
  productCategory?: ProductCategory;
}

/**
 * Gemini AI Auto-Director prompt that crafts a tailored bilingual
 * (Traditional Chinese + English) 5-second commercial motion & VFX script
 * for either Beverages or Snacks/Pastries/Dim Sum.
 */
export function buildVideoDirectionPrompt(
  params: VideoDirectionPromptParams
): string {
  const {
    drinkName,
    ingredients,
    atmosphereEn,
    userMotionInput,
    motionPreset,
    aspectRatio,
    productCategory,
  } = params;

  const isSnack =
    resolveEffectiveCategory(
      productCategory,
      `${drinkName} ${ingredients} ${atmosphereEn}`
    ) === "snack";

  return [
    `You are an elite commercial ${isSnack ? "culinary & patisserie" : "beverage"} TV-spot director and motion VFX supervisor.`,
    `Design a rich, vivid, ad-ready 5-second 1080p commercial motion & VFX script for the ${isSnack ? "food/snack dish" : "beverage"} below while keeping the hero product geometry, any brand logo/trademark, and typography 100% undistorted.`,
    `Product Name: "${drinkName || (isSnack ? "Signature Artisan Treat" : "Signature Craft Beverage")}"`,
    `Ingredients / Highlights: "${ingredients || "(not specified)"}"`,
    `Visual Atmosphere: "${atmosphereEn || "Editorial sunlit commercial studio lighting"}"`,
    `Selected Base Motion Style: "${motionPreset || "golden-sunbeam-fizz"}"`,
    `Target Aspect Ratio: ${aspectRatio}`,
    userMotionInput?.trim()
      ? `User Custom Motion / VFX Idea (incorporate & elevate this): "${userMotionInput.trim()}"`
      : "User Custom Motion / VFX Idea: (none provided — invent the most appetizing, luxurious commercial motion & VFX choreography for these exact ingredients).",
    "REQUIREMENTS:",
    isSnack
      ? "1. Specify camera choreography (e.g., slow appetizing hero push-in, diagonal warm light glide), golden sunlit rays / warm gentle culinary steam or glistening sheen shimmer, and subtle floating depth-of-field golden bokeh or sparkles appropriate for artisan food."
      : "1. Specify camera choreography (e.g., bottom-to-top hero reveal, sweeping diagonal arc dolly-in, gentle rhythmic push-in), dynamic volumetric light rays / liquid shimmer, and ingredient-matched floating depth-of-field particles (e.g., rose petals, citrus zest droplets, emerald tea leaves, faceted ice crystals, water droplets, golden bokeh, or star sparkles).",
    "2. Provide BOTH idiomatic Traditional Chinese (`zhTW`) for user inspection AND vivid, concrete commercial English (`en`) for the rendering engine, plus brief director rationale in both languages (`reasoningZhTW`, `reasoningEn`).",
    "3. Choose `suggestedCameraStyle` from: bottom-up-reveal | diagonal-arc-drift | hero-push-pulse | top-down-glide | sweeping-slider.",
    "4. Choose 1 to 3 `suggestedSpriteThemes` from: rose-petals | citrus-zest | tea-leaves | ice-crystals | water-droplets | golden-bokeh | sparkle-stars | berry-mist.",
    "Respond ONLY with valid JSON matching this exact schema (no markdown fences):",
    JSON.stringify(
      {
        bilingualDirection: {
          zhTW: "string (Traditional Chinese 5-second commercial motion, camera, lighting & particle VFX script)",
          en: "string (Concrete English 5-second commercial motion, camera, lighting & particle VFX script)",
          reasoningZhTW:
            "string (Why this camera movement & particle VFX matches the product in zh-TW)",
          reasoningEn:
            "string (Why this camera movement & particle VFX matches the product in English)",
        },
        suggestedCameraStyle:
          "bottom-up-reveal | diagonal-arc-drift | hero-push-pulse | top-down-glide | sweeping-slider",
        suggestedSpriteThemes: isSnack
          ? ["golden-bokeh", "sparkle-stars"]
          : ["golden-bokeh", "water-droplets"],
      },
      null,
      2
    ),
  ].join("\n\n");
}

/**
 * Translates a user's Traditional Chinese or mixed-language Step 6 video
 * motion/VFX direction into concrete commercial English for downstream rendering.
 */
export function buildVideoMotionTranslationPrompt(instruction: string): string {
  return [
    "You are a commercial culinary & beverage video director & motion VFX translator.",
    "Translate the user's custom 5-second commercial video motion & VFX instruction into crisp, concrete commercial English describing camera choreography, lighting sweeps, warm steam, or floating particle elements.",
    `User Motion Instruction: "${instruction}"`,
    "Respond ONLY with valid JSON matching this exact schema (no markdown fences):",
    JSON.stringify({
      translatedMotionEn:
        "string (clear, vivid English commercial video motion & VFX direction)",
    }),
  ].join("\n\n");
}

export interface VideoPromptParams {
  drinkNameEn: string;
  atmosphereEn: string;
  aspectRatio: VideoAspectRatio;
  motionPreset?: VideoMotionPreset;
  customMotionDirectionEn?: string;
  productCategory?: ProductCategory;
}

/**
 * Strict English-only first-frame animation prompt for Google Veo / Commercial Motion Engine.
 * Drives rich commercial motion while keeping the hero product silhouette,
 * brand logo/trademark, and any marketing typography 100% static and crisp.
 */
export function buildVideoPrompt(params: VideoPromptParams): string {
  const {
    drinkNameEn,
    atmosphereEn,
    aspectRatio,
    motionPreset,
    customMotionDirectionEn,
    productCategory,
  } = params;

  const isSnack =
    resolveEffectiveCategory(
      productCategory,
      `${drinkNameEn} ${atmosphereEn}`
    ) === "snack";
  const isHot = inferIsHotFromEnglishContext(
    atmosphereEn,
    drinkNameEn,
    "",
    isSnack
  );

  const presetCue =
    motionPreset === "dynamic-hero-sparkle"
      ? "Dramatic slow commercial hero push-in with subtle arc drift, crisp studio champagne key-light sweep, and delicate optical starlight glints."
      : motionPreset === "crisp-mist-glow"
        ? isSnack
          ? "Silky floating camera push-in with soft luminous rim glow and gentle culinary warmth shimmer."
          : "Silky floating camera push-in with refreshing chilled vapor mist drifting softly upward, icy translucent rim glow, and crisp glistening droplets."
        : isSnack
          ? "Smooth cinematic arc push-in with a diagonal warm golden morning sunbeam sweeping across the hero dish and delicate warm golden bokeh particles."
          : "Smooth cinematic arc push-in with a diagonal warm golden sunbeam sweeping across the cup and ice cubes, accompanied by delicate rising fizz bubbles and soft golden bokeh particles.";

  const motionDetail = isSnack
    ? isHot
      ? "Delicate, gossamer wisps of warm culinary steam curl gently upward from the freshly prepared dish while warm golden backlit rim light shimmers subtly across flaky crusts and studio textures."
      : "Soft golden studio key light sweeps subtly across the fresh glossy culinary textures while delicate floating bokeh lights drift gently in the background depth of field."
    : isHot
      ? "Delicate, gossamer wisps of warm steam curl softly upward from the cup rim while gentle golden backlit rim light shimmers subtly across the studio surface."
      : "Glistening macro condensation droplets slowly and naturally slide down the chilled exterior of the cold beverage cup, while shimmering backlit rim light dances delicately through the translucent liquid, ice cubes, and subtle tabletop light caustics.";

  const framingNote =
    aspectRatio === "9:16"
      ? "Vertical 9:16 luxury commercial reel framing"
      : "Widescreen 16:9 luxury commercial cinema framing";

  return [
    `${framingNote} animating strictly from the provided reference first frame of ${drinkNameEn || (isSnack ? "this commercial culinary dish" : "this commercial specialty beverage")}.`,
    customMotionDirectionEn?.trim()
      ? `CUSTOM MOTION & VFX DIRECTION (HIGHEST PRIORITY): ${customMotionDirectionEn.trim()}.`
      : "",
    `CAMERA & MOTION STYLE: ${presetCue} Maintain steady cinema-rig stabilization with zero camera shake, pan jumps, or cuts.`,
    `ATMOSPHERIC MICRO-MOTION: ${motionDetail}`,
    atmosphereEn
      ? `LIGHTING & MOOD CONTINUITY: Maintain the exact scene lighting, palette, and editorial atmosphere: ${atmosphereEn}.`
      : "LIGHTING & MOOD CONTINUITY: Maintain the exact editorial studio lighting, rich surface contrast, and color grading from the reference first frame.",
    `STRICT PRODUCT & TEXT STABILITY LOCK: Keep the ${isSnack ? "hero food/dish geometry, silhouette, vessel" : "beverage cup geometry, silhouette, lid, straw"}, any brand logo/trademark, and any marketing typography in the frame 100% static, razor-sharp, legible, and completely undistorted for the entire 5-second shot. ZERO morphing, ZERO flickering letters, ZERO extra hands or objects entering the frame, ZERO scene cuts.`,
  ]
    .filter(Boolean)
    .join(" ");
}
