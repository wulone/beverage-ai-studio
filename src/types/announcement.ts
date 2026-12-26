import type {
  BilingualText,
  ExportedDriveSubfolder,
  ExportItemProgress,
  GotchaIllustrationMotifId,
} from "./studio";

export type StudioMode = "beverage" | "announcement";

export const GOTCHA_BRAND_PALETTE = {
  primaryTeal: {
    hex: "#4E8D7C",
    cmyk: "C65 M20 Y45 K15",
    nameEn: "GOTCHA Brand Teal",
    nameZhTW: "品牌茶青綠",
  },
  charcoalGrey: {
    hex: "#595757",
    cmyk: "C0 M0 Y0 K80",
    nameEn: "Brand Charcoal Grey",
    nameZhTW: "品牌炭灰",
  },
  pureWhite: {
    hex: "#FFFFFF",
    cmyk: "C0 M0 Y0 K0",
    nameEn: "Crisp Pure White",
    nameZhTW: "純白反白",
  },
} as const;

export type BrandLogoVariant = "primary" | "white";
export type BrandLogoLayout = "vertical" | "horizontal";
export type BrandLogoPosition = "top-center" | "bottom-center";

export type BrandLogoSlot =
  | "primary-vertical"
  | "primary-horizontal"
  | "white-vertical"
  | "white-horizontal";

export const BRAND_LOGO_SLOTS: readonly BrandLogoSlot[] = [
  "primary-vertical",
  "primary-horizontal",
  "white-vertical",
  "white-horizontal",
] as const;

export interface BrandLogoAssetInfo {
  slot: BrandLogoSlot;
  variant: BrandLogoVariant;
  layout: BrandLogoLayout;
  fileName: string;
  originalName: string;
  width: number;
  height: number;
  sizeBytes: number;
  uploadedAt: string;
  url: string;
}

export interface BrandAssetsListResponse {
  logos: Partial<Record<BrandLogoSlot, BrandLogoAssetInfo>>;
}

export type AnnouncementIllustrationTheme =
  | "classic-boba"
  | "orlando-vintage"
  | "hand-drawn-doodle"
  | "new-year"
  | "christmas-winter"
  | "thanksgiving-harvest"
  | "halloween-spooky"
  | "lunar-custom";

export type AnnouncementCategory =
  | "holiday-hours"
  | "grand-opening"
  | "store-notice"
  | "seasonal-promo"
  | "custom";

export type AnnouncementTone =
  | "warm-minimal"
  | "teal-signature"
  | "festive-editorial"
  | "modern-clean";

export type AnnouncementDisplayLanguage =
  | "en"
  | "es"
  | "en-es"
  | "en-zh"
  | "zh-TW"
  | "bilingual";

export type AnnouncementSurfaceTone = "light" | "teal-dark";

export type AnnouncementRibbonAccent = "auto-festive" | "gotcha-teal" | "warm-crimson";

export interface AnnouncementCopyDraft {
  festiveHeadlineZhTW?: string;
  festiveHeadlineEn?: string;
  festiveHeadlineEs?: string;
  ribbonNoticeZhTW?: string;
  ribbonNoticeEn?: string;
  ribbonNoticeEs?: string;
  titleZhTW: string;
  titleEn: string;
  titleEs?: string;
  subtitleZhTW: string;
  subtitleEn: string;
  subtitleEs?: string;
  bodyZhTW: string;
  bodyEn: string;
  bodyEs?: string;
  footerZhTW: string;
  footerEn: string;
  footerEs?: string;
  bilingualBgPrompt: BilingualText;
}

export interface AnnouncementBgVariant {
  id: string;
  variantIndex: 0 | 1 | 2;
  styleLabel: string;
  styleLabelZhTW: string;
  surfaceTone: AnnouncementSurfaceTone;
  imageBlobKey: string;
  compositedBlobKey?: string;
  usedLogoSlot?: BrandLogoSlot | null;
  mimeType: string;
  promptEn: string;
}

export interface AnnouncementBgVariantDTO {
  variantIndex: 0 | 1 | 2;
  styleLabel: string;
  styleLabelZhTW: string;
  surfaceTone: AnnouncementSurfaceTone;
  imageBase64: string;
  mimeType: string;
  promptEn: string;
}

export interface GenerateAnnouncementBgResponse {
  variants: AnnouncementBgVariantDTO[];
  translatedRevisionEn?: string;
}

export interface CompositeAnnouncementResponse {
  imageBase64: string;
  mimeType: "image/png";
  width: number;
  height: number;
  usedLogoSlot: BrandLogoSlot | null;
}

export interface AnnouncementWorkspaceState {
  projectId?: string;
  illustrationTheme: AnnouncementIllustrationTheme;
  customScenePrompt: string;
  selectedBrandMotifs?: GotchaIllustrationMotifId[];
  category: AnnouncementCategory;
  tone: AnnouncementTone;
  festiveHeadlineInput: string;
  ribbonNoticeInput: string;
  titleInput: string;
  detailsInput: string;
  footerInput: string;
  atmosphereInput: string;
  selectedPaletteHex: string;
  ribbonAccent: AnnouncementRibbonAccent;
  polishedCopy: AnnouncementCopyDraft | null;
  bgVariants: AnnouncementBgVariant[];
  selectedBgId: string | null;
  revisionInput: string;
  logoVariant: BrandLogoVariant;
  logoLayout: BrandLogoLayout;
  logoPosition: BrandLogoPosition;
  displayLanguage: AnnouncementDisplayLanguage;
  textColorMode: "auto" | "charcoal" | "white";
  showTextPanel: boolean;
  compositedMasterBlobKey: string | null;
  compositedWidth?: number;
  compositedHeight?: number;
  exportProgress: ExportItemProgress[];
  lastExportedFolder?: ExportedDriveSubfolder | null;
  updatedAt: string;
}
