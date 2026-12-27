export type PosterCopyLanguage = "en" | "es" | "en-es" | "en-zh";

export interface BilingualText {
  zhTW: string;
  en: string;
  es?: string;
  reasoningZhTW?: string;
  reasoningEn?: string;
  reasoningEs?: string;
  socialCaptionEn?: string;
  socialCaptionEs?: string;
  socialCaptionZhTW?: string;
}

export type CutoutStatus = "idle" | "processing" | "done" | "error";

export interface PendingCutoutRevision {
  candidateBlobKey: string;
  width: number;
  height: number;
  instructionInput: string;
  translatedRevisionEn?: string;
  promptUsedEn: string;
  createdAt: string;
}

export interface UploadedBeverageItem {
  id: string;
  fileName: string;
  mimeType: string;
  rawBlobKey: string;
  cutoutBlobKey?: string;
  cutoutStatus: CutoutStatus;
  cutoutError?: string;
  width?: number;
  height?: number;
  lastCutoutPromptEn?: string;
  pendingCutoutRevision?: PendingCutoutRevision;
}

export interface DrinkSuggestion {
  nameZhTW: string;
  nameEn: string;
  nameEs?: string;
  rationaleZhTW: string;
  rationaleEn: string;
  rationaleEs?: string;
}

export type ProductCategory = "auto" | "beverage" | "snack";
export type BrandLogoCorner =
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right";

export type MasterVariantIndex = 1 | 2 | 3;

export interface MasterVariant {
  id: string;
  variantIndex: MasterVariantIndex;
  styleLabel: string;
  styleLabelZhTW: string;
  imageBlobKey: string;
  /** Untouched 4K master before optional GOTCHA corner logo stamping so user can toggle ON/OFF freely */
  rawImageBlobKey?: string;
  stampedLogoCorner?: BrandLogoCorner | null;
  promptEn: string;
  revisionNote?: string;
  createdAt: string;
}

export type VideoAspectRatio = "16:9" | "9:16";
export type VideoGenerationStatus = "idle" | "generating" | "done" | "error";

export type VideoRenderEngine = "veo" | "ffmpeg-cinematic";

export type VideoMotionPreset =
  | "golden-sunbeam-fizz"
  | "dynamic-hero-sparkle"
  | "crisp-mist-glow";

export type VideoCameraChoreography =
  | "bottom-up-reveal"
  | "diagonal-arc-drift"
  | "hero-push-pulse"
  | "top-down-glide"
  | "sweeping-slider";

export type VideoSpriteTheme =
  | "rose-petals"
  | "citrus-zest"
  | "tea-leaves"
  | "ice-crystals"
  | "water-droplets"
  | "golden-bokeh"
  | "sparkle-stars"
  | "berry-mist";

export interface VideoAsset {
  aspectRatio: VideoAspectRatio;
  videoBlobKey?: string;
  mimeType: string;
  promptEn: string;
  status: VideoGenerationStatus;
  error?: string;
  durationSeconds: number;
  engine?: VideoRenderEngine;
  engineLabel?: string;
  fallbackReason?: string;
  motionPreset?: VideoMotionPreset;
  cameraChoreography?: VideoCameraChoreography;
  spriteThemes?: VideoSpriteTheme[];
  includeAdCopyOverlay?: boolean;
  renderSeed?: number;
}

export const DELIVERABLE_KEYS = [
  "4K去背圖檔",
  "美工後的4K圖檔",
  "Clover Pos",
  "Letter直印",
  "Letter橫印",
  "官網電腦版",
  "官網手機版",
  "IG",
  "Facebook",
  "Uber Eats Menu",
  "DoorDash Menu",
  "動態影音",
] as const;

export type DeliverableKey = (typeof DELIVERABLE_KEYS)[number];

export type DeliverableKind = "cutout" | "master" | "crop" | "video";

export interface DeliverableSpec {
  key: DeliverableKey;
  labelEn: string;
  width: number | null;
  height: number | null;
  ext: "png" | "mp4";
  aspectLabel: string;
  kind: DeliverableKind;
}

export type ExportItemStatus =
  | "pending"
  | "processing"
  | "uploading"
  | "done"
  | "error";

export interface ExportItemProgress {
  key: DeliverableKey;
  fileName?: string;
  version?: number;
  status: ExportItemStatus;
  driveFileId?: string;
  webViewLink?: string;
  sizeBytes?: number;
  error?: string;
}

export interface ExportedDriveSubfolder {
  folderId: string;
  folderName: string;
  folderUrl: string;
  version: number;
}

export type StudioStep = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type StudioTemperature = "cold" | "hot" | "auto";

export type BuiltInGotchaMotifId =
  | "pearls-tea-mascots"
  | "boba-cup-doodles"
  | "bunny-cat-chefs"
  | "shiba-bear-barista"
  | "taro-pudding-buddies"
  | "egg-waffle-tart-friends"
  | "dimsum-bamboo-steamer"
  | "fresh-fruit-splashes"
  | "ice-cubes-milk-swirl"
  | "orlando-landmarks"
  | "sakura-botanicals"
  | "cozy-cafe-awning"
  | "seasonal-holiday"
  | "hearts-sparkles-bubbles"
  | "fireworks-ribbons-confetti";

export type GotchaMotifCategory =
  | "mascots"
  | "food-drinks"
  | "scenic"
  | "festive"
  | "custom";

export type GotchaIllustrationMotifId =
  | BuiltInGotchaMotifId
  | `featured:${string}`
  | `custom:${string}`;

export interface CustomFeaturedMotif {
  /** Stored with `featured:` prefix (e.g. `featured:motif_abc123`) */
  id: `featured:${string}`;
  labelZh: string;
  labelEn: string;
  shortDescZh: string;
  shortDescEn: string;
  emoji: string;
  category: GotchaMotifCategory;
  promptFragmentEn: string;
  createdAt: string;
}

export interface StudioWorkspaceState {
  projectId?: string;
  projectCreatedAt?: string;
  projectLastSyncedAt?: string;
  activeStep: StudioStep;
  productCategory?: ProductCategory;
  detectedProductCategory?: "beverage" | "snack";
  items: UploadedBeverageItem[];
  activeItemId: string | null;
  drinkName: string;
  drinkNameEn?: string;
  drinkNameEs?: string;
  drinkNameZhTW?: string;
  ingredients: string;
  nameSuggestions: DrinkSuggestion[];
  namePrompt: BilingualText | null;
  atmosphereInput: string;
  temperature: StudioTemperature;
  atmospherePrompt: BilingualText | null;
  selectedBrandMotifs?: GotchaIllustrationMotifId[];
  includeMarketingCopy: boolean;
  posterLanguage?: PosterCopyLanguage;
  copyInputZhTW: string;
  copyPrompt: BilingualText | null;
  variants: MasterVariant[];
  selectedVariantId: string | null;
  masterLocked: boolean;
  revisionInput: string;
  stampBrandLogo?: boolean;
  brandLogoCorner?: BrandLogoCorner;
  brandLogoVariant?: "primary" | "white";
  brandLogoLayout?: "vertical" | "horizontal";
  videoMotionInput?: string;
  videoDirectionPrompt?: BilingualText | null;
  includeVideoAdCopy?: boolean;
  video: VideoAsset | null;
  exportProgress: ExportItemProgress[];
  lastExportedFolder?: ExportedDriveSubfolder | null;
  updatedAt: string;
}

/* ========================================================================== */
/* API Request & Response DTOs                                                */
/* ========================================================================== */

export interface ApiErrorResponse {
  error: string;
  details?: string;
}

/**
 * POST /api/ai/remove-bg
 * Request: multipart/form-data {
 *   image: File,
 *   productCategory?: ProductCategory,
 *   previousCutout?: File,
 *   revisionInstruction?: string
 * }
 */
export interface RemoveBgResponse {
  imageBase64: string;
  mimeType: string;
  width: number;
  height: number;
  promptUsedEn: string;
  translatedRevisionEn?: string;
}

/**
 * POST /api/ai/suggest-name
 * Request: multipart/form-data { image?: File, drinkName: string, ingredients: string, productCategory?: ProductCategory }
 */
export interface SuggestNameResponse {
  suggestions: DrinkSuggestion[];
  bilingualPrompt: BilingualText;
  detectedProductCategory?: "beverage" | "snack";
}

/**
 * POST /api/ai/atmosphere
 * Request: multipart/form-data {
 *   image?: File,
 *   drinkName: string,
 *   ingredients: string,
 *   userAtmosphere: string,
 *   temperature: StudioTemperature,
 *   productCategory?: ProductCategory
 * }
 */
export interface AtmosphereResponse {
  bilingualPrompt: BilingualText;
  detectedTemperature: "cold" | "hot";
  detectedProductCategory?: "beverage" | "snack";
  trendNotesZhTW: string;
  trendNotesEn: string;
}

/**
 * POST /api/ai/copywriting
 * Request: application/json
 */
export interface CopywritingRequest {
  mode: "translate" | "generate";
  drinkName: string;
  ingredients: string;
  atmosphereEn: string;
  copyInputZhTW?: string;
  productCategory?: ProductCategory;
}

export interface CopywritingResponse {
  bilingualCopy: BilingualText;
}

/**
 * POST /api/ai/generate-master
 * Request: multipart/form-data {
 *   cutoutImage: File,
 *   drinkName: string,
 *   ingredients: string,
 *   atmosphereEn: string,
 *   includeCopy: "true" | "false",
 *   copyEn: string,
 *   mode: "initial" | "revise",
 *   baseVariantImage?: File,
 *   revisionInstruction?: string
 * }
 */
export type GenerateMasterMode = "initial" | "revise";

export interface GeneratedMasterVariantDTO {
  variantIndex: MasterVariantIndex;
  styleLabel: string;
  styleLabelZhTW: string;
  imageBase64: string;
  mimeType: string;
  promptEn: string;
}

export interface GenerateMasterResponse {
  variants: GeneratedMasterVariantDTO[];
  translatedRevisionEn?: string;
}

/**
 * POST /api/ai/generate-video
 * Request: multipart/form-data {
 *   masterImage: File,
 *   aspectRatio: VideoAspectRatio,
 *   drinkName: string,
 *   atmosphereEn: string
 * }
 */
export interface VideoDirectionResponse {
  bilingualDirection: BilingualText;
  suggestedCameraStyle: VideoCameraChoreography;
  suggestedSpriteThemes: VideoSpriteTheme[];
}

export interface GenerateVideoResponse {
  videoBase64: string;
  mimeType: string;
  promptEn: string;
  aspectRatio: VideoAspectRatio;
  durationSeconds: number;
  engine?: VideoRenderEngine;
  engineLabel?: string;
  fallbackReason?: string;
  motionPreset?: VideoMotionPreset;
  cameraChoreography?: VideoCameraChoreography;
  spriteThemes?: VideoSpriteTheme[];
  includeAdCopyOverlay?: boolean;
  renderSeed?: number;
  translatedMotionEn?: string;
}

/**
 * POST /api/export/process-and-upload
 * Request: multipart/form-data {
 *   cutoutImage: File,
 *   masterImage: File,
 *   videoFile?: File,
 *   drinkName: string,
 *   folderId?: string
 * }
 * Response: application/x-ndjson stream of ExportStreamEvent lines
 */
export type ExportStreamEvent =
  | { type: "folder"; folder: ExportedDriveSubfolder }
  | { type: "progress"; item: ExportItemProgress }
  | {
      type: "complete";
      items: ExportItemProgress[];
      folderUrl: string;
      folderId?: string;
      folderName?: string;
      version?: number;
    }
  | { type: "error"; message: string };

/* ========================================================================== */
/* VPS File-System Project Archive DTOs (/api/projects)                       */
/* ========================================================================== */

export type SavedProjectSyncTrigger =
  | "manual"
  | "step5_master"
  | "step6_video"
  | "step7_export";

export interface SavedProjectVersionEntry {
  versionNumber: number;
  savedAt: string;
  trigger: SavedProjectSyncTrigger;
  masterVariantId?: string | null;
  hasCutout4K: boolean;
  hasMasterGraphic4K: boolean;
  hasVideo: boolean;
  exportedCount?: number;
}

export interface SavedProjectAssetsManifest {
  thumbnailFile?: string;
  rawImageFile?: string;
  cutoutImage4KFile?: string;
  masterGraphic4KFile?: string;
  videoFile?: string;
  itemFiles: Record<string, { rawFile?: string; cutoutFile?: string }>;
  variantFiles: Record<string, string>;
}

export interface SavedProjectMetadata {
  id: string;
  createdAt: string;
  updatedAt: string;
  drinkName: string;
  ingredients: string;
  activeStep: StudioStep;
  activeItemId: string | null;
  items: UploadedBeverageItem[];
  nameSuggestions: DrinkSuggestion[];
  namePrompt: BilingualText | null;
  atmosphereInput: string;
  temperature: StudioTemperature;
  atmospherePrompt: BilingualText | null;
  includeMarketingCopy: boolean;
  copyInputZhTW: string;
  marketingCopy: BilingualText | null;
  variants: MasterVariant[];
  selectedVariantId: string | null;
  masterLocked: boolean;
  revisionInput: string;
  video: VideoAsset | null;
  exportProgress: ExportItemProgress[];
  assets: SavedProjectAssetsManifest;
  versionHistory: SavedProjectVersionEntry[];
}

export interface SavedProjectSummary {
  id: string;
  createdAt: string;
  updatedAt: string;
  drinkName: string;
  ingredients: string;
  thumbnailUrl: string | null;
  hasRawImage: boolean;
  hasCutout4K: boolean;
  hasMasterGraphic4K: boolean;
  hasVideo: boolean;
  variantCount: number;
  versionCount: number;
  totalSizeBytes: number;
}

export interface ListProjectsResponse {
  projects: SavedProjectSummary[];
}

export interface SaveProjectResponse {
  project: SavedProjectSummary;
  versionNumber: number;
}

export interface SavedProjectDetailResponse {
  project: SavedProjectMetadata;
  assetUrls: {
    thumbnailUrl: string | null;
    rawImageUrl: string | null;
    cutoutImage4KUrl: string | null;
    masterGraphic4KUrl: string | null;
    videoUrl: string | null;
    itemUrls: Record<string, { rawUrl?: string; cutoutUrl?: string }>;
    variantUrls: Record<string, string>;
  };
}

export interface DeleteProjectResponse {
  deleted: boolean;
  id: string;
}
