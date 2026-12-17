import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import type { VideoAspectRatio, VideoMotionPreset } from "@/types/studio";

export interface CinematicVideoRenderResult {
  buffer: Buffer;
  mimeType: "video/mp4";
  width: number;
  height: number;
  durationSeconds: number;
  fps: number;
  motionPreset: VideoMotionPreset;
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
 * Deterministic PRNG (Mulberry32) so procedural bokeh, fizz bubbles, sparkles,
 * and mist clouds compose evenly and artistically on every render.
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

interface PresetMotionProfile {
  labelEn: string;
  labelZhTW: string;
  zoomDelta: number; // e.g., 0.12 => 1.00x -> 1.12x
  panDriftXFactor: number; // fraction of available zoom slack (-0.45..+0.45)
  panDriftYFactor: number; // fraction of available zoom slack (-0.45..+0.45)
  beamColorPrimary: [number, number, number];
  beamColorSecondary: [number, number, number];
  beamScreenOpacity: number;
  particleScreenOpacity: number;
  eqFilter: string;
  vignetteAngle: string;
}

const PRESET_PROFILES: Record<VideoMotionPreset, PresetMotionProfile> = {
  "golden-sunbeam-fizz": {
    labelEn: "Golden Sunbeam & Fizz",
    labelZhTW: "暖陽掃光＋氣泡微粒",
    zoomDelta: 0.12,
    panDriftXFactor: 0.24,
    panDriftYFactor: -0.09,
    beamColorPrimary: [255, 224, 162], // Warm sunlit gold
    beamColorSecondary: [255, 246, 222], // Crisp champagne core
    beamScreenOpacity: 0.72,
    particleScreenOpacity: 0.68,
    eqFilter: "eq=contrast=1.04:saturation=1.08:gamma=1.02",
    vignetteAngle: "PI/5",
  },
  "dynamic-hero-sparkle": {
    labelEn: "Dynamic Hero Push & Sparkle",
    labelZhTW: "電影推軌＋星芒閃耀",
    zoomDelta: 0.14,
    panDriftXFactor: -0.28,
    panDriftYFactor: -0.12,
    beamColorPrimary: [255, 240, 210], // Luxury champagne key-light
    beamColorSecondary: [255, 252, 244], // Specular pure white core
    beamScreenOpacity: 0.76,
    particleScreenOpacity: 0.78,
    eqFilter: "eq=contrast=1.06:saturation=1.09:gamma=1.01",
    vignetteAngle: "PI/4.6",
  },
  "crisp-mist-glow": {
    labelEn: "Crisp Refreshing Mist & Glow",
    labelZhTW: "冰涼透光＋柔焦律動",
    zoomDelta: 0.11,
    panDriftXFactor: 0.18,
    panDriftYFactor: -0.08,
    beamColorPrimary: [214, 242, 255], // Refreshing icy rim-light
    beamColorSecondary: [255, 250, 238], // Warm translucent backlight core
    beamScreenOpacity: 0.66,
    particleScreenOpacity: 0.64,
    eqFilter: "eq=contrast=1.04:saturation=1.07:brightness=0.012",
    vignetteAngle: "PI/5.2",
  },
};

export function getMotionPresetProfile(preset: VideoMotionPreset): {
  labelEn: string;
  labelZhTW: string;
} {
  const p = PRESET_PROFILES[preset];
  return { labelEn: p.labelEn, labelZhTW: p.labelZhTW };
}

/**
 * Generates a wide black-backed RGB PNG (`width * 2` x `height`) containing a
 * diagonal warm sunlight / specular rim-light sweep beam. When animated across
 * the frame with FFmpeg `crop` and composited in `screen` blend mode, pure
 * black pixels leave the cup and brand logo 100% untouched while the diagonal
 * golden beam glistens naturally across the drink, glass rim, and ice cubes.
 */
async function createSunbeamSweepLayerPng(
  outWidth: number,
  outHeight: number,
  preset: VideoMotionPreset
): Promise<Buffer> {
  const profile = PRESET_PROFILES[preset];
  // Render at 1/2 scale then upscale smoothly with Lanczos3 (fast + silky gradients)
  const sw = outWidth; // 1/2 of (outWidth * 2)
  const sh = Math.round(outHeight / 2);
  const raw = Buffer.alloc(sw * sh * 3); // RGB on pure black (#000000)

  const [pr, pg, pb] = profile.beamColorPrimary;
  const [sr, sg, sb] = profile.beamColorSecondary;

  const centerMain = sw * 0.5;
  const centerAccent = sw * 0.61;
  const sigmaWide = sw * 0.085;
  const sigmaCore = sw * 0.024;
  const sigmaAccent = sw * 0.036;

  for (let y = 0; y < sh; y++) {
    const ny = y / Math.max(1, sh - 1);
    // Concentrate luminous sheen around the upper-to-mid beverage & ice highlight zone
    const verticalEnvelope = Math.exp(-Math.pow((ny - 0.42) / 0.56, 2));
    // Diagonal ~24 deg studio key-light slant
    const slant = (ny - 0.5) * sh * 0.44;

    for (let x = 0; x < sw; x++) {
      const dxMain = x - (centerMain + slant);
      const dxAccent = x - (centerAccent + slant * 1.05);

      const broadGlow = Math.exp(-(dxMain * dxMain) / (2 * sigmaWide * sigmaWide));
      const specCore = Math.exp(-(dxMain * dxMain) / (2 * sigmaCore * sigmaCore));
      const accentStreak = Math.exp(
        -(dxAccent * dxAccent) / (2 * sigmaAccent * sigmaAccent)
      );

      // Soft, natural commercial exposure (keeps logo/copy crisp, never blown out)
      const primaryW = (broadGlow * 0.24 + accentStreak * 0.14) * verticalEnvelope;
      const coreW = specCore * 0.21 * verticalEnvelope;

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
 * Generates a tall black-backed RGB PNG (`outWidth` x `outHeight * 2`) with
 * procedurally rendered upward-drifting particles tailored to the selected
 * motion preset:
 * - `golden-sunbeam-fizz`: glowing warm golden bokeh orbs + rising fizz bubbles
 * - `dynamic-hero-sparkle`: 4-point optical star sparkles + champagne bokeh glints
 * - `crisp-mist-glow`: soft frosty upward-rising cooling mist wisps + icy micro-glints
 *
 * Particles are intentionally attenuated in the central logo zone so brand
 * trademarks and marketing typography stay 100% crisp and legible.
 */
async function createRisingParticlesLayerPng(
  outWidth: number,
  outHeight: number,
  preset: VideoMotionPreset
): Promise<Buffer> {
  const sw = Math.round(outWidth / 2);
  const sh = outHeight; // 1/2 of (outHeight * 2)
  const raw = Buffer.alloc(sw * sh * 3); // RGB on pure black (#000000)

  const addRgb = (x: number, y: number, r: number, g: number, b: number) => {
    if (x < 0 || x >= sw || y < 0 || y >= sh) return;
    const idx = (y * sw + x) * 3;
    raw[idx] = Math.min(255, raw[idx] + Math.round(r));
    raw[idx + 1] = Math.min(255, raw[idx + 1] + Math.round(g));
    raw[idx + 2] = Math.min(255, raw[idx + 2] + Math.round(b));
  };

  // Gentle attenuation right over the center logo area (keeps logo razor sharp)
  const logoClearAttenuation = (x: number): number => {
    const nx = x / sw - 0.5;
    // Attenuate horizontal center band lightly across vertical scroll
    const horizDist = Math.abs(nx);
    if (horizDist < 0.16) {
      return 0.42 + (horizDist / 0.16) * 0.58;
    }
    return 1.0;
  };

  const drawSoftOrb = (
    cx: number,
    cy: number,
    radius: number,
    color: [number, number, number],
    intensity: number,
    ringBubble = false
  ) => {
    const rInt = Math.ceil(radius);
    const minX = Math.max(0, Math.floor(cx - rInt));
    const maxX = Math.min(sw - 1, Math.ceil(cx + rInt));
    const minY = Math.max(0, Math.floor(cy - rInt));
    const maxY = Math.min(sh - 1, Math.ceil(cy + rInt));
    const att = logoClearAttenuation(cx);

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const dNorm = Math.sqrt(dx * dx + dy * dy) / radius;
        if (dNorm >= 1) continue;

        let falloff: number;
        if (ringBubble) {
          // Effervescent fizz bubble: delicate luminous rim + tiny specular dot
          const rim = Math.exp(-Math.pow((dNorm - 0.78) / 0.18, 2)) * 0.85;
          const inner = (1 - dNorm) * 0.25;
          const glint =
            dx < 0 && dy < 0
              ? Math.exp(-Math.pow((dNorm - 0.42) / 0.22, 2)) * 0.55
              : 0;
          falloff = rim + inner + glint;
        } else {
          // Creamy out-of-focus bokeh disc with soft Gaussian edge
          const core = Math.exp(-dNorm * dNorm * 2.6);
          const halo = Math.pow(1 - dNorm, 1.8) * 0.55;
          falloff = core * 0.75 + halo;
        }

        const weight = falloff * intensity * att;
        addRgb(x, y, color[0] * weight, color[1] * weight, color[2] * weight);
      }
    }
  };

  const drawFourPointStar = (
    cx: number,
    cy: number,
    armLen: number,
    color: [number, number, number],
    intensity: number
  ) => {
    const rInt = Math.ceil(armLen);
    const minX = Math.max(0, Math.floor(cx - rInt));
    const maxX = Math.min(sw - 1, Math.ceil(cx + rInt));
    const minY = Math.max(0, Math.floor(cy - rInt));
    const maxY = Math.min(sh - 1, Math.ceil(cy + rInt));
    const att = logoClearAttenuation(cx);

    for (let y = minY; y <= maxY; y++) {
      const ady = Math.abs(y - cy);
      for (let x = minX; x <= maxX; x++) {
        const adx = Math.abs(x - cx);
        const dist = Math.sqrt(adx * adx + ady * ady);
        if (dist > armLen) continue;

        const coreGlow = Math.exp(-(dist * dist) / (2 * (armLen * 0.14) ** 2));
        const horizRay =
          Math.exp(-ady / Math.max(0.8, armLen * 0.055)) *
          Math.max(0, 1 - adx / armLen) ** 1.6;
        const vertRay =
          Math.exp(-adx / Math.max(0.8, armLen * 0.055)) *
          Math.max(0, 1 - ady / armLen) ** 1.6;

        const weight = (coreGlow * 0.9 + (horizRay + vertRay) * 0.62) * intensity * att;
        if (weight > 0.008) {
          addRgb(x, y, color[0] * weight, color[1] * weight, color[2] * weight);
        }
      }
    }
  };

  const rand = createSeededRandom(
    preset === "golden-sunbeam-fizz"
      ? 20261217
      : preset === "dynamic-hero-sparkle"
        ? 90418273
        : 55109341
  );

  if (preset === "golden-sunbeam-fizz") {
    // 1. Lush warm golden ambient bokeh orbs
    const bokehCount = 42;
    for (let i = 0; i < bokehCount; i++) {
      const cx = rand() * sw;
      const cy = rand() * sh;
      const radius = 10 + rand() * 34;
      const warmTint: [number, number, number] =
        rand() > 0.4 ? [255, 226, 158] : [255, 245, 216];
      const intensity = 0.14 + rand() * 0.22;
      drawSoftOrb(cx, cy, radius, warmTint, intensity, false);
    }

    // 2. Crisp rising effervescent fizz micro-bubbles
    const fizzCount = 115;
    for (let i = 0; i < fizzCount; i++) {
      // Cluster slightly more around the center-to-mid beverage zone (0.18..0.82)
      const cx = sw * (0.12 + rand() * 0.76);
      const cy = rand() * sh;
      const radius = 2.4 + rand() * 6.2;
      const fizzTint: [number, number, number] =
        rand() > 0.35 ? [255, 249, 232] : [255, 234, 186];
      const intensity = 0.24 + rand() * 0.34;
      drawSoftOrb(cx, cy, radius, fizzTint, intensity, true);
    }
  } else if (preset === "dynamic-hero-sparkle") {
    // 1. Luxury champagne bokeh glints
    const bokehCount = 34;
    for (let i = 0; i < bokehCount; i++) {
      const cx = rand() * sw;
      const cy = rand() * sh;
      const radius = 8 + rand() * 28;
      const tint: [number, number, number] =
        rand() > 0.5 ? [255, 244, 214] : [255, 230, 178];
      drawSoftOrb(cx, cy, radius, tint, 0.16 + rand() * 0.24, false);
    }

    // 2. Crisp 4-point cinema star sparkles glinting around cup & ice
    const starCount = 38;
    for (let i = 0; i < starCount; i++) {
      const cx = sw * (0.1 + rand() * 0.8);
      const cy = rand() * sh;
      const armLen = 10 + rand() * 24;
      const starColor: [number, number, number] =
        rand() > 0.3 ? [255, 252, 240] : [255, 236, 188];
      drawFourPointStar(cx, cy, armLen, starColor, 0.42 + rand() * 0.38);
    }

    // 3. Pinpoint micro-sparkles
    const dustCount = 85;
    for (let i = 0; i < dustCount; i++) {
      const cx = rand() * sw;
      const cy = rand() * sh;
      const radius = 1.8 + rand() * 3.8;
      drawSoftOrb(cx, cy, radius, [255, 250, 236], 0.32 + rand() * 0.36, false);
    }
  } else {
    // crisp-mist-glow: Soft frosted cooling mist clouds + icy crystal micro-glints
    const mistPuffs = 36;
    for (let i = 0; i < mistPuffs; i++) {
      const cx = sw * (0.08 + rand() * 0.84);
      const cy = rand() * sh;
      const radius = 48 + rand() * 88;
      const mistColor: [number, number, number] =
        rand() > 0.4 ? [220, 244, 255] : [244, 250, 255];
      drawSoftOrb(cx, cy, radius, mistColor, 0.065 + rand() * 0.075, false);
    }

    // Icy crisp micro-droplets & crystal glints
    const iceGlints = 95;
    for (let i = 0; i < iceGlints; i++) {
      const cx = sw * (0.12 + rand() * 0.76);
      const cy = rand() * sh;
      const radius = 2.2 + rand() * 5.8;
      const tint: [number, number, number] =
        rand() > 0.4 ? [232, 248, 255] : [255, 252, 244];
      drawSoftOrb(cx, cy, radius, tint, 0.24 + rand() * 0.34, true);
    }

    // Subtle icy star glints
    const starCount = 16;
    for (let i = 0; i < starCount; i++) {
      const cx = sw * (0.15 + rand() * 0.7);
      const cy = rand() * sh;
      const armLen = 9 + rand() * 16;
      drawFourPointStar(cx, cy, armLen, [238, 250, 255], 0.34 + rand() * 0.3);
    }
  }

  return sharp(raw, { raw: { width: sw, height: sh, channels: 3 } })
    .resize(outWidth, outHeight * 2, { kernel: sharp.kernel.lanczos3 })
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
          .slice(-1200);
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
 * Renders a rich, multi-layer 5-second, 30fps, 1080p H.264 MP4 commercial
 * beverage video from the locked 4K master graphic using FFmpeg:
 * 1. Dynamic Arc Camera Motion: 2x supersampled `1.0x -> 1.12x` sinusoidal
 *    dolly-in combined with subtle horizontal/vertical pan drift (zero distortion).
 * 2. Animated Warm Sunlight / Rim-Light Sweep: Diagonal specular light beam
 *    gliding smoothly left-to-right in photographic `screen` blend mode.
 * 3. Rising Fizz Bubbles, Golden Bokeh & Sparkles: Procedurally generated
 *    preset-tailored particle layer scrolling smoothly upward in `screen` mode.
 * 4. Cinematic Vignette & Contrast Polish: Warm commercial color grade (`eq`)
 *    + soft `vignette=PI/5` drawing focus directly to the beverage.
 */
export async function renderCinematicMotionMp4(params: {
  masterBuffer: Buffer;
  aspectRatio: VideoAspectRatio;
  motionPreset?: VideoMotionPreset;
}): Promise<CinematicVideoRenderResult> {
  const { masterBuffer, aspectRatio } = params;
  const motionPreset: VideoMotionPreset =
    params.motionPreset ?? "golden-sunbeam-fizz";
  const profile = PRESET_PROFILES[motionPreset];

  const outWidth = aspectRatio === "16:9" ? 1920 : 1080;
  const outHeight = aspectRatio === "16:9" ? 1080 : 1920;

  // 2x supersampled dimensions eliminate 1px zoompan quantization jitter
  const superWidth = outWidth * 2; // 3840 or 2160
  const superHeight = outHeight * 2; // 2160 or 3840

  const ffmpegBin = resolveFfmpegBinary();
  const tempDir = await fsp.mkdtemp(
    path.join(os.tmpdir(), "beverage-cinematic-")
  );

  const inputPngPath = path.join(tempDir, "master_2x.png");
  const sunbeamPngPath = path.join(tempDir, "sunbeam_sweep.png");
  const particlesPngPath = path.join(tempDir, "particles_tall.png");
  const outputMp4Path = path.join(tempDir, "commercial_5s_1080p.mp4");

  try {
    // Generate 2x supersampled master + optical sunbeam sweep + rising particle field in parallel
    const [superFrameBuf, sunbeamBuf, particlesBuf] = await Promise.all([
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
      createSunbeamSweepLayerPng(outWidth, outHeight, motionPreset),
      createRisingParticlesLayerPng(outWidth, outHeight, motionPreset),
    ]);

    await Promise.all([
      fsp.writeFile(inputPngPath, superFrameBuf),
      fsp.writeFile(sunbeamPngPath, sunbeamBuf),
      fsp.writeFile(particlesPngPath, particlesBuf),
    ]);

    // Smooth sinusoidal ease-in-out zoom (1.0x -> 1.12x) + subtle arc pan drift.
    // Because pan drift scales by `(iw - iw/zoom)`, it stays strictly inside bounds
    // at every frame while creating a smooth motorized cinema slider feel.
    const maxFrameIdx = TOTAL_FRAMES - 1;
    const zoomExpr = `1+${profile.zoomDelta}*(0.5-0.5*cos(PI*on/${maxFrameIdx}))`;
    const panXExpr = `iw/2-(iw/zoom/2)+(iw-iw/zoom)*${profile.panDriftXFactor}*sin(PI*on/${maxFrameIdx})`;
    const panYExpr = `ih/2-(ih/zoom/2)+(ih-ih/zoom)*${profile.panDriftYFactor}*sin(PI*on/${maxFrameIdx})`;

    // Multi-layer commercial filtergraph:
    // - [0:v] Dynamic arc zoompan (dolly-in + sinusoidal pan drift)
    // - [1:v] Diagonal warm sunbeam sweeping smoothly left-to-right via animated crop + screen blend
    // - [2:v] Rising fizz bubbles / golden bokeh / sparkles / mist via upward crop scroll + screen blend
    // - Commercial eq contrast/saturation polish + soft cinematic vignette
    const filterComplex = [
      `[0:v]zoompan=z='${zoomExpr}':x='${panXExpr}':y='${panYExpr}':d=${TOTAL_FRAMES}:s=${outWidth}x${outHeight}:fps=${TARGET_FPS},format=gbrp[dolly]`,
      `[1:v]crop=${outWidth}:${outHeight}:x='(iw-ow)*(1-(0.5-0.5*cos(PI*min(t,${TARGET_DURATION_SECONDS})/${TARGET_DURATION_SECONDS})))':y=0,format=gbrp[beam]`,
      `[dolly][beam]blend=all_mode=screen:all_opacity=${profile.beamScreenOpacity}:shortest=1[lit]`,
      `[2:v]crop=${outWidth}:${outHeight}:x=0:y='(ih-oh)*(min(t,${TARGET_DURATION_SECONDS})/${TARGET_DURATION_SECONDS})',format=gbrp[particles]`,
      `[lit][particles]blend=all_mode=screen:all_opacity=${profile.particleScreenOpacity}:shortest=1,format=yuv420p,${profile.eqFilter},vignette=${profile.vignetteAngle}[vout]`,
    ].join(";");

    const loopSeconds = String(TARGET_DURATION_SECONDS + 1);

    const args = [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      inputPngPath,
      "-loop",
      "1",
      "-r",
      String(TARGET_FPS),
      "-t",
      loopSeconds,
      "-i",
      sunbeamPngPath,
      "-loop",
      "1",
      "-r",
      String(TARGET_FPS),
      "-t",
      loopSeconds,
      "-i",
      particlesPngPath,
      "-filter_complex",
      filterComplex,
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
      "14M",
      "-bufsize",
      "28M",
      "-r",
      String(TARGET_FPS),
      "-t",
      String(TARGET_DURATION_SECONDS),
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      outputMp4Path,
    ];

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
    };
  } finally {
    await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}
