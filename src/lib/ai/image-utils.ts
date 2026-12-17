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
 * Samples the 4 image corners to estimate the uniform backdrop color
 * (pure white #FFFFFF, legacy magenta #FF00FF, or another solid backdrop).
 */
function sampleCornerBackgroundColor(
  data: Buffer,
  width: number,
  height: number
): {
  r: number;
  g: number;
  b: number;
  isWhiteKey: boolean;
  isMagentaKey: boolean;
} {
  const patch = Math.max(
    2,
    Math.min(12, Math.floor(Math.min(width, height) * 0.03))
  );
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

  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const isWhiteKey = minC >= 232 && maxC - minC <= 18;
  const isMagentaKey =
    r >= 170 && b >= 170 && g <= 110 && r - g >= 90 && b - g >= 90;

  return { r, g, b, isWhiteKey, isMagentaKey };
}

/**
 * Detects stray purple/magenta chroma halo or shadow-disc pixels
 * (high Red + high Blue, significantly lower Green).
 */
function isStrayPurpleMagentaPixel(r: number, g: number, b: number): boolean {
  const maxRB = Math.max(r, b);
  const minRB = Math.min(r, b);
  if (maxRB < 45) return false;
  const rbDiff = Math.abs(r - b);
  const rbDiffLimit = Math.max(46, Math.round(maxRB * 0.34));
  if (rbDiff > rbDiffLimit) return false;
  return minRB - g >= 24 && g <= minRB * 0.68;
}

/**
 * Explicitly detects and strips any stray purple/magenta chroma halo or shadow
 * disc pixels around and beneath the bottom 15% of the cup base without touching
 * opaque interior drink colors higher up or sealed inside the cup.
 */
function stripBottomPurpleMagentaHalo(
  rgba: Buffer,
  width: number,
  height: number
): void {
  let minY = height;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] > 20) {
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxY <= minY) return;

  const cupHeight = maxY - minY + 1;
  const bottomZoneStartY = Math.max(0, maxY - Math.ceil(cupHeight * 0.15));
  const total = width * height;

  // Seed a border-connected flood-fill inside the bottom 15% zone starting from
  // any pixel touching transparency (alpha <= 20) or image edge so external
  // purple/magenta discs and rim halos beneath the cup base are 100% removed.
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let qHead = 0;
  let qTail = 0;

  const isTransparent = (x: number, y: number): boolean => {
    if (x < 0 || x >= width || y < 0 || y >= height) return true;
    return rgba[(y * width + x) * 4 + 3] <= 20;
  };

  for (let y = bottomZoneStartY; y <= maxY; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const idx = p * 4;
      const a = rgba[idx + 3];
      if (a <= 20) continue;

      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];

      if (!isStrayPurpleMagentaPixel(r, g, b)) continue;

      const touchesTransparent =
        a < 245 ||
        isTransparent(x - 1, y) ||
        isTransparent(x + 1, y) ||
        isTransparent(x, y - 1) ||
        isTransparent(x, y + 1);

      if (touchesTransparent) {
        visited[p] = 1;
        queue[qTail++] = p;
      }
    }
  }

  while (qHead < qTail) {
    const p = queue[qHead++];
    const idx = p * 4;
    rgba[idx] = 0;
    rgba[idx + 1] = 0;
    rgba[idx + 2] = 0;
    rgba[idx + 3] = 0;

    const x = p % width;
    const y = (p - x) / width;

    const neighbors: Array<[number, number]> = [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1],
    ];

    for (const [nx, ny] of neighbors) {
      if (nx < 0 || nx >= width || ny < bottomZoneStartY || ny > maxY) {
        continue;
      }
      const np = ny * width + nx;
      if (visited[np]) continue;
      const nIdx = np * 4;
      const na = rgba[nIdx + 3];
      if (na <= 20) continue;
      if (isStrayPurpleMagentaPixel(rgba[nIdx], rgba[nIdx + 1], rgba[nIdx + 2])) {
        visited[np] = 1;
        queue[qTail++] = np;
      }
    }
  }

  // Soft decontamination pass for any 2px surviving rim touching the stripped
  // bottom-15% area so no subtle pink/violet edge tint remains.
  for (let y = bottomZoneStartY; y <= maxY; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const a = rgba[idx + 3];
      if (a === 0) continue;

      const nearTransparent =
        a < 240 ||
        isTransparent(x - 1, y) ||
        isTransparent(x + 1, y) ||
        isTransparent(x, y - 1) ||
        isTransparent(x, y + 1) ||
        isTransparent(x - 2, y) ||
        isTransparent(x + 2, y) ||
        isTransparent(x, y + 2);

      if (!nearTransparent) continue;

      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const magentaExcess = Math.min(r, b) - g;
      if (magentaExcess > 14 && Math.abs(r - b) <= 65) {
        rgba[idx] = clampByte(r - magentaExcess * 0.85);
        rgba[idx + 2] = clampByte(b - magentaExcess * 0.85);
        rgba[idx + 1] = clampByte(g + magentaExcess * 0.15);
        if (a < 90 && magentaExcess > 24) {
          rgba[idx + 3] = 0;
          rgba[idx] = 0;
          rgba[idx + 1] = 0;
          rgba[idx + 2] = 0;
        }
      }
    }
  }
}

/**
 * Applies a subtle 1-pixel alpha edge trim followed by a 1-pixel boundary
 * Gaussian anti-alias pass so no dark fringe, coaster rim, or cast shadow
 * residue survives around or underneath the cup base while interior pixels
 * remain 100% opaque and razor-sharp.
 */
function applySubtleEdgeTrimAndAntiAlias(
  rgba: Buffer,
  width: number,
  height: number
): void {
  const total = width * height;
  if (total === 0) return;

  const origAlpha = new Uint8Array(total);
  for (let p = 0; p < total; p++) {
    origAlpha[p] = rgba[p * 4 + 3];
  }

  // Pass 1: 1-pixel alpha edge trim (erode outermost 1px touching alpha === 0).
  const trimmedAlpha = new Uint8Array(origAlpha);
  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const p = rowOffset + x;
      const a = origAlpha[p];
      if (a === 0) continue;

      const aLeft = x > 0 ? origAlpha[p - 1] : 0;
      const aRight = x + 1 < width ? origAlpha[p + 1] : 0;
      const aTop = y > 0 ? origAlpha[p - width] : 0;
      const aBottom = y + 1 < height ? origAlpha[p + width] : 0;
      const min4 = Math.min(aLeft, aRight, aTop, aBottom);

      if (min4 === 0) {
        // Trim outermost 1-pixel fringe touching transparency
        trimmedAlpha[p] = 0;
      } else if (a < 245 && min4 < 64) {
        trimmedAlpha[p] = Math.min(a, Math.round(min4 * 0.5));
      }
    }
  }

  // Pass 2: Subtle 1-pixel anti-alias on the newly exposed boundary so the
  // trimmed silhouette scales smoothly to 4K with zero stair-stepping or dark halo.
  const finalAlpha = new Uint8Array(trimmedAlpha);
  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const p = rowOffset + x;
      const a = trimmedAlpha[p];
      if (a === 0) continue;

      const touchesZero =
        (x > 0 ? trimmedAlpha[p - 1] : 0) === 0 ||
        (x + 1 < width ? trimmedAlpha[p + 1] : 0) === 0 ||
        (y > 0 ? trimmedAlpha[p - width] : 0) === 0 ||
        (y + 1 < height ? trimmedAlpha[p + width] : 0) === 0;

      if (!touchesZero) continue;

      // 3x3 Gaussian-weighted alpha smoothing (center 4, cardinal 2, diagonal 1)
      let weightedSum = 0;
      let weightTotal = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const w = dx === 0 && dy === 0 ? 4 : dx === 0 || dy === 0 ? 2 : 1;
          const sampleA =
            nx >= 0 && nx < width && ny >= 0 && ny < height
              ? trimmedAlpha[ny * width + nx]
              : 0;
          weightedSum += sampleA * w;
          weightTotal += w;
        }
      }
      const smoothed = Math.round(weightedSum / weightTotal);
      finalAlpha[p] = smoothed < 12 ? 0 : Math.min(a, smoothed);
    }
  }

  // Commit final alpha and zero RGB on transparent pixels to prevent Lanczos3 ringing.
  for (let p = 0; p < total; p++) {
    const idx = p * 4;
    const a = finalAlpha[p];
    rgba[idx + 3] = a;
    if (a === 0) {
      rgba[idx] = 0;
      rgba[idx + 1] = 0;
      rgba[idx + 2] = 0;
    }
  }
}

/**
 * Background removal post-processor producing an exact 3840px long-edge
 * lossless RGBA PNG:
 * - Preserves genuine existing alpha transparency when returned natively.
 * - Converts pure/near-white (#FFFFFF) backgrounds (and connected light neutral
 *   shadow residue) to alpha = 0 with smooth anti-aliased edge decontamination.
 * - Still supports legacy magenta chroma backdrops cleanly.
 * - Explicitly detects and strips any stray purple/magenta chroma halo or shadow
 *   disc pixels around and beneath the bottom 15% of the cup base.
 */
export async function removeChromaBackgroundTo4kPng(
  imageBuffer: Buffer
): Promise<ProcessedImageResult> {
  const { data: rawData, info } = await sharp(imageBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height } = info;
  const out = Buffer.from(rawData);

  if (!hasGenuineTransparency(rawData, width, height)) {
    const bg = sampleCornerBackgroundColor(rawData, width, height);

    const hardThreshold = bg.isWhiteKey ? 28 : bg.isMagentaKey ? 86 : 44;
    const softThreshold = bg.isWhiteKey ? 68 : bg.isMagentaKey ? 168 : 88;

    const isNearWhiteBackdrop = (r: number, g: number, b: number): boolean => {
      if (!bg.isWhiteKey) return false;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      // Pure/near-white backdrop or very light neutral white-studio falloff
      return minC >= 232 && maxC - minC <= 18;
    };

    const isConnectedLightShadowOnWhite = (
      r: number,
      g: number,
      b: number
    ): boolean => {
      if (!bg.isWhiteKey) return false;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      // Faint neutral gray/cool-gray cast shadow directly connected to white edge
      return minC >= 205 && maxC <= 246 && maxC - minC <= 12;
    };

    const isMagentaCastShadow = (r: number, g: number, b: number): boolean => {
      if (!bg.isMagentaKey) return false;
      const maxRB = Math.max(r, b);
      const minRB = Math.min(r, b);
      if (maxRB < 48) return false;
      const rbDiff = Math.abs(r - b);
      const rbDiffLimit = Math.max(38, Math.round(maxRB * 0.24));
      if (rbDiff > rbDiffLimit) return false;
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

      const isBg =
        dist <= hardThreshold ||
        isNearWhiteBackdrop(r, g, b) ||
        isMagentaCastShadow(r, g, b) ||
        // Also strip stray purple/magenta discs even if corners are pure white
        (bg.isWhiteKey && y >= Math.floor(height * 0.55) && isStrayPurpleMagentaPixel(r, g, b)) ||
        // Strip faint neutral gray cast shadows connected to white bottom backdrop
        (bg.isWhiteKey && y >= Math.floor(height * 0.65) && isConnectedLightShadowOnWhite(r, g, b));

      if (isBg) {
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

    // Stage 2: Multi-pass boundary feathering & color unmixing for smooth edges.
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

    const maxFeatherPasses = bg.isMagentaKey ? 5 : bg.isWhiteKey ? 4 : 3;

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
            alphaNorm = t * t * (3 - 2 * t);
          } else {
            const minRB = Math.min(r, b);
            const greenRatio = minRB > 0 ? g / minRB : 1;
            const haloFade = Math.max(0, Math.min(1, (greenRatio - 0.5) / 0.25));
            alphaNorm = haloFade * haloFade * (3 - 2 * haloFade) * 0.72;
          }

          let alphaByte = clampByte(alphaNorm * 255);
          if (alphaByte < 14) {
            alphaByte = 0;
            alphaNorm = 0;
          }
          out[idx + 3] = alphaByte;

          // Unmix matte background color (pure white or magenta) from edge pixels.
          if (alphaByte === 0) {
            out[idx] = 0;
            out[idx + 1] = 0;
            out[idx + 2] = 0;
          } else if (
            dist < softThreshold &&
            alphaNorm > 0.12 &&
            alphaNorm < 0.98
          ) {
            const invBg = 1 - alphaNorm;
            out[idx] = clampByte((r - invBg * bg.r) / alphaNorm);
            out[idx + 1] = clampByte((g - invBg * bg.g) / alphaNorm);
            out[idx + 2] = clampByte((b - invBg * bg.b) / alphaNorm);
          }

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

          const x = p % width;
          const y = (p - x) / width;
          if (x > 0 && mask[p - 1] === 0) nextFrontier.push(p - 1);
          if (x + 1 < width && mask[p + 1] === 0) nextFrontier.push(p + 1);
          if (y > 0 && mask[p - width] === 0) nextFrontier.push(p - width);
          if (y + 1 < height && mask[p + width] === 0)
            nextFrontier.push(p + width);
        } else if (bg.isMagentaKey && pass <= 1) {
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
  }

  // Stage 3: Always run bottom-15% purple/magenta halo & shadow disc stripper
  // so zero purple/magenta oval shadow can ever survive beneath the cup base.
  stripBottomPurpleMagentaHalo(out, width, height);

  // Stage 4: Subtle 1-pixel alpha edge trim & smooth anti-alias pass so no
  // dark fringe, coaster rim, or cast shadow residue survives along the cup
  // boundary (especially under the bottom plastic rim).
  applySubtleEdgeTrimAndAntiAlias(out, width, height);

  const workingBuffer = await sharp(out, {
    raw: { width, height, channels: 4 },
  })
    .png({ compressionLevel: 6, adaptiveFiltering: true })
    .toBuffer();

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
