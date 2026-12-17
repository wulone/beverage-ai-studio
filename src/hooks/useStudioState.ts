"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  clearEntireWorkspace,
  deleteMediaBlob,
  getStorageStats,
  loadMediaBlob,
  loadWorkspaceState,
  saveMediaBlob,
  saveWorkspaceState,
} from "@/lib/storage/workspace-db";
import type {
  MasterVariant,
  StudioStep,
  StudioWorkspaceState,
  UploadedBeverageItem,
} from "@/types/studio";

export type SaveStatus = "restoring" | "saving" | "saved";

export interface StorageStats {
  blobCount: number;
  estimatedBytes: number;
}

export function createInitialWorkspaceState(): StudioWorkspaceState {
  return {
    activeStep: 1,
    items: [],
    activeItemId: null,
    drinkName: "",
    ingredients: "",
    nameSuggestions: [],
    namePrompt: null,
    atmosphereInput: "",
    temperature: "auto",
    atmospherePrompt: null,
    includeMarketingCopy: false,
    copyInputZhTW: "",
    copyPrompt: null,
    variants: [],
    selectedVariantId: null,
    masterLocked: false,
    revisionInput: "",
    video: null,
    exportProgress: [],
    updatedAt: new Date().toISOString(),
  };
}

function generateId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function readImageDimensions(
  file: Blob
): Promise<{ width?: number; height?: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const dims = { width: img.naturalWidth, height: img.naturalHeight };
      URL.revokeObjectURL(url);
      resolve(dims);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({});
    };
    img.src = url;
  });
}

function collectReferencedBlobKeys(state: StudioWorkspaceState): string[] {
  const keys = new Set<string>();
  for (const item of state.items) {
    if (item.rawBlobKey) keys.add(item.rawBlobKey);
    if (item.cutoutBlobKey) keys.add(item.cutoutBlobKey);
    if (item.pendingCutoutRevision?.candidateBlobKey) {
      keys.add(item.pendingCutoutRevision.candidateBlobKey);
    }
  }
  for (const variant of state.variants) {
    if (variant.imageBlobKey) keys.add(variant.imageBlobKey);
  }
  if (state.video?.videoBlobKey) {
    keys.add(state.video.videoBlobKey);
  }
  return Array.from(keys);
}

export function useStudioState() {
  const [state, setState] = useState<StudioWorkspaceState>(
    createInitialWorkspaceState
  );
  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("restoring");
  const [storageStats, setStorageStats] = useState<StorageStats>({
    blobCount: 0,
    estimatedBytes: 0,
  });

  const hydratedRef = useRef(false);
  const blobUrlsRef = useRef<Record<string, string>>({});
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const revokeAllUrls = useCallback((map: Record<string, string>) => {
    for (const url of Object.values(map)) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore already-revoked object URLs
      }
    }
  }, []);

  const refreshStorageStats = useCallback(async () => {
    try {
      const stats = await getStorageStats();
      setStorageStats(stats);
    } catch {
      // Ignore storage stats read errors
    }
  }, []);

  // Hydrate full workspace metadata and all referenced binary blobs on mount
  useEffect(() => {
    let cancelled = false;

    async function restore() {
      setSaveStatus("restoring");
      try {
        const saved = await loadWorkspaceState();
        if (cancelled) return;

        if (saved) {
          // Recover gracefully if page was refreshed mid-request
          const sanitizedItems: UploadedBeverageItem[] = (saved.items ?? []).map(
            (item) => ({
              ...item,
              cutoutStatus:
                item.cutoutStatus === "processing" ? "idle" : item.cutoutStatus,
            })
          );

          const sanitizedVideo = saved.video
            ? {
                ...saved.video,
                status:
                  saved.video.status === "generating"
                    ? ("idle" as const)
                    : saved.video.status,
              }
            : null;

          const restoredState: StudioWorkspaceState = {
            ...createInitialWorkspaceState(),
            ...saved,
            items: sanitizedItems,
            video: sanitizedVideo,
          };

          const keys = collectReferencedBlobKeys(restoredState);
          const restoredUrls: Record<string, string> = {};

          await Promise.all(
            keys.map(async (key) => {
              const blob = await loadMediaBlob(key);
              if (blob && !cancelled) {
                restoredUrls[key] = URL.createObjectURL(blob);
              }
            })
          );

          if (cancelled) {
            revokeAllUrls(restoredUrls);
            return;
          }

          blobUrlsRef.current = restoredUrls;
          setBlobUrls(restoredUrls);
          setState(restoredState);
        }

        await refreshStorageStats();
      } catch (err) {
        console.error("Failed to restore studio workspace from IndexedDB:", err);
      } finally {
        if (!cancelled) {
          hydratedRef.current = true;
          setSaveStatus("saved");
        }
      }
    }

    restore();

    return () => {
      cancelled = true;
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
      revokeAllUrls(blobUrlsRef.current);
      blobUrlsRef.current = {};
    };
  }, [refreshStorageStats, revokeAllUrls]);

  // Auto-save serializable metadata whenever state changes post-hydration
  useEffect(() => {
    if (!hydratedRef.current) return;

    setSaveStatus("saving");
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = setTimeout(async () => {
      try {
        await saveWorkspaceState({
          ...state,
          updatedAt: new Date().toISOString(),
        });
        setSaveStatus("saved");
      } catch (err) {
        console.error("Failed to auto-save workspace metadata:", err);
        setSaveStatus("saved");
      }
    }, 220);

    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, [state]);

  const updateState = useCallback(
    (
      updater:
        | Partial<StudioWorkspaceState>
        | ((prev: StudioWorkspaceState) => StudioWorkspaceState)
    ) => {
      setState((prev) => {
        const next =
          typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
        return {
          ...next,
          updatedAt: new Date().toISOString(),
        };
      });
    },
    []
  );

  const setActiveStep = useCallback(
    (step: StudioStep) => {
      updateState({ activeStep: step });
    },
    [updateState]
  );

  const storeBlob = useCallback(
    async (key: string, blob: Blob): Promise<string> => {
      await saveMediaBlob(key, blob);
      const nextUrl = URL.createObjectURL(blob);

      setBlobUrls((prev) => {
        const existing = prev[key];
        if (existing) {
          try {
            URL.revokeObjectURL(existing);
          } catch {
            // ignore
          }
        }
        const next = { ...prev, [key]: nextUrl };
        blobUrlsRef.current = next;
        return next;
      });

      void refreshStorageStats();
      return nextUrl;
    },
    [refreshStorageStats]
  );

  const removeBlob = useCallback(
    async (key: string): Promise<void> => {
      await deleteMediaBlob(key);
      setBlobUrls((prev) => {
        const existing = prev[key];
        if (existing) {
          try {
            URL.revokeObjectURL(existing);
          } catch {
            // ignore
          }
        }
        const next = { ...prev };
        delete next[key];
        blobUrlsRef.current = next;
        return next;
      });
      void refreshStorageStats();
    },
    [refreshStorageStats]
  );

  const getBlob = useCallback(async (key: string): Promise<Blob | null> => {
    return loadMediaBlob(key);
  }, []);

  const addUploadedFiles = useCallback(
    async (files: File[]): Promise<UploadedBeverageItem[]> => {
      const imageFiles = files.filter((f) => f.type.startsWith("image/"));
      if (imageFiles.length === 0) return [];

      const createdItems: UploadedBeverageItem[] = [];

      for (const file of imageFiles) {
        const id = generateId("bev");
        const rawBlobKey = `raw:${id}`;
        const dims = await readImageDimensions(file);
        await storeBlob(rawBlobKey, file);

        createdItems.push({
          id,
          fileName: file.name,
          mimeType: file.type || "image/png",
          rawBlobKey,
          cutoutStatus: "idle",
          width: dims.width,
          height: dims.height,
        });
      }

      updateState((prev) => {
        const nextItems = [...prev.items, ...createdItems];
        const nextActiveId = prev.activeItemId ?? createdItems[0]?.id ?? null;
        return {
          ...prev,
          items: nextItems,
          activeItemId: nextActiveId,
        };
      });

      return createdItems;
    },
    [storeBlob, updateState]
  );

  const updateItem = useCallback(
    (id: string, patch: Partial<UploadedBeverageItem>) => {
      updateState((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === id ? { ...item, ...patch } : item
        ),
      }));
    },
    [updateState]
  );

  const removeUploadedItem = useCallback(
    async (id: string) => {
      const target = state.items.find((i) => i.id === id);
      if (target) {
        await removeBlob(target.rawBlobKey);
        if (target.cutoutBlobKey) {
          await removeBlob(target.cutoutBlobKey);
        }
        if (target.pendingCutoutRevision?.candidateBlobKey) {
          await removeBlob(target.pendingCutoutRevision.candidateBlobKey);
        }
      }

      updateState((prev) => {
        const remaining = prev.items.filter((i) => i.id !== id);
        const nextActive =
          prev.activeItemId === id ? (remaining[0]?.id ?? null) : prev.activeItemId;
        return {
          ...prev,
          items: remaining,
          activeItemId: nextActive,
        };
      });
    },
    [removeBlob, state.items, updateState]
  );

  const clearWorkspace = useCallback(async () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    setSaveStatus("saving");
    await clearEntireWorkspace();
    revokeAllUrls(blobUrlsRef.current);
    blobUrlsRef.current = {};
    setBlobUrls({});
    setStorageStats({ blobCount: 0, estimatedBytes: 0 });
    const fresh = createInitialWorkspaceState();
    setState(fresh);
    setSaveStatus("saved");
  }, [revokeAllUrls]);

  const activeItem: UploadedBeverageItem | null = useMemo(() => {
    if (state.items.length === 0) return null;
    return (
      state.items.find((i) => i.id === state.activeItemId) ??
      state.items[0] ??
      null
    );
  }, [state.activeItemId, state.items]);

  const selectedVariant: MasterVariant | null = useMemo(() => {
    if (!state.selectedVariantId) return null;
    return (
      state.variants.find((v) => v.id === state.selectedVariantId) ?? null
    );
  }, [state.selectedVariantId, state.variants]);

  return {
    state,
    blobUrls,
    saveStatus,
    storageStats,
    isRestoring: saveStatus === "restoring",
    activeItem,
    selectedVariant,
    updateState,
    setActiveStep,
    storeBlob,
    removeBlob,
    getBlob,
    addUploadedFiles,
    updateItem,
    removeUploadedItem,
    clearWorkspace,
    refreshStorageStats,
  };
}

export type StudioController = ReturnType<typeof useStudioState>;
