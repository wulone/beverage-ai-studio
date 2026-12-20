"use client";

import { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Flame,
  Loader2,
  Palette,
  RefreshCw,
  Snowflake,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  KAWAII_HYBRID_PRESET,
  isKawaiiHybridStyleText,
} from "@/lib/ai/prompts";
import { cn } from "@/lib/utils";
import type { StudioController } from "@/hooks/useStudioState";
import type { AtmosphereResponse, StudioTemperature } from "@/types/studio";
import { BilingualPromptPanel } from "./BilingualPromptPanel";
import { BrandMotifsSelector } from "./BrandMotifsSelector";
import { parseApiError } from "./deliverables";

interface Step3AtmosphereProps {
  studio: StudioController;
}

const TEMPERATURE_OPTIONS: {
  value: StudioTemperature;
  label: string;
  zhLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { value: "auto", label: "Auto Detect", zhLabel: "AI 自動偵測", icon: Sparkles },
  { value: "cold", label: "Cold Drink", zhLabel: "冰飲 / 冷凝水珠", icon: Snowflake },
  { value: "hot", label: "Hot Drink", zhLabel: "熱飲 / 溫潤蒸氣", icon: Flame },
];

const BEVERAGE_ATMOSPHERE_PRESETS = [
  "夏日午後陽光灑落天然石材吧台、清透果香與沁涼水珠",
  "日系極簡原木茶室、溫潤散射自然光、質感手作職人氛圍",
  "摩登精品咖啡廳水磨石檯面、逆光透亮琥珀茶色與俐落陰影",
  "微醺都會夜間吧台、高級戲劇光影與冰塊晶透折射",
];

const SNACK_ATMOSPHERE_PRESETS = [
  "Warm Artisan Bakery Morning Light · 歐式手作烘焙晨光與天然亞麻石材檯面",
  "Authentic Dim Sum Tea House Steam & Wood · 港式茶樓溫潤原木、熱氣蒸騰與暖光側逆光",
  "Minimalist Japanese Sushi Counter · 日系極簡檜木壽司吧台、純淨柔光與職人石板器皿",
  "Boutique Patisserie Marble & Golden Hour · 精品法式甜點大理石桌面、酥脆焦糖金黃光澤",
];

export function Step3Atmosphere({ studio }: Step3AtmosphereProps) {
  const { state, activeItem, updateState, getBlob, setActiveStep } = studio;

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detectedTemp, setDetectedTemp] = useState<"cold" | "hot" | null>(null);
  const [trendNotes, setTrendNotes] = useState<{
    zhTW: string;
    en: string;
  } | null>(null);

  const isSnackMode =
    state.productCategory === "snack" ||
    (state.productCategory !== "beverage" &&
      state.detectedProductCategory === "snack");
  const ATMOSPHERE_PRESETS = isSnackMode
    ? SNACK_ATMOSPHERE_PRESETS
    : BEVERAGE_ATMOSPHERE_PRESETS;

  const isKawaiiHybridActive =
    isKawaiiHybridStyleText(state.atmospherePrompt?.en) ||
    isKawaiiHybridStyleText(state.atmosphereInput);

  const handleApplyKawaiiHybridPreset = () => {
    updateState({
      atmosphereInput: KAWAII_HYBRID_PRESET.promptZhTW,
      atmospherePrompt: {
        zhTW: KAWAII_HYBRID_PRESET.promptZhTW,
        en: KAWAII_HYBRID_PRESET.promptEn,
        reasoningZhTW:
          "通用型日系手繪水彩混合實拍風格：適用於任何手搖飲品、雞蛋仔、蛋塔、港點或壽司。維持實物 100% 擬真誘人質感，並於 Step 5 自動生成 3 款日系手繪水彩公仔互動變體。",
        reasoningEn:
          "Universal Photo-Real Hero + Kawaii Japanese Watercolor Mascot Hybrid: adapts to any beverage or snack cutout, preserving 100% photo-realistic culinary textures while unlocking 3 curated Japanese watercolor/gouache mascot variations in Step 5.",
      },
    });
  };

  const handleGenerateAtmosphere = async () => {
    setLoading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("drinkName", state.drinkName.trim());
      formData.append("ingredients", state.ingredients.trim());
      formData.append("userAtmosphere", state.atmosphereInput.trim());
      formData.append("temperature", state.temperature);
      formData.append("productCategory", state.productCategory ?? "auto");

      const blobKey =
        activeItem?.cutoutStatus === "done" && activeItem.cutoutBlobKey
          ? activeItem.cutoutBlobKey
          : activeItem?.rawBlobKey;

      if (blobKey) {
        const blob = await getBlob(blobKey);
        if (blob) {
          formData.append(
            "image",
            new File([blob], activeItem?.fileName || "product.png", {
              type: blob.type || "image/png",
            })
          );
        }
      }

      const res = await fetch("/api/ai/atmosphere", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        throw new Error(await parseApiError(res));
      }

      const data = (await res.json()) as AtmosphereResponse;

      setDetectedTemp(data.detectedTemperature);
      if (data.trendNotesZhTW || data.trendNotesEn) {
        setTrendNotes({
          zhTW: data.trendNotesZhTW,
          en: data.trendNotesEn,
        });
      }

      updateState({
        temperature:
          state.temperature === "auto"
            ? data.detectedTemperature
            : state.temperature,
        ...(data.detectedProductCategory
          ? { detectedProductCategory: data.detectedProductCategory }
          : {}),
        atmospherePrompt: {
          zhTW: data.bilingualPrompt.zhTW,
          en: data.bilingualPrompt.en,
          reasoningZhTW:
            data.bilingualPrompt.reasoningZhTW || data.trendNotesZhTW,
          reasoningEn: data.bilingualPrompt.reasoningEn || data.trendNotesEn,
        },
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to generate smart atmosphere visual direction."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleEnglishEdit = (enValue: string) => {
    updateState({
      atmospherePrompt: {
        zhTW:
          state.atmospherePrompt?.zhTW ||
          state.atmosphereInput ||
          "手動編輯英文視覺提示詞",
        en: enValue,
        reasoningZhTW: state.atmospherePrompt?.reasoningZhTW,
        reasoningEn: state.atmospherePrompt?.reasoningEn,
      },
    });
  };

  const activeTempDisplay =
    detectedTemp ?? (state.temperature !== "auto" ? state.temperature : null);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs">
              STEP 03
            </Badge>
            <Badge className="bg-amber-500/15 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300">
              {isSnackMode
                ? "AI Culinary & Food Styling Direction"
                : "AI Smart Atmosphere & Trend Styling"}
            </Badge>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">
            Atmosphere &amp; Visual Direction
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Describe your desired mood in Traditional Chinese or English, choose
            serving temperature, or pick a signature universal commercial style
            preset below.
          </p>
        </div>

        <Button
          onClick={handleGenerateAtmosphere}
          disabled={loading}
          className="gap-2 bg-amber-600 text-white hover:bg-amber-700"
        >
          {loading ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Sparkles className="size-4" />
          )}
          AI Smart Atmosphere
        </Button>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>Atmosphere Generation Failed</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            <Button
              size="sm"
              variant="outline"
              onClick={handleGenerateAtmosphere}
              className="gap-1.5"
            >
              <RefreshCw className="size-3.5" />
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Atmosphere & Temperature Form */}
      <Card className="border-border/80 bg-card/90 shadow-xs">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Palette className="size-4 text-amber-500" />
            Scene Direction &amp; Beverage Temperature
          </CardTitle>
          <CardDescription>
            Cold drinks automatically receive frosty macro condensation droplets
            and sunlit translucent backlighting; hot drinks receive soft rising
            steam wisps and warm tactile surface contrast.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Temperature Selector */}
          <div className="space-y-2.5">
            <Label className="text-sm font-medium">
              Product Temperature（商品冷熱狀態）
            </Label>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {TEMPERATURE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = state.temperature === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => updateState({ temperature: opt.value })}
                    className={cn(
                      "flex items-center gap-3 rounded-xl border p-3 text-left transition-all cursor-pointer",
                      active
                        ? "border-amber-500 bg-amber-500/10 ring-2 ring-amber-500/20"
                        : "border-border/80 bg-background/70 hover:border-amber-500/40"
                    )}
                  >
                    <div
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-lg",
                        active
                          ? opt.value === "cold"
                            ? "bg-sky-500 text-white"
                            : opt.value === "hot"
                              ? "bg-orange-500 text-white"
                              : "bg-amber-500 text-white"
                          : "bg-muted text-muted-foreground"
                      )}
                    >
                      <Icon className="size-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold">{opt.label}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {opt.zhLabel}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Featured Universal Hybrid Style Preset */}
          <div className="space-y-2">
            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Featured Universal Style Preset（通用日系爆款風格 · 飲品與點心皆適用）
            </Label>
            <button
              type="button"
              onClick={handleApplyKawaiiHybridPreset}
              className={cn(
                "flex w-full flex-col gap-2 rounded-xl border bg-gradient-to-r from-pink-500/10 via-amber-500/10 to-emerald-500/10 p-3.5 text-left transition-all cursor-pointer",
                isKawaiiHybridActive
                  ? "border-[#4E8D7C] ring-2 ring-[#4E8D7C]/35 shadow-sm"
                  : "border-pink-400/40 hover:border-[#4E8D7C]/70"
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex size-7 items-center justify-center rounded-lg bg-[#4E8D7C] text-white">
                    <Sparkles className="size-3.5" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-foreground">
                      {KAWAII_HYBRID_PRESET.labelEn}{" "}
                      <span className="font-semibold text-[#2F6A5B] dark:text-emerald-300">
                        ({KAWAII_HYBRID_PRESET.labelZh})
                      </span>
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      100% Photo-Realistic Hero Drink/Snack + Hand-Drawn Japanese
                      Watercolor Bunny, Cat Chef &amp; Pearl Spirit Mascots
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge variant="outline" className="text-[10px]">
                    {KAWAII_HYBRID_PRESET.badgeText}
                  </Badge>
                  {isKawaiiHybridActive && (
                    <Badge className="bg-[#4E8D7C] text-[10px] text-white hover:bg-[#4E8D7C]">
                      Active · Ready for Step 5
                    </Badge>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-0.5 text-[10px] text-muted-foreground">
                <span className="rounded-md bg-background/80 px-2 py-0.5 border border-border/60">
                  V1 暖陽櫻花街景＋公仔歡呼版
                </span>
                <span className="rounded-md bg-background/80 px-2 py-0.5 border border-border/60">
                  V2 粉彩水彩茶屋＋珍珠精靈版 (#4E8D7C)
                </span>
                <span className="rounded-md bg-background/80 px-2 py-0.5 border border-border/60">
                  V3 活力水粉慶典＋圍繞互動版
                </span>
              </div>
            </button>
          </div>

          {/* Universal GOTCHA Brand Illustration Elements Multi-Select Bar */}
          <BrandMotifsSelector
            selected={state.selectedBrandMotifs ?? []}
            onChange={(next) => updateState({ selectedBrandMotifs: next })}
            disabled={loading}
            accentTone="amber"
          />

          {/* Custom Atmosphere Textarea */}
          <div className="space-y-2.5">
            <Label htmlFor="atmosphere-textarea" className="text-sm font-medium">
              Custom Atmosphere &amp; Surface Mood（自訂風格與場景描述）
            </Label>
            <Textarea
              id="atmosphere-textarea"
              value={state.atmosphereInput}
              onChange={(e) => updateState({ atmosphereInput: e.target.value })}
              placeholder="留空可直接交由 AI 依據商品與配料智慧設計，或點擊上方通用日系風格 / 下方快選標籤..."
              className="min-h-24 resize-y text-sm leading-relaxed"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {ATMOSPHERE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => updateState({ atmosphereInput: preset })}
                  className="rounded-full border border-border/80 bg-background px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-amber-500/50 hover:text-foreground cursor-pointer"
                >
                  + {preset}
                </button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Detected Temperature & Market Trend Insights */}
      {(activeTempDisplay || trendNotes) && (
        <Card className="border-amber-500/30 bg-amber-500/[0.03] shadow-xs">
          <CardContent className="space-y-3 pt-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                className={cn(
                  "gap-1.5",
                  activeTempDisplay === "cold"
                    ? "bg-sky-500/15 text-sky-700 hover:bg-sky-500/15 dark:text-sky-300"
                    : "bg-orange-500/15 text-orange-700 hover:bg-orange-500/15 dark:text-orange-300"
                )}
              >
                {activeTempDisplay === "cold" ? (
                  <>
                    <Snowflake className="size-3.5" />
                    Detected Temperature: Cold 冰飲 (Macro Condensation Enabled)
                  </>
                ) : (
                  <>
                    <Flame className="size-3.5" />
                    Detected Temperature: Hot 熱飲 (Delicate Steam Wisps Enabled)
                  </>
                )}
              </Badge>
              {trendNotes && (
                <Badge variant="outline" className="gap-1 text-xs">
                  <TrendingUp className="size-3 text-amber-500" />
                  Market Trend Insight
                </Badge>
              )}
            </div>

            {trendNotes && (
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-lg border border-border/60 bg-background/80 p-3 text-xs leading-relaxed">
                  <p className="mb-1 font-semibold text-foreground">
                    市場視覺趨勢洞察（繁體中文）
                  </p>
                  <p className="text-muted-foreground">{trendNotes.zhTW}</p>
                </div>
                <div className="rounded-lg border border-border/60 bg-background/80 p-3 text-xs leading-relaxed">
                  <p className="mb-1 font-semibold text-foreground">
                    Commercial Trend Notes (EN)
                  </p>
                  <p className="text-muted-foreground">{trendNotes.en}</p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Bilingual Prompt Transparency (Editable English Payload) */}
      <BilingualPromptPanel
        title="Step 3 · Bilingual Atmosphere Prompt (Editable English Payload)"
        subtitle="Review the Traditional Chinese interpretation on the left. You may fine-tune the English prompt on the right — ONLY this English prompt is sent to Nano Banana in Step 5."
        prompt={
          state.atmospherePrompt ?? {
            zhTW:
              state.atmosphereInput ||
              "尚未產生 AI 智慧氛圍提示詞。點擊右上角「AI Smart Atmosphere」，或於右側直接輸入英文場景提示詞。",
            en: "",
          }
        }
        editableEnglish
        onEnglishChange={handleEnglishEdit}
        englishPlaceholder="Click 'AI Smart Atmosphere' above or write custom English commercial scene direction here..."
      />

      {/* Footer Nav */}
      <div className="flex items-center justify-between border-t border-border/70 pt-4">
        <Button
          variant="outline"
          onClick={() => setActiveStep(2)}
          className="gap-2"
        >
          <ArrowLeft className="size-4" />
          Back to Step 2
        </Button>
        <Button size="lg" onClick={() => setActiveStep(4)} className="gap-2">
          Next: Step 4 · Marketing Copy
          <ArrowRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}
