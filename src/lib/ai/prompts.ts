import type {
  CopywritingRequest,
  MasterVariantIndex,
  StudioTemperature,
  VideoAspectRatio,
  VideoMotionPreset,
} from "@/types/studio";

/* ========================================================================== */
/* Step 1: Commercial Beverage Cutout Prompt (English ONLY)                   */
/* ========================================================================== */

export interface CutoutPromptOptions {
  revisionInstructionEn?: string;
  hasPreviousCutout?: boolean;
  revisionNonce?: string;
}

/**
 * Strict English-only background removal prompt for Nano Banana.
 * Places the isolated beverage cup on a 100% flat, solid pure white (#FFFFFF)
 * background with ZERO cast shadow, ZERO reflection, and ZERO purple/magenta
 * disc beneath the cup base so Sharp's pure-white alpha matting and bottom-halo
 * cleanup yield crisp 4K RGBA transparency with zero purple shadow artifacts.
 */
export function buildCutoutPrompt(options: CutoutPromptOptions = {}): string {
  const revision = options.revisionInstructionEn?.trim();
  const nonce = options.revisionNonce?.trim();

  const lines = [
    "TASK: Precision commercial beverage product cutout and background removal.",
    "STRICT CUP-ONLY EXTRACTION (CRITICAL): Extract ONLY the clear plastic beverage cup itself (from the top dome/flat lid down to the bottom plastic rim of the cup). COMPLETELY REMOVE and discard any coaster, saucer, napkin, table surface, reflection, or dark cast shadow underneath the cup base. The bottom of the cup must float cleanly in mid-air against a 100% flat solid pure white (#FFFFFF) background with crisp, clean plastic bottom edges.",
    "SUBJECT ISOLATION: Keep ONLY the beverage cup in the foreground — including its lid, straw (if present), printed cup body, brand logo, liquid layers, foam, toppings, pearls, fruit pieces, and ice cubes. Completely remove every background element, wooden or brown coaster, stone/cork mat, saucer, napkin, tabletop, hand, prop, wall, reflection, and ambient drop shadow.",
    "PURE WHITE ZERO-SHADOW BACKGROUND REQUIREMENT (CRITICAL): Place the isolated beverage cup on a 100% flat, solid pure white (#FFFFFF, RGB 255, 255, 255) background with ZERO cast shadow, ZERO drop shadow, ZERO coaster or saucer under the base, ZERO reflection, ZERO gradient, ZERO vignette, and ZERO dark brown, gray, purple, or magenta halo under the cup base.",
    "ZERO-DISTORTION FIDELITY RULE: Preserve 100% of the original beverage cup's exact geometry, proportions, perspective, rim thickness, liquid color gradient, texture, bubbles, toppings, and ice cubes. Preserve every brand logo, emblem, wordmark, and printed character on the cup EXACTLY as shown in the source image — ZERO warping, ZERO redrawing, ZERO smoothing over letters, ZERO altering logo shapes, and ZERO hallucinated or extra text.",
    "FRAMING & EDGE QUALITY: Keep the entire cup (from the very top of the straw/lid down to the crisp plastic bottom base rim) centered cleanly inside the frame with comfortable solid pure white (#FFFFFF) breathing margin on all four sides and razor-sharp, clean outer edges.",
  ];

  if (revision) {
    lines.push(
      `USER CUTOUT REVISION INSTRUCTION (HIGHEST PRIORITY FIX): ${revision}. Apply this exact cleanup while extracting ONLY the clear plastic beverage cup itself (top lid down to bottom plastic rim), COMPLETELY REMOVING any coaster, saucer, napkin, table surface, reflection, or dark/purple cast shadow underneath the cup base against a 100% flat solid pure white (#FFFFFF) background, preserving 100% of the original cup geometry, liquid, ice cubes, and brand logo.`
    );
  }

  if (nonce) {
    lines.push(
      `REFINEMENT PASS TOKEN: ${nonce} (generate a freshly rendered, cleaner cutout directly from the original beverage photo adhering strictly to the cup-only pure #FFFFFF zero-shadow rule above).`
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
    "You are a commercial product retouching & background-removal prompt translator.",
    "Translate the user's beverage cutout revision instruction into clear, concrete, unambiguous English suitable for direct injection into an English-only commercial product background-removal image model.",
    "Focus strictly on what coaster, saucer, napkin, cast shadow, dark base residue, halo, edge artifact, or cup detail to remove or preserve.",
    `User Revision Instruction: "${instruction}"`,
    "Respond ONLY with valid JSON matching this exact schema (no markdown fences):",
    JSON.stringify({
      translatedRevisionEn:
        "string (concise, precise English cutout retouching instruction)",
    }),
  ].join("\n\n");
}

/* ========================================================================== */
/* Step 2: Multimodal Commercial Drink Naming Prompt                          */
/* ========================================================================== */

export interface SuggestNamePromptParams {
  drinkName: string;
  ingredients: string;
  hasImage: boolean;
}

export function buildSuggestNamePrompt(params: SuggestNamePromptParams): string {
  const { drinkName, ingredients, hasImage } = params;
  return [
    "You are an elite commercial beverage brand strategist and menu copywriter specializing in Taiwanese craft bubble tea, specialty cafés, and international modern beverage chains.",
    hasImage
      ? "Carefully examine the attached beverage cup photo (visual layering, liquid color, translucency, toppings, foam, fruit pieces, cup aesthetic) together with the user inputs below."
      : "Use the beverage details below to craft high-converting commercial menu names.",
    `User Current Drink Name Input: "${drinkName || "(not provided)"}"`,
    `User Ingredients / Key Components: "${ingredients || "(not provided)"}"`,
    "TASK:",
    "1. Propose EXACTLY 4 distinct, memorable, commercially viable drink names suitable for menus, POS, Uber Eats/DoorDash, and social campaigns. Cover varied commercial angles (e.g., indulgent signature, artisanal tea-house elegance, vibrant refreshing hero, modern minimalist flagship).",
    "2. Each suggestion must provide a compelling Traditional Chinese name (zh-TW, idiomatic Taiwanese beverage naming style) and a crisp, natural English commercial menu name, plus concise rationales in both zh-TW and English.",
    "3. Provide a bilingual creative brief summary (`bilingualPrompt`) explaining the visual + ingredient cues and naming strategy in both Traditional Chinese (`zhTW`) and English (`en`), with `reasoningZhTW` and `reasoningEn`.",
    "OUTPUT FORMAT: Respond ONLY with valid JSON matching this exact schema (no markdown fences, no extra commentary):",
    JSON.stringify(
      {
        suggestions: [
          {
            nameZhTW: "string (Traditional Chinese drink name)",
            nameEn: "string (Commercial English drink name)",
            rationaleZhTW: "string (Why this name converts well in zh-TW)",
            rationaleEn: "string (Why this name converts well in English)",
          },
        ],
        bilingualPrompt: {
          zhTW: "string (Traditional Chinese summary of naming direction & sensory profile)",
          en: "string (English summary of naming direction & sensory profile)",
          reasoningZhTW: "string (Visual & ingredient rationale in zh-TW)",
          reasoningEn: "string (Visual & ingredient rationale in English)",
        },
      },
      null,
      2
    ),
  ].join("\n\n");
}

/* ========================================================================== */
/* Step 3: Smart Atmosphere & Trend Art-Direction Prompt                      */
/* ========================================================================== */

export interface AtmospherePromptParams {
  drinkName: string;
  ingredients: string;
  userAtmosphere: string;
  temperature: StudioTemperature;
  hasImage: boolean;
}

export function buildAtmospherePrompt(params: AtmospherePromptParams): string {
  const { drinkName, ingredients, userAtmosphere, temperature, hasImage } = params;
  return [
    "You are a senior commercial beverage art director and food stylist with deep expertise in contemporary bubble tea, specialty coffee, and artisan fruit-tea editorial campaigns (inspired by high-end studio photography from Suzanne Clements, Joe Pellegrini, Trust commercial beverage photography, and WENYAstudio).",
    hasImage
      ? "Inspect the attached beverage cutout image carefully (cup finish, translucent liquid tones, ice cubes or hot cup silhouette, toppings, color harmony, brand vibe) alongside the inputs below."
      : "Synthesize the beverage profile and inputs below into an art-directed commercial photography scene.",
    `Drink Name: "${drinkName || "(unnamed beverage)"}"`,
    `Ingredients: "${ingredients || "(not specified)"}"`,
    `User Atmosphere / Mood Request: "${userAtmosphere || "(auto-propose the highest-converting commercial atmosphere)"}"`,
    `Temperature Preference: "${temperature}" (if "cold" or "hot", strictly honor it; if "auto", infer "cold" or "hot" from the image cues such as ice/clear cup/condensation and ingredient profile).`,
    "EVALUATION CRITERIA:",
    "- Blend the user's desired mood with the drink's visual color palette, ingredient textures, and current specialty bubble tea & artisan beverage marketing trends (clean tactile surfaces, sunlight caustics, crisp backlighting, ingredient storytelling, sculptural minimalism).",
    "- The `bilingualPrompt.en` field will be injected DIRECTLY into a 4K commercial image generator, so write it in rich, vivid, concrete English art-direction prose covering: lighting character, color palette harmony, surface textures, subtle natural ingredient styling accents, and spatial mood — WITHOUT describing text overlays or altering the cup/logo.",
    "- Keep `bilingualPrompt.zhTW` an accurate, natural Traditional Chinese mirror so the user has full prompt transparency before generating 4K imagery.",
    "- Provide concise, insightful `trendNotesZhTW` and `trendNotesEn` citing relevant contemporary beverage marketing & visual merchandising trends.",
    "OUTPUT FORMAT: Respond ONLY with valid JSON matching this exact schema (no markdown fences, no extra text):",
    JSON.stringify(
      {
        bilingualPrompt: {
          zhTW: "string (Full Traditional Chinese atmosphere & visual styling prompt)",
          en: "string (Full English commercial art-direction prompt for image generation)",
          reasoningZhTW: "string (Art direction reasoning in zh-TW)",
          reasoningEn: "string (Art direction reasoning in English)",
        },
        detectedTemperature: "cold | hot",
        trendNotesZhTW: "string (Current beverage market & visual trend notes in zh-TW)",
        trendNotesEn: "string (Current beverage market & visual trend notes in English)",
      },
      null,
      2
    ),
  ].join("\n\n");
}

/* ========================================================================== */
/* Step 4: Commercial Beverage Copywriting Prompt                             */
/* ========================================================================== */

export function buildCopywritingPrompt(req: CopywritingRequest): string {
  const modeInstructions =
    req.mode === "translate"
      ? [
          "MODE: TRANSLATE & COMMERCIAL TRANSCREATION.",
          `User Traditional Chinese Copy: "${req.copyInputZhTW ?? ""}"`,
          "Transcreate the user's Traditional Chinese copy into punchy, native-sounding, high-craft commercial English beverage marketing copy suitable for a luxury café or modern bubble tea hero poster (concise: ideally 2–8 words headline, optional short 3–6 word subline).",
          "Keep `bilingualCopy.zhTW` faithful to the user's Chinese copy (cleanly formatted), and put the polished commercial English transcreation in `bilingualCopy.en`.",
        ].join("\n")
      : [
          "MODE: AUTO-GENERATE COMMERCIAL BEVERAGE COPY.",
          "Create a punchy, appetizing, high-craft commercial marketing tagline in BOTH Traditional Chinese (`zhTW`, idiomatic Taiwanese specialty drink tone) and English (`en`, crisp global beverage brand tone).",
          "Keep the English copy compact and typographically balanced (ideally 2–8 words, max 2 short lines) so it renders cleanly inside a poster's central 60% Safe Zone without crowding the cup.",
        ].join("\n");

  return [
    "You are an award-winning bilingual (Traditional Chinese & English) beverage campaign copywriter.",
    modeInstructions,
    `Drink Name: "${req.drinkName || "(specialty beverage)"}"`,
    `Ingredients: "${req.ingredients || "(artisan ingredients)"}"`,
    `Visual Atmosphere (EN): "${req.atmosphereEn || "(editorial commercial beverage studio)"}"`,
    "OUTPUT FORMAT: Respond ONLY with valid JSON matching this exact schema (no markdown fences):",
    JSON.stringify(
      {
        bilingualCopy: {
          zhTW: "string (Concise Traditional Chinese marketing copy)",
          en: "string (Concise punchy commercial English marketing copy)",
          reasoningZhTW: "string (Copywriting strategy in zh-TW)",
          reasoningEn: "string (Copywriting strategy in English)",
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

export interface MasterGraphicPromptParams {
  variant: MasterVariantStyleSpec;
  drinkNameEn: string;
  ingredientsEn: string;
  atmosphereEn: string;
  includeCopy: boolean;
  copyEn: string;
  isHotDrink?: boolean;
}

const SHARED_PHOTOGRAPHY_DIRECTION = [
  "PHOTOGRAPHY & LIGHTING BENCHMARK: Ultra-high-end editorial commercial beverage photography inspired by Suzanne Clements, Joe Pellegrini, Trust commercial beverage photography, and WENYAstudio. Shot on medium-format commercial studio optics (90mm macro lens feel, shallow tactile depth of field with crisp edge-to-edge clarity on the entire beverage cup and logo).",
  "LIGHTING & LIQUID LUMINESCENCE: Masterful Backlighting and Rim Lighting that illuminates translucent glow through tea, fruit infusions, milk swirls, smoothies, and crystalline ice cubes, defining crisp specular highlights along the cup silhouette.",
  "SURFACE CONTRAST: Authentic physical grounding with realistic contact shadows and rich tactile contrast between the glistening beverage cup and rough natural stone, raw artisan timber, or matte terrazzo tabletop surfaces.",
].join("\n");

const SAFE_MARGIN_COMPOSITION_RULE = [
  "CRITICAL 60% CENTRAL SAFE-ZONE & 20% BLEED COMPOSITION RULE (MANDATORY):",
  "- Place ALL focal elements — the entire beverage cup (from top of straw/lid to cup base), brand logo, hero toppings, decorative ingredient props, and any optional marketing typography — STRICTLY inside the CENTRAL 60% SAFE ZONE of the 1:1 square canvas (inset at least 20% from the top, bottom, left, and right edges).",
  "- Leave a clean, continuous, natural, extendable 20% BACKGROUND BLEED (outpainting safe margin) along ALL FOUR EDGES (top 20%, bottom 20%, left 20%, right 20%).",
  "- ZERO parts of the cup, straw, lid, garnish, props, or text may cross into or get clipped by the outer 20% margin. The outer 20% must consist purely of seamless tabletop extension, natural lighting falloff, and atmospheric backdrop so the master image can be cleanly center-cropped into 16:9 widescreen, 9:16 vertical, 4:5 Instagram, Letter portrait/landscape, and delivery menu banners without cutting off any subject or text.",
].join("\n");

const CUP_AND_LOGO_PRESERVATION_RULE = [
  "CRITICAL CUP & BRAND LOGO PRESERVATION RULE (MANDATORY):",
  "- Use the provided transparent cutout beverage cup as the EXACT hero product. Preserve 100% of its exact silhouette, cup geometry, lid, straw, liquid color layers, toppings, pearls, fruit, and ice structure.",
  "- Preserve every brand logo, emblem, symbol, and printed lettering on the cup with pixel-faithful accuracy: ZERO warping, ZERO distortion, ZERO redrawing, ZERO misspellings, and ZERO hallucinated or invented logos/text.",
  "- Seamlessly integrate realistic studio lighting, reflections, and natural contact shadow beneath the cup base without altering the cup's identity.",
].join("\n");

function inferIsHotFromEnglishContext(
  atmosphereEn: string,
  drinkNameEn: string,
  ingredientsEn: string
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
  ];
  const hasHot = hotHints.some((k) => combined.includes(k));
  const hasCold = coldHints.some((k) => combined.includes(k));
  return hasHot && !hasCold;
}

/**
 * Builds a strictly English commercial prompt for generating one of the 3
 * 4K 1:1 Safe-Margin Master Graphic variants.
 */
export function buildMasterGraphicPrompt(params: MasterGraphicPromptParams): string {
  const {
    variant,
    drinkNameEn,
    ingredientsEn,
    atmosphereEn,
    includeCopy,
    copyEn,
  } = params;

  const isHot =
    params.isHotDrink ??
    inferIsHotFromEnglishContext(atmosphereEn, drinkNameEn, ingredientsEn);

  const temperatureDetail = isHot
    ? "THERMAL MICRO-DETAILS (HOT BEVERAGE): Delicate, wispy, sunlit rising steam ribbons curling gently above the cup rim inside the central 60% safe zone, conveying comforting freshly brewed warmth without obscuring the cup or logo."
    : "THERMAL MICRO-DETAILS (COLD BEVERAGE): Macro Condensation & Droplets — fine frosty chill mist and crisp, realistic heavy water droplets glistening and slowly beading along the exterior of the cold cup, refracting rim light while keeping the brand logo 100% legible and unobstructed.";

  const cleanCopyEn = copyEn.trim();
  const typographyBlock =
    includeCopy && cleanCopyEn.length > 0
      ? [
          "MARKETING TYPOGRAPHY INTEGRATION (ENABLED):",
          `- Integrate ONLY the exact English marketing copy: "${cleanCopyEn}"`,
          "- Render it in refined, razor-sharp modern editorial commercial typography with high legibility and balanced contrast against the scene.",
          "- Position the typography STRICTLY inside the central 60% Safe Zone (never entering the outer 20% margin on any edge, and never overlapping or obscuring the cup's brand logo).",
          "- Do NOT add any extra words, subtext, prices, badges, or watermarks beyond this exact English phrase.",
        ].join("\n")
      : "NO ADDED TYPOGRAPHY: Do NOT add any marketing text, headlines, slogans, labels, badges, or watermarks anywhere in the image. The ONLY text visible must be the untouched original brand logo already printed on the beverage cup.";

  return [
    `COMMERCIAL 4K MASTER CAMPAIGN GRAPHIC — VARIANT ${variant.variantIndex}: ${variant.styleLabel.toUpperCase()}`,
    `HERO PRODUCT: ${drinkNameEn || "Artisan specialty beverage"}${ingredientsEn ? ` featuring ${ingredientsEn}` : ""}.`,
    `VARIANT VISUAL STYLE: ${variant.artDirectionEn}`,
    atmosphereEn
      ? `CUSTOM ATMOSPHERE & MOOD DIRECTION: ${atmosphereEn}`
      : "CUSTOM ATMOSPHERE & MOOD DIRECTION: Fresh, luminous, appetizing modern specialty beverage campaign mood.",
    SHARED_PHOTOGRAPHY_DIRECTION,
    temperatureDetail,
    SAFE_MARGIN_COMPOSITION_RULE,
    CUP_AND_LOGO_PRESERVATION_RULE,
    typographyBlock,
    "ASPECT RATIO & FINISH: 1:1 square ultra-crisp commercial advertising master photograph, clean photorealistic color grading, zero AI artifacts, zero borders or frames.",
  ].join("\n\n");
}

export interface MasterRevisionPromptParams {
  variant: MasterVariantStyleSpec;
  translatedRevisionEn: string;
  drinkNameEn: string;
  ingredientsEn: string;
  atmosphereEn: string;
  includeCopy: boolean;
  copyEn: string;
  hasBaseVariantImage: boolean;
}

const REVISION_NUANCES: Record<MasterVariantIndex, string> = {
  1: "Interpretation A (Faithful Polish): Apply the requested revision cleanly and faithfully with balanced sunlit stone editorial clarity and subtle lighting refinement.",
  2: "Interpretation B (Elevated Drama): Apply the requested revision with richer rim-lit backlighting contrast, deeper moody terrazzo/studio texture, and crisp specular liquid glow.",
  3: "Interpretation C (Organic Warmth): Apply the requested revision with tactile natural raw-wood/botanical warmth, soft golden light falloff, and artisanal styling depth.",
};

/**
 * Builds a strictly English prompt for revising a selected master variant
 * while keeping the exact cutout cup/logo and 60% central safe zone locked.
 */
export function buildMasterRevisionPrompt(
  params: MasterRevisionPromptParams
): string {
  const {
    variant,
    translatedRevisionEn,
    drinkNameEn,
    ingredientsEn,
    atmosphereEn,
    includeCopy,
    copyEn,
    hasBaseVariantImage,
  } = params;

  const isHot = inferIsHotFromEnglishContext(
    `${atmosphereEn} ${translatedRevisionEn}`,
    drinkNameEn,
    ingredientsEn
  );

  const temperatureDetail = isHot
    ? "THERMAL MICRO-DETAILS: Preserve delicate warm rising steam wisps above the cup rim without obscuring the logo."
    : "THERMAL MICRO-DETAILS: Preserve crisp macro condensation mist and glistening sliding water droplets on the cold cup while keeping the brand logo 100% legible.";

  const cleanCopyEn = copyEn.trim();
  const typographyBlock =
    includeCopy && cleanCopyEn.length > 0
      ? `TYPOGRAPHY LOCK: Keep the exact English marketing copy "${cleanCopyEn}" crisp, legible, and strictly inside the central 60% Safe Zone unless the revision instruction explicitly modifies typography styling.`
      : "NO ADDED TYPOGRAPHY: Do NOT introduce any marketing headlines, extra text, or watermarks (unless explicitly requested by the revision). Only the original cup logo may appear.";

  const referenceExplanation = hasBaseVariantImage
    ? "REFERENCE IMAGES PROVIDED: Image 1 is the ground-truth transparent cutout of the original beverage cup (authoritative reference for exact cup shape, liquid, toppings, and brand logo). Image 2 is the previously generated master scene to be edited according to the revision instructions below."
    : "REFERENCE IMAGE PROVIDED: The attached transparent cutout is the authoritative ground-truth beverage cup (exact cup shape, liquid, toppings, and brand logo).";

  return [
    `COMMERCIAL 4K MASTER GRAPHIC REVISION — VARIANT ${variant.variantIndex}: ${variant.styleLabel.toUpperCase()}`,
    referenceExplanation,
    `USER REVISION INSTRUCTION (PRIORITY EDIT): ${translatedRevisionEn}`,
    `VARIANT REFINEMENT DIRECTION: ${REVISION_NUANCES[variant.variantIndex]}`,
    `PRODUCT CONTEXT: ${drinkNameEn || "Artisan specialty beverage"}${ingredientsEn ? ` with ${ingredientsEn}` : ""}.`,
    atmosphereEn ? `BASE ATMOSPHERE CONTEXT: ${atmosphereEn}` : "",
    SHARED_PHOTOGRAPHY_DIRECTION,
    temperatureDetail,
    SAFE_MARGIN_COMPOSITION_RULE,
    CUP_AND_LOGO_PRESERVATION_RULE,
    typographyBlock,
    "ASPECT RATIO & FINISH: 1:1 square photorealistic commercial advertising master image, zero artifacts, zero frames.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Gemini text prompt to translate user revision instructions (and optionally
 * non-ASCII drink name / ingredients) into clean, unambiguous English before
 * invoking the image/video generation models.
 */
export function buildEnglishNormalizationPrompt(params: {
  drinkName?: string;
  ingredients?: string;
  revisionInstruction?: string;
}): string {
  return [
    "You are a commercial photography art-direction translator.",
    "Translate and normalize the provided beverage studio fields into crisp, idiomatic, unambiguous English suitable for direct injection into an English-only commercial image/video generation model.",
    "Preserve exact meaning and intent. Do NOT add markdown formatting.",
    JSON.stringify({
      drinkName: params.drinkName || "",
      ingredients: params.ingredients || "",
      revisionInstruction: params.revisionInstruction || "",
    }),
    "Respond ONLY with valid JSON matching this exact schema:",
    JSON.stringify({
      drinkNameEn: "string (clean English beverage name)",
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
}

/**
 * Gemini AI Auto-Director prompt that crafts a tailored bilingual
 * (Traditional Chinese + English) 5-second commercial motion & VFX script
 * based on the drink name, ingredients, atmosphere, and optional user idea.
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
  } = params;

  return [
    "You are an elite commercial beverage TV-spot director and motion VFX supervisor.",
    "Design a rich, vivid, ad-ready 5-second 1080p commercial motion & VFX script for the beverage below while keeping the cup geometry, brand logo/trademark, and typography 100% undistorted.",
    `Drink Name: "${drinkName || "Signature Craft Beverage"}"`,
    `Ingredients / Toppings: "${ingredients || "(not specified)"}"`,
    `Visual Atmosphere: "${atmosphereEn || "Editorial sunlit commercial studio lighting"}"`,
    `Selected Base Motion Style: "${motionPreset || "golden-sunbeam-fizz"}"`,
    `Target Aspect Ratio: ${aspectRatio}`,
    userMotionInput?.trim()
      ? `User Custom Motion / VFX Idea (incorporate & elevate this): "${userMotionInput.trim()}"`
      : "User Custom Motion / VFX Idea: (none provided — invent the most appetizing, luxurious commercial motion & VFX choreography for these exact ingredients).",
    "REQUIREMENTS:",
    "1. Specify camera choreography (e.g., bottom-to-top hero reveal, sweeping diagonal arc dolly-in, gentle rhythmic push-in), dynamic volumetric light rays / liquid shimmer, and ingredient-matched floating depth-of-field particles (e.g., rose petals, citrus zest droplets, emerald tea leaves, faceted ice crystals, water droplets, golden bokeh, or star sparkles).",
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
            "string (Why this camera movement & particle VFX matches the drink in zh-TW)",
          reasoningEn:
            "string (Why this camera movement & particle VFX matches the drink in English)",
        },
        suggestedCameraStyle:
          "bottom-up-reveal | diagonal-arc-drift | hero-push-pulse | top-down-glide | sweeping-slider",
        suggestedSpriteThemes: ["golden-bokeh", "water-droplets"],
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
    "You are a commercial beverage video director & motion VFX translator.",
    "Translate the user's custom 5-second beverage video motion & VFX instruction into crisp, concrete commercial English describing camera choreography, lighting sweeps, and floating particle elements (such as rose petals, ice crystals, droplets, tea leaves, or golden bokeh).",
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
}

/**
 * Strict English-only first-frame animation prompt for Google Veo / Commercial Motion Engine.
 * Drives rich commercial motion while keeping the cup silhouette,
 * brand logo/trademark, and any marketing typography 100% static and crisp.
 */
export function buildVideoPrompt(params: VideoPromptParams): string {
  const {
    drinkNameEn,
    atmosphereEn,
    aspectRatio,
    motionPreset,
    customMotionDirectionEn,
  } = params;
  const isHot = inferIsHotFromEnglishContext(atmosphereEn, drinkNameEn, "");

  const presetCue =
    motionPreset === "dynamic-hero-sparkle"
      ? "Dramatic slow commercial hero push-in with subtle arc drift, crisp studio champagne key-light sweep, and delicate optical starlight glints catching the ice and cup rim."
      : motionPreset === "crisp-mist-glow"
        ? "Silky floating camera push-in with refreshing chilled vapor mist drifting softly upward, icy translucent rim glow, and crisp glistening droplets."
        : "Smooth cinematic arc push-in with a diagonal warm golden sunbeam sweeping across the cup and ice cubes, accompanied by delicate rising fizz bubbles and soft golden bokeh particles.";

  const motionDetail = isHot
    ? "Delicate, gossamer wisps of warm steam curl softly upward from the cup rim while gentle golden backlit rim light shimmers subtly across the studio surface."
    : "Glistening macro condensation droplets slowly and naturally slide down the chilled exterior of the cold beverage cup, while shimmering backlit rim light dances delicately through the translucent liquid, ice cubes, and subtle tabletop light caustics.";

  const framingNote =
    aspectRatio === "9:16"
      ? "Vertical 9:16 luxury commercial reel framing"
      : "Widescreen 16:9 luxury commercial cinema framing";

  return [
    `${framingNote} animating strictly from the provided reference first frame of ${drinkNameEn || "this commercial specialty beverage"}.`,
    customMotionDirectionEn?.trim()
      ? `CUSTOM MOTION & VFX DIRECTION (HIGHEST PRIORITY): ${customMotionDirectionEn.trim()}.`
      : "",
    `CAMERA & MOTION STYLE: ${presetCue} Maintain steady cinema-rig stabilization with zero camera shake, pan jumps, or cuts.`,
    `ATMOSPHERIC MICRO-MOTION: ${motionDetail}`,
    atmosphereEn
      ? `LIGHTING & MOOD CONTINUITY: Maintain the exact scene lighting, palette, and editorial atmosphere: ${atmosphereEn}.`
      : "LIGHTING & MOOD CONTINUITY: Maintain the exact editorial studio lighting, rich surface contrast, and color grading from the reference first frame.",
    "STRICT PRODUCT & TEXT STABILITY LOCK: Keep the beverage cup geometry, silhouette, lid, straw, brand logo/trademark, and any marketing typography in the frame 100% static, razor-sharp, legible, and completely undistorted for the entire 5-second shot. ZERO morphing, ZERO flickering letters, ZERO extra hands or objects entering the frame, ZERO scene cuts.",
  ]
    .filter(Boolean)
    .join(" ");
}
