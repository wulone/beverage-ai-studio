"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  Check,
  CheckCircle2,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  Scissors,
  ShieldCheck,
  Sparkles,
  Video,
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
import { formatBytes } from "@/lib/storage/workspace-db";
import { useUiLocale } from "@/lib/i18n/ui-locale";
import {
  PROMO_LANGUAGE_OPTIONS,
  getPromoLanguageTag,
  normalizePromoLanguage,
  resolveActiveSocialCaption,
  resolveExportProductTitle,
} from "@/lib/studio/language-utils";
import { cn } from "@/lib/utils";
import type { StudioController } from "@/hooks/useStudioState";
import type {
  DeliverableKey,
  DeliverableSpec,
  ExportedDriveSubfolder,
  ExportItemProgress,
  ExportStreamEvent,
} from "@/types/studio";
import {
  CLIENT_DELIVERABLE_SPECS,
  DEFAULT_DRIVE_FOLDER_ID,
  getTodayDateYYYYMMDD,
  parseApiError,
  previewDeliverableFileName,
} from "./deliverables";

interface DriveAuthStatusDTO {
  oauthConfigured: boolean;
  personalConnected: boolean;
  tokenExpired?: boolean;
  tokenError?: string | null;
  serviceAccountAvailable: boolean;
  activeMode: "personal_oauth" | "service_account" | "none";
  redirectUri: string | null;
}

interface Step7ExportDriveProps {
  studio: StudioController;
}

function buildInitialProgress(): ExportItemProgress[] {
  return CLIENT_DELIVERABLE_SPECS.map((spec) => ({
    key: spec.key,
    status: "pending",
  }));
}

function computeOverallPercent(items: ExportItemProgress[]): number {
  if (items.length === 0) return 0;
  let score = 0;
  for (const item of items) {
    if (item.status === "done" || item.status === "error") {
      score += 1;
    } else if (item.status === "uploading") {
      score += 0.65;
    } else if (item.status === "processing") {
      score += 0.3;
    }
  }
  return Math.round((score / items.length) * 100);
}

export function Step7ExportDrive({ studio }: Step7ExportDriveProps) {
  const { isZh, tx } = useUiLocale();
  const {
    state,
    activeItem,
    selectedVariant,
    updateState,
    getBlob,
    setActiveStep,
    syncProjectToVps,
  } = studio;

  const [folderId, setFolderId] = useState(DEFAULT_DRIVE_FOLDER_ID);
  const [isExporting, setIsExporting] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [completedFolderUrl, setCompletedFolderUrl] = useState<string | null>(
    null
  );
  const [createdSubfolder, setCreatedSubfolder] =
    useState<ExportedDriveSubfolder | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<DeliverableKey | null>(
    null
  );
  const [driveAuth, setDriveAuth] = useState<DriveAuthStatusDTO | null>(null);
  const [copiedCaption, setCopiedCaption] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadDriveStatus() {
      try {
        const res = await fetch("/api/auth/google/status", {
          cache: "no-store",
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as DriveAuthStatusDTO;
        if (!cancelled) {
          setDriveAuth(data);
        }
      } catch {
        // Non-fatal status check error
      }
    }
    void loadDriveStatus();
    return () => {
      cancelled = true;
    };
  }, []);

  const todayStr = useMemo(() => getTodayDateYYYYMMDD(), []);
  const posterLanguage = useMemo(
    () => normalizePromoLanguage(state.posterLanguage),
    [state.posterLanguage]
  );
  const activeLanguageTag = useMemo(
    () => getPromoLanguageTag(posterLanguage),
    [posterLanguage]
  );
  const sanitizedName = useMemo(
    () => resolveExportProductTitle(state),
    [state]
  );
  const activeSocialCaption = useMemo(
    () => resolveActiveSocialCaption(state.copyPrompt, posterLanguage),
    [posterLanguage, state.copyPrompt]
  );

  const progressMap = useMemo(() => {
    const map = new Map<DeliverableKey, ExportItemProgress>();
    for (const item of state.exportProgress) {
      map.set(item.key, item);
    }
    return map;
  }, [state.exportProgress]);

  if (!state.masterLocked || !selectedVariant) {
    return (
      <Card className="border-amber-500/40 bg-card/90">
        <CardContent className="flex flex-col items-center justify-center gap-4 py-14 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-amber-500/15 text-amber-500">
            <Lock className="size-6" />
          </div>
          <div className="max-w-md space-y-1">
            <h3 className="text-base font-semibold">
              {tx(
                "步驟 7 尚未解鎖：請先鎖定 4K 母圖",
                "Step 7 Locked Until 4K Master Is Finalized"
              )}
            </h3>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {tx(
                "請先在步驟 5 鎖定您偏好的 4K 母圖版本，再執行 12 種平台規格無損智慧裁切與 Google Drive 自動上傳。",
                "Lock your chosen 4K Master Variant in Step 5 first before running the 12-format smart crop & Google Drive auto-upload pipeline."
              )}
            </p>
          </div>
          <Button onClick={() => setActiveStep(5)} className="gap-2">
            <ArrowLeft className="size-4" />
            {tx("返回步驟 5", "Return to Step 5")}
          </Button>
        </CardContent>
      </Card>
    );
  }

  const normalizedFolderId = folderId.trim() || DEFAULT_DRIVE_FOLDER_ID;
  const activeSubfolder = createdSubfolder ?? state.lastExportedFolder ?? null;
  const liveFolderUrl =
    activeSubfolder?.folderUrl ||
    completedFolderUrl ||
    `https://drive.google.com/drive/folders/${normalizedFolderId}`;

  const doneCount = state.exportProgress.filter(
    (i) => i.status === "done"
  ).length;
  const errorCount = state.exportProgress.filter(
    (i) => i.status === "error"
  ).length;
  const overallPercent = computeOverallPercent(
    state.exportProgress.length > 0
      ? state.exportProgress
      : buildInitialProgress()
  );

  const hasCutout = Boolean(
    activeItem?.cutoutStatus === "done" && activeItem.cutoutBlobKey
  );
  const cutoutKey = hasCutout
    ? activeItem?.cutoutBlobKey
    : activeItem?.rawBlobKey;
  const hasVideo = Boolean(
    state.video?.status === "done" && state.video.videoBlobKey
  );

  const handleProcessAndUpload = async () => {
    setIsExporting(true);
    setExportError(null);
    setCompletedFolderUrl(null);
    setCreatedSubfolder(null);

    const initial = buildInitialProgress();
    updateState({ exportProgress: initial, lastExportedFolder: null });

    try {
      const masterBlob = await getBlob(selectedVariant.imageBlobKey);
      if (!masterBlob) {
        throw new Error(
          "Locked 4K Master Graphic blob was not found in IndexedDB."
        );
      }

      const cutoutBlob = cutoutKey ? await getBlob(cutoutKey) : null;
      const effectiveCutout = cutoutBlob ?? masterBlob;

      const formData = new FormData();
      formData.append(
        "cutoutImage",
        new File([effectiveCutout], "cutout_4k.png", {
          type: effectiveCutout.type || "image/png",
        })
      );
      formData.append(
        "masterImage",
        new File([masterBlob], "master_4k.png", {
          type: masterBlob.type || "image/png",
        })
      );

      if (hasVideo && state.video?.videoBlobKey) {
        const videoBlob = await getBlob(state.video.videoBlobKey);
        if (videoBlob) {
          formData.append(
            "videoFile",
            new File([videoBlob], "commercial_5s.mp4", {
              type: videoBlob.type || "video/mp4",
            })
          );
        }
      }

      formData.append("drinkName", sanitizedName);
      formData.append("folderId", normalizedFolderId);
      formData.append("dateStr", todayStr);

      const res = await fetch("/api/drive/upload", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        throw new Error(await parseApiError(res));
      }

      if (!res.body) {
        throw new Error("Server did not return a readable NDJSON stream.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const applyEvent = (event: ExportStreamEvent) => {
        if (event.type === "folder") {
          setCreatedSubfolder(event.folder);
          setCompletedFolderUrl(event.folder.folderUrl);
          updateState({ lastExportedFolder: event.folder });
        } else if (event.type === "progress") {
          updateState((prev) => {
            const existing =
              prev.exportProgress.length > 0
                ? prev.exportProgress
                : buildInitialProgress();
            const found = existing.some((it) => it.key === event.item.key);
            const next = found
              ? existing.map((it) =>
                  it.key === event.item.key ? event.item : it
                )
              : [...existing, event.item];
            return { ...prev, exportProgress: next };
          });
        } else if (event.type === "complete") {
          const finalSubfolder: ExportedDriveSubfolder | undefined =
            event.folderId && event.folderName
              ? {
                  folderId: event.folderId,
                  folderName: event.folderName,
                  folderUrl: event.folderUrl,
                  version: event.version ?? 0,
                }
              : undefined;
          if (finalSubfolder) {
            setCreatedSubfolder(finalSubfolder);
          }
          setCompletedFolderUrl(event.folderUrl);
          updateState({
            exportProgress: event.items,
            ...(finalSubfolder ? { lastExportedFolder: finalSubfolder } : {}),
          });
          void syncProjectToVps("step7_export", {
            exportProgress: event.items,
            ...(finalSubfolder ? { lastExportedFolder: finalSubfolder } : {}),
          });
        } else if (event.type === "error") {
          setExportError(event.message);
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          try {
            const event = JSON.parse(line) as ExportStreamEvent;
            applyEvent(event);
          } catch {
            // Ignore malformed NDJSON fragments
          }
        }
      }

      // Flush remaining buffered line
      const remaining = buffer.trim();
      if (remaining) {
        try {
          const event = JSON.parse(remaining) as ExportStreamEvent;
          applyEvent(event);
        } catch {
          // Ignore
        }
      }
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : "Smart crop and Google Drive upload failed."
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadAllZip = async () => {
    setIsZipping(true);
    setExportError(null);

    try {
      const masterBlob = await getBlob(selectedVariant.imageBlobKey);
      if (!masterBlob) {
        throw new Error(
          "Locked 4K Master Graphic blob was not found in IndexedDB."
        );
      }

      const cutoutBlob = cutoutKey ? await getBlob(cutoutKey) : null;
      const effectiveCutout = cutoutBlob ?? masterBlob;

      const resolvedVersion =
        state.exportProgress.find((p) => typeof p.version === "number")
          ?.version ?? 0;

      const formData = new FormData();
      formData.append(
        "cutoutImage",
        new File([effectiveCutout], "cutout_4k.png", {
          type: effectiveCutout.type || "image/png",
        })
      );
      formData.append(
        "masterImage",
        new File([masterBlob], "master_4k.png", {
          type: masterBlob.type || "image/png",
        })
      );

      if (hasVideo && state.video?.videoBlobKey) {
        const videoBlob = await getBlob(state.video.videoBlobKey);
        if (videoBlob) {
          formData.append(
            "videoFile",
            new File([videoBlob], "commercial_5s.mp4", {
              type: videoBlob.type || "video/mp4",
            })
          );
        }
      }

      formData.append("drinkName", sanitizedName);
      formData.append("dateStr", todayStr);
      formData.append("version", String(resolvedVersion));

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
      const count = hasVideo ? 12 : 11;
      a.download = `${todayStr} - ${sanitizedName} - All ${count} Deliverables - V${resolvedVersion}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : "Failed to build and download .ZIP archive."
      );
    } finally {
      setIsZipping(false);
    }
  };

  const handleLocalDownload = async (spec: DeliverableSpec) => {
    setDownloadingKey(spec.key);
    setExportError(null);

    try {
      // Video downloads directly from IndexedDB
      if (spec.kind === "video") {
        if (!state.video?.videoBlobKey) return;
        const blob = await getBlob(state.video.videoBlobKey);
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = previewDeliverableFileName(
          todayStr,
          sanitizedName,
          spec.key,
          spec.ext,
          progressMap.get(spec.key)?.version ?? 0
        );
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return;
      }

      const masterBlob = await getBlob(selectedVariant.imageBlobKey);
      if (!masterBlob) {
        throw new Error("Locked 4K Master image blob not found.");
      }

      const formData = new FormData();
      formData.append(
        "masterImage",
        new File([masterBlob], "master_4k.png", {
          type: masterBlob.type || "image/png",
        })
      );

      if (cutoutKey) {
        const cutoutBlob = await getBlob(cutoutKey);
        if (cutoutBlob) {
          formData.append(
            "cutoutImage",
            new File([cutoutBlob], "cutout_4k.png", {
              type: cutoutBlob.type || "image/png",
            })
          );
        }
      }

      formData.append("key", spec.key);
      formData.append("drinkName", sanitizedName);

      const res = await fetch("/api/export/download-crop", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        throw new Error(await parseApiError(res));
      }

      const pngBlob = await res.blob();
      const url = URL.createObjectURL(pngBlob);
      const a = document.createElement("a");
      a.href = url;
      a.download =
        progressMap.get(spec.key)?.fileName ||
        previewDeliverableFileName(
          todayStr,
          sanitizedName,
          spec.key,
          spec.ext,
          0
        );
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : `Failed to download ${spec.key}.`
      );
    } finally {
      setDownloadingKey(null);
    }
  };

  const renderStatusBadge = (
    item: ExportItemProgress | undefined,
    spec: DeliverableSpec
  ) => {
    const status = item?.status ?? "pending";
    switch (status) {
      case "processing":
        return (
          <Badge className="gap-1 bg-amber-500/15 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300">
            <Scissors className="size-3 animate-pulse" />
            {tx("裁切中", "Cropping")}
          </Badge>
        );
      case "uploading":
        return (
          <Badge className="gap-1 bg-sky-500/15 text-sky-700 hover:bg-sky-500/15 dark:text-sky-300">
            <Loader2 className="size-3 animate-spin" />
            {tx("上傳中", "Uploading")}
          </Badge>
        );
      case "done":
        return (
          <Badge className="gap-1 bg-emerald-600 text-white hover:bg-emerald-600">
            <CheckCircle2 className="size-3" />
            {tx("已完成", "Done")}
          </Badge>
        );
      case "error":
        return (
          <Badge variant="destructive" className="gap-1">
            <AlertCircle className="size-3" />
            {spec.kind === "video" && !hasVideo
              ? tx("已略過", "Skipped")
              : tx("錯誤", "Error")}
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="text-muted-foreground">
            {tx("待處理", "Pending")}
          </Badge>
        );
    }
  };

  const showCompleteBanner =
    !isExporting &&
    (Boolean(activeSubfolder) || Boolean(completedFolderUrl) || doneCount > 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs">
              STEP 07
            </Badge>
            <Badge className="bg-amber-500/15 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300">
              {tx("12 格式無損裁切 · 自動建立版本子資料夾同步", "12-Format Smart Crop · Auto-Versioned Subfolder Sync")}
            </Badge>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">
            {tx("全平台智慧裁切與 Google Drive 自動歸檔", "Smart Crop All Formats & Google Drive Auto-Upload")}
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {tx("由已鎖定的 4K 母圖無損中央裁切產出 POS、Letter 列印、官網、社群與外送平台共 11 款圖片 ＋ 5 秒影音，並於 Google Drive 自動建立專屬版本子資料夾（", "Losslessly center-crop your locked 4K Master across POS, US Letter print, web banners, social media, and delivery platforms, then auto-create a dedicated versioned subfolder (")}
            <code className="font-mono text-xs">
              YYYY-MM-DD - [Name] - V[N]
            </code>
            {tx("）整齊歸檔全部 12 份交付檔。", ") inside Google Drive and upload all 12 deliverables cleanly inside it.")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            size="lg"
            variant="outline"
            disabled={isZipping || isExporting}
            onClick={() => void handleDownloadAllZip()}
            className="gap-2 border-amber-500/40 bg-amber-500/10 text-amber-800 hover:bg-amber-500/20 dark:text-amber-200"
          >
            {isZipping ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                {tx(
                  `正在打包 ${hasVideo ? "12" : "11"} 個檔案 (.ZIP)…`,
                  `Packaging ${hasVideo ? "12" : "11"} Files (.ZIP)…`
                )}
              </>
            ) : (
              <>
                <Archive className="size-4" />
                {tx(
                  `一鍵下載全部 .ZIP（${hasVideo ? "12 檔" : "11 圖"}）`,
                  `Download All as .ZIP (${hasVideo ? "12 Files" : "11 Images"})`
                )}
              </>
            )}
          </Button>

          <Button
            size="lg"
            disabled={isExporting || isZipping}
            onClick={() => void handleProcessAndUpload()}
            className="gap-2 bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm"
          >
            {isExporting ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                {tx(
                  `裁切與上傳中 (${overallPercent}%)…`,
                  `Processing & Uploading (${overallPercent}%)…`
                )}
              </>
            ) : (
              <>
                <CloudUpload className="size-4" />
                {tx("智慧裁切並上傳至 Google Drive", "Smart Crop All & Upload to Google Drive")}
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Completion Success Banner */}
      {showCompleteBanner && (
        <Alert className="border-emerald-500/50 bg-emerald-500/10">
          <CheckCircle2 className="size-5 text-emerald-600 dark:text-emerald-400" />
          <AlertTitle className="text-base font-semibold text-emerald-800 dark:text-emerald-200">
            {tx(
              `Google Drive 交付完成 — 已上傳 ${doneCount} / ${CLIENT_DELIVERABLE_SPECS.length} 份檔案`,
              `Google Drive Delivery Complete — ${doneCount} / ${CLIENT_DELIVERABLE_SPECS.length} Deliverables Uploaded`
            )}
          </AlertTitle>
          <AlertDescription className="mt-1.5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              {activeSubfolder && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-emerald-900 dark:text-emerald-100">
                  <span className="font-medium">
                    {tx("已建立版本子資料夾：", "Created Subfolder:")}
                  </span>
                  <code className="rounded border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-xs font-semibold">
                    {activeSubfolder.folderName}
                  </code>
                </div>
              )}
              <span className="block text-xs text-emerald-900/80 dark:text-emerald-200/80">
                {errorCount > 0
                  ? tx(
                      `已有 ${doneCount} 份檔案成功歸檔至專屬版本子資料夾（另有 ${errorCount} 筆略過或失敗，請檢視下方清單）。`,
                      `${doneCount} files uploaded cleanly inside the dedicated versioned subfolder (${errorCount} skipped or errored — inspect rows below).`
                    )
                  : tx(
                      `全部 ${doneCount} 份商業素材皆已無損裁切並整齊歸檔至專屬版本子資料夾。`,
                      `All ${doneCount} commercial deliverables were losslessly rendered and archived inside the dedicated versioned subfolder.`
                    )}
              </span>
            </div>
            <Button
              asChild
              size="sm"
              className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
            >
              <a
                href={liveFolderUrl}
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

      {exportError && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>{tx("匯出流程發生錯誤", "Export Pipeline Error")}</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span className="break-words">{exportError}</span>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild size="sm" variant="outline" className="gap-1.5 bg-background text-foreground">
                <a href="/api/auth/google">
                  <Link2 className="size-3.5" />
                  {tx("重新連結個人 Drive", "Reconnect Personal Drive")}
                </a>
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleProcessAndUpload()}
                className="gap-1.5 bg-background text-foreground"
              >
                <RefreshCw className="size-3.5" />
                {tx("重試上傳", "Retry Upload")}
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {/* Drive Folder Target & Live Naming Convention Card */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="border-border/80 bg-card/90 shadow-xs">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <HardDrive className="size-4 text-amber-500" />
                {tx("Google Drive 母資料夾設定", "Parent Google Drive Folder")}
              </CardTitle>
              {driveAuth?.tokenExpired ? (
                <Badge variant="destructive" className="gap-1 text-[10px]">
                  <AlertCircle className="size-3" />
                  {tx("授權已過期 (需重連)", "Token Expired (Reconnect)")}
                </Badge>
              ) : driveAuth?.personalConnected ? (
                <Badge className="gap-1 bg-emerald-600 text-[10px] text-white hover:bg-emerald-600">
                  <ShieldCheck className="size-3" />
                  {tx("已連結個人 Drive", "Personal Drive Connected")}
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="gap-1 border-amber-500/40 text-[10px] text-amber-700 dark:text-amber-300"
                >
                  {tx("尚未連結個人 Drive", "Personal Drive Disconnected")}
                </Badge>
              )}
            </div>
            <CardDescription className="text-xs">
              {driveAuth?.tokenExpired
                ? tx(
                    "個人 Google Drive 授權已過期（invalid_grant）。請點擊下方「重新連結個人 Drive」重新授權；若 Google Cloud 專案仍在「測試中」狀態，建議改為「正式發布」避免每 7 天過期。",
                    "Personal Google Drive authorization expired (invalid_grant). Tap Reconnect Personal Drive below. (Publish your Google Cloud OAuth app to 'In Production' to avoid 7-day token expiry.)"
                  )
                : driveAuth?.personalConnected
                  ? tx(
                      "目前使用您的個人 Google 帳號（OAuth 2.0）上傳。每次匯出皆會於此母資料夾內建立全新版本子資料夾。",
                      "Uploading as your personal Google account (OAuth 2.0). A fresh versioned subfolder is created inside this parent folder for each export batch."
                    )
                  : driveAuth?.serviceAccountAvailable
                    ? tx(
                        "尚未連結個人 Google Drive（目前為服務帳號備援模式）。請連結個人帳號以上傳至個人 @gmail.com 雲端資料夾。",
                        "Personal Drive not connected (Service Account fallback active). Connect your personal Google account to upload into personal @gmail.com folders."
                      )
                    : tx(
                        "請連結您的個人 Google Drive（OAuth 2.0）以直接上傳交付檔案。",
                        "Connect your personal Google Drive account (OAuth 2.0) to upload deliverables directly."
                      )}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {/* Personal Google Drive OAuth 2.0 Connection Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 bg-muted/35 p-2.5">
              <div className="space-y-0.5 text-xs">
                <p className="font-medium text-foreground">
                  {driveAuth?.tokenExpired
                    ? tx("個人 Google Drive 授權已過期", "Personal Google Drive Token Expired")
                    : driveAuth?.personalConnected
                      ? tx("個人 Google Drive OAuth 2.0 已啟用", "Personal Google Drive OAuth 2.0 Active")
                      : tx("個人 Google Drive OAuth 2.0 授權", "Personal Google Drive OAuth 2.0")}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {driveAuth?.tokenExpired
                    ? tx(
                        "請重新登入 Google 帳號以取得最新授權權杖（更新後免重啟立即生效）。",
                        "Sign in again to issue a fresh OAuth token (applies immediately with no server restart)."
                      )
                    : driveAuth?.personalConnected
                      ? tx(
                          "Refresh Token 已安全寫入伺服器 .env.local 並即時生效。",
                          "Refresh token stored in .env.local and active in memory."
                        )
                      : driveAuth && !driveAuth.oauthConfigured
                        ? tx(
                            "請先於伺服器 .env.local 設定 GOOGLE_CLIENT_ID、GOOGLE_CLIENT_SECRET 與 GOOGLE_REDIRECT_URI。",
                            "Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET & GOOGLE_REDIRECT_URI in .env.local first."
                          )
                        : tx(
                          "完成離線授權後，系統即可使用您的個人雲端空間配額直接上傳。",
                          "Authorize offline access so uploads use your personal Drive quota."
                        )}
                </p>
              </div>
              <Button
                asChild
                size="sm"
                variant={driveAuth?.personalConnected ? "outline" : "default"}
                className="gap-1.5 text-xs"
              >
                <a href="/api/auth/google">
                  <Link2 className="size-3.5" />
                  {driveAuth?.personalConnected
                    ? tx("重新連結個人 Drive", "Reconnect Personal Google Drive")
                    : tx("連結個人 Google Drive", "Connect Personal Google Drive")}
                </a>
              </Button>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="drive-folder-id" className="text-xs font-medium">
                {tx("母資料夾 ID（選填覆寫）", "Parent Google Drive Folder ID (Optional Override)")}
              </Label>
              <div className="flex gap-2">
                <Input
                  id="drive-folder-id"
                  value={folderId}
                  onChange={(e) => setFolderId(e.target.value)}
                  disabled={isExporting}
                  className="font-mono text-xs"
                  placeholder={DEFAULT_DRIVE_FOLDER_ID}
                />
                {folderId !== DEFAULT_DRIVE_FOLDER_ID && (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => setFolderId(DEFAULT_DRIVE_FOLDER_ID)}
                    title={tx("重設為預設資料夾 ID", "Reset to default folder ID")}
                  >
                    <RotateCcw className="size-3.5" />
                  </Button>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground">
                {tx("本次包含素材：", "Included assets: ")}
                <strong className="text-foreground">
                  {hasVideo
                    ? tx("11 款圖片 ＋ 5 秒影音（12/12）", "11 Images + 5s Video (12/12)")
                    : tx("11 款圖片（步驟 6 尚未生成影音）", "11 Images (Video not generated in Step 6)")}
                </strong>
              </span>
              <a
                href={liveFolderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-amber-600 hover:underline dark:text-amber-400"
              >
                {activeSubfolder
                  ? tx(`開啟 ${activeSubfolder.folderName}`, `Open ${activeSubfolder.folderName}`)
                  : tx("開啟母資料夾", "Open Parent Folder")}
                <ExternalLink className="size-3" />
              </a>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80 bg-card/90 shadow-xs">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Sparkles className="size-4 text-amber-500" />
                {tx("自動版本子資料夾與語言標籤命名", "Auto-Versioned Subfolder & Language Tagging")}
              </CardTitle>
              <div className="flex items-center gap-1.5">
                <Badge className="bg-amber-600 font-mono text-[10px] text-white hover:bg-amber-600">
                  {activeLanguageTag}
                </Badge>
                <Badge
                  variant="secondary"
                  className="text-[10px] text-emerald-700 dark:text-emerald-300"
                >
                  V0 → V1 → V2
                </Badge>
              </div>
            </div>
            <CardDescription className="text-xs">
              {tx("子資料夾格式：", "Subfolder: ")}
              <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                YYYY-MM-DD - [Product Name] {activeLanguageTag} - V[N]/
              </code>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {/* Quick Export Language Tag Switcher */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground">
                {tx("匯出語言標籤：", "Export Tag:")}
              </span>
              {PROMO_LANGUAGE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isExporting || isZipping}
                  onClick={() => updateState({ posterLanguage: opt.id })}
                  className={cn(
                    "rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold transition-colors cursor-pointer",
                    posterLanguage === opt.id
                      ? "border-amber-600 bg-amber-600 text-white"
                      : "border-border/80 bg-background text-muted-foreground hover:border-amber-500/50 hover:text-foreground"
                  )}
                >
                  {opt.exportTag} {opt.shortLabel}
                </button>
              ))}
            </div>

            <div className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/[0.05] px-3.5 py-2.5">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {activeSubfolder
                    ? tx("最新建立的雲端版本子資料夾", "Latest Created Drive Subfolder")
                    : tx("下一個版本子資料夾預覽", "Next Subfolder Preview")}
                </p>
                <p className="mt-0.5 break-all font-mono text-xs font-semibold text-amber-700 dark:text-amber-300">
                  {activeSubfolder
                    ? `${activeSubfolder.folderName}/`
                    : `${todayStr} - ${sanitizedName} - V0/`}
                </p>
              </div>
              <div className="border-t border-amber-500/20 pt-2">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {tx("子資料夾內檔名預覽", "File Inside Subfolder Preview")}
                </p>
                <p className="mt-0.5 break-all font-mono text-xs font-semibold text-foreground">
                  {previewDeliverableFileName(
                    todayStr,
                    sanitizedName,
                    "Clover Pos",
                    "png",
                    activeSubfolder?.version ?? 0
                  )}
                </p>
              </div>
              {activeSocialCaption && (
                <div className="border-t border-amber-500/20 pt-2 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {tx("搭配社群貼文文案", "Matching Social Caption")} ({activeLanguageTag})
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(
                            activeSocialCaption
                          );
                          setCopiedCaption(true);
                          setTimeout(() => setCopiedCaption(false), 1800);
                        } catch {
                          // ignore
                        }
                      }}
                      className="h-5 gap-1 px-1.5 text-[10px]"
                    >
                      {copiedCaption ? (
                        <>
                          <Check className="size-3 text-emerald-500" />
                          {tx("已複製", "Copied")}
                        </>
                      ) : (
                        <>
                          <Copy className="size-3" />
                          {tx("複製貼文", "Copy Caption")}
                        </>
                      )}
                    </Button>
                  </div>
                  <p className="whitespace-pre-line text-[11px] leading-relaxed text-foreground/90">
                    {activeSocialCaption}
                  </p>
                </div>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {tx("上傳前伺服器會先查詢雲端既有 ", "Before uploading, the server inspects the parent Drive folder for existing ")}
              <code className="font-mono">V*</code>
              {tx(
                " 子資料夾，自動遞增建立下一個不重複版本資料夾並上傳全部 12 份檔案，絕不覆蓋舊版本。",
                " subfolders, creates the next unused versioned subfolder, and uploads all 12 files neatly inside it."
              )}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Live Overall Progress Bar */}
      {(isExporting || state.exportProgress.length > 0) && (
        <Card className="border-border/80 bg-card/90 py-4 shadow-xs">
          <CardContent className="space-y-2.5 px-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">
                  {isExporting
                    ? tx("即時智慧裁切與 Google Drive 上傳進度", "Live Smart-Crop & Google Drive Upload Progress")
                    : tx("最新一次匯出結果摘要", "Latest Export Run Summary")}
                </span>
                {activeSubfolder && (
                  <a
                    href={activeSubfolder.folderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                  >
                    <FolderOpen className="size-3" />
                    {activeSubfolder.folderName}
                    <ExternalLink className="size-2.5" />
                  </a>
                )}
              </div>
              <span className="font-mono font-semibold text-foreground">
                {tx(
                  `${doneCount} / ${CLIENT_DELIVERABLE_SPECS.length} 完成 (${overallPercent}%)`,
                  `${doneCount} / ${CLIENT_DELIVERABLE_SPECS.length} done (${overallPercent}%)`
                )}
              </span>
            </div>
            <Progress value={overallPercent} className="h-2.5" />
          </CardContent>
        </Card>
      )}

      {/* Full 12-Item Deliverables Table */}
      <Card className="overflow-hidden border-border/80 bg-card/90 py-0 shadow-xs">
        <div className="border-b border-border/70 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">
                {tx("完整 12 項商業交付規格表", "Complete 12-Deliverable Asset Matrix")}
              </h3>
              <p className="text-xs text-muted-foreground">
                {tx(
                  "可單獨下載任一 Sharp Lanczos3 中央智慧裁切規格，或一鍵同步全部 12 檔至 Google Drive。",
                  "Download any format locally via Sharp Lanczos3 center-crop or batch sync all 12 to Google Drive."
                )}
              </p>
            </div>
            <Badge variant="outline" className="font-mono text-xs">
              11 PNG + 1 MP4
            </Badge>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border/70 bg-muted/40 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3">#</th>
                <th className="px-4 py-3">{tx("用途規格", "Deliverable Usage")}</th>
                <th className="px-4 py-3">{tx("尺寸與比例", "Dimensions & Ratio")}</th>
                <th className="px-4 py-3">{tx("狀態", "Status")}</th>
                <th className="px-4 py-3">{tx("版本化檔案名稱", "Versioned Filename")}</th>
                <th className="px-4 py-3 text-right">{tx("操作", "Actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {CLIENT_DELIVERABLE_SPECS.map((spec, idx) => {
                const progress = progressMap.get(spec.key);
                const previewName =
                  progress?.fileName ||
                  previewDeliverableFileName(
                    todayStr,
                    sanitizedName,
                    spec.key,
                    spec.ext,
                    0
                  );
                const isVideoRow = spec.kind === "video";
                const canDownloadLocal = !isVideoRow || hasVideo;

                return (
                  <tr
                    key={spec.key}
                    className={cn(
                      "transition-colors hover:bg-muted/30",
                      progress?.status === "processing" ||
                        progress?.status === "uploading"
                        ? "bg-amber-500/[0.04]"
                        : ""
                    )}
                  >
                    <td className="px-4 py-3 font-mono text-muted-foreground">
                      {String(idx + 1).padStart(2, "0")}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {isVideoRow && (
                          <Video className="size-3.5 shrink-0 text-amber-500" />
                        )}
                        <div>
                          <p className="font-semibold text-foreground">
                            {isZh ? spec.key : spec.labelEn}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {isZh ? spec.labelEn : spec.key}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="font-mono font-medium text-foreground">
                        {spec.width && spec.height
                          ? `${spec.width} × ${spec.height}`
                          : tx("長邊 3840px", "3840px long edge")}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {spec.aspectLabel} · .{spec.ext.toUpperCase()}
                      </p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="space-y-1">
                        {renderStatusBadge(progress, spec)}
                        {progress?.error && (
                          <p className="max-w-[200px] truncate text-[10px] text-destructive" title={progress.error}>
                            {progress.error}
                          </p>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <p className="max-w-[300px] truncate font-mono text-[11px] text-foreground/90" title={previewName}>
                        {previewName}
                      </p>
                      {progress?.sizeBytes ? (
                        <p className="font-mono text-[10px] text-muted-foreground">
                          {formatBytes(progress.sizeBytes)}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {progress?.webViewLink && (
                          <Button
                            asChild
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 border-emerald-500/40 px-2.5 text-[11px] text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300"
                          >
                            <a
                              href={progress.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              Drive
                              <ExternalLink className="size-3" />
                            </a>
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={
                            !canDownloadLocal || downloadingKey === spec.key
                          }
                          onClick={() => void handleLocalDownload(spec)}
                          className="h-7 gap-1 px-2 text-[11px]"
                          title={
                            canDownloadLocal
                              ? tx(`下載 ${spec.key}`, `Download ${spec.key} locally`)
                              : tx("請先在步驟 6 生成 5 秒影音", "Generate 5s video in Step 6 first")
                          }
                        >
                          {downloadingKey === spec.key ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : (
                            <Download className="size-3" />
                          )}
                          {tx("下載", "Download")}
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Footer Nav */}
      <div className="flex items-center justify-between border-t border-border/70 pt-4">
        <Button
          variant="outline"
          onClick={() => setActiveStep(6)}
          className="gap-2"
        >
          <ArrowLeft className="size-4" />
          {tx("返回步驟 6", "Back to Step 6")}
        </Button>
        <Button
          size="lg"
          disabled={isExporting}
          onClick={() => void handleProcessAndUpload()}
          className="gap-2 bg-emerald-600 text-white hover:bg-emerald-700"
        >
          {isExporting ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <CloudUpload className="size-4" />
          )}
          {tx("智慧裁切並上傳至 Google Drive", "Smart Crop All & Upload to Google Drive")}
        </Button>
      </div>
    </div>
  );
}
