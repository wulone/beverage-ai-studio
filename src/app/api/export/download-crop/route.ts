import { NextRequest, NextResponse } from "next/server";
import type { ApiErrorResponse } from "@/types/studio";
import {
  formatDateYYYYMMDD,
  formatDeliverableFileName,
  getDeliverableSpec,
  isDeliverableKey,
  sanitizeDrinkName,
} from "@/lib/media/formats";
import { renderDeliverableBuffer } from "@/lib/media/smart-crop";
import {
  parseAnnouncementExportContext,
  renderAnnouncementDeliverableBuffer,
} from "@/lib/media/announcement-export";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: NextRequest): Promise<Response> {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json<ApiErrorResponse>(
      {
        error: "Invalid multipart/form-data payload.",
      },
      { status: 400 },
    );
  }

  const keyEntry = formData.get("key");
  const masterEntry = formData.get("masterImage");
  const cutoutEntry = formData.get("cutoutImage");
  const drinkNameEntry = formData.get("drinkName");
  const dateStrEntry = formData.get("dateStr");
  const isAnnouncementMode =
    String(formData.get("mode") ?? "beverage").trim() === "announcement";

  if (typeof keyEntry !== "string" || !isDeliverableKey(keyEntry)) {
    return NextResponse.json<ApiErrorResponse>(
      {
        error: "Invalid or missing deliverable key.",
        details: `Received key: "${String(keyEntry ?? "")}"`,
      },
      { status: 400 },
    );
  }

  const spec = getDeliverableSpec(keyEntry);

  if (spec.kind === "video") {
    return NextResponse.json<ApiErrorResponse>(
      {
        error: "Video deliverable is not supported by download-crop.",
        details: "Download the 5-second video directly from Step 6.",
      },
      { status: 400 },
    );
  }

  const hasCutout = cutoutEntry instanceof File && cutoutEntry.size > 0;
  const hasMaster = masterEntry instanceof File && masterEntry.size > 0;

  if (spec.kind === "cutout" && !hasCutout) {
    return NextResponse.json<ApiErrorResponse>(
      {
        error: `Missing required file: cutoutImage for "${spec.key}".`,
      },
      { status: 400 },
    );
  }

  if ((spec.kind === "master" || spec.kind === "crop") && !hasMaster && !hasCutout) {
    return NextResponse.json<ApiErrorResponse>(
      {
        error: `Missing required file: masterImage for "${spec.key}".`,
      },
      { status: 400 },
    );
  }

  try {
    const [cutoutBuffer, masterBuffer, announcementCtx] = await Promise.all([
      hasCutout
        ? cutoutEntry.arrayBuffer().then((a) => Buffer.from(a))
        : Promise.resolve(undefined),
      hasMaster
        ? masterEntry.arrayBuffer().then((a) => Buffer.from(a))
        : Promise.resolve(undefined),
      isAnnouncementMode
        ? parseAnnouncementExportContext(formData)
        : Promise.resolve(null),
    ]);

    const { buffer, mimeType } =
      isAnnouncementMode && announcementCtx && (cutoutBuffer || masterBuffer)
        ? await renderAnnouncementDeliverableBuffer(
            spec,
            (cutoutBuffer ?? masterBuffer) as Buffer,
            announcementCtx,
          )
        : await renderDeliverableBuffer(spec, {
            cutoutBuffer,
            masterBuffer,
          });

    const rawDateStr =
      typeof dateStrEntry === "string" ? dateStrEntry.trim() : "";
    const resolvedDateStr = /^\d{4}-\d{2}-\d{2}$/.test(rawDateStr)
      ? rawDateStr
      : formatDateYYYYMMDD();
    const safeDrinkName = sanitizeDrinkName(
      typeof drinkNameEntry === "string" ? drinkNameEntry : "",
    );

    const downloadFileName = formatDeliverableFileName(
      resolvedDateStr,
      safeDrinkName,
      spec.key,
      0,
      "png",
    );

    const asciiSafeLabel =
      spec.labelEn.replace(/[^a-zA-Z0-9._ -]/g, "").trim() || "deliverable";
    const asciiFallback = `${resolvedDateStr} - ${asciiSafeLabel} - V0.png`;
    const encodedUtf8 = encodeURIComponent(downloadFileName);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Length": String(buffer.byteLength),
        "Cache-Control": "no-store",
        "Content-Disposition": `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`,
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to render cropped PNG.";
    return NextResponse.json<ApiErrorResponse>(
      {
        error: "Failed to render deliverable image.",
        details: message,
      },
      { status: 500 },
    );
  }
}
