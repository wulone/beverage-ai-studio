"use client";

import { useEffect, useMemo, useState } from "react";
import {
  BookmarkPlus,
  Check,
  Layers,
  Loader2,
  Plus,
  Sparkles,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  GOTCHA_FEATURED_MOTIF_PACKS,
  GOTCHA_ILLUSTRATION_MOTIFS,
  GOTCHA_MOTIF_CATEGORIES,
  createInlineCustomMotifId,
  extractInlineCustomMotifText,
  isInlineCustomMotifId,
  resolveSeasonalMotifDescriptor,
  type CustomFeaturedMotif,
  type GotchaFeaturedMotifPack,
  type GotchaIllustrationMotifId,
  type GotchaMotifCategory,
} from "@/lib/brand/illustration-motifs";
import { API_MODE_HEADER, getStoredApiMode } from "@/lib/ai/api-mode";
import { useUiLocale } from "@/lib/i18n/ui-locale";
import { cn } from "@/lib/utils";
import type { AnnouncementIllustrationTheme } from "@/types/announcement";

interface BrandMotifsSelectorProps {
  selected: GotchaIllustrationMotifId[];
  onChange: (next: GotchaIllustrationMotifId[]) => void;
  disabled?: boolean;
  compact?: boolean;
  activeTheme?: AnnouncementIllustrationTheme;
  accentTone?: "teal" | "amber";
}

const QUICK_EMOJIS = [
  "⭐",
  "🧋",
  "🐻",
  "🐱",
  "🐰",
  "🐶",
  "🍓",
  "🧇",
  "🥟",
  "🌴",
  "🌸",
  "🎉",
  "✨",
] as const;

export function BrandMotifsSelector({
  selected,
  onChange,
  disabled = false,
  compact = false,
  activeTheme,
  accentTone = "teal",
}: BrandMotifsSelectorProps) {
  const { isZh, tx } = useUiLocale();

  const [activeCategory, setActiveCategory] = useState<
    "all" | GotchaMotifCategory
  >("all");
  const [savedFeatured, setSavedFeatured] = useState<CustomFeaturedMotif[]>([]);
  const [customInput, setCustomInput] = useState("");
  const [emojiIdx, setEmojiIdx] = useState(0);
  const [isPrebuilding, setIsPrebuilding] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  const seasonalInfo = useMemo(
    () => resolveSeasonalMotifDescriptor(new Date(), activeTheme),
    [activeTheme]
  );

  // Load user pre-built featured elements from VPS (`data/brand-motifs/custom-motifs.json`)
  useEffect(() => {
    let cancelled = false;
    async function loadCustomMotifs() {
      try {
        const res = await fetch("/api/brand-motifs", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { motifs?: CustomFeaturedMotif[] };
        if (!cancelled && Array.isArray(data.motifs)) {
          setSavedFeatured(data.motifs);
        }
      } catch {
        // Non-fatal: built-in 15 elements & inline custom type-in still work
      }
    }
    void loadCustomMotifs();
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleMotif = (id: GotchaIllustrationMotifId) => {
    if (disabled) return;
    if (selected.includes(id)) {
      onChange(selected.filter((m) => m !== id));
    } else {
      onChange([...selected, id]);
    }
  };

  const applyFeaturedPack = (pack: GotchaFeaturedMotifPack) => {
    if (disabled) return;
    const allAlreadyActive = pack.motifIds.every((id) => selected.includes(id));
    if (allAlreadyActive) {
      onChange(
        selected.filter(
          (id) => !pack.motifIds.includes(id as (typeof pack.motifIds)[number])
        )
      );
      return;
    }
    const merged = new Set<GotchaIllustrationMotifId>(selected);
    for (const id of pack.motifIds) {
      merged.add(id);
    }
    onChange(Array.from(merged));
  };

  const handleAddInlineCustom = () => {
    if (disabled) return;
    const trimmed = customInput.trim();
    if (!trimmed) return;
    setErrorNotice(null);
    const id = createInlineCustomMotifId(trimmed);
    if (!selected.includes(id)) {
      onChange([...selected, id]);
    }
    setCustomInput("");
    setStatusNotice(
      tx(
        `已加入本次海報自訂元素：「${trimmed}」`,
        `Added custom element to this poster: "${trimmed}"`
      )
    );
  };

  const handlePrebuildFeatured = async () => {
    if (disabled || isPrebuilding) return;
    const trimmed = customInput.trim();
    if (!trimmed) return;
    setIsPrebuilding(true);
    setErrorNotice(null);
    setStatusNotice(null);
    try {
      const apiMode = getStoredApiMode();
      const emoji = QUICK_EMOJIS[emojiIdx] ?? "⭐";
      const res = await fetch("/api/brand-motifs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          [API_MODE_HEADER]: apiMode,
        },
        body: JSON.stringify({
          apiMode,
          input: trimmed,
          emoji,
          category: activeCategory === "all" ? "custom" : activeCategory,
        }),
      });
      const data = (await res.json()) as {
        motif?: CustomFeaturedMotif;
        error?: string;
        details?: string;
      };
      if (!res.ok || !data.motif) {
        throw new Error(
          data.details || data.error || "Failed to pre-build featured element."
        );
      }
      const created = data.motif;
      setSavedFeatured((prev) => [created, ...prev]);
      if (!selected.includes(created.id)) {
        onChange([...selected, created.id]);
      }
      setCustomInput("");
      setStatusNotice(
        tx(
          `已 AI 預建並存入 VPS 精選庫：${created.emoji} ${created.labelZh}（日後皆可直接點選使用）`,
          `Pre-built & saved to VPS Featured Library: ${created.emoji} ${created.labelEn} (reusable anytime)`
        )
      );
    } catch (err) {
      setErrorNotice(
        err instanceof Error
          ? err.message
          : tx("預建精選元素失敗。", "Failed to pre-build featured element.")
      );
    } finally {
      setIsPrebuilding(false);
    }
  };

  const handleDeleteSavedFeatured = async (
    motif: CustomFeaturedMotif,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    if (disabled || deletingId) return;
    setDeletingId(motif.id);
    setErrorNotice(null);
    try {
      const res = await fetch(
        `/api/brand-motifs/${encodeURIComponent(motif.id)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        throw new Error("Failed to remove featured element.");
      }
      setSavedFeatured((prev) => prev.filter((m) => m.id !== motif.id));
      if (selected.includes(motif.id)) {
        onChange(selected.filter((id) => id !== motif.id));
      }
    } catch (err) {
      setErrorNotice(
        err instanceof Error
          ? err.message
          : tx("刪除精選元素失敗。", "Failed to delete featured element.")
      );
    } finally {
      setDeletingId(null);
    }
  };

  const inlineCustomMotifs = useMemo(
    () => selected.filter((id): id is `custom:${string}` => isInlineCustomMotifId(id)),
    [selected]
  );

  const visibleBuiltIn = useMemo(() => {
    if (activeCategory === "all") return GOTCHA_ILLUSTRATION_MOTIFS;
    if (activeCategory === "custom") return [];
    return GOTCHA_ILLUSTRATION_MOTIFS.filter(
      (m) => m.category === activeCategory
    );
  }, [activeCategory]);

  const visibleFeatured = useMemo(() => {
    if (activeCategory === "all" || activeCategory === "custom") {
      return savedFeatured;
    }
    return savedFeatured.filter((m) => m.category === activeCategory);
  }, [activeCategory, savedFeatured]);

  const isTeal = accentTone === "teal";
  const currentEmoji = QUICK_EMOJIS[emojiIdx] ?? "⭐";

  return (
    <div
      className={cn(
        "space-y-3 rounded-xl border p-3",
        isTeal
          ? "border-[#4E8D7C]/35 bg-[#4E8D7C]/[0.05]"
          : "border-amber-500/35 bg-amber-500/[0.04]"
      )}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Sparkles
            className={cn(
              "size-3.5",
              isTeal ? "text-[#4E8D7C]" : "text-amber-600 dark:text-amber-400"
            )}
          />
          <span className="text-[11px] font-bold uppercase tracking-wider text-foreground">
            {tx(
              "GOTCHA 品牌可愛插畫元素融合（可複選＋自訂預建）",
              "GOTCHA Brand Illustration Elements (Multi-Select & Custom)"
            )}
          </span>
          <Badge variant="outline" className="text-[10px]">
            {tx(
              `共 ${GOTCHA_ILLUSTRATION_MOTIFS.length + savedFeatured.length} 款可選`,
              `${GOTCHA_ILLUSTRATION_MOTIFS.length + savedFeatured.length} Available`
            )}
          </Badge>
          {selected.length > 0 && (
            <Badge
              className={cn(
                "text-[10px] text-white",
                isTeal
                  ? "bg-[#4E8D7C] hover:bg-[#4E8D7C]"
                  : "bg-amber-600 hover:bg-amber-600"
              )}
            >
              {tx(`已選 ${selected.length} 項`, `${selected.length} Selected`)}
            </Badge>
          )}
        </div>
        {selected.length > 0 && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange([])}
            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-destructive cursor-pointer disabled:opacity-50"
          >
            <X className="size-3" />
            {tx("清除全部", "Clear all")}
          </button>
        )}
      </div>

      {!compact && (
        <p className="text-[11px] text-muted-foreground">
          {tx(
            "提供 15 款內建品牌角色與場景、一鍵精選主題包，並可自由輸入或 AI 預建專屬精選元素存入 VPS 庫（全站公告與飲品點心模式通用），確保主角清晰、GOTCHA Logo 完全乾淨不變形。",
            "Choose from 15 built-in brand characters & elements, apply 1-click featured packs, or type & pre-build your own reusable featured elements saved to VPS — keeping your hero crisp and GOTCHA PNG logo untouched."
          )}
        </p>
      )}

      {/* 1-Click Pre-Built Featured Element Packs */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          <Layers className="size-3" />
          <span>
            {tx("一鍵套用精選元素包", "1-Click Pre-Built Featured Packs")}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {GOTCHA_FEATURED_MOTIF_PACKS.map((pack) => {
            const isPackActive = pack.motifIds.every((id) =>
              selected.includes(id)
            );
            return (
              <button
                key={pack.id}
                type="button"
                disabled={disabled}
                onClick={() => applyFeaturedPack(pack)}
                title={isZh ? pack.descZh : pack.descEn}
                className={cn(
                  "inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-50",
                  isPackActive
                    ? isTeal
                      ? "border-[#4E8D7C] bg-[#4E8D7C]/15 text-[#2F6A5B] dark:text-emerald-300"
                      : "border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                    : "border-border/70 bg-background/80 text-muted-foreground hover:border-foreground/30 hover:text-foreground"
                )}
              >
                <span>{pack.emoji}</span>
                <span>{isZh ? pack.labelZh : pack.labelEn}</span>
                {isPackActive && <Check className="size-3" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-1 border-t border-border/50 pt-2">
        {GOTCHA_MOTIF_CATEGORIES.map((cat) => {
          const isCatActive = activeCategory === cat.id;
          const count =
            cat.id === "all"
              ? GOTCHA_ILLUSTRATION_MOTIFS.length + savedFeatured.length
              : cat.id === "custom"
                ? savedFeatured.length + inlineCustomMotifs.length
                : GOTCHA_ILLUSTRATION_MOTIFS.filter(
                    (m) => m.category === cat.id
                  ).length +
                  savedFeatured.filter((m) => m.category === cat.id).length;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer",
                isCatActive
                  ? isTeal
                    ? "bg-[#4E8D7C] text-white"
                    : "bg-amber-600 text-white"
                  : "bg-background/70 text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <span>{cat.emoji}</span>
              <span>{isZh ? cat.labelZh : cat.labelEn}</span>
              <span
                className={cn(
                  "rounded-full px-1 text-[9px]",
                  isCatActive
                    ? "bg-white/20 text-white"
                    : "bg-muted text-muted-foreground"
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Multi-Select Element Pills (Built-In + VPS Pre-Built Featured + Inline Custom) */}
      <div className="flex flex-wrap gap-1.5">
        {/* Built-in 15 curated elements */}
        {visibleBuiltIn.map((motif) => {
          const isActive = selected.includes(motif.id);
          const primaryLabel = isZh ? motif.labelZh : motif.labelEn;
          const secondaryHint =
            motif.id === "seasonal-holiday"
              ? isZh
                ? seasonalInfo.labelZh
                : seasonalInfo.labelEn
              : isZh
                ? motif.shortDescZh
                : null;

          return (
            <button
              key={motif.id}
              type="button"
              disabled={disabled}
              onClick={() => toggleMotif(motif.id)}
              title={`${primaryLabel} — ${
                motif.id === "seasonal-holiday"
                  ? isZh
                    ? seasonalInfo.labelZh
                    : seasonalInfo.labelEn
                  : isZh
                    ? motif.shortDescZh
                    : motif.shortDescEn
              }`}
              className={cn(
                "group inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-left transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60",
                isActive
                  ? isTeal
                    ? "border-[#4E8D7C] bg-[#4E8D7C] text-white shadow-xs"
                    : "border-amber-600 bg-amber-600 text-white shadow-xs"
                  : isTeal
                    ? "border-border/80 bg-background text-foreground hover:border-[#4E8D7C]/60 hover:bg-[#4E8D7C]/10"
                    : "border-border/80 bg-background text-foreground hover:border-amber-500/60 hover:bg-amber-500/10"
              )}
            >
              <span className="text-xs leading-none">{motif.emoji}</span>
              <span className="text-[11px] font-semibold leading-tight">
                {primaryLabel}
              </span>
              {!compact && secondaryHint && (
                <span
                  className={cn(
                    "hidden text-[10px] sm:inline",
                    isActive ? "text-white/85" : "text-muted-foreground"
                  )}
                >
                  · {secondaryHint}
                </span>
              )}
              {isActive && <Check className="size-3 shrink-0" />}
            </button>
          );
        })}

        {/* User Pre-Built Featured Elements (Persisted on VPS) */}
        {visibleFeatured.map((motif) => {
          const isActive = selected.includes(motif.id);
          const primaryLabel = isZh ? motif.labelZh : motif.labelEn;
          const secondaryHint = isZh ? motif.shortDescZh : motif.shortDescEn;
          return (
            <div
              key={motif.id}
              className={cn(
                "inline-flex items-center rounded-full border transition-all",
                isActive
                  ? isTeal
                    ? "border-[#4E8D7C] bg-[#4E8D7C] text-white shadow-xs"
                    : "border-amber-600 bg-amber-600 text-white shadow-xs"
                  : "border-amber-500/45 bg-amber-500/[0.08] text-foreground hover:border-amber-500/80"
              )}
            >
              <button
                type="button"
                disabled={disabled}
                onClick={() => toggleMotif(motif.id)}
                title={`${primaryLabel} (${tx("自訂精選元素", "Pre-Built Featured Element")}) — ${secondaryHint}`}
                className="inline-flex items-center gap-1.5 py-1 pl-2.5 pr-1.5 text-left cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="text-xs leading-none">{motif.emoji}</span>
                <span className="text-[11px] font-semibold leading-tight">
                  {primaryLabel}
                </span>
                <Star
                  className={cn(
                    "size-2.5 shrink-0",
                    isActive
                      ? "fill-white text-white"
                      : "fill-amber-500 text-amber-500"
                  )}
                />
                {isActive && <Check className="size-3 shrink-0" />}
              </button>
              <button
                type="button"
                disabled={disabled || deletingId === motif.id}
                onClick={(e) => void handleDeleteSavedFeatured(motif, e)}
                title={tx("從 VPS 精選庫移除", "Remove from VPS Featured Library")}
                aria-label={tx("刪除精選元素", "Delete featured element")}
                className={cn(
                  "mr-1 inline-flex size-4 items-center justify-center rounded-full transition-colors cursor-pointer",
                  isActive
                    ? "text-white/80 hover:bg-white/20 hover:text-white"
                    : "text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
                )}
              >
                {deletingId === motif.id ? (
                  <Loader2 className="size-2.5 animate-spin" />
                ) : (
                  <Trash2 className="size-2.5" />
                )}
              </button>
            </div>
          );
        })}

        {/* Active Inline Typed Custom Elements (`custom:...`) */}
        {inlineCustomMotifs.map((id) => {
          const text = extractInlineCustomMotifText(id);
          return (
            <div
              key={id}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs",
                isTeal
                  ? "border-[#4E8D7C] bg-[#4E8D7C]"
                  : "border-amber-600 bg-amber-600"
              )}
            >
              <span>🎨</span>
              <span>{text}</span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => toggleMotif(id)}
                title={tx("移除此自訂元素", "Remove custom element")}
                aria-label={tx("移除自訂元素", "Remove custom element")}
                className="ml-0.5 inline-flex size-4 items-center justify-center rounded-full text-white/85 hover:bg-white/20 hover:text-white cursor-pointer"
              >
                <X className="size-2.5" />
              </button>
            </div>
          );
        })}

        {activeCategory === "custom" &&
          visibleFeatured.length === 0 &&
          inlineCustomMotifs.length === 0 && (
            <p className="py-1 text-[11px] text-muted-foreground">
              {tx(
                "尚未建立自訂精選元素。請在下方輸入角色或元素，點擊「預建並存入精選庫」即可永久重複使用！",
                "No custom featured elements yet. Type any character or motif below and click 'Pre-Build & Save Featured' to reuse it anytime!"
              )}
            </p>
          )}
      </div>

      {/* Type-In Custom Element + Pre-Build Featured Element Creator */}
      <div className="space-y-1.5 border-t border-border/50 pt-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={disabled || isPrebuilding}
            onClick={() => setEmojiIdx((prev) => (prev + 1) % QUICK_EMOJIS.length)}
            title={tx("點擊切換圖示 Emoji", "Click to cycle emoji icon")}
            className="inline-flex h-8 w-9 shrink-0 items-center justify-center rounded-md border border-border/80 bg-background text-sm hover:bg-muted cursor-pointer disabled:opacity-50"
          >
            {currentEmoji}
          </button>
          <Input
            value={customInput}
            onChange={(e) => setCustomInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddInlineCustom();
              }
            }}
            disabled={disabled || isPrebuilding}
            placeholder={tx(
              "自行輸入新角色／元素（如：穿奧蘭多球衣的小熊、微笑抹茶甜筒…）",
              "Type any custom character/element (e.g., Smiling matcha bear, Cute corgi holding boba...)"
            )}
            className="h-8 min-w-[180px] flex-1 bg-background text-xs"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled || isPrebuilding || !customInput.trim()}
            onClick={handleAddInlineCustom}
            className="h-8 gap-1 px-2.5 text-[11px]"
          >
            <Plus className="size-3.5" />
            {tx("加入本次", "Add Once")}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={disabled || isPrebuilding || !customInput.trim()}
            onClick={() => void handlePrebuildFeatured()}
            className={cn(
              "h-8 gap-1 px-2.5 text-[11px] text-white",
              isTeal
                ? "bg-[#4E8D7C] hover:bg-[#3f7566]"
                : "bg-amber-600 hover:bg-amber-700"
            )}
          >
            {isPrebuilding ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                {tx("AI 預建中…", "Pre-Building…")}
              </>
            ) : (
              <>
                <BookmarkPlus className="size-3.5" />
                {tx("預建並存入精選庫", "Pre-Build & Save Featured")}
              </>
            )}
          </Button>
        </div>

        {statusNotice && (
          <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
            ✓ {statusNotice}
          </p>
        )}
        {errorNotice && (
          <p className="text-[11px] font-medium text-destructive">
            {errorNotice}
          </p>
        )}
      </div>
    </div>
  );
}
