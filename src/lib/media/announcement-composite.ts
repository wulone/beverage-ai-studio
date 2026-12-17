import sharp, { type OverlayOptions } from "sharp";
import {
  GOTCHA_BRAND_PALETTE,
  type AnnouncementDisplayLanguage,
  type AnnouncementSurfaceTone,
  type BrandLogoLayout,
  type BrandLogoPosition,
} from "@/types/announcement";

export interface CompositeAnnouncementParams {
  backgroundBuffer: Buffer;
  logoBuffer: Buffer | null;
  logoLayout: BrandLogoLayout;
  logoPosition: BrandLogoPosition;
  surfaceTone: AnnouncementSurfaceTone;
  textColorMode: "auto" | "charcoal" | "white";
  displayLanguage: AnnouncementDisplayLanguage;
  showTextPanel: boolean;
  kickerText?: string;
  titleZhTW?: string;
  titleEn?: string;
  subtitleZhTW?: string;
  subtitleEn?: string;
  bodyZhTW?: string;
  bodyEn?: string;
  footerZhTW?: string;
  footerEn?: string;
}

export interface CompositeAnnouncementResult {
  buffer: Buffer;
  width: number;
  height: number;
  mimeType: "image/png";
}

const CANVAS_SIZE = 3840;
// Central 52% safe box (920..2920 = 2000x2000px) guarantees zero clipping on
// ALL 11 platform ratios, from 9:16 mobile (1080x1920) to 1.91:1 Facebook (1200x630).
const SAFE_ORIGIN = 920;
const SAFE_SIZE = 2000;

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
  // CJK / full-width glyphs take ~1.9x the width of Latin characters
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
    // Tokenize into CJK single chars, Latin/number words, and spaces
    const tokens = para.match(/[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]|\S+|\s+/g) ?? [];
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

/**
 * Losslessly composites the 4K clean announcement background plate, crisp
 * editorial typography (CJK + English), and the user's EXACT uploaded
 * high-resolution transparent GOTCHA PNG logo onto a 3840 x 3840 master PNG.
 *
 * ZERO AI regeneration of logos — strict aspect ratio preserved via Sharp `fit: "inside"`.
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

  // 1. Normalize background plate to exact 3840 x 3840 RGBA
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

  // Resolve typography palette strictly anchored to GOTCHA official colors
  const isLightText =
    textColorMode === "white" ||
    (textColorMode === "auto" && surfaceTone === "teal-dark");

  const primaryTextColor = isLightText
    ? GOTCHA_BRAND_PALETTE.pureWhite.hex
    : GOTCHA_BRAND_PALETTE.charcoalGrey.hex;
  const accentColor = isLightText
    ? "#D9EFE7"
    : GOTCHA_BRAND_PALETTE.primaryTeal.hex;
  const mutedTextColor = isLightText ? "#F2F8F6" : "#6E6C6C";
  const panelFill = isLightText
    ? "rgba(28, 56, 48, 0.42)"
    : "rgba(255, 255, 255, 0.76)";
  const panelStroke = isLightText
    ? "rgba(255, 255, 255, 0.34)"
    : "rgba(78, 141, 124, 0.38)";

  // 2. Prepare exact uploaded GOTCHA PNG logo (strict aspect ratio, zero distortion)
  let preparedLogo: { buffer: Buffer; width: number; height: number } | null =
    null;

  if (logoBuffer && logoBuffer.byteLength > 0) {
    const maxLogoW = logoLayout === "horizontal" ? 980 : 540;
    const maxLogoH = logoLayout === "horizontal" ? 300 : 380;

    const resizedLogo = await sharp(logoBuffer)
      .ensureAlpha()
      .resize({
        width: maxLogoW,
        height: maxLogoH,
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

  // 3. Build structured typography blocks according to chosen language mode
  const titleZh = params.titleZhTW?.trim() || "";
  const titleEn = params.titleEn?.trim() || "";
  const subtitleZh = params.subtitleZhTW?.trim() || "";
  const subtitleEn = params.subtitleEn?.trim() || "";
  const bodyZh = params.bodyZhTW?.trim() || "";
  const bodyEn = params.bodyEn?.trim() || "";
  const footerZh = params.footerZhTW?.trim() || "";
  const footerEn = params.footerEn?.trim() || "";

  const headlinePrimary =
    displayLanguage === "en"
      ? titleEn || titleZh || "STORE ANNOUNCEMENT"
      : titleZh || titleEn || "營業公告";
  const headlineSecondary =
    displayLanguage === "bilingual" && titleEn && titleZh ? titleEn : "";

  const subtitlePrimary =
    displayLanguage === "en"
      ? subtitleEn || subtitleZh
      : displayLanguage === "bilingual"
        ? [subtitleZh, subtitleEn].filter(Boolean).join("  ·  ")
        : subtitleZh || subtitleEn;

  const bodyLinesPrimary =
    displayLanguage === "en"
      ? wrapMixedText(bodyEn || bodyZh, 36, 5)
      : wrapMixedText(bodyZh || bodyEn, 32, 4);

  const bodyLinesSecondary =
    displayLanguage === "bilingual" && bodyEn && bodyZh
      ? wrapMixedText(bodyEn, 44, 3)
      : [];

  const footerText =
    displayLanguage === "en"
      ? footerEn || footerZh || "GOTCHA · CRAFTED TEA HOUSE"
      : displayLanguage === "bilingual"
        ? [footerZh, footerEn].filter(Boolean).join("  |  ") ||
          "GOTCHA 嗑茶 · 感謝您的支持"
        : footerZh || footerEn || "GOTCHA 嗑茶 · 感謝您的支持";

  const kickerText = (params.kickerText?.trim() || "OFFICIAL NOTICE").toUpperCase();

  // 4. Vertical layout inside central 52% Safe Zone (y: 920..2920)
  const safeTop = SAFE_ORIGIN;
  const safeBottom = SAFE_ORIGIN + SAFE_SIZE;
  const centerX = CANVAS_SIZE / 2;

  const logoReserveH = preparedLogo ? preparedLogo.height + 64 : 0;
  const logoTopY =
    preparedLogo && logoPosition === "top-center"
      ? safeTop + 56
      : preparedLogo && logoPosition === "bottom-center"
        ? safeBottom - preparedLogo.height - 56
        : safeTop;

  const textZoneTop =
    logoPosition === "top-center" ? safeTop + 56 + logoReserveH : safeTop + 72;
  const textZoneBottom =
    logoPosition === "bottom-center"
      ? safeBottom - 56 - logoReserveH
      : safeBottom - 68;
  const textZoneHeight = Math.max(820, textZoneBottom - textZoneTop);

  // Compute typography lines & total block height so text centers cleanly in textZone
  const titleLines = wrapMixedText(headlinePrimary, 18, 2);
  const titleFontSize = titleLines.length > 1 ? 116 : 132;
  const titleLineStep = Math.round(titleFontSize * 1.24);

  const subTitleEnLines = headlineSecondary
    ? wrapMixedText(headlineSecondary, 34, 2)
    : [];
  const subTitleFontSize = 54;
  const subTitleLineStep = 68;

  const subtitleBadgeLines = subtitlePrimary
    ? wrapMixedText(subtitlePrimary, 34, 2)
    : [];

  const bodyFontSize = bodyLinesPrimary.length >= 4 ? 54 : 60;
  const bodyLineStep = Math.round(bodyFontSize * 1.42);
  const bodyEnFontSize = 44;
  const bodyEnLineStep = 62;

  let blockHeight = 64; // kicker + divider
  blockHeight += titleLines.length * titleLineStep + 26;
  if (subTitleEnLines.length > 0) {
    blockHeight += subTitleEnLines.length * subTitleLineStep + 22;
  }
  if (subtitleBadgeLines.length > 0) {
    blockHeight += subtitleBadgeLines.length * 64 + 34;
  }
  if (bodyLinesPrimary.length > 0) {
    blockHeight += bodyLinesPrimary.length * bodyLineStep + 28;
  }
  if (bodyLinesSecondary.length > 0) {
    blockHeight += bodyLinesSecondary.length * bodyEnLineStep + 24;
  }
  blockHeight += 68; // footer

  let cursorY =
    textZoneTop + Math.max(24, Math.round((textZoneHeight - blockHeight) / 2));

  const svgParts: string[] = [];

  // Optional subtle frosted card panel inside Safe Zone for ultra-clean contrast
  if (showTextPanel) {
    const panelPadX = 96;
    const panelX = SAFE_ORIGIN + 40;
    const panelW = SAFE_SIZE - 80;
    const panelY = Math.max(safeTop + 20, safeTop + 24);
    const panelH = SAFE_SIZE - 48;
    svgParts.push(
      `<rect x="${panelX}" y="${panelY}" width="${panelW}" height="${panelH}" rx="48" fill="${panelFill}" stroke="${panelStroke}" stroke-width="4"/>`,
      `<rect x="${panelX + 22}" y="${panelY + 22}" width="${panelW - 44}" height="${panelH - 44}" rx="34" fill="none" stroke="${panelStroke}" stroke-opacity="0.55" stroke-width="2"/>`
    );
    void panelPadX;
  }

  // Kicker with refined GOTCHA brand teal accent hairlines
  const kickerY = cursorY + 36;
  svgParts.push(
    `<line x1="${centerX - 460}" y1="${kickerY - 12}" x2="${centerX - 240}" y2="${kickerY - 12}" stroke="${accentColor}" stroke-width="3.5" stroke-opacity="0.75"/>`,
    `<text x="${centerX}" y="${kickerY}" text-anchor="middle" font-family="Liberation Sans, Noto Sans CJK TC, DejaVu Sans, sans-serif" font-size="38" font-weight="700" letter-spacing="10" fill="${accentColor}">${escapeXml(kickerText)}</text>`,
    `<line x1="${centerX + 240}" y1="${kickerY - 12}" x2="${centerX + 460}" y2="${kickerY - 12}" stroke="${accentColor}" stroke-width="3.5" stroke-opacity="0.75"/>`
  );
  cursorY = kickerY + 46;

  // Primary Headline (Traditional Chinese or English)
  for (const line of titleLines) {
    cursorY += titleLineStep;
    svgParts.push(
      `<text x="${centerX}" y="${cursorY}" text-anchor="middle" font-family="Noto Serif CJK TC, Liberation Serif, DejaVu Serif, serif" font-size="${titleFontSize}" font-weight="700" letter-spacing="4" fill="${primaryTextColor}">${escapeXml(line)}</text>`
    );
  }
  cursorY += 22;

  // Bilingual English Secondary Headline
  if (subTitleEnLines.length > 0) {
    for (const line of subTitleEnLines) {
      cursorY += subTitleLineStep;
      svgParts.push(
        `<text x="${centerX}" y="${cursorY}" text-anchor="middle" font-family="Liberation Serif, DejaVu Serif, serif" font-size="${subTitleFontSize}" font-weight="600" letter-spacing="2.5" fill="${accentColor}">${escapeXml(line)}</text>`
      );
    }
    cursorY += 18;
  }

  // Decorative brand divider bar
  cursorY += 16;
  svgParts.push(
    `<rect x="${centerX - 110}" y="${cursorY}" width="220" height="6" rx="3" fill="${accentColor}" fill-opacity="0.85"/>`
  );
  cursorY += 36;

  // Subtitle / Key Date-Time highlight
  if (subtitleBadgeLines.length > 0) {
    for (const line of subtitleBadgeLines) {
      cursorY += 62;
      svgParts.push(
        `<text x="${centerX}" y="${cursorY}" text-anchor="middle" font-family="Noto Sans CJK TC, Liberation Sans, DejaVu Sans, sans-serif" font-size="52" font-weight="700" letter-spacing="2" fill="${accentColor}">${escapeXml(line)}</text>`
      );
    }
    cursorY += 26;
  }

  // Primary Announcement Body Lines
  for (const line of bodyLinesPrimary) {
    cursorY += bodyLineStep;
    svgParts.push(
      `<text x="${centerX}" y="${cursorY}" text-anchor="middle" font-family="Noto Sans CJK TC, Liberation Sans, DejaVu Sans, sans-serif" font-size="${bodyFontSize}" font-weight="500" letter-spacing="1.5" fill="${primaryTextColor}">${escapeXml(line)}</text>`
    );
  }

  // Secondary Bilingual English Body Lines
  if (bodyLinesSecondary.length > 0) {
    cursorY += 22;
    for (const line of bodyLinesSecondary) {
      cursorY += bodyEnLineStep;
      svgParts.push(
        `<text x="${centerX}" y="${cursorY}" text-anchor="middle" font-family="Liberation Sans, DejaVu Sans, sans-serif" font-size="${bodyEnFontSize}" font-weight="400" letter-spacing="0.8" fill="${mutedTextColor}">${escapeXml(line)}</text>`
      );
    }
  }

  // Footer sign-off anchored cleanly inside text zone
  const footerY = Math.min(textZoneBottom - 16, cursorY + 78);
  svgParts.push(
    `<text x="${centerX}" y="${footerY}" text-anchor="middle" font-family="Noto Sans CJK TC, Liberation Sans, DejaVu Sans, sans-serif" font-size="38" font-weight="600" letter-spacing="4" fill="${mutedTextColor}">${escapeXml(footerText)}</text>`
  );

  const typographySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS_SIZE}" height="${CANVAS_SIZE}" viewBox="0 0 ${CANVAS_SIZE} ${CANVAS_SIZE}">${svgParts.join("")}</svg>`;

  const typographyLayerBuffer = await sharp(Buffer.from(typographySvg))
    .ensureAlpha()
    .png({ compressionLevel: 4 })
    .toBuffer();

  // 5. Lossless Sharp composite: [4K Background] + [Typography Layer] + [Exact GOTCHA PNG Logo]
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
