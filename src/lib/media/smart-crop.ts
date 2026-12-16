import sharp from "sharp";
import type { DeliverableSpec } from "@/types/studio";

export interface RenderDeliverableInputs {
  cutoutBuffer?: Buffer;
  masterBuffer?: Buffer;
  videoBuffer?: Buffer;
}

export interface RenderedDeliverable {
  buffer: Buffer;
  mimeType: string;
}

/**
 * Processes a beverage cutout into a lossless 4K RGBA PNG with the long edge
 * scaled to exactly 3840px while preserving original aspect ratio and alpha.
 */
export async function processCutout4K(cutoutBuffer: Buffer): Promise<Buffer> {
  return sharp(cutoutBuffer)
    .rotate()
    .ensureAlpha()
    .resize({
      width: 3840,
      height: 3840,
      fit: "inside",
      withoutEnlargement: false,
      kernel: sharp.kernel.lanczos3,
    })
    .png({ compressionLevel: 6 })
    .toBuffer();
}

/**
 * Processes the locked master visual into an exact 3840x3840 4K PNG
 * using center-anchored Lanczos3 resampling.
 */
export async function processMaster4K(masterBuffer: Buffer): Promise<Buffer> {
  return sharp(masterBuffer)
    .rotate()
    .resize(3840, 3840, {
      fit: "cover",
      position: "center",
      kernel: sharp.kernel.lanczos3,
    })
    .png({ compressionLevel: 6 })
    .toBuffer();
}

/**
 * Performs lossless center-anchored Smart Crop & Resize from the 4K master
 * image using Lanczos3 resampling.
 */
export async function smartCropFromMaster(
  masterBuffer: Buffer,
  width: number,
  height: number,
): Promise<Buffer> {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0
  ) {
    throw new Error(`Invalid target crop dimensions: ${width}x${height}`);
  }

  return sharp(masterBuffer)
    .rotate()
    .resize(width, height, {
      fit: "cover",
      position: "center",
      kernel: sharp.kernel.lanczos3,
    })
    .png({ compressionLevel: 6 })
    .toBuffer();
}

/**
 * Renders any of the 12 deliverable specifications into its final binary buffer
 * and MIME type.
 */
export async function renderDeliverableBuffer(
  spec: DeliverableSpec,
  inputs: RenderDeliverableInputs,
): Promise<RenderedDeliverable> {
  switch (spec.kind) {
    case "cutout": {
      if (!inputs.cutoutBuffer || inputs.cutoutBuffer.byteLength === 0) {
        throw new Error(
          `Missing cutout image buffer required for "${spec.key}".`,
        );
      }
      const buffer = await processCutout4K(inputs.cutoutBuffer);
      return { buffer, mimeType: "image/png" };
    }

    case "master": {
      if (!inputs.masterBuffer || inputs.masterBuffer.byteLength === 0) {
        throw new Error(
          `Missing master image buffer required for "${spec.key}".`,
        );
      }
      const buffer = await processMaster4K(inputs.masterBuffer);
      return { buffer, mimeType: "image/png" };
    }

    case "crop": {
      if (!inputs.masterBuffer || inputs.masterBuffer.byteLength === 0) {
        throw new Error(
          `Missing master image buffer required for "${spec.key}".`,
        );
      }
      if (spec.width === null || spec.height === null) {
        throw new Error(
          `Crop deliverable "${spec.key}" is missing explicit width/height dimensions.`,
        );
      }
      const buffer = await smartCropFromMaster(
        inputs.masterBuffer,
        spec.width,
        spec.height,
      );
      return { buffer, mimeType: "image/png" };
    }

    case "video": {
      if (!inputs.videoBuffer || inputs.videoBuffer.byteLength === 0) {
        throw new Error(
          `Missing video buffer required for "${spec.key}".`,
        );
      }
      return { buffer: inputs.videoBuffer, mimeType: "video/mp4" };
    }
  }
}
