import { NextRequest, NextResponse } from "next/server";
import type { ApiErrorResponse } from "@/types/studio";
import type {
  AnnouncementDisplayLanguage,
  AnnouncementSurfaceTone,
  BrandLogoLayout,
  BrandLogoPosition,
  BrandLogoVariant,
  CompositeAnnouncementResponse,
} from "@/types/announcement";
import { resolveBestBrandLogo } from "@/lib/brand/logo-vault";
import { compositeAnnouncementMaster4k } from "@/lib/media/announcement-composite";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * POST /api/announcement/composite
 * Losslessly composites the user's exact uploaded transparent GOTCHA PNG logo
 * (from the VPS Brand Logo Vault `data/brand-logos/`) and crisp CJK/English
 * announcement typography onto the selected 4K background plate via Sharp.
 */
export async function POST(req: NextRequest): Promise<Response> {
  try {
    const formData = await req.formData();
    const bgEntry = formData.get("backgroundImage");

    if (!(bgEntry instanceof File) || bgEntry.size === 0) {
      return NextResponse.json<ApiErrorResponse>(
        { error: 'Missing required "backgroundImage" 4K plate.' },
        { status: 400 }
      );
    }

    const backgroundBuffer = Buffer.from(await bgEntry.arrayBuffer());

    const logoVariant: BrandLogoVariant =
      String(formData.get("logoVariant") ?? "primary") === "white"
        ? "white"
        : "primary";
    const logoLayout: BrandLogoLayout =
      String(formData.get("logoLayout") ?? "vertical") === "horizontal"
        ? "horizontal"
        : "vertical";
    const logoPosition: BrandLogoPosition =
      String(formData.get("logoPosition") ?? "top-center") === "bottom-center"
        ? "bottom-center"
        : "top-center";
    const surfaceTone: AnnouncementSurfaceTone =
      String(formData.get("surfaceTone") ?? "light") === "teal-dark"
        ? "teal-dark"
        : "light";

    const rawTextColorMode = String(formData.get("textColorMode") ?? "auto");
    const textColorMode: "auto" | "charcoal" | "white" =
      rawTextColorMode === "charcoal" || rawTextColorMode === "white"
        ? rawTextColorMode
        : "auto";

    const rawLang = String(formData.get("displayLanguage") ?? "bilingual");
    const displayLanguage: AnnouncementDisplayLanguage =
      rawLang === "zh-TW" || rawLang === "en" ? rawLang : "bilingual";

    const showTextPanel =
      String(formData.get("showTextPanel") ?? "true") !== "false";

    // Optional inline logo override, otherwise resolve exact PNG from VPS Brand Logo Vault
    const inlineLogoEntry = formData.get("logoFile");
    let logoBuffer: Buffer | null = null;
    let usedLogoSlot = null;

    if (inlineLogoEntry instanceof File && inlineLogoEntry.size > 0) {
      logoBuffer = Buffer.from(await inlineLogoEntry.arrayBuffer());
    } else {
      const resolved = await resolveBestBrandLogo(logoVariant, logoLayout);
      if (resolved) {
        logoBuffer = resolved.buffer;
        usedLogoSlot = resolved.slot;
      }
    }

    const composited = await compositeAnnouncementMaster4k({
      backgroundBuffer,
      logoBuffer,
      logoLayout,
      logoPosition,
      surfaceTone,
      textColorMode,
      displayLanguage,
      showTextPanel,
      kickerText: String(formData.get("kickerText") ?? "").trim() || undefined,
      titleZhTW: String(formData.get("titleZhTW") ?? "").trim() || undefined,
      titleEn: String(formData.get("titleEn") ?? "").trim() || undefined,
      subtitleZhTW:
        String(formData.get("subtitleZhTW") ?? "").trim() || undefined,
      subtitleEn: String(formData.get("subtitleEn") ?? "").trim() || undefined,
      bodyZhTW: String(formData.get("bodyZhTW") ?? "").trim() || undefined,
      bodyEn: String(formData.get("bodyEn") ?? "").trim() || undefined,
      footerZhTW: String(formData.get("footerZhTW") ?? "").trim() || undefined,
      footerEn: String(formData.get("footerEn") ?? "").trim() || undefined,
    });

    const payload: CompositeAnnouncementResponse = {
      imageBase64: composited.buffer.toString("base64"),
      mimeType: composited.mimeType,
      width: composited.width,
      height: composited.height,
      usedLogoSlot,
    };

    return NextResponse.json<CompositeAnnouncementResponse>(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const details =
      err instanceof Error ? err.message : "Failed to composite 4K graphic.";
    return NextResponse.json<ApiErrorResponse>(
      { error: "Sharp announcement compositing failed.", details },
      { status: 500 }
    );
  }
}
