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
  ListProjectsResponse,
  MasterVariant,
  SavedProjectDetailResponse,
  SavedProjectSummary,
  SavedProjectSyncTrigger,
  SaveProjectResponse,
  StudioStep,
  StudioWorkspaceState,
  UploadedBeverageItem,
} from "@/types/studio";

export type SaveStatus = "restoring" | "saving" | "saved";
export type VpsSyncStatus = "idle" | "syncing" | "synced" | "error";

export interface StorageStats {
  blobCount: number;
  estimatedBytes: number;
}

export function createInitialWorkspaceState(): StudioWorkspaceState {
  return {
    projectId: undefined,
    projectCreatedAt: undefined,
    projectLastSyncedAt: undefined,
    activeStep: 1,
    productCategory: "auto",
    detectedProductCategory: undefined,
    items: [],
    activeItemId: null,
    drinkName: "",
    drinkNameEn: "",
    drinkNameEs: "",
    drinkNameZhTW: "",
    ingredients: "",
    nameSuggestions: [],
    namePrompt: null,
    atmosphereInput: "",
    temperature: "auto",
    atmospherePrompt: null,
    selectedBrandMotifs: [],
    includeMarketingCopy: false,
    posterLanguage: "en",
    copyInputZhTW: "",
    copyPrompt: null,
    variants: [],
    selectedVariantId: null,
    masterLocked: false,
    revisionInput: "",
    stampBrandLogo: false,
    brandLogoCorner: "top-right",
    brandLogoVariant: "primary",
    brandLogoLayout: "vertical",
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
    if (variant.rawImageBlobKey) keys.add(variant.rawImageBlobKey);
  }
  if (state.video?.videoBlobKey) {
    keys.add(state.video.videoBlobKey);
  }
  return Array.from(keys);
}

async function fetchBlobFromUrl(url: string): Promise<Blob | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return blob.size > 0 ? blob : null;
  } catch {
    return null;
  }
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

  // VPS File-System Archive state
  const [savedProjects, setSavedProjects] = useState<SavedProjectSummary[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(false);
  const [vpsSyncStatus, setVpsSyncStatus] = useState<VpsSyncStatus>("idle");
  const [vpsSyncError, setVpsSyncError] = useState<string | null>(null);

  const hydratedRef = useRef(false);
  const stateRef = useRef<StudioWorkspaceState>(state);
  const blobUrlsRef = useRef<Record<string, string>>({});
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncInFlightRef = useRef(false);
  const syncedBlobsRef = useRef<{ projectId: string | null; keys: Set<string> }>({
    projectId: null,
    keys: new Set<string>(),
  });

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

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

  const refreshProjects = useCallback(async () => {
    setIsLoadingProjects(true);
    try {
      const res = await fetch("/api/projects", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as ListProjectsResponse;
      setSavedProjects(Array.isArray(data.projects) ? data.projects : []);
    } catch (err) {
      console.error("Failed to fetch saved VPS projects:", err);
    } finally {
      setIsLoadingProjects(false);
    }
  }, []);

  // Load saved VPS projects count on mount
  useEffect(() => {
    let cancelled = false;
    async function loadInitialProjects() {
      try {
        const res = await fetch("/api/projects", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as ListProjectsResponse;
        if (!cancelled && Array.isArray(data.projects)) {
          setSavedProjects(data.projects);
        }
      } catch (err) {
        console.error("Failed to fetch saved VPS projects:", err);
      }
    }
    void loadInitialProjects();
    return () => {
      cancelled = true;
    };
  }, []);

  // Hydrate full workspace metadata and all referenced binary blobs on mount
  useEffect(() => {
    let cancelled = false;
    let settled = false;

    // Hard safety net: never leave iPad/Safari users stuck on the loading screen
    // even if a browser storage API stalls unexpectedly.
    const safetyTimer = setTimeout(() => {
      if (!cancelled && !settled) {
        settled = true;
        hydratedRef.current = true;
        setSaveStatus("saved");
      }
    }, 4500);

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
          stateRef.current = restoredState;
          setState(restoredState);
        }
      } catch (err) {
        console.error("Failed to restore studio workspace from IndexedDB:", err);
      } finally {
        clearTimeout(safetyTimer);
        if (!cancelled) {
          settled = true;
          hydratedRef.current = true;
          setSaveStatus("saved");
          // Compute storage stats after UI is interactive so blob iteration never blocks first paint
          void refreshStorageStats();
        }
      }
    }

    restore();

    return () => {
      cancelled = true;
      clearTimeout(safetyTimer);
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
        const stamped = {
          ...next,
          updatedAt: new Date().toISOString(),
        };
        stateRef.current = stamped;
        return stamped;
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
      syncedBlobsRef.current.keys.delete(key);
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

      // Rule 2 Guardrail: Capture all previous project blob keys so stale previews,
      // old cutouts, old master variants, and old videos are purged cleanly when a
      // new image is uploaded.
      const staleBlobKeys = collectReferencedBlobKeys(stateRef.current);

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

      const freshKeys = new Set(createdItems.map((item) => item.rawBlobKey));

      // Synchronously reset all previous project cached state (old drink names, old
      // ingredient tags, old prompts, old variants, old video, old export progress)
      // and immediately activate the newly uploaded image so Step 1 ACTIVE HERO BEVERAGE
      // and Step 2 VISUAL REFERENCE update instantaneously.
      const prevSnapshot = stateRef.current;
      const cleanBase = createInitialWorkspaceState();
      const nextFreshState: StudioWorkspaceState = {
        ...cleanBase,
        activeStep: prevSnapshot.activeStep,
        productCategory: prevSnapshot.productCategory ?? "auto",
        posterLanguage: prevSnapshot.posterLanguage ?? "en",
        includeMarketingCopy: prevSnapshot.includeMarketingCopy,
        selectedBrandMotifs: prevSnapshot.selectedBrandMotifs ?? [],
        stampBrandLogo: prevSnapshot.stampBrandLogo ?? false,
        brandLogoCorner: prevSnapshot.brandLogoCorner ?? "top-right",
        brandLogoVariant: prevSnapshot.brandLogoVariant ?? "primary",
        brandLogoLayout: prevSnapshot.brandLogoLayout ?? "vertical",
        items: createdItems,
        activeItemId: createdItems[0]?.id ?? null,
        updatedAt: new Date().toISOString(),
      };

      stateRef.current = nextFreshState;
      updateState(nextFreshState);

      syncedBlobsRef.current = { projectId: null, keys: new Set<string>() };
      setVpsSyncStatus("idle");
      setVpsSyncError(null);

      // Persist clean reset immediately to IndexedDB so reloading never resurrects old state
      void saveWorkspaceState(nextFreshState);

      // Purge stale blobs & revoke old object URLs in the background
      const keysToPurge = staleBlobKeys.filter((k) => !freshKeys.has(k));
      if (keysToPurge.length > 0) {
        void Promise.all(keysToPurge.map((key) => removeBlob(key)));
      }

      return createdItems;
    },
    [removeBlob, storeBlob, updateState]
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
      const target = stateRef.current.items.find((i) => i.id === id);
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
    [removeBlob, updateState]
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
    stateRef.current = fresh;
    setState(fresh);
    syncedBlobsRef.current = { projectId: null, keys: new Set<string>() };
    setVpsSyncStatus("idle");
    setVpsSyncError(null);
    setSaveStatus("saved");
  }, [revokeAllUrls]);

  /**
   * Syncs the active workspace snapshot (all prompts + new/changed binary blobs from IndexedDB)
   * to the VPS local file-system archive (`data/saved-projects/[projectId]/`).
   * Deduplicates hero files and skips unchanged already-synced blobs so incremental
   * auto-syncs stay fast and compact on VPS deployments behind Nginx.
   */
  const syncProjectToVps = useCallback(
    async (
      trigger: SavedProjectSyncTrigger = "manual",
      stateOverride?: Partial<StudioWorkspaceState>
    ): Promise<SaveProjectResponse | null> => {
      if (syncInFlightRef.current && trigger !== "manual") {
        return null;
      }

      syncInFlightRef.current = true;
      setVpsSyncStatus("syncing");
      setVpsSyncError(null);

      try {
        const snapshot: StudioWorkspaceState = {
          ...stateRef.current,
          ...(stateOverride ?? {}),
        };

        const heroItem =
          snapshot.items.find((i) => i.id === snapshot.activeItemId) ??
          snapshot.items[0] ??
          null;
        const heroVariant =
          snapshot.variants.find((v) => v.id === snapshot.selectedVariantId) ??
          snapshot.variants[0] ??
          null;

        const sameProjectSynced =
          Boolean(snapshot.projectId) &&
          syncedBlobsRef.current.projectId === snapshot.projectId
            ? syncedBlobsRef.current.keys
            : new Set<string>();
        const uploadedThisSync = new Set<string>();

        const shouldUploadKey = (blobKey?: string): blobKey is string => {
          if (!blobKey) return false;
          return !sameProjectSynced.has(blobKey);
        };

        const formData = new FormData();
        formData.append("trigger", trigger);
        formData.append(
          "metadata",
          JSON.stringify({
            id: snapshot.projectId,
            trigger,
            drinkName: snapshot.drinkName,
            ingredients: snapshot.ingredients,
            activeStep: snapshot.activeStep,
            activeItemId: heroItem?.id ?? snapshot.activeItemId,
            items: snapshot.items.map((item) => ({
              ...item,
              pendingCutoutRevision: undefined,
            })),
            nameSuggestions: snapshot.nameSuggestions,
            namePrompt: snapshot.namePrompt,
            atmosphereInput: snapshot.atmosphereInput,
            temperature: snapshot.temperature,
            atmospherePrompt: snapshot.atmospherePrompt,
            includeMarketingCopy: snapshot.includeMarketingCopy,
            copyInputZhTW: snapshot.copyInputZhTW,
            marketingCopy: snapshot.copyPrompt,
            variants: snapshot.variants,
            selectedVariantId: heroVariant?.id ?? snapshot.selectedVariantId,
            masterLocked: snapshot.masterLocked,
            revisionInput: snapshot.revisionInput,
            video: snapshot.video,
            exportProgress: snapshot.exportProgress,
          })
        );

        // Attach hero raw image, 4K cutout, 4K master graphic, and 5s video (deduplicated)
        if (heroItem && shouldUploadKey(heroItem.rawBlobKey)) {
          const rawBlob = await loadMediaBlob(heroItem.rawBlobKey);
          if (rawBlob) {
            formData.append(
              "rawImage",
              new File([rawBlob], heroItem.fileName || "raw-image.png", {
                type: rawBlob.type || heroItem.mimeType || "image/png",
              })
            );
            uploadedThisSync.add(heroItem.rawBlobKey);
          }
        }

        if (heroItem && shouldUploadKey(heroItem.cutoutBlobKey)) {
          const cutoutBlob = await loadMediaBlob(heroItem.cutoutBlobKey);
          if (cutoutBlob) {
            formData.append(
              "cutoutImage4K",
              new File([cutoutBlob], "cutout-4k.png", {
                type: cutoutBlob.type || "image/png",
              })
            );
            uploadedThisSync.add(heroItem.cutoutBlobKey);
          }
        }

        if (heroVariant && shouldUploadKey(heroVariant.imageBlobKey)) {
          const masterBlob = await loadMediaBlob(heroVariant.imageBlobKey);
          if (masterBlob) {
            formData.append(
              "masterGraphic4K",
              new File([masterBlob], "master-4k.png", {
                type: masterBlob.type || "image/png",
              })
            );
            uploadedThisSync.add(heroVariant.imageBlobKey);
          }
        }

        if (
          snapshot.video?.status === "done" &&
          shouldUploadKey(snapshot.video.videoBlobKey)
        ) {
          const videoBlob = await loadMediaBlob(snapshot.video.videoBlobKey);
          if (videoBlob) {
            formData.append(
              "videoFile",
              new File([videoBlob], "video.mp4", {
                type: videoBlob.type || snapshot.video.mimeType || "video/mp4",
              })
            );
            uploadedThisSync.add(snapshot.video.videoBlobKey);
          }
        }

        // Attach non-hero generated variants (hero variant is linked to master-4k.png server-side)
        for (const variant of snapshot.variants) {
          if (heroVariant && variant.id === heroVariant.id) continue;
          if (!shouldUploadKey(variant.imageBlobKey)) continue;
          const vBlob = await loadMediaBlob(variant.imageBlobKey);
          if (vBlob) {
            formData.append(
              `variant:${variant.id}`,
              new File([vBlob], `${variant.id}.png`, {
                type: vBlob.type || "image/png",
              })
            );
            uploadedThisSync.add(variant.imageBlobKey);
          }
        }

        // Attach additional batch items (hero item is linked to raw-image / cutout-4k.png server-side)
        for (const item of snapshot.items) {
          if (heroItem && item.id === heroItem.id) continue;
          if (shouldUploadKey(item.rawBlobKey)) {
            const rBlob = await loadMediaBlob(item.rawBlobKey);
            if (rBlob) {
              formData.append(
                `itemRaw:${item.id}`,
                new File([rBlob], item.fileName || `${item.id}_raw.png`, {
                  type: rBlob.type || item.mimeType || "image/png",
                })
              );
              uploadedThisSync.add(item.rawBlobKey);
            }
          }
          if (shouldUploadKey(item.cutoutBlobKey)) {
            const cBlob = await loadMediaBlob(item.cutoutBlobKey);
            if (cBlob) {
              formData.append(
                `itemCutout:${item.id}`,
                new File([cBlob], `${item.id}_cutout.png`, {
                  type: cBlob.type || "image/png",
                })
              );
              uploadedThisSync.add(item.cutoutBlobKey);
            }
          }
        }

        const res = await fetch("/api/projects", {
          method: "POST",
          body: formData,
        });

        if (!res.ok) {
          const errPayload = (await res.json().catch(() => null)) as
            | { error?: string; details?: string }
            | null;
          throw new Error(
            errPayload?.details ||
              errPayload?.error ||
              `Failed to sync project (HTTP ${res.status}).`
          );
        }

        const saved = (await res.json()) as SaveProjectResponse;
        const mergedSyncedKeys = new Set(sameProjectSynced);
        for (const k of uploadedThisSync) {
          mergedSyncedKeys.add(k);
        }
        syncedBlobsRef.current = {
          projectId: saved.project.id,
          keys: mergedSyncedKeys,
        };

        updateState({
          projectId: saved.project.id,
          projectCreatedAt: saved.project.createdAt,
          projectLastSyncedAt: saved.project.updatedAt,
        });

        setSavedProjects((prev) => {
          const filtered = prev.filter((p) => p.id !== saved.project.id);
          return [saved.project, ...filtered];
        });
        setVpsSyncStatus("synced");
        return saved;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to save project to VPS.";
        setVpsSyncError(message);
        setVpsSyncStatus("error");
        return null;
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [updateState]
  );

  /**
   * Loads a saved VPS project (`GET /api/projects/[id]`), downloads all saved
   * media files into local IndexedDB, and restores the full React studio state.
   */
  const loadProjectFromVps = useCallback(
    async (projectId: string): Promise<void> => {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as
          | { error?: string }
          | null;
        throw new Error(
          errBody?.error || `Failed to load project (HTTP ${res.status}).`
        );
      }

      const detail = (await res.json()) as SavedProjectDetailResponse;
      const { project, assetUrls } = detail;

      // Clear current IndexedDB workspace before hydrating restored project blobs
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
      await clearEntireWorkspace();
      revokeAllUrls(blobUrlsRef.current);

      const nextUrls: Record<string, string> = {};
      const persistRestoredBlob = async (key: string, blob: Blob) => {
        await saveMediaBlob(key, blob);
        nextUrls[key] = URL.createObjectURL(blob);
      };

      // 1. Restore uploaded batch items (or synthesize hero item from primary URLs)
      let restoredItems: UploadedBeverageItem[] = [];
      if (project.items && project.items.length > 0) {
        restoredItems = await Promise.all(
          project.items.map(async (item) => {
            const urls = assetUrls.itemUrls?.[item.id];
            const isHero =
              item.id === project.activeItemId || project.items.length === 1;
            const rawUrl =
              urls?.rawUrl || (isHero ? assetUrls.rawImageUrl : null);
            const cutoutUrl =
              urls?.cutoutUrl || (isHero ? assetUrls.cutoutImage4KUrl : null);

            const rawBlobKey = item.rawBlobKey || `raw:${item.id}`;
            if (rawUrl) {
              const rawBlob = await fetchBlobFromUrl(rawUrl);
              if (rawBlob) {
                await persistRestoredBlob(rawBlobKey, rawBlob);
              }
            }

            let cutoutBlobKey = item.cutoutBlobKey;
            let cutoutStatus = item.cutoutStatus;
            if (cutoutUrl) {
              const cutoutBlob = await fetchBlobFromUrl(cutoutUrl);
              if (cutoutBlob) {
                cutoutBlobKey = cutoutBlobKey || `cutout:${item.id}`;
                await persistRestoredBlob(cutoutBlobKey, cutoutBlob);
                cutoutStatus = "done";
              }
            } else if (cutoutStatus === "processing") {
              cutoutStatus = "idle";
            }

            return {
              ...item,
              rawBlobKey,
              cutoutBlobKey,
              cutoutStatus,
              pendingCutoutRevision: undefined,
            };
          })
        );
      } else if (assetUrls.rawImageUrl || assetUrls.cutoutImage4KUrl) {
        const synthId = generateId("bev");
        const rawBlobKey = `raw:${synthId}`;
        const cutoutBlobKey = assetUrls.cutoutImage4KUrl
          ? `cutout:${synthId}`
          : undefined;

        const rawUrl = assetUrls.rawImageUrl || assetUrls.cutoutImage4KUrl;
        if (rawUrl) {
          const blob = await fetchBlobFromUrl(rawUrl);
          if (blob) await persistRestoredBlob(rawBlobKey, blob);
        }
        if (assetUrls.cutoutImage4KUrl && cutoutBlobKey) {
          const cBlob = await fetchBlobFromUrl(assetUrls.cutoutImage4KUrl);
          if (cBlob) await persistRestoredBlob(cutoutBlobKey, cBlob);
        }

        restoredItems = [
          {
            id: synthId,
            fileName: `${project.drinkName || "beverage"}.png`,
            mimeType: "image/png",
            rawBlobKey,
            cutoutBlobKey,
            cutoutStatus: cutoutBlobKey ? "done" : "idle",
          },
        ];
      }

      // 2. Restore Master Graphic variants (or synthesize 1 variant from masterGraphic4KUrl)
      let restoredVariants: MasterVariant[] = [];
      if (project.variants && project.variants.length > 0) {
        const loadedVariants: MasterVariant[] = [];
        for (const variant of project.variants) {
          const isSelected =
            variant.id === project.selectedVariantId ||
            project.variants.length === 1;
          const vUrl =
            assetUrls.variantUrls?.[variant.id] ||
            (isSelected ? assetUrls.masterGraphic4KUrl : null);
          if (!vUrl) continue;
          const vBlob = await fetchBlobFromUrl(vUrl);
          if (!vBlob) continue;
          const imageBlobKey = variant.imageBlobKey || `variant:${variant.id}`;
          await persistRestoredBlob(imageBlobKey, vBlob);
          loadedVariants.push({ ...variant, imageBlobKey });
        }
        restoredVariants = loadedVariants;
      } else if (assetUrls.masterGraphic4KUrl) {
        const mBlob = await fetchBlobFromUrl(assetUrls.masterGraphic4KUrl);
        if (mBlob) {
          const id = `v1_restored`;
          const imageBlobKey = `variant:${id}`;
          await persistRestoredBlob(imageBlobKey, mBlob);
          restoredVariants = [
            {
              id,
              variantIndex: 1,
              styleLabel: "Restored 4K Master",
              styleLabelZhTW: "已還原 4K 主圖",
              imageBlobKey,
              promptEn: project.atmospherePrompt?.en || "",
              createdAt: project.updatedAt,
            },
          ];
        }
      }

      // 3. Restore 5-second HD video if archived
      let restoredVideo = project.video;
      if (assetUrls.videoUrl) {
        const vidBlob = await fetchBlobFromUrl(assetUrls.videoUrl);
        if (vidBlob) {
          const videoBlobKey = restoredVideo?.videoBlobKey || "video:main";
          await persistRestoredBlob(videoBlobKey, vidBlob);
          restoredVideo = {
            aspectRatio: restoredVideo?.aspectRatio ?? "16:9",
            videoBlobKey,
            mimeType: vidBlob.type || restoredVideo?.mimeType || "video/mp4",
            promptEn: restoredVideo?.promptEn || "",
            status: "done",
            durationSeconds: restoredVideo?.durationSeconds ?? 5,
          };
        }
      } else if (restoredVideo?.status === "generating") {
        restoredVideo = { ...restoredVideo, status: "idle" };
      }

      const resolvedActiveItemId =
        restoredItems.find((i) => i.id === project.activeItemId)?.id ??
        restoredItems[0]?.id ??
        null;
      const resolvedSelectedVariantId =
        restoredVariants.find((v) => v.id === project.selectedVariantId)?.id ??
        restoredVariants[0]?.id ??
        null;

      const restoredState: StudioWorkspaceState = {
        ...createInitialWorkspaceState(),
        projectId: project.id,
        projectCreatedAt: project.createdAt,
        projectLastSyncedAt: project.updatedAt,
        activeStep: project.activeStep || (restoredVariants.length > 0 ? 5 : 1),
        items: restoredItems,
        activeItemId: resolvedActiveItemId,
        drinkName: project.drinkName || "",
        ingredients: project.ingredients || "",
        nameSuggestions: project.nameSuggestions || [],
        namePrompt: project.namePrompt ?? null,
        atmosphereInput: project.atmosphereInput || "",
        temperature: project.temperature || "auto",
        atmospherePrompt: project.atmospherePrompt ?? null,
        includeMarketingCopy: Boolean(project.includeMarketingCopy),
        copyInputZhTW: project.copyInputZhTW || "",
        copyPrompt: project.marketingCopy ?? null,
        variants: restoredVariants,
        selectedVariantId: resolvedSelectedVariantId,
        masterLocked:
          Boolean(project.masterLocked) && Boolean(resolvedSelectedVariantId),
        revisionInput: project.revisionInput || "",
        video: restoredVideo ?? null,
        exportProgress: project.exportProgress || [],
        updatedAt: new Date().toISOString(),
      };

      blobUrlsRef.current = nextUrls;
      setBlobUrls(nextUrls);
      stateRef.current = restoredState;
      setState(restoredState);
      syncedBlobsRef.current = {
        projectId: project.id,
        keys: new Set(Object.keys(nextUrls)),
      };
      await saveWorkspaceState(restoredState);
      await refreshStorageStats();
      setVpsSyncStatus("synced");
      setVpsSyncError(null);
    },
    [refreshStorageStats, revokeAllUrls]
  );

  /**
   * Deletes a saved project directory from the VPS disk (`DELETE /api/projects/[id]`).
   */
  const deleteProjectFromVps = useCallback(
    async (projectId: string): Promise<void> => {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as
          | { error?: string }
          | null;
        throw new Error(
          errBody?.error || `Failed to delete project (HTTP ${res.status}).`
        );
      }

      setSavedProjects((prev) => prev.filter((p) => p.id !== projectId));
      if (stateRef.current.projectId === projectId) {
        updateState({
          projectId: undefined,
          projectCreatedAt: undefined,
          projectLastSyncedAt: undefined,
        });
        setVpsSyncStatus("idle");
      }
    },
    [updateState]
  );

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
    savedProjects,
    isLoadingProjects,
    vpsSyncStatus,
    vpsSyncError,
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
    refreshProjects,
    syncProjectToVps,
    loadProjectFromVps,
    deleteProjectFromVps,
  };
}

export type StudioController = ReturnType<typeof useStudioState>;
