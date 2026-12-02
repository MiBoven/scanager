# Scanager - Manage your Scans

A privacy-friendly web app that turns photos of documents, business cards, and other pages into clean, straightened PDFs — entirely in your browser. No files are ever uploaded to a server.

**Live at:** [scanager.michels.world](https://scanager.michels.world)

## Features

- Add photos via the device camera **or** the regular file/gallery picker (separate buttons, so you're never limited to "take a new photo")
- **Perspective correction** — drag the four corner markers onto the edges of the physical page, and the app stretches/unwarps that quad into a straight rectangle
  - **Magnifier / precision mode**: double-click or double-tap a corner marker to drag it inside a zoomed loupe at a third of the normal speed, for pixel-accurate placement
  - **Rotate 90°** per photo, for sideways captures
- **Page type presets** with real physical dimensions used for the final PDF page size:
  - A4 Portrait (210×297mm) · A4 Landscape (297×210mm) · Business Card (85×55mm) · Square (free size) · Custom (free width/height)
- **Adjustments**: Brightness, Exposure, Contrast, Shadows, Highlights, Saturation (0–100, 0 = black & white)
- **Auto-enhance**: a one-tap algorithm that samples the selected page area and stretches each color channel's levels so paper reads as clean white and text gets crisp — the sliders above can still fine-tune the result on top
- **Whiten spots/shadows tool**: paint directly over stains, shadows or creases on the preview with a soft round brush to fade them to white
- Live warped preview while dragging corners, adjusting sliders, or retouching
- **Page naming**: give each page an optional name, shown in the page list
- **Multi-page PDF**: collect several scans, reorder them (up/down), rename or delete them, before assembling one PDF
- **PDF naming**: give the exported file a name, or leave it blank to fall back to a `scan_YYYYMMDD_HHMMSS.pdf` timestamp
- **Quality levels** at export time — each controls both the output resolution (DPI) and JPEG compression: Draft (100 DPI) · Good (150 DPI, default) · High (200 DPI) · Best / Print (300 DPI)
- PDF pages are generated at their real physical size (in mm), so printing produces correctly sized pages
- **Import quality setting**: every added photo is immediately converted to a JPG at an adjustable quality (default 75%, in Settings) to keep memory use low on mobile
- **Load photos your way**: camera, file/gallery picker, drag & drop, clipboard paste (Ctrl+V), or a ZIP file full of photos — any image inside is added as a new page
- **Project export/import**: save the whole current project (every page, its name and all adjustments) as a `.zip`, and load it back later or on another device
- **Autosave**: the open project is saved automatically in the browser as you work, so closing the tab or reloading never loses your pages
- **Installable (PWA)**: add Scanager to your home screen or desktop and it works offline, with its own icon
- Dark mode by default, with a light/dark toggle in the menu
- Mobile-first layout
- 100% client-side: no backend, no analytics, no image ever leaves the device, **zero external dependencies**

## How it works

### Perspective correction

Each photo is decoded onto an in-memory `<canvas>`. The four corner markers the user positions define a quadrilateral in the source image's pixel space. The app computes the classic square-to-quad projective mapping (Heckbert's method) that maps a normalized unit square to that quadrilateral, then walks every pixel of the destination page, applies the inverse mapping to find the corresponding source pixel, and bilinearly samples it. This is what actually "stretches" an off-angle or trapezoidal photo of a page into a straight rectangle, rather than just cropping it.

Double-clicking/double-tapping a corner marker switches that drag into **precision mode**: a circular loupe shows a 3× zoomed, crosshaired view of the exact source pixels around the corner, and pointer movement is scaled down to 30% of normal, so a large, comfortable finger/mouse motion only nudges the corner a little — much easier to land exactly on a page edge.

### Adjustments pipeline

For every output pixel, after the perspective sample is taken, the following are applied in order: auto-levels (if enabled) → exposure (multiplicative, like camera EV) → shadows/highlights (a luma-weighted tonal adjustment that targets only dark or only bright areas) → contrast → brightness → saturation (interpolating each pixel towards its own grayscale luma) → the retouch mask (see below). The same pipeline drives both the live low-res preview and the final full-resolution export, so what you see while editing matches the output.

### Whiten spots/shadows tool

Painting on the preview draws soft, feathered white dabs onto a separate, resolution-independent mask (stored as normalized 0–1 coordinates, so it stays correct regardless of preview size, target page size, or export DPI). During warping, each pixel's mask strength blends its color toward pure white — the more a spot is painted over, the whiter it becomes, with a soft-edged transition so the fix blends in.

### Auto-enhance

The auto-enhance button samples a sparse grid of points inside the selected page area and computes the 2nd and 98th percentile of each color channel (red, green, blue). Stretching every pixel's channels between those two points pushes the paper background toward white and darkens ink, while naturally correcting mild color casts (e.g. warm indoor lighting) per channel.

### PDF generation

Scanager writes valid PDF files **from scratch**, with no library. Each page's warped, adjusted image is JPEG-encoded via `canvas.toBlob()`, and the raw JPEG bytes are embedded directly into a PDF image object using the `DCTDecode` filter (no re-encoding, no quality loss from the JPEG step). Page objects, content streams, the cross-reference table, and the trailer are all assembled by hand into a single `Blob`, sized in real points (`mm × 72 / 25.4`) so the exported PDF matches the chosen physical page size.

### ZIP reading and writing

Scanager reads and writes ZIP files **from scratch**, with no library. Reading parses the ZIP central directory and decompresses each entry — Stored (uncompressed) entries directly, and Deflate-compressed entries via a from-scratch RFC 1951 inflate implementation (Huffman decoding for fixed and dynamic blocks) — so it can accept ordinary ZIP files created by any tool. A dropped/pasted/selected ZIP is checked for a `project.json` entry: if present, it's treated as a Scanager project file and imported; otherwise every image inside is added as a new page. Writing (for project export) uses the simpler Stored method only, since Scanager controls both ends and compression isn't needed for its own JPEG-already-compressed pages.

### Autosave

Every change to the project (adding, editing, reordering or deleting a page, or changing the import quality) schedules a debounced save of the full project — including each page's image data — to the browser's IndexedDB. On load, Scanager restores the last saved project automatically. Only the single currently open project is kept; there's no multi-project list.

## Files

- `index.html` — markup
- `style.css` — all styling
- `app.js` — app logic (geometry, image processing, PDF writer, ZIP reader/writer, autosave)
- `manifest.json` — PWA manifest
- `sw.js` — service worker (caches the app shell for offline use)
- `favicon.ico` — repo-root favicon
- `icons/` — app icons (`android-chrome-192x192.png`, `android-chrome-512x512.png`, `apple-touch-icon.png`, `favicon-16x16.png`, `favicon-32x32.png`)
- Push all files to the repo root (keeping the `icons/` subfolder); `index.html` links to them with relative/absolute paths

## Known limitations

- Each photo is decoded at full resolution one at a time (during editing and export) to keep memory use reasonable on mobile — very large batches (dozens of high-res photos) will still take some time to export, especially at the "Best" quality level.
- Corner selection is fully manual; there's no automatic edge detection.
- The retouch brush is painted on the (lower-resolution) preview, not pixel-by-pixel on the full-resolution export — fine for stains and shadows, not meant for fine detail work.
- Output JPEGs are always encoded as color (`DeviceRGB`), even for fully desaturated (Saturation = 0) pages.
- The ZIP reader skips encrypted entries (password-protected ZIPs aren't supported) and doesn't support ZIP64 (fine for the photo-sized archives this is built for).
- Autosave keeps only the single currently open project; there's no multi-project history or management UI.

## Browser support

Works in all modern browsers (Chrome, Safari, Firefox, Edge). Relies on `<canvas>`, `createImageBitmap` (falls back to `Image` if unavailable), `Pointer Events` for corner dragging and retouch painting, and `IndexedDB` for autosave.

## Changelog

See [CHANGELOG.md](CHANGELOG.md).
