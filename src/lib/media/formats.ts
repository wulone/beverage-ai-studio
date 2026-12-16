import {
  DELIVERABLE_KEYS,
  type DeliverableKey,
  type DeliverableSpec,
} from "@/types/studio";

export const DELIVERABLE_SPECS: readonly DeliverableSpec[] = [
  {
    key: "4K去背圖檔",
    labelEn: "4K Transparent Cutout",
    width: 3840,
    height: null,
    ext: "png",
    aspectLabel: "Original (3840px)",
    kind: "cutout",
  },
  {
    key: "美工後的4K圖檔",
    labelEn: "4K Master Graphic",
    width: 3840,
    height: 3840,
    ext: "png",
    aspectLabel: "1:1 (4K Master)",
    kind: "master",
  },
  {
    key: "Clover Pos",
    labelEn: "Clover POS Display",
    width: 1024,
    height: 768,
    ext: "png",
    aspectLabel: "4:3",
    kind: "crop",
  },
  {
    key: "Letter直印",
    labelEn: "US Letter Portrait",
    width: 2550,
    height: 3300,
    ext: "png",
    aspectLabel: "8.5:11",
    kind: "crop",
  },
  {
    key: "Letter橫印",
    labelEn: "US Letter Landscape",
    width: 3300,
    height: 2550,
    ext: "png",
    aspectLabel: "11:8.5",
    kind: "crop",
  },
  {
    key: "官網電腦版",
    labelEn: "Website Desktop Banner",
    width: 1920,
    height: 1080,
    ext: "png",
    aspectLabel: "16:9",
    kind: "crop",
  },
  {
    key: "官網手機版",
    labelEn: "Website Mobile Banner",
    width: 1080,
    height: 1920,
    ext: "png",
    aspectLabel: "9:16",
    kind: "crop",
  },
  {
    key: "IG",
    labelEn: "Instagram Portrait Post",
    width: 1080,
    height: 1350,
    ext: "png",
    aspectLabel: "4:5",
    kind: "crop",
  },
  {
    key: "Facebook",
    labelEn: "Facebook Feed / Cover",
    width: 1200,
    height: 630,
    ext: "png",
    aspectLabel: "1.91:1",
    kind: "crop",
  },
  {
    key: "Uber Eats Menu",
    labelEn: "Uber Eats Menu",
    width: 2880,
    height: 2304,
    ext: "png",
    aspectLabel: "5:4",
    kind: "crop",
  },
  {
    key: "DoorDash Menu",
    labelEn: "DoorDash Menu",
    width: 1400,
    height: 800,
    ext: "png",
    aspectLabel: "7:4",
    kind: "crop",
  },
  {
    key: "動態影音",
    labelEn: "5s HD Commercial Video",
    width: 1920,
    height: 1080,
    ext: "mp4",
    aspectLabel: "5s 1080p",
    kind: "video",
  },
] as const;

const DELIVERABLE_SPEC_MAP = new Map<DeliverableKey, DeliverableSpec>(
  DELIVERABLE_SPECS.map((spec) => [spec.key, spec]),
);

const DELIVERABLE_KEY_SET = new Set<string>(DELIVERABLE_KEYS);

export function isDeliverableKey(value: string): value is DeliverableKey {
  return DELIVERABLE_KEY_SET.has(value);
}

export function getDeliverableSpec(key: DeliverableKey): DeliverableSpec {
  const spec = DELIVERABLE_SPEC_MAP.get(key);
  if (!spec) {
    throw new Error(`Unknown deliverable key: "${String(key)}"`);
  }
  return spec;
}

/**
 * Sanitizes a drink name for filesystem and Google Drive safety while
 * preserving Traditional Chinese, English, digits, and safe punctuation.
 */
export function sanitizeDrinkName(name: string): string {
  if (typeof name !== "string") {
    return "Untitled Drink";
  }

  const cleaned = name
    // Strip ASCII control characters and filesystem/Drive unsafe characters
    .replace(/[\u0000-\u001F\u007F/\\:*?"<>|]/g, " ")
    // Collapse consecutive whitespace into a single space
    .replace(/\s+/g, " ")
    .trim();

  return cleaned.length > 0 ? cleaned : "Untitled Drink";
}

/**
 * Formats a Date into `YYYY-MM-DD`.
 */
export function formatDateYYYYMMDD(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Formats a deliverable filename strictly as:
 * `YYYY-MM-DD - [Drink Name] - [Image Usage] - V[N].[ext]`
 */
export function formatDeliverableFileName(
  dateStr: string,
  drinkName: string,
  usageKey: DeliverableKey,
  version: number,
  ext: "png" | "mp4",
): string {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())
    ? dateStr.trim()
    : formatDateYYYYMMDD();
  const safeDrink = sanitizeDrinkName(drinkName);
  const safeVersion = Number.isFinite(version)
    ? Math.max(0, Math.floor(version))
    : 0;

  return `${safeDate} - ${safeDrink} - ${usageKey} - V${safeVersion}.${ext}`;
}
