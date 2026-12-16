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
    const hardThreshold = bg.isMagentaKey ? 78 : 42;
    const softThreshold = bg.isMagentaKey ? 148 : 82;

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
      const dist = colorDist(
        rawData[idx],
        rawData[idx + 1],
        rawData[idx + 2],
        bg.r,
        bg.g,
        bg.b
      );
      if (dist <= hardThreshold) {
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

    // Stage 1: 4-connected BFS flood-fill for definite background pixels.
    while (qHead < qTail) {
      const p = queue[qHead++];
      const x = p % width;
      const y = (p - x) / width;

      if (x > 0) trySeed(x - 1, y);
      if (x + 1 < width) trySeed(x + 1, y);
      if (y > 0) trySeed(x, y - 1);
      if (y + 1 < height) trySeed(x, y + 1);
    }

    // Clear definite background pixels to transparent black.
    for (let p = 0; p < total; p++) {
      if (mask[p] === 1) {
        const idx = p * 4;
        out[idx] = 0;
        out[idx + 1] = 0;
        out[idx + 2] = 0;
        out[idx + 3] = 0;
      }
    }

    // Stage 2: Multi-pass boundary feathering (up to 3px rim around background)
    // for crisp anti-aliased edges and translucent glass/ice transitions.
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

    for (let pass = 0; pass < 3 && frontier.length > 0; pass++) {
      const nextFrontier: number[] = [];
      for (const p of frontier) {
        if (mask[p] !== 0) continue;
        const idx = p * 4;
        const r = rawData[idx];
        const g = rawData[idx + 1];
        const b = rawData[idx + 2];
        const dist = colorDist(r, g, b, bg.r, bg.g, bg.b);

        if (dist < softThreshold) {
          mask[p] = 2;
          const t = Math.max(
            0,
            Math.min(1, (dist - hardThreshold) / (softThreshold - hardThreshold))
          );
          // Smoothstep ramp for natural anti-aliased alpha falloff.
          const alphaNorm = t * t * (3 - 2 * t);
          const alphaByte = clampByte(alphaNorm * 255);
          out[idx + 3] = alphaByte;

          // Color decontamination / spill unmixing for semi-transparent edge pixels.
          if (alphaNorm > 0.08 && alphaNorm < 0.98) {
            const invBg = 1 - alphaNorm;
            out[idx] = clampByte((r - invBg * bg.r) / alphaNorm);
            out[idx + 1] = clampByte((g - invBg * bg.g) / alphaNorm);
            out[idx + 2] = clampByte((b - invBg * bg.b) / alphaNorm);
          } else if (alphaByte === 0) {
            out[idx] = 0;
            out[idx + 1] = 0;
            out[idx + 2] = 0;
          }

          // Suppress residual magenta fringe on edge pixels if chroma was magenta.
          if (bg.isMagentaKey && alphaByte > 0) {
            const ur = out[idx];
            const ug = out[idx + 1];
            const ub = out[idx + 2];
            const magentaExcess = Math.min(ur, ub) - ug;
            if (magentaExcess > 24) {
              const suppress = magentaExcess * (1 - alphaNorm * 0.65);
              out[idx] = clampByte(ur - suppress * 0.75);
              out[idx + 2] = clampByte(ub - suppress * 0.75);
              out[idx + 1] = clampByte(ug + suppress * 0.25);
            }
          }

          // Propagate to 4-connected unvisited neighbors for next feather ring.
          const x = p % width;
          const y = (p - x) / width;
          if (x > 0 && mask[p - 1] === 0) nextFrontier.push(p - 1);
          if (x + 1 < width && mask[p + 1] === 0) nextFrontier.push(p + 1);
          if (y > 0 && mask[p - width] === 0) nextFrontier.push(p - width);
          if (y + 1 < height && mask[p + width] === 0) nextFrontier.push(p + width);
        } else if (bg.isMagentaKey && pass === 0) {
          // Light 1px spill neutralization on opaque edge pixels directly touching magenta.
          const magentaExcess = Math.min(r, b) - g;
          if (magentaExcess > 35 && r > 140 && b > 140) {
            out[idx] = clampByte(r - magentaExcess * 0.45);
            out[idx + 2] = clampByte(b - magentaExcess * 0.45);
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
