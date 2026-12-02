# Changelog

All notable changes to Scanager are documented here.

### 0.3.0 — 2026-12-02 — Design overhaul, PWA, drag & drop, ZIP support, autosave
- New header matching the rest of the michels.world suite: brand block (logo + title + subtitle), a fullscreen toggle, and a dropdown menu (dark/light mode, Settings, About)
- New About modal with app description, version and a short privacy note
- Installable as a PWA: web app manifest, icons, and a service worker caching the app shell for offline use
- Link previews (Open Graph tags) when the app's URL is shared
- Added drag & drop and clipboard paste (Ctrl+V) as additional ways to load photos, alongside the camera and file picker
- Added ZIP support: dropping/selecting/pasting a ZIP of photos adds each image inside it as a new page (own from-scratch ZIP reader, supporting both Stored and Deflate-compressed entries)
- Added project export/import as a ZIP file (own from-scratch ZIP writer) — saves all current pages, their settings and adjustments into one `.zip`, and loads them back, replacing the current project
- The open project (all pages, names and adjustments) now saves itself automatically in the browser, so a reload no longer loses unsaved work
- Added a "Delete all pages" option in Settings

### 0.2.0 — 2026-11 — Magnifier, file picker, more adjustments, retouch brush
- Added a magnifier/precision mode for corner dragging: double-click/double-tap a corner to drag it inside a 3× zoomed loupe at reduced speed
- Added a file/gallery picker alongside "Take photo", so mobile users aren't limited to the camera
- Added Exposure, Shadows, Highlights and Saturation adjustments (alongside existing Brightness/Contrast)
- Photos are now converted to JPG immediately on import, at an adjustable quality (Settings, default 75%)
- Added optional page naming, shown in the page list
- Added optional PDF naming on export; falls back to a `scan_YYYYMMDD_HHMMSS.pdf` timestamp when left blank
- Added a "Whiten spots/shadows" retouch brush to paint stains and shadows away to white

### 0.1.0 — 2026-11 — Initial release
- Photo import (file picker + mobile camera capture)
- Perspective correction via draggable corner markers and square-to-quad homography warp
- Page type presets: A4 Portrait, A4 Landscape, Business Card, Square, Custom (all with real mm dimensions)
- Rotate 90° per photo
- Brightness/contrast sliders and one-tap auto-enhance (per-channel auto-levels)
- Live preview while editing
- Multi-page collection with reorder (up/down) and delete
- Quality presets (Draft/Good/High/Best) controlling DPI and JPEG compression at export
- Dependency-free PDF writer embedding JPEGs directly via DCTDecode, pages sized to real physical mm dimensions
- Dark mode default with light mode toggle
