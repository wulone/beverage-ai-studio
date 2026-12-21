# GOTCHA AI Studio (`gotcha-ai.mitadv.com`) — Engineering Instructions

This project is **GOTCHA AI Studio**, a stateless Next.js (App Router) + Tailwind CSS + Shadcn UI commercial marketing asset studio for **GOTCHA Drinks & Dessert (嗑茶)**.

## Mandatory Project Guardrails

All agents and contributors working on this repository **MUST** read and strictly enforce the permanent brand and architectural rules defined in:

- [`.agents/rules/gotcha-brand-guardrails.md`](./.agents/rules/gotcha-brand-guardrails.md)

### Summary of Non-Negotiable Rules
1. **Strict Brand Logo Protection & Two-Layer Safe-Zone Compositing**:
   - **Never blind center-crop** images that already contain the GOTCHA logo near edges when exporting multi-aspect-ratio formats (Letter Portrait/Landscape, Website Desktop/Mobile, Social Media, POS, Delivery Menus).
   - **Announcement Module (`營業公告美編`)**: AI background generation must reserve at least a **15% clean top-center safe margin** without drawing any brand logo; `Sharp` must programmatically composite the high-res transparent GOTCHA PNG logo onto the top center of **each final resized canvas** with **at least 6% top padding**, 100% intact, uncropped, and undistorted.
   - **Beverage & Snack Module**: Strictly lock the cup geometry and printed GOTCHA logo as an untouched foreground layer.
2. **Reactive State Sync on New Image Upload**:
   - Uploading a new image in Step 1 (`ACTIVE HERO BEVERAGE`) must immediately purge previous project cached state, old ingredient tags, and old preview references, and synchronously update Step 2 `VISUAL REFERENCE` with the newly uploaded image.
3. **Security & Repository Hygiene**:
   - Never commit `.env.local`, `credentials.json`, `google-credentials.json`, or `data/` (user media / saved projects / brand logo binaries).
   - Always verify `npx tsc --noEmit && npm run lint && npm run build` passes before committing and pushing to `main`.
