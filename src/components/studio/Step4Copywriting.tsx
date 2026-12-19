"use client";

import { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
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
import type { StudioController } from "@/hooks/useStudioState";
import type { CopywritingRequest, CopywritingResponse } from "@/types/studio";
import { BilingualPromptPanel } from "./BilingualPromptPanel";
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

  const handleEnglishCopyChange = (enValue: string) => {
    updateState({
      copyPrompt: {
        zhTW:
          state.copyPrompt?.zhTW ||
          state.copyInputZhTW ||
          "手動編輯英文商業文案",
        en: enValue,
        reasoningZhTW: state.copyPrompt?.reasoningZhTW,
        reasoningEn: state.copyPrompt?.reasoningEn,
      },
    });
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
              Optional Editorial Typography
            </Badge>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">
            Marketing Copy Integration
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Decide whether your 4K Master Graphic should include commercial
            headline typography (strictly placed inside the central 60% Safe
            Zone in crisp English) or stay pure photography.
          </p>
        </div>
      </div>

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
                Include Marketing Copy（畫面是否加入商業文案）
              </Label>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {state.includeMarketingCopy
                  ? "Enabled — English marketing copy will be rendered cleanly inside the 60% Safe Zone."
                  : "Disabled — 4K Master Variants will be purely photographic with zero overlaid text."}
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
              {state.includeMarketingCopy ? "ON · Typography Active" : "OFF · Text-Free Visual"}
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

      {!state.includeMarketingCopy ? (
        <Card className="border-dashed border-border/90 bg-muted/20">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <ImageOff className="size-6" />
            </div>
            <div className="max-w-md space-y-1">
              <p className="text-sm font-semibold">
                Pure Photographic Mode Selected
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                No promotional headlines will be rendered onto the 4K Master
                Graphics. Ideal for clean POS thumbnails, Uber Eats / DoorDash
                menus, and brand imagery where you add text later.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => updateState({ includeMarketingCopy: true })}
              className="mt-1 gap-1.5"
            >
              <Type className="size-3.5" />
              Enable Marketing Copy Instead
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Two Copywriting Workflows */}
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Option A: Translate Traditional Chinese Copy */}
            <Card className="border-border/80 bg-card/90 shadow-xs">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <Badge variant="outline" className="text-[11px]">
                    Option A
                  </Badge>
                  <Languages className="size-4 text-amber-500" />
                </div>
                <CardTitle className="text-base">
                  Translate &amp; Adapt Chinese Copy
                </CardTitle>
                <CardDescription>
                  Enter your Traditional Chinese headline or tagline. Gemini
                  will transcreate it into punchy commercial English copy for
                  flawless typography rendering.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Textarea
                  value={state.copyInputZhTW}
                  onChange={(e) =>
                    updateState({ copyInputZhTW: e.target.value })
                  }
                  placeholder="例如：鮮榨紅寶石葡萄柚，每一口都是盛夏清爽果香！"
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
                  Translate &amp; Adapt to English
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
                  AI Auto-Generate Commercial Copy
                </CardTitle>
                <CardDescription>
                  Let Gemini synthesize a concise, high-impact billboard
                  headline &amp; subline directly from your drink name,
                  ingredients, and visual atmosphere.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-lg border border-border/70 bg-muted/35 p-3.5 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Drink Name:</span>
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
                  AI Auto-Generate Copy
                </Button>
              </CardContent>
            </Card>
          </div>

          {/* Bilingual Copy Transparency Panel */}
          <BilingualPromptPanel
            title="Step 4 · Bilingual Marketing Copy (Editable English Typography)"
            subtitle="Only the English copy on the right is sent to the Nano Banana image generator to ensure razor-sharp typography with zero character garbling."
            prompt={
              state.copyPrompt ?? {
                zhTW:
                  state.copyInputZhTW ||
                  "尚未產生行銷文案。使用上方 Option A 翻譯或 Option B 自動生成，亦可於右側直接編輯英文文案。",
                en: "",
              }
            }
            editableEnglish
            onEnglishChange={handleEnglishCopyChange}
            englishPlaceholder="Type or edit the exact English headline/tagline to display on the graphic..."
          />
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
