import { NextRequest, NextResponse } from "next/server";
import sharp, { type OverlayOptions } from "sharp";
import type { ApiErrorResponse, BrandLogoCorner } from "@/types/studio";
import type {
  BrandLogoLayout,
  BrandLogoSlot,
  BrandLogoVariant,
} from "@/types/announcement";
import { resolveBestBrandLogo } from "@/lib/brand/logo-vault";

export const runtime = "nodejs";
export const maxDuration = 60;

export interface StampBrandLogoResponse {
  imageBase64: string;
  mimeType: "image/png";
  width: number;
  height: number;
  usedLogoSlot: BrandLogoSlot;
  corner: BrandLogoCorner;
}

const VALID_CORNERS: readonly BrandLogoCorner[] = [
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
];

/**
 * POST /api/media/stamp-brand-logo
 * Losslessly stamps the user's saved transparent GOTCHA PNG logo from the VPS
 * Brand Logo Vault (`data/brand-logos/`) onto a corner inside the central
 * multi-crop safe zone of a 4K product promo graphic (strict aspect-ratio lock,
 * zero distortion, soft-feathered contrast glow for crisp legibility).
 */
export async function POST(req: NextRequest): Promise<Response> {
  try {
    const formData = await req.formData();
    const imageEntry = formData.get("image");
    if (!(imageEntry instanceof File) || imageEntry.size === 0) {
      return NextResponse.json<ApiErrorResponse>(
        { error: 'Missing required "image" file.' },
        { status: 400 }
      );
    }

    const logoVariant: BrandLogoVariant =
      String(formData.get("logoVariant") ?? "primary") === "white"
        ? "white"
        : "primary";
    const logoLayout: BrandLogoLayout =
      String(formData.get("logoLayout") ?? "vertical") === "horizontal"
        ? "horizontal"
        : "vertical";
    const rawCorner = String(formData.get("corner") ?? "top-right").trim();
    const corner: BrandLogoCorner = VALID_CORNERS.includes(
      rawCorner as BrandLogoCorner
    )
      ? (rawCorner as BrandLogoCorner)
      : "top-right";

    const resolvedLogo = await resolveBestBrandLogo(logoVariant, logoLayout);
    if (!resolvedLogo) {
      return NextResponse.json<ApiErrorResponse>(
        {
          error:
            "No GOTCHA transparent PNG logo found in VPS Brand Logo Vault. Please upload your official GOTCHA PNG logo in Business Announcement Mode → Step 1 (Brand Logo Vault) first.",
        },
        { status: 404 }
      );
    }

    const baseBuffer = Buffer.from(await imageEntry.arrayBuffer());
    const baseMeta = await sharp(baseBuffer).metadata();
    const canvasW = baseMeta.width ?? 3840;
    const canvasH = baseMeta.height ?? 3840;

    // Scale GOTCHA logo with strict aspect ratio lock so it stays tasteful
    // and clearly legible across all 11 platform crops (16:9, 9:16, 4:5, POS).
    const maxW =
      logoLayout === "horizontal"
        ? Math.round(canvasW * 0.16)
        : Math.round(canvasW * 0.115);
    const maxH =
      logoLayout === "horizontal"
        ? Math.round(canvasH * 0.085)
        : Math.round(canvasH * 0.115);

    const resizedLogo = await sharp(resolvedLogo.buffer)
      .ensureAlpha()
      .resize({
        width: maxW,
        height: maxH,
        fit: "inside",
        withoutEnlargement: false,
        kernel: sharp.kernel.lanczos3,
      })
      .png({ compressionLevel: 6 })
      .toBuffer({ resolveWithObject: true });

    const logoW = resizedLogo.info.width;
    const logoH = resizedLogo.info.height;

    // Position inside the central 60% multi-crop Safe Zone (~21.5% inset)
    // so neither 16:9 horizontal nor 9:16 vertical center-crops clip the logo.
    const insetX = Math.round(canvasW * 0.215);
    const insetY = Math.round(canvasH * 0.215);

    const left =
      corner === "top-left" || corner === "bottom-left"
        ? insetX
        : Math.max(0, canvasW - insetX - logoW);
    const top =
      corner === "top-left" || corner === "top-right"
        ? insetY
        : Math.max(0, canvasH - insetY - logoH);

    // Subtle soft-feathered contrast glow behind the stamped logo
    const isWhite = resolvedLogo.slot.startsWith("white-");
    const glowRgb = isWhite ? "15, 35, 30" : "255, 255, 255";
    const peakAlpha = isWhite ? 0.5 : 0.62;
    const midAlpha = isWhite ? 0.3 : 0.38;

    const cx = Math.round(left + logoW / 2);
    const cy = Math.round(top + logoH / 2);
    const rx = Math.round(logoW * 0.85);
    const ry = Math.round(logoH * 0.85);

    const glowSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasW}" height="${canvasH}" viewBox="0 0 ${canvasW} ${canvasH}">
      <defs>
        <radialGradient id="stampGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="rgba(${glowRgb}, ${peakAlpha})"/>
          <stop offset="48%" stop-color="rgba(${glowRgb}, ${midAlpha})"/>
          <stop offset="100%" stop-color="rgba(${glowRgb}, 0)"/>
        </radialGradient>
        <filter id="stampBlur" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="18"/>
        </filter>
      </defs>
      <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#stampGlow)" filter="url(#stampBlur)"/>
    </svg>`;

    const glowLayer = await sharp(Buffer.from(glowSvg))
      .ensureAlpha()
      .png({ compressionLevel: 4 })
      .toBuffer();

    const overlays: OverlayOptions[] = [
      { input: glowLayer, left: 0, top: 0 },
      { input: resizedLogo.data, left, top },
    ];

    const stamped = await sharp(baseBuffer)
      .ensureAlpha()
      .composite(overlays)
      .png({ compressionLevel: 6, adaptiveFiltering: true })
      .toBuffer({ resolveWithObject: true });

    const payload: StampBrandLogoResponse = {
      imageBase64: stamped.data.toString("base64"),
      mimeType: "image/png",
      width: stamped.info.width,
      height: stamped.info.height,
      usedLogoSlot: resolvedLogo.slot,
      corner,
    };

    return NextResponse.json<StampBrandLogoResponse>(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const details =
      err instanceof Error ? err.message : "Failed to stamp GOTCHA brand logo.";
    return NextResponse.json<ApiErrorResponse>(
      { error: "Brand logo corner stamping failed.", details },
      { status: 500 }
    );
  }
}
