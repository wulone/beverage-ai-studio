"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export type UiLocale = "zh-TW" | "en";

const STORAGE_KEY = "gotcha-studio-ui-locale";

interface UiLocaleContextValue {
  locale: UiLocale;
  isZh: boolean;
  isEn: boolean;
  setLocale: (next: UiLocale) => void;
  toggleLocale: () => void;
  /** Selects Traditional Chinese or English UI copy based on the active UI locale. */
  tx: (zhTW: string, en: string) => string;
}

const UiLocaleContext = createContext<UiLocaleContextValue>({
  locale: "zh-TW",
  isZh: true,
  isEn: false,
  setLocale: () => {},
  toggleLocale: () => {},
  tx: (zhTW) => zhTW,
});

export function UiLocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<UiLocale>("zh-TW");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "en" || saved === "zh-TW") {
        // Hydrate saved user preference after initial mount to avoid SSR hydration mismatch
        queueMicrotask(() => setLocaleState(saved));
      }
    } catch {
      // Ignore storage errors (private browsing, etc.)
    }
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = locale === "zh-TW" ? "zh-Hant" : "en";
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      // ignore
    }
  }, [locale]);

  const setLocale = useCallback((next: UiLocale) => {
    setLocaleState(next);
  }, []);

  const toggleLocale = useCallback(() => {
    setLocaleState((prev) => (prev === "zh-TW" ? "en" : "zh-TW"));
  }, []);

  const value = useMemo<UiLocaleContextValue>(
    () => ({
      locale,
      isZh: locale === "zh-TW",
      isEn: locale === "en",
      setLocale,
      toggleLocale,
      tx: (zhTW: string, en: string) => (locale === "zh-TW" ? zhTW : en),
    }),
    [locale, setLocale, toggleLocale]
  );

  return (
    <UiLocaleContext.Provider value={value}>
      {children}
    </UiLocaleContext.Provider>
  );
}

export function useUiLocale(): UiLocaleContextValue {
  return useContext(UiLocaleContext);
}
