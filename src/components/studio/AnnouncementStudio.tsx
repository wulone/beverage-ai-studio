"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Archive,
  Check,
  CheckCircle2,
  CloudUpload,
  CupSoda,
  Download,
  ExternalLink,
  FolderOpen,
  Ghost,
  Gift,
  ImagePlus,
  Landmark,
  Languages,
  Layers,
  Leaf,
  Link2,
  Loader2,
  Megaphone,
  Palette,
  PartyPopper,
  RefreshCw,
  Save,
  ShieldCheck,
  Smile,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  EXTRA_DEFAULT_SCENE_PROMPTS,
  buildNewYearTemplate,
  detectUpcomingHoliday,
  getUpcomingNewYearYear,
  type HolidayCalendarRecommendation,
  type QuickHolidaySuggestion,
} from "@/lib/announcement/holiday-calendar";
import {
  extractTrilingualFromCopyDraft,
  formatFieldsForLanguage,
  getAnnouncementLanguageTag,
  normalizePosterLanguage,
  type NormalizedPosterLanguage,
  type TrilingualPosterFields,
} from "@/lib/announcement/language-utils";
import {
  COPY_BANK_FIELDS,
  applyTrilingualSyncToDraft,
  createCopyBankBaseline,
  getCopyBankLangLabel,
  getTargetCopyLangs,
  readAllCopyFieldsForLang,
  readCopyFieldFromDraft,
  type CopyBankField,
  type CopyBankLang,
  type PartialCopyFieldMap,
  type SyncAnnouncementCopyResponse,
} from "@/lib/announcement/sync-copy-prompt";
import {
  base64ToBlob,
  loadAnnouncementState,
  loadMediaBlob,
  saveAnnouncementState,
  saveMediaBlob,
} from "@/lib/storage/workspace-db";
import { API_MODE_HEADER, getStoredApiMode } from "@/lib/ai/api-mode";
import { useUiLocale } from "@/lib/i18n/ui-locale";
import { cn } from "@/lib/utils";
import {
  GOTCHA_BRAND_PALETTE,
  type AnnouncementBgVariant,
  type AnnouncementCopyDraft,
  type AnnouncementDisplayLanguage,
  type AnnouncementIllustrationTheme,
  type AnnouncementRibbonAccent,
  type AnnouncementWorkspaceState,
  type BrandAssetsListResponse,
  type BrandLogoAssetInfo,
  type BrandLogoSlot,
  type BrandLogoVariant,
  type CompositeAnnouncementResponse,
  type GenerateAnnouncementBgResponse,
} from "@/types/announcement";
import type {
  ExportedDriveSubfolder,
  ExportItemProgress,
  ExportStreamEvent,
} from "@/types/studio";
import { BilingualPromptPanel } from "./BilingualPromptPanel";
import { BrandMotifsSelector } from "./BrandMotifsSelector";
import {
  CLIENT_DELIVERABLE_SPECS,
  DEFAULT_DRIVE_FOLDER_ID,
  getTodayDateYYYYMMDD,
  parseApiError,
  sanitizeDrinkNameClient,
} from "./deliverables";

interface AnnouncementStudioProps {
  driveJustConnected?: boolean;
  onRefreshProjects: () => Promise<void>;
  onNotify: (message: string) => void;
}

const ANNOUNCEMENT_DELIVERABLES = CLIENT_DELIVERABLE_SPECS.filter(
  (spec) => spec.kind !== "video"
);

const POSTER_LANGUAGE_OPTIONS: Array<{
  id: NormalizedPosterLanguage;
  labelEn: string;
  labelZh: string;
  subEn: string;
  subZh: string;
  shortLabel: string;
  exportTag: string;
}> = [
  {
    id: "en",
    labelEn: "English Only",
    labelZh: "純英文 (預設)",
    subEn: "US Store Default",
    subZh: "美國門市預設",
    shortLabel: "English",
    exportTag: "[EN]",
  },
  {
    id: "es",
    labelEn: "Español Only",
    labelZh: "純西班牙文",
    subEn: "Spanish Poster",
    subZh: "西語門市海報",
    shortLabel: "Español",
    exportTag: "[ES]",
  },
  {
    id: "en-es",
    labelEn: "English + Español",
    labelZh: "英西雙語並列",
    subEn: "Bilingual EN + ES",
    subZh: "英文＋西班牙文",
    shortLabel: "EN + ES",
    exportTag: "[EN-ES]",
  },
  {
    id: "en-zh",
    labelEn: "English + 繁體中文",
    labelZh: "英中雙語並列",
    subEn: "Bilingual EN + zh-TW",
    subZh: "英文＋繁體中文",
    shortLabel: "EN + 繁中",
    exportTag: "[EN-ZH]",
  },
];

const ILLUSTRATION_THEMES: Array<{
  id: AnnouncementIllustrationTheme;
  labelEn: string;
  labelZh: string;
  accentBg: string;
  description: string;
  descriptionZh: string;
  sampleCopy: TrilingualPosterFields;
  sampleCustomScene: string;
  icon:
    | "boba"
    | "orlando"
    | "doodle"
    | "new-year"
    | "christmas"
    | "thanksgiving"
    | "halloween"
    | "lunar";
}> = [
  {
    id: "orlando-vintage",
    labelEn: "Orlando Vintage Line-Art",
    labelZh: "奧蘭多在地復古手繪風",
    accentBg: "from-[#F7F4EB] via-[#4E8D7C]/15 to-[#284B3E]/20",
    description:
      "Warm cream (#F7F4EB) double-bordered editorial poster with Lake Eola fountain, Ferris wheel, palms & #284B3E serif typography.",
    descriptionZh:
      "暖奶油紙質 (#F7F4EB) 雙框復古海報，搭配伊奧拉湖噴泉、摩天輪、棕櫚樹手繪插畫與深森林綠典雅字體。",
    sampleCopy: {
      headlineEn: "IMPORTANT ANNOUNCEMENT",
      headlineEs: "AVISO IMPORTANTE",
      headlineZhTW: "重要營業公告",
      ribbonEn: "Thank you for your continued support!",
      ribbonEs: "¡Gracias por su continuo apoyo!",
      ribbonZhTW: "感謝您一直以來的支持與喜愛！",
      detailsEn:
        "Please check the details below for our updated store hours and service information.",
      detailsEs:
        "Por favor consulte los detalles a continuación para conocer nuestro horario actualizado.",
      detailsZhTW:
        "請查閱下方最新門市營業時間與服務異動資訊，期待很快再為您奉上好茶。",
      footerEn: "LOCAL TEA SHOP · ORLANDO, FL",
      footerEs: "TIENDA DE TÉ LOCAL · ORLANDO, FL",
      footerZhTW: "LOCAL TEA SHOP · ORLANDO, FL",
    },
    sampleCustomScene:
      "暖奶油紙質 (#F7F4EB) 雙細框復古編輯風海報、茶葉枝枒點綴、底部奧蘭多地標手繪線條插畫（伊奧拉湖噴泉、摩天輪、棕櫚樹、天際線與微笑外帶珍奶杯）與深森林綠底欄",
    icon: "orlando",
  },
  {
    id: "hand-drawn-doodle",
    labelEn: "Hand-Drawn Tea Doodle",
    labelZh: "手繪 Emoji 可愛茶飲風",
    accentBg: "from-[#F7F4EB] via-[#D97A4A]/15 to-[#4E8D7C]/20",
    description:
      "Warm cream (#F7F4EB) editorial stationery framed by smiling boba cups, cute pearl & tea leaf doodles, hearts & sparkles.",
    descriptionZh:
      "暖奶油紙底 (#F7F4EB) 搭配可愛手繪微笑珍奶杯、珍珠與茶葉塗鴉、愛心與暖橘星芒點綴。",
    sampleCopy: {
      headlineEn: "IMPORTANT ANNOUNCEMENT",
      headlineEs: "AVISO IMPORTANTE",
      headlineZhTW: "門市重要公告",
      ribbonEn: "Thank you for your continued support!",
      ribbonEs: "¡Gracias por su continuo apoyo!",
      ribbonZhTW: "感謝您一直以來的支持與喜愛！",
      detailsEn:
        "Please check the details below for our updated store hours and service information.",
      detailsEs:
        "Por favor consulte los detalles a continuación para conocer nuestro horario actualizado.",
      detailsZhTW:
        "請查閱下方最新門市營業時間與活動資訊，歡迎再來喝杯療癒好茶！",
      footerEn: "GOOD TEA, GOOD TIME",
      footerEs: "BUEN TÉ, BUEN MOMENTO",
      footerZhTW: "GOOD TEA, GOOD TIME · 好茶好時光",
    },
    sampleCustomScene:
      "暖奶油紙底 (#F7F4EB) 可愛手繪 Emoji 插畫風、表情豐富的微笑珍珠角色、珍奶杯與茶葉吉祥物、愛心、暖橘星芒與空白對話框、深森林綠底欄",
    icon: "doodle",
  },
  {
    id: "classic-boba",
    labelEn: "Classic Boba Mascot Everyday",
    labelZh: "日常可愛手搖插畫風",
    accentBg: "from-[#4E8D7C]/20 to-amber-500/15",
    description:
      "Cute smiling boba cups with thick straws, happy tapioca pearl mascots & tea leaf characters.",
    descriptionZh:
      "微笑可愛的珍奶杯、粗吸管、開心珍珠精靈與綠茶葉小吉祥物環繞四周。",
    sampleCopy: {
      headlineEn: "Hello Boba Lovers!",
      headlineEs: "¡Hola Amantes del Boba!",
      headlineZhTW: "手搖控集合囉！",
      ribbonEn: "SPECIAL STORE NOTICE",
      ribbonEs: "AVISO ESPECIAL",
      ribbonZhTW: "門市特別公告",
      detailsEn:
        "Freshly Brewed Tea & Handcrafted Boba Daily 11:00 AM – 9:00 PM\nFresh tapioca pearls made in small batches — come grab your favorite cup!",
      detailsEs:
        "Té Recién Preparado y Boba Artesanal Diario 11:00 AM – 9:00 PM\nPerlas de tapioca frescas cada día — ¡ven por tu bebida favorita!",
      detailsZhTW:
        "每日現煮手作茶飲 11:00 – 21:00\n新鮮手作珍珠限量供應，歡迎提前預訂！",
      footerEn: "GOTCHA Drinks & Dessert · Freshly Brewed Daily",
      footerEs: "GOTCHA Drinks & Dessert · Recién Preparado Cada Día",
      footerZhTW: "GOTCHA 嗑茶 · 每日新鮮現泡",
    },
    sampleCustomScene:
      "微笑可愛的珍奶杯配粗吸管、開心的珍珠小角色、綠茶葉吉祥物與溫暖水彩茶葉花圈",
    icon: "boba",
  },
  {
    id: "new-year",
    labelEn: "New Year's Eve & New Year's Day",
    labelZh: "跨年元旦派對插畫風",
    accentBg: "from-amber-400/20 via-yellow-500/15 to-[#4E8D7C]/20",
    description:
      "Midnight golden fireworks, champagne confetti, countdown clock & smiling boba cups in party hats (01/01).",
    descriptionZh:
      "午夜金色煙火、香檳金彩帶、倒數時鐘及戴派對帽舉杯慶祝的微笑珍奶與珍珠吉祥物 (01/01)。",
    sampleCopy: buildNewYearTemplate(getUpcomingNewYearYear()),
    sampleCustomScene: buildNewYearTemplate(getUpcomingNewYearYear()).customScene,
    icon: "new-year",
  },
  {
    id: "christmas-winter",
    labelEn: "Christmas & Winter Holiday",
    labelZh: "聖誕節慶插畫風",
    accentBg: "from-red-500/20 to-[#4E8D7C]/20",
    description:
      "Santa Claus, reindeer sleigh, snow-dusted pine trees, twinkling fairy lights & boba cups in Santa hats.",
    descriptionZh:
      "聖誕老人與馴鹿雪橇、覆雪松樹、閃耀暖光燈串及戴聖誕帽的微笑珍奶杯。",
    sampleCopy: {
      headlineEn: "Merry Christmas!",
      headlineEs: "¡Feliz Navidad!",
      headlineZhTW: "聖誕快樂！",
      ribbonEn: "WE WILL BE CLOSED",
      ribbonEs: "ESTAREMOS CERRADOS",
      ribbonZhTW: "聖誕假期店休",
      detailsEn:
        "Dec 24 (Christmas Eve): 11:00 AM – 6:00 PM\nDec 25 (Christmas Day): Closed\nDec 26: Normal Hours Resume",
      detailsEs:
        "24 de dic (Nochebuena): 11:00 AM – 6:00 PM\n25 de dic (Navidad): Cerrado\n26 de dic: Horario Regular",
      detailsZhTW:
        "12/24 (平安夜) 11:00 – 18:00 提前打烊\n12/25 (聖誕節) 全店公休\n12/26 起恢復正常營業",
      footerEn: "GOTCHA Drinks & Dessert · Wishing You Warm Holidays",
      footerEs: "GOTCHA Drinks & Dessert · ¡Felices Fiestas!",
      footerZhTW: "GOTCHA 嗑茶 · 祝您佳節愉快",
    },
    sampleCustomScene:
      "慈祥歡樂的聖誕老人騎乘馴鹿雪橇在天空角落、雪白松樹、飄雪溫暖燈串與戴聖誕帽的微笑珍奶杯和珍珠角色",
    icon: "christmas",
  },
  {
    id: "thanksgiving-harvest",
    labelEn: "Thanksgiving Harvest",
    labelZh: "感恩節慶插畫風",
    accentBg: "from-orange-500/20 to-amber-500/20",
    description:
      "Cheerful pilgrim turkey, autumn maple leaves, pumpkins, golden wheat fields & iced boba.",
    descriptionZh:
      "歡樂感恩火雞、秋日楓葉、豐收南瓜、金色麥穗與角落的冰珍珠奶茶。",
    sampleCopy: {
      headlineEn: "Happy Thanksgiving!",
      headlineEs: "¡Feliz Día de Acción de Gracias!",
      headlineZhTW: "感恩節快樂！",
      ribbonEn: "WE WILL BE CLOSED",
      ribbonEs: "ESTAREMOS CERRADOS",
      ribbonZhTW: "感恩節公休公告",
      detailsEn:
        "Closed Thursday, Nov 26 for Thanksgiving\nReopening Friday, Nov 27 at 11:00 AM\nThank you for your warm support!",
      detailsEs:
        "Cerrado el jueves 26 de nov por Acción de Gracias\nReabrimos el viernes 27 de nov a las 11:00 AM\n¡Gracias por su cálido apoyo!",
      detailsZhTW:
        "11/26 (四) 感恩節全店公休一日\n11/27 (五) 11:00 恢復正常營業\n感謝您一直以來的支持與喜愛！",
      footerEn: "GOTCHA Drinks & Dessert · Grateful For You",
      footerEs: "GOTCHA Drinks & Dessert · Agradecidos Contigo",
      footerZhTW: "GOTCHA 嗑茶 · 感恩有您相伴",
    },
    sampleCustomScene:
      "開心微笑的清教徒火雞、秋日楓葉、南瓜、金色麥田與角落的冰珍珠奶茶杯",
    icon: "thanksgiving",
  },
  {
    id: "halloween-spooky",
    labelEn: "Halloween Spooky-Cute",
    labelZh: "萬聖節慶插畫風",
    accentBg: "from-orange-500/20 to-purple-500/20",
    description:
      "Friendly ghost, little witch on broomstick, glowing pumpkins, pearl in witch hat & full moon.",
    descriptionZh:
      "可愛小幽靈、騎掃帚小女巫、發光南瓜燈、戴巫師帽的珍珠精靈與滿月夜空。",
    sampleCopy: {
      headlineEn: "Happy Halloween!",
      headlineEs: "¡Feliz Halloween!",
      headlineZhTW: "萬聖節快樂！",
      ribbonEn: "TRICK OR BOBA",
      ribbonEs: "DULCE O BOBA",
      ribbonZhTW: "萬聖節限定活動",
      detailsEn:
        "Oct 30 – Oct 31: Visit in Costume for 12% Off All Drinks\nPlus a free limited-edition Halloween sticker while supplies last!",
      detailsEs:
        "30 – 31 de oct: Ven disfrazado y obtén 12% de descuento en bebidas\n¡Más un sticker edición limitada de Halloween!",
      detailsZhTW:
        "10/30 – 10/31 變裝來店享飲品 88 折\n打卡再贈限定萬聖手繪貼紙乙張，送完為止！",
      footerEn: "GOTCHA Drinks & Dessert · Spooky Sweet Sips",
      footerEs: "GOTCHA Drinks & Dessert · Dulces Sorbos de Halloween",
      footerZhTW: "GOTCHA 嗑茶 · 萬聖甜蜜好茶",
    },
    sampleCustomScene:
      "可愛友善的小幽靈、騎掃帚的小女巫、發光南瓜燈、戴巫師帽的微笑珍珠角色與滿月下的快樂珍奶杯",
    icon: "halloween",
  },
  {
    id: "lunar-custom",
    labelEn: "Custom Holiday / Lunar New Year",
    labelZh: "自訂節日元素 / 農曆新年",
    accentBg: "from-rose-500/20 to-amber-400/20",
    description:
      "Your custom scene prompt takes top visual priority — or start with festive red/gold lanterns & boba mascots.",
    descriptionZh:
      "以您的自訂場景描述為最高視覺優先，或直接套用農曆新年紅金燈籠與手搖吉祥物。",
    sampleCopy: {
      headlineEn: "Happy Lunar New Year!",
      headlineEs: "¡Feliz Año Nuevo Lunar!",
      headlineZhTW: "農曆新年快樂！",
      ribbonEn: "HOLIDAY HOURS",
      ribbonEs: "HORARIO FESTIVO",
      ribbonZhTW: "春節營業時間公告",
      detailsEn:
        "Lunar New Year's Eve: 11:00 AM – 5:00 PM\nDay 1 – Day 2: Closed for Family Celebration\nDay 3 Onward: Normal Hours 11:00 AM – 9:00 PM",
      detailsEs:
        "Víspera de Año Nuevo Lunar: 11:00 AM – 5:00 PM\nDía 1 – Día 2: Cerrado por Celebración Familiar\nDesde el Día 3: Horario Regular 11:00 AM – 9:00 PM",
      detailsZhTW:
        "除夕 11:00 – 17:00 提前打烊\n初一至初二 全店公休\n初三起恢復正常營業 11:00 – 21:00",
      footerEn: "GOTCHA Drinks & Dessert · Wishing You Prosperity",
      footerEs: "GOTCHA Drinks & Dessert · ¡Próspero Año Nuevo Lunar!",
      footerZhTW: "GOTCHA 嗑茶 · 敬祝新春大吉",
    },
    sampleCustomScene:
      "喜慶紅金燈籠、祥雲、綻放梅花與拿著春聯的可愛微笑珍奶杯",
    icon: "lunar",
  },
];

const LOGO_SLOT_CARDS: Array<{
  slot: BrandLogoSlot;
  titleZh: string;
  titleEn: string;
  usageZh: string;
  usageEn: string;
  darkBg: boolean;
}> = [
  {
    slot: "primary-vertical",
    titleZh: "主色綠灰 Logo · 直式堆疊",
    titleEn: "Primary Green/Charcoal · Vertical",
    usageZh: "淺色插畫頂部首選",
    usageEn: "Best for light sky / cream tops",
    darkBg: false,
  },
  {
    slot: "primary-horizontal",
    titleZh: "主色綠灰 Logo · 橫式橫幅",
    titleEn: "Primary Green/Charcoal · Horizontal",
    usageZh: "淺色插畫橫幅版型",
    usageEn: "Best for light horizontal banners",
    darkBg: false,
  },
  {
    slot: "white-vertical",
    titleZh: "純白反白 Logo · 直式堆疊",
    titleEn: "White Knockout · Vertical",
    usageZh: "#4E8D7C 深色夜空插畫首選",
    usageEn: "Best for #4E8D7C dark/teal nights",
    darkBg: true,
  },
  {
    slot: "white-horizontal",
    titleZh: "純白反白 Logo · 橫式橫幅",
    titleEn: "White Knockout · Horizontal",
    usageZh: "#4E8D7C 深色橫幅版型",
    usageEn: "Best for dark/teal banners",
    darkBg: true,
  },
];

function buildDraftFromTrilingual(
  fields: TrilingualPosterFields,
  sceneZh: string
): AnnouncementCopyDraft {
  return {
    festiveHeadlineEn: fields.headlineEn,
    festiveHeadlineEs: fields.headlineEs,
    festiveHeadlineZhTW: fields.headlineZhTW,
    ribbonNoticeEn: fields.ribbonEn,
    ribbonNoticeEs: fields.ribbonEs,
    ribbonNoticeZhTW: fields.ribbonZhTW,
    titleEn: fields.headlineEn,
    titleEs: fields.headlineEs,
    titleZhTW: fields.headlineZhTW,
    subtitleEn: "",
    subtitleEs: "",
    subtitleZhTW: "",
    bodyEn: fields.detailsEn,
    bodyEs: fields.detailsEs,
    bodyZhTW: fields.detailsZhTW,
    footerEn: fields.footerEn,
    footerEs: fields.footerEs,
    footerZhTW: fields.footerZhTW,
    bilingualBgPrompt: {
      zhTW: sceneZh,
      en: "",
    },
  };
}

function createInitialAnnouncementState(
  holidayRec?: HolidayCalendarRecommendation | null,
  lang: AnnouncementDisplayLanguage = "en"
): AnnouncementWorkspaceState {
  const themeId = holidayRec?.themeId;
  const defaultTheme =
    (themeId
      ? ILLUSTRATION_THEMES.find((t) => t.id === themeId)
      : undefined) ?? ILLUSTRATION_THEMES[0];
  const ov = holidayRec?.presetOverride;
  const trilingualFields: TrilingualPosterFields = ov ?? defaultTheme.sampleCopy;
  const scenePrompt = ov?.customScene ?? defaultTheme.sampleCustomScene;
  const normalizedLang = normalizePosterLanguage(lang);
  const formatted = formatFieldsForLanguage(trilingualFields, normalizedLang);

  return {
    illustrationTheme: defaultTheme.id,
    customScenePrompt: scenePrompt,
    selectedBrandMotifs: [],
    category: "holiday-hours",
    tone: "festive-editorial",
    festiveHeadlineInput: formatted.festiveHeadlineInput,
    ribbonNoticeInput: formatted.ribbonNoticeInput,
    titleInput: formatted.festiveHeadlineInput,
    detailsInput: formatted.detailsInput,
    footerInput: formatted.footerInput,
    atmosphereInput: "",
    selectedPaletteHex: GOTCHA_BRAND_PALETTE.primaryTeal.hex,
    ribbonAccent: "auto-festive",
    polishedCopy: buildDraftFromTrilingual(trilingualFields, scenePrompt),
    bgVariants: [],
    selectedBgId: null,
    revisionInput: "",
    logoVariant: "primary",
    logoLayout: "vertical",
    logoPosition: "top-center",
    displayLanguage: normalizedLang,
    textColorMode: "auto",
    showTextPanel: true,
    compositedMasterBlobKey: null,
    exportProgress: [],
    lastExportedFolder: null,
    updatedAt: new Date().toISOString(),
  };
}

interface DriveAuthStatusDTO {
  oauthConfigured: boolean;
  personalConnected: boolean;
  tokenExpired?: boolean;
  tokenError?: string | null;
  serviceAccountAvailable: boolean;
  activeMode: "personal_oauth" | "service_account" | "none";
  redirectUri: string | null;
}

/**
 * Compresses large opaque 4K PNG plates (often 18–30 MB each) into compact,
 * visually crisp 3840px WebP/JPEG (~1.5–3 MB) before multipart upload so
 * mobile cellular uploads and Nginx reverse proxies never hit 413 Payload Too
 * Large or timeout. The server's Sharp compositor still renders all 11 final
 * deliverables at full target resolution as crisp PNGs with the lossless
 * transparent GOTCHA PNG logo from the VPS Logo Vault.
 */
async function compressOpaquePlateForUpload(
  blob: Blob,
  baseName: string,
  maxBytes = 4 * 1024 * 1024
): Promise<File> {
  const fallbackExt = blob.type === "image/webp" ? "webp" : blob.type === "image/jpeg" ? "jpg" : "png";
  if (typeof window === "undefined" || blob.size <= maxBytes) {
    return new File([blob], `${baseName}.${fallbackExt}`, {
      type: blob.type || "image/png",
    });
  }

  const encodeAtMaxDim = async (maxDim: number): Promise<File | null> => {
    const objectUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Image decode failed"));
        el.src = objectUrl;
      });

      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      if (!srcW || !srcH) return null;

      const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
      const dstW = Math.max(1, Math.round(srcW * scale));
      const dstH = Math.max(1, Math.round(srcH * scale));

      const canvas = document.createElement("canvas");
      canvas.width = dstW;
      canvas.height = dstH;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        canvas.width = 0;
        canvas.height = 0;
        return null;
      }

      ctx.drawImage(img, 0, 0, dstW, dstH);

      const toBlobAsync = (mime: string, quality: number) =>
        new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), mime, quality)
        );

      let encoded = await toBlobAsync("image/webp", 0.92);
      let ext = "webp";
      let mime = "image/webp";
      if (!encoded || encoded.size === 0 || encoded.type !== "image/webp") {
        encoded = await toBlobAsync("image/jpeg", 0.92);
        ext = "jpg";
        mime = "image/jpeg";
      }

      // Free GPU/RAM immediately on mobile browsers
      canvas.width = 0;
      canvas.height = 0;

      if (encoded && encoded.size > 0 && encoded.size < blob.size) {
        return new File([encoded], `${baseName}.${ext}`, { type: mime });
      }
      return null;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  try {
    const full4k = await encodeAtMaxDim(3840);
    if (full4k && full4k.size <= 8 * 1024 * 1024) {
      return full4k;
    }
    const mobileSafe = await encodeAtMaxDim(2560);
    if (mobileSafe) {
      return mobileSafe;
    }
    if (full4k) return full4k;
  } catch {
    try {
      const mobileSafe = await encodeAtMaxDim(2560);
      if (mobileSafe) return mobileSafe;
    } catch {
      // Fall back to original blob below
    }
  }

  return new File([blob], `${baseName}.${fallbackExt}`, {
    type: blob.type || "image/png",
  });
}

export function AnnouncementStudio({
  driveJustConnected,
  onRefreshProjects,
  onNotify,
}: AnnouncementStudioProps) {
  const { isZh, tx } = useUiLocale();
  const [state, setState] = useState<AnnouncementWorkspaceState>(() =>
    createInitialAnnouncementState()
  );
  const stateRef = useRef<AnnouncementWorkspaceState>(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const [calendarRec, setCalendarRec] =
    useState<HolidayCalendarRecommendation | null>(null);
  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});
  const blobUrlsRef = useRef<Record<string, string>>({});
  const [isHydrated, setIsHydrated] = useState(false);
  const [previewMode, setPreviewMode] = useState<"composited" | "raw">(
    "composited"
  );

  // Brand Logo Vault state (persisted on VPS under data/brand-logos/)
  const [brandLogos, setBrandLogos] = useState<
    Partial<Record<BrandLogoSlot, BrandLogoAssetInfo>>
  >({});
  const [uploadingSlot, setUploadingSlot] = useState<BrandLogoSlot | null>(
    null
  );
  const [logoError, setLogoError] = useState<string | null>(null);

  // Pipeline action states
  const [isAutoFilling, setIsAutoFilling] = useState(false);
  const [isPolishing, setIsPolishing] = useState(false);
  const [isGeneratingBg, setIsGeneratingBg] = useState(false);
  const [isRevisingBg, setIsRevisingBg] = useState(false);
  const [isCompositing, setIsCompositing] = useState(false);
  const [isExportingDrive, setIsExportingDrive] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [isSavingVps, setIsSavingVps] = useState(false);
  const [studioError, setStudioError] = useState<string | null>(null);
  const [exportSectionError, setExportSectionError] = useState<string | null>(
    null
  );
  const [vpsSectionNotice, setVpsSectionNotice] = useState<string | null>(null);
  const [vpsSectionError, setVpsSectionError] = useState<string | null>(null);
  const [driveReconnectedNotice, setDriveReconnectedNotice] = useState<
    string | null
  >(null);
  const [driveAuth, setDriveAuth] = useState<DriveAuthStatusDTO | null>(null);
  const [folderId, setFolderId] = useState(DEFAULT_DRIVE_FOLDER_ID);
  const exportSectionRef = useRef<HTMLDivElement | null>(null);

  const refreshDriveAuthStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/google/status", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as DriveAuthStatusDTO;
      setDriveAuth(data);
    } catch {
      // Non-fatal status check error
    }
  }, []);

  useEffect(() => {
    if (!driveJustConnected || !isHydrated) return;
    let cancelled = false;
    async function syncAfterReconnect() {
      try {
        const res = await fetch("/api/auth/google/status", {
          cache: "no-store",
        });
        if (res.ok && !cancelled) {
          const data = (await res.json()) as DriveAuthStatusDTO;
          setDriveAuth(data);
        }
      } catch {
        // Non-fatal status check error
      }
      if (cancelled) return;
      setExportSectionError(null);
      setDriveReconnectedNotice(
        tx(
          "個人 Google Drive 重新授權成功！權杖已即時生效，現在可直接點擊上方「上傳全部 11 款至 Drive 子資料夾」。",
          "Personal Google Drive reconnected! Your fresh OAuth token is active immediately — tap 'Upload All 11 to Drive Subfolder' above."
        )
      );
    }
    void syncAfterReconnect();
    const timer = setTimeout(() => {
      exportSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [driveJustConnected, isHydrated, tx]);

  // Real-time cross-language sync state for Trilingual Poster Copy Bank
  const [copySyncStatus, setCopySyncStatus] = useState<
    "idle" | "syncing" | "synced" | "error"
  >("idle");
  const [copySyncMessage, setCopySyncMessage] = useState<string>("");
  const [lastEditedCopyLang, setLastEditedCopyLang] =
    useState<CopyBankLang>("en");
  const syncedBaselineRef = useRef<Record<string, string>>(
    createCopyBankBaseline(state.polishedCopy)
  );
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSyncRef = useRef<{
    lang: CopyBankLang;
    fields: Set<CopyBankField>;
  } | null>(null);
  const syncSeqRef = useRef<number>(0);

  const resetCopySyncBaseline = useCallback(
    (draft: AnnouncementCopyDraft | null | undefined) => {
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      pendingSyncRef.current = null;
      syncedBaselineRef.current = createCopyBankBaseline(draft);
      setCopySyncStatus("idle");
      setCopySyncMessage("");
    },
    []
  );

  const todayStr = useMemo(() => getTodayDateYYYYMMDD(), []);

  const updateState = useCallback(
    (
      patch:
        | Partial<AnnouncementWorkspaceState>
        | ((prev: AnnouncementWorkspaceState) => AnnouncementWorkspaceState)
    ) => {
      setState((prev) => {
        const next =
          typeof patch === "function" ? patch(prev) : { ...prev, ...patch };
        return { ...next, updatedAt: new Date().toISOString() };
      });
    },
    []
  );

  const storeBlobAndPreview = useCallback(async (key: string, blob: Blob) => {
    await saveMediaBlob(key, blob);
    const nextUrl = URL.createObjectURL(blob);
    setBlobUrls((prev) => {
      if (prev[key]) {
        URL.revokeObjectURL(prev[key]);
      }
      const updated = { ...prev, [key]: nextUrl };
      blobUrlsRef.current = updated;
      return updated;
    });
    return nextUrl;
  }, []);

  // Load Brand Logo Vault from VPS + Drive OAuth status + detect upcoming holiday + hydrate IndexedDB state on mount
  useEffect(() => {
    let cancelled = false;
    const holidayRec = detectUpcomingHoliday(new Date());

    async function init() {
      try {
        const [logoRes, driveStatusRes, saved] = await Promise.all([
          fetch("/api/brand-assets", { cache: "no-store" }).catch(() => null),
          fetch("/api/auth/google/status", { cache: "no-store" }).catch(
            () => null
          ),
          loadAnnouncementState(),
        ]);

        if (!cancelled) {
          setCalendarRec(holidayRec);
        }

        if (!cancelled && logoRes?.ok) {
          const data = (await logoRes.json()) as BrandAssetsListResponse;
          setBrandLogos(data.logos ?? {});
        }

        if (!cancelled && driveStatusRes?.ok) {
          const authData = (await driveStatusRes.json()) as DriveAuthStatusDTO;
          setDriveAuth(authData);
        }

        if (!cancelled && saved) {
          const keys: string[] = [];
          for (const v of saved.bgVariants ?? []) {
            if (v.imageBlobKey) keys.push(v.imageBlobKey);
            if (v.compositedBlobKey) keys.push(v.compositedBlobKey);
          }
          if (saved.compositedMasterBlobKey) {
            keys.push(saved.compositedMasterBlobKey);
          }
          const uniqueKeys = [...new Set(keys)];
          const restoredUrls: Record<string, string> = {};
          await Promise.all(
            uniqueKeys.map(async (k) => {
              const b = await loadMediaBlob(k);
              if (b && !cancelled) {
                restoredUrls[k] = URL.createObjectURL(b);
              }
            })
          );
          if (!cancelled) {
            blobUrlsRef.current = restoredUrls;
            setBlobUrls(restoredUrls);

            const savedPrompt = (saved.customScenePrompt ?? "").trim();
            const isDefaultPresetPrompt =
              !savedPrompt ||
              ILLUSTRATION_THEMES.some(
                (t) => t.sampleCustomScene.trim() === savedPrompt
              ) ||
              EXTRA_DEFAULT_SCENE_PROMPTS.some(
                (p) => p.trim() === savedPrompt
              );
            const hasUserWork =
              (saved.bgVariants?.length ?? 0) > 0 || !isDefaultPresetPrompt;

            if (!hasUserWork) {
              // No custom prompt or generated posters yet -> auto-select nearest upcoming holiday
              const freshState = createInitialAnnouncementState(holidayRec);
              syncedBaselineRef.current = createCopyBankBaseline(
                freshState.polishedCopy
              );
              setState(freshState);
            } else {
              const merged = {
                ...createInitialAnnouncementState(holidayRec),
                ...saved,
                displayLanguage: normalizePosterLanguage(saved.displayLanguage),
              };
              const activeThemePreset = ILLUSTRATION_THEMES.find(
                (t) => t.id === merged.illustrationTheme
              );
              if (
                merged.customScenePrompt.trim() &&
                activeThemePreset &&
                merged.customScenePrompt.trim() !==
                  activeThemePreset.sampleCustomScene.trim()
              ) {
                merged.illustrationTheme = "lunar-custom";
              }
              syncedBaselineRef.current = createCopyBankBaseline(
                merged.polishedCopy
              );
              setState(merged);
            }
          }
        } else if (!cancelled) {
          // Fresh workspace -> auto-select the nearest upcoming holiday theme
          const freshState = createInitialAnnouncementState(holidayRec);
          syncedBaselineRef.current = createCopyBankBaseline(
            freshState.polishedCopy
          );
          setState(freshState);
        }
      } catch {
        if (!cancelled) {
          const fallbackState = createInitialAnnouncementState(holidayRec);
          syncedBaselineRef.current = createCopyBankBaseline(
            fallbackState.polishedCopy
          );
          setState(fallbackState);
        }
      } finally {
        if (!cancelled) setIsHydrated(true);
      }
    }
    void init();

    return () => {
      cancelled = true;
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      for (const url of Object.values(blobUrlsRef.current)) {
        URL.revokeObjectURL(url);
      }
    };
  }, []);

  // Keep upcoming holiday detection synced if the user leaves the tab open across midnight (e.g. Dec 25 -> Dec 26)
  useEffect(() => {
    const refreshCalendar = () => {
      const nextRec = detectUpcomingHoliday(new Date());
      setCalendarRec((prev) =>
        prev &&
        prev.currentDateStr === nextRec.currentDateStr &&
        prev.holidayId === nextRec.holidayId
          ? prev
          : nextRec
      );
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        refreshCalendar();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    const interval = setInterval(refreshCalendar, 15 * 60 * 1000);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      clearInterval(interval);
    };
  }, []);

  // Auto-persist Announcement workspace metadata to IndexedDB
  useEffect(() => {
    if (!isHydrated) return;
    const timer = setTimeout(() => {
      void saveAnnouncementState(state);
    }, 250);
    return () => clearTimeout(timer);
  }, [isHydrated, state]);

  const selectedBg = useMemo(
    () =>
      state.bgVariants.find((v) => v.id === state.selectedBgId) ??
      state.bgVariants[0] ??
      null,
    [state.bgVariants, state.selectedBgId]
  );

  const activePosterLanguage = useMemo(
    () => normalizePosterLanguage(state.displayLanguage),
    [state.displayLanguage]
  );

  const activeLanguageTag = useMemo(
    () => getAnnouncementLanguageTag(activePosterLanguage),
    [activePosterLanguage]
  );

  const announcementTitleForFiles = useMemo(() => {
    const rawBase =
      state.polishedCopy?.festiveHeadlineEn ||
      state.polishedCopy?.titleEn ||
      state.festiveHeadlineInput ||
      state.titleInput ||
      state.polishedCopy?.festiveHeadlineZhTW ||
      "GOTCHA Announcement";
    const cleanedBase = sanitizeDrinkNameClient(
      rawBase.replace(/[!¡?¿]+$/g, "").trim() || rawBase
    );
    return `${cleanedBase} ${activeLanguageTag}`;
  }, [
    activeLanguageTag,
    state.festiveHeadlineInput,
    state.polishedCopy?.festiveHeadlineEn,
    state.polishedCopy?.festiveHeadlineZhTW,
    state.polishedCopy?.titleEn,
    state.titleInput,
  ]);

  const getActiveTrilingualFields = useCallback(
    (snapshot: AnnouncementWorkspaceState): TrilingualPosterFields => {
      if (snapshot.polishedCopy) {
        const extracted = extractTrilingualFromCopyDraft(snapshot.polishedCopy);
        if (extracted.headlineEn || extracted.headlineEs || extracted.headlineZhTW) {
          return extracted;
        }
      }
      const themeCard =
        ILLUSTRATION_THEMES.find((t) => t.id === snapshot.illustrationTheme) ??
        ILLUSTRATION_THEMES[0];
      return {
        headlineEn: snapshot.festiveHeadlineInput || themeCard.sampleCopy.headlineEn,
        headlineEs: themeCard.sampleCopy.headlineEs,
        headlineZhTW: themeCard.sampleCopy.headlineZhTW,
        ribbonEn: snapshot.ribbonNoticeInput || themeCard.sampleCopy.ribbonEn,
        ribbonEs: themeCard.sampleCopy.ribbonEs,
        ribbonZhTW: themeCard.sampleCopy.ribbonZhTW,
        detailsEn: snapshot.detailsInput || themeCard.sampleCopy.detailsEn,
        detailsEs: themeCard.sampleCopy.detailsEs,
        detailsZhTW: themeCard.sampleCopy.detailsZhTW,
        footerEn: snapshot.footerInput || themeCard.sampleCopy.footerEn,
        footerEs: themeCard.sampleCopy.footerEs,
        footerZhTW: themeCard.sampleCopy.footerZhTW,
      };
    },
    []
  );

  const handleSelectIllustrationTheme = (
    themeCard: (typeof ILLUSTRATION_THEMES)[number]
  ) => {
    const lang = normalizePosterLanguage(state.displayLanguage);
    // Use exact upcoming calendar template when available:
    // - Clicking "new-year" always computes the exact upcoming Jan 1 year (e.g. 01/01/2027)
    // - Clicking a card that matches today's recommended holiday uses its exact date-accurate override
    const resolvedOverride =
      calendarRec &&
      calendarRec.themeId === themeCard.id &&
      calendarRec.presetOverride
        ? calendarRec.presetOverride
        : themeCard.id === "new-year"
          ? buildNewYearTemplate(getUpcomingNewYearYear(new Date()))
          : null;
    const effectiveCopy: TrilingualPosterFields =
      resolvedOverride ?? themeCard.sampleCopy;
    const effectiveScene =
      resolvedOverride?.customScene ?? themeCard.sampleCustomScene;

    const formatted = formatFieldsForLanguage(effectiveCopy, lang);
    const isEditorial =
      themeCard.id === "orlando-vintage" ||
      themeCard.id === "hand-drawn-doodle";
    const nextDraft = buildDraftFromTrilingual(effectiveCopy, effectiveScene);
    resetCopySyncBaseline(nextDraft);

    updateState({
      illustrationTheme: themeCard.id,
      customScenePrompt: effectiveScene,
      festiveHeadlineInput: formatted.festiveHeadlineInput,
      titleInput: formatted.festiveHeadlineInput,
      ribbonNoticeInput: formatted.ribbonNoticeInput,
      detailsInput: formatted.detailsInput,
      footerInput: formatted.footerInput,
      ...(isEditorial
        ? {
            logoVariant: "primary" as const,
            logoLayout: "vertical" as const,
            logoPosition: "top-center" as const,
            textColorMode: "charcoal" as const,
          }
        : {}),
      polishedCopy: nextDraft,
    });
  };

  const handleApplyQuickHolidayChip = (chip: QuickHolidaySuggestion) => {
    const lang = normalizePosterLanguage(state.displayLanguage);
    const formatted = formatFieldsForLanguage(chip, lang);
    const nextDraft = buildDraftFromTrilingual(chip, chip.customScene);
    resetCopySyncBaseline(nextDraft);
    updateState({
      illustrationTheme: chip.themeId,
      customScenePrompt: chip.customScene,
      festiveHeadlineInput: formatted.festiveHeadlineInput,
      titleInput: formatted.festiveHeadlineInput,
      ribbonNoticeInput: formatted.ribbonNoticeInput,
      detailsInput: formatted.detailsInput,
      footerInput: formatted.footerInput,
      polishedCopy: nextDraft,
    });
    onNotify(
      `Loaded upcoming holiday template: ${chip.labelZh} (${chip.labelEn} · ${chip.dateLabel})`
    );
  };

  const handleCustomSceneChange = (nextValue: string) => {
    updateState((prev) => ({
      ...prev,
      customScenePrompt: nextValue,
      illustrationTheme: "lunar-custom",
      // Clear stale background prompt so the user's new custom scene always takes top priority,
      // while preserving any trilingual text copy the user has already generated.
      polishedCopy: prev.polishedCopy
        ? {
            ...prev.polishedCopy,
            bilingualBgPrompt: {
              ...prev.polishedCopy.bilingualBgPrompt,
              zhTW: nextValue,
              en: "",
            },
          }
        : null,
    }));
  };

  const applyManualFieldEdit = (
    field: "headline" | "ribbon" | "details" | "footer",
    val: string
  ) => {
    updateState((prev) => {
      const mode = normalizePosterLanguage(prev.displayLanguage);
      const baseDraft: AnnouncementCopyDraft =
        prev.polishedCopy ??
        buildDraftFromTrilingual(
          getActiveTrilingualFields(prev),
          prev.customScenePrompt
        );
      const nextDraft: AnnouncementCopyDraft = { ...baseDraft };

      if (field === "headline") {
        if (mode === "en") {
          nextDraft.festiveHeadlineEn = val;
          nextDraft.titleEn = val;
        } else if (mode === "es") {
          nextDraft.festiveHeadlineEs = val;
          nextDraft.titleEs = val;
        } else if (mode === "en-es") {
          const parts = val.split(/\s*·\s*/);
          if (parts.length >= 2) {
            nextDraft.festiveHeadlineEn = parts[0].trim();
            nextDraft.titleEn = parts[0].trim();
            nextDraft.festiveHeadlineEs = parts.slice(1).join(" · ").trim();
            nextDraft.titleEs = parts.slice(1).join(" · ").trim();
          } else {
            nextDraft.festiveHeadlineEn = val;
            nextDraft.titleEn = val;
            nextDraft.festiveHeadlineEs = val;
            nextDraft.titleEs = val;
          }
        } else {
          const parts = val.split(/\s*·\s*/);
          if (parts.length >= 2) {
            nextDraft.festiveHeadlineEn = parts[0].trim();
            nextDraft.titleEn = parts[0].trim();
            nextDraft.festiveHeadlineZhTW = parts.slice(1).join(" · ").trim();
            nextDraft.titleZhTW = parts.slice(1).join(" · ").trim();
          } else {
            nextDraft.festiveHeadlineEn = val;
            nextDraft.titleEn = val;
            nextDraft.festiveHeadlineZhTW = val;
            nextDraft.titleZhTW = val;
          }
        }
        return {
          ...prev,
          festiveHeadlineInput: val,
          titleInput: val,
          polishedCopy: nextDraft,
        };
      }

      if (field === "ribbon") {
        if (mode === "en") {
          nextDraft.ribbonNoticeEn = val;
        } else if (mode === "es") {
          nextDraft.ribbonNoticeEs = val;
        } else if (mode === "en-es") {
          const parts = val.split(/\s*\/\s*/);
          if (parts.length >= 2) {
            nextDraft.ribbonNoticeEn = parts[0].trim();
            nextDraft.ribbonNoticeEs = parts.slice(1).join(" / ").trim();
          } else {
            nextDraft.ribbonNoticeEn = val;
            nextDraft.ribbonNoticeEs = val;
          }
        } else {
          const parts = val.split(/\s*[·/]\s*/);
          if (parts.length >= 2) {
            nextDraft.ribbonNoticeEn = parts[0].trim();
            nextDraft.ribbonNoticeZhTW = parts.slice(1).join(" · ").trim();
          } else {
            nextDraft.ribbonNoticeEn = val;
            nextDraft.ribbonNoticeZhTW = val;
          }
        }
        return {
          ...prev,
          ribbonNoticeInput: val,
          polishedCopy: nextDraft,
        };
      }

      if (field === "details") {
        if (mode === "en") {
          nextDraft.bodyEn = val;
        } else if (mode === "es") {
          nextDraft.bodyEs = val;
        } else if (mode === "en-es") {
          const lines = val.split("\n");
          if (lines.length === 2) {
            nextDraft.bodyEn = lines[0].trim();
            nextDraft.bodyEs = lines[1].trim();
          } else {
            nextDraft.bodyEn = val;
            nextDraft.bodyEs = val;
          }
        } else {
          const lines = val.split("\n");
          if (lines.length === 2) {
            nextDraft.bodyEn = lines[0].trim();
            nextDraft.bodyZhTW = lines[1].trim();
          } else {
            nextDraft.bodyEn = val;
            nextDraft.bodyZhTW = val;
          }
        }
        return {
          ...prev,
          detailsInput: val,
          polishedCopy: nextDraft,
        };
      }

      // footer
      if (mode === "en") {
        nextDraft.footerEn = val;
      } else if (mode === "es") {
        nextDraft.footerEs = val;
      } else if (mode === "en-es") {
        const parts = val.split(/\s*[|·]\s*/);
        if (parts.length >= 2) {
          nextDraft.footerEn = parts[0].trim();
          nextDraft.footerEs = parts.slice(1).join(" · ").trim();
        } else {
          nextDraft.footerEn = val;
          nextDraft.footerEs = val;
        }
      } else {
        const parts = val.split(/\s*[|·]\s*/);
        if (parts.length >= 2) {
          nextDraft.footerEn = parts[0].trim();
          nextDraft.footerZhTW = parts.slice(1).join(" · ").trim();
        } else {
          nextDraft.footerEn = val;
          nextDraft.footerZhTW = val;
        }
      }
      return {
        ...prev,
        footerInput: val,
        polishedCopy: nextDraft,
      };
    });
  };

  const handleAutoFillFromCustomScene = async () => {
    const promptText = state.customScenePrompt.trim();
    if (!promptText) {
      setStudioError(
        "Please enter your custom scene and announcement description above first."
      );
      return;
    }

    setIsAutoFilling(true);
    setStudioError(null);
    try {
      const lang = normalizePosterLanguage(state.displayLanguage);
      const apiMode = getStoredApiMode();
      const res = await fetch("/api/announcement/auto-fill", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          [API_MODE_HEADER]: apiMode,
        },
        cache: "no-store",
        body: JSON.stringify({
          apiMode,
          customScenePrompt: promptText,
          selectedPaletteHex: state.selectedPaletteHex,
          displayLanguage: lang,
        }),
      });
      if (!res.ok) {
        throw new Error(await parseApiError(res));
      }

      const data = (await res.json()) as {
        festiveHeadlineInput: string;
        ribbonNoticeInput: string;
        detailsInput: string;
        footerInput: string;
        polishedCopy: AnnouncementCopyDraft;
      };

      const formatted = formatFieldsForLanguage(
        extractTrilingualFromCopyDraft(data.polishedCopy),
        lang
      );

      resetCopySyncBaseline(data.polishedCopy);

      updateState({
        illustrationTheme: "lunar-custom",
        festiveHeadlineInput:
          formatted.festiveHeadlineInput || data.festiveHeadlineInput,
        titleInput: formatted.festiveHeadlineInput || data.festiveHeadlineInput,
        ribbonNoticeInput: formatted.ribbonNoticeInput || data.ribbonNoticeInput,
        detailsInput: formatted.detailsInput || data.detailsInput,
        footerInput: formatted.footerInput || data.footerInput,
        polishedCopy: data.polishedCopy,
      });

      onNotify(
        "AI generated trilingual copy (English, Español & 繁體中文) for all 4 poster fields! Switch language modes anytime without regenerating artwork."
      );
    } catch (err) {
      setStudioError(
        err instanceof Error
          ? err.message
          : "Failed to auto-fill headlines and announcement copy from prompt."
      );
    } finally {
      setIsAutoFilling(false);
    }
  };

  const compositeAllRef = useRef<(() => Promise<void>) | null>(null);

  const handleUploadBrandLogo = async (slot: BrandLogoSlot, file: File) => {
    setUploadingSlot(slot);
    setLogoError(null);
    try {
      const formData = new FormData();
      formData.append("slot", slot);
      formData.append("file", file);
      const res = await fetch("/api/brand-assets", {
        method: "POST",
        body: formData,
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(await parseApiError(res));
      }
      const data = (await res.json()) as {
        saved: BrandLogoAssetInfo;
        logos: BrandAssetsListResponse["logos"];
      };
      setBrandLogos(data.logos ?? {});
      onNotify(
        `Saved official GOTCHA logo (${data.saved.width}×${data.saved.height}px transparent PNG) into VPS Brand Logo Vault.`
      );
      if (stateRef.current.bgVariants.length > 0) {
        void compositeAllRef.current?.();
      }
    } catch (err) {
      setLogoError(
        err instanceof Error ? err.message : "Failed to upload brand logo."
      );
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleDeleteBrandLogo = async (slot: BrandLogoSlot) => {
    setLogoError(null);
    try {
      const res = await fetch(`/api/brand-assets/${encodeURIComponent(slot)}`, {
        method: "DELETE",
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(await parseApiError(res));
      }
      const data = (await res.json()) as {
        logos: BrandAssetsListResponse["logos"];
      };
      setBrandLogos(data.logos ?? {});
      if (stateRef.current.bgVariants.length > 0) {
        void compositeAllRef.current?.();
      }
    } catch (err) {
      setLogoError(
        err instanceof Error ? err.message : "Failed to delete brand logo."
      );
    }
  };

  const handlePolishCopy = async () => {
    setIsPolishing(true);
    setStudioError(null);
    try {
      const apiMode = getStoredApiMode();
      const res = await fetch("/api/announcement/polish-copy", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          [API_MODE_HEADER]: apiMode,
        },
        cache: "no-store",
        body: JSON.stringify({
          apiMode,
          illustrationTheme: state.illustrationTheme,
          customScenePrompt: state.customScenePrompt,
          category: state.category,
          tone: state.tone,
          festiveHeadlineInput: state.festiveHeadlineInput,
          ribbonNoticeInput: state.ribbonNoticeInput,
          titleInput: state.festiveHeadlineInput || state.titleInput,
          detailsInput: state.detailsInput,
          footerInput: state.footerInput,
          atmosphereInput: state.atmosphereInput,
          selectedPaletteHex: state.selectedPaletteHex,
        }),
      });
      if (!res.ok) {
        throw new Error(await parseApiError(res));
      }
      const data = (await res.json()) as AnnouncementCopyDraft;
      const lang = normalizePosterLanguage(state.displayLanguage);
      const formatted = formatFieldsForLanguage(
        extractTrilingualFromCopyDraft(data),
        lang
      );
      resetCopySyncBaseline(data);
      updateState({
        polishedCopy: data,
        festiveHeadlineInput: formatted.festiveHeadlineInput,
        titleInput: formatted.festiveHeadlineInput,
        ribbonNoticeInput: formatted.ribbonNoticeInput,
        detailsInput: formatted.detailsInput,
        footerInput: formatted.footerInput,
      });
      onNotify(
        "Polished trilingual copy (EN / ES / 繁體中文) across all 4 poster fields."
      );
    } catch (err) {
      setStudioError(
        err instanceof Error ? err.message : "Failed to polish announcement copy."
      );
    } finally {
      setIsPolishing(false);
    }
  };

  const runTrilingualCopySync = useCallback(
    async (
      sourceLang: CopyBankLang,
      candidateFields: CopyBankField[],
      opts?: { forceAll?: boolean }
    ) => {
      const currentDraft = stateRef.current.polishedCopy;
      if (!currentDraft) return;

      const fieldsToSend: PartialCopyFieldMap = {};
      for (const field of candidateFields) {
        const currentVal = readCopyFieldFromDraft(
          currentDraft,
          sourceLang,
          field
        );
        const baselineVal =
          syncedBaselineRef.current[`${sourceLang}:${field}`] ?? "";
        if (opts?.forceAll || currentVal.trim() !== baselineVal) {
          fieldsToSend[field] = currentVal;
        }
      }

      const keysToSync = Object.keys(fieldsToSend) as CopyBankField[];
      if (keysToSync.length === 0) return;

      const reqSeq = ++syncSeqRef.current;
      const srcLabel = getCopyBankLangLabel(sourceLang);
      const targetLabels = getTargetCopyLangs(sourceLang)
        .map((l) => getCopyBankLangLabel(l).en)
        .join(" & ");

      setCopySyncStatus("syncing");
      setCopySyncMessage(`Syncing from ${srcLabel.zh} → ${targetLabels}…`);

      try {
        const apiMode = getStoredApiMode();
        const res = await fetch("/api/announcement/sync-copy", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            [API_MODE_HEADER]: apiMode,
          },
          cache: "no-store",
          body: JSON.stringify({
            apiMode,
            sourceLang,
            fields: fieldsToSend,
            context: readAllCopyFieldsForLang(currentDraft, sourceLang),
          }),
        });

        if (!res.ok) {
          throw new Error(await parseApiError(res));
        }

        const data = (await res.json()) as SyncAnnouncementCopyResponse;

        // Drop stale responses if user triggered a newer edit/sync
        if (reqSeq !== syncSeqRef.current) return;

        updateState((prev) => {
          if (!prev.polishedCopy) return prev;
          const mergedCopy = applyTrilingualSyncToDraft(
            prev.polishedCopy,
            data
          );
          // Immediately update baseline for source + newly synced target fields to guarantee zero infinite loops
          syncedBaselineRef.current = createCopyBankBaseline(mergedCopy);
          const formatted = formatFieldsForLanguage(
            extractTrilingualFromCopyDraft(mergedCopy),
            prev.displayLanguage
          );
          return {
            ...prev,
            polishedCopy: mergedCopy,
            ...formatted,
            titleInput: formatted.festiveHeadlineInput,
          };
        });

        setCopySyncStatus("synced");
        setCopySyncMessage(`已三語同步 (${srcLabel.zh} → ${targetLabels})`);
      } catch (err) {
        if (reqSeq !== syncSeqRef.current) return;
        setCopySyncStatus("error");
        setCopySyncMessage(
          err instanceof Error
            ? err.message
            : "Failed to sync trilingual translations."
        );
      }
    },
    [updateState]
  );

  const scheduleDebouncedCopySync = useCallback(
    (lang: CopyBankLang, field: CopyBankField, nextVal: string) => {
      setLastEditedCopyLang(lang);
      const baselineKey = `${lang}:${field}`;
      const baselineVal = syncedBaselineRef.current[baselineKey] ?? "";
      const hasChanged = nextVal.trim() !== baselineVal;

      if (!hasChanged) {
        if (pendingSyncRef.current?.lang === lang) {
          pendingSyncRef.current.fields.delete(field);
          if (pendingSyncRef.current.fields.size === 0) {
            pendingSyncRef.current = null;
            if (syncTimerRef.current) {
              clearTimeout(syncTimerRef.current);
              syncTimerRef.current = null;
            }
          }
        }
        return;
      }

      if (
        !pendingSyncRef.current ||
        pendingSyncRef.current.lang !== lang
      ) {
        pendingSyncRef.current = { lang, fields: new Set([field]) };
      } else {
        pendingSyncRef.current.fields.add(field);
      }

      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
      }

      // Auto-sync after 600ms of inactivity following any real field change
      syncTimerRef.current = setTimeout(() => {
        syncTimerRef.current = null;
        const queued = pendingSyncRef.current;
        if (!queued || queued.fields.size === 0) return;
        const fieldsList = Array.from(queued.fields);
        const queuedLang = queued.lang;
        pendingSyncRef.current = null;
        void runTrilingualCopySync(queuedLang, fieldsList);
      }, 600);
    },
    [runTrilingualCopySync]
  );

  const handleCopyBankFieldChange = useCallback(
    (lang: CopyBankLang, field: CopyBankField, nextVal: string) => {
      updateState((prev) => {
        if (!prev.polishedCopy) return prev;
        const updatedCopy: AnnouncementCopyDraft = { ...prev.polishedCopy };
        if (lang === "en") {
          if (field === "headline") {
            updatedCopy.festiveHeadlineEn = nextVal;
            updatedCopy.titleEn = nextVal;
          } else if (field === "ribbon") {
            updatedCopy.ribbonNoticeEn = nextVal;
          } else if (field === "details") {
            updatedCopy.bodyEn = nextVal;
          } else {
            updatedCopy.footerEn = nextVal;
          }
        } else if (lang === "es") {
          if (field === "headline") {
            updatedCopy.festiveHeadlineEs = nextVal;
            updatedCopy.titleEs = nextVal;
          } else if (field === "ribbon") {
            updatedCopy.ribbonNoticeEs = nextVal;
          } else if (field === "details") {
            updatedCopy.bodyEs = nextVal;
          } else {
            updatedCopy.footerEs = nextVal;
          }
        } else {
          if (field === "headline") {
            updatedCopy.festiveHeadlineZhTW = nextVal;
            updatedCopy.titleZhTW = nextVal;
          } else if (field === "ribbon") {
            updatedCopy.ribbonNoticeZhTW = nextVal;
          } else if (field === "details") {
            updatedCopy.bodyZhTW = nextVal;
          } else {
            updatedCopy.footerZhTW = nextVal;
          }
        }

        const formatted = formatFieldsForLanguage(
          extractTrilingualFromCopyDraft(updatedCopy),
          prev.displayLanguage
        );
        return {
          ...prev,
          polishedCopy: updatedCopy,
          ...formatted,
          titleInput: formatted.festiveHeadlineInput,
        };
      });

      scheduleDebouncedCopySync(lang, field, nextVal);
    },
    [scheduleDebouncedCopySync, updateState]
  );

  const handleCopyBankFieldBlur = useCallback(
    (lang: CopyBankLang, field: CopyBankField) => {
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      const fieldsSet = new Set<CopyBankField>([field]);
      if (pendingSyncRef.current?.lang === lang) {
        for (const f of pendingSyncRef.current.fields) {
          fieldsSet.add(f);
        }
        pendingSyncRef.current = null;
      }
      void runTrilingualCopySync(lang, Array.from(fieldsSet));
    },
    [runTrilingualCopySync]
  );

  const handleUpperFieldBlur = useCallback(
    (field: CopyBankField) => {
      const mode = normalizePosterLanguage(stateRef.current.displayLanguage);
      if (mode !== "en" && mode !== "es") return;
      handleCopyBankFieldBlur(mode, field);
    },
    [handleCopyBankFieldBlur]
  );

  const handleManualSyncAllThreeLanguages = useCallback(
    (explicitSource?: CopyBankLang) => {
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      pendingSyncRef.current = null;
      const sourceLang = explicitSource ?? lastEditedCopyLang;
      setLastEditedCopyLang(sourceLang);
      void runTrilingualCopySync(sourceLang, [...COPY_BANK_FIELDS], {
        forceAll: true,
      });
    },
    [lastEditedCopyLang, runTrilingualCopySync]
  );

  type CompositeOverrides = Partial<
    Pick<
      AnnouncementWorkspaceState,
      | "logoVariant"
      | "logoLayout"
      | "logoPosition"
      | "displayLanguage"
      | "textColorMode"
      | "ribbonAccent"
      | "showTextPanel"
      | "festiveHeadlineInput"
      | "ribbonNoticeInput"
      | "detailsInput"
      | "footerInput"
      | "polishedCopy"
      | "illustrationTheme"
    >
  >;

  const compositeVariantRequest = useCallback(
    async (
      bgVariant: AnnouncementBgVariant,
      snapshot: AnnouncementWorkspaceState,
      overrides?: CompositeOverrides,
      useAutoVariantLogo = false
    ): Promise<{
      compositedBlobKey: string;
      width: number;
      height: number;
      usedLogoSlot: BrandLogoSlot | null;
    }> => {
      const bgBlob = await loadMediaBlob(bgVariant.imageBlobKey);
      if (!bgBlob) {
        throw new Error(
          "Selected 4K illustrated background was not found in IndexedDB."
        );
      }

      const effLogoVariant: BrandLogoVariant =
        overrides?.logoVariant ??
        (useAutoVariantLogo
          ? bgVariant.surfaceTone === "teal-dark"
            ? "white"
            : "primary"
          : snapshot.logoVariant);
      const effLogoLayout = overrides?.logoLayout ?? snapshot.logoLayout;
      const effLogoPosition = overrides?.logoPosition ?? snapshot.logoPosition;
      const effLang = normalizePosterLanguage(
        overrides?.displayLanguage ?? snapshot.displayLanguage
      );
      const effTextColor = overrides?.textColorMode ?? snapshot.textColorMode;
      const effRibbonAccent = overrides?.ribbonAccent ?? snapshot.ribbonAccent;
      const effShowPanel = overrides?.showTextPanel ?? snapshot.showTextPanel;
      const effTheme =
        overrides?.illustrationTheme ?? snapshot.illustrationTheme;

      const copy =
        overrides && "polishedCopy" in overrides
          ? overrides.polishedCopy
          : snapshot.polishedCopy;
      const headlineIn =
        overrides?.festiveHeadlineInput ?? snapshot.festiveHeadlineInput;
      const ribbonIn =
        overrides?.ribbonNoticeInput ?? snapshot.ribbonNoticeInput;
      const detailsIn = overrides?.detailsInput ?? snapshot.detailsInput;
      const footerIn = overrides?.footerInput ?? snapshot.footerInput;

      const formData = new FormData();
      formData.append(
        "backgroundImage",
        new File([bgBlob], "announcement_bg_4k.png", {
          type: bgBlob.type || "image/png",
        })
      );
      formData.append("illustrationTheme", effTheme);
      formData.append("ribbonAccent", effRibbonAccent);
      formData.append("logoVariant", effLogoVariant);
      formData.append("logoLayout", effLogoLayout);
      formData.append("logoPosition", effLogoPosition);
      formData.append("surfaceTone", bgVariant.surfaceTone);
      formData.append("textColorMode", effTextColor);
      formData.append("displayLanguage", effLang);
      formData.append("showTextPanel", effShowPanel ? "true" : "false");

      formData.append(
        "festiveHeadlineEn",
        copy?.festiveHeadlineEn || copy?.titleEn || headlineIn
      );
      formData.append(
        "festiveHeadlineEs",
        copy?.festiveHeadlineEs || copy?.titleEs || headlineIn
      );
      formData.append(
        "festiveHeadlineZhTW",
        copy?.festiveHeadlineZhTW || copy?.titleZhTW || headlineIn
      );
      formData.append("ribbonNoticeEn", copy?.ribbonNoticeEn || ribbonIn);
      formData.append("ribbonNoticeEs", copy?.ribbonNoticeEs || ribbonIn);
      formData.append("ribbonNoticeZhTW", copy?.ribbonNoticeZhTW || ribbonIn);
      formData.append("subtitleEn", copy?.subtitleEn || "");
      formData.append("subtitleEs", copy?.subtitleEs || "");
      formData.append("subtitleZhTW", copy?.subtitleZhTW || "");
      formData.append("bodyEn", copy?.bodyEn || detailsIn);
      formData.append("bodyEs", copy?.bodyEs || detailsIn);
      formData.append("bodyZhTW", copy?.bodyZhTW || detailsIn);
      formData.append("footerEn", copy?.footerEn || footerIn);
      formData.append("footerEs", copy?.footerEs || footerIn);
      formData.append("footerZhTW", copy?.footerZhTW || footerIn);

      const res = await fetch("/api/announcement/composite", {
        method: "POST",
        body: formData,
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(await parseApiError(res));
      }

      const data = (await res.json()) as CompositeAnnouncementResponse;
      const compBlob = base64ToBlob(data.imageBase64, data.mimeType);
      const compKey = `announcement-comp:${Date.now()}:v${bgVariant.variantIndex}`;
      await storeBlobAndPreview(compKey, compBlob);

      return {
        compositedBlobKey: compKey,
        width: data.width,
        height: data.height,
        usedLogoSlot: data.usedLogoSlot,
      };
    },
    [storeBlobAndPreview]
  );

  const compositeAllVariants = useCallback(
    async (
      targetVariants?: AnnouncementBgVariant[],
      overrides?: CompositeOverrides & {
        selectedId?: string | null;
        forceSameLogoVariant?: boolean;
      }
    ) => {
      const snapshot = stateRef.current;
      const variants = targetVariants ?? snapshot.bgVariants;
      if (variants.length === 0) return;

      setIsCompositing(true);
      setStudioError(null);
      try {
        const useAutoPerCard =
          !overrides?.forceSameLogoVariant && !overrides?.logoVariant;

        const results = await Promise.all(
          variants.map(async (v) => {
            const comp = await compositeVariantRequest(
              v,
              snapshot,
              overrides,
              useAutoPerCard
            );
            return {
              variant: {
                ...v,
                compositedBlobKey: comp.compositedBlobKey,
                usedLogoSlot: comp.usedLogoSlot,
              },
              width: comp.width,
              height: comp.height,
            };
          })
        );

        const updatedVariants = results.map((r) => r.variant);
        const activeId =
          overrides?.selectedId ??
          snapshot.selectedBgId ??
          updatedVariants[0]?.id ??
          null;
        const activeEntry =
          results.find((r) => r.variant.id === activeId) ?? results[0];

        updateState({
          bgVariants: updatedVariants,
          selectedBgId: activeEntry?.variant.id ?? activeId,
          compositedMasterBlobKey:
            activeEntry?.variant.compositedBlobKey ?? null,
          compositedWidth: activeEntry?.width,
          compositedHeight: activeEntry?.height,
        });
      } catch (err) {
        setStudioError(
          err instanceof Error
            ? err.message
            : "Lossless Sharp compositing failed."
        );
      } finally {
        setIsCompositing(false);
      }
    },
    [compositeVariantRequest, updateState]
  );

  useEffect(() => {
    compositeAllRef.current = () => compositeAllVariants();
  }, [compositeAllVariants]);

  const runSharpComposite = useCallback(
    async (
      bgVariant: AnnouncementBgVariant,
      overrides?: CompositeOverrides
    ) => {
      const snapshot = stateRef.current;
      // If changing layout, language, ribbon accent, or text panel, refresh ALL 3 preview cards together
      const affectsAllCards = Boolean(
        !overrides ||
          overrides.logoLayout ||
          overrides.logoPosition ||
          overrides.displayLanguage ||
          overrides.ribbonAccent ||
          overrides.textColorMode ||
          overrides.showTextPanel !== undefined
      );

      if (affectsAllCards && snapshot.bgVariants.length > 1) {
        await compositeAllVariants(snapshot.bgVariants, {
          ...overrides,
          selectedId: bgVariant.id,
        });
        return;
      }

      setIsCompositing(true);
      setStudioError(null);
      try {
        const comp = await compositeVariantRequest(
          bgVariant,
          snapshot,
          overrides,
          false
        );

        updateState((prev) => ({
          ...prev,
          bgVariants: prev.bgVariants.map((v) =>
            v.id === bgVariant.id
              ? {
                  ...v,
                  compositedBlobKey: comp.compositedBlobKey,
                  usedLogoSlot: comp.usedLogoSlot,
                }
              : v
          ),
          compositedMasterBlobKey: comp.compositedBlobKey,
          compositedWidth: comp.width,
          compositedHeight: comp.height,
        }));
      } catch (err) {
        setStudioError(
          err instanceof Error
            ? err.message
            : "Lossless Sharp compositing failed."
        );
      } finally {
        setIsCompositing(false);
      }
    },
    [compositeAllVariants, compositeVariantRequest, updateState]
  );

  const handleChangePosterLanguage = useCallback(
    (nextLang: NormalizedPosterLanguage, autoRefreshPreviews = false) => {
      const snapshot = stateRef.current;
      const trilingual = getActiveTrilingualFields(snapshot);
      const formatted = formatFieldsForLanguage(trilingual, nextLang);
      const ensuredCopy =
        snapshot.polishedCopy ??
        buildDraftFromTrilingual(trilingual, snapshot.customScenePrompt);

      updateState({
        displayLanguage: nextLang,
        festiveHeadlineInput: formatted.festiveHeadlineInput,
        titleInput: formatted.festiveHeadlineInput,
        ribbonNoticeInput: formatted.ribbonNoticeInput,
        detailsInput: formatted.detailsInput,
        footerInput: formatted.footerInput,
        polishedCopy: ensuredCopy,
      });

      if (autoRefreshPreviews && snapshot.bgVariants.length > 0) {
        void compositeAllVariants(snapshot.bgVariants, {
          displayLanguage: nextLang,
          festiveHeadlineInput: formatted.festiveHeadlineInput,
          ribbonNoticeInput: formatted.ribbonNoticeInput,
          detailsInput: formatted.detailsInput,
          footerInput: formatted.footerInput,
          polishedCopy: ensuredCopy,
        });
      }
    },
    [compositeAllVariants, getActiveTrilingualFields, updateState]
  );

  // Live debounced overlay refresh when user edits the 4 Announcement Text fields
  // while 3 background variants already exist (zero AI cost — pure Sharp overlay).
  const textOverlaySig = useMemo(
    () =>
      JSON.stringify([
        state.displayLanguage,
        state.festiveHeadlineInput,
        state.ribbonNoticeInput,
        state.detailsInput,
        state.footerInput,
        state.polishedCopy?.festiveHeadlineEn ?? "",
        state.polishedCopy?.festiveHeadlineEs ?? "",
        state.polishedCopy?.festiveHeadlineZhTW ?? "",
        state.polishedCopy?.ribbonNoticeEn ?? "",
        state.polishedCopy?.ribbonNoticeEs ?? "",
        state.polishedCopy?.ribbonNoticeZhTW ?? "",
        state.polishedCopy?.bodyEn ?? "",
        state.polishedCopy?.bodyEs ?? "",
        state.polishedCopy?.bodyZhTW ?? "",
        state.polishedCopy?.footerEn ?? "",
        state.polishedCopy?.footerEs ?? "",
        state.polishedCopy?.footerZhTW ?? "",
      ]),
    [
      state.detailsInput,
      state.displayLanguage,
      state.festiveHeadlineInput,
      state.footerInput,
      state.polishedCopy?.bodyEn,
      state.polishedCopy?.bodyEs,
      state.polishedCopy?.bodyZhTW,
      state.polishedCopy?.festiveHeadlineEn,
      state.polishedCopy?.festiveHeadlineEs,
      state.polishedCopy?.festiveHeadlineZhTW,
      state.polishedCopy?.footerEn,
      state.polishedCopy?.footerEs,
      state.polishedCopy?.footerZhTW,
      state.polishedCopy?.ribbonNoticeEn,
      state.polishedCopy?.ribbonNoticeEs,
      state.polishedCopy?.ribbonNoticeZhTW,
      state.ribbonNoticeInput,
    ]
  );
  const lastSyncedTextSigRef = useRef<string>(textOverlaySig);

  useEffect(() => {
    if (!isHydrated) {
      lastSyncedTextSigRef.current = textOverlaySig;
      return;
    }
    if (textOverlaySig === lastSyncedTextSigRef.current) return;
    lastSyncedTextSigRef.current = textOverlaySig;

    if (
      stateRef.current.bgVariants.length === 0 ||
      isGeneratingBg ||
      isRevisingBg
    ) {
      return;
    }

    const timer = setTimeout(() => {
      void compositeAllVariants(stateRef.current.bgVariants);
    }, 800);

    return () => clearTimeout(timer);
  }, [
    compositeAllVariants,
    isGeneratingBg,
    isHydrated,
    isRevisingBg,
    textOverlaySig,
  ]);

  const handleGenerateBackgrounds = async (mode: "initial" | "revise") => {
    if (mode === "initial") {
      setIsGeneratingBg(true);
    } else {
      setIsRevisingBg(true);
    }
    setStudioError(null);

    try {
      const formData = new FormData();
      formData.append("mode", mode);
      formData.append("illustrationTheme", state.illustrationTheme);
      const trimmedCustomScene = state.customScenePrompt.trim();
      formData.append("customScenePrompt", trimmedCustomScene);
      if (trimmedCustomScene) {
        formData.append("prioritizeCustomScene", "true");
      }
      formData.append(
        "brandMotifs",
        JSON.stringify(state.selectedBrandMotifs ?? [])
      );
      formData.append("category", state.category);
      formData.append("tone", state.tone);
      formData.append(
        "bgPromptEn",
        state.polishedCopy?.bilingualBgPrompt?.en || state.atmosphereInput
      );
      formData.append("selectedPaletteHex", state.selectedPaletteHex);

      if (mode === "revise" && selectedBg) {
        formData.append("revisionInstruction", state.revisionInput.trim());
        formData.append("baseSurfaceTone", selectedBg.surfaceTone);
        const baseBlob = await loadMediaBlob(selectedBg.imageBlobKey);
        if (baseBlob) {
          formData.append(
            "baseVariantImage",
            new File([baseBlob], "base_bg.png", {
              type: baseBlob.type || "image/png",
            })
          );
        }
      }

      const apiMode = getStoredApiMode();
      formData.append("apiMode", apiMode);

      const res = await fetch("/api/announcement/generate-bg", {
        method: "POST",
        headers: { [API_MODE_HEADER]: apiMode },
        body: formData,
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(await parseApiError(res));
      }

      const data = (await res.json()) as GenerateAnnouncementBgResponse;
      const stamp = Date.now();
      const nextVariants: AnnouncementBgVariant[] = [];

      for (const dto of data.variants) {
        const blob = base64ToBlob(dto.imageBase64, dto.mimeType || "image/png");
        const key = `announcement-bg:${stamp}:v${dto.variantIndex}`;
        await storeBlobAndPreview(key, blob);
        nextVariants.push({
          id: `bg_${stamp}_${dto.variantIndex}`,
          variantIndex: dto.variantIndex,
          styleLabel: dto.styleLabel,
          styleLabelZhTW: dto.styleLabelZhTW,
          surfaceTone: dto.surfaceTone,
          imageBlobKey: key,
          mimeType: dto.mimeType || "image/png",
          promptEn: dto.promptEn,
        });
      }

      const first = nextVariants[0] ?? null;
      const autoLogoVariant: BrandLogoVariant =
        first?.surfaceTone === "teal-dark" ? "white" : "primary";

      updateState({
        bgVariants: nextVariants,
        selectedBgId: first?.id ?? null,
        logoVariant: autoLogoVariant,
        revisionInput: mode === "revise" ? "" : state.revisionInput,
      });

      setPreviewMode("composited");

      // Automatically composite GOTCHA PNG logo + all 4 Announcement Text fields
      // onto ALL 3 generated 4K preview cards in parallel!
      if (nextVariants.length > 0) {
        await compositeAllVariants(nextVariants, {
          selectedId: first?.id ?? null,
        });
      }
    } catch (err) {
      setStudioError(
        err instanceof Error
          ? err.message
          : "Failed to generate 4K illustrated announcement backgrounds."
      );
    } finally {
      setIsGeneratingBg(false);
      setIsRevisingBg(false);
    }
  };

  const handleSelectBgVariant = async (variant: AnnouncementBgVariant) => {
    const autoLogoVariant: BrandLogoVariant =
      variant.surfaceTone === "teal-dark" ? "white" : "primary";

    if (variant.compositedBlobKey) {
      updateState({
        selectedBgId: variant.id,
        logoVariant: autoLogoVariant,
        compositedMasterBlobKey: variant.compositedBlobKey,
      });
      return;
    }

    updateState({
      selectedBgId: variant.id,
      logoVariant: autoLogoVariant,
    });
    await runSharpComposite(variant, { logoVariant: autoLogoVariant });
  };

  const handleSaveToVpsProjects = async (opts?: { silent?: boolean }) => {
    if (!state.compositedMasterBlobKey) return;
    setIsSavingVps(true);
    if (!opts?.silent) {
      setStudioError(null);
      setVpsSectionNotice(null);
      setVpsSectionError(null);
    }
    try {
      const masterBlob = await loadMediaBlob(state.compositedMasterBlobKey);
      if (!masterBlob) {
        throw new Error(
          tx(
            "找不到已合成的 4K 公告主圖，請先點擊「套用並重新合成 4K 主圖」。",
            "Composited 4K announcement master not found. Please re-composite first."
          )
        );
      }
      const bgBlob = selectedBg
        ? await loadMediaBlob(selectedBg.imageBlobKey)
        : null;

      const [compactMaster, compactBg] = await Promise.all([
        compressOpaquePlateForUpload(masterBlob, "announcement_master_4k"),
        bgBlob
          ? compressOpaquePlateForUpload(bgBlob, "announcement_bg_4k")
          : Promise.resolve(null),
      ]);

      const formData = new FormData();
      const metadata = {
        id: state.projectId,
        drinkName: `[公告] ${announcementTitleForFiles}`,
        ingredients: `${state.illustrationTheme} · GOTCHA Illustrated Announcement`,
        activeStep: 7,
        masterLocked: true,
        atmosphereInput: state.customScenePrompt,
        atmospherePrompt: state.polishedCopy?.bilingualBgPrompt ?? null,
        marketingCopy: {
          zhTW: `${state.festiveHeadlineInput}\n${state.ribbonNoticeInput}\n${state.detailsInput}`,
          en: `${state.polishedCopy?.festiveHeadlineEn || state.festiveHeadlineInput}\n${state.polishedCopy?.ribbonNoticeEn || state.ribbonNoticeInput}`,
        },
        exportProgress: state.exportProgress,
      };
      formData.append("metadata", JSON.stringify(metadata));
      formData.append("trigger", opts?.silent ? "step7_export" : "manual");
      formData.append("masterGraphic4K", compactMaster);
      if (compactBg) {
        formData.append("cutoutImage4K", compactBg);
      }

      const res = await fetch("/api/projects", {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        throw new Error(await parseApiError(res));
      }
      const saved = (await res.json()) as {
        project: { id: string; drinkName: string };
        versionNumber?: number;
      };
      updateState({ projectId: saved.project.id });
      await onRefreshProjects();
      const verTag = saved.versionNumber ? ` (v${saved.versionNumber})` : "";
      const successMsg = tx(
        `已成功將公告「${announcementTitleForFiles}」${verTag} 儲存至 VPS 歷史專案庫。`,
        `Saved Business Announcement "${announcementTitleForFiles}"${verTag} to VPS Saved Projects archive.`
      );
      setVpsSectionNotice(successMsg);
      setVpsSectionError(null);
      if (!opts?.silent) {
        onNotify(successMsg);
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : tx("儲存至 VPS 專案庫失敗。", "Failed to save to VPS archive.");
      setVpsSectionError(message);
      if (!opts?.silent) {
        setStudioError(message);
      }
    } finally {
      setIsSavingVps(false);
    }
  };

  const buildAnnouncementCompositeExportConfig = useCallback(() => {
    const copy = state.polishedCopy;
    const effLogoVariant: BrandLogoVariant =
      selectedBg?.usedLogoSlot
        ? selectedBg.usedLogoSlot.startsWith("white-")
          ? "white"
          : "primary"
        : selectedBg?.surfaceTone === "teal-dark"
          ? "white"
          : state.logoVariant;
    return JSON.stringify({
      logoVariant: effLogoVariant,
      logoLayout: state.logoLayout,
      logoPosition: state.logoPosition,
      illustrationTheme: state.illustrationTheme,
      ribbonAccent: state.ribbonAccent,
      surfaceTone: selectedBg?.surfaceTone ?? "light",
      textColorMode: state.textColorMode,
      displayLanguage: normalizePosterLanguage(state.displayLanguage),
      showTextPanel: state.showTextPanel,
      festiveHeadlineEn:
        copy?.festiveHeadlineEn || copy?.titleEn || state.festiveHeadlineInput,
      festiveHeadlineEs:
        copy?.festiveHeadlineEs || copy?.titleEs || state.festiveHeadlineInput,
      festiveHeadlineZhTW:
        copy?.festiveHeadlineZhTW ||
        copy?.titleZhTW ||
        state.festiveHeadlineInput,
      ribbonNoticeEn: copy?.ribbonNoticeEn || state.ribbonNoticeInput,
      ribbonNoticeEs: copy?.ribbonNoticeEs || state.ribbonNoticeInput,
      ribbonNoticeZhTW: copy?.ribbonNoticeZhTW || state.ribbonNoticeInput,
      subtitleEn: copy?.subtitleEn || "",
      subtitleEs: copy?.subtitleEs || "",
      subtitleZhTW: copy?.subtitleZhTW || "",
      bodyEn: copy?.bodyEn || state.detailsInput,
      bodyEs: copy?.bodyEs || state.detailsInput,
      bodyZhTW: copy?.bodyZhTW || state.detailsInput,
      footerEn: copy?.footerEn || state.footerInput,
      footerEs: copy?.footerEs || state.footerInput,
      footerZhTW: copy?.footerZhTW || state.footerInput,
    });
  }, [selectedBg, state]);

  const handleUploadToDriveSubfolder = async () => {
    if (!state.compositedMasterBlobKey && !selectedBg?.imageBlobKey) return;
    setIsExportingDrive(true);
    setStudioError(null);
    setExportSectionError(null);

    const initial: ExportItemProgress[] = ANNOUNCEMENT_DELIVERABLES.map(
      (s) => ({ key: s.key, status: "pending" })
    );
    updateState({ exportProgress: initial, lastExportedFolder: null });

    try {
      const bgBlob = selectedBg
        ? await loadMediaBlob(selectedBg.imageBlobKey)
        : null;
      const masterBlob = state.compositedMasterBlobKey
        ? await loadMediaBlob(state.compositedMasterBlobKey)
        : null;

      if (!bgBlob && !masterBlob) {
        throw new Error(
          tx(
            "在本機 IndexedDB 找不到 4K 公告圖檔，請重新生成或合成海報後再試。",
            "4K announcement image plate was not found in IndexedDB. Please re-composite and try again."
          )
        );
      }

      const formData = new FormData();
      formData.append("mode", "announcement");

      if (bgBlob) {
        // Rule 1 Guardrail + Mobile Optimization: Send ONLY the single compact 4K
        // background plate + compositing config (~1.5-3MB instead of ~50MB).
        // The server freshly composites all 11 formats with the lossless GOTCHA PNG logo!
        const compactBgFile = await compressOpaquePlateForUpload(
          bgBlob,
          "announcement_bg_4k"
        );
        formData.append("cutoutImage", compactBgFile);
        formData.append(
          "announcementCompositeConfig",
          buildAnnouncementCompositeExportConfig()
        );
      } else if (masterBlob) {
        const compactMasterFile = await compressOpaquePlateForUpload(
          masterBlob,
          "announcement_master_4k"
        );
        formData.append("masterImage", compactMasterFile);
      }

      formData.append("drinkName", announcementTitleForFiles);
      formData.append("folderId", folderId.trim() || DEFAULT_DRIVE_FOLDER_ID);
      formData.append("dateStr", todayStr);

      const res = await fetch("/api/drive/upload", {
        method: "POST",
        body: formData,
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(await parseApiError(res));
      }
      if (!res.body) {
        throw new Error("Server did not return a readable stream.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let receivedComplete = false;
      let receivedError: string | null = null;
      let completedItems: ExportItemProgress[] = [];

      const applyEvent = (event: ExportStreamEvent) => {
        if (event.type === "folder") {
          updateState({ lastExportedFolder: event.folder });
        } else if (event.type === "progress") {
          updateState((prev) => {
            const exists = prev.exportProgress.some(
              (p) => p.key === event.item.key
            );
            return {
              ...prev,
              exportProgress: exists
                ? prev.exportProgress.map((p) =>
                    p.key === event.item.key ? event.item : p
                  )
                : [...prev.exportProgress, event.item],
            };
          });
        } else if (event.type === "complete") {
          receivedComplete = true;
          completedItems = event.items;
          const finalFolder: ExportedDriveSubfolder | undefined =
            event.folderId && event.folderName
              ? {
                  folderId: event.folderId,
                  folderName: event.folderName,
                  folderUrl: event.folderUrl,
                  version: event.version ?? 0,
                }
              : undefined;
          updateState({
            exportProgress: event.items,
            ...(finalFolder ? { lastExportedFolder: finalFolder } : {}),
          });
          void handleSaveToVpsProjects({ silent: true });
        } else if (event.type === "error") {
          receivedError = event.message;
          setExportSectionError(event.message);
          setStudioError(event.message);
          void refreshDriveAuthStatus();
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            applyEvent(JSON.parse(trimmed) as ExportStreamEvent);
          } catch {
            // ignore partial JSON fragment
          }
        }
      }
      if (buffer.trim()) {
        try {
          applyEvent(JSON.parse(buffer.trim()) as ExportStreamEvent);
        } catch {
          // ignore
        }
      }

      if (!receivedComplete && !receivedError) {
        throw new Error(
          tx(
            "伺服器上傳串流提前中斷（尚未完成 11 檔上傳），可能是手機網路波動或反向代理逾時，請點擊重試。",
            "Upload stream ended before completion (possibly a mobile network drop or proxy timeout). Please retry."
          )
        );
      }

      if (receivedComplete) {
        const failedItems = completedItems.filter((i) => i.status === "error");
        if (failedItems.length > 0 && failedItems.length === completedItems.length) {
          const firstErr =
            failedItems[0]?.error || "All 11 uploads failed.";
          setExportSectionError(firstErr);
          setStudioError(firstErr);
          void refreshDriveAuthStatus();
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : tx(
              "Google Drive 子資料夾匯出失敗。",
              "Google Drive subfolder export failed."
            );
      setExportSectionError(msg);
      setStudioError(msg);
      void refreshDriveAuthStatus();
    } finally {
      setIsExportingDrive(false);
    }
  };

  const handleDownloadAllZip = async () => {
    if (!state.compositedMasterBlobKey && !selectedBg?.imageBlobKey) return;
    setIsZipping(true);
    setStudioError(null);
    setExportSectionError(null);
    try {
      const bgBlob = selectedBg
        ? await loadMediaBlob(selectedBg.imageBlobKey)
        : null;
      const masterBlob = state.compositedMasterBlobKey
        ? await loadMediaBlob(state.compositedMasterBlobKey)
        : null;

      if (!bgBlob && !masterBlob) {
        throw new Error(
          tx(
            "找不到 4K 公告圖檔，請先重新合成海報。",
            "4K announcement plate not found. Please re-composite first."
          )
        );
      }

      const version = state.lastExportedFolder?.version ?? 0;
      const formData = new FormData();
      formData.append("mode", "announcement");

      if (bgBlob) {
        const compactBgFile = await compressOpaquePlateForUpload(
          bgBlob,
          "announcement_bg_4k"
        );
        formData.append("cutoutImage", compactBgFile);
        // Rule 1 Guardrail: Two-layer per-canvas logo compositing on every format inside .ZIP
        formData.append(
          "announcementCompositeConfig",
          buildAnnouncementCompositeExportConfig()
        );
      } else if (masterBlob) {
        const compactMasterFile = await compressOpaquePlateForUpload(
          masterBlob,
          "announcement_master_4k"
        );
        formData.append("masterImage", compactMasterFile);
      }

      formData.append("drinkName", announcementTitleForFiles);
      formData.append("dateStr", todayStr);
      formData.append("version", String(version));

      const res = await fetch("/api/export/download-zip", {
        method: "POST",
        body: formData,
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(await parseApiError(res));
      }

      const zipBlob = await res.blob();
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${todayStr} - ${announcementTitleForFiles} - All 11 Announcement Formats - V${version}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : tx("打包 .ZIP 失敗。", "Failed to package .ZIP.");
      setExportSectionError(msg);
      setStudioError(msg);
    } finally {
      setIsZipping(false);
    }
  };

  const handleDownloadMasterPng = async () => {
    if (!state.compositedMasterBlobKey) return;
    const blob = await loadMediaBlob(state.compositedMasterBlobKey);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${todayStr} - ${announcementTitleForFiles} - 4K_Master.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const compositedPreviewUrl = state.compositedMasterBlobKey
    ? blobUrls[state.compositedMasterBlobKey]
    : undefined;

  const doneCount = state.exportProgress.filter(
    (p) => p.status === "done"
  ).length;
  const exportPercent =
    state.exportProgress.length > 0
      ? Math.round((doneCount / state.exportProgress.length) * 100)
      : 0;

  const uploadedLogoCount = Object.keys(brandLogos).length;

  return (
    <div className="space-y-6">
      {/* Mode B Hero Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-[#4E8D7C]/35 bg-gradient-to-br from-[#4E8D7C]/15 via-amber-500/8 to-card p-5 shadow-xs">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="bg-[#4E8D7C] text-white hover:bg-[#4E8D7C]">
              {tx("MODE B · 手搖節慶插畫海報工作室", "MODE B · Illustrated Announcement Studio")}
            </Badge>
            <Badge
              variant="outline"
              className="gap-1 border-[#4E8D7C]/40 text-xs text-[#4E8D7C] dark:text-emerald-300"
            >
              <ShieldCheck className="size-3.5" />
              {tx("零變形 GOTCHA Logo ＋ 商業緞帶海報", "Zero-Distortion GOTCHA Logo + Bold Ribbon Poster")}
            </Badge>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">
            {tx("GOTCHA 手搖節慶與營業公告美編工作室", "GOTCHA Illustrated Boba & Holiday Announcement Studio")}
          </h2>
          <p className="max-w-3xl text-sm text-muted-foreground">
            {tx("一鍵打造充滿溫度的", "Create vibrant, warm, hand-drawn ")}
            <strong className="text-foreground">
              {tx("手搖飲節慶插畫與復古公告海報", "Boba & Holiday Cartoon Illustration Posters")}
            </strong>
            {tx(
              "，結合微笑珍奶角色、節日公仔、高辨識度大標題與緞帶橫幅，並由 Sharp 引擎無損合成您上傳的官方透明 GOTCHA PNG Logo（絕不由 AI 重繪變形）。",
              " with smiling boba cups, cute mascots, bold festive display lettering, and folded ribbon banners—while Sharp composites your exact uploaded transparent GOTCHA PNG logo with 0% distortion."
            )}
          </p>
        </div>

        {/* Built-in GOTCHA Brand Palette Swatches */}
        <div className="flex flex-wrap items-center gap-2">
          {Object.values(GOTCHA_BRAND_PALETTE).map((swatch) => {
            const isActive = state.selectedPaletteHex === swatch.hex;
            return (
              <button
                key={swatch.hex}
                type="button"
                onClick={() => updateState({ selectedPaletteHex: swatch.hex })}
                className={cn(
                  "flex items-center gap-2 rounded-xl border bg-background/90 px-3 py-2 text-left transition-all cursor-pointer",
                  isActive
                    ? "border-[#4E8D7C] ring-2 ring-[#4E8D7C]/30"
                    : "border-border/80 hover:border-[#4E8D7C]/50"
                )}
              >
                <span
                  className="size-6 shrink-0 rounded-full border border-border shadow-inner"
                  style={{ backgroundColor: swatch.hex }}
                />
                <div className="leading-tight">
                  <p className="font-mono text-[11px] font-semibold">
                    {swatch.hex}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    {isZh ? swatch.nameZhTW : swatch.nameEn}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {studioError && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>{tx("公告工作室發生錯誤", "Announcement Studio Error")}</AlertTitle>
          <AlertDescription>{studioError}</AlertDescription>
        </Alert>
      )}

      {/* Step 1: Persistent VPS Brand Logo Vault */}
      <Card className="border-border/80 bg-card/95 shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="size-4 text-[#4E8D7C]" />
                {tx("1. GOTCHA 官方品牌 Logo 庫（VPS 永久保存）", "1. GOTCHA Official Brand Logo Vault (VPS Persistent)")}
              </CardTitle>
              <CardDescription>
                {tx("AI 絕不自行繪製 Logo 或「嗑茶」印章——Sharp 引擎會直接從伺服器 ", "AI never draws any logo or \"嗑茶\" seal—Sharp composites your exact transparent PNG logo from ")}
                <code className="font-mono text-xs">data/brand-logos/</code>
                {tx(" 無損合成官方透明 PNG 至頂部安全區，確保 100% 銳利完整不裁切。", " into the clean top header safe zone with 100% accuracy.")}
              </CardDescription>
            </div>
            <Badge variant="secondary" className="font-mono text-xs">
              {tx(`已儲存 ${uploadedLogoCount} / 4 款`, `${uploadedLogoCount} / 4 Slots Stored`)}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {logoError && (
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertDescription>{logoError}</AlertDescription>
            </Alert>
          )}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {LOGO_SLOT_CARDS.map((card) => {
              const info = brandLogos[card.slot];
              const isUploading = uploadingSlot === card.slot;
              return (
                <div
                  key={card.slot}
                  className="flex flex-col justify-between gap-2.5 rounded-xl border border-border/80 bg-background/70 p-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold">
                          {isZh ? card.titleZh : card.titleEn}
                        </p>
                        <p className="truncate text-[10px] text-muted-foreground">
                          {isZh ? card.usageZh : card.usageEn}
                        </p>
                      </div>
                      {info && (
                        <Badge className="shrink-0 bg-[#4E8D7C] text-[10px] text-white hover:bg-[#4E8D7C]">
                          {tx("已儲存", "Saved")}
                        </Badge>
                      )}
                    </div>

                    <div
                      className={cn(
                        "flex h-24 items-center justify-center overflow-hidden rounded-lg border border-border/70 p-2",
                        card.darkBg ? "bg-[#4E8D7C]" : "bg-checkerboard"
                      )}
                    >
                      {info ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={info.url}
                          alt={card.titleEn}
                          className="max-h-full max-w-full object-contain"
                        />
                      ) : (
                        <span
                          className={cn(
                            "text-[11px]",
                            card.darkBg
                              ? "text-white/75"
                              : "text-muted-foreground"
                          )}
                        >
                          {tx("尚未上傳 PNG", "No PNG uploaded yet")}
                        </span>
                      )}
                    </div>
                    {info && (
                      <p className="font-mono text-[10px] text-muted-foreground">
                        {info.width}×{info.height}px · {info.originalName}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <label className="flex-1">
                      <input
                        type="file"
                        accept="image/png,image/webp"
                        className="hidden"
                        disabled={isUploading}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            void handleUploadBrandLogo(card.slot, file);
                            e.target.value = "";
                          }
                        }}
                      />
                      <span className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border bg-secondary px-2.5 text-xs font-medium text-secondary-foreground transition-colors hover:bg-secondary/80">
                        {isUploading ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Upload className="size-3.5" />
                        )}
                        {info
                          ? tx("更換 PNG", "Replace PNG")
                          : tx("上傳 PNG", "Upload PNG")}
                      </span>
                    </label>
                    {info && (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-8 shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={() => void handleDeleteBrandLogo(card.slot)}
                        title={tx("刪除 Logo", "Remove logo")}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Step 2: Holiday & Boba Illustration Theme + Poster Copy */}
      <Card className="border-border/80 bg-card/95 shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Megaphone className="size-4 text-[#4E8D7C]" />
                {tx("2. 節日插畫主題與海報公告文案", "2. Holiday & Boba Illustration Theme + Poster Copy")}
              </CardTitle>
              <CardDescription>
                {tx(
                  "選擇手搖飲與節慶插畫風格，自由融合品牌可愛元素或輸入自訂場景，再設定醒目的海報大標題與公告內容。",
                  "Pick a hand-drawn boba & holiday illustration style, customize mascots or holiday props, and set your bold festive headline & ribbon callout banner."
                )}
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={isPolishing || isGeneratingBg}
              onClick={() => void handlePolishCopy()}
              className="gap-1.5 bg-[#4E8D7C] text-white hover:bg-[#3f7566]"
            >
              {isPolishing ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  {tx("AI 潤飾海報文案中…", "Polishing Festive Copy…")}
                </>
              ) : (
                <>
                  <Sparkles className="size-3.5" />
                  {tx("AI 潤飾節日海報文案", "AI Polish Announcement Copy")}
                </>
              )}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Holiday & Boba Illustration Theme Cards */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {tx("節日與手搖插畫主題", "Holiday & Boba Illustration Theme")}
              </Label>
              {calendarRec && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (calendarRec.presetOverride) {
                        const ov = calendarRec.presetOverride;
                        const formatted = formatFieldsForLanguage(
                          ov,
                          activePosterLanguage
                        );
                        const nextDraft = buildDraftFromTrilingual(
                          ov,
                          ov.customScene
                        );
                        resetCopySyncBaseline(nextDraft);
                        updateState({
                          illustrationTheme: calendarRec.themeId,
                          customScenePrompt: ov.customScene,
                          festiveHeadlineInput: formatted.festiveHeadlineInput,
                          titleInput: formatted.festiveHeadlineInput,
                          ribbonNoticeInput: formatted.ribbonNoticeInput,
                          detailsInput: formatted.detailsInput,
                          footerInput: formatted.footerInput,
                          polishedCopy: nextDraft,
                        });
                        return;
                      }
                      const recCard = ILLUSTRATION_THEMES.find(
                        (t) => t.id === calendarRec.themeId
                      );
                      if (recCard) handleSelectIllustrationTheme(recCard);
                    }}
                    title={tx(
                      `偵測目前日期：${calendarRec.currentDateStr}，點擊套用推薦節日主題`,
                      `Detected local date: ${calendarRec.currentDateStr}. Click to apply recommended holiday theme.`
                    )}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#4E8D7C]/35 bg-[#4E8D7C]/10 px-3 py-1 text-[11px] font-medium text-[#2F6A5B] transition-colors hover:bg-[#4E8D7C]/20 dark:text-emerald-300 cursor-pointer"
                  >
                    <span>
                      {isZh ? calendarRec.badgeTextZh : calendarRec.badgeTextEn}
                    </span>
                  </button>
                  {calendarRec.quickHolidayChip && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        handleApplyQuickHolidayChip(
                          calendarRec.quickHolidayChip!
                        )
                      }
                      className="h-7 gap-1.5 rounded-full border-amber-500/50 bg-amber-500/10 px-3 text-[11px] font-semibold text-amber-800 hover:bg-amber-500/20 dark:text-amber-300"
                    >
                      <Sparkles className="size-3" />
                      {tx("下一節日：", "Next holiday: ")}
                      {isZh
                        ? calendarRec.quickHolidayChip.labelZh
                        : calendarRec.quickHolidayChip.labelEn}{" "}
                      ({calendarRec.quickHolidayChip.dateLabel})
                    </Button>
                  )}
                </div>
              )}
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {ILLUSTRATION_THEMES.map((themeCard) => {
                const isSelected = state.illustrationTheme === themeCard.id;
                const isCalendarRecommended =
                  calendarRec?.themeId === themeCard.id;
                const upcomingNewYear = calendarRec
                  ? getUpcomingNewYearYear(
                      new Date(`${calendarRec.currentDateStr}T12:00:00`)
                    )
                  : null;
                const displayLabelZh =
                  themeCard.id === "new-year" && upcomingNewYear
                    ? `${themeCard.labelZh} (01/01/${upcomingNewYear})`
                    : themeCard.labelZh;
                const displayLabelEn =
                  themeCard.id === "new-year" && upcomingNewYear
                    ? `${themeCard.labelEn} (01/01/${upcomingNewYear})`
                    : themeCard.labelEn;
                const ThemeIcon =
                  themeCard.icon === "orlando"
                    ? Landmark
                    : themeCard.icon === "doodle"
                      ? Smile
                      : themeCard.icon === "new-year"
                        ? PartyPopper
                        : themeCard.icon === "christmas"
                          ? Gift
                          : themeCard.icon === "thanksgiving"
                            ? Leaf
                            : themeCard.icon === "halloween"
                              ? Ghost
                              : themeCard.icon === "lunar"
                                ? Sparkles
                                : CupSoda;
                return (
                  <button
                    key={themeCard.id}
                    type="button"
                    onClick={() => handleSelectIllustrationTheme(themeCard)}
                    className={cn(
                      "flex flex-col gap-2 rounded-xl border bg-gradient-to-br p-3 text-left transition-all cursor-pointer",
                      themeCard.accentBg,
                      isSelected
                        ? "border-[#4E8D7C] ring-2 ring-[#4E8D7C]/35 shadow-sm"
                        : "border-border/80 hover:border-[#4E8D7C]/50"
                    )}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div
                        className={cn(
                          "flex size-8 items-center justify-center rounded-lg",
                          isSelected
                            ? "bg-[#4E8D7C] text-white"
                            : "bg-background/80 text-foreground"
                        )}
                      >
                        <ThemeIcon className="size-4" />
                      </div>
                      <div className="flex items-center gap-1">
                        {isCalendarRecommended && !isSelected && (
                          <Badge
                            variant="outline"
                            className="border-[#4E8D7C]/40 bg-background/85 text-[9px] text-[#356F60] dark:text-emerald-300"
                          >
                            {calendarRec?.holidayDateStr
                              ? tx(
                                  `📅 近期推薦 · ${calendarRec.holidayDateStr}`,
                                  `📅 Upcoming · ${calendarRec.holidayDateStr}`
                                )
                              : tx("📅 近期推薦", "📅 Upcoming")}
                          </Badge>
                        )}
                        {isSelected && (
                          <Badge className="bg-[#4E8D7C] text-[10px] text-white hover:bg-[#4E8D7C]">
                            {tx("使用中", "Active")}
                          </Badge>
                        )}
                      </div>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold leading-snug text-foreground">
                        {isZh ? displayLabelZh : displayLabelEn}
                      </p>
                      <p className="text-[10px] font-medium text-muted-foreground">
                        {isZh ? displayLabelEn : displayLabelZh}
                      </p>
                      <p className="pt-1 text-[10px] leading-relaxed text-muted-foreground">
                        {isZh ? themeCard.descriptionZh : themeCard.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Universal GOTCHA Brand Illustration Elements Multi-Select Bar */}
          <BrandMotifsSelector
            selected={state.selectedBrandMotifs ?? []}
            onChange={(next) => updateState({ selectedBrandMotifs: next })}
            disabled={isGeneratingBg || isRevisingBg}
            activeTheme={state.illustrationTheme}
            accentTone="teal"
          />

          {/* Custom Scene / Mascot Character Prompt Input */}
          <div className="space-y-2.5 rounded-xl border border-[#4E8D7C]/35 bg-[#4E8D7C]/[0.05] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="ann-custom-scene" className="text-xs font-semibold">
                {tx(
                  "自訂插畫場景與節日角色（繁體中文或英文皆可）",
                  "Custom Illustrated Scene & Mascot Characters (Chinese or English)"
                )}
              </Label>
              {state.illustrationTheme === "lunar-custom" &&
                state.customScenePrompt.trim() && (
                  <Badge className="bg-[#4E8D7C] text-[10px] text-white hover:bg-[#4E8D7C]">
                    {tx("自訂場景最優先模式", "Custom Prompt Active · Top Priority")}
                  </Badge>
                )}
            </div>
            <Textarea
              id="ann-custom-scene"
              rows={3}
              value={state.customScenePrompt}
              onChange={(e) => handleCustomSceneChange(e.target.value)}
              placeholder={tx(
                "例如：2/3-2/26 農曆新年店休，喜氣紅金燈籠、祥雲、梅花與開心捧著珍珠奶茶的卡通角色",
                "e.g., Lunar New Year closure Feb 3–Feb 26, festive red & gold lanterns, auspicious clouds, plum blossoms, and joyful cartoon boba mascots..."
              )}
              className="bg-background text-sm"
            />
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
              <Button
                type="button"
                size="sm"
                disabled={
                  isAutoFilling ||
                  isPolishing ||
                  isGeneratingBg ||
                  !state.customScenePrompt.trim()
                }
                onClick={() => void handleAutoFillFromCustomScene()}
                className="gap-1.5 bg-gradient-to-r from-[#4E8D7C] to-emerald-600 text-white shadow-xs hover:from-[#3f7566] hover:to-emerald-700"
              >
                {isAutoFilling ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin" />
                    {tx(
                      "AI 正在生成英 / 西 / 繁中三語海報文案…",
                      "Generating EN / ES / zh-TW Trilingual Poster Copy…"
                    )}
                  </>
                ) : (
                  <>
                    <Sparkles className="size-3.5" />
                    {tx(
                      "從上方描述自動填入標題與三語公告文案",
                      "AI Auto-Fill Headlines & Trilingual Copy from Above"
                    )}
                  </>
                )}
              </Button>
              <p className="text-[11px] text-muted-foreground">
                {tx("一次同步產出 ", "Generates structured copy in ")}
                <strong className="text-foreground">
                  English, Español &amp; 繁體中文
                </strong>
                {tx(
                  " 三語文案，隨時切換海報語言不需重繪 AI 插畫。",
                  " simultaneously—switch poster languages below without regenerating AI artwork."
                )}
              </p>
            </div>
          </div>

          {/* 4-Option Poster Language Mode Segmented Selector */}
          <div className="space-y-2.5 rounded-xl border border-[#4E8D7C]/35 bg-muted/25 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <Label className="text-xs font-bold text-foreground">
                  {tx("海報公告語言模式", "Poster Language Mode")}
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  {tx(
                    "美國門市預設為純英文，可隨時切換為西班牙文或雙語並列並即時套用至 3 款海報（免重新生成底圖）。",
                    "Defaults to English for US stores. Switch anytime to populate the 4 fields below and refresh all 3 poster overlays—no AI background regeneration needed."
                  )}
                </p>
              </div>
              <Badge
                variant="outline"
                className="border-[#4E8D7C]/45 bg-[#4E8D7C]/10 font-mono text-[11px] font-semibold text-[#2F6A5B] dark:text-emerald-300"
              >
                {tx("匯出標籤：", "Export Tag: ")}
                {activeLanguageTag} · {announcementTitleForFiles}
              </Badge>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {POSTER_LANGUAGE_OPTIONS.map((opt) => {
                const isActive = activePosterLanguage === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isCompositing}
                    onClick={() => handleChangePosterLanguage(opt.id, false)}
                    className={cn(
                      "flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-all cursor-pointer",
                      isActive
                        ? "border-[#4E8D7C] bg-[#4E8D7C] text-white shadow-xs ring-2 ring-[#4E8D7C]/30"
                        : "border-border/80 bg-background text-foreground hover:border-[#4E8D7C]/50 hover:bg-[#4E8D7C]/5"
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="text-xs font-bold leading-tight">
                        {isZh ? opt.labelZh : opt.labelEn}
                      </span>
                      <span
                        className={cn(
                          "rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold",
                          isActive
                            ? "bg-white/20 text-white"
                            : "bg-muted text-muted-foreground"
                        )}
                      >
                        {opt.exportTag}
                      </span>
                    </div>
                    <span
                      className={cn(
                        "mt-0.5 text-[10px]",
                        isActive ? "text-white/85" : "text-muted-foreground"
                      )}
                    >
                      {isZh ? opt.subZh : opt.subEn}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Prominent Announcement Text & Notice Details Form */}
          <div className="space-y-4 rounded-2xl border-2 border-[#4E8D7C]/45 bg-card p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-foreground">
                    {tx("公告內容填寫區（4 欄海報文字）", "Announcement Text & Notice Details")}
                  </h3>
                  <Badge className="bg-[#4E8D7C] text-[10px] text-white hover:bg-[#4E8D7C]">
                    {tx(`目前模式：${activeLanguageTag} · 可直接編輯`, `Active Mode: ${activeLanguageTag} · Editable`)}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {tx(
                    "這 4 個欄位會以清晰高對比商業海報字體，連同您上傳的官方 GOTCHA 透明 PNG Logo，自動合成在 3 款預覽圖的中央乾淨區域。",
                    "These 4 fields are rendered with bold, high-contrast commercial poster typography in the clean center zone of all 3 preview cards alongside your uploaded GOTCHA PNG logo."
                  )}
                </p>
              </div>
              {state.bgVariants.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isCompositing || isGeneratingBg || isRevisingBg}
                  onClick={() => void compositeAllVariants()}
                  className="gap-1.5 border-[#4E8D7C]/50 text-[#4E8D7C] hover:bg-[#4E8D7C]/10 dark:text-emerald-300"
                >
                  {isCompositing ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="size-3.5" />
                  )}
                  {tx("即時更新 3 款預覽文字與 Logo（不重跑 AI）", "Refresh Overlay on All 3 Previews (No AI Cost)")}
                </Button>
              )}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="ann-festive-headline"
                    className="text-xs font-semibold"
                  >
                    {tx("1. 節慶主標題", "1. Festival / Top Display Title")}
                  </Label>
                  <Input
                    id="ann-festive-headline"
                    value={state.festiveHeadlineInput}
                    onChange={(e) =>
                      applyManualFieldEdit("headline", e.target.value)
                    }
                    onBlur={() => handleUpperFieldBlur("headline")}
                    placeholder={tx(
                      "例如：Merry Christmas! / 聖誕快樂！",
                      "e.g., Merry Christmas! / ¡Feliz Navidad!"
                    )}
                    className="bg-background font-semibold"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="ann-ribbon-notice"
                    className="text-xs font-semibold"
                  >
                    {tx("2. 核心公告緞帶標語", "2. Main Announcement Banner")}
                  </Label>
                  <Input
                    id="ann-ribbon-notice"
                    value={state.ribbonNoticeInput}
                    onChange={(e) =>
                      applyManualFieldEdit("ribbon", e.target.value)
                    }
                    onBlur={() => handleUpperFieldBlur("ribbon")}
                    placeholder={tx(
                      "例如：WE WILL BE CLOSED / 聖誕節店休公告",
                      "e.g., WE WILL BE CLOSED / ESTAREMOS CERRADOS"
                    )}
                    className="bg-background font-medium"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="ann-footer" className="text-xs font-semibold">
                    {tx("4. 底部補充資訊", "4. Footer Note")}
                  </Label>
                  <Input
                    id="ann-footer"
                    value={state.footerInput}
                    onChange={(e) =>
                      applyManualFieldEdit("footer", e.target.value)
                    }
                    onBlur={() => handleUpperFieldBlur("footer")}
                    placeholder={tx(
                      "例如：GOTCHA 嗑茶 Drinks & Dessert · 祝您佳節愉快",
                      "e.g., GOTCHA Drinks & Dessert · Happy Holidays!"
                    )}
                    className="bg-background"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ann-details" className="text-xs font-semibold">
                  {tx("3. 日期、時間與詳細事項", "3. Dates, Hours & Details")}
                </Label>
                <Textarea
                  id="ann-details"
                  rows={6}
                  value={state.detailsInput}
                  onChange={(e) =>
                    applyManualFieldEdit("details", e.target.value)
                  }
                  onBlur={() => handleUpperFieldBlur("details")}
                  placeholder={tx(
                    "例如：12/24 (四) – 12/26 (六) 店休三日，12/27 正常營業...",
                    "e.g., Closed Dec 24 (Thu) – Dec 26 (Sat). Normal hours resume Dec 27 (Sun)..."
                  )}
                  className="bg-background"
                />
              </div>
            </div>

            {uploadedLogoCount === 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                <AlertCircle className="size-4 shrink-0" />
                <span>
                  {tx("小提示：請先於上方「", "Tip: Upload your official transparent GOTCHA PNG logo in ")}
                  <strong>
                    {tx("1. GOTCHA 官方品牌 Logo 庫", "Step 1 (Brand Logo Vault)")}
                  </strong>
                  {tx(
                    "」上傳官方透明 PNG Logo，即可自動置頂合成於 3 款海報中。",
                    " above so it automatically composites at Top Center of all 3 posters."
                  )}
                </span>
              </div>
            )}

            {/* Primary Generate Action Bar Right Below the 4 Notice Fields */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3.5">
              <p className="text-xs text-muted-foreground">
                {tx(
                  "將生成 3 款中央留白乾淨的 4K 節慶／復古插畫，並自動無損合成 GOTCHA PNG Logo 與上方 4 欄公告文案。",
                  "Generates 3 clean-center 4K commercial illustrations and automatically composites your GOTCHA PNG logo + all 4 fields above onto every preview card."
                )}
              </p>
              <Button
                type="button"
                size="lg"
                disabled={isGeneratingBg || isRevisingBg || isCompositing}
                onClick={() => void handleGenerateBackgrounds("initial")}
                className="gap-2 bg-[#4E8D7C] px-6 text-white shadow-sm hover:bg-[#3f7566]"
              >
                {isGeneratingBg ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    {tx("正在繪製並合成 3 款 4K 完稿海報…", "Illustrating & Compositing 3 × 4K Posters…")}
                  </>
                ) : isCompositing ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    {tx("正在合成 GOTCHA Logo 與文字…", "Compositing GOTCHA Logo & Text…")}
                  </>
                ) : (
                  <>
                    <Wand2 className="size-4" />
                    {state.bgVariants.length > 0
                      ? tx("重新生成 3 款 4K 完稿海報", "Regenerate 3 × 4K Posters")
                      : tx("生成 3 款 4K 完稿海報（含 Logo 與文案）", "Generate 3 × 4K Posters w/ Logo & Text")}
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* Polished Trilingual Copy Inspector (English / Español / 繁體中文) */}
          {state.polishedCopy && (
            <div className="space-y-3 rounded-xl border border-[#4E8D7C]/30 bg-[#4E8D7C]/[0.04] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-semibold text-foreground">
                      {tx(
                        "英 / 西 / 繁中三語文案庫（修改任一語言自動同步翻譯）",
                        "Trilingual Poster Copy Bank (Edit any language to auto-sync)"
                      )}
                    </p>
                    {copySyncStatus === "syncing" && (
                      <Badge className="gap-1 border border-amber-500/40 bg-amber-500/15 text-[10px] text-amber-800 hover:bg-amber-500/15 dark:text-amber-300">
                        <Loader2 className="size-3 animate-spin" />
                        {tx("正在同步翻譯三語…", "Syncing translations…")}
                      </Badge>
                    )}
                    {copySyncStatus === "synced" && (
                      <Badge className="gap-1 border border-emerald-500/40 bg-emerald-500/15 text-[10px] text-emerald-800 hover:bg-emerald-500/15 dark:text-emerald-300">
                        <CheckCircle2 className="size-3" />
                        {copySyncMessage || tx("已三語同步", "Synced all 3 languages")}
                      </Badge>
                    )}
                    {copySyncStatus === "error" && (
                      <Badge
                        variant="destructive"
                        className="gap-1 text-[10px]"
                        title={copySyncMessage}
                      >
                        <AlertCircle className="size-3" />
                        {tx("同步失敗，請點擊按鈕重試", "Sync failed — click button to retry")}
                      </Badge>
                    )}
                    {copySyncStatus === "idle" && (
                      <Badge
                        variant="outline"
                        className="border-[#4E8D7C]/35 bg-background/80 text-[10px] text-muted-foreground"
                      >
                        {tx("自動同步待命 (600ms / 失焦觸發)", "Auto-Sync Ready (600ms / onBlur)")}
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {tx(
                      "在英文、西班牙文或繁體中文任一欄位編輯並離開輸入框（或停頓 600ms），系統即自動將另外兩欄同步翻譯更新。",
                      "Edit any field in English, Español, or 繁體中文 — the other two columns automatically translate on blur or after 600ms."
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {tx("目前：", "Active: ")}
                    {activeLanguageTag}
                  </Badge>
                  <Button
                    type="button"
                    size="sm"
                    disabled={copySyncStatus === "syncing"}
                    onClick={() => handleManualSyncAllThreeLanguages()}
                    className="gap-1.5 bg-[#4E8D7C] text-xs text-white shadow-xs hover:bg-[#3f7566]"
                  >
                    {copySyncStatus === "syncing" ? (
                      <>
                        <Loader2 className="size-3.5 animate-spin" />
                        {tx("正在同步翻譯…", "Syncing Translations…")}
                      </>
                    ) : (
                      <>
                        <Languages className="size-3.5" />
                        {tx("三語自動同步翻譯", "Sync & Translate All 3 Languages")}
                      </>
                    )}
                  </Button>
                </div>
              </div>

              {copySyncStatus === "error" && copySyncMessage && (
                <p className="rounded-md border border-destructive/30 bg-destructive/5 px-2.5 py-1.5 text-[11px] text-destructive">
                  {copySyncMessage}
                </p>
              )}

              <div className="grid gap-3 lg:grid-cols-3">
                {/* English */}
                <div
                  className={cn(
                    "space-y-2 rounded-lg border p-2.5 transition-colors",
                    lastEditedCopyLang === "en"
                      ? "border-[#4E8D7C]/55 bg-background/70"
                      : "border-transparent"
                  )}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <Badge variant="outline" className="text-[11px]">
                      {tx("英文海報文案（美國預設）", "English Poster Copy (US Primary)")}
                    </Badge>
                    <button
                      type="button"
                      disabled={copySyncStatus === "syncing"}
                      onClick={() => handleManualSyncAllThreeLanguages("en")}
                      className="text-[10px] font-medium text-[#4E8D7C] hover:underline disabled:opacity-50 cursor-pointer"
                      title={tx(
                        "以英文為基準翻譯同步西班牙文與繁體中文",
                        "Translate all 4 English fields to Español & 繁體中文"
                      )}
                    >
                      {lastEditedCopyLang === "en"
                        ? tx("來源 · 同步 →", "Source · Sync →")
                        : tx("從英文同步 →", "Sync from EN →")}
                    </button>
                  </div>
                  <Input
                    value={
                      state.polishedCopy.festiveHeadlineEn ||
                      state.polishedCopy.titleEn
                    }
                    onChange={(e) =>
                      handleCopyBankFieldChange("en", "headline", e.target.value)
                    }
                    onBlur={() => handleCopyBankFieldBlur("en", "headline")}
                    placeholder="English Festive Headline"
                    className="bg-background text-sm font-semibold"
                  />
                  <Input
                    value={state.polishedCopy.ribbonNoticeEn || ""}
                    onChange={(e) =>
                      handleCopyBankFieldChange("en", "ribbon", e.target.value)
                    }
                    onBlur={() => handleCopyBankFieldBlur("en", "ribbon")}
                    placeholder="English Ribbon (e.g., WE WILL BE CLOSED)"
                    className="bg-background text-xs font-medium"
                  />
                  <Textarea
                    rows={3}
                    value={state.polishedCopy.bodyEn}
                    onChange={(e) =>
                      handleCopyBankFieldChange("en", "details", e.target.value)
                    }
                    onBlur={() => handleCopyBankFieldBlur("en", "details")}
                    placeholder="English dates, hours & details"
                    className="bg-background text-xs"
                  />
                  <Input
                    value={state.polishedCopy.footerEn || ""}
                    onChange={(e) =>
                      handleCopyBankFieldChange("en", "footer", e.target.value)
                    }
                    onBlur={() => handleCopyBankFieldBlur("en", "footer")}
                    placeholder="English Footer Note"
                    className="bg-background text-xs"
                  />
                </div>

                {/* Español */}
                <div
                  className={cn(
                    "space-y-2 rounded-lg border p-2.5 transition-colors",
                    lastEditedCopyLang === "es"
                      ? "border-[#4E8D7C]/55 bg-background/70"
                      : "border-transparent"
                  )}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <Badge variant="outline" className="text-[11px]">
                      {tx("西班牙文海報文案 (Español)", "Español Poster Copy (Spanish)")}
                    </Badge>
                    <button
                      type="button"
                      disabled={copySyncStatus === "syncing"}
                      onClick={() => handleManualSyncAllThreeLanguages("es")}
                      className="text-[10px] font-medium text-[#4E8D7C] hover:underline disabled:opacity-50 cursor-pointer"
                      title={tx(
                        "以西班牙文為基準翻譯同步英文與繁體中文",
                        "Translate all 4 Spanish fields to English & 繁體中文"
                      )}
                    >
                      {lastEditedCopyLang === "es"
                        ? tx("來源 · 同步 →", "Source · Sync →")
                        : tx("從西文同步 →", "Sync from ES →")}
                    </button>
                  </div>
                  <Input
                    value={
                      state.polishedCopy.festiveHeadlineEs ||
                      state.polishedCopy.titleEs ||
                      ""
                    }
                    onChange={(e) =>
                      handleCopyBankFieldChange("es", "headline", e.target.value)
                    }
                    onBlur={() => handleCopyBankFieldBlur("es", "headline")}
                    placeholder="Título Festivo en Español"
                    className="bg-background text-sm font-semibold"
                  />
                  <Input
                    value={state.polishedCopy.ribbonNoticeEs || ""}
                    onChange={(e) =>
                      handleCopyBankFieldChange("es", "ribbon", e.target.value)
                    }
                    onBlur={() => handleCopyBankFieldBlur("es", "ribbon")}
                    placeholder="Cinta en Español (ej. ESTAREMOS CERRADOS)"
                    className="bg-background text-xs font-medium"
                  />
                  <Textarea
                    rows={3}
                    value={state.polishedCopy.bodyEs || ""}
                    onChange={(e) =>
                      handleCopyBankFieldChange("es", "details", e.target.value)
                    }
                    onBlur={() => handleCopyBankFieldBlur("es", "details")}
                    placeholder="Fechas, horarios y detalles en Español"
                    className="bg-background text-xs"
                  />
                  <Input
                    value={state.polishedCopy.footerEs || ""}
                    onChange={(e) =>
                      handleCopyBankFieldChange("es", "footer", e.target.value)
                    }
                    onBlur={() => handleCopyBankFieldBlur("es", "footer")}
                    placeholder="Pie de página en Español"
                    className="bg-background text-xs"
                  />
                </div>

                {/* 繁體中文 */}
                <div
                  className={cn(
                    "space-y-2 rounded-lg border p-2.5 transition-colors",
                    lastEditedCopyLang === "zh-TW"
                      ? "border-[#4E8D7C]/55 bg-background/70"
                      : "border-transparent"
                  )}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <Badge variant="outline" className="text-[11px]">
                      {tx("繁體中文海報文案", "Traditional Chinese Copy")}
                    </Badge>
                    <button
                      type="button"
                      disabled={copySyncStatus === "syncing"}
                      onClick={() => handleManualSyncAllThreeLanguages("zh-TW")}
                      className="text-[10px] font-medium text-[#4E8D7C] hover:underline disabled:opacity-50 cursor-pointer"
                      title={tx(
                        "以繁體中文為主翻譯同步英文與西班牙文",
                        "Translate all 4 Chinese fields to English & Español"
                      )}
                    >
                      {lastEditedCopyLang === "zh-TW"
                        ? tx("來源 · 同步 →", "Source · Sync →")
                        : tx("從繁中同步 →", "Sync from zh-TW →")}
                    </button>
                  </div>
                  <Input
                    value={
                      state.polishedCopy.festiveHeadlineZhTW ||
                      state.polishedCopy.titleZhTW
                    }
                    onChange={(e) =>
                      handleCopyBankFieldChange(
                        "zh-TW",
                        "headline",
                        e.target.value
                      )
                    }
                    onBlur={() => handleCopyBankFieldBlur("zh-TW", "headline")}
                    placeholder="中文節日主標題"
                    className="bg-background text-sm font-semibold"
                  />
                  <Input
                    value={state.polishedCopy.ribbonNoticeZhTW || ""}
                    onChange={(e) =>
                      handleCopyBankFieldChange(
                        "zh-TW",
                        "ribbon",
                        e.target.value
                      )
                    }
                    onBlur={() => handleCopyBankFieldBlur("zh-TW", "ribbon")}
                    placeholder="中文緞帶橫幅標語（例：店休）"
                    className="bg-background text-xs font-medium"
                  />
                  <Textarea
                    rows={3}
                    value={state.polishedCopy.bodyZhTW}
                    onChange={(e) =>
                      handleCopyBankFieldChange(
                        "zh-TW",
                        "details",
                        e.target.value
                      )
                    }
                    onBlur={() => handleCopyBankFieldBlur("zh-TW", "details")}
                    placeholder="中文日期、時間與詳細事項（例：12/23 - 12/26 店休）"
                    className="bg-background text-xs"
                  />
                  <Input
                    value={state.polishedCopy.footerZhTW || ""}
                    onChange={(e) =>
                      handleCopyBankFieldChange(
                        "zh-TW",
                        "footer",
                        e.target.value
                      )
                    }
                    onBlur={() => handleCopyBankFieldBlur("zh-TW", "footer")}
                    placeholder="中文底部補充資訊"
                    className="bg-background text-xs"
                  />
                </div>
              </div>

              <BilingualPromptPanel
                title={tx(
                  "AI 節慶插畫底圖指令（無 Logo / 無文字）",
                  "AI Illustrated Boba & Holiday Scene Prompt (Zero Logo / Zero Text)"
                )}
                subtitle={tx(
                  "英文指令將直接驅動 3 款 4K 插畫海報背景生成器。",
                  "English prompt drives the 3-variant 3D storybook illustration generator."
                )}
                prompt={state.polishedCopy.bilingualBgPrompt}
                editableEnglish
                onEnglishChange={(val) =>
                  updateState({
                    polishedCopy: state.polishedCopy
                      ? {
                          ...state.polishedCopy,
                          bilingualBgPrompt: {
                            ...state.polishedCopy.bilingualBgPrompt,
                            en: val,
                          },
                        }
                      : null,
                  })
                }
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Step 3: 3-Variant Live Composited 4K Poster Gallery */}
      <Card className="border-border/80 bg-card/95 shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Palette className="size-4 text-[#4E8D7C]" />
                {tx("3. 3 款 4K 海報預覽（已自動合成 GOTCHA Logo 與 4 欄公告）", "3. 3-Variant 4K Poster Previews (Live GOTCHA Logo & 4-Field Text)")}
              </CardTitle>
              <CardDescription>
                {tx(
                  "每張預覽圖頂部置中皆已自動合成官方透明 GOTCHA PNG Logo（淺色底用綠灰主色、#4E8D7C 深茶青用純白反白），中央乾淨區域完整呈現 4 欄公告文案。修改文案或切換 Logo 版型皆可即時更新，免重跑 AI！",
                  "Every preview card displays your exact transparent GOTCHA PNG logo at Top Center (Green on light scenes, White Knockout on #4E8D7C dark teal) plus your 4 notice fields in the clean center zone. Edit text or switch logo layout anytime—no AI regeneration required!"
                )}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {state.bgVariants.length > 0 && (
                <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setPreviewMode("composited")}
                    className={cn(
                      "rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer",
                      previewMode === "composited"
                        ? "bg-[#4E8D7C] text-white"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {tx("完稿海報（含 Logo 與文案）", "Final Posters (Logo & Text)")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode("raw")}
                    className={cn(
                      "rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer",
                      previewMode === "raw"
                        ? "bg-[#4E8D7C] text-white"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {tx("純插畫底圖", "Raw Art")}
                  </button>
                </div>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {state.bgVariants.length > 0 ? (
            <>
              {/* Quick Zero-Cost Overlay Controls Bar for All 3 Preview Cards */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#4E8D7C]/30 bg-[#4E8D7C]/[0.05] px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold text-foreground">
                    {tx("即時圖層切換（不重跑 AI）：", "Live Overlay (No AI Cost):")}
                  </span>
                  <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-[11px]">
                    {(
                      [
                        { id: "vertical", labelZh: "直式 Logo", labelEn: "Vertical Logo" },
                        { id: "horizontal", labelZh: "橫式 Logo", labelEn: "Horizontal Logo" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isCompositing}
                        onClick={() => {
                          updateState({ logoLayout: opt.id });
                          void compositeAllVariants(undefined, {
                            logoLayout: opt.id,
                          });
                        }}
                        className={cn(
                          "rounded px-2 py-1 font-medium transition-colors cursor-pointer",
                          state.logoLayout === opt.id
                            ? "bg-[#4E8D7C] text-white"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {isZh ? opt.labelZh : opt.labelEn}
                      </button>
                    ))}
                  </div>
                  <div className="inline-flex flex-wrap rounded-md border border-border bg-background p-0.5 text-[11px]">
                    {POSTER_LANGUAGE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isCompositing}
                        onClick={() => handleChangePosterLanguage(opt.id, true)}
                        className={cn(
                          "rounded px-2 py-1 font-medium transition-colors cursor-pointer",
                          activePosterLanguage === opt.id
                            ? "bg-[#4E8D7C] text-white"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {opt.shortLabel}
                      </button>
                    ))}
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={isCompositing}
                  onClick={() => void compositeAllVariants()}
                  className="h-7 gap-1.5 text-xs"
                >
                  {isCompositing ? (
                    <>
                      <Loader2 className="size-3 animate-spin" />
                      {tx("正在更新 3 款預覽…", "Updating All 3 Previews…")}
                    </>
                  ) : (
                    <>
                      <RefreshCw className="size-3" />
                      {tx("重新整理 3 款預覽", "Refresh All 3 Overlays")}
                    </>
                  )}
                </Button>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                {state.bgVariants.map((variant) => {
                  const isSelected = selectedBg?.id === variant.id;
                  const activeBlobKey =
                    previewMode === "composited"
                      ? variant.compositedBlobKey || variant.imageBlobKey
                      : variant.imageBlobKey;
                  const url = blobUrls[activeBlobKey];
                  const isCompositedReady = Boolean(variant.compositedBlobKey);
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      disabled={isCompositing || isRevisingBg}
                      onClick={() => void handleSelectBgVariant(variant)}
                      className={cn(
                        "group flex flex-col overflow-hidden rounded-xl border text-left transition-all cursor-pointer",
                        isSelected
                          ? "border-[#4E8D7C] ring-2 ring-[#4E8D7C]/35 shadow-sm"
                          : "border-border/80 hover:border-[#4E8D7C]/50"
                      )}
                    >
                      <div className="relative aspect-square w-full overflow-hidden bg-muted/40">
                        {url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={url}
                            alt={variant.styleLabel}
                            className="size-full object-cover"
                          />
                        ) : (
                          <div className="flex size-full items-center justify-center text-xs text-muted-foreground">
                            {tx("載入 4K 海報中…", "Loading 4K poster…")}
                          </div>
                        )}
                        {isCompositing && previewMode === "composited" && (
                          <div className="absolute inset-0 flex items-center justify-center bg-background/45 backdrop-blur-[1px]">
                            <Badge className="gap-1.5 bg-[#4E8D7C] text-white">
                              <Loader2 className="size-3 animate-spin" />
                              {tx("合成 Logo 與文字中…", "Compositing Logo & Text…")}
                            </Badge>
                          </div>
                        )}
                        <Badge
                          className={cn(
                            "absolute top-2.5 left-2.5 text-[10px]",
                            variant.surfaceTone === "teal-dark"
                              ? "bg-[#4E8D7C] text-white"
                              : "bg-background/90 text-foreground"
                          )}
                        >
                          {variant.surfaceTone === "teal-dark"
                            ? tx("茶青夜空 · 純白 Logo", "Teal Night · White Logo")
                            : tx("暖光繪本 · 綠灰 Logo", "Storybook Light · Green Logo")}
                        </Badge>
                        {isSelected && (
                          <Badge className="absolute top-2.5 right-2.5 gap-1 bg-emerald-600 text-[10px] text-white">
                            <Check className="size-3" />
                            {tx("已選取", "Selected")}
                          </Badge>
                        )}
                        {isCompositedReady && previewMode === "composited" && (
                          <Badge className="absolute bottom-2.5 left-2.5 bg-black/70 text-[10px] text-white hover:bg-black/70">
                            {tx("✓ 無損 Logo ＋ 4 欄海報", "✓ Sharp Logo + 4-Field Poster")}
                          </Badge>
                        )}
                      </div>
                      <div className="space-y-0.5 p-3">
                        <p className="text-xs font-semibold">
                          {isZh ? variant.styleLabelZhTW : variant.styleLabel}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {isZh ? variant.styleLabel : variant.styleLabelZhTW}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Background Revision Loop */}
              <div className="flex flex-col gap-2 rounded-xl border border-border/80 bg-muted/30 p-3.5 sm:flex-row sm:items-end">
                <div className="flex-1 space-y-1">
                  <Label htmlFor="bg-revision" className="text-xs font-medium">
                    {tx("微調插畫角色或氛圍（繁體中文或英文皆可）", "Request Illustration Revisions (Chinese or English)")}
                  </Label>
                  <Input
                    id="bg-revision"
                    value={state.revisionInput}
                    onChange={(e) =>
                      updateState({ revisionInput: e.target.value })
                    }
                    disabled={isRevisingBg}
                    placeholder={tx(
                      "例如：讓中間區域更留白乾淨、增加外圍飄雪與溫暖燈串、珍奶角色更可愛...",
                      "e.g., Make the center canvas cleaner, add gentle snowfall and warm fairy lights along the outer edges..."
                    )}
                    className="bg-background text-xs"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isRevisingBg || !state.revisionInput.trim()}
                  onClick={() => void handleGenerateBackgrounds("revise")}
                  className="gap-1.5"
                >
                  {isRevisingBg ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="size-3.5" />
                  )}
                  {tx("微調重繪插畫", "Revise Illustrations")}
                </Button>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/80 py-10 text-center">
              <ImagePlus className="size-7 text-[#4E8D7C]" />
              <p className="text-sm font-medium">
                {tx(
                  "點擊上方「生成 3 款 4K 完稿海報」即可一次生成 3 款商業公告海報",
                  "Click \"Generate 3 × 4K Posters w/ Logo & Text\" above to create 3 complete commercial posters"
                )}
              </p>
              <p className="text-xs text-muted-foreground">
                {tx(
                  "外圍四邊與角落以活潑繪本／手繪插畫環繞，頂部與中央乾淨保留給官方 GOTCHA Logo 與 4 欄公告字卡。",
                  "3–4 lively storybook elements frame the outer borders & corners while your GOTCHA PNG logo & 4 notice fields appear boldly in the clean center canvas."
                )}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Step 4: Lossless Sharp Poster Compositor */}
      {selectedBg && (
        <Card className="border-[#4E8D7C]/40 bg-card/95 shadow-sm">
          <CardHeader className="border-b border-border/70 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Layers className="size-4 text-[#4E8D7C]" />
                  {tx("4. 無損 4K Sharp Logo ＋ 緞帶海報主圖合成器", "4. Lossless 4K Sharp Logo + Ribbon Poster Compositor")}
                </CardTitle>
                <CardDescription>
                  {tx(
                    "以 3840×3840 無損畫質即時精細微調官方 GOTCHA 透明 PNG Logo、大標題字體、立體緞帶橫幅與高對比柔霧資訊底卡。",
                    "Combines your exact transparent GOTCHA PNG logo, expressive festive display headline, 3D folded ribbon banner, and high-contrast hours badge at 3840×3840."
                  )}
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {compositedPreviewUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleDownloadMasterPng()}
                    className="gap-1.5"
                  >
                    <Download className="size-3.5" />
                    {tx("下載 4K 主圖 PNG", "Download 4K PNG")}
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  disabled={isCompositing}
                  onClick={() => void runSharpComposite(selectedBg)}
                  className="gap-1.5 bg-[#4E8D7C] text-white hover:bg-[#3f7566]"
                >
                  {isCompositing ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="size-3.5" />
                  )}
                  {tx("套用並重新合成 4K 主圖", "Apply & Re-Composite 4K Master")}
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="grid gap-6 pt-5 lg:grid-cols-12">
            {/* Compositor Controls */}
            <div className="space-y-4 lg:col-span-5">
              {/* Ribbon Accent Color */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  {tx("緞帶橫幅配色", "Ribbon Banner Accent Color")}
                </Label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "auto-festive", labelZh: "自動節慶配色", labelEn: "Auto Festive" },
                      { id: "gotcha-teal", labelZh: "#4E8D7C 茶青", labelEn: "#4E8D7C Teal" },
                      { id: "warm-crimson", labelZh: "喜慶暖紅", labelEn: "Warm Crimson" },
                    ] as Array<{ id: AnnouncementRibbonAccent; labelZh: string; labelEn: string }>
                  ).map((opt) => (
                    <Button
                      key={opt.id}
                      type="button"
                      size="sm"
                      variant={
                        state.ribbonAccent === opt.id ? "default" : "outline"
                      }
                      disabled={isCompositing}
                      onClick={() => {
                        updateState({ ribbonAccent: opt.id });
                        void runSharpComposite(selectedBg, {
                          ribbonAccent: opt.id,
                        });
                      }}
                      className={cn(
                        "text-xs",
                        state.ribbonAccent === opt.id &&
                          "bg-[#4E8D7C] text-white hover:bg-[#3f7566]"
                      )}
                    >
                      {isZh ? opt.labelZh : opt.labelEn}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Logo Variant */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  {tx("GOTCHA Logo 色彩版本", "GOTCHA Logo Variant")}
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      {
                        id: "primary",
                        labelZh: "綠灰主色 Logo",
                        labelEn: "Primary Green/Charcoal",
                      },
                      {
                        id: "white",
                        labelZh: "純白反白 Logo",
                        labelEn: "White Knockout",
                      },
                    ] as const
                  ).map((opt) => (
                    <Button
                      key={opt.id}
                      type="button"
                      size="sm"
                      variant={
                        state.logoVariant === opt.id ? "default" : "outline"
                      }
                      disabled={isCompositing}
                      onClick={() => {
                        updateState({ logoVariant: opt.id });
                        void runSharpComposite(selectedBg, {
                          logoVariant: opt.id,
                        });
                      }}
                      className={cn(
                        "h-auto py-2 text-xs whitespace-normal",
                        state.logoVariant === opt.id &&
                          "bg-[#4E8D7C] text-white hover:bg-[#3f7566]"
                      )}
                    >
                      {isZh ? opt.labelZh : opt.labelEn}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Logo Layout */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  {tx("Logo 排列版型", "Logo Layout")}
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: "vertical", labelZh: "直式堆疊", labelEn: "Vertical Stacked" },
                      { id: "horizontal", labelZh: "橫式橫幅", labelEn: "Horizontal Banner" },
                    ] as const
                  ).map((opt) => (
                    <Button
                      key={opt.id}
                      type="button"
                      size="sm"
                      variant={
                        state.logoLayout === opt.id ? "default" : "outline"
                      }
                      disabled={isCompositing}
                      onClick={() => {
                        updateState({ logoLayout: opt.id });
                        void runSharpComposite(selectedBg, {
                          logoLayout: opt.id,
                        });
                      }}
                      className={cn(
                        "h-auto py-2 text-xs whitespace-normal",
                        state.logoLayout === opt.id &&
                          "bg-[#4E8D7C] text-white hover:bg-[#3f7566]"
                      )}
                    >
                      {isZh ? opt.labelZh : opt.labelEn}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Logo Position */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  {tx("Logo 擺放位置", "Logo Position")}
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: "top-center", labelZh: "上方置中（安全區 ≥ 6%）", labelEn: "Top Center (≥ 6% Pad)" },
                      { id: "bottom-center", labelZh: "下方置中", labelEn: "Bottom Center" },
                    ] as const
                  ).map((opt) => (
                    <Button
                      key={opt.id}
                      type="button"
                      size="sm"
                      variant={
                        state.logoPosition === opt.id ? "default" : "outline"
                      }
                      disabled={isCompositing}
                      onClick={() => {
                        updateState({ logoPosition: opt.id });
                        void runSharpComposite(selectedBg, {
                          logoPosition: opt.id,
                        });
                      }}
                      className={cn(
                        "h-auto py-2 text-xs whitespace-normal",
                        state.logoPosition === opt.id &&
                          "bg-[#4E8D7C] text-white hover:bg-[#3f7566]"
                      )}
                    >
                      {isZh ? opt.labelZh : opt.labelEn}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Display Language */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs font-semibold">
                    {tx("海報文字語言", "Poster Typography Language")}
                  </Label>
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {activeLanguageTag}
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {POSTER_LANGUAGE_OPTIONS.map((opt) => (
                    <Button
                      key={opt.id}
                      type="button"
                      size="sm"
                      variant={
                        activePosterLanguage === opt.id ? "default" : "outline"
                      }
                      disabled={isCompositing}
                      onClick={() => handleChangePosterLanguage(opt.id, true)}
                      className={cn(
                        "h-auto py-1.5 text-xs whitespace-normal",
                        activePosterLanguage === opt.id &&
                          "bg-[#4E8D7C] text-white hover:bg-[#3f7566]"
                      )}
                    >
                      {isZh ? opt.labelZh : opt.labelEn}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Text Color Override */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  {tx("字體明暗模式", "Typography Theme")}
                </Label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "auto", labelZh: "自動偵測", labelEn: "Auto" },
                      { id: "charcoal", labelZh: "淺底深字", labelEn: "Dark Text" },
                      { id: "white", labelZh: "深底白字", labelEn: "White Text" },
                    ] as const
                  ).map((opt) => (
                    <Button
                      key={opt.id}
                      type="button"
                      size="sm"
                      variant={
                        state.textColorMode === opt.id ? "default" : "outline"
                      }
                      disabled={isCompositing}
                      onClick={() => {
                        updateState({ textColorMode: opt.id });
                        void runSharpComposite(selectedBg, {
                          textColorMode: opt.id,
                        });
                      }}
                      className={cn(
                        "text-xs",
                        state.textColorMode === opt.id &&
                          "bg-[#4E8D7C] text-white hover:bg-[#3f7566]"
                      )}
                    >
                      {isZh ? opt.labelZh : opt.labelEn}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Soft Translucent Details Badge Toggle */}
              <div className="flex items-center justify-between rounded-xl border border-border/80 bg-muted/35 p-3">
                <div>
                  <Label
                    htmlFor="ann-text-panel"
                    className="text-xs font-semibold cursor-pointer"
                  >
                    {tx("柔霧資訊底卡", "Translucent Details Badge")}
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    {tx(
                      "讓營業時間與詳細公告在豐富插畫背景上依然清晰易讀",
                      "Keeps hours & promo text super crisp over illustrations"
                    )}
                  </p>
                </div>
                <Switch
                  id="ann-text-panel"
                  checked={state.showTextPanel}
                  disabled={isCompositing}
                  onCheckedChange={(checked) => {
                    updateState({ showTextPanel: checked });
                    void runSharpComposite(selectedBg, {
                      showTextPanel: checked,
                    });
                  }}
                />
              </div>
            </div>

            {/* Live 4K Composited Master Preview */}
            <div className="flex flex-col items-center justify-center lg:col-span-7">
              <div className="relative aspect-square w-full max-w-[540px] overflow-hidden rounded-2xl border-2 border-[#4E8D7C]/40 bg-muted/40 shadow-md">
                {isCompositing && (
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-background/75 backdrop-blur-xs">
                    <Loader2 className="size-8 animate-spin text-[#4E8D7C]" />
                    <span className="text-xs font-semibold">
                      {tx(
                        "正在無損合成 3840×3840 4K 海報主圖…",
                        "Losslessly Compositing 3840×3840 Illustrated Poster…"
                      )}
                    </span>
                  </div>
                )}
                {compositedPreviewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={compositedPreviewUrl}
                    alt="Composited 4K Announcement Master"
                    className="size-full object-contain"
                  />
                ) : (
                  <div className="flex size-full items-center justify-center text-xs text-muted-foreground">
                    {tx(
                      "點擊「套用並重新合成 4K 主圖」以檢視預覽",
                      "Click \"Apply & Re-Composite 4K Master\" to preview"
                    )}
                  </div>
                )}
                <Badge className="absolute bottom-3 left-3 bg-black/75 font-mono text-[10px] text-white backdrop-blur-xs">
                  {tx(
                    "3840×3840 · 海報字體 ＋ 3D 緞帶 ＋ 官方無損 GOTCHA Logo",
                    "3840×3840 · Bold Poster Type + 3D Ribbon + Exact GOTCHA Logo"
                  )}
                </Badge>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 5: 11-Format Export, Versioned Google Drive Subfolder & VPS Archive */}
      {(state.compositedMasterBlobKey || selectedBg) && (
        <Card ref={exportSectionRef} className="border-emerald-500/35 bg-card/95 shadow-xs">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <CloudUpload className="size-4 text-emerald-600" />
                  {tx(
                    "5. 匯出 11 種全平台尺寸 → Google Drive 版本子資料夾與 .ZIP",
                    "5. Export All 11 Formats → Versioned Google Drive Subfolder & .ZIP"
                  )}
                </CardTitle>
                <CardDescription>
                  {tx("自動於 Google Drive 建立子資料夾 ", "Auto-creates subfolder ")}
                  <code className="font-mono text-xs text-foreground">
                    {todayStr} - {announcementTitleForFiles} - V[N]
                  </code>
                  {tx(
                    "，並為每一種比例單獨無損合成頂部安全區 Logo（絕不裁切），完整上傳全部 11 種平台規格。",
                    " inside Google Drive and uploads all 11 standard platform sizes with per-canvas safe-zone logo compositing."
                  )}
                </CardDescription>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSavingVps || !state.compositedMasterBlobKey}
                  onClick={() => void handleSaveToVpsProjects()}
                  className="gap-1.5"
                >
                  {isSavingVps ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Save className="size-4" />
                  )}
                  {isSavingVps
                    ? tx("正在儲存至 VPS…", "Saving to VPS…")
                    : tx("同步儲存至 VPS 專案庫", "Save to VPS Projects")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isZipping || isExportingDrive}
                  onClick={() => void handleDownloadAllZip()}
                  className="gap-1.5 border-amber-500/40 bg-amber-500/10 text-amber-800 hover:bg-amber-500/20 dark:text-amber-200"
                >
                  {isZipping ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Archive className="size-4" />
                  )}
                  {isZipping
                    ? tx("打包 11 款中…", "Packaging 11…")
                    : tx("下載全部 11 款 (.ZIP)", "Download All 11 (.ZIP)")}
                </Button>
                <Button
                  type="button"
                  disabled={isExportingDrive || isZipping}
                  onClick={() => void handleUploadToDriveSubfolder()}
                  className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  {isExportingDrive ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      {tx(`上傳中 (${exportPercent}%)…`, `Uploading (${exportPercent}%)…`)}
                    </>
                  ) : (
                    <>
                      <CloudUpload className="size-4" />
                      {tx("上傳全部 11 款至 Drive 子資料夾", "Upload All 11 to Drive Subfolder")}
                    </>
                  )}
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {/* Inline Section 5 OAuth Reconnect Success Feedback */}
            {driveReconnectedNotice && (
              <Alert className="border-emerald-500/45 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
                <AlertTitle className="text-xs font-semibold">
                  {tx("Google Drive 已重新授權", "Google Drive Reconnected")}
                </AlertTitle>
                <AlertDescription className="text-xs">
                  {driveReconnectedNotice}
                </AlertDescription>
              </Alert>
            )}

            {/* Inline Section 5 VPS Save Feedback (Always visible on mobile right below button) */}
            {vpsSectionNotice && (
              <Alert className="border-emerald-500/45 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
                <AlertTitle className="text-xs font-semibold">
                  {tx("VPS 專案庫儲存成功", "Saved to VPS Projects")}
                </AlertTitle>
                <AlertDescription className="text-xs">
                  {vpsSectionNotice}
                </AlertDescription>
              </Alert>
            )}

            {vpsSectionError && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" />
                <AlertTitle className="text-xs font-semibold">
                  {tx("儲存至 VPS 專案庫失敗", "Save to VPS Projects Failed")}
                </AlertTitle>
                <AlertDescription className="text-xs">
                  {vpsSectionError}
                </AlertDescription>
              </Alert>
            )}

            {/* Inline Section 5 Drive Upload / ZIP Error (Always visible on mobile) */}
            {exportSectionError && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" />
                <AlertTitle className="text-xs font-semibold">
                  {exportSectionError.toLowerCase().includes("invalid_grant")
                    ? tx(
                        "Google Drive 授權已過期（需要重新登入一次）",
                        "Google Drive Authorization Expired (Sign-In Required)"
                      )
                    : tx(
                        "Google Drive 上傳／匯出失敗",
                        "Google Drive Upload / Export Failed"
                      )}
                </AlertTitle>
                <AlertDescription className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="break-words">
                    {exportSectionError.toLowerCase().includes("invalid_grant")
                      ? tx(
                          "Google 已撤銷或過期原本的 OAuth 授權憑證（invalid_grant）。請點擊下方綠色「重新連結個人 Drive」按鈕重新登入您的 Google 帳號一次，系統會自動返回此頁並立即恢復上傳。（永久避免每 7 天過期：請至 Google Cloud Console → OAuth 同意畫面點擊「發布應用程式 / Publish App」）",
                          exportSectionError
                        )
                      : exportSectionError}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      asChild
                      size="sm"
                      variant="default"
                      className="h-7 gap-1 bg-emerald-600 text-[11px] text-white hover:bg-emerald-700"
                    >
                      <a href="/api/auth/google?mode=announcement">
                        <Link2 className="size-3" />
                        {tx("立即重新連結個人 Drive", "Reconnect Personal Drive Now")}
                      </a>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isExportingDrive}
                      onClick={() => void handleUploadToDriveSubfolder()}
                      className="h-7 gap-1 bg-background text-[11px] text-foreground"
                    >
                      <RefreshCw className="size-3" />
                      {tx("重試上傳", "Retry Upload")}
                    </Button>
                  </div>
                </AlertDescription>
              </Alert>
            )}

            {/* Personal Google Drive OAuth 2.0 Status Bar */}
            <div
              className={cn(
                "flex flex-wrap items-center justify-between gap-2.5 rounded-lg border p-3",
                driveAuth?.tokenExpired
                  ? "border-destructive/50 bg-destructive/10"
                  : "border-border/80 bg-muted/35"
              )}
            >
              <div className="space-y-0.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-foreground">
                    {tx("個人 Google Drive 連線狀態", "Personal Google Drive Connection")}
                  </span>
                  {driveAuth?.tokenExpired ? (
                    <Badge variant="destructive" className="gap-1 text-[10px]">
                      <AlertCircle className="size-3" />
                      {tx("授權已過期 (invalid_grant)", "Token Expired (invalid_grant)")}
                    </Badge>
                  ) : driveAuth?.personalConnected ? (
                    <Badge className="gap-1 bg-emerald-600 text-[10px] text-white hover:bg-emerald-600">
                      <ShieldCheck className="size-3" />
                      {tx("已連結 (OAuth 2.0)", "Connected (OAuth 2.0)")}
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="border-amber-500/45 text-[10px] text-amber-700 dark:text-amber-300"
                    >
                      {tx("尚未連結個人 Drive", "Not Connected")}
                    </Badge>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {driveAuth?.tokenExpired
                    ? tx(
                        "您的 Google Drive OAuth 權杖已過期或被撤銷（Google Cloud 測試模式每 7 天自動過期）。請點擊下方「立即重新連結個人 Drive」，登入後免重啟立即生效。",
                        "Your Google Drive OAuth token expired or was revoked (Google Cloud 'Testing' apps expire every 7 days). Tap 'Reconnect Personal Drive Now' below — it activates immediately."
                      )
                    : driveAuth?.personalConnected
                      ? tx(
                          "已啟用個人 Google 帳號上傳配額，手機端自動壓縮底圖傳輸（約 2MB）後由伺服器無損合成 11 款高畫質 PNG。",
                          "Personal Google Drive OAuth active. Compact mobile plate upload (~2MB) rendered server-side into 11 crisp PNGs."
                        )
                      : tx(
                          "若上傳失敗或出現配額／權限錯誤，請先點擊右側連結您的個人 Google Drive 帳號。",
                          "Connect your personal Google Drive account so uploads use your personal My Drive quota."
                        )}
                </p>
              </div>
              <Button
                asChild
                size="sm"
                variant={
                  driveAuth?.tokenExpired || !driveAuth?.personalConnected
                    ? "default"
                    : "outline"
                }
                className={cn(
                  "gap-1.5 text-xs",
                  driveAuth?.tokenExpired &&
                    "bg-emerald-600 text-white hover:bg-emerald-700"
                )}
              >
                <a href="/api/auth/google?mode=announcement">
                  <Link2 className="size-3.5" />
                  {driveAuth?.tokenExpired
                    ? tx("立即重新連結個人 Drive", "Reconnect Personal Drive Now")
                    : driveAuth?.personalConnected
                      ? tx("重新授權 Drive", "Reconnect Drive")
                      : tx("連結個人 Google Drive", "Connect Personal Drive")}
                </a>
              </Button>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[260px] flex-1 space-y-1">
                <Label htmlFor="ann-folder-id" className="text-xs font-medium">
                  {tx("Google Drive 母資料夾 ID", "Parent Google Drive Folder ID")}
                </Label>
                <Input
                  id="ann-folder-id"
                  value={folderId}
                  onChange={(e) => setFolderId(e.target.value)}
                  disabled={isExportingDrive}
                  className="font-mono text-xs"
                  placeholder={DEFAULT_DRIVE_FOLDER_ID}
                />
              </div>
            </div>

            {state.lastExportedFolder && (
              <Alert className="border-emerald-500/50 bg-emerald-500/10">
                <CheckCircle2 className="size-5 text-emerald-600 dark:text-emerald-400" />
                <AlertTitle className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">
                  {isExportingDrive
                    ? tx("正在上傳 11 種公告規格至新版本子資料夾…", "Uploading 11 Announcement Formats into New Subfolder…")
                    : tx(
                        `Google Drive 交付完成 — 已上傳 ${doneCount} / ${ANNOUNCEMENT_DELIVERABLES.length} 份檔案`,
                        `Google Drive Delivery Complete — ${doneCount} / ${ANNOUNCEMENT_DELIVERABLES.length} Files Uploaded`
                      )}
                </AlertTitle>
                <AlertDescription className="mt-1.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-emerald-900 dark:text-emerald-100">
                    <span className="font-medium">
                      {tx("已建立版本子資料夾：", "Created Subfolder:")}
                    </span>
                    <code className="rounded border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-xs font-semibold">
                      {state.lastExportedFolder.folderName}
                    </code>
                  </div>
                  <Button
                    asChild
                    size="sm"
                    className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    <a
                      href={state.lastExportedFolder.folderUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <FolderOpen className="size-4" />
                      {tx("開啟 Google Drive 資料夾", "Open Google Drive Folder")}
                      <ExternalLink className="size-3.5" />
                    </a>
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {(isExportingDrive || state.exportProgress.length > 0) && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">
                    {tx("11 格式智慧合成與 Drive 上傳進度", "11-Format Smart Crop & Drive Subfolder Upload Progress")}
                  </span>
                  <span className="font-mono font-semibold">
                    {doneCount} / {ANNOUNCEMENT_DELIVERABLES.length} (
                    {exportPercent}%)
                  </span>
                </div>
                <Progress value={exportPercent} className="h-2.5" />
              </div>
            )}

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {ANNOUNCEMENT_DELIVERABLES.map((spec) => {
                const prog = state.exportProgress.find(
                  (p) => p.key === spec.key
                );
                const label =
                  spec.kind === "cutout"
                    ? tx("4K 背景底圖", "4K Background Art")
                    : isZh
                      ? spec.key
                      : spec.labelEn;
                return (
                  <div
                    key={spec.key}
                    className="flex flex-col gap-1 rounded-lg border border-border/70 bg-background/70 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{label}</p>
                        <p className="font-mono text-[10px] text-muted-foreground">
                          {spec.width && spec.height
                            ? `${spec.width}×${spec.height}`
                            : "3840×3840"}{" "}
                          · {spec.aspectLabel}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {prog?.status === "done" && prog.webViewLink ? (
                          <a
                            href={prog.webViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                          >
                            Drive
                            <ExternalLink className="size-2.5" />
                          </a>
                        ) : prog?.status === "uploading" ||
                          prog?.status === "processing" ? (
                          <Loader2 className="size-3.5 animate-spin text-amber-500" />
                        ) : prog?.status === "error" ? (
                          <Badge variant="destructive" className="text-[10px]">
                            {tx("失敗", "Error")}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px]">
                            {tx("就緒", "Ready")}
                          </Badge>
                        )}
                      </div>
                    </div>
                    {prog?.status === "error" && prog.error && (
                      <p className="line-clamp-2 text-[10px] text-destructive">
                        {prog.error}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
