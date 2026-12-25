import type {
  BilingualText,
  PosterCopyLanguage,
  StudioWorkspaceState,
} from "@/types/studio";
import { sanitizeDrinkNameClient } from "@/components/studio/deliverables";

export interface PromoLanguageOption {
  id: PosterCopyLanguage;
  labelEn: string;
  labelZh: string;
  labelSub: string;
  shortLabel: string;
  exportTag: string;
}

export const PROMO_LANGUAGE_OPTIONS: PromoLanguageOption[] = [
  {
    id: "en",
    labelEn: "English Only",
    labelZh: "純英文 (預設)",
    labelSub: "純英文 · Default",
    shortLabel: "English",
    exportTag: "[EN]",
  },
  {
    id: "es",
    labelEn: "Español Only",
    labelZh: "純西班牙文",
    labelSub: "純西班牙文",
    shortLabel: "Español",
    exportTag: "[ES]",
  },
  {
    id: "en-es",
    labelEn: "English + Español",
    labelZh: "英西雙語並列",
    labelSub: "英西雙語並列",
    shortLabel: "EN + ES",
    exportTag: "[EN-ES]",
  },
  {
    id: "en-zh",
    labelEn: "English + 繁體中文",
    labelZh: "英中雙語並列",
    labelSub: "英中雙語並列",
    shortLabel: "EN + 繁中",
    exportTag: "[EN-ZH]",
  },
];

export function normalizePromoLanguage(
  raw?: string | null
): PosterCopyLanguage {
  switch ((raw ?? "en").trim()) {
    case "es":
      return "es";
    case "en-es":
      return "en-es";
    case "en-zh":
      return "en-zh";
    case "en":
    default:
      return "en";
  }
}

export function getPromoLanguageTag(
  lang?: PosterCopyLanguage | string | null
): string {
  switch (normalizePromoLanguage(lang)) {
    case "es":
      return "[ES]";
    case "en-es":
      return "[EN-ES]";
    case "en-zh":
      return "[EN-ZH]";
    case "en":
    default:
      return "[EN]";
  }
}

export function getPromoLanguageLabel(
  lang?: PosterCopyLanguage | string | null
): string {
  const mode = normalizePromoLanguage(lang);
  return (
    PROMO_LANGUAGE_OPTIONS.find((o) => o.id === mode)?.labelEn ?? "English Only"
  );
}

function joinDistinctLines(parts: Array<string | undefined>): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    const clean = (part ?? "").trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out.join("\n");
}

/**
 * Resolves the exact marketing headline/tagline text to render on the poster
 * or animated video overlay for the selected Poster Copy Language Mode.
 */
export function resolveActiveMarketingCopy(
  copyPrompt: BilingualText | null | undefined,
  lang?: PosterCopyLanguage | string | null
): string {
  if (!copyPrompt) return "";
  const mode = normalizePromoLanguage(lang);
  const en = (copyPrompt.en ?? "").trim();
  const es = (copyPrompt.es ?? "").trim();
  const zh = (copyPrompt.zhTW ?? "").trim();

  if (mode === "es") {
    return es || en || zh;
  }
  if (mode === "en-es") {
    return joinDistinctLines([en, es]) || en || es || zh;
  }
  if (mode === "en-zh") {
    return joinDistinctLines([en, zh]) || en || zh || es;
  }
  return en || es || zh;
}

/**
 * Resolves the ready-to-paste social media caption (Instagram / Facebook / Uber Eats)
 * matching the selected Poster Copy Language Mode.
 */
export function resolveActiveSocialCaption(
  copyPrompt: BilingualText | null | undefined,
  lang?: PosterCopyLanguage | string | null
): string {
  if (!copyPrompt) return "";
  const mode = normalizePromoLanguage(lang);
  const en = (copyPrompt.socialCaptionEn || copyPrompt.en || "").trim();
  const es = (copyPrompt.socialCaptionEs || copyPrompt.es || "").trim();
  const zh = (copyPrompt.socialCaptionZhTW || copyPrompt.zhTW || "").trim();

  if (mode === "es") {
    return es || en || zh;
  }
  if (mode === "en-es") {
    return joinDistinctLines([en, es]);
  }
  if (mode === "en-zh") {
    return joinDistinctLines([en, zh]);
  }
  return en || es || zh;
}

/**
 * Builds the sanitized product name + bracketed language tag for Google Drive
 * versioned subfolders (e.g., `Portuguese Egg Tart [ES]`), 12-format filenames,
 * and ZIP archives so English, Spanish, and bilingual sets never overwrite each other.
 */
export function resolveExportProductTitle(
  state: Pick<
    StudioWorkspaceState,
    "drinkName" | "drinkNameEn" | "drinkNameEs" | "posterLanguage"
  >
): string {
  const mode = normalizePromoLanguage(state.posterLanguage);
  const tag = getPromoLanguageTag(mode);
  const rawName = (
    state.drinkName ||
    state.drinkNameEn ||
    state.drinkNameEs ||
    "GOTCHA Product"
  ).trim();
  // Strip any existing trailing language tag so we never double-tag
  const withoutOldTag = rawName.replace(/\s*\[(EN|ES|EN-ES|EN-ZH)\]\s*$/i, "").trim();
  const cleanBase = sanitizeDrinkNameClient(withoutOldTag || rawName);
  return `${cleanBase} ${tag}`;
}
