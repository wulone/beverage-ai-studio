import { z } from "zod";
import type { DeliverableSpec } from "@/types/studio";
import type {
  AnnouncementDisplayLanguage,
  AnnouncementIllustrationTheme,
  AnnouncementRibbonAccent,
  AnnouncementSurfaceTone,
  BrandLogoLayout,
  BrandLogoPosition,
  BrandLogoVariant,
} from "@/types/announcement";
import { resolveBestBrandLogo } from "@/lib/brand/logo-vault";
import {
  compositeAnnouncementCanvas,
  type CompositeAnnouncementParams,
} from "@/lib/media/announcement-composite";
import { processCutout4K } from "@/lib/media/smart-crop";

const AnnouncementCompositeConfigSchema = z.object({
  logoVariant: z.enum(["primary", "white"]).default("primary"),
  logoLayout: z.enum(["vertical", "horizontal"]).default("vertical"),
  logoPosition: z.enum(["top-center", "bottom-center"]).default("top-center"),
  illustrationTheme: z
    .enum([
      "classic-boba",
      "orlando-vintage",
      "hand-drawn-doodle",
      "new-year",
      "christmas-winter",
      "thanksgiving-harvest",
      "halloween-spooky",
      "lunar-custom",
    ])
    .default("classic-boba"),
  ribbonAccent: z
    .enum(["auto-festive", "gotcha-teal", "warm-crimson"])
    .default("auto-festive"),
  surfaceTone: z.enum(["light", "teal-dark"]).default("light"),
  textColorMode: z.enum(["auto", "charcoal", "white"]).default("auto"),
  displayLanguage: z
    .enum(["en", "es", "en-es", "en-zh", "zh-TW", "bilingual"])
    .default("en"),
  showTextPanel: z.boolean().default(true),
  kickerText: z.string().optional(),
  festiveHeadlineZhTW: z.string().optional(),
  festiveHeadlineEn: z.string().optional(),
  festiveHeadlineEs: z.string().optional(),
  ribbonNoticeZhTW: z.string().optional(),
  ribbonNoticeEn: z.string().optional(),
  ribbonNoticeEs: z.string().optional(),
  titleZhTW: z.string().optional(),
  titleEn: z.string().optional(),
  titleEs: z.string().optional(),
  subtitleZhTW: z.string().optional(),
  subtitleEn: z.string().optional(),
  subtitleEs: z.string().optional(),
  bodyZhTW: z.string().optional(),
  bodyEn: z.string().optional(),
  bodyEs: z.string().optional(),
  footerZhTW: z.string().optional(),
  footerEn: z.string().optional(),
  footerEs: z.string().optional(),
});

export type AnnouncementExportConfig = z.infer<
  typeof AnnouncementCompositeConfigSchema
>;

export interface ResolvedAnnouncementExportContext {
  config: AnnouncementExportConfig;
  logoBuffer: Buffer | null;
  effectiveLogoVariant: BrandLogoVariant;
}

/**
 * Parses `announcementCompositeConfig` from a multipart/form-data export request
 * and resolves the exact high-resolution transparent GOTCHA PNG logo from the
 * VPS Brand Logo Vault (`data/brand-logos/`) so every multi-aspect-ratio export
 * uses strict Two-Layer Per-Canvas Compositing (never blind center-cropping an
 * image that already contains the brand logo).
 */
export async function parseAnnouncementExportContext(
  formData: FormData
): Promise<ResolvedAnnouncementExportContext | null> {
  const raw = formData.get("announcementCompositeConfig");
  if (typeof raw !== "string" || !raw.trim()) {
    return null;
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    return null;
  }

  const parsed = AnnouncementCompositeConfigSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return null;
  }

  const config = parsed.data;
  const resolvedLogo = await resolveBestBrandLogo(
    config.logoVariant,
    config.logoLayout
  );

  const effectiveLogoVariant: BrandLogoVariant = resolvedLogo
    ? resolvedLogo.slot.startsWith("white-")
      ? "white"
      : "primary"
    : config.logoVariant;

  return {
    config,
    logoBuffer: resolvedLogo?.buffer ?? null,
    effectiveLogoVariant,
  };
}

/**
 * Renders any Announcement deliverable spec using Two-Layer Per-Canvas
 * Compositing:
 * - `cutout` (4K 背景底圖): preserves the clean logo-free 4K background plate.
 * - `master` (4K 1:1) & every `crop` format (Letter Portrait/Landscape, Website
 *   Desktop 16:9, Website Mobile 9:16, IG 4:5, Facebook, Clover POS, Uber Eats,
 *   DoorDash): resizes ONLY the logo-free background plate to `spec.width ×
 *   spec.height`, then composites the exact transparent GOTCHA PNG logo at top
 *   center with >= 6% top padding + aspect-aware typography — 0% logo cropping.
 */
export async function renderAnnouncementDeliverableBuffer(
  spec: DeliverableSpec,
  backgroundBuffer: Buffer,
  ctx: ResolvedAnnouncementExportContext
): Promise<{ buffer: Buffer; mimeType: "image/png" }> {
  if (spec.kind === "cutout") {
    const buffer = await processCutout4K(backgroundBuffer);
    return { buffer, mimeType: "image/png" };
  }

  const targetWidth = spec.kind === "master" ? 3840 : (spec.width ?? 3840);
  const targetHeight = spec.kind === "master" ? 3840 : (spec.height ?? 3840);

  const params: CompositeAnnouncementParams = {
    backgroundBuffer,
    logoBuffer: ctx.logoBuffer,
    logoVariant: ctx.effectiveLogoVariant,
    logoLayout: ctx.config.logoLayout as BrandLogoLayout,
    logoPosition: ctx.config.logoPosition as BrandLogoPosition,
    targetWidth,
    targetHeight,
    illustrationTheme: ctx.config
      .illustrationTheme as AnnouncementIllustrationTheme,
    ribbonAccent: ctx.config.ribbonAccent as AnnouncementRibbonAccent,
    surfaceTone: ctx.config.surfaceTone as AnnouncementSurfaceTone,
    textColorMode: ctx.config.textColorMode,
    displayLanguage: ctx.config.displayLanguage as AnnouncementDisplayLanguage,
    showTextPanel: ctx.config.showTextPanel,
    kickerText: ctx.config.kickerText,
    festiveHeadlineZhTW: ctx.config.festiveHeadlineZhTW,
    festiveHeadlineEn: ctx.config.festiveHeadlineEn,
    festiveHeadlineEs: ctx.config.festiveHeadlineEs,
    ribbonNoticeZhTW: ctx.config.ribbonNoticeZhTW,
    ribbonNoticeEn: ctx.config.ribbonNoticeEn,
    ribbonNoticeEs: ctx.config.ribbonNoticeEs,
    titleZhTW: ctx.config.titleZhTW,
    titleEn: ctx.config.titleEn,
    titleEs: ctx.config.titleEs,
    subtitleZhTW: ctx.config.subtitleZhTW,
    subtitleEn: ctx.config.subtitleEn,
    subtitleEs: ctx.config.subtitleEs,
    bodyZhTW: ctx.config.bodyZhTW,
    bodyEn: ctx.config.bodyEn,
    bodyEs: ctx.config.bodyEs,
    footerZhTW: ctx.config.footerZhTW,
    footerEn: ctx.config.footerEn,
    footerEs: ctx.config.footerEs,
  };

  const result = await compositeAnnouncementCanvas(params);
  return { buffer: result.buffer, mimeType: result.mimeType };
}
