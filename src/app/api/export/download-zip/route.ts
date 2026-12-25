import { NextRequest, NextResponse } from "next/server";
import JSZip from "jszip";
import type { ApiErrorResponse } from "@/types/studio";
import {
  DELIVERABLE_SPECS,
  formatDateYYYYMMDD,
  formatDeliverableFileName,
  sanitizeDrinkName,
} from "@/lib/media/formats";
import { renderDeliverableBuffer } from "@/lib/media/smart-crop";
import {
  parseAnnouncementExportContext,
  renderAnnouncementDeliverableBuffer,
} from "@/lib/media/announcement-export";

export const runtime = "nodejs";
export const maxDuration = 300;

function buildContentDisposition(fileName: string): string {
  const asciiFallback =
    fileName.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_") ||
    "deliverables.zip";
  const encoded = encodeURIComponent(fileName).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

/**
 * POST /api/export/download-zip
 * Renders all 11 PNG deliverables + optional 5s HD MP4 video with strict versioned
 * filenames and bundles them into a single downloadable .ZIP.
 * In announcement mode, uses Two-Layer Per-Canvas Logo Compositing so the GOTCHA
 * logo is freshly composited with >= 6% top padding on EVERY resized canvas.
 */
export async function POST(request: NextRequest): Promise<Response> {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json<ApiErrorResponse>(
      {
        error: "Invalid multipart/form-data payload.",
        details: "Expected cutoutImage, masterImage, and drinkName fields.",
      },
      { status: 400 }
    );
  }

  const cutoutEntry = formData.get("cutoutImage");
  const masterEntry = formData.get("masterImage");
  const videoEntry = formData.get("videoFile");
  const drinkNameEntry = formData.get("drinkName");
  const dateStrEntry = formData.get("dateStr");
  const versionEntry = formData.get("version");
  const isAnnouncementMode =
    String(formData.get("mode") ?? "beverage").trim() === "announcement";

  const hasCutoutFile = cutoutEntry instanceof File && cutoutEntry.size > 0;
  const hasMasterFile = masterEntry instanceof File && masterEntry.size > 0;

  if (!isAnnouncementMode && !hasMasterFile) {
    return NextResponse.json<ApiErrorResponse>(
      {
        error: "Missing required file: masterImage",
        details: "Provide the locked 4K master graphic.",
      },
      { status: 400 }
    );
  }

  if (isAnnouncementMode && !hasCutoutFile && !hasMasterFile) {
    return NextResponse.json<ApiErrorResponse>(
      {
        error: "Missing announcement image plate",
        details:
          "Provide either the 4K announcement background plate (cutoutImage) or composited master (masterImage).",
      },
      { status: 400 }
    );
  }

  const rawDateStr =
    typeof dateStrEntry === "string" ? dateStrEntry.trim() : "";
  const resolvedDateStr =
    rawDateStr && /^\d{4}-\d{2}-\d{2}$/.test(rawDateStr)
      ? rawDateStr
      : formatDateYYYYMMDD();

  const safeDrinkName = sanitizeDrinkName(
    typeof drinkNameEntry === "string" ? drinkNameEntry : ""
  );

  const parsedVersion =
    typeof versionEntry === "string" ? Number.parseInt(versionEntry, 10) : 0;
  const version =
    Number.isFinite(parsedVersion) && parsedVersion >= 0 ? parsedVersion : 0;

  try {
    const [masterArr, cutoutArr, videoArr, announcementCtx] = await Promise.all(
      [
        hasMasterFile ? masterEntry.arrayBuffer() : Promise.resolve(null),
        hasCutoutFile ? cutoutEntry.arrayBuffer() : Promise.resolve(null),
        videoEntry instanceof File && videoEntry.size > 0
          ? videoEntry.arrayBuffer()
          : Promise.resolve(null),
        isAnnouncementMode
          ? parseAnnouncementExportContext(formData)
          : Promise.resolve(null),
      ]
    );

    const rawMasterBuf = masterArr ? Buffer.from(masterArr) : null;
    const rawCutoutBuf = cutoutArr ? Buffer.from(cutoutArr) : null;

    if (!rawMasterBuf && !rawCutoutBuf) {
      throw new Error("Uploaded image buffer was empty.");
    }

    const masterBuffer = rawMasterBuf ?? rawCutoutBuf!;
    const cutoutBuffer = rawCutoutBuf ?? rawMasterBuf!;
    const videoBuffer = videoArr ? Buffer.from(videoArr) : undefined;

    const zip = new JSZip();
    let bundledCount = 0;

    for (const spec of DELIVERABLE_SPECS) {
      if (spec.kind === "video" && (isAnnouncementMode || !videoBuffer)) {
        continue;
      }

      const baseFileName = formatDeliverableFileName(
        resolvedDateStr,
        safeDrinkName,
        spec.key,
        version,
        spec.ext
      );
      const fileName =
        isAnnouncementMode && spec.kind === "cutout"
          ? baseFileName.replace(" - 4K去背圖檔 - ", " - 4K背景底圖 - ")
          : baseFileName;

      // Rule 1 Guardrail: Two-Layer Per-Canvas Logo Compositing for Announcements
      const { buffer } =
        isAnnouncementMode && announcementCtx
          ? await renderAnnouncementDeliverableBuffer(
              spec,
              cutoutBuffer,
              announcementCtx
            )
          : await renderDeliverableBuffer(spec, {
              cutoutBuffer,
              masterBuffer,
              videoBuffer,
            });

      // PNG and MP4 are already compressed formats — STORE keeps 4K ZIP bundling fast and crisp.
      zip.file(fileName, buffer, { compression: "STORE" });
      bundledCount += 1;
    }

    const zipBuffer = await zip.generateAsync({
      type: "nodebuffer",
      compression: "STORE",
    });

    const zipFileName = `${resolvedDateStr} - ${safeDrinkName} - All ${bundledCount} Deliverables - V${version}.zip`;

    return new NextResponse(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Length": String(zipBuffer.byteLength),
        "Content-Disposition": buildContentDisposition(zipFileName),
        "X-Deliverable-Count": String(bundledCount),
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to bundle deliverables ZIP.";
    return NextResponse.json<ApiErrorResponse>(
      { error: "ZIP export failed.", details: message },
      { status: 500 }
    );
  }
}
