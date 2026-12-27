"use client";

import { useCallback, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  CupSoda,
  Download,
  FastForward,
  ImagePlus,
  Languages,
  Loader2,
  RefreshCw,
  Scissors,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  UploadCloud,
  UtensilsCrossed,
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { base64ToBlob } from "@/lib/storage/workspace-db";
import { API_MODE_HEADER, getStoredApiMode } from "@/lib/ai/api-mode";
import { useUiLocale } from "@/lib/i18n/ui-locale";
import { cn } from "@/lib/utils";
import type { StudioController } from "@/hooks/useStudioState";
import type {
  ProductCategory,
  RemoveBgResponse,
  UploadedBeverageItem,
} from "@/types/studio";
import { parseApiError } from "./deliverables";

interface Step1UploadCutoutProps {
  studio: StudioController;
}

const PRODUCT_CATEGORY_OPTIONS: Array<{
  id: ProductCategory;
  labelEn: string;
  labelZh: string;
  descEn: string;
  descZh: string;
}> = [
  {
    id: "auto",
    labelEn: "Auto-Detect",
    labelZh: "AI 自動辨識",
    descEn: "Smartly detects Beverage Cup vs. Snack / Dim Sum / Pastry",
    descZh: "智慧偵測手搖飲品或精緻點心、港點、烘焙輕食",
  },
  {
    id: "beverage",
    labelEn: "Beverage",
    labelZh: "手搖飲品",
    descEn: "Cup-only 4K cutout preserving logos, ice cubes, toppings & layers",
    descZh: "純杯體 4K 去背，完整保留品牌 Logo、冰塊、配料與飲品漸層",
  },
  {
    id: "snack",
    labelEn: "Snack / Dim Sum / Pastry",
    labelZh: "精緻點心與輕食",
    descEn: "Egg Tarts, Har Gow, Waffles, Sushi Rolls, Cakes — keeps flaky crust & integral steamer/liner",
    descZh: "蛋塔、蝦餃、鬆餅、壽司捲、蛋糕等，保留千層酥皮與必要蒸籠／紙托",
  },
];

const BEVERAGE_CUTOUT_REVISION_PRESETS_ZH = [
  "移除杯底的杯墊與陰影",
  "移除杯底的紫紅色圓影與暗邊殘留",
  "徹底清除杯底桌面、杯墊與投影，讓透明杯底邊緣俐落乾淨",
] as const;

const BEVERAGE_CUTOUT_REVISION_PRESETS_EN = [
  "Remove the brown coaster and dark cast shadow under the cup base",
  "Strip the purple/magenta oval shadow and dark halo under the cup",
  "Cleanly remove tabletop, coaster, and cast shadow with crisp cup bottom edge",
] as const;

const SNACK_CUTOUT_REVISION_PRESETS_ZH = [
  "保留竹蒸籠或蛋塔紙托，徹底移除周圍桌面與底部暗影",
  "完整保留千層酥皮與點心邊緣，清除背景餐具與陰影",
  "移除壽司／鬆餅下方的暗影殘留，讓邊緣乾淨無灰邊",
] as const;

const SNACK_CUTOUT_REVISION_PRESETS_EN = [
  "Keep the bamboo steamer or pastry liner, remove surrounding tabletop and shadows",
  "Preserve flaky pastry crust edges cleanly and remove background dishes",
  "Remove dark shadow fringe under the waffle or sushi roll cleanly",
] as const;

export function Step1UploadCutout({ studio }: Step1UploadCutoutProps) {
  const { isZh, tx } = useUiLocale();
  const {
    state,
    blobUrls,
    activeItem,
    addUploadedFiles,
    updateItem,
    removeUploadedItem,
    updateState,
    storeBlob,
    removeBlob,
    getBlob,
    setActiveStep,
  } = studio;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [isPreparingPassthrough, setIsPreparingPassthrough] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Interactive cutout revision state scoped cleanly to the active item
  const [showRefinePanel, setShowRefinePanel] = useState(true);
  const [refineInstruction, setRefineInstruction] = useState("");
  const [isRefining, setIsRefining] = useState(false);
  const [refineErrorState, setRefineErrorState] = useState<{
    itemId: string;
    message: string;
  } | null>(null);
  const [adoptedNoticeState, setAdoptedNoticeState] = useState<{
    itemId: string;
    message: string;
  } | null>(null);

  const activeItemId = activeItem?.id ?? null;
  const hasPendingRevision = Boolean(activeItem?.pendingCutoutRevision);
  const isRefinePanelOpen = showRefinePanel || hasPendingRevision;
  const refineError =
    refineErrorState && refineErrorState.itemId === activeItemId
      ? refineErrorState.message
      : null;
  const adoptedNotice =
    adoptedNoticeState && adoptedNoticeState.itemId === activeItemId
      ? adoptedNoticeState.message
      : null;

  const handleFilesSelected = useCallback(
    async (fileList: FileList | File[]) => {
      setGlobalError(null);
      setRefineInstruction("");
      setRefineErrorState(null);
      setAdoptedNoticeState(null);
      const files = Array.from(fileList);
      if (files.length === 0) return;
      try {
        await addUploadedFiles(files);
      } catch (err) {
        setGlobalError(
          err instanceof Error ? err.message : "Failed to cache uploaded files."
        );
      } finally {
        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
      }
    },
    [addUploadedFiles]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragging(false);
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        void handleFilesSelected(e.dataTransfer.files);
      }
    },
    [handleFilesSelected]
  );

  const processSingleCutout = useCallback(
    async (item: UploadedBeverageItem) => {
      setGlobalError(null);
      updateItem(item.id, { cutoutStatus: "processing", cutoutError: undefined });

      try {
        const rawBlob = await getBlob(item.rawBlobKey);
        if (!rawBlob) {
          throw new Error(
            "Original image blob was not found in IndexedDB. Please re-upload this photo."
          );
        }

        const formData = new FormData();
        formData.append(
          "image",
          new File([rawBlob], item.fileName, {
            type: rawBlob.type || item.mimeType || "image/png",
          })
        );
        const apiMode = getStoredApiMode();
        formData.append("productCategory", state.productCategory ?? "auto");
        formData.append("apiMode", apiMode);

        const res = await fetch("/api/ai/remove-bg", {
          method: "POST",
          headers: { [API_MODE_HEADER]: apiMode },
          body: formData,
          cache: "no-store",
        });

        if (!res.ok) {
          const msg = await parseApiError(res);
          throw new Error(msg);
        }

        const data = (await res.json()) as RemoveBgResponse;
        const cutoutBlob = base64ToBlob(
          data.imageBase64,
          data.mimeType || "image/png"
        );
        const cutoutBlobKey = `cutout:${item.id}`;
        await storeBlob(cutoutBlobKey, cutoutBlob);

        if (item.pendingCutoutRevision?.candidateBlobKey) {
          await removeBlob(item.pendingCutoutRevision.candidateBlobKey);
        }

        updateItem(item.id, {
          cutoutBlobKey,
          cutoutStatus: "done",
          cutoutError: undefined,
          width: data.width,
          height: data.height,
          lastCutoutPromptEn: data.promptUsedEn,
          pendingCutoutRevision: undefined,
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Background removal failed.";
        updateItem(item.id, {
          cutoutStatus: "error",
          cutoutError: message,
        });
      }
    },
    [getBlob, removeBlob, state.productCategory, storeBlob, updateItem]
  );

  /**
   * Bypasses AI background removal completely for already-transparent images:
   * upscales cleanly to 4K (3840px long edge) via Sharp preserving original
   * alpha transparency untouched, saves into IndexedDB, and jumps straight to Step 2.
   */
  const handleSkipCutoutUseOriginal = useCallback(
    async (item: UploadedBeverageItem) => {
      setGlobalError(null);
      setIsPreparingPassthrough(true);
      try {
        const rawBlob = await getBlob(item.rawBlobKey);
        if (!rawBlob) {
          throw new Error(
            "Original image blob was not found in IndexedDB. Please re-upload this photo."
          );
        }

        const formData = new FormData();
        formData.append(
          "image",
          new File([rawBlob], item.fileName, {
            type: rawBlob.type || item.mimeType || "image/png",
          })
        );

        const res = await fetch("/api/media/prepare-cutout", {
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
          width: number;
          height: number;
        };

        const cutoutBlob = base64ToBlob(
          data.imageBase64,
          data.mimeType || "image/png"
        );
        const cutoutBlobKey = `cutout:${item.id}`;
        await storeBlob(cutoutBlobKey, cutoutBlob);

        if (item.pendingCutoutRevision?.candidateBlobKey) {
          await removeBlob(item.pendingCutoutRevision.candidateBlobKey);
        }

        updateItem(item.id, {
          cutoutBlobKey,
          cutoutStatus: "done",
          cutoutError: undefined,
          width: data.width,
          height: data.height,
          lastCutoutPromptEn:
            "Bypassed AI background removal — original transparent PNG upscaled cleanly to 4K (3840px long edge) with original alpha preserved.",
          pendingCutoutRevision: undefined,
        });

        setActiveStep(2);
      } catch (err) {
        setGlobalError(
          err instanceof Error
            ? err.message
            : "Failed to prepare original transparent image at 4K."
        );
      } finally {
        setIsPreparingPassthrough(false);
      }
    },
    [getBlob, removeBlob, setActiveStep, storeBlob, updateItem]
  );

  const handleRunCutoutRevision = useCallback(
    async (item: UploadedBeverageItem) => {
      setRefineErrorState(null);
      setAdoptedNoticeState(null);
      setIsRefining(true);

      try {
        const rawBlob = await getBlob(item.rawBlobKey);
        if (!rawBlob) {
          throw new Error(
            "Original image blob was not found in IndexedDB. Please re-upload this photo."
          );
        }

        const revisionNonce = `${Date.now().toString(36)}_${Math.random()
          .toString(36)
          .slice(2, 6)}`;

        const formData = new FormData();
        formData.append(
          "image",
          new File([rawBlob], item.fileName, {
            type: rawBlob.type || item.mimeType || "image/png",
          })
        );
        const apiMode = getStoredApiMode();
        formData.append("productCategory", state.productCategory ?? "auto");
        formData.append("apiMode", apiMode);

        const trimmedInstruction = refineInstruction.trim();
        if (trimmedInstruction) {
          formData.append("revisionInstruction", trimmedInstruction);
        }
        formData.append("revisionNonce", revisionNonce);

        const res = await fetch(
          `/api/ai/remove-bg?t=${encodeURIComponent(revisionNonce)}`,
          {
            method: "POST",
            headers: { [API_MODE_HEADER]: apiMode },
            body: formData,
            cache: "no-store",
          }
        );

        if (!res.ok) {
          const msg = await parseApiError(res);
          throw new Error(msg);
        }

        const data = (await res.json()) as RemoveBgResponse;
        const revisedBlob = base64ToBlob(
          data.imageBase64,
          data.mimeType || "image/png"
        );

        // Clean up any previous unaccepted candidate key and use a fresh key for cache-free preview
        if (item.pendingCutoutRevision?.candidateBlobKey) {
          await removeBlob(item.pendingCutoutRevision.candidateBlobKey);
        }

        const candidateBlobKey = `cutout-candidate:${item.id}:${revisionNonce}`;
        await storeBlob(candidateBlobKey, revisedBlob);

        updateItem(item.id, {
          pendingCutoutRevision: {
            candidateBlobKey,
            width: data.width,
            height: data.height,
            instructionInput: trimmedInstruction,
            translatedRevisionEn: data.translatedRevisionEn,
            promptUsedEn: data.promptUsedEn,
            createdAt: new Date().toISOString(),
          },
        });
      } catch (err) {
        setRefineErrorState({
          itemId: item.id,
          message:
            err instanceof Error
              ? err.message
              : "Cutout refinement failed. Please try again.",
        });
      } finally {
        setIsRefining(false);
      }
    },
    [
      getBlob,
      refineInstruction,
      removeBlob,
      state.productCategory,
      storeBlob,
      updateItem,
    ]
  );

  const handleChooseCutoutVersion = useCallback(
    async (item: UploadedBeverageItem, choice: "previous" | "revised") => {
      const pending = item.pendingCutoutRevision;
      if (!pending) return;

      setRefineErrorState(null);
      try {
        if (choice === "revised") {
          const candidateBlob = await getBlob(pending.candidateBlobKey);
          if (!candidateBlob) {
            throw new Error(
              "Revised cutout image was not found in IndexedDB. Please re-run refinement."
            );
          }
          const cutoutBlobKey = item.cutoutBlobKey || `cutout:${item.id}`;
          await storeBlob(cutoutBlobKey, candidateBlob);
          await removeBlob(pending.candidateBlobKey);

          updateItem(item.id, {
            cutoutBlobKey,
            cutoutStatus: "done",
            cutoutError: undefined,
            width: pending.width,
            height: pending.height,
            lastCutoutPromptEn: pending.promptUsedEn,
            pendingCutoutRevision: undefined,
          });
          setAdoptedNoticeState({
            itemId: item.id,
            message: tx(
              "已將修改後去背圖儲存至本機 IndexedDB。",
              "Saved the New Revised Cutout to IndexedDB."
            ),
          });
          setRefineInstruction("");
        } else {
          await removeBlob(pending.candidateBlobKey);
          updateItem(item.id, {
            pendingCutoutRevision: undefined,
          });
          setAdoptedNoticeState({
            itemId: item.id,
            message: tx(
              "已保留修改前去背圖並儲存於本機 IndexedDB。",
              "Kept the Previous Cutout in IndexedDB."
            ),
          });
        }
      } catch (err) {
        setRefineErrorState({
          itemId: item.id,
          message:
            err instanceof Error
              ? err.message
              : tx(
                  "儲存去背版本失敗。",
                  "Failed to save selected cutout version."
                ),
        });
      }
    },
    [getBlob, removeBlob, storeBlob, tx, updateItem]
  );

  const handleBatchRemoveAll = async () => {
    const targets = state.items.filter(
      (i) => i.cutoutStatus === "idle" || i.cutoutStatus === "error"
    );
    if (targets.length === 0) return;

    setIsBatchRunning(true);
    setGlobalError(null);
    try {
      // Controlled concurrency of 2 to respect API rate limits
      const concurrency = 2;
      let cursor = 0;
      const runNext = async (): Promise<void> => {
        while (cursor < targets.length) {
          const current = targets[cursor++];
          if (current) {
            await processSingleCutout(current);
          }
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(concurrency, targets.length) }, () =>
          runNext()
        )
      );
    } finally {
      setIsBatchRunning(false);
    }
  };

  const handleDownloadCutout = async (item: UploadedBeverageItem) => {
    if (!item.cutoutBlobKey) return;
    const blob = await getBlob(item.cutoutBlobKey);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const baseName = item.fileName.replace(/\.[^.]+$/, "");
    a.download = `${baseName}_4K_cutout.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const pendingCount = state.items.filter(
    (i) => i.cutoutStatus === "idle" || i.cutoutStatus === "error"
  ).length;
  const completedCount = state.items.filter(
    (i) => i.cutoutStatus === "done"
  ).length;
  const anyProcessing = state.items.some((i) => i.cutoutStatus === "processing");

  const activeCategory: ProductCategory = state.productCategory ?? "auto";
  const revisionPresets =
    activeCategory === "snack"
      ? isZh
        ? SNACK_CUTOUT_REVISION_PRESETS_ZH
        : SNACK_CUTOUT_REVISION_PRESETS_EN
      : isZh
        ? BEVERAGE_CUTOUT_REVISION_PRESETS_ZH
        : BEVERAGE_CUTOUT_REVISION_PRESETS_EN;

  const activeRawUrl = activeItem ? blobUrls[activeItem.rawBlobKey] : undefined;
  const activeCutoutUrl =
    activeItem?.cutoutBlobKey ? blobUrls[activeItem.cutoutBlobKey] : undefined;
  const pendingRevision = activeItem?.pendingCutoutRevision;
  const pendingCandidateUrl = pendingRevision?.candidateBlobKey
    ? blobUrls[pendingRevision.candidateBlobKey]
    : undefined;

  return (
    <div className="space-y-6">
      {/* Step Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs">
              STEP 01
            </Badge>
            <Badge className="bg-amber-500/15 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300">
              {tx("飲品與點心 4K 去背 · 3840px", "Beverage & Snack 4K Cutout · 3840px")}
            </Badge>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">
            {tx("批次上傳與 4K 透明去背", "Batch Upload & 4K Background Removal")}
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {tx(
              "支援同時上傳多張手搖飲品或精緻點心照片（蛋塔、蝦餃、鬆餅、壽司捲、蛋糕等）。系統會立即快取於瀏覽器 IndexedDB 並產出 3840px 4K 透明 PNG，100% 鎖定品牌 Logo、酥皮紋理、冰塊與必要器皿不變形。",
              "Upload beverage cups or food & snacks (Egg Tarts, Har Gow, Waffles, Sushi Rolls, Cakes & Desserts). Every photo is cached in IndexedDB and isolated into a crisp 3840px transparent PNG while preserving 100% of brand logos, flaky pastry layers, translucent dim sum skin, and integral vessels."
            )}
          </p>
        </div>

        <Button
          onClick={() => setActiveStep(2)}
          disabled={!activeItem}
          className="gap-2"
        >
          {tx("前往步驟 2", "Continue to Step 2")}
          <ArrowRight className="size-4" />
        </Button>
      </div>

      {/* Product Category Selector: Beverage vs Snack/Dim Sum/Pastry vs Auto-Detect */}
      <Card className="border-border/80 bg-card/90 shadow-xs">
        <CardContent className="space-y-2.5 pt-4 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {tx("商品類型（飲料與點心雙模式）", "Product Category (Beverage & Snack Modes)")}
            </Label>
            {activeCategory === "auto" && state.detectedProductCategory && (
              <Badge variant="secondary" className="text-[11px]">
                {tx("AI 偵測結果：", "AI Detected: ")}
                {state.detectedProductCategory === "snack"
                  ? tx("精緻點心與輕食", "Snack / Pastry")
                  : tx("手搖飲品", "Beverage")}
              </Badge>
            )}
          </div>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {PRODUCT_CATEGORY_OPTIONS.map((opt) => {
              const isSelected = activeCategory === opt.id;
              const Icon =
                opt.id === "beverage"
                  ? CupSoda
                  : opt.id === "snack"
                    ? UtensilsCrossed
                    : Sparkles;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateState({ productCategory: opt.id })}
                  className={cn(
                    "flex items-start gap-3 rounded-xl border p-3 text-left transition-all cursor-pointer",
                    isSelected
                      ? "border-amber-500 bg-amber-500/10 ring-2 ring-amber-500/25"
                      : "border-border/80 bg-background/60 hover:border-amber-500/45"
                  )}
                >
                  <div
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-lg",
                      isSelected
                        ? "bg-amber-600 text-white"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    <Icon className="size-4" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold text-foreground">
                        {isZh ? opt.labelZh : opt.labelEn}
                      </span>
                    </div>
                    <p className="text-[11px] leading-snug text-muted-foreground">
                      {isZh ? opt.descZh : opt.descEn}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {globalError && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>{tx("上傳發生錯誤", "Upload Error")}</AlertTitle>
          <AlertDescription>{globalError}</AlertDescription>
        </Alert>
      )}

      {/* Drag & Drop Zone */}
      <Card
        className={cn(
          "border-2 border-dashed transition-all py-0",
          isDragging
            ? "border-amber-500 bg-amber-500/5 shadow-md"
            : "border-border/90 bg-card/60 hover:border-amber-500/50"
        )}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
      >
        <CardContent className="flex flex-col items-center justify-center gap-3 px-6 py-10 text-center">
          <div className="flex size-14 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400">
            <UploadCloud className="size-7" />
          </div>
          <div className="space-y-1">
            <p className="text-base font-semibold">
              {tx(
                "拖曳飲品或點心照片至此處，或點擊按鈕選取檔案",
                "Drag & drop beverage or snack photos here, or click to browse"
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              {tx(
                "支援多檔批次上傳（PNG、JPG、WebP）· 自動儲存於瀏覽器 IndexedDB",
                "Supports simultaneous multi-file batch upload (PNG, JPG, WebP) · Auto-cached in browser IndexedDB"
              )}
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) {
                void handleFilesSelected(e.target.files);
                e.target.value = "";
              }
            }}
          />
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <Button
              type="button"
              variant="default"
              onClick={() => fileInputRef.current?.click()}
              className="gap-2"
            >
              <ImagePlus className="size-4" />
              {tx("選擇商品照片", "Select Product Photos")}
            </Button>
            {state.items.length > 0 && pendingCount > 0 && (
              <Button
                type="button"
                variant="secondary"
                onClick={handleBatchRemoveAll}
                disabled={isBatchRunning || anyProcessing || isPreparingPassthrough}
                className="gap-2 border border-amber-500/30 bg-amber-500/15 text-amber-800 hover:bg-amber-500/25 dark:text-amber-200"
              >
                {isBatchRunning ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Sparkles className="size-4" />
                )}
                {tx(
                  `批次全部去背 (${pendingCount})`,
                  `Batch Remove All Backgrounds (${pendingCount})`
                )}
              </Button>
            )}
            {activeItem && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => void handleSkipCutoutUseOriginal(activeItem)}
                disabled={
                  isBatchRunning ||
                  anyProcessing ||
                  isPreparingPassthrough ||
                  isRefining
                }
                className="gap-2 border border-emerald-500/40 bg-emerald-500/15 text-emerald-800 hover:bg-emerald-500/25 dark:text-emerald-200"
              >
                {isPreparingPassthrough ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <FastForward className="size-4" />
                )}
                {tx(
                  "原圖已去背，直接進行下一步",
                  "Already Transparent / Skip Cutout & Next Step"
                )}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Active Hero Before / After Inspector + Interactive Cutout Revision */}
      {activeItem && (
        <Card className="overflow-hidden border-border/80 bg-card/90 shadow-sm">
          <CardHeader className="border-b border-border/70 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Star className="size-4 fill-amber-500 text-amber-500" />
                  <CardTitle className="text-base">
                    {tx("目前主商品檢視器", "Active Hero Product Inspector")}
                  </CardTitle>
                  <Badge variant="outline" className="font-mono text-[11px]">
                    {activeItem.fileName}
                  </Badge>
                </div>
                <CardDescription className="mt-1">
                  {tx(
                    "此商品將作為步驟 2–7 所有視覺設計與影音生成的主角素材。",
                    "This hero subject will be used across Steps 2–7."
                  )}
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={
                    activeItem.cutoutStatus === "processing" ||
                    isPreparingPassthrough ||
                    isRefining
                  }
                  onClick={() => void handleSkipCutoutUseOriginal(activeItem)}
                  className="gap-1.5 border border-emerald-500/40 bg-emerald-500/15 text-emerald-800 hover:bg-emerald-500/25 dark:text-emerald-200"
                >
                  {isPreparingPassthrough ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      {tx("升級至 4K 中…", "Upscaling to 4K…")}
                    </>
                  ) : (
                    <>
                      <FastForward className="size-3.5" />
                      {tx(
                        "原圖已去背，直接下一步",
                        "Already Transparent / Skip & Next"
                      )}
                    </>
                  )}
                </Button>
                {activeItem.cutoutStatus === "done" && (
                  <>
                    <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">
                      <ShieldCheck className="size-3.5" />
                      {tx("Logo 與外型鎖定保留", "Logo & Geometry Preserved")}
                    </Badge>
                    <Badge variant="secondary" className="font-mono text-xs">
                      {activeItem.width && activeItem.height
                        ? `${activeItem.width}×${activeItem.height}px`
                        : "3840px 4K"}
                    </Badge>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleDownloadCutout(activeItem)}
                      className="gap-1.5"
                    >
                      <Download className="size-3.5" />
                      {tx("下載 4K 去背圖", "Download 4K Cutout")}
                    </Button>
                    <Button
                      size="sm"
                      variant={isRefinePanelOpen ? "secondary" : "default"}
                      disabled={
                        activeItem.cutoutStatus !== "done" ||
                        isRefining ||
                        isPreparingPassthrough
                      }
                      onClick={() => setShowRefinePanel((prev) => !prev)}
                      className="gap-1.5"
                    >
                      <Wand2 className="size-3.5" />
                      {tx("重新去背 / 微調去背", "Refine / Re-run Cutout")}
                    </Button>
                  </>
                )}
                {activeItem.cutoutStatus !== "done" && (
                  <Button
                    size="sm"
                    variant="default"
                    disabled={
                      activeItem.cutoutStatus === "processing" ||
                      isPreparingPassthrough
                    }
                    onClick={() => processSingleCutout(activeItem)}
                    className="gap-1.5"
                  >
                    {activeItem.cutoutStatus === "processing" ? (
                      <>
                        <Loader2 className="size-3.5 animate-spin" />
                        {tx("AI 去背處理中…", "Removing Background…")}
                      </>
                    ) : (
                      <>
                        <Scissors className="size-3.5" />
                        {tx("開始 AI 4K 去背", "Remove Background (4K Cutout)")}
                      </>
                    )}
                  </Button>
                )}
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-6 pt-6">
            {adoptedNotice && (
              <Alert className="border-emerald-500/40 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
                <AlertTitle>
                  {tx("已更新去背版本", "Cutout Version Updated")}
                </AlertTitle>
                <AlertDescription>{adoptedNotice}</AlertDescription>
              </Alert>
            )}

            {/* Interactive Cutout Refinement Panel */}
            {activeItem.cutoutStatus === "done" && isRefinePanelOpen && (
              <div className="space-y-4 rounded-xl border border-amber-500/35 bg-amber-500/5 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Wand2 className="size-4 text-amber-600 dark:text-amber-400" />
                      <h3 className="text-sm font-semibold">
                        {tx("重新去背 / 微調去背", "Refine / Re-run Cutout")}
                      </h3>
                      <Badge
                        variant="outline"
                        className="gap-1 border-amber-500/40 text-[11px] text-amber-700 dark:text-amber-300"
                      >
                        <Languages className="size-3" />
                        {tx("中文指令自動轉譯英文 → AI", "Auto-Translates Chinese → English AI")}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {tx(
                        "可輸入繁體中文或英文的細部清除指令（留白則重新執行一次乾淨去背）。生成後會並排顯示修改前與修改後去背圖，由您挑選後再覆蓋儲存。",
                        "Enter specific cleanup instructions in Traditional Chinese or English (or leave blank for a fresh clean cutout pass). You will compare the previous and revised cutouts side-by-side before saving."
                      )}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label
                    htmlFor="cutout-revision-input"
                    className="text-xs font-medium"
                  >
                    {tx(
                      "微調指令（繁體中文或英文皆可）",
                      "Revision Instructions (Traditional Chinese or English)"
                    )}
                  </Label>
                  <Textarea
                    id="cutout-revision-input"
                    rows={2}
                    value={refineInstruction}
                    onChange={(e) => setRefineInstruction(e.target.value)}
                    disabled={isRefining}
                    placeholder={
                      activeCategory === "snack"
                        ? tx(
                            "例如：保留竹蒸籠但移除周圍桌面與底部暗影...",
                            "e.g., Keep the bamboo steamer and remove tabletop shadows..."
                          )
                        : tx(
                            "例如：移除杯底的杯墊與陰影、清除邊緣紫紅色光暈...",
                            "e.g., Remove the coaster and dark cast shadow under the cup..."
                          )
                    }
                    className="bg-background/90 text-sm"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-muted-foreground">
                      {tx("快速修補指令：", "Quick fixes:")}
                    </span>
                    {revisionPresets.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={isRefining}
                        onClick={() => setRefineInstruction(preset)}
                        className="rounded-full border border-border/80 bg-background/80 px-2.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-amber-500/50 hover:text-foreground disabled:opacity-50"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                {refineError && (
                  <Alert variant="destructive">
                    <AlertCircle className="size-4" />
                    <AlertTitle>
                      {tx("去背微調失敗", "Cutout Refinement Failed")}
                    </AlertTitle>
                    <AlertDescription>{refineError}</AlertDescription>
                  </Alert>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">
                    {tx("在您點擊「", "Your current saved cutout remains safe until you click ")}
                    <strong className="text-foreground">
                      {tx("採用此版本", "Use This Version")}
                    </strong>
                    {tx("」前，原本的去背圖都會安全保留。", ".")}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isRefining}
                      onClick={() => setShowRefinePanel(false)}
                    >
                      {tx("收合", "Close")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={isRefining}
                      onClick={() => void handleRunCutoutRevision(activeItem)}
                      className="gap-1.5"
                    >
                      {isRefining ? (
                        <>
                          <Loader2 className="size-3.5 animate-spin" />
                          {tx("正在生成新版去背圖…", "Generating Revised Cutout…")}
                        </>
                      ) : (
                        <>
                          <RefreshCw className="size-3.5" />
                          {tx("執行微調去背", "Run Refined Cutout")}
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Side-by-Side Comparison: Previous Cutout vs. New Revised Cutout */}
            {activeItem.cutoutStatus === "done" &&
              pendingRevision &&
              activeCutoutUrl &&
              pendingCandidateUrl && (
                <div className="space-y-4 rounded-xl border-2 border-amber-500/50 bg-card p-4 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border/70 pb-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Badge className="bg-amber-500 text-white hover:bg-amber-500">
                          {tx("左右對照比較", "Side-by-Side Comparison")}
                        </Badge>
                        <h3 className="text-sm font-semibold">
                          {tx(
                            "比較修改前後去背圖並選擇要儲存的版本",
                            "Compare Cutout Versions & Select One to Save"
                          )}
                        </h3>
                      </div>
                      {(pendingRevision.instructionInput ||
                        pendingRevision.translatedRevisionEn) && (
                        <div className="space-y-0.5 text-xs text-muted-foreground">
                          {pendingRevision.instructionInput && (
                            <p>
                              <span className="font-medium text-foreground">
                                {tx("您的修改指令：", "User Instruction:")}
                              </span>{" "}
                              {pendingRevision.instructionInput}
                            </p>
                          )}
                          {pendingRevision.translatedRevisionEn && (
                            <p>
                              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                                {tx("傳送給 AI 的英文指令：", "English Prompt Sent to AI:")}
                              </span>{" "}
                              {pendingRevision.translatedRevisionEn}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="grid gap-5 md:grid-cols-2">
                    {/* Left: Previous Cutout */}
                    <div className="flex flex-col space-y-3 rounded-xl border border-border/80 bg-background/60 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary" className="text-xs">
                            {tx("修改前去背圖", "Previous")}
                          </Badge>
                          <span className="text-xs font-semibold">
                            {tx("原版本", "Previous Cutout")}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {activeItem.width && activeItem.height
                            ? `${activeItem.width}×${activeItem.height}px`
                            : "3840px"}
                        </span>
                      </div>

                      <div className="bg-checkerboard relative flex aspect-square items-center justify-center overflow-hidden rounded-lg border border-border/80">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={activeCutoutUrl}
                          alt="Previous Cutout"
                          className="max-h-full max-w-full object-contain p-3"
                        />
                      </div>

                      <Button
                        type="button"
                        variant="outline"
                        disabled={isRefining}
                        onClick={() =>
                          void handleChooseCutoutVersion(activeItem, "previous")
                        }
                        className="w-full gap-1.5"
                      >
                        <Check className="size-4" />
                        {tx("採用此版本（保留舊版）", "Use This Version")}
                      </Button>
                    </div>

                    {/* Right: New Revised Cutout */}
                    <div className="flex flex-col space-y-3 rounded-xl border-2 border-emerald-500/50 bg-emerald-500/5 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge className="bg-emerald-600 text-white hover:bg-emerald-600 text-xs">
                            {tx("修改後去背圖", "Revised")}
                          </Badge>
                          <span className="text-xs font-semibold">
                            {tx("新版結果", "New Revised Cutout")}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {pendingRevision.width}×{pendingRevision.height}px
                        </span>
                      </div>

                      <div className="bg-checkerboard relative flex aspect-square items-center justify-center overflow-hidden rounded-lg border border-emerald-500/40">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={pendingCandidateUrl}
                          alt="New Revised Cutout"
                          className="max-h-full max-w-full object-contain p-3"
                        />
                      </div>

                      <Button
                        type="button"
                        variant="default"
                        disabled={isRefining}
                        onClick={() =>
                          void handleChooseCutoutVersion(activeItem, "revised")
                        }
                        className="w-full gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="size-4" />
                        {tx("採用此版本（套用新版）", "Use This Version")}
                      </Button>
                    </div>
                  </div>
                </div>
              )}

            {/* Original vs Active Cutout Inspector */}
            <div className="grid gap-5 md:grid-cols-2">
              {/* Before: Raw Upload */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold uppercase tracking-wider text-muted-foreground">
                    {tx("原始上傳照片", "Before · Original Upload")}
                  </span>
                  <span className="font-mono text-muted-foreground">
                    {activeItem.mimeType}
                  </span>
                </div>
                <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-border/80 bg-muted/40">
                  {activeRawUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={activeRawUrl}
                      alt={activeItem.fileName}
                      className="max-h-full max-w-full object-contain p-3"
                    />
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      {tx("載入預覽中…", "Loading preview…")}
                    </span>
                  )}
                </div>
              </div>

              {/* After: 4K Transparent Cutout on Checkerboard */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold uppercase tracking-wider text-muted-foreground">
                    {tx("去背後 · 4K 透明 PNG", "After · 4K Transparent PNG Cutout")}
                  </span>
                  <Badge
                    variant="outline"
                    className="font-mono text-[10px] border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
                  >
                    {tx("長邊 3840px · RGBA 透明", "3840px Long Edge · RGBA")}
                  </Badge>
                </div>
                <div className="bg-checkerboard relative flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-border/80">
                  {activeItem.cutoutStatus === "processing" ? (
                    <div className="flex flex-col items-center gap-3 rounded-xl border border-border/70 bg-background/90 px-6 py-5 text-center shadow-lg backdrop-blur-sm">
                      <Loader2 className="size-8 animate-spin text-amber-500" />
                      <div>
                        <p className="text-sm font-semibold">
                          {tx("正在進行 4K 精準去背…", "Isolating Product at 4K…")}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {tx(
                            "鎖定保留品牌商標、半透明液體與冰塊／點心細節",
                            "Preserving brand trademark, translucent liquid & texture detail"
                          )}
                        </p>
                      </div>
                    </div>
                  ) : activeItem.cutoutStatus === "done" && activeCutoutUrl ? (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={activeCutoutUrl}
                        alt={`${activeItem.fileName} 4K transparent cutout`}
                        className="max-h-full max-w-full object-contain p-3"
                      />
                      <div className="absolute bottom-3 left-3 flex flex-wrap gap-1.5">
                        <Badge className="bg-background/90 text-foreground border border-border/80 backdrop-blur-sm">
                          3840px 4K
                        </Badge>
                        <Badge className="bg-emerald-600/90 text-white backdrop-blur-sm">
                          {tx("Logo 與外型鎖定保留", "Logo & Geometry Preserved")}
                        </Badge>
                      </div>
                    </>
                  ) : activeItem.cutoutStatus === "error" ? (
                    <div className="mx-6 max-w-sm rounded-xl border border-destructive/40 bg-background/95 p-4 text-center shadow-sm">
                      <AlertCircle className="mx-auto mb-2 size-6 text-destructive" />
                      <p className="text-sm font-semibold text-destructive">
                        {tx("去背失敗", "Cutout Failed")}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {activeItem.cutoutError ||
                          tx("發生未預期的錯誤。", "An unexpected error occurred.")}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isPreparingPassthrough}
                          className="gap-1.5"
                          onClick={() => processSingleCutout(activeItem)}
                        >
                          <RefreshCw className="size-3.5" />
                          {tx("重試去背", "Retry Cutout")}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={isPreparingPassthrough}
                          onClick={() =>
                            void handleSkipCutoutUseOriginal(activeItem)
                          }
                          className="gap-1.5 border border-emerald-500/40 bg-emerald-500/15 text-emerald-800 hover:bg-emerald-500/25 dark:text-emerald-200"
                        >
                          <FastForward className="size-3.5" />
                          {tx(
                            "原圖已去背，直接下一步",
                            "Already Transparent / Skip & Next"
                          )}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="mx-6 flex flex-col items-center gap-3 rounded-xl border border-border/70 bg-background/90 px-6 py-5 text-center shadow-sm backdrop-blur-sm">
                      <Scissors className="size-7 text-amber-500" />
                      <div className="space-y-1">
                        <p className="text-sm font-semibold">
                          {tx("準備好進行 4K AI 去背", "Ready for 4K Background Removal")}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {tx(
                            "執行 Nano Banana 精準去背以產出 3840px 透明 PNG。",
                            "Run Nano Banana isolation to generate a transparent 3840px PNG cutout."
                          )}
                        </p>
                      </div>
                      <div className="flex flex-col items-center gap-2">
                        <Button
                          size="sm"
                          disabled={isPreparingPassthrough}
                          onClick={() => processSingleCutout(activeItem)}
                          className="gap-1.5"
                        >
                          <Scissors className="size-3.5" />
                          {tx("開始 AI 4K 去背", "Remove Background (4K Cutout)")}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isPreparingPassthrough}
                          onClick={() =>
                            void handleSkipCutoutUseOriginal(activeItem)
                          }
                          className="gap-1.5 border-emerald-500/40 bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-200"
                        >
                          {isPreparingPassthrough ? (
                            <>
                              <Loader2 className="size-3.5 animate-spin" />
                              {tx("正在處理 4K 透明 PNG…", "Preparing 4K Transparent PNG…")}
                            </>
                          ) : (
                            <>
                              <FastForward className="size-3.5" />
                              {tx(
                                "原圖已去背，直接下一步",
                                "Already Transparent / Skip Cutout & Next Step"
                              )}
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Batch Queue Grid */}
      {state.items.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold">
                {tx(
                  `已上傳批次佇列 (${state.items.length})`,
                  `Uploaded Batch Queue (${state.items.length})`
                )}
              </h3>
              <Badge variant="secondary" className="text-xs">
                {tx(
                  `${completedCount}/${state.items.length} 張完成去背`,
                  `${completedCount}/${state.items.length} Cutout Done`
                )}
              </Badge>
            </div>
            <div className="flex items-center gap-2">
              {pendingCount > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isBatchRunning || anyProcessing}
                  onClick={handleBatchRemoveAll}
                  className="gap-1.5"
                >
                  {isBatchRunning ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="size-3.5 text-amber-500" />
                  )}
                  {tx(
                    `批次全部去背 (${pendingCount})`,
                    `Batch Remove All Backgrounds (${pendingCount})`
                  )}
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                className="gap-1.5"
              >
                <ImagePlus className="size-3.5" />
                {tx("新增照片", "Add More")}
              </Button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {state.items.map((item) => {
              const isSelected = activeItem?.id === item.id;
              const thumbUrl =
                item.cutoutStatus === "done" && item.cutoutBlobKey
                  ? blobUrls[item.cutoutBlobKey]
                  : blobUrls[item.rawBlobKey];

              return (
                <Card
                  key={item.id}
                  className={cn(
                    "gap-3 overflow-hidden py-3 transition-all",
                    isSelected
                      ? "border-amber-500 ring-2 ring-amber-500/20"
                      : "border-border/80 hover:border-border"
                  )}
                >
                  <CardContent className="space-y-3 px-3.5">
                    <div
                      onClick={() => updateState({ activeItemId: item.id })}
                      className={cn(
                        "relative flex aspect-[4/3] cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-border/70",
                        item.cutoutStatus === "done"
                          ? "bg-checkerboard"
                          : "bg-muted/40"
                      )}
                    >
                      {thumbUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={thumbUrl}
                          alt={item.fileName}
                          className="max-h-full max-w-full object-contain p-2"
                        />
                      ) : (
                        <Loader2 className="size-5 animate-spin text-muted-foreground" />
                      )}

                      {isSelected && (
                        <Badge className="absolute top-2 left-2 bg-amber-500 text-white hover:bg-amber-500">
                          <Star className="size-3 fill-white" />
                          {tx("目前主商品", "Active Hero")}
                        </Badge>
                      )}

                      <div className="absolute top-2 right-2">
                        {item.cutoutStatus === "done" && (
                          <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">
                            <CheckCircle2 className="size-3" />
                            {tx("4K 完成", "4K Ready")}
                          </Badge>
                        )}
                        {item.cutoutStatus === "processing" && (
                          <Badge variant="secondary" className="gap-1">
                            <Loader2 className="size-3 animate-spin" />
                            {tx("去背中", "Processing")}
                          </Badge>
                        )}
                        {item.cutoutStatus === "error" && (
                          <Badge variant="destructive">
                            {tx("失敗", "Error")}
                          </Badge>
                        )}
                        {item.cutoutStatus === "idle" && (
                          <Badge variant="outline" className="bg-background/85">
                            {tx("待處理", "Pending")}
                          </Badge>
                        )}
                      </div>
                    </div>

                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold">
                          {item.fileName}
                        </p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {item.width && item.height
                            ? `${item.width}×${item.height}px`
                            : tx("已快取於 IndexedDB", "Cached in IndexedDB")}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={() => void removeUploadedItem(item.id)}
                        aria-label={tx(`移除 ${item.fileName}`, `Remove ${item.fileName}`)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>

                    {item.cutoutError && (
                      <p className="line-clamp-2 rounded-md bg-destructive/10 px-2.5 py-1.5 text-[11px] text-destructive">
                        {item.cutoutError}
                      </p>
                    )}

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={
                          item.cutoutStatus === "done" ? "outline" : "default"
                        }
                        className="flex-1 gap-1.5 text-xs"
                        disabled={item.cutoutStatus === "processing"}
                        onClick={() => {
                          if (item.cutoutStatus === "done") {
                            updateState({ activeItemId: item.id });
                            setShowRefinePanel(true);
                          } else {
                            void processSingleCutout(item);
                          }
                        }}
                      >
                        {item.cutoutStatus === "processing" ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : item.cutoutStatus === "done" ? (
                          <Wand2 className="size-3.5" />
                        ) : item.cutoutStatus === "error" ? (
                          <RefreshCw className="size-3.5" />
                        ) : (
                          <Scissors className="size-3.5" />
                        )}
                        {item.cutoutStatus === "done"
                          ? tx("微調 / 重新去背", "Refine / Re-run")
                          : item.cutoutStatus === "error"
                            ? tx("重試去背", "Retry Cutout")
                            : tx("開始去背", "Remove Background")}
                      </Button>

                      {!isSelected && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="text-xs"
                          onClick={() => updateState({ activeItemId: item.id })}
                        >
                          {tx("設為主商品", "Use as Hero")}
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Footer Nav */}
      <div className="flex items-center justify-end border-t border-border/70 pt-4">
        <Button
          size="lg"
          onClick={() => setActiveStep(2)}
          disabled={!activeItem}
          className="gap-2"
        >
          {tx("下一步：步驟 2 · 品名與配料", "Next: Step 2 · Product Name & Ingredients")}
          <ArrowRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}
