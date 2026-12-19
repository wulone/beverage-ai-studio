"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  ImageOff,
  Languages,
  Loader2,
  RefreshCw,
  Sparkles,
  Type,
  Wand2,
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  PROMO_LANGUAGE_OPTIONS,
  getPromoLanguageTag,
  normalizePromoLanguage,
  resolveActiveMarketingCopy,
  resolveActiveSocialCaption,
  resolveExportProductTitle,
} from "@/lib/studio/language-utils";
import { cn } from "@/lib/utils";
import type { StudioController } from "@/hooks/useStudioState";
import type {
  BilingualText,
  CopywritingRequest,
  CopywritingResponse,
  PosterCopyLanguage,
} from "@/types/studio";
import { parseApiError } from "./deliverables";

interface Step4CopywritingProps {
  studio: StudioController;
}

export function Step4Copywriting({ studio }: Step4CopywritingProps) {
  const { state, updateState, setActiveStep } = studio;

  const [loadingMode, setLoadingMode] = useState<
    "translate" | "generate" | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [lastMode, setLastMode] = useState<"translate" | "generate">("generate");
  const [copiedCaption, setCopiedCaption] = useState(false);

  const posterLanguage = normalizePromoLanguage(state.posterLanguage);
  const activeLanguageTag = getPromoLanguageTag(posterLanguage);
  const exportTitlePreview = useMemo(
    () => resolveExportProductTitle(state),
    [state]
  );

  const activePosterCopy = useMemo(
    () => resolveActiveMarketingCopy(state.copyPrompt, posterLanguage),
    [posterLanguage, state.copyPrompt]
  );

  const activeSocialCaption = useMemo(
    () => resolveActiveSocialCaption(state.copyPrompt, posterLanguage),
    [posterLanguage, state.copyPrompt]
  );

  const runCopywriting = async (mode: "translate" | "generate") => {
    setLoadingMode(mode);
    setLastMode(mode);
    setError(null);

    try {
      const payload: CopywritingRequest = {
        mode,
        drinkName: state.drinkName.trim() || "Signature Craft Product",
        ingredients: state.ingredients.trim(),
        atmosphereEn: state.atmospherePrompt?.en?.trim() || "",
        copyInputZhTW:
          mode === "translate" ? state.copyInputZhTW.trim() : undefined,
        productCategory:
          state.productCategory && state.productCategory !== "auto"
            ? state.productCategory
            : state.detectedProductCategory ?? "auto",
      };

      const res = await fetch("/api/ai/copywriting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        throw new Error(await parseApiError(res));
      }

      const data = (await res.json()) as CopywritingResponse;
      updateState({
        copyPrompt: data.bilingualCopy,
        copyInputZhTW:
          mode === "generate" && !state.copyInputZhTW.trim()
            ? data.bilingualCopy.zhTW
            : state.copyInputZhTW,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to process marketing copywriting."
      );
    } finally {
      setLoadingMode(null);
    }
  };

  const patchCopyPrompt = (patch: Partial<BilingualText>) => {
    const base: BilingualText = state.copyPrompt ?? {
      en: "",
      es: "",
      zhTW: state.copyInputZhTW || "",
    };
    updateState({
      copyPrompt: {
        ...base,
        ...patch,
      },
    });
  };

  const handleSelectLanguage = (lang: PosterCopyLanguage) => {
    updateState({ posterLanguage: lang });
  };

  const handleCopyCaption = async () => {
    if (!activeSocialCaption) return;
    try {
      await navigator.clipboard.writeText(activeSocialCaption);
      setCopiedCaption(true);
      setTimeout(() => setCopiedCaption(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs">
              STEP 04
            </Badge>
            <Badge className="bg-amber-500/15 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300">
              Trilingual Copy · EN / ES / 繁中
            </Badge>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">
            Marketing Copy &amp; Poster Language Mode
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Generate appetizing commercial headlines &amp; social captions in{" "}
            <strong className="text-foreground">
              English (Primary), Español, and 繁體中文
            </strong>
            , choose your poster language mode, and tag Step 7 Drive exports
            cleanly without overwriting across languages.
          </p>
        </div>
      </div>

      {/* 4-Option Poster Copy Language Mode Selector */}
      <Card className="border-amber-500/35 bg-card/95 shadow-xs">
        <CardContent className="space-y-3 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <Label className="text-sm font-bold text-foreground">
                Poster Copy Language Mode（海報與匯出語言模式）
              </Label>
              <p className="text-xs text-muted-foreground">
                Defaults to English for US stores. Switch anytime to export
                English, Spanish, or bilingual poster sets &amp; social captions
                into separate tagged Drive folders.
              </p>
            </div>
            <Badge
              variant="outline"
              className="border-amber-500/45 bg-amber-500/10 font-mono text-[11px] font-semibold text-amber-800 dark:text-amber-300"
            >
              Export Folder Tag: {activeLanguageTag} · {exportTitlePreview}
            </Badge>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {PROMO_LANGUAGE_OPTIONS.map((opt) => {
              const isActive = posterLanguage === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectLanguage(opt.id)}
                  className={cn(
                    "flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-all cursor-pointer",
                    isActive
                      ? "border-amber-600 bg-amber-600 text-white shadow-xs ring-2 ring-amber-500/30"
                      : "border-border/80 bg-background text-foreground hover:border-amber-500/50 hover:bg-amber-500/5"
                  )}
                >
                  <div className="flex w-full items-center justify-between gap-1">
                    <span className="text-xs font-bold leading-tight">
                      {opt.labelEn}
                    </span>
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold",
                        isActive
                          ? "bg-white/20 text-white"
                          : "bg-muted text-muted-foreground"
                      )}
                    >
                      {opt.exportTag}
                    </span>
                  </div>
                  <span
                    className={cn(
                      "mt-0.5 text-[10px]",
                      isActive ? "text-white/85" : "text-muted-foreground"
                    )}
                  >
                    {opt.labelSub}
                  </span>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Prominent Include Marketing Copy Switch */}
      <Card className="border-border/80 bg-card/90 shadow-xs">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-6">
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <Type className="size-5" />
            </div>
            <div>
              <Label
                htmlFor="include-marketing-copy-switch"
                className="text-base font-semibold cursor-pointer"
              >
                Include Marketing Copy on Poster（畫面是否加入商業文案）
              </Label>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {state.includeMarketingCopy
                  ? `Enabled — Selected ${activeLanguageTag} marketing copy will be rendered cleanly inside the central 60% Safe Zone.`
                  : "Disabled — 4K Master Variants stay pure photography (you can still generate EN/ES/繁中 social captions below)."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Badge
              variant={state.includeMarketingCopy ? "default" : "secondary"}
              className={
                state.includeMarketingCopy
                  ? "bg-emerald-600 text-white hover:bg-emerald-600"
                  : ""
              }
            >
              {state.includeMarketingCopy
                ? `ON · ${activeLanguageTag} Typography Active`
                : "OFF · Text-Free Visual"}
            </Badge>
            <Switch
              id="include-marketing-copy-switch"
              checked={state.includeMarketingCopy}
              onCheckedChange={(checked) =>
                updateState({ includeMarketingCopy: checked })
              }
            />
          </div>
        </CardContent>
      </Card>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>Copywriting Error</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void runCopywriting(lastMode)}
              className="gap-1.5"
            >
              <RefreshCw className="size-3.5" />
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {!state.includeMarketingCopy && !state.copyPrompt && (
        <Card className="border-dashed border-border/90 bg-muted/20">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-8 text-center">
            <div className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <ImageOff className="size-5" />
            </div>
            <div className="max-w-md space-y-1">
              <p className="text-sm font-semibold">
                Pure Photographic Mode Selected
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                No promotional headlines will be drawn onto the 4K Master
                Graphics. You can still click{" "}
                <strong>AI Auto-Generate Copy</strong> below if you want
                ready-to-paste English / Spanish / Chinese social media captions
                for Instagram &amp; Facebook.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <Button
                variant="outline"
                size="sm"
                onClick={() => updateState({ includeMarketingCopy: true })}
                className="gap-1.5"
              >
                <Type className="size-3.5" />
                Enable Poster Typography Instead
              </Button>
              <Button
                size="sm"
                onClick={() => void runCopywriting("generate")}
                disabled={loadingMode !== null}
                className="gap-1.5 bg-amber-600 text-white hover:bg-amber-700"
              >
                {loadingMode === "generate" ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Sparkles className="size-3.5" />
                )}
                Generate EN / ES / 繁中 Social Captions
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {(state.includeMarketingCopy || state.copyPrompt) && (
        <>
          {/* Two Copywriting Workflows */}
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Option A: Translate & Transcreate Copy */}
            <Card className="border-border/80 bg-card/90 shadow-xs">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <Badge variant="outline" className="text-[11px]">
                    Option A
                  </Badge>
                  <Languages className="size-4 text-amber-500" />
                </div>
                <CardTitle className="text-base">
                  Translate &amp; Adapt to EN / ES / 繁中
                </CardTitle>
                <CardDescription>
                  Enter your tagline in Traditional Chinese, English, or
                  Spanish. Gemini transcreates appetizing commercial copy &amp;
                  social captions across all 3 languages simultaneously.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Textarea
                  value={state.copyInputZhTW}
                  onChange={(e) =>
                    updateState({ copyInputZhTW: e.target.value })
                  }
                  placeholder="例如：外酥內嫩！立即品嚐現烤葡式千層蛋塔 / Crispy outside, silky inside!"
                  className="min-h-24 resize-y text-sm"
                />
                <Button
                  type="button"
                  onClick={() => void runCopywriting("translate")}
                  disabled={
                    loadingMode !== null || !state.copyInputZhTW.trim()
                  }
                  className="w-full gap-2"
                >
                  {loadingMode === "translate" ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Languages className="size-4" />
                  )}
                  Transcreate into EN + Español + 繁中
                </Button>
              </CardContent>
            </Card>

            {/* Option B: AI Auto-Generate Copy */}
            <Card className="flex flex-col justify-between border-border/80 bg-card/90 shadow-xs">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <Badge variant="outline" className="text-[11px]">
                    Option B
                  </Badge>
                  <Wand2 className="size-4 text-amber-500" />
                </div>
                <CardTitle className="text-base">
                  AI Auto-Generate Trilingual Commercial Copy
                </CardTitle>
                <CardDescription>
                  Let Gemini synthesize mouthwatering poster headlines &amp;
                  hospitality captions in English, US-Spanish, and Traditional
                  Chinese directly from your product and atmosphere.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-lg border border-border/70 bg-muted/35 p-3.5 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Product Name:</span>
                    <span className="font-medium">
                      {state.drinkName.trim() || "Not set yet"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Ingredients:</span>
                    <span className="truncate font-medium">
                      {state.ingredients.trim() || "None specified"}
                    </span>
                  </div>
                </div>
                <Button
                  type="button"
                  onClick={() => void runCopywriting("generate")}
                  disabled={loadingMode !== null}
                  className="w-full gap-2 bg-amber-600 text-white hover:bg-amber-700"
                >
                  {loadingMode === "generate" ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Sparkles className="size-4" />
                  )}
                  AI Auto-Generate Copy (EN / ES / 繁中)
                </Button>
              </CardContent>
            </Card>
          </div>

          {/* 3-Column Editable Trilingual Copy Bank */}
          <Card className="border-amber-500/30 bg-card/95 shadow-xs">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    Trilingual Marketing Copy Bank (EN · Español · 繁體中文)
                  </CardTitle>
                  <CardDescription>
                    Edit any language directly. Your active Poster Language Mode
                    ({activeLanguageTag}) controls what renders on Step 5
                    posters, Step 6 video overlays, and social captions.
                  </CardDescription>
                </div>
                <Badge className="bg-amber-600 text-white hover:bg-amber-600 font-mono text-xs">
                  Active: {activeLanguageTag}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 lg:grid-cols-3">
                {/* English */}
                <div className="space-y-2 rounded-xl border border-border/80 bg-muted/20 p-3">
                  <div className="flex items-center justify-between">
                    <Badge variant="outline" className="text-[11px] font-semibold">
                      English (US Primary)
                    </Badge>
                    {(posterLanguage === "en" ||
                      posterLanguage === "en-es" ||
                      posterLanguage === "en-zh") && (
                      <Badge className="bg-emerald-600 text-[10px] text-white hover:bg-emerald-600">
                        Active
                      </Badge>
                    )}
                  </div>
                  <Label className="text-[11px] text-muted-foreground">
                    Poster Headline / Tagline
                  </Label>
                  <Textarea
                    rows={2}
                    value={state.copyPrompt?.en ?? ""}
                    onChange={(e) => patchCopyPrompt({ en: e.target.value })}
                    placeholder="e.g., Crispy Outside, Silky Inside. Freshly Baked Daily."
                    className="bg-background text-sm font-medium"
                  />
                  <Label className="text-[11px] text-muted-foreground">
                    Social Caption (IG / FB / Uber Eats)
                  </Label>
                  <Textarea
                    rows={2}
                    value={state.copyPrompt?.socialCaptionEn ?? ""}
                    onChange={(e) =>
                      patchCopyPrompt({ socialCaptionEn: e.target.value })
                    }
                    placeholder="English Instagram / Facebook caption..."
                    className="bg-background text-xs"
                  />
                </div>

                {/* Español */}
                <div className="space-y-2 rounded-xl border border-border/80 bg-muted/20 p-3">
                  <div className="flex items-center justify-between">
                    <Badge variant="outline" className="text-[11px] font-semibold">
                      Español (US Spanish)
                    </Badge>
                    {(posterLanguage === "es" ||
                      posterLanguage === "en-es") && (
                      <Badge className="bg-emerald-600 text-[10px] text-white hover:bg-emerald-600">
                        Active
                      </Badge>
                    )}
                  </div>
                  <Label className="text-[11px] text-muted-foreground">
                    Titular para Póster
                  </Label>
                  <Textarea
                    rows={2}
                    value={state.copyPrompt?.es ?? ""}
                    onChange={(e) => patchCopyPrompt({ es: e.target.value })}
                    placeholder="ej. ¡Crujiente por fuera, suave por dentro!"
                    className="bg-background text-sm font-medium"
                  />
                  <Label className="text-[11px] text-muted-foreground">
                    Caption para Redes Sociales
                  </Label>
                  <Textarea
                    rows={2}
                    value={state.copyPrompt?.socialCaptionEs ?? ""}
                    onChange={(e) =>
                      patchCopyPrompt({ socialCaptionEs: e.target.value })
                    }
                    placeholder="¡Crujiente por fuera, suave por dentro! Prueba nuestra Tarta de Huevo Portuguesa."
                    className="bg-background text-xs"
                  />
                </div>

                {/* Traditional Chinese */}
                <div className="space-y-2 rounded-xl border border-border/80 bg-muted/20 p-3">
                  <div className="flex items-center justify-between">
                    <Badge variant="outline" className="text-[11px] font-semibold">
                      繁體中文 (Traditional Chinese)
                    </Badge>
                    {posterLanguage === "en-zh" && (
                      <Badge className="bg-emerald-600 text-[10px] text-white hover:bg-emerald-600">
                        Active
                      </Badge>
                    )}
                  </div>
                  <Label className="text-[11px] text-muted-foreground">
                    海報主標語
                  </Label>
                  <Textarea
                    rows={2}
                    value={state.copyPrompt?.zhTW ?? ""}
                    onChange={(e) => patchCopyPrompt({ zhTW: e.target.value })}
                    placeholder="例如：外酥內嫩，現烤出爐的焦糖蛋香！"
                    className="bg-background text-sm font-medium"
                  />
                  <Label className="text-[11px] text-muted-foreground">
                    社群貼文文案
                  </Label>
                  <Textarea
                    rows={2}
                    value={state.copyPrompt?.socialCaptionZhTW ?? ""}
                    onChange={(e) =>
                      patchCopyPrompt({ socialCaptionZhTW: e.target.value })
                    }
                    placeholder="繁體中文 IG / FB 貼文文案..."
                    className="bg-background text-xs"
                  />
                </div>
              </div>

              {/* Active Resolved Poster Copy & Copyable Social Caption */}
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/[0.06] p-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                      Active Poster Typography Payload ({activeLanguageTag})
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      {state.includeMarketingCopy ? "Sent to Step 5" : "Overlay OFF"}
                    </Badge>
                  </div>
                  <p className="whitespace-pre-line font-mono text-xs font-medium text-foreground">
                    {activePosterCopy || "(Generate or enter copy above)"}
                  </p>
                </div>

                <div className="rounded-xl border border-border/80 bg-muted/30 p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Ready-to-Post Social Caption ({activeLanguageTag})
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!activeSocialCaption}
                      onClick={() => void handleCopyCaption()}
                      className="h-6 gap-1 px-2 text-[11px]"
                    >
                      {copiedCaption ? (
                        <>
                          <Check className="size-3 text-emerald-500" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="size-3" />
                          Copy
                        </>
                      )}
                    </Button>
                  </div>
                  <p className="whitespace-pre-line text-xs leading-relaxed text-foreground/90">
                    {activeSocialCaption ||
                      "(Click AI Auto-Generate Copy above to create ready-to-post captions)"}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {/* Footer Nav */}
      <div className="flex items-center justify-between border-t border-border/70 pt-4">
        <Button
          variant="outline"
          onClick={() => setActiveStep(3)}
          className="gap-2"
        >
          <ArrowLeft className="size-4" />
          Back to Step 3
        </Button>
        <Button size="lg" onClick={() => setActiveStep(5)} className="gap-2">
          Next: Step 5 · 4K Master Variants (3x)
          <ArrowRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}
