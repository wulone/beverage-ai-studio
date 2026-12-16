import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { google, type drive_v3 } from "googleapis";
import type { DeliverableKey } from "@/types/studio";
import { formatDeliverableFileName } from "@/lib/media/formats";

export type DriveClient = drive_v3.Drive;

const DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive"];

export const DEFAULT_DRIVE_FOLDER_ID =
  process.env.GOOGLE_DRIVE_FOLDER_ID || "1yU2z9LfNNA1dFLpzTNR6B6T2hoRANDG2";

/**
 * Normalizes a Google Drive folder ID or folder URL into a clean folder ID,
 * falling back to DEFAULT_DRIVE_FOLDER_ID if empty.
 */
export function normalizeDriveFolderId(input?: string | null): string {
  const trimmed = typeof input === "string" ? input.trim() : "";
  if (!trimmed) {
    return DEFAULT_DRIVE_FOLDER_ID;
  }

  const urlMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }

  return trimmed;
}

export function getDriveFolderUrl(folderId: string): string {
  return `https://drive.google.com/drive/folders/${folderId}`;
}

/**
 * Creates an authenticated Google Drive v3 client using a Service Account.
 * Supports:
 * 1. GOOGLE_SERVICE_ACCOUNT_KEY_PATH (resolved relative to process.cwd(), default ./credentials.json)
 * 2. GOOGLE_SERVICE_ACCOUNT_JSON (inline JSON string for cloud deployments)
 *
 * Security: Never logs or exposes credential contents.
 */
export function createDriveClient(): DriveClient {
  const configuredKeyPath =
    process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH?.trim() || "./credentials.json";
  const resolvedKeyPath = path.resolve(process.cwd(), configuredKeyPath);

  if (fs.existsSync(resolvedKeyPath)) {
    const auth = new google.auth.GoogleAuth({
      keyFile: resolvedKeyPath,
      scopes: DRIVE_SCOPES,
    });
    return google.drive({ version: "v3", auth });
  }

  const inlineJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (inlineJson) {
    let credentials: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(inlineJson);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Invalid credential object.");
      }
      credentials = parsed as Record<string, unknown>;
    } catch {
      throw new Error(
        "GOOGLE_SERVICE_ACCOUNT_JSON is set but could not be parsed as a valid JSON Service Account object.",
      );
    }

    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: DRIVE_SCOPES,
    });
    return google.drive({ version: "v3", auth });
  }

  throw new Error(
    `Google Drive credentials not found. Place a Service Account JSON file at "${configuredKeyPath}" (or configure GOOGLE_SERVICE_ACCOUNT_KEY_PATH / GOOGLE_SERVICE_ACCOUNT_JSON).`,
  );
}

/**
 * Lists all non-trashed file names inside a Google Drive folder, paginating
 * through all pages.
 */
export async function listFolderFileNames(
  drive: DriveClient,
  folderId: string,
): Promise<Set<string>> {
  const escapedFolderId = folderId.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const existingNames = new Set<string>();
  let pageToken: string | undefined;

  do {
    const response = await drive.files.list({
      q: `'${escapedFolderId}' in parents and trashed = false`,
      fields: "nextPageToken, files(id, name)",
      pageSize: 1000,
      pageToken,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });

    const files = response.data.files ?? [];
    for (const file of files) {
      if (file.name) {
        existingNames.add(file.name);
      }
    }

    pageToken = response.data.nextPageToken ?? undefined;
  } while (pageToken);

  return existingNames;
}

/**
 * Resolves the next unused versioned filename starting at V0 and incrementing
 * V0 -> V1 -> V2 ... until no exact or case-insensitive match exists.
 * Mutates `existingNames` by adding the reserved filename to prevent collisions
 * within the same export batch.
 */
export function resolveNextVersion(
  existingNames: Set<string>,
  dateStr: string,
  drinkName: string,
  usageKey: DeliverableKey,
  ext: "png" | "mp4",
): { version: number; fileName: string } {
  const existingLower = new Set<string>();
  for (const name of existingNames) {
    existingLower.add(name.toLowerCase());
  }

  let version = 0;
  while (true) {
    const candidate = formatDeliverableFileName(
      dateStr,
      drinkName,
      usageKey,
      version,
      ext,
    );
    const candidateLower = candidate.toLowerCase();

    if (!existingNames.has(candidate) && !existingLower.has(candidateLower)) {
      existingNames.add(candidate);
      return { version, fileName: candidate };
    }

    version += 1;
  }
}

export interface DriveUploadResult {
  fileId: string;
  webViewLink: string;
  sizeBytes: number;
}

/**
 * Uploads an in-memory Buffer to the specified Google Drive folder without
 * overwriting existing files.
 */
export async function uploadFileToDrive(
  drive: DriveClient,
  folderId: string,
  fileName: string,
  mimeType: string,
  buffer: Buffer,
): Promise<DriveUploadResult> {
  const response = await drive.files.create({
    requestBody: {
      name: fileName,
      parents: [folderId],
    },
    media: {
      mimeType,
      body: Readable.from(buffer),
    },
    fields: "id, name, webViewLink, size",
    supportsAllDrives: true,
  });

  const fileId = response.data.id;
  if (!fileId) {
    throw new Error(
      `Google Drive did not return a file ID after uploading "${fileName}".`,
    );
  }

  const webViewLink =
    response.data.webViewLink ||
    `https://drive.google.com/file/d/${fileId}/view`;

  const parsedSize = response.data.size ? Number(response.data.size) : NaN;
  const sizeBytes =
    Number.isFinite(parsedSize) && parsedSize > 0
      ? parsedSize
      : buffer.byteLength;

  return {
    fileId,
    webViewLink,
    sizeBytes,
  };
}
