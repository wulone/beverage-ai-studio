import { NextRequest, NextResponse } from "next/server";
import type { ApiErrorResponse } from "@/types/studio";
import type {
  BrandAssetsListResponse,
  BrandLogoAssetInfo,
} from "@/types/announcement";
import {
  isValidBrandLogoSlot,
  listBrandLogos,
  saveBrandLogo,
} from "@/lib/brand/logo-vault";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * GET /api/brand-assets
 * Returns all persisted official GOTCHA transparent PNG logos stored on the
 * VPS under `data/brand-logos/`.
 */
export async function GET(): Promise<Response> {
  try {
    const logos = await listBrandLogos();
    return NextResponse.json<BrandAssetsListResponse>(
      { logos },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to list brand logo assets.";
    return NextResponse.json<ApiErrorResponse>(
      { error: "Failed to load brand logos.", details: message },
      { status: 500 }
    );
  }
}

/**
 * POST /api/brand-assets
 * Uploads and persists an official transparent PNG GOTCHA logo into
 * `data/brand-logos/[slot].png` without distorting colors, alpha, or geometry.
 */
export async function POST(req: NextRequest): Promise<Response> {
  try {
    const formData = await req.formData();
    const slotRaw = String(formData.get("slot") ?? "").trim();
    const fileEntry = formData.get("file");

    if (!isValidBrandLogoSlot(slotRaw)) {
      return NextResponse.json<ApiErrorResponse>(
        {
          error:
            'Invalid logo slot. Expected "primary-vertical", "primary-horizontal", "white-vertical", or "white-horizontal".',
        },
        { status: 400 }
      );
    }

    if (!(fileEntry instanceof File) || fileEntry.size === 0) {
      return NextResponse.json<ApiErrorResponse>(
        { error: 'Missing required "file" PNG upload.' },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await fileEntry.arrayBuffer());
    const saved = await saveBrandLogo({
      slot: slotRaw,
      buffer,
      originalName: fileEntry.name || `${slotRaw}.png`,
    });

    const logos = await listBrandLogos();

    return NextResponse.json<{
      saved: BrandLogoAssetInfo;
      logos: BrandAssetsListResponse["logos"];
    }>(
      { saved, logos },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save brand logo PNG.";
    return NextResponse.json<ApiErrorResponse>(
      { error: "Brand logo upload failed.", details: message },
      { status: 500 }
    );
  }
}
