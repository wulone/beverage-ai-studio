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

  const handleSelectSuggestion = (
    suggestion: DrinkSuggestion,
    preferLang: "en" | "es" | "zhTW" = "en"
  ) => {
    const primary =
      preferLang === "es"
        ? suggestion.nameEs || suggestion.nameEn
        : preferLang === "zhTW"
          ? suggestion.nameZhTW
          : suggestion.nameEn || suggestion.nameZhTW;

    updateState({
      drinkName: primary,
      drinkNameEn: suggestion.nameEn,
      drinkNameEs: suggestion.nameEs || "",
      drinkNameZhTW: suggestion.nameZhTW,
    });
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
                ? "Trilingual Snack & Culinary Naming (EN · ES · 繁中)"
                : "Trilingual Gemini Naming (EN · ES · 繁中)"}
            </Badge>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">
            {isSnackMode
              ? "Snack / Dish Name & Ingredients"
              : "Product Name & Ingredients"}
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Define your commercial beverage or snack name (used in Step 7 Google
            Drive subfolders with language tags like{" "}
            <code className="font-mono text-xs">[EN]</code> /{" "}
            <code className="font-mono text-xs">[ES]</code>) and key
            ingredients, or let Gemini suggest appetizing names in{" "}
            <strong className="text-foreground">
              English, Español &amp; 繁體中文
            </strong>
            .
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
          AI Auto-Suggest (EN / ES / 繁中)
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
              {isSnackMode
                ? "Snack / Dish Identity & Key Ingredients"
                : "Product Identity & Toppings"}
            </CardTitle>
            <CardDescription>
              Used for commercial styling, trilingual marketing copy, and Google
              Drive subfolder naming (`YYYY-MM-DD - [Product Name] [EN/ES] - V0`).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Product Name Input */}
            <div className="space-y-2">
              <Label htmlFor="drink-name-input" className="text-sm font-medium">
                {isSnackMode
                  ? "Product / Dish Name（餐點名稱 · English Primary）"
                  : "Product Name（商品名稱 · English Primary）"}
              </Label>
              <Input
                id="drink-name-input"
                value={state.drinkName}
                onChange={(e) => updateState({ drinkName: e.target.value })}
                placeholder={
                  isSnackMode
                    ? "e.g., Portuguese Egg Tart, Crystal Shrimp Dumplings, Belgian Waffle"
                    : "e.g., Ruby Grapefruit Green Tea, Brown Sugar Boba Milk, Matcha Cheese Foam"
                }
                className="h-11 text-base"
              />
              {(state.drinkNameEn || state.drinkNameEs || state.drinkNameZhTW) && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
                  <span className="text-muted-foreground">Quick Switch:</span>
                  {state.drinkNameEn && (
                    <button
                      type="button"
                      onClick={() => updateState({ drinkName: state.drinkNameEn })}
                      className={cn(
                        "rounded-md border px-2 py-0.5 font-medium transition-colors cursor-pointer",
                        state.drinkName === state.drinkNameEn
                          ? "border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                      )}
                    >
                      EN: {state.drinkNameEn}
                    </button>
                  )}
                  {state.drinkNameEs && (
                    <button
                      type="button"
                      onClick={() => updateState({ drinkName: state.drinkNameEs })}
                      className={cn(
                        "rounded-md border px-2 py-0.5 font-medium transition-colors cursor-pointer",
                        state.drinkName === state.drinkNameEs
                          ? "border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                      )}
                    >
                      ES: {state.drinkNameEs}
                    </button>
                  )}
                  {state.drinkNameZhTW && (
                    <button
                      type="button"
                      onClick={() =>
                        updateState({ drinkName: state.drinkNameZhTW })
                      }
                      className={cn(
                        "rounded-md border px-2 py-0.5 font-medium transition-colors cursor-pointer",
                        state.drinkName === state.drinkNameZhTW
                          ? "border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                      )}
                    >
                      繁中: {state.drinkNameZhTW}
                    </button>
                  )}
                </div>
              )}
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
                  key={previewKey}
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
            {activeItem && (
              <p
                className="truncate rounded-md border border-border/60 bg-muted/40 px-2 py-1 font-mono text-[11px] text-foreground/85"
                title={activeItem.fileName}
              >
                {activeItem.fileName}
              </p>
            )}
            <p className="text-xs leading-relaxed text-muted-foreground">
              Gemini analyzes this hero photo alongside your toppings to craft
              authentic commercial naming options.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* AI Product Name Suggestion Cards (Trilingual EN / ES / ZH-TW) */}
      {state.nameSuggestions.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">
              AI Trilingual Product Name Suggestions (Click to Apply · English Primary)
            </h3>
            <Badge variant="outline" className="text-xs">
              {state.nameSuggestions.length} Concepts · EN / ES / 繁中
            </Badge>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {state.nameSuggestions.map((s, idx) => {
              const trimmed = state.drinkName.trim();
              const isChosen =
                trimmed === s.nameEn.trim() ||
                trimmed === (s.nameEs ?? "").trim() ||
                trimmed === s.nameZhTW.trim();
              return (
                <button
                  key={`${s.nameEn}-${idx}`}
                  type="button"
                  onClick={() => handleSelectSuggestion(s, "en")}
                  className={cn(
                    "group flex flex-col gap-2 rounded-xl border p-4 text-left transition-all cursor-pointer",
                    isChosen
                      ? "border-amber-500 bg-amber-500/10 ring-2 ring-amber-500/20"
                      : "border-border/80 bg-card/85 hover:border-amber-500/50 hover:bg-accent/40"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <p className="text-base font-semibold text-foreground">
                        {s.nameEn}
                      </p>
                      {s.nameEs && (
                        <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                          ES · {s.nameEs}
                        </p>
                      )}
                      <p className="text-xs text-amber-700 dark:text-amber-300">
                        繁中 · {s.nameZhTW}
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
                    {s.rationaleEn}
                  </p>
                  {s.rationaleEs && (
                    <p className="text-[11px] leading-relaxed text-emerald-800/90 dark:text-emerald-300/90">
                      <span className="font-semibold">ES:</span> {s.rationaleEs}
                    </p>
                  )}
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    {s.rationaleZhTW}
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
