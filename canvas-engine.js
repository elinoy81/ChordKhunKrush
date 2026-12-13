// Non-destructive: the original Blob is never changed; every theme is drawn to a canvas on the fly.
const CanvasEngine = (() => {
  const THEMES = CK_CONFIG.THEMES;

  // ตัวหนังสือ = พิกเซลที่สว่างต่างจาก "พื้นหลังรอบตัว (median)" มากพอ ไม่ว่าจะเข้มกว่าหรืออ่อนกว่า
  const INK_DIFF_LOW  = CK_CONFIG.INK.DIFF_LOW;
  const INK_DIFF_HIGH = CK_CONFIG.INK.DIFF_HIGH;
  const INK_BIN       = CK_CONFIG.INK.BIN;
  const MIN_CONF      = CK_CONFIG.OCR.MIN_CONF;

  const LOW_RES_H     = CK_CONFIG.OCR.LOW_RES_H;
  const MAX_STROKE_RUN = CK_CONFIG.OCR.MAX_STROKE_RUN;

  const analysisCache = new WeakMap();   // bmp -> { ink, textH, r, W, H }

  async function load(blob) {
    return await createImageBitmap(blob);
  }

  function isDarkBg(bmp) {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 16;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0, 16, 16);
    const d = ctx.getImageData(0, 0, 16, 16).data;
    const lums = [];
    for (let i = 0; i < d.length; i += 4) {
      lums.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    }
    lums.sort((a, b) => a - b);
    return lums[Math.floor(lums.length / 2)] < 128;
  }

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /* ---------- ตรวจหาตัวหนังสือโดยเทียบกับ "พื้นหลังรอบตัว" ---------- */

  function toLum(d, n) {
    const lum = new Uint8Array(n);
    for (let i = 0, p = 0; p < n; i += 4, p++) {
      lum[p] = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    }
    return lum;
  }

  // Median ในหน้าต่าง (2r+1)^2 ของแต่ละพิกเซล (sliding histogram แบบ Huang)
  // ใช้ median แทน max/min เพราะทนต่อตัวหนังสือหนาแน่น และไม่ทำให้พื้นขาวติดขอบแถบสีเป็นหมึก
  function localMedian(src, w, h, r) {
    const out = new Uint8Array(w * h);
    const hist = new Int32Array(256);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r);
      hist.fill(0);
      let n = 0;
      const xe = Math.min(r, w - 1);
      for (let yy = y0; yy <= y1; yy++) {
        const base = yy * w;
        for (let xx = 0; xx <= xe; xx++) { hist[src[base + xx]]++; n++; }
      }
      let m = 0, less = 0;
      const half0 = n >> 1;
      while (less + hist[m] <= half0) { less += hist[m]; m++; }

      for (let x = 0; x < w; x++) {
        if (x > 0) {
          const add = x + r, rem = x - r - 1;
          if (add < w) {
            for (let yy = y0; yy <= y1; yy++) {
              const v = src[yy * w + add];
              hist[v]++; n++;
              if (v < m) less++;
            }
          }
          if (rem >= 0) {
            for (let yy = y0; yy <= y1; yy++) {
              const v = src[yy * w + rem];
              hist[v]--; n--;
              if (v < m) less--;
            }
          }
        }
        const target = n >> 1;
        while (less > target) { m--; less -= hist[m]; }
        while (less + hist[m] <= target) { less += hist[m]; m++; }
        out[y * w + x] = m;
      }
    }
    return out;
  }

  // ink 0..1 จากความต่างของแต่ละพิกเซลกับ median รอบตัว (ได้ทั้งตัวเข้มบนอ่อน และตัวขาวบนแถบเข้ม)
  function inkFromLum(lum, w, h, r) {
    const bg = localMedian(lum, w, h, r);
    const span = INK_DIFF_HIGH - INK_DIFF_LOW;
    const ink = new Float32Array(w * h);
    for (let p = 0; p < ink.length; p++) {
      const diff = Math.abs(lum[p] - bg[p]);
      ink[p] = Math.min(1, Math.max(0, (diff - INK_DIFF_LOW) / span));
    }
    return ink;
  }

  // ไม่ตัดลายน้ำ: แค่แปลงเป็นเฉดเทา (กลับสีถ้าพื้นมืด)
  function plainInk(lum, inverted) {
    const ink = new Float32Array(lum.length);
    for (let p = 0; p < ink.length; p++) {
      const l = inverted ? 255 - lum[p] : lum[p];
      ink[p] = 1 - l / 255;
    }
    return ink;
  }

  // ความสูงตัวอักษรโดยประมาณ = เปอร์เซ็นไทล์ที่ 75 ของความสูงก้อนหมึกที่ติดกัน
  // (ใช้ median ไม่ได้ เพราะภาพละเอียดสูงจะมีเศษจุด/สระเล็กๆ เยอะจนค่าเพี้ยน)
  function textHeight(ink, w, h) {
    const n = w * h;
    const seen = new Uint8Array(n);
    const stack = new Int32Array(n);
    const hs = [];
    for (let s = 0; s < n; s++) {
      if (seen[s] || ink[s] <= INK_BIN) continue;
      let sp = 0, area = 0, minY = h, maxY = 0;
      stack[sp++] = s; seen[s] = 1;
      while (sp) {
        const p = stack[--sp];
        const y = (p / w) | 0, x = p - y * w;
        area++;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            const q = yy * w + xx;
            if (!seen[q] && ink[q] > INK_BIN) { seen[q] = 1; stack[sp++] = q; }
          }
        }
      }
      if (area >= 3) hs.push(maxY - minY + 1);
    }
    if (!hs.length) return 0;
    hs.sort((a, b) => a - b);
    return hs[Math.floor(0.75 * (hs.length - 1))];
  }

  // วิเคราะห์ภาพ 2 รอบ: รอบแรกเดารัศมีจากด้านแคบของภาพ → วัดความสูงตัวอักษร
  // → รอบสองใช้รัศมี ≈ ครึ่งหนึ่งของความสูงตัวอักษร (ไม่ผูกกับขนาด/สัดส่วนภาพ)
  function analyzeRGBA(d, W, H) {
    const lum = toLum(d, W * H);
    const r0 = clamp(Math.round(Math.min(W, H) / 120), 3, 15);
    let r = r0;
    let ink = inkFromLum(lum, W, H, r0);
    let textH = textHeight(ink, W, H);
    const r1 = textH > 0 ? clamp(Math.round(textH * 0.5), 3, 40) : r0;
    if (r1 !== r0) {
      r = r1;
      ink = inkFromLum(lum, W, H, r);
      textH = textHeight(ink, W, H) || textH;
    }
    return { ink, textH, r, W, H };
  }

  // วิเคราะห์ทั้งภาพครั้งเดียวแล้วเก็บแคช (render/inkOfRect/autoScan ใช้ร่วมกัน)
  function analyze(bmp) {
    let a = analysisCache.get(bmp);
    if (a) return a;
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0);
    const d = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
    a = analyzeRGBA(d, bmp.width, bmp.height);
    analysisCache.set(bmp, a);
    return a;
  }

  // ink ของกรอบสี่เหลี่ยมหนึ่งๆ (ตัดจาก ink ของทั้งภาพ เพื่อให้ใช้รัศมี/เกณฑ์เดียวกับ Auto Scan)
  function inkOfRect(bmp, rx, ry, rw, rh, removeWatermark = true) {
    if (!removeWatermark) {
      const c = crop(bmp, rx, ry, rw, rh);
      const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, rw, rh).data;
      return plainInk(toLum(d, rw * rh), isDarkBg(bmp));
    }
    const a = analyze(bmp);
    const out = new Float32Array(rw * rh);
    for (let y = 0; y < rh; y++) {
      const s = (ry + y) * a.W + rx;
      out.set(a.ink.subarray(s, s + rw), y * rw);
    }
    return out;
  }

  /* ---------- Render ---------- */

  function renderInk(canvas, themeKey, ink, W, H) {
    const t = THEMES[themeKey] || THEMES.original;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const img = ctx.createImageData(W, H);
    const d = img.data;
    for (let i = 0, p = 0; p < ink.length; i += 4, p++) {
      const a = ink[p];
      d[i]     = t.bg[0] + (t.fg[0] - t.bg[0]) * a;
      d[i + 1] = t.bg[1] + (t.fg[1] - t.bg[1]) * a;
      d[i + 2] = t.bg[2] + (t.fg[2] - t.bg[2]) * a;
      d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  // The ink filter is used by Auto Scan and the optional legacy watermark mode.
  function render(bmp, canvas, themeKey = 'original', useInkFilter = false) {
    themeKey = THEMES[themeKey] ? themeKey : 'original';
    const W = bmp.width, H = bmp.height;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0);
    if (themeKey === 'original' && !useInkFilter) return;

    let ink;
    if (useInkFilter) ink = analyze(bmp).ink;
    else {
      const src = ctx.getImageData(0, 0, W, H).data;
      ink = plainInk(toLum(src, W * H), isDarkBg(bmp));
    }
    renderInk(canvas, themeKey, ink, W, H);
  }

  function crop(bmp, x, y, w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').drawImage(bmp, x, y, w, h, 0, 0, w, h);
    return c;
  }

  async function looksLikeChordCard(blob) {
    const bmp = await createImageBitmap(blob);
    const ratio = bmp.height / bmp.width;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.drawImage(bmp, 0, 0, 64, 64);
    const d = ctx.getImageData(0, 0, 64, 64).data;
    let sum = 0, edge = 0;
    for (let i = 0; i < d.length; i += 4) sum += (d[i] + d[i + 1] + d[i + 2]) / 3;
    const mean = sum / (d.length / 4);
    const CD = CK_CONFIG.CARD_DETECT;
    for (let i = 4; i < d.length; i += 4) edge += Math.abs(d[i] - d[i - 4]) > CD.EDGE_DIFF ? 1 : 0;
    bmp.close();
    const flat = mean > CD.FLAT_MEAN_MIN && mean < CD.FLAT_MEAN_MAX && edge / (d.length / 4) < CD.FLAT_EDGE_RATIO;
    return ratio > CD.RATIO_MIN && ratio < CD.RATIO_MAX && !flat;
  }

  // หากรอบตัวอักษรจริงของคอร์ดจาก ink map ของทั้งภาพ (พิกัดเดิม ไม่ใช่พิกัดที่ขยาย)
  // bbox ของ OCR อาจสูงเกินจริง (รวมช่องไฟ/เนื้อร้องบรรทัดข้างๆ) จึงไม่เอา "แถวที่มีหมึกบนสุด-ล่างสุด" ตรงๆ แต่
  //  1) ตัดคอลัมน์ที่เป็นเส้นแนวตั้งสูงผิดปกติ (ขอบแถบสี)
  //  2) ใช้เฉพาะก้อนหมึกที่สูงพอเป็นตัวอักษรหาแถวของบรรทัด (เศษหมึกเล็กๆ ที่มุมแถบ/บรรทัดอื่นไม่ถูกนับ)
  //  3) เลือกช่วงแถวที่ต่อเนื่องกันเพียงช่วงเดียวที่เป็นของคอร์ดนี้
  function tightenInkChord(ink, W, H, bbox, PAD, th = 0) {
    const rx = Math.max(0, Math.floor(bbox.x0 - PAD));
    const ry = Math.max(0, Math.floor(bbox.y0 - PAD));
    const rw = Math.min(W - rx, Math.ceil(bbox.x1 - bbox.x0 + PAD * 2));
    const rh = Math.min(H - ry, Math.ceil(bbox.y1 - bbox.y0 + PAD * 2));
    if (rw < 3 || rh < 3) return null;

    const maxRun = th > 0 ? Math.round(th * MAX_STROKE_RUN) : Infinity;
    const tallMin = th > 0 ? Math.max(3, Math.round(th * CK_CONFIG.OCR.TALL_MIN_FACTOR)) : 3;

    // 1) คอลัมน์ที่มีหมึกต่อเนื่องแนวตั้งสูงกว่าตัวอักษรคอร์ดมาก = เส้นขอบแถบสี
    const bad = new Uint8Array(rw);
    for (let x = 0; x < rw; x++) {
      let run = 0;
      for (let y = 0; y < rh; y++) {
        if (ink[(ry + y) * W + rx + x] > INK_BIN) { if (++run > maxRun) { bad[x] = 1; break; } }
        else run = 0;
      }
    }
    const m = new Uint8Array(rw * rh);       // หมึกที่ใช้ได้
    for (let y = 0; y < rh; y++) {
      for (let x = 0; x < rw; x++) m[y * rw + x] = !bad[x] && ink[(ry + y) * W + rx + x] > INK_BIN ? 1 : 0;
    }

    // 2) แยกก้อนหมึก (8-connected) เก็บเฉพาะก้อนที่สูงพอ
    const core = new Uint8Array(rw * rh);
    const seen = new Uint8Array(rw * rh);
    let anyCore = false;
    for (let s0 = 0; s0 < m.length; s0++) {
      if (!m[s0] || seen[s0]) continue;
      const comp = [s0];
      seen[s0] = 1;
      let minY = rh, maxY = 0;
      for (let i = 0; i < comp.length; i++) {
        const p = comp[i];
        const y = (p / rw) | 0, x = p - y * rw;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= rh) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= rw) continue;
            const q = yy * rw + xx;
            if (m[q] && !seen[q]) { seen[q] = 1; comp.push(q); }
          }
        }
      }
      if (maxY - minY + 1 >= tallMin) { for (const p of comp) core[p] = 1; anyCore = true; }
    }
    const use = anyCore ? core : m;

    // 3) โปรไฟล์แถว → ช่วงแถวที่ต่อเนื่อง (ยอมเว้นว่างได้ 1 แถว) แล้วเลือกช่วงของคอร์ดนี้
    const row = new Uint16Array(rh);
    for (let y = 0; y < rh; y++) {
      for (let x = 0; x < rw; x++) if (use[y * rw + x]) row[y]++;
    }
    const runs = [];
    let cur = null;
    for (let y = 0; y < rh; y++) {
      if (!row[y]) continue;
      if (cur && y - cur[1] - 1 <= 1) cur[1] = y;
      else { cur = [y, y]; runs.push(cur); }
    }
    if (!runs.length) return null;

    // เลือกช่วงที่มีหมึกมากสุด โดยให้น้ำหนัก x2 ถ้าคร่อมเส้นกลางของ bbox
    const cy = (bbox.y0 + bbox.y1) / 2 - ry;
    let best = null, bestScore = -1;
    for (const r of runs) {
      let mass = 0;
      for (let y = r[0]; y <= r[1]; y++) mass += row[y];
      const score = mass * (r[0] <= cy && cy <= r[1] ? 2 : 1);
      if (score > bestScore) { bestScore = score; best = r; }
    }
    const top = best[0], bot = best[1];

    let first = -1, last = -1;
    for (let x = 0; x < rw; x++) {
      for (let y = top; y <= bot; y++) {
        if (m[y * rw + x]) { if (first < 0) first = x; last = x; break; }
      }
    }
    if (first < 0) return null;

    // เผื่อขอบแนวตั้งได้เฉพาะแถวที่ "ไม่มีหมึกของบรรทัดอื่น" เพื่อไม่ให้กรอบล้ำไปทับบรรทัดข้างเคียง
    const rowHas = y => {
      for (let x = first; x <= last; x++) if (m[y * rw + x]) return true;
      return false;
    };
    let pu = 0, pd = 0;
    while (pu < PAD && top - pu - 1 >= 0 && !rowHas(top - pu - 1)) pu++;
    while (pd < PAD && bot + pd + 1 < rh && !rowHas(bot + pd + 1)) pd++;

    const ih = bot - top + 1;
    return {
      x: rx + first - PAD,
      y: ry + top - pu,
      w: (last - first + 1) + PAD * 2,
      h: ih + pu + pd,
      base: ry + bot + 1,
      ih,
      xs: [rx + first]
    };
  }

  function cleanWordText(raw) {
    let t = String(raw).normalize('NFKC').replace(/^[/()*|]+/, '').replace(/[/(*|]+$/, '').replace(/rn/g, 'm').trim();
    if (t.endsWith(')') && !t.includes('(')) t = t.slice(0, -1).trim();
    return t;
  }

  function findInkRows(ink, W, H, textH) {
    const projection = new Uint32Array(H);
    for (let y = 0; y < H; y++) {
      const start = y * W;
      for (let x = 0; x < W; x++) {
        if (ink[start + x] > INK_BIN) projection[y]++;
      }
    }

    const minInk = Math.max(1, Math.min(12, Math.round(Math.max(2, textH * 0.15))));
    const runs = [];
    let start = -1, last = -1;
    for (let y = 0; y < H; y++) {
      const horizontalRule = projection[y] > W * 0.8;
      if (projection[y] >= minInk && !horizontalRule) {
        if (start < 0) start = y;
        last = y;
      } else if (last >= start && start >= 0) {
        runs.push({ y: start, h: last - start + 1 });
        start = -1;
      }
    }
    if (start >= 0 && last >= start) runs.push({ y: start, h: last - start + 1 });

    const rows = [];
    for (const run of runs) {
      const previous = rows[rows.length - 1];
      if (!previous) { rows.push({ ...run }); continue; }
      const gap = run.y - (previous.y + previous.h);
      const smallerHeight = Math.min(previous.h, run.h);
      const largerHeight = Math.max(previous.h, run.h);
      const mergeGap = smallerHeight <= largerHeight * 0.25
        ? Math.max(4, Math.min(18, Math.round(largerHeight * 0.3)))
        : Math.max(2, Math.round(smallerHeight * 0.15));
      if (gap <= mergeGap) previous.h = run.y + run.h - previous.y;
      else rows.push({ ...run });
    }

    const pad = Math.max(2, Math.min(12, Math.round(textH * 0.35)));
    return rows.map(row => ({
      y: Math.max(0, row.y - pad),
      h: Math.min(H, row.y + row.h + pad) - Math.max(0, row.y - pad)
    })).filter(row => row.h >= 3);
  }

  function sectionWord(text) {
    const value = String(text).normalize('NFKC').toLowerCase().replace(/[^a-z]/g, '');
    if (!value) return false;
    if (/^intro/.test(value) || /^intr/.test(value)) return true;
    if (/^instru/.test(value) || /^inst(rument)?/.test(value)) return true;
    if (/^outro/.test(value) || /^outtro/.test(value) || /^outa?ro/.test(value)) return true;
    return /^solo/.test(value);
  }

  async function autoScanChords(bmp, worker) {
    if (!worker || typeof worker.recognize !== 'function') {
      throw new Error('PaddleOCR worker is required');
    }
    const W = bmp.width;
    const H = bmp.height;

    // 1) วิเคราะห์ภาพ: ink map + ความสูงตัวอักษร (ใช้ร่วมกับ render/inkOfRect ผ่านแคช)
    const { ink, textH } = analyze(bmp);
    const th = textH > 0 ? textH : 10;
    const lowRes = textH > 0 && textH < LOW_RES_H;
    const preserveSourceImage = worker.preserveSourceImage === true;
    const PAD = Math.max(2, Math.round(th * CK_CONFIG.OCR.PAD_FACTOR));
    const lineScale = CK_CONFIG.OCR.LINE_SCALE;
    const rows = findInkRows(ink, W, H, th);
    const source = document.createElement('canvas');
    render(bmp, source, 'original', !preserveSourceImage);
    const overlays = [];
    let rawFallbackRows = 0;

    const processRowWords = (rowWords) => {
      const matches = rowWords.filter(word =>
        !sectionWord(word.rawText) &&
        Transpose.isChord(word.cleanText)
      );
      if (!matches.some(word => word.confidence > MIN_CONF)) return;
      const chordCandidates = rowWords.filter(word => !sectionWord(word.rawText));
      if (matches.length / Math.max(1, chordCandidates.length) < CK_CONFIG.OCR.MIN_CHORD_RATIO) return;

      for (const chord of matches) {
        const tight = tightenInkChord(ink, W, H, chord.bbox, PAD, th);
        if (tight) {
          overlays.push({ ...tight, text: chord.cleanText });
        } else {
          const { x0, y0, x1, y1 } = chord.bbox;
          const ih = Math.min(y1 - y0, th * 1.2);
          overlays.push({
            x: Math.max(0, x0 - PAD),
            y: Math.max(0, y0 - PAD),
            w: Math.min(W - Math.max(0, x0 - PAD), x1 - x0 + PAD * 2),
            h: Math.min(H - Math.max(0, y0 - PAD), ih + PAD * 2),
            base: y0 + ih + 1,
            ih,
            text: chord.cleanText,
            xs: [x0]
          });
        }
      }
    };

    if (preserveSourceImage) {
      const MAX_STRIP_H = 900;
      const ROW_GAP = 16;
      const stripW = Math.round(W * lineScale);
      const batches = [];
      let currentBatch = [];
      let currentH = 0;

      for (const row of rows) {
        const scaledH = Math.round(row.h * lineScale);
        if (currentBatch.length && currentH + ROW_GAP + scaledH > MAX_STRIP_H) {
          batches.push({ items: currentBatch, height: currentH });
          currentBatch = [];
          currentH = 0;
        }
        const dstY = currentBatch.length ? currentH + ROW_GAP : 0;
        currentBatch.push({ row, dstY, scaledH });
        currentH = dstY + scaledH;
      }
      if (currentBatch.length) batches.push({ items: currentBatch, height: currentH });

      for (const batch of batches) {
        const stripCanvas = document.createElement('canvas');
        stripCanvas.width = stripW;
        stripCanvas.height = batch.height;
        const ctx = stripCanvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, stripCanvas.width, stripCanvas.height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        for (const item of batch.items) {
          ctx.drawImage(source, 0, item.row.y, W, item.row.h, 0, item.dstY, stripW, item.scaledH);
        }

        const result = await worker.recognize(stripCanvas);
        const stripWords = (result.data.words || []).map(word => {
          const rawText = String(word.text || '').normalize('NFKC').trim();
          return { ...word, rawText, cleanText: cleanWordText(rawText) };
        }).filter(word => word.rawText && [word.bbox.x0, word.bbox.y0, word.bbox.x1, word.bbox.y1].every(Number.isFinite));

        for (const item of batch.items) {
          const rowWords = stripWords
            .filter(word => {
              const cy = (word.bbox.y0 + word.bbox.y1) / 2;
              return cy >= item.dstY && cy <= item.dstY + item.scaledH;
            })
            .map(word => ({
              ...word,
              bbox: {
                x0: word.bbox.x0 / lineScale,
                y0: (word.bbox.y0 - item.dstY) / lineScale + item.row.y,
                x1: word.bbox.x1 / lineScale,
                y1: (word.bbox.y1 - item.dstY) / lineScale + item.row.y
              }
            }))
            .sort((a, b) => a.bbox.x0 - b.bbox.x0);
          if (rowWords.length) processRowWords(rowWords);
        }
      }
      overlays.info = { textH: th, scale: lineScale, lowRes, rows: rows.length, rawFallbackRows };
      return overlays;
    }

    const mapWords = (data, row) => (data.words || []).map(word => {
      const bbox = {
        x0: word.bbox.x0 / lineScale,
        y0: word.bbox.y0 / lineScale + row.y,
        x1: word.bbox.x1 / lineScale,
        y1: word.bbox.y1 / lineScale + row.y
      };
      const rawText = String(word.text || '').normalize('NFKC').trim();
      return { ...word, rawText, cleanText: cleanWordText(rawText), bbox };
    }).filter(word => word.rawText && [word.bbox.x0, word.bbox.y0, word.bbox.x1, word.bbox.y1].every(Number.isFinite))
      .sort((a, b) => a.bbox.x0 - b.bbox.x0);

    for (const row of rows) {
      const rowCanvas = document.createElement('canvas');
      rowCanvas.width = W * lineScale;
      rowCanvas.height = row.h * lineScale;
      const ctx = rowCanvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, 0, row.y, W, row.h, 0, 0, rowCanvas.width, rowCanvas.height);
      let result = await worker.recognize(rowCanvas);
      let words = mapWords(result.data, row);
      let matches = words.filter(word =>
        !sectionWord(word.rawText) &&
        Transpose.isChord(word.cleanText)
      );
      if (!matches.length) {
        const originalRow = document.createElement('canvas');
        originalRow.width = rowCanvas.width;
        originalRow.height = rowCanvas.height;
        const originalContext = originalRow.getContext('2d');
        originalContext.imageSmoothingEnabled = true;
        originalContext.imageSmoothingQuality = 'high';
        originalContext.drawImage(bmp, 0, row.y, W, row.h, 0, 0, originalRow.width, originalRow.height);
        result = await worker.recognize(originalRow);
        words = mapWords(result.data, row);
        if (words.length) rawFallbackRows++;
      }
      processRowWords(words);
    }
    overlays.info = { textH: th, scale: lineScale, lowRes, rows: rows.length, rawFallbackRows };
    return overlays;
  }

  return {
    THEMES, INK_BIN, load, render, crop, isDarkBg, inkOfRect, looksLikeChordCard, autoScanChords
  };
})();