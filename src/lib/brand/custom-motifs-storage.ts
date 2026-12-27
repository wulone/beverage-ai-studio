import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type {
  CustomFeaturedMotif,
  GotchaMotifCategory,
} from "@/types/studio";

const SAFE_FEATURED_ID_RE = /^featured:[a-zA-Z0-9_-]{3,64}$/;
const VALID_CATEGORIES = new Set<GotchaMotifCategory>([
  "mascots",
  "food-drinks",
  "scenic",
  "festive",
  "custom",
]);

function getCustomMotifsFilePath(): string {
  return path.join(
    /*turbopackIgnore: true*/ process.cwd(),
    "data",
    "brand-motifs",
    "custom-motifs.json"
  );
}

async function ensureCustomMotifsDir(): Promise<string> {
  const filePath = getCustomMotifsFilePath();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  return filePath;
}

async function writeJsonAtomic(
  filePath: string,
  items: CustomFeaturedMotif[]
): Promise<void> {
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(items, null, 2), "utf8");
  await fs.rename(tmpPath, filePath);
}

export function isValidCustomMotifId(id: string): id is `featured:${string}` {
  return SAFE_FEATURED_ID_RE.test(id);
}

/**
 * Loads all user-created pre-built featured brand elements persisted on the
 * VPS disk at `data/brand-motifs/custom-motifs.json`.
 */
export async function listCustomBrandMotifs(): Promise<CustomFeaturedMotif[]> {
  try {
    const filePath = getCustomMotifsFilePath();
    const raw = await fs.readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CustomFeaturedMotif =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as CustomFeaturedMotif).id === "string" &&
        isValidCustomMotifId((item as CustomFeaturedMotif).id) &&
        typeof (item as CustomFeaturedMotif).promptFragmentEn === "string"
    );
  } catch {
    return [];
  }
}

export interface CreateCustomMotifInput {
  labelZh: string;
  labelEn: string;
  shortDescZh?: string;
  shortDescEn?: string;
  emoji?: string;
  category?: GotchaMotifCategory;
  promptFragmentEn: string;
}

/**
 * Creates and persists a new pre-built featured brand element to VPS disk so
 * it is immediately reusable across both Announcement Studio and Beverage/Snack Promo Studio.
 */
export async function createCustomBrandMotif(
  input: CreateCustomMotifInput
): Promise<CustomFeaturedMotif> {
  const filePath = await ensureCustomMotifsDir();
  const existing = await listCustomBrandMotifs();

  const id: `featured:${string}` = `featured:motif_${Date.now().toString(36)}_${crypto
    .randomBytes(3)
    .toString("hex")}`;

  const category: GotchaMotifCategory =
    input.category && VALID_CATEGORIES.has(input.category)
      ? input.category
      : "custom";

  const labelZh = input.labelZh.trim().slice(0, 60) || input.labelEn.trim().slice(0, 60);
  const labelEn = input.labelEn.trim().slice(0, 80) || labelZh;

  const created: CustomFeaturedMotif = {
    id,
    labelZh,
    labelEn,
    shortDescZh: (input.shortDescZh || labelZh).trim().slice(0, 120),
    shortDescEn: (input.shortDescEn || labelEn).trim().slice(0, 140),
    emoji: (input.emoji || "⭐").trim().slice(0, 8) || "⭐",
    category,
    promptFragmentEn: input.promptFragmentEn.trim().slice(0, 600),
    createdAt: new Date().toISOString(),
  };

  const next = [created, ...existing].slice(0, 100);
  await writeJsonAtomic(filePath, next);
  return created;
}

/**
 * Deletes a user-created pre-built featured brand element from VPS disk by ID.
 */
export async function deleteCustomBrandMotif(id: string): Promise<boolean> {
  if (!isValidCustomMotifId(id)) return false;
  const filePath = await ensureCustomMotifsDir();
  const existing = await listCustomBrandMotifs();
  const next = existing.filter((m) => m.id !== id);
  if (next.length === existing.length) return false;
  await writeJsonAtomic(filePath, next);
  return true;
}
