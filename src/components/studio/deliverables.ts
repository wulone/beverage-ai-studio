import type {
  ApiErrorResponse,
  DeliverableKey,
  DeliverableSpec,
} from "@/types/studio";

export const DEFAULT_DRIVE_FOLDER_ID = "1yU2z9LfNNA1dFLpzTNR6B6T2hoRANDG2";

export const CLIENT_DELIVERABLE_SPECS: readonly DeliverableSpec[] = [
  {
    key: "4K去背圖檔",
    labelEn: "4K Transparent Cutout",
    width: 3840,
    height: null,
    ext: "png",
    aspectLabel: "Original (3840px)",
    kind: "cutout",
  },
  {
    key: "美工後的4K圖檔",
    labelEn: "4K Master Graphic",
    width: 3840,
    height: 3840,
    ext: "png",
    aspectLabel: "1:1 (4K Master)",
    kind: "master",
  },
  {
    key: "Clover Pos",
    labelEn: "Clover POS Display",
    width: 1024,
    height: 768,
    ext: "png",
    aspectLabel: "4:3",
    kind: "crop",
  },
  {
    key: "Letter直印",
    labelEn: "US Letter Portrait",
    width: 2550,
    height: 3300,
    ext: "png",
    aspectLabel: "8.5:11",
    kind: "crop",
  },
  {
    key: "Letter橫印",
    labelEn: "US Letter Landscape",
    width: 3300,
    height: 2550,
    ext: "png",
    aspectLabel: "11:8.5",
    kind: "crop",
  },
  {
    key: "官網電腦版",
    labelEn: "Website Desktop Banner",
    width: 1920,
    height: 1080,
    ext: "png",
    aspectLabel: "16:9",
    kind: "crop",
  },
  {
    key: "官網手機版",
    labelEn: "Website Mobile Banner",
    width: 1080,
    height: 1920,
    ext: "png",
    aspectLabel: "9:16",
    kind: "crop",
  },
  {
    key: "IG",
    labelEn: "Instagram Portrait Post",
    width: 1080,
    height: 1350,
    ext: "png",
    aspectLabel: "4:5",
    kind: "crop",
  },
  {
    key: "Facebook",
    labelEn: "Facebook Feed / Cover",
    width: 1200,
    height: 630,
    ext: "png",
    aspectLabel: "1.91:1",
    kind: "crop",
  },
  {
    key: "Uber Eats Menu",
    labelEn: "Uber Eats Menu",
    width: 2880,
    height: 2304,
    ext: "png",
    aspectLabel: "5:4",
    kind: "crop",
  },
  {
    key: "DoorDash Menu",
    labelEn: "DoorDash Menu",
    width: 1400,
    height: 800,
    ext: "png",
    aspectLabel: "7:4",
    kind: "crop",
  },
  {
    key: "動態影音",
    labelEn: "5s HD Commercial Video",
    width: 1920,
    height: 1080,
    ext: "mp4",
    aspectLabel: "5s 1080p",
    kind: "video",
  },
] as const;

export function sanitizeDrinkNameClient(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[/\\:*?"<>|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 0 ? cleaned : "Untitled Drink";
}

export function getTodayDateYYYYMMDD(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function previewDeliverableFileName(
  dateStr: string,
  drinkName: string,
  key: DeliverableKey,
  ext: "png" | "mp4",
  version = 0
): string {
  return `${dateStr} - ${sanitizeDrinkNameClient(drinkName)} - ${key} - V${version}.${ext}`;
}

export async function parseApiError(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as Partial<ApiErrorResponse>;
    if (data.error) {
      return data.details ? `${data.error} (${data.details})` : data.error;
    }
  } catch {
    // Non-JSON response (e.g. Nginx HTML error page for 413/502/504)
  }
  if (res.status === 413) {
    return "HTTP 413 Payload Too Large: Server/Nginx rejected the upload size. Try again after refreshing (compact upload mode enabled) or raise Nginx client_max_body_size.";
  }
  if (res.status === 502 || res.status === 504) {
    return `HTTP ${res.status} Gateway Timeout: Server proxy timed out while processing 4K images. Please retry or check VPS pm2/Nginx proxy_read_timeout.`;
  }
  return `Request failed with HTTP ${res.status}`;
}
