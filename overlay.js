'use strict';
/* Phase 2: chord overlay. Each box is tightened to the real ink, token x-positions come from the ink columns,
   and one font size (from the median ink height) is used for the whole song. */
let editMode = false, delMode = false, drag = null, tapSelectMode = false, tapPoint = null;
let regionSelection = null, regionBaseSize = null, regionPreviewTransformLock = null, tessP = null, ocrWorker = null;
let regionHoldTimer = null, regionRepeatTimer = null, regionHoldPointerId = null, regionHoldRepeated = false;
let regionPreviewGesture = null, regionResizeMode = false;
let regionMoveStep = 8;
const cv = $('#stageOverlayCanvas');
const toksOf = t => t.trim().split(/\s+/).filter(Boolean);

const OV_CFG = CK_CONFIG.OVERLAY;
function fontSize(meta) {
  const hs = (meta.overlays || []).map(o => o.ih || o.h * OV_CFG.FALLBACK_IH_RATIO).sort((a, b) => a - b);
  if (!hs.length) return OV_CFG.DEFAULT_FONT_SIZE;
  return hs[Math.floor(hs.length / 2)] / OV_CFG.CAP_HEIGHT_RATIO * (meta.fs || 1);
}

function drawChordOverlay(ctx, meta, overlay, size, theme) {
  ctx.fillStyle = `rgb(${theme.bg})`;
  ctx.fillRect(overlay.x, overlay.y, overlay.w, overlay.h);
  const tokens = toksOf(overlay.text).map(chord => Transpose.chord(chord, meta.semis || 0, !!meta.flat));
  const widths = tokens.map(token => ctx.measureText(token).width);
  let xs = overlay.xs && overlay.xs.length === tokens.length ? overlay.xs : null;
  if (!xs) {
    const total = widths.reduce((a, b) => a + b, 0);
    const gap = tokens.length > 1 ? Math.max(size * OV_CFG.TOKEN_GAP_RATIO, (overlay.w - 6 - total) / (tokens.length - 1)) : 0;
    let x = overlay.x + 3;
    xs = widths.map(width => { const p = x; x += width + gap; return p; });
  }
  ctx.fillStyle = `rgb(${theme.fg})`;
  let end = -1e9;
  tokens.forEach((token, i) => {
    const x = Math.max(xs[i], end + size * OV_CFG.TOKEN_GAP_RATIO);
    ctx.fillText(token, x, overlay.base ?? overlay.y + overlay.h * 0.8);
    end = x + widths[i];
  });
}

function drawOverlays(ctx, meta) {
  if (!meta) return;
  const theme = CanvasEngine.THEMES[settings.theme] || CanvasEngine.THEMES.original;
  const size = fontSize(meta);
  ctx.font = `bold ${size}px system-ui,"Noto Sans Thai",sans-serif`; ctx.textBaseline = 'alphabetic';
  for (const overlay of meta.overlays || []) drawChordOverlay(ctx, meta, overlay, size, theme);
  if (editMode) {
    ctx.lineWidth = Math.max(2, ctx.canvas.width / 400); ctx.strokeStyle = OV_CFG.EDIT_STROKE;
    for (const o of meta.overlays || []) ctx.strokeRect(o.x, o.y, o.w, o.h);
    if (drag) { const r = rectOf(drag); ctx.setLineDash([10, 6]); ctx.strokeRect(r.x, r.y, r.w, r.h); ctx.setLineDash([]); }
    if (regionSelection) {
      const r = regionRect();
      ctx.setLineDash([10, 6]);
      ctx.strokeRect(r.x, r.y, r.w, r.h);
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(regionSelection.x - 12, regionSelection.y);
      ctx.lineTo(regionSelection.x + 12, regionSelection.y);
      ctx.moveTo(regionSelection.x, regionSelection.y - 12);
      ctx.lineTo(regionSelection.x, regionSelection.y + 12);
      ctx.stroke();
    }
  }
}
const rectOf = d => ({ x: Math.min(d.a.x, d.b.x), y: Math.min(d.a.y, d.b.y), w: Math.abs(d.a.x - d.b.x), h: Math.abs(d.a.y - d.b.y) });
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
function regionMinimumSize() {
  return { w: Math.min(OV_CFG.MIN_DRAG, curBmp.width), h: Math.min(OV_CFG.MIN_DRAG, curBmp.height) };
}
const REGION_MAX_PREVIEW_FRACTION = 0.7;
function constrainRegion(region) {
  const min = regionMinimumSize();
  const w = clamp(region.w, min.w, curBmp.width), h = clamp(region.h, min.h, curBmp.height);
  return {
    x: clamp(region.x, w / 2, curBmp.width - w / 2),
    y: clamp(region.y, h / 2, curBmp.height - h / 2),
    w, h
  };
}
function regionPreviewTransform() {
  return regionPreviewTransformLock || calculateRegionPreviewTransform();
}
function constrainRegionToPreview(region) {
  if (!regionPreviewTransformLock) return constrainRegion(region);
  const constrained = constrainRegion(region);
  const transform = regionPreviewTransform();
  const min = regionMinimumSize();
  const maxW = Math.max(min.w, transform.sourceW * REGION_MAX_PREVIEW_FRACTION);
  const maxH = Math.max(min.h, transform.sourceH * REGION_MAX_PREVIEW_FRACTION);
  const w = Math.min(constrained.w, maxW), h = Math.min(constrained.h, maxH);
  return {
    x: clamp(region.x, Math.max(w / 2, transform.sourceX + w / 2), Math.min(curBmp.width - w / 2, transform.sourceX + transform.sourceW - w / 2)),
    y: clamp(region.y, Math.max(h / 2, transform.sourceY + h / 2), Math.min(curBmp.height - h / 2, transform.sourceY + transform.sourceH - h / 2)),
    w, h
  };
}
function regionRect(region = regionSelection) {
  return { x: region.x - region.w / 2, y: region.y - region.h / 2, w: region.w, h: region.h };
}
const pt = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height }; };

function calculateRegionPreviewTransform() {
  const canvas = $('#chordRegionPreview');
  const region = regionRect();
  const sourceW = Math.min(curBmp.width, region.w * 2.5);
  const sourceH = Math.min(curBmp.height, region.h * 4.5);
  const sourceX = clamp(regionSelection.x - sourceW / 2, 0, curBmp.width - sourceW);
  const sourceY = clamp(regionSelection.y - sourceH / 2, 0, curBmp.height - sourceH);
  const scale = Math.min(canvas.width / sourceW, canvas.height / sourceH);
  const drawW = sourceW * scale, drawH = sourceH * scale;
  return {
    sourceX, sourceY, sourceW, sourceH, scale,
    drawX: (canvas.width - drawW) / 2,
    drawY: (canvas.height - drawH) / 2
  };
}

function updateRegionPreview() {
  const canvas = $('#chordRegionPreview'), ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!regionSelection || !curBmp) return;

  const region = regionRect(), transform = regionPreviewTransform();
  const { sourceX, sourceY, sourceW, sourceH, scale, drawX, drawY } = transform;
  const drawW = sourceW * scale, drawH = sourceH * scale;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(curBmp, sourceX, sourceY, sourceW, sourceH, drawX, drawY, drawW, drawH);

  const theme = CanvasEngine.THEMES[settings.theme] || CanvasEngine.THEMES.original;
  const size = fontSize(cur);
  ctx.save();
  ctx.translate(drawX, drawY);
  ctx.scale(scale, scale);
  ctx.translate(-sourceX, -sourceY);
  ctx.beginPath();
  ctx.rect(sourceX, sourceY, sourceW, sourceH);
  ctx.clip();
  ctx.font = `bold ${size}px system-ui,"Noto Sans Thai",sans-serif`;
  ctx.textBaseline = 'alphabetic';
  for (const overlay of cur.overlays || []) {
    if (overlay.x + overlay.w <= sourceX || overlay.x >= sourceX + sourceW ||
        overlay.y + overlay.h <= sourceY || overlay.y >= sourceY + sourceH) continue;
    drawChordOverlay(ctx, cur, overlay, size, theme);
    ctx.strokeStyle = OV_CFG.EDIT_STROKE;
    ctx.lineWidth = 2 / scale;
    ctx.strokeRect(overlay.x, overlay.y, overlay.w, overlay.h);
  }
  ctx.restore();

  const boxX = drawX + (region.x - sourceX) * scale;
  const boxY = drawY + (region.y - sourceY) * scale;
  ctx.strokeStyle = '#ffcc00';
  ctx.lineWidth = 4;
  ctx.setLineDash([9, 6]);
  ctx.strokeRect(boxX, boxY, region.w * scale, region.h * scale);
  ctx.setLineDash([]);
  ctx.beginPath();
  const centerX = drawX + (regionSelection.x - sourceX) * scale;
  const centerY = drawY + (regionSelection.y - sourceY) * scale;
  ctx.moveTo(centerX - 12, centerY);
  ctx.lineTo(centerX + 12, centerY);
  ctx.moveTo(centerX, centerY - 12);
  ctx.lineTo(centerX, centerY + 12);
  ctx.stroke();
}
function beginRegionSelection(point) {
  const rect = cv.getBoundingClientRect();
  regionSelection = constrainRegion({
    x: point.x,
    y: point.y,
    w: 120 * cv.width / rect.width,
    h: 48 * cv.height / rect.height
  });
  regionBaseSize = { w: regionSelection.w, h: regionSelection.h };
  regionPreviewTransformLock = null;
  regionResizeMode = false;
  $('#chordRegionResize').setAttribute('aria-pressed', 'false');
  $('#chordRegionResize').classList.remove('on');
  $('#chordRegionPreview').classList.remove('resize-mode');
  $('#chordRegionPreviewHint').textContent = I18n.t('ลากภาพขยายเพื่อเลื่อนกรอบ หรือใช้ปุ่มลูกศรปรับละเอียด');
  $('#chordRegionScale').value = '100';
  updateRegionScaleLabel();
  paint();
  updateRegionPreview();
  $('#chordRegionDlg').showModal();
}
function adjustRegion(action) {
  if (!regionSelection) return;
  const region = { ...regionSelection };
  const rect = cv.getBoundingClientRect();
  const stepX = regionMoveStep * cv.width / rect.width;
  const stepY = regionMoveStep * cv.height / rect.height;
  if (action === 'move-left') region.x -= stepX;
  else if (action === 'move-right') region.x += stepX;
  else if (action === 'move-up') region.y -= stepY;
  else if (action === 'move-down') region.y += stepY;
  else return;
  regionSelection = constrainRegionToPreview(region);
  paint();
  updateRegionPreview();
}
const preview = $('#chordRegionPreview');
preview.addEventListener('pointerdown', e => {
  if (!regionSelection || e.button !== 0) return;
  const rect = preview.getBoundingClientRect(), transform = regionPreviewTransform();
  preview.setPointerCapture(e.pointerId);
  regionPreviewGesture = {
    id: e.pointerId,
    mode: regionResizeMode ? 'resize' : 'move',
    startX: e.clientX,
    startY: e.clientY,
    centerX: regionSelection.x,
    centerY: regionSelection.y,
    width: regionSelection.w,
    height: regionSelection.h,
    pixelsPerCssX: preview.width / rect.width / transform.scale,
    pixelsPerCssY: preview.height / rect.height / transform.scale,
    moved: false
  };
});
preview.addEventListener('pointermove', e => {
  const gesture = regionPreviewGesture;
  if (!gesture || gesture.id !== e.pointerId) return;
  const dx = e.clientX - gesture.startX, dy = e.clientY - gesture.startY;
  if (!gesture.moved && Math.hypot(dx, dy) < 3) return;
  gesture.moved = true;
  if (gesture.mode === 'resize') {
    regionSelection = constrainRegionToPreview({
      ...regionSelection,
      w: gesture.width + dx * gesture.pixelsPerCssX,
      h: gesture.height + dy * gesture.pixelsPerCssY
    });
  } else {
    regionSelection = constrainRegionToPreview({
      ...regionSelection,
      x: gesture.centerX + dx * gesture.pixelsPerCssX,
      y: gesture.centerY + dy * gesture.pixelsPerCssY
    });
  }
  paint();
  updateRegionPreview();
});
function finishPreviewGesture(e) {
  const gesture = regionPreviewGesture;
  if (!gesture || gesture.id !== e.pointerId) return;
  regionPreviewGesture = null;
  if (gesture.mode === 'resize' && gesture.moved && $('#chordRegionScale').value === '100') {
    regionBaseSize = { w: regionSelection.w, h: regionSelection.h };
  }
}
preview.addEventListener('pointerup', e => finishPreviewGesture(e));
preview.addEventListener('pointercancel', e => finishPreviewGesture(e));

function updateRegionScaleLabel() {
  const input = $('#chordRegionScale'), value = input.value;
  $('#chordRegionScaleValue').textContent = `${value}%`;
  input.setAttribute('aria-valuetext', `${value}%`);
  input.style.setProperty('--range-progress', `${value}%`);
}
function setRegionScale(value) {
  if (!regionSelection || !regionBaseSize) return;
  regionPreviewTransformLock = null;
  const min = regionMinimumSize();
  const minScale = Math.min(1, Math.max(min.w / regionBaseSize.w, min.h / regionBaseSize.h));
  const scale = minScale + (1 - minScale) * value / 100;
  regionSelection = constrainRegionToPreview({
    ...regionSelection,
    w: regionBaseSize.w * scale,
    h: regionBaseSize.h * scale
  });
  if (regionResizeMode) regionPreviewTransformLock = calculateRegionPreviewTransform();
  updateRegionScaleLabel();
  paint();
  updateRegionPreview();
}
function updateRegionStepLabel() {
  const input = $('#chordRegionStepSize'), value = +input.value;
  regionMoveStep = value;
  $('#chordRegionStepValue').textContent = `${value} px`;
  input.setAttribute('aria-valuetext', `${value} screen pixels`);
  input.style.setProperty('--range-progress', `${(value - +input.min) / (+input.max - +input.min) * 100}%`);
}
function stopRegionHold(pointerId, cancelled = false) {
  if (pointerId != null && pointerId !== regionHoldPointerId) return;
  clearTimeout(regionHoldTimer);
  clearInterval(regionRepeatTimer);
  regionHoldTimer = null;
  regionRepeatTimer = null;
  regionHoldPointerId = null;
  if (cancelled) regionHoldRepeated = false;
}

/* Find the real ink inside the dragged rectangle (uses CanvasEngine local-background ink detection). */
function inkBox(r) {
  const x0 = Math.max(0, Math.floor(r.x)), y0 = Math.max(0, Math.floor(r.y));
  const w = Math.min(Math.ceil(r.w), curBmp.width - x0), h = Math.min(Math.ceil(r.h), curBmp.height - y0);
  if (w < 4 || h < 4) return null;
  const ink = CanvasEngine.inkOfRect(curBmp, x0, y0, w, h, true);
  const col = new Uint16Array(w), row = new Uint16Array(h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (ink[y * w + x] > CanvasEngine.INK_BIN) { col[x]++; row[y]++; }
  }
  const top = row.findIndex(v => v > 0); if (top < 0) return null;
  const bot = h - 1 - [...row].reverse().findIndex(v => v > 0), ih = bot - top + 1, gapMin = Math.max(OV_CFG.INK_GAP_MIN, ih * OV_CFG.INK_GAP_FACTOR);
  const starts = []; let first = -1, last = -1, gap = 1e9;
  for (let x = 0; x < w; x++) {
    if (col[x] > 0) { if (gap > gapMin) starts.push(x0 + x); if (first < 0) first = x; last = x; gap = 0; } else gap++;
  }
  const pad = OV_CFG.BOX_PAD;
  return { box: { x: x0 + first - pad, y: y0 + top - pad, w: last - first + 1 + pad * 2, h: ih + pad * 2 }, base: y0 + bot + 1, ih, starts };
}

function setDelMode(on) {
  delMode = on && editMode;
  $('#stDelMode').classList.toggle('on', delMode);
  $('#stDelMode').setAttribute('aria-pressed', String(delMode));
}
function updateTapSelectButton() {
  const button = $('#stTapSelect');
  button.classList.toggle('on', tapSelectMode);
  button.setAttribute('aria-pressed', String(tapSelectMode));
}
function setEdit(on) {
  if (on && cur && cur.type === 'text') {
    setDelMode(false);
    editMode = false;
    tapSelectMode = false;
    tapPoint = null;
    regionSelection = null;
    $('#stEditTools').hidden = true;
    $('#stEdit').classList.remove('on');
    $('#stEdit').setAttribute('aria-pressed', 'false');
    $('#stage').classList.remove('editing');
    cv.style.touchAction = '';
    updateTapSelectButton();
    paint();
    toast('TXT ใช้ตัวแก้เนื้อเพลงและคอร์ด ไม่ใช่โหมดแก้คอร์ดบนภาพ');
    return;
  }
  if (on && typeof Freehand !== 'undefined') Freehand.setMode(false);
  editMode = on; drag = null; tapPoint = null; regionSelection = null; tapSelectMode = false;
  if (!on && $('#chordRegionDlg').open) $('#chordRegionDlg').close();
  if (!on) setDelMode(false);
  $('#stEditTools').hidden = !on;
  $('#stEdit').classList.toggle('on', on); $('#stage').classList.toggle('editing', on);
  $('#stEdit').setAttribute('aria-pressed', String(on));
  updateTapSelectButton();
  cv.style.touchAction = on ? 'none' : '';
  if (on) {
    if (typeof setStageQuickMenuOpen === 'function') setStageQuickMenuOpen(false);
    if (typeof fitStageImage === 'function') fitStageImage();
    if (typeof hideStageTopBar === 'function') hideStageTopBar();
  }
  else {
    if (typeof fitStageImage === 'function') fitStageImage();
    if (typeof showStrip === 'function') showStrip();
  }
  paint();
}
$('#stEdit').onclick = () => {
  if (cur && cur.type === 'text') {
    if (typeof setStageQuickMenuOpen === 'function') setStageQuickMenuOpen(false);
    if (typeof window.openTextEdit === 'function') window.openTextEdit(cur);
    else toast('TXT ใช้ตัวแก้เนื้อเพลงและคอร์ด ไม่ใช่โหมดแก้คอร์ดบนภาพ');
    return;
  }
  setEdit(!editMode);
};
$('#stEditDone').onclick = () => setEdit(false);
$('#stTapSelect').onclick = () => {
  if (!editMode) return;
  tapSelectMode = !tapSelectMode;
  if (tapSelectMode) setDelMode(false);
  updateTapSelectButton();
  toast(I18n.t(tapSelectMode ? 'แตะตำแหน่งคอร์ดเพื่อปรับกรอบ' : 'ลากคลุมกรอบคอร์ด'));
};
$('#stDelMode').onclick = () => {
  setDelMode(!delMode);
  toast(delMode ? 'โหมดจิ้มลบ: แตะกล่องคอร์ดที่ต้องการลบ' : 'กลับสู่โหมดแก้คอร์ดปกติ');
};

const OCR_WHITELIST = CK_CONFIG.OCR.WHITELIST;
const OCR_OUTPUT = { text: true, blocks: true, hocr: false, tsv: false };

// แคช promise ของ worker กันสร้างซ้ำเมื่อถูกเรียกพร้อมกัน (สร้างครั้งแรกตอนใช้งานครั้งแรก)
let ocrWorkerP = null;
function ensureOcrWorker() {
  if (!ocrWorkerP) {
    ocrWorkerP = (async () => {
      const T = await loadTess();
      if (!T) { ocrWorkerP = null; return null; }
      const w = await T.createWorker('eng', 1, {
        workerPath: 'libs/worker.min.js',
        corePath: 'libs/core',
        langPath: 'libs/tessdata'
      });
      await w.setParameters({
        tessedit_char_whitelist: OCR_WHITELIST,
        tessedit_pageseg_mode: '7'
      });
      ocrWorker = w;
      return w;
    })().catch(err => { ocrWorkerP = null; throw err; });
  }
  return ocrWorkerP;
}

function mergeOverlays(meta, found) {
  const existing = meta.overlays || [];
  let added = 0;
  for (const ov of found) {
    const overlaps = existing.some(e =>
      ov.x < e.x + e.w && ov.x + ov.w > e.x &&
      ov.y < e.y + e.h && ov.y + ov.h > e.y
    );
    if (!overlaps) { existing.push(ov); added++; }
  }
  meta.overlays = existing;
  return added;
}

/* ---------- Auto OCR: สแกนคอร์ดทั้งหน้าด้วยปุ่มเดียว ---------- */
$('#stAutoScan').onclick = async () => {
  if (!cur || !curBmp) return toast('ยังไม่ได้เปิดเพลง');
  const btn = $('#stAutoScan');
  btn.disabled = true;
  const orig = btn.textContent;
  btn.textContent = I18n.t('⏳ กำลังสแกน…');
  try {
    const w = await ensureOcrWorker();
    if (!w) return toast('ไม่พบ Tesseract — วาง /libs ให้ครบก่อนใช้ Auto สแกน');
    await w.setParameters({ tessedit_pageseg_mode: '3' });
    let found;
    try {
      found = await CanvasEngine.autoScanChords(curBmp, w);
    } finally {
      await w.setParameters({ tessedit_pageseg_mode: '7' });
    }
    if (!found.length) return toast('ไม่พบแถวคอร์ดในภาพ — ลองลากกรอบเองแทน');

    const added = mergeOverlays(cur, found);
    await DB.putMeta(cur);
    paint();
    updateKeyUI();
    toast(I18n.t('Auto สแกน: เพิ่ม {added} แถว (พบ {found} แถวคอร์ด)', { added, found: found.length }));
  } catch (err) {
    toast(I18n.t('Auto สแกนล้มเหลว: {error}', { error: I18n.t(err.message || String(err)) }));
  } finally {
    btn.disabled = false;
    btn.textContent = orig;
  }
};

/* ---------- Batch Auto Scan: ทดสอบสแกนคอร์ดทั้งคลัง ---------- */
$('#btnBatchOcr').onclick = async () => {
  if (!songs.length) return toast('ยังไม่มีเพลงในคลัง');
  const btn = $('#btnBatchOcr');
  btn.disabled = true;
  const orig = btn.textContent;
  try {
    const w = await ensureOcrWorker();
    if (!w) return toast('ไม่พบ Tesseract — วาง /libs ให้ครบก่อนใช้ Auto สแกน');
    await w.setParameters({ tessedit_pageseg_mode: '3' });
    let scanned = 0, totalAdded = 0, totalFound = 0;
    try {
      for (let i = 0; i < songs.length; i++) {
        btn.textContent = I18n.t('⏳ สแกน {current}/{total}…', { current: i + 1, total: songs.length });
        const meta = songs[i];
        const blob = await DB.image(meta.id);
        if (!blob) continue;
        const bmp = await CanvasEngine.load(blob);
        try {
          const found = await CanvasEngine.autoScanChords(bmp, w);
          totalFound += found.length;
          if (found.length) {
            totalAdded += mergeOverlays(meta, found);
            await DB.putMeta(meta);
          }
          scanned++;
        } finally {
          bmp.close();
        }
      }
    } finally {
      await w.setParameters({ tessedit_pageseg_mode: '7' });
    }
    if (cur && !$('#stage').hidden) { paint(); updateKeyUI(); }
    toast(I18n.t('ทดสอบ Auto Scan {count} เพลง: เพิ่ม {added} แถว (พบ {found} แถว)', {
      count: scanned, added: totalAdded, found: totalFound
    }));
  } catch (err) {
    toast(I18n.t('Batch Auto Scan ล้มเหลว: {error}', { error: I18n.t(err.message || String(err)) }));
  } finally {
    btn.disabled = false;
    btn.textContent = orig;
  }
};

/* ---------- In-app Chord Dialog (replaces prompt) ---------- */
const CHORD_CHIP_ROWS = Array.isArray(OV_CFG.CHIPS?.[0])
  ? OV_CFG.CHIPS
  : [OV_CFG.CHIPS || []];
(() => {
  const box = $('#chordChips');
  if (!box) return;
  box.textContent = '';
  CHORD_CHIP_ROWS.forEach(rowSyms => {
    const row = document.createElement('div');
    row.className = 'chord-chip-row';
    rowSyms.forEach(sym => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = sym;
      b.onclick = () => {
        const inp = $('#chordInput');
        const s = inp.selectionStart ?? inp.value.length;
        const e = inp.selectionEnd ?? inp.value.length;
        inp.value = inp.value.slice(0, s) + sym + inp.value.slice(e);
        inp.focus();
        inp.setSelectionRange(s + sym.length, s + sym.length);
      };
      row.append(b);
    });
    box.append(row);
  });
  const backBtn = $('#chordBackspace');
  if (backBtn) {
    backBtn.onclick = () => {
      const inp = $('#chordInput');
      const s = inp.selectionStart ?? inp.value.length;
      const e = inp.selectionEnd ?? inp.value.length;
      if (e > s) {
        inp.value = inp.value.slice(0, s) + inp.value.slice(e);
        inp.focus();
        inp.setSelectionRange(s, s);
      } else if (s > 0) {
        inp.value = inp.value.slice(0, s - 1) + inp.value.slice(e);
        inp.focus();
        inp.setSelectionRange(s - 1, s - 1);
      } else {
        inp.focus();
      }
    };
  }
})();

function askChord(title, initialVal = '', canDelete = false) {
  return new Promise(resolve => {
    const dlg = $('#chordDlg'), inp = $('#chordInput'), del = $('#chordDel');
    $('#chordDlgTitle').textContent = title;
    inp.value = initialVal;
    del.hidden = !canDelete;

    let done = false;
    const finish = val => {
      if (done) return;
      done = true;
      if (dlg.open) dlg.close();
      resolve(val);
    };
    $('#chordOk').onclick = () => finish(inp.value);
    $('#chordCancel').onclick = () => finish(null);
    del.onclick = () => finish('');
    dlg.oncancel = e => { e.preventDefault(); finish(null); };
    dlg.onclick = e => { if (e.target === dlg) finish(null); };
    inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); finish(inp.value); } };

    dlg.showModal();
    inp.focus();
    inp.select();
  });
}
cv.addEventListener('pointerdown', e => {
  if (!editMode) return;
  cv.setPointerCapture(e.pointerId);
  if (tapSelectMode) { tapPoint = pt(e); return; }
  drag = { a: pt(e), b: pt(e) };
});
cv.addEventListener('pointermove', e => { if (drag && !delMode) { drag.b = pt(e); paint(); } });
cv.addEventListener('pointerup', async e => {
  if (tapPoint) {
    const point = tapPoint;
    tapPoint = null;
    const hit = await editAt(point);
    if (delMode || hit) { paint(); return; }
    beginRegionSelection(point);
    return;
  }
  if (!drag) return; drag.b = pt(e); const r = rectOf(drag); drag = null;
  paint();
  if (delMode || r.w < OV_CFG.MIN_DRAG || r.h < OV_CFG.MIN_DRAG) return editAt(pt(e));
  await processChordRegion(r);
});
cv.addEventListener('pointercancel', () => {
  if (!drag && !tapPoint) return;
  drag = null;
  tapPoint = null;
  paint();
});
function overlappingOverlays(region) {
  return (cur.overlays || []).filter(overlay => {
    const width = Math.max(0, Math.min(region.x + region.w, overlay.x + overlay.w) - Math.max(region.x, overlay.x));
    const height = Math.max(0, Math.min(region.y + region.h, overlay.y + overlay.h) - Math.max(region.y, overlay.y));
    return width * height >= overlay.w * overlay.h * 0.2;
  });
}
function splitRegionByInk(region, count) {
  const x = Math.max(0, Math.floor(region.x)), y = Math.max(0, Math.floor(region.y));
  const w = Math.min(Math.ceil(region.w), curBmp.width - x), h = Math.min(Math.ceil(region.h), curBmp.height - y);
  if (count < 2 || w < count * 4 || h < 4) return [];
  const ink = CanvasEngine.inkOfRect(curBmp, x, y, w, h, true), columns = new Uint16Array(w);
  const rows = new Uint16Array(h);
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    if (ink[py * w + px] > CanvasEngine.INK_BIN) { columns[px]++; rows[py]++; }
  }
  let top = rows.findIndex(value => value > 0);
  if (top < 0) return [];
  let bottom = h - 1;
  while (bottom >= top && !rows[bottom]) bottom--;
  const gapMin = Math.max(OV_CFG.INK_GAP_MIN, (bottom - top + 1) * OV_CFG.INK_GAP_FACTOR);
  const groups = [];
  let first = -1, last = -1, gap = 0;
  for (let px = 0; px < w; px++) {
    if (columns[px]) {
      if (first < 0 || gap > gapMin) {
        if (first >= 0) groups.push({ first, last });
        first = px;
      }
      last = px;
      gap = 0;
    } else if (first >= 0) gap++;
  }
  if (first >= 0) groups.push({ first, last });
  if (groups.length === count) {
    return groups.map((group, index) => {
      const left = index ? Math.floor((groups[index - 1].last + group.first) / 2) : group.first;
      const right = index + 1 < groups.length ? Math.ceil((group.last + groups[index + 1].first) / 2) : group.last + 1;
      return { x: x + left, y: region.y, w: right - left, h: region.h };
    });
  }
  return Array.from({ length: count }, (_, index) => ({
    x: region.x + region.w * index / count,
    y: region.y,
    w: region.w / count,
    h: region.h
  }));
}
function chordOverlayFromBox(box, text) {
  const region = {
    x: Math.max(0, box.x - OV_CFG.BOX_PAD),
    y: Math.max(0, box.y - OV_CFG.BOX_PAD),
    w: box.w + OV_CFG.BOX_PAD * 2,
    h: box.h + OV_CFG.BOX_PAD * 2
  };
  const ink = inkBox(region);
  if (!ink) return null;
  return { ...ink.box, base: ink.base, ih: ink.ih, text, xs: ink.starts.length === 1 ? ink.starts : null };
}
async function prepareChordOverlays(region, text, words = []) {
  const tokens = toksOf(text);
  if (!tokens.length) return [];
  if (words.length === tokens.length) {
    const overlays = words.map((word, index) => chordOverlayFromBox(word.box, tokens[index]));
    if (overlays.every(Boolean)) return overlays;
  }
  if (tokens.length === 1) {
    const ink = inkBox(region);
    return ink ? [{ ...ink.box, base: ink.base, ih: ink.ih, text: tokens[0], xs: ink.starts.length === 1 ? ink.starts : null }] : [];
  }
  const parts = splitRegionByInk(region, tokens.length);
  const overlays = [];
  for (let index = 0; index < tokens.length; index++) {
    const ink = inkBox(parts[index] || region);
    if (ink) overlays.push({ ...ink.box, base: ink.base, ih: ink.ih, text: tokens[index], xs: ink.starts.length === 1 ? ink.starts : null });
  }
  return overlays;
}
async function processChordRegion(region) {
  if (overlappingOverlays(region).length &&
      !await appConfirm('กรอบนี้ทับคอร์ดที่แก้ไว้แล้ว ต้องการอ่านและเพิ่มคอร์ดต่อหรือไม่?')) {
    paint();
    return;
  }
  if (!inkBox(region)) { paint(); return toast('ไม่พบตัวอักษรในกรอบ — ปรับกรอบให้คลุมคอร์ด'); }
  const result = await scanChords(region);
  const value = await askChord(I18n.t('ตรวจคอร์ด (เว้นวรรคระหว่างคอร์ด, แก้ไขได้)'), result.text, false);
  if (!value || !value.trim()) { paint(); return; }
  const overlays = await prepareChordOverlays(region, value, result.words);
  if (!overlays.length) return toast('ไม่พบตัวอักษรในกรอบ — ปรับกรอบให้คลุมคอร์ด');
  (cur.overlays ||= []).push(...overlays);
  await DB.putMeta(cur);
  paint();
  updateKeyUI();
}
$('#chordRegionNudge').addEventListener('pointerdown', e => {
  const button = e.target.closest('[data-region-move]');
  if (!button || e.button !== 0) return;
  stopRegionHold(null, true);
  regionHoldPointerId = e.pointerId;
  regionHoldTimer = setTimeout(() => {
    if (!regionSelection || regionHoldPointerId == null) return stopRegionHold(null, true);
    regionHoldRepeated = true;
    const move = () => adjustRegion(`move-${button.dataset.regionMove}`);
    move();
    regionRepeatTimer = setInterval(move, 85);
  }, 320);
});
document.addEventListener('pointerup', e => stopRegionHold(e.pointerId));
document.addEventListener('pointercancel', e => stopRegionHold(e.pointerId, true));
window.addEventListener('blur', () => stopRegionHold(null, true));
$('#chordRegionNudge').addEventListener('click', e => {
  const button = e.target.closest('[data-region-move]');
  if (!button) return;
  if (regionHoldRepeated) { regionHoldRepeated = false; return; }
  adjustRegion(`move-${button.dataset.regionMove}`);
});
$('#chordRegionScale').addEventListener('input', e => setRegionScale(+e.target.value));
$('#chordRegionStepSize').addEventListener('input', updateRegionStepLabel);
updateRegionStepLabel();
$('#chordRegionResize').onclick = () => {
  regionResizeMode = !regionResizeMode;
  $('#chordRegionResize').classList.toggle('on', regionResizeMode);
  $('#chordRegionResize').setAttribute('aria-pressed', String(regionResizeMode));
  $('#chordRegionPreview').classList.toggle('resize-mode', regionResizeMode);
  if (regionResizeMode && !regionPreviewTransformLock) {
    regionPreviewTransformLock = calculateRegionPreviewTransform();
  }
  $('#chordRegionPreviewHint').textContent = I18n.t(regionResizeMode
    ? 'ลากซ้ายขวาปรับความกว้าง · ลากขึ้นลงปรับความสูง · กรอบใหญ่สุดด้านละ 70%'
    : 'ลากภาพขยายเพื่อเลื่อนกรอบ หรือใช้ปุ่มลูกศรปรับละเอียด');
  updateRegionPreview();
};
$('#chordRegionCancel').onclick = () => $('#chordRegionDlg').close();
$('#chordRegionOk').onclick = async () => {
  if (!regionSelection) return;
  const region = regionRect();
  $('#chordRegionDlg').close();
  await processChordRegion(region);
};
$('#chordRegionDlg').addEventListener('close', () => {
  stopRegionHold(null, true);
  regionPreviewGesture = null;
  regionSelection = null;
  regionBaseSize = null;
  regionPreviewTransformLock = null;
  regionResizeMode = false;
  $('#chordRegionResize').classList.remove('on');
  $('#chordRegionResize').setAttribute('aria-pressed', 'false');
  $('#chordRegionPreview').classList.remove('resize-mode');
  paint();
});
$('#chordRegionDlg').addEventListener('click', e => {
  if (e.target === e.currentTarget) e.currentTarget.close();
});
async function editAt(p) {
  const hitPad = OV_CFG.HIT_PAD;
  const i = (cur.overlays || []).findIndex(o =>
    p.x >= o.x - hitPad && p.x <= o.x + o.w + hitPad &&
    p.y >= o.y - hitPad && p.y <= o.y + o.h + hitPad
  );
  if (i < 0) return false;
  if (delMode) {
    const removed = cur.overlays.splice(i, 1)[0];
    await DB.putMeta(cur); paint(); updateKeyUI();
    toast(I18n.t('ลบคอร์ด "{chord}" แล้ว', { chord: removed.text }));
    return true;
  }
  const o = cur.overlays[i], val = await askChord(I18n.t('แก้คอร์ด'), o.text, true);
  if (val === null) { paint(); return true; }
  if (!val.trim()) cur.overlays.splice(i, 1);
  else { if (toksOf(val).length !== toksOf(o.text).length) o.xs = null; o.text = val.trim(); }
  await DB.putMeta(cur); paint(); updateKeyUI();
  return true;
}
$('#stUndo').onclick = async () => {
  if (!cur.overlays?.length) return toast('ไม่มีกล่องให้ย้อนกลับ');
  cur.overlays.pop(); await DB.putMeta(cur); paint(); updateKeyUI(); toast('ลบกล่องล่าสุดแล้ว');
};
$('#stClear').onclick = async () => {
  if (!cur.overlays?.length || !await appConfirm('ล้างกล่องคอร์ดของเพลงนี้ทั้งหมด?')) return;
  cur.overlays = []; await DB.putMeta(cur); paint(); updateKeyUI();
};

/* OCR (uses libs/ if present; otherwise returns '' and the user types the chords) */
const loadTess = () => tessP ||= new Promise(res => {
  const s = document.createElement('script'); s.src = 'libs/tesseract.min.js';
  s.onload = () => res(window.Tesseract); s.onerror = () => res(null); document.head.append(s);
});

// canvas เฉดเทา -> BMP 8 บิต (ไม่ผ่าน toBlob/PNG) ใช้เฉพาะอ่านทีละส่วน
function canvasToBmp8(c) {
  const w = c.width, h = c.height;
  const id = c.getContext('2d', { willReadFrequently: true })
              .getImageData(0, 0, w, h).data;
  const rowSize = (w + 3) & ~3;
  const dataOff = 14 + 40 + 1024;
  const size = dataOff + rowSize * h;
  const buf = new Uint8Array(size), dv = new DataView(buf.buffer);
  buf[0] = 0x42; buf[1] = 0x4D;                 // 'BM'
  dv.setUint32(2, size, true);
  dv.setUint32(10, dataOff, true);
  dv.setUint32(14, 40, true);                   // DIB header
  dv.setInt32(18, w, true);
  dv.setInt32(22, h, true);                     // บวก = เรียงจากล่างขึ้นบน
  dv.setUint16(26, 1, true);
  dv.setUint16(28, 8, true);                    // 8 บิต
  dv.setUint32(34, rowSize * h, true);
  dv.setUint32(46, 256, true);                  // จำนวนสีใน palette
  for (let i = 0; i < 256; i++) {               // palette เฉดเทา
    const o = 54 + i * 4;
    buf[o] = buf[o + 1] = buf[o + 2] = i;
  }
  for (let y = 0; y < h; y++) {
    let s = (h - 1 - y) * w * 4;
    const o = dataOff + y * rowSize;
    for (let x = 0; x < w; x++, s += 4) buf[o + x] = id[s];  // ภาพเป็นเทาอยู่แล้ว ใช้ช่อง R ได้
  }
  return buf;
}

async function scanChords(r) {
  try {
    const w = await ensureOcrWorker();
    if (!w) { toast('ไม่พบ Tesseract — พิมพ์คอร์ดเอง'); return { text: '', words: [] }; }

    const rx = Math.max(0, Math.floor(r.x)), ry = Math.max(0, Math.floor(r.y));
    const rw = Math.min(Math.ceil(r.w), curBmp.width - rx);
    const rh = Math.min(Math.ceil(r.h), curBmp.height - ry);
    if (rw < 4 || rh < 4) return { text: '', words: [] };

    const ink = CanvasEngine.inkOfRect(curBmp, rx, ry, rw, rh, true);

    const src = document.createElement('canvas');
    src.width = rw; src.height = rh;
    const sctx = src.getContext('2d', { willReadFrequently: true });
    const im = sctx.createImageData(rw, rh), d = im.data;
    for (let p = 0, i = 0; p < ink.length; p++, i += 4) {
      const v = Math.round(255 * (1 - ink[p]));
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
    sctx.putImageData(im, 0, 0);

    const k = rw < 400 ? 3 : 2;
    const c = document.createElement('canvas');
    c.width = rw * k; c.height = rh * k;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(src, 0, 0, c.width, c.height);

    const { data } = await w.recognize(canvasToBmp8(c), {}, OCR_OUTPUT);

    const words = (data.words || []).map(word => {
      const text = word.text.trim();
      const box = word.bbox;
      if (!Transpose.isChord(text) || !box ||
          ![box.x0, box.y0, box.x1, box.y1].every(Number.isFinite)) return null;
      return {
        text,
        box: {
          x: rx + box.x0 / k,
          y: ry + box.y0 / k,
          w: (box.x1 - box.x0) / k,
          h: (box.y1 - box.y0) / k
        }
      };
    }).filter(Boolean);

    const fallback = (data.text || '').replace(/\n/g, ' ').trim().split(/\s+/).filter(Transpose.isChord);
    const tokens = words.length ? words.map(word => word.text) : fallback;
    return { text: tokens.join(' '), words };
  } catch (err) {
    console.error('scanChords', err);
    toast('OCR ใช้ไม่ได้ — พิมพ์คอร์ดเอง');
    return { text: '', words: [] };
  }
}

/* Key detection + transpose. semis is always kept in 0..11 so +1/-1 wrap cleanly. */
const songKey = m => {
  if (!m) return null;
  let tokens = [];
  if (m.type === 'text') {
    tokens = DocTools.extractChords(m.content);
  } else {
    tokens = (m.overlays || []).flatMap(o => toksOf(o.text));
  }
  return tokens.length ? Transpose.detectKey(tokens) : null;
};
const norm = n => ((n % 12) + 12) % 12;
const shownKey = m => { const k = songKey(m); return k ? Transpose.chord(k, norm(m.semis || 0), !!m.flat) : null; };
function updateKeyUI() {
  const k = songKey(cur), n = norm(cur.semis || 0), rel = n > 6 ? n - 12 : n;
  $('#stKey').textContent = k ? `${shownKey(cur)}${n ? ` (${rel > 0 ? '+' : ''}${rel})` : ''}` : '—';
}
async function shift(d) { cur.semis = norm((cur.semis || 0) + d); await DB.putMeta(cur); paint(); updateKeyUI(); }
$('#stUp').onclick = () => shift(1);
$('#stDown').onclick = () => shift(-1);
$('#stReset').onclick = async () => { cur.semis = 0; await DB.putMeta(cur); paint(); updateKeyUI(); toast('กลับคีย์เดิมแล้ว'); };
$('#stFlat').onclick = async () => { cur.flat = !cur.flat; await DB.putMeta(cur); paint(); updateKeyUI(); };
const fsStep = d => async () => { cur.fs = Math.min(OV_CFG.FS_MAX, Math.max(OV_CFG.FS_MIN, +((cur.fs || 1) + d).toFixed(2))); await DB.putMeta(cur); paint(); };
$('#stFsUp').onclick = fsStep(OV_CFG.FS_STEP);
$('#stFsDown').onclick = fsStep(-OV_CFG.FS_STEP);

/* Play Next */
function renderPicker() {
  const q = $('#pickSearch').value.trim().toLowerCase(), ul = $('#pickList'); ul.textContent = '';
  songs.filter(s => !q || (s.title + ' ' + s.artist).toLowerCase().includes(q)).slice(0, 40).forEach(s => {
    const li = document.createElement('li'); li.textContent = `${s.title}${s.artist ? ' — ' + s.artist : ''}`;
    li.onclick = () => { nav.inserts.push(s); $('#picker').close(); toast(I18n.t('คิวด่วน: {title}', { title: s.title })); };
    ul.append(li);
  });
}
$('#stQueue').onclick = () => { $('#pickSearch').value = ''; renderPicker(); $('#picker').showModal(); };
$('#pickSearch').oninput = renderPicker;
$('#pickClose').onclick = () => $('#picker').close();