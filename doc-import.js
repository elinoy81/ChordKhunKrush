'use strict';
/**
 * Document Importer & Text/ChordPro Renderer (Backlog #3):
 * - PDF: lazy-loads PDF.js from ./libs/pdf/, renders page 1 preview for staging,
 *        and stitches all pages vertically into one PNG/JPEG Blob on save.
 * - Text / ChordPro: parses .txt (chord-above-lyrics) and .cho/.chordpro ([Chord] inline),
 *        extracts directives ({title:}, {artist:}, {bpm:}), transposes cleanly,
 *        and renders onto #stageText or creates thumbnails for Grid/Strip views.
 */
const DocTools = (() => {
  let pdfLoadPromise = null;

  /* ---------- PDF.js Lazy Loader & Renderer ---------- */
  function loadPdfJs() {
    if (window.pdfjsLib) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = './libs/pdf/pdf.worker.min.js';
      return Promise.resolve(window.pdfjsLib);
    }
    return (pdfLoadPromise ||= new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = './libs/pdf/pdf.min.js';
      s.onload = () => {
        if (window.pdfjsLib) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = './libs/pdf/pdf.worker.min.js';
          resolve(window.pdfjsLib);
        } else {
          reject(new Error('pdfjsLib unavailable'));
        }
      };
      s.onerror = () => {
        pdfLoadPromise = null;
        reject(new Error('ไม่พบไฟล์ ./libs/pdf/pdf.min.js'));
      };
      document.head.append(s);
    }));
  }

  async function inspectPdf(file) {
    const pdfjs = await loadPdfJs();
    const data = new Uint8Array(await file.arrayBuffer());
    const doc = await pdfjs.getDocument({ data }).promise;
    try {
      const numPages = doc.numPages;
      const page1 = await doc.getPage(1);
      const vp0 = page1.getViewport({ scale: 1 });
      const thumbScale = Math.min(1, 140 / Math.max(vp0.width, vp0.height));
      const vp = page1.getViewport({ scale: thumbScale });
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(vp.width));
      c.height = Math.max(1, Math.round(vp.height));
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, c.width, c.height);
      await page1.render({ canvasContext: ctx, viewport: vp }).promise;
      const previewUrl = c.toDataURL('image/jpeg', 0.75);
      return { numPages, previewUrl };
    } finally {
      await doc.destroy();
    }
  }

  async function renderPdfToBlob(file) {
    const pdfjs = await loadPdfJs();
    const CFG = CK_CONFIG.IMPORT;
    const data = new Uint8Array(await file.arrayBuffer());
    const doc = await pdfjs.getDocument({ data }).promise;
    try {
      const n = doc.numPages;
      const pages = [];
      for (let i = 1; i <= n; i++) {
        const p = await doc.getPage(i);
        const vp = p.getViewport({ scale: 1 });
        pages.push({ page: p, w: vp.width, h: vp.height });
      }

      // Compute uniform scale so final stitched canvas respects max width and iOS/Android pixel budget
      const maxRawW = Math.max(...pages.map(p => p.w));
      const gap = n > 1 ? CFG.PDF_PAGE_GAP : 0;
      const baseScale = Math.min(CFG.PDF_RENDER_SCALE, CFG.PDF_MAX_WIDTH / maxRawW);
      const estW = Math.round(maxRawW * baseScale);
      const estH = pages.reduce((acc, p) => acc + Math.round(p.h * baseScale), 0) + gap * (n - 1);
      const pixelFit = estW * estH > CFG.PDF_MAX_PIXELS
        ? Math.sqrt(CFG.PDF_MAX_PIXELS / (estW * estH))
        : 1;
      const scale = Math.max(0.5, baseScale * pixelFit);

      const finalW = Math.max(1, Math.round(maxRawW * scale));
      const viewports = pages.map(p => p.page.getViewport({ scale }));
      const finalH = viewports.reduce((acc, vp) => acc + Math.round(vp.height), 0) + gap * (n - 1);

      const out = document.createElement('canvas');
      out.width = finalW;
      out.height = finalH;
      const ctx = out.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, finalW, finalH);

      let y = 0;
      for (let i = 0; i < n; i++) {
        const vp = viewports[i];
        const pw = Math.round(vp.width);
        const ph = Math.round(vp.height);
        const tmp = document.createElement('canvas');
        tmp.width = pw;
        tmp.height = ph;
        const tctx = tmp.getContext('2d');
        tctx.fillStyle = '#ffffff';
        tctx.fillRect(0, 0, pw, ph);
        await pages[i].page.render({ canvasContext: tctx, viewport: vp }).promise;
        const dx = Math.round((finalW - pw) / 2);
        ctx.drawImage(tmp, dx, y);
        y += ph + gap;
      }

      const blob = await new Promise(res => out.toBlob(res, 'image/png'));
      if (blob) return blob;
      return await new Promise(res => out.toBlob(res, 'image/jpeg', 0.92));
    } finally {
      await doc.destroy();
    }
  }

  /* ---------- Text & ChordPro Parsing ---------- */
  const DIRECTIVE_RE = /^\{([a-zA-Z_]+)\s*(?::\s*(.*?))?\}$/;
  const CHORDPRO_TAG_RE = /\[([^\]]+)\]/g;
  const IGNORED_CHORD_TOKENS = new Set(['|', '||', '||:', ':||', '|:', ':|', '/', '-', '.', '~', '*', ':']);
  const REPEAT_TOKEN_RE = /^(?:\(?\s*x\d+\s*\)?|\d+x)$/i;
  const REPEAT_PHRASE_RE = /\(\s*(?:\d+\s*times?|x\s*\d+|\d+\s*x)\s*\)|\b\d+\s*times?\b/gi;
  const SECTION_LABEL_RE = /^(?:intro|verse|pre-?chorus|chorus|bridge|solo|outt?ro|interlude|hook|coda|ending|riff|pre|inst(?:ru(?:mental)?)?|break|turnaround|vamp|tag|ซ้ำ|ท่อนแยก|จบ)\s*\d*\s*:?$/i;

  function cleanChordToken(tok) {
    return tok.replace(/^[([{|]+/, '').replace(/[)\]}|,:;.]+$/, '');
  }

  function isChordLine(line) {
    const trimmed = line.trim();
    if (!trimmed || /[\u0E00-\u0E7F]/.test(trimmed)) return false; // Thai words belong to lyrics/labels
    if (CHORDPRO_TAG_RE.test(trimmed)) {
      CHORDPRO_TAG_RE.lastIndex = 0;
      return false;
    }
    const withoutParenNotes = trimmed.replace(/\(([^)]*)\)/g, (full, inner) => {
      const innerTokens = inner.trim().split(/\s+/).filter(Boolean);
      const hasChord = innerTokens.some(t => Transpose.isChord(cleanChordToken(t)));
      return hasChord ? full : ' ';
    });
    const tokens = withoutParenNotes.replace(REPEAT_PHRASE_RE, ' ').trim().split(/\s+/).filter(Boolean);
    let chordCount = 0;
    let nonIgnored = 0;
    for (let i = 0; i < tokens.length; i++) {
      const raw = tokens[i];
      if (IGNORED_CHORD_TOKENS.has(raw) || REPEAT_TOKEN_RE.test(raw)) continue;
      if (i === 0 && SECTION_LABEL_RE.test(raw)) continue;
      nonIgnored++;
      const cleaned = cleanChordToken(raw);
      if (cleaned && Transpose.isChord(cleaned)) chordCount++;
    }
    if (!chordCount || !nonIgnored) return false;
    // Require all (or strong majority when >=3 tokens) to be valid chords
    if (nonIgnored <= 2) return chordCount === nonIgnored;
    return chordCount / nonIgnored >= 0.75;
  }

  function transposeChordLinePreserveAlign(line, semis, flat) {
    if (!semis && !flat) return line;
    const tokenRe = /\S+/g;
    let out = '';
    let lastEnd = 0;
    let carry = 0; // extra chars introduced by previous chord on this line
    let m;
    while ((m = tokenRe.exec(line)) !== null) {
      let spaces = m.index - lastEnd;
      if (lastEnd > 0 && spaces > 0 && carry !== 0) {
        const adj = Math.max(1, spaces - carry);
        carry -= (spaces - adj);
        spaces = adj;
      }
      out += ' '.repeat(Math.max(0, spaces));

      const raw = m[0];
      const leadMatch = raw.match(/^[([{|]+/);
      const trailMatch = raw.match(/[)\]}|,:;.]+$/);
      const lead = leadMatch ? leadMatch[0] : '';
      const trail = trailMatch ? trailMatch[0] : '';
      const core = raw.slice(lead.length, raw.length - trail.length);

      let next = raw;
      if (core && Transpose.isChord(core)) {
        next = lead + Transpose.chord(core, semis, flat) + trail;
      }
      carry += next.length - raw.length;
      out += next;
      lastEnd = m.index + raw.length;
    }
    if (lastEnd < line.length) out += line.slice(lastEnd);
    return out;
  }

  function transposeBracketGroup(inner, semis, flat) {
    const parts = inner.trim().split(/\s+/);
    const hasChord = parts.some(p => Transpose.isChord(cleanChordToken(p)));
    if (!hasChord) return inner;
    return parts.map(p => {
      const c = cleanChordToken(p);
      if (!c || !Transpose.isChord(c)) return p;
      const lead = p.slice(0, p.indexOf(c));
      const trail = p.slice(p.indexOf(c) + c.length);
      return lead + Transpose.chord(c, semis, flat) + trail;
    }).join(' ');
  }

  function parseDirectives(text) {
    const out = {};
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    for (const line of lines) {
      const m = DIRECTIVE_RE.exec(line.trim());
      if (!m) continue;
      const key = m[1].toLowerCase();
      const val = (m[2] || '').trim();
      if (!val) continue;
      if ((key === 'title' || key === 't') && !out.title) out.title = val;
      else if ((key === 'subtitle' || key === 'st' || key === 'artist') && !out.artist) out.artist = val;
      else if ((key === 'tempo' || key === 'bpm') && !out.bpm) {
        const n = parseInt(val, 10);
        if (n >= CK_CONFIG.MIDI.BPM_MIN && n <= CK_CONFIG.MIDI.BPM_MAX) out.bpm = n;
      }
    }
    return out;
  }

  function extractChords(text) {
    const chords = [];
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    for (const line of lines) {
      const t = line.trim();
      if (!t || DIRECTIVE_RE.test(t) || t.startsWith('#')) continue;
      if (t.includes('[')) {
        let m;
        CHORDPRO_TAG_RE.lastIndex = 0;
        let foundTag = false;
        while ((m = CHORDPRO_TAG_RE.exec(line)) !== null) {
          foundTag = true;
          for (const tok of m[1].trim().split(/\s+/)) {
            const c = cleanChordToken(tok);
            if (c && Transpose.isChord(c)) chords.push(c);
          }
        }
        if (foundTag) continue;
      }
      if (isChordLine(line)) {
        for (const tok of t.split(/\s+/)) {
          const c = cleanChordToken(tok);
          if (c && Transpose.isChord(c)) chords.push(c);
        }
      }
    }
    return chords;
  }

  /* ---------- Stage Rendering for Text / ChordPro ---------- */
  function themeColors(themeKey) {
    const t = CanvasEngine.THEMES[themeKey] || CanvasEngine.THEMES.original;
    const isDark = t.bg[0] < 128;
    const chordColor = themeKey === 'night' ? '#ffffff' : (themeKey === 'sepia' ? '#7a4e1d' : '#0a58ca');
    const commentColor = isDark ? '#98989f' : '#636366';
    return {
      bg: `rgb(${t.bg})`,
      fg: `rgb(${t.fg})`,
      chord: chordColor,
      comment: commentColor
    };
  }

  function renderChordProLine(line, semis, flat) {
    const row = document.createElement('div');
    row.className = 'cp-line';
    CHORDPRO_TAG_RE.lastIndex = 0;
    let last = 0;
    let m;
    const segs = [];
    while ((m = CHORDPRO_TAG_RE.exec(line)) !== null) {
      if (m.index > last) {
        const pre = line.slice(last, m.index);
        if (segs.length === 0) segs.push({ chord: '', lyric: pre });
        else segs[segs.length - 1].lyric += pre;
      }
      segs.push({ chord: transposeBracketGroup(m[1], semis, flat), lyric: '' });
      last = m.index + m[0].length;
    }
    if (last < line.length) {
      const tail = line.slice(last);
      if (segs.length === 0) segs.push({ chord: '', lyric: tail });
      else segs[segs.length - 1].lyric += tail;
    }

    for (const s of segs) {
      const seg = document.createElement('span');
      seg.className = 'cp-seg';
      const ch = document.createElement('span');
      ch.className = 'cp-ch';
      ch.textContent = s.chord || '\u00A0';
      const ly = document.createElement('span');
      ly.className = 'cp-ly';
      ly.textContent = s.lyric || (s.chord ? '\u00A0' : '');
      seg.append(ch, ly);
      row.append(seg);
    }
    return row;
  }

  function renderTextStage(meta, container, themeKey) {
    const pal = themeColors(themeKey);
    const stageEl = $('#stage');
    if (stageEl) stageEl.style.background = pal.bg;

    const semis = ((meta.semis || 0) % 12 + 12) % 12;
    const flat = !!meta.flat;
    const fs = meta.fs || 1;
    const px = Math.round(CK_CONFIG.IMPORT.TEXT_FONT_BASE * fs * 10) / 10;

    container.style.background = pal.bg;
    container.style.color = pal.fg;
    container.style.fontSize = `${px}px`;
    container.style.setProperty('--tx-chord', pal.chord);
    container.style.setProperty('--tx-comment', pal.comment);
    container.textContent = '';

    const lines = String(meta.content || '').replace(/\r\n?/g, '\n').split('\n');
    const frag = document.createDocumentFragment();
    let inChorus = false;

    for (const raw of lines) {
      const trimmed = raw.trim();
      const dm = DIRECTIVE_RE.exec(trimmed);
      if (dm) {
        const k = dm[1].toLowerCase();
        const v = (dm[2] || '').trim();
        if (k === 'title' || k === 't' || k === 'subtitle' || k === 'st' || k === 'artist') {
          // Header metadata already shown in stage bar; skip duplicate or show subtle header
          continue;
        }
        if (k === 'soc' || k === 'start_of_chorus') { inChorus = true; continue; }
        if (k === 'eoc' || k === 'end_of_chorus') { inChorus = false; continue; }
        if ((k === 'c' || k === 'comment' || k === 'comment_italic') && v) {
          const d = document.createElement('div');
          d.className = 'tx-line tx-comment';
          d.textContent = v;
          frag.append(d);
          continue;
        }
        continue;
      }

      if (!trimmed) {
        const sp = document.createElement('div');
        sp.className = 'tx-blank';
        frag.append(sp);
        continue;
      }

      if (trimmed.startsWith('#')) {
        const d = document.createElement('div');
        d.className = 'tx-line tx-comment';
        d.textContent = trimmed.slice(1).trim();
        frag.append(d);
        continue;
      }

      if (/\[[^\]]+\]/.test(raw)) {
        const row = renderChordProLine(raw, semis, flat);
        if (inChorus) row.classList.add('tx-chorus');
        frag.append(row);
        continue;
      }

      const d = document.createElement('div');
      if (isChordLine(raw)) {
        d.className = 'tx-line tx-chords' + (inChorus ? ' tx-chorus' : '');
        d.textContent = transposeChordLinePreserveAlign(raw, semis, flat);
      } else {
        d.className = 'tx-line tx-lyrics' + (inChorus ? ' tx-chorus' : '');
        d.textContent = raw;
      }
      frag.append(d);
    }

    container.append(frag);
  }

  /* ---------- Thumbnail Generator for Text Songs ---------- */
  function makeTextThumb(meta) {
    const W = CK_CONFIG.UI.THUMB_WIDTH;
    const H = Math.round(W * 1.05);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#18181b';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#0a84ff';
    ctx.fillRect(0, 0, W, 6);

    ctx.fillStyle = '#ffd60a';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText('TXT / CHORD', 14, 28);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px system-ui, "Noto Sans Thai", sans-serif';
    ctx.fillText((meta.title || '').slice(0, 22), 14, 54);

    const previewLines = String(meta.content || '')
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map(l => l.trim())
      .filter(l => l && !DIRECTIVE_RE.test(l) && !l.startsWith('#'))
      .slice(0, 6);

    let y = 84;
    for (const l of previewLines) {
      const chord = isChordLine(l);
      ctx.fillStyle = chord ? '#ffd60a' : '#d1d1d6';
      ctx.font = (chord ? 'bold ' : '') + '12px ui-monospace, monospace';
      ctx.fillText(l.replace(/\[([^\]]+)\]/g, '[$1]').slice(0, 30), 14, y);
      y += 22;
    }
    return new Promise(res => c.toBlob(res, 'image/jpeg', CK_CONFIG.UI.THUMB_QUALITY));
  }

  return {
    inspectPdf,
    renderPdfToBlob,
    parseDirectives,
    extractChords,
    renderTextStage,
    makeTextThumb
  };
})();
