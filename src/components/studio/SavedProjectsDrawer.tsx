"use client";

import { useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Film,
  FolderArchive,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Loader2,
  RefreshCw,
  Scissors,
  Trash2,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatBytes } from "@/lib/storage/workspace-db";
import { cn } from "@/lib/utils";
import type { SavedProjectSummary } from "@/types/studio";

interface SavedProjectsDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projects: SavedProjectSummary[];
  activeProjectId?: string;
  isLoading: boolean;
  onRefresh: () => Promise<void>;
  onLoadProject: (projectId: string) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onProjectLoaded?: (drinkName: string) => void;
}

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function SavedProjectsDrawer({
  open,
  onOpenChange,
  projects,
  activeProjectId,
  isLoading,
  onRefresh,
  onLoadProject,
  onDeleteProject,
  onProjectLoaded,
}: SavedProjectsDrawerProps) {
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleLoad = async (project: SavedProjectSummary) => {
    setActionError(null);
    setLoadingId(project.id);
    try {
      await onLoadProject(project.id);
      onProjectLoaded?.(project.drinkName || "Untitled Beverage");
      onOpenChange(false);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Failed to restore project from VPS."
      );
    } finally {
      setLoadingId(null);
    }
  };

  const handleConfirmDelete = async (projectId: string) => {
    setActionError(null);
    setDeletingId(projectId);
    try {
      await onDeleteProject(projectId);
      setConfirmDeleteId(null);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to delete project."
      );
    } finally {
      setDeletingId(null);
    }
  };

  const totalArchiveBytes = projects.reduce(
    (sum, p) => sum + (p.totalSizeBytes || 0),
    0
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88vh] max-w-3xl flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="border-b border-border/80 px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pr-6">
            <div className="space-y-1">
              <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
                <FolderArchive className="size-5 text-amber-500" />
                Saved Projects (歷史專案庫)
                <Badge variant="secondary" className="font-mono text-xs">
                  {projects.length}
                </Badge>
              </DialogTitle>
              <DialogDescription className="flex flex-wrap items-center gap-2 text-xs">
                <span>
                  Stored on VPS disk (<code>data/saved-projects/</code>) —
                  reload any beverage project to tweak prompts, regenerate
                  variants, or re-export V1/V2.
                </span>
              </DialogDescription>
            </div>

            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className="gap-1 font-mono text-[11px] text-muted-foreground"
              >
                <HardDrive className="size-3" />
                {formatBytes(totalArchiveBytes)}
              </Badge>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isLoading}
                onClick={() => void onRefresh()}
                className="gap-1.5"
              >
                <RefreshCw
                  className={cn("size-3.5", isLoading && "animate-spin")}
                />
                Refresh
              </Button>
            </div>
          </div>
        </DialogHeader>

        {actionError && (
          <div className="px-6 pt-4">
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertTitle>Archive Action Failed</AlertTitle>
              <AlertDescription>{actionError}</AlertDescription>
            </Alert>
          </div>
        )}

        <ScrollArea className="flex-1 overflow-y-auto px-6 py-4">
          {isLoading && projects.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
              <Loader2 className="size-7 animate-spin text-amber-500" />
              <p className="text-sm text-muted-foreground">
                Loading saved projects from VPS…
              </p>
            </div>
          ) : projects.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border/80 bg-muted/20 px-6 py-16 text-center">
              <FolderArchive className="size-10 text-muted-foreground/60" />
              <div className="space-y-1">
                <p className="text-sm font-semibold">
                  No Saved Projects on VPS Yet
                </p>
                <p className="max-w-md text-xs text-muted-foreground">
                  Click{" "}
                  <strong className="text-foreground">
                    Save to VPS (同步儲存專案)
                  </strong>{" "}
                  in the header anytime, or finish Step 5 / Step 7 to
                  automatically archive your beverage assets and bilingual
                  prompts here.
                </p>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {projects.map((project) => {
                const isActive = activeProjectId === project.id;
                const isRestoringThis = loadingId === project.id;
                const isConfirmingDelete = confirmDeleteId === project.id;
                const isDeletingThis = deletingId === project.id;

                return (
                  <div
                    key={project.id}
                    className={cn(
                      "flex flex-col overflow-hidden rounded-xl border bg-card transition-all",
                      isActive
                        ? "border-amber-500 ring-2 ring-amber-500/20"
                        : "border-border/80 hover:border-border"
                    )}
                  >
                    {/* Thumbnail */}
                    <div className="bg-checkerboard relative flex aspect-[16/10] items-center justify-center overflow-hidden border-b border-border/70">
                      {project.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={project.thumbnailUrl}
                          alt={project.drinkName}
                          className="size-full object-cover"
                        />
                      ) : (
                        <div className="flex flex-col items-center gap-1.5 text-muted-foreground">
                          <ImageIcon className="size-7 opacity-50" />
                          <span className="text-[11px]">No preview image</span>
                        </div>
                      )}

                      <div className="absolute top-2 left-2 flex flex-wrap gap-1">
                        {isActive && (
                          <Badge className="bg-amber-500 text-[10px] text-white hover:bg-amber-500">
                            <CheckCircle2 className="size-3" />
                            Loaded
                          </Badge>
                        )}
                        <Badge
                          variant="secondary"
                          className="bg-background/85 font-mono text-[10px] backdrop-blur-sm"
                        >
                          v{project.versionCount}
                        </Badge>
                      </div>

                      <Badge
                        variant="secondary"
                        className="absolute right-2 bottom-2 bg-background/85 font-mono text-[10px] backdrop-blur-sm"
                      >
                        {formatBytes(project.totalSizeBytes)}
                      </Badge>
                    </div>

                    {/* Metadata & Badges */}
                    <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                      <div className="space-y-2">
                        <div>
                          <h4 className="truncate text-sm font-semibold">
                            {project.drinkName || "Untitled Beverage"}
                          </h4>
                          {project.ingredients && (
                            <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                              {project.ingredients}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <CalendarClock className="size-3 shrink-0" />
                          <span>{formatDateTime(project.updatedAt)}</span>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {project.hasCutout4K && (
                            <Badge
                              variant="outline"
                              className="gap-1 border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-700 dark:text-emerald-300"
                            >
                              <Scissors className="size-2.5" />
                              4K Cutout
                            </Badge>
                          )}
                          {project.hasMasterGraphic4K && (
                            <Badge
                              variant="outline"
                              className="gap-1 border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-300"
                            >
                              <Layers className="size-2.5" />
                              Master Graphic
                              {project.variantCount > 1
                                ? ` (${project.variantCount}×)`
                                : ""}
                            </Badge>
                          )}
                          {project.hasVideo && (
                            <Badge
                              variant="outline"
                              className="gap-1 border-violet-500/40 bg-violet-500/10 text-[10px] text-violet-700 dark:text-violet-300"
                            >
                              <Film className="size-2.5" />
                              5s Video
                            </Badge>
                          )}
                        </div>
                      </div>

                      {/* Card Actions */}
                      {isConfirmingDelete ? (
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-2">
                          <span className="text-[11px] font-medium text-destructive">
                            Delete from VPS?
                          </span>
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-xs"
                              disabled={isDeletingThis}
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Cancel
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              className="h-7 gap-1 px-2.5 text-xs"
                              disabled={isDeletingThis}
                              onClick={() =>
                                void handleConfirmDelete(project.id)
                              }
                            >
                              {isDeletingThis ? (
                                <Loader2 className="size-3 animate-spin" />
                              ) : (
                                <Trash2 className="size-3" />
                              )}
                              Confirm
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 pt-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="default"
                            disabled={Boolean(loadingId) || Boolean(deletingId)}
                            onClick={() => void handleLoad(project)}
                            className="flex-1 gap-1.5 text-xs"
                          >
                            {isRestoringThis ? (
                              <>
                                <Loader2 className="size-3.5 animate-spin" />
                                Restoring…
                              </>
                            ) : (
                              <>
                                <FolderOpen className="size-3.5" />
                                Load &amp; Edit (載入重編)
                              </>
                            )}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={Boolean(loadingId) || Boolean(deletingId)}
                            onClick={() => setConfirmDeleteId(project.id)}
                            className="gap-1 border-destructive/30 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                            aria-label={`Delete ${project.drinkName}`}
                          >
                            <Trash2 className="size-3.5" />
                            Delete (刪除)
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
