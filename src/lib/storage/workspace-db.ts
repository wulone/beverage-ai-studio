"use client";

import localforage from "localforage";
import type { AnnouncementWorkspaceState } from "@/types/announcement";
import type { StudioWorkspaceState } from "@/types/studio";

/**
 * Use dedicated single-store IndexedDB databases for metadata vs. binary blobs.
 * Opening two localforage instances against the SAME IndexedDB database name
 * with different storeNames triggers a known WebKit/iPadOS Safari
 * IDBOpenDBRequest `onblocked` version-upgrade deadlock.
 */
const META_DB_NAME = "gotcha-studio-meta-v2";
const BLOB_DB_NAME = "gotcha-studio-blobs-v2";
const WORKSPACE_META_KEY = "workspace_state_v1";
const ANNOUNCEMENT_META_KEY = "announcement_state_v1";

const STORAGE_READ_TIMEOUT_MS = 3500;
const STORAGE_WRITE_TIMEOUT_MS = 6000;

let metaStoreInstance: LocalForage | null = null;
let blobStoreInstance: LocalForage | null = null;

/**
 * In-memory fallback used automatically when iPadOS/iOS Safari blocks IndexedDB
 * (Private Browsing, Lockdown Mode, embedded WebView, quota exceeded, or IDB hang).
 */
const memoryMetaFallback = new Map<string, unknown>();
const memoryBlobFallback = new Map<string, Blob>();
let metaStorageDegraded = false;
let blobStorageDegraded = false;

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function withStorageTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`IndexedDB operation timed out (${label})`));
    }, timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer !== null) {
      clearTimeout(timer);
    }
  });
}

function getMetaStore(): LocalForage {
  if (!metaStoreInstance) {
    metaStoreInstance = localforage.createInstance({
      driver: [localforage.INDEXEDDB, localforage.LOCALSTORAGE],
      name: META_DB_NAME,
      storeName: "workspace_meta",
      description: "GOTCHA AI Studio serializable workspace state",
    });
  }
  return metaStoreInstance;
}

function getBlobStore(): LocalForage {
  if (!blobStoreInstance) {
    blobStoreInstance = localforage.createInstance({
      driver: [localforage.INDEXEDDB],
      name: BLOB_DB_NAME,
      storeName: "media_blobs",
      description:
        "GOTCHA AI Studio binary media blobs (raw, 4K cutouts, masters, video)",
    });
  }
  return blobStoreInstance;
}

export async function saveWorkspaceState(
  state: StudioWorkspaceState
): Promise<void> {
  if (!isBrowser()) return;
  memoryMetaFallback.set(WORKSPACE_META_KEY, state);
  if (metaStorageDegraded) return;

  try {
    await withStorageTimeout(
      getMetaStore().setItem<StudioWorkspaceState>(WORKSPACE_META_KEY, state),
      STORAGE_WRITE_TIMEOUT_MS,
      "saveWorkspaceState"
    );
  } catch (err) {
    metaStorageDegraded = true;
    console.warn(
      "[workspace-db] Falling back to in-memory metadata storage:",
      err
    );
  }
}

export async function loadWorkspaceState(): Promise<StudioWorkspaceState | null> {
  if (!isBrowser()) return null;
  if (metaStorageDegraded) {
    return (
      (memoryMetaFallback.get(WORKSPACE_META_KEY) as
        | StudioWorkspaceState
        | undefined) ?? null
    );
  }

  try {
    const saved = await withStorageTimeout(
      getMetaStore().getItem<StudioWorkspaceState>(WORKSPACE_META_KEY),
      STORAGE_READ_TIMEOUT_MS,
      "loadWorkspaceState"
    );
    if (saved) {
      memoryMetaFallback.set(WORKSPACE_META_KEY, saved);
    }
    return saved ?? null;
  } catch (err) {
    metaStorageDegraded = true;
    console.warn(
      "[workspace-db] IndexedDB metadata read failed/timed out, using fallback:",
      err
    );
    return (
      (memoryMetaFallback.get(WORKSPACE_META_KEY) as
        | StudioWorkspaceState
        | undefined) ?? null
    );
  }
}

export async function saveAnnouncementState(
  state: AnnouncementWorkspaceState
): Promise<void> {
  if (!isBrowser()) return;
  memoryMetaFallback.set(ANNOUNCEMENT_META_KEY, state);
  if (metaStorageDegraded) return;

  try {
    await withStorageTimeout(
      getMetaStore().setItem<AnnouncementWorkspaceState>(
        ANNOUNCEMENT_META_KEY,
        state
      ),
      STORAGE_WRITE_TIMEOUT_MS,
      "saveAnnouncementState"
    );
  } catch (err) {
    metaStorageDegraded = true;
    console.warn(
      "[workspace-db] Falling back to in-memory announcement storage:",
      err
    );
  }
}

export async function loadAnnouncementState(): Promise<AnnouncementWorkspaceState | null> {
  if (!isBrowser()) return null;
  if (metaStorageDegraded) {
    return (
      (memoryMetaFallback.get(ANNOUNCEMENT_META_KEY) as
        | AnnouncementWorkspaceState
        | undefined) ?? null
    );
  }

  try {
    const saved = await withStorageTimeout(
      getMetaStore().getItem<AnnouncementWorkspaceState>(ANNOUNCEMENT_META_KEY),
      STORAGE_READ_TIMEOUT_MS,
      "loadAnnouncementState"
    );
    if (saved) {
      memoryMetaFallback.set(ANNOUNCEMENT_META_KEY, saved);
    }
    return saved ?? null;
  } catch (err) {
    metaStorageDegraded = true;
    console.warn(
      "[workspace-db] IndexedDB announcement read failed/timed out, using fallback:",
      err
    );
    return (
      (memoryMetaFallback.get(ANNOUNCEMENT_META_KEY) as
        | AnnouncementWorkspaceState
        | undefined) ?? null
    );
  }
}

export async function saveMediaBlob(key: string, blob: Blob): Promise<void> {
  if (!isBrowser()) return;
  memoryBlobFallback.set(key, blob);
  if (blobStorageDegraded) return;

  try {
    await withStorageTimeout(
      getBlobStore().setItem<Blob>(key, blob),
      STORAGE_WRITE_TIMEOUT_MS,
      `saveMediaBlob:${key}`
    );
  } catch (err) {
    blobStorageDegraded = true;
    console.warn(
      "[workspace-db] Falling back to in-memory blob storage (Safari private/quota mode):",
      err
    );
  }
}

export async function loadMediaBlob(key: string): Promise<Blob | null> {
  if (!isBrowser()) return null;
  const cached = memoryBlobFallback.get(key);
  if (cached) return cached;
  if (blobStorageDegraded) return null;

  try {
    const item = await withStorageTimeout(
      getBlobStore().getItem<Blob>(key),
      STORAGE_READ_TIMEOUT_MS,
      `loadMediaBlob:${key}`
    );
    if (item instanceof Blob) {
      memoryBlobFallback.set(key, item);
      return item;
    }
    return null;
  } catch (err) {
    blobStorageDegraded = true;
    console.warn(
      "[workspace-db] IndexedDB blob read failed/timed out, using memory fallback:",
      err
    );
    return memoryBlobFallback.get(key) ?? null;
  }
}

export async function deleteMediaBlob(key: string): Promise<void> {
  if (!isBrowser()) return;
  memoryBlobFallback.delete(key);
  if (blobStorageDegraded) return;

  try {
    await withStorageTimeout(
      getBlobStore().removeItem(key),
      STORAGE_READ_TIMEOUT_MS,
      `deleteMediaBlob:${key}`
    );
  } catch (err) {
    console.warn("[workspace-db] Failed to delete media blob:", err);
  }
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const cleaned = base64.includes(",") ? base64.split(",")[1] ?? "" : base64;
  const byteChars = atob(cleaned);
  const chunkSize = 8192;
  const byteArrays: BlobPart[] = [];

  for (let offset = 0; offset < byteChars.length; offset += chunkSize) {
    const slice = byteChars.slice(offset, offset + chunkSize);
    const byteNumbers = new Array<number>(slice.length);
    for (let i = 0; i < slice.length; i++) {
      byteNumbers[i] = slice.charCodeAt(i);
    }
    byteArrays.push(new Uint8Array(byteNumbers));
  }

  return new Blob(byteArrays, { type: mimeType });
}

export async function clearEntireWorkspace(): Promise<void> {
  if (!isBrowser()) return;
  memoryMetaFallback.clear();
  memoryBlobFallback.clear();

  const tasks: Promise<unknown>[] = [];
  if (!metaStorageDegraded) {
    tasks.push(
      withStorageTimeout(
        getMetaStore().clear(),
        STORAGE_READ_TIMEOUT_MS,
        "clearMeta"
      ).catch(() => {})
    );
  }
  if (!blobStorageDegraded) {
    tasks.push(
      withStorageTimeout(
        getBlobStore().clear(),
        STORAGE_READ_TIMEOUT_MS,
        "clearBlobs"
      ).catch(() => {})
    );
  }
  await Promise.all(tasks);
}

export async function getStorageStats(): Promise<{
  blobCount: number;
  estimatedBytes: number;
}> {
  if (!isBrowser()) {
    return { blobCount: 0, estimatedBytes: 0 };
  }

  if (blobStorageDegraded) {
    let estimatedBytes = 0;
    for (const blob of memoryBlobFallback.values()) {
      estimatedBytes += blob.size;
    }
    return { blobCount: memoryBlobFallback.size, estimatedBytes };
  }

  let blobCount = 0;
  let estimatedBytes = 0;

  try {
    await withStorageTimeout(
      getBlobStore().iterate<Blob, void>((value) => {
        blobCount += 1;
        if (value instanceof Blob) {
          estimatedBytes += value.size;
        }
      }),
      STORAGE_READ_TIMEOUT_MS,
      "getStorageStats"
    );
    return { blobCount, estimatedBytes };
  } catch (err) {
    blobStorageDegraded = true;
    console.warn("[workspace-db] Storage stats timed out, using memory stats:", err);
    let fallbackBytes = 0;
    for (const blob of memoryBlobFallback.values()) {
      fallbackBytes += blob.size;
    }
    return { blobCount: memoryBlobFallback.size, estimatedBytes: fallbackBytes };
  }
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}
