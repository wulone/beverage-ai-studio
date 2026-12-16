"use client";

import { useState } from "react";
import { useTheme } from "next-themes";
import {
  Aperture,
  CheckCircle2,
  Database,
  Loader2,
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
import type { SaveStatus, StorageStats } from "@/hooks/useStudioState";

interface StudioHeaderProps {
  saveStatus: SaveStatus;
  storageStats: StorageStats;
  onClearWorkspace: () => Promise<void>;
}

export function StudioHeader({
  saveStatus,
  storageStats,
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
      <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-6">
        {/* Brand mark & Studio badge */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-amber-500 via-orange-500 to-rose-500 text-white shadow-sm">
            <Aperture className="size-5" />
          </div>
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-semibold tracking-tight sm:text-base">
                Beverage AI Studio
              </h1>
              <Badge
                variant="secondary"
                className="hidden border border-border/70 bg-secondary/80 text-[11px] font-medium tracking-wide sm:inline-flex"
              >
                Commercial Asset Pipeline
              </Badge>
            </div>
            <p className="hidden truncate text-[11px] text-muted-foreground md:block">
              4K Cutout · Bilingual Direction · 3× Master Variants · Veo 5s HD · 12-Channel Drive Sync
            </p>
          </div>
        </div>

        {/* Right controls: Persistence indicator, Theme toggle, Clear Workspace */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          {/* IndexedDB Persistence Status */}
          <div
            className="hidden items-center gap-2 rounded-full border border-border/80 bg-card/80 px-3 py-1.5 text-xs shadow-2xs lg:flex"
            title="All assets and prompts are automatically cached locally in your browser IndexedDB"
          >
            {saveStatus === "restoring" ? (
              <>
                <Loader2 className="size-3.5 animate-spin text-amber-500" />
                <span className="text-muted-foreground">Restoring Workspace…</span>
              </>
            ) : saveStatus === "saving" ? (
              <>
                <Loader2 className="size-3.5 animate-spin text-amber-500" />
                <span className="text-muted-foreground">Saving to IndexedDB…</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="size-3.5 text-emerald-500" />
                <span className="font-medium text-foreground/90">
                  Local IndexedDB · Auto-Saved
                </span>
              </>
            )}
            <span className="h-3 w-px bg-border" />
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
              <Database className="size-3" />
              {storageStats.blobCount} {storageStats.blobCount === 1 ? "asset" : "assets"} ·{" "}
              {formatBytes(storageStats.estimatedBytes)}
            </span>
          </div>

          {/* Compact persistence pill on smaller screens */}
          <div className="flex items-center gap-1.5 rounded-full border border-border/80 bg-card/80 px-2.5 py-1 text-[11px] lg:hidden">
            {saveStatus === "saved" ? (
              <CheckCircle2 className="size-3 text-emerald-500" />
            ) : (
              <Loader2 className="size-3 animate-spin text-amber-500" />
            )}
            <span className="font-mono text-muted-foreground">
              {formatBytes(storageStats.estimatedBytes)}
            </span>
          </div>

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
                <span className="hidden sm:inline">Clear Workspace / New Project</span>
                <span className="sm:hidden">Reset</span>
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
                  master variants, generated video, and export history. Files
                  already uploaded to Google Drive will remain untouched.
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
