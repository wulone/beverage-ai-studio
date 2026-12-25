import { NextRequest, NextResponse } from "next/server";
import type {
  ApiErrorResponse,
  ExportItemProgress,
  ExportStreamEvent,
} from "@/types/studio";
import {
  DELIVERABLE_SPECS,
  formatDateYYYYMMDD,
  sanitizeDrinkName,
} from "@/lib/media/formats";
import { renderDeliverableBuffer } from "@/lib/media/smart-crop";
import {
  parseAnnouncementExportContext,
  renderAnnouncementDeliverableBuffer,
} from "@/lib/media/announcement-export";
import {
  createDriveClient,
  createVersionedExportSubfolder,
  invalidateDriveTokenHealthCache,
  isInvalidGrantError,
  normalizeDriveFolderId,
  resolveNextVersion,
  uploadFileToDrive,
} from "@/lib/drive/client";
import { removeEnvLocalValue } from "@/lib/drive/oauth-env";

export const runtime = "nodejs";
export const maxDuration = 300;

function extractSafeErrorMessage(err: unknown): string {
  if (isInvalidGrantError(err)) {
    removeEnvLocalValue("GOOGLE_ACCESS_TOKEN");
    removeEnvLocalValue("GOOGLE_ACCESS_TOKEN_EXPIRY");
    invalidateDriveTokenHealthCache();
    return 'Google Drive OAuth token expired or revoked (invalid_grant). Tap "Reconnect Personal Drive" below to sign in again. (Tip: In Google Cloud Console → OAuth consent screen, publish the app to "In Production" so refresh tokens do not expire every 7 days.)';
  }

  if (err && typeof err === "object") {
    const maybeGaxios = err as {
      code?: number | string;
      message?: string;
      response?: {
        status?: number;
        data?: {
          error?: { message?: string } | string;
          error_description?: string;
        };
      };
    };

    const status = maybeGaxios.response?.status;
    const apiError = maybeGaxios.response?.data?.error;
    const apiMessage =
      typeof apiError === "string"
        ? apiError
        : apiError?.message || maybeGaxios.response?.data?.error_description;

    if (
      apiMessage &&
      (apiMessage.toLowerCase().includes("storage quota") ||
        apiMessage.toLowerCase().includes("storagequotaexceeded"))
    ) {
      return `Google Drive storage quota error: Service Accounts cannot upload directly into personal @gmail.com My Drive folders. Tap "Connect Personal Google Drive" to authorize your personal Google account (${apiMessage}).`;
    }
    if (status === 404) {
      return `Google Drive folder not found or inaccessible to the active Google Drive account${apiMessage ? ` (${apiMessage})` : ""}.`;
    }
    if (status === 403) {
      return `Google Drive permission denied. Ensure your connected Google Drive account has Editor access to the target folder${apiMessage ? ` (${apiMessage})` : ""}.`;
    }
    if (apiMessage) {
      return apiMessage;
    }
    if (typeof maybeGaxios.message === "string" && maybeGaxios.message.trim()) {
      return maybeGaxios.message.trim();
    }
  }

  return "Unexpected error during media processing or Google Drive upload.";
}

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
      { status: 400 },
    );
  }

  const cutoutEntry = formData.get("cutoutImage");
  const masterEntry = formData.get("masterImage");
  const videoEntry = formData.get("videoFile");
  const drinkNameEntry = formData.get("drinkName");
  const folderIdEntry = formData.get("folderId");
  const dateStrEntry = formData.get("dateStr");
  const modeEntry = String(formData.get("mode") ?? "beverage").trim();
  const isAnnouncementMode = modeEntry === "announcement";

  const hasCutoutFile = cutoutEntry instanceof File && cutoutEntry.size > 0;
  const hasMasterFile = masterEntry instanceof File && masterEntry.size > 0;

  if (!isAnnouncementMode && !hasCutoutFile) {
    return NextResponse.json<ApiErrorResponse>(
      {
        error: "Missing required file: cutoutImage",
        details: "Provide the 4K transparent cutout PNG from Step 1.",
      },
      { status: 400 },
    );
  }

  if (!isAnnouncementMode && !hasMasterFile) {
    return NextResponse.json<ApiErrorResponse>(
      {
        error: "Missing required file: masterImage",
        details: "Provide the locked 4K master graphic from Step 5.",
      },
      { status: 400 },
    );
  }

  if (isAnnouncementMode && !hasCutoutFile && !hasMasterFile) {
    return NextResponse.json<ApiErrorResponse>(
      {
        error: "Missing announcement image plate",
        details:
          "Provide either the 4K announcement background plate (cutoutImage) or composited master (masterImage).",
      },
      { status: 400 },
    );
  }

  const rawDateStr =
    typeof dateStrEntry === "string" ? dateStrEntry.trim() : "";
  if (rawDateStr && !/^\d{4}-\d{2}-\d{2}$/.test(rawDateStr)) {
    return NextResponse.json<ApiErrorResponse>(
      {
        error: "Invalid dateStr format.",
        details: "Expected YYYY-MM-DD format.",
      },
      { status: 400 },
    );
  }

  const resolvedDateStr = rawDateStr || formatDateYYYYMMDD();
  const safeDrinkName = sanitizeDrinkName(
    typeof drinkNameEntry === "string" ? drinkNameEntry : "",
  );
  const parentFolderId = normalizeDriveFolderId(
    typeof folderIdEntry === "string" ? folderIdEntry : undefined,
  );

  let cutoutBuffer: Buffer;
  let masterBuffer: Buffer;
  let videoBuffer: Buffer | undefined;
  let announcementCtx = null;

  try {
    const [cutoutArr, masterArr, videoArr, parsedAnnouncementCtx] =
      await Promise.all([
        hasCutoutFile ? cutoutEntry.arrayBuffer() : Promise.resolve(null),
        hasMasterFile ? masterEntry.arrayBuffer() : Promise.resolve(null),
        videoEntry instanceof File && videoEntry.size > 0
          ? videoEntry.arrayBuffer()
          : Promise.resolve(null),
        isAnnouncementMode
          ? parseAnnouncementExportContext(formData)
          : Promise.resolve(null),
      ]);

    const rawCutoutBuf = cutoutArr ? Buffer.from(cutoutArr) : null;
    const rawMasterBuf = masterArr ? Buffer.from(masterArr) : null;

    if (!rawMasterBuf && !rawCutoutBuf) {
      throw new Error("Uploaded image buffer was empty.");
    }

    masterBuffer = rawMasterBuf ?? rawCutoutBuf!;
    cutoutBuffer = rawCutoutBuf ?? rawMasterBuf!;
    videoBuffer = videoArr ? Buffer.from(videoArr) : undefined;
    announcementCtx = parsedAnnouncementCtx;
  } catch (err) {
    return NextResponse.json<ApiErrorResponse>(
      {
        error: "Failed to read uploaded media files.",
        details: extractSafeErrorMessage(err),
      },
      { status: 400 },
    );
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: ExportStreamEvent) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };

      try {
        const drive = createDriveClient();

        // Auto-create a dedicated, non-destructive versioned subfolder inside the
        // parent Google Drive folder: `YYYY-MM-DD - [Title] - V[N]`
        const exportSubfolder = await createVersionedExportSubfolder(
          drive,
          parentFolderId,
          resolvedDateStr,
          safeDrinkName,
        );

        emit({
          type: "folder",
          folder: exportSubfolder,
        });

        const existingNamesInSubfolder = new Set<string>();
        const finalItems: ExportItemProgress[] = [];

        const activeSpecs = isAnnouncementMode
          ? DELIVERABLE_SPECS.filter((s) => s.kind !== "video")
          : DELIVERABLE_SPECS;

        for (const spec of activeSpecs) {
          const { version, fileName: baseFileName } = resolveNextVersion(
            existingNamesInSubfolder,
            resolvedDateStr,
            safeDrinkName,
            spec.key,
            spec.ext,
            exportSubfolder.version,
          );
          const fileName =
            isAnnouncementMode && spec.kind === "cutout"
              ? baseFileName.replace(" - 4K去背圖檔 - ", " - 4K背景底圖 - ")
              : baseFileName;

          if (spec.kind === "video" && !videoBuffer) {
            const skippedItem: ExportItemProgress = {
              key: spec.key,
              fileName,
              version,
              status: "error",
              error:
                "No 5-second video provided (generate in Step 6 to include).",
            };
            finalItems.push(skippedItem);
            emit({ type: "progress", item: skippedItem });
            continue;
          }

          try {
            emit({
              type: "progress",
              item: {
                key: spec.key,
                fileName,
                version,
                status: "processing",
              },
            });

            // Rule 1 Guardrail: For Announcements, NEVER blind center-crop an image that already
            // contains the GOTCHA logo. Composite the transparent GOTCHA PNG freshly onto each
            // final resized aspect-ratio canvas with >= 6% top padding!
            const { buffer, mimeType } =
              isAnnouncementMode && announcementCtx
                ? await renderAnnouncementDeliverableBuffer(
                    spec,
                    cutoutBuffer,
                    announcementCtx,
                  )
                : await renderDeliverableBuffer(spec, {
                    cutoutBuffer,
                    masterBuffer,
                    videoBuffer,
                  });

            emit({
              type: "progress",
              item: {
                key: spec.key,
                fileName,
                version,
                status: "uploading",
                sizeBytes: buffer.byteLength,
              },
            });

            const uploaded = await uploadFileToDrive(
              drive,
              exportSubfolder.folderId,
              fileName,
              mimeType,
              buffer,
            );

            const doneItem: ExportItemProgress = {
              key: spec.key,
              fileName,
              version,
              status: "done",
              driveFileId: uploaded.fileId,
              webViewLink: uploaded.webViewLink,
              sizeBytes: uploaded.sizeBytes,
            };
            finalItems.push(doneItem);
            emit({ type: "progress", item: doneItem });
          } catch (itemErr) {
            const errorItem: ExportItemProgress = {
              key: spec.key,
              fileName,
              version,
              status: "error",
              error: extractSafeErrorMessage(itemErr),
            };
            finalItems.push(errorItem);
            emit({ type: "progress", item: errorItem });
          }
        }

        emit({
          type: "complete",
          items: finalItems,
          folderUrl: exportSubfolder.folderUrl,
          folderId: exportSubfolder.folderId,
          folderName: exportSubfolder.folderName,
          version: exportSubfolder.version,
        });
      } catch (fatalErr) {
        emit({
          type: "error",
          message: extractSafeErrorMessage(fatalErr),
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
