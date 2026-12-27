"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type GeminiApiMode = "free" | "paid";

export const API_MODE_STORAGE_KEY = "gotcha-gemini-api-mode";
export const API_MODE_HEADER = "x-gemini-api-mode";

export interface ApiModeKeyStatus {
  freeConfigured: boolean;
  paidConfigured: boolean;
}

interface ApiModeContextValue {
  apiMode: GeminiApiMode;
  setApiMode: (mode: GeminiApiMode) => void;
  isPaidMode: boolean;
  keyStatus: ApiModeKeyStatus | null;
}

const ApiModeContext = createContext<ApiModeContextValue | null>(null);

export function getStoredApiMode(): GeminiApiMode {
  if (typeof window === "undefined") return "free";
  try {
    const saved = window.localStorage.getItem(API_MODE_STORAGE_KEY);
    return saved === "paid" ? "paid" : "free";
  } catch {
    return "free";
  }
}

export function ApiModeProvider({ children }: { children: ReactNode }) {
  const [apiMode, setApiModeState] = useState<GeminiApiMode>("free");
  const [keyStatus, setKeyStatus] = useState<ApiModeKeyStatus | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function hydrate() {
      const stored = getStoredApiMode();
      if (!cancelled) {
        setApiModeState(stored);
      }
      try {
        const res = await fetch("/api/ai/mode-status", { cache: "no-store" });
        if (res.ok && !cancelled) {
          const data = (await res.json()) as ApiModeKeyStatus;
          setKeyStatus(data);
        }
      } catch {
        // Non-fatal status check
      }
    }
    void hydrate();

    const onStorage = (e: StorageEvent) => {
      if (e.key === API_MODE_STORAGE_KEY) {
        setApiModeState(e.newValue === "paid" ? "paid" : "free");
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      cancelled = true;
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const setApiMode = useCallback((next: GeminiApiMode) => {
    const normalized: GeminiApiMode = next === "paid" ? "paid" : "free";
    setApiModeState(normalized);
    try {
      window.localStorage.setItem(API_MODE_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage quota / private-mode errors
    }
  }, []);

  const value = useMemo<ApiModeContextValue>(
    () => ({
      apiMode,
      setApiMode,
      isPaidMode: apiMode === "paid",
      keyStatus,
    }),
    [apiMode, keyStatus, setApiMode]
  );

  return (
    <ApiModeContext.Provider value={value}>{children}</ApiModeContext.Provider>
  );
}

export function useApiMode(): ApiModeContextValue {
  const ctx = useContext(ApiModeContext);
  if (!ctx) {
    return {
      apiMode: "free",
      setApiMode: () => {},
      isPaidMode: false,
      keyStatus: null,
    };
  }
  return ctx;
}
