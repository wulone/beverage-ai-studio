"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  Film,
  Loader2,
  Lock,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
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
import { base64ToBlob } from "@/lib/storage/workspace-db";
import { cn } from "@/lib/utils";
import type { StudioController } from "@/hooks/useStudioState";
import type {
  GenerateVideoResponse,
  VideoAspectRatio,
  VideoMotionPreset,
} from "@/types/studio";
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
      "1.0x→1.12x arc dolly-in, diagonal warm golden sunbeam sweep & rising fizz bubbles + bokeh.",
    icon: "sun",
  },
  {
    id: "dynamic-hero-sparkle",
    titleEn: "Dynamic Hero Push & Sparkle",
    titleZhTW: "電影推軌＋星芒閃耀",
    badge: "TV Spot",
    description:
      "1.0x→1.14x dramatic hero push-in, champagne studio key-light sweep & 4-point star sparkles.",
    icon: "sparkle",
  },
  {
    id: "crisp-mist-glow",
    titleEn: "Crisp Refreshing Mist & Glow",
    titleZhTW: "冰涼透光＋柔焦律動",
    badge: "Chilled",
    description:
      "1.0x→1.11x silky floating arc, frosty rising mist drift & icy translucent rim glow.",
    icon: "mist",
  },
];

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
  const [isGenerating, setIsGenerating] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);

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
              so Google Flow / Veo uses it as the exact reference first frame.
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

  const handleGenerateVideo = async () => {
    setElapsedSec(0);
    setIsGenerating(true);
    setError(null);

    updateState({
      video: {
        aspectRatio,
        videoBlobKey: state.video?.videoBlobKey,
        mimeType: "video/mp4",
        promptEn: state.video?.promptEn || "",
        status: "generating",
        durationSeconds: 5,
        motionPreset,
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
        state.drinkName.trim() || "Signature Craft Beverage"
      );
      formData.append(
        "atmosphereEn",
        state.atmospherePrompt?.en?.trim() ||
          "Editorial sunlit commercial beverage scene with crisp condensation and backlit liquid glow."
      );

      const res = await fetch("/api/ai/generate-video", {
        method: "POST",
        body: formData,
        cache: "no-store",
      });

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
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs">
              STEP 06
            </Badge>
            <Badge className="bg-amber-500/15 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300">
              Google Flow / Veo · 5s 1080p HD
            </Badge>
            <Badge variant="secondary" className="text-xs">
              Optional Deliverable
            </Badge>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">
            5-Second Commercial HD Video
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Animate your locked 4K Master Graphic as a strict reference first
            frame. Veo adds subtle slow push-in motion, glistening droplets, and
            shimmering backlit light while keeping brand logos and typography
            100% static and crisp.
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
              onClick={() => void handleGenerateVideo()}
              className="gap-1.5"
            >
              <RefreshCw className="size-3.5" />
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Aspect Ratio Selector + Live Reference First Frame Preview */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border-border/80 bg-card/90 shadow-xs">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Film className="size-4 text-amber-500" />
              Reference First-Frame Aspect Ratio
            </CardTitle>
            <CardDescription>
              Your locked 4K Master is center-cropped losslessly into the exact
              HD first frame before Veo animation begins.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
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
                  Commercial Motion Style Preset (動態特效風格)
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

            <div className="rounded-lg border border-border/70 bg-muted/35 p-3.5 text-xs space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-foreground">
                <ShieldCheck className="size-3.5 text-emerald-500" />
                Motion Fidelity Lock
              </div>
              <p className="leading-relaxed text-muted-foreground">
                Multi-layer commercial motion combines smooth sinusoidal arc
                push-in, screen-blended sunlight/rim-light sweep, rising
                fizz/bokeh sparkles, and warm vignette color polish — keeping
                cup geometry, brand logo, and copy 100% crisp and undistorted.
              </p>
            </div>

            <Button
              size="lg"
              disabled={isGenerating}
              onClick={() => void handleGenerateVideo()}
              className="w-full gap-2 bg-amber-600 text-white hover:bg-amber-700"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Rendering 5s HD Video ({elapsedSec}s)…
                </>
              ) : state.video?.status === "done" ? (
                <>
                  <RefreshCw className="size-4" />
                  Regenerate 5-Second HD Video ({aspectRatio})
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
                Live Center-Cropped First Frame ({aspectRatio})
              </CardTitle>
              <Badge variant="secondary" className="font-mono text-[11px]">
                {aspectRatio === "16:9" ? "1920×1080" : "1080×1920"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="flex items-center justify-center py-4">
            <div
              className={cn(
                "relative overflow-hidden rounded-xl border border-border/80 bg-black/80 shadow-md transition-all duration-300",
                aspectRatio === "16:9"
                  ? "aspect-video w-full"
                  : "aspect-[9/16] h-[340px]"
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
            </div>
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
                Rendering your 5-second 1080p HD commercial video…
              </p>
              <p className="text-xs text-muted-foreground">
                Trying Google Flow / Veo first, with automatic multi-layer
                FFmpeg 1080p commercial motion fallback. Elapsed:{" "}
                <span className="font-mono font-semibold text-foreground">
                  {elapsedSec}s
                </span>{" "}
                · The final MP4 will be cached immediately into local IndexedDB
                &amp; synced to VPS.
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
                          ? "FFmpeg Commercial Motion · 1080p 30fps"
                          : "Google Flow / Veo · 1080p")}
                    </Badge>
                  </div>
                  <CardDescription>
                    Cached locally in IndexedDB (`video:main`) &amp; synced to
                    VPS · {state.video.aspectRatio} ·{" "}
                    {state.video.durationSeconds}s H.264 MP4
                  </CardDescription>
                </div>
              </div>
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
          </CardHeader>
          <CardContent className="space-y-4 pt-5">
            {state.video.engine === "ffmpeg-cinematic" && (
              <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                <span className="font-semibold">
                  Auto-Fallback to FFmpeg Commercial Motion Engine:
                </span>{" "}
                Veo models are not enabled on the current Google AI Studio API
                key, so the studio rendered a multi-layer 5-second, 30fps, 1080p
                H.264 MP4 with arc dolly-in + pan drift, diagonal sunlight
                sweep, rising fizz/bokeh sparkles, and warm commercial vignette
                directly from your locked 4K master. Included as Deliverable #12
                in Step 7 Google Drive &amp; ZIP exports.
              </div>
            )}

            <div className="flex justify-center rounded-xl bg-black/90 p-3">
              <video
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
                      ? "Cinematic Motion Brief (English)"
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

      {/* Footer Nav */}
      <div className="flex items-center justify-between border-t border-border/70 pt-4">
        <Button
          variant="outline"
          onClick={() => setActiveStep(5)}
          className="gap-2"
        >
          <ArrowLeft className="size-4" />
          Back to Step 5
        </Button>
        <Button size="lg" onClick={() => setActiveStep(7)} className="gap-2">
          Continue to Step 7 · Smart Crop &amp; Drive Upload
          <ArrowRight className="size-4" />
        </Button>
      </div>
    </div>
  );
}
