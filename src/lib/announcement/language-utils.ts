import type {
  AnnouncementCopyDraft,
  AnnouncementDisplayLanguage,
} from "@/types/announcement";

export type NormalizedPosterLanguage = "en" | "es" | "en-es" | "en-zh";

export interface TrilingualPosterFields {
  headlineEn: string;
  headlineEs: string;
  headlineZhTW: string;
  ribbonEn: string;
  ribbonEs: string;
  ribbonZhTW: string;
  detailsEn: string;
  detailsEs: string;
  detailsZhTW: string;
  footerEn: string;
  footerEs: string;
  footerZhTW: string;
}

export interface FormattedPosterInputs {
  festiveHeadlineInput: string;
  ribbonNoticeInput: string;
  detailsInput: string;
  footerInput: string;
}

/**
 * Normalizes legacy language codes (`bilingual`, `zh-TW`) onto our 4 primary
 * US-store Poster Language Modes (`en`, `es`, `en-es`, `en-zh`).
 */
export function normalizePosterLanguage(
  raw?: string | null
): NormalizedPosterLanguage {
  switch ((raw ?? "en").trim()) {
    case "es":
      return "es";
    case "en-es":
      return "en-es";
    case "en-zh":
    case "bilingual":
    case "zh-TW":
      return "en-zh";
    case "en":
    default:
      return "en";
  }
}

/**
 * Returns the bracketed language tag used in exported filenames and Google Drive
 * versioned subfolder names (e.g., `[EN]`, `[ES]`, `[EN-ES]`, `[EN-ZH]`) so
 * English, Spanish, and bilingual poster sets never overwrite each other.
 */
export function getAnnouncementLanguageTag(
  lang?: AnnouncementDisplayLanguage | string | null
): string {
  switch (normalizePosterLanguage(lang)) {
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

function joinUnique(parts: Array<string | undefined>, sep: string): string {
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
  return out.join(sep);
}

/**
 * Formats trilingual (`en`, `es`, `zh-TW`) structured poster fields into clean
 * single-language or two-line bilingual text for the 4 editable UI inputs.
 */
export function formatFieldsForLanguage(
  fields: TrilingualPosterFields,
  lang: AnnouncementDisplayLanguage
): FormattedPosterInputs {
  const mode = normalizePosterLanguage(lang);

  if (mode === "en") {
    return {
      festiveHeadlineInput: fields.headlineEn || fields.headlineZhTW,
      ribbonNoticeInput: fields.ribbonEn || fields.ribbonZhTW,
      detailsInput: fields.detailsEn || fields.detailsZhTW,
      footerInput:
        fields.footerEn || "GOTCHA Drinks & Dessert · Thank You For Your Support",
    };
  }

  if (mode === "es") {
    return {
      festiveHeadlineInput: fields.headlineEs || fields.headlineEn,
      ribbonNoticeInput: fields.ribbonEs || fields.ribbonEn,
      detailsInput: fields.detailsEs || fields.detailsEn,
      footerInput:
        fields.footerEs || "GOTCHA Drinks & Dessert · ¡Gracias por su apoyo!",
    };
  }

  if (mode === "en-es") {
    return {
      festiveHeadlineInput: joinUnique(
        [fields.headlineEn, fields.headlineEs],
        " · "
      ),
      ribbonNoticeInput: joinUnique(
        [fields.ribbonEn.toUpperCase(), fields.ribbonEs.toUpperCase()],
        " / "
      ),
      detailsInput: joinUnique([fields.detailsEn, fields.detailsEs], "\n"),
      footerInput: joinUnique([fields.footerEn, fields.footerEs], " · "),
    };
  }

  // en-zh
  return {
    festiveHeadlineInput: joinUnique(
      [fields.headlineEn, fields.headlineZhTW],
      " · "
    ),
    ribbonNoticeInput: joinUnique(
      [fields.ribbonEn.toUpperCase(), fields.ribbonZhTW],
      " · "
    ),
    detailsInput: joinUnique([fields.detailsEn, fields.detailsZhTW], "\n"),
    footerInput: joinUnique([fields.footerEn, fields.footerZhTW], " · "),
  };
}

export function extractTrilingualFromCopyDraft(
  draft: AnnouncementCopyDraft
): TrilingualPosterFields {
  return {
    headlineEn: (draft.festiveHeadlineEn || draft.titleEn || "").trim(),
    headlineEs: (draft.festiveHeadlineEs || draft.titleEs || "").trim(),
    headlineZhTW: (draft.festiveHeadlineZhTW || draft.titleZhTW || "").trim(),
    ribbonEn: (draft.ribbonNoticeEn || "").trim(),
    ribbonEs: (draft.ribbonNoticeEs || "").trim(),
    ribbonZhTW: (draft.ribbonNoticeZhTW || "").trim(),
    detailsEn: (draft.bodyEn || "").trim(),
    detailsEs: (draft.bodyEs || "").trim(),
    detailsZhTW: (draft.bodyZhTW || "").trim(),
    footerEn: (draft.footerEn || "").trim(),
    footerEs: (draft.footerEs || "").trim(),
    footerZhTW: (draft.footerZhTW || "").trim(),
  };
}
