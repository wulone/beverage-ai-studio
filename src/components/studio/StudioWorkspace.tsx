"use client";

import { Loader2 } from "lucide-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useStudioState } from "@/hooks/useStudioState";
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
    setActiveStep,
    clearWorkspace,
  } = studio;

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
          saveStatus={saveStatus}
          storageStats={storageStats}
          onClearWorkspace={clearWorkspace}
        />

        <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col lg:flex-row">
          <StepSidebar
            state={state}
            activeItem={activeItem}
            blobUrls={blobUrls}
            onSelectStep={setActiveStep}
          />

          <main className="bg-studio-grid flex-1 overflow-x-hidden">
            <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
              {isRestoring ? (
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
