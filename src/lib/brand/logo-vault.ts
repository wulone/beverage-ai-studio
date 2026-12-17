import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import {
  BRAND_LOGO_SLOTS,
  type BrandLogoAssetInfo,
  type BrandLogoLayout,
  type BrandLogoSlot,
  type BrandLogoVariant,
} from "@/types/announcement";

const BRAND_LOGOS_ROOT = path.resolve(
  /*turbopackIgnore: true*/ process.cwd(),
  "data",
  "brand-logos"
);
const MANIFEST_PATH = path.join(BRAND_LOGOS_ROOT, "manifest.json");

interface StoredLogoManifestEntry {
  slot: BrandLogoSlot;
  variant: BrandLogoVariant;
  layout: BrandLogoLayout;
  fileName: string;
  originalName: string;
  width: number;
  height: number;
  sizeBytes: number;
  uploadedAt: string;
}

type StoredLogoManifest = Partial<
  Record<BrandLogoSlot, StoredLogoManifestEntry>
>;

export function isValidBrandLogoSlot(value: string): value is BrandLogoSlot {
  return (BRAND_LOGO_SLOTS as readonly string[]).includes(value);
}

export function parseSlotMeta(slot: BrandLogoSlot): {
  variant: BrandLogoVariant;
  layout: BrandLogoLayout;
} {
  const [variant, layout] = slot.split("-") as [
    BrandLogoVariant,
    BrandLogoLayout,
  ];
  return { variant, layout };
}

async function ensureBrandLogosDir(): Promise<void> {
  await fsp.mkdir(BRAND_LOGOS_ROOT, { recursive: true });
}

async function readManifest(): Promise<StoredLogoManifest> {
  try {
    const raw = await fsp.readFile(MANIFEST_PATH, "utf8");
    const parsed = JSON.parse(raw) as StoredLogoManifest;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function writeManifest(manifest: StoredLogoManifest): Promise<void> {
  await ensureBrandLogosDir();
  await fsp.writeFile(MANIFEST_PATH, JSON.stringify(manifest, null, 2), "utf8");
}

function getLogoFilePath(slot: BrandLogoSlot): string {
  return path.join(BRAND_LOGOS_ROOT, `${slot}.png`);
}

function toPublicInfo(entry: StoredLogoManifestEntry): BrandLogoAssetInfo {
  const cacheBust = Date.parse(entry.uploadedAt) || Date.now();
  return {
    ...entry,
    url: `/api/brand-assets/${encodeURIComponent(entry.slot)}?v=${cacheBust}`,
  };
}

/**
 * Lists all uploaded GOTCHA brand logos currently stored on the VPS under
 * `data/brand-logos/`, verifying that each PNG exists on disk.
 */
export async function listBrandLogos(): Promise<
  Partial<Record<BrandLogoSlot, BrandLogoAssetInfo>>
> {
  const manifest = await readManifest();
  const result: Partial<Record<BrandLogoSlot, BrandLogoAssetInfo>> = {};

  for (const slot of BRAND_LOGO_SLOTS) {
    const filePath = getLogoFilePath(slot);
    if (!fs.existsSync(filePath)) continue;

    const existing = manifest[slot];
    if (existing) {
      result[slot] = toPublicInfo(existing);
    } else {
      // Recover metadata if PNG was placed manually on disk
      const stat = await fsp.stat(filePath);
      const meta = await sharp(filePath).metadata();
      const { variant, layout } = parseSlotMeta(slot);
      result[slot] = toPublicInfo({
        slot,
        variant,
        layout,
        fileName: `${slot}.png`,
        originalName: `${slot}.png`,
        width: meta.width ?? 0,
        height: meta.height ?? 0,
        sizeBytes: stat.size,
        uploadedAt: stat.mtime.toISOString(),
      });
    }
  }

  return result;
}

/**
 * Stores a high-resolution transparent PNG GOTCHA brand logo losslessly into
 * `data/brand-logos/[slot].png` without stretching, warping, or altering colors.
 */
export async function saveBrandLogo(params: {
  slot: BrandLogoSlot;
  buffer: Buffer;
  originalName: string;
}): Promise<BrandLogoAssetInfo> {
  const { slot, buffer, originalName } = params;
  await ensureBrandLogosDir();

  // Preserve original dimensions, alpha channel, and exact pixels as lossless PNG
  const processed = await sharp(buffer)
    .ensureAlpha()
    .png({ compressionLevel: 6, adaptiveFiltering: true })
    .toBuffer({ resolveWithObject: true });

  const filePath = getLogoFilePath(slot);
  await fsp.writeFile(filePath, processed.data);

  const { variant, layout } = parseSlotMeta(slot);
  const entry: StoredLogoManifestEntry = {
    slot,
    variant,
    layout,
    fileName: `${slot}.png`,
    originalName: originalName || `${slot}.png`,
    width: processed.info.width,
    height: processed.info.height,
    sizeBytes: processed.data.byteLength,
    uploadedAt: new Date().toISOString(),
  };

  const manifest = await readManifest();
  manifest[slot] = entry;
  await writeManifest(manifest);

  return toPublicInfo(entry);
}

/**
 * Reads the raw PNG Buffer for a specific brand logo slot, or returns null.
 */
export async function readBrandLogoBuffer(
  slot: BrandLogoSlot
): Promise<Buffer | null> {
  const filePath = getLogoFilePath(slot);
  if (!fs.existsSync(filePath)) return null;
  return fsp.readFile(filePath);
}

/**
 * Resolves the best matching uploaded logo from the vault given the desired
 * variant (`primary` | `white`) and layout (`vertical` | `horizontal`), falling
 * back cleanly to the other orientation of the same color variant first, then
 * any available logo if needed.
 */
export async function resolveBestBrandLogo(
  variant: BrandLogoVariant,
  layout: BrandLogoLayout
): Promise<{ slot: BrandLogoSlot; buffer: Buffer } | null> {
  const altLayout: BrandLogoLayout =
    layout === "vertical" ? "horizontal" : "vertical";
  const altVariant: BrandLogoVariant =
    variant === "primary" ? "white" : "primary";

  const priority: BrandLogoSlot[] = [
    `${variant}-${layout}`,
    `${variant}-${altLayout}`,
    `${altVariant}-${layout}`,
    `${altVariant}-${altLayout}`,
  ];

  for (const slot of priority) {
    const buf = await readBrandLogoBuffer(slot);
    if (buf) {
      return { slot, buffer: buf };
    }
  }
  return null;
}

/**
 * Deletes a stored brand logo PNG from `data/brand-logos/` and updates manifest.
 */
export async function deleteBrandLogo(slot: BrandLogoSlot): Promise<void> {
  const filePath = getLogoFilePath(slot);
  await fsp.rm(filePath, { force: true }).catch(() => {});
  const manifest = await readManifest();
  delete manifest[slot];
  await writeManifest(manifest);
}
