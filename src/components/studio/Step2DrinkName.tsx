"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Tag,
  X,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { StudioController } from "@/hooks/useStudioState";
import type { DrinkSuggestion, SuggestNameResponse } from "@/types/studio";
import { BilingualPromptPanel } from "./BilingualPromptPanel";
import { parseApiError } from "./deliverables";

interface Step2DrinkNameProps {
  studio: StudioController;
}

const QUICK_BEVERAGE_TOPPINGS = [
  "新鮮紅葡萄柚果粒",
  "愛玉",
  "冰塊",
  "黑糖珍珠",
  "芝士奶蓋",
  "新鮮檸檬片",
  "宇治抹茶粉",
  "椰果",
  "寒天晶球",
  "新鮮草莓丁",
];

const QUICK_SNACK_INGREDIENTS = [
  "千層酥皮",
  "焦糖卡士達蛋液",
  "鮮甜整隻蝦仁",
  "水晶澄粉薄皮",
  "現烤格紋鬆餅",
  "炙燒鮭魚與酪梨",
  "手工黑糖鮮奶油",
  "宇治抹茶淋醬",
  "新鮮草莓與糖粉",
  "竹蒸籠現蒸熱氣",
];

function parseIngredientTags(raw: string): string[] {
  return raw
    .split(/[,，、\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function Step2DrinkName({ studio }: Step2DrinkNameProps) {
  const { state, activeItem, blobUrls, updateState, getBlob, setActiveStep } =
    studio;

  const [tagDraft, setTagDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSnackMode =
    state.productCategory === "snack" ||
    (state.productCategory !== "beverage" &&
      state.detectedProductCategory === "snack");

  const QUICK_TOPPINGS = isSnackMode
    ? QUICK_SNACK_INGREDIENTS
    : QUICK_BEVERAGE_TOPPINGS;

  const ingredientTags = useMemo(
    () => parseIngredientTags(state.ingredients),
    [state.ingredients]
  );

  const syncTags = (tags: string[]) => {
    const unique = Array.from(new Set(tags.map((t) => t.trim()).filter(Boolean)));
    updateState({ ingredients: unique.join("、") });
  };

  const handleAddTag = (value?: string) => {
    const toAdd = (value ?? tagDraft).trim();
    if (!toAdd) return;
    syncTags([...ingredientTags, ...parseIngredientTags(toAdd)]);
    if (!value) setTagDraft("");
  };

  const handleRemoveTag = (tag: string) => {
    syncTags(ingredientTags.filter((t) => t !== tag));
  };

  const handleSuggestNames = async () => {
    setLoading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("drinkName", state.drinkName.trim());
      formData.append("ingredients", state.ingredients.trim());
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

      const res = await fetch("/api/ai/suggest-name", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        throw new Error(await parseApiError(res));
      }

      const data = (await res.json()) as SuggestNameResponse;
      updateState({
        nameSuggestions: data.suggestions ?? [],
        namePrompt: data.bilingualPrompt ?? null,
        ...(data.detectedProductCategory
          ? { detectedProductCategory: data.detectedProductCategory }
          : {}),
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to generate product name suggestions."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSelectSuggestion = (suggestion: DrinkSuggestion) => {
    updateState({ drinkName: suggestion.nameZhTW });
  };

  const previewKey =
    activeItem?.cutoutStatus === "done" && activeItem.cutoutBlobKey
      ? activeItem.cutoutBlobKey
      : activeItem?.rawBlobKey;
  const previewUrl = previewKey ? blobUrls[previewKey] : undefined;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs">
              STEP 02
            </Badge>
            <Badge className="bg-amber-500/15 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300">
              {isSnackMode
                ? "Multimodal Snack & Culinary Naming"
                : "Multimodal Gemini Naming"}
            </Badge>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">
            {isSnackMode
              ? "Snack / Dish Name & Ingredients"
              : "Product Name & Ingredients"}
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Define your commercial beverage or snack name (also used in Google
            Drive versioned subfolder &amp; filenames) and key ingredients, or
            let Gemini inspect the photo and suggest mouthwatering menu names
            (e.g., 葡式千層蛋塔 / 水晶鮮蝦餃 / 葡萄柚綠茶).
          </p>
        </div>

        <Button
          onClick={handleSuggestNames}
          disabled={loading}
          className="gap-2 bg-amber-600 text-white hover:bg-amber-700"
        >
          {loading ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Sparkles className="size-4" />
          )}
          AI Auto-Suggest
        </Button>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>AI Suggestion Error</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            <Button
              size="sm"
              variant="outline"
              onClick={handleSuggestNames}
              className="gap-1.5"
            >
              <RefreshCw className="size-3.5" />
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Main Configuration Card */}
      <div className="grid gap-6 lg:grid-cols-[1fr_260px]">
        <Card className="border-border/80 bg-card/90 shadow-xs">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Tag className="size-4 text-amber-500" />
              Beverage Identity &amp; Toppings
            </CardTitle>
            <CardDescription>
              Used for commercial styling, flavor cues, copywriting, and final
              Google Drive file naming (`YYYY-MM-DD - [Drink Name] - ...`).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Drink Name Input */}
            <div className="space-y-2">
              <Label htmlFor="drink-name-input" className="text-sm font-medium">
                Drink Name（飲品名稱）
              </Label>
              <Input
                id="drink-name-input"
                value={state.drinkName}
                onChange={(e) => updateState({ drinkName: e.target.value })}
                placeholder="例如：葡萄柚綠茶、黑糖珍珠鮮奶、芝士宇治抹茶"
                className="h-11 text-base"
              />
            </div>

            {/* Interactive Ingredients Tag Input */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label
                  htmlFor="ingredient-tag-input"
                  className="text-sm font-medium"
                >
                  Added Ingredients &amp; Toppings（配料與視覺風味元素）
                </Label>
                {ingredientTags.length > 0 && (
                  <button
                    type="button"
                    onClick={() => updateState({ ingredients: "" })}
                    className="text-xs text-muted-foreground hover:text-destructive cursor-pointer"
                  >
                    Clear all
                  </button>
                )}
              </div>

              <div className="flex gap-2">
                <Input
                  id="ingredient-tag-input"
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddTag();
                    }
                  }}
                  placeholder="輸入配料後按 Enter 加入（例如：新鮮紅葡萄柚果粒、愛玉、冰塊）"
                />
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => handleAddTag()}
                  disabled={!tagDraft.trim()}
                  className="shrink-0 gap-1.5"
                >
                  <Plus className="size-4" />
                  Add
                </Button>
              </div>

              {/* Active Ingredient Chips */}
              {ingredientTags.length > 0 ? (
                <div className="flex flex-wrap gap-2 rounded-lg border border-border/70 bg-muted/30 p-3">
                  {ingredientTags.map((tag) => (
                    <Badge
                      key={tag}
                      variant="secondary"
                      className="gap-1.5 border border-amber-500/30 bg-amber-500/10 py-1 pr-1.5 pl-2.5 text-xs font-medium text-foreground"
                    >
                      {tag}
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(tag)}
                        className="rounded-full p-0.5 hover:bg-amber-500/25 cursor-pointer"
                        aria-label={`Remove ${tag}`}
                      >
                        <X className="size-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No toppings added yet. Click quick suggestions below or type
                  your own.
                </p>
              )}

              {/* Quick-add ingredient pills */}
              <div className="space-y-1.5 pt-1">
                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Quick Add Toppings
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_TOPPINGS.map((item) => {
                    const alreadyAdded = ingredientTags.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        disabled={alreadyAdded}
                        onClick={() => handleAddTag(item)}
                        className={cn(
                          "rounded-full border px-2.5 py-1 text-xs transition-colors cursor-pointer",
                          alreadyAdded
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 cursor-default"
                            : "border-border/80 bg-background hover:border-amber-500/50 hover:bg-amber-500/5 text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {alreadyAdded ? "✓ " : "+ "}
                        {item}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Hero Reference Card */}
        <Card className="border-border/80 bg-card/80 shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Visual Reference
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div
              className={cn(
                "flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-border/80",
                activeItem?.cutoutStatus === "done"
                  ? "bg-checkerboard"
                  : "bg-muted/40"
              )}
            >
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt={activeItem?.fileName || "Active beverage"}
                  className="max-h-full max-w-full object-contain p-2"
                />
              ) : (
                <span className="px-4 text-center text-xs text-muted-foreground">
                  No photo uploaded yet
                </span>
              )}
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Gemini analyzes this beverage cup alongside your toppings to craft
              authentic commercial naming options.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* AI Drink Name Suggestion Cards */}
      {state.nameSuggestions.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">
              AI Commercial Drink Name Suggestions (Click to Apply)
            </h3>
            <Badge variant="outline" className="text-xs">
              {state.nameSuggestions.length} Concepts
            </Badge>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {state.nameSuggestions.map((s, idx) => {
              const isChosen = state.drinkName.trim() === s.nameZhTW.trim();
              return (
                <button
                  key={`${s.nameZhTW}-${idx}`}
                  type="button"
                  onClick={() => handleSelectSuggestion(s)}
                  className={cn(
                    "group flex flex-col gap-2 rounded-xl border p-4 text-left transition-all cursor-pointer",
                    isChosen
                      ? "border-amber-500 bg-amber-500/10 ring-2 ring-amber-500/20"
                      : "border-border/80 bg-card/85 hover:border-amber-500/50 hover:bg-accent/40"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-base font-semibold text-foreground">
                        {s.nameZhTW}
                      </p>
                      <p className="font-mono text-xs text-amber-700 dark:text-amber-300">
                        {s.nameEn}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "flex size-6 shrink-0 items-center justify-center rounded-full border",
                        isChosen
                          ? "border-amber-500 bg-amber-500 text-white"
                          : "border-border text-transparent group-hover:border-amber-500/50"
                      )}
                    >
                      <Check className="size-3.5" />
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-foreground/85">
                    {s.rationaleZhTW}
                  </p>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    {s.rationaleEn}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Bilingual Prompt Transparency */}
      {state.namePrompt && (
        <BilingualPromptPanel
          title="Step 2 · Bilingual Naming Context"
          prompt={state.namePrompt}
        />
      )}

      {/* Footer Nav */}
      <div className="flex items-center justify-between border-t border-border/70 pt-4">
        <Button
          variant="outline"
          onClick={() => setActiveStep(1)}
          className="gap-2"
        >
          <ArrowLeft className="size-4" />
          Back to Step 1
        </Button>
        <Button size="lg" onClick={() => setActiveStep(3)} className="gap-2">
          Next: Step 3 · Atmosphere &amp; Visuals
          <ArrowRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}
