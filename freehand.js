'use strict';
const Freehand = (() => {
  const CFG = CK_CONFIG.FREEHAND;
  const canvas = $('#stageOverlayCanvas');
  let active = false;
  let songId = null;
  let data = { strokes: [] };
  let draft = null;
  let pointerId = null;
  let eraseChanged = false;
  let undoStack = [];
  let redoStack = [];
  let tool = 'pen';
  let color = CFG.DEFAULT_COLOR;
  let width = CFG.DEFAULT_WIDTH;

  const notesVisible = () => settings.showFreehandNotes !== false;
  const empty = () => ({ strokes: [] });
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const copyPoints = points => points.map(point => ({ x: point.x, y: point.y }));

  function load(id, value) {
    setMode(false);
    songId = id;
    data = value ? {
      strokes: Array.isArray(value.strokes) ? value.strokes : []
    } : empty();
    undoStack = [];
    redoStack = [];
    updateControls();
  }

  function drawStroke(ctx, stroke) {
    const points = stroke.points;
    if (!points.length) return;
    ctx.save();
    ctx.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
    ctx.globalAlpha = stroke.tool === 'highlighter' ? CFG.HIGHLIGHT_ALPHA : 1;
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
    ctx.lineWidth = Math.max(1, stroke.width * ctx.canvas.width);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (points.length === 1) {
      ctx.beginPath();
      ctx.arc(points[0].x * ctx.canvas.width, points[0].y * ctx.canvas.height, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(points[0].x * ctx.canvas.width, points[0].y * ctx.canvas.height);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].x * ctx.canvas.width, points[i].y * ctx.canvas.height);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function draw(ctx, id, previewData) {
    const currentData = previewData || (id === songId ? data : empty());
    if (!notesVisible()) return;
    for (const stroke of currentData.strokes) drawStroke(ctx, stroke);
    if (!previewData && active && id === songId && draft && draft.tool !== 'eraser') {
      drawStroke(ctx, draft);
    }
  }

  function updateControls() {
    const undo = $('#stDrawUndo'), redo = $('#stDrawRedo'), visible = $('#stDrawVisible');
    if (undo) undo.disabled = !undoStack.length;
    if (redo) redo.disabled = !redoStack.length;
    if (visible) {
      const available = !!cur && cur.type !== 'text';
      visible.disabled = !available;
      visible.checked = notesVisible();
      visible.setAttribute('aria-checked', String(notesVisible()));
      $('#stDrawVisibleWrap').classList.toggle('is-disabled', !available);
      $('#stDrawVisibleHint').textContent = available
        ? I18n.t('แสดง/ซ่อนโน้ตอิสระของทุกเพลง')
        : I18n.t('ใช้ได้เฉพาะเพลงภาพ/PDF');
    }
    $('#stDraw')?.classList.toggle('on', active);
    $('#stDraw')?.setAttribute('aria-pressed', String(active));
    $('#stDrawTools').hidden = !active;
    for (const [id, value] of [['stToolPen', 'pen'], ['stToolHighlighter', 'highlighter'], ['stToolEraser', 'eraser']]) {
      const button = $(`#${id}`);
      button.classList.toggle('on', tool === value);
      button.setAttribute('aria-pressed', String(tool === value));
    }
    $('#stDrawColor').value = color;
    $('#stDrawWidth').value = width;
    $('#stDrawWidthValue').value = String(width);
  }

  function setMode(on) {
    if (on && (!cur || cur.type === 'text' || !curBmp)) {
      toast('โหมดเขียนใช้ได้กับเพลงรูปภาพและ PDF เท่านั้น');
      return;
    }
    if (on && typeof setEdit === 'function') setEdit(false);
    if (on && typeof Metronome !== 'undefined') {
      Metronome.stop();
      syncMetronomeUI();
    }
    active = !!on;
    draft = null;
    pointerId = null;
    eraseChanged = false;
    const stage = $('#stage');
    stage.classList.toggle('drawing', active);
    if (active) {
      if (typeof setStageQuickMenuOpen === 'function') setStageQuickMenuOpen(false);
      setSpeed(0);
      if (!notesVisible()) {
        settings.showFreehandNotes = true;
        saveSettings();
      }
      fitStageImage();
      hideStageTopBar();
    } else {
      fitStageImage();
      showStrip();
    }
    updateControls();
    paintOverlay();
    syncMetronomeUI();
  }

  function pointFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: clamp((event.clientX - rect.left) / rect.width, 0, 1),
      y: clamp((event.clientY - rect.top) / rect.height, 0, 1)
    };
  }

  function pushUndo(state = data.strokes) {
    undoStack.push(state);
    redoStack = [];
  }

  function pointSegmentDistance(point, start, end, aspect) {
    const px = point.x, py = point.y * aspect;
    const ax = start.x, ay = start.y * aspect;
    const bx = end.x, by = end.y * aspect;
    const dx = bx - ax, dy = by - ay;
    const lengthSq = dx * dx + dy * dy;
    const t = lengthSq ? clamp(((px - ax) * dx + (py - ay) * dy) / lengthSq, 0, 1) : 0;
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  function eraseAt(center, aspect, radius) {
    let changed = false;
    const next = [];
    for (const stroke of data.strokes) {
      const points = stroke.points;
      if (points.length === 1) {
        const distance = Math.hypot(points[0].x - center.x, (points[0].y - center.y) * aspect);
        if (distance <= radius + stroke.width / 2) changed = true;
        else next.push(stroke);
        continue;
      }
      const fragments = [];
      let fragment = [];
      for (let i = 1; i < points.length; i++) {
        const start = points[i - 1], end = points[i];
        const distance = Math.hypot(end.x - start.x, (end.y - start.y) * aspect);
        const steps = Math.max(1, Math.ceil(distance / Math.max(radius * CFG.ERASE_SAMPLE_FACTOR, 0.0005)));
        for (let step = i === 1 ? 0 : 1; step <= steps; step++) {
          const ratio = step / steps;
          const sample = { x: start.x + (end.x - start.x) * ratio, y: start.y + (end.y - start.y) * ratio };
          if (pointSegmentDistance(center, sample, sample, aspect) <= radius + stroke.width / 2) {
            if (fragment.length) fragments.push(fragment);
            fragment = [];
            changed = true;
          } else {
            const last = fragment[fragment.length - 1];
            if (!last || last.x !== sample.x || last.y !== sample.y) fragment.push(sample);
          }
        }
      }
      if (fragment.length) fragments.push(fragment);
      if (!fragments.length) changed = true;
      for (const kept of fragments) {
        if (kept.length > 1 || (kept.length === 1 && points.length === 1)) {
          next.push({ ...stroke, points: kept });
        }
      }
    }
    if (changed) data.strokes = next;
    return changed;
  }

  function eraseBetween(start, end, rect) {
    const aspect = rect.height / rect.width;
    const radius = Math.max(width / rect.width, 0.001);
    const distance = Math.hypot(end.x - start.x, (end.y - start.y) * aspect);
    const steps = Math.max(1, Math.ceil(distance / Math.max(radius * CFG.ERASE_SAMPLE_FACTOR, 0.0005)));
    let changed = false;
    for (let i = 0; i <= steps; i++) {
      const ratio = i / steps;
      changed = eraseAt({
        x: start.x + (end.x - start.x) * ratio,
        y: start.y + (end.y - start.y) * ratio
      }, aspect, radius) || changed;
    }
    if (changed && !eraseChanged) {
      undoStack.push(eraseBefore);
      redoStack = [];
      eraseChanged = true;
    }
    return changed;
  }

  function persist() {
    if (songId == null) return Promise.resolve();
    const snapshot = {
      visible: notesVisible(),
      strokes: data.strokes.map(stroke => ({ ...stroke, points: copyPoints(stroke.points) }))
    };
    return DB.putAnnotations(songId, snapshot).catch(error => {
      console.error('[Freehand] Could not save annotations', error);
      toast(I18n.t('บันทึกโน้ตไม่สำเร็จ: {error}', { error: I18n.t(error.message || String(error)) }));
    });
  }

  function begin(event) {
    if (!active || !notesVisible() || !cur || cur.type === 'text' || !curBmp) return;
    const point = pointFromEvent(event);
    if (!point) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    pointerId = event.pointerId;
    draft = {
      tool,
      color,
      width: width / canvas.getBoundingClientRect().width,
      points: [point]
    };
    eraseChanged = false;
    if (tool === 'eraser') {
      eraseBefore = data.strokes;
      eraseBetween(point, point, canvas.getBoundingClientRect());
    }
    paintOverlay();
  }

  let eraseBefore = [];
  function move(event) {
    if (!draft || pointerId !== event.pointerId) return;
    event.preventDefault();
    const events = event.getCoalescedEvents ? event.getCoalescedEvents() : [event];
    for (const item of events) {
      const point = pointFromEvent(item);
      if (!point) continue;
      const previous = draft.points[draft.points.length - 1];
      if (Math.hypot(point.x - previous.x, point.y - previous.y) < 0.0003) continue;
      if (draft.tool === 'eraser') eraseBetween(previous, point, canvas.getBoundingClientRect());
      else draft.points.push(point);
    }
    paintOverlay();
  }

  async function finish(event) {
    if (!draft || pointerId !== event.pointerId) return;
    const completed = draft;
    const point = pointFromEvent(event);
    const previous = completed.points[completed.points.length - 1];
    if (point && previous && (point.x !== previous.x || point.y !== previous.y)) {
      if (completed.tool === 'eraser') eraseBetween(previous, point, canvas.getBoundingClientRect());
      else completed.points.push(point);
    }
    draft = null;
    pointerId = null;
    if (completed.tool !== 'eraser') {
      pushUndo();
      data.strokes = [...data.strokes, completed];
    }
    const shouldSave = completed.tool !== 'eraser' || eraseChanged;
    eraseChanged = false;
    if (shouldSave) await persist();
    updateControls();
    paintOverlay();
  }

  async function undo() {
    if (!undoStack.length) return;
    redoStack.push(data.strokes);
    data.strokes = undoStack.pop();
    await persist();
    updateControls();
    paintOverlay();
  }

  async function redo() {
    if (!redoStack.length) return;
    undoStack.push(data.strokes);
    data.strokes = redoStack.pop();
    await persist();
    updateControls();
    paintOverlay();
  }

  $('#stDraw').addEventListener('click', () => setMode(!active));
  $('#stDrawVisible').addEventListener('change', async event => {
    settings.showFreehandNotes = event.currentTarget.checked;
    saveSettings();
    updateControls();
    paintOverlay();
  });
  $('#stDrawDone').addEventListener('click', () => setMode(false));
  [['stToolPen', 'pen'], ['stToolHighlighter', 'highlighter'], ['stToolEraser', 'eraser']].forEach(([id, value]) => {
    $(`#${id}`).addEventListener('click', () => { tool = value; updateControls(); });
  });
  $('#stDrawColor').addEventListener('input', event => { color = event.target.value; });
  $('#stDrawWidth').addEventListener('input', event => {
    width = Number(event.target.value);
    $('#stDrawWidthValue').value = String(width);
  });
  $('#stDrawUndo').addEventListener('click', undo);
  $('#stDrawRedo').addEventListener('click', redo);
  $('#stDrawClear').addEventListener('click', async () => {
    if (!data.strokes.length || !await appConfirm('ล้างโน้ตเขียนของเพลงนี้ทั้งหมด?')) return;
    pushUndo();
    data.strokes = [];
    await persist();
    updateControls();
    paintOverlay();
  });
  canvas.addEventListener('pointerdown', begin);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);

  return {
    load,
    draw,
    setMode,
    isActive: () => active,
    hasVisible: id => songId === id && notesVisible() && data.strokes.length > 0
  };
})();
