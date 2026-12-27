"use client";

import { useState } from "react";
import { useTheme } from "next-themes";
import {
  Aperture,
  CheckCircle2,
  CloudUpload,
  Crown,
  CupSoda,
  Database,
  FolderArchive,
  Globe,
  Loader2,
  Megaphone,
  Moon,
  RotateCcw,
  Sparkles,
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
import { useApiMode } from "@/lib/ai/api-mode";
import { useUiLocale } from "@/lib/i18n/ui-locale";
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
  const { locale, setLocale, tx } = useUiLocale();
  const { apiMode, setApiMode, keyStatus } = useApiMode();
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
        <div className="flex min-w-0 flex-wrap items-center gap-3">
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
          <div className="flex min-w-0 flex-col">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-semibold tracking-tight sm:text-base">
                GOTCHA AI Studio
              </h1>
              <Badge
                variant="secondary"
                className="hidden border border-border/70 bg-secondary/80 text-[11px] font-medium tracking-wide 2xl:inline-flex"
              >
                {tx("商業行銷套件", "Commercial Suite")}
              </Badge>
            </div>
            <p className="hidden truncate text-[11px] text-muted-foreground xl:block">
              {studioMode === "announcement"
                ? tx(
                    "品牌色 #4E8D7C 鎖定 · 零變形 Logo 庫 · 11 規格子資料夾同步",
                    "Brand-Locked #4E8D7C · Zero-Distortion Logo Vault · 11-Format Subfolder Sync"
                  )
                : tx(
                    "4K 透明去背 · 三語 AI 企劃 · 3 款 4K 母圖 · 5 秒 HD 影音 · VPS 專案庫",
                    "4K Cutout · Trilingual Direction · 3× Master Variants · 5s HD · VPS Archive"
                  )}
            </p>
          </div>

          {/* Mode A vs Mode B Switcher */}
          <div
            className="inline-flex items-center rounded-xl border border-border/80 bg-muted/60 p-1 shadow-2xs"
            role="tablist"
            aria-label={tx("工作室模式切換", "Studio Mode Switcher")}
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
              <span>{tx("飲料與點心行銷", "Beverage & Snack")}</span>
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
              <span>{tx("營業公告美編", "Announcement")}</span>
            </button>
          </div>
        </div>

        {/* Right controls: IndexedDB badge, VPS Saved Projects, Save to VPS, UI Language Toggle, Theme toggle, Reset */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {/* IndexedDB Persistence Status */}
          <div
            className="hidden items-center gap-2 rounded-full border border-border/80 bg-card/80 px-3 py-1.5 text-xs shadow-2xs 2xl:flex"
            title={tx(
              "所有素材與提示詞皆自動快取於瀏覽器 IndexedDB，重整不遺失",
              "All assets and prompts are automatically cached locally in your browser IndexedDB"
            )}
          >
            {saveStatus === "restoring" ? (
              <>
                <Loader2 className="size-3.5 animate-spin text-amber-500" />
                <span className="text-muted-foreground">
                  {tx("還原中…", "Restoring…")}
                </span>
              </>
            ) : saveStatus === "saving" ? (
              <>
                <Loader2 className="size-3.5 animate-spin text-amber-500" />
                <span className="text-muted-foreground">
                  {tx("儲存中…", "Saving…")}
                </span>
              </>
            ) : (
              <>
                <CheckCircle2 className="size-3.5 text-emerald-500" />
                <span className="font-medium text-foreground/90">
                  {tx("本機快取", "IndexedDB")}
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
            title={tx(
              "開啟 VPS 歷史專案庫",
              "Open VPS Saved Projects Archive"
            )}
          >
            <FolderArchive className="size-3.5 text-amber-500" />
            <span className="hidden md:inline">
              {tx("歷史專案庫", "Saved Projects")}
            </span>
            <span className="md:hidden">{tx("專案", "History")}</span>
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
            title={tx(
              "將目前專案圖片與提示詞同步儲存至 VPS（data/saved-projects/）",
              "Sync current workspace assets and prompts to VPS disk (data/saved-projects/)"
            )}
          >
            {vpsSyncStatus === "syncing" ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                <span className="hidden sm:inline">
                  {tx("同步中…", "Syncing…")}
                </span>
              </>
            ) : vpsSyncStatus === "synced" ? (
              <>
                <CheckCircle2 className="size-3.5 text-emerald-500" />
                <span className="hidden lg:inline">
                  {tx("已同步至 VPS", "Saved to VPS")}
                </span>
                <span className="hidden sm:inline lg:hidden">
                  {tx("已儲存", "Saved")}
                </span>
              </>
            ) : (
              <>
                <CloudUpload className="size-3.5" />
                <span className="hidden lg:inline">
                  {tx("同步儲存至 VPS", "Save to VPS")}
                </span>
                <span className="hidden sm:inline lg:hidden">
                  {tx("儲存", "Save")}
                </span>
              </>
            )}
          </Button>

          {/* Gemini API Mode Switcher: Free Testing (Default) vs. Paid Production */}
          <div
            className="inline-flex h-9 items-center rounded-lg border border-border/80 bg-muted/60 p-0.5 shadow-2xs"
            role="group"
            aria-label={tx(
              "切換 Gemini API 免費／付費模式",
              "Switch Gemini API Free / Paid Mode"
            )}
            title={
              apiMode === "paid"
                ? tx(
                    `目前：付費正式模式 (Paid · GEMINI_API_KEY_PAID${keyStatus?.paidConfigured === false ? " 未設定" : " 已就緒"}) — 啟用高畫質商業生圖與 Veo 影音模型`,
                    `Active: Paid Production Mode (GEMINI_API_KEY_PAID${keyStatus?.paidConfigured === false ? " missing" : " ready"}) — full commercial image & Veo video models`
                  )
                : tx(
                    `目前：免費測試模式 (Free · GEMINI_API_KEY_FREE${keyStatus?.freeConfigured === false ? " 未設定" : " 已就緒"}) — 使用輕量免費層模型 (gemini-2.5-flash)`,
                    `Active: Free Testing Mode (GEMINI_API_KEY_FREE${keyStatus?.freeConfigured === false ? " missing" : " ready"}) — lightweight free-tier models (gemini-2.5-flash)`
                  )
            }
          >
            <button
              type="button"
              onClick={() => setApiMode("free")}
              aria-pressed={apiMode === "free"}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition-all cursor-pointer",
                apiMode === "free"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Sparkles className="size-3 shrink-0" />
              <span className="hidden lg:inline">
                {tx("免費測試 (Free)", "Free")}
              </span>
              <span className="lg:hidden">{tx("免費", "Free")}</span>
            </button>
            <button
              type="button"
              onClick={() => setApiMode("paid")}
              aria-pressed={apiMode === "paid"}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition-all cursor-pointer",
                apiMode === "paid"
                  ? "bg-amber-500 text-white shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Crown className="size-3 shrink-0" />
              <span className="hidden lg:inline">
                {tx("付費正式 (Paid)", "Paid")}
              </span>
              <span className="lg:hidden">{tx("付費", "Paid")}</span>
            </button>
          </div>

          {/* UI Language Switcher: 繁體中文 / English */}
          <div
            className="inline-flex h-9 items-center rounded-lg border border-border/80 bg-muted/60 p-0.5 shadow-2xs"
            role="group"
            aria-label={tx("切換介面語言", "Switch interface language")}
            title={tx("切換介面語言（繁體中文 / English）", "Switch UI language (Traditional Chinese / English)")}
          >
            <Globe className="mx-1.5 hidden size-3.5 text-muted-foreground sm:block" />
            <button
              type="button"
              onClick={() => setLocale("zh-TW")}
              aria-pressed={locale === "zh-TW"}
              className={cn(
                "rounded-md px-2 py-1 text-xs font-semibold transition-all cursor-pointer",
                locale === "zh-TW"
                  ? "bg-background text-foreground shadow-xs ring-1 ring-border"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              繁中
            </button>
            <button
              type="button"
              onClick={() => setLocale("en")}
              aria-pressed={locale === "en"}
              className={cn(
                "rounded-md px-2 py-1 text-xs font-semibold transition-all cursor-pointer",
                locale === "en"
                  ? "bg-background text-foreground shadow-xs ring-1 ring-border"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              EN
            </button>
          </div>

          {/* Dark / Light Theme Toggle */}
          <Button
            variant="outline"
            size="icon"
            className="size-9 rounded-lg"
            aria-label={tx("切換深色或淺色主題", "Toggle dark or light theme")}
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
                <span className="hidden xl:inline">
                  {tx("清除工作區 / 新專案", "Clear Workspace / New Project")}
                </span>
                <span className="xl:hidden">{tx("重置", "Reset")}</span>
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Trash2 className="size-5 text-destructive" />
                  {tx(
                    "清除工作區並開始新專案？",
                    "Clear Workspace & Start New Project?"
                  )}
                </DialogTitle>
                <DialogDescription className="pt-1 leading-relaxed">
                  {tx(
                    "此動作將永久清除本機瀏覽器 IndexedDB 工作區快取（",
                    "This will permanently purge your local IndexedDB workspace ("
                  )}
                  <span className="font-mono font-medium text-foreground">
                    {tx(
                      `${storageStats.blobCount} 個媒體快取檔 · ${formatBytes(storageStats.estimatedBytes)}`,
                      `${storageStats.blobCount} cached media ${storageStats.blobCount === 1 ? "file" : "files"} · ${formatBytes(storageStats.estimatedBytes)}`
                    )}
                  </span>
                  {tx(
                    "），包含上傳圖片、4K 去背圖、雙語提示詞、4K 母圖變體、影音檔與匯出紀錄。已儲存至 VPS 專案庫或上傳至 Google Drive 的檔案不會受到影響。",
                    "), including uploaded photos, 4K cutouts, bilingual prompts, 4K master variants, generated video, and export history. Projects saved to the VPS archive or uploaded to Google Drive will remain safe."
                  )}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="pt-2">
                <Button
                  variant="outline"
                  onClick={() => setConfirmOpen(false)}
                  disabled={clearing}
                >
                  {tx("取消", "Cancel")}
                </Button>
                <Button
                  variant="destructive"
                  onClick={handleConfirmClear}
                  disabled={clearing}
                >
                  {clearing ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      {tx("正在清除 IndexedDB…", "Purging IndexedDB…")}
                    </>
                  ) : (
                    <>
                      <Trash2 className="size-4" />
                      {tx("確認清除並開始新專案", "Yes, Purge & Start Fresh")}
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
