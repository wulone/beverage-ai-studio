"use client";

import { useMemo } from "react";
import { Check, Sparkles, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  GOTCHA_ILLUSTRATION_MOTIFS,
  resolveSeasonalMotifDescriptor,
  type GotchaIllustrationMotifId,
} from "@/lib/brand/illustration-motifs";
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

export function BrandMotifsSelector({
  selected,
  onChange,
  disabled = false,
  compact = false,
  activeTheme,
  accentTone = "teal",
}: BrandMotifsSelectorProps) {
  const { isZh, tx } = useUiLocale();

  const seasonalInfo = useMemo(
    () => resolveSeasonalMotifDescriptor(new Date(), activeTheme),
    [activeTheme]
  );

  const toggleMotif = (id: GotchaIllustrationMotifId) => {
    if (disabled) return;
    if (selected.includes(id)) {
      onChange(selected.filter((m) => m !== id));
    } else {
      onChange([...selected, id]);
    }
  };

  const isTeal = accentTone === "teal";

  return (
    <div
      className={cn(
        "space-y-2 rounded-xl border p-3",
        isTeal
          ? "border-[#4E8D7C]/35 bg-[#4E8D7C]/[0.05]"
          : "border-amber-500/35 bg-amber-500/[0.04]"
      )}
    >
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
              "GOTCHA 品牌可愛插畫元素融合（可複選）",
              "GOTCHA Brand Illustration Elements (Multi-Select)"
            )}
          </span>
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
            "可將品牌專屬可愛元素自然融入任何畫風，同時確保主角商品清晰誘人、GOTCHA 透明 PNG Logo 區域完全乾淨不變形。",
            "Blend charming brand-consistent motifs into any art style while keeping your hero product crisp and preserving the exact transparent GOTCHA PNG logo zone cleanly."
          )}
        </p>
      )}

      <div className="flex flex-wrap gap-1.5">
        {GOTCHA_ILLUSTRATION_MOTIFS.map((motif) => {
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
              title={`${primaryLabel}${secondaryHint ? ` — ${secondaryHint}` : ""}`}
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
      </div>
    </div>
  );
}
