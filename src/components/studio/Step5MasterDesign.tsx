"use client";

import { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  CloudUpload,
  Expand,
  Film,
  Grid2X2,
  Layers,
  Loader2,
  Lock,
  LockOpen,
  MessageSquarePlus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { base64ToBlob } from "@/lib/storage/workspace-db";
import { API_MODE_HEADER, getStoredApiMode } from "@/lib/ai/api-mode";
import { useUiLocale } from "@/lib/i18n/ui-locale";
import {
  KAWAII_HYBRID_PRESET,
  isKawaiiHybridStyleText,
} from "@/lib/ai/prompts";
import {
  PROMO_LANGUAGE_OPTIONS,
  getPromoLanguageTag,
  normalizePromoLanguage,
  resolveActiveMarketingCopy,
} from "@/lib/studio/language-utils";
import { cn } from "@/lib/utils";
import type { StudioController } from "@/hooks/useStudioState";
import type {
  BrandLogoCorner,
  GenerateMasterMode,
  GenerateMasterResponse,
  MasterVariant,
} from "@/types/studio";
import { BrandMotifsSelector } from "./BrandMotifsSelector";
import { parseApiError } from "./deliverables";

interface Step5MasterDesignProps {
  studio: StudioController;
}

const LOGO_CORNER_OPTIONS: Array<{
  id: BrandLogoCorner;
  labelEn: string;
  labelZh: string;
}> = [
  { id: "top-left", labelEn: "Top Left", labelZh: "左上角" },
  { id: "top-right", labelEn: "Top Right", labelZh: "右上角" },
  { id: "bottom-left", labelEn: "Bottom Left", labelZh: "左下角" },
  { id: "bottom-right", labelEn: "Bottom Right", labelZh: "右下角" },
];

const PHOTOGRAPHY_DIRECTIVES: Array<{ en: string; zh: string }> = [
  { en: "Suzanne Clements", zh: "Suzanne Clements 商業攝影" },
  { en: "Joe Pellegrini", zh: "Joe Pellegrini 飲品光影" },
  { en: "Trust Commercial", zh: "Trust 商業視覺風格" },
  { en: "WENYAstudio", zh: "WENYAstudio 質感構圖" },
  { en: "Backlit Rim Light", zh: "逆光透光輪廓光" },
  { en: "Macro Texture & Steam/Droplets", zh: "微距凝結水珠與蒸氣質感" },
  { en: "Natural Stone / Wood / Terrazzo", zh: "天然石材／原木／水磨石質感" },
  { en: "60% Safe Zone / 20% Bleed", zh: "中央 60% 安全區／20% 出血邊" },
];

function SafeZoneGuidesOverlay() {
  const { tx } = useUiLocale();
  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden select-none">
      {/* Outer 20% Bleed Shading (4 strips) */}
      <div className="absolute inset-x-0 top-0 h-[20%] bg-black/30" />
      <div className="absolute inset-x-0 bottom-0 h-[20%] bg-black/30" />
      <div className="absolute inset-y-[20%] left-0 w-[20%] bg-black/30" />
      <div className="absolute inset-y-[20%] right-0 w-[20%] bg-black/30" />

      {/* 16:9 Landscape Crop Guide (height = 56.25% => 21.875% top & bottom) */}
      <div className="absolute inset-x-0 top-[21.875%] bottom-[21.875%] border-y border-dashed border-sky-400/90">
        <span className="absolute top-1 left-1.5 rounded bg-sky-500/85 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-white">
          {tx("16:9 裁切線", "16:9 Crop")}
        </span>
      </div>

      {/* 9:16 Portrait Crop Guide (width = 56.25% => 21.875% left & right) */}
      <div className="absolute inset-y-0 right-[21.875%] left-[21.875%] border-x border-dashed border-violet-400/90">
        <span className="absolute top-1 right-1.5 rounded bg-violet-500/85 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-white">
          {tx("9:16 裁切線", "9:16 Crop")}
        </span>
      </div>

      {/* Central 60% Safe Zone Box */}
      <div className="absolute inset-[20%] border-2 border-dashed border-emerald-400 shadow-[0_0_0_1px_rgba(0,0,0,0.45)]">
        <span className="absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-emerald-600/95 px-2 py-0.5 font-mono text-[10px] font-semibold text-white shadow">
          {tx("中央 60% 安全區", "60% Safe Zone")}
        </span>
      </div>

      {/* 20% Bleed Label */}
      <span className="absolute right-2 bottom-1.5 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[9px] text-white/90">
        {tx("20% 延伸出血區", "20% Bleed Margin")}
      </span>
    </div>
  );
}

export function Step5MasterDesign({ studio }: Step5MasterDesignProps) {
  const { isZh, tx } = useUiLocale();
  const {
    state,
    activeItem,
    selectedVariant,
    blobUrls,
    updateState,
    storeBlob,
    removeBlob,
    getBlob,
    setActiveStep,
    syncProjectToVps,
  } = studio;

  const [generatingMode, setGeneratingMode] =
    useState<GenerateMasterMode | null>(null);
  const [isStampingLogo, setIsStampingLogo] = useState(false);
  const [logoStampError, setLogoStampError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showGuides, setShowGuides] = useState(false);
  const [showRevisionForm, setShowRevisionForm] = useState(false);
  const [atmosphereDraftOverride, setAtmosphereDraftOverride] = useState<
    string | null
  >(null);
  const [translatedRevisionEn, setTranslatedRevisionEn] = useState<
    string | null
  >(null);
  const [lightboxVariant, setLightboxVariant] = useState<MasterVariant | null>(
    null
  );

  const hasCutout = Boolean(
    activeItem && activeItem.cutoutStatus === "done" && activeItem.cutoutBlobKey
  );
  const sourceBlobKey = hasCutout
    ? activeItem?.cutoutBlobKey
    : activeItem?.rawBlobKey;

  const effectiveProductCategory =
    state.productCategory && state.productCategory !== "auto"
      ? state.productCategory
      : state.detectedProductCategory ?? "auto";

  const posterLanguage = normalizePromoLanguage(state.posterLanguage);
  const activeLanguageTag = getPromoLanguageTag(posterLanguage);
  const activeMarketingCopy = resolveActiveMarketingCopy(
    state.copyPrompt,
    posterLanguage
  );

  const atmosphereBoxValue =
    atmosphereDraftOverride ??
    state.atmospherePrompt?.en?.trim() ??
    state.atmosphereInput ??
    "";

  const applyBrandLogoStamp = async (opts: {
    enabled: boolean;
    corner?: BrandLogoCorner;
    logoVariant?: "primary" | "white";
    logoLayout?: "vertical" | "horizontal";
    targetVariant?: MasterVariant | null;
  }) => {
    const target = opts.targetVariant ?? selectedVariant;
    const corner = opts.corner ?? state.brandLogoCorner ?? "top-right";
    const logoVariant = opts.logoVariant ?? state.brandLogoVariant ?? "primary";
    const logoLayout = opts.logoLayout ?? state.brandLogoLayout ?? "vertical";

    updateState({
      stampBrandLogo: opts.enabled,
      brandLogoCorner: corner,
      brandLogoVariant: logoVariant,
      brandLogoLayout: logoLayout,
    });

    if (!target) return;
    setLogoStampError(null);

    const rawKey = target.rawImageBlobKey || target.imageBlobKey;

    if (!opts.enabled) {
      // Restore untouched 4K master immediately (zero cost)
      updateState({
        variants: state.variants.map((v) =>
          v.id === target.id
            ? {
                ...v,
                imageBlobKey: rawKey,
                rawImageBlobKey: rawKey,
                stampedLogoCorner: null,
              }
            : v
        ),
      });
      return;
    }

    setIsStampingLogo(true);
    try {
      const baseBlob = await getBlob(rawKey);
      if (!baseBlob) {
        throw new Error("Base 4K master graphic not found in IndexedDB.");
      }

      const formData = new FormData();
      formData.append(
        "image",
        new File([baseBlob], "master_4k.png", {
          type: baseBlob.type || "image/png",
        })
      );
      formData.append("corner", corner);
      formData.append("logoVariant", logoVariant);
      formData.append("logoLayout", logoLayout);

      const res = await fetch("/api/media/stamp-brand-logo", {
        method: "POST",
        body: formData,
        cache: "no-store",
      });

      if (!res.ok) {
        throw new Error(await parseApiError(res));
      }

      const data = (await res.json()) as {
        imageBase64: string;
        mimeType: string;
        corner: BrandLogoCorner;
      };

      const stampedBlob = base64ToBlob(data.imageBase64, data.mimeType);
      const stampedKey = `variant-stamped:${target.id}:${Date.now().toString(36)}`;
      await storeBlob(stampedKey, stampedBlob);

      updateState({
        variants: state.variants.map((v) =>
          v.id === target.id
            ? {
                ...v,
                rawImageBlobKey: rawKey,
                imageBlobKey: stampedKey,
                stampedLogoCorner: data.corner,
              }
            : v
        ),
      });
    } catch (err) {
      setLogoStampError(
        err instanceof Error
          ? err.message
          : "Failed to stamp GOTCHA brand logo."
      );
      updateState({ stampBrandLogo: false });
    } finally {
      setIsStampingLogo(false);
    }
  };

  const handleGenerate = async (
    requestedMode: GenerateMasterMode,
    customAtmosphereOverride?: string
  ) => {
    if (!sourceBlobKey) {
      setError(
        "Please upload a product photo in Step 1 before generating 4K Master Variants."
      );
      return;
    }

    // If user edited the top Atmosphere Direction card directly (Chinese or English)
    // and clicked either "Apply & Regenerate" or the main Generate button, treat that
    // edited scene as a clean-cutout Creative Director override so Chinese auto-translates
    // and all 3 variant titles/styles adapt dynamically!
    const customSceneText = (
      customAtmosphereOverride ??
      (requestedMode === "initial" && atmosphereDraftOverride !== null
        ? atmosphereDraftOverride
        : "")
    ).trim();

    const effectiveMode: GenerateMasterMode =
      requestedMode === "revise" || customSceneText.length > 0
        ? "revise"
        : "initial";

    const effectiveRevisionText =
      customSceneText || state.revisionInput.trim();

    if (effectiveMode === "revise" && !effectiveRevisionText) {
      setError(
        "Please enter your atmosphere or revision instructions to redesign the 3 variants."
      );
      return;
    }

    setGeneratingMode(effectiveMode);
    setError(null);
    setLogoStampError(null);

    try {
      const cutoutBlob = await getBlob(sourceBlobKey);
      if (!cutoutBlob) {
        throw new Error(
          "Product cutout blob was not found in IndexedDB. Please re-run Step 1."
        );
      }

      const formData = new FormData();
      formData.append(
        "cutoutImage",
        new File([cutoutBlob], "cutout.png", {
          type: cutoutBlob.type || "image/png",
        })
      );
      formData.append(
        "drinkName",
        state.drinkName.trim() || "Signature Craft Product"
      );
      formData.append("ingredients", state.ingredients.trim());
      formData.append("productCategory", effectiveProductCategory);
      // Only send Step 3 atmosphere prompt on untouched initial generation; during
      // revisions or top-card atmosphere edits, the new instruction 100% overrides old scenes.
      if (effectiveMode === "initial") {
        formData.append(
          "atmosphereEn",
          state.atmospherePrompt?.en?.trim() ||
            (effectiveProductCategory === "snack"
              ? "Warm sunlit artisan bakery & culinary editorial studio photography on natural limestone and timber with appetizing rim light."
              : "Editorial sunlit commercial beverage studio photography on natural stone tabletop with crisp backlit glow and refreshing condensation.")
        );
      }
      formData.append(
        "includeCopy",
        state.includeMarketingCopy ? "true" : "false"
      );
      formData.append("copyLanguage", posterLanguage);
      formData.append(
        "copyText",
        state.includeMarketingCopy ? activeMarketingCopy : ""
      );
      formData.append(
        "copyEn",
        state.includeMarketingCopy ? activeMarketingCopy : ""
      );
      formData.append(
        "brandMotifs",
        JSON.stringify(state.selectedBrandMotifs ?? [])
      );
      formData.append("mode", effectiveMode);

      if (effectiveMode === "revise") {
        // NEVER attach baseVariantImage — always start fresh from clean 4K cutout
        formData.append("revisionInstruction", effectiveRevisionText);
      }

      const apiMode = getStoredApiMode();
      formData.append("apiMode", apiMode);

      const res = await fetch("/api/ai/generate-master", {
        method: "POST",
        headers: { [API_MODE_HEADER]: apiMode },
        body: formData,
      });

      if (!res.ok) {
        throw new Error(await parseApiError(res));
      }

      const data = (await res.json()) as GenerateMasterResponse;
      if (!data.variants || data.variants.length === 0) {
        throw new Error("The AI engine returned no master graphic variants.");
      }

      const oldVariantKeys = state.variants.flatMap((v) =>
        [v.imageBlobKey, v.rawImageBlobKey].filter((k): k is string => Boolean(k))
      );
      const batchTs = Date.now().toString(36);
      const createdVariants: MasterVariant[] = [];

      for (const v of data.variants) {
        const id = `v${v.variantIndex}_${batchTs}`;
        const imageBlobKey = `variant:${id}`;
        const blob = base64ToBlob(v.imageBase64, v.mimeType || "image/png");
        await storeBlob(imageBlobKey, blob);

        createdVariants.push({
          id,
          variantIndex: v.variantIndex,
          styleLabel: v.styleLabel,
          styleLabelZhTW: v.styleLabelZhTW,
          imageBlobKey,
          rawImageBlobKey: imageBlobKey,
          stampedLogoCorner: null,
          promptEn: v.promptEn,
          revisionNote:
            effectiveMode === "revise"
              ? data.translatedRevisionEn || effectiveRevisionText
              : undefined,
          createdAt: new Date().toISOString(),
        });
      }

      const resolvedEnglishDirection = (
        data.translatedRevisionEn || effectiveRevisionText
      ).trim();

      if (data.translatedRevisionEn) {
        setTranslatedRevisionEn(data.translatedRevisionEn);
      }

      const hasNonAsciiInput = /[^\x00-\x7F]/.test(effectiveRevisionText);
      const atmosphereUpdate =
        effectiveMode === "revise" && resolvedEnglishDirection
          ? {
              atmosphereInput: effectiveRevisionText,
              atmospherePrompt: {
                en: resolvedEnglishDirection,
                zhTW: hasNonAsciiInput
                  ? effectiveRevisionText
                  : state.atmospherePrompt?.zhTW || resolvedEnglishDirection,
                reasoningEn: state.atmospherePrompt?.reasoningEn,
                reasoningZhTW: state.atmospherePrompt?.reasoningZhTW,
              },
            }
          : {};

      const nextPatch = {
        ...atmosphereUpdate,
        variants: createdVariants,
        selectedVariantId: createdVariants[0]?.id ?? null,
        masterLocked: false,
        stampBrandLogo: false,
      };
      updateState(nextPatch);
      setAtmosphereDraftOverride(null);

      // Clean up replaced variant blobs from IndexedDB
      for (const oldKey of new Set(oldVariantKeys)) {
        void removeBlob(oldKey);
      }

      // Automatically sync newly generated Step 5 Master Graphic variants to VPS archive
      void syncProjectToVps("step5_master", nextPatch);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to generate 4K Master Variants."
      );
    } finally {
      setGeneratingMode(null);
    }
  };

  const handleLockMaster = () => {
    if (!selectedVariant) return;
    setShowRevisionForm(false);
    updateState({ masterLocked: true });
    void syncProjectToVps("step5_master", {
      selectedVariantId: selectedVariant.id,
      masterLocked: true,
    });
  };

  const handleUnlockMaster = () => {
    updateState({ masterLocked: false });
  };

  const isGenerating = generatingMode !== null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs">
              STEP 05
            </Badge>
            <Badge className="bg-amber-500/15 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300">
              {tx("4K 3840×3840 · 中央 60% 安全區構圖", "4K 3840×3840 · 60% Safe Zone Composition")}
            </Badge>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">
            {tx("4K 商業母圖生成（3 款比較）與修改循環", "4K Master Variants (3× Gallery) & Revision Loop")}
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {tx(
              "一次生成 3 款不同風格的 4K 1:1 商業視覺母圖，嚴格鎖定中央 60% 安全區與四周 20% 延伸出血邊，讓後續 11 種社群、POS、列印與外送平台尺寸智慧裁切時絕不切到商品、Logo 或文字。",
              "Generate 3 distinct 4K 1:1 commercial visual variants with strict 60% Safe Zone framing and 20% extendable bleed margins so all 11 downstream formats smart-crop cleanly without clipping logos or text."
            )}
          </p>
        </div>

        <Button
          size="lg"
          disabled={isGenerating || !sourceBlobKey}
          onClick={() => void handleGenerate("initial")}
          className="gap-2 bg-amber-600 text-white hover:bg-amber-700"
        >
          {generatingMode === "initial" ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              {tx("正在生成 3 款 4K 母圖…", "Generating 3× 4K Variants…")}
            </>
          ) : (
            <>
              <Sparkles className="size-4" />
              {tx("生成 3 款 4K 母圖 (3840×3840)", "Generate 3 Master Variants (4K 3840×3840)")}
            </>
          )}
        </Button>
      </div>

      {/* Warning if Step 1 Cutout not yet run */}
      {!hasCutout && (
        <Alert className="border-amber-500/40 bg-amber-500/10">
          <AlertCircle className="size-4 text-amber-600 dark:text-amber-400" />
          <AlertTitle>
            {activeItem
              ? tx("建議先在步驟 1 完成 4K 去背", "4K Cutout Recommended Before Generating")
              : tx("尚未上傳商品照片", "No Product Photo Uploaded Yet")}
          </AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {activeItem
                ? tx(
                    "目前主商品尚未產出 4K 透明去背圖。您仍可直接從原圖生成，但先執行步驟 1 去背能獲得最乾淨的商業合成效果。",
                    "Your active product photo does not have a 4K transparent cutout yet. You can still generate from the raw photo, or run Step 1 background removal first for cleanest results."
                  )
                : tx(
                    "請先前往步驟 1 上傳商品照片並執行 4K 去背。",
                    "Upload a product photo and run 4K background removal in Step 1 first."
                  )}
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setActiveStep(1)}
            >
              {tx("前往步驟 1", "Go to Step 1")}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>{tx("4K 母圖生成失敗", "Master Generation Failed")}</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleGenerate("initial")}
              className="gap-1.5"
            >
              <RefreshCw className="size-3.5" />
              {tx("重試", "Retry")}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Active Prompt Payload & Poster Language Mode Selector */}
      <Card className="border-border/80 bg-card/90 shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <ShieldCheck className="size-4 text-emerald-500" />
              {tx("目前生圖指令與海報文案語言模式", "Active Prompt Payload & Poster Copy Language Mode")}
            </CardTitle>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge className="border border-amber-500/40 bg-amber-500/15 font-mono text-amber-700 hover:bg-amber-500/15 dark:text-amber-300">
                {tx("海報語言：", "Poster Copy: ")}
                {activeLanguageTag}
              </Badge>
              <Badge variant="outline" className="text-[11px]">
                {tx("英文美術指令 → Nano Banana", "English Art Direction → Nano Banana")}
              </Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Quick 4-Option Poster Copy Language Selector */}
          <div className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/[0.04] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-foreground">
                {tx(
                  "海報文案語言模式（切換即可分別生成英文／西文／雙語 4K 主圖）",
                  "Poster Copy Language Mode (Switch to generate EN / ES / Bilingual 4K Masters)"
                )}
              </span>
              <span className="font-mono text-[10px] text-muted-foreground">
                {tx("步驟 7 資料夾標籤：", "Step 7 Folder Tag: ")}
                {activeLanguageTag}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {PROMO_LANGUAGE_OPTIONS.map((opt) => {
                const isActive = posterLanguage === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isGenerating}
                    onClick={() => updateState({ posterLanguage: opt.id })}
                    className={cn(
                      "flex items-center justify-between gap-1 rounded-md border px-2.5 py-1.5 text-left text-xs font-medium transition-colors cursor-pointer",
                      isActive
                        ? "border-amber-600 bg-amber-600 text-white"
                        : "border-border/80 bg-background text-foreground hover:border-amber-500/50 hover:bg-amber-500/5"
                    )}
                  >
                    <span className="truncate">
                      {isZh ? opt.labelZh : opt.labelEn}
                    </span>
                    <span
                      className={cn(
                        "rounded px-1 py-0.5 font-mono text-[9px] font-semibold",
                        isActive
                          ? "bg-white/20 text-white"
                          : "bg-muted text-muted-foreground"
                      )}
                    >
                      {opt.exportTag}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-12">
            {/* Directly Editable Atmosphere Direction Card (Chinese or English) */}
            <div className="space-y-2 rounded-xl border border-amber-500/35 bg-muted/30 p-3.5 md:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label
                  htmlFor="step5-atmosphere-editable"
                  className="text-[11px] font-bold uppercase tracking-wider text-foreground"
                >
                  {tx(
                    "場景氛圍指令（可直接編輯 · 支援繁體中文或英文）",
                    "Atmosphere Direction (Editable · Chinese or English)"
                  )}
                </Label>
                <Badge
                  variant="outline"
                  className="border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-700 dark:text-emerald-300"
                >
                  {tx("自動翻譯 → 從 4K 去背圖全新重繪", "Auto-Translate → Clean 4K Cutout")}
                </Badge>
              </div>
              {/* 1-Click Universal Style Preset Chip */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {tx("一鍵套用風格：", "1-Click Style:")}
                </span>
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() =>
                    setAtmosphereDraftOverride(KAWAII_HYBRID_PRESET.promptEn)
                  }
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer",
                    isKawaiiHybridStyleText(atmosphereBoxValue)
                      ? "border-[#4E8D7C] bg-[#4E8D7C] text-white shadow-xs"
                      : "border-pink-400/50 bg-gradient-to-r from-pink-500/10 via-amber-500/10 to-emerald-500/10 text-foreground hover:border-[#4E8D7C]"
                  )}
                >
                  <Sparkles className="size-3" />
                  {isZh
                    ? KAWAII_HYBRID_PRESET.labelZh
                    : KAWAII_HYBRID_PRESET.labelEn}
                </button>
              </div>
              {/* Universal GOTCHA Brand Illustration Elements Multi-Select Bar */}
              <BrandMotifsSelector
                compact
                selected={state.selectedBrandMotifs ?? []}
                onChange={(next) => updateState({ selectedBrandMotifs: next })}
                disabled={isGenerating}
                accentTone="amber"
              />
              <Textarea
                id="step5-atmosphere-editable"
                rows={3}
                disabled={isGenerating}
                value={atmosphereBoxValue}
                onChange={(e) => setAtmosphereDraftOverride(e.target.value)}
                placeholder={tx(
                  "例如：不要容器、不要檯面，只保留金黃色雞蛋仔懸浮在空中，搭配明亮繽紛的日系卡通珍珠吉祥物世界與陽光粉彩光暈...",
                  "e.g., No container, no tabletop — float the golden snack dynamically in a bright Japanese pastel mascot world with glowing sunbeams..."
                )}
                className="bg-background font-mono text-xs leading-relaxed"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <p className="text-[11px] text-muted-foreground">
                  {tx("小提示：輸入 ", "Tip: Type ")}
                  <code className="font-mono text-[10px]">
                    {tx("不要容器、不要檯面", "no basket / no tabletop")}
                  </code>
                  {tx(
                    " 即可自動移除原有籃子／桌面，讓純粹食物主角懸浮呈現。",
                    " to strip trays/baskets & float the pure food item dynamically."
                  )}
                </p>
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    isGenerating ||
                    !sourceBlobKey ||
                    !atmosphereBoxValue.trim()
                  }
                  onClick={() =>
                    void handleGenerate("revise", atmosphereBoxValue.trim())
                  }
                  className="gap-1.5 bg-amber-600 text-white shadow-xs hover:bg-amber-700"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      {tx("正在重新生成 3 款…", "Regenerating 3 Variants…")}
                    </>
                  ) : (
                    <>
                      <RefreshCw className="size-3.5" />
                      {tx("套用新場景並重新生成 3 款", "Apply & Regenerate 3 Variants")}
                    </>
                  )}
                </Button>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/70 bg-muted/35 p-3.5 md:col-span-4">
              <div className="space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {tx("行銷文案", "Marketing Copy")} ({activeLanguageTag})
                </p>
                <p className="line-clamp-4 whitespace-pre-line font-mono text-xs leading-relaxed text-foreground/90">
                  {state.includeMarketingCopy
                    ? activeMarketingCopy ||
                      tx(
                        "（已開啟行銷文案 — 請於步驟 4 填寫或生成三語文案）",
                        "(Marketing copy enabled — generate EN/ES/zh-TW copy in Step 4)"
                      )
                    : tx(
                        "已關閉 — 純商業攝影構圖（畫面不疊加文字）",
                        "Disabled — Pure photographic composition (no text overlay)"
                      )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveStep(4)}
                className="mt-2 self-start text-[11px] font-medium text-amber-600 hover:underline dark:text-amber-400 cursor-pointer"
              >
                {tx("前往步驟 4 編輯文案 →", "Edit copy in Step 4 →")}
              </button>
            </div>
          </div>

          {/* Embedded Photography & Lighting Directives Pill Strip */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {tx(
                "自動注入商業攝影與光影指導參數",
                "Automatically Injected Art Direction & Lighting Stack"
              )}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {PHOTOGRAPHY_DIRECTIVES.map((pill) => (
                <Badge
                  key={pill.en}
                  variant="secondary"
                  className="border border-border/80 bg-background/80 px-2.5 py-1 text-[11px] font-medium"
                >
                  {isZh ? pill.zh : pill.en}
                </Badge>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Gallery Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Layers className="size-4 text-amber-500" />
          <h3 className="text-sm font-semibold">
            {tx("3 款 4K 母圖比較畫廊", "3-Variant 4K Comparison Gallery")}
          </h3>
          {state.masterLocked && (
            <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">
              <Lock className="size-3" />
              {tx("已鎖定母圖", "Master Locked")}
            </Badge>
          )}
        </div>

        <Button
          type="button"
          size="sm"
          variant={showGuides ? "default" : "outline"}
          onClick={() => setShowGuides((prev) => !prev)}
          className={cn(
            "gap-1.5 text-xs",
            showGuides &&
              "bg-emerald-600 text-white hover:bg-emerald-700"
          )}
        >
          <Grid2X2 className="size-3.5" />
          {tx(
            `60% 安全區與比例參考線：${showGuides ? "開啟" : "關閉"}`,
            `60% Safe Zone & Ratio Guides: ${showGuides ? "ON" : "OFF"}`
          )}
        </Button>
      </div>

      {/* Loading State / 3-Variant Grid / Empty State */}
      {isGenerating ? (
        <Card className="border-amber-500/30 bg-card/85">
          <CardContent className="flex flex-col items-center justify-center gap-4 py-16 text-center">
            <div className="relative flex size-16 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500">
              <Loader2 className="size-8 animate-spin" />
            </div>
            <div className="max-w-md space-y-1.5">
              <p className="text-base font-semibold">
                {generatingMode === "revise"
                  ? tx(
                      "正在轉譯新場景指令並從 4K 去背圖重繪 3 款母圖…",
                      "Translating Revision & Rendering 3 Revised 4K Variants…"
                    )
                  : tx(
                      "正在生成 3 款商業 4K 母圖 (3840×3840)…",
                      "Rendering 3 Commercial 4K Master Variants (3840×3840)…"
                    )}
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {tx(
                  "系統正以 100% Logo 鎖定與中央 60% 安全區構圖生成 3 種不同光影與氛圍版本，約需 20–45 秒。",
                  "Crafting 3 distinct lighting & styling compositions with strict logo preservation and central 60% Safe Zone geometry. This typically takes 20–45 seconds."
                )}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : state.variants.length > 0 ? (
        <div className="grid gap-5 lg:grid-cols-3">
          {state.variants.map((variant) => {
            const imgUrl = blobUrls[variant.imageBlobKey];
            const isSelected = state.selectedVariantId === variant.id;
            const isLockedWinner = state.masterLocked && isSelected;

            return (
              <Card
                key={variant.id}
                className={cn(
                  "gap-3 overflow-hidden py-3 transition-all",
                  isLockedWinner
                    ? "border-emerald-500 ring-2 ring-emerald-500/25 shadow-md"
                    : isSelected
                      ? "border-amber-500 ring-2 ring-amber-500/20 shadow-sm"
                      : "border-border/80 opacity-90 hover:opacity-100"
                )}
              >
                <CardContent className="space-y-3 px-3.5">
                  {/* Square 1:1 Preview */}
                  <div
                    onClick={() => {
                      if (!state.masterLocked) {
                        updateState({ selectedVariantId: variant.id });
                      }
                    }}
                    className={cn(
                      "group relative aspect-square overflow-hidden rounded-xl border border-border/80 bg-muted/40",
                      !state.masterLocked && "cursor-pointer"
                    )}
                  >
                    {imgUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={imgUrl}
                        alt={variant.styleLabel}
                        className="size-full object-cover"
                      />
                    ) : (
                      <div className="flex size-full items-center justify-center text-xs text-muted-foreground">
                        {tx("載入 4K 預覽中…", "Loading 4K preview…")}
                      </div>
                    )}

                    {showGuides && <SafeZoneGuidesOverlay />}

                    {/* Top badges */}
                    <div className="absolute top-2.5 left-2.5 z-20 flex items-center gap-1.5">
                      <Badge className="bg-background/90 text-foreground border border-border/70 backdrop-blur-sm font-mono text-[10px]">
                        {tx(`版本 ${variant.variantIndex} · 4K`, `Variant ${variant.variantIndex} · 4K`)}
                      </Badge>
                      {variant.revisionNote && (
                        <Badge className="bg-violet-600/90 text-white text-[10px] backdrop-blur-sm">
                          {tx("已修訂", "Revised")}
                        </Badge>
                      )}
                    </div>

                    {/* Lightbox expand button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setLightboxVariant(variant);
                      }}
                      className="absolute top-2.5 right-2.5 z-20 flex size-8 items-center justify-center rounded-lg border border-border/70 bg-background/85 text-foreground opacity-85 shadow-sm backdrop-blur-sm transition-opacity hover:opacity-100 cursor-pointer"
                      aria-label={tx(
                        `放大檢視版本 ${variant.variantIndex}`,
                        `Inspect Variant ${variant.variantIndex} full size`
                      )}
                    >
                      <Expand className="size-3.5" />
                    </button>

                    {/* Selected Radio Indicator */}
                    {isSelected && (
                      <div className="absolute right-2.5 bottom-2.5 z-20">
                        <Badge
                          className={cn(
                            "gap-1 text-white shadow",
                            isLockedWinner
                              ? "bg-emerald-600 hover:bg-emerald-600"
                              : "bg-amber-600 hover:bg-amber-600"
                          )}
                        >
                          {isLockedWinner ? (
                            <>
                              <Lock className="size-3" />
                              {tx("已鎖定母圖", "Locked Master")}
                            </>
                          ) : (
                            <>
                              <Check className="size-3" />
                              {tx("已選取", "Selected")}
                            </>
                          )}
                        </Badge>
                      </div>
                    )}
                  </div>

                  {/* Variant Caption & Select Radio Row */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {isZh ? variant.styleLabelZhTW : variant.styleLabel}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {isZh ? variant.styleLabel : variant.styleLabelZhTW}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={isSelected ? "default" : "outline"}
                      disabled={state.masterLocked}
                      onClick={() =>
                        updateState({ selectedVariantId: variant.id })
                      }
                      className={cn(
                        "h-8 shrink-0 text-xs",
                        isLockedWinner &&
                          "bg-emerald-600 text-white hover:bg-emerald-600"
                      )}
                    >
                      {isLockedWinner
                        ? tx("已鎖定", "Locked")
                        : isSelected
                          ? tx("已選取", "Selected")
                          : tx("選取", "Select")}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="border-dashed border-border/90 bg-muted/20">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-500">
              <Wand2 className="size-6" />
            </div>
            <div className="max-w-md space-y-1">
              <p className="text-sm font-semibold">
                {tx("尚未生成 4K 母圖", "No 4K Master Variants Generated Yet")}
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {tx("點擊上方「", "Click ")}
                <span className="font-medium text-foreground">
                  {tx("生成 3 款 4K 母圖 (3840×3840)", "Generate 3 Master Variants (4K 3840×3840)")}
                </span>
                {tx(
                  "」即可一次生成 3 款商業視覺母圖並自動快取至本機 IndexedDB。",
                  " above to create 3 commercial hero designs cached directly into IndexedDB."
                )}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Optional GOTCHA Brand Logo Corner Stamp (Sharp Aspect-Locked Safe-Zone Overlay) */}
      {selectedVariant && (
        <Card className="border-[#4E8D7C]/35 bg-[#4E8D7C]/[0.04] shadow-xs">
          <CardContent className="space-y-3.5 pt-4 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#4E8D7C] text-white">
                  <ShieldCheck className="size-4.5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Label
                      htmlFor="step5-stamp-logo-switch"
                      className="text-sm font-semibold cursor-pointer"
                    >
                      {tx("選配：加上 GOTCHA 品牌角落 Logo", "Optional GOTCHA Brand Logo Corner Stamp")}
                    </Label>
                    {selectedVariant.stampedLogoCorner && (
                      <Badge className="bg-[#4E8D7C] text-[10px] text-white hover:bg-[#4E8D7C]">
                        {tx("已壓印 · ", "Stamped · ")}
                        {selectedVariant.stampedLogoCorner}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {tx(
                      "透過無損 Sharp 引擎將 VPS 品牌 Logo 庫的透明 GOTCHA PNG 鎖定比例壓印在安全區角落（絕不由 AI 重繪變形），完整輸出至 11 種尺寸與 5 秒影音。",
                      "Losslessly stamps your saved transparent GOTCHA PNG logo from the VPS Logo Vault inside a safe-zone corner (strictly aspect-locked, zero AI distortion) so it exports cleanly across all 11 sizes & 5s video."
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                {isStampingLogo && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-[#4E8D7C]">
                    <Loader2 className="size-3.5 animate-spin" />
                    {tx("合成中…", "Stamping…")}
                  </span>
                )}
                <Switch
                  id="step5-stamp-logo-switch"
                  disabled={isStampingLogo || state.masterLocked}
                  checked={Boolean(
                    selectedVariant.stampedLogoCorner || state.stampBrandLogo
                  )}
                  onCheckedChange={(checked) =>
                    void applyBrandLogoStamp({ enabled: checked })
                  }
                />
              </div>
            </div>

            {logoStampError && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" />
                <AlertDescription>{logoStampError}</AlertDescription>
              </Alert>
            )}

            {(selectedVariant.stampedLogoCorner || state.stampBrandLogo) && (
              <div className="grid gap-3 border-t border-border/70 pt-3 md:grid-cols-3">
                <div className="space-y-1.5">
                  <Label className="text-[11px] font-semibold text-muted-foreground">
                    {tx("安全區角落位置", "Corner Position")}
                  </Label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {LOGO_CORNER_OPTIONS.map((opt) => {
                      const active =
                        (state.brandLogoCorner ?? "top-right") === opt.id;
                      return (
                        <Button
                          key={opt.id}
                          type="button"
                          size="sm"
                          variant={active ? "default" : "outline"}
                          disabled={isStampingLogo || state.masterLocked}
                          onClick={() =>
                            void applyBrandLogoStamp({
                              enabled: true,
                              corner: opt.id,
                            })
                          }
                          className={cn(
                            "h-7 text-[11px]",
                            active &&
                              "bg-[#4E8D7C] text-white hover:bg-[#3f7566]"
                          )}
                        >
                          {isZh ? opt.labelZh : opt.labelEn}
                        </Button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[11px] font-semibold text-muted-foreground">
                    {tx("Logo 色彩", "Logo Color")}
                  </Label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: "primary", labelZh: "綠灰主色", labelEn: "Green / Charcoal" },
                        { id: "white", labelZh: "純白反白", labelEn: "Pure White" },
                      ] as const
                    ).map((opt) => {
                      const active =
                        (state.brandLogoVariant ?? "primary") === opt.id;
                      return (
                        <Button
                          key={opt.id}
                          type="button"
                          size="sm"
                          variant={active ? "default" : "outline"}
                          disabled={isStampingLogo || state.masterLocked}
                          onClick={() =>
                            void applyBrandLogoStamp({
                              enabled: true,
                              logoVariant: opt.id,
                            })
                          }
                          className={cn(
                            "h-7 text-[11px]",
                            active &&
                              "bg-[#4E8D7C] text-white hover:bg-[#3f7566]"
                          )}
                        >
                          {isZh ? opt.labelZh : opt.labelEn}
                        </Button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[11px] font-semibold text-muted-foreground">
                    {tx("Logo 版型", "Logo Layout")}
                  </Label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: "vertical", labelZh: "直式疊排", labelEn: "Stacked" },
                        { id: "horizontal", labelZh: "橫式橫幅", labelEn: "Banner" },
                      ] as const
                    ).map((opt) => {
                      const active =
                        (state.brandLogoLayout ?? "vertical") === opt.id;
                      return (
                        <Button
                          key={opt.id}
                          type="button"
                          size="sm"
                          variant={active ? "default" : "outline"}
                          disabled={isStampingLogo || state.masterLocked}
                          onClick={() =>
                            void applyBrandLogoStamp({
                              enabled: true,
                              logoLayout: opt.id,
                            })
                          }
                          className={cn(
                            "h-7 text-[11px]",
                            active &&
                              "bg-[#4E8D7C] text-white hover:bg-[#3f7566]"
                          )}
                        >
                          {isZh ? opt.labelZh : opt.labelEn}
                        </Button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Review & Revision Loop Panel */}
      {selectedVariant && (
        <Card
          className={cn(
            "shadow-sm transition-all",
            state.masterLocked
              ? "border-emerald-500/50 bg-emerald-500/[0.04]"
              : "border-amber-500/40 bg-card/95"
          )}
        >
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2 text-base">
                  {state.masterLocked ? (
                    <>
                      <CheckCircle2 className="size-5 text-emerald-500" />
                      {tx(
                        "已鎖定 4K 商業母圖 — 可進入 5 秒影音與 12 格式匯出",
                        "4K Master Graphic Locked — Ready for Video & 12-Format Export"
                      )}
                    </>
                  ) : (
                    <>
                      <Sparkles className="size-5 text-amber-500" />
                      {tx(
                        "滿意這張 4K 母圖，或需要細節調整？",
                        "Satisfied or Request Revisions?"
                      )}
                    </>
                  )}
                </CardTitle>
                <CardDescription>
                  {tx("目前選擇：", "Selected: ")}
                  <span className="font-semibold text-foreground">
                    {tx(`版本 ${selectedVariant.variantIndex}`, `Variant ${selectedVariant.variantIndex}`)} ·{" "}
                    {isZh
                      ? selectedVariant.styleLabelZhTW
                      : selectedVariant.styleLabel}
                  </span>
                </CardDescription>
              </div>

              {state.masterLocked && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleUnlockMaster}
                  className="gap-1.5"
                >
                  <LockOpen className="size-3.5" />
                  {tx("解鎖並重選", "Unlock & Re-select")}
                </Button>
              )}
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {state.masterLocked ? (
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  size="lg"
                  onClick={() => setActiveStep(6)}
                  className="gap-2 bg-amber-600 text-white hover:bg-amber-700"
                >
                  <Film className="size-4" />
                  {tx("前往步驟 6：5 秒 HD 動態影音", "Proceed to Step 6: 5s HD Video")}
                  <ArrowRight className="size-4" />
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => setActiveStep(7)}
                  className="gap-2"
                >
                  <CloudUpload className="size-4" />
                  {tx("直接前往步驟 7：12 格式裁切與雲端上傳", "Skip to Step 7: Smart Crop & Drive Upload")}
                </Button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    size="lg"
                    onClick={handleLockMaster}
                    className="gap-2 bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    <Lock className="size-4" />
                    {tx("滿意 — 鎖定此 4K 母圖", "Satisfied — Lock 4K Master")}
                  </Button>
                  <Button
                    type="button"
                    size="lg"
                    variant={showRevisionForm ? "secondary" : "outline"}
                    onClick={() => setShowRevisionForm((prev) => !prev)}
                    className="gap-2"
                  >
                    <MessageSquarePlus className="size-4" />
                    {tx("輸入修改指示重新生成", "Request Revisions")}
                  </Button>
                </div>

                {showRevisionForm && (
                  <div className="space-y-3 rounded-xl border border-amber-500/35 bg-muted/35 p-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Label
                          htmlFor="revision-instruction-textarea"
                          className="text-sm font-medium"
                        >
                          {tx(
                            "修改指示（100% 覆寫舊背景，從乾淨 4K 去背圖全新生成 3 款）",
                            "Revision Instructions (Overrides old background — regenerates fresh from 4K Cutout)"
                          )}
                        </Label>
                        <Badge
                          variant="outline"
                          className="border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-700 dark:text-emerald-300"
                        >
                          {tx("從去背圖全新繪製 · 絕不殘留舊檯面", "Fresh from 4K Cutout · Zero Old Tabletop Carryover")}
                        </Badge>
                      </div>
                      <Textarea
                        id="revision-instruction-textarea"
                        value={state.revisionInput}
                        onChange={(e) =>
                          updateState({ revisionInput: e.target.value })
                        }
                        placeholder={tx(
                          "例如：移除僵硬深色木桌與容器檯面，重新設計明亮活潑的日系卡通珍珠吉祥物世界、粉彩漸層光暈與繽紛氛圍...",
                          "e.g., Remove the dark wooden table and containers, redesign a vibrant pastel Japanese mascot world with sparkling sunbeams..."
                        )}
                        className="min-h-20 bg-background text-sm"
                      />
                    </div>

                    {translatedRevisionEn && (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-500/[0.06] px-3 py-2 text-xs">
                        <span className="font-semibold text-amber-700 dark:text-amber-300">
                          {tx("已自動轉譯英文創意指令：", "Auto-Translated English Creative Direction Sent: ")}
                        </span>
                        <span className="font-mono text-foreground/90">
                          {translatedRevisionEn}
                        </span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowRevisionForm(false)}
                      >
                        {tx("取消", "Cancel")}
                      </Button>
                      <Button
                        type="button"
                        disabled={isGenerating || !state.revisionInput.trim()}
                        onClick={() => void handleGenerate("revise")}
                        className="gap-2 bg-amber-600 text-white hover:bg-amber-700"
                      >
                        {generatingMode === "revise" ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <RefreshCw className="size-4" />
                        )}
                        {tx("以去背圖重新生成 3 款", "Regenerate Fresh from 4K Cutout")}
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Lightbox Full-Size Inspection Dialog */}
      <Dialog
        open={Boolean(lightboxVariant)}
        onOpenChange={(open) => !open && setLightboxVariant(null)}
      >
        <DialogContent className="sm:max-w-3xl">
          {lightboxVariant && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  {tx(`版本 ${lightboxVariant.variantIndex}`, `Variant ${lightboxVariant.variantIndex}`)} ·{" "}
                  {isZh
                    ? lightboxVariant.styleLabelZhTW
                    : lightboxVariant.styleLabel}
                  <Badge variant="outline" className="font-mono text-xs">
                    3840×3840px
                  </Badge>
                </DialogTitle>
                <DialogDescription>
                  {isZh
                    ? lightboxVariant.styleLabel
                    : lightboxVariant.styleLabelZhTW}
                </DialogDescription>
              </DialogHeader>
              <div className="relative mx-auto aspect-square w-full max-w-[600px] overflow-hidden rounded-xl border border-border">
                {blobUrls[lightboxVariant.imageBlobKey] && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={blobUrls[lightboxVariant.imageBlobKey]}
                    alt={lightboxVariant.styleLabel}
                    className="size-full object-cover"
                  />
                )}
                {showGuides && <SafeZoneGuidesOverlay />}
              </div>
              <div className="flex items-center justify-between gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setShowGuides((prev) => !prev)}
                  className="gap-1.5"
                >
                  <Grid2X2 className="size-3.5" />
                  {showGuides
                    ? tx("隱藏安全區參考線", "Hide Safe Zone Guides")
                    : tx("顯示安全區參考線", "Show Safe Zone Guides")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setLightboxVariant(null)}
                >
                  {tx("關閉預覽", "Close Preview")}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Footer Nav */}
      <div className="flex items-center justify-between border-t border-border/70 pt-4">
        <Button
          variant="outline"
          onClick={() => setActiveStep(4)}
          className="gap-2"
        >
          <ArrowLeft className="size-4" />
          {tx("返回步驟 4", "Back to Step 4")}
        </Button>
        <Button
          size="lg"
          disabled={!state.masterLocked}
          onClick={() => setActiveStep(6)}
          className="gap-2"
        >
          {state.masterLocked
            ? tx("下一步：步驟 6 · 5 秒 HD 動態影音", "Next: Step 6 · 5s HD Video")
            : tx("請先鎖定一款 4K 母圖以繼續", "Lock a 4K Master Variant to Continue")}
          <ArrowRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}
