# Scanager - Manage your Scans

A privacy-friendly web app that turns photos of documents, business cards, and other pages into clean, straightened PDFs — entirely in your browser. No files are ever uploaded to a server.

**Live at:** [scanager.michels.world](https://scanager.michels.world)

## Features

- Add one or several photos at a time (file picker or camera on mobile)
- **Perspective correction** — drag the four corner markers onto the edges of the physical page, and the app stretches/unwarps that quad into a straight rectangle
- **Page type presets** with real physical dimensions used for the final PDF page size:
  - A4 Portrait (210×297mm)
  - A4 Landscape (297×210mm)
  - Business Card (85×55mm)
  - Square (freely chosen size in mm)
  - Custom (freely chosen width and height in mm)
- **Rotate 90°** per photo, for sideways captures
- **Brightness and contrast** sliders
- **Auto-enhance**: a one-tap algorithm that samples the selected page area and stretches each color channel's levels so paper reads as clean white and text gets crisp — a manual brightness/contrast fine-tune can still be applied on top
- Live warped preview while dragging corners or adjusting sliders
- **Multi-page PDF**: collect several scans, reorder them (up/down) or delete them, before assembling one PDF
- **Quality levels** at export time — each controls both the output resolution (DPI) and JPEG compression:
  - Draft (100 DPI)
  - Good (150 DPI, default)
  - High (200 DPI)
  - Best / Print (300 DPI)
- PDF pages are generated at their real physical size (in mm), so printing produces correctly sized pages
- Dark mode by default, with a light mode toggle
- Mobile-first layout
- 100% client-side: no backend, no analytics, no image ever leaves the device, **zero external dependencies**

## How it works

### Perspective correction

Each photo is decoded onto an in-memory `<canvas>`. The four corner markers the user positions define a quadrilateral in the source image's pixel space. The app computes the classic square-to-quad projective mapping (Heckbert's method) that maps a normalized unit square to that quadrilateral, then walks every pixel of the destination page, applies the inverse mapping to find the corresponding source pixel, and bilinearly samples it. This is what actually "stretches" an off-angle or trapezoidal photo of a page into a straight rectangle, rather than just cropping it.

### Auto-enhance

The auto-enhance button samples a sparse grid of points inside the selected page area and computes the 2nd and 98th percentile of each color channel (red, green, blue). Stretching every pixel's channels between those two points pushes the paper background toward white and darkens ink, while naturally correcting mild color casts (e.g. warm indoor lighting) per channel. Manual brightness/contrast sliders apply on top of this, so the result can still be fine-tuned.

### PDF generation

Scanager writes valid PDF files **from scratch**, with no library. Each page's warped, adjusted image is JPEG-encoded via `canvas.toBlob()`, and the raw JPEG bytes are embedded directly into a PDF image object using the `DCTDecode` filter (no re-encoding, no quality loss from the JPEG step). Page objects, content streams, the cross-reference table, and the trailer are all assembled by hand into a single `Blob`, sized in real points (`mm × 72 / 25.4`) so the exported PDF matches the chosen physical page size.

## Files

- `index.html` — markup
- `style.css` — all styling
- `app.js` — app logic (geometry, image processing, PDF writer)
- Push all three to the repo root; `index.html` links to them with relative paths

## Deployment (Netlify)

1. Push this repository to GitHub.
2. In Netlify: **Add new site → Import an existing project**, and pick the repo.
3. Build settings: none needed — this is a static site.
   - Build command: *(leave empty)*
   - Publish directory: `/`
4. Deploy.
5. To use the `scanager.michels.world` subdomain:
   - In Netlify: **Site settings → Domain management → Add a domain** → enter `scanager.michels.world`.
   - In your DNS provider for `michels.world`, add a `CNAME` record:
     - Host: `scanager`
     - Value: `<your-site-name>.netlify.app`
   - Netlify provisions an HTTPS certificate automatically once DNS is verified.

## Favicon

`index.html` already references these files at the repo root (add them yourself — they aren't included):

- `favicon.ico`
- `favicon-16x16.png`
- `favicon-32x32.png`
- `apple-touch-icon.png` (180×180, used for "Add to Home Screen" on iOS)

If any file is missing, browsers just silently skip it — nothing breaks, you'll just see a generic icon until they're added.

## Known limitations (v0.1.0)

- Each photo is decoded at full resolution one at a time (during editing and export) to keep memory use reasonable on mobile — very large batches (dozens of high-res photos) will still take some time to export, especially at the "Best" quality level.
- Corner selection is fully manual; there's no automatic edge detection.
- Output JPEGs are always encoded as color (`DeviceRGB`), even for auto-enhanced near-white/black pages.

## Browser support

Works in all modern browsers (Chrome, Safari, Firefox, Edge). Relies on `<canvas>`, `createImageBitmap` (falls back to `Image` if unavailable), and `Pointer Events` for corner dragging.

## Changelog

### 0.1.0
- Initial release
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
