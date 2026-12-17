"use client";

import localforage from "localforage";
import type { AnnouncementWorkspaceState } from "@/types/announcement";
import type { StudioWorkspaceState } from "@/types/studio";

const DB_NAME = "beverage-ai-studio";
const WORKSPACE_META_KEY = "workspace_state_v1";
const ANNOUNCEMENT_META_KEY = "announcement_state_v1";

let metaStoreInstance: LocalForage | null = null;
let blobStoreInstance: LocalForage | null = null;

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function getMetaStore(): LocalForage {
  if (!metaStoreInstance) {
    metaStoreInstance = localforage.createInstance({
      driver: localforage.INDEXEDDB,
      name: DB_NAME,
      storeName: "workspace_meta",
      description: "Beverage AI Studio serializable workspace state",
    });
  }
  return metaStoreInstance;
}

function getBlobStore(): LocalForage {
  if (!blobStoreInstance) {
    blobStoreInstance = localforage.createInstance({
      driver: localforage.INDEXEDDB,
      name: DB_NAME,
      storeName: "media_blobs",
      description: "Beverage AI Studio binary media blobs (raw, 4K cutouts, masters, video)",
    });
  }
  return blobStoreInstance;
}

export async function saveWorkspaceState(
  state: StudioWorkspaceState
): Promise<void> {
  if (!isBrowser()) return;
  await getMetaStore().setItem<StudioWorkspaceState>(WORKSPACE_META_KEY, state);
}

export async function loadWorkspaceState(): Promise<StudioWorkspaceState | null> {
  if (!isBrowser()) return null;
  const saved = await getMetaStore().getItem<StudioWorkspaceState>(
    WORKSPACE_META_KEY
  );
  return saved ?? null;
}

export async function saveAnnouncementState(
  state: AnnouncementWorkspaceState
): Promise<void> {
  if (!isBrowser()) return;
  await getMetaStore().setItem<AnnouncementWorkspaceState>(
    ANNOUNCEMENT_META_KEY,
    state
  );
}

export async function loadAnnouncementState(): Promise<AnnouncementWorkspaceState | null> {
  if (!isBrowser()) return null;
  const saved = await getMetaStore().getItem<AnnouncementWorkspaceState>(
    ANNOUNCEMENT_META_KEY
  );
  return saved ?? null;
}

export async function saveMediaBlob(key: string, blob: Blob): Promise<void> {
  if (!isBrowser()) return;
  await getBlobStore().setItem<Blob>(key, blob);
}

export async function loadMediaBlob(key: string): Promise<Blob | null> {
  if (!isBrowser()) return null;
  const item = await getBlobStore().getItem<Blob>(key);
  return item instanceof Blob ? item : null;
}

export async function deleteMediaBlob(key: string): Promise<void> {
  if (!isBrowser()) return;
  await getBlobStore().removeItem(key);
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
  await Promise.all([getMetaStore().clear(), getBlobStore().clear()]);
}

export async function getStorageStats(): Promise<{
  blobCount: number;
  estimatedBytes: number;
}> {
  if (!isBrowser()) {
    return { blobCount: 0, estimatedBytes: 0 };
  }

  let blobCount = 0;
  let estimatedBytes = 0;

  await getBlobStore().iterate<Blob, void>((value) => {
    blobCount += 1;
    if (value instanceof Blob) {
      estimatedBytes += value.size;
    }
  });

  return { blobCount, estimatedBytes };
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
