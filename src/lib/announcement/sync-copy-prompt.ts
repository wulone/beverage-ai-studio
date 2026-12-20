import type { AnnouncementCopyDraft } from "@/types/announcement";

export type CopyBankLang = "en" | "es" | "zh-TW";
export type CopyBankField = "headline" | "ribbon" | "details" | "footer";

export const COPY_BANK_LANGS: readonly CopyBankLang[] = [
  "en",
  "es",
  "zh-TW",
] as const;

export const COPY_BANK_FIELDS: readonly CopyBankField[] = [
  "headline",
  "ribbon",
  "details",
  "footer",
] as const;

export type PartialCopyFieldMap = Partial<Record<CopyBankField, string>>;

export interface SyncAnnouncementCopyRequest {
  sourceLang: CopyBankLang;
  fields: PartialCopyFieldMap;
  context?: PartialCopyFieldMap;
}

export interface SyncAnnouncementCopyResponse {
  sourceLang: CopyBankLang;
  syncedFields: CopyBankField[];
  translations: Partial<Record<CopyBankLang, PartialCopyFieldMap>>;
}

export function getCopyBankLangLabel(lang: CopyBankLang): {
  en: string;
  zh: string;
} {
  switch (lang) {
    case "es":
      return { en: "Español", zh: "西班牙文" };
    case "zh-TW":
      return { en: "Traditional Chinese", zh: "繁體中文" };
    case "en":
    default:
      return { en: "English", zh: "英文" };
  }
}

export function getTargetCopyLangs(sourceLang: CopyBankLang): CopyBankLang[] {
  return COPY_BANK_LANGS.filter((l) => l !== sourceLang);
}

export function readCopyFieldFromDraft(
  draft: AnnouncementCopyDraft,
  lang: CopyBankLang,
  field: CopyBankField
): string {
  if (lang === "en") {
    switch (field) {
      case "headline":
        return draft.festiveHeadlineEn || draft.titleEn || "";
      case "ribbon":
        return draft.ribbonNoticeEn || "";
      case "details":
        return draft.bodyEn || "";
      case "footer":
        return draft.footerEn || "";
    }
  }
  if (lang === "es") {
    switch (field) {
      case "headline":
        return draft.festiveHeadlineEs || draft.titleEs || "";
      case "ribbon":
        return draft.ribbonNoticeEs || "";
      case "details":
        return draft.bodyEs || "";
      case "footer":
        return draft.footerEs || "";
    }
  }
  // zh-TW
  switch (field) {
    case "headline":
      return draft.festiveHeadlineZhTW || draft.titleZhTW || "";
    case "ribbon":
      return draft.ribbonNoticeZhTW || "";
    case "details":
      return draft.bodyZhTW || "";
    case "footer":
      return draft.footerZhTW || "";
  }
}

export function readAllCopyFieldsForLang(
  draft: AnnouncementCopyDraft,
  lang: CopyBankLang
): Record<CopyBankField, string> {
  return {
    headline: readCopyFieldFromDraft(draft, lang, "headline"),
    ribbon: readCopyFieldFromDraft(draft, lang, "ribbon"),
    details: readCopyFieldFromDraft(draft, lang, "details"),
    footer: readCopyFieldFromDraft(draft, lang, "footer"),
  };
}

export function createCopyBankBaseline(
  draft: AnnouncementCopyDraft | null | undefined
): Record<string, string> {
  const baseline: Record<string, string> = {};
  if (!draft) return baseline;
  for (const lang of COPY_BANK_LANGS) {
    for (const field of COPY_BANK_FIELDS) {
      baseline[`${lang}:${field}`] = readCopyFieldFromDraft(
        draft,
        lang,
        field
      ).trim();
    }
  }
  return baseline;
}

/**
 * Pure helper that merges returned translations into an AnnouncementCopyDraft
 * for ONLY the target languages (never overwriting the source language the user
 * edited).
 */
export function applyTrilingualSyncToDraft(
  draft: AnnouncementCopyDraft,
  response: SyncAnnouncementCopyResponse
): AnnouncementCopyDraft {
  const next: AnnouncementCopyDraft = { ...draft };
  const targets = getTargetCopyLangs(response.sourceLang);

  for (const targetLang of targets) {
    const translated = response.translations[targetLang];
    if (!translated) continue;

    for (const field of response.syncedFields) {
      if (typeof translated[field] !== "string") continue;
      const val = translated[field] as string;

      if (targetLang === "en") {
        if (field === "headline") {
          next.festiveHeadlineEn = val;
          next.titleEn = val;
        } else if (field === "ribbon") {
          next.ribbonNoticeEn = val;
        } else if (field === "details") {
          next.bodyEn = val;
        } else if (field === "footer") {
          next.footerEn = val;
        }
      } else if (targetLang === "es") {
        if (field === "headline") {
          next.festiveHeadlineEs = val;
          next.titleEs = val;
        } else if (field === "ribbon") {
          next.ribbonNoticeEs = val;
        } else if (field === "details") {
          next.bodyEs = val;
        } else if (field === "footer") {
          next.footerEs = val;
        }
      } else if (targetLang === "zh-TW") {
        if (field === "headline") {
          next.festiveHeadlineZhTW = val;
          next.titleZhTW = val;
        } else if (field === "ribbon") {
          next.ribbonNoticeZhTW = val;
        } else if (field === "details") {
          next.bodyZhTW = val;
        } else if (field === "footer") {
          next.footerZhTW = val;
        }
      }
    }
  }

  return next;
}

/**
 * Builds the Gemini prompt for fast, hospitality-grade cross-language syncing
 * of edited Announcement Poster Copy Bank fields into the other two languages.
 */
export function buildTrilingualSyncPrompt(
  req: SyncAnnouncementCopyRequest
): string {
  const targetLangs = getTargetCopyLangs(req.sourceLang);
  const sourceLabel = getCopyBankLangLabel(req.sourceLang).en;
  const fieldKeys = Object.keys(req.fields).filter((k): k is CopyBankField =>
    (COPY_BANK_FIELDS as readonly string[]).includes(k)
  );

  const schemaFields: Record<string, string> = {};
  for (const fk of fieldKeys) {
    schemaFields[fk] = "string";
  }

  const outputSchema: Record<string, Record<string, string>> = {};
  for (const tl of targetLangs) {
    outputSchema[tl] = { ...schemaFields };
  }

  return [
    "You are a senior trilingual (US English, US Spanish, Traditional Chinese) hospitality & retail poster copywriter for GOTCHA Drinks & Dessert (嗑茶), a specialty boba tea and dessert shop in the United States.",
    `TASK: The user edited store announcement poster field(s) in **${sourceLabel} (${req.sourceLang})**. Translate/adapt ONLY those edited field(s) into the other two languages: ${targetLangs.map((l) => `${getCopyBankLangLabel(l).en} ("${l}")`).join(" and ")}.`,
    `EDITED SOURCE FIELDS (${req.sourceLang}):`,
    JSON.stringify(req.fields, null, 2),
    req.context
      ? `SURROUNDING POSTER CONTEXT (${req.sourceLang} — for tone/occasion alignment only, DO NOT add unrequested fields):\n${JSON.stringify(req.context, null, 2)}`
      : "",
    "LOCALIZATION & HOSPITALITY QUALITY RULES (MANDATORY):",
    "1. Preserve EVERY exact date, date range, day of week, store hour, promo number, and brand name (e.g., GOTCHA, Orlando, FL) with 100% accuracy.",
    "   - Example: Chinese '店休 / 12/23 - 12/26' -> English ribbon 'WE WILL BE CLOSED', details 'Dec 23 – Dec 26' (or full natural hours line); Spanish ribbon 'ESTAREMOS CERRADOS', details '23 al 26 de Dic' (or natural full Spanish line).",
    "2. Field-specific poster style:",
    "   - `headline`: Warm, festive or editorial poster title (e.g., 'Merry Christmas!' / '¡Feliz Navidad!' / '聖誕快樂！', or 'IMPORTANT ANNOUNCEMENT' / 'AVISO IMPORTANTE' / '重要營業公告').",
    "   - `ribbon`: Punchy, scannable callout banner (concise, high-impact — uppercase for store notices like 'WE WILL BE CLOSED' / 'ESTAREMOS CERRADOS', warm natural casing for gratitude notes like 'Thank you for your continued support!' / '¡Gracias por su continuo apoyo!').",
    "   - `details`: Clear, scannable dates, hours, or notice lines. Preserve intentional line breaks (`\\n`) from the source text.",
    "   - `footer`: Compact store signature line (e.g., 'GOTCHA Drinks & Dessert · Happy Holidays' / 'GOTCHA Drinks & Dessert · ¡Felices Fiestas!' / 'GOTCHA 嗑茶 · 祝您佳節愉快').",
    "3. Natural US-Spanish (`es`): Always use proper Spanish accents and inverted punctuation (`¡`, `¿`, `á`, `é`, `í`, `ó`, `ú`, `ñ`).",
    "4. Traditional Chinese (`zh-TW`): Always use idiomatic Taiwan Traditional Chinese (繁體中文), never Simplified Chinese.",
    "5. If an edited source field is empty (`\"\"`), output an empty string `\"\"` for that field in the target languages.",
    "OUTPUT FORMAT: Respond ONLY with valid JSON matching this exact schema (no markdown fences, no commentary):",
    JSON.stringify({ translations: outputSchema }, null, 2),
  ]
    .filter(Boolean)
    .join("\n\n");
}
