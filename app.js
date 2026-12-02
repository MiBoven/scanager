'use strict';

/* ============================================================
   Constants
   ============================================================ */
const PT_PER_MM = 72 / 25.4;

const TARGET_PRESETS = {
  a4p:   { label: 'A4 Portrait',    w: 210, h: 297, fixed: true },
  a4l:   { label: 'A4 Landscape',   w: 297, h: 210, fixed: true },
  card:  { label: 'Business Card',  w: 85,  h: 55,  fixed: true },
  square:{ label: 'Square',         w: 100, h: 100, fixed: false },
  custom:{ label: 'Custom',         w: 100, h: 150, fixed: false }
};

const QUALITY_PRESETS = [
  { id: 'draft', label: 'Draft',        dpi: 100, jpeg: 0.50, meta: '100 DPI · small file' },
  { id: 'good',  label: 'Good',         dpi: 150, jpeg: 0.75, meta: '150 DPI · everyday use' },
  { id: 'high',  label: 'High',         dpi: 200, jpeg: 0.85, meta: '200 DPI · sharp text' },
  { id: 'best',  label: 'Best (Print)', dpi: 300, jpeg: 0.92, meta: '300 DPI · print quality' }
];

const EDIT_CANVAS_MAX_W = 460;
const EDIT_CANVAS_MAX_H = 460;
const PREVIEW_MAX_W = 260;
const MASK_SIZE = 300;           // fixed, normalized (0..1) retouch mask resolution
const PRECISION_FACTOR = 0.3;    // corner-drag speed while the magnifier is active
const DOUBLE_TAP_MS = 350;
const LOUPE_ZOOM = 3;

/* ============================================================
   Theme
   ============================================================ */
const root = document.documentElement;
const themeLabel = document.getElementById('themeLabel');
function setTheme(t) {
  root.setAttribute('data-theme', t);
  localStorage.setItem('scanager-theme', t);
  themeLabel.textContent = t === 'dark' ? 'Light mode' : 'Dark mode';
}
setTheme(localStorage.getItem('scanager-theme') || 'dark');
document.getElementById('themeItem').addEventListener('click', () => {
  setTheme(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  closeMenu();
});

/* ============================================================
   Header: brand, fullscreen, dropdown menu, About
   ============================================================ */
const brand = document.getElementById('brand');
const menuBtn = document.getElementById('menuBtn');
const menu = document.getElementById('menu');
const fullscreenBtn = document.getElementById('fullscreenBtn');
const aboutModalBg = document.getElementById('aboutModalBg');

function closeMenu() { menu.style.display = 'none'; }
menuBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  menu.style.display = menu.style.display === 'none' ? 'block' : 'none';
});
document.addEventListener('click', (e) => {
  if (!menu.contains(e.target) && e.target !== menuBtn) closeMenu();
});

brand.addEventListener('click', () => {
  if (viewEditor.style.display !== 'none') { uploadQueue = []; showOverview(); }
});
brand.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); brand.click(); }
});

fullscreenBtn.addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
});

document.getElementById('aboutItem').addEventListener('click', () => {
  closeMenu();
  aboutModalBg.classList.add('open');
});
document.getElementById('closeAboutModal').addEventListener('click', () => aboutModalBg.classList.remove('open'));

/* ============================================================
   Toast
   ============================================================ */
const toastEl = document.getElementById('toast');
let toastTimer = null;
function showToast(msg, ms) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, ms || 3200);
}

/* ============================================================
   Settings
   ============================================================ */
let importQuality = 0.75;
const settingsModalBg = document.getElementById('settingsModalBg');
const closeSettingsModal = document.getElementById('closeSettingsModal');
const importQualitySlider = document.getElementById('importQualitySlider');
const importQualityVal = document.getElementById('importQualityVal');
const clearProjectBtn = document.getElementById('clearProjectBtn');

document.getElementById('settingsItem').addEventListener('click', () => {
  closeMenu();
  settingsModalBg.classList.add('open');
});
closeSettingsModal.addEventListener('click', () => settingsModalBg.classList.remove('open'));
importQualitySlider.addEventListener('input', () => {
  importQuality = parseInt(importQualitySlider.value) / 100;
  importQualityVal.textContent = importQualitySlider.value + '%';
  scheduleAutosave();
});
clearProjectBtn.addEventListener('click', () => {
  if (pages.length === 0) return;
  if (!confirm('Delete all pages? This cannot be undone.')) return;
  pages = [];
  renderPageList();
  scheduleAutosave();
  settingsModalBg.classList.remove('open');
});

/* ============================================================
   App state
   ============================================================ */
let pages = [];
let pageIdCounter = 0;
let uploadQueue = [];
let editingPageId = null;

let ed = {
  sourceCanvas: null,
  srcImageData: null,
  naturalW: 0, naturalH: 0,
  corners: null,
  targetType: 'a4p',
  mmW: 210, mmH: 297,
  pageName: '',
  brightness: 0, exposure: 0, contrast: 0, shadows: 0, highlights: 0, saturation: 100,
  autoEnhance: false,
  autoLevels: null,
  maskCanvas: null,
  dragIndex: -1,
  dragPrecision: false,
  dragStartDisplay: null,
  dragStartCornerNat: null,
  lastTap: { index: -1, time: 0 },
  displayScale: 1,
  retouchActive: false,
  isPaintingMask: false,
  lastPaintPos: null
};

window.addEventListener('beforeunload', (e) => {
  if (pages.length > 0) { e.preventDefault(); e.returnValue = ''; }
});

/* ============================================================
   Elements
   ============================================================ */
const viewOverview = document.getElementById('view-overview');
const viewEditor = document.getElementById('view-editor');
const fileInputCamera = document.getElementById('fileInputCamera');
const fileInputFiles = document.getElementById('fileInputFiles');
const takePhotoBtn = document.getElementById('takePhotoBtn');
const dropZone = document.getElementById('dropZone');
const pageListEl = document.getElementById('pageList');
const createPdfBtn = document.getElementById('createPdfBtn');
const exportProjectBtn = document.getElementById('exportProjectBtn');

const editorTitle = document.getElementById('editorTitle');
const backBtn = document.getElementById('backBtn');
const pageNameInput = document.getElementById('pageNameInput');
const typeSelect = document.getElementById('typeSelect');
const squareFields = document.getElementById('squareFields');
const customFields = document.getElementById('customFields');
const squareSize = document.getElementById('squareSize');
const customW = document.getElementById('customW');
const customH = document.getElementById('customH');
const canvasWrap = document.getElementById('canvasWrap');
const editCanvas = document.getElementById('editCanvas');
const editCtx = editCanvas.getContext('2d');
const loupeCanvas = document.getElementById('loupeCanvas');
const loupeCtx = loupeCanvas.getContext('2d');
const rotateBtn = document.getElementById('rotateBtn');
const resetCornersBtn = document.getElementById('resetCornersBtn');

const brightnessSlider = document.getElementById('brightnessSlider');
const exposureSlider = document.getElementById('exposureSlider');
const contrastSlider = document.getElementById('contrastSlider');
const shadowsSlider = document.getElementById('shadowsSlider');
const highlightsSlider = document.getElementById('highlightsSlider');
const saturationSlider = document.getElementById('saturationSlider');
const brightnessVal = document.getElementById('brightnessVal');
const exposureVal = document.getElementById('exposureVal');
const contrastVal = document.getElementById('contrastVal');
const shadowsVal = document.getElementById('shadowsVal');
const highlightsVal = document.getElementById('highlightsVal');
const saturationVal = document.getElementById('saturationVal');
const autoEnhanceBtn = document.getElementById('autoEnhanceBtn');

const retouchToggle = document.getElementById('retouchToggle');
const retouchFields = document.getElementById('retouchFields');
const brushSizeSlider = document.getElementById('brushSizeSlider');
const clearRetouchBtn = document.getElementById('clearRetouchBtn');

const previewCanvas = document.getElementById('previewCanvas');
const savePageBtn = document.getElementById('savePageBtn');
const cancelEditBtn = document.getElementById('cancelEditBtn');

const qualityModalBg = document.getElementById('qualityModalBg');
const qualityGrid = document.getElementById('qualityGrid');
const pdfNameInput = document.getElementById('pdfNameInput');
const exportProgress = document.getElementById('exportProgress');
const downloadArea = document.getElementById('downloadArea');
const downloadLink = document.getElementById('downloadLink');
const generateBtn = document.getElementById('generateBtn');
const closeQualityModal = document.getElementById('closeQualityModal');

let selectedQuality = 'good';

/* ============================================================
   Geometry: square-to-quad homography (Heckbert)
   ============================================================ */
function computeSquareToQuad(p0, p1, p2, p3) {
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dx3 = p0.x - p1.x + p2.x - p3.x;
  const dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, dy3 = p0.y - p1.y + p2.y - p3.y;
  const det = dx1 * dy2 - dx2 * dy1;
  let a13 = 0, a23 = 0;
  if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) {
    if (Math.abs(det) > 1e-9) {
      a13 = (dx3 * dy2 - dx2 * dy3) / det;
      a23 = (dx1 * dy3 - dx3 * dy1) / det;
    }
  }
  return {
    a11: p1.x - p0.x + a13 * p1.x, a21: p3.x - p0.x + a23 * p3.x, a31: p0.x,
    a12: p1.y - p0.y + a13 * p1.y, a22: p3.y - p0.y + a23 * p3.y, a32: p0.y,
    a13, a23
  };
}
function mapUV(H, u, v) {
  const w = H.a13 * u + H.a23 * v + 1;
  return { x: (H.a11 * u + H.a21 * v + H.a31) / w, y: (H.a12 * u + H.a22 * v + H.a32) / w };
}
function clamp255(v) { return v < 0 ? 0 : v > 255 ? 255 : v; }
function bilerp(v00, v10, v01, v11, fx, fy) {
  const top = v00 + (v10 - v00) * fx;
  const bot = v01 + (v11 - v01) * fx;
  return top + (bot - top) * fy;
}
function stretch(v, lo, hi) { return hi <= lo ? v : clamp255((v - lo) * 255 / (hi - lo)); }

/* Warp sourceImageData through the corner quad into a destW x destH ImageData,
   applying auto-levels, exposure, shadows/highlights, contrast, brightness,
   saturation and an optional retouch (whiten) mask, in that order. */
function warpImage(srcData, sw, sh, corners, destW, destH, settings) {
  const H = computeSquareToQuad(corners[0], corners[1], corners[2], corners[3]);
  const out = new Uint8ClampedArray(destW * destH * 4);
  const src = srcData.data;

  const expFactor = Math.pow(2, settings.exposure / 100);
  const contrast255 = settings.contrast * 2.55;
  const cFactor = (259 * (contrast255 + 255)) / (255 * (259 - contrast255));
  const bOffset = settings.brightness * 1.27;
  const satFactor = settings.saturation / 100;
  const levels = settings.autoEnhance ? settings.autoLevels : null;
  const mask = settings.mask;

  for (let py = 0; py < destH; py++) {
    const v = (py + 0.5) / destH;
    const rowOff = py * destW;
    for (let px = 0; px < destW; px++) {
      const u = (px + 0.5) / destW;
      const s = mapUV(H, u, v);
      let r, g, b;
      if (s.x < 0 || s.x >= sw - 1 || s.y < 0 || s.y >= sh - 1) {
        r = g = b = 255;
      } else {
        const x0 = s.x | 0, y0 = s.y | 0;
        const fx = s.x - x0, fy = s.y - y0;
        const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4;
        r = bilerp(src[i00], src[i10], src[i01], src[i11], fx, fy);
        g = bilerp(src[i00 + 1], src[i10 + 1], src[i01 + 1], src[i11 + 1], fx, fy);
        b = bilerp(src[i00 + 2], src[i10 + 2], src[i01 + 2], src[i11 + 2], fx, fy);
      }

      if (levels) {
        r = stretch(r, levels.r0, levels.r1);
        g = stretch(g, levels.g0, levels.g1);
        b = stretch(b, levels.b0, levels.b1);
      }

      // Exposure (multiplicative)
      r *= expFactor; g *= expFactor; b *= expFactor;

      // Shadows / Highlights (luma-weighted tonal adjustment)
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      let shadowW = 1 - luma / 128; if (shadowW < 0) shadowW = 0; if (shadowW > 1) shadowW = 1;
      shadowW *= shadowW;
      let highW = (luma - 128) / 127; if (highW < 0) highW = 0; if (highW > 1) highW = 1;
      highW *= highW;
      const toneDelta = settings.shadows * shadowW + settings.highlights * highW;
      r += toneDelta; g += toneDelta; b += toneDelta;

      // Contrast
      r = cFactor * (r - 128) + 128;
      g = cFactor * (g - 128) + 128;
      b = cFactor * (b - 128) + 128;

      // Brightness
      r += bOffset; g += bOffset; b += bOffset;

      r = clamp255(r); g = clamp255(g); b = clamp255(b);

      // Saturation (0..100, 0 = grayscale)
      const luma2 = 0.299 * r + 0.587 * g + 0.114 * b;
      r = clamp255(luma2 + (r - luma2) * satFactor);
      g = clamp255(luma2 + (g - luma2) * satFactor);
      b = clamp255(luma2 + (b - luma2) * satFactor);

      // Retouch mask: fade painted areas toward white
      if (mask) {
        const mx = Math.min(mask.size - 1, (u * mask.size) | 0);
        const my = Math.min(mask.size - 1, (v * mask.size) | 0);
        const strength = mask.data[(my * mask.size + mx) * 4 + 3] / 255;
        if (strength > 0) {
          r += (255 - r) * strength;
          g += (255 - g) * strength;
          b += (255 - b) * strength;
        }
      }

      const oi = (rowOff + px) * 4;
      out[oi] = r; out[oi + 1] = g; out[oi + 2] = b; out[oi + 3] = 255;
    }
  }
  return new ImageData(out, destW, destH);
}

/* Sample a sparse grid inside the quad and derive per-channel 2%/98%
   percentiles — a one-tap "make the page white" auto-levels stretch. */
function computeAutoLevels(srcData, sw, sh, corners) {
  const H = computeSquareToQuad(corners[0], corners[1], corners[2], corners[3]);
  const src = srcData.data;
  const gridW = 50, gridH = 70;
  const rs = [], gs = [], bs = [];
  for (let j = 0; j < gridH; j++) {
    const v = (j + 0.5) / gridH;
    for (let i = 0; i < gridW; i++) {
      const u = (i + 0.5) / gridW;
      const s = mapUV(H, u, v);
      if (s.x < 0 || s.x >= sw - 1 || s.y < 0 || s.y >= sh - 1) continue;
      const idx = ((s.y | 0) * sw + (s.x | 0)) * 4;
      rs.push(src[idx]); gs.push(src[idx + 1]); bs.push(src[idx + 2]);
    }
  }
  rs.sort((a, b) => a - b); gs.sort((a, b) => a - b); bs.sort((a, b) => a - b);
  const pct = (arr, p) => arr.length ? arr[Math.min(arr.length - 1, Math.floor(arr.length * p))] : (p < 0.5 ? 0 : 255);
  return {
    r0: pct(rs, 0.02), r1: pct(rs, 0.98),
    g0: pct(gs, 0.02), g1: pct(gs, 0.98),
    b0: pct(bs, 0.02), b1: pct(bs, 0.98)
  };
}

/* ============================================================
   Dependency-free PDF writer
   ============================================================ */
async function buildPdf(pagesData) {
  const enc = new TextEncoder();
  const parts = [];
  let offset = 0;
  const offsets = {};
  function push(x) {
    const b = typeof x === 'string' ? enc.encode(x) : x;
    parts.push(b);
    offset += b.length;
  }
  function startObj(n) { offsets[n] = offset; push(`${n} 0 obj\n`); }
  function endObj() { push('endobj\n'); }

  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));

  const N = pagesData.length;
  const pageObjNum = i => 3 + i * 3;
  const contentObjNum = i => 4 + i * 3;
  const imageObjNum = i => 5 + i * 3;
  const total = 2 + 3 * N;

  startObj(1);
  push('<< /Type /Catalog /Pages 2 0 R >>\n');
  endObj();

  startObj(2);
  const kids = Array.from({ length: N }, (_, i) => `${pageObjNum(i)} 0 R`).join(' ');
  push(`<< /Type /Pages /Kids [ ${kids} ] /Count ${N} >>\n`);
  endObj();

  for (let i = 0; i < N; i++) {
    const p = pagesData[i];
    const wPt = (p.mmW * PT_PER_MM).toFixed(2);
    const hPt = (p.mmH * PT_PER_MM).toFixed(2);

    startObj(pageObjNum(i));
    push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] ` +
         `/Resources << /XObject << /Im0 ${imageObjNum(i)} 0 R >> >> ` +
         `/Contents ${contentObjNum(i)} 0 R >>\n`);
    endObj();

    const contentBytes = enc.encode(`q\n${wPt} 0 0 ${hPt} 0 0 cm\n/Im0 Do\nQ`);
    startObj(contentObjNum(i));
    push(`<< /Length ${contentBytes.length} >>\nstream\n`);
    push(contentBytes);
    push('\nendstream\n');
    endObj();

    startObj(imageObjNum(i));
    push(`<< /Type /XObject /Subtype /Image /Width ${p.widthPx} /Height ${p.heightPx} ` +
         `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`);
    push(p.jpegBytes);
    push('\nendstream\n');
    endObj();
  }

  const xrefOffset = offset;
  push(`xref\n0 ${total + 1}\n`);
  push('0000000000 65535 f \n');
  for (let n = 1; n <= total; n++) push(String(offsets[n]).padStart(10, '0') + ' 00000 n \n');
  push(`trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);

  const finalBuf = new Uint8Array(offset);
  let pos = 0;
  for (const part of parts) { finalBuf.set(part, pos); pos += part.length; }
  return new Blob([finalBuf], { type: 'application/pdf' });
}

/* ============================================================
   ZIP reader (stored + DEFLATE) — from-scratch, no library
   ============================================================ */
const LENGTH_BASE = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
const LENGTH_EXTRA = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
const DIST_BASE = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
const DIST_EXTRA = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
const CL_ORDER = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
const FIXED_LIT_LENGTHS = (() => {
  const a = new Uint8Array(288);
  for (let i = 0; i < 144; i++) a[i] = 8;
  for (let i = 144; i < 256; i++) a[i] = 9;
  for (let i = 256; i < 280; i++) a[i] = 7;
  for (let i = 280; i < 288; i++) a[i] = 8;
  return a;
})();
const FIXED_DIST_LENGTHS = new Uint8Array(30).fill(5);

function buildHuffTree(lengths, n) {
  const counts = new Uint16Array(16);
  for (let i = 0; i < n; i++) counts[lengths[i]]++;
  counts[0] = 0;
  const offs = new Uint16Array(16);
  for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + counts[i - 1];
  const symbols = new Uint16Array(n);
  for (let i = 0; i < n; i++) if (lengths[i]) symbols[offs[lengths[i]]++] = i;
  return { counts, symbols };
}
function makeBitReader(data, startByte) {
  let pos = startByte, bitbuf = 0, bitcnt = 0;
  return {
    bit() {
      if (bitcnt === 0) { bitbuf = data[pos++]; bitcnt = 8; }
      const b = bitbuf & 1; bitbuf >>>= 1; bitcnt--; return b;
    },
    bits(n) { let v = 0; for (let i = 0; i < n; i++) v |= this.bit() << i; return v >>> 0; },
    alignByte() { bitcnt = 0; },
    bytePos() { return pos; }
  };
}
function decodeHuffSymbol(br, tree) {
  let code = 0, first = 0, index = 0;
  for (let len = 1; len < 16; len++) {
    code |= br.bit();
    const count = tree.counts[len];
    if (code - first < count) return tree.symbols[index + (code - first)];
    index += count; first += count; first <<= 1; code <<= 1;
  }
  return -1;
}
/* Raw DEFLATE (RFC 1951) decompression starting at byte offset `startByte` of `data`. */
function inflateRaw(data, startByte) {
  const br = makeBitReader(data, startByte);
  const fixedLit = buildHuffTree(FIXED_LIT_LENGTHS, 288);
  const fixedDist = buildHuffTree(FIXED_DIST_LENGTHS, 30);
  let out = new Uint8Array(1 << 16);
  let len = 0;
  function ensure(n) {
    if (len + n <= out.length) return;
    let size = out.length * 2;
    while (size < len + n) size *= 2;
    const next = new Uint8Array(size);
    next.set(out.subarray(0, len));
    out = next;
  }
  let final = false;
  while (!final) {
    final = br.bit() === 1;
    const type = br.bits(2);
    if (type === 0) {
      br.alignByte();
      const p0 = br.bytePos();
      const blockLen = data[p0] | (data[p0 + 1] << 8);
      const start = p0 + 4;
      ensure(blockLen);
      for (let i = 0; i < blockLen; i++) out[len++] = data[start + i];
      Object.assign(br, makeBitReader(data, start + blockLen));
    } else if (type === 1 || type === 2) {
      let litTree, distTree;
      if (type === 1) { litTree = fixedLit; distTree = fixedDist; }
      else {
        const hlit = br.bits(5) + 257, hdist = br.bits(5) + 1, hclen = br.bits(4) + 4;
        const clLengths = new Uint8Array(19);
        for (let i = 0; i < hclen; i++) clLengths[CL_ORDER[i]] = br.bits(3);
        const clTree = buildHuffTree(clLengths, 19);
        const lengths = new Uint8Array(hlit + hdist);
        let i = 0;
        while (i < hlit + hdist) {
          const sym = decodeHuffSymbol(br, clTree);
          if (sym < 16) lengths[i++] = sym;
          else if (sym === 16) { const rep = br.bits(2) + 3, prev = lengths[i - 1]; for (let k = 0; k < rep; k++) lengths[i++] = prev; }
          else if (sym === 17) { const rep = br.bits(3) + 3; for (let k = 0; k < rep; k++) lengths[i++] = 0; }
          else { const rep = br.bits(7) + 11; for (let k = 0; k < rep; k++) lengths[i++] = 0; }
        }
        litTree = buildHuffTree(lengths.subarray(0, hlit), hlit);
        distTree = buildHuffTree(lengths.subarray(hlit), hdist);
      }
      while (true) {
        const sym = decodeHuffSymbol(br, litTree);
        if (sym < 256) { ensure(1); out[len++] = sym; }
        else if (sym === 256) break;
        else {
          const li = sym - 257;
          const length = LENGTH_BASE[li] + br.bits(LENGTH_EXTRA[li]);
          const dsym = decodeHuffSymbol(br, distTree);
          const dist = DIST_BASE[dsym] + br.bits(DIST_EXTRA[dsym]);
          ensure(length);
          let srcPos = len - dist;
          for (let k = 0; k < length; k++) { out[len] = out[srcPos]; len++; srcPos++; }
        }
      }
    } else {
      throw new Error('Unsupported DEFLATE block type');
    }
  }
  return out.subarray(0, len);
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(data) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function readU16(dv, off) { return dv.getUint16(off, true); }
function readU32(dv, off) { return dv.getUint32(off, true); }
function findEOCD(dv) {
  const minPos = Math.max(0, dv.byteLength - 22 - 65536);
  for (let i = dv.byteLength - 22; i >= minPos; i--) {
    if (readU32(dv, i) === 0x06054b50) return i;
  }
  return -1;
}
/* Reads a ZIP's central directory and returns entries with a lazy extract() for each. */
async function readZip(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const eocd = findEOCD(dv);
  if (eocd < 0) throw new Error('Not a valid ZIP file');
  const entryCount = readU16(dv, eocd + 10);
  let cdOffset = readU32(dv, eocd + 16);
  const raw = [];
  for (let i = 0; i < entryCount; i++) {
    if (readU32(dv, cdOffset) !== 0x02014b50) break;
    const flags = readU16(dv, cdOffset + 8);
    const method = readU16(dv, cdOffset + 10);
    const compSize = readU32(dv, cdOffset + 20);
    const uncompSize = readU32(dv, cdOffset + 24);
    const nameLen = readU16(dv, cdOffset + 28);
    const extraLen = readU16(dv, cdOffset + 30);
    const commentLen = readU16(dv, cdOffset + 32);
    const localOffset = readU32(dv, cdOffset + 42);
    const name = new TextDecoder('utf-8').decode(buf.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    raw.push({ name, method, compSize, uncompSize, localOffset, encrypted: (flags & 0x1) !== 0 });
    cdOffset += 46 + nameLen + extraLen + commentLen;
  }
  function extract(entry) {
    if (entry.encrypted) throw new Error('Encrypted ZIP entries are not supported');
    const lh = entry.localOffset;
    if (readU32(dv, lh) !== 0x04034b50) throw new Error('Corrupt ZIP local header');
    const nameLen = readU16(dv, lh + 26);
    const extraLen = readU16(dv, lh + 28);
    const dataStart = lh + 30 + nameLen + extraLen;
    if (entry.method === 0) return buf.slice(dataStart, dataStart + entry.compSize);
    if (entry.method === 8) return inflateRaw(buf, dataStart).slice(0, entry.uncompSize);
    throw new Error('Unsupported ZIP compression method ' + entry.method);
  }
  return raw.map(e => ({ ...e, extract: () => extract(e) }));
}

const IMAGE_EXT_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', heic: 'image/heic', heif: 'image/heif' };
function extOf(name) { const m = /\.([a-z0-9]+)$/i.exec(name); return m ? m[1].toLowerCase() : ''; }

/* Extracts images from a dropped/pasted/selected ZIP, or flags it as a Scanager project file. */
async function extractImagesFromZip(blob) {
  const entries = await readZip(blob);
  const isProject = entries.some(e => e.name === 'project.json' || e.name.endsWith('/project.json'));
  if (isProject) return { isProject: true, entries };
  const images = [];
  for (const e of entries) {
    if (e.name.endsWith('/')) continue;
    const mime = IMAGE_EXT_MIME[extOf(e.name)];
    if (!mime) continue;
    try {
      const data = e.extract();
      images.push(new File([data], e.name.split('/').pop(), { type: mime }));
    } catch (err) { /* skip unreadable entries (e.g. encrypted) */ }
  }
  return { isProject: false, images };
}

/* ============================================================
   ZIP writer (stored, no compression) — for Scanager's own project files
   ============================================================ */
function zu16(v) { return [v & 0xFF, (v >>> 8) & 0xFF]; }
function zu32(v) { return [v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF]; }
function dosDateTime(d) {
  const time = ((d.getHours() & 0x1F) << 11) | ((d.getMinutes() & 0x3F) << 5) | ((d.getSeconds() >> 1) & 0x1F);
  const date = (((d.getFullYear() - 1980) & 0x7F) << 9) | (((d.getMonth() + 1) & 0xF) << 5) | (d.getDate() & 0x1F);
  return { time, date };
}
function buildZipStore(files) {
  const encoder = new TextEncoder();
  const now = dosDateTime(new Date());
  const parts = [];
  let offset = 0;
  function push(arr) { const u8 = arr instanceof Uint8Array ? arr : new Uint8Array(arr); parts.push(u8); offset += u8.length; }
  const central = [];
  for (const f of files) {
    const nameBytes = encoder.encode(f.name);
    const crc = crc32(f.data);
    const localOffset = offset;
    push([0x50,0x4B,0x03,0x04, 20,0, 0,0, 0,0, ...zu16(now.time), ...zu16(now.date), ...zu32(crc), ...zu32(f.data.length), ...zu32(f.data.length), ...zu16(nameBytes.length), ...zu16(0)]);
    push(nameBytes);
    push(f.data);
    central.push({ nameBytes, crc, size: f.data.length, localOffset });
  }
  const cdStart = offset;
  for (const c of central) {
    push([0x50,0x4B,0x01,0x02, 20,0, 20,0, 0,0, 0,0, ...zu16(now.time), ...zu16(now.date), ...zu32(c.crc), ...zu32(c.size), ...zu32(c.size), ...zu16(c.nameBytes.length), ...zu16(0), ...zu16(0), ...zu16(0), ...zu16(0), ...zu32(0), ...zu32(c.localOffset)]);
    push(c.nameBytes);
  }
  const cdSize = offset - cdStart;
  push([0x50,0x4B,0x05,0x06, 0,0, 0,0, ...zu16(central.length), ...zu16(central.length), ...zu32(cdSize), ...zu32(cdStart), ...zu16(0)]);
  const total = new Uint8Array(offset);
  let pos = 0;
  for (const part of parts) { total.set(part, pos); pos += part.length; }
  return new Blob([total], { type: 'application/zip' });
}

/* ============================================================
   Scanager project files (.zip with project.json + page JPEGs)
   ============================================================ */
async function buildProjectZip() {
  const files = [];
  const metaPages = [];
  for (const p of pages) {
    const fname = `pages/page_${p.id}.jpg`;
    files.push({ name: fname, data: new Uint8Array(await p.sourceBlob.arrayBuffer()) });
    metaPages.push({
      id: p.id, naturalW: p.naturalW, naturalH: p.naturalH, corners: p.corners,
      targetType: p.targetType, mmW: p.mmW, mmH: p.mmH, name: p.name,
      brightness: p.brightness, exposure: p.exposure, contrast: p.contrast,
      shadows: p.shadows, highlights: p.highlights, saturation: p.saturation,
      autoEnhance: p.autoEnhance, autoLevels: p.autoLevels,
      maskDataUrl: p.maskDataUrl || null, thumb: p.thumb, sourceFile: fname
    });
  }
  const project = { app: 'Scanager', formatVersion: 1, pageIdCounter, importQuality, selectedQuality, pages: metaPages };
  files.unshift({ name: 'project.json', data: new TextEncoder().encode(JSON.stringify(project)) });
  return buildZipStore(files);
}
async function importProjectZip(entries) {
  const projectEntry = entries.find(e => e.name === 'project.json');
  if (!projectEntry) throw new Error('No project.json found in ZIP');
  const project = JSON.parse(new TextDecoder().decode(projectEntry.extract()));
  const byName = {};
  for (const e of entries) byName[e.name] = e;
  const newPages = [];
  for (const mp of project.pages || []) {
    const fileEntry = byName[mp.sourceFile];
    if (!fileEntry) continue;
    const blob = new Blob([fileEntry.extract()], { type: 'image/jpeg' });
    newPages.push({
      id: mp.id, sourceBlob: blob, naturalW: mp.naturalW, naturalH: mp.naturalH,
      corners: mp.corners, targetType: mp.targetType, mmW: mp.mmW, mmH: mp.mmH,
      name: mp.name || '', brightness: mp.brightness, exposure: mp.exposure, contrast: mp.contrast,
      shadows: mp.shadows, highlights: mp.highlights, saturation: mp.saturation,
      autoEnhance: mp.autoEnhance, autoLevels: mp.autoLevels, maskDataUrl: mp.maskDataUrl || null,
      thumb: mp.thumb
    });
  }
  pages = newPages;
  pageIdCounter = project.pageIdCounter || newPages.reduce((m, p) => Math.max(m, p.id), 0);
  if (typeof project.importQuality === 'number') {
    importQuality = project.importQuality;
    importQualitySlider.value = Math.round(importQuality * 100);
    importQualityVal.textContent = importQualitySlider.value + '%';
  }
  if (project.selectedQuality) selectedQuality = project.selectedQuality;
  renderPageList();
  scheduleAutosave();
}

/* ============================================================
   Autosave (IndexedDB) — the single open project only
   ============================================================ */
const DB_NAME = 'scanager-db';
const DB_STORE = 'autosave';
let dbPromise = null;
function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(DB_STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}
async function idbGet(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbSet(key, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
let autosaveTimer = null;
function scheduleAutosave() {
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(saveAutosave, 400);
}
async function saveAutosave() {
  try { await idbSet('current', { pages, pageIdCounter, importQuality, selectedQuality }); }
  catch (err) { /* best-effort */ }
}
async function loadAutosave() {
  try {
    const saved = await idbGet('current');
    if (saved && Array.isArray(saved.pages) && saved.pages.length) {
      pages = saved.pages;
      pageIdCounter = saved.pageIdCounter || pages.reduce((m, p) => Math.max(m, p.id), 0);
      if (typeof saved.importQuality === 'number') {
        importQuality = saved.importQuality;
        importQualitySlider.value = Math.round(importQuality * 100);
        importQualityVal.textContent = importQualitySlider.value + '%';
      }
      if (saved.selectedQuality) selectedQuality = saved.selectedQuality;
      renderPageList();
    }
  } catch (err) { /* best-effort */ }
}

/* ============================================================
   Image loading helpers
   ============================================================ */
async function decodeToCanvas(blob) {
  let bitmap;
  if (window.createImageBitmap) {
    try { bitmap = await createImageBitmap(blob); } catch (e) { bitmap = null; }
  }
  let w, h, drawable;
  if (bitmap) {
    w = bitmap.width; h = bitmap.height; drawable = bitmap;
  } else {
    const url = URL.createObjectURL(blob);
    const img = await new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = rej;
      im.src = url;
    });
    w = img.naturalWidth; h = img.naturalHeight; drawable = img;
    URL.revokeObjectURL(url);
  }
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(drawable, 0, 0);
  if (bitmap && bitmap.close) bitmap.close();
  return canvas;
}

function canvasToBlob(canvas, type, quality) {
  return new Promise(resolve => canvas.toBlob(resolve, type, quality));
}

/* Decode the original file and immediately re-encode it as a JPG at the
   configured import quality, so editing happens on (and pages are stored
   as) the same lightweight file that will end up in the PDF. */
async function loadAndConvertToJpeg(file) {
  const rawCanvas = await decodeToCanvas(file);
  const jpegBlob = await canvasToBlob(rawCanvas, 'image/jpeg', importQuality);
  const canvas = await decodeToCanvas(jpegBlob);
  return { canvas, blob: jpegBlob };
}

function defaultCorners(w, h) {
  return [
    { x: w * 0.08, y: h * 0.08 },
    { x: w * 0.92, y: h * 0.08 },
    { x: w * 0.92, y: h * 0.92 },
    { x: w * 0.08, y: h * 0.92 }
  ];
}

function loadImageToCanvas(dataUrl, w, h) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      resolve(c);
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

/* ============================================================
   Overview: adding photos
   ============================================================ */
takePhotoBtn.addEventListener('click', () => fileInputCamera.click());

function queueFiles(fileList) {
  const files = Array.from(fileList).filter(f => f.type.startsWith('image/'));
  if (files.length === 0) return;
  uploadQueue.push(...files);
  processNextInQueue();
}
fileInputCamera.addEventListener('change', () => { queueFiles(fileInputCamera.files); fileInputCamera.value = ''; });
fileInputFiles.addEventListener('change', () => { handleIncomingFiles(fileInputFiles.files); fileInputFiles.value = ''; });

/* Drag & drop + paste, and ZIP routing (images → queue, project.json → import) */
dropZone.addEventListener('click', () => fileInputFiles.click());
dropZone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); dropZone.click(); } });
['dragenter', 'dragover'].forEach(evt => dropZone.addEventListener(evt, (e) => { e.preventDefault(); dropZone.classList.add('drag'); }));
['dragleave', 'drop'].forEach(evt => dropZone.addEventListener(evt, (e) => { e.preventDefault(); dropZone.classList.remove('drag'); }));
dropZone.addEventListener('drop', (e) => { if (e.dataTransfer && e.dataTransfer.files.length) handleIncomingFiles(e.dataTransfer.files); });

document.addEventListener('paste', (e) => {
  if (viewEditor.style.display !== 'none') return;
  const tag = document.activeElement && document.activeElement.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  const files = e.clipboardData && e.clipboardData.files;
  if (files && files.length) { e.preventDefault(); handleIncomingFiles(files); }
});

function handleIncomingFiles(fileList) {
  const files = Array.from(fileList);
  const images = files.filter(f => f.type.startsWith('image/'));
  const zips = files.filter(f => f.type === 'application/zip' || /\.zip$/i.test(f.name));
  if (images.length) queueFiles(images);
  zips.forEach(handleZipFile);
}

async function handleZipFile(zipFile) {
  try {
    const result = await extractImagesFromZip(zipFile);
    if (result.isProject) {
      if (pages.length > 0 && !confirm('Import this project? This replaces all current pages.')) return;
      await importProjectZip(result.entries);
      showToast('Project imported.');
    } else if (result.images.length === 0) {
      showToast('No images found in that ZIP.');
    } else {
      uploadQueue.push(...result.images);
      showToast(result.images.length + ' photo(s) added from ZIP.');
      processNextInQueue();
    }
  } catch (err) {
    showToast('Could not read that ZIP file.');
  }
}

exportProjectBtn.addEventListener('click', async () => {
  if (pages.length === 0) return;
  exportProjectBtn.disabled = true;
  try {
    const blob = await buildProjectZip();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = timestampedName().replace(/^scan_/, 'scanager_project_') + '.zip';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast('Project exported.');
  } catch (err) {
    showToast('Could not export the project.');
  }
  exportProjectBtn.disabled = false;
});

async function processNextInQueue() {
  if (uploadQueue.length === 0) return;
  const file = uploadQueue.shift();
  await openEditorForNewFile(file);
}

/* ============================================================
   Editor: open / close
   ============================================================ */
async function openEditorForNewFile(file) {
  editingPageId = null;
  const { canvas } = await loadAndConvertToJpeg(file);
  await enterEditor(canvas, {
    targetType: 'a4p', mmW: 210, mmH: 297, pageName: '',
    brightness: 0, exposure: 0, contrast: 0, shadows: 0, highlights: 0, saturation: 100,
    autoEnhance: false, autoLevels: null, maskCanvas: null,
    corners: defaultCorners(canvas.width, canvas.height)
  });
  editorTitle.textContent = 'New page';
  savePageBtn.textContent = 'Add page to PDF';
  showEditor();
}

async function openEditorForExisting(pageId) {
  const page = pages.find(p => p.id === pageId);
  if (!page) return;
  editingPageId = pageId;
  const canvas = await decodeToCanvas(page.sourceBlob);
  let maskCanvas = null;
  if (page.maskDataUrl) maskCanvas = await loadImageToCanvas(page.maskDataUrl, MASK_SIZE, MASK_SIZE);
  await enterEditor(canvas, {
    targetType: page.targetType, mmW: page.mmW, mmH: page.mmH, pageName: page.name || '',
    brightness: page.brightness, exposure: page.exposure, contrast: page.contrast,
    shadows: page.shadows, highlights: page.highlights, saturation: page.saturation,
    autoEnhance: page.autoEnhance, autoLevels: page.autoLevels, maskCanvas,
    corners: page.corners.map(c => ({ x: c.x, y: c.y }))
  });
  editorTitle.textContent = 'Edit page';
  savePageBtn.textContent = 'Save changes';
  showEditor();
}

async function enterEditor(canvas, settings) {
  ed.sourceCanvas = canvas;
  ed.naturalW = canvas.width;
  ed.naturalH = canvas.height;
  ed.srcImageData = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  ed.corners = settings.corners;
  ed.targetType = settings.targetType;
  ed.mmW = settings.mmW;
  ed.mmH = settings.mmH;
  ed.pageName = settings.pageName;
  ed.brightness = settings.brightness;
  ed.exposure = settings.exposure;
  ed.contrast = settings.contrast;
  ed.shadows = settings.shadows;
  ed.highlights = settings.highlights;
  ed.saturation = settings.saturation;
  ed.autoEnhance = settings.autoEnhance;
  ed.autoLevels = settings.autoLevels;
  ed.maskCanvas = settings.maskCanvas;
  ed.retouchActive = false;

  pageNameInput.value = ed.pageName;
  brightnessSlider.value = ed.brightness; brightnessVal.textContent = ed.brightness;
  exposureSlider.value = ed.exposure; exposureVal.textContent = ed.exposure;
  contrastSlider.value = ed.contrast; contrastVal.textContent = ed.contrast;
  shadowsSlider.value = ed.shadows; shadowsVal.textContent = ed.shadows;
  highlightsSlider.value = ed.highlights; highlightsVal.textContent = ed.highlights;
  saturationSlider.value = ed.saturation; saturationVal.textContent = ed.saturation;
  autoEnhanceBtn.classList.toggle('active', ed.autoEnhance);
  retouchToggle.checked = false;
  retouchFields.style.display = 'none';
  previewCanvas.classList.remove('retouch-active');

  updateTypeButtons();
  updateSizeFieldsUI();
  layoutEditCanvas();
  drawEditCanvas();
  updatePreview();
}

function showEditor() { viewOverview.style.display = 'none'; viewEditor.style.display = 'block'; window.scrollTo(0, 0); }
function showOverview() { viewEditor.style.display = 'none'; viewOverview.style.display = 'block'; ed.sourceCanvas = null; ed.srcImageData = null; ed.maskCanvas = null; }

backBtn.addEventListener('click', () => { uploadQueue = []; showOverview(); });
cancelEditBtn.addEventListener('click', () => { uploadQueue = []; showOverview(); });
pageNameInput.addEventListener('input', () => { ed.pageName = pageNameInput.value; });

/* ============================================================
   Target type + size fields
   ============================================================ */
function updateTypeButtons() {
  typeSelect.querySelectorAll('.type-btn').forEach(b => b.classList.toggle('active', b.dataset.type === ed.targetType));
}
function updateSizeFieldsUI() {
  squareFields.style.display = ed.targetType === 'square' ? 'flex' : 'none';
  customFields.style.display = ed.targetType === 'custom' ? 'flex' : 'none';
  if (ed.targetType === 'square') squareSize.value = ed.mmW;
  if (ed.targetType === 'custom') { customW.value = ed.mmW; customH.value = ed.mmH; }
}
typeSelect.addEventListener('click', (e) => {
  const btn = e.target.closest('.type-btn');
  if (!btn) return;
  const type = btn.dataset.type;
  ed.targetType = type;
  const preset = TARGET_PRESETS[type];
  ed.mmW = preset.w; ed.mmH = preset.h;
  updateTypeButtons();
  updateSizeFieldsUI();
  updatePreview();
});
squareSize.addEventListener('input', () => {
  const v = Math.max(5, parseFloat(squareSize.value) || 100);
  ed.mmW = v; ed.mmH = v;
  updatePreview();
});
customW.addEventListener('input', () => { ed.mmW = Math.max(5, parseFloat(customW.value) || 100); updatePreview(); });
customH.addEventListener('input', () => { ed.mmH = Math.max(5, parseFloat(customH.value) || 100); updatePreview(); });

/* ============================================================
   Corner-select canvas
   ============================================================ */
function layoutEditCanvas() {
  const scale = Math.min(EDIT_CANVAS_MAX_W / ed.naturalW, EDIT_CANVAS_MAX_H / ed.naturalH, 1);
  ed.displayScale = scale;
  editCanvas.width = Math.round(ed.naturalW * scale);
  editCanvas.height = Math.round(ed.naturalH * scale);
}

function drawEditCanvas() {
  editCtx.clearRect(0, 0, editCanvas.width, editCanvas.height);
  editCtx.drawImage(ed.sourceCanvas, 0, 0, editCanvas.width, editCanvas.height);

  const pts = ed.corners.map(c => ({ x: c.x * ed.displayScale, y: c.y * ed.displayScale }));
  editCtx.strokeStyle = '#4f8cff';
  editCtx.lineWidth = 2;
  editCtx.beginPath();
  pts.forEach((p, i) => i === 0 ? editCtx.moveTo(p.x, p.y) : editCtx.lineTo(p.x, p.y));
  editCtx.closePath();
  editCtx.stroke();
  editCtx.fillStyle = 'rgba(79,140,255,0.15)';
  editCtx.fill();

  pts.forEach((p) => {
    editCtx.beginPath();
    editCtx.arc(p.x, p.y, 11, 0, Math.PI * 2);
    editCtx.fillStyle = '#4f8cff';
    editCtx.fill();
    editCtx.beginPath();
    editCtx.arc(p.x, p.y, 11, 0, Math.PI * 2);
    editCtx.strokeStyle = '#ffffff';
    editCtx.lineWidth = 2;
    editCtx.stroke();
  });
}

function canvasEventPos(e) {
  const rect = editCanvas.getBoundingClientRect();
  const scaleX = editCanvas.width / rect.width;
  const scaleY = editCanvas.height / rect.height;
  return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY };
}

let previewDebounce = null;
function schedulePreviewUpdate() {
  clearTimeout(previewDebounce);
  previewDebounce = setTimeout(updatePreview, 120);
}

/* ---- Corner dragging, double-tap magnifier / precision mode ---- */
editCanvas.addEventListener('pointerdown', (e) => {
  const pos = canvasEventPos(e);
  let best = -1, bestDist = 26;
  const pts = ed.corners.map(c => ({ x: c.x * ed.displayScale, y: c.y * ed.displayScale }));
  pts.forEach((p, i) => {
    const d = Math.hypot(p.x - pos.x, p.y - pos.y);
    if (d < bestDist) { bestDist = d; best = i; }
  });
  if (best < 0) return;

  const now = Date.now();
  const isDoubleTap = ed.lastTap.index === best && (now - ed.lastTap.time) < DOUBLE_TAP_MS;
  ed.lastTap = { index: best, time: now };

  ed.dragIndex = best;
  ed.dragPrecision = isDoubleTap;
  ed.dragStartDisplay = pos;
  ed.dragStartCornerNat = { x: ed.corners[best].x, y: ed.corners[best].y };
  editCanvas.setPointerCapture(e.pointerId);

  if (ed.dragPrecision) { showLoupe(); updateLoupe(); }
});
editCanvas.addEventListener('pointermove', (e) => {
  if (ed.dragIndex < 0) return;
  const pos = canvasEventPos(e);
  let nx, ny;
  if (ed.dragPrecision) {
    const dx = (pos.x - ed.dragStartDisplay.x) / ed.displayScale * PRECISION_FACTOR;
    const dy = (pos.y - ed.dragStartDisplay.y) / ed.displayScale * PRECISION_FACTOR;
    nx = ed.dragStartCornerNat.x + dx;
    ny = ed.dragStartCornerNat.y + dy;
  } else {
    nx = pos.x / ed.displayScale;
    ny = pos.y / ed.displayScale;
  }
  nx = Math.min(ed.naturalW, Math.max(0, nx));
  ny = Math.min(ed.naturalH, Math.max(0, ny));
  ed.corners[ed.dragIndex] = { x: nx, y: ny };
  drawEditCanvas();
  if (ed.dragPrecision) updateLoupe();
  schedulePreviewUpdate();
});
function endDrag() { ed.dragIndex = -1; ed.dragPrecision = false; hideLoupe(); }
editCanvas.addEventListener('pointerup', endDrag);
editCanvas.addEventListener('pointercancel', endDrag);

function showLoupe() { loupeCanvas.style.display = 'block'; }
function hideLoupe() { loupeCanvas.style.display = 'none'; }
function updateLoupe() {
  const corner = ed.corners[ed.dragIndex];
  const cropSize = loupeCanvas.width / LOUPE_ZOOM;
  loupeCtx.imageSmoothingEnabled = true;
  loupeCtx.clearRect(0, 0, loupeCanvas.width, loupeCanvas.height);
  loupeCtx.fillStyle = '#000';
  loupeCtx.fillRect(0, 0, loupeCanvas.width, loupeCanvas.height);
  loupeCtx.drawImage(ed.sourceCanvas,
    corner.x - cropSize / 2, corner.y - cropSize / 2, cropSize, cropSize,
    0, 0, loupeCanvas.width, loupeCanvas.height);
  loupeCtx.strokeStyle = 'rgba(255,45,85,0.9)';
  loupeCtx.lineWidth = 1.5;
  loupeCtx.beginPath();
  loupeCtx.moveTo(loupeCanvas.width / 2, 0); loupeCtx.lineTo(loupeCanvas.width / 2, loupeCanvas.height);
  loupeCtx.moveTo(0, loupeCanvas.height / 2); loupeCtx.lineTo(loupeCanvas.width, loupeCanvas.height / 2);
  loupeCtx.stroke();

  const dispX = corner.x * ed.displayScale;
  const dispY = corner.y * ed.displayScale;
  let left = dispX - loupeCanvas.width / 2;
  let top = dispY - loupeCanvas.height - 24;
  if (top < 0) top = dispY + 24;
  left = Math.max(0, Math.min(editCanvas.width - loupeCanvas.width, left));
  loupeCanvas.style.left = left + 'px';
  loupeCanvas.style.top = top + 'px';
}

resetCornersBtn.addEventListener('click', () => {
  ed.corners = defaultCorners(ed.naturalW, ed.naturalH);
  drawEditCanvas();
  updatePreview();
});

rotateBtn.addEventListener('click', () => {
  const src = ed.sourceCanvas;
  const rotated = document.createElement('canvas');
  rotated.width = src.height;
  rotated.height = src.width;
  const rctx = rotated.getContext('2d');
  rctx.translate(rotated.width, 0);
  rctx.rotate(Math.PI / 2);
  rctx.drawImage(src, 0, 0);
  ed.sourceCanvas = rotated;
  ed.naturalW = rotated.width;
  ed.naturalH = rotated.height;
  ed.srcImageData = rotated.getContext('2d').getImageData(0, 0, rotated.width, rotated.height);
  ed.corners = defaultCorners(ed.naturalW, ed.naturalH);
  ed.autoEnhance = false;
  ed.autoLevels = null;
  autoEnhanceBtn.classList.remove('active');
  layoutEditCanvas();
  drawEditCanvas();
  updatePreview();
});

/* ============================================================
   Brightness / exposure / contrast / shadows / highlights / saturation
   ============================================================ */
function bindSlider(slider, label, key) {
  slider.addEventListener('input', () => {
    ed[key] = parseInt(slider.value);
    label.textContent = slider.value;
    schedulePreviewUpdate();
  });
}
bindSlider(brightnessSlider, brightnessVal, 'brightness');
bindSlider(exposureSlider, exposureVal, 'exposure');
bindSlider(contrastSlider, contrastVal, 'contrast');
bindSlider(shadowsSlider, shadowsVal, 'shadows');
bindSlider(highlightsSlider, highlightsVal, 'highlights');
bindSlider(saturationSlider, saturationVal, 'saturation');

autoEnhanceBtn.addEventListener('click', () => {
  if (!ed.autoEnhance) {
    ed.autoLevels = computeAutoLevels(ed.srcImageData, ed.naturalW, ed.naturalH, ed.corners);
    ed.autoEnhance = true;
  } else {
    ed.autoEnhance = false;
  }
  autoEnhanceBtn.classList.toggle('active', ed.autoEnhance);
  updatePreview();
});

/* ============================================================
   Retouch (whiten spots/shadows) brush — painted on the preview
   ============================================================ */
retouchToggle.addEventListener('change', () => {
  ed.retouchActive = retouchToggle.checked;
  retouchFields.style.display = ed.retouchActive ? 'block' : 'none';
  previewCanvas.classList.toggle('retouch-active', ed.retouchActive);
});
clearRetouchBtn.addEventListener('click', () => {
  ed.maskCanvas = null;
  updatePreview();
});

function ensureMaskCanvas() {
  if (!ed.maskCanvas) {
    ed.maskCanvas = document.createElement('canvas');
    ed.maskCanvas.width = MASK_SIZE;
    ed.maskCanvas.height = MASK_SIZE;
  }
  return ed.maskCanvas;
}
function paintMaskDab(mctx, x, y, radius) {
  const g = mctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  mctx.fillStyle = g;
  mctx.beginPath();
  mctx.arc(x, y, radius, 0, Math.PI * 2);
  mctx.fill();
}
function paintAtPreviewPos(x, y) {
  const mask = ensureMaskCanvas();
  const mctx = mask.getContext('2d');
  const u = x / previewCanvas.width, v = y / previewCanvas.height;
  const mx = u * MASK_SIZE, my = v * MASK_SIZE;
  const brushFrac = parseInt(brushSizeSlider.value) / previewCanvas.width;
  const radius = brushFrac * MASK_SIZE;
  paintMaskDab(mctx, mx, my, radius);
}
function previewEventPos(e) {
  const rect = previewCanvas.getBoundingClientRect();
  const scaleX = previewCanvas.width / rect.width;
  const scaleY = previewCanvas.height / rect.height;
  return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY };
}
previewCanvas.addEventListener('pointerdown', (e) => {
  if (!ed.retouchActive) return;
  ed.isPaintingMask = true;
  previewCanvas.setPointerCapture(e.pointerId);
  const pos = previewEventPos(e);
  ed.lastPaintPos = pos;
  paintAtPreviewPos(pos.x, pos.y);
  updatePreview();
});
previewCanvas.addEventListener('pointermove', (e) => {
  if (!ed.retouchActive || !ed.isPaintingMask) return;
  const pos = previewEventPos(e);
  const last = ed.lastPaintPos || pos;
  const dist = Math.hypot(pos.x - last.x, pos.y - last.y);
  const steps = Math.max(1, Math.ceil(dist / 4));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    paintAtPreviewPos(last.x + (pos.x - last.x) * t, last.y + (pos.y - last.y) * t);
  }
  ed.lastPaintPos = pos;
  updatePreview();
});
function endPaint() { ed.isPaintingMask = false; ed.lastPaintPos = null; }
previewCanvas.addEventListener('pointerup', endPaint);
previewCanvas.addEventListener('pointercancel', endPaint);

/* ============================================================
   Live preview
   ============================================================ */
function currentAdjustSettings() {
  let mask = null;
  if (ed.maskCanvas) {
    const data = ed.maskCanvas.getContext('2d').getImageData(0, 0, MASK_SIZE, MASK_SIZE).data;
    mask = { data, size: MASK_SIZE };
  }
  return {
    brightness: ed.brightness, exposure: ed.exposure, contrast: ed.contrast,
    shadows: ed.shadows, highlights: ed.highlights, saturation: ed.saturation,
    autoEnhance: ed.autoEnhance, autoLevels: ed.autoLevels, mask
  };
}

function updatePreview() {
  if (!ed.sourceCanvas) return;
  const ratio = ed.mmH / ed.mmW;
  const pw = PREVIEW_MAX_W;
  const ph = Math.round(pw * ratio);
  previewCanvas.width = pw;
  previewCanvas.height = ph;
  const data = warpImage(ed.srcImageData, ed.naturalW, ed.naturalH, ed.corners, pw, ph, currentAdjustSettings());
  previewCanvas.getContext('2d').putImageData(data, 0, 0);
}

/* ============================================================
   Saving a page
   ============================================================ */
savePageBtn.addEventListener('click', async () => {
  const blob = await canvasToBlob(ed.sourceCanvas, 'image/jpeg', importQuality);
  const thumbData = previewCanvas.toDataURL('image/jpeg', 0.6);
  const maskDataUrl = ed.maskCanvas ? ed.maskCanvas.toDataURL('image/png') : null;

  const pageData = {
    id: editingPageId ?? ++pageIdCounter,
    sourceBlob: blob,
    naturalW: ed.naturalW, naturalH: ed.naturalH,
    corners: ed.corners.map(c => ({ x: c.x, y: c.y })),
    targetType: ed.targetType, mmW: ed.mmW, mmH: ed.mmH,
    name: ed.pageName.trim(),
    brightness: ed.brightness, exposure: ed.exposure, contrast: ed.contrast,
    shadows: ed.shadows, highlights: ed.highlights, saturation: ed.saturation,
    autoEnhance: ed.autoEnhance, autoLevels: ed.autoLevels,
    maskDataUrl,
    thumb: thumbData
  };

  if (editingPageId != null) {
    const idx = pages.findIndex(p => p.id === editingPageId);
    pages[idx] = pageData;
  } else {
    pages.push(pageData);
  }
  editingPageId = null;
  renderPageList();
  scheduleAutosave();

  if (uploadQueue.length > 0) {
    await processNextInQueue();
  } else {
    showOverview();
  }
});

/* ============================================================
   Overview: page list
   ============================================================ */
function renderPageList() {
  pageListEl.innerHTML = '';
  if (pages.length === 0) {
    pageListEl.innerHTML = '<p class="empty-state">No pages yet. Add a photo to get started.</p>';
    createPdfBtn.disabled = true;
    exportProjectBtn.disabled = true;
    return;
  }
  createPdfBtn.disabled = false;
  exportProjectBtn.disabled = false;
  pages.forEach((p, i) => {
    const row = document.createElement('div');
    row.className = 'page-item';

    const img = document.createElement('img');
    img.src = p.thumb;

    const info = document.createElement('div');
    info.className = 'info';
    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = p.name ? p.name : `Page ${i + 1} · ${TARGET_PRESETS[p.targetType].label}`;
    const sub = document.createElement('div');
    sub.className = 'sub-info';
    sub.textContent = p.name ? `${TARGET_PRESETS[p.targetType].label} · ${p.mmW}×${p.mmH}mm` : `${p.mmW}×${p.mmH}mm`;
    info.appendChild(name);
    info.appendChild(sub);

    const controls = document.createElement('div');
    controls.className = 'controls';
    const row1 = document.createElement('div');
    row1.className = 'row2';
    const editBtn = mkMiniBtn('✎', () => openEditorForExisting(p.id));
    const upBtn = mkMiniBtn('↑', () => movePage(i, -1));
    const downBtn = mkMiniBtn('↓', () => movePage(i, 1));
    const delBtn = mkMiniBtn('×', () => deletePage(p.id), true);
    row1.appendChild(upBtn);
    row1.appendChild(downBtn);
    const row2 = document.createElement('div');
    row2.className = 'row2';
    row2.appendChild(editBtn);
    row2.appendChild(delBtn);
    controls.appendChild(row1);
    controls.appendChild(row2);

    row.appendChild(img);
    row.appendChild(info);
    row.appendChild(controls);
    pageListEl.appendChild(row);
  });
}
function mkMiniBtn(label, onClick, danger) {
  const b = document.createElement('button');
  b.className = 'mini' + (danger ? ' danger' : '');
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}
function movePage(i, dir) {
  const j = i + dir;
  if (j < 0 || j >= pages.length) return;
  [pages[i], pages[j]] = [pages[j], pages[i]];
  renderPageList();
  scheduleAutosave();
}
function deletePage(id) {
  if (!confirm('Remove this page?')) return;
  pages = pages.filter(p => p.id !== id);
  renderPageList();
  scheduleAutosave();
}

/* ============================================================
   PDF export
   ============================================================ */
createPdfBtn.addEventListener('click', () => {
  downloadArea.style.display = 'none';
  exportProgress.style.display = 'none';
  generateBtn.style.display = 'block';
  qualityModalBg.classList.add('open');
});
closeQualityModal.addEventListener('click', () => qualityModalBg.classList.remove('open'));

function renderQualityGrid() {
  qualityGrid.innerHTML = '';
  QUALITY_PRESETS.forEach(q => {
    const b = document.createElement('button');
    b.className = 'quality-btn' + (q.id === selectedQuality ? ' active' : '');
    b.innerHTML = `<span><strong>${q.label}</strong><span class="meta">${q.meta}</span></span>`;
    b.addEventListener('click', () => { selectedQuality = q.id; renderQualityGrid(); });
    qualityGrid.appendChild(b);
  });
}
renderQualityGrid();

function sanitizeFilename(name) {
  return name.replace(/[\\/:*?"<>|]+/g, '').trim();
}
function timestampedName() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `scan_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

async function loadPageMask(page) {
  if (!page.maskDataUrl) return null;
  const canvas = await loadImageToCanvas(page.maskDataUrl, MASK_SIZE, MASK_SIZE);
  if (!canvas) return null;
  const data = canvas.getContext('2d').getImageData(0, 0, MASK_SIZE, MASK_SIZE).data;
  return { data, size: MASK_SIZE };
}

generateBtn.addEventListener('click', async () => {
  const quality = QUALITY_PRESETS.find(q => q.id === selectedQuality);
  generateBtn.disabled = true;
  exportProgress.style.display = 'block';
  downloadArea.style.display = 'none';

  const pagesData = [];
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    exportProgress.textContent = `Processing page ${i + 1} of ${pages.length}…`;
    await new Promise(r => setTimeout(r, 0));

    const canvas = await decodeToCanvas(p.sourceBlob);
    const srcData = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    const widthPx = Math.max(1, Math.round(p.mmW / 25.4 * quality.dpi));
    const heightPx = Math.max(1, Math.round(p.mmH / 25.4 * quality.dpi));
    const mask = await loadPageMask(p);
    const outData = warpImage(srcData, canvas.width, canvas.height, p.corners, widthPx, heightPx, {
      brightness: p.brightness, exposure: p.exposure, contrast: p.contrast,
      shadows: p.shadows, highlights: p.highlights, saturation: p.saturation,
      autoEnhance: p.autoEnhance, autoLevels: p.autoLevels, mask
    });
    const outCanvas = document.createElement('canvas');
    outCanvas.width = widthPx; outCanvas.height = heightPx;
    outCanvas.getContext('2d').putImageData(outData, 0, 0);
    const jpegBlob = await canvasToBlob(outCanvas, 'image/jpeg', quality.jpeg);
    const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
    pagesData.push({ mmW: p.mmW, mmH: p.mmH, widthPx, heightPx, jpegBytes });
  }

  exportProgress.textContent = 'Assembling PDF…';
  await new Promise(r => setTimeout(r, 0));
  const pdfBlob = await buildPdf(pagesData);
  const url = URL.createObjectURL(pdfBlob);
  downloadLink.href = url;
  const customName = sanitizeFilename(pdfNameInput.value || '');
  downloadLink.download = (customName ? customName : timestampedName()) + '.pdf';

  exportProgress.style.display = 'none';
  downloadArea.style.display = 'block';
  generateBtn.disabled = false;
  generateBtn.style.display = 'none';
});

/* ============================================================
   Init
   ============================================================ */
renderPageList();
loadAutosave();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
