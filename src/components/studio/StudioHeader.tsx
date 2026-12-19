"use client";

import { useState } from "react";
import { useTheme } from "next-themes";
import {
  Aperture,
  CheckCircle2,
  CloudUpload,
  CupSoda,
  Database,
  FolderArchive,
  Loader2,
  Megaphone,
  Moon,
  RotateCcw,
  Sun,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { formatBytes } from "@/lib/storage/workspace-db";
import { cn } from "@/lib/utils";
import type {
  SaveStatus,
  StorageStats,
  VpsSyncStatus,
} from "@/hooks/useStudioState";
import type { StudioMode } from "@/types/announcement";

interface StudioHeaderProps {
  studioMode: StudioMode;
  onSelectStudioMode: (mode: StudioMode) => void;
  saveStatus: SaveStatus;
  storageStats: StorageStats;
  savedProjectsCount: number;
  vpsSyncStatus: VpsSyncStatus;
  canSyncToVps: boolean;
  onOpenSavedProjects: () => void;
  onSaveToVps: () => Promise<void>;
  onClearWorkspace: () => Promise<void>;
}

export function StudioHeader({
  studioMode,
  onSelectStudioMode,
  saveStatus,
  storageStats,
  savedProjectsCount,
  vpsSyncStatus,
  canSyncToVps,
  onOpenSavedProjects,
  onSaveToVps,
  onClearWorkspace,
}: StudioHeaderProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const handleConfirmClear = async () => {
    setClearing(true);
    try {
      await onClearWorkspace();
      setConfirmOpen(false);
    } finally {
      setClearing(false);
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-border/80 bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex min-h-16 max-w-[1600px] flex-wrap items-center justify-between gap-2 px-4 py-2 sm:gap-3 sm:px-6">
        {/* Brand mark & Top-Level Mode Switcher */}
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div
            className={cn(
              "flex size-9 shrink-0 items-center justify-center rounded-lg text-white shadow-sm transition-colors",
              studioMode === "announcement"
                ? "bg-[#4E8D7C]"
                : "bg-gradient-to-br from-amber-500 via-orange-500 to-rose-500"
            )}
          >
            {studioMode === "announcement" ? (
              <Megaphone className="size-4.5" />
            ) : (
              <Aperture className="size-5" />
            )}
          </div>
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-semibold tracking-tight sm:text-base">
                GOTCHA AI Studio
              </h1>
              <Badge
                variant="secondary"
                className="hidden border border-border/70 bg-secondary/80 text-[11px] font-medium tracking-wide 2xl:inline-flex"
              >
                Commercial Suite
              </Badge>
            </div>
            <p className="hidden truncate text-[11px] text-muted-foreground xl:block">
              {studioMode === "announcement"
                ? "Brand-Locked #4E8D7C · Zero-Distortion Logo Vault · 11-Format Subfolder Sync"
                : "4K Cutout · Bilingual Direction · 3× Master Variants · 5s HD · VPS Archive"}
            </p>
          </div>

          {/* Mode A vs Mode B Switcher */}
          <div
            className="inline-flex items-center rounded-xl border border-border/80 bg-muted/60 p-1 shadow-2xs"
            role="tablist"
            aria-label="Studio Mode Switcher"
          >
            <button
              type="button"
              role="tab"
              aria-selected={studioMode === "beverage"}
              onClick={() => onSelectStudioMode("beverage")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all cursor-pointer",
                studioMode === "beverage"
                  ? "bg-background text-foreground shadow-xs ring-1 ring-amber-500/35"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <CupSoda className="size-3.5 text-amber-500" />
              <span className="hidden sm:inline">Beverage &amp; Snack</span>
              <span className="text-[11px] opacity-85">飲料與點心行銷</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={studioMode === "announcement"}
              onClick={() => onSelectStudioMode("announcement")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all cursor-pointer",
                studioMode === "announcement"
                  ? "bg-[#4E8D7C] text-white shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Megaphone className="size-3.5" />
              <span className="hidden sm:inline">Announcement</span>
              <span className="text-[11px] opacity-90">營業公告美編</span>
            </button>
          </div>
        </div>

        {/* Right controls: IndexedDB badge, VPS Saved Projects, Save to VPS, Theme toggle, Reset */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* IndexedDB Persistence Status */}
          <div
            className="hidden items-center gap-2 rounded-full border border-border/80 bg-card/80 px-3 py-1.5 text-xs shadow-2xs 2xl:flex"
            title="All assets and prompts are automatically cached locally in your browser IndexedDB"
          >
            {saveStatus === "restoring" ? (
              <>
                <Loader2 className="size-3.5 animate-spin text-amber-500" />
                <span className="text-muted-foreground">Restoring…</span>
              </>
            ) : saveStatus === "saving" ? (
              <>
                <Loader2 className="size-3.5 animate-spin text-amber-500" />
                <span className="text-muted-foreground">Saving…</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="size-3.5 text-emerald-500" />
                <span className="font-medium text-foreground/90">
                  IndexedDB
                </span>
              </>
            )}
            <span className="h-3 w-px bg-border" />
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
              <Database className="size-3" />
              {storageStats.blobCount} ·{" "}
              {formatBytes(storageStats.estimatedBytes)}
            </span>
          </div>

          {/* Saved Projects / History Drawer Trigger */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenSavedProjects}
            className="h-9 gap-1.5 rounded-lg"
            title="Open VPS Saved Projects Archive (歷史專案庫)"
          >
            <FolderArchive className="size-3.5 text-amber-500" />
            <span className="hidden md:inline">Saved Projects (歷史專案庫)</span>
            <span className="md:hidden">History</span>
            <Badge
              variant="secondary"
              className="ml-0.5 h-5 min-w-5 justify-center rounded-full px-1.5 font-mono text-[11px]"
            >
              {savedProjectsCount}
            </Badge>
          </Button>

          {/* Save to VPS Button */}
          <Button
            type="button"
            variant={vpsSyncStatus === "synced" ? "outline" : "default"}
            size="sm"
            disabled={!canSyncToVps || vpsSyncStatus === "syncing"}
            onClick={() => void onSaveToVps()}
            className="h-9 gap-1.5 rounded-lg"
            title="Sync current workspace assets and prompts to VPS disk (data/saved-projects/)"
          >
            {vpsSyncStatus === "syncing" ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                <span className="hidden sm:inline">Syncing…</span>
              </>
            ) : vpsSyncStatus === "synced" ? (
              <>
                <CheckCircle2 className="size-3.5 text-emerald-500" />
                <span className="hidden lg:inline">Save to VPS (同步儲存)</span>
                <span className="hidden sm:inline lg:hidden">Saved</span>
              </>
            ) : (
              <>
                <CloudUpload className="size-3.5" />
                <span className="hidden lg:inline">Save to VPS (同步儲存)</span>
                <span className="hidden sm:inline lg:hidden">Save VPS</span>
              </>
            )}
          </Button>

          {/* Dark / Light Theme Toggle */}
          <Button
            variant="outline"
            size="icon"
            className="size-9 rounded-lg"
            aria-label="Toggle dark or light theme"
            onClick={() =>
              setTheme(resolvedTheme === "dark" ? "light" : "dark")
            }
          >
            <Sun className="hidden size-4 text-amber-400 dark:block" />
            <Moon className="block size-4 text-slate-700 dark:hidden" />
          </Button>

          {/* Clear Workspace / New Project Dialog */}
          <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
            <DialogTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="h-9 gap-1.5 rounded-lg border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                <RotateCcw className="size-3.5" />
                <span className="hidden xl:inline">Clear Workspace / New Project</span>
                <span className="xl:hidden">Reset</span>
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Trash2 className="size-5 text-destructive" />
                  Clear Workspace &amp; Start New Project?
                </DialogTitle>
                <DialogDescription className="pt-1 leading-relaxed">
                  This will permanently purge your local IndexedDB workspace (
                  <span className="font-mono font-medium text-foreground">
                    {storageStats.blobCount} cached media{" "}
                    {storageStats.blobCount === 1 ? "file" : "files"} ·{" "}
                    {formatBytes(storageStats.estimatedBytes)}
                  </span>
                  ), including uploaded photos, 4K cutouts, bilingual prompts, 4K
                  master variants, generated video, and export history. Projects
                  saved to the VPS archive or uploaded to Google Drive will
                  remain safe.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="pt-2">
                <Button
                  variant="outline"
                  onClick={() => setConfirmOpen(false)}
                  disabled={clearing}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  onClick={handleConfirmClear}
                  disabled={clearing}
                >
                  {clearing ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Purging IndexedDB…
                    </>
                  ) : (
                    <>
                      <Trash2 className="size-4" />
                      Yes, Purge &amp; Start Fresh
                    </>
                  )}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </header>
  );
}
