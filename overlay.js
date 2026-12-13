'use strict';
/* Phase 2: chord overlay. Each box is tightened to the real ink, token x-positions come from the ink columns,
   and one font size (from the median ink height) is used for the whole song. */
let editMode = false, delMode = false, drag = null, tapSelectMode = false, tapPoint = null;
let mergeSelectMode = false, mergeTapPoint = null;
const mergeSelectedOverlays = new Set();
let regionSelection = null, regionBaseSize = null, regionPreviewTransformLock = null;
let paddleOcrPromise = null, chordAutoScanBusy = false;
let regionHoldTimer = null, regionRepeatTimer = null, regionHoldPointerId = null, regionHoldRepeated = false;
let regionPreviewGesture = null, regionResizeMode = false;
let regionMoveStep = 8;
const cv = $('#stageOverlayCanvas');
const toksOf = t => t.trim().split(/\s+/).filter(Boolean);
const median = values => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const OV_CFG = CK_CONFIG.OVERLAY;
function fontSize(meta) {
  const hs = (meta.overlays || []).map(o => o.ih || o.h * OV_CFG.FALLBACK_IH_RATIO).sort((a, b) => a - b);
  if (!hs.length) return OV_CFG.DEFAULT_FONT_SIZE;
  return hs[Math.floor(hs.length / 2)] / OV_CFG.CAP_HEIGHT_RATIO * (meta.fs || 1);
}

function mergedOverlayLayout(ctx, meta) {
  const grouped = new Map();
  for (const overlay of meta.overlays || []) {
    if (!overlay.mergeGroup || !overlay.mergeBounds) continue;
    if (!grouped.has(overlay.mergeGroup)) grouped.set(overlay.mergeGroup, []);
    grouped.get(overlay.mergeGroup).push(overlay);
  }

  const items = new Map(), backgrounds = [];
  const gap = Math.max(2, fontSize(meta) * OV_CFG.TOKEN_GAP_RATIO);
  for (const overlays of grouped.values()) {
    overlays.sort((a, b) => a.mergeOrder - b.mergeOrder);
    const bounds = overlays[0].mergeBounds;
    const labels = overlays.map(overlay => {
      const text = Transpose.chord(toksOf(overlay.text)[0] || overlay.text, meta.semis || 0, !!meta.flat);
      return { overlay, text, width: ctx.measureText(text).width };
    });
    const textWidth = labels.reduce((sum, label) => sum + label.width, 0);
    const minGap = gap * Math.max(0, labels.length - 1);
    const layoutWidth = Math.max(bounds.w - 6, textWidth + minGap);
    const maxLeft = Math.max(0, ctx.canvas.width - layoutWidth);
    let x = clamp(bounds.x + bounds.w / 2 - layoutWidth / 2, 0, maxLeft) + 3;
    const itemGap = labels.length > 1
      ? Math.max(gap, (layoutWidth - textWidth) / (labels.length - 1))
      : 0;
    const baseline = overlays[0].mergeBase;
    const top = Math.min(bounds.y, ...overlays.map(overlay => overlay.y));
    const bottom = Math.max(bounds.y + bounds.h, ...overlays.map(overlay => overlay.y + overlay.h));
    const firstX = x;
    for (const label of labels) {
      items.set(label.overlay, {
        x, y: top, width: label.width, height: bottom - top,
        baseline, text: label.text
      });
      x += label.width + itemGap;
    }
    backgrounds.push({
      x: Math.max(0, Math.min(bounds.x, firstX - OV_CFG.BOX_PAD)),
      y: top,
      w: Math.min(ctx.canvas.width, Math.max(bounds.x + bounds.w, x - itemGap + OV_CFG.BOX_PAD)) -
        Math.max(0, Math.min(bounds.x, firstX - OV_CFG.BOX_PAD)),
      h: bottom - top
    });
  }
  return { items, backgrounds };
}

function drawOverlays(ctx, meta) {
  if (!meta) return;
  const theme = CanvasEngine.THEMES[settings.theme] || CanvasEngine.THEMES.original;
  const size = fontSize(meta);
  ctx.font = `bold ${size}px system-ui,"Noto Sans Thai",sans-serif`; ctx.textBaseline = 'alphabetic';
  const overlays = meta.overlays || [];
  const merged = mergedOverlayLayout(ctx, meta);
  ctx.fillStyle = `rgb(${theme.bg})`;
  for (const overlay of overlays) {
    if (!merged.items.has(overlay)) ctx.fillRect(overlay.x, overlay.y, overlay.w, overlay.h);
  }
  for (const background of merged.backgrounds) {
    ctx.fillRect(background.x, background.y, background.w, background.h);
  }
  ctx.fillStyle = `rgb(${theme.fg})`;
  const gap = Math.max(2, size * OV_CFG.TOKEN_GAP_RATIO);
  for (const overlay of overlays) {
    const mergedItem = merged.items.get(overlay);
    if (mergedItem) {
      ctx.fillText(mergedItem.text, mergedItem.x, mergedItem.baseline);
      continue;
    }
    const tokens = toksOf(overlay.text).map(chord => Transpose.chord(chord, meta.semis || 0, !!meta.flat));
    const widths = tokens.map(token => ctx.measureText(token).width);
    const xs = overlay.xs && overlay.xs.length === tokens.length
      ? overlay.xs
      : (() => {
          const total = widths.reduce((sum, width) => sum + width, 0);
          const tokenGap = tokens.length > 1 ? Math.max(gap, (overlay.w - 6 - total) / (tokens.length - 1)) : 0;
          let x = overlay.x + 3;
          return widths.map(width => {
            const position = x;
            x += width + tokenGap;
            return position;
          });
        })();
    const baseline = overlay.base ?? overlay.y + overlay.h * 0.8;
    tokens.forEach((token, index) => ctx.fillText(token, xs[index], baseline));
  }
  if (editMode) {
    ctx.lineWidth = Math.max(2, ctx.canvas.width / 400);
    for (const overlay of overlays) {
      const item = merged.items.get(overlay);
      const selected = mergeSelectedOverlays.has(overlay);
      ctx.strokeStyle = selected ? '#34c759' : OV_CFG.EDIT_STROKE;
      if (item) ctx.strokeRect(item.x - OV_CFG.BOX_PAD, item.y, item.width + OV_CFG.BOX_PAD * 2, item.height);
      else ctx.strokeRect(overlay.x, overlay.y, overlay.w, overlay.h);
    }
    if (drag) { const r = rectOf(drag); ctx.strokeStyle = OV_CFG.EDIT_STROKE; ctx.setLineDash([10, 6]); ctx.strokeRect(r.x, r.y, r.w, r.h); ctx.setLineDash([]); }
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

  ctx.save();
  ctx.translate(drawX, drawY);
  ctx.scale(scale, scale);
  ctx.translate(-sourceX, -sourceY);
  ctx.beginPath();
  ctx.rect(sourceX, sourceY, sourceW, sourceH);
  ctx.clip();
  drawOverlays(ctx, cur);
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
function clearMergeSelection() {
  mergeSelectMode = false;
  mergeTapPoint = null;
  mergeSelectedOverlays.clear();
  $('#stMergeFrames').classList.remove('on');
  $('#stMergeFrames').setAttribute('aria-pressed', 'false');
  $('#stMergeApply').hidden = true;
}
function updateMergeSelectionUI() {
  const button = $('#stMergeFrames');
  button.classList.toggle('on', mergeSelectMode);
  button.setAttribute('aria-pressed', String(mergeSelectMode));
  $('#stMergeApply').hidden = mergeSelectedOverlays.size < 2;
  $('#stMergeApply').textContent = I18n.t('🔗 รวมและอ่าน {count}', { count: mergeSelectedOverlays.size });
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
  clearMergeSelection();
  if (!on && $('#chordRegionDlg').open) $('#chordRegionDlg').close();
  if (!on) setDelMode(false);
  $('#stEditTools').hidden = !on;
  $('#stEdit').classList.toggle('on', on); $('#stage').classList.toggle('editing', on);
  $('#stEdit').setAttribute('aria-pressed', String(on));
  updateTapSelectButton();
  cv.style.touchAction = on ? 'none' : '';
  if (on) {
    ensurePaddleOcr().catch(() => {});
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
  if (tapSelectMode) clearMergeSelection();
  if (tapSelectMode) setDelMode(false);
  updateTapSelectButton();
  toast(I18n.t(tapSelectMode ? 'แตะตำแหน่งคอร์ดเพื่อปรับกรอบ' : 'ลากคลุมกรอบคอร์ด'));
};
$('#stMergeFrames').onclick = () => {
  if (!editMode) return;
  if (mergeSelectMode) {
    clearMergeSelection();
    toast(I18n.t('ยกเลิกเลือกกรอบรวม'));
  } else {
    tapSelectMode = false;
    updateTapSelectButton();
    setDelMode(false);
    mergeSelectMode = true;
    mergeSelectedOverlays.clear();
    updateMergeSelectionUI();
    toast(I18n.t('แตะเลือกกรอบคอร์ดอย่างน้อย 2 กรอบ'));
  }
  paint();
};
$('#stMergeApply').onclick = async () => {
  if (mergeSelectedOverlays.size < 2) return;
  const btn = $('#stMergeApply');
  btn.disabled = true;
  try {
    await mergeSelectedChordFrames();
  } catch (error) {
    console.error('[Chord Merge] Failed to read selected frames', error);
    toast(I18n.t('รวมกรอบไม่สำเร็จ: {error}', { error: error.message || String(error) }));
  } finally {
    btn.disabled = false;
  }
};
$('#stDelMode').onclick = () => {
  if (!delMode) clearMergeSelection();
  setDelMode(!delMode);
  toast(delMode ? 'โหมดจิ้มลบ: แตะกล่องคอร์ดที่ต้องการลบ' : 'กลับสู่โหมดแก้คอร์ดปกติ');
};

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

function startChordAutoScan(button, busyMessage) {
  if (chordAutoScanBusy) return null;
  chordAutoScanBusy = true;
  const originalText = button.textContent;
  $('#stAutoScan').disabled = true;
  button.textContent = I18n.t(busyMessage);
  return originalText;
}

function finishChordAutoScan(button, originalText) {
  chordAutoScanBusy = false;
  $('#stAutoScan').disabled = false;
  button.textContent = originalText;
}

function getPaddleWorkerModuleUrl() {
  return new URL(CK_CONFIG.PADDLE_OCR.WORKER_URL, document.baseURI).href;
}

function ensurePaddleOcr() {
  if (!paddleOcrPromise) {
    paddleOcrPromise = (async () => {
      const assetUrl = path => new URL(path, document.baseURI).href;
      const { PaddleOCR } = await import(assetUrl(CK_CONFIG.PADDLE_OCR.MODULE_URL));
      const baseOptions = {
        lang: 'en',
        ocrVersion: 'PP-OCRv5',
        textDetectionModelName: 'PP-OCRv5_mobile_det',
        textDetectionModelAsset: { url: assetUrl(CK_CONFIG.PADDLE_OCR.DETECTION_MODEL_URL) },
        textRecognitionModelName: 'PP-OCRv5_mobile_rec',
        textRecognitionModelAsset: { url: assetUrl(CK_CONFIG.PADDLE_OCR.RECOGNITION_MODEL_URL) },
        worker: { createWorker: () => new Worker(getPaddleWorkerModuleUrl(), { type: 'module' }) }
      };
      const wasmPaths = assetUrl(CK_CONFIG.PADDLE_OCR.WASM_PATHS);
      const backends = (typeof navigator !== 'undefined' && 'gpu' in navigator)
        ? ['webgpu', 'webgl', 'wasm']
        : ['webgl', 'wasm'];
      let lastError;
      for (const backend of backends) {
        try {
          return await PaddleOCR.create({
            ...baseOptions,
            ortOptions: { backend, wasmPaths }
          });
        } catch (err) {
          lastError = err;
        }
      }
      throw lastError;
    })().catch(error => {
      paddleOcrPromise = null;
      throw error;
    });
  }
  return paddleOcrPromise;
}

async function ensurePaddleOcrWorker() {
  return paddleWorkerAdapter(await ensurePaddleOcr());
}

function paddleWorkerAdapter(engine) {
  return {
    preserveSourceImage: true,
    async recognize(canvas) {
      const predictions = await engine.predict(canvas);
      const measureCanvas = document.createElement('canvas');
      const context = measureCanvas.getContext('2d');
      context.font = '16px Arial';
      const words = [];

      for (const prediction of predictions || []) {
        for (const item of prediction.items || []) {
          const points = (item.poly || []).filter(point =>
            Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1])
          );
          const tokens = String(item.text || '').normalize('NFKC').trim().split(/\s+/).filter(Boolean);
          if (points.length < 4 || !tokens.length) continue;

          const bbox = {
            x0: Math.min(...points.map(point => point[0])),
            y0: Math.min(...points.map(point => point[1])),
            x1: Math.max(...points.map(point => point[0])),
            y1: Math.max(...points.map(point => point[1]))
          };
          const widths = tokens.map(token => context.measureText(token).width);
          const gapWidth = tokens.length > 1 ? context.measureText(' ').width : 0;
          const totalWidth = widths.reduce((sum, width) => sum + width, 0) + gapWidth * (tokens.length - 1);
          const scale = (bbox.x1 - bbox.x0) / Math.max(totalWidth, 1);
          let x = bbox.x0;

          tokens.forEach((text, index) => {
            const x0 = x;
            const x1 = Math.min(bbox.x1, x0 + widths[index] * scale);
            words.push({
              text,
              confidence: Number.isFinite(item.score) ? item.score * 100 : 0,
              bbox: { x0, y0: bbox.y0, x1, y1: bbox.y1 }
            });
            x = Math.min(bbox.x1, x1 + gapWidth * scale);
          });
        }
      }

      return { data: { words } };
    }
  };
}

/* ---------- PaddleOCR: scan the full page ---------- */
$('#stAutoScan').onclick = async () => {
  if (!cur || !curBmp) return toast('ยังไม่ได้เปิดเพลง');
  const btn = $('#stAutoScan');
  const orig = startChordAutoScan(btn, '⏳ กำลังเตรียม PaddleOCR…');
  if (orig === null) return;
  try {
    const worker = await ensurePaddleOcrWorker();
    btn.textContent = I18n.t('⏳ กำลังสแกนด้วย PaddleOCR…');
    const found = await CanvasEngine.autoScanChords(curBmp, worker);
    if (!found.length) return toast('PaddleOCR ไม่พบแถวคอร์ดในภาพ');

    const added = mergeOverlays(cur, found);
    await DB.putMeta(cur);
    paint();
    updateKeyUI();
    toast(I18n.t('PaddleOCR: เพิ่ม {added} กรอบ (พบ {found} รายการ)', { added, found: found.length }));
  } catch (error) {
    console.error('[PaddleOCR] Auto scan failed', error);
    toast(I18n.t('PaddleOCR สแกนล้มเหลว: {error}', { error: error.message || String(error) }));
  } finally {
    finishChordAutoScan(btn, orig);
  }
};

/* ---------- Batch PaddleOCR scan: test the entire library ---------- */
$('#btnBatchOcr').onclick = async () => {
  if (!songs.length) return toast('ยังไม่มีเพลงในคลัง');
  const btn = $('#btnBatchOcr');
  btn.disabled = true;
  const orig = btn.textContent;
  try {
    const worker = await ensurePaddleOcrWorker();
    let scanned = 0, totalAdded = 0, totalFound = 0;
    for (let i = 0; i < songs.length; i++) {
      btn.textContent = I18n.t('⏳ สแกน {current}/{total}…', { current: i + 1, total: songs.length });
      const meta = songs[i];
      const blob = await DB.image(meta.id);
      if (!blob) continue;
      const bmp = await CanvasEngine.load(blob);
      try {
        const found = await CanvasEngine.autoScanChords(bmp, worker);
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
    if (cur && !$('#stage').hidden) { paint(); updateKeyUI(); }
    toast(I18n.t('ทดสอบ Auto Scan {count} เพลง: เพิ่ม {added} กรอบ (พบ {found} รายการ)', {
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
  const spaceRow = document.createElement('div');
  spaceRow.className = 'chord-space-row';
  const spaceBtn = document.createElement('button');
  spaceBtn.type = 'button';
  spaceBtn.className = 'chord-space-btn';
  spaceBtn.dataset.i18nText = 'เว้นวรรค';
  spaceBtn.dataset.i18nAriaLabel = 'เว้นวรรค';
  spaceBtn.textContent = I18n.t('เว้นวรรค');
  spaceBtn.setAttribute('aria-label', I18n.t('เว้นวรรค'));
  spaceBtn.onclick = () => {
    const inp = $('#chordInput');
    const s = inp.selectionStart ?? inp.value.length;
    const e = inp.selectionEnd ?? inp.value.length;
    inp.value = inp.value.slice(0, s) + ' ' + inp.value.slice(e);
    inp.focus();
    inp.setSelectionRange(s + 1, s + 1);
  };
  spaceRow.append(spaceBtn);
  box.append(spaceRow);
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

function askChord(title, initialVal = '') {
  return new Promise(resolve => {
    const dlg = $('#chordDlg'), inp = $('#chordInput');
    $('#chordDlgTitle').textContent = title;
    inp.value = initialVal;

    let done = false;
    const finish = val => {
      if (done) return;
      done = true;
      if (dlg.open) dlg.close();
      resolve(val);
    };
    $('#chordOk').onclick = () => finish(inp.value);
    $('#chordCancel').onclick = () => finish('');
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
  if (mergeSelectMode) { mergeTapPoint = pt(e); return; }
  drag = { a: pt(e), b: pt(e) };
});
let dragPaintRaf = 0;
cv.addEventListener('pointermove', e => {
  if (drag && !delMode) {
    drag.b = pt(e);
    if (!dragPaintRaf) {
      dragPaintRaf = requestAnimationFrame(() => {
        dragPaintRaf = 0;
        paint();
      });
    }
  }
});
cv.addEventListener('pointerup', async e => {
  if (mergeTapPoint) {
    const point = mergeTapPoint;
    mergeTapPoint = null;
    const index = overlayIndexAt(point);
    if (index >= 0) {
      const overlay = cur.overlays[index];
      if (mergeSelectedOverlays.has(overlay)) mergeSelectedOverlays.delete(overlay);
      else mergeSelectedOverlays.add(overlay);
      updateMergeSelectionUI();
    }
    paint();
    return;
  }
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
  if (!drag && !tapPoint && !mergeTapPoint) return;
  drag = null;
  tapPoint = null;
  mergeTapPoint = null;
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
async function mergeSelectedChordFrames() {
  const selected = (cur.overlays || [])
    .filter(overlay => mergeSelectedOverlays.has(overlay))
    .sort((a, b) => a.x - b.x);
  if (selected.length < 2) return;
  const firstCenterY = selected[0].y + selected[0].h / 2;
  if (selected.some(overlay =>
    Math.abs(overlay.y + overlay.h / 2 - firstCenterY) > Math.max(overlay.h, selected[0].h) * 0.6
  )) {
    toast(I18n.t('รวมได้เฉพาะกรอบคอร์ดในแถวเดียวกัน'));
    return;
  }

  const x = Math.min(...selected.map(overlay => overlay.x));
  const y = Math.min(...selected.map(overlay => overlay.y));
  const right = Math.max(...selected.map(overlay => overlay.x + overlay.w));
  const bottom = Math.max(...selected.map(overlay => overlay.y + overlay.h));
  const region = { x, y, w: right - x, h: bottom - y };
  const result = await scanChords(region);
  const initialText = result.text || selected.map(overlay => overlay.text).join(' ');
  const value = await askChord(I18n.t('ตรวจคอร์ด (เว้นวรรคระหว่างคอร์ด, แก้ไขได้)'), initialText, false);
  if (!value || !value.trim()) return;

  const tokens = toksOf(value);
  const replacements = await prepareChordOverlays(region, value, result.words);
  if (replacements.length !== tokens.length) {
    toast(I18n.t('แยกกรอบคอร์ดไม่ครบ — ปรับข้อความหรือเลือกกรอบใหม่'));
    return;
  }

  const selectedSet = new Set(selected);
  const initialBaseline = median(replacements.map(overlay => overlay.base)) ?? y + region.h * 0.8;
  const initialHeight = median(replacements.map(overlay => overlay.ih)) ?? region.h * 0.7;
  const rowTolerance = Math.max(OV_CFG.BOX_PAD * 2, initialHeight * 0.75);
  const rowMembers = (cur.overlays || []).filter(overlay => {
    if (selectedSet.has(overlay)) return false;
    const baseline = overlay.base ?? overlay.y + overlay.h * 0.8;
    return Math.abs(baseline - initialBaseline) <= rowTolerance;
  });
  const row = [...rowMembers, ...replacements];
  const rowBaseline = median(row.map(overlay => overlay.base ?? overlay.y + overlay.h * 0.8)) ?? initialBaseline;
  const rowHeight = median(row.map(overlay => overlay.ih || overlay.h * OV_CFG.FALLBACK_IH_RATIO)) ?? initialHeight;
  const rowY = rowBaseline - rowHeight - OV_CFG.BOX_PAD;
  const rowBoxHeight = rowHeight + OV_CFG.BOX_PAD * 2;
  for (const overlay of row) {
    overlay.base = rowBaseline;
    overlay.ih = rowHeight;
    overlay.y = rowY;
    overlay.h = rowBoxHeight;
    if (overlay.mergeBounds) {
      overlay.mergeBounds.y = rowY;
      overlay.mergeBounds.h = rowBoxHeight;
      overlay.mergeBase = rowBaseline;
    }
  }

  const mergeGroup = `merge-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const mergeBounds = { x, y: rowY, w: region.w, h: rowBoxHeight };
  replacements.forEach((overlay, index) => {
    overlay.mergeGroup = mergeGroup;
    overlay.mergeBounds = mergeBounds;
    overlay.mergeBase = rowBaseline;
    overlay.mergeOrder = index;
  });

  const next = [];
  let inserted = false;
  for (const overlay of cur.overlays) {
    if (selectedSet.has(overlay)) {
      if (!inserted) {
        next.push(...replacements);
        inserted = true;
      }
    } else {
      next.push(overlay);
    }
  }
  cur.overlays = next;
  clearMergeSelection();
  await DB.putMeta(cur);
  paint();
  updateKeyUI();
  toast(I18n.t('รวมกรอบแล้ว แก้คอร์ดแต่ละตัวได้แยกกัน'));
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
  const i = overlayIndexAt(p);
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
  else {
    if (o.mergeGroup && toksOf(val).length !== 1) {
      toast(I18n.t('กรอบที่รวมแก้ได้ครั้งละหนึ่งคอร์ด'));
      paint();
      return true;
    }
    if (toksOf(val).length !== toksOf(o.text).length) o.xs = null;
    o.text = val.trim();
  }
  await DB.putMeta(cur); paint(); updateKeyUI();
  return true;
}
function overlayIndexAt(point) {
  if (!cur?.overlays?.length) return -1;
  const ctx = cv.getContext('2d');
  ctx.font = `bold ${fontSize(cur)}px system-ui,"Noto Sans Thai",sans-serif`;
  const merged = mergedOverlayLayout(ctx, cur);
  const hits = [];
  cur.overlays.forEach((overlay, index) => {
    const item = merged.items.get(overlay);
    const box = item
      ? { x: item.x - OV_CFG.HIT_PAD, y: item.y - OV_CFG.HIT_PAD, w: item.width + OV_CFG.HIT_PAD * 2, h: item.height + OV_CFG.HIT_PAD * 2 }
      : { x: overlay.x - OV_CFG.HIT_PAD, y: overlay.y - OV_CFG.HIT_PAD, w: overlay.w + OV_CFG.HIT_PAD * 2, h: overlay.h + OV_CFG.HIT_PAD * 2 };
    if (point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h) {
      hits.push({ index, distance: Math.hypot(point.x - (box.x + box.w / 2), point.y - (box.y + box.h / 2)) });
    }
  });
  hits.sort((a, b) => a.distance - b.distance);
  return hits.length ? hits[0].index : -1;
}
$('#stUndo').onclick = async () => {
  if (!cur.overlays?.length) return toast('ไม่มีกล่องให้ย้อนกลับ');
  cur.overlays.pop(); await DB.putMeta(cur); paint(); updateKeyUI(); toast('ลบกล่องล่าสุดแล้ว');
};
$('#stClear').onclick = async () => {
  if (!cur.overlays?.length || !await appConfirm('ล้างกล่องคอร์ดของเพลงนี้ทั้งหมด?')) return;
  cur.overlays = []; await DB.putMeta(cur); paint(); updateKeyUI();
};

async function scanChords(r) {
  try {
    const rx = Math.max(0, Math.floor(r.x)), ry = Math.max(0, Math.floor(r.y));
    const rw = Math.min(Math.ceil(r.w), curBmp.width - rx);
    const rh = Math.min(Math.ceil(r.h), curBmp.height - ry);
    if (rw < 4 || rh < 4) return { text: '', words: [] };

    const worker = await ensurePaddleOcrWorker();
    const src = document.createElement('canvas');
    src.width = rw; src.height = rh;
    src.getContext('2d').drawImage(curBmp, rx, ry, rw, rh, 0, 0, rw, rh);

    const k = rw < 400 ? 3 : 2;
    const c = document.createElement('canvas');
    c.width = rw * k; c.height = rh * k;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(src, 0, 0, c.width, c.height);

    const { data } = await worker.recognize(c);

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

    return { text: words.map(word => word.text).join(' '), words };
  } catch (err) {
    console.error('scanChords', err);
    toast(I18n.t('PaddleOCR สแกนล้มเหลว: {error}', { error: err.message || String(err) }));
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