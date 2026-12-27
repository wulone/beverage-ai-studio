"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, X } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useStudioState } from "@/hooks/useStudioState";
import { useUiLocale } from "@/lib/i18n/ui-locale";
import type { StudioMode } from "@/types/announcement";
import { AnnouncementStudio } from "./AnnouncementStudio";
import { SavedProjectsDrawer } from "./SavedProjectsDrawer";
import { Step1UploadCutout } from "./Step1UploadCutout";
import { Step2DrinkName } from "./Step2DrinkName";
import { Step3Atmosphere } from "./Step3Atmosphere";
import { Step4Copywriting } from "./Step4Copywriting";
import { Step5MasterDesign } from "./Step5MasterDesign";
import { Step6VideoGen } from "./Step6VideoGen";
import { Step7ExportDrive } from "./Step7ExportDrive";
import { StepSidebar } from "./StepSidebar";
import { StudioHeader } from "./StudioHeader";

export function StudioWorkspace() {
  const studio = useStudioState();
  const { tx } = useUiLocale();
  const {
    state,
    blobUrls,
    saveStatus,
    storageStats,
    isRestoring,
    activeItem,
    savedProjects,
    isLoadingProjects,
    vpsSyncStatus,
    vpsSyncError,
    setActiveStep,
    clearWorkspace,
    refreshProjects,
    syncProjectToVps,
    loadProjectFromVps,
    deleteProjectFromVps,
  } = studio;

  const [studioMode, setStudioMode] = useState<StudioMode>("beverage");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);
  const [oauthErrorNotice, setOauthErrorNotice] = useState<string | null>(null);
  const [driveJustConnected, setDriveJustConnected] = useState(false);

  // Handle Google OAuth 2.0 callback redirect (`/?step=7&drive_connected=true` or `?mode=announcement&drive_connected=true`)
  useEffect(() => {
    if (isRestoring || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const driveConnected = url.searchParams.get("drive_connected");
    const driveError = url.searchParams.get("drive_error");
    const stepParam = url.searchParams.get("step");
    const modeParam = url.searchParams.get("mode");

    if (!driveConnected && !driveError && !stepParam && !modeParam) return;

    url.searchParams.delete("drive_connected");
    url.searchParams.delete("drive_error");
    url.searchParams.delete("step");
    url.searchParams.delete("mode");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);

    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      if (modeParam === "announcement") {
        setStudioMode("announcement");
      } else if (stepParam === "7" || driveConnected === "true" || driveError) {
        setActiveStep(7);
      }
      if (driveConnected === "true") {
        setOauthErrorNotice(null);
        setDriveJustConnected(true);
        setBannerNotice(
          tx(
            "個人 Google Drive 連線成功！OAuth 2.0 授權權杖已寫入 .env.local 並立即生效。",
            "Personal Google Drive connected! Your OAuth 2.0 credentials have been saved to .env.local and activated immediately."
          )
        );
      } else if (driveError) {
        setOauthErrorNotice(driveError);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isRestoring, setActiveStep, tx]);

  const canSyncToVps = Boolean(
    state.items.length > 0 ||
      state.drinkName.trim().length > 0 ||
      state.variants.length > 0
  );

  const handleManualSaveToVps = async () => {
    setBannerNotice(null);
    const saved = await syncProjectToVps("manual");
    if (saved) {
      setBannerNotice(
        tx(
          `已將「${saved.project.drinkName}」(v${saved.versionNumber}) 同步儲存至 VPS 本機專案庫。`,
          `Saved "${saved.project.drinkName}" (v${saved.versionNumber}) to VPS local project archive.`
        )
      );
    }
  };

  const renderActiveStep = () => {
    switch (state.activeStep) {
      case 1:
        return <Step1UploadCutout studio={studio} />;
      case 2:
        return <Step2DrinkName studio={studio} />;
      case 3:
        return <Step3Atmosphere studio={studio} />;
      case 4:
        return <Step4Copywriting studio={studio} />;
      case 5:
        return <Step5MasterDesign studio={studio} />;
      case 6:
        return <Step6VideoGen studio={studio} />;
      case 7:
        return <Step7ExportDrive studio={studio} />;
    }
  };

  return (
    <TooltipProvider delayDuration={150}>
      <div className="flex min-h-screen min-h-[100dvh] flex-col bg-background text-foreground">
        <StudioHeader
          studioMode={studioMode}
          onSelectStudioMode={setStudioMode}
          saveStatus={saveStatus}
          storageStats={storageStats}
          savedProjectsCount={savedProjects.length}
          vpsSyncStatus={vpsSyncStatus}
          canSyncToVps={canSyncToVps}
          onOpenSavedProjects={() => {
            setHistoryOpen(true);
            void refreshProjects();
          }}
          onSaveToVps={handleManualSaveToVps}
          onClearWorkspace={clearWorkspace}
        />

        <SavedProjectsDrawer
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          projects={savedProjects}
          activeProjectId={state.projectId}
          isLoading={isLoadingProjects}
          onRefresh={refreshProjects}
          onLoadProject={loadProjectFromVps}
          onDeleteProject={deleteProjectFromVps}
          onProjectLoaded={(drinkName) => {
            setStudioMode("beverage");
            setBannerNotice(
              tx(
                `已從 VPS 專案庫載入「${drinkName}」至工作區，現在可直接微調提示詞、重新生成變體或匯出新版本。`,
                `Loaded "${drinkName}" from VPS archive into IndexedDB — ready to edit prompts, regenerate variants, or export a new version.`
              )
            );
          }}
        />

        <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col lg:flex-row">
          {studioMode === "beverage" && (
            <StepSidebar
              state={state}
              activeItem={activeItem}
              blobUrls={blobUrls}
              onSelectStep={setActiveStep}
            />
          )}

          <main className="bg-studio-grid flex-1 overflow-x-hidden">
            <div
              className={
                studioMode === "announcement"
                  ? "mx-auto max-w-7xl space-y-4 px-4 py-6 sm:px-6 lg:px-8 lg:py-8"
                  : "mx-auto max-w-6xl space-y-4 px-4 py-6 sm:px-6 lg:px-8 lg:py-8"
              }
            >
              {bannerNotice && (
                <Alert className="border-emerald-500/40 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200">
                  <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
                  <AlertTitle className="flex items-center justify-between gap-2">
                    <span>{tx("工作室通知", "Studio Notification")}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-6"
                      onClick={() => setBannerNotice(null)}
                      aria-label={tx("關閉通知", "Dismiss notice")}
                    >
                      <X className="size-3.5" />
                    </Button>
                  </AlertTitle>
                  <AlertDescription>{bannerNotice}</AlertDescription>
                </Alert>
              )}

              {oauthErrorNotice && (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" />
                  <AlertTitle className="flex items-center justify-between gap-2">
                    <span>
                      {tx("Google Drive 授權錯誤", "Google Drive Authorization Error")}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-6"
                      onClick={() => setOauthErrorNotice(null)}
                      aria-label={tx("關閉錯誤通知", "Dismiss OAuth error")}
                    >
                      <X className="size-3.5" />
                    </Button>
                  </AlertTitle>
                  <AlertDescription>{oauthErrorNotice}</AlertDescription>
                </Alert>
              )}

              {vpsSyncError && (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" />
                  <AlertTitle>{tx("VPS 同步失敗", "VPS Sync Failed")}</AlertTitle>
                  <AlertDescription>{vpsSyncError}</AlertDescription>
                </Alert>
              )}

              {studioMode === "announcement" ? (
                <AnnouncementStudio
                  driveJustConnected={driveJustConnected}
                  onRefreshProjects={refreshProjects}
                  onNotify={(msg) => setBannerNotice(msg)}
                />
              ) : isRestoring ? (
                <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
                  <Loader2 className="size-8 animate-spin text-amber-500" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold">
                      {tx(
                        "正在還原本機工作室快取…",
                        "Restoring Local Studio Workspace…"
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {tx(
                        "正在從瀏覽器 IndexedDB 載入已上傳圖片、4K 去背圖、母圖變體與提示詞",
                        "Loading cached photos, 4K cutouts, master variants, and prompts from browser IndexedDB"
                      )}
                    </p>
                  </div>
                </div>
              ) : (
                <div
                  key={state.activeStep}
                  className="animate-in fade-in duration-200"
                >
                  {renderActiveStep()}
                </div>
              )}
            </div>
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
}
