import { NextRequest, NextResponse } from "next/server";
import type {
  ApiErrorResponse,
  ListProjectsResponse,
  SaveProjectResponse,
} from "@/types/studio";
import {
  listSavedProjects,
  saveProjectToDisk,
  type SaveProjectBinaryFiles,
  type SaveProjectPayloadInput,
} from "@/lib/projects/storage";

export const runtime = "nodejs";
export const maxDuration = 300;

function inferMimeTypeFromFile(fileName: string, buffer: Buffer): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".webm")) return "video/webm";

  // Sniff magic bytes for common image/video containers (mobile browsers sometimes omit File.type)
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return "image/webp";
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return "image/png";
  }
  if (
    buffer.length >= 12 &&
    buffer[4] === 0x66 &&
    buffer[5] === 0x74 &&
    buffer[6] === 0x79 &&
    buffer[7] === 0x70
  ) {
    return "video/mp4";
  }
  return "application/octet-stream";
}

async function fileEntryToBuffer(
  entry: FormDataEntryValue | null
): Promise<{ buffer: Buffer; mimeType: string } | undefined> {
  if (!(entry instanceof File) || entry.size === 0) return undefined;
  const ab = await entry.arrayBuffer();
  const buffer = Buffer.from(ab);
  if (buffer.length === 0) return undefined;
  const rawType = (entry.type || "").toLowerCase().split(";")[0].trim();
  const mimeType =
    rawType && rawType !== "application/octet-stream"
      ? rawType
      : inferMimeTypeFromFile(entry.name || "", buffer);
  return {
    buffer,
    mimeType,
  };
}

/**
 * GET /api/projects
 * Returns a newest-first sorted list of all saved projects in data/saved-projects/.
 */
export async function GET() {
  try {
    const projects = await listSavedProjects();
    return NextResponse.json<ListProjectsResponse>({ projects }, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to list saved projects.";
    return NextResponse.json<ApiErrorResponse>(
      { error: "Failed to load saved projects.", details: message },
      { status: 500 }
    );
  }
}

/**
 * POST /api/projects
 * Creates or updates a project snapshot in data/saved-projects/[projectId]/
 * with binary PNG/JPG/MP4 assets and metadata.json.
 */
export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";
    let payload: SaveProjectPayloadInput = {};
    const binaryFiles: SaveProjectBinaryFiles = {
      variantFiles: {},
      itemRawFiles: {},
      itemCutoutFiles: {},
    };

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const rawMeta = formData.get("metadata");

      if (typeof rawMeta === "string" && rawMeta.trim().length > 0) {
        try {
          payload = JSON.parse(rawMeta) as SaveProjectPayloadInput;
        } catch {
          return NextResponse.json<ApiErrorResponse>(
            { error: "Invalid JSON in metadata form field." },
            { status: 400 }
          );
        }
      } else {
        // Fallback for direct flat fields
        payload = {
          id: String(formData.get("id") ?? "").trim() || undefined,
          drinkName: String(formData.get("drinkName") ?? "").trim(),
          ingredients: String(formData.get("ingredients") ?? "").trim(),
        };
      }

      const triggerEntry = formData.get("trigger");
      if (
        triggerEntry === "manual" ||
        triggerEntry === "step5_master" ||
        triggerEntry === "step6_video" ||
        triggerEntry === "step7_export"
      ) {
        payload.trigger = triggerEntry;
      }

      binaryFiles.rawImage = await fileEntryToBuffer(formData.get("rawImage"));
      binaryFiles.cutoutImage4K = await fileEntryToBuffer(
        formData.get("cutoutImage4K")
      );
      binaryFiles.masterGraphic4K = await fileEntryToBuffer(
        formData.get("masterGraphic4K")
      );
      binaryFiles.videoFile = await fileEntryToBuffer(
        formData.get("videoFile")
      );

      for (const [key, value] of formData.entries()) {
        if (!(value instanceof File) || value.size === 0) continue;

        if (key.startsWith("variant:")) {
          const variantId = key.slice("variant:".length);
          const fileObj = await fileEntryToBuffer(value);
          if (variantId && fileObj) {
            binaryFiles.variantFiles[variantId] = fileObj;
          }
        } else if (key.startsWith("itemRaw:")) {
          const itemId = key.slice("itemRaw:".length);
          const fileObj = await fileEntryToBuffer(value);
          if (itemId && fileObj) {
            binaryFiles.itemRawFiles[itemId] = fileObj;
          }
        } else if (key.startsWith("itemCutout:")) {
          const itemId = key.slice("itemCutout:".length);
          const fileObj = await fileEntryToBuffer(value);
          if (itemId && fileObj) {
            binaryFiles.itemCutoutFiles[itemId] = fileObj;
          }
        }
      }
    } else if (contentType.includes("application/json")) {
      payload = (await req.json()) as SaveProjectPayloadInput;
    } else {
      return NextResponse.json<ApiErrorResponse>(
        {
          error:
            "Unsupported Content-Type. Expected multipart/form-data or application/json.",
        },
        { status: 400 }
      );
    }

    const saved = await saveProjectToDisk(payload, binaryFiles);
    return NextResponse.json<SaveProjectResponse>(saved, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save project snapshot.";
    return NextResponse.json<ApiErrorResponse>(
      { error: "Failed to save project to VPS archive.", details: message },
      { status: 500 }
    );
  }
}
