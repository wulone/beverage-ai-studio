import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import type { VideoAspectRatio } from "@/types/studio";

export interface CinematicVideoRenderResult {
  buffer: Buffer;
  mimeType: "video/mp4";
  width: number;
  height: number;
  durationSeconds: number;
  fps: number;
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
 * Generates a soft, diagonal warm golden-white rim-light specular shimmer PNG
 * with smooth Gaussian falloff in alpha. Overlaid across the 5-second dolly-in
 * in FFmpeg, it produces a subtle luxury studio light-sweep across the cup rim
 * and liquid highlights while keeping the cup and brand logo 100% sharp.
 */
async function createWarmRimShimmerOverlayPng(
  width: number,
  height: number
): Promise<Buffer> {
  // Build at 1/2 resolution and upscale smoothly with Lanczos3 for fast generation
  const sw = Math.round(width / 2);
  const sh = Math.round(height / 2);
  const raw = Buffer.alloc(sw * sh * 4);

  // Diagonal soft beam tilted ~22 degrees with a gentle vertical highlight falloff
  const center = sw * 0.5;
  const sigmaPrimary = sw * 0.14;
  const sigmaCore = sw * 0.045;

  for (let y = 0; y < sh; y++) {
    const ny = y / Math.max(1, sh - 1);
    // Slightly stronger near upper-middle cup & rim highlights, softer at bottom
    const verticalWeight = Math.exp(-Math.pow((ny - 0.42) / 0.58, 2));
    const skew = (ny - 0.5) * sh * 0.36;

    for (let x = 0; x < sw; x++) {
      const dx = x - (center + skew);
      const broadGlow = Math.exp(-(dx * dx) / (2 * sigmaPrimary * sigmaPrimary));
      const specCore = Math.exp(-(dx * dx) / (2 * sigmaCore * sigmaCore));

      // Subtle, refined opacity (~14% peak) so brand logo and copy stay 100% crisp
      const intensity = (broadGlow * 0.095 + specCore * 0.055) * verticalWeight;
      const alpha = Math.max(0, Math.min(255, Math.round(intensity * 255)));

      const idx = (y * sw + x) * 4;
      // Warm champagne/golden studio rim-light tint (#FFF4DC)
      raw[idx] = 255;
      raw[idx + 1] = 244;
      raw[idx + 2] = 216;
      raw[idx + 3] = alpha;
    }
  }

  return sharp(raw, { raw: { width: sw, height: sh, channels: 4 } })
    .resize(width, height, { kernel: sharp.kernel.lanczos3 })
    .png({ compressionLevel: 4 })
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
 * Renders a smooth, high-bitrate 5-second, 30fps, 1080p H.264 MP4 commercial
 * video from the locked 4K master graphic using FFmpeg:
 * - 2x supersampled center-cropped master input (3840x2160 or 2160x3840) for
 *   jitter-free sub-pixel smooth dolly-in (`1.00x` -> `1.08x` eased push-in)
 * - Gentle warm rim-light specular shimmer sweep gliding softly across the frame
 * - Zero geometric warping or distortion to the cup, liquid, or brand logo
 * - Browser-universal `libx264` (`yuv420p`, `crf 18`, `+faststart`)
 */
export async function renderCinematicMotionMp4(params: {
  masterBuffer: Buffer;
  aspectRatio: VideoAspectRatio;
}): Promise<CinematicVideoRenderResult> {
  const { masterBuffer, aspectRatio } = params;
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
  const shimmerPngPath = path.join(tempDir, "rim_shimmer.png");
  const outputMp4Path = path.join(tempDir, "commercial_5s_1080p.mp4");

  try {
    // Prepare 2x supersampled center-cropped master PNG + warm rim-light overlay in parallel
    const [superFrameBuf, shimmerOverlayBuf] = await Promise.all([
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
      createWarmRimShimmerOverlayPng(outWidth, outHeight),
    ]);

    await Promise.all([
      fsp.writeFile(inputPngPath, superFrameBuf),
      fsp.writeFile(shimmerPngPath, shimmerOverlayBuf),
    ]);

    // Smooth ease-in-out cosine push-in from 1.00x to 1.08x over 150 frames (5s @ 30fps).
    // Note: in zoompan, `on` starts at 0 and runs through `d-1` (0..149).
    const zoomExpr = `1+0.08*(0.5-0.5*cos(PI*on/${TOTAL_FRAMES - 1}))`;
    const filterComplex = [
      // Stream 0: Smooth sub-pixel dolly-in from 2x supersampled master to exact 1080p
      `[0:v]zoompan=z='${zoomExpr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${TOTAL_FRAMES}:s=${outWidth}x${outHeight}:fps=${TARGET_FPS},format=rgba[dolly]`,
      // Stream 1: Warm champagne rim-light shimmer sweeping smoothly from left to right
      `[1:v]format=rgba[shimmer]`,
      // Composite shimmer sweep moving gently across the 5-second duration + subtle luxury contrast polish
      `[dolly][shimmer]overlay=x='-w*0.85+(W+w*0.7)*(t/${TARGET_DURATION_SECONDS})':y=0:shortest=1,format=yuv420p[vout]`,
    ].join(";");

    const args = [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      inputPngPath,
      "-loop",
      "1",
      "-t",
      String(TARGET_DURATION_SECONDS + 1),
      "-i",
      shimmerPngPath,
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
    };
  } finally {
    await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}
