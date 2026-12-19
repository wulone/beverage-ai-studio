"use client";

import {
  Check,
  CloudUpload,
  Film,
  ImagePlus,
  Layers,
  Lock,
  Palette,
  Sparkles,
  Tag,
  Type,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type {
  StudioStep,
  StudioWorkspaceState,
  UploadedBeverageItem,
} from "@/types/studio";

interface StepConfig {
  step: StudioStep;
  title: string;
  subtitleZh: string;
  icon: React.ComponentType<{ className?: string }>;
}

const STUDIO_STEPS: StepConfig[] = [
  {
    step: 1,
    title: "Upload & 4K Cutout",
    subtitleZh: "批次上傳與 4K 去背",
    icon: ImagePlus,
  },
  {
    step: 2,
    title: "Product Name & Ingredients",
    subtitleZh: "品名與配料設定",
    icon: Tag,
  },
  {
    step: 3,
    title: "Atmosphere & Visuals",
    subtitleZh: "風格氛圍與光影",
    icon: Palette,
  },
  {
    step: 4,
    title: "Marketing Copy",
    subtitleZh: "行銷文案規劃",
    icon: Type,
  },
  {
    step: 5,
    title: "4K Master Variants (3x)",
    subtitleZh: "4K 母圖設計三選一",
    icon: Layers,
  },
  {
    step: 6,
    title: "5s HD Video (Veo)",
    subtitleZh: "5 秒動態影音生成",
    icon: Film,
  },
  {
    step: 7,
    title: "Smart Crop & Drive Upload",
    subtitleZh: "智慧裁切與雲端歸檔",
    icon: CloudUpload,
  },
];

interface StepSidebarProps {
  state: StudioWorkspaceState;
  activeItem: UploadedBeverageItem | null;
  blobUrls: Record<string, string>;
  onSelectStep: (step: StudioStep) => void;
}

function getStepCompletion(
  step: StudioStep,
  state: StudioWorkspaceState,
  activeItem: UploadedBeverageItem | null
): boolean {
  switch (step) {
    case 1:
      return Boolean(activeItem && activeItem.cutoutStatus === "done");
    case 2:
      return state.drinkName.trim().length > 0;
    case 3:
      return Boolean(state.atmospherePrompt?.en?.trim());
    case 4:
      return (
        !state.includeMarketingCopy || Boolean(state.copyPrompt?.en?.trim())
      );
    case 5:
      return state.masterLocked && Boolean(state.selectedVariantId);
    case 6:
      return state.video?.status === "done";
    case 7:
      return (
        state.exportProgress.length > 0 &&
        state.exportProgress.some((i) => i.status === "done")
      );
  }
}

export function StepSidebar({
  state,
  activeItem,
  blobUrls,
  onSelectStep,
}: StepSidebarProps) {
  const activeThumbKey =
    activeItem?.cutoutStatus === "done" && activeItem.cutoutBlobKey
      ? activeItem.cutoutBlobKey
      : activeItem?.rawBlobKey;
  const activeThumbUrl = activeThumbKey ? blobUrls[activeThumbKey] : undefined;
  const isCutoutThumb = Boolean(
    activeItem?.cutoutStatus === "done" && activeItem.cutoutBlobKey
  );

  return (
    <>
      {/* Mobile & Tablet horizontal stepper */}
      <nav
        aria-label="Studio Pipeline Steps"
        className="border-b border-border/80 bg-card/60 px-3 py-2.5 backdrop-blur-sm lg:hidden"
      >
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {STUDIO_STEPS.map((item) => {
            const isActive = state.activeStep === item.step;
            const isLocked = item.step >= 6 && !state.masterLocked;
            const isDone = getStepCompletion(item.step, state, activeItem);

            return (
              <button
                key={item.step}
                type="button"
                disabled={isLocked}
                onClick={() => !isLocked && onSelectStep(item.step)}
                className={cn(
                  "flex shrink-0 items-center gap-2 rounded-lg border px-3 py-1.5 text-left text-xs transition-all cursor-pointer",
                  isActive
                    ? "border-amber-500/60 bg-amber-500/10 text-foreground shadow-2xs"
                    : isLocked
                      ? "cursor-not-allowed border-border/50 bg-muted/30 text-muted-foreground/60"
                      : "border-border/70 bg-background/80 text-muted-foreground hover:border-border hover:text-foreground"
                )}
              >
                <span
                  className={cn(
                    "flex size-5 items-center justify-center rounded-full text-[11px] font-semibold",
                    isActive
                      ? "bg-amber-500 text-white"
                      : isDone
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                        : "bg-muted text-muted-foreground"
                  )}
                >
                  {isLocked ? (
                    <Lock className="size-3" />
                  ) : isDone ? (
                    <Check className="size-3" />
                  ) : (
                    item.step
                  )}
                </span>
                <span className="font-medium whitespace-nowrap">
                  {item.title}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Desktop vertical navigation rail */}
      <aside className="hidden w-72 shrink-0 flex-col justify-between border-r border-border/80 bg-card/40 lg:flex">
        <div className="p-4">
          <div className="mb-3 flex items-center justify-between px-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              7-Step Production Pipeline
            </span>
            <Badge variant="outline" className="font-mono text-[10px]">
              Step {state.activeStep}/7
            </Badge>
          </div>

          <ol className="space-y-1.5">
            {STUDIO_STEPS.map((item) => {
              const Icon = item.icon;
              const isActive = state.activeStep === item.step;
              const isLocked = item.step >= 6 && !state.masterLocked;
              const isDone = getStepCompletion(item.step, state, activeItem);

              const buttonNode = (
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() => !isLocked && onSelectStep(item.step)}
                  className={cn(
                    "group relative flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer",
                    isActive
                      ? "border-amber-500/50 bg-amber-500/10 text-foreground shadow-xs"
                      : isLocked
                        ? "cursor-not-allowed border-transparent bg-transparent text-muted-foreground/55"
                        : "border-transparent bg-transparent text-muted-foreground hover:border-border/70 hover:bg-accent/50 hover:text-foreground"
                  )}
                >
                  <div
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-lg border text-xs font-semibold transition-colors",
                      isActive
                        ? "border-amber-500/50 bg-amber-500 text-white shadow-2xs"
                        : isLocked
                          ? "border-border/50 bg-muted/40 text-muted-foreground/50"
                          : isDone
                            ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                            : "border-border/80 bg-background text-muted-foreground group-hover:text-foreground"
                    )}
                  >
                    {isLocked ? (
                      <Lock className="size-3.5" />
                    ) : isDone && !isActive ? (
                      <Check className="size-4" />
                    ) : (
                      <Icon className="size-4" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={cn(
                          "truncate text-xs font-semibold",
                          isActive ? "text-foreground" : ""
                        )}
                      >
                        {item.step}. {item.title}
                      </span>
                      {isDone && isActive && (
                        <Check className="size-3.5 shrink-0 text-emerald-500" />
                      )}
                    </div>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {item.subtitleZh}
                    </p>
                  </div>
                </button>
              );

              return (
                <li key={item.step}>
                  {isLocked ? (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div className="w-full">{buttonNode}</div>
                      </TooltipTrigger>
                      <TooltipContent side="right">
                        Lock a 4K Master Variant in Step 5 to unlock Step{" "}
                        {item.step}
                      </TooltipContent>
                    </Tooltip>
                  ) : (
                    buttonNode
                  )}
                </li>
              );
            })}
          </ol>
        </div>

        {/* Active Hero Beverage Preview Card */}
        <div className="border-t border-border/80 p-4">
          <div className="rounded-xl border border-border/80 bg-background/90 p-3 shadow-2xs">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Active Hero Beverage
              </span>
              {state.masterLocked ? (
                <Badge className="bg-emerald-600 text-[10px] text-white hover:bg-emerald-600">
                  4K Master Locked
                </Badge>
              ) : activeItem?.cutoutStatus === "done" ? (
                <Badge
                  variant="secondary"
                  className="text-[10px] text-emerald-600 dark:text-emerald-400"
                >
                  4K Cutout Ready
                </Badge>
              ) : null}
            </div>

            {activeItem && activeThumbUrl ? (
              <div className="flex items-center gap-3">
                <div
                  className={cn(
                    "relative size-14 shrink-0 overflow-hidden rounded-lg border border-border/80",
                    isCutoutThumb ? "bg-checkerboard" : "bg-muted"
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeThumbUrl}
                    alt={state.drinkName || activeItem.fileName}
                    className="size-full object-contain p-0.5"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">
                    {state.drinkName.trim() || "Untitled Drink"}
                  </p>
                  <p className="truncate font-mono text-[11px] text-muted-foreground">
                    {activeItem.fileName}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {state.items.length} photo
                    {state.items.length === 1 ? "" : "s"} in batch
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
                <Sparkles className="size-4 shrink-0 text-amber-500" />
                <span>Upload beverage photos in Step 1 to begin.</span>
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
