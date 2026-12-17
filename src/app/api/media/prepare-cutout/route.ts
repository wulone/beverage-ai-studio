import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import type { ApiErrorResponse } from "@/types/studio";

export const runtime = "nodejs";
export const maxDuration = 120;

export interface PrepareCutoutResponse {
  imageBase64: string;
  mimeType: "image/png";
  width: number;
  height: number;
}

/**
 * POST /api/media/prepare-cutout
 * Bypasses AI background removal completely for already-transparent beverage
 * cutouts: preserves the original RGBA alpha channel 100% untouched and
 * upscales/normalizes the image cleanly to 4K (3840px long edge) with Sharp.
 */
export async function POST(req: NextRequest): Promise<Response> {
  try {
    const formData = await req.formData();
    const imageEntry = formData.get("image");

    if (!(imageEntry instanceof File) || imageEntry.size === 0) {
      return NextResponse.json<ApiErrorResponse>(
        {
          error: 'Missing required "image" file in multipart/form-data.',
        },
        { status: 400 }
      );
    }

    const inputBuffer = Buffer.from(await imageEntry.arrayBuffer());

    const processed = await sharp(inputBuffer)
      .ensureAlpha()
      .resize({
        width: 3840,
        height: 3840,
        fit: "inside",
        withoutEnlargement: false,
        kernel: sharp.kernel.lanczos3,
      })
      .png({ compressionLevel: 6, adaptiveFiltering: true })
      .toBuffer({ resolveWithObject: true });

    const payload: PrepareCutoutResponse = {
      imageBase64: processed.data.toString("base64"),
      mimeType: "image/png",
      width: processed.info.width,
      height: processed.info.height,
    };

    return NextResponse.json<PrepareCutoutResponse>(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const details =
      err instanceof Error ? err.message : "Failed to prepare 4K cutout.";
    return NextResponse.json<ApiErrorResponse>(
      {
        error: "Failed to upscale transparent image to 4K.",
        details,
      },
      { status: 500 }
    );
  }
}
