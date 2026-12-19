"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clapperboard,
  Download,
  Film,
  Loader2,
  Lock,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Shuffle,
  Smartphone,
  Sparkles,
  Sun,
  Type,
  Wand2,
  Wind,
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
import { base64ToBlob } from "@/lib/storage/workspace-db";
import {
  getPromoLanguageTag,
  normalizePromoLanguage,
  resolveActiveMarketingCopy,
} from "@/lib/studio/language-utils";
import { cn } from "@/lib/utils";
import type { StudioController } from "@/hooks/useStudioState";
import type {
  GenerateVideoResponse,
  VideoAspectRatio,
  VideoCameraChoreography,
  VideoDirectionResponse,
  VideoMotionPreset,
  VideoSpriteTheme,
} from "@/types/studio";
import { BilingualPromptPanel } from "./BilingualPromptPanel";
import { parseApiError, sanitizeDrinkNameClient } from "./deliverables";

interface Step6VideoGenProps {
  studio: StudioController;
}

const MOTION_PRESETS: Array<{
  id: VideoMotionPreset;
  titleEn: string;
  titleZhTW: string;
  badge: string;
  description: string;
  icon: "sun" | "sparkle" | "mist";
}> = [
  {
    id: "golden-sunbeam-fizz",
    titleEn: "Golden Sunbeam & Fizz",
    titleZhTW: "暖陽掃光＋氣泡微粒",
    badge: "Default",
    description:
      "Dynamic 1.0x→1.15x camera choreography, diagonal warm sunlight rays, liquid shimmer & rising bokeh/droplets.",
    icon: "sun",
  },
  {
    id: "dynamic-hero-sparkle",
    titleEn: "Dynamic Hero Push & Sparkle",
    titleZhTW: "電影推軌＋星芒閃耀",
    badge: "TV Spot",
    description:
      "Cinema push-in + arc drift, champagne studio key-light sweep & 2-plane 4-point star sparkles.",
    icon: "sparkle",
  },
  {
    id: "crisp-mist-glow",
    titleEn: "Crisp Refreshing Mist & Glow",
    titleZhTW: "冰涼透光＋柔焦律動",
    badge: "Chilled",
    description:
      "Silky glide motion, faceted ice crystals, refraction droplets & cool prism rim-light shimmer.",
    icon: "mist",
  },
];

const QUICK_MOTION_IDEAS = [
  "玫瑰花瓣飄落、陽光灑落波光、鏡頭由下往上推近",
  "冰晶與水珠微粒緩升、冷光折射波紋、對角弧形電影推軌",
  "翠綠茶葉輕飄、暖金逆光斜掃杯身、慢速節奏推近",
  "柑橘果香微粒、氣泡閃耀上升、奢華橫移滑軌特寫",
] as const;

const CAMERA_LABELS: Record<VideoCameraChoreography, string> = {
  "bottom-up-reveal": "Bottom-Up Hero Reveal (由下往上推近)",
  "diagonal-arc-drift": "Diagonal Arc Drift (對角弧形運鏡)",
  "hero-push-pulse": "Hero Push & Pulse (電影推軌律動)",
  "top-down-glide": "Top-Down Glide (由上往下滑移)",
  "sweeping-slider": "Sweeping Studio Slider (橫移滑軌推近)",
};

const SPRITE_LABELS: Record<VideoSpriteTheme, string> = {
  "rose-petals": "Rose Petals 玫瑰花瓣",
  "citrus-zest": "Citrus Zest 柑橘果粒",
  "tea-leaves": "Tea Leaves 茶葉輕舞",
  "ice-crystals": "Ice Crystals 晶透冰晶",
  "water-droplets": "Droplets & Fizz 水珠氣泡",
  "golden-bokeh": "Golden Bokeh 暖金散景",
  "sparkle-stars": "Star Sparkles 星芒閃耀",
  "berry-mist": "Berry Bokeh 莓果柔光",
};

function createFreshSeed(): number {
  const randPart = Math.floor(Math.random() * 1_900_000_000) + 1;
  const timePart = Date.now() % 100_000_000;
  return ((randPart ^ (timePart * 17)) >>> 0) % 2_147_483_000 + 1;
}

export function Step6VideoGen({ studio }: Step6VideoGenProps) {
  const {
    state,
    selectedVariant,
    blobUrls,
    updateState,
    storeBlob,
    getBlob,
    setActiveStep,
    syncProjectToVps,
  } = studio;

  const [aspectRatio, setAspectRatio] = useState<VideoAspectRatio>(
    state.video?.aspectRatio ?? "16:9"
  );
  const [motionPreset, setMotionPreset] = useState<VideoMotionPreset>(
    state.video?.motionPreset ?? "golden-sunbeam-fizz"
  );
  const [suggestedCamera, setSuggestedCamera] = useState<
    VideoCameraChoreography | undefined
  >(state.video?.cameraChoreography);
  const [suggestedSprites, setSuggestedSprites] = useState<VideoSpriteTheme[]>(
    state.video?.spriteThemes ?? []
  );
  const [isDirecting, setIsDirecting] = useState(false);
  const [directorError, setDirectorError] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const motionInput = state.videoMotionInput ?? "";
  const directionPrompt = state.videoDirectionPrompt ?? null;
  const includeAdCopy = Boolean(state.includeVideoAdCopy);
  const posterLanguage = normalizePromoLanguage(state.posterLanguage);
  const activeLanguageTag = getPromoLanguageTag(posterLanguage);
  const step4CopyEn = resolveActiveMarketingCopy(
    state.copyPrompt,
    posterLanguage
  );

  useEffect(() => {
    if (!isGenerating) {
      return;
    }
    const timer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isGenerating]);

  if (!state.masterLocked || !selectedVariant) {
    return (
      <Card className="border-amber-500/40 bg-card/90">
        <CardContent className="flex flex-col items-center justify-center gap-4 py-14 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-amber-500/15 text-amber-500">
            <Lock className="size-6" />
          </div>
          <div className="max-w-md space-y-1">
            <h3 className="text-base font-semibold">
              Step 6 Locked Until 4K Master Is Finalized
            </h3>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Select and lock your preferred 4K Master Variant in Step 5 first
              so the AI-Directed Commercial Video Studio uses it as the exact
              reference master frame.
            </p>
          </div>
          <Button onClick={() => setActiveStep(5)} className="gap-2">
            <ArrowLeft className="size-4" />
            Return to Step 5
          </Button>
        </CardContent>
      </Card>
    );
  }

  const masterUrl = blobUrls[selectedVariant.imageBlobKey];
  const videoUrl =
    state.video?.videoBlobKey ? blobUrls[state.video.videoBlobKey] : undefined;

  const effectiveProductCategory =
    state.productCategory && state.productCategory !== "auto"
      ? state.productCategory
      : state.detectedProductCategory ?? "auto";

  const handleAutoDirectMotion = async () => {
    setIsDirecting(true);
    setDirectorError(null);
    try {
      const res = await fetch("/api/ai/video-direction", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          drinkName: state.drinkName.trim() || "Signature Craft Product",
          ingredients: state.ingredients.trim(),
          atmosphereEn:
            state.atmospherePrompt?.en?.trim() ||
            (effectiveProductCategory === "snack"
              ? "Editorial sunlit commercial food photography scene with appetizing warm light and crisp texture."
              : "Editorial sunlit commercial beverage scene with crisp condensation and backlit liquid glow."),
          userMotionInput: motionInput.trim(),
          motionPreset,
          aspectRatio,
          productCategory: effectiveProductCategory,
        }),
      });

      if (!res.ok) {
        throw new Error(await parseApiError(res));
      }

      const data = (await res.json()) as VideoDirectionResponse;
      setSuggestedCamera(data.suggestedCameraStyle);
      setSuggestedSprites(data.suggestedSpriteThemes);
      updateState({
        videoDirectionPrompt: data.bilingualDirection,
      });
    } catch (err) {
      setDirectorError(
        err instanceof Error
          ? err.message
          : "AI Auto-Director failed to generate motion script."
      );
    } finally {
      setIsDirecting(false);
    }
  };

  const handleGenerateVideo = async (isRegenerate = false) => {
    setElapsedSec(0);
    setIsGenerating(true);
    setError(null);

    // Always generate a fresh random seed so trajectory, light rays & sprite paths never repeat
    const freshSeed = createFreshSeed();

    updateState({
      video: {
        aspectRatio,
        videoBlobKey: state.video?.videoBlobKey,
        mimeType: "video/mp4",
        promptEn: state.video?.promptEn || "",
        status: "generating",
        durationSeconds: 5,
        motionPreset,
        includeAdCopyOverlay: includeAdCopy,
        renderSeed: freshSeed,
      },
    });

    try {
      const masterBlob = await getBlob(selectedVariant.imageBlobKey);
      if (!masterBlob) {
        throw new Error(
          "Locked 4K Master image was not found in IndexedDB. Please re-generate in Step 5."
        );
      }

      const formData = new FormData();
      formData.append(
        "masterImage",
        new File([masterBlob], "locked_master_4k.png", {
          type: masterBlob.type || "image/png",
        })
      );
      formData.append("aspectRatio", aspectRatio);
      formData.append("motionPreset", motionPreset);
      formData.append(
        "drinkName",
        state.drinkName.trim() || "Signature Craft Product"
      );
      formData.append("ingredients", state.ingredients.trim());
      formData.append("productCategory", effectiveProductCategory);
      formData.append(
        "atmosphereEn",
        state.atmospherePrompt?.en?.trim() ||
          (effectiveProductCategory === "snack"
            ? "Editorial sunlit commercial food photography scene with appetizing warm light and crisp texture."
            : "Editorial sunlit commercial beverage scene with crisp condensation and backlit liquid glow.")
      );
      formData.append("seed", String(freshSeed));
      formData.append("includeAdCopyOverlay", includeAdCopy ? "true" : "false");

      if (includeAdCopy) {
        formData.append(
          "adCopyEn",
          step4CopyEn || state.drinkName.trim() || "Crafted For Pure Refreshment"
        );
      }

      if (motionInput.trim()) {
        formData.append("motionDirectionInput", motionInput.trim());
      }
      if (directionPrompt?.en?.trim()) {
        formData.append("motionDirectionEn", directionPrompt.en.trim());
      }
      // On Regenerate, let the fresh seed vary camera choreography unless user explicitly typed a camera cue
      if (!isRegenerate && suggestedCamera) {
        formData.append("preferredCameraStyle", suggestedCamera);
      }
      if (suggestedSprites.length > 0) {
        formData.append("preferredSpriteThemes", suggestedSprites.join(","));
      }

      const res = await fetch(
        `/api/ai/generate-video?s=${encodeURIComponent(String(freshSeed))}`,
        {
          method: "POST",
          body: formData,
          cache: "no-store",
        }
      );

      if (!res.ok) {
        throw new Error(await parseApiError(res));
      }

      const data = (await res.json()) as GenerateVideoResponse;
      const videoBlob = base64ToBlob(
        data.videoBase64,
        data.mimeType || "video/mp4"
      );
      const videoBlobKey = "video:main";
      await storeBlob(videoBlobKey, videoBlob);

      const nextVideo = {
        aspectRatio: data.aspectRatio,
        videoBlobKey,
        mimeType: data.mimeType || "video/mp4",
        promptEn: data.promptEn,
        status: "done" as const,
        durationSeconds: data.durationSeconds || 5,
        engine: data.engine,
        engineLabel: data.engineLabel,
        fallbackReason: data.fallbackReason,
        motionPreset: data.motionPreset ?? motionPreset,
        cameraChoreography: data.cameraChoreography,
        spriteThemes: data.spriteThemes,
        includeAdCopyOverlay: data.includeAdCopyOverlay ?? includeAdCopy,
        renderSeed: data.renderSeed ?? freshSeed,
      };
      updateState({ video: nextVideo });
      void syncProjectToVps("step6_video", { video: nextVideo });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "5-second HD video generation failed.";
      setError(message);
      updateState({
        video: {
          aspectRatio,
          videoBlobKey: state.video?.videoBlobKey,
          mimeType: "video/mp4",
          promptEn: state.video?.promptEn || "",
          status: "error",
          error: message,
          durationSeconds: 5,
          motionPreset,
          includeAdCopyOverlay: includeAdCopy,
          renderSeed: freshSeed,
        },
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadVideo = async () => {
    if (!state.video?.videoBlobKey) return;
    const blob = await getBlob(state.video.videoBlobKey);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${sanitizeDrinkNameClient(state.drinkName)}_5s_HD_${aspectRatio.replace(":", "x")}.mp4`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs">
              STEP 06
            </Badge>
            <Badge className="bg-amber-500/15 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300">
              AI-Directed Commercial Motion · 5s 1080p HD
            </Badge>
            <Badge variant="secondary" className="text-xs">
              5-Layer VFX Engine
            </Badge>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">
            AI-Directed 5-Second Commercial HD Video
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Direct custom motion &amp; VFX in Chinese or English—or let Gemini
            auto-direct camera choreography, 2-plane depth-of-field ingredient
            sprites, volumetric light rays, and optional kinetic ad copy while
            keeping your cup and brand logo 100% undistorted.
          </p>
        </div>

        <Button
          variant="outline"
          onClick={() => setActiveStep(7)}
          className="gap-2"
        >
          Continue to Step 7
          <ArrowRight className="size-4" />
        </Button>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>Video Generation Failed</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleGenerateVideo(true)}
              className="gap-1.5"
            >
              <RefreshCw className="size-3.5" />
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Interactive Motion Prompt & AI Auto-Director Panel */}
      <Card className="border-amber-500/35 bg-card/95 shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2 text-base">
                <Clapperboard className="size-4 text-amber-500" />
                Video Motion &amp; VFX Direction (動態特效與運鏡提示詞)
              </CardTitle>
              <CardDescription>
                Type custom motion, lighting, and floating particle ideas in
                Traditional Chinese or English, or click{" "}
                <strong className="text-foreground">
                  AI Auto-Direct Motion
                </strong>{" "}
                to tailor a bilingual script to your drink&apos;s ingredients.
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={isDirecting || isGenerating}
              onClick={() => void handleAutoDirectMotion()}
              className="gap-1.5 border border-amber-500/40 bg-amber-500/15 text-amber-800 hover:bg-amber-500/25 dark:text-amber-200"
            >
              {isDirecting ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  Directing Motion Script…
                </>
              ) : (
                <>
                  <Sparkles className="size-3.5" />
                  AI Auto-Direct Motion (AI 自動設計動態腳本)
                </>
              )}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="video-motion-input" className="text-xs font-medium">
              Custom Motion &amp; Particle VFX Idea (繁體中文或英文皆可)
            </Label>
            <Textarea
              id="video-motion-input"
              rows={2}
              value={motionInput}
              onChange={(e) =>
                updateState({ videoMotionInput: e.target.value })
              }
              disabled={isDirecting || isGenerating}
              placeholder="例如：玫瑰花瓣飄落、陽光灑落波光、鏡頭由下往上推近 / Falling rose petals, golden sunlight caustic shimmer, bottom-to-top hero reveal..."
              className="bg-background/90 text-sm"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground">
                Quick direction ideas:
              </span>
              {QUICK_MOTION_IDEAS.map((idea) => (
                <button
                  key={idea}
                  type="button"
                  disabled={isDirecting || isGenerating}
                  onClick={() => updateState({ videoMotionInput: idea })}
                  className="rounded-full border border-border/80 bg-background/80 px-2.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-amber-500/50 hover:text-foreground disabled:opacity-50"
                >
                  {idea}
                </button>
              ))}
            </div>
          </div>

          {directorError && (
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertTitle>AI Auto-Director Error</AlertTitle>
              <AlertDescription>{directorError}</AlertDescription>
            </Alert>
          )}

          {(suggestedCamera || suggestedSprites.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border/70 bg-muted/30 px-3 py-2 text-xs">
              <span className="font-medium text-muted-foreground">
                AI Directed Elements:
              </span>
              {suggestedCamera && (
                <Badge variant="outline" className="text-[11px]">
                  Camera: {CAMERA_LABELS[suggestedCamera]}
                </Badge>
              )}
              {suggestedSprites.map((sprite) => (
                <Badge
                  key={sprite}
                  variant="secondary"
                  className="bg-amber-500/15 text-[11px] text-amber-800 dark:text-amber-200"
                >
                  {SPRITE_LABELS[sprite]}
                </Badge>
              ))}
            </div>
          )}

          {directionPrompt && (
            <BilingualPromptPanel
              title="AI Auto-Directed Motion & VFX Script (中英對照動態腳本)"
              subtitle="Review the creative direction in Traditional Chinese. The English script drives the multi-layer commercial video engine."
              prompt={directionPrompt}
              editableEnglish
              onEnglishChange={(val) =>
                updateState({
                  videoDirectionPrompt: {
                    ...directionPrompt,
                    en: val,
                  },
                })
              }
            />
          )}
        </CardContent>
      </Card>

      {/* Aspect Ratio, Motion Presets & Kinetic Copy Controls + First Frame Preview */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border-border/80 bg-card/90 shadow-xs">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Film className="size-4 text-amber-500" />
              Format, Motion Style &amp; Kinetic Typography
            </CardTitle>
            <CardDescription>
              Every Generate or Regenerate click uses a fresh random seed so
              camera paths, volumetric light rays, and sprite trajectories are
              never identical twice.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {/* Aspect Ratio Selector */}
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => setAspectRatio("16:9")}
                className={cn(
                  "flex flex-col gap-2 rounded-xl border p-4 text-left transition-all cursor-pointer",
                  aspectRatio === "16:9"
                    ? "border-amber-500 bg-amber-500/10 ring-2 ring-amber-500/20"
                    : "border-border/80 bg-background/70 hover:border-amber-500/40"
                )}
              >
                <div className="flex items-center justify-between">
                  <Monitor className="size-5 text-amber-500" />
                  <Badge variant="outline" className="font-mono text-[10px]">
                    1920×1080
                  </Badge>
                </div>
                <div>
                  <p className="text-sm font-semibold">16:9 Landscape</p>
                  <p className="text-xs text-muted-foreground">
                    Website hero, digital signage &amp; YouTube
                  </p>
                </div>
              </button>

              <button
                type="button"
                disabled={isGenerating}
                onClick={() => setAspectRatio("9:16")}
                className={cn(
                  "flex flex-col gap-2 rounded-xl border p-4 text-left transition-all cursor-pointer",
                  aspectRatio === "9:16"
                    ? "border-amber-500 bg-amber-500/10 ring-2 ring-amber-500/20"
                    : "border-border/80 bg-background/70 hover:border-amber-500/40"
                )}
              >
                <div className="flex items-center justify-between">
                  <Smartphone className="size-5 text-amber-500" />
                  <Badge variant="outline" className="font-mono text-[10px]">
                    1080×1920
                  </Badge>
                </div>
                <div>
                  <p className="text-sm font-semibold">9:16 Portrait</p>
                  <p className="text-xs text-muted-foreground">
                    IG Reels, TikTok, Shorts &amp; mobile displays
                  </p>
                </div>
              </button>
            </div>

            {/* Commercial Motion Style Preset Selector */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Base Commercial Motion Style (動態特效基底)
                </p>
                <Badge variant="outline" className="text-[10px]">
                  3 TV-Spot Styles
                </Badge>
              </div>
              <div className="grid gap-2.5">
                {MOTION_PRESETS.map((preset) => {
                  const isSelected = motionPreset === preset.id;
                  const PresetIcon =
                    preset.icon === "sun"
                      ? Sun
                      : preset.icon === "sparkle"
                        ? Wand2
                        : Wind;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => setMotionPreset(preset.id)}
                      className={cn(
                        "flex items-start gap-3 rounded-xl border p-3 text-left transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60",
                        isSelected
                          ? "border-amber-500 bg-amber-500/10 ring-2 ring-amber-500/20"
                          : "border-border/80 bg-background/70 hover:border-amber-500/40"
                      )}
                    >
                      <div
                        className={cn(
                          "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border",
                          isSelected
                            ? "border-amber-500/40 bg-amber-500/20 text-amber-600 dark:text-amber-300"
                            : "border-border/70 bg-muted/60 text-muted-foreground"
                        )}
                      >
                        <PresetIcon className="size-4" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <p className="text-xs font-semibold text-foreground">
                            {preset.titleEn}{" "}
                            <span className="font-normal text-muted-foreground">
                              ({preset.titleZhTW})
                            </span>
                          </p>
                          <Badge
                            variant={isSelected ? "default" : "secondary"}
                            className={cn(
                              "text-[10px]",
                              isSelected &&
                                "bg-amber-600 text-white hover:bg-amber-600"
                            )}
                          >
                            {preset.badge}
                          </Badge>
                        </div>
                        <p className="text-[11px] leading-relaxed text-muted-foreground">
                          {preset.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional Kinetic Ad Copy Overlay Toggle */}
            <div className="flex items-start justify-between gap-3 rounded-xl border border-border/80 bg-muted/30 p-3.5">
              <div className="space-y-1">
                <Label
                  htmlFor="kinetic-ad-copy-toggle"
                  className="flex flex-wrap items-center gap-1.5 text-xs font-semibold cursor-pointer"
                >
                  <Type className="size-3.5 text-amber-500" />
                  Include Animated Ad Copy Overlay (加入動態廣告文字進場)
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {activeLanguageTag}
                  </Badge>
                </Label>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  Smoothly slides &amp; fades your Step 4 {activeLanguageTag}{" "}
                  marketing copy with luxury cinema framing over the lower
                  third.
                </p>
                {includeAdCopy && (
                  <p className="whitespace-pre-line rounded-md bg-background/80 px-2 py-1 font-mono text-[11px] text-foreground">
                    Copy ({activeLanguageTag}):{" "}
                    {step4CopyEn ||
                      state.drinkName.trim() ||
                      "Crafted For Pure Refreshment"}
                  </p>
                )}
              </div>
              <Switch
                id="kinetic-ad-copy-toggle"
                checked={includeAdCopy}
                disabled={isGenerating}
                onCheckedChange={(checked) =>
                  updateState({ includeVideoAdCopy: checked })
                }
              />
            </div>

            <div className="rounded-lg border border-border/70 bg-muted/35 p-3.5 text-xs space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-foreground">
                <ShieldCheck className="size-3.5 text-emerald-500" />
                5-Layer Commercial Fidelity Lock
              </div>
              <p className="leading-relaxed text-muted-foreground">
                Multi-axis camera choreography + 2-plane DoF floating sprites +
                volumetric light rays &amp; liquid shimmer + optional kinetic ad
                copy — keeping cup geometry and brand trademarks 100% crisp and
                undistorted.
              </p>
            </div>

            <Button
              size="lg"
              disabled={isGenerating || isDirecting}
              onClick={() =>
                void handleGenerateVideo(state.video?.status === "done")
              }
              className="w-full gap-2 bg-amber-600 text-white hover:bg-amber-700"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Rendering 5-Layer 1080p Commercial Video ({elapsedSec}s)…
                </>
              ) : state.video?.status === "done" ? (
                <>
                  <Shuffle className="size-4" />
                  Regenerate Video with Fresh Seed ({aspectRatio})
                </>
              ) : (
                <>
                  <Sparkles className="size-4" />
                  Generate 5-Second Commercial HD Video
                </>
              )}
            </Button>
          </CardContent>
        </Card>

        {/* Live Center-Cropped First Frame Preview */}
        <Card className="border-border/80 bg-card/90 shadow-xs">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold">
                Live Center-Cropped Master Frame ({aspectRatio})
              </CardTitle>
              <Badge variant="secondary" className="font-mono text-[11px]">
                {aspectRatio === "16:9" ? "1920×1080" : "1080×1920"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-4">
            <div
              className={cn(
                "relative overflow-hidden rounded-xl border border-border/80 bg-black/80 shadow-md transition-all duration-300",
                aspectRatio === "16:9"
                  ? "aspect-video w-full"
                  : "aspect-[9/16] h-[360px]"
              )}
            >
              {masterUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={masterUrl}
                  alt="Reference first frame preview"
                  className="size-full object-cover object-center"
                />
              ) : (
                <div className="flex size-full items-center justify-center text-xs text-muted-foreground">
                  Loading master frame…
                </div>
              )}
              <Badge className="absolute bottom-2.5 left-2.5 bg-black/75 text-[10px] text-white backdrop-blur-sm">
                Reference Frame · T=0.0s
              </Badge>
              {includeAdCopy && (
                <Badge className="absolute bottom-2.5 right-2.5 bg-amber-600/90 text-[10px] text-white backdrop-blur-sm">
                  Kinetic Ad Copy ON
                </Badge>
              )}
            </div>
            <p className="text-center text-xs text-muted-foreground">
              2× supersampled from your locked 4K square master for sub-pixel
              smooth cinema dolly-in &amp; parallax compositing.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Animated Generation Progress Panel */}
      {isGenerating && (
        <Card className="border-amber-500/40 bg-amber-500/[0.04]">
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <Loader2 className="size-9 animate-spin text-amber-500" />
            <div className="space-y-1">
              <p className="text-base font-semibold">
                Compositing 5-Layer 1080p Commercial Beverage Video…
              </p>
              <p className="text-xs text-muted-foreground">
                Generating themed 2-plane DoF sprites, volumetric light rays,
                multi-axis camera choreography
                {includeAdCopy ? ", and kinetic ad typography" : ""}. Elapsed:{" "}
                <span className="font-mono font-semibold text-foreground">
                  {elapsedSec}s
                </span>
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Resulting Video Player Cached in IndexedDB */}
      {state.video?.status === "done" && videoUrl && (
        <Card className="overflow-hidden border-emerald-500/40 bg-card/95 shadow-sm">
          <CardHeader className="border-b border-border/70 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="size-5 text-emerald-500" />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-base">
                      5-Second HD Commercial Video Ready
                    </CardTitle>
                    <Badge
                      variant="secondary"
                      className="border border-emerald-500/30 bg-emerald-500/10 text-[11px] text-emerald-700 dark:text-emerald-300"
                    >
                      {state.video.engineLabel ||
                        (state.video.engine === "ffmpeg-cinematic"
                          ? "AI-Directed FFmpeg Studio · 1080p 30fps"
                          : "Google Flow / Veo · 1080p")}
                    </Badge>
                  </div>
                  <CardDescription>
                    Cached locally in IndexedDB (`video:main`) &amp; synced to
                    VPS · {state.video.aspectRatio} ·{" "}
                    {state.video.durationSeconds}s H.264 MP4
                    {state.video.renderSeed
                      ? ` · Seed #${state.video.renderSeed}`
                      : ""}
                  </CardDescription>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={isGenerating}
                  onClick={() => void handleGenerateVideo(true)}
                  className="gap-1.5"
                >
                  <Shuffle className="size-3.5" />
                  New Take (Random Seed)
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void handleDownloadVideo()}
                  className="gap-1.5"
                >
                  <Download className="size-3.5" />
                  Download MP4
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 pt-5">
            {/* Rendered Choreography & VFX Layer Badges */}
            {(state.video.cameraChoreography ||
              (state.video.spriteThemes &&
                state.video.spriteThemes.length > 0)) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {state.video.cameraChoreography && (
                  <Badge variant="outline" className="text-[11px]">
                    Camera: {CAMERA_LABELS[state.video.cameraChoreography]}
                  </Badge>
                )}
                {state.video.spriteThemes?.map((theme) => (
                  <Badge
                    key={theme}
                    variant="secondary"
                    className="bg-amber-500/15 text-[11px] text-amber-800 dark:text-amber-200"
                  >
                    2-Plane DoF: {SPRITE_LABELS[theme]}
                  </Badge>
                ))}
                {state.video.includeAdCopyOverlay && (
                  <Badge className="bg-emerald-600 text-[11px] text-white hover:bg-emerald-600">
                    Kinetic Ad Copy Enabled
                  </Badge>
                )}
              </div>
            )}

            {state.video.engine === "ffmpeg-cinematic" && (
              <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                <span className="font-semibold">
                  AI-Directed 5-Layer FFmpeg Commercial Studio:
                </span>{" "}
                Rendered a high-bitrate 5-second, 30fps, 1080p H.264 MP4 with
                multi-axis camera choreography, 2-plane depth-of-field themed
                sprites, volumetric light rays &amp; liquid shimmer
                {state.video.includeAdCopyOverlay
                  ? ", and animated commercial ad typography"
                  : ""}
                . Ready as Deliverable #12 in Step 7 Google Drive &amp; ZIP
                exports. Click{" "}
                <strong className="underline">New Take (Random Seed)</strong>{" "}
                anytime for a fresh camera &amp; lighting variation.
              </div>
            )}

            <div className="flex justify-center rounded-xl bg-black/90 p-3">
              <video
                key={`${videoUrl}-${state.video.renderSeed ?? "0"}`}
                src={videoUrl}
                controls
                loop
                playsInline
                className={cn(
                  "max-h-[460px] rounded-lg shadow-lg",
                  state.video.aspectRatio === "9:16"
                    ? "aspect-[9/16]"
                    : "aspect-video w-full max-w-3xl"
                )}
              />
            </div>

            {state.video.promptEn && (
              <div className="rounded-lg border border-border/70 bg-muted/35 p-3.5">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-semibold">
                    {state.video.engine === "ffmpeg-cinematic"
                      ? "English Motion & VFX Direction Brief"
                      : "English Motion Prompt Sent to Veo"}
                  </span>
                  <Badge variant="outline" className="text-[10px]">
                    English Only
                  </Badge>
                </div>
                <p className="font-mono text-xs leading-relaxed text-muted-foreground">
                  {state.video.promptEn}
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Footer Navigation */}
      <div className="flex items-center justify-between border-t border-border/70 pt-4">
        <Button
          variant="outline"
          onClick={() => setActiveStep(5)}
          className="gap-2"
        >
          <ArrowLeft className="size-4" />
          Back to Step 5
        </Button>
        <Button onClick={() => setActiveStep(7)} className="gap-2">
          Next: Step 7 · 12-Format Smart Crop &amp; Drive Upload
          <ArrowRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}
