import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { google, type drive_v3 } from "googleapis";
import type { DeliverableKey } from "@/types/studio";
import { formatDeliverableFileName } from "@/lib/media/formats";
import { getRuntimeEnv } from "@/lib/drive/oauth-env";

export type DriveClient = drive_v3.Drive;

export const GOOGLE_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/drive",
];

const SERVICE_ACCOUNT_SCOPES = ["https://www.googleapis.com/auth/drive"];

export const DEFAULT_DRIVE_FOLDER_ID =
  process.env.GOOGLE_DRIVE_FOLDER_ID || "1yU2z9LfNNA1dFLpzTNR6B6T2hoRANDG2";

export interface DriveAuthStatus {
  oauthConfigured: boolean;
  personalConnected: boolean;
  serviceAccountAvailable: boolean;
  activeMode: "personal_oauth" | "service_account" | "none";
  redirectUri: string | null;
}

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

function getServiceAccountKeyPath(): string {
  const configuredKeyPath =
    getRuntimeEnv("GOOGLE_SERVICE_ACCOUNT_KEY_PATH") || "./credentials.json";
  return path.resolve(
    /*turbopackIgnore: true*/ process.cwd(),
    configuredKeyPath,
  );
}

function hasServiceAccountCredentials(): boolean {
  if (fs.existsSync(getServiceAccountKeyPath())) {
    return true;
  }
  return Boolean(getRuntimeEnv("GOOGLE_SERVICE_ACCOUNT_JSON"));
}

/**
 * Creates a Google OAuth2 client configured with GOOGLE_CLIENT_ID,
 * GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI (or a fallback callback URL).
 */
export function createGoogleOAuth2Client(fallbackRedirectUri?: string) {
  const clientId = getRuntimeEnv("GOOGLE_CLIENT_ID");
  const clientSecret = getRuntimeEnv("GOOGLE_CLIENT_SECRET");
  const redirectUri =
    getRuntimeEnv("GOOGLE_REDIRECT_URI") || fallbackRedirectUri;

  if (!clientId || !clientSecret) {
    throw new Error(
      "Google OAuth 2.0 is not configured. Add GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI to .env.local.",
    );
  }

  if (!redirectUri) {
    throw new Error(
      "GOOGLE_REDIRECT_URI is missing. Configure GOOGLE_REDIRECT_URI in .env.local.",
    );
  }

  return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
}

/**
 * Reports whether Personal Google Drive OAuth 2.0 or Service Account fallback
 * is currently active without exposing any secret values.
 */
export function getDriveAuthStatus(): DriveAuthStatus {
  const clientId = getRuntimeEnv("GOOGLE_CLIENT_ID");
  const clientSecret = getRuntimeEnv("GOOGLE_CLIENT_SECRET");
  const refreshToken = getRuntimeEnv("GOOGLE_REFRESH_TOKEN");
  const redirectUri = getRuntimeEnv("GOOGLE_REDIRECT_URI") || null;

  const oauthConfigured = Boolean(clientId && clientSecret);
  const personalConnected = Boolean(oauthConfigured && refreshToken);
  const serviceAccountAvailable = hasServiceAccountCredentials();

  const activeMode = personalConnected
    ? "personal_oauth"
    : serviceAccountAvailable
      ? "service_account"
      : "none";

  return {
    oauthConfigured,
    personalConnected,
    serviceAccountAvailable,
    activeMode,
    redirectUri,
  };
}

/**
 * Creates an authenticated Google Drive v3 client.
 *
 * Authentication priority:
 * 1. Personal Google Account OAuth 2.0 (`GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET`
 *    + `GOOGLE_REFRESH_TOKEN`) — uses the user's personal My Drive quota and
 *    solves the "Service Accounts do not have storage quota" error.
 * 2. Service Account fallback (`GOOGLE_SERVICE_ACCOUNT_KEY_PATH` / `./credentials.json`
 *    or `GOOGLE_SERVICE_ACCOUNT_JSON`) — used only if `GOOGLE_REFRESH_TOKEN` is missing.
 *
 * Security: Never logs or exposes credential contents or refresh tokens.
 */
export function createDriveClient(): DriveClient {
  const clientId = getRuntimeEnv("GOOGLE_CLIENT_ID");
  const clientSecret = getRuntimeEnv("GOOGLE_CLIENT_SECRET");
  const refreshToken = getRuntimeEnv("GOOGLE_REFRESH_TOKEN");

  if (clientId && clientSecret && refreshToken) {
    const redirectUri = getRuntimeEnv("GOOGLE_REDIRECT_URI");
    const oauth2Client = new google.auth.OAuth2(
      clientId,
      clientSecret,
      redirectUri,
    );
    oauth2Client.setCredentials({ refresh_token: refreshToken });
    return google.drive({ version: "v3", auth: oauth2Client });
  }

  const resolvedKeyPath = getServiceAccountKeyPath();
  if (fs.existsSync(resolvedKeyPath)) {
    const auth = new google.auth.GoogleAuth({
      keyFile: resolvedKeyPath,
      scopes: SERVICE_ACCOUNT_SCOPES,
    });
    return google.drive({ version: "v3", auth });
  }

  const inlineJson = getRuntimeEnv("GOOGLE_SERVICE_ACCOUNT_JSON");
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
      scopes: SERVICE_ACCOUNT_SCOPES,
    });
    return google.drive({ version: "v3", auth });
  }

  throw new Error(
    "Google Drive is not connected. Click 'Connect Personal Google Drive' in Step 7 (with GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET in .env.local), or place a Service Account JSON at ./credentials.json.",
  );
}

export interface DriveSubfolderResult {
  folderId: string;
  folderName: string;
  folderUrl: string;
  version: number;
}

const DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";

function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Lists all non-trashed subfolder names directly inside a parent Google Drive
 * folder (`mimeType = 'application/vnd.google-apps.folder' and trashed = false`).
 */
export async function listSubfolderNames(
  drive: DriveClient,
  parentFolderId: string,
): Promise<Set<string>> {
  const escapedFolderId = escapeDriveQueryValue(parentFolderId);
  const existingFolders = new Set<string>();
  let pageToken: string | undefined;

  do {
    const response = await drive.files.list({
      q: `'${escapedFolderId}' in parents and mimeType = '${DRIVE_FOLDER_MIME}' and trashed = false`,
      fields: "nextPageToken, files(id, name)",
      pageSize: 1000,
      pageToken,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });

    const files = response.data.files ?? [];
    for (const file of files) {
      if (file.name) {
        existingFolders.add(file.name);
      }
    }

    pageToken = response.data.nextPageToken ?? undefined;
  } while (pageToken);

  return existingFolders;
}

/**
 * Formats an export batch subfolder name using the strict convention:
 * `YYYY-MM-DD - [Drink Name] - V[N]`
 */
export function formatExportSubfolderName(
  dateStr: string,
  drinkName: string,
  version: number,
): string {
  return `${dateStr} - ${drinkName} - V${version}`;
}

/**
 * Determines the next available versioned subfolder suffix (`V0`, `V1`, `V2`, ...)
 * matching `YYYY-MM-DD - [Drink Name] - V*` inside the parent folder so
 * existing export subfolders are never overwritten.
 */
export function resolveNextSubfolderVersion(
  existingFolderNames: Set<string>,
  dateStr: string,
  drinkName: string,
): { version: number; folderName: string } {
  const prefix = `${dateStr} - ${drinkName} - V`;
  const matcher = new RegExp(`^${escapeRegExp(prefix)}(\\d+)$`, "i");
  const existingLower = new Set<string>();
  let maxVersion = -1;

  for (const name of existingFolderNames) {
    const trimmed = name.trim();
    existingLower.add(trimmed.toLowerCase());
    const match = trimmed.match(matcher);
    if (match?.[1]) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxVersion) {
        maxVersion = parsed;
      }
    }
  }

  let nextVersion = maxVersion + 1;
  while (true) {
    const candidate = formatExportSubfolderName(
      dateStr,
      drinkName,
      nextVersion,
    );
    if (
      !existingFolderNames.has(candidate) &&
      !existingLower.has(candidate.toLowerCase())
    ) {
      existingFolderNames.add(candidate);
      return { version: nextVersion, folderName: candidate };
    }
    nextVersion += 1;
  }
}

/**
 * Creates a new Google Drive subfolder inside `parentFolderId`.
 */
export async function createDriveSubfolder(
  drive: DriveClient,
  parentFolderId: string,
  folderName: string,
): Promise<{ folderId: string; folderName: string; folderUrl: string }> {
  const response = await drive.files.create({
    requestBody: {
      name: folderName,
      mimeType: DRIVE_FOLDER_MIME,
      parents: [parentFolderId],
    },
    fields: "id, name, webViewLink",
    supportsAllDrives: true,
  });

  const folderId = response.data.id;
  if (!folderId) {
    throw new Error(
      `Google Drive did not return a folder ID after creating "${folderName}".`,
    );
  }

  return {
    folderId,
    folderName: response.data.name || folderName,
    folderUrl: getDriveFolderUrl(folderId),
  };
}

/**
 * Queries the parent Google Drive folder for existing `YYYY-MM-DD - [Drink Name] - V*`
 * subfolders, calculates the next unused version (`V0`, `V1`, `V2`, ...), and
 * creates the new dedicated subfolder for the current export batch.
 */
export async function createVersionedExportSubfolder(
  drive: DriveClient,
  parentFolderId: string,
  dateStr: string,
  drinkName: string,
): Promise<DriveSubfolderResult> {
  const existingFolders = await listSubfolderNames(drive, parentFolderId);
  const { version, folderName } = resolveNextSubfolderVersion(
    existingFolders,
    dateStr,
    drinkName,
  );
  const created = await createDriveSubfolder(drive, parentFolderId, folderName);

  return {
    folderId: created.folderId,
    folderName: created.folderName,
    folderUrl: created.folderUrl,
    version,
  };
}

/**
 * Lists all non-trashed file names inside a Google Drive folder, paginating
 * through all pages.
 */
export async function listFolderFileNames(
  drive: DriveClient,
  folderId: string,
): Promise<Set<string>> {
  const escapedFolderId = escapeDriveQueryValue(folderId);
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
  startVersion = 0,
): { version: number; fileName: string } {
  const existingLower = new Set<string>();
  for (const name of existingNames) {
    existingLower.add(name.toLowerCase());
  }

  let version = Math.max(0, startVersion);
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
