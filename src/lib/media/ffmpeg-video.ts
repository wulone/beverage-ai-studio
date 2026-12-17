import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import type {
  VideoAspectRatio,
  VideoCameraChoreography,
  VideoMotionPreset,
  VideoSpriteTheme,
} from "@/types/studio";

export interface CinematicVideoRenderResult {
  buffer: Buffer;
  mimeType: "video/mp4";
  width: number;
  height: number;
  durationSeconds: number;
  fps: number;
  motionPreset: VideoMotionPreset;
  cameraChoreography: VideoCameraChoreography;
  spriteThemes: VideoSpriteTheme[];
  includeAdCopyOverlay: boolean;
  renderSeed: number;
}

export interface RenderCinematicMotionParams {
  masterBuffer: Buffer;
  aspectRatio: VideoAspectRatio;
  motionPreset?: VideoMotionPreset;
  motionDirectionEn?: string;
  drinkNameEn?: string;
  ingredients?: string;
  includeAdCopyOverlay?: boolean;
  adCopyEn?: string;
  seed?: number;
  preferredCameraStyle?: VideoCameraChoreography;
  preferredSpriteThemes?: VideoSpriteTheme[];
}

const TARGET_FPS = 30;
const TARGET_DURATION_SECONDS = 5;
const TOTAL_FRAMES = TARGET_FPS * TARGET_DURATION_SECONDS; // 150 frames

let cachedFfmpegPath: string | null = null;

function ensureExecutable(binaryPath: string): string {
  try {
    fs.chmodSync(binaryPath, 0o755);
  } catch {
    // Ignore chmod failure on read-only filesystems if already executable
  }
  return binaryPath;
}

/**
 * Resolves a runnable `ffmpeg` binary in priority order:
 * 1. Explicit `FFMPEG_PATH` environment variable
 * 2. System `ffmpeg` on PATH
 * 3. Bundled `@ffmpeg-installer/ffmpeg` static binary via `createRequire`
 * 4. Direct `node_modules/@ffmpeg-installer/<platform>-<arch>/ffmpeg` lookup
 */
export function resolveFfmpegBinary(): string {
  if (cachedFfmpegPath) {
    return cachedFfmpegPath;
  }

  const envPath = process.env.FFMPEG_PATH?.trim();
  if (envPath && fs.existsSync(envPath)) {
    cachedFfmpegPath = ensureExecutable(envPath);
    return cachedFfmpegPath;
  }

  const sysCheck = spawnSync("ffmpeg", ["-version"], {
    stdio: "ignore",
    timeout: 4_000,
  });
  if (sysCheck.status === 0) {
    cachedFfmpegPath = "ffmpeg";
    return cachedFfmpegPath;
  }

  try {
    const req = createRequire(import.meta.url);
    const installer = req("@ffmpeg-installer/ffmpeg") as { path?: string };
    if (installer?.path && fs.existsSync(installer.path)) {
      cachedFfmpegPath = ensureExecutable(installer.path);
      return cachedFfmpegPath;
    }
  } catch {
    // Fall through to direct node_modules lookup
  }

  const platformPkg = `${os.platform()}-${os.arch()}`;
  const binaryName = os.platform() === "win32" ? "ffmpeg.exe" : "ffmpeg";
  const directPath = path.join(
    process.cwd(),
    "node_modules",
    "@ffmpeg-installer",
    platformPkg,
    binaryName
  );
  if (fs.existsSync(directPath)) {
    cachedFfmpegPath = ensureExecutable(directPath);
    return cachedFfmpegPath;
  }

  throw new Error(
    "FFmpeg binary not found. Install system `ffmpeg` or `@ffmpeg-installer/ffmpeg`."
  );
}

/**
 * Deterministic PRNG (Mulberry32) seeded freshly per render so every
 * regeneration produces unique trajectories, light angles, and particle paths.
 */
function createSeededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

interface PresetMotionProfile {
  labelEn: string;
  labelZhTW: string;
  defaultSprites: VideoSpriteTheme[];
  beamColorPrimary: [number, number, number];
  beamColorSecondary: [number, number, number];
  beamScreenOpacity: number;
  eqFilter: string;
  vignetteAngle: string;
}

const PRESET_PROFILES: Record<VideoMotionPreset, PresetMotionProfile> = {
  "golden-sunbeam-fizz": {
    labelEn: "Golden Sunbeam & Fizz",
    labelZhTW: "暖陽掃光＋氣泡微粒",
    defaultSprites: ["golden-bokeh", "water-droplets"],
    beamColorPrimary: [255, 222, 152],
    beamColorSecondary: [255, 248, 226],
    beamScreenOpacity: 0.78,
    eqFilter: "eq=contrast=1.05:saturation=1.09:gamma=1.02",
    vignetteAngle: "PI/5",
  },
  "dynamic-hero-sparkle": {
    labelEn: "Dynamic Hero Push & Sparkle",
    labelZhTW: "電影推軌＋星芒閃耀",
    defaultSprites: ["sparkle-stars", "golden-bokeh"],
    beamColorPrimary: [255, 240, 206],
    beamColorSecondary: [255, 253, 246],
    beamScreenOpacity: 0.82,
    eqFilter: "eq=contrast=1.07:saturation=1.10:gamma=1.01",
    vignetteAngle: "PI/4.6",
  },
  "crisp-mist-glow": {
    labelEn: "Crisp Refreshing Mist & Glow",
    labelZhTW: "冰涼透光＋柔焦律動",
    defaultSprites: ["ice-crystals", "water-droplets"],
    beamColorPrimary: [208, 240, 255],
    beamColorSecondary: [255, 252, 242],
    beamScreenOpacity: 0.72,
    eqFilter: "eq=contrast=1.04:saturation=1.07:brightness=0.014",
    vignetteAngle: "PI/5.2",
  },
};

const ALL_CAMERAS: readonly VideoCameraChoreography[] = [
  "bottom-up-reveal",
  "diagonal-arc-drift",
  "hero-push-pulse",
  "top-down-glide",
  "sweeping-slider",
];

export function getMotionPresetProfile(preset: VideoMotionPreset): {
  labelEn: string;
  labelZhTW: string;
} {
  const p = PRESET_PROFILES[preset];
  return { labelEn: p.labelEn, labelZhTW: p.labelZhTW };
}

interface DirectorPlan {
  seed: number;
  camera: VideoCameraChoreography;
  cameraFlipX: number; // +1 or -1
  spriteThemes: VideoSpriteTheme[];
  spritesFallDown: boolean; // petals/leaves drift downward; fizz/bokeh/mist rise upward
  lightSweepReverse: boolean;
  lightSlantFactor: number;
  lightPrimary: [number, number, number];
  lightSecondary: [number, number, number];
}

/**
 * Analyzes the user's English motion prompt, drink name, ingredients, preset,
 * and random seed to synthesize a unique, non-repetitive Director Plan.
 */
function buildDirectorPlan(params: {
  preset: VideoMotionPreset;
  motionDirectionEn?: string;
  drinkNameEn?: string;
  ingredients?: string;
  seed: number;
  preferredCameraStyle?: VideoCameraChoreography;
  preferredSpriteThemes?: VideoSpriteTheme[];
}): DirectorPlan {
  const rand = createSeededRandom(params.seed);
  const profile = PRESET_PROFILES[params.preset];
  const combined =
    `${params.motionDirectionEn ?? ""} ${params.drinkNameEn ?? ""} ${params.ingredients ?? ""}`.toLowerCase();

  // 1. Detect themed floating sprites: prioritize user/AI motion prompt FIRST,
  // then complement with drink name & ingredients.
  const detected: VideoSpriteTheme[] = [];
  const addTheme = (t: VideoSpriteTheme) => {
    if (!detected.includes(t)) detected.push(t);
  };

  const scanTextForSprites = (text: string) => {
    if (!text) return;
    if (
      /rose|petal|floral|blossom|sakura|hibiscus|flower|玫瑰|花瓣|櫻花/.test(
        text
      )
    ) {
      addTheme("rose-petals");
    }
    if (
      /lemon|lime|grapefruit|orange|yuzu|citrus|mango|passion|peach|pomelo|柚|檸檬|橙|芒果|百香|水蜜桃/.test(
        text
      )
    ) {
      addTheme("citrus-zest");
    }
    if (
      /tea|matcha|oolong|jasmine|mint|leaf|leaves|herbal|botanical|綠茶|紅茶|烏龍|抹茶|薄荷|茶葉/.test(
        text
      )
    ) {
      addTheme("tea-leaves");
    }
    if (/ice|frost|crystal|frozen|chilled|snow|冰|霜|晶/.test(text)) {
      addTheme("ice-crystals");
    }
    if (
      /droplet|water|condensation|splash|dew|fizz|soda|bubble|sparkling|水珠|氣泡|露/.test(
        text
      )
    ) {
      addTheme("water-droplets");
    }
    if (
      /sparkle|star|glitter|luxury|champagne|shimmer|glint|星芒|閃耀/.test(
        text
      )
    ) {
      addTheme("sparkle-stars");
    }
    if (
      /berry|strawberry|blueberry|grape|taro|purple|lavender|莓|葡萄|芋|紫/.test(
        text
      )
    ) {
      addTheme("berry-mist");
    }
    if (/bokeh|sunbeam|sunlight|golden|光斑|散景|陽光/.test(text)) {
      addTheme("golden-bokeh");
    }
  };

  scanTextForSprites((params.motionDirectionEn ?? "").toLowerCase());
  for (const t of params.preferredSpriteThemes ?? []) {
    addTheme(t);
  }
  scanTextForSprites(
    `${params.drinkNameEn ?? ""} ${params.ingredients ?? ""}`.toLowerCase()
  );

  for (const t of profile.defaultSprites) {
    if (detected.length < 2) addTheme(t);
  }
  if (!detected.includes("golden-bokeh") && detected.length < 3) {
    addTheme("golden-bokeh");
  }
  const spriteThemes = detected.slice(0, 3);

  // Petals and tea leaves fall gracefully downward; bubbles, sparkles & bokeh drift upward
  const spritesFallDown =
    /fall|falling|drift down|飄落|落下/.test(combined) ||
    spriteThemes[0] === "rose-petals" ||
    spriteThemes[0] === "tea-leaves";

  // 2. Choose camera choreography from explicit prompt cues or randomize cleanly via seed
  let camera: VideoCameraChoreography;
  if (/bottom[- ]to[- ]top|low[- ]angle|tilt up|upward reveal|由下往上/.test(combined)) {
    camera = "bottom-up-reveal";
  } else if (/top[- ]to[- ]bottom|top[- ]down|tilt down|由上往下/.test(combined)) {
    camera = "top-down-glide";
  } else if (/diagonal|arc|orbit|curve|對角|弧形/.test(combined)) {
    camera = "diagonal-arc-drift";
  } else if (/pulse|beat|rhythm|breathe|律動|呼吸/.test(combined)) {
    camera = "hero-push-pulse";
  } else if (/slider|pan across|lateral|橫移|滑軌/.test(combined)) {
    camera = "sweeping-slider";
  } else if (params.preferredCameraStyle && rand() < 0.55) {
    camera = params.preferredCameraStyle;
  } else {
    camera = ALL_CAMERAS[Math.floor(rand() * ALL_CAMERAS.length)];
  }

  const cameraFlipX = rand() > 0.5 ? 1 : -1;
  const lightSweepReverse = rand() > 0.65;
  const lightSlantFactor = (rand() > 0.5 ? 1 : -1) * (0.34 + rand() * 0.22);

  // Subtle lighting tint adaptation when rose/berry or ice/mint dominates
  let lightPrimary = profile.beamColorPrimary;
  let lightSecondary = profile.beamColorSecondary;
  if (spriteThemes.includes("rose-petals") || spriteThemes.includes("berry-mist")) {
    lightPrimary = [255, 214, 206]; // Warm rose-gold sunset light
    lightSecondary = [255, 246, 234];
  } else if (
    spriteThemes.includes("ice-crystals") &&
    !spriteThemes.includes("citrus-zest")
  ) {
    lightPrimary = [212, 240, 255]; // Crisp sunlit ice prism
    lightSecondary = [255, 252, 244];
  }

  return {
    seed: params.seed,
    camera,
    cameraFlipX,
    spriteThemes,
    spritesFallDown,
    lightSweepReverse,
    lightSlantFactor,
    lightPrimary,
    lightSecondary,
  };
}

/**
 * Builds bounded, jitter-free multi-axis zoompan expressions (`1.0x -> 1.15x`)
 * for each camera choreography style so every generation feels fresh and
 * strictly stays inside frame bounds with zero distortion to the cup/logo.
 */
function buildCameraZoompanExpressions(plan: DirectorPlan): {
  zoomExpr: string;
  panXExpr: string;
  panYExpr: string;
} {
  const rand = createSeededRandom(plan.seed ^ 0x51f29a1b);
  const maxIdx = TOTAL_FRAMES - 1;
  const flip = plan.cameraFlipX;
  const jitterZoom = 0.015 * (rand() - 0.5); // subtle +/-0.0075 variance per seed

  // Smooth cosine ease 0 -> 1 over 150 frames
  const ease = `(0.5-0.5*cos(PI*on/${maxIdx}))`;
  const arch = `sin(PI*on/${maxIdx})`;

  switch (plan.camera) {
    case "bottom-up-reveal": {
      // Starts at 1.04x near lower cup base and smoothly rises + pushes to 1.15x centered on hero logo
      const zStart = 1.04;
      const zDelta = Number((0.115 + jitterZoom).toFixed(4));
      return {
        zoomExpr: `${zStart}+${zDelta}*${ease}`,
        panXExpr: `iw/2-(iw/zoom/2)+(iw-iw/zoom)*${(0.14 * flip).toFixed(3)}*${arch}`,
        panYExpr: `ih/2-(ih/zoom/2)+(ih-ih/zoom)*(0.40-0.50*${ease})`,
      };
    }
    case "top-down-glide": {
      // Starts near frosted lid/ice at 1.04x and glides smoothly down into full cup at 1.15x
      const zStart = 1.04;
      const zDelta = Number((0.115 + jitterZoom).toFixed(4));
      return {
        zoomExpr: `${zStart}+${zDelta}*${ease}`,
        panXExpr: `iw/2-(iw/zoom/2)+(iw-iw/zoom)*${(0.16 * flip).toFixed(3)}*${arch}`,
        panYExpr: `ih/2-(ih/zoom/2)+(ih-ih/zoom)*(-0.36+0.44*${ease})`,
      };
    }
    case "diagonal-arc-drift": {
      // Graceful cinema arc sweeping diagonally across the beverage from 1.03x -> 1.15x
      const zStart = 1.03;
      const zDelta = Number((0.125 + jitterZoom).toFixed(4));
      return {
        zoomExpr: `${zStart}+${zDelta}*${ease}`,
        panXExpr: `iw/2-(iw/zoom/2)+(iw-iw/zoom)*${(0.36 * flip).toFixed(3)}*(1-1.35*${ease})`,
        panYExpr: `ih/2-(ih/zoom/2)+(ih-ih/zoom)*(0.26-0.36*${ease})`,
      };
    }
    case "hero-push-pulse": {
      // Dramatic 1.00x -> 1.15x push-in with subtle organic breathing pulse & gentle horizontal arc
      const zDelta = Number((0.15 + jitterZoom).toFixed(4));
      return {
        zoomExpr: `1+${zDelta}*${ease}+0.012*sin(2*PI*on/${maxIdx})`,
        panXExpr: `iw/2-(iw/zoom/2)+(iw-iw/zoom)*${(0.22 * flip).toFixed(3)}*${arch}`,
        panYExpr: `ih/2-(ih/zoom/2)-(ih-ih/zoom)*0.10*${arch}`,
      };
    }
    case "sweeping-slider":
    default: {
      // Tabletop motorized slider gliding horizontally across safe margin while pushing 1.035x -> 1.15x
      const zStart = 1.035;
      const zDelta = Number((0.115 + jitterZoom).toFixed(4));
      return {
        zoomExpr: `${zStart}+${zDelta}*${ease}`,
        panXExpr: `iw/2-(iw/zoom/2)+(iw-iw/zoom)*${(0.38 * flip).toFixed(3)}*(1-2*${ease})`,
        panYExpr: `ih/2-(ih/zoom/2)-(ih-ih/zoom)*0.08*${arch}`,
      };
    }
  }
}

/**
 * Layer 3: Wide black-backed RGB volumetric light rays + liquid light-refraction
 * caustic shimmer layer (`outWidth * 2` x `outHeight`). Composited in FFmpeg
 * via animated `crop` + `blend=all_mode=screen`.
 */
async function createVolumetricLightAndShimmerPng(
  outWidth: number,
  outHeight: number,
  plan: DirectorPlan
): Promise<Buffer> {
  const sw = outWidth; // 1/2 of (outWidth * 2)
  const sh = Math.round(outHeight / 2);
  const raw = Buffer.alloc(sw * sh * 3); // RGB on pure black (#000000)

  const rand = createSeededRandom(plan.seed ^ 0x77c1d33a);
  const [pr, pg, pb] = plan.lightPrimary;
  const [sr, sg, sb] = plan.lightSecondary;

  // Randomized volumetric god-ray offsets & widths
  const ray1Center = sw * (0.42 + rand() * 0.08);
  const ray2Center = ray1Center + sw * (0.09 + rand() * 0.05);
  const ray3Center = ray1Center - sw * (0.11 + rand() * 0.04);

  const sigmaWide = sw * (0.075 + rand() * 0.025);
  const sigmaCore = sw * 0.022;
  const sigmaRay2 = sw * 0.032;
  const sigmaRay3 = sw * 0.044;
  const causticPhase = rand() * Math.PI * 2;

  for (let y = 0; y < sh; y++) {
    const ny = y / Math.max(1, sh - 1);
    const verticalEnv = Math.exp(-Math.pow((ny - 0.44) / 0.56, 2));
    // Liquid shimmer caustic envelope focused on mid-cup translucent drink & ice region
    const cupLiquidEnv = Math.exp(-Math.pow((ny - 0.5) / 0.28, 2));
    const slant = (ny - 0.5) * sh * plan.lightSlantFactor;

    for (let x = 0; x < sw; x++) {
      const dx1 = x - (ray1Center + slant);
      const dx2 = x - (ray2Center + slant * 1.06);
      const dx3 = x - (ray3Center + slant * 0.94);

      const ray1Broad = Math.exp(-(dx1 * dx1) / (2 * sigmaWide * sigmaWide));
      const ray1Core = Math.exp(-(dx1 * dx1) / (2 * sigmaCore * sigmaCore));
      const ray2 = Math.exp(-(dx2 * dx2) / (2 * sigmaRay2 * sigmaRay2));
      const ray3 = Math.exp(-(dx3 * dx3) / (2 * sigmaRay3 * sigmaRay3));

      // Subtle liquid refraction caustic shimmer wave riding inside the main sunbeam
      const nx = x / sw;
      const causticWave =
        0.5 +
        0.5 *
          Math.sin(nx * 28 + ny * 16 + causticPhase) *
          Math.cos(nx * 19 - ny * 22 + causticPhase * 0.7);
      const liquidShimmer =
        (ray1Broad * 0.65 + ray2 * 0.45) * cupLiquidEnv * causticWave * 0.16;

      const primaryW =
        (ray1Broad * 0.24 + ray2 * 0.16 + ray3 * 0.11) * verticalEnv +
        liquidShimmer;
      const coreW = ray1Core * 0.22 * verticalEnv + liquidShimmer * 0.55;

      const idx = (y * sw + x) * 3;
      raw[idx] = Math.min(255, Math.round(pr * primaryW + sr * coreW));
      raw[idx + 1] = Math.min(255, Math.round(pg * primaryW + sg * coreW));
      raw[idx + 2] = Math.min(255, Math.round(pb * primaryW + sb * coreW));
    }
  }

  return sharp(raw, { raw: { width: sw, height: sh, channels: 3 } })
    .resize(outWidth * 2, outHeight, { kernel: sharp.kernel.lanczos3 })
    .png({ compressionLevel: 3 })
    .toBuffer();
}

/**
 * Generates an SVG snippet for one themed commercial sprite (rose petal,
 * tea leaf, citrus zest droplet, faceted ice crystal, water droplet, bokeh orb,
 * 4-point sparkle star, or berry mist orb).
 */
function buildSpriteSvgElement(params: {
  theme: VideoSpriteTheme;
  x: number;
  y: number;
  size: number;
  rotDeg: number;
  opacity: number;
  uid: number;
}): string {
  const { theme, x, y, size, rotDeg, opacity, uid } = params;
  const cx = x.toFixed(1);
  const cy = y.toFixed(1);
  const s = size.toFixed(1);
  const rot = rotDeg.toFixed(1);
  const op = opacity.toFixed(3);

  switch (theme) {
    case "rose-petals":
      return `
        <g transform="translate(${cx},${cy}) rotate(${rot}) scale(${(size / 40).toFixed(3)})" opacity="${op}">
          <defs>
            <radialGradient id="rp_${uid}" cx="35%" cy="30%" r="72%">
              <stop offset="0%" stop-color="#ffd0dc" stop-opacity="0.96"/>
              <stop offset="48%" stop-color="#e84b76" stop-opacity="0.90"/>
              <stop offset="100%" stop-color="#8f1438" stop-opacity="0.72"/>
            </radialGradient>
          </defs>
          <path d="M 0,-22 C 14,-20 22,-4 15,12 C 9,22 -2,24 -12,15 C -22,6 -16,-18 0,-22 Z" fill="url(#rp_${uid})"/>
          <path d="M -2,-16 C 6,-12 10,0 5,11" fill="none" stroke="#ffe6ee" stroke-width="1.2" stroke-opacity="0.45"/>
        </g>`;

    case "tea-leaves":
      return `
        <g transform="translate(${cx},${cy}) rotate(${rot}) scale(${(size / 42).toFixed(3)})" opacity="${op}">
          <defs>
            <linearGradient id="tl_${uid}" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#c9f5b3" stop-opacity="0.92"/>
              <stop offset="55%" stop-color="#53a858" stop-opacity="0.86"/>
              <stop offset="100%" stop-color="#1f5e2c" stop-opacity="0.72"/>
            </linearGradient>
          </defs>
          <path d="M 0,-24 C 13,-12 14,10 0,24 C -14,10 -13,-12 0,-24 Z" fill="url(#tl_${uid})"/>
          <path d="M 0,-20 L 0,20" stroke="#e4ffd6" stroke-width="1.1" stroke-opacity="0.55"/>
        </g>`;

    case "citrus-zest":
      return `
        <g transform="translate(${cx},${cy}) rotate(${rot}) scale(${(size / 34).toFixed(3)})" opacity="${op}">
          <defs>
            <radialGradient id="cz_${uid}" cx="32%" cy="28%" r="72%">
              <stop offset="0%" stop-color="#fff9d6" stop-opacity="0.98"/>
              <stop offset="45%" stop-color="#ffbe3b" stop-opacity="0.88"/>
              <stop offset="100%" stop-color="#f2741f" stop-opacity="0.55"/>
            </radialGradient>
          </defs>
          <path d="M 0,-18 C 11,-6 14,7 0,16 C -14,7 -11,-6 0,-18 Z" fill="url(#cz_${uid})"/>
          <circle cx="-3" cy="-4" r="3.2" fill="#ffffff" fill-opacity="0.75"/>
        </g>`;

    case "ice-crystals":
      return `
        <g transform="translate(${cx},${cy}) rotate(${rot}) scale(${(size / 36).toFixed(3)})" opacity="${op}">
          <defs>
            <linearGradient id="ic_${uid}" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/>
              <stop offset="55%" stop-color="#bceeff" stop-opacity="0.72"/>
              <stop offset="100%" stop-color="#78ccf2" stop-opacity="0.35"/>
            </linearGradient>
          </defs>
          <polygon points="0,-18 15,-8 15,9 0,18 -15,9 -15,-8" fill="url(#ic_${uid})" stroke="#ffffff" stroke-width="1.3" stroke-opacity="0.85"/>
          <polyline points="-14,-7 0,0 14,-7" fill="none" stroke="#ffffff" stroke-width="1" stroke-opacity="0.65"/>
          <line x1="0" y1="0" x2="0" y2="17" stroke="#ffffff" stroke-width="1" stroke-opacity="0.55"/>
        </g>`;

    case "water-droplets":
      return `
        <g transform="translate(${cx},${cy})" opacity="${op}">
          <defs>
            <radialGradient id="wd_${uid}" cx="34%" cy="30%" r="68%">
              <stop offset="0%" stop-color="#ffffff" stop-opacity="0.92"/>
              <stop offset="35%" stop-color="#e6f7ff" stop-opacity="0.38"/>
              <stop offset="82%" stop-color="#ffffff" stop-opacity="0.62"/>
              <stop offset="100%" stop-color="#d4f0ff" stop-opacity="0.0"/>
            </radialGradient>
          </defs>
          <circle r="${(size * 0.5).toFixed(1)}" fill="url(#wd_${uid})" stroke="#ffffff" stroke-width="0.9" stroke-opacity="0.55"/>
          <circle cx="${(-size * 0.16).toFixed(1)}" cy="${(-size * 0.16).toFixed(1)}" r="${(size * 0.14).toFixed(1)}" fill="#ffffff" fill-opacity="0.92"/>
        </g>`;

    case "sparkle-stars":
      return `
        <g transform="translate(${cx},${cy}) rotate(${rot})" opacity="${op}">
          <defs>
            <radialGradient id="sp_${uid}" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#ffffff" stop-opacity="1"/>
              <stop offset="45%" stop-color="#fff1c4" stop-opacity="0.7"/>
              <stop offset="100%" stop-color="#ffd580" stop-opacity="0"/>
            </radialGradient>
          </defs>
          <circle r="${(size * 0.42).toFixed(1)}" fill="url(#sp_${uid})"/>
          <path d="M 0,${(-size).toFixed(1)} Q ${(size * 0.08).toFixed(1)},${(-size * 0.08).toFixed(1)} ${s},0 Q ${(size * 0.08).toFixed(1)},${(size * 0.08).toFixed(1)} 0,${s} Q ${(-size * 0.08).toFixed(1)},${(size * 0.08).toFixed(1)} ${(-size).toFixed(1)},0 Q ${(-size * 0.08).toFixed(1)},${(-size * 0.08).toFixed(1)} 0,${(-size).toFixed(1)} Z" fill="#fffdf5"/>
        </g>`;

    case "berry-mist":
      return `
        <g transform="translate(${cx},${cy})" opacity="${op}">
          <defs>
            <radialGradient id="bm_${uid}" cx="45%" cy="45%" r="55%">
              <stop offset="0%" stop-color="#ffe0f5" stop-opacity="0.88"/>
              <stop offset="55%" stop-color="#df7ac4" stop-opacity="0.45"/>
              <stop offset="100%" stop-color="#9e3b94" stop-opacity="0"/>
            </radialGradient>
          </defs>
          <circle r="${(size * 0.55).toFixed(1)}" fill="url(#bm_${uid})"/>
        </g>`;

    case "golden-bokeh":
    default:
      return `
        <g transform="translate(${cx},${cy})" opacity="${op}">
          <defs>
            <radialGradient id="gb_${uid}" cx="42%" cy="42%" r="56%">
              <stop offset="0%" stop-color="#fff8de" stop-opacity="0.90"/>
              <stop offset="58%" stop-color="#ffd27d" stop-opacity="0.46"/>
              <stop offset="100%" stop-color="#f2a73b" stop-opacity="0"/>
            </radialGradient>
          </defs>
          <circle r="${(size * 0.55).toFixed(1)}" fill="url(#gb_${uid})"/>
        </g>`;
  }
}

/**
 * Layer 2: Procedurally generates TWO depth-of-field transparent RGBA sprite
 * layers with `sharp`:
 * - `midGround`: Crisp mid-sized themed sprites (petals, ice crystals, droplets,
 *   tea leaves, bokeh, sparkles) avoiding the central logo area.
 * - `foreGround`: Larger out-of-focus foreground sprites blurred with Gaussian
 *   DoF (`blur(9)`) framing the outer left/right edges at 1.4x parallax speed.
 */
async function createDepthOfFieldSpriteLayers(
  outWidth: number,
  outHeight: number,
  plan: DirectorPlan
): Promise<{ midBuffer: Buffer; fgBuffer: Buffer; fgHeight: number }> {
  const rand = createSeededRandom(plan.seed ^ 0x2c91b4ef);
  const midHeight = outHeight * 2;
  const fgHeight = Math.round(outHeight * 2.4);

  const midElements: string[] = [];
  const fgElements: string[] = [];
  let uid = 1;

  const pickTheme = (preferPrimary = false): VideoSpriteTheme => {
    if (preferPrimary || plan.spriteThemes.length === 1) {
      return plan.spriteThemes[0];
    }
    const r = rand();
    if (r < 0.52) return plan.spriteThemes[0];
    if (r < 0.82 && plan.spriteThemes[1]) return plan.spriteThemes[1];
    return plan.spriteThemes[plan.spriteThemes.length - 1];
  };

  // Mid-ground crisp sprites (~72 sprites across 2x height canvas)
  const midCount = 72;
  for (let i = 0; i < midCount; i++) {
    const theme = pickTheme(i < 24);
    // Keep center logo corridor (0.36..0.64) lightly populated & translucent
    let nx = rand();
    const inCenterCorridor = nx > 0.35 && nx < 0.65;
    if (inCenterCorridor && rand() < 0.65) {
      nx = rand() < 0.5 ? 0.05 + rand() * 0.28 : 0.67 + rand() * 0.28;
    }
    const x = nx * outWidth;
    const y = rand() * midHeight;
    const baseSize =
      theme === "rose-petals" || theme === "tea-leaves"
        ? 22 + rand() * 30
        : theme === "sparkle-stars"
          ? 16 + rand() * 24
          : theme === "golden-bokeh" || theme === "berry-mist"
            ? 24 + rand() * 52
            : 12 + rand() * 24;
    const opacity = (inCenterCorridor ? 0.28 : 0.56) + rand() * 0.34;
    midElements.push(
      buildSpriteSvgElement({
        theme,
        x,
        y,
        size: baseSize,
        rotDeg: rand() * 360,
        opacity: Math.min(0.92, opacity),
        uid: uid++,
      })
    );
  }

  // Foreground shallow-DoF bokeh/petal/crystal layer (~26 large blurred outer-edge sprites)
  const fgCount = 26;
  for (let i = 0; i < fgCount; i++) {
    const theme = pickTheme(i < 12);
    // Strictly frame outer left/right 28% so hero cup & brand logo remain 100% unobstructed
    const nx = rand() < 0.5 ? 0.02 + rand() * 0.24 : 0.74 + rand() * 0.24;
    const x = nx * outWidth;
    const y = rand() * fgHeight;
    const fgSize =
      theme === "rose-petals" || theme === "tea-leaves"
        ? 64 + rand() * 68
        : theme === "golden-bokeh" || theme === "berry-mist"
          ? 76 + rand() * 105
          : 46 + rand() * 58;
    const opacity = 0.36 + rand() * 0.34;
    fgElements.push(
      buildSpriteSvgElement({
        theme,
        x,
        y,
        size: fgSize,
        rotDeg: rand() * 360,
        opacity,
        uid: uid++,
      })
    );
  }

  const midSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${outWidth}" height="${midHeight}" viewBox="0 0 ${outWidth} ${midHeight}">${midElements.join("")}</svg>`;
  const fgSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${outWidth}" height="${fgHeight}" viewBox="0 0 ${outWidth} ${fgHeight}">${fgElements.join("")}</svg>`;

  const [midBuffer, fgBuffer] = await Promise.all([
    sharp(Buffer.from(midSvg))
      .ensureAlpha()
      .png({ compressionLevel: 3 })
      .toBuffer(),
    sharp(Buffer.from(fgSvg))
      .ensureAlpha()
      .blur(9.5) // Authentic cinema shallow depth-of-field foreground blur
      .png({ compressionLevel: 3 })
      .toBuffer(),
  ]);

  return { midBuffer, fgBuffer, fgHeight };
}

/**
 * Word-wraps commercial English ad copy cleanly into up to 2 balanced lines.
 */
function wrapAdHeadline(text: string, maxCharsPerLine: number): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxCharsPerLine) return [cleaned];

  const words = cleaned.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === 1) {
        // Put remaining words on line 2 (clamped cleanly)
        break;
      }
    }
  }
  if (current && lines.length < 2) {
    lines.push(current);
  }

  // Re-append remaining words if we exited early on line 2
  const usedWordCount = lines.join(" ").split(" ").length;
  if (usedWordCount < words.length && lines.length === 2) {
    const rest = words.slice(usedWordCount).join(" ");
    const combinedLine2 = `${lines[1]} ${rest}`;
    lines[1] =
      combinedLine2.length > maxCharsPerLine + 6
        ? `${combinedLine2.slice(0, maxCharsPerLine + 3).trim()}…`
        : combinedLine2;
  }

  return lines.slice(0, 2);
}

/**
 * Layer 4: Optional Kinetic Ad Typography & Cinema Framing overlay PNG
 * rendered via Sharp SVG using installed Liberation/DejaVu editorial fonts.
 * Composited in FFmpeg with smooth cubic ease-out slide-up + alpha fade-in.
 */
async function createKineticAdCopyOverlayPng(params: {
  outWidth: number;
  outHeight: number;
  adCopyEn: string;
  drinkNameEn: string;
}): Promise<Buffer> {
  const { outWidth, outHeight, adCopyEn, drinkNameEn } = params;
  const isPortrait = outHeight > outWidth;

  const headlineRaw =
    adCopyEn.trim() || drinkNameEn.trim() || "CRAFTED FOR PURE REFRESHMENT";
  const maxChars = isPortrait ? 24 : 38;
  const lines = wrapAdHeadline(headlineRaw, maxChars);

  const kickerText = "SIGNATURE CRAFT EDITION";
  const subtitleText =
    adCopyEn.trim() && drinkNameEn.trim()
      ? drinkNameEn.trim().toUpperCase()
      : "FRESHLY BREWED · LIMITED COMMERCIAL FEATURE";

  const marginX = isPortrait ? 64 : 84;
  const frameInset = isPortrait ? 34 : 38;
  const headlineFontSize = isPortrait ? 56 : 58;
  const lineGap = Math.round(headlineFontSize * 1.18);
  const baseTextY = isPortrait
    ? outHeight - (lines.length === 2 ? 235 : 195)
    : outHeight - (lines.length === 2 ? 172 : 138);

  const headlineTspans = lines
    .map(
      (line, idx) =>
        `<text x="${outWidth / 2}" y="${baseTextY + idx * lineGap}" text-anchor="middle" font-family="Liberation Serif, DejaVu Serif, Georgia, serif" font-size="${headlineFontSize}" font-weight="700" letter-spacing="1.2" fill="#fffdf8" filter="url(#adShadow)">${escapeXml(line)}</text>`
    )
    .join("");

  const kickerY = baseTextY - (isPortrait ? 68 : 60);
  const subtitleY =
    baseTextY + (lines.length - 1) * lineGap + (isPortrait ? 52 : 44);
  const ruleW = isPortrait ? 120 : 150;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${outWidth}" height="${outHeight}" viewBox="0 0 ${outWidth} ${outHeight}">
    <defs>
      <linearGradient id="bottomScrim" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#0a0806" stop-opacity="0"/>
        <stop offset="45%" stop-color="#0a0806" stop-opacity="0.34"/>
        <stop offset="100%" stop-color="#0a0806" stop-opacity="0.72"/>
      </linearGradient>
      <filter id="adShadow" x="-10%" y="-10%" width="120%" height="120%">
        <feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#000000" flood-opacity="0.55"/>
      </filter>
    </defs>

    <!-- Subtle editorial cinema framing hairline -->
    <rect x="${frameInset}" y="${frameInset}" width="${outWidth - frameInset * 2}" height="${outHeight - frameInset * 2}" rx="12" fill="none" stroke="#fff4dc" stroke-opacity="0.22" stroke-width="1.5"/>

    <!-- Soft lower-third readability scrim -->
    <rect x="0" y="${Math.round(outHeight * 0.62)}" width="${outWidth}" height="${Math.round(outHeight * 0.38)}" fill="url(#bottomScrim)"/>

    <!-- Uppercase editorial kicker with champagne accent hairlines -->
    <line x1="${outWidth / 2 - ruleW - 140}" y1="${kickerY - 7}" x2="${outWidth / 2 - 140}" y2="${kickerY - 7}" stroke="#f5d593" stroke-opacity="0.65" stroke-width="1.5"/>
    <text x="${outWidth / 2}" y="${kickerY}" text-anchor="middle" font-family="Liberation Sans, DejaVu Sans, Arial, sans-serif" font-size="${isPortrait ? 20 : 19}" font-weight="600" letter-spacing="5.5" fill="#f7dca0" filter="url(#adShadow)">${escapeXml(kickerText)}</text>
    <line x1="${outWidth / 2 + 140}" y1="${kickerY - 7}" x2="${outWidth / 2 + ruleW + 140}" y2="${kickerY - 7}" stroke="#f5d593" stroke-opacity="0.65" stroke-width="1.5"/>

    <!-- Primary English Marketing Copy Headline -->
    ${headlineTspans}

    <!-- Subtle beverage subtitle -->
    <text x="${outWidth / 2}" y="${subtitleY}" text-anchor="middle" font-family="Liberation Sans, DejaVu Sans, Arial, sans-serif" font-size="${isPortrait ? 21 : 20}" font-weight="500" letter-spacing="3.5" fill="#fff6e6" fill-opacity="0.88" filter="url(#adShadow)">${escapeXml(subtitleText.slice(0, Math.max(24, Math.floor((outWidth - marginX * 2) / 14))))}</text>
  </svg>`;

  return sharp(Buffer.from(svg))
    .ensureAlpha()
    .png({ compressionLevel: 3 })
    .toBuffer();
}

function runFfmpeg(
  ffmpegBin: string,
  args: string[],
  timeoutMs = 180_000
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegBin, args, {
      stdio: ["ignore", "ignore", "pipe"],
    });

    const stderrChunks: Buffer[] = [];
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);

    child.stderr.on("data", (chunk: Buffer) => {
      stderrChunks.push(chunk);
    });

    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      if (timedOut) {
        reject(new Error(`FFmpeg timed out after ${timeoutMs / 1000}s.`));
        return;
      }
      if (code !== 0) {
        const tail = Buffer.concat(stderrChunks)
          .toString("utf8")
          .slice(-1400);
        reject(
          new Error(
            `FFmpeg exited with code ${code}: ${tail || "unknown error"}`
          )
        );
        return;
      }
      resolve();
    });
  });
}

/**
 * Renders a rich, non-repetitive 5-layer commercial 5-second, 30fps, 1080p
 * H.264 MP4 video from the locked 4K master graphic using Sharp + FFmpeg:
 * 1. Multi-Axis Cinematic Camera Choreography (1.0x -> 1.15x zoom + randomized
 *    directional reveal/arc/slider/pulse from 2x supersampled master)
 * 2. Themed 2-Plane Depth-of-Field Floating Sprites (crisp mid-ground + large
 *    Gaussian-blurred foreground at 1.4x parallax speed)
 * 3. Volumetric Diagonal Light Rays & Liquid Shimmer Caustics (`screen` blend)
 * 4. Optional Kinetic Ad Typography & Cinema Framing (smooth slide-up + fade-in)
 * 5. Commercial Color Grade (`eq`), Soft Vignette & High-Bitrate 1080p H.264
 */
export async function renderCinematicMotionMp4(
  params: RenderCinematicMotionParams
): Promise<CinematicVideoRenderResult> {
  const { masterBuffer, aspectRatio } = params;
  const motionPreset: VideoMotionPreset =
    params.motionPreset ?? "golden-sunbeam-fizz";
  const includeAdCopyOverlay = Boolean(params.includeAdCopyOverlay);
  const renderSeed =
    typeof params.seed === "number" &&
    Number.isFinite(params.seed) &&
    params.seed > 0
      ? Math.floor(params.seed) % 2_147_483_647
      : crypto.randomInt(1, 2_147_483_647);

  const profile = PRESET_PROFILES[motionPreset];
  const plan = buildDirectorPlan({
    preset: motionPreset,
    motionDirectionEn: params.motionDirectionEn,
    drinkNameEn: params.drinkNameEn,
    ingredients: params.ingredients,
    seed: renderSeed,
    preferredCameraStyle: params.preferredCameraStyle,
    preferredSpriteThemes: params.preferredSpriteThemes,
  });

  const outWidth = aspectRatio === "16:9" ? 1920 : 1080;
  const outHeight = aspectRatio === "16:9" ? 1080 : 1920;

  // 2x supersampled master eliminates 1px zoompan quantization jitter
  const superWidth = outWidth * 2;
  const superHeight = outHeight * 2;

  const ffmpegBin = resolveFfmpegBinary();
  const tempDir = await fsp.mkdtemp(
    path.join(os.tmpdir(), "beverage-director-")
  );

  const masterPngPath = path.join(tempDir, "master_2x.png");
  const lightPngPath = path.join(tempDir, "light_rays.png");
  const midSpritesPath = path.join(tempDir, "sprites_mid.png");
  const fgSpritesPath = path.join(tempDir, "sprites_fg.png");
  const adCopyPngPath = path.join(tempDir, "ad_copy_overlay.png");
  const outputMp4Path = path.join(tempDir, "commercial_5s_1080p.mp4");

  try {
    const [superFrameBuf, lightRaysBuf, spriteLayers, adCopyBuf] =
      await Promise.all([
        sharp(masterBuffer)
          .resize({
            width: superWidth,
            height: superHeight,
            fit: "cover",
            position: "center",
            kernel: sharp.kernel.lanczos3,
          })
          .png({ compressionLevel: 3 })
          .toBuffer(),
        createVolumetricLightAndShimmerPng(outWidth, outHeight, plan),
        createDepthOfFieldSpriteLayers(outWidth, outHeight, plan),
        includeAdCopyOverlay
          ? createKineticAdCopyOverlayPng({
              outWidth,
              outHeight,
              adCopyEn: params.adCopyEn ?? "",
              drinkNameEn: params.drinkNameEn ?? "",
            })
          : Promise.resolve(null),
      ]);

    const writes: Array<Promise<void>> = [
      fsp.writeFile(masterPngPath, superFrameBuf),
      fsp.writeFile(lightPngPath, lightRaysBuf),
      fsp.writeFile(midSpritesPath, spriteLayers.midBuffer),
      fsp.writeFile(fgSpritesPath, spriteLayers.fgBuffer),
    ];
    if (adCopyBuf) {
      writes.push(fsp.writeFile(adCopyPngPath, adCopyBuf));
    }
    await Promise.all(writes);

    const { zoomExpr, panXExpr, panYExpr } =
      buildCameraZoompanExpressions(plan);

    // Light ray sweep: left-to-right or right-to-left sinusoidal ease
    const lightCropX = plan.lightSweepReverse
      ? `(iw-ow)*(0.5-0.5*cos(PI*min(t,${TARGET_DURATION_SECONDS})/${TARGET_DURATION_SECONDS}))`
      : `(iw-ow)*(1-(0.5-0.5*cos(PI*min(t,${TARGET_DURATION_SECONDS})/${TARGET_DURATION_SECONDS})))`;

    // Two-plane parallax scroll: falling petals/leaves move down (crop y decreases),
    // rising fizz/droplets/bokeh/ice move up (crop y increases).
    const progressExpr = `(min(t,${TARGET_DURATION_SECONDS})/${TARGET_DURATION_SECONDS})`;
    const midCropY = plan.spritesFallDown
      ? `(ih-oh)*(1-${progressExpr})`
      : `(ih-oh)*${progressExpr}`;
    const fgCropY = plan.spritesFallDown
      ? `(ih-oh)*(1-${progressExpr})`
      : `(ih-oh)*${progressExpr}`;

    const filterStages: string[] = [
      // Layer 1: Multi-axis 2x-supersampled cinematic camera choreography
      `[0:v]zoompan=z='${zoomExpr}':x='${panXExpr}':y='${panYExpr}':d=${TOTAL_FRAMES}:s=${outWidth}x${outHeight}:fps=${TARGET_FPS},format=gbrp[cam]`,
      // Layer 3: Volumetric diagonal light rays + liquid shimmer caustics in screen blend mode
      `[1:v]crop=${outWidth}:${outHeight}:x='${lightCropX}':y=0,format=gbrp[rays]`,
      `[cam][rays]blend=all_mode=screen:all_opacity=${profile.beamScreenOpacity}:shortest=1,format=rgba[lit]`,
      // Layer 2a: Crisp mid-ground themed sprites with gentle sinusoidal horizontal sway
      `[2:v]crop=${outWidth}:${outHeight}:x=0:y='${midCropY}',format=rgba[mid_s]`,
      `[lit][mid_s]overlay=x='${Math.round(14 * plan.cameraFlipX)}*sin(2*PI*t/${TARGET_DURATION_SECONDS})':y=0:shortest=1[with_mid]`,
      // Layer 2b: Large Gaussian-blurred foreground DoF sprites moving at 1.4x parallax speed
      `[3:v]crop=${outWidth}:${outHeight}:x=0:y='${fgCropY}',format=rgba[fg_s]`,
      `[with_mid][fg_s]overlay=x='${Math.round(-22 * plan.cameraFlipX)}*sin(PI*t/${TARGET_DURATION_SECONDS})':y=0:shortest=1[with_dof]`,
    ];

    let preGradeLabel = "[with_dof]";

    if (adCopyBuf) {
      // Layer 4: Kinetic Ad Copy Overlay (smooth cubic ease-out slide-up + alpha fade-in)
      filterStages.push(
        `[4:v]format=rgba,fade=t=in:st=0.35:d=0.65:alpha=1[ad_copy]`,
        `[with_dof][ad_copy]overlay=x=0:y='if(lt(t,1.15),44*pow(1-t/1.15,3),0)':shortest=1[with_copy]`
      );
      preGradeLabel = "[with_copy]";
    }

    // Layer 5: Commercial color grade (eq) + soft vignette polish
    filterStages.push(
      `${preGradeLabel}format=yuv420p,${profile.eqFilter},vignette=${profile.vignetteAngle}[vout]`
    );

    const loopSeconds = String(TARGET_DURATION_SECONDS + 1);
    const args: string[] = [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      masterPngPath,
      "-loop",
      "1",
      "-r",
      String(TARGET_FPS),
      "-t",
      loopSeconds,
      "-i",
      lightPngPath,
      "-loop",
      "1",
      "-r",
      String(TARGET_FPS),
      "-t",
      loopSeconds,
      "-i",
      midSpritesPath,
      "-loop",
      "1",
      "-r",
      String(TARGET_FPS),
      "-t",
      loopSeconds,
      "-i",
      fgSpritesPath,
    ];

    if (adCopyBuf) {
      args.push(
        "-loop",
        "1",
        "-r",
        String(TARGET_FPS),
        "-t",
        loopSeconds,
        "-i",
        adCopyPngPath
      );
    }

    args.push(
      "-filter_complex",
      filterStages.join(";"),
      "-map",
      "[vout]",
      "-an",
      "-c:v",
      "libx264",
      "-preset",
      "fast",
      "-profile:v",
      "high",
      "-level:v",
      "4.1",
      "-crf",
      "17",
      "-maxrate",
      "16M",
      "-bufsize",
      "32M",
      "-r",
      String(TARGET_FPS),
      "-t",
      String(TARGET_DURATION_SECONDS),
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      outputMp4Path
    );

    await runFfmpeg(ffmpegBin, args);

    const mp4Buffer = await fsp.readFile(outputMp4Path);
    if (mp4Buffer.length === 0) {
      throw new Error("FFmpeg produced an empty MP4 output file.");
    }

    return {
      buffer: mp4Buffer,
      mimeType: "video/mp4",
      width: outWidth,
      height: outHeight,
      durationSeconds: TARGET_DURATION_SECONDS,
      fps: TARGET_FPS,
      motionPreset,
      cameraChoreography: plan.camera,
      spriteThemes: plan.spriteThemes,
      includeAdCopyOverlay,
      renderSeed,
    };
  } finally {
    await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}
