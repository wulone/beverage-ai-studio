import sharp from "sharp";
import type { VideoAspectRatio } from "@/types/studio";

export interface ProcessedImageResult {
  buffer: Buffer;
  width: number;
  height: number;
  mimeType: "image/png";
}

function clampByte(v: number): number {
  if (v <= 0) return 0;
  if (v >= 255) return 255;
  return Math.round(v);
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid];
}

function colorDist(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/**
 * Checks whether an RGBA image already carries genuine alpha transparency
 * (e.g., returned natively transparent by the model).
 */
function hasGenuineTransparency(
  data: Buffer,
  width: number,
  height: number
): boolean {
  let transparentTotal = 0;
  let borderTotal = 0;
  let borderTransparent = 0;
  const totalPixels = width * height;

  for (let y = 0; y < height; y++) {
    const isBorderY = y < 4 || y >= height - 4;
    for (let x = 0; x < width; x++) {
      const a = data[(y * width + x) * 4 + 3];
      if (a < 245) {
        transparentTotal++;
      }
      if (isBorderY || x < 4 || x >= width - 4) {
        borderTotal++;
        if (a < 128) {
          borderTransparent++;
        }
      }
    }
  }

  return (
    borderTotal > 0 &&
    borderTransparent / borderTotal >= 0.25 &&
    transparentTotal / totalPixels >= 0.05
  );
}

/**
 * Samples the 4 image corners to estimate the uniform chroma background color.
 */
function sampleCornerBackgroundColor(
  data: Buffer,
  width: number,
  height: number
): { r: number; g: number; b: number; isMagentaKey: boolean } {
  const patch = Math.max(2, Math.min(12, Math.floor(Math.min(width, height) * 0.03)));
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];

  const corners: Array<[number, number]> = [
    [0, 0],
    [Math.max(0, width - patch), 0],
    [0, Math.max(0, height - patch)],
    [Math.max(0, width - patch), Math.max(0, height - patch)],
  ];

  for (const [startX, startY] of corners) {
    for (let y = startY; y < Math.min(height, startY + patch); y++) {
      for (let x = startX; x < Math.min(width, startX + patch); x++) {
        const idx = (y * width + x) * 4;
        rs.push(data[idx]);
        gs.push(data[idx + 1]);
        bs.push(data[idx + 2]);
      }
    }
  }

  const r = median(rs);
  const g = median(gs);
  const b = median(bs);

  // Detect pure/near-pure magenta (#FF00FF) chroma background.
  const isMagentaKey = r >= 170 && b >= 170 && g <= 110 && r - g >= 90 && b - g >= 90;
  return { r, g, b, isMagentaKey };
}

/**
 * Connected-component edge flood-fill chroma keying with smoothstep anti-aliased
 * edge feathering and color-spill decontamination.
 *
 * - Preserves existing alpha if the model output is already genuinely transparent.
 * - Flood-fills strictly from image edges/corners so interior drink colors (even
 *   berry/dragonfruit/taro tones or white milk foam) are never accidentally punched out.
 * - Resizes output so the long edge is EXACTLY 3840px in lossless RGBA PNG.
 */
export async function removeChromaBackgroundTo4kPng(
  imageBuffer: Buffer
): Promise<ProcessedImageResult> {
  const { data: rawData, info } = await sharp(imageBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height } = info;
  let workingBuffer: Buffer;

  if (hasGenuineTransparency(rawData, width, height)) {
    workingBuffer = await sharp(rawData, {
      raw: { width, height, channels: 4 },
    })
      .png({ compressionLevel: 6, adaptiveFiltering: true })
      .toBuffer();
  } else {
    const out = Buffer.from(rawData);
    const bg = sampleCornerBackgroundColor(rawData, width, height);

    // Tuned thresholds: magenta chroma allows wider tolerance against compression
    // and anti-aliased edge bleeding; non-magenta uniform backdrops stay tighter.
    const hardThreshold = bg.isMagentaKey ? 86 : 44;
    const softThreshold = bg.isMagentaKey ? 168 : 88;

    /**
     * Detects darkened chroma-magenta cast shadows (e.g. an elliptical dark purple/
     * magenta shadow rendered on top of #FF00FF directly underneath a cup base).
     * Because Stage 1 flood-fills strictly from the outer image border, interior
     * drink colors (including berry/grape/taro inside the cup) are never reached.
     */
    const isMagentaCastShadow = (r: number, g: number, b: number): boolean => {
      if (!bg.isMagentaKey) return false;
      const maxRB = Math.max(r, b);
      const minRB = Math.min(r, b);
      if (maxRB < 48) return false;
      const rbDiff = Math.abs(r - b);
      const rbDiffLimit = Math.max(38, Math.round(maxRB * 0.24));
      if (rbDiff > rbDiffLimit) return false;
      // Pure/shadowed #FF00FF keeps green far below both red and blue channels.
      return minRB - g >= 28 && g <= minRB * 0.56;
    };

    const isSoftMagentaHalo = (r: number, g: number, b: number): boolean => {
      if (!bg.isMagentaKey) return false;
      const maxRB = Math.max(r, b);
      const minRB = Math.min(r, b);
      if (maxRB < 36) return false;
      const rbDiff = Math.abs(r - b);
      const rbDiffLimit = Math.max(48, Math.round(maxRB * 0.32));
      return rbDiff <= rbDiffLimit && minRB - g >= 18 && g <= minRB * 0.72;
    };

    const total = width * height;
    // 0 = unvisited foreground, 1 = definite background (flood-filled), 2 = feathered fringe
    const mask = new Uint8Array(total);
    const queue = new Int32Array(total);
    let qHead = 0;
    let qTail = 0;

    const trySeed = (x: number, y: number) => {
      const p = y * width + x;
      if (mask[p] !== 0) return;
      const idx = p * 4;
      const r = rawData[idx];
      const g = rawData[idx + 1];
      const b = rawData[idx + 2];
      const dist = colorDist(r, g, b, bg.r, bg.g, bg.b);
      if (dist <= hardThreshold || isMagentaCastShadow(r, g, b)) {
        mask[p] = 1;
        queue[qTail++] = p;
      }
    };

    // Seed from all four image edges (including corners).
    for (let x = 0; x < width; x++) {
      trySeed(x, 0);
      trySeed(x, height - 1);
    }
    for (let y = 1; y < height - 1; y++) {
      trySeed(0, y);
      trySeed(width - 1, y);
    }

    // Stage 1: 4-connected BFS flood-fill for definite background & connected magenta cast shadows.
    while (qHead < qTail) {
      const p = queue[qHead++];
      const x = p % width;
      const y = (p - x) / width;

      if (x > 0) trySeed(x - 1, y);
      if (x + 1 < width) trySeed(x + 1, y);
      if (y > 0) trySeed(x, y - 1);
      if (y + 1 < height) trySeed(x, y + 1);
    }

    // Clear definite background pixels to pure transparent black.
    for (let p = 0; p < total; p++) {
      if (mask[p] === 1) {
        const idx = p * 4;
        out[idx] = 0;
        out[idx + 1] = 0;
        out[idx + 2] = 0;
        out[idx + 3] = 0;
      }
    }

    // Stage 2: Multi-pass boundary feathering (up to 5px rim for magenta key,
    // 3px otherwise) to eliminate residual purple/magenta fringe around the cup
    // base and translucent plastic rim without eroding interior liquid.
    let frontier: number[] = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = y * width + x;
        if (mask[p] !== 0) continue;
        const touchesBg =
          (x > 0 && mask[p - 1] === 1) ||
          (x + 1 < width && mask[p + 1] === 1) ||
          (y > 0 && mask[p - width] === 1) ||
          (y + 1 < height && mask[p + width] === 1);
        if (touchesBg) {
          frontier.push(p);
        }
      }
    }

    const maxFeatherPasses = bg.isMagentaKey ? 5 : 3;

    for (let pass = 0; pass < maxFeatherPasses && frontier.length > 0; pass++) {
      const nextFrontier: number[] = [];
      for (const p of frontier) {
        if (mask[p] !== 0) continue;
        const idx = p * 4;
        const r = rawData[idx];
        const g = rawData[idx + 1];
        const b = rawData[idx + 2];
        const dist = colorDist(r, g, b, bg.r, bg.g, bg.b);
        const softHalo = isSoftMagentaHalo(r, g, b);

        if (dist < softThreshold || softHalo) {
          mask[p] = 2;
          let alphaNorm: number;
          if (dist < softThreshold) {
            const t = Math.max(
              0,
              Math.min(1, (dist - hardThreshold) / (softThreshold - hardThreshold))
            );
            // Smoothstep ramp for natural anti-aliased alpha falloff.
            alphaNorm = t * t * (3 - 2 * t);
          } else {
            // Soft purple/magenta shadow halo pixel near the cup edge/base:
            // attenuate alpha proportionally to magenta dominance.
            const minRB = Math.min(r, b);
            const greenRatio = minRB > 0 ? g / minRB : 1;
            const haloFade = Math.max(0, Math.min(1, (greenRatio - 0.5) / 0.25));
            alphaNorm = haloFade * haloFade * (3 - 2 * haloFade) * 0.72;
          }

          let alphaByte = clampByte(alphaNorm * 255);
          // Clamp ultra-faint residual fringe specks to pure 0 alpha.
          if (alphaByte < 14) {
            alphaByte = 0;
            alphaNorm = 0;
          }
          out[idx + 3] = alphaByte;

          // Color decontamination / spill unmixing for semi-transparent edge pixels.
          if (alphaByte === 0) {
            out[idx] = 0;
            out[idx + 1] = 0;
            out[idx + 2] = 0;
          } else if (dist < softThreshold && alphaNorm > 0.08 && alphaNorm < 0.98) {
            const invBg = 1 - alphaNorm;
            out[idx] = clampByte((r - invBg * bg.r) / alphaNorm);
            out[idx + 1] = clampByte((g - invBg * bg.g) / alphaNorm);
            out[idx + 2] = clampByte((b - invBg * bg.b) / alphaNorm);
          }

          // Suppress residual magenta/purple fringe on surviving edge pixels.
          if (bg.isMagentaKey && alphaByte > 0) {
            const ur = out[idx];
            const ug = out[idx + 1];
            const ub = out[idx + 2];
            const magentaExcess = Math.min(ur, ub) - ug;
            if (magentaExcess > 16) {
              const suppress = magentaExcess * (1 - alphaNorm * 0.45);
              out[idx] = clampByte(ur - suppress * 0.85);
              out[idx + 2] = clampByte(ub - suppress * 0.85);
              out[idx + 1] = clampByte(ug + suppress * 0.2);
            }
          }

          // Propagate to 4-connected unvisited neighbors for next feather ring.
          const x = p % width;
          const y = (p - x) / width;
          if (x > 0 && mask[p - 1] === 0) nextFrontier.push(p - 1);
          if (x + 1 < width && mask[p + 1] === 0) nextFrontier.push(p + 1);
          if (y > 0 && mask[p - width] === 0) nextFrontier.push(p - width);
          if (y + 1 < height && mask[p + width] === 0) nextFrontier.push(p + width);
        } else if (bg.isMagentaKey && pass <= 1) {
          // Neutralize subtle magenta/purple spill on the 1–2px opaque rim directly
          // adjacent to removed background without altering transparency.
          const magentaExcess = Math.min(r, b) - g;
          if (magentaExcess > 24 && Math.abs(r - b) <= 65) {
            const strength = pass === 0 ? 0.72 : 0.4;
            out[idx] = clampByte(r - magentaExcess * strength);
            out[idx + 2] = clampByte(b - magentaExcess * strength);
            out[idx + 1] = clampByte(g + magentaExcess * (strength * 0.18));
          }
        }
      }
      frontier = nextFrontier;
    }

    workingBuffer = await sharp(out, {
      raw: { width, height, channels: 4 },
    })
      .png({ compressionLevel: 6, adaptiveFiltering: true })
      .toBuffer();
  }

  // Resize so the long edge is EXACTLY 3840px (lossless PNG with alpha preserved).
  const resized = await sharp(workingBuffer)
    .resize({
      width: 3840,
      height: 3840,
      fit: "inside",
      withoutEnlargement: false,
      kernel: sharp.kernel.lanczos3,
    })
    .png({ compressionLevel: 6, adaptiveFiltering: true })
    .toBuffer({ resolveWithObject: true });

  return {
    buffer: resized.data,
    width: resized.info.width,
    height: resized.info.height,
    mimeType: "image/png",
  };
}

/**
 * Post-processes any generated master graphic into an exact 3840 x 3840 4K square PNG.
 */
export async function resizeTo4kSquareMasterPng(
  imageBuffer: Buffer
): Promise<ProcessedImageResult> {
  const resized = await sharp(imageBuffer)
    .resize({
      width: 3840,
      height: 3840,
      fit: "cover",
      position: "center",
      kernel: sharp.kernel.lanczos3,
    })
    .png({ compressionLevel: 6, adaptiveFiltering: true })
    .toBuffer({ resolveWithObject: true });

  return {
    buffer: resized.data,
    width: resized.info.width,
    height: resized.info.height,
    mimeType: "image/png",
  };
}

/**
 * Center-crops the 4K square master graphic into an exact Full HD first frame
 * for Veo video generation: 1920x1080 (16:9) or 1080x1920 (9:16).
 */
export async function cropMasterToVideoFirstFramePng(
  masterBuffer: Buffer,
  aspectRatio: VideoAspectRatio
): Promise<ProcessedImageResult> {
  const width = aspectRatio === "16:9" ? 1920 : 1080;
  const height = aspectRatio === "16:9" ? 1080 : 1920;

  const cropped = await sharp(masterBuffer)
    .resize({
      width,
      height,
      fit: "cover",
      position: "center",
      kernel: sharp.kernel.lanczos3,
    })
    .png({ compressionLevel: 6, adaptiveFiltering: true })
    .toBuffer({ resolveWithObject: true });

  return {
    buffer: cropped.data,
    width: cropped.info.width,
    height: cropped.info.height,
    mimeType: "image/png",
  };
}
