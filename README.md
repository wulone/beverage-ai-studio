# Beverage AI Studio

Full-stack AI commercial beverage photography, styling, video generation, and multi-channel asset delivery studio built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **Shadcn UI**, **Google GenAI (`@google/genai`)**, **Sharp**, and **Google Drive v3**.

## Architecture

- **Frontend & UI**: Next.js 16 (App Router) + React 19 + Tailwind CSS v4 + Shadcn UI (`new-york`, light/dark mode via `next-themes`).
- **Zero-Database Client Persistence**: 100% stateless server with local browser IndexedDB persistence via `localforage` (`workspace_meta` & `media_blobs` stores) caching raw uploads, 4K transparent cutouts, bilingual prompts, 4K master variants, generated 5-second videos, and export progress across reloads—with one-click **Clear Workspace / New Project** cleanup.
- **AI Orchestration (`src/lib/ai`, `src/app/api/ai`)**: Powered by `@google/genai`:
  - **Gemini Multimodal (`GEMINI_TEXT_MODEL`)**: Commercial drink naming, atmosphere & market trend direction, hot/cold detection, and bilingual Traditional Chinese (`zh-TW`) ↔ English marketing copy & revision translation.
  - **Nano Banana / Gemini Image (`GEMINI_IMAGE_MODEL`)**: Zero-distortion beverage cup isolation (with `sharp` alpha-matting to exact 3840px long-edge RGBA PNG) and 3-variant 4K (`3840×3840`) Safe-Margin commercial master graphics.
  - **Veo (`VEO_VIDEO_MODEL`)**: 5-second 1080p HD first-frame animated commercials (`16:9` or `9:16`).
  - **Bilingual Transparency & English-Only AI Rule**: Users inspect Traditional Chinese + English prompts side-by-side, while strictly English prompts/copy are sent to image and video generators.
- **Media & Cloud Delivery (`src/lib/media`, `src/lib/drive`, `src/app/api/export`)**:
  - **Sharp (`lanczos3`)**: Center-anchored lossless smart cropping from the 4K square master graphic (60% Central Safe Zone + 20% bleed on all four edges) into all commercial print, web, POS, social, and delivery formats.
  - **Google Drive v3 (`googleapis`)**: Service Account authentication with real-time NDJSON streaming progress and collision-safe auto-versioning (`V0 → V1 → V2 ...`).

## 7-Step Studio Workflow

1. **Upload & 4K Cutout**: Batch-upload beverage photos and run AI background removal to produce lossless 3840px transparent PNG cutouts preserving exact logos, cup geometry, liquid, and ice.
2. **Drink Name & Ingredients**: Enter ingredients/toppings and generate 4 bilingual commercial drink name suggestions with rationale.
3. **Smart Atmosphere & Lighting**: Combine user mood prompts, visual cues, temperature (`Auto` / `Cold` / `Hot`), and beverage market trends into bilingual art direction.
4. **Marketing Copywriting (Optional)**: Toggle on-image copy on/off; translate Traditional Chinese copy into commercial English or auto-generate bilingual marketing copy.
5. **4K Safe-Margin Master Design**: Generate 3 distinct `3840×3840` editorial styles (`Editorial Sunlit Stone`, `Moody Backlit Terrazzo`, `Artisan Raw Wood & Botanicals`) with embedded commercial photography lighting, condensation/steam, and 60% Safe Zone + 20% bleed overlays. Iterate via the **Satisfied or Request Revisions?** loop and lock the final master.
6. **5-Second HD Video (Optional)**: Generate a 5s 1080p Veo commercial (`16:9` or `9:16`) anchored to the center-cropped locked master frame.
7. **12-Asset Smart Crop & Google Drive Upload**: Stream live processing and upload progress for all 12 deliverables directly into the target Google Drive folder, plus on-demand local PNG downloads.

## 12-Deliverable Matrix & Naming Convention

All exported files follow the strict auto-versioned naming convention:

```text
YYYY-MM-DD - [Drink Name] - [Image Usage] - V[N].[ext]
```

Example: `2026-12-16 - 葡萄柚綠茶 - Clover Pos - V0.png` (automatically increments to `V1`, `V2`, ... if an identically named file already exists in Google Drive).

| # | Image Usage (`DeliverableKey`) | Dimensions | Aspect / Spec | Format |
|---|---|---|---|---|
| 1 | `4K去背圖檔` | 3840px long edge | Original (RGBA) | `.png` |
| 2 | `美工後的4K圖檔` | `3840 × 3840` | 1:1 (4K Master) | `.png` |
| 3 | `Clover Pos` | `1024 × 768` | 4:3 | `.png` |
| 4 | `Letter直印` | `2550 × 3300` | 8.5:11 (300 DPI) | `.png` |
| 5 | `Letter橫印` | `3300 × 2550` | 11:8.5 (300 DPI) | `.png` |
| 6 | `官網電腦版` | `1920 × 1080` | 16:9 | `.png` |
| 7 | `官網手機版` | `1080 × 1920` | 9:16 | `.png` |
| 8 | `IG` | `1080 × 1350` | 4:5 | `.png` |
| 9 | `Facebook` | `1200 × 630` | 1.91:1 | `.png` |
| 10 | `Uber Eats Menu` | `2880 × 2304` | 5:4 | `.png` |
| 11 | `DoorDash Menu` | `1400 × 800` | 7:4 | `.png` |
| 12 | `動態影音` | `1920 × 1080` / `1080 × 1920` | 5s 1080p | `.mp4` |

## Setup & Local Development

1. **Install dependencies**:

   ```bash
   npm install
   ```

2. **Configure environment variables**:

   Copy `.env.example` to `.env.local` and fill in your API key and folder ID:

   ```bash
   cp .env.example .env.local
   ```

   | Variable | Description | Default |
   |---|---|---|
   | `GEMINI_API_KEY` | Google AI Studio / Gemini API key (required for AI steps) | *(required)* |
   | `GEMINI_TEXT_MODEL` | Gemini multimodal text/JSON model | `gemini-3.5-flash-lite` |
   | `GEMINI_IMAGE_MODEL` | Nano Banana / Gemini image generation & editing model | `gemini-2.5-flash-image` |
   | `VEO_VIDEO_MODEL` | Veo video generation model | `veo-3.0-generate-001` |
   | `GOOGLE_DRIVE_FOLDER_ID` | Default Google Drive destination folder ID | `1yU2z9LfNNA1dFLpzTNR6B6T2hoRANDG2` |
   | `GOOGLE_SERVICE_ACCOUNT_KEY_PATH` | Path to Google Service Account JSON key file | `./credentials.json` |

   *(For cloud deployments where mounting a file is inconvenient, you may alternatively set `GOOGLE_SERVICE_ACCOUNT_JSON` with the inline JSON string.)*

3. **Place Google Drive Service Account credentials**:

   Place your Service Account key file at `./credentials.json` in the project root (and share the target Google Drive folder with the Service Account email with Editor access).

   > **Security**: `.gitignore` strictly excludes `credentials.json`, `.env`, `.env.*` (except `.env.example`), `*.key`, and `*.pem`. Never commit secrets to Git.

4. **Run the app**:

   ```bash
   npm run dev
   ```

   For a production build:

   ```bash
   npm run build && npm start
   ```
