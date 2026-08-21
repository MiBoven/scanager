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
const THUMB_W = 100;

/* ============================================================
   Theme
   ============================================================ */
const root = document.documentElement;
const themeToggle = document.getElementById('themeToggle');
function setTheme(t) {
  root.setAttribute('data-theme', t);
  localStorage.setItem('scanager-theme', t);
  themeToggle.textContent = t === 'dark' ? '◐' : '◑';
}
setTheme(localStorage.getItem('scanager-theme') || 'dark');
themeToggle.addEventListener('click', () => {
  setTheme(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
});

/* ============================================================
   App state
   ============================================================ */
let pages = [];          // finished pages ready for the PDF
let pageIdCounter = 0;
let uploadQueue = [];     // files waiting to be edited in this batch
let editingPageId = null; // set when re-editing an existing page

// Transient editor state (only while the editor is open)
let ed = {
  sourceCanvas: null,   // full-res canvas holding the current (possibly rotated) photo
  srcImageData: null,   // ImageData of sourceCanvas, cached for fast sampling
  naturalW: 0, naturalH: 0,
  corners: null,        // [{x,y} x4] in natural pixel coords, order TL,TR,BR,BL
  targetType: 'a4p',
  mmW: 210, mmH: 297,
  brightness: 0, contrast: 0,
  autoEnhance: false,
  autoLevels: null,
  dragIndex: -1,
  displayScale: 1
};

window.addEventListener('beforeunload', (e) => {
  if (pages.length > 0) { e.preventDefault(); e.returnValue = ''; }
});

/* ============================================================
   Elements
   ============================================================ */
const viewOverview = document.getElementById('view-overview');
const viewEditor = document.getElementById('view-editor');
const fileInput = document.getElementById('fileInput');
const addPhotosBtn = document.getElementById('addPhotosBtn');
const pageListEl = document.getElementById('pageList');
const createPdfBtn = document.getElementById('createPdfBtn');

const editorTitle = document.getElementById('editorTitle');
const backBtn = document.getElementById('backBtn');
const typeSelect = document.getElementById('typeSelect');
const squareFields = document.getElementById('squareFields');
const customFields = document.getElementById('customFields');
const squareSize = document.getElementById('squareSize');
const customW = document.getElementById('customW');
const customH = document.getElementById('customH');
const editCanvas = document.getElementById('editCanvas');
const editCtx = editCanvas.getContext('2d');
const rotateBtn = document.getElementById('rotateBtn');
const resetCornersBtn = document.getElementById('resetCornersBtn');
const brightnessSlider = document.getElementById('brightnessSlider');
const contrastSlider = document.getElementById('contrastSlider');
const brightnessVal = document.getElementById('brightnessVal');
const contrastVal = document.getElementById('contrastVal');
const autoEnhanceBtn = document.getElementById('autoEnhanceBtn');
const previewCanvas = document.getElementById('previewCanvas');
const savePageBtn = document.getElementById('savePageBtn');
const cancelEditBtn = document.getElementById('cancelEditBtn');

const qualityModalBg = document.getElementById('qualityModalBg');
const qualityGrid = document.getElementById('qualityGrid');
const exportProgress = document.getElementById('exportProgress');
const downloadArea = document.getElementById('downloadArea');
const downloadLink = document.getElementById('downloadLink');
const generateBtn = document.getElementById('generateBtn');
const closeQualityModal = document.getElementById('closeQualityModal');

let selectedQuality = 'good';

/* ============================================================
   Geometry: square-to-quad homography (Heckbert)
   Maps normalized (u,v) in [0,1]x[0,1] to the source pixel quad
   defined by corners ordered TL, TR, BR, BL.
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
    a11: p1.x - p0.x + a13 * p1.x,
    a21: p3.x - p0.x + a23 * p3.x,
    a31: p0.x,
    a12: p1.y - p0.y + a13 * p1.y,
    a22: p3.y - p0.y + a23 * p3.y,
    a32: p0.y,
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

/* Warp sourceImageData (sw x sh) through the corner quad into a destW x destH
   ImageData, applying optional auto-levels + brightness/contrast. */
function warpImage(srcData, sw, sh, corners, destW, destH, settings) {
  const H = computeSquareToQuad(corners[0], corners[1], corners[2], corners[3]);
  const out = new Uint8ClampedArray(destW * destH * 4);
  const src = srcData.data;
  const contrast255 = settings.contrast * 2.55;
  const cFactor = (259 * (contrast255 + 255)) / (255 * (259 - contrast255));
  const bOffset = settings.brightness * 1.27;
  const levels = settings.autoEnhance ? settings.autoLevels : null;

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
      r = clamp255(cFactor * (r - 128) + 128 + bOffset);
      g = clamp255(cFactor * (g - 128) + 128 + bOffset);
      b = clamp255(cFactor * (b - 128) + 128 + bOffset);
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
   Embeds each page's JPEG directly (DCTDecode) — no re-encoding,
   no external library needed.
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
  push(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A])); // binary marker comment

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

function defaultCorners(w, h) {
  return [
    { x: w * 0.08, y: h * 0.08 }, // TL
    { x: w * 0.92, y: h * 0.08 }, // TR
    { x: w * 0.92, y: h * 0.92 }, // BR
    { x: w * 0.08, y: h * 0.92 }  // BL
  ];
}

/* ============================================================
   Overview: adding photos
   ============================================================ */
addPhotosBtn.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const files = Array.from(fileInput.files).filter(f => f.type.startsWith('image/'));
  fileInput.value = '';
  if (files.length === 0) return;
  uploadQueue.push(...files);
  processNextInQueue();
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
  const canvas = await decodeToCanvas(file);
  await enterEditor(canvas, {
    targetType: 'a4p', mmW: 210, mmH: 297,
    brightness: 0, contrast: 0, autoEnhance: false, autoLevels: null,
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
  await enterEditor(canvas, {
    targetType: page.targetType, mmW: page.mmW, mmH: page.mmH,
    brightness: page.brightness, contrast: page.contrast,
    autoEnhance: page.autoEnhance, autoLevels: page.autoLevels,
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
  ed.brightness = settings.brightness;
  ed.contrast = settings.contrast;
  ed.autoEnhance = settings.autoEnhance;
  ed.autoLevels = settings.autoLevels;

  brightnessSlider.value = ed.brightness;
  contrastSlider.value = ed.contrast;
  brightnessVal.textContent = ed.brightness;
  contrastVal.textContent = ed.contrast;
  autoEnhanceBtn.classList.toggle('active', ed.autoEnhance);
  updateTypeButtons();
  updateSizeFieldsUI();
  layoutEditCanvas();
  drawEditCanvas();
  updatePreview();
}

function showEditor() { viewOverview.style.display = 'none'; viewEditor.style.display = 'block'; window.scrollTo(0, 0); }
function showOverview() { viewEditor.style.display = 'none'; viewOverview.style.display = 'block'; ed.sourceCanvas = null; ed.srcImageData = null; }

backBtn.addEventListener('click', () => { uploadQueue = []; showOverview(); });
cancelEditBtn.addEventListener('click', () => { uploadQueue = []; showOverview(); });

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

editCanvas.addEventListener('pointerdown', (e) => {
  const pos = canvasEventPos(e);
  let best = -1, bestDist = 26 * (editCanvas.width / (ed.naturalW * ed.displayScale)); // ~26 css px radius
  bestDist = 26;
  const pts = ed.corners.map(c => ({ x: c.x * ed.displayScale, y: c.y * ed.displayScale }));
  pts.forEach((p, i) => {
    const d = Math.hypot(p.x - pos.x, p.y - pos.y);
    if (d < bestDist) { bestDist = d; best = i; }
  });
  if (best >= 0) {
    ed.dragIndex = best;
    editCanvas.setPointerCapture(e.pointerId);
  }
});
editCanvas.addEventListener('pointermove', (e) => {
  if (ed.dragIndex < 0) return;
  const pos = canvasEventPos(e);
  const nx = Math.min(ed.naturalW, Math.max(0, pos.x / ed.displayScale));
  const ny = Math.min(ed.naturalH, Math.max(0, pos.y / ed.displayScale));
  ed.corners[ed.dragIndex] = { x: nx, y: ny };
  drawEditCanvas();
  schedulePreviewUpdate();
});
function endDrag(e) { ed.dragIndex = -1; }
editCanvas.addEventListener('pointerup', endDrag);
editCanvas.addEventListener('pointercancel', endDrag);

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
   Brightness / contrast / auto-enhance
   ============================================================ */
brightnessSlider.addEventListener('input', () => {
  ed.brightness = parseInt(brightnessSlider.value);
  brightnessVal.textContent = ed.brightness;
  schedulePreviewUpdate();
});
contrastSlider.addEventListener('input', () => {
  ed.contrast = parseInt(contrastSlider.value);
  contrastVal.textContent = ed.contrast;
  schedulePreviewUpdate();
});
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
   Live preview
   ============================================================ */
function updatePreview() {
  if (!ed.sourceCanvas) return;
  const ratio = ed.mmH / ed.mmW;
  const pw = PREVIEW_MAX_W;
  const ph = Math.round(pw * ratio);
  previewCanvas.width = pw;
  previewCanvas.height = ph;
  const data = warpImage(ed.srcImageData, ed.naturalW, ed.naturalH, ed.corners, pw, ph, {
    brightness: ed.brightness, contrast: ed.contrast, autoEnhance: ed.autoEnhance, autoLevels: ed.autoLevels
  });
  previewCanvas.getContext('2d').putImageData(data, 0, 0);
}

/* ============================================================
   Saving a page
   ============================================================ */
savePageBtn.addEventListener('click', async () => {
  const blob = await canvasToBlob(ed.sourceCanvas, 'image/png', 1);
  const thumbData = previewCanvas.toDataURL('image/jpeg', 0.6);

  const pageData = {
    id: editingPageId ?? ++pageIdCounter,
    sourceBlob: blob,
    naturalW: ed.naturalW, naturalH: ed.naturalH,
    corners: ed.corners.map(c => ({ x: c.x, y: c.y })),
    targetType: ed.targetType, mmW: ed.mmW, mmH: ed.mmH,
    brightness: ed.brightness, contrast: ed.contrast,
    autoEnhance: ed.autoEnhance, autoLevels: ed.autoLevels,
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
    return;
  }
  createPdfBtn.disabled = false;
  pages.forEach((p, i) => {
    const row = document.createElement('div');
    row.className = 'page-item';

    const img = document.createElement('img');
    img.src = p.thumb;

    const info = document.createElement('div');
    info.className = 'info';
    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = `Page ${i + 1} · ${TARGET_PRESETS[p.targetType].label}`;
    const sub = document.createElement('div');
    sub.className = 'sub-info';
    sub.textContent = `${p.mmW}×${p.mmH}mm`;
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
}
function deletePage(id) {
  if (!confirm('Remove this page?')) return;
  pages = pages.filter(p => p.id !== id);
  renderPageList();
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

generateBtn.addEventListener('click', async () => {
  const quality = QUALITY_PRESETS.find(q => q.id === selectedQuality);
  generateBtn.disabled = true;
  exportProgress.style.display = 'block';
  downloadArea.style.display = 'none';

  const pagesData = [];
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    exportProgress.textContent = `Processing page ${i + 1} of ${pages.length}…`;
    await new Promise(r => setTimeout(r, 0)); // let the UI repaint

    const canvas = await decodeToCanvas(p.sourceBlob);
    const srcData = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    const widthPx = Math.max(1, Math.round(p.mmW / 25.4 * quality.dpi));
    const heightPx = Math.max(1, Math.round(p.mmH / 25.4 * quality.dpi));
    const outData = warpImage(srcData, canvas.width, canvas.height, p.corners, widthPx, heightPx, {
      brightness: p.brightness, contrast: p.contrast, autoEnhance: p.autoEnhance, autoLevels: p.autoLevels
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
  const stamp = new Date().toISOString().slice(0, 10);
  downloadLink.download = `scan_${stamp}.pdf`;

  exportProgress.style.display = 'none';
  downloadArea.style.display = 'block';
  generateBtn.disabled = false;
  generateBtn.style.display = 'none';
});

/* ============================================================
   Init
   ============================================================ */
renderPageList();
