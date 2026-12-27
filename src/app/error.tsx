"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, RotateCcw, Trash2 } from "lucide-react";
import { clearEntireWorkspace } from "@/lib/storage/workspace-db";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    console.error("[GOTCHA AI Studio] Uncaught client error:", error);
  }, [error]);

  const handleResetCacheAndReload = async () => {
    setClearing(true);
    try {
      await clearEntireWorkspace();
    } catch {
      // Ignore storage clear errors
    }
    try {
      window.localStorage.removeItem("gotcha-gemini-api-mode");
      window.localStorage.removeItem("gotcha-studio-ui-locale");
    } catch {
      // Ignore storage errors
    }
    window.location.reload();
  };

  return (
    <div className="flex min-h-screen min-h-[100dvh] items-center justify-center bg-[#121217] p-6 text-[#f4f3ef]">
      <div className="w-full max-w-lg rounded-2xl border border-[#33343f] bg-[#1a1b22] p-6 shadow-xl">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <AlertTriangle className="size-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold">
              工作室載入發生異常 · Studio Load Error
            </h1>
            <p className="text-xs text-[#9e9fa9]">
              可能是瀏覽器快取或舊版工作區資料導致，請嘗試重新整理或清除本機快取。
            </p>
          </div>
        </div>

        <div className="mb-5 rounded-lg border border-[#33343f] bg-[#121217] p-3 font-mono text-xs text-amber-200/90 break-words">
          {error?.message || "Unexpected client-side error"}
          {error?.digest ? ` (digest: ${error.digest})` : ""}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#4E8D7C] px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 cursor-pointer"
          >
            <RotateCcw className="size-3.5" />
            重新載入 / Try Again
          </button>
          <button
            type="button"
            disabled={clearing}
            onClick={() => void handleResetCacheAndReload()}
            className="inline-flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-300 transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Trash2 className="size-3.5" />
            {clearing
              ? "正在清除快取… / Clearing…"
              : "清除本機快取並重整 / Clear Cache & Reload"}
          </button>
        </div>
      </div>
    </div>
  );
}
