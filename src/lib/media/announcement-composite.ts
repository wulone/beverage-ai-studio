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

export interface CompositeAnnouncementResult {
  buffer: Buffer;
  width: number;
  height: number;
  mimeType: "image/png";
}

const CANVAS_SIZE = 3840;
// Central safe zone (880..2960 = 2080px) ensures bold poster typography & logo
// stay legible and unclipped across all 11 crops (9:16 mobile through 1.91:1 Facebook).
const SAFE_ORIGIN = 880;
const SAFE_SIZE = 2080;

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
 * Losslessly composites a vibrant 4K (3840x3840) illustrated holiday/boba poster:
 * - Full-bleed hand-drawn storybook illustration background plate
 * - Exact uploaded high-res transparent GOTCHA PNG logo (zero AI distortion, strict aspect ratio)
 * - Bold, expressive large-scale Festive Display Headline with crisp outline halo
 * - Styled 3D folded Decorative Ribbon Banner for the core notice ("WE WILL BE CLOSED / 今日公休")
 * - Soft translucent high-contrast Details Badge for store hours & promo details
 */
export async function compositeAnnouncementMaster4k(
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

  const theme: AnnouncementIllustrationTheme =
    params.illustrationTheme ?? "classic-boba";
  const ribbonAccent: AnnouncementRibbonAccent =
    params.ribbonAccent ?? "auto-festive";
  const ribbonPalette = resolveRibbonPalette(theme, ribbonAccent);

  // 1. Normalize 4K background illustration to exact 3840 x 3840 RGBA
  const baseBgBuffer = await sharp(backgroundBuffer)
    .ensureAlpha()
    .resize({
      width: CANVAS_SIZE,
      height: CANVAS_SIZE,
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

  // 2. Prepare exact uploaded GOTCHA PNG logo (strict aspect ratio, zero distortion)
  // - Vertical Stacked Logo: 19% of canvas height (~730px on 3840px)
  // - Horizontal Banner Logo: 38% of canvas width (~1460px on 3840px)
  let preparedLogo: { buffer: Buffer; width: number; height: number } | null =
    null;

  if (logoBuffer && logoBuffer.byteLength > 0) {
    const targetVerticalH = Math.round(CANVAS_SIZE * 0.19); // 730px
    const maxVerticalW = Math.round(CANVAS_SIZE * 0.46); // generous safety width cap
    const targetHorizontalW = Math.round(CANVAS_SIZE * 0.38); // 1459px (~1460px)
    const maxHorizontalH = Math.round(CANVAS_SIZE * 0.24); // generous safety height cap

    const resizeBox =
      logoLayout === "horizontal"
        ? { width: targetHorizontalW, height: maxHorizontalH }
        : { width: maxVerticalW, height: targetVerticalH };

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

  // 4. Expressive vertical layout:
  // - Top-center logo positioned high at 3.5% of canvas height (~134px) for a clean
  //   header lockup with generous breathing room above the central headline.
  // - Central typography (Headline + 3D Ribbon + Details + Footer) anchored cleanly
  //   in the center safe area.
  const centerX = CANVAS_SIZE / 2;
  const safeTop = SAFE_ORIGIN;
  const safeBottom = SAFE_ORIGIN + SAFE_SIZE;
  const logoEdgeMargin = Math.round(CANVAS_SIZE * 0.035); // 3.5% (~134px on 3840px)

  const logoTopY =
    preparedLogo && logoPosition === "top-center"
      ? logoEdgeMargin
      : preparedLogo && logoPosition === "bottom-center"
        ? CANVAS_SIZE - preparedLogo.height - logoEdgeMargin
        : safeTop;

  const contentTop =
    preparedLogo && logoPosition === "top-center"
      ? Math.max(safeTop + 60, logoTopY + preparedLogo.height + 120)
      : safeTop + 44;

  const contentBottom =
    preparedLogo && logoPosition === "bottom-center"
      ? Math.min(safeBottom - 36, logoTopY - 100)
      : safeBottom - 36;

  // Measure headline & details badge dimensions cleanly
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

  const totalContentH =
    headlineLines.length * headlineStep +
    (displayHeadlineSecondary ? 96 : 0) +
    46 +
    ribbonH +
    52 +
    (hasDetailsBadge ? badgeTotalH + 40 : 0) +
    74;

  const availableH = Math.max(1000, contentBottom - contentTop);
  let cursorY =
    contentTop + Math.max(0, Math.round((availableH - totalContentH) / 2));

  const svgParts: string[] = [];

  // Shared gradients & crisp commercial drop shadows
  // Soft-feathered contrast glow behind the composited GOTCHA PNG logo:
  // - Soft white glow rgba(255,255,255,0.65) behind the green/primary logo
  // - Soft dark teal shadow rgba(15,35,30,0.55) behind the white knockout logo
  const isWhiteLogo =
    params.logoVariant === "white" ||
    (params.logoVariant === undefined && isDarkSurface);
  const logoGlowRgb = isWhiteLogo ? "15, 35, 30" : "255, 255, 255";
  const logoGlowPeakAlpha = isWhiteLogo ? 0.55 : 0.65;
  const logoGlowMidAlpha = isWhiteLogo ? 0.36 : 0.44;
  const logoGlowOuterAlpha = isWhiteLogo ? 0.14 : 0.18;

  svgParts.push(`
    <defs>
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
        <feGaussianBlur stdDeviation="24"/>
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
    </defs>
  `);

  // Soft-feathered radial contrast glow behind the exact uploaded GOTCHA PNG logo
  // so delicate leaf wreaths & "嗑茶" seal remain razor-sharp over branches or fairy lights.
  if (preparedLogo) {
    const haloRx = Math.round(preparedLogo.width * 0.86);
    const haloRy = Math.round(preparedLogo.height * 0.84);
    const haloCy = Math.round(logoTopY + preparedLogo.height / 2);
    svgParts.push(
      `<ellipse cx="${centerX}" cy="${haloCy}" rx="${haloRx}" ry="${haloRy}" fill="url(#logoHaloGrad)" filter="url(#logoGlowFeather)"/>`
    );
  }

  // 1. Bold Expressive Festive Display Headline (with crisp outline halo for illustration pop)
  for (const line of headlineLines) {
    cursorY += headlineStep;
    svgParts.push(
      `<text x="${centerX}" y="${cursorY}" text-anchor="middle" font-family="Noto Serif CJK TC, Liberation Serif, DejaVu Serif, Georgia, serif" font-size="${headlineFontSize}" font-weight="800" letter-spacing="4" fill="${headlineFill}" stroke="${headlineOutline}" stroke-width="26" stroke-linejoin="round" paint-order="stroke" filter="url(#headlineShadow)">${escapeXml(line)}</text>`
    );
  }

  // Optional bilingual festive sub-headline (e.g., 聖誕快樂 beneath Merry Christmas!)
  if (displayHeadlineSecondary) {
    cursorY += 94;
    svgParts.push(
      `<text x="${centerX}" y="${cursorY}" text-anchor="middle" font-family="Noto Serif CJK TC, Liberation Serif, serif" font-size="78" font-weight="700" letter-spacing="8" fill="${subHeadlineFill}" stroke="${headlineOutline}" stroke-width="16" stroke-linejoin="round" paint-order="stroke" filter="url(#headlineShadow)">${escapeXml(displayHeadlineSecondary)}</text>`
    );
  }

  // 2. Styled 3D Folded Decorative Ribbon Banner (Core Notice)
  cursorY += 46;
  svgParts.push(
    buildDecorativeRibbonBannerSvg({
      centerX,
      topY: cursorY,
      width: ribbonW,
      height: ribbonH,
      text: ribbonBannerText,
      palette: ribbonPalette,
    })
  );
  cursorY += ribbonH + 56;

  // 3. Soft Translucent Rounded Details Badge (Store Hours / Promo Notice)
  if (hasDetailsBadge) {
    const badgeW = 1860;
    const badgeX = centerX - badgeW / 2;
    const badgeY = cursorY;

    if (showTextPanel) {
      svgParts.push(
        `<g filter="url(#badgeShadow)">
          <rect x="${badgeX}" y="${badgeY}" width="${badgeW}" height="${badgeTotalH}" rx="54" fill="${badgeBgFill}" stroke="${badgeStroke}" stroke-width="5"/>
          <rect x="${badgeX + 20}" y="${badgeY + 20}" width="${badgeW - 40}" height="${badgeTotalH - 40}" rx="38" fill="none" stroke="${badgeStroke}" stroke-opacity="0.5" stroke-width="2.5"/>
        </g>`
      );
    }

    let badgeCursorY = badgeY + badgePadTop;

    for (const line of subtitleLines) {
      badgeCursorY += 68;
      svgParts.push(
        `<text x="${centerX}" y="${badgeCursorY}" text-anchor="middle" font-family="Noto Sans CJK TC, Liberation Sans, DejaVu Sans, sans-serif" font-size="62" font-weight="800" letter-spacing="2.5" fill="${subtitleColor}">${escapeXml(line)}</text>`
      );
    }
    if (subtitleLines.length > 0) {
      badgeCursorY += 22;
    }

    for (const line of bodyLinesPrimary) {
      badgeCursorY += bodyStep;
      svgParts.push(
        `<text x="${centerX}" y="${badgeCursorY}" text-anchor="middle" font-family="Noto Sans CJK TC, Liberation Sans, DejaVu Sans, sans-serif" font-size="${bodyFontSize}" font-weight="700" letter-spacing="1.5" fill="${bodyTextColor}">${escapeXml(line)}</text>`
      );
    }

    if (bodyLinesSecondary.length > 0) {
      badgeCursorY += 22;
      for (const line of bodyLinesSecondary) {
        badgeCursorY += bodyEnStep;
        svgParts.push(
          `<text x="${centerX}" y="${badgeCursorY}" text-anchor="middle" font-family="Liberation Sans, DejaVu Sans, sans-serif" font-size="${bodyEnFontSize}" font-weight="600" letter-spacing="0.8" fill="${mutedFooterColor}">${escapeXml(line)}</text>`
        );
      }
    }

    cursorY += badgeTotalH + 40;
  }

  // 4. Warm Footer Sign-Off Pill
  const footerPillW = 1280;
  const footerPillH = 82;
  const footerPillY = Math.min(contentBottom - footerPillH, cursorY);
  const footerPillFill = isDarkSurface
    ? "rgba(22, 52, 44, 0.72)"
    : "rgba(255, 253, 248, 0.84)";
  svgParts.push(
    `<rect x="${centerX - footerPillW / 2}" y="${footerPillY}" width="${footerPillW}" height="${footerPillH}" rx="41" fill="${footerPillFill}" stroke="${badgeStroke}" stroke-width="3"/>`,
    `<text x="${centerX}" y="${footerPillY + 55}" text-anchor="middle" font-family="Noto Sans CJK TC, Liberation Sans, DejaVu Sans, sans-serif" font-size="42" font-weight="700" letter-spacing="4" fill="${mutedFooterColor}">${escapeXml(footerText)}</text>`
  );

  const typographySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS_SIZE}" height="${CANVAS_SIZE}" viewBox="0 0 ${CANVAS_SIZE} ${CANVAS_SIZE}">${svgParts.join("")}</svg>`;

  const typographyLayerBuffer = await sharp(Buffer.from(typographySvg))
    .ensureAlpha()
    .png({ compressionLevel: 4 })
    .toBuffer();

  // 5. Lossless Sharp composite: [4K Illustrated Background] + [Festive Poster Typography & Ribbon] + [Exact GOTCHA PNG Logo]
  const compositeInputs: OverlayOptions[] = [
    { input: typographyLayerBuffer, left: 0, top: 0 },
  ];

  if (preparedLogo) {
    const logoLeft = Math.round((CANVAS_SIZE - preparedLogo.width) / 2);
    compositeInputs.push({
      input: preparedLogo.buffer,
      left: logoLeft,
      top: Math.round(logoTopY),
    });
  }

  const finalMaster = await sharp(baseBgBuffer)
    .composite(compositeInputs)
    .png({ compressionLevel: 6, adaptiveFiltering: true })
    .toBuffer({ resolveWithObject: true });

  return {
    buffer: finalMaster.data,
    width: finalMaster.info.width,
    height: finalMaster.info.height,
    mimeType: "image/png",
  };
}
