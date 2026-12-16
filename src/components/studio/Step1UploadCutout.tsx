"use client";

import { useCallback, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Download,
  ImagePlus,
  Loader2,
  RefreshCw,
  Scissors,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  UploadCloud,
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
import { base64ToBlob } from "@/lib/storage/workspace-db";
import { cn } from "@/lib/utils";
import type { StudioController } from "@/hooks/useStudioState";
import type { RemoveBgResponse, UploadedBeverageItem } from "@/types/studio";
import { parseApiError } from "./deliverables";

interface Step1UploadCutoutProps {
  studio: StudioController;
}

export function Step1UploadCutout({ studio }: Step1UploadCutoutProps) {
  const {
    state,
    blobUrls,
    activeItem,
    addUploadedFiles,
    updateItem,
    removeUploadedItem,
    updateState,
    storeBlob,
    getBlob,
    setActiveStep,
  } = studio;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const handleFilesSelected = useCallback(
    async (fileList: FileList | File[]) => {
      setGlobalError(null);
      const files = Array.from(fileList);
      if (files.length === 0) return;
      try {
        await addUploadedFiles(files);
      } catch (err) {
        setGlobalError(
          err instanceof Error ? err.message : "Failed to cache uploaded files."
        );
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

        const res = await fetch("/api/ai/remove-bg", {
          method: "POST",
          body: formData,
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

        updateItem(item.id, {
          cutoutBlobKey,
          cutoutStatus: "done",
          cutoutError: undefined,
          width: data.width,
          height: data.height,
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
    [getBlob, storeBlob, updateItem]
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

  const activeRawUrl = activeItem ? blobUrls[activeItem.rawBlobKey] : undefined;
  const activeCutoutUrl =
    activeItem?.cutoutBlobKey ? blobUrls[activeItem.cutoutBlobKey] : undefined;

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
              4K Transparent Cutout · 3840px
            </Badge>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">
            Batch Upload &amp; 4K Background Removal
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Upload one or multiple beverage photos. Every photo is cached
            immediately in local IndexedDB and isolated into a crisp 3840px
            transparent PNG while preserving 100% of original brand logos, cup
            geometry, liquid texture, and ice cubes.
          </p>
        </div>

        <Button
          onClick={() => setActiveStep(2)}
          disabled={!activeItem}
          className="gap-2"
        >
          Continue to Step 2
          <ArrowRight className="size-4" />
        </Button>
      </div>

      {globalError && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>Upload Error</AlertTitle>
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
              Drag &amp; drop beverage photos here, or click to browse
            </p>
            <p className="text-xs text-muted-foreground">
              Supports simultaneous multi-file batch upload (PNG, JPG, WebP) ·
              Auto-cached in browser IndexedDB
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
              Select Beverage Photos
            </Button>
            {state.items.length > 0 && pendingCount > 0 && (
              <Button
                type="button"
                variant="secondary"
                onClick={handleBatchRemoveAll}
                disabled={isBatchRunning || anyProcessing}
                className="gap-2 border border-amber-500/30 bg-amber-500/15 text-amber-800 hover:bg-amber-500/25 dark:text-amber-200"
              >
                {isBatchRunning ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Sparkles className="size-4" />
                )}
                Batch Remove All Backgrounds ({pendingCount})
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Active Hero Before / After Inspector */}
      {activeItem && (
        <Card className="overflow-hidden border-border/80 bg-card/90 shadow-sm">
          <CardHeader className="border-b border-border/70 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Star className="size-4 fill-amber-500 text-amber-500" />
                  <CardTitle className="text-base">
                    Active Hero Beverage Inspector
                  </CardTitle>
                  <Badge variant="outline" className="font-mono text-[11px]">
                    {activeItem.fileName}
                  </Badge>
                </div>
                <CardDescription className="mt-1">
                  This beverage cup will be used as the hero subject across
                  Steps 2–7.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {activeItem.cutoutStatus === "done" && (
                  <>
                    <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">
                      <ShieldCheck className="size-3.5" />
                      Logo &amp; Geometry Preserved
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
                      Download 4K Cutout
                    </Button>
                  </>
                )}
                <Button
                  size="sm"
                  variant={
                    activeItem.cutoutStatus === "done" ? "outline" : "default"
                  }
                  disabled={activeItem.cutoutStatus === "processing"}
                  onClick={() => processSingleCutout(activeItem)}
                  className="gap-1.5"
                >
                  {activeItem.cutoutStatus === "processing" ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      Removing Background…
                    </>
                  ) : activeItem.cutoutStatus === "done" ? (
                    <>
                      <RefreshCw className="size-3.5" />
                      Re-run 4K Cutout
                    </>
                  ) : (
                    <>
                      <Scissors className="size-3.5" />
                      Remove Background (4K Cutout)
                    </>
                  )}
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="grid gap-5 pt-6 md:grid-cols-2">
            {/* Before: Raw Upload */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold uppercase tracking-wider text-muted-foreground">
                  Before · Original Upload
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
                    Loading preview…
                  </span>
                )}
              </div>
            </div>

            {/* After: 4K Transparent Cutout on Checkerboard */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold uppercase tracking-wider text-muted-foreground">
                  After · 4K Transparent PNG Cutout
                </span>
                <Badge
                  variant="outline"
                  className="font-mono text-[10px] border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
                >
                  3840px Long Edge · RGBA
                </Badge>
              </div>
              <div className="bg-checkerboard relative flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-border/80">
                {activeItem.cutoutStatus === "processing" ? (
                  <div className="flex flex-col items-center gap-3 rounded-xl border border-border/70 bg-background/90 px-6 py-5 text-center shadow-lg backdrop-blur-sm">
                    <Loader2 className="size-8 animate-spin text-amber-500" />
                    <div>
                      <p className="text-sm font-semibold">
                        Isolating Beverage Cup at 4K…
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Preserving brand trademark, translucent liquid &amp; ice
                        detail
                      </p>
                    </div>
                  </div>
                ) : activeItem.cutoutStatus === "done" && activeCutoutUrl ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={activeCutoutUrl}
                      alt={`${activeItem.fileName} 4K transparent cutout`}
                      className="max-h-full max-w-full object-contain p-3 drop-shadow-md"
                    />
                    <div className="absolute bottom-3 left-3 flex flex-wrap gap-1.5">
                      <Badge className="bg-background/90 text-foreground border border-border/80 backdrop-blur-sm">
                        3840px 4K
                      </Badge>
                      <Badge className="bg-emerald-600/90 text-white backdrop-blur-sm">
                        Logo &amp; Geometry Preserved
                      </Badge>
                    </div>
                  </>
                ) : activeItem.cutoutStatus === "error" ? (
                  <div className="mx-6 max-w-sm rounded-xl border border-destructive/40 bg-background/95 p-4 text-center shadow-sm">
                    <AlertCircle className="mx-auto mb-2 size-6 text-destructive" />
                    <p className="text-sm font-semibold text-destructive">
                      Cutout Failed
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {activeItem.cutoutError || "An unexpected error occurred."}
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-3 gap-1.5"
                      onClick={() => processSingleCutout(activeItem)}
                    >
                      <RefreshCw className="size-3.5" />
                      Retry Cutout
                    </Button>
                  </div>
                ) : (
                  <div className="mx-6 flex flex-col items-center gap-3 rounded-xl border border-border/70 bg-background/90 px-6 py-5 text-center shadow-sm backdrop-blur-sm">
                    <Scissors className="size-7 text-amber-500" />
                    <div className="space-y-1">
                      <p className="text-sm font-semibold">
                        Ready for 4K Background Removal
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Run Nano Banana isolation to generate a transparent
                        3840px PNG cutout.
                      </p>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => processSingleCutout(activeItem)}
                      className="gap-1.5"
                    >
                      <Scissors className="size-3.5" />
                      Remove Background (4K Cutout)
                    </Button>
                  </div>
                )}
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
                Uploaded Batch Queue ({state.items.length})
              </h3>
              <Badge variant="secondary" className="text-xs">
                {completedCount}/{state.items.length} Cutout Done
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
                  Batch Remove All Backgrounds ({pendingCount})
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                className="gap-1.5"
              >
                <ImagePlus className="size-3.5" />
                Add More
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
                          Active Hero
                        </Badge>
                      )}

                      <div className="absolute top-2 right-2">
                        {item.cutoutStatus === "done" && (
                          <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">
                            <CheckCircle2 className="size-3" />
                            4K Ready
                          </Badge>
                        )}
                        {item.cutoutStatus === "processing" && (
                          <Badge variant="secondary" className="gap-1">
                            <Loader2 className="size-3 animate-spin" />
                            Processing
                          </Badge>
                        )}
                        {item.cutoutStatus === "error" && (
                          <Badge variant="destructive">Error</Badge>
                        )}
                        {item.cutoutStatus === "idle" && (
                          <Badge variant="outline" className="bg-background/85">
                            Pending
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
                            : "Cached in IndexedDB"}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={() => void removeUploadedItem(item.id)}
                        aria-label={`Remove ${item.fileName}`}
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
                        onClick={() => void processSingleCutout(item)}
                      >
                        {item.cutoutStatus === "processing" ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : item.cutoutStatus === "error" ? (
                          <RefreshCw className="size-3.5" />
                        ) : (
                          <Scissors className="size-3.5" />
                        )}
                        {item.cutoutStatus === "done"
                          ? "Re-run Cutout"
                          : item.cutoutStatus === "error"
                            ? "Retry Cutout"
                            : "Remove Background"}
                      </Button>

                      {!isSelected && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="text-xs"
                          onClick={() => updateState({ activeItemId: item.id })}
                        >
                          Use as Hero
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
          Next: Step 2 · Drink Name &amp; Ingredients
          <ArrowRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}
