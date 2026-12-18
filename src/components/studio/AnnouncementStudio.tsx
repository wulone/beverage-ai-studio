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
  Layers,
  Leaf,
  Loader2,
  Megaphone,
  Palette,
  RefreshCw,
  Save,
  ShieldCheck,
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
  base64ToBlob,
  loadAnnouncementState,
  loadMediaBlob,
  saveAnnouncementState,
  saveMediaBlob,
} from "@/lib/storage/workspace-db";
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
import {
  CLIENT_DELIVERABLE_SPECS,
  DEFAULT_DRIVE_FOLDER_ID,
  getTodayDateYYYYMMDD,
  parseApiError,
  sanitizeDrinkNameClient,
} from "./deliverables";

interface AnnouncementStudioProps {
  onRefreshProjects: () => Promise<void>;
  onNotify: (message: string) => void;
}

const ANNOUNCEMENT_DELIVERABLES = CLIENT_DELIVERABLE_SPECS.filter(
  (spec) => spec.kind !== "video"
);

const ILLUSTRATION_THEMES: Array<{
  id: AnnouncementIllustrationTheme;
  labelEn: string;
  labelZh: string;
  accentBg: string;
  description: string;
  sampleHeadline: string;
  sampleRibbon: string;
  sampleDetails: string;
  sampleFooter: string;
  sampleCustomScene: string;
  icon: "boba" | "christmas" | "thanksgiving" | "halloween" | "lunar";
}> = [
  {
    id: "classic-boba",
    labelEn: "Classic Boba Mascot Everyday",
    labelZh: "日常可愛手搖插畫風",
    accentBg: "from-[#4E8D7C]/20 to-amber-500/15",
    description:
      "Cute smiling boba cups with thick straws, happy tapioca pearl mascots & tea leaf characters.",
    sampleHeadline: "Hello Boba Lovers!",
    sampleRibbon: "SPECIAL STORE NOTICE · 門市公告",
    sampleDetails:
      "每日現煮手作茶飲 11:00 - 21:00\n新鮮手作珍珠限量供應，歡迎提前預訂",
    sampleFooter: "GOTCHA 嗑茶 · 每日新鮮現泡",
    sampleCustomScene:
      "微笑可愛的珍奶杯配粗吸管、開心的珍珠小角色、綠茶葉吉祥物與溫暖水彩茶葉花圈",
    icon: "boba",
  },
  {
    id: "christmas-winter",
    labelEn: "Christmas & Winter Holiday",
    labelZh: "聖誕節慶插畫風",
    accentBg: "from-red-500/20 to-[#4E8D7C]/20",
    description:
      "Santa Claus, reindeer, turkey feast, gingerbread, candy canes, snowmen & boba cups in Santa hats.",
    sampleHeadline: "Merry Christmas!",
    sampleRibbon: "WE WILL BE CLOSED · 聖誕公休",
    sampleDetails:
      "12/24 (Thu) 11:00 AM - 6:00 PM\n12/25 (Fri) Closed for Christmas Day\n12/26 (Sat) Normal Hours Resume",
    sampleFooter: "GOTCHA 嗑茶 · Wishing You Warm Holidays",
    sampleCustomScene:
      "聖誕老人、可愛麋鹿、烤火雞大餐、薑餅人、柺杖糖、雪人與戴聖誕帽的微笑珍奶杯在溫暖小燈泡下",
    icon: "christmas",
  },
  {
    id: "thanksgiving-harvest",
    labelEn: "Thanksgiving Harvest",
    labelZh: "感恩節慶插畫風",
    accentBg: "from-orange-500/20 to-amber-500/20",
    description:
      "Cheerful pilgrim turkey, autumn maple leaves, pumpkins, golden wheat fields, red barn & iced boba.",
    sampleHeadline: "Happy Thanksgiving!",
    sampleRibbon: "WE WILL BE CLOSED · 感恩節公休",
    sampleDetails:
      "Closed Thursday, Nov 26 for Thanksgiving\nReopening Friday, Nov 27 at 11:00 AM\nThank you for your warm support!",
    sampleFooter: "GOTCHA 嗑茶 · Grateful For You",
    sampleCustomScene:
      "開心微笑的清教徒火雞、秋日楓葉、南瓜、金色麥田、紅色穀倉與角落的冰珍珠奶茶杯",
    icon: "thanksgiving",
  },
  {
    id: "halloween-spooky",
    labelEn: "Halloween Spooky-Cute",
    labelZh: "萬聖節慶插畫風",
    accentBg: "from-orange-500/20 to-purple-500/20",
    description:
      "Friendly ghost, little witch on broomstick, glowing pumpkins, pearl in witch hat & full moon.",
    sampleHeadline: "Happy Halloween!",
    sampleRibbon: "TRICK OR BOBA · 萬聖限定活動",
    sampleDetails:
      "10/30 - 10/31 變裝來店享飲品 88 折\n打卡再贈限定萬聖手繪貼紙乙張",
    sampleFooter: "GOTCHA 嗑茶 · Spooky Sweet Sips",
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
    sampleHeadline: "Happy Lunar New Year!",
    sampleRibbon: "春節營業時間公告 · HOLIDAY HOURS",
    sampleDetails:
      "除夕 11:00 - 17:00 提前打烊\n初一至初二 全店公休\n初三起恢復正常營業 11:00 - 21:00",
    sampleFooter: "GOTCHA 嗑茶 · 敬祝新春大吉",
    sampleCustomScene:
      "喜慶紅金燈籠、祥雲、綻放梅花與拿著春聯的可愛微笑珍奶杯",
    icon: "lunar",
  },
];

const LOGO_SLOT_CARDS: Array<{
  slot: BrandLogoSlot;
  titleZh: string;
  titleEn: string;
  usage: string;
  darkBg: boolean;
}> = [
  {
    slot: "primary-vertical",
    titleZh: "主色綠灰 Logo · 直式堆疊",
    titleEn: "Primary Green/Charcoal · Vertical",
    usage: "淺色插畫頂部首選 (Light Sky)",
    darkBg: false,
  },
  {
    slot: "primary-horizontal",
    titleZh: "主色綠灰 Logo · 橫式橫幅",
    titleEn: "Primary Green/Charcoal · Horizontal",
    usage: "淺色插畫橫幅 (Light Banners)",
    darkBg: false,
  },
  {
    slot: "white-vertical",
    titleZh: "純白反白 Logo · 直式堆疊",
    titleEn: "White Knockout · Vertical",
    usage: "#4E8D7C 深色夜空插畫 (Dark/Teal)",
    darkBg: true,
  },
  {
    slot: "white-horizontal",
    titleZh: "純白反白 Logo · 橫式橫幅",
    titleEn: "White Knockout · Horizontal",
    usage: "#4E8D7C 深色橫幅 (Dark/Teal)",
    darkBg: true,
  },
];

function createInitialAnnouncementState(): AnnouncementWorkspaceState {
  const defaultTheme = ILLUSTRATION_THEMES[1]; // Christmas & Winter Holiday showcase default
  return {
    illustrationTheme: defaultTheme.id,
    customScenePrompt: defaultTheme.sampleCustomScene,
    category: "holiday-hours",
    tone: "festive-editorial",
    festiveHeadlineInput: defaultTheme.sampleHeadline,
    ribbonNoticeInput: defaultTheme.sampleRibbon,
    titleInput: defaultTheme.sampleHeadline,
    detailsInput: defaultTheme.sampleDetails,
    footerInput: defaultTheme.sampleFooter,
    atmosphereInput: "",
    selectedPaletteHex: GOTCHA_BRAND_PALETTE.primaryTeal.hex,
    ribbonAccent: "auto-festive",
    polishedCopy: null,
    bgVariants: [],
    selectedBgId: null,
    revisionInput: "",
    logoVariant: "primary",
    logoLayout: "vertical",
    logoPosition: "top-center",
    displayLanguage: "bilingual",
    textColorMode: "auto",
    showTextPanel: true,
    compositedMasterBlobKey: null,
    exportProgress: [],
    lastExportedFolder: null,
    updatedAt: new Date().toISOString(),
  };
}

export function AnnouncementStudio({
  onRefreshProjects,
  onNotify,
}: AnnouncementStudioProps) {
  const [state, setState] = useState<AnnouncementWorkspaceState>(
    createInitialAnnouncementState
  );
  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});
  const blobUrlsRef = useRef<Record<string, string>>({});
  const [isHydrated, setIsHydrated] = useState(false);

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
  const [folderId, setFolderId] = useState(DEFAULT_DRIVE_FOLDER_ID);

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

  // Load Brand Logo Vault from VPS + hydrate Announcement IndexedDB state on mount
  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const [logoRes, saved] = await Promise.all([
          fetch("/api/brand-assets", { cache: "no-store" }),
          loadAnnouncementState(),
        ]);

        if (!cancelled && logoRes.ok) {
          const data = (await logoRes.json()) as BrandAssetsListResponse;
          setBrandLogos(data.logos ?? {});
        }

        if (!cancelled && saved) {
          const keys: string[] = [];
          for (const v of saved.bgVariants ?? []) {
            if (v.imageBlobKey) keys.push(v.imageBlobKey);
          }
          if (saved.compositedMasterBlobKey) {
            keys.push(saved.compositedMasterBlobKey);
          }
          const restoredUrls: Record<string, string> = {};
          await Promise.all(
            keys.map(async (k) => {
              const b = await loadMediaBlob(k);
              if (b && !cancelled) {
                restoredUrls[k] = URL.createObjectURL(b);
              }
            })
          );
          if (!cancelled) {
            blobUrlsRef.current = restoredUrls;
            setBlobUrls(restoredUrls);
            const merged = { ...createInitialAnnouncementState(), ...saved };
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
            setState(merged);
          }
        }
      } catch {
        // Non-fatal hydration issue
      } finally {
        if (!cancelled) setIsHydrated(true);
      }
    }
    void init();

    return () => {
      cancelled = true;
      for (const url of Object.values(blobUrlsRef.current)) {
        URL.revokeObjectURL(url);
      }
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

  const announcementTitleForFiles = useMemo(() => {
    const raw =
      state.polishedCopy?.festiveHeadlineZhTW ||
      state.polishedCopy?.titleZhTW ||
      state.festiveHeadlineInput ||
      state.titleInput ||
      "GOTCHA營業公告";
    return sanitizeDrinkNameClient(raw);
  }, [
    state.festiveHeadlineInput,
    state.polishedCopy?.festiveHeadlineZhTW,
    state.polishedCopy?.titleZhTW,
    state.titleInput,
  ]);

  const handleSelectIllustrationTheme = (
    themeCard: (typeof ILLUSTRATION_THEMES)[number]
  ) => {
    updateState({
      illustrationTheme: themeCard.id,
      customScenePrompt: themeCard.sampleCustomScene,
      festiveHeadlineInput: themeCard.sampleHeadline,
      titleInput: themeCard.sampleHeadline,
      ribbonNoticeInput: themeCard.sampleRibbon,
      detailsInput: themeCard.sampleDetails,
      footerInput: themeCard.sampleFooter,
      polishedCopy: null,
    });
  };

  const handleCustomSceneChange = (nextValue: string) => {
    updateState((prev) => ({
      ...prev,
      customScenePrompt: nextValue,
      illustrationTheme: "lunar-custom",
      // Invalidate any stale preset bilingualBgPrompt so the user's new custom scene always takes top priority
      polishedCopy: null,
    }));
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
      const res = await fetch("/api/announcement/auto-fill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          customScenePrompt: promptText,
          selectedPaletteHex: state.selectedPaletteHex,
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

      updateState({
        illustrationTheme: "lunar-custom",
        festiveHeadlineInput: data.festiveHeadlineInput,
        titleInput: data.festiveHeadlineInput,
        ribbonNoticeInput: data.ribbonNoticeInput,
        detailsInput: data.detailsInput,
        footerInput: data.footerInput,
        polishedCopy: data.polishedCopy,
      });

      onNotify(
        "AI extracted your Festive Headline, Ribbon Callout, Details & Footer from your custom scene prompt!"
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
      const res = await fetch("/api/announcement/polish-copy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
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
      updateState({ polishedCopy: data });
    } catch (err) {
      setStudioError(
        err instanceof Error ? err.message : "Failed to polish announcement copy."
      );
    } finally {
      setIsPolishing(false);
    }
  };

  const runSharpComposite = useCallback(
    async (
      bgVariant: AnnouncementBgVariant,
      overrides?: Partial<
        Pick<
          AnnouncementWorkspaceState,
          | "logoVariant"
          | "logoLayout"
          | "logoPosition"
          | "displayLanguage"
          | "textColorMode"
          | "ribbonAccent"
          | "showTextPanel"
        >
      >
    ) => {
      setIsCompositing(true);
      setStudioError(null);
      try {
        const bgBlob = await loadMediaBlob(bgVariant.imageBlobKey);
        if (!bgBlob) {
          throw new Error(
            "Selected 4K illustrated background was not found in IndexedDB."
          );
        }

        const effLogoVariant = overrides?.logoVariant ?? state.logoVariant;
        const effLogoLayout = overrides?.logoLayout ?? state.logoLayout;
        const effLogoPosition = overrides?.logoPosition ?? state.logoPosition;
        const effLang = overrides?.displayLanguage ?? state.displayLanguage;
        const effTextColor = overrides?.textColorMode ?? state.textColorMode;
        const effRibbonAccent = overrides?.ribbonAccent ?? state.ribbonAccent;
        const effShowPanel = overrides?.showTextPanel ?? state.showTextPanel;

        const formData = new FormData();
        formData.append(
          "backgroundImage",
          new File([bgBlob], "announcement_bg_4k.png", {
            type: bgBlob.type || "image/png",
          })
        );
        formData.append("illustrationTheme", state.illustrationTheme);
        formData.append("ribbonAccent", effRibbonAccent);
        formData.append("logoVariant", effLogoVariant);
        formData.append("logoLayout", effLogoLayout);
        formData.append("logoPosition", effLogoPosition);
        formData.append("surfaceTone", bgVariant.surfaceTone);
        formData.append("textColorMode", effTextColor);
        formData.append("displayLanguage", effLang);
        formData.append("showTextPanel", effShowPanel ? "true" : "false");

        formData.append(
          "festiveHeadlineZhTW",
          state.polishedCopy?.festiveHeadlineZhTW ||
            state.polishedCopy?.titleZhTW ||
            state.festiveHeadlineInput
        );
        formData.append(
          "festiveHeadlineEn",
          state.polishedCopy?.festiveHeadlineEn ||
            state.polishedCopy?.titleEn ||
            state.festiveHeadlineInput
        );
        formData.append(
          "ribbonNoticeZhTW",
          state.polishedCopy?.ribbonNoticeZhTW || state.ribbonNoticeInput
        );
        formData.append(
          "ribbonNoticeEn",
          state.polishedCopy?.ribbonNoticeEn || state.ribbonNoticeInput
        );
        formData.append("subtitleZhTW", state.polishedCopy?.subtitleZhTW || "");
        formData.append("subtitleEn", state.polishedCopy?.subtitleEn || "");
        formData.append(
          "bodyZhTW",
          state.polishedCopy?.bodyZhTW || state.detailsInput
        );
        formData.append(
          "bodyEn",
          state.polishedCopy?.bodyEn || state.detailsInput
        );
        formData.append(
          "footerZhTW",
          state.polishedCopy?.footerZhTW || state.footerInput
        );
        formData.append(
          "footerEn",
          state.polishedCopy?.footerEn || state.footerInput
        );

        const res = await fetch("/api/announcement/composite", {
          method: "POST",
          body: formData,
          cache: "no-store",
        });
        if (!res.ok) {
          throw new Error(await parseApiError(res));
        }

        const data = (await res.json()) as CompositeAnnouncementResponse;
        const masterBlob = base64ToBlob(data.imageBase64, data.mimeType);
        const masterKey = `announcement-master:${Date.now()}`;
        await storeBlobAndPreview(masterKey, masterBlob);

        updateState({
          compositedMasterBlobKey: masterKey,
          compositedWidth: data.width,
          compositedHeight: data.height,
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
    [
      state.detailsInput,
      state.displayLanguage,
      state.festiveHeadlineInput,
      state.footerInput,
      state.illustrationTheme,
      state.logoLayout,
      state.logoPosition,
      state.logoVariant,
      state.polishedCopy,
      state.ribbonAccent,
      state.ribbonNoticeInput,
      state.showTextPanel,
      state.textColorMode,
      storeBlobAndPreview,
      updateState,
    ]
  );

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
      if (state.illustrationTheme === "lunar-custom" && trimmedCustomScene) {
        formData.append("prioritizeCustomScene", "true");
      }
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

      const res = await fetch("/api/announcement/generate-bg", {
        method: "POST",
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

      if (first) {
        await runSharpComposite(first, { logoVariant: autoLogoVariant });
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
    updateState({
      selectedBgId: variant.id,
      logoVariant: autoLogoVariant,
    });
    await runSharpComposite(variant, { logoVariant: autoLogoVariant });
  };

  const handleSaveToVpsProjects = async () => {
    if (!state.compositedMasterBlobKey) return;
    setIsSavingVps(true);
    setStudioError(null);
    try {
      const masterBlob = await loadMediaBlob(state.compositedMasterBlobKey);
      if (!masterBlob) {
        throw new Error("Composited 4K announcement master not found.");
      }
      const bgBlob = selectedBg
        ? await loadMediaBlob(selectedBg.imageBlobKey)
        : null;

      const formData = new FormData();
      const metadata = {
        id: state.projectId,
        drinkName: `[公告] ${announcementTitleForFiles}`,
        ingredients: `${state.illustrationTheme} · GOTCHA Illustrated Announcement`,
        activeStep: 7,
        atmosphereInput: state.customScenePrompt,
        atmospherePrompt: state.polishedCopy?.bilingualBgPrompt ?? null,
        marketingCopy: {
          zhTW: `${state.festiveHeadlineInput}\n${state.ribbonNoticeInput}\n${state.detailsInput}`,
          en: `${state.polishedCopy?.festiveHeadlineEn || state.festiveHeadlineInput}\n${state.polishedCopy?.ribbonNoticeEn || state.ribbonNoticeInput}`,
        },
        exportProgress: state.exportProgress,
      };
      formData.append("metadata", JSON.stringify(metadata));
      formData.append("trigger", "manual");
      formData.append(
        "masterGraphic4K",
        new File([masterBlob], "announcement_master_4k.png", {
          type: "image/png",
        })
      );
      if (bgBlob) {
        formData.append(
          "cutoutImage4K",
          new File([bgBlob], "announcement_bg_4k.png", { type: "image/png" })
        );
      }

      const res = await fetch("/api/projects", {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        throw new Error(await parseApiError(res));
      }
      const saved = (await res.json()) as { project: { id: string } };
      updateState({ projectId: saved.project.id });
      await onRefreshProjects();
      onNotify(
        `Saved Business Announcement "${announcementTitleForFiles}" to VPS Saved Projects archive.`
      );
    } catch (err) {
      setStudioError(
        err instanceof Error ? err.message : "Failed to save to VPS archive."
      );
    } finally {
      setIsSavingVps(false);
    }
  };

  const handleUploadToDriveSubfolder = async () => {
    if (!state.compositedMasterBlobKey) return;
    setIsExportingDrive(true);
    setStudioError(null);

    const initial: ExportItemProgress[] = ANNOUNCEMENT_DELIVERABLES.map(
      (s) => ({ key: s.key, status: "pending" })
    );
    updateState({ exportProgress: initial, lastExportedFolder: null });

    try {
      const masterBlob = await loadMediaBlob(state.compositedMasterBlobKey);
      if (!masterBlob) {
        throw new Error("Composited 4K announcement master not found.");
      }
      const bgBlob = selectedBg
        ? await loadMediaBlob(selectedBg.imageBlobKey)
        : null;

      const formData = new FormData();
      formData.append("mode", "announcement");
      formData.append(
        "masterImage",
        new File([masterBlob], "announcement_master_4k.png", {
          type: "image/png",
        })
      );
      if (bgBlob) {
        formData.append(
          "cutoutImage",
          new File([bgBlob], "announcement_bg_4k.png", { type: "image/png" })
        );
      }
      formData.append("drinkName", announcementTitleForFiles);
      formData.append("folderId", folderId.trim() || DEFAULT_DRIVE_FOLDER_ID);
      formData.append("dateStr", todayStr);

      const res = await fetch("/api/drive/upload", {
        method: "POST",
        body: formData,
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
          void handleSaveToVpsProjects();
        } else if (event.type === "error") {
          setStudioError(event.message);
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
            // ignore fragment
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
    } catch (err) {
      setStudioError(
        err instanceof Error
          ? err.message
          : "Google Drive subfolder export failed."
      );
    } finally {
      setIsExportingDrive(false);
    }
  };

  const handleDownloadAllZip = async () => {
    if (!state.compositedMasterBlobKey) return;
    setIsZipping(true);
    setStudioError(null);
    try {
      const masterBlob = await loadMediaBlob(state.compositedMasterBlobKey);
      if (!masterBlob) {
        throw new Error("Composited 4K announcement master not found.");
      }
      const bgBlob = selectedBg
        ? await loadMediaBlob(selectedBg.imageBlobKey)
        : null;

      const version = state.lastExportedFolder?.version ?? 0;
      const formData = new FormData();
      formData.append("mode", "announcement");
      formData.append(
        "masterImage",
        new File([masterBlob], "announcement_master_4k.png", {
          type: "image/png",
        })
      );
      if (bgBlob) {
        formData.append(
          "cutoutImage",
          new File([bgBlob], "announcement_bg_4k.png", { type: "image/png" })
        );
      }
      formData.append("drinkName", announcementTitleForFiles);
      formData.append("dateStr", todayStr);
      formData.append("version", String(version));

      const res = await fetch("/api/export/download-zip", {
        method: "POST",
        body: formData,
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
      setStudioError(
        err instanceof Error ? err.message : "Failed to package .ZIP."
      );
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
              MODE B · 手搖節慶插畫海報工作室
            </Badge>
            <Badge
              variant="outline"
              className="gap-1 border-[#4E8D7C]/40 text-xs text-[#4E8D7C] dark:text-emerald-300"
            >
              <ShieldCheck className="size-3.5" />
              Zero-Distortion GOTCHA Logo + Bold Ribbon Poster
            </Badge>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">
            GOTCHA Illustrated Boba &amp; Holiday Announcement Studio
          </h2>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Create vibrant, warm, hand-drawn{" "}
            <strong className="text-foreground">
              Boba &amp; Holiday Cartoon Illustration Posters
            </strong>{" "}
            with smiling boba cups, cute mascots, bold festive display lettering,
            and folded ribbon banners—while Sharp composites your exact uploaded
            transparent GOTCHA PNG logo with 0% distortion.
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
                    {swatch.nameZhTW}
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
          <AlertTitle>Announcement Studio Error</AlertTitle>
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
                1. GOTCHA Official Brand Logo Vault (VPS 永久品牌 Logo 庫)
              </CardTitle>
              <CardDescription>
                AI never draws any logo or &ldquo;嗑茶&rdquo; seal—Sharp
                composites your exact transparent PNG logo from{" "}
                <code className="font-mono text-xs">data/brand-logos/</code>{" "}
                into the clean top header sky with 100% accuracy.
              </CardDescription>
            </div>
            <Badge variant="secondary" className="font-mono text-xs">
              {uploadedLogoCount} / 4 Slots Stored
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
                          {card.titleZh}
                        </p>
                        <p className="truncate text-[10px] text-muted-foreground">
                          {card.usage}
                        </p>
                      </div>
                      {info && (
                        <Badge className="shrink-0 bg-[#4E8D7C] text-[10px] text-white hover:bg-[#4E8D7C]">
                          Saved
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
                          No PNG uploaded yet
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
                        {info ? "Replace PNG" : "Upload PNG"}
                      </span>
                    </label>
                    {info && (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-8 shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={() => void handleDeleteBrandLogo(card.slot)}
                        title="Remove logo"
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
                2. Holiday &amp; Boba Illustration Theme + Poster Copy (節日插畫主題與海報文案)
              </CardTitle>
              <CardDescription>
                Pick a hand-drawn boba &amp; holiday illustration style, customize
                mascots or holiday props, and set your bold festive headline &amp;
                ribbon callout banner.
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
                  Polishing Festive Copy…
                </>
              ) : (
                <>
                  <Sparkles className="size-3.5" />
                  AI Polish Announcement Copy (AI 潤飾節日海報文案)
                </>
              )}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* 5 Holiday & Boba Illustration Theme Cards */}
          <div className="space-y-2">
            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Holiday &amp; Boba Illustration Theme (節日與手搖插畫主題)
            </Label>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              {ILLUSTRATION_THEMES.map((themeCard) => {
                const isSelected = state.illustrationTheme === themeCard.id;
                const ThemeIcon =
                  themeCard.icon === "christmas"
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
                    <div className="flex items-center justify-between">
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
                      {isSelected && (
                        <Badge className="bg-[#4E8D7C] text-[10px] text-white hover:bg-[#4E8D7C]">
                          Active
                        </Badge>
                      )}
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold leading-snug text-foreground">
                        {themeCard.labelZh}
                      </p>
                      <p className="text-[10px] font-medium text-muted-foreground">
                        {themeCard.labelEn}
                      </p>
                      <p className="pt-1 text-[10px] leading-relaxed text-muted-foreground">
                        {themeCard.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Scene / Mascot Character Prompt Input */}
          <div className="space-y-2.5 rounded-xl border border-[#4E8D7C]/35 bg-[#4E8D7C]/[0.05] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="ann-custom-scene" className="text-xs font-semibold">
                Custom Illustrated Scene &amp; Mascot Characters (自訂插畫場景與節日角色 · 繁體中文或英文)
              </Label>
              {state.illustrationTheme === "lunar-custom" &&
                state.customScenePrompt.trim() && (
                  <Badge className="bg-[#4E8D7C] text-[10px] text-white hover:bg-[#4E8D7C]">
                    Custom Prompt Active · 自訂場景最優先
                  </Badge>
                )}
            </div>
            <Textarea
              id="ann-custom-scene"
              rows={3}
              value={state.customScenePrompt}
              onChange={(e) => handleCustomSceneChange(e.target.value)}
              placeholder="例如：慈祥的歡樂的聖誕老人騎乘著馴鹿雪橇，並且有卡通珍珠角色珍珠奶茶、雪花及覆蓋白雪的松樹，公告12/24-12/26店休"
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
                    AI 正在拆解標題與公告文案…
                  </>
                ) : (
                  <>
                    <Sparkles className="size-3.5" />
                    AI Auto-Fill Headlines &amp; Details from Above (從上方描述自動填入標題與公告)
                  </>
                )}
              </Button>
              <p className="text-[11px] text-muted-foreground">
                Editing above automatically switches to{" "}
                <strong className="text-foreground">Custom Holiday</strong> so
                your custom scene takes 100% visual priority in a lush 3D
                Pixar/Disney storybook composition.
              </p>
            </div>
          </div>

          {/* Festive Headline + Ribbon Notice + Hours/Details */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label
                  htmlFor="ann-festive-headline"
                  className="text-xs font-semibold"
                >
                  Festive Display Headline (大型節慶主題標題)
                </Label>
                <Input
                  id="ann-festive-headline"
                  value={state.festiveHeadlineInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateState((prev) => ({
                      ...prev,
                      festiveHeadlineInput: val,
                      titleInput: val,
                      polishedCopy: prev.polishedCopy
                        ? {
                            ...prev.polishedCopy,
                            festiveHeadlineZhTW: val,
                            festiveHeadlineEn: val,
                            titleZhTW: val,
                            titleEn: val,
                          }
                        : null,
                    }));
                  }}
                  placeholder="例如：Happy Thanksgiving! / Merry Christmas! / 新春快樂"
                  className="font-semibold"
                />
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="ann-ribbon-notice"
                  className="text-xs font-semibold"
                >
                  Core Ribbon Banner Callout (緞帶橫幅醒目公告)
                </Label>
                <Input
                  id="ann-ribbon-notice"
                  value={state.ribbonNoticeInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateState((prev) => ({
                      ...prev,
                      ribbonNoticeInput: val,
                      polishedCopy: prev.polishedCopy
                        ? {
                            ...prev.polishedCopy,
                            ribbonNoticeZhTW: val,
                            ribbonNoticeEn: val,
                          }
                        : null,
                    }));
                  }}
                  placeholder="例如：WE WILL BE CLOSED · 今日公休 / BUY 1 GET 1 FREE"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ann-footer" className="text-xs font-semibold">
                  Footer / Store Sign-Off Pill (頁尾暖心署名)
                </Label>
                <Input
                  id="ann-footer"
                  value={state.footerInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateState((prev) => ({
                      ...prev,
                      footerInput: val,
                      polishedCopy: prev.polishedCopy
                        ? {
                            ...prev.polishedCopy,
                            footerZhTW: val,
                            footerEn: val,
                          }
                        : null,
                    }));
                  }}
                  placeholder="GOTCHA 嗑茶 · Thank You For Your Support"
                />
              </div>
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="ann-details" className="text-xs font-semibold">
                  Store Hours / Event Details (營業時間或活動細節，顯示於高對比柔霧圓角卡)
                </Label>
                <Textarea
                  id="ann-details"
                  rows={5}
                  value={state.detailsInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateState((prev) => ({
                      ...prev,
                      detailsInput: val,
                      polishedCopy: prev.polishedCopy
                        ? {
                            ...prev.polishedCopy,
                            bodyZhTW: val,
                            bodyEn: val,
                          }
                        : null,
                    }));
                  }}
                  placeholder="輸入公休日期、恢復營業時間或限定優惠內容（支援換行）..."
                />
              </div>
            </div>
          </div>

          {/* Polished Bilingual Copy Inspector */}
          {state.polishedCopy && (
            <div className="space-y-3 rounded-xl border border-[#4E8D7C]/30 bg-[#4E8D7C]/[0.04] p-4">
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-2">
                  <Badge variant="outline" className="text-[11px]">
                    繁體中文海報文案 (可微調)
                  </Badge>
                  <Input
                    value={
                      state.polishedCopy.festiveHeadlineZhTW ||
                      state.polishedCopy.titleZhTW
                    }
                    onChange={(e) =>
                      updateState({
                        polishedCopy: state.polishedCopy
                          ? {
                              ...state.polishedCopy,
                              festiveHeadlineZhTW: e.target.value,
                              titleZhTW: e.target.value,
                            }
                          : null,
                      })
                    }
                    placeholder="中文節日主標題"
                    className="bg-background text-sm font-semibold"
                  />
                  <Input
                    value={state.polishedCopy.ribbonNoticeZhTW || ""}
                    onChange={(e) =>
                      updateState({
                        polishedCopy: state.polishedCopy
                          ? {
                              ...state.polishedCopy,
                              ribbonNoticeZhTW: e.target.value,
                            }
                          : null,
                      })
                    }
                    placeholder="中文緞帶橫幅標語"
                    className="bg-background text-xs font-medium"
                  />
                  <Textarea
                    rows={3}
                    value={state.polishedCopy.bodyZhTW}
                    onChange={(e) =>
                      updateState({
                        polishedCopy: state.polishedCopy
                          ? { ...state.polishedCopy, bodyZhTW: e.target.value }
                          : null,
                      })
                    }
                    className="bg-background text-xs"
                  />
                </div>
                <div className="space-y-2">
                  <Badge variant="outline" className="text-[11px]">
                    English Poster Copy (Editable)
                  </Badge>
                  <Input
                    value={
                      state.polishedCopy.festiveHeadlineEn ||
                      state.polishedCopy.titleEn
                    }
                    onChange={(e) =>
                      updateState({
                        polishedCopy: state.polishedCopy
                          ? {
                              ...state.polishedCopy,
                              festiveHeadlineEn: e.target.value,
                              titleEn: e.target.value,
                            }
                          : null,
                      })
                    }
                    placeholder="English Festive Headline"
                    className="bg-background text-sm font-semibold"
                  />
                  <Input
                    value={state.polishedCopy.ribbonNoticeEn || ""}
                    onChange={(e) =>
                      updateState({
                        polishedCopy: state.polishedCopy
                          ? {
                              ...state.polishedCopy,
                              ribbonNoticeEn: e.target.value,
                            }
                          : null,
                      })
                    }
                    placeholder="English Ribbon Banner (e.g., WE WILL BE CLOSED)"
                    className="bg-background text-xs font-medium"
                  />
                  <Textarea
                    rows={3}
                    value={state.polishedCopy.bodyEn}
                    onChange={(e) =>
                      updateState({
                        polishedCopy: state.polishedCopy
                          ? { ...state.polishedCopy, bodyEn: e.target.value }
                          : null,
                      })
                    }
                    className="bg-background text-xs"
                  />
                </div>
              </div>

              <BilingualPromptPanel
                title="AI Illustrated Boba & Holiday Scene Prompt (Zero Logo / Zero Text)"
                subtitle="English prompt drives the 3-variant full-bleed hand-drawn storybook illustration generator."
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

      {/* Step 3: 3-Variant Vibrant 4K Illustrated Background Generator */}
      <Card className="border-border/80 bg-card/95 shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Palette className="size-4 text-[#4E8D7C]" />
                3. Vibrant 3D-Storybook 4K Posters (3 Distinct Variations · Zero AI Text/Logo)
              </CardTitle>
              <CardDescription>
                Generates 3 lush, multi-depth Pixar/Disney-inspired storybook
                commercial poster scenes (Warm Golden Daylight, GOTCHA #4E8D7C
                Starry Fairy-Light Night, and Lively Festive Party Close-Up)
                ready for crisp GOTCHA logo &amp; ribbon compositing.
              </CardDescription>
            </div>
            <Button
              type="button"
              size="lg"
              disabled={isGeneratingBg || isRevisingBg}
              onClick={() => void handleGenerateBackgrounds("initial")}
              className="gap-2 bg-[#4E8D7C] text-white hover:bg-[#3f7566]"
            >
              {isGeneratingBg ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Illustrating 3 × 4K Posters…
                </>
              ) : (
                <>
                  <Wand2 className="size-4" />
                  {state.bgVariants.length > 0
                    ? "Regenerate 3 × 4K Illustrations"
                    : "Generate 3 × 4K Illustrated Posters"}
                </>
              )}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {state.bgVariants.length > 0 ? (
            <>
              <div className="grid gap-4 md:grid-cols-3">
                {state.bgVariants.map((variant) => {
                  const isSelected = selectedBg?.id === variant.id;
                  const url = blobUrls[variant.imageBlobKey];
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
                            Loading 4K illustration…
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
                            ? "Teal Night · White Logo"
                            : "Storybook Light · Green Logo"}
                        </Badge>
                        {isSelected && (
                          <Badge className="absolute top-2.5 right-2.5 gap-1 bg-emerald-600 text-[10px] text-white">
                            <Check className="size-3" />
                            Selected
                          </Badge>
                        )}
                      </div>
                      <div className="space-y-0.5 p-3">
                        <p className="text-xs font-semibold">
                          {variant.styleLabelZhTW}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {variant.styleLabel}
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
                    Request Illustration Revisions (微調插畫角色或氛圍 · 繁體中文或英文)
                  </Label>
                  <Input
                    id="bg-revision"
                    value={state.revisionInput}
                    onChange={(e) =>
                      updateState({ revisionInput: e.target.value })
                    }
                    disabled={isRevisingBg}
                    placeholder="例如：增加更多飄雪與溫暖燈串、讓左下角的微笑珍奶杯更可愛一點..."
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
                  Revise Illustrations
                </Button>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/80 py-10 text-center">
              <ImagePlus className="size-7 text-[#4E8D7C]" />
              <p className="text-sm font-medium">
                Click &ldquo;Generate 3 × 4K Illustrated Posters&rdquo; to
                create lively hand-drawn boba &amp; holiday scenes
              </p>
              <p className="text-xs text-muted-foreground">
                AI paints full-bleed characters &amp; mascots along the edges
                and bottom while keeping top header &amp; banner clean.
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
                  4. Lossless 4K Sharp Logo + Ribbon Poster Compositor (無損合成海報主圖)
                </CardTitle>
                <CardDescription>
                  Combines your exact transparent GOTCHA PNG logo, expressive
                  festive display headline, 3D folded ribbon banner, and
                  high-contrast hours badge at 3840×3840.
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
                    Download 4K PNG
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
                  Apply &amp; Re-Composite 4K Master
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
                  Ribbon Banner Accent Color (緞帶橫幅配色)
                </Label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "auto-festive", label: "Auto 節慶配色" },
                      { id: "gotcha-teal", label: "#4E8D7C 茶青" },
                      { id: "warm-crimson", label: "喜慶暖紅" },
                    ] as Array<{ id: AnnouncementRibbonAccent; label: string }>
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
                      {opt.label}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Logo Variant */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  GOTCHA Logo Variant (Logo 色彩版本)
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      {
                        id: "primary",
                        label: "Primary Green/Charcoal (綠灰主色)",
                      },
                      { id: "white", label: "White Knockout (純白反白)" },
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
                      {opt.label}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Logo Layout */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  Logo Layout (Logo 排列版型)
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: "vertical", label: "Vertical Stacked (直式堆疊)" },
                      { id: "horizontal", label: "Horizontal Banner (橫式橫幅)" },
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
                      {opt.label}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Logo Position */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  Logo Position (Logo 擺放位置)
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: "top-center", label: "Top Center (上方置中)" },
                      { id: "bottom-center", label: "Bottom Center (下方置中)" },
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
                      {opt.label}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Display Language */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  Poster Typography Language (海報文字語言)
                </Label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "zh-TW", label: "繁體中文" },
                      { id: "en", label: "English" },
                      { id: "bilingual", label: "中英雙語" },
                    ] as Array<{
                      id: AnnouncementDisplayLanguage;
                      label: string;
                    }>
                  ).map((opt) => (
                    <Button
                      key={opt.id}
                      type="button"
                      size="sm"
                      variant={
                        state.displayLanguage === opt.id ? "default" : "outline"
                      }
                      disabled={isCompositing}
                      onClick={() => {
                        updateState({ displayLanguage: opt.id });
                        void runSharpComposite(selectedBg, {
                          displayLanguage: opt.id,
                        });
                      }}
                      className={cn(
                        "text-xs",
                        state.displayLanguage === opt.id &&
                          "bg-[#4E8D7C] text-white hover:bg-[#3f7566]"
                      )}
                    >
                      {opt.label}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Text Color Override */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  Typography Theme (字體明暗模式)
                </Label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "auto", label: "Auto 自動" },
                      { id: "charcoal", label: "淺底深字" },
                      { id: "white", label: "深底白字" },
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
                      {opt.label}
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
                    Translucent Details Badge (柔霧資訊底卡)
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Keeps hours &amp; promo text super crisp over illustrations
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
                      Losslessly Compositing 3840×3840 Illustrated Poster…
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
                    Click &ldquo;Apply &amp; Re-Composite 4K Master&rdquo; to
                    preview
                  </div>
                )}
                <Badge className="absolute bottom-3 left-3 bg-black/75 font-mono text-[10px] text-white backdrop-blur-xs">
                  3840×3840 · Bold Poster Type + 3D Ribbon + Exact GOTCHA Logo
                </Badge>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 5: 11-Format Export, Versioned Google Drive Subfolder & VPS Archive */}
      {state.compositedMasterBlobKey && (
        <Card className="border-emerald-500/35 bg-card/95 shadow-xs">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <CloudUpload className="size-4 text-emerald-600" />
                  5. Export All 11 Formats → Versioned Google Drive Subfolder &amp; .ZIP
                </CardTitle>
                <CardDescription>
                  Auto-creates subfolder{" "}
                  <code className="font-mono text-xs text-foreground">
                    {todayStr} - {announcementTitleForFiles} - V[N]
                  </code>{" "}
                  inside Google Drive and uploads all 11 standard platform sizes
                  cleanly inside it.
                </CardDescription>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSavingVps}
                  onClick={() => void handleSaveToVpsProjects()}
                  className="gap-1.5"
                >
                  {isSavingVps ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Save className="size-4" />
                  )}
                  Save to VPS Projects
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
                  Download All 11 (.ZIP)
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
                      Uploading ({exportPercent}%)…
                    </>
                  ) : (
                    <>
                      <CloudUpload className="size-4" />
                      Upload All 11 to Drive Subfolder
                    </>
                  )}
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[260px] flex-1 space-y-1">
                <Label htmlFor="ann-folder-id" className="text-xs font-medium">
                  Parent Google Drive Folder ID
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
                    ? "Uploading 11 Announcement Formats into New Subfolder…"
                    : `Google Drive Delivery Complete — ${doneCount} / ${ANNOUNCEMENT_DELIVERABLES.length} Files Uploaded`}
                </AlertTitle>
                <AlertDescription className="mt-1.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-emerald-900 dark:text-emerald-100">
                    <span className="font-medium">Created Subfolder:</span>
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
                      Open Google Drive Folder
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
                    11-Format Smart Crop &amp; Drive Subfolder Upload Progress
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
                const label = spec.kind === "cutout" ? "4K背景底圖" : spec.key;
                return (
                  <div
                    key={spec.key}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-background/70 px-3 py-2 text-xs"
                  >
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
                          Error
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px]">
                          Ready
                        </Badge>
                      )}
                    </div>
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
