import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import sharp from "sharp";
import type {
  BilingualText,
  ExportItemProgress,
  MasterVariant,
  SavedProjectAssetsManifest,
  SavedProjectDetailResponse,
  SavedProjectMetadata,
  SavedProjectSummary,
  SavedProjectSyncTrigger,
  SavedProjectVersionEntry,
  SaveProjectResponse,
  StudioStep,
  StudioTemperature,
  UploadedBeverageItem,
  VideoAsset,
} from "@/types/studio";

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{3,80}$/;
const SAFE_FILENAME_RE = /^[a-zA-Z0-9._-]{1,140}$/;

export function getSavedProjectsRootDir(): string {
  return path.join(
    /*turbopackIgnore: true*/ process.cwd(),
    "data",
    "saved-projects"
  );
}

export function isValidProjectId(id: string): boolean {
  return SAFE_ID_RE.test(id) && !id.includes("..");
}

export function isValidAssetFileName(fileName: string): boolean {
  return (
    SAFE_FILENAME_RE.test(fileName) &&
    !fileName.includes("..") &&
    !fileName.includes("/") &&
    !fileName.includes("\\")
  );
}

function resolveProjectDir(projectId: string): string {
  if (!isValidProjectId(projectId)) {
    throw new Error("Invalid project ID.");
  }
  const root = getSavedProjectsRootDir();
  const target = path.resolve(root, projectId);
  if (!target.startsWith(`${root}${path.sep}`)) {
    throw new Error("Invalid project path.");
  }
  return target;
}

function generateProjectId(): string {
  const ts = Date.now().toString(36);
  const rand = crypto.randomBytes(4).toString("hex");
  return `proj_${ts}_${rand}`;
}

function sanitizeSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64) || "asset";
}

function extFromMime(mimeType: string | undefined, fallback: string): string {
  const normalized = (mimeType || "").toLowerCase().split(";")[0].trim();
  if (normalized === "image/jpeg" || normalized === "image/jpg") return "jpg";
  if (normalized === "image/webp") return "webp";
  if (normalized === "image/png") return "png";
  if (normalized === "video/mp4") return "mp4";
  if (normalized === "video/webm") return "webm";
  return fallback;
}

export function mimeTypeFromFileName(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".webm")) return "video/webm";
  if (lower.endsWith(".json")) return "application/json";
  return "application/octet-stream";
}

function buildAssetUrl(
  projectId: string,
  fileName: string | undefined,
  cacheTag: string
): string | null {
  if (!fileName || !isValidAssetFileName(fileName)) return null;
  return `/api/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(fileName)}?v=${encodeURIComponent(cacheTag)}`;
}

async function ensureProjectsRoot(): Promise<string> {
  const root = getSavedProjectsRootDir();
  await fs.mkdir(root, { recursive: true });
  return root;
}

async function computeDirectorySizeBytes(dirPath: string): Promise<number> {
  try {
    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    let total = 0;
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isFile()) {
        const stat = await fs.stat(fullPath).catch(() => null);
        if (stat) total += stat.size;
      } else if (entry.isDirectory()) {
        total += await computeDirectorySizeBytes(fullPath);
      }
    }
    return total;
  } catch {
    return 0;
  }
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function writeFileAtomic(filePath: string, data: Buffer | string): Promise<void> {
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  await fs.writeFile(tmpPath, data);
  await fs.rename(tmpPath, filePath);
}

async function readMetadataFile(
  projectDir: string
): Promise<SavedProjectMetadata | null> {
  try {
    const raw = await fs.readFile(path.join(projectDir, "metadata.json"), "utf8");
    const parsed = JSON.parse(raw) as SavedProjectMetadata;
    if (!parsed || typeof parsed.id !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

function toProjectSummary(
  meta: SavedProjectMetadata,
  totalSizeBytes: number
): SavedProjectSummary {
  const cacheTag = meta.updatedAt || meta.createdAt;
  const thumbFile =
    meta.assets.thumbnailFile ||
    meta.assets.masterGraphic4KFile ||
    meta.assets.cutoutImage4KFile ||
    meta.assets.rawImageFile;

  return {
    id: meta.id,
    createdAt: meta.createdAt,
    updatedAt: meta.updatedAt,
    drinkName: meta.drinkName || "Untitled Beverage",
    ingredients: meta.ingredients || "",
    thumbnailUrl: buildAssetUrl(meta.id, thumbFile, cacheTag),
    hasRawImage: Boolean(meta.assets.rawImageFile),
    hasCutout4K: Boolean(meta.assets.cutoutImage4KFile),
    hasMasterGraphic4K: Boolean(meta.assets.masterGraphic4KFile),
    hasVideo: Boolean(meta.assets.videoFile),
    variantCount: Object.keys(meta.assets.variantFiles || {}).length,
    versionCount: meta.versionHistory?.length ?? 1,
    totalSizeBytes,
  };
}

export interface SaveProjectPayloadInput {
  id?: string;
  trigger?: SavedProjectSyncTrigger;
  drinkName?: string;
  ingredients?: string;
  activeStep?: StudioStep;
  activeItemId?: string | null;
  items?: UploadedBeverageItem[];
  nameSuggestions?: SavedProjectMetadata["nameSuggestions"];
  namePrompt?: BilingualText | null;
  atmosphereInput?: string;
  temperature?: StudioTemperature;
  atmospherePrompt?: BilingualText | null;
  includeMarketingCopy?: boolean;
  copyInputZhTW?: string;
  marketingCopy?: BilingualText | null;
  variants?: MasterVariant[];
  selectedVariantId?: string | null;
  masterLocked?: boolean;
  revisionInput?: string;
  video?: VideoAsset | null;
  exportProgress?: ExportItemProgress[];
}

export interface SaveProjectBinaryFiles {
  rawImage?: { buffer: Buffer; mimeType: string };
  cutoutImage4K?: { buffer: Buffer; mimeType: string };
  masterGraphic4K?: { buffer: Buffer; mimeType: string };
  videoFile?: { buffer: Buffer; mimeType: string };
  variantFiles: Record<string, { buffer: Buffer; mimeType: string }>;
  itemRawFiles: Record<string, { buffer: Buffer; mimeType: string }>;
  itemCutoutFiles: Record<string, { buffer: Buffer; mimeType: string }>;
}

/**
 * Creates or updates a project archive inside `data/saved-projects/[projectId]/`.
 * Writes binary PNG/JPG/WebP/MP4 assets directly to disk, builds a lightweight
 * 480x480 WebP thumbnail for the Saved Projects drawer, and stores `metadata.json`.
 */
export async function saveProjectToDisk(
  input: SaveProjectPayloadInput,
  files: SaveProjectBinaryFiles
): Promise<SaveProjectResponse> {
  await ensureProjectsRoot();

  const projectId =
    input.id && isValidProjectId(input.id) ? input.id : generateProjectId();
  const projectDir = resolveProjectDir(projectId);
  await fs.mkdir(projectDir, { recursive: true });

  const existing = await readMetadataFile(projectDir);
  const now = new Date().toISOString();
  const createdAt = existing?.createdAt || now;

  const assets: SavedProjectAssetsManifest = {
    thumbnailFile: existing?.assets?.thumbnailFile,
    rawImageFile: existing?.assets?.rawImageFile,
    cutoutImage4KFile: existing?.assets?.cutoutImage4KFile,
    masterGraphic4KFile: existing?.assets?.masterGraphic4KFile,
    videoFile: existing?.assets?.videoFile,
    itemFiles: { ...(existing?.assets?.itemFiles ?? {}) },
    variantFiles: { ...(existing?.assets?.variantFiles ?? {}) },
  };

  let thumbSourceBuffer: Buffer | null = null;

  // 1. Primary Hero Raw Image
  if (files.rawImage && files.rawImage.buffer.length > 0) {
    const ext = extFromMime(files.rawImage.mimeType, "png");
    const fileName = `raw-image.${ext}`;
    await writeFileAtomic(path.join(projectDir, fileName), files.rawImage.buffer);
    assets.rawImageFile = fileName;
    if (!thumbSourceBuffer) thumbSourceBuffer = files.rawImage.buffer;
  }

  // 2. Active Hero 4K Cutout
  if (files.cutoutImage4K && files.cutoutImage4K.buffer.length > 0) {
    const ext = extFromMime(files.cutoutImage4K.mimeType, "png");
    const fileName = `cutout-4k.${ext}`;
    await writeFileAtomic(
      path.join(projectDir, fileName),
      files.cutoutImage4K.buffer
    );
    if (
      assets.cutoutImage4KFile &&
      assets.cutoutImage4KFile !== fileName &&
      isValidAssetFileName(assets.cutoutImage4KFile)
    ) {
      await fs.unlink(path.join(projectDir, assets.cutoutImage4KFile)).catch(() => {});
    }
    assets.cutoutImage4KFile = fileName;
    thumbSourceBuffer = files.cutoutImage4K.buffer;
  }

  // 3. Selected / Locked 4K Master Graphic
  if (files.masterGraphic4K && files.masterGraphic4K.buffer.length > 0) {
    const ext = extFromMime(files.masterGraphic4K.mimeType, "png");
    const fileName = `master-4k.${ext}`;
    await writeFileAtomic(
      path.join(projectDir, fileName),
      files.masterGraphic4K.buffer
    );
    if (
      assets.masterGraphic4KFile &&
      assets.masterGraphic4KFile !== fileName &&
      isValidAssetFileName(assets.masterGraphic4KFile)
    ) {
      await fs.unlink(path.join(projectDir, assets.masterGraphic4KFile)).catch(() => {});
    }
    assets.masterGraphic4KFile = fileName;
    thumbSourceBuffer = files.masterGraphic4K.buffer;
  }

  // 4. 5-Second HD Video (MP4)
  if (files.videoFile && files.videoFile.buffer.length > 0) {
    const ext = extFromMime(files.videoFile.mimeType, "mp4");
    const fileName = `video.${ext}`;
    await writeFileAtomic(path.join(projectDir, fileName), files.videoFile.buffer);
    assets.videoFile = fileName;
  }

  // 5. All Master Variants (up to 3)
  const nextVariants = input.variants ?? existing?.variants ?? [];
  const validVariantIds = new Set(nextVariants.map((v) => v.id));
  const resolvedSelectedVariantId =
    input.selectedVariantId !== undefined
      ? input.selectedVariantId
      : (existing?.selectedVariantId ?? nextVariants[0]?.id ?? null);

  // Link selected hero variant to master-4k.png so clients don't upload duplicates
  if (resolvedSelectedVariantId && assets.masterGraphic4KFile) {
    assets.variantFiles[resolvedSelectedVariantId] = assets.masterGraphic4KFile;
  }

  // Remove orphaned old variant files no longer in the workspace
  for (const [oldVariantId, oldFile] of Object.entries(assets.variantFiles)) {
    if (!validVariantIds.has(oldVariantId)) {
      if (
        isValidAssetFileName(oldFile) &&
        oldFile !== assets.masterGraphic4KFile
      ) {
        await fs.unlink(path.join(projectDir, oldFile)).catch(() => {});
      }
      delete assets.variantFiles[oldVariantId];
    }
  }

  for (const [variantId, fileObj] of Object.entries(files.variantFiles)) {
    if (fileObj.buffer.length === 0) continue;
    const ext = extFromMime(fileObj.mimeType, "png");
    const fileName = `variant_${sanitizeSegment(variantId)}.${ext}`;
    await writeFileAtomic(path.join(projectDir, fileName), fileObj.buffer);
    assets.variantFiles[variantId] = fileName;
    if (!assets.masterGraphic4KFile && !thumbSourceBuffer) {
      thumbSourceBuffer = fileObj.buffer;
    }
  }

  // 6. Batch Uploaded Items (raw + cutout per item)
  const nextItems = (input.items ?? existing?.items ?? []).map((item) => ({
    ...item,
    // Never persist transient processing flags or unconfirmed candidate keys
    cutoutStatus:
      item.cutoutStatus === "processing" ? ("idle" as const) : item.cutoutStatus,
    pendingCutoutRevision: undefined,
  }));
  const validItemIds = new Set(nextItems.map((i) => i.id));
  const resolvedActiveItemId =
    input.activeItemId !== undefined
      ? input.activeItemId
      : (existing?.activeItemId ?? nextItems[0]?.id ?? null);

  // Link active hero item to raw-image / cutout-4k.png so clients don't upload duplicates
  if (resolvedActiveItemId) {
    const existingHeroEntry = assets.itemFiles[resolvedActiveItemId] ?? {};
    assets.itemFiles[resolvedActiveItemId] = {
      ...existingHeroEntry,
      ...(assets.rawImageFile ? { rawFile: assets.rawImageFile } : {}),
      ...(assets.cutoutImage4KFile
        ? { cutoutFile: assets.cutoutImage4KFile }
        : {}),
    };
  }

  for (const [oldItemId, entry] of Object.entries(assets.itemFiles)) {
    if (!validItemIds.has(oldItemId)) {
      if (
        entry.rawFile &&
        isValidAssetFileName(entry.rawFile) &&
        entry.rawFile !== assets.rawImageFile
      ) {
        await fs.unlink(path.join(projectDir, entry.rawFile)).catch(() => {});
      }
      if (
        entry.cutoutFile &&
        isValidAssetFileName(entry.cutoutFile) &&
        entry.cutoutFile !== assets.cutoutImage4KFile
      ) {
        await fs.unlink(path.join(projectDir, entry.cutoutFile)).catch(() => {});
      }
      delete assets.itemFiles[oldItemId];
    }
  }

  for (const [itemId, fileObj] of Object.entries(files.itemRawFiles)) {
    if (fileObj.buffer.length === 0) continue;
    const ext = extFromMime(fileObj.mimeType, "png");
    const fileName = `item_${sanitizeSegment(itemId)}_raw.${ext}`;
    await writeFileAtomic(path.join(projectDir, fileName), fileObj.buffer);
    assets.itemFiles[itemId] = {
      ...(assets.itemFiles[itemId] ?? {}),
      rawFile: fileName,
    };
  }

  for (const [itemId, fileObj] of Object.entries(files.itemCutoutFiles)) {
    if (fileObj.buffer.length === 0) continue;
    const fileName = `item_${sanitizeSegment(itemId)}_cutout.png`;
    await writeFileAtomic(path.join(projectDir, fileName), fileObj.buffer);
    assets.itemFiles[itemId] = {
      ...(assets.itemFiles[itemId] ?? {}),
      cutoutFile: fileName,
    };
  }

  // 7. Generate crisp 480x480 WebP thumbnail for instant History Drawer loading
  if (!thumbSourceBuffer) {
    const fallbackCandidate =
      assets.masterGraphic4KFile ||
      assets.cutoutImage4KFile ||
      assets.rawImageFile;
    if (fallbackCandidate && isValidAssetFileName(fallbackCandidate)) {
      const candidatePath = path.join(projectDir, fallbackCandidate);
      if (await fileExists(candidatePath)) {
        thumbSourceBuffer = await fs.readFile(candidatePath).catch(() => null);
      }
    }
  }

  if (thumbSourceBuffer) {
    try {
      const thumbBuffer = await sharp(thumbSourceBuffer)
        .resize({
          width: 480,
          height: 480,
          fit: "cover",
          position: "center",
        })
        .webp({ quality: 82 })
        .toBuffer();
      const thumbFileName = "thumbnail.webp";
      await writeFileAtomic(path.join(projectDir, thumbFileName), thumbBuffer);
      assets.thumbnailFile = thumbFileName;
    } catch {
      // Non-fatal: fall back to full asset URL for thumbnail if sharp fails
    }
  }

  const prevHistory = existing?.versionHistory ?? [];
  const nextVersionNumber = prevHistory.length + 1;
  const exportedCount = (input.exportProgress ?? existing?.exportProgress ?? []).filter(
    (p) => p.status === "done"
  ).length;

  const newEntry: SavedProjectVersionEntry = {
    versionNumber: nextVersionNumber,
    savedAt: now,
    trigger: input.trigger ?? "manual",
    masterVariantId: input.selectedVariantId ?? existing?.selectedVariantId ?? null,
    hasCutout4K: Boolean(assets.cutoutImage4KFile),
    hasMasterGraphic4K: Boolean(assets.masterGraphic4KFile),
    hasVideo: Boolean(assets.videoFile),
    exportedCount: exportedCount > 0 ? exportedCount : undefined,
  };

  const metadata: SavedProjectMetadata = {
    id: projectId,
    createdAt,
    updatedAt: now,
    drinkName: (input.drinkName ?? existing?.drinkName ?? "").trim(),
    ingredients: (input.ingredients ?? existing?.ingredients ?? "").trim(),
    activeStep: input.activeStep ?? existing?.activeStep ?? 1,
    activeItemId:
      input.activeItemId !== undefined
        ? input.activeItemId
        : (existing?.activeItemId ?? null),
    items: nextItems,
    nameSuggestions: input.nameSuggestions ?? existing?.nameSuggestions ?? [],
    namePrompt:
      input.namePrompt !== undefined
        ? input.namePrompt
        : (existing?.namePrompt ?? null),
    atmosphereInput: input.atmosphereInput ?? existing?.atmosphereInput ?? "",
    temperature: input.temperature ?? existing?.temperature ?? "auto",
    atmospherePrompt:
      input.atmospherePrompt !== undefined
        ? input.atmospherePrompt
        : (existing?.atmospherePrompt ?? null),
    includeMarketingCopy:
      input.includeMarketingCopy ?? existing?.includeMarketingCopy ?? false,
    copyInputZhTW: input.copyInputZhTW ?? existing?.copyInputZhTW ?? "",
    marketingCopy:
      input.marketingCopy !== undefined
        ? input.marketingCopy
        : (existing?.marketingCopy ?? null),
    variants: nextVariants,
    selectedVariantId:
      input.selectedVariantId !== undefined
        ? input.selectedVariantId
        : (existing?.selectedVariantId ?? null),
    masterLocked: input.masterLocked ?? existing?.masterLocked ?? false,
    revisionInput: input.revisionInput ?? existing?.revisionInput ?? "",
    video:
      input.video !== undefined ? input.video : (existing?.video ?? null),
    exportProgress: input.exportProgress ?? existing?.exportProgress ?? [],
    assets,
    versionHistory: [...prevHistory, newEntry].slice(-30),
  };

  await writeFileAtomic(
    path.join(projectDir, "metadata.json"),
    JSON.stringify(metadata, null, 2)
  );

  const totalSizeBytes = await computeDirectorySizeBytes(projectDir);
  return {
    project: toProjectSummary(metadata, totalSizeBytes),
    versionNumber: nextVersionNumber,
  };
}

/**
 * Lists all saved projects sorted newest first (`updatedAt` descending).
 */
export async function listSavedProjects(): Promise<SavedProjectSummary[]> {
  const root = await ensureProjectsRoot();
  const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
  const summaries: SavedProjectSummary[] = [];

  await Promise.all(
    entries.map(async (entry) => {
      if (!entry.isDirectory() || !isValidProjectId(entry.name)) return;
      const projectDir = path.join(root, entry.name);
      const meta = await readMetadataFile(projectDir);
      if (!meta) return;
      const totalSizeBytes = await computeDirectorySizeBytes(projectDir);
      summaries.push(toProjectSummary(meta, totalSizeBytes));
    })
  );

  summaries.sort(
    (a, b) =>
      new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );

  return summaries;
}

/**
 * Loads full project metadata and asset download URLs for restoring into IndexedDB.
 */
export async function getSavedProjectDetail(
  projectId: string
): Promise<SavedProjectDetailResponse | null> {
  if (!isValidProjectId(projectId)) return null;
  const projectDir = resolveProjectDir(projectId);
  const meta = await readMetadataFile(projectDir);
  if (!meta) return null;

  const cacheTag = meta.updatedAt || meta.createdAt;
  const itemUrls: Record<string, { rawUrl?: string; cutoutUrl?: string }> = {};
  for (const [itemId, files] of Object.entries(meta.assets.itemFiles ?? {})) {
    const rawUrl = buildAssetUrl(projectId, files.rawFile, cacheTag);
    const cutoutUrl = buildAssetUrl(projectId, files.cutoutFile, cacheTag);
    itemUrls[itemId] = {
      ...(rawUrl ? { rawUrl } : {}),
      ...(cutoutUrl ? { cutoutUrl } : {}),
    };
  }

  const variantUrls: Record<string, string> = {};
  for (const [variantId, fileName] of Object.entries(
    meta.assets.variantFiles ?? {}
  )) {
    const url = buildAssetUrl(projectId, fileName, cacheTag);
    if (url) variantUrls[variantId] = url;
  }

  return {
    project: meta,
    assetUrls: {
      thumbnailUrl: buildAssetUrl(
        projectId,
        meta.assets.thumbnailFile,
        cacheTag
      ),
      rawImageUrl: buildAssetUrl(projectId, meta.assets.rawImageFile, cacheTag),
      cutoutImage4KUrl: buildAssetUrl(
        projectId,
        meta.assets.cutoutImage4KFile,
        cacheTag
      ),
      masterGraphic4KUrl: buildAssetUrl(
        projectId,
        meta.assets.masterGraphic4KFile,
        cacheTag
      ),
      videoUrl: buildAssetUrl(projectId, meta.assets.videoFile, cacheTag),
      itemUrls,
      variantUrls,
    },
  };
}

/**
 * Resolves and validates a saved binary asset path inside a project directory.
 */
export async function resolveSavedProjectAssetPath(
  projectId: string,
  fileName: string
): Promise<{ filePath: string; size: number; mimeType: string } | null> {
  if (!isValidProjectId(projectId) || !isValidAssetFileName(fileName)) {
    return null;
  }
  const projectDir = resolveProjectDir(projectId);
  const filePath = path.resolve(projectDir, fileName);
  if (!filePath.startsWith(`${projectDir}${path.sep}`)) {
    return null;
  }
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) return null;
    return {
      filePath,
      size: stat.size,
      mimeType: mimeTypeFromFileName(fileName),
    };
  } catch {
    return null;
  }
}

/**
 * Recursively deletes `data/saved-projects/[projectId]/` from the VPS disk.
 */
export async function deleteSavedProject(projectId: string): Promise<boolean> {
  if (!isValidProjectId(projectId)) return false;
  const projectDir = resolveProjectDir(projectId);
  const exists = await fileExists(projectDir);
  if (!exists) return false;
  await fs.rm(projectDir, { recursive: true, force: true });
  return true;
}
