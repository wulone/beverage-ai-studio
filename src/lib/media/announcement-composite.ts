import sharp, { type OverlayOptions } from "sharp";
import {
  GOTCHA_BRAND_PALETTE,
  type AnnouncementDisplayLanguage,
  type AnnouncementIllustrationTheme,
  type AnnouncementRibbonAccent,
  type AnnouncementSurfaceTone,
  type BrandLogoLayout,
  type BrandLogoPosition,
  type BrandLogoVariant,
} from "@/types/announcement";

export interface CompositeAnnouncementParams {
  backgroundBuffer: Buffer;
  logoBuffer: Buffer | null;
  logoVariant?: BrandLogoVariant;
  logoLayout: BrandLogoLayout;
  logoPosition: BrandLogoPosition;
  /** Target output canvas width (defaults to 3840 for 4K 1:1 master). */
  targetWidth?: number;
  /** Target output canvas height (defaults to 3840 for 4K 1:1 master). */
  targetHeight?: number;
  illustrationTheme?: AnnouncementIllustrationTheme;
  ribbonAccent?: AnnouncementRibbonAccent;
  surfaceTone: AnnouncementSurfaceTone;
  textColorMode: "auto" | "charcoal" | "white";
  displayLanguage: AnnouncementDisplayLanguage;
  showTextPanel: boolean;
  kickerText?: string;
  festiveHeadlineZhTW?: string;
  festiveHeadlineEn?: string;
  festiveHeadlineEs?: string;
  ribbonNoticeZhTW?: string;
  ribbonNoticeEn?: string;
  ribbonNoticeEs?: string;
  titleZhTW?: string;
  titleEn?: string;
  titleEs?: string;
  subtitleZhTW?: string;
  subtitleEn?: string;
  subtitleEs?: string;
  bodyZhTW?: string;
  bodyEn?: string;
  bodyEs?: string;
  footerZhTW?: string;
  footerEn?: string;
  footerEs?: string;
}

export interface AnnouncementLogoPlacement {
  left: number;
  top: number;
  width: number;
  height: number;
  topPaddingRatio: number;
}

export interface CompositeAnnouncementResult {
  buffer: Buffer;
  width: number;
  height: number;
  mimeType: "image/png";
  logoPlacement?: AnnouncementLogoPlacement;
}

const DEFAULT_CANVAS_SIZE = 3840;
/** Mandatory minimum top padding ratio (6%) for the stacked/horizontal GOTCHA logo on EVERY canvas. */
export const MIN_ANNOUNCEMENT_LOGO_TOP_PADDING_RATIO = 0.06;

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function charDisplayWidth(ch: string): number {
  const code = ch.charCodeAt(0);
  if (
    (code >= 0x2e80 && code <= 0x9fff) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xff00 && code <= 0xffef)
  ) {
    return 1.85;
  }
  return 1.0;
}

/**
 * Wraps mixed Traditional Chinese & English text cleanly into balanced lines
 * without splitting Latin words mid-word and respecting explicit newlines.
 */
function wrapMixedText(
  text: string,
  maxUnitsPerLine: number,
  maxLines: number
): string[] {
  const paragraphs = text
    .split(/\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const lines: string[] = [];

  for (const para of paragraphs) {
    if (lines.length >= maxLines) break;
    const tokens =
      para.match(/[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]|\S+|\s+/g) ?? [];
    let current = "";
    let currentUnits = 0;

    for (const token of tokens) {
      if (lines.length >= maxLines) break;
      const isSpace = /^\s+$/.test(token);
      if (isSpace && current === "") continue;

      let tokenUnits = 0;
      for (const ch of token) {
        tokenUnits += charDisplayWidth(ch);
      }

      if (currentUnits + tokenUnits <= maxUnitsPerLine || current === "") {
        current += token;
        currentUnits += tokenUnits;
      } else {
        lines.push(current.trim());
        current = isSpace ? "" : token;
        currentUnits = isSpace ? 0 : tokenUnits;
      }
    }

    if (current.trim() && lines.length < maxLines) {
      lines.push(current.trim());
    }
  }

  return lines.slice(0, maxLines);
}

interface RibbonPalette {
  mainStart: string;
  mainEnd: string;
  foldDark: string;
  tailFill: string;
  stitchStroke: string;
  headlineColorLight: string;
  accentTextLight: string;
}

function resolveRibbonPalette(
  theme: AnnouncementIllustrationTheme,
  accent: AnnouncementRibbonAccent
): RibbonPalette {
  if (accent === "gotcha-teal") {
    return {
      mainStart: "#5AA08E",
      mainEnd: "#417B6B",
      foldDark: "#2A564A",
      tailFill: "#3B7062",
      stitchStroke: "rgba(255, 255, 255, 0.55)",
      headlineColorLight: "#33695B",
      accentTextLight: "#4E8D7C",
    };
  }
  if (accent === "warm-crimson") {
    return {
      mainStart: "#D84A3A",
      mainEnd: "#B42E22",
      foldDark: "#7D1C14",
      tailFill: "#9E271C",
      stitchStroke: "rgba(255, 241, 204, 0.65)",
      headlineColorLight: "#A82A1E",
      accentTextLight: "#C23B2B",
    };
  }

  // Auto-festive palette harmonized to the chosen holiday theme + GOTCHA brand aesthetic
  switch (theme) {
    case "new-year":
      return {
        mainStart: "#D89E2A",
        mainEnd: "#B47A16",
        foldDark: "#6E480A",
        tailFill: "#986612",
        stitchStroke: "rgba(255, 246, 204, 0.82)",
        headlineColorLight: "#1F3B4D",
        accentTextLight: "#B47A16",
      };
    case "christmas-winter":
      return {
        mainStart: "#D43F35",
        mainEnd: "#AD2A22",
        foldDark: "#731812",
        tailFill: "#96241D",
        stitchStroke: "rgba(255, 236, 179, 0.7)",
        headlineColorLight: "#B32B23",
        accentTextLight: "#4E8D7C",
      };
    case "thanksgiving-harvest":
      return {
        mainStart: "#DA6D27",
        mainEnd: "#B85217",
        foldDark: "#7C330B",
        tailFill: "#9F4411",
        stitchStroke: "rgba(255, 243, 209, 0.68)",
        headlineColorLight: "#9A3F12",
        accentTextLight: "#C45B1C",
      };
    case "halloween-spooky":
      return {
        mainStart: "#EB7B22",
        mainEnd: "#C75A10",
        foldDark: "#7E3306",
        tailFill: "#A8490C",
        stitchStroke: "rgba(255, 244, 204, 0.72)",
        headlineColorLight: "#5B3278",
        accentTextLight: "#C75A10",
      };
    case "lunar-custom":
      return {
        mainStart: "#D4382C",
        mainEnd: "#AC231B",
        foldDark: "#75140E",
        tailFill: "#961E17",
        stitchStroke: "rgba(255, 228, 148, 0.78)",
        headlineColorLight: "#B22219",
        accentTextLight: "#C47D18",
      };
    case "orlando-vintage":
      return {
        mainStart: "#284B3E",
        mainEnd: "#1F3C31",
        foldDark: "#152B23",
        tailFill: "#244338",
        stitchStroke: "rgba(247, 244, 235, 0.55)",
        headlineColorLight: "#284B3E",
        accentTextLight: "#D97A4A",
      };
    case "hand-drawn-doodle":
      return {
        mainStart: "#D97A4A",
        mainEnd: "#C16537",
        foldDark: "#8B431E",
        tailFill: "#AE582C",
        stitchStroke: "rgba(247, 244, 235, 0.65)",
        headlineColorLight: "#284B3E",
        accentTextLight: "#D97A4A",
      };
    case "classic-boba":
    default:
      return {
        mainStart: "#589D8B",
        mainEnd: "#417B6B",
        foldDark: "#2A564A",
        tailFill: "#3A6E60",
        stitchStroke: "rgba(255, 250, 236, 0.62)",
        headlineColorLight: "#33685A",
        accentTextLight: "#4E8D7C",
      };
  }
}

/**
 * Renders a folded swallowtail commercial poster ribbon banner SVG with
 * 3D underside fold shadows, stitched accent hairline, and tiny sparkle stars.
 */
function buildDecorativeRibbonBannerSvg(params: {
  centerX: number;
  topY: number;
  width: number;
  height: number;
  text: string;
  palette: RibbonPalette;
}): string {
  const { centerX, topY, width, height, text, palette } = params;
  const x = centerX - width / 2;
  const y = topY;
  const tailW = 148;
  const tailDrop = 34;
  const foldW = 46;

  const textUnits = [...text].reduce((acc, ch) => acc + charDisplayWidth(ch), 0);
  const fontSize =
    textUnits > 26 ? 68 : textUnits > 20 ? 78 : textUnits > 14 ? 88 : 96;
  const textY = y + height / 2 + Math.round(fontSize * 0.34);

  return `
    <g filter="url(#ribbonShadow)">
      <!-- Left swallowtail ribbon end -->
      <polygon points="${x - tailW},${y + tailDrop} ${x + foldW},${y + tailDrop} ${x + foldW},${y + height + tailDrop} ${x - tailW},${y + height + tailDrop} ${x - tailW + 54},${y + tailDrop + height / 2}" fill="${palette.tailFill}"/>
      <!-- Right swallowtail ribbon end -->
      <polygon points="${x + width + tailW},${y + tailDrop} ${x + width - foldW},${y + tailDrop} ${x + width - foldW},${y + height + tailDrop} ${x + width + tailW},${y + height + tailDrop} ${x + width + tailW - 54},${y + tailDrop + height / 2}" fill="${palette.tailFill}"/>
      <!-- Underside 3D fold triangles -->
      <polygon points="${x},${y + height} ${x + foldW},${y + height} ${x + foldW},${y + height + tailDrop}" fill="${palette.foldDark}"/>
      <polygon points="${x + width},${y + height} ${x + width - foldW},${y + height} ${x + width - foldW},${y + height + tailDrop}" fill="${palette.foldDark}"/>
      <!-- Main ribbon body -->
      <rect x="${x}" y="${y}" width="${width}" height="${height}" rx="20" fill="url(#ribbonMainGrad)"/>
      <!-- Crisp decorative stitched inner border -->
      <rect x="${x + 16}" y="${y + 14}" width="${width - 32}" height="${height - 28}" rx="12" fill="none" stroke="${palette.stitchStroke}" stroke-width="4" stroke-dasharray="14 10"/>
      <!-- Flanking festive sparkle stars -->
      <path d="M ${x + 76},${y + height / 2 - 22} Q ${x + 80},${y + height / 2 - 4} ${x + 98},${y + height / 2} Q ${x + 80},${y + height / 2 + 4} ${x + 76},${y + height / 2 + 22} Q ${x + 72},${y + height / 2 + 4} ${x + 54},${y + height / 2} Q ${x + 72},${y + height / 2 - 4} ${x + 76},${y + height / 2 - 22} Z" fill="#FFF7DC" fill-opacity="0.92"/>
      <path d="M ${x + width - 76},${y + height / 2 - 22} Q ${x + width - 72},${y + height / 2 - 4} ${x + width - 54},${y + height / 2} Q ${x + width - 72},${y + height / 2 + 4} ${x + width - 76},${y + height / 2 + 22} Q ${x + width - 80},${y + height / 2 + 4} ${x + width - 98},${y + height / 2} Q ${x + width - 80},${y + height / 2 - 4} ${x + width - 76},${y + height / 2 - 22} Z" fill="#FFF7DC" fill-opacity="0.92"/>
      <!-- Bold High-Contrast Callout Text -->
      <text x="${centerX}" y="${textY}" text-anchor="middle" font-family="Noto Sans CJK TC, Liberation Sans, DejaVu Sans, sans-serif" font-size="${fontSize}" font-weight="800" letter-spacing="4" fill="#FFFFFF">${escapeXml(text)}</text>
    </g>
  `;
}

/**
 * Two-Layer Per-Canvas Announcement Compositor (Rule 1 Guardrail):
 * 1. Layer 1: Resizes/crops ONLY the logo-free AI background plate to exact `targetWidth × targetHeight`.
 * 2. Layer 2: Programmatically composites the exact high-resolution transparent GOTCHA PNG logo
 *    onto the top center (or bottom center) of the final resized canvas with AT LEAST 6% top padding,
 *    strict aspect-ratio lock (`fit: 'inside'`), and soft feathered contrast halo — 0% cropping or warping.
 * 3. Layer 3: Renders crisp vector-scaled poster typography & decorative ribbon/dividers safely below
 *    the logo across EVERY aspect ratio (1:1, 16:9, 9:16, 4:5, 4:3, Letter Portrait/Landscape,
 *    Facebook 1200×630, DoorDash 1400×800, Uber Eats 2880×2304).
 */
export async function compositeAnnouncementCanvas(
  params: CompositeAnnouncementParams
): Promise<CompositeAnnouncementResult> {
  const {
    backgroundBuffer,
    logoBuffer,
    logoLayout,
    logoPosition,
    surfaceTone,
    textColorMode,
    displayLanguage,
    showTextPanel,
  } = params;

  const canvasW = Math.max(
    320,
    Math.round(params.targetWidth ?? DEFAULT_CANVAS_SIZE)
  );
  const canvasH = Math.max(
    320,
    Math.round(params.targetHeight ?? DEFAULT_CANVAS_SIZE)
  );
  const aspectRatio = canvasW / canvasH;
  const isWideCanvas = aspectRatio >= 1.3;
  const isTallCanvas = aspectRatio <= 0.8;

  const theme: AnnouncementIllustrationTheme =
    params.illustrationTheme ?? "classic-boba";
  const ribbonAccent: AnnouncementRibbonAccent =
    params.ribbonAccent ?? "auto-festive";
  const ribbonPalette = resolveRibbonPalette(theme, ribbonAccent);

  // 1. Layer 1 — Resize ONLY the logo-free background illustration to exact target W × H
  const baseBgBuffer = await sharp(backgroundBuffer)
    .rotate()
    .ensureAlpha()
    .resize({
      width: canvasW,
      height: canvasH,
      fit: "cover",
      position: "center",
      kernel: sharp.kernel.lanczos3,
    })
    .png({ compressionLevel: 4 })
    .toBuffer();

  const isDarkSurface =
    textColorMode === "white" ||
    (textColorMode === "auto" && surfaceTone === "teal-dark");

  const headlineFill = isDarkSurface
    ? "#FFFFFF"
    : ribbonPalette.headlineColorLight;
  const headlineOutline = isDarkSurface ? "#1F443A" : "#FFFDF9";
  const subHeadlineFill = isDarkSurface ? "#FFEFC4" : "#4E8D7C";

  const badgeBgFill = isDarkSurface
    ? "rgba(22, 52, 44, 0.80)"
    : "rgba(255, 253, 248, 0.88)";
  const badgeStroke = isDarkSurface
    ? "rgba(255, 255, 255, 0.36)"
    : "rgba(78, 141, 124, 0.45)";
  const bodyTextColor = isDarkSurface
    ? GOTCHA_BRAND_PALETTE.pureWhite.hex
    : "#3D3B3B";
  const subtitleColor = isDarkSurface
    ? "#FFE7A8"
    : ribbonPalette.accentTextLight;
  const mutedFooterColor = isDarkSurface ? "#F2F8F6" : "#595757";

  const isEditorialCream =
    theme === "orlando-vintage" || theme === "hand-drawn-doodle";

  // 2. Layer 2 — Prepare exact uploaded transparent GOTCHA PNG logo for this target canvas
  // Strict aspect-ratio lock (`fit: 'inside'`), zero distortion, zero cropping, >= 6% top padding.
  let preparedLogo: { buffer: Buffer; width: number; height: number } | null =
    null;

  if (logoBuffer && logoBuffer.byteLength > 0) {
    const targetVerticalH = Math.round(
      canvasH * (isWideCanvas ? 0.165 : isTallCanvas ? 0.145 : 0.17)
    );
    const maxVerticalW = Math.round(canvasW * (isWideCanvas ? 0.28 : 0.4));
    const targetHorizontalW = Math.round(
      canvasW * (isWideCanvas ? 0.28 : isTallCanvas ? 0.44 : 0.36)
    );
    const maxHorizontalH = Math.round(canvasH * 0.155);

    const resizeBox =
      logoLayout === "horizontal"
        ? {
            width: Math.max(48, targetHorizontalW),
            height: Math.max(32, maxHorizontalH),
          }
        : {
            width: Math.max(48, maxVerticalW),
            height: Math.max(48, targetVerticalH),
          };

    const resizedLogo = await sharp(logoBuffer)
      .ensureAlpha()
      .resize({
        width: resizeBox.width,
        height: resizeBox.height,
        fit: "inside",
        withoutEnlargement: false,
        kernel: sharp.kernel.lanczos3,
      })
      .png({ compressionLevel: 6 })
      .toBuffer({ resolveWithObject: true });

    preparedLogo = {
      buffer: resizedLogo.data,
      width: resizedLogo.info.width,
      height: resizedLogo.info.height,
    };
  }

  // 3. Resolve poster typography copy blocks for EN, ES, EN+ES, and EN+ZH modes
  const headZh =
    params.festiveHeadlineZhTW?.trim() || params.titleZhTW?.trim() || "";
  const headEn =
    params.festiveHeadlineEn?.trim() || params.titleEn?.trim() || "";
  const headEs =
    params.festiveHeadlineEs?.trim() || params.titleEs?.trim() || "";
  const ribbonZh = params.ribbonNoticeZhTW?.trim() || "";
  const ribbonEn = params.ribbonNoticeEn?.trim() || "";
  const ribbonEs = params.ribbonNoticeEs?.trim() || "";
  const subtitleZh = params.subtitleZhTW?.trim() || "";
  const subtitleEn = params.subtitleEn?.trim() || "";
  const subtitleEs = params.subtitleEs?.trim() || "";
  const bodyZh = params.bodyZhTW?.trim() || "";
  const bodyEn = params.bodyEn?.trim() || "";
  const bodyEs = params.bodyEs?.trim() || "";
  const footerZh = params.footerZhTW?.trim() || "";
  const footerEn = params.footerEn?.trim() || "";
  const footerEs = params.footerEs?.trim() || "";

  const isEnEs = displayLanguage === "en-es";
  const isEnZh =
    displayLanguage === "en-zh" || displayLanguage === "bilingual";
  const isEsOnly = displayLanguage === "es";
  const isZhOnly = displayLanguage === "zh-TW";

  const displayHeadlinePrimary = isEsOnly
    ? headEs || headEn || "¡Felices Fiestas!"
    : isZhOnly
      ? headZh || headEn || "佳節愉快"
      : headEn || headEs || headZh || "Happy Holidays!";

  const displayHeadlineSecondary = isEnEs
    ? headEs && headEn && headEs.toLowerCase() !== headEn.toLowerCase()
      ? headEs
      : ""
    : isEnZh
      ? headZh && headEn && headZh !== headEn
        ? headZh
        : ""
      : "";

  const joinUniqueUpper = (parts: Array<string | undefined>, sep: string) => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const p of parts) {
      const c = (p ?? "").trim();
      if (!c) continue;
      const k = c.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(c);
    }
    return out.join(sep);
  };

  const ribbonBannerText = isEsOnly
    ? (ribbonEs || ribbonEn || params.kickerText || "AVISO IMPORTANTE").toUpperCase()
    : isZhOnly
      ? ribbonZh || ribbonEn || "門市公告"
      : isEnEs
        ? joinUniqueUpper(
            [ribbonEn?.toUpperCase(), ribbonEs?.toUpperCase()],
            "  /  "
          ) ||
          params.kickerText?.toUpperCase() ||
          "STORE NOTICE"
        : isEnZh
          ? joinUniqueUpper([ribbonEn?.toUpperCase(), ribbonZh], "  ·  ") ||
            params.kickerText?.toUpperCase() ||
            "STORE NOTICE"
          : (ribbonEn || ribbonEs || ribbonZh || params.kickerText || "STORE NOTICE").toUpperCase();

  const subtitleText = isEsOnly
    ? subtitleEs || subtitleEn
    : isZhOnly
      ? subtitleZh || subtitleEn
      : isEnEs
        ? joinUniqueUpper([subtitleEn, subtitleEs], "  ·  ")
        : isEnZh
          ? joinUniqueUpper([subtitleEn, subtitleZh], "  ·  ")
          : subtitleEn || subtitleEs || subtitleZh;

  const bodyLinesPrimary = isEsOnly
    ? wrapMixedText(bodyEs || bodyEn, 34, 4)
    : isZhOnly
      ? wrapMixedText(bodyZh || bodyEn, 28, 4)
      : wrapMixedText(bodyEn || bodyEs || bodyZh, 36, 4);

  const bodyLinesSecondary = isEnEs
    ? bodyEs && bodyEn && bodyEs.toLowerCase() !== bodyEn.toLowerCase()
      ? wrapMixedText(bodyEs, 40, 3)
      : []
    : isEnZh
      ? bodyZh && bodyEn && bodyZh !== bodyEn
        ? wrapMixedText(bodyZh, 30, 3)
        : []
      : [];

  const footerText = isEsOnly
    ? footerEs || footerEn || "GOTCHA Drinks & Dessert · ¡Gracias por su apoyo!"
    : isZhOnly
      ? footerZh || footerEn || "GOTCHA 嗑茶 · 感謝您的支持"
      : isEnEs
        ? joinUniqueUpper([footerEn, footerEs], "  |  ") ||
          "GOTCHA Drinks & Dessert · ¡Gracias!"
        : isEnZh
          ? joinUniqueUpper([footerEn, footerZh], "  |  ") ||
            "GOTCHA Drinks & Dessert · 感謝您的支持"
          : footerEn ||
            footerEs ||
            footerZh ||
            "GOTCHA Drinks & Dessert · Thank You For Your Support";

  // 4. Compute guaranteed >= 6% top padding logo placement on the exact target canvas
  const centerX = canvasW / 2;
  const minLogoTopPadding = Math.ceil(
    canvasH * MIN_ANNOUNCEMENT_LOGO_TOP_PADDING_RATIO
  );
  const editorialFooterBarH = isEditorialCream
    ? Math.max(34, Math.round(canvasH * 0.046))
    : 0;

  let logoTopY = minLogoTopPadding;
  let logoLeftX = 0;

  if (preparedLogo) {
    logoLeftX = Math.max(0, Math.round((canvasW - preparedLogo.width) / 2));
    if (logoPosition === "bottom-center") {
      const bottomEdgePad = isEditorialCream
        ? editorialFooterBarH + Math.round(canvasH * 0.03)
        : minLogoTopPadding;
      logoTopY = Math.max(
        minLogoTopPadding,
        canvasH - preparedLogo.height - bottomEdgePad
      );
    } else {
      logoTopY = minLogoTopPadding;
    }
  }

  const rootDefsParts: string[] = [];
  const rootOverlayParts: string[] = [];
  const virtualParts: string[] = [];

  // Virtual vector design width (centered around VIRTUAL_CX = 1200)
  const VIRTUAL_CX = 1200;
  let virtualBlockWidth = 2200;
  let virtualBlockHeight = 1400;

  if (isEditorialCream) {
    // =========================================================================
    // EDITORIAL CREAM SERIF LAYOUT (`orlando-vintage` & `hand-drawn-doodle`)
    // =========================================================================
    const forestGreen = "#284B3E";
    const sageGreen = "#4E8D7C";
    const charcoalText = "#333333";
    const terracotta = "#D97A4A";
    const warmCream = "#F7F4EB";

    rootDefsParts.push(`
      <radialGradient id="edLogoVeil" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="rgba(247, 244, 235, 0.85)"/>
        <stop offset="60%" stop-color="rgba(247, 244, 235, 0.45)"/>
        <stop offset="100%" stop-color="rgba(247, 244, 235, 0)"/>
      </radialGradient>
    `);

    if (preparedLogo) {
      rootOverlayParts.push(
        `<ellipse cx="${centerX}" cy="${Math.round(logoTopY + preparedLogo.height / 2)}" rx="${Math.round(preparedLogo.width * 0.72)}" ry="${Math.round(preparedLogo.height * 0.68)}" fill="url(#edLogoVeil)"/>`
      );
    }

    const editorialCalloutText = isEsOnly
      ? ribbonEs || ribbonEn || "¡Gracias por su continuo apoyo!"
      : isZhOnly
        ? ribbonZh || ribbonEn || "感謝您一直以來的支持與喜愛！"
        : isEnEs
          ? joinUniqueUpper([ribbonEn, ribbonEs], "  ·  ")
          : isEnZh
            ? joinUniqueUpper([ribbonEn, ribbonZh], "  ·  ")
            : ribbonEn || ribbonEs || ribbonZh || "";

    const edHeadlineLines = wrapMixedText(displayHeadlinePrimary, 16, 2);
    const edHeadlineFontSize = edHeadlineLines.length > 1 ? 156 : 176;
    const edHeadlineStep = Math.round(edHeadlineFontSize * 1.12);

    const edBodyFontSize = bodyLinesPrimary.length >= 4 ? 64 : 74;
    const edBodyStep = Math.round(edBodyFontSize * 1.38);
    const edSecondaryBodyFontSize = 54;
    const edSecondaryBodyStep = 74;

    const edCalloutLines = editorialCalloutText
      ? wrapMixedText(editorialCalloutText, 28, 2)
      : [];
    const edCalloutFontSize = 68;
    const edCalloutStep = 88;

    const totalEdH =
      edHeadlineLines.length * edHeadlineStep +
      (displayHeadlineSecondary ? 92 : 0) +
      160 +
      bodyLinesPrimary.length * edBodyStep +
      (bodyLinesSecondary.length > 0
        ? 24 + bodyLinesSecondary.length * edSecondaryBodyStep
        : 0) +
      (edCalloutLines.length > 0
        ? 110 + edCalloutLines.length * edCalloutStep + 96
        : 24);

    virtualBlockWidth = 2360;
    virtualBlockHeight = Math.max(400, totalEdH + 64);

    let cursorY = 32;

    if (showTextPanel) {
      virtualParts.push(
        `<rect x="${VIRTUAL_CX - 1180}" y="0" width="2360" height="${virtualBlockHeight}" rx="48" fill="rgba(247, 244, 235, 0.78)"/>`
      );
    }

    // 1. Classic Editorial Serif Headline in Dark Forest Green (#284B3E)
    for (const line of edHeadlineLines) {
      cursorY += edHeadlineStep;
      virtualParts.push(
        `<text x="${VIRTUAL_CX}" y="${cursorY}" text-anchor="middle" font-family="Noto Serif CJK TC, Liberation Serif, DejaVu Serif, Georgia, serif" font-size="${edHeadlineFontSize}" font-weight="800" letter-spacing="6" fill="${forestGreen}">${escapeXml(line)}</text>`
      );
    }

    if (displayHeadlineSecondary) {
      cursorY += 86;
      virtualParts.push(
        `<text x="${VIRTUAL_CX}" y="${cursorY}" text-anchor="middle" font-family="Noto Serif CJK TC, Liberation Serif, DejaVu Serif, Georgia, serif" font-size="76" font-weight="700" letter-spacing="6" fill="${sageGreen}">${escapeXml(displayHeadlineSecondary)}</text>`
      );
    }

    // 2. Signature Editorial Divider Ornament
    cursorY += 84;
    if (theme === "orlando-vintage") {
      virtualParts.push(
        `<line x1="${VIRTUAL_CX - 780}" y1="${cursorY}" x2="${VIRTUAL_CX - 110}" y2="${cursorY}" stroke="${forestGreen}" stroke-width="6" stroke-linecap="round" stroke-dasharray="2 24" opacity="0.72"/>`,
        `<line x1="${VIRTUAL_CX + 110}" y1="${cursorY}" x2="${VIRTUAL_CX + 780}" y2="${cursorY}" stroke="${forestGreen}" stroke-width="6" stroke-linecap="round" stroke-dasharray="2 24" opacity="0.72"/>`,
        `<circle cx="${VIRTUAL_CX}" cy="${cursorY}" r="68" fill="${forestGreen}"/>`,
        `<path d="M ${VIRTUAL_CX - 24} ${cursorY - 14} L ${VIRTUAL_CX + 24} ${cursorY - 14} L ${VIRTUAL_CX + 18} ${cursorY + 34} Q ${VIRTUAL_CX} ${cursorY + 40} ${VIRTUAL_CX - 18} ${cursorY + 34} Z" fill="none" stroke="${warmCream}" stroke-width="5" stroke-linejoin="round"/>`,
        `<line x1="${VIRTUAL_CX - 30}" y1="${cursorY - 14}" x2="${VIRTUAL_CX + 30}" y2="${cursorY - 14}" stroke="${warmCream}" stroke-width="6" stroke-linecap="round"/>`,
        `<line x1="${VIRTUAL_CX + 6}" y1="${cursorY - 38}" x2="${VIRTUAL_CX + 2}" y2="${cursorY - 14}" stroke="${warmCream}" stroke-width="6" stroke-linecap="round"/>`,
        `<circle cx="${VIRTUAL_CX - 8}" cy="${cursorY + 22}" r="4.5" fill="${warmCream}"/>`,
        `<circle cx="${VIRTUAL_CX + 4}" cy="${cursorY + 24}" r="4.5" fill="${warmCream}"/>`,
        `<circle cx="${VIRTUAL_CX + 11}" cy="${cursorY + 14}" r="4" fill="${warmCream}"/>`
      );
    } else {
      virtualParts.push(
        `<line x1="${VIRTUAL_CX - 780}" y1="${cursorY}" x2="${VIRTUAL_CX - 280}" y2="${cursorY}" stroke="${forestGreen}" stroke-width="5" stroke-linecap="round" stroke-dasharray="2 22" opacity="0.6"/>`,
        `<line x1="${VIRTUAL_CX + 280}" y1="${cursorY}" x2="${VIRTUAL_CX + 780}" y2="${cursorY}" stroke="${forestGreen}" stroke-width="5" stroke-linecap="round" stroke-dasharray="2 22" opacity="0.6"/>`,
        `<path d="M ${VIRTUAL_CX - 240} ${cursorY - 22} L ${VIRTUAL_CX - 96} ${cursorY - 22} L ${VIRTUAL_CX - 114} ${cursorY + 22} L ${VIRTUAL_CX - 258} ${cursorY + 22} L ${VIRTUAL_CX - 232} ${cursorY} Z" fill="${terracotta}" stroke="${forestGreen}" stroke-width="4" stroke-linejoin="round"/>`,
        `<path d="M ${VIRTUAL_CX + 240} ${cursorY - 22} L ${VIRTUAL_CX + 96} ${cursorY - 22} L ${VIRTUAL_CX + 114} ${cursorY + 22} L ${VIRTUAL_CX + 258} ${cursorY + 22} L ${VIRTUAL_CX + 232} ${cursorY} Z" fill="${terracotta}" stroke="${forestGreen}" stroke-width="4" stroke-linejoin="round"/>`,
        `<path d="M ${VIRTUAL_CX} ${cursorY - 38} L ${VIRTUAL_CX + 11} ${cursorY - 11} L ${VIRTUAL_CX + 38} ${cursorY} L ${VIRTUAL_CX + 11} ${cursorY + 11} L ${VIRTUAL_CX} ${cursorY + 38} L ${VIRTUAL_CX - 11} ${cursorY + 11} L ${VIRTUAL_CX - 38} ${cursorY} L ${VIRTUAL_CX - 11} ${cursorY - 11} Z" fill="${terracotta}" stroke="${forestGreen}" stroke-width="4" stroke-linejoin="round"/>`
      );
    }
    cursorY += 76;

    // 3. Clean Editorial Charcoal Details Text (#333333)
    for (const line of bodyLinesPrimary) {
      cursorY += edBodyStep;
      virtualParts.push(
        `<text x="${VIRTUAL_CX}" y="${cursorY}" text-anchor="middle" font-family="Noto Serif CJK TC, Liberation Serif, DejaVu Serif, Georgia, serif" font-size="${edBodyFontSize}" font-weight="600" letter-spacing="1.5" fill="${charcoalText}">${escapeXml(line)}</text>`
      );
    }

    if (bodyLinesSecondary.length > 0) {
      cursorY += 24;
      for (const line of bodyLinesSecondary) {
        cursorY += edSecondaryBodyStep;
        virtualParts.push(
          `<text x="${VIRTUAL_CX}" y="${cursorY}" text-anchor="middle" font-family="Noto Sans CJK TC, Liberation Sans, DejaVu Sans, sans-serif" font-size="${edSecondaryBodyFontSize}" font-weight="500" letter-spacing="1" fill="#595757">${escapeXml(line)}</text>`
        );
      }
    }

    // 4. Dotted Accent Divider + Warm Terracotta (#D97A4A) Callout + Heart Icon
    if (edCalloutLines.length > 0) {
      cursorY += 68;
      virtualParts.push(
        `<line x1="${VIRTUAL_CX - 720}" y1="${cursorY}" x2="${VIRTUAL_CX - 44}" y2="${cursorY}" stroke="${forestGreen}" stroke-width="5" stroke-linecap="round" stroke-dasharray="2 22" opacity="0.65"/>`,
        `<circle cx="${VIRTUAL_CX}" cy="${cursorY}" r="12" fill="${terracotta}"/>`,
        `<line x1="${VIRTUAL_CX + 44}" y1="${cursorY}" x2="${VIRTUAL_CX + 720}" y2="${cursorY}" stroke="${forestGreen}" stroke-width="5" stroke-linecap="round" stroke-dasharray="2 22" opacity="0.65"/>`
      );
      cursorY += 40;

      for (const line of edCalloutLines) {
        cursorY += edCalloutStep;
        virtualParts.push(
          `<text x="${VIRTUAL_CX}" y="${cursorY}" text-anchor="middle" font-family="Noto Serif CJK TC, Liberation Serif, DejaVu Serif, Georgia, serif" font-size="${edCalloutFontSize}" font-weight="700" letter-spacing="2" fill="${terracotta}">${escapeXml(line)}</text>`
        );
      }

      const heartY = cursorY + 56;
      virtualParts.push(
        `<path d="M ${VIRTUAL_CX} ${heartY + 26} C ${VIRTUAL_CX - 40} ${heartY - 2} ${VIRTUAL_CX - 44} ${heartY - 36} ${VIRTUAL_CX - 20} ${heartY - 36} C ${VIRTUAL_CX - 8} ${heartY - 36} ${VIRTUAL_CX} ${heartY - 24} ${VIRTUAL_CX} ${heartY - 18} C ${VIRTUAL_CX} ${heartY - 24} ${VIRTUAL_CX + 8} ${heartY - 36} ${VIRTUAL_CX + 20} ${heartY - 36} C ${VIRTUAL_CX + 44} ${heartY - 36} ${VIRTUAL_CX + 40} ${heartY - 2} ${VIRTUAL_CX} ${heartY + 26} Z" fill="${terracotta}"/>`
      );
    }

    // 5. Edge-to-edge Dark Forest-Green (#284B3E) Editorial Bottom Footer Bar
    const footerBarY = canvasH - editorialFooterBarH;
    const footerFontSize = Math.max(
      14,
      Math.min(
        Math.round(editorialFooterBarH * 0.36),
        Math.round(canvasW * 0.022)
      )
    );
    const footerTextY = footerBarY + Math.round(editorialFooterBarH * 0.62);
    rootOverlayParts.push(
      `<rect x="0" y="${footerBarY}" width="${canvasW}" height="${editorialFooterBarH}" fill="${forestGreen}"/>`,
      `<text x="${centerX}" y="${footerTextY}" text-anchor="middle" font-family="Noto Sans CJK TC, Liberation Sans, DejaVu Sans, sans-serif" font-size="${footerFontSize}" font-weight="600" letter-spacing="${Math.max(1.5, Math.round(footerFontSize * 0.14))}" fill="${warmCream}">${escapeXml(footerText.toUpperCase())}</text>`
    );
  } else {
    // =========================================================================
    // 3D STORYBOOK POSTER LAYOUT (Classic Boba & Holiday Themes)
    // =========================================================================
    const isWhiteLogo =
      params.logoVariant === "white" ||
      (params.logoVariant !== "primary" && isDarkSurface);
    const logoGlowRgb = isWhiteLogo ? "15, 35, 30" : "255, 255, 255";
    const logoGlowPeakAlpha = isWhiteLogo ? 0.58 : 0.65;
    const logoGlowMidAlpha = isWhiteLogo ? 0.38 : 0.44;
    const logoGlowOuterAlpha = isWhiteLogo ? 0.15 : 0.18;
    const blurStd = Math.max(
      6,
      Math.round(Math.min(canvasW, canvasH) * 0.0065)
    );

    rootDefsParts.push(`
      <linearGradient id="ribbonMainGrad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="${ribbonPalette.mainEnd}"/>
        <stop offset="50%" stop-color="${ribbonPalette.mainStart}"/>
        <stop offset="100%" stop-color="${ribbonPalette.mainEnd}"/>
      </linearGradient>
      <radialGradient id="logoHaloGrad" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="rgba(${logoGlowRgb}, ${logoGlowPeakAlpha})"/>
        <stop offset="44%" stop-color="rgba(${logoGlowRgb}, ${logoGlowMidAlpha})"/>
        <stop offset="74%" stop-color="rgba(${logoGlowRgb}, ${logoGlowOuterAlpha})"/>
        <stop offset="100%" stop-color="rgba(${logoGlowRgb}, 0)"/>
      </radialGradient>
      <filter id="logoGlowFeather" x="-25%" y="-25%" width="150%" height="150%">
        <feGaussianBlur stdDeviation="${blurStd}"/>
      </filter>
      <filter id="headlineShadow" x="-12%" y="-12%" width="124%" height="130%">
        <feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#000000" flood-opacity="${isDarkSurface ? "0.48" : "0.26"}"/>
      </filter>
      <filter id="ribbonShadow" x="-10%" y="-15%" width="120%" height="145%">
        <feDropShadow dx="0" dy="14" stdDeviation="14" flood-color="#000000" flood-opacity="0.32"/>
      </filter>
      <filter id="badgeShadow" x="-8%" y="-10%" width="116%" height="130%">
        <feDropShadow dx="0" dy="12" stdDeviation="16" flood-color="#000000" flood-opacity="0.22"/>
      </filter>
    `);

    if (preparedLogo) {
      const haloRx = Math.round(preparedLogo.width * 0.86);
      const haloRy = Math.round(preparedLogo.height * 0.84);
      const haloCy = Math.round(logoTopY + preparedLogo.height / 2);
      rootOverlayParts.push(
        `<ellipse cx="${centerX}" cy="${haloCy}" rx="${haloRx}" ry="${haloRy}" fill="url(#logoHaloGrad)" filter="url(#logoGlowFeather)"/>`
      );
    }

    const headlineLines = wrapMixedText(displayHeadlinePrimary, 17, 2);
    const headlineFontSize = headlineLines.length > 1 ? 136 : 158;
    const headlineStep = Math.round(headlineFontSize * 1.18);

    const ribbonH = 178;
    const ribbonW = 1660;

    const bodyFontSize = bodyLinesPrimary.length >= 4 ? 58 : 66;
    const bodyStep = Math.round(bodyFontSize * 1.4);
    const bodyEnFontSize = 48;
    const bodyEnStep = 66;

    const subtitleLines = subtitleText ? wrapMixedText(subtitleText, 30, 2) : [];

    const badgePadTop = 58;
    const badgePadBottom = 56;
    let badgeInnerH = 0;
    if (subtitleLines.length > 0) {
      badgeInnerH += subtitleLines.length * 74 + 22;
    }
    if (bodyLinesPrimary.length > 0) {
      badgeInnerH += bodyLinesPrimary.length * bodyStep;
    }
    if (bodyLinesSecondary.length > 0) {
      badgeInnerH += 22 + bodyLinesSecondary.length * bodyEnStep;
    }
    const hasDetailsBadge = badgeInnerH > 0;
    const badgeTotalH = hasDetailsBadge
      ? badgeInnerH + badgePadTop + badgePadBottom
      : 0;

    const footerPillW = 1280;
    const footerPillH = 82;

    let cursorY = 16;

    // 1. Bold Expressive Festive Display Headline
    for (const line of headlineLines) {
      cursorY += headlineStep;
      virtualParts.push(
        `<text x="${VIRTUAL_CX}" y="${cursorY}" text-anchor="middle" font-family="Noto Serif CJK TC, Liberation Serif, DejaVu Serif, Georgia, serif" font-size="${headlineFontSize}" font-weight="800" letter-spacing="4" fill="${headlineFill}" stroke="${headlineOutline}" stroke-width="26" stroke-linejoin="round" paint-order="stroke" filter="url(#headlineShadow)">${escapeXml(line)}</text>`
      );
    }

    if (displayHeadlineSecondary) {
      cursorY += 94;
      virtualParts.push(
        `<text x="${VIRTUAL_CX}" y="${cursorY}" text-anchor="middle" font-family="Noto Serif CJK TC, Liberation Serif, serif" font-size="78" font-weight="700" letter-spacing="8" fill="${subHeadlineFill}" stroke="${headlineOutline}" stroke-width="16" stroke-linejoin="round" paint-order="stroke" filter="url(#headlineShadow)">${escapeXml(displayHeadlineSecondary)}</text>`
      );
    }

    // 2. Styled 3D Folded Decorative Ribbon Banner
    cursorY += 46;
    virtualParts.push(
      buildDecorativeRibbonBannerSvg({
        centerX: VIRTUAL_CX,
        topY: cursorY,
        width: ribbonW,
        height: ribbonH,
        text: ribbonBannerText,
        palette: ribbonPalette,
      })
    );
    cursorY += ribbonH + 56;

    // 3. Soft Translucent Rounded Details Badge
    if (hasDetailsBadge) {
      const badgeW = 1860;
      const badgeX = VIRTUAL_CX - badgeW / 2;
      const badgeY = cursorY;

      if (showTextPanel) {
        virtualParts.push(
          `<g filter="url(#badgeShadow)">
            <rect x="${badgeX}" y="${badgeY}" width="${badgeW}" height="${badgeTotalH}" rx="54" fill="${badgeBgFill}" stroke="${badgeStroke}" stroke-width="5"/>
            <rect x="${badgeX + 20}" y="${badgeY + 20}" width="${badgeW - 40}" height="${badgeTotalH - 40}" rx="38" fill="none" stroke="${badgeStroke}" stroke-opacity="0.5" stroke-width="2.5"/>
          </g>`
        );
      }

      let badgeCursorY = badgeY + badgePadTop;

      for (const line of subtitleLines) {
        badgeCursorY += 68;
        virtualParts.push(
          `<text x="${VIRTUAL_CX}" y="${badgeCursorY}" text-anchor="middle" font-family="Noto Sans CJK TC, Liberation Sans, DejaVu Sans, sans-serif" font-size="62" font-weight="800" letter-spacing="2.5" fill="${subtitleColor}">${escapeXml(line)}</text>`
        );
      }
      if (subtitleLines.length > 0) {
        badgeCursorY += 22;
      }

      for (const line of bodyLinesPrimary) {
        badgeCursorY += bodyStep;
        virtualParts.push(
          `<text x="${VIRTUAL_CX}" y="${badgeCursorY}" text-anchor="middle" font-family="Noto Sans CJK TC, Liberation Sans, DejaVu Sans, sans-serif" font-size="${bodyFontSize}" font-weight="700" letter-spacing="1.5" fill="${bodyTextColor}">${escapeXml(line)}</text>`
        );
      }

      if (bodyLinesSecondary.length > 0) {
        badgeCursorY += 22;
        for (const line of bodyLinesSecondary) {
          badgeCursorY += bodyEnStep;
          virtualParts.push(
            `<text x="${VIRTUAL_CX}" y="${badgeCursorY}" text-anchor="middle" font-family="Liberation Sans, DejaVu Sans, sans-serif" font-size="${bodyEnFontSize}" font-weight="600" letter-spacing="0.8" fill="${mutedFooterColor}">${escapeXml(line)}</text>`
          );
        }
      }

      cursorY += badgeTotalH + 40;
    }

    // 4. Warm Footer Sign-Off Pill
    const footerPillY = cursorY;
    const footerPillFill = isDarkSurface
      ? "rgba(22, 52, 44, 0.72)"
      : "rgba(255, 253, 248, 0.84)";
    virtualParts.push(
      `<rect x="${VIRTUAL_CX - footerPillW / 2}" y="${footerPillY}" width="${footerPillW}" height="${footerPillH}" rx="41" fill="${footerPillFill}" stroke="${badgeStroke}" stroke-width="3"/>`,
      `<text x="${VIRTUAL_CX}" y="${footerPillY + 55}" text-anchor="middle" font-family="Noto Sans CJK TC, Liberation Sans, DejaVu Sans, sans-serif" font-size="42" font-weight="700" letter-spacing="4" fill="${mutedFooterColor}">${escapeXml(footerText)}</text>`
    );

    virtualBlockWidth = 2020;
    virtualBlockHeight = footerPillY + footerPillH + 24;
  }

  // Fit the virtual typography block cleanly into the target canvas's safe zone BELOW the logo
  const contentTop =
    preparedLogo && logoPosition === "top-center"
      ? logoTopY + preparedLogo.height + Math.round(canvasH * 0.025)
      : Math.round(canvasH * 0.08);

  const contentBottom = isEditorialCream
    ? Math.min(
        canvasH - editorialFooterBarH - Math.round(canvasH * 0.04),
        Math.round(canvasH * (isWideCanvas ? 0.86 : 0.7))
      )
    : preparedLogo && logoPosition === "bottom-center"
      ? Math.max(contentTop + 120, logoTopY - Math.round(canvasH * 0.025))
      : Math.round(canvasH * 0.92);

  const availW = Math.round(canvasW * 0.84);
  const availH = Math.max(120, contentBottom - contentTop);
  const maxNaturalScale =
    (Math.min(canvasW, canvasH) / DEFAULT_CANVAS_SIZE) * 1.18;
  const scale = Math.min(
    availW / virtualBlockWidth,
    availH / virtualBlockHeight,
    maxNaturalScale
  );

  const scaledH = virtualBlockHeight * scale;
  const translateX = centerX - VIRTUAL_CX * scale;
  const translateY = contentTop + Math.max(0, (availH - scaledH) / 2);

  const typographySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasW}" height="${canvasH}" viewBox="0 0 ${canvasW} ${canvasH}">
    <defs>${rootDefsParts.join("")}</defs>
    ${rootOverlayParts.join("")}
    <g transform="translate(${translateX.toFixed(2)}, ${translateY.toFixed(2)}) scale(${scale.toFixed(5)})">
      ${virtualParts.join("")}
    </g>
  </svg>`;

  const typographyLayerBuffer = await sharp(Buffer.from(typographySvg))
    .ensureAlpha()
    .png({ compressionLevel: 4 })
    .toBuffer();

  // 5. Lossless Sharp composite: [Resized Background Plate] + [Vector Poster Typography & Halo] + [Exact GOTCHA PNG Logo]
  const compositeInputs: OverlayOptions[] = [
    { input: typographyLayerBuffer, left: 0, top: 0 },
  ];

  let logoPlacement: AnnouncementLogoPlacement | undefined;
  if (preparedLogo) {
    compositeInputs.push({
      input: preparedLogo.buffer,
      left: logoLeftX,
      top: Math.round(logoTopY),
    });
    logoPlacement = {
      left: logoLeftX,
      top: Math.round(logoTopY),
      width: preparedLogo.width,
      height: preparedLogo.height,
      topPaddingRatio: Math.round(logoTopY) / canvasH,
    };
  }

  const finalCanvas = await sharp(baseBgBuffer)
    .composite(compositeInputs)
    .png({ compressionLevel: 6, adaptiveFiltering: true })
    .toBuffer({ resolveWithObject: true });

  return {
    buffer: finalCanvas.data,
    width: finalCanvas.info.width,
    height: finalCanvas.info.height,
    mimeType: "image/png",
    logoPlacement,
  };
}

/**
 * Convenience wrapper for the 4K 1:1 (3840x3840) announcement preview & master canvas.
 */
export async function compositeAnnouncementMaster4k(
  params: CompositeAnnouncementParams
): Promise<CompositeAnnouncementResult> {
  return compositeAnnouncementCanvas({
    ...params,
    targetWidth: DEFAULT_CANVAS_SIZE,
    targetHeight: DEFAULT_CANVAS_SIZE,
  });
}
