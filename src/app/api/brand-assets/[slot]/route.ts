import { NextRequest, NextResponse } from "next/server";
import type { ApiErrorResponse } from "@/types/studio";
import {
  deleteBrandLogo,
  isValidBrandLogoSlot,
  listBrandLogos,
  readBrandLogoBuffer,
} from "@/lib/brand/logo-vault";

export const runtime = "nodejs";
export const maxDuration = 60;

interface RouteContext {
  params: Promise<{ slot: string }>;
}

/**
 * GET /api/brand-assets/[slot]
 * Streams the exact lossless transparent PNG logo stored in `data/brand-logos/`.
 */
export async function GET(
  _req: NextRequest,
  context: RouteContext
): Promise<Response> {
  const { slot } = await context.params;
  if (!isValidBrandLogoSlot(slot)) {
    return NextResponse.json<ApiErrorResponse>(
      { error: `Invalid brand logo slot "${slot}".` },
      { status: 400 }
    );
  }

  const buffer = await readBrandLogoBuffer(slot);
  if (!buffer) {
    return NextResponse.json<ApiErrorResponse>(
      { error: `No brand logo uploaded for slot "${slot}".` },
      { status: 404 }
    );
  }

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(buffer.byteLength),
      "Cache-Control": "no-store",
    },
  });
}

/**
 * DELETE /api/brand-assets/[slot]
 * Removes an uploaded GOTCHA brand logo PNG from `data/brand-logos/`.
 */
export async function DELETE(
  _req: NextRequest,
  context: RouteContext
): Promise<Response> {
  const { slot } = await context.params;
  if (!isValidBrandLogoSlot(slot)) {
    return NextResponse.json<ApiErrorResponse>(
      { error: `Invalid brand logo slot "${slot}".` },
      { status: 400 }
    );
  }

  await deleteBrandLogo(slot);
  const logos = await listBrandLogos();
  return NextResponse.json(
    { deleted: slot, logos },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
