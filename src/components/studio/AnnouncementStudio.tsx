"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Archive,
  Check,
  CheckCircle2,
  CloudUpload,
  Download,
  ExternalLink,
  FolderOpen,
  ImagePlus,
  Layers,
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
  type AnnouncementCategory,
  type AnnouncementCopyDraft,
  type AnnouncementDisplayLanguage,
  type AnnouncementTone,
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

const CATEGORIES: Array<{
  id: AnnouncementCategory;
  labelZh: string;
  labelEn: string;
  kicker: string;
  sampleTitle: string;
  sampleDetails: string;
  sampleFooter: string;
}> = [
  {
    id: "holiday-hours",
    labelZh: "節日公休 / 營業時間異動",
    labelEn: "Holiday Hours",
    kicker: "HOLIDAY HOURS",
    sampleTitle: "春節營業時間公告",
    sampleDetails:
      "除夕 1/28（二）11:00 - 17:00\n初一至初二 1/29 - 1/30 全店公休\n初三 1/31（五）起恢復正常營業 11:00 - 21:00",
    sampleFooter: "GOTCHA 嗑茶 · 敬祝新春愉快",
  },
  {
    id: "grand-opening",
    labelZh: "新店開幕慶",
    labelEn: "Grand Opening",
    kicker: "GRAND OPENING",
    sampleTitle: "全新門市盛大開幕",
    sampleDetails:
      "12/20 - 12/22 連續三天\n全系列手作茶飲 買一送一\n現場打卡再贈品牌限定環保提袋",
    sampleFooter: "GOTCHA 嗑茶 · 期待與您相見",
  },
  {
    id: "store-notice",
    labelZh: "門市營運公告",
    labelEn: "Store Notice",
    kicker: "STORE NOTICE",
    sampleTitle: "設備保養暫停營業通知",
    sampleDetails:
      "為提供更優質的茶飲品質\n本門市將於 12/24（四）14:00 - 17:00 進行例行保養\n造成不便，敬請見諒",
    sampleFooter: "GOTCHA 嗑茶 · 感謝您的體諒與支持",
  },
  {
    id: "seasonal-promo",
    labelZh: "季節限定活動",
    labelEn: "Seasonal Promo",
    kicker: "SEASONAL SPECIAL",
    sampleTitle: "冬季限定新品上市",
    sampleDetails:
      "暖心焙茶系列 12/18 溫潤登場\n任選兩杯季節限定飲品享 88 折優惠\n每日限量供應，售完為止",
    sampleFooter: "GOTCHA 嗑茶 · 冬日暖心手作",
  },
  {
    id: "custom",
    labelZh: "自訂公告",
    labelEn: "Custom",
    kicker: "OFFICIAL NOTICE",
    sampleTitle: "",
    sampleDetails: "",
    sampleFooter: "GOTCHA 嗑茶",
  },
];

const TONES: Array<{
  id: AnnouncementTone;
  labelZh: string;
  labelEn: string;
}> = [
  { id: "warm-minimal", labelZh: "溫潤極簡茶室", labelEn: "Warm Minimal" },
  { id: "teal-signature", labelZh: "品牌茶青旗艦", labelEn: "Teal Signature" },
  { id: "festive-editorial", labelZh: "節慶質感海報", labelEn: "Festive Editorial" },
  { id: "modern-clean", labelZh: "現代商務俐落", labelEn: "Modern Clean" },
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
    usage: "淺色底圖首選 (Light Backgrounds)",
    darkBg: false,
  },
  {
    slot: "primary-horizontal",
    titleZh: "主色綠灰 Logo · 橫式橫幅",
    titleEn: "Primary Green/Charcoal · Horizontal",
    usage: "淺色橫幅 / 頂部標題 (Light Banners)",
    darkBg: false,
  },
  {
    slot: "white-vertical",
    titleZh: "純白反白 Logo · 直式堆疊",
    titleEn: "White Knockout · Vertical",
    usage: "#4E8D7C 深色/茶青底圖 (Dark/Teal)",
    darkBg: true,
  },
  {
    slot: "white-horizontal",
    titleZh: "純白反白 Logo · 橫式橫幅",
    titleEn: "White Knockout · Horizontal",
    usage: "#4E8D7C 深色橫幅 (Dark/Teal Banners)",
    darkBg: true,
  },
];

function createInitialAnnouncementState(): AnnouncementWorkspaceState {
  return {
    category: "holiday-hours",
    tone: "warm-minimal",
    titleInput: "春節營業時間公告",
    detailsInput:
      "除夕 1/28（二）11:00 - 17:00\n初一至初二 1/29 - 1/30 全店公休\n初三 1/31（五）起恢復正常營業 11:00 - 21:00",
    footerInput: "GOTCHA 嗑茶 · 敬祝新春愉快",
    atmosphereInput: "",
    selectedPaletteHex: GOTCHA_BRAND_PALETTE.primaryTeal.hex,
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
          typeof patch === "function"
            ? patch(prev)
            : { ...prev, ...patch };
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
            setState({ ...createInitialAnnouncementState(), ...saved });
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
      state.polishedCopy?.titleZhTW ||
      state.titleInput ||
      state.polishedCopy?.titleEn ||
      "GOTCHA營業公告";
    return sanitizeDrinkNameClient(raw);
  }, [state.polishedCopy?.titleEn, state.polishedCopy?.titleZhTW, state.titleInput]);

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
          category: state.category,
          tone: state.tone,
          titleInput: state.titleInput,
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
            "Selected 4K background plate was not found in IndexedDB."
          );
        }

        const catMeta =
          CATEGORIES.find((c) => c.id === state.category) ?? CATEGORIES[0];
        const effLogoVariant = overrides?.logoVariant ?? state.logoVariant;
        const effLogoLayout = overrides?.logoLayout ?? state.logoLayout;
        const effLogoPosition = overrides?.logoPosition ?? state.logoPosition;
        const effLang = overrides?.displayLanguage ?? state.displayLanguage;
        const effTextColor = overrides?.textColorMode ?? state.textColorMode;
        const effShowPanel = overrides?.showTextPanel ?? state.showTextPanel;

        const formData = new FormData();
        formData.append(
          "backgroundImage",
          new File([bgBlob], "announcement_bg_4k.png", {
            type: bgBlob.type || "image/png",
          })
        );
        formData.append("logoVariant", effLogoVariant);
        formData.append("logoLayout", effLogoLayout);
        formData.append("logoPosition", effLogoPosition);
        formData.append("surfaceTone", bgVariant.surfaceTone);
        formData.append("textColorMode", effTextColor);
        formData.append("displayLanguage", effLang);
        formData.append("showTextPanel", effShowPanel ? "true" : "false");
        formData.append("kickerText", catMeta.kicker);
        formData.append(
          "titleZhTW",
          state.polishedCopy?.titleZhTW || state.titleInput
        );
        formData.append(
          "titleEn",
          state.polishedCopy?.titleEn || state.titleInput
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
      state.category,
      state.detailsInput,
      state.displayLanguage,
      state.footerInput,
      state.logoLayout,
      state.logoPosition,
      state.logoVariant,
      state.polishedCopy,
      state.showTextPanel,
      state.textColorMode,
      state.titleInput,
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
          : "Failed to generate 4K announcement backgrounds."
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
        ingredients: `${state.category} · GOTCHA Brand Announcement`,
        activeStep: 7,
        atmosphereInput: state.atmosphereInput,
        atmospherePrompt: state.polishedCopy?.bilingualBgPrompt ?? null,
        marketingCopy: state.polishedCopy
          ? {
              zhTW: `${state.polishedCopy.titleZhTW}\n${state.polishedCopy.bodyZhTW}`,
              en: `${state.polishedCopy.titleEn}\n${state.polishedCopy.bodyEn}`,
            }
          : null,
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
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-[#4E8D7C]/35 bg-gradient-to-br from-[#4E8D7C]/12 via-card to-card p-5 shadow-xs">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="bg-[#4E8D7C] text-white hover:bg-[#4E8D7C]">
              MODE B · 營業公告美編工作室
            </Badge>
            <Badge
              variant="outline"
              className="gap-1 border-[#4E8D7C]/40 text-xs text-[#4E8D7C] dark:text-emerald-300"
            >
              <ShieldCheck className="size-3.5" />
              Zero-Distortion GOTCHA Logo Compositing
            </Badge>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">
            GOTCHA Business Announcement Studio (營業公告 AI 美編生成器)
          </h2>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Generate brand-locked 4K announcement backgrounds harmonized with
            GOTCHA&apos;s official{" "}
            <code className="font-mono text-xs text-[#4E8D7C] dark:text-emerald-300">
              #4E8D7C
            </code>{" "}
            &amp;{" "}
            <code className="font-mono text-xs">#595757</code> palette, then
            losslessly composite your exact uploaded transparent PNG logo &amp;
            crisp bilingual typography via Sharp—zero AI logo warping—and export
            all 11 sizes into a versioned Google Drive subfolder.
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
                Upload transparent PNG logos once to{" "}
                <code className="font-mono text-xs">data/brand-logos/</code>.
                AI never redraws the GOTCHA logo or &ldquo;嗑茶&rdquo; seal—Sharp
                composites your exact PNG losslessly with strict aspect ratio.
              </CardDescription>
            </div>
            <Badge
              variant="secondary"
              className="font-mono text-xs"
            >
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

      {/* Step 2: Announcement Input & AI Polish */}
      <Card className="border-border/80 bg-card/95 shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Megaphone className="size-4 text-[#4E8D7C]" />
                2. Announcement Content &amp; AI Copy Polish (公告文案與風格設定)
              </CardTitle>
              <CardDescription>
                Enter your store notice in Traditional Chinese or English, pick
                the tone, and optionally click AI Polish for bilingual copy &amp;
                brand-locked background direction.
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
                  Polishing Copy…
                </>
              ) : (
                <>
                  <Sparkles className="size-3.5" />
                  AI Polish Announcement Copy (AI 潤飾公告文案)
                </>
              )}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Category Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {CATEGORIES.map((cat) => {
              const active = state.category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() =>
                    updateState({
                      category: cat.id,
                      ...(cat.sampleTitle
                        ? {
                            titleInput: cat.sampleTitle,
                            detailsInput: cat.sampleDetails,
                            footerInput: cat.sampleFooter,
                          }
                        : {}),
                    })
                  }
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium transition-all cursor-pointer",
                    active
                      ? "border-[#4E8D7C] bg-[#4E8D7C] text-white"
                      : "border-border/80 bg-background/80 text-muted-foreground hover:border-[#4E8D7C]/50 hover:text-foreground"
                  )}
                >
                  {cat.labelZh} · {cat.labelEn}
                </button>
              );
            })}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="ann-title" className="text-xs font-semibold">
                  Announcement Title (公告主標題)
                </Label>
                <Input
                  id="ann-title"
                  value={state.titleInput}
                  onChange={(e) => updateState({ titleInput: e.target.value })}
                  placeholder="例如：春節營業時間公告 / Holiday Hours Notice"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ann-details" className="text-xs font-semibold">
                  Announcement Details / Dates / Hours (公告內文細節)
                </Label>
                <Textarea
                  id="ann-details"
                  rows={4}
                  value={state.detailsInput}
                  onChange={(e) => updateState({ detailsInput: e.target.value })}
                  placeholder="輸入日期、時間、優惠或注意事項（支援換行）..."
                />
              </div>
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="ann-footer" className="text-xs font-semibold">
                  Footer / Store Sign-Off (頁尾署名或門市資訊)
                </Label>
                <Input
                  id="ann-footer"
                  value={state.footerInput}
                  onChange={(e) => updateState({ footerInput: e.target.value })}
                  placeholder="GOTCHA 嗑茶 · 感謝您的支持"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  Visual Tone &amp; Atmosphere (品牌視覺氛圍)
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  {TONES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => updateState({ tone: t.id })}
                      className={cn(
                        "rounded-lg border px-3 py-2 text-left text-xs transition-all cursor-pointer",
                        state.tone === t.id
                          ? "border-[#4E8D7C] bg-[#4E8D7C]/12 font-semibold text-foreground"
                          : "border-border/80 bg-background/70 text-muted-foreground hover:border-[#4E8D7C]/40"
                      )}
                    >
                      <p>{t.labelZh}</p>
                      <p className="text-[10px] opacity-80">{t.labelEn}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ann-atmo" className="text-xs font-semibold">
                  Optional Background Motif Idea (選填底圖裝飾想法)
                </Label>
                <Input
                  id="ann-atmo"
                  value={state.atmosphereInput}
                  onChange={(e) =>
                    updateState({ atmosphereInput: e.target.value })
                  }
                  placeholder="例如：細緻茶葉光影、宣紙紋理、低調茶青金線邊框..."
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
                    繁體中文公告文案 (可微調)
                  </Badge>
                  <Input
                    value={state.polishedCopy.titleZhTW}
                    onChange={(e) =>
                      updateState({
                        polishedCopy: state.polishedCopy
                          ? { ...state.polishedCopy, titleZhTW: e.target.value }
                          : null,
                      })
                    }
                    className="bg-background text-sm font-semibold"
                  />
                  <Input
                    value={state.polishedCopy.subtitleZhTW}
                    onChange={(e) =>
                      updateState({
                        polishedCopy: state.polishedCopy
                          ? {
                              ...state.polishedCopy,
                              subtitleZhTW: e.target.value,
                            }
                          : null,
                      })
                    }
                    placeholder="重點副標 / 日期"
                    className="bg-background text-xs"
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
                    English Commercial Copy (Editable)
                  </Badge>
                  <Input
                    value={state.polishedCopy.titleEn}
                    onChange={(e) =>
                      updateState({
                        polishedCopy: state.polishedCopy
                          ? { ...state.polishedCopy, titleEn: e.target.value }
                          : null,
                      })
                    }
                    className="bg-background text-sm font-semibold"
                  />
                  <Input
                    value={state.polishedCopy.subtitleEn}
                    onChange={(e) =>
                      updateState({
                        polishedCopy: state.polishedCopy
                          ? {
                              ...state.polishedCopy,
                              subtitleEn: e.target.value,
                            }
                          : null,
                      })
                    }
                    placeholder="Key date / highlight"
                    className="bg-background text-xs"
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
                title="AI Brand-Locked Background Art Direction (Zero Logo / Zero Text)"
                subtitle="English prompt is sent to Nano Banana to generate clean 4K frames with central 60% negative space."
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

      {/* Step 3: 3-Variant 4K Brand-Locked Background Generator */}
      <Card className="border-border/80 bg-card/95 shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Palette className="size-4 text-[#4E8D7C]" />
                3. AI 4K Safe-Margin Backgrounds (3 Variants · Zero AI Text/Logo)
              </CardTitle>
              <CardDescription>
                Generates 3 clean 3840×3840 GOTCHA brand backgrounds (Light
                Paper, Signature{" "}
                <code className="font-mono text-xs">#4E8D7C</code> Teal, Modern
                Stone) with open central negative space.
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
                  Generating 3 × 4K Brand Backgrounds…
                </>
              ) : (
                <>
                  <Wand2 className="size-4" />
                  {state.bgVariants.length > 0
                    ? "Regenerate 3 × 4K Backgrounds"
                    : "Generate 3 × 4K Brand Backgrounds"}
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
                            Loading 4K plate…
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
                            ? "Teal Dark · White Logo"
                            : "Light · Green Logo"}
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
                    Request Background Revisions (修改背景底圖 · 繁體中文或英文)
                  </Label>
                  <Input
                    id="bg-revision"
                    value={state.revisionInput}
                    onChange={(e) =>
                      updateState({ revisionInput: e.target.value })
                    }
                    disabled={isRevisingBg}
                    placeholder="例如：增加細緻金色春節光影、邊緣茶葉更柔和簡約..."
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
                  Revise Backgrounds
                </Button>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/80 py-10 text-center">
              <ImagePlus className="size-7 text-[#4E8D7C]" />
              <p className="text-sm font-medium">
                Click &ldquo;Generate 3 × 4K Brand Backgrounds&rdquo; to create
                your clean GOTCHA announcement frames
              </p>
              <p className="text-xs text-muted-foreground">
                AI generates only the decorative background &amp; framing—never
                the GOTCHA logo or text.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Step 4: Lossless Sharp Compositor Studio */}
      {selectedBg && (
        <Card className="border-[#4E8D7C]/40 bg-card/95 shadow-sm">
          <CardHeader className="border-b border-border/70 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Layers className="size-4 text-[#4E8D7C]" />
                  4. Lossless 4K Sharp Logo &amp; Typography Compositor (無損合成 4K 主圖)
                </CardTitle>
                <CardDescription>
                  Adjust logo color, layout, position, and typography language
                  instantly—Sharp composites your exact transparent GOTCHA PNG
                  logo with 0% distortion inside the 11-format Safe Zone.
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
                  Typography Language (海報文字語言)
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
                  Typography Color (字體品牌色)
                </Label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "auto", label: "Auto 自動" },
                      { id: "charcoal", label: "#595757 炭灰" },
                      { id: "white", label: "#FFFFFF 純白" },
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

              {/* Soft Safe-Zone Panel Toggle */}
              <div className="flex items-center justify-between rounded-xl border border-border/80 bg-muted/35 p-3">
                <div>
                  <Label
                    htmlFor="ann-text-panel"
                    className="text-xs font-semibold cursor-pointer"
                  >
                    Soft Frosted Safe-Zone Card (柔霧文字框)
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Enhances legibility across all 11 platform crops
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
                      Losslessly Compositing 3840×3840 Master via Sharp…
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
                  3840×3840 · Central 52% Safe-Zone Verified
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
                  (4K Clean Background, 4K Master, Clover POS, Letter Portrait/Landscape,
                  Website Desktop/Mobile, IG, Facebook, Uber Eats, DoorDash).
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
            {/* Parent Drive Folder ID Override */}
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

            {/* Created Subfolder Success Banner */}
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

            {/* Progress Bar */}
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

            {/* Compact 11-Format Matrix */}
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {ANNOUNCEMENT_DELIVERABLES.map((spec) => {
                const prog = state.exportProgress.find(
                  (p) => p.key === spec.key
                );
                const label =
                  spec.kind === "cutout" ? "4K背景底圖" : spec.key;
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
