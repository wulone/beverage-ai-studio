"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, X } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useStudioState } from "@/hooks/useStudioState";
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

  // Handle Google OAuth 2.0 callback redirect (`/?step=7&drive_connected=true` or `?drive_error=...`)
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
        setBannerNotice(
          "Personal Google Drive connected! Your OAuth 2.0 refresh token has been saved to .env.local and activated immediately."
        );
      } else if (driveError) {
        setOauthErrorNotice(driveError);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isRestoring, setActiveStep]);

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
        `Saved "${saved.project.drinkName}" (v${saved.versionNumber}) to VPS local project archive.`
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
      <div className="flex min-h-screen flex-col bg-background text-foreground">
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
              `Loaded "${drinkName}" from VPS archive into IndexedDB — ready to edit prompts, regenerate variants, or export a new version.`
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
                    <span>Studio Notification</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-6"
                      onClick={() => setBannerNotice(null)}
                      aria-label="Dismiss notice"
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
                    <span>Google Drive Authorization Error</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-6"
                      onClick={() => setOauthErrorNotice(null)}
                      aria-label="Dismiss OAuth error"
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
                  <AlertTitle>VPS Sync Failed</AlertTitle>
                  <AlertDescription>{vpsSyncError}</AlertDescription>
                </Alert>
              )}

              {studioMode === "announcement" ? (
                <AnnouncementStudio
                  onRefreshProjects={refreshProjects}
                  onNotify={(msg) => setBannerNotice(msg)}
                />
              ) : isRestoring ? (
                <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
                  <Loader2 className="size-8 animate-spin text-amber-500" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold">
                      Restoring Local Studio Workspace…
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Loading cached photos, 4K cutouts, master variants, and
                      prompts from browser IndexedDB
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
