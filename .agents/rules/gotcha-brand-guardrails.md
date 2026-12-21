---
trigger: always_on
description: Permanent architectural and UI guardrails for GOTCHA AI Studio (gotcha-ai.mitadv.com) covering strict brand logo protection, two-layer per-canvas announcement compositing, beverage cup logo lock, and reactive state reset on new image upload.
---

# GOTCHA AI Studio — Permanent Brand & UX Guardrails

All future updates, refactors, prompt edits, export pipeline changes, and UI modifications to **GOTCHA AI Studio (`gotcha-ai.mitadv.com`)** MUST strictly enforce the following rules.

---

## Rule 1: Strict Brand Logo Protection & Safe-Zone Compositing (No Cropping/Warping)

1. **Never Rely on Blind Center-Cropping for Images Containing Brand Logos**
   - When exporting multi-aspect-ratio assets (`4K Master 1:1`, `Clover POS 4:3`, `Letter Portrait`, `Letter Landscape`, `Website Desktop 16:9`, `Website Mobile 9:16`, `IG 4:5`, `Facebook 1.91:1`, `Uber Eats Menu 5:4`, `DoorDash Menu 7:4`), **NEVER** run blind center-cropping (`sharp` `fit: 'cover', position: 'center'`, Python `ImageOps.fit`, or CSS `object-cover`) on an image that already has the brand logo composited near its top/bottom edges.
   - Center-cropping a `1:1` image into `16:9`, `Facebook`, `DoorDash`, or `Letter Landscape` removes up to 24% from the top and bottom edges and will slice or completely cut off the stacked GOTCHA logo.

2. **Two-Layer Per-Canvas Logo Compositing for Announcements (`營業公告美編`)**
   - **Layer 1 (AI Background Plate — Zero Logo / Zero Text)**: Instruct the AI image generator (`/api/announcement/generate-bg`) to reserve a **clean, uncluttered top-center safe margin of at least 15%** and **NEVER** draw, paint, or hallucinate the GOTCHA logo, leaf wreath, or Chinese characters (`嗑茶`).
   - **Layer 2 (Programmatic Sharp Compositing on EVERY Final Resized Canvas)**:
     - First resize/crop ONLY the logo-free background plate to each target output canvas (`W × H`).
     - Then programmatically composite the exact high-resolution transparent GOTCHA logo PNG from `data/brand-logos/` (e.g., stacked white GOTCHA logo on dark/teal surfaces, primary logo on light/cream surfaces) onto the **top center** of **each final resized canvas** with **at least `6%` top padding (`top >= Math.round(height * 0.06)`)**, strict aspect-ratio lock (`fit: 'inside'`), and soft radial contrast glow.
     - Adapt typography spacing responsively to `W × H` so the logo and all announcement copy remain **100% intact, uncropped, legible, and undistorted** across every single aspect ratio in previews, Google Drive uploads (`/api/drive/upload`, `/api/export/process-and-upload`), single-format downloads (`/api/export/download-crop`), and ZIP bundles (`/api/export/download-zip`).

3. **Beverage & Snack Cup Logo Lock (`飲料與點心行銷`)**
   - Strictly lock the uploaded beverage cup geometry, silhouette, and printed GOTCHA logo/trademark as an untouched foreground layer across Step 1 background removal (`/api/ai/remove-bg`), Step 5 master graphic generation & revisions (`/api/ai/generate-master`), and Step 6 video generation (`/api/ai/generate-video`).
   - Never distort, warp, redraw, or hallucinate printed brand lettering or logos.

---

## Rule 2: Reactive State Sync on New Image Upload

- Whenever a user uploads a new image (or new batch of images) in Step 1 (`ACTIVE HERO BEVERAGE`):
  1. **Immediately clear previous project cached state**: purge stale media blobs/object URLs from `IndexedDB` and reset previous project fields (`projectId`, `drinkName*`, old `ingredients` tags, `nameSuggestions`, `namePrompt`, `atmosphereInput`, `atmospherePrompt`, `copyInputZhTW`, `copyPrompt`, `variants`, `selectedVariantId`, `masterLocked`, `revisionInput`, `video`, `exportProgress`, `lastExportedFolder`, `detectedProductCategory`).
  2. **Immediately activate the newly uploaded image**: set `activeItemId` to the newly uploaded item (`createdItems[0].id`) so `ACTIVE HERO BEVERAGE` in Step 1 and the `VISUAL REFERENCE` preview panel in Step 2 synchronously display the newly uploaded image without requiring a manual workspace clear or page refresh.
  3. Persist the freshly reset workspace state to `IndexedDB` immediately so accidental reloads never resurrect the old project's preview or ingredient tags.

---

## Verification Checklist for Future Changes

Before merging or deploying any change to `gotcha-ai.mitadv.com`, verify:
- [ ] Every exported Announcement aspect ratio (especially `16:9` Website Desktop, `1200×630` Facebook, `1400×800` DoorDash, and `Letter Landscape`) composites the transparent GOTCHA PNG logo freshly onto the final resized canvas with `>= 6%` top padding and `0%` cropping/warping.
- [ ] Uploading a new beverage/snack photo in Step 1 immediately clears old ingredient tags & cached project state and updates Step 2 `VISUAL REFERENCE` to the new photo.
- [ ] `npx tsc --noEmit`, `npm run lint`, and `npm run build` all pass with exit code `0`.
