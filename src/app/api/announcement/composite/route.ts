import { NextRequest, NextResponse } from "next/server";
import type { ApiErrorResponse } from "@/types/studio";
import type {
  AnnouncementDisplayLanguage,
  AnnouncementIllustrationTheme,
  AnnouncementRibbonAccent,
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

const VALID_THEMES: readonly AnnouncementIllustrationTheme[] = [
  "classic-boba",
  "orlando-vintage",
  "hand-drawn-doodle",
  "new-year",
  "christmas-winter",
  "thanksgiving-harvest",
  "halloween-spooky",
  "lunar-custom",
];

/**
 * POST /api/announcement/composite
 * Losslessly composites the user's exact uploaded transparent GOTCHA PNG logo
 * (from the VPS Brand Logo Vault `data/brand-logos/`) and bold festive poster
 * typography + decorative ribbon banner onto the 4K illustrated background plate.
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

    const rawTheme = String(formData.get("illustrationTheme") ?? "classic-boba");
    const illustrationTheme: AnnouncementIllustrationTheme =
      VALID_THEMES.includes(rawTheme as AnnouncementIllustrationTheme)
        ? (rawTheme as AnnouncementIllustrationTheme)
        : "classic-boba";

    const rawRibbonAccent = String(
      formData.get("ribbonAccent") ?? "auto-festive"
    );
    const ribbonAccent: AnnouncementRibbonAccent =
      rawRibbonAccent === "gotcha-teal" || rawRibbonAccent === "warm-crimson"
        ? rawRibbonAccent
        : "auto-festive";

    const rawTextColorMode = String(formData.get("textColorMode") ?? "auto");
    const textColorMode: "auto" | "charcoal" | "white" =
      rawTextColorMode === "charcoal" || rawTextColorMode === "white"
        ? rawTextColorMode
        : "auto";

    const rawLang = String(formData.get("displayLanguage") ?? "en").trim();
    const displayLanguage: AnnouncementDisplayLanguage =
      rawLang === "en" ||
      rawLang === "es" ||
      rawLang === "en-es" ||
      rawLang === "en-zh" ||
      rawLang === "zh-TW" ||
      rawLang === "bilingual"
        ? rawLang
        : "en";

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

    const effectiveLogoVariant: BrandLogoVariant = usedLogoSlot
      ? usedLogoSlot.startsWith("white-")
        ? "white"
        : "primary"
      : logoVariant;

    const composited = await compositeAnnouncementMaster4k({
      backgroundBuffer,
      logoBuffer,
      logoVariant: effectiveLogoVariant,
      logoLayout,
      logoPosition,
      illustrationTheme,
      ribbonAccent,
      surfaceTone,
      textColorMode,
      displayLanguage,
      showTextPanel,
      kickerText: String(formData.get("kickerText") ?? "").trim() || undefined,
      festiveHeadlineZhTW:
        String(formData.get("festiveHeadlineZhTW") ?? "").trim() || undefined,
      festiveHeadlineEn:
        String(formData.get("festiveHeadlineEn") ?? "").trim() || undefined,
      festiveHeadlineEs:
        String(formData.get("festiveHeadlineEs") ?? "").trim() || undefined,
      ribbonNoticeZhTW:
        String(formData.get("ribbonNoticeZhTW") ?? "").trim() || undefined,
      ribbonNoticeEn:
        String(formData.get("ribbonNoticeEn") ?? "").trim() || undefined,
      ribbonNoticeEs:
        String(formData.get("ribbonNoticeEs") ?? "").trim() || undefined,
      titleZhTW: String(formData.get("titleZhTW") ?? "").trim() || undefined,
      titleEn: String(formData.get("titleEn") ?? "").trim() || undefined,
      titleEs: String(formData.get("titleEs") ?? "").trim() || undefined,
      subtitleZhTW:
        String(formData.get("subtitleZhTW") ?? "").trim() || undefined,
      subtitleEn: String(formData.get("subtitleEn") ?? "").trim() || undefined,
      subtitleEs: String(formData.get("subtitleEs") ?? "").trim() || undefined,
      bodyZhTW: String(formData.get("bodyZhTW") ?? "").trim() || undefined,
      bodyEn: String(formData.get("bodyEn") ?? "").trim() || undefined,
      bodyEs: String(formData.get("bodyEs") ?? "").trim() || undefined,
      footerZhTW: String(formData.get("footerZhTW") ?? "").trim() || undefined,
      footerEn: String(formData.get("footerEn") ?? "").trim() || undefined,
      footerEs: String(formData.get("footerEs") ?? "").trim() || undefined,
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
