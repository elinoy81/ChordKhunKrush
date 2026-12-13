'use strict';
const $ = s => document.querySelector(s);
const toast = (m) => { const t = $('#toast'); t.textContent = I18n.t(m); t.classList.add('show'); setTimeout(() => t.classList.remove('show'), CK_CONFIG.UI.TOAST_MS); };

window.appConfirm = message => new Promise(resolve => {
  const dialog = $('#appConfirmDlg');
  let result = false;
  const finish = value => { result = value; dialog.close(); };
  $('#appConfirmMessage').textContent = I18n.t(message);
  $('#appConfirmCancel').onclick = () => finish(false);
  $('#appConfirmOk').onclick = () => finish(true);
  dialog.addEventListener('cancel', () => { result = false; }, { once: true });
  dialog.addEventListener('close', () => resolve(result), { once: true });
  dialog.showModal();
});

window.appPrompt = ({ title, label = 'ชื่อ', placeholder = 'ป้อนชื่อ', value = '' }) => new Promise(resolve => {
  const dialog = $('#appPromptDlg');
  const input = $('#appPromptInput');
  let result = null;
  const finish = submitted => { result = submitted ? input.value : null; dialog.close(); };
  $('#appPromptTitle').textContent = I18n.t(title);
  $('#appPromptLabel').textContent = I18n.t(label);
  input.placeholder = I18n.t(placeholder);
  input.value = value;
  $('#appPromptCancel').onclick = () => finish(false);
  $('#appPromptOk').onclick = () => finish(true);
  input.onkeydown = event => {
    if (event.key === 'Enter') { event.preventDefault(); finish(true); }
  };
  dialog.addEventListener('cancel', () => { result = null; }, { once: true });
  dialog.addEventListener('close', () => resolve(result), { once: true });
  dialog.showModal();
  input.focus();
});

/* ---------- IndexedDB: metadata, images and thumbnails in separate stores ---------- */
const DB = (() => {
  let db;
  const normalizeMeta = m => {
    if (!m || typeof m !== 'object') return m;
    if (m.type === 'text') {
      delete m.overlays;
      delete m.pdfErr;
    } else {
      delete m.content;
    }
    return m;
  };
  const open = () => new Promise((res, rej) => {
    const r = indexedDB.open(CK_CONFIG.DB.NAME, CK_CONFIG.DB.VERSION);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('song_metadata')) {
        const m = d.createObjectStore('song_metadata', { keyPath: 'id', autoIncrement: true });
        m.createIndex('sig', 'sig', { unique: false });
      }
      if (!d.objectStoreNames.contains('song_images')) d.createObjectStore('song_images');
      if (!d.objectStoreNames.contains('song_thumbs')) d.createObjectStore('song_thumbs');
      if (!d.objectStoreNames.contains('song_annotations')) d.createObjectStore('song_annotations');
    };
    r.onsuccess = () => { db = r.result; res(); };
    r.onerror = () => rej(r.error);
  });
  const tx = (store, mode, fn) => new Promise((res, rej) => {
    const t = db.transaction(store, mode); const out = fn(t);
    t.oncomplete = () => res(out.result); t.onerror = () => rej(t.error);
  });
  const ALL = CK_CONFIG.DB.STORES;
  return {
    open,
    allMeta: () => tx('song_metadata', 'readonly', t => t.objectStore('song_metadata').getAll()),
    meta: id => tx('song_metadata', 'readonly', t => t.objectStore('song_metadata').get(id)),
    allImages: () => new Promise((res, rej) => {
      const t = db.transaction('song_images', 'readonly');
      const images = [];
      const request = t.objectStore('song_images').openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        images.push({ id: cursor.key, blob: cursor.value });
        cursor.continue();
      };
      request.onerror = () => rej(request.error);
      t.oncomplete = () => res(images);
      t.onerror = () => rej(t.error);
    }),
    allAnnotations: () => new Promise((res, rej) => {
      const t = db.transaction('song_annotations', 'readonly');
      const annotations = [];
      const request = t.objectStore('song_annotations').openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        annotations.push({ id: cursor.key, value: cursor.value });
        cursor.continue();
      };
      request.onerror = () => rej(request.error);
      t.oncomplete = () => res(annotations);
      t.onerror = () => rej(t.error);
    }),
    annotations: id => tx('song_annotations', 'readonly', t => t.objectStore('song_annotations').get(id)),
    putAnnotations: (id, value) => tx('song_annotations', 'readwrite', t => t.objectStore('song_annotations').put(value, id)),
    mergeMetadataBySig: records => new Promise((res, rej) => {
      const t = db.transaction('song_metadata', 'readwrite');
      const store = t.objectStore('song_metadata');
      const request = store.getAll();
      let updated = 0, operationError = null;
      request.onsuccess = () => {
        try {
          const bySig = new Map(request.result.map(meta => [meta.sig, meta]));
          for (const record of records) {
            const stored = bySig.get(record.sig);
            if (!stored) continue;
            store.put(normalizeMeta({ ...stored, ...record, id: stored.id }));
            updated++;
          }
        } catch (err) {
          operationError = err;
          try { t.abort(); } catch (abortError) { operationError = operationError || abortError; }
        }
      };
      request.onerror = () => { operationError = request.error; };
      t.oncomplete = () => res(updated);
      t.onerror = e => { operationError = operationError || t.error || e.target.error; };
      t.onabort = () => rej(operationError || t.error || new Error('Legacy backup import transaction aborted'));
    }),
    mergeArtists: (sourceArtists, targetArtist) => new Promise((res, rej) => {
      const key = value => String(value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
      const targetKey = key(targetArtist);
      const sourceKeys = new Set(sourceArtists.map(key).filter(source => source && source !== targetKey));
      const t = db.transaction('song_metadata', 'readwrite');
      const store = t.objectStore('song_metadata');
      const request = store.getAll();
      let updated = 0, operationError = null;
      request.onsuccess = () => {
        try {
          for (const meta of request.result) {
            if (!sourceKeys.has(key(meta.artist))) continue;
            meta.artist = targetArtist;
            store.put(normalizeMeta(meta));
            updated++;
          }
        } catch (err) {
          operationError = err;
          try { t.abort(); } catch (abortError) { operationError = operationError || abortError; }
        }
      };
      request.onerror = () => { operationError = request.error; };
      t.oncomplete = () => res(updated);
      t.onerror = e => { operationError = operationError || t.error || e.target.error; };
      t.onabort = () => rej(operationError || t.error || new Error('Artist merge transaction aborted'));
    }),
    addSong: (meta, blob, thumbnail) => new Promise((res, rej) => {
      meta = normalizeMeta(meta);
      let t;
      try {
        const stores = ['song_metadata', 'song_images'];
        if (thumbnail) stores.push('song_thumbs');
        t = db.transaction(stores, 'readwrite');
      } catch (err) {
        rej(err);
        return;
      }
      let transactionError = null;
      const rememberError = err => { if (!transactionError && err) transactionError = err; };
      const r = t.objectStore('song_metadata').add(meta);
      r.onsuccess = () => {
        try {
          const imageRequest = t.objectStore('song_images').put(blob, r.result);
          imageRequest.onerror = () => rememberError(imageRequest.error);
          if (thumbnail) {
            const thumbnailRequest = t.objectStore('song_thumbs').put(thumbnail, r.result);
            thumbnailRequest.onerror = () => rememberError(thumbnailRequest.error);
          }
        } catch (err) {
          rememberError(err);
          try { t.abort(); } catch (abortError) { rememberError(abortError); }
        }
      };
      r.onerror = () => rememberError(r.error);
      t.oncomplete = res;
      t.onerror = e => rememberError(t.error || e.target.error);
      t.onabort = () => rej(transactionError || t.error || new Error('IndexedDB transaction aborted'));
    }),
    image: id => tx('song_images', 'readonly', t => t.objectStore('song_images').get(id)),
    thumb: id => tx('song_thumbs', 'readonly', t => t.objectStore('song_thumbs').get(id)),
    putThumb: (id, blob) => tx('song_thumbs', 'readwrite', t => t.objectStore('song_thumbs').put(blob, id)),
    putMeta: m => new Promise((res, rej) => {
      const stores = m.type === 'text' ? ['song_metadata', 'song_thumbs'] : ['song_metadata'];
      const t = db.transaction(stores, 'readwrite');
      const request = t.objectStore('song_metadata').put(normalizeMeta(m));
      if (m.type === 'text' && m.id != null) t.objectStore('song_thumbs').delete(m.id);
      t.oncomplete = () => res(request.result);
      t.onerror = () => rej(t.error || request.error);
      t.onabort = () => rej(t.error || request.error || new Error('Metadata update transaction aborted'));
    }),
    deleteSongs: ids => new Promise(res => {
      const t = db.transaction(ALL, 'readwrite');
      for (const id of ids) ALL.forEach(n => t.objectStore(n).delete(id));
      t.oncomplete = res;
    }),
    clearAll: () => new Promise(res => {
      const t = db.transaction(ALL, 'readwrite'); ALL.forEach(n => t.objectStore(n).clear()); t.oncomplete = res;
    }),
    replaceAll: (records, images, annotations = new Map()) => new Promise((res, rej) => {
      let t;
      try {
        t = db.transaction(ALL, 'readwrite');
      } catch (err) {
        rej(err);
        return;
      }
      let operationError = null;
      ALL.forEach(name => t.objectStore(name).clear());
      const metadata = t.objectStore('song_metadata');
      const imageStore = t.objectStore('song_images');
      const annotationStore = t.objectStore('song_annotations');
      for (const record of records) {
        const restored = { ...record };
        const originalId = String(restored.id);
        delete restored.id;
        const request = metadata.add(normalizeMeta(restored));
        request.onsuccess = () => {
          const blob = images.get(originalId);
          const noteData = annotations.get(originalId);
          try {
            if (blob) {
              const imageRequest = imageStore.put(blob, request.result);
              imageRequest.onerror = () => { operationError = operationError || imageRequest.error; };
            }
            if (noteData) {
              const noteRequest = annotationStore.put(noteData, request.result);
              noteRequest.onerror = () => { operationError = operationError || noteRequest.error; };
            }
          } catch (err) {
            operationError = operationError || err;
            try { t.abort(); } catch (abortError) { operationError = operationError || abortError; }
          }
        };
        request.onerror = () => { operationError = operationError || request.error; };
      }
      t.oncomplete = res;
      t.onerror = e => { operationError = operationError || t.error || e.target.error; };
      t.onabort = () => rej(operationError || t.error || new Error('Backup restore transaction aborted'));
    })
  };
})();

/* ---------- State & settings ---------- */
const defaultKeys = CK_CONFIG.DEFAULT_KEYS;
const savedSettings = JSON.parse(localStorage.getItem(CK_CONFIG.STORAGE_KEY) || '{}');
const settings = Object.assign({
  keys: { ...defaultKeys },
  theme: 'original',
  wm: false,
  midiOutId: '',
  midiCh: CK_CONFIG.MIDI.DEFAULT_CHANNEL,
  midiAutoSend: true,
  showFreehandNotes: true,
  language: 'en',
  activeCategory: ''
}, savedSettings);
settings.keys = Object.assign({ ...defaultKeys }, savedSettings.keys || {});
settings.language = settings.language === 'th' ? 'th' : 'en';
const saveSettings = () => localStorage.setItem(CK_CONFIG.STORAGE_KEY, JSON.stringify(settings));
I18n.setLanguage(settings.language);
function updateLanguageUI() {
  $('#languageCurrent').textContent = settings.language === 'th' ? 'ไทย' : 'English';
  document.querySelectorAll('#languageDlg [data-language]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.language === settings.language));
    button.classList.toggle('on', button.dataset.language === settings.language);
  });
}
updateLanguageUI();
let settingsMigrated = false;
if (settings.theme === 'clean') { settings.theme = 'original'; settingsMigrated = true; }
else if (settings.theme === 'amber') { settings.theme = 'night'; settingsMigrated = true; }
if (!CK_CONFIG.THEMES[settings.theme]) { settings.theme = 'original'; settingsMigrated = true; }
if (settingsMigrated) saveSettings();
let songs = [], view = [], current = -1, curBmp = null, scrollTimer = null, wakeLock = null;
let stageFitScale = 1, stageZoom = 1, autoScrollResumeTimer = null, autoScrollGesturePaused = false;

function stageQuickMenuBounds() {
  const trigger = $('#stageQuickTrigger');
  const style = getComputedStyle(trigger);
  const safe = edge => parseFloat(style.getPropertyValue(`--quick-safe-${edge}`)) || 0;
  const width = trigger.offsetWidth || 48, height = trigger.offsetHeight || 48;
  const minX = safe('left') + 8, minY = safe('top') + 8;
  return {
    minX, minY,
    maxX: Math.max(minX, innerWidth - safe('right') - width - 8),
    maxY: Math.max(minY, innerHeight - safe('bottom') - height - 8),
    safe
  };
}
function positionStageQuickPanel() {
  const panel = $('#stageQuickPanel');
  if (panel.hidden) return;
  const triggerRect = $('#stageQuickTrigger').getBoundingClientRect();
  const panelRect = panel.getBoundingClientRect();
  const bounds = stageQuickMenuBounds();
  const minX = bounds.safe('left') + 8, minY = bounds.safe('top') + 8;
  const maxX = Math.max(minX, innerWidth - bounds.safe('right') - panelRect.width - 8);
  const maxY = Math.max(minY, innerHeight - bounds.safe('bottom') - panelRect.height - 8);
  const left = Math.min(maxX, Math.max(minX, triggerRect.right - panelRect.width));
  const below = triggerRect.bottom + 8;
  const top = Math.min(maxY, Math.max(minY, below + panelRect.height <= innerHeight - bounds.safe('bottom') - 8
    ? below : triggerRect.top - panelRect.height - 8));
  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;
}
function setStageQuickMenuPosition(left, top) {
  const trigger = $('#stageQuickTrigger'), bounds = stageQuickMenuBounds();
  trigger.style.left = `${Math.max(bounds.minX, Math.min(bounds.maxX, left))}px`;
  trigger.style.top = `${Math.max(bounds.minY, Math.min(bounds.maxY, top))}px`;
  positionStageQuickPanel();
}
function positionStageQuickMenu() {
  const stage = $('#stage'), trigger = $('#stageQuickTrigger');
  if (!stage || stage.hidden || !trigger) return;
  const bounds = stageQuickMenuBounds(), saved = settings.stageQuickMenuPosition;
  const hasSaved = saved && Number.isFinite(saved.x) && Number.isFinite(saved.y);
  const left = hasSaved ? bounds.minX + Math.max(0, Math.min(1, saved.x)) * (bounds.maxX - bounds.minX) : bounds.maxX;
  const top = hasSaved ? bounds.minY + Math.max(0, Math.min(1, saved.y)) * (bounds.maxY - bounds.minY)
    : bounds.minY + (bounds.maxY - bounds.minY) * 0.45;
  setStageQuickMenuPosition(left, top);
}
function saveStageQuickMenuPosition() {
  const rect = $('#stageQuickTrigger').getBoundingClientRect(), bounds = stageQuickMenuBounds();
  settings.stageQuickMenuPosition = {
    x: bounds.maxX === bounds.minX ? 0.5 : (rect.left - bounds.minX) / (bounds.maxX - bounds.minX),
    y: bounds.maxY === bounds.minY ? 0.5 : (rect.top - bounds.minY) / (bounds.maxY - bounds.minY)
  };
  saveSettings();
}
function setStageQuickMenuOpen(open) {
  const panel = $('#stageQuickPanel'), trigger = $('#stageQuickTrigger');
  const isOpen = open && !$('#stage').hidden;
  panel.hidden = !isOpen;
  trigger.setAttribute('aria-expanded', String(isOpen));
  trigger.setAttribute('aria-label', I18n.t(isOpen ? 'ย่อเมนูการแสดงผล' : 'เปิดเมนูการแสดงผล'));
  trigger.title = I18n.t(isOpen ? 'แตะเพื่อย่อ · ลากเพื่อย้าย' : 'แตะเพื่อเปิดเมนูด่วน · ลากเพื่อย้าย');
  if (isOpen) positionStageQuickPanel();
}

function updateDeviceProfile() {
  const coarsePointer = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  const shortSide = Math.min(innerWidth, innerHeight);
  document.documentElement.dataset.device = !coarsePointer ? 'desktop' : shortSide < 600 ? 'phone' : 'tablet';
  document.documentElement.dataset.orientation = innerWidth >= innerHeight ? 'landscape' : 'portrait';
  if ($('#stage') && !$('#stage').hidden && cur) {
    if (cur.type === 'text') $('#stageContent').style.width = `${$('#stageScroll').clientWidth}px`;
    else fitStageImage();
    positionStageQuickMenu();
  }
}
updateDeviceProfile();
addEventListener('resize', updateDeviceProfile, { passive: true });
screen.orientation?.addEventListener?.('change', updateDeviceProfile);

/* ---------- Library ---------- */
const normText = s => (s || '').trim().replace(/\s+/g, ' ');
const formatArtist = s => s.artist ? (s.feat ? `${s.artist} feat. ${s.feat}` : s.artist) : (s.feat ? `feat. ${s.feat}` : '');

function songCategories() {
  const counts = new Map();
  let uncategorized = 0;
  for (const s of songs) {
    const c = normText(s.category);
    if (c) counts.set(c, (counts.get(c) || 0) + 1);
    else uncategorized++;
  }
  const items = [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], 'th'));
  return { items, uncategorized };
}
function setActiveCategory(cat) {
  settings.activeCategory = cat || '';
  saveSettings();
  view = filtered();
  render();
  if ($('#dpad')?.open) renderDpadSuggestions();
}
function renderCategoryFilters() {
  const { items, uncategorized } = songCategories();
  const active = settings.activeCategory || '';
  if (active && active !== '__none__' && !items.some(([name]) => name === active)) {
    settings.activeCategory = '';
    saveSettings();
  }
  const current = settings.activeCategory || '';

  const menuBox = $('#libCategories');
  if (menuBox) {
    menuBox.textContent = '';
    const entries = [['', I18n.t('ทั้งหมด'), songs.length], ...items.map(([name, n]) => [name, name, n])];
    if (items.length && uncategorized) entries.push(['__none__', I18n.t('ไม่มีหมวดหมู่'), uncategorized]);
    for (const [val, label, count] of entries) {
      const b = document.createElement('button');
      b.type = 'button';
      b.classList.toggle('on', current === val);
      const sp = document.createElement('span');
      sp.textContent = current === val ? `✓ ${label}` : label;
      const sm = document.createElement('small');
      sm.textContent = count;
      b.append(sp, sm);
      b.onclick = () => setActiveCategory(val);
      menuBox.append(b);
    }
  }

  const bar = $('#categoryBar');
  if (bar) {
    bar.textContent = '';
    bar.hidden = !items.length && !current;
    if (!bar.hidden) {
      const entries = [['', `${I18n.t('ทั้งหมด')} (${songs.length})`], ...items.map(([name, n]) => [name, `${name} (${n})`])];
      if (items.length && uncategorized) entries.push(['__none__', `${I18n.t('ไม่มีหมวดหมู่')} (${uncategorized})`]);
      for (const [val, label] of entries) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.classList.toggle('on', current === val);
        b.onclick = () => setActiveCategory(val);
        bar.append(b);
      }
    }
  }
}

function filtered() {
  const q = $('#search').value.trim().toLowerCase().replace(/\*/g, '');
  const cat = settings.activeCategory || '';
  let list = songs;
  if (cat === '__none__') list = list.filter(s => !normText(s.category));
  else if (cat) list = list.filter(s => normText(s.category) === cat);
  if (q) list = list.filter(s => `${s.title} ${s.artist || ''} ${s.feat || ''} ${s.category || ''}`.toLowerCase().includes(q));
  return [...list].sort((a, b) => a.title.localeCompare(b.title, 'th'));
}
let selMode = false; const selected = new Set();
async function makeThumb(blob) {
  const bitmap = await createImageBitmap(blob);
  try {
    const width = CK_CONFIG.UI.THUMB_WIDTH;
    const height = Math.min(bitmap.height, bitmap.width * CK_CONFIG.UI.THUMB_ASPECT_MAX);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = Math.round(width * height / bitmap.width);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, bitmap.width, height, 0, 0, canvas.width, canvas.height);
    const thumbnail = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', CK_CONFIG.UI.THUMB_QUALITY));
    if (!thumbnail) throw new Error('Thumbnail encoding returned no image');
    return thumbnail;
  } finally {
    bitmap.close();
  }
}
async function getThumb(id) {
  const cached = thumbBlobCache.get(id);
  if (cached) {
    thumbBlobCache.delete(id);
    thumbBlobCache.set(id, cached);
    return cached;
  }
  const pending = thumbPromiseCache.get(id);
  if (pending) return pending;

  const promise = (async () => {
    const stored = await DB.thumb(id);
    if (stored) {
      cacheThumbBlob(id, stored);
      return stored;
    }
    const meta = await DB.meta(id);
    if (!meta) throw new Error(`Song metadata not found for thumbnail: ${id}`);
    let thumbnail;
    if (meta.type === 'text') {
      thumbnail = await DocTools.makeTextThumb(meta);
    } else {
      const image = await DB.image(id);
      if (!image) throw new Error(`Song image not found for thumbnail: ${id}`);
      thumbnail = await makeThumb(image);
    }
    if (!thumbnail) throw new Error(`Thumbnail could not be generated for song: ${id}`);
    await DB.putThumb(id, thumbnail);
    cacheThumbBlob(id, thumbnail);
    return thumbnail;
  })();
  thumbPromiseCache.set(id, promise);
  promise.catch(() => {}).finally(() => thumbPromiseCache.delete(id));
  return promise;
}
const thumbBlobCache = new Map();
const thumbPromiseCache = new Map();
function cacheThumbBlob(id, blob) {
  thumbBlobCache.delete(id);
  thumbBlobCache.set(id, blob);
  while (thumbBlobCache.size > CK_CONFIG.UI.THUMB_CACHE_LIMIT) {
    thumbBlobCache.delete(thumbBlobCache.keys().next().value);
  }
}
const thumbQueue = new Set();
const thumbStates = new WeakMap();
const thumbObservers = new WeakMap();
let activeThumbLoads = 0;
function thumbDistance(img, root) {
  const rect = img.getBoundingClientRect();
  const bounds = root
    ? root.getBoundingClientRect()
    : { top: 0, right: window.innerWidth, bottom: window.innerHeight, left: 0 };
  const dx = rect.right < bounds.left ? bounds.left - rect.right : rect.left > bounds.right ? rect.left - bounds.right : 0;
  const dy = rect.bottom < bounds.top ? bounds.top - rect.bottom : rect.top > bounds.bottom ? rect.top - bounds.bottom : 0;
  const visible = dx === 0 && dy === 0 ? 0 : 1;
  return [visible, Math.hypot(dx, dy)];
}
async function displayThumb(img) {
  const thumbnail = await getThumb(Number(img.dataset.id));
  if (!img.isConnected) return;
  const url = URL.createObjectURL(thumbnail);
  try {
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('Browser could not display the thumbnail'));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
    img.onload = null;
    img.onerror = null;
  }
}
function pumpThumbQueue() {
  while (activeThumbLoads < CK_CONFIG.UI.THUMB_LOAD_CONCURRENCY && thumbQueue.size) {
    const candidates = [...thumbQueue].filter(img => img.isConnected && thumbStates.get(img) === 'queued');
    thumbQueue.clear();
    if (!candidates.length) break;
    candidates.sort((a, b) => {
      const aDistance = thumbDistance(a, thumbObservers.get(a)?.root);
      const bDistance = thumbDistance(b, thumbObservers.get(b)?.root);
      return aDistance[0] - bDistance[0] || aDistance[1] - bDistance[1];
    });
    const img = candidates.shift();
    for (const candidate of candidates) thumbQueue.add(candidate);
    thumbStates.set(img, 'loading');
    thumbObservers.get(img)?.unobserve(img);
    activeThumbLoads++;
    displayThumb(img).then(() => {
      thumbStates.set(img, 'loaded');
    }).catch(err => {
      thumbStates.set(img, 'failed');
      if (img.isConnected) console.error('[Thumbnail] Failed to load song thumbnail', { id: img.dataset.id }, err);
    }).finally(() => {
      activeThumbLoads--;
      pumpThumbQueue();
    });
  }
}
function queueThumbEntries(entries, observer) {
  for (const entry of entries) {
    const img = entry.target;
    thumbObservers.set(img, observer);
    if (!entry.isIntersecting) {
      if (thumbStates.get(img) === 'queued') {
        thumbQueue.delete(img);
        thumbStates.set(img, 'idle');
      }
      continue;
    }
    if (!thumbStates.has(img) || thumbStates.get(img) === 'idle') {
      thumbStates.set(img, 'queued');
      thumbQueue.add(img);
    }
  }
  pumpThumbQueue();
}
const io = new IntersectionObserver(entries => queueThumbEntries(entries, io), {
  rootMargin: CK_CONFIG.UI.IO_ROOT_MARGIN
});
const observeThumb = (img, observer) => {
  const cached = thumbBlobCache.get(Number(img.dataset.id));
  if (cached) {
    thumbStates.set(img, 'loaded');
    const url = URL.createObjectURL(cached);
    img.onload = () => { URL.revokeObjectURL(url); img.onload = img.onerror = null; };
    img.onerror = () => { URL.revokeObjectURL(url); img.onload = img.onerror = null; };
    img.src = url;
    return;
  }
  thumbStates.set(img, 'idle');
  thumbObservers.set(img, observer);
  observer.observe(img);
};
function releaseThumbObserver(observer) {
  observer.disconnect();
  for (const img of thumbQueue) {
    if (thumbObservers.get(img) === observer) {
      thumbQueue.delete(img);
      thumbStates.set(img, 'idle');
    }
  }
}

async function refresh() {
  songs = await DB.allMeta();
  view = filtered();
  render();
  if ($('#dpad')?.open) renderDpadSuggestions();
}
async function normalizeStoredTypes() {
  let changed = 0;
  for (const m of await DB.allMeta()) {
    const original = JSON.stringify({
      type: m.type,
      hasContent: Object.prototype.hasOwnProperty.call(m, 'content'),
      hasOverlays: Object.prototype.hasOwnProperty.call(m, 'overlays')
    });
    if (m.type === 'text') delete m.overlays;
    else delete m.content;
    const normalized = JSON.stringify({
      type: m.type,
      hasContent: Object.prototype.hasOwnProperty.call(m, 'content'),
      hasOverlays: Object.prototype.hasOwnProperty.call(m, 'overlays')
    });
    if (original !== normalized) { await DB.putMeta(m); changed++; }
  }
  return changed;
}
function updateSelBar() {
  const allVisibleSelected = view.length > 0 && view.every(song => selected.has(song.id));
  const selectAll = $('#selAll');
  selectAll.textContent = I18n.t(allVisibleSelected ? 'ยกเลิกเลือก' : 'เลือกทั้งหมด');
  selectAll.disabled = view.length === 0;
  $('#selEdit').disabled = selected.size === 0;
  $('#selDel').disabled = selected.size === 0;
}
function render() {
  if (selMode) updateSelBar();
  renderCategoryFilters();
  const grid = settings.view === 'grid';
  const catLabel = settings.activeCategory === '__none__'
    ? I18n.t('ไม่มีหมวดหมู่')
    : settings.activeCategory;
  $('#count').textContent = catLabel
    ? `${I18n.t('{shown} / {total} เพลง', { shown: view.length, total: songs.length })} · ${catLabel}`
    : I18n.t('{shown} / {total} เพลง', { shown: view.length, total: songs.length });
  $('#btnView').textContent = grid ? '☰' : '▦'; $('#btnView').title = I18n.t(grid ? 'มุมมองรายการ' : 'มุมมองไอคอน');
  const ul = $('#songList');
  releaseThumbObserver(io);
  ul.textContent = '';
  ul.classList.toggle('grid', grid);
  if (!view.length) {
    const li = document.createElement('li'); li.className = 'empty';
    li.textContent = I18n.t(songs.length ? 'ไม่พบเพลงที่ค้นหา' : 'ยังไม่มีเพลง — กดปุ่ม ＋ ด้านบนเพื่อนำเข้า'); ul.append(li); return;
  }
  for (const s of view) {
    const li = document.createElement('li'); li.tabIndex = 0; li.classList.toggle('sel', selected.has(s.id));
    if (s.type === 'text') li.classList.add('is-text');
    else if (s.type === 'pdf') li.classList.add('is-pdf');

    if (grid) {
      const th = document.createElement('div'); th.className = 'th'; const img = document.createElement('img');
      img.dataset.id = s.id; img.alt = ''; th.append(img); li.append(th); observeThumb(img, io);
    }
    const meta = document.createElement('div'); meta.className = 'meta';
    const t = document.createElement('b'); t.textContent = s.title;
    const subParts = [formatArtist(s), normText(s.category)].filter(Boolean);
    const a = document.createElement('small'); a.textContent = subParts.join(' · ');
    meta.append(t, a); li.append(meta);
    if (!selMode) {
      const add = document.createElement('button'); add.textContent = '+'; add.title = I18n.t('เพิ่มเข้า Setlist'); add.className = 'add';
      add.onclick = e => { e.stopPropagation(); if (typeof addToSetlist === 'function') addToSetlist(s.sig); };
      li.append(add);
    }
    li.onclick = () => {
      if (lpFired) { lpFired = false; return; }
      if (!selMode) return openStage(view.indexOf(s));
      selected.has(s.id) ? selected.delete(s.id) : selected.add(s.id);
      li.classList.toggle('sel', selected.has(s.id)); updateSelBar();
    };
    li.onkeydown = e => { if (e.key === 'Enter') li.click(); };
    ul.append(li);
  }
}
const setSel = on => { selMode = on; selected.clear(); $('#selBar').hidden = !on; updateSelBar(); render(); };
$('#btnSelect').onclick = () => setSel(true);
$('#selDone').onclick = () => setSel(false);
$('#selAll').onclick = () => {
  const allVisibleSelected = view.length > 0 && view.every(song => selected.has(song.id));
  view.forEach(song => allVisibleSelected ? selected.delete(song.id) : selected.add(song.id));
  updateSelBar();
  render();
};
$('#selDel').onclick = async () => {
  if (!selected.size) return toast('ยังไม่ได้เลือกเพลง');
  if (!await appConfirm(I18n.t('ลบ {count} เพลง?', { count: selected.size }))) return;
  await DB.deleteSongs([...selected]); toast(I18n.t('ลบแล้ว {count} เพลง', { count: selected.size })); selected.clear(); await refresh(); updateSelBar();
};

/* ---------- Long-press เลือกเพลง ---------- */
let lpTimer = null, lpFired = false;
$('#songList').addEventListener('touchstart', e => {
  const li = e.target.closest('#songList > li');
  if (!li || li.classList.contains('empty')) return;
  lpFired = false;
  lpTimer = setTimeout(() => {
    lpFired = true;
    const idx = [...$('#songList').children].indexOf(li);
    if (idx < 0 || idx >= view.length) return;
    const s = view[idx];
    if (!selMode) { selMode = true; selected.clear(); $('#selBar').hidden = false; }
    selected.add(s.id); updateSelBar(); render();
    if (navigator.vibrate) navigator.vibrate(50);
  }, CK_CONFIG.UI.LONG_PRESS_MS);
}, { passive: true });
$('#songList').addEventListener('touchmove', () => { clearTimeout(lpTimer); }, { passive: true });
$('#songList').addEventListener('touchend', e => { clearTimeout(lpTimer); if (lpFired) e.preventDefault(); }, { passive: false });
$('#songList').addEventListener('touchcancel', () => { clearTimeout(lpTimer); }, { passive: true });

$('#btnView').onclick = () => { settings.view = settings.view === 'grid' ? 'list' : 'grid'; saveSettings(); render(); };
$('#btnImport').onclick = () => $('#importDlg').showModal();
$('#importClose').onclick = () => $('#importDlg').close();
$('#importDlg').addEventListener('click', e => { if (e.target === $('#importDlg')) $('#importDlg').close(); });
const menu = (on) => { $('#libMenu').classList.toggle('open', on); $('#scrim').classList.toggle('open', on); };
$('#btnMenu').onclick = () => menu(true);
$('#scrim').onclick = () => menu(false);
$('#libMenu').addEventListener('click', e => { if (e.target.closest('button')) menu(false); });
/* ปิด import dialog เมื่อเปิด dialog อื่น (ยกเว้น staging) */
['#btnSettings','#btnSetlist','#btnDpad','#btnLanguage','#stQueue'].forEach(s => $(s)?.addEventListener('click', () => { if ($('#importDlg').open) $('#importDlg').close(); }));
$('#btnLanguage').onclick = () => { updateLanguageUI(); $('#languageDlg').showModal(); };
$('#languageClose').onclick = () => $('#languageDlg').close();
document.querySelectorAll('#languageDlg [data-language]').forEach(button => {
  button.onclick = () => {
    settings.language = button.dataset.language;
    saveSettings();
    I18n.setLanguage(settings.language);
    updateLanguageUI();
    render();
    updateSelBar();
  };
});
$('#btnWipeDb').onclick = async () => {
  if (!await appConfirm('ลบเพลง รูปภาพ และ Setlist ทั้งหมดในเครื่องนี้? กู้คืนไม่ได้')) return;
  await DB.clearAll(); settings.setlists = []; settings.activeSL = null; saveSettings();
  $('#settings').close(); toast('ลบฐานข้อมูลแล้ว'); refresh();
};
const updateSearchClear = () => {
  const btn = $('#searchClear');
  if (btn) btn.hidden = !$('#search').value;
};
updateSearchClear();
$('#search').addEventListener('input', () => {
  updateSearchClear();
  refresh();
  updateDpadFromSearch();
});
$('#searchClear')?.addEventListener('click', () => {
  $('#search').value = '';
  updateSearchClear();
  refresh();
  updateDpadFromSearch();
  $('#search').focus();
});

/* ---------- Smart import with staging preview (Images, PDF & Text/ChordPro) ---------- */
const cleanName = n => n.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
function extractFeat(text) {
  const value = (text || '').trim();
  const wrapped = value.match(/^(.*?)\s*[\(\[]\s*(?:feat\.?|ft\.?)\s+([^\)\]]+?)\s*[\)\]]\s*$/i);
  if (wrapped) return { main: wrapped[1].trim(), feat: wrapped[2].trim() };
  const plain = value.match(/^(.*?)\s+(?:feat\.?|ft\.?)\s+(.+)$/i);
  if (plain) return { main: plain[1].trim(), feat: plain[2].trim() };
  return { main: value, feat: '' };
}
function parseFile(f) {
  const parts = (f.webkitRelativePath || '').split('/');
  let title = cleanName(f.name), artist = parts.length > 2 ? parts[parts.length - 2].trim() : '';
  const m = title.match(/^(.+?)\s+-\s+(.+)$/);           // "Title - Artist"
  if (m) {
    title = m[1].trim();
    if (!artist) artist = m[2].trim();
  }
  const artistParsed = extractFeat(artist);
  const titleParsed = extractFeat(title);
  title = titleParsed.main || title;
  artist = artistParsed.main;
  const feat = artistParsed.feat || titleParsed.feat;
  const meta = { title, artist, sig: `${f.name}|${f.size}` };
  if (feat) meta.feat = feat;

  const ext = (f.name.split('.').pop() || '').toLowerCase();
  if (ext === 'pdf' || f.type === 'application/pdf') meta.type = 'pdf';
  else if (['txt', 'cho', 'chordpro', 'pro'].includes(ext) || f.type === 'text/plain') meta.type = 'text';

  return meta;
}
async function collectDropped(items) {
  const out = [];
  const walk = async (entry) => {
    if (entry.isFile) { const f = await new Promise(r => entry.file(r)); Object.defineProperty(f, 'webkitRelativePath', { value: entry.fullPath.slice(1) }); out.push(f); }
    else if (entry.isDirectory) {
      const rd = entry.createReader(); let batch;
      do { batch = await new Promise(r => rd.readEntries(r)); for (const e of batch) await walk(e); } while (batch.length);
    }
  };
  for (const it of items) { const e = it.webkitGetAsEntry && it.webkitGetAsEntry(); if (e) await walk(e); }
  return out;
}
async function collectDirectory(handle) {
  const out = [];
  const walk = async (directory, path = []) => {
    for await (const [name, entry] of directory.entries()) {
      if (entry.kind === 'file') {
        const file = await entry.getFile();
        Object.defineProperty(file, 'webkitRelativePath', {
          value: [handle.name, ...path, name].join('/')
        });
        out.push(file);
      } else if (entry.kind === 'directory') {
        await walk(entry, [...path, name]);
      }
    }
  };
  await walk(handle);
  return out;
}
async function stage(files) {
  if ($('#importDlg').open) $('#importDlg').close();
  const isSupported = f => {
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    return /^image\//.test(f.type) || /\.(png|jpe?g)$/i.test(f.name) ||
      ext === 'pdf' || f.type === 'application/pdf' ||
      ['txt', 'cho', 'chordpro', 'pro'].includes(ext) || f.type === 'text/plain';
  };
  files = [...files].filter(isSupported);
  if (!files.length) return toast('ไม่พบไฟล์ที่รองรับ (PNG, JPG, PDF, TXT, CHO)');
  const known = new Set(songs.map(s => s.sig)), seen = new Set(), rows = [];
  $('#stagingInfo').textContent = I18n.t('กำลังตรวจสอบ...'); $('#staging').showModal();

  for (const f of files) {
    const meta = parseFile(f);
    const dup = known.has(meta.sig) || seen.has(meta.sig); seen.add(meta.sig);
    let ok = false, pdfInfo = null, textContent = null, previewUrl = null;

    if (meta.type === 'text') {
      try {
        textContent = await f.text();
        const parsed = DocTools.parseDirectives(textContent);
        if (parsed.title) meta.title = parsed.title;
        if (parsed.artist) meta.artist = parsed.artist;
        if (parsed.bpm) meta.midi = { ...(meta.midi || {}), bpm: parsed.bpm };
        meta.content = textContent;
        ok = !dup && textContent.trim().length > 0;
      } catch { ok = false; }
    } else if (meta.type === 'pdf') {
      try {
        pdfInfo = await DocTools.inspectPdf(f);
        previewUrl = pdfInfo.previewUrl;
        ok = !dup && pdfInfo.numPages > 0;
      } catch (err) {
        ok = false;
        meta.pdfErr = I18n.t(err.message || 'ไม่สามารถอ่าน PDF');
      }
    } else {
      try { ok = !dup && await CanvasEngine.looksLikeChordCard(f); } catch {}
    }
    rows.push({ f, meta, dup, ok, pdfInfo, textContent, previewUrl });
  }

  const ul = $('#stagingList'); ul.textContent = '';
  rows.forEach(r => {
    const li = document.createElement('li'); const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = r.ok; r.cb = cb;
    let img;
    if (r.previewUrl) {
      img = document.createElement('img'); img.src = r.previewUrl;
    } else if (r.meta.type === 'text') {
      img = document.createElement('div'); img.className = 'st-txt-icon'; img.textContent = 'TXT';
    } else {
      img = document.createElement('img'); img.src = URL.createObjectURL(r.f); img.onload = () => URL.revokeObjectURL(img.src);
    }
    const label = `${r.meta.title}${r.meta.artist ? ' — ' + r.meta.artist : ''}`;
    let badge = '';
    if (r.meta.type === 'pdf') badge = r.pdfInfo
      ? ` [PDF ${r.pdfInfo.numPages} ${I18n.t('หน้า')}]`
      : ` [${r.meta.pdfErr || I18n.t('PDF ชำรุด')}]`;
    else if (r.meta.type === 'text') badge = ' [Text/ChordPro]';

    const tx = document.createElement('span'); tx.textContent = `${label}${badge}${r.dup ? ` (${I18n.t('ซ้ำ')})` : ''}`;
    const status = document.createElement('small'); status.className = 'import-status';
    const details = document.createElement('div'); details.className = 'import-details';
    details.append(tx, status);
    r.status = status;
    r.saved = false;
    li.append(cb, img, details); ul.append(li);
  });

  const selectableRows = () => rows.filter(r => !r.saved);
  function updateStagingToggle() {
    const selectable = selectableRows();
    const selectedCount = rows.filter(r => r.cb.checked).length;
    const toggle = $('#stagingToggleAll');
    const all = selectable.length > 0 && selectable.every(r => r.cb.checked);
    toggle.checked = all;
    toggle.indeterminate = selectedCount > 0 && !all;
    toggle.disabled = selectable.length === 0;
    $('#stagingInfo').textContent = I18n.t('{count} ไฟล์ · เลือกแล้ว {selected} รายการ', {
      count: rows.length, selected: selectedCount
    });
  }
  ul.querySelectorAll('input[type=checkbox]').forEach(cb => cb.addEventListener('change', updateStagingToggle));
  updateStagingToggle();
  $('#stagingToggleAll').onchange = e => {
    const selectable = selectableRows();
    selectable.forEach(r => r.cb.checked = e.target.checked);
    updateStagingToggle();
  };

  $('#stagingOk').onclick = async () => {
    const pick = selectableRows().filter(r => r.cb.checked);
    if (!pick.length) return toast('เลือกไฟล์ที่ต้องการบันทึกก่อน');

    const saveBtn = $('#stagingOk'), cancelBtn = $('#stagingCancel'), toggleBtn = $('#stagingToggleAll');
    const originalLabel = saveBtn.textContent;
    saveBtn.disabled = true;
    cancelBtn.disabled = true;
    toggleBtn.disabled = true;
    rows.forEach(r => { r.cb.disabled = true; });
    let storage = null;
    try {
      if (navigator.storage && typeof navigator.storage.estimate === 'function') {
        storage = await navigator.storage.estimate();
      }
    } catch (err) {
      console.warn('[Import] Could not read storage estimate', err);
    }
    const formatBytes = n => `${(n / (1024 * 1024)).toFixed(1)} MB`;
    const storageText = storage && Number.isFinite(storage.usage) && Number.isFinite(storage.quota)
      ? I18n.t(' · ใช้พื้นที่ {used} / {quota}', { used: formatBytes(storage.usage), quota: formatBytes(storage.quota) })
      : '';
    console.info('[Import] Starting IndexedDB save', {
      origin: location.origin,
      userAgent: navigator.userAgent,
      files: pick.map(r => ({ name: r.f.name, type: r.f.type, size: r.f.size, songType: r.meta.type || 'image' })),
      storage
    });

    let savedCount = 0, thumbnailFailures = 0;
    const failures = [];
    try {
      for (let i = 0; i < pick.length; i++) {
        const r = pick[i];
        const fileInfo = { name: r.f.name, type: r.f.type, size: r.f.size, songType: r.meta.type || 'image' };
        $('#stagingInfo').textContent = I18n.t('กำลังบันทึก {current}/{total}: {name}{storage}', {
          current: i + 1, total: pick.length, name: r.f.name, storage: storageText
        });
        r.status.textContent = I18n.t('กำลังบันทึก...');
        try {
          let blob = r.f;
          if (r.meta.type === 'pdf') {
            r.status.textContent = I18n.t('กำลังแปลง PDF...');
            blob = await DocTools.renderPdfToBlob(r.f);
          } else if (r.meta.type === 'text') {
            blob = null;
          }
          let thumbnail = null;
          try {
            thumbnail = r.meta.type === 'text'
              ? await DocTools.makeTextThumb(r.meta)
              : await makeThumb(blob);
            if (!thumbnail) throw new Error('Thumbnail encoding returned no image');
          } catch (err) {
            thumbnailFailures++;
            console.warn('[Import] Song saved without a thumbnail; it will be generated when needed', fileInfo, err);
          }
          await DB.addSong({ ...r.meta }, blob, thumbnail);
          r.saved = true;
          r.cb.checked = false;
          savedCount++;
          r.status.textContent = I18n.t('บันทึกแล้ว');
          console.info('[Import] IndexedDB save complete', fileInfo);
        } catch (err) {
          const errorName = err && err.name ? err.name : 'Error';
          const errorMessage = err && err.message ? err.message : String(err);
          const detail = `${errorName}: ${errorMessage}`.slice(0, 220);
          failures.push({ name: r.f.name, detail });
          r.status.textContent = I18n.t('ล้มเหลว — {detail}', { detail });
          console.error('[Import] Failed to save file', { ...fileInfo, errorName, errorMessage }, err);
        }
        r.cb.disabled = r.saved;
      }

      try {
        await refresh();
      } catch (err) {
        const errorName = err && err.name ? err.name : 'Error';
        const errorMessage = err && err.message ? err.message : String(err);
        failures.push({ name: 'โหลดคลังเพลง', detail: `${errorName}: ${errorMessage}` });
        console.error('[Import] Songs saved but library refresh failed', err);
      }
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = originalLabel;
      cancelBtn.disabled = false;
      rows.forEach(r => { r.cb.disabled = r.saved; });
      updateStagingToggle();
    }

    if (failures.length) {
      const failedNames = failures.map(f => `${f.name}: ${f.detail}`).join(' | ');
      $('#stagingInfo').textContent = I18n.t('บันทึกสำเร็จ {saved}/{total} · ล้มเหลว {failed}{storage} — ดูรายละเอียดที่รายการด้านล่าง', {
        saved: savedCount, total: pick.length, failed: failures.length, storage: storageText
      });
      toast(I18n.t('บันทึกสำเร็จ {count} เพลง · ล้มเหลว {failed} รายการ', { count: savedCount, failed: failures.length }));
      console.error('[Import] Batch finished with failures', { savedCount, failures, storage });
      console.info('[Import] Failure details', failedNames);
    } else {
      $('#staging').close();
      toast(thumbnailFailures
        ? I18n.t('บันทึกแล้ว {count} เพลง · สร้างภาพย่อไม่สำเร็จ {failed} รายการ — จะลองอีกครั้งเมื่อแสดง', {
          count: savedCount, failed: thumbnailFailures
        })
        : I18n.t('บันทึกแล้ว {count} เพลง', { count: savedCount }));
    }
  };
}
$('#stagingCancel').onclick = () => $('#staging').close();
$('#inFolder').onchange = e => { stage(e.target.files); e.target.value = ''; };
$('#inFiles').onchange = e => { stage(e.target.files); e.target.value = ''; };
$('#chooseFolder').onclick = async () => {
  if (typeof window.showDirectoryPicker !== 'function') {
    $('#inFolder').click();
    return;
  }
  try {
    const directory = await window.showDirectoryPicker({ mode: 'read' });
    await stage(await collectDirectory(directory));
  } catch (err) {
    if (err.name === 'AbortError') return;
    console.error('[Import] Could not read selected folder', err);
    toast(I18n.t('ไม่สามารถเปิดโฟลเดอร์ได้'));
  }
};
const dz = $('#dropzone');
['dragover', 'dragenter'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => document.addEventListener(ev, () => dz.classList.remove('over')));
document.addEventListener('drop', async e => { e.preventDefault(); stage(await collectDropped(e.dataTransfer.items)); });

/* ---------- Stage view (shared by library, setlist and queue) ---------- */
let nav = { list: [], i: -1, inserts: [] }, cur = null, fromInsert = false, stripTimer = null, showSongToken = 0;
const stageInputLocked = () => $('#stage').classList.contains('editing') || $('#stage').classList.contains('drawing');
const stripIO = new IntersectionObserver(entries => queueThumbEntries(entries, stripIO), {
  root: $('#stageStrip'),
  rootMargin: CK_CONFIG.UI.LIB_STRIP_MARGIN
});
let stripWindowStart = -1, stripWindowEnd = -1;
function stripMetrics() {
  const strip = $('#stageStrip'), style = getComputedStyle(strip);
  const width = parseFloat(style.getPropertyValue('--stage-strip-item-width')) || 52;
  const gap = parseFloat(style.columnGap) || 8;
  return { width, gap, step: width + gap };
}
function renderStripWindow(force = false) {
  const strip = $('#stageStrip');
  if (!strip) return;
  if (nav.list.length < 2) {
    strip.hidden = true;
    strip.textContent = '';
    stripWindowStart = stripWindowEnd = -1;
    return;
  }
  const { gap, step } = stripMetrics();
  const viewport = strip.clientWidth || window.innerWidth || 320;
  const scrollLeft = strip.scrollLeft;
  const buffer = 12;
  const start = Math.max(0, Math.floor(scrollLeft / step) - buffer);
  const end = Math.min(nav.list.length, Math.ceil((scrollLeft + viewport) / step) + buffer);
  if (!force && start === stripWindowStart && end === stripWindowEnd) return;

  const existing = new Map();
  strip.querySelectorAll('button[data-index]').forEach(b => existing.set(Number(b.dataset.index), b));
  const children = [];
  if (start) {
    const before = document.createElement('div');
    before.className = 'stage-strip-spacer';
    before.setAttribute('aria-hidden', 'true');
    before.style.width = `${start * step - gap}px`;
    children.push(before);
  }
  for (let idx = start; idx < end; idx++) {
    let button = existing.get(idx);
    if (button) {
      button.classList.toggle('on', !fromInsert && idx === nav.i);
    } else {
      const song = nav.list[idx];
      button = document.createElement('button');
      button.dataset.index = idx;
      button.classList.toggle('on', !fromInsert && idx === nav.i);
      const img = document.createElement('img');
      img.dataset.id = song.id;
      img.alt = '';
      const title = document.createElement('span');
      title.textContent = song.title;
      button.append(img, title);
      observeThumb(img, stripIO);
      button.onclick = event => {
        event.stopPropagation();
        if (stageInputLocked()) return;
        nav.i = idx;
        fromInsert = false;
        showSong(nav.list[idx]);
      };
    }
    children.push(button);
  }
  if (end < nav.list.length) {
    const after = document.createElement('div');
    after.className = 'stage-strip-spacer';
    after.setAttribute('aria-hidden', 'true');
    after.style.width = `${Math.max(0, (nav.list.length - end) * step - gap)}px`;
    children.push(after);
  }
  strip.replaceChildren(...children);
  if (force && Math.abs(strip.scrollLeft - scrollLeft) > 2) {
    stripSyncUntil = performance.now() + 150;
    strip.scrollLeft = scrollLeft;
  }
  stripWindowStart = start;
  stripWindowEnd = end;
}

function showStrip() {
  const st = $('#stage'), strip = $('#stageStrip');
  if (!st || st.hidden) return;
  const locked = stageInputLocked();
  if (locked && st.classList.contains('top-zen')) return;
  st.classList.remove('zen', 'top-zen');
  if (locked && strip) {
    strip.hidden = true;
    strip.classList.remove('show');
  } else if (strip && nav.list.length >= 2) {
    strip.hidden = false;
    requestAnimationFrame(() => strip.classList.add('show'));
  }
  clearTimeout(stripTimer);
  stripTimer = setTimeout(() => {
    st.classList.add(stageInputLocked() ? 'top-zen' : 'zen');
    if (strip) strip.classList.remove('show');
  }, CK_CONFIG.UI.STRIP_HIDE_MS);
}
function hideStrip() {
  clearTimeout(stripTimer);
  const st = $('#stage'), strip = $('#stageStrip');
  if (st) { st.classList.remove('top-zen'); st.classList.add('zen'); }
  if (strip) { strip.classList.remove('show'); strip.hidden = true; }
}
function hideStageTopBar() {
  clearTimeout(stripTimer);
  const st = $('#stage'), strip = $('#stageStrip');
  if (!st || st.hidden) return;
  st.classList.remove('zen');
  st.classList.add('top-zen');
  if (strip) { strip.classList.remove('show'); strip.hidden = true; }
}
function renderStrip() {
  const strip = $('#stageStrip');
  if (!strip) return;
  stripWindowStart = stripWindowEnd = -1;
  const { width, step } = stripMetrics();
  const viewport = strip.clientWidth || window.innerWidth || 320;
  strip.scrollLeft = Math.max(0, nav.i * step - (viewport - width) / 2);
  renderStripWindow(true);
}
function syncStripActive() {
  const strip = $('#stageStrip');
  if (!strip || nav.list.length < 2) return;
  const { width, step } = stripMetrics();
  const targetLeft = Math.max(0, nav.i * step - (strip.clientWidth - width) / 2);
  if (Math.abs(strip.scrollLeft - targetLeft) > 1) {
    stripSyncUntil = performance.now() + 150;
    strip.scrollLeft = targetLeft;
  }
  strip.querySelectorAll('button[data-index]').forEach(b => {
    b.classList.toggle('on', !fromInsert && Number(b.dataset.index) === nav.i);
  });
  renderStripWindow(false);
}
$('#stageStrip')?.addEventListener('touchstart', showStrip, { passive: true });
let stripSyncUntil = 0;
let stripScrollFrame = 0;
let stripScrollTimer = 0;
$('#stageStrip')?.addEventListener('scroll', () => {
  if (performance.now() < stripSyncUntil) return;
  if (stripScrollFrame) cancelAnimationFrame(stripScrollFrame);
  clearTimeout(stripScrollTimer);
  stripScrollFrame = requestAnimationFrame(() => {
    stripScrollFrame = 0;
    if (CK_CONFIG.UI.STRIP_SCROLL_DEBOUNCE_MS > 0) {
      stripScrollTimer = setTimeout(() => {
        renderStripWindow();
        showStrip();
      }, CK_CONFIG.UI.STRIP_SCROLL_DEBOUNCE_MS);
    } else {
      renderStripWindow();
      showStrip();
    }
  });
}, { passive: true });
['pointerdown', 'touchstart', 'input', 'change'].forEach(ev => {
  $('#stageBar')?.addEventListener(ev, showStrip, { passive: true });
  $('#stageModeBar')?.addEventListener(ev, showStrip, { passive: true });
});

function stageThemeBackground() {
  const rgb = (CanvasEngine.THEMES[settings.theme] || CanvasEngine.THEMES.original).bg;
  return `rgb(${rgb.join(',')})`;
}
function updateStageBackgrounds() {
  const background = stageThemeBackground();
  $('#stageContent').style.backgroundColor = background;
  $('#stagePreviewContent').style.backgroundColor = background;
}
function updateZoomControls(zoomed) {
  ['stBack', 'stPrev', 'stNext'].forEach(id => { $(`#${id}`).disabled = zoomed; });
}
function fitStageImage() {
  const sc = $('#stageScroll'), content = $('#stageContent'), cv = $('#stageCanvas');
  if (!curBmp || !cv.width || !cv.height || !sc.clientWidth || !sc.clientHeight) return;
  const widthScale = sc.clientWidth / cv.width;
  stageFitScale = cv.height * widthScale > sc.clientHeight ? sc.clientHeight / cv.height : widthScale;
  stageZoom = 1;
  const width = cv.width * stageFitScale, height = cv.height * stageFitScale;
  content.style.width = `${sc.clientWidth}px`;
  content.style.height = `${sc.clientHeight}px`;
  updateStageBackgrounds();
  cv.style.width = `${width}px`; cv.style.height = `${height}px`;
  $('#stageOverlayCanvas').style.width = `${width}px`;
  $('#stageOverlayCanvas').style.height = `${height}px`;
  sc.scrollLeft = 0; sc.scrollTop = 0;
  $('#stage').classList.remove('zoomed');
  $('#stFit').hidden = true;
  updateZoomControls(false);
}
function resetStageTextView() {
  const sc = $('#stageScroll'), content = $('#stageContent');
  stageFitScale = 1; stageZoom = 1;
  content.style.width = `${sc.clientWidth}px`;
  content.style.height = '';
  updateStageBackgrounds();
  $('#stage').classList.remove('zoomed');
  $('#stFit').hidden = true;
  updateZoomControls(false);
  sc.scrollLeft = 0; sc.scrollTop = 0;
}
function setStageZoom(nextZoom, focusX, focusY) {
  if (!curBmp || !Number.isFinite(nextZoom)) return;
  const sc = $('#stageScroll'), content = $('#stageContent'), cv = $('#stageCanvas');
  const oldScale = stageFitScale * stageZoom;
  const oldWidth = cv.width * oldScale, oldHeight = cv.height * oldScale;
  const oldOffsetX = Math.max(0, (sc.clientWidth - oldWidth) / 2);
  const oldOffsetY = Math.max(0, (sc.clientHeight - oldHeight) / 2);
  const imageX = (sc.scrollLeft + focusX - oldOffsetX) / oldScale;
  const imageY = (sc.scrollTop + focusY - oldOffsetY) / oldScale;
  stageZoom = Math.max(1, Math.min(4, nextZoom));
  const scale = stageFitScale * stageZoom;
  const width = cv.width * scale, height = cv.height * scale;
  content.style.width = `${Math.max(sc.clientWidth, width)}px`;
  content.style.height = `${Math.max(sc.clientHeight, height)}px`;
  updateStageBackgrounds();
  cv.style.width = `${width}px`; cv.style.height = `${height}px`;
  $('#stageOverlayCanvas').style.width = `${width}px`;
  $('#stageOverlayCanvas').style.height = `${height}px`;
  if (stageZoom === 1) {
    sc.scrollLeft = 0; sc.scrollTop = 0;
    $('#stage').classList.remove('zoomed');
    $('#stFit').hidden = true;
    updateZoomControls(false);
  } else {
    const offsetX = Math.max(0, (sc.clientWidth - width) / 2);
    const offsetY = Math.max(0, (sc.clientHeight - height) / 2);
    sc.scrollLeft = imageX * scale + offsetX - focusX;
    sc.scrollTop = imageY * scale + offsetY - focusY;
    $('#stage').classList.add('zoomed');
    $('#stFit').hidden = false;
    updateZoomControls(true);
  }
}
function fitPreviewImage() {
  const sc = $('#stageScroll'), content = $('#stagePreviewContent'), cv = $('#stagePreviewCanvas');
  if (!cv.width || !cv.height || !sc.clientWidth || !sc.clientHeight) return;
  const widthScale = sc.clientWidth / cv.width;
  const scale = cv.height * widthScale > sc.clientHeight ? sc.clientHeight / cv.height : widthScale;
  content.style.width = `${sc.clientWidth}px`;
  content.style.height = `${sc.clientHeight}px`;
  cv.style.width = `${cv.width * scale}px`;
  cv.style.height = `${cv.height * scale}px`;
  updateStageBackgrounds();
}

async function showSong(meta) {
  const token = ++showSongToken;
  if (typeof Metronome !== 'undefined') Metronome.stop();
  if (typeof Freehand !== 'undefined') Freehand.setMode(false);
  const exact = meta && meta.id != null ? (await DB.meta(meta.id)) || meta : meta;
  if (token !== showSongToken) return;
  cur = exact;
  const textSong = cur.type === 'text';
  $('#stEdit').disabled = false;
  $('#stEdit').title = I18n.t(textSong ? 'แก้ไขเนื้อเพลงและคอร์ด (Text/ChordPro)' : 'แก้คอร์ดบนภาพ');
  $('#stDraw').disabled = textSong;
  $('#stDraw').title = I18n.t(textSong ? 'Freehand ใช้ได้กับเพลงภาพเท่านั้น' : 'เปิดโหมดเขียนโน้ต');
  if (curBmp) { curBmp.close(); curBmp = null; }
  if (typeof setEdit === 'function' && cur.type === 'text') setEdit(false);
  if (cur.type === 'text') Freehand.load(null);
  if (cur.type !== 'text') {
    try {
      const [blob, annotations] = await Promise.all([DB.image(cur.id), DB.annotations(cur.id)]);
      if (!blob) return toast('ไม่พบรูปภาพ');
      if (token !== showSongToken) return;
      Freehand.load(cur.id, annotations);
      const bmp = await CanvasEngine.load(blob);
      if (token !== showSongToken) { bmp.close(); return; }
      curBmp = bmp;
    } catch (err) {
      if (token !== showSongToken) return;
      console.error('[Stage] Failed to load song image', {
        id: cur.id,
        type: cur.type,
        title: cur.title
      }, err);
      toast('เปิดภาพใน Stage ไม่สำเร็จ — ดูรายละเอียดใน Console');
      return;
    }
  }

  const paintTask = paint();
  $('#stTitle').textContent = `${cur.title}${cur.artist ? ' — ' + cur.artist : ''}`;
  $('#stage').hidden = false;
  positionStageQuickMenu();
  if (cur.type === 'text') resetStageTextView();
  else fitStageImage();
  if (typeof updateKeyUI === 'function') updateKeyUI();
  if (typeof MidiEngine !== 'undefined') {
    const bpm = cur.midi?.bpm || CK_CONFIG.MIDI.BPM_DEFAULT;
    MidiEngine.setBpm(bpm);
    Metronome.setBpm(bpm);
    if (settings.midiAutoSend !== false) MidiEngine.sendSong(cur);
    syncStageMidiUI();
    syncMetronomeUI();
  }
  showStrip();
  syncStripActive();
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch {}
  await paintTask;
}
function openStage(i, list = view) { if (!list[i]) return; $('#stage').classList.add('zen'); nav = { list: [...list], i, inserts: [] }; fromInsert = false; renderStrip(); showSong(nav.list[i]); }
function adjacentSong(d) {
  if (d > 0) return nav.inserts[0] || nav.list[nav.i + 1] || null;
  return fromInsert ? nav.list[nav.i] || null : nav.list[nav.i - 1] || null;
}
function go(d) {
  if (stageZoom > 1 && $('#stage').classList.contains('zoomed')) return;
  if (d > 0) {
    if (nav.inserts.length) { fromInsert = true; return showSong(nav.inserts.shift()); }
    else if (nav.i + 1 < nav.list.length) { fromInsert = false; return showSong(nav.list[++nav.i]); }
    else toast('จบรายการแล้ว');
  } else if (fromInsert) { fromInsert = false; return showSong(nav.list[nav.i]); }
  else if (nav.i > 0) return showSong(nav.list[--nav.i]);
}
function paint() {
  const stage = $('#stage');
  const cv = $('#stageCanvas');
  const tx = $('#stageText');
  if (!cur) return;

  const isText = cur.type === 'text';
  if (stage) stage.classList.toggle('is-text-song', isText);
  updateWatermarkControl();

  if (isText) {
    if (cv) cv.hidden = true;
    const overlay = $('#stageOverlayCanvas');
    overlay.width = 0; overlay.height = 0; overlay.hidden = true;
    if (tx) {
      tx.hidden = false;
      tx.textContent = '';
      DocTools.renderTextStage(cur, tx, settings.theme);
    }
  } else {
    if (tx) tx.hidden = true;
    if (cv) {
      cv.hidden = false;
      if (curBmp) {
        CanvasEngine.render(curBmp, cv, settings.theme, canRemoveWatermark() && settings.wm);
        paintOverlay();
      }
    }
  }
}
function paintOverlay() {
  const overlay = $('#stageOverlayCanvas'), base = $('#stageCanvas');
  if (!overlay || !base || base.hidden || !cur || cur.type === 'text' || !curBmp) return;
  const needsOverlay = !!cur.overlays?.length ||
    $('#stage').classList.contains('editing') ||
    $('#stage').classList.contains('drawing') ||
    Freehand.hasVisible(cur.id);
  if (!needsOverlay) {
    overlay.width = 0; overlay.height = 0; overlay.hidden = true;
    return;
  }
  overlay.hidden = false;
  if (overlay.width !== base.width || overlay.height !== base.height) {
    overlay.width = base.width;
    overlay.height = base.height;
  } else {
    overlay.getContext('2d').clearRect(0, 0, overlay.width, overlay.height);
  }
  const ctx = overlay.getContext('2d');
  Freehand.draw(ctx, cur.id);
  if (typeof drawOverlays === 'function') drawOverlays(ctx, cur);
}
function closeStage() {
  if (stageZoom > 1 && $('#stage').classList.contains('zoomed')) return;
  showSongToken++;
  setStageQuickMenuOpen(false);
  if (typeof Metronome !== 'undefined') Metronome.stop();
  syncMetronomeUI();
  if (typeof Freehand !== 'undefined') Freehand.setMode(false);
  if (typeof setEdit === 'function') setEdit(false);
  if (typeof MidiEngine !== 'undefined') MidiEngine.stopClock();
  hideStrip(); $('#stage').hidden = true; setSpeed(0); wakeLock?.release?.();
}
function startAutoScroll() {
  clearInterval(scrollTimer);
  const speed = +$('#stSpeed').value;
  if (!speed || $('#stage').hidden) return;
  scrollTimer = setInterval(() => {
    const sc = $('#stageScroll'), maxTop = sc.scrollHeight - sc.clientHeight;
    if (maxTop > 0) sc.scrollTop = Math.min(maxTop, sc.scrollTop + speed * CK_CONFIG.UI.SCROLL_SPEED_SCALE);
  }, CK_CONFIG.UI.SCROLL_INTERVAL_MS);
}
function setSpeed(v) {
  clearInterval(scrollTimer); scrollTimer = null;
  clearTimeout(autoScrollResumeTimer); autoScrollResumeTimer = null;
  autoScrollGesturePaused = false;
  $('#stSpeed').value = v;
  updateStageSpeedLabel();
  if (+v) startAutoScroll();
}
function pauseAutoScrollForGesture() {
  if (!+$('#stSpeed').value) return;
  clearInterval(scrollTimer); scrollTimer = null;
  clearTimeout(autoScrollResumeTimer); autoScrollResumeTimer = null;
  autoScrollGesturePaused = true;
}
function resumeAutoScrollAfterGesture() {
  if (!autoScrollGesturePaused) return;
  clearTimeout(autoScrollResumeTimer);
  autoScrollResumeTimer = setTimeout(() => {
    autoScrollResumeTimer = null; autoScrollGesturePaused = false;
    if (!$('#stage').hidden && +$('#stSpeed').value) startAutoScroll();
  }, 2000);
}
const stageThemeKeys = Object.keys(CanvasEngine.THEMES);
const stageThemeOptions = [...document.querySelectorAll('.stage-theme-option')];
function activeStageThemeKey() {
  return stageThemeKeys.includes(settings.theme) ? settings.theme : 'original';
}
function canRemoveWatermark() {
  return !!curBmp && !!cur && cur.type !== 'text'
    && (settings.theme === 'night' || settings.theme === 'sepia');
}
function updateWatermarkControl() {
  const allowed = canRemoveWatermark();
  const input = $('#stWm');
  input.disabled = !allowed;
  input.checked = allowed && settings.wm;
  $('#stWmHint').textContent = allowed
    ? I18n.t('ใช้ตัวกรองเดิมกับภาพในธีมนี้')
    : I18n.t('ไม่สามารถใช้งานได้ในโหมดนี้');
  $('#stWmWrap').classList.toggle('is-disabled', !allowed);
}
function updateStageThemeOptions() {
  const activeTheme = activeStageThemeKey();
  stageThemeOptions.forEach(button => {
    const theme = CanvasEngine.THEMES[button.dataset.theme];
    button.setAttribute('aria-pressed', String(button.dataset.theme === activeTheme));
    button.setAttribute('aria-label', I18n.t(theme.label));
    button.title = I18n.t(theme.label);
  });
}
function selectStageTheme(themeKey) {
  if (!stageThemeKeys.includes(themeKey)) throw new Error(`Unknown Stage theme: ${themeKey}`);
  settings.theme = themeKey;
  saveSettings();
  updateStageThemeOptions();
  updateWatermarkControl();
  paint();
  updateStageBackgrounds();
}
function updateStageSpeedLabel() {
  const speed = +$('#stSpeed').value;
  $('#stSpeedValue').textContent = speed ? `×${speed}` : I18n.t('หยุด');
}
updateStageThemeOptions();
stageThemeOptions.forEach(button => {
  button.onclick = () => selectStageTheme(button.dataset.theme);
});
$('#stWm').onchange = e => {
  if (!canRemoveWatermark()) {
    updateWatermarkControl();
    return;
  }
  settings.wm = e.currentTarget.checked;
  saveSettings();
  paint();
};
updateWatermarkControl();
$('#stageQuickTrigger').onclick = () => {
  if (suppressStageQuickMenuClick) { suppressStageQuickMenuClick = false; return; }
  setStageQuickMenuOpen($('#stageQuickPanel').hidden);
};
let stageQuickMenuDrag = null, suppressStageQuickMenuClick = false;
$('#stageQuickTrigger').addEventListener('pointerdown', e => {
  if (e.isPrimary === false || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const rect = e.currentTarget.getBoundingClientRect();
  stageQuickMenuDrag = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, left: rect.left, top: rect.top, moved: false };
  e.currentTarget.setPointerCapture(e.pointerId);
});
$('#stageQuickTrigger').addEventListener('pointermove', e => {
  if (!stageQuickMenuDrag || e.pointerId !== stageQuickMenuDrag.pointerId) return;
  const dx = e.clientX - stageQuickMenuDrag.startX, dy = e.clientY - stageQuickMenuDrag.startY;
  if (!stageQuickMenuDrag.moved && Math.hypot(dx, dy) < 6) return;
  stageQuickMenuDrag.moved = true;
  e.currentTarget.classList.add('dragging');
  setStageQuickMenuPosition(stageQuickMenuDrag.left + dx, stageQuickMenuDrag.top + dy);
  e.preventDefault();
});
function finishStageQuickMenuDrag(e) {
  if (!stageQuickMenuDrag || e.pointerId !== stageQuickMenuDrag.pointerId) return;
  const moved = stageQuickMenuDrag.moved;
  stageQuickMenuDrag = null;
  $('#stageQuickTrigger').classList.remove('dragging');
  if (moved) {
    saveStageQuickMenuPosition();
    if (e.type === 'pointerup') {
      suppressStageQuickMenuClick = true;
      setTimeout(() => { suppressStageQuickMenuClick = false; }, 0);
    }
  }
}
$('#stageQuickTrigger').addEventListener('pointerup', finishStageQuickMenuDrag);
$('#stageQuickTrigger').addEventListener('pointercancel', finishStageQuickMenuDrag);
document.addEventListener('pointerdown', e => {
  if (!$('#stageQuickPanel').hidden && !$('#stageQuickMenu').contains(e.target)) setStageQuickMenuOpen(false);
});
$('#stSpeed').oninput = e => setSpeed(e.target.value);
updateStageSpeedLabel();
$('#stBack').onclick = closeStage;
$('#stFit').onclick = fitStageImage;
$('#stNext').onclick = () => { if (!stageInputLocked()) go(1); };
$('#stPrev').onclick = () => { if (!stageInputLocked()) go(-1); };
let lastStageTap = null;
let lastDoubleTapHandledAt = 0;
let stageTouchState = null;

function handleStageDoubleTap() {
  if (stageInputLocked()) return;
  if (cur && cur.type !== 'text' && (stageZoom > 1 || $('#stage').classList.contains('zoomed'))) {
    fitStageImage();
  } else {
    $('#stage').classList.toggle('zen');
  }
}

$('#stageScroll').addEventListener('dblclick', () => {
  if (Date.now() - lastDoubleTapHandledAt < 450) return;
  handleStageDoubleTap();
});

$('#stageScroll').addEventListener('wheel', e => {
  if (!e.ctrlKey || stageInputLocked() || !cur || cur.type === 'text' || !curBmp) return;
  e.preventDefault();
  const rect = e.currentTarget.getBoundingClientRect();
  setStageZoom(stageZoom * Math.exp(-e.deltaY * 0.008), e.clientX - rect.left, e.clientY - rect.top);
}, { passive: false });

$('#stageScroll').addEventListener('touchstart', e => {
  if (stageInputLocked() || $('#stage').hidden) return;
  if (e.touches.length === 2 && cur && cur.type !== 'text' && curBmp) {
    const [t1, t2] = e.touches;
    const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
    if (dist > 0) {
      stageTouchState = { type: 'pinch', startDist: dist, startZoom: stageZoom };
      lastStageTap = null;
      pauseAutoScrollForGesture();
    }
    return;
  }
  if (e.touches.length === 1) {
    const t = e.touches[0];
    const sc = e.currentTarget;
    stageTouchState = {
      type: 'single',
      startX: t.clientX,
      startY: t.clientY,
      lastX: t.clientX,
      lastY: t.clientY,
      startScrollTop: sc.scrollTop,
      startTime: Date.now(),
      moved: false,
      mode: null
    };
    pauseAutoScrollForGesture();
  }
}, { passive: true });

$('#stageScroll').addEventListener('touchmove', e => {
  if (!stageTouchState || stageInputLocked()) return;
  const sc = e.currentTarget;
  if (stageTouchState.type === 'pinch' && e.touches.length === 2) {
    e.preventDefault();
    const [t1, t2] = e.touches;
    const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
    if (dist > 0 && stageTouchState.startDist > 0) {
      const rect = sc.getBoundingClientRect();
      const focusX = (t1.clientX + t2.clientX) / 2 - rect.left;
      const focusY = (t1.clientY + t2.clientY) / 2 - rect.top;
      setStageZoom(stageTouchState.startZoom * (dist / stageTouchState.startDist), focusX, focusY);
    }
    return;
  }
  if (stageTouchState.type === 'single' && e.touches.length === 1) {
    const t = e.touches[0];
    const dx = t.clientX - stageTouchState.startX;
    const dy = t.clientY - stageTouchState.startY;
    const stepX = t.clientX - stageTouchState.lastX;
    const stepY = t.clientY - stageTouchState.lastY;
    stageTouchState.lastX = t.clientX;
    stageTouchState.lastY = t.clientY;
    if (!stageTouchState.moved && Math.hypot(dx, dy) > 8) {
      stageTouchState.moved = true;
    }
    if (cur && cur.type !== 'text') {
      if (stageZoom > 1) {
        e.preventDefault();
        sc.scrollLeft -= stepX;
        sc.scrollTop -= stepY;
      } else if (stageTouchState.moved) {
        if (!stageTouchState.mode) {
          if (Math.abs(dx) > CK_CONFIG.SWIPE.START_DX && Math.abs(dx) > Math.abs(dy) * CK_CONFIG.SWIPE.RATIO_X) {
            stageTouchState.mode = 'swipe-x';
          } else if (Math.abs(dy) > CK_CONFIG.SWIPE.START_Y) {
            stageTouchState.mode = 'scroll-y';
          }
        }
        if (stageTouchState.mode === 'swipe-x') {
          e.preventDefault();
        } else if (stageTouchState.mode === 'scroll-y') {
          e.preventDefault();
          sc.scrollTop -= stepY;
        }
      }
    }
  }
}, { passive: false });

$('#stageScroll').addEventListener('touchend', e => {
  if (!stageTouchState) return;
  const st = stageTouchState;
  if (e.touches.length > 0) {
    if (st.type === 'pinch' && e.touches.length === 1) stageTouchState = null;
    return;
  }
  stageTouchState = null;
  resumeAutoScrollAfterGesture();
  if (stageInputLocked() || st.type !== 'single') return;
  const t = e.changedTouches[0];
  if (!t) return;
  const dx = t.clientX - st.startX;
  const dy = t.clientY - st.startY;
  const dt = Date.now() - st.startTime;
  if (!st.moved) {
    const now = Date.now();
    if (lastStageTap && (now - lastStageTap.time) <= 320 && Math.hypot(t.clientX - lastStageTap.x, t.clientY - lastStageTap.y) <= 28) {
      lastStageTap = null;
      lastDoubleTapHandledAt = now;
      handleStageDoubleTap();
    } else {
      lastStageTap = { x: t.clientX, y: t.clientY, time: now };
    }
    return;
  }
  lastStageTap = null;
}, { passive: true });

$('#stageScroll').addEventListener('touchcancel', () => {
  stageTouchState = null;
  resumeAutoScrollAfterGesture();
}, { passive: true });
history.pushState(null, '', location.href);
addEventListener('popstate', () => { history.pushState(null, '', location.href); if (!$('#stage').hidden) closeStage(); });

/* ---------- Foot switch: HID keyboard + Web MIDI (via MidiEngine), with learn mode ---------- */
const actions = CK_CONFIG.ACTIONS;
let learning = null;
function run(a) {
  const sc = $('#stageScroll'), stageOn = !$('#stage').hidden;
  if (!stageOn || stageInputLocked()) return;
  if (a === 'next') go(1);
  else if (a === 'prev') go(-1);
  else if (a === 'up') sc.scrollBy({ top: -sc.clientHeight * CK_CONFIG.UI.FOOT_SCROLL_FACTOR, behavior: 'smooth' });
  else if (a === 'down') sc.scrollBy({ top: sc.clientHeight * CK_CONFIG.UI.FOOT_SCROLL_FACTOR, behavior: 'smooth' });
  else if (a === 'back') closeStage();
  else if (a === 'scroll') setSpeed(+$('#stSpeed').value ? 0 : 2);
  else if (a === 'clock') toggleStageClock();
}
function bind(code) {
  if (learning) { settings.keys[learning] = code; learning = null; saveSettings(); renderKeyMap(); return true; }
  const a = Object.keys(settings.keys).find(k => settings.keys[k] && settings.keys[k] === code);
  if (a && $('#dpad')?.open) {
    const directions = { next: 'right', prev: 'left', up: 'up', down: 'down' };
    if (directions[a]) { moveDpad(directions[a]); return true; }
    if (a === 'dpadSelect') { activateDpadSelection(); return true; }
    if (a === 'dpadBackspace') { pressDpadCharacter('⌫'); return true; }
    return false;
  }
  if (a) { run(a); return true; }
  return false;
}
addEventListener('keydown', e => {
  if (e.target.matches('input')) return;
  if ($('#dpad').open) {
    if (bind(e.code || e.key)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    return;
  }
  if (!$('#midiDlg')?.open && bind(e.code || e.key)) e.preventDefault();
});

function renderMidiSettings(st = MidiEngine.status()) {
  const msg = $('#midiStatus');
  if (msg) {
    if (!st.supported) msg.textContent = I18n.t('เบราว์เซอร์นี้ไม่รองรับ Web MIDI');
    else if (!st.connected) msg.textContent = I18n.t('ยังไม่ได้เชื่อมต่อ MIDI (กดปุ่มด้านบนเพื่อขอสิทธิ์)');
    else msg.textContent = I18n.t('เชื่อมต่อแล้ว · เข้า {inputs} · ออก {outputs}', { inputs: st.inputs.length, outputs: st.outputs.length });
  }
  const selOut = $('#midiOutSelect');
  if (selOut) {
    const prev = settings.midiOutId || '';
    selOut.textContent = '';
    selOut.add(new Option(I18n.t('ปิดการส่ง MIDI Out'), ''));
    selOut.add(new Option(I18n.t('อัตโนมัติ (อุปกรณ์แรก)'), 'auto'));
    st.outputs.forEach(o => selOut.add(new Option(o.name, o.id)));
    selOut.value = [...selOut.options].some(o => o.value === prev) ? prev : '';
  }
  if ($('#midiCh')) $('#midiCh').value = settings.midiCh || CK_CONFIG.MIDI.DEFAULT_CHANNEL;
  if ($('#midiAutoSend')) $('#midiAutoSend').checked = settings.midiAutoSend !== false;
}

function syncStageMidiUI() {
  const clk = $('#stClock');
  if (clk) {
    const running = MidiEngine.isClockRunning();
    clk.textContent = `⏱ ${MidiEngine.getBpm()}`;
    clk.classList.toggle('on', running);
  }
  const btn = $('#stMidi');
  if (btn) btn.classList.toggle('on', cur?.midi?.pc != null && cur.midi.pc !== '');
}

function syncMetronomeUI() {
  const running = Metronome.isRunning();
  const bpm = Metronome.getBpm();
  $('#stTempo').textContent = `${bpm} BPM`;
  $('#stMetronome').textContent = running ? I18n.t('■ หยุด') : '▶︎ Metronome';
  $('#stMetronome').classList.toggle('on', running);
  $('#stMetronome').setAttribute('aria-pressed', String(running));
}
Metronome.setOnBeat(() => {
  const button = $('#stMetronome');
  button.classList.add('beat');
  setTimeout(() => button.classList.remove('beat'), 100);
});
syncMetronomeUI();

async function saveSongBpm(value) {
  const bpm = MidiEngine.setBpm(value);
  Metronome.setBpm(bpm);
  if (cur) {
    cur.midi = { ...(cur.midi || {}), bpm };
    await DB.putMeta(cur);
  }
  syncStageMidiUI();
  syncMetronomeUI();
  return bpm;
}
let tempoTapTimes = [];
async function tapTempo() {
  const now = performance.now();
  const previous = tempoTapTimes[tempoTapTimes.length - 1];
  if (previous && now - previous > CK_CONFIG.METRONOME.TAP_RESET_MS) tempoTapTimes = [];
  else if (previous && now - previous < 200) return;
  tempoTapTimes.push(now);
  tempoTapTimes = tempoTapTimes.slice(-5);
  if (tempoTapTimes.length < 2) return;
  const intervals = tempoTapTimes.slice(1).map((time, index) => time - tempoTapTimes[index]);
  const average = intervals.reduce((sum, interval) => sum + interval, 0) / intervals.length;
  try {
    await saveSongBpm(60000 / average);
  } catch (error) {
    console.error('[Metronome] Could not save tapped tempo', error);
    toast(I18n.t('บันทึก BPM ไม่สำเร็จ: {error}', { error: I18n.t(error.message || String(error)) }));
  }
}
async function adjustSongBpm(delta) {
  const next = Math.min(CK_CONFIG.MIDI.BPM_MAX, Math.max(
    CK_CONFIG.MIDI.BPM_MIN,
    Metronome.getBpm() + delta
  ));
  try {
    await saveSongBpm(next);
  } catch (error) {
    console.error('[Metronome] Could not save tempo', error);
    toast(I18n.t('บันทึก BPM ไม่สำเร็จ: {error}', { error: I18n.t(error.message || String(error)) }));
  }
}
$('#stTempoDown').addEventListener('click', () => adjustSongBpm(-1));
$('#stTempoUp').addEventListener('click', () => adjustSongBpm(1));
$('#stTap').addEventListener('click', tapTempo);
$('#stMetronome').addEventListener('click', async () => {
  const button = $('#stMetronome');
  button.disabled = true;
  try {
    if (Metronome.isRunning()) Metronome.stop();
    else await Metronome.start(Metronome.getBpm());
  } catch (error) {
    console.error('[Metronome] Could not start audio', error);
    toast(I18n.t('เริ่ม Metronome ไม่สำเร็จ: {error}', { error: I18n.t(error.message || String(error)) }));
  } finally {
    button.disabled = false;
    syncMetronomeUI();
  }
});

function toggleStageClock() {
  if (!settings.midiOutId) return toast('ยังไม่ได้เลือก MIDI Out ในตั้งค่า');
  const bpm = cur?.midi?.bpm || MidiEngine.getBpm();
  const started = MidiEngine.toggleClock(bpm);
  if (!started && MidiEngine.isClockRunning() === false && !MidiEngine.status().outputs.length) {
    return toast('ไม่พบอุปกรณ์ MIDI Out');
  }
  syncStageMidiUI();
}

MidiEngine.init({
  onCode: code => bind(code),
  onState: st => { renderMidiSettings(st); syncStageMidiUI(); },
  getOutId: () => settings.midiOutId || '',
  getDefaultCh: () => settings.midiCh || CK_CONFIG.MIDI.DEFAULT_CHANNEL
});

$('#btnMidi').onclick = async () => {
  const res = await MidiEngine.connect(false);
  if (!res.ok) return toast(res.reason === 'unsupported' ? 'เบราว์เซอร์นี้ไม่รองรับ Web MIDI' : 'ไม่สามารถเชื่อมต่อ MIDI ได้');
  renderMidiSettings(res);
  toast(I18n.t('เชื่อมต่อ MIDI แล้ว (เข้า {inputs} / ออก {outputs})', { inputs: res.inputs.length, outputs: res.outputs.length }));
};
$('#midiOutSelect')?.addEventListener('change', e => { settings.midiOutId = e.target.value; saveSettings(); });
$('#midiCh')?.addEventListener('change', e => {
  settings.midiCh = Math.min(16, Math.max(1, Math.round(+e.target.value || 1)));
  e.target.value = settings.midiCh;
  saveSettings();
});
$('#midiAutoSend')?.addEventListener('change', e => { settings.midiAutoSend = e.target.checked; saveSettings(); });

$('#stClock')?.addEventListener('click', toggleStageClock);
$('#stMidi')?.addEventListener('click', () => {
  if (!cur) return;
  const m = cur.midi || {};
  $('#midiSongPc').value = m.pc ?? '';
  $('#midiSongCh').value = m.ch ?? '';
  $('#midiSongMsb').value = m.bankMsb ?? '';
  $('#midiSongLsb').value = m.bankLsb ?? '';
  $('#midiSongBpm').value = m.bpm ?? '';
  $('#midiDlg').showModal();
});
function readMidiDlgForm() {
  const num = id => { const v = $(id).value.trim(); return v === '' ? null : Number(v); };
  const out = {};
  const pc = num('#midiSongPc'), ch = num('#midiSongCh'), msb = num('#midiSongMsb'), lsb = num('#midiSongLsb'), bpm = num('#midiSongBpm');
  if (pc !== null) out.pc = Math.min(127, Math.max(0, Math.round(pc)));
  if (ch !== null) out.ch = Math.min(16, Math.max(1, Math.round(ch)));
  if (msb !== null) out.bankMsb = Math.min(127, Math.max(0, Math.round(msb)));
  if (lsb !== null) out.bankLsb = Math.min(127, Math.max(0, Math.round(lsb)));
  if (bpm !== null) out.bpm = Math.min(CK_CONFIG.MIDI.BPM_MAX, Math.max(CK_CONFIG.MIDI.BPM_MIN, Math.round(bpm)));
  return out;
}
$('#midiSongTest')?.addEventListener('click', () => {
  if (!settings.midiOutId) return toast('ยังไม่ได้เลือก MIDI Out ในตั้งค่า');
  const data = readMidiDlgForm();
  if (data.bpm) { MidiEngine.setBpm(data.bpm); Metronome.setBpm(data.bpm); syncStageMidiUI(); syncMetronomeUI(); }
  if (data.pc == null) return toast('กรอก Program Change ก่อนทดสอบ');
  const ok = MidiEngine.sendSong({ midi: data });
  toast(ok ? I18n.t('ส่ง PC {pc} แล้ว', { pc: data.pc }) : 'ไม่พบอุปกรณ์ MIDI Out');
});
$('#midiSongClear')?.addEventListener('click', async () => {
  if (!cur) return;
  const bpm = cur.midi?.bpm;
  if (bpm) cur.midi = { bpm };
  else delete cur.midi;
  await DB.putMeta(cur);
  $('#midiDlg').close();
  MidiEngine.setBpm(bpm || CK_CONFIG.MIDI.BPM_DEFAULT);
  Metronome.setBpm(bpm || CK_CONFIG.MIDI.BPM_DEFAULT);
  syncStageMidiUI(); syncMetronomeUI(); toast('ล้างค่า MIDI เพลงนี้แล้ว (คง BPM ไว้)');
});
$('#midiSongCancel')?.addEventListener('click', () => $('#midiDlg').close());
$('#midiSongSave')?.addEventListener('click', async () => {
  if (!cur) return;
  const data = readMidiDlgForm();
  if (Object.keys(data).length) cur.midi = data;
  else delete cur.midi;
  await DB.putMeta(cur);
  const bpm = data.bpm || CK_CONFIG.MIDI.BPM_DEFAULT;
  MidiEngine.setBpm(bpm);
  Metronome.setBpm(bpm);
  $('#midiDlg').close(); syncStageMidiUI(); syncMetronomeUI(); toast('บันทึกค่า MIDI แล้ว');
});
function renderKeyMap() {
  const ul = $('#keyMap'); ul.textContent = '';
  for (const [k, label] of Object.entries(actions)) {
    const li = document.createElement('li'); const b = document.createElement('button');
    b.textContent = I18n.t(learning === k ? 'กดปุ่ม...' : 'เรียนรู้');
    b.onclick = () => { learning = k; renderKeyMap(); };
    const s = document.createElement('span'); s.textContent = `${I18n.t(label)}: ${settings.keys[k] || '—'}`;
    li.append(s, b); ul.append(li);
  }
}
async function showStorage() {
  const storage = navigator.storage;
  const requestBtn = $('#btnPersistStorage');
  let persisted = null, estimate = null, errors = [];
  if (storage && typeof storage.persisted === 'function') {
    try { persisted = await storage.persisted(); }
    catch (err) {
      errors.push(I18n.t('ตรวจสถานะไม่ได้: {error}', { error: I18n.t(err.message || String(err)) }));
      console.error('[Storage] Could not read persisted status', err);
    }
  }
  if (storage && typeof storage.estimate === 'function') {
    try { estimate = await storage.estimate(); }
    catch (err) {
      errors.push(I18n.t('ตรวจพื้นที่ไม่ได้: {error}', { error: I18n.t(err.message || String(err)) }));
      console.error('[Storage] Could not estimate storage', err);
    }
  }
  const status = persisted === true
    ? I18n.t('อนุมัติการเก็บข้อมูลถาวรแล้ว')
    : persisted === false
      ? I18n.t('ยังไม่ได้รับการอนุมัติให้เก็บข้อมูลถาวร')
      : I18n.t('เบราว์เซอร์ไม่รองรับการตรวจสอบสถานะ');
  const sizeText = estimate && Number.isFinite(estimate.usage) && Number.isFinite(estimate.quota)
    ? I18n.t(' · ใช้ {used} จาก {quota}', { used: formatStorageBytes(estimate.usage), quota: formatStorageBytes(estimate.quota) })
    : '';
  $('#storageInfo').textContent = I18n.t('ที่เก็บข้อมูล: {origin} · {count} เพลง · {status}{size}{errors}', {
    origin: location.origin, count: songs.length, status, size: sizeText, errors: errors.length ? ` · ${errors.join(' · ')}` : ''
  });
  const canRequest = storage && typeof storage.persist === 'function';
  requestBtn.disabled = persisted === true || !canRequest;
  requestBtn.textContent = persisted === true
    ? I18n.t('เปิดการเก็บข้อมูลถาวรแล้ว')
    : canRequest
      ? I18n.t('ขอป้องกันการลบข้อมูล')
      : I18n.t('เบราว์เซอร์นี้ไม่รองรับคำขอ');
}
function formatStorageBytes(bytes) {
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = bytes, unit = 0;
  while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit++; }
  return `${size.toFixed(unit ? 1 : 0)} ${units[unit]}`;
}
$('#btnPersistStorage').onclick = async () => {
  const btn = $('#btnPersistStorage');
  if (!navigator.storage || typeof navigator.storage.persist !== 'function') {
    toast('เบราว์เซอร์นี้ไม่รองรับการขอเก็บข้อมูลถาวร');
    await showStorage();
    return;
  }
  btn.disabled = true;
  try {
    const granted = await navigator.storage.persist();
    toast(I18n.t(granted ? 'เบราว์เซอร์อนุมัติการเก็บข้อมูลถาวรแล้ว' : 'เบราว์เซอร์ยังไม่อนุมัติ — ควรสำรองข้อมูลเป็นประจำ'));
  } catch (err) {
    console.error('[Storage] Persistent storage request failed', err);
    toast(I18n.t('ขอเก็บข้อมูลถาวรไม่สำเร็จ: {error}', { error: `${err.name || 'Error'}: ${I18n.t(err.message || String(err))}` }));
  } finally {
    await showStorage();
  }
};
$('#btnSettings').onclick = () => { showStorage(); renderKeyMap(); renderMidiSettings(); $('#settings').showModal(); };
$('#settingsClose').onclick = () => { learning = null; $('#settings').close(); };

/* ---------- D-Pad search keyboard ---------- */
const DPAD_COLUMNS = 4;
const DPAD_PAGE_SIZE = 16;
const dpadChunks = (chars, size = DPAD_PAGE_SIZE) => Array.from(
  { length: Math.ceil(chars.length / size) },
  (_, i) => chars.slice(i * size, (i + 1) * size)
);
const dpadLayouts = {
  en: [
    { label: 'A–Z', pages: dpadChunks([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']) },
    { label: 'ตัวเลข', pages: [[...'0123456789']] },
    { label: 'สัญลักษณ์', pages: [[...'-.,&()\'#']] }
  ],
  th: [
    { label: 'พยัญชนะ', pages: dpadChunks([...'กขฃคฅฆงจฉชซฌญฎฏฐฑฒณดตถทธนบปผฝพฟภมยรลวศษสหฬอฮ']) },
    { label: 'สระ', pages: dpadChunks(['ะ', 'ั', 'า', 'ำ', 'ิ', 'ี', 'ึ', 'ื', 'ุ', 'ู', 'เ', 'แ', 'โ', 'ใ', 'ไ', 'ฤ', 'ฤๅ', 'ฦ', 'ฦๅ']) },
    { label: 'วรรณยุกต์', pages: [['็', '่', '้', '๊', '๋', '์', 'ํ', '๎']] },
    { label: 'ตัวเลข', pages: [[...'๐๑๒๓๔๕๖๗๘๙'], [...'0123456789']] },
    { label: 'สัญลักษณ์', pages: [[...'ๆฯ-.,&()\'#']] }
  ]
};
let dpadLayout = 'en';
let dpadCategory = 0;
let dpadPage = 0;
let dpadSuggestions = [];
const dpadSegmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('th', { granularity: 'grapheme' })
  : null;
function removeLastDpadCharacter(value) {
  if (dpadSegmenter) {
    const segments = [...dpadSegmenter.segment(value)];
    return segments.slice(0, -1).map(item => item.segment).join('');
  }
  const chars = [...value];
  if (!chars.length) return value;
  const isThaiMark = char => /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/.test(char);
  let end = chars.length;
  while (end > 0 && isThaiMark(chars[end - 1])) end--;
  if (end < chars.length && end > 0) end--;
  else if (end === chars.length) end--;
  return chars.slice(0, end).join('');
}

function activeDpadGroup() {
  return dpadLayouts[dpadLayout][dpadCategory] || dpadLayouts[dpadLayout][0];
}
function dpadSearchCandidates() {
  const query = $('#search').value.trim().toLocaleLowerCase().replace(/\*/g, '');
  if (!query) return [];
  const candidates = [];
  const songKeys = new Set();
  const artistCounts = new Map();
  for (const song of songs) {
    for (const name of [song.artist, song.feat].filter(value => typeof value === 'string' && value.trim())) {
      const key = name.trim().toLocaleLowerCase();
      const current = artistCounts.get(key) || { name: name.trim(), count: 0 };
      current.count++;
      artistCounts.set(key, current);
    }
    const title = String(song.title || '');
    const artist = formatArtist(song);
    const titleIndex = title.toLocaleLowerCase().indexOf(query);
    const artistIndex = artist.toLocaleLowerCase().indexOf(query);
    if (titleIndex < 0 && artistIndex < 0) continue;
    const key = `${title.toLocaleLowerCase()}\u0000${artist.toLocaleLowerCase()}`;
    if (songKeys.has(key)) continue;
    songKeys.add(key);
    candidates.push({
      kind: 'เพลง',
      value: title,
      title,
      subtitle: artist,
      score: titleIndex === 0 ? 0 : titleIndex >= 0 ? 1 : artistIndex === 0 ? 2 : 3
    });
  }
  for (const [key, artist] of artistCounts) {
    const index = key.indexOf(query);
    if (index < 0) continue;
    candidates.push({
      kind: 'ศิลปิน',
      value: artist.name,
      title: artist.name,
      subtitle: I18n.t(artist.count === 1 ? '1 เพลง' : '{count} เพลง', { count: artist.count }),
      score: index === 0 ? 0 : 1
    });
  }
  return candidates
    .sort((a, b) => a.score - b.score || a.title.localeCompare(b.title, 'th') || a.kind.localeCompare(b.kind, 'th'))
    .slice(0, 5);
}
function renderDpadSuggestions() {
  const section = $('#dpadSuggestionSection');
  const list = $('#dpadSuggestions');
  const focused = document.activeElement?.closest('[data-dpad-zone="suggestions"]');
  const focusedIndex = Number(focused?.dataset.index || 0);
  dpadSuggestions = dpadSearchCandidates();
  section.hidden = dpadSuggestions.length === 0;
  list.textContent = '';
  dpadSuggestions.forEach((item, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'option');
    button.dataset.dpadZone = 'suggestions';
    button.dataset.index = String(index);
    button.setAttribute('aria-label', `${I18n.t(item.kind)}: ${item.title}${item.subtitle ? `, ${item.subtitle}` : ''}`);
    const text = document.createElement('span');
    text.className = 'dpad-suggestion-text';
    const main = document.createElement('span');
    main.className = 'dpad-suggestion-main';
    main.textContent = item.title;
    const detail = document.createElement('span');
    detail.className = 'dpad-suggestion-detail';
    detail.textContent = item.subtitle;
    text.append(main, detail);
    const kind = document.createElement('span');
    kind.className = 'dpad-suggestion-kind';
    kind.textContent = I18n.t(item.kind);
    button.append(text, kind);
    button.title = item.subtitle;
    button.onclick = () => selectDpadSuggestion(index);
    list.append(button);
  });
  if (focused && dpadSuggestions.length) {
    focusDpadButton(list.querySelector(`[data-index="${Math.min(focusedIndex, dpadSuggestions.length - 1)}"]`));
  }
}
function updateDpadFromSearch() {
  if (!$('#dpad')?.open) return;
  $('#dpadText').textContent = $('#search').value || I18n.t('ยังไม่ได้พิมพ์คำค้น');
  renderDpadSuggestions();
}
function focusDpadButton(button) {
  if (!button || button.disabled || button.closest('[hidden]')) return;
  button.focus({ preventScroll: true });
  button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function focusDpadZone(zone, index = 0) {
  const buttons = [...document.querySelectorAll(`#dpad [data-dpad-zone="${zone}"]`)]
    .filter(button => !button.disabled && !button.closest('[hidden]'));
  if (buttons.length) focusDpadButton(buttons[Math.min(index, buttons.length - 1)]);
}
function renderDpadCategories() {
  const container = $('#dpadCategories');
  container.textContent = '';
  dpadLayouts[dpadLayout].forEach((group, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'tab');
    button.dataset.dpadZone = 'category';
    button.dataset.index = String(index);
    button.textContent = I18n.t(group.label);
    button.classList.toggle('on', index === dpadCategory);
    button.setAttribute('aria-selected', String(index === dpadCategory));
    button.onclick = () => {
      dpadCategory = index;
      dpadPage = 0;
      renderDpadKeyboard();
      focusDpadZone('grid');
    };
    container.append(button);
  });
}
function renderDpadKeyboard() {
  renderDpadCategories();
  const group = activeDpadGroup();
  const pages = group.pages;
  dpadPage = Math.min(dpadPage, pages.length - 1);
  const pager = $('#dpadPager');
  pager.hidden = pages.length < 2;
  $('#dpadPageLabel').textContent = I18n.t('หน้า {current}/{total}', {
    current: dpadPage + 1,
    total: pages.length
  });
  pager.querySelector('[data-dpad-page="prev"]').disabled = dpadPage === 0;
  pager.querySelector('[data-dpad-page="next"]').disabled = dpadPage >= pages.length - 1;

  const grid = $('#dpadGrid');
  grid.textContent = '';
  (pages[dpadPage] || []).forEach((character, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = character;
    button.dataset.dpadZone = 'grid';
    button.dataset.index = String(index);
    button.setAttribute('aria-label', character);
    button.onclick = () => pressDpadCharacter(character);
    grid.append(button);
  });
}
function setDpadLayout(layout) {
  if (!dpadLayouts[layout] || layout === dpadLayout) return;
  dpadLayout = layout;
  dpadCategory = 0;
  dpadPage = 0;
  $('#dpadLanguages').querySelectorAll('[data-dpad-layout]').forEach(button => {
    const selected = button.dataset.dpadLayout === layout;
    button.classList.toggle('on', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  renderDpadKeyboard();
}
function updateDpadSearch(value) {
  $('#search').value = value;
  $('#search').dispatchEvent(new Event('input', { bubbles: true }));
}
function pressDpadCharacter(character) {
  const current = $('#search').value;
  updateDpadSearch(character === '⌫' ? removeLastDpadCharacter(current) : `${current}${character}`);
}
function selectDpadSuggestion(index) {
  const item = dpadSuggestions[index];
  if (!item) return;
  updateDpadSearch(item.value);
  $('#dpad').close();
}
function activateDpadSelection() {
  const active = document.activeElement;
  if (active?.closest('#dpad') && active.matches('button')) active.click();
}
function moveDpad(direction) {
  const active = document.activeElement;
  const zone = active?.dataset.dpadZone;
  const index = Number(active?.dataset.index || 0);
  const focusAt = (targetZone, targetIndex = 0) => focusDpadZone(targetZone, targetIndex);
  if (zone === 'suggestions') {
    if (direction === 'down' && index < dpadSuggestions.length - 1) focusAt(zone, index + 1);
    else if (direction === 'down') focusAt('language', dpadLayout === 'en' ? 0 : 1);
    else if (direction === 'up' && index > 0) focusAt(zone, index - 1);
    return;
  }
  if (zone === 'language') {
    if (direction === 'left' || direction === 'right') {
      setDpadLayout(direction === 'left' ? 'en' : 'th');
      focusAt('language', direction === 'left' ? 0 : 1);
    } else if (direction === 'down') focusAt('category', dpadCategory);
    else if (direction === 'up' && dpadSuggestions.length) focusAt('suggestions');
    return;
  }
  if (zone === 'category') {
    const count = dpadLayouts[dpadLayout].length;
    if (direction === 'left' || direction === 'right') {
      dpadCategory = (dpadCategory + (direction === 'right' ? 1 : count - 1)) % count;
      dpadPage = 0;
      renderDpadKeyboard();
      focusAt('category', dpadCategory);
    } else if (direction === 'up') focusAt('language', dpadLayout === 'en' ? 0 : 1);
    else if (direction === 'down') focusAt($('#dpadPager').hidden ? 'grid' : 'pager');
    return;
  }
  if (zone === 'pager') {
    if (direction === 'left' && dpadPage > 0) {
      dpadPage--;
      renderDpadKeyboard();
      focusAt('pager', 0);
    } else if (direction === 'right' && dpadPage < activeDpadGroup().pages.length - 1) {
      dpadPage++;
      renderDpadKeyboard();
      focusAt('pager', 1);
    } else if (direction === 'up') focusAt('category', dpadCategory);
    else if (direction === 'down') focusAt('grid');
    return;
  }
  if (zone === 'grid') {
    const length = $('#dpadGrid').children.length;
    const row = Math.floor(index / DPAD_COLUMNS);
    const lastRow = Math.floor((length - 1) / DPAD_COLUMNS);
    if (direction === 'left') focusAt(zone, Math.max(row * DPAD_COLUMNS, index - 1));
    else if (direction === 'right') focusAt(zone, Math.min(row * DPAD_COLUMNS + DPAD_COLUMNS - 1, length - 1, index + 1));
    else if (direction === 'up' && row > 0) focusAt(zone, Math.max(0, index - DPAD_COLUMNS));
    else if (direction === 'up') focusAt($('#dpadPager').hidden ? 'category' : 'pager');
    else if (direction === 'down' && row < lastRow) focusAt(zone, Math.min(length - 1, index + DPAD_COLUMNS));
    else if (direction === 'down') focusAt('action');
    return;
  }
  if (zone === 'action') {
    const count = $('#dpadActions').querySelectorAll('button').length;
    if (direction === 'left') focusAt(zone, Math.max(0, index - 1));
    else if (direction === 'right') focusAt(zone, Math.min(count - 1, index + 1));
    else if (direction === 'up') focusAt('grid', Math.max(0, $('#dpadGrid').children.length - DPAD_COLUMNS));
    return;
  }
  focusAt('grid');
}
function activateDpadAction(action) {
  if (action === 'space') pressDpadCharacter(' ');
  else if (action === 'backspace') pressDpadCharacter('⌫');
  else if (action === 'clear') updateDpadSearch('');
  else if (action === 'done') $('#dpad').close();
}
$('#btnDpad').onclick = () => {
  renderDpadKeyboard();
  $('#dpad').showModal();
  updateDpadFromSearch();
  focusDpadZone('grid');
};
$('#dpadClose').onclick = () => $('#dpad').close();
$('#dpadLanguages').addEventListener('click', e => {
  const button = e.target.closest('[data-dpad-layout]');
  if (button) setDpadLayout(button.dataset.dpadLayout);
});
$('#dpadPager').addEventListener('click', e => {
  const button = e.target.closest('[data-dpad-page]');
  if (!button || button.disabled) return;
  dpadPage += button.dataset.dpadPage === 'next' ? 1 : -1;
  renderDpadKeyboard();
  focusDpadZone('grid');
});
$('#dpadActions').addEventListener('click', e => {
  const button = e.target.closest('[data-dpad-action]');
  if (button) activateDpadAction(button.dataset.dpadAction);
});

['#dpad','#settings','#setlistDlg','#picker','#midiDlg','#songEditDlg','#artistMergeDlg','#languageDlg','#appConfirmDlg','#appPromptDlg'].forEach(id => {
  const dlg = $(id); if (!dlg) return;
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
});
$('#stTitle')?.addEventListener('click', () => {
  if (cur && !stageInputLocked()) openSongEdit([cur.id]);
});
$('#dpad').addEventListener('keydown', e => {
  const map = { ArrowRight: 'right', ArrowLeft: 'left', ArrowDown: 'down', ArrowUp: 'up' };
  if (map[e.key]) { e.preventDefault(); e.stopPropagation(); moveDpad(map[e.key]); }
  else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); activateDpadSelection(); }
  else if (e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); pressDpadCharacter('⌫'); }
});

/* ---------- Full backup / restore ---------- */
const BACKUP_FORMAT = 'ChordKhunKrush';
let backupBusy = false;
const backupStatus = message => { $('#backupStatus').textContent = I18n.t(message); };
const backupFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
const cleanBackupMeta = meta => {
  const clean = { ...meta };
  if (clean.type === 'text') delete clean.overlays;
  else delete clean.content;
  return clean;
};
function backupManifest(records, images, annotations) {
  const songIds = new Set(records.map(meta => String(meta.id)));
  const imageInfo = images
    .filter(({ id, blob }) => songIds.has(String(id)) && blob instanceof Blob)
    .map(({ id, blob }) => ({ songId: id, type: blob.type || 'application/octet-stream', size: blob.size }));
  const imageIds = new Set(imageInfo.map(image => String(image.songId)));
  if (records.some(meta => (meta.type === 'text') === imageIds.has(String(meta.id)))) {
    throw new Error('คลังมีไฟล์เพลงหรือเนื้อหาที่ไม่สมบูรณ์ จึงยังสำรองไม่ได้');
  }
  return {
    format: BACKUP_FORMAT,
    version: 2,
    createdAt: new Date().toISOString(),
    settings: JSON.parse(JSON.stringify(settings)),
    songs: records.map(cleanBackupMeta),
    images: imageInfo,
    annotations: annotations
      .filter(({ id, value }) => songIds.has(String(id)) && value && value.strokes?.length)
      .map(({ id, value }) => ({ songId: id, visible: settings.showFreehandNotes !== false, strokes: value.strokes }))
  };
}
async function updateBackupEstimate() {
  const output = $('#backupSize');
  if (!output) return;
  output.textContent = I18n.t('กำลังคำนวณขนาดไฟล์สำรอง...');
  try {
    const [records, images, annotations] = await Promise.all([DB.allMeta(), DB.allImages(), DB.allAnnotations()]);
    const manifest = backupManifest(records, images, annotations);
    const manifestSize = new Blob([JSON.stringify(manifest)]).size;
    const mediaSize = manifest.images.reduce((total, image) => total + image.size, 0);
    const overhead = (manifest.images.length + 1) * 160 + 22;
    output.textContent = I18n.t('ขนาดไฟล์สำรองโดยประมาณ: {size}', {
      size: formatStorageBytes(manifestSize + mediaSize + overhead)
    });
  } catch (err) {
    console.error('[Backup] Could not estimate archive size', err);
    output.textContent = I18n.t('คำนวณขนาดไฟล์สำรองไม่ได้: {error}', { error: I18n.t(err.message || String(err)) });
  }
}
function setBackupBusy(busy) {
  backupBusy = busy;
  $('#btnExport').disabled = busy;
  $('#inBackup').disabled = busy;
}
async function exportBackup() {
  if (backupBusy) return;
  setBackupBusy(true);
  let writer;
  try {
    const [records, images, annotations] = await Promise.all([DB.allMeta(), DB.allImages(), DB.allAnnotations()]);
    const manifest = backupManifest(records, images, annotations);
    const json = JSON.stringify(manifest);
    writer = new zip.ZipWriter(new zip.BlobWriter('application/zip'), { zip64: true });
    await writer.add('manifest.json', new zip.TextReader(json));
    const imagesById = new Map(images.map(image => [String(image.id), image.blob]));
    for (let i = 0; i < manifest.images.length; i++) {
      const image = manifest.images[i];
      backupStatus(I18n.t('กำลังเตรียมไฟล์สำรอง {current}/{total}', {
        current: i + 1, total: manifest.images.length || 0
      }));
      await backupFrame();
      await writer.add(`assets/${image.songId}`, new zip.BlobReader(imagesById.get(String(image.songId))), { compressionMethod: 0 });
    }
    backupStatus('กำลังสร้างไฟล์สำรอง...');
    const archive = await writer.close();
    const url = URL.createObjectURL(archive);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `ChordKhunKrush_backup_${new Date().toISOString().slice(0, 10)}.zip`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    $('#backupSize').textContent = I18n.t('ขนาดไฟล์สำรองล่าสุด: {size}', { size: formatStorageBytes(archive.size) });
    backupStatus('สำรองข้อมูลเสร็จแล้ว');
    toast('สำรองข้อมูลเสร็จแล้ว');
  } catch (err) {
    if (writer) {
      try { await writer.close(); } catch (closeError) { console.warn('[Backup] Could not close failed archive', closeError); }
    }
    console.error('[Backup] Export failed', err);
    backupStatus(I18n.t('สำรองข้อมูลไม่สำเร็จ: {error}', { error: I18n.t(err.message || String(err)) }));
    toast('สำรองข้อมูลไม่สำเร็จ');
  } finally {
    setBackupBusy(false);
    await updateBackupEstimate();
  }
}
function validateBackupSettings(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('การตั้งค่าในไฟล์สำรองไม่ถูกต้อง');
  const restored = {
    keys: { ...defaultKeys },
    theme: typeof value.theme === 'string' ? value.theme : 'night',
    wm: typeof value.wm === 'boolean' ? value.wm : true,
    midiOutId: typeof value.midiOutId === 'string' ? value.midiOutId : '',
    midiCh: Number.isInteger(value.midiCh) ? Math.min(16, Math.max(1, value.midiCh)) : CK_CONFIG.MIDI.DEFAULT_CHANNEL,
    midiAutoSend: value.midiAutoSend !== false,
    language: value.language === 'th' ? 'th' : 'en',
    activeCategory: typeof value.activeCategory === 'string' ? value.activeCategory : '',
    view: value.view === 'grid' ? 'grid' : 'list',
    setlists: [],
    activeSL: null,
    activeSet: 0
  };
  if (value.keys && typeof value.keys === 'object' && !Array.isArray(value.keys)) {
    for (const key of Object.keys(defaultKeys)) {
      if (typeof value.keys[key] === 'string') restored.keys[key] = value.keys[key];
    }
  }
  if (value.setlists != null && !Array.isArray(value.setlists)) throw new Error('รายการ Setlist ในไฟล์สำรองไม่ถูกต้อง');
  for (const list of value.setlists || []) {
    if (!list || (typeof list.id !== 'string' && !Number.isFinite(list.id)) ||
        typeof list.name !== 'string' || !Array.isArray(list.sets)) throw new Error('รายการ Setlist ในไฟล์สำรองไม่ถูกต้อง');
    const sets = list.sets.map(set => {
      if (!set || typeof set.name !== 'string' || !Array.isArray(set.sigs) || !set.sigs.every(sig => typeof sig === 'string')) {
        throw new Error('รายการ Setlist ในไฟล์สำรองไม่ถูกต้อง');
      }
      return { name: set.name, sigs: [...set.sigs] };
    });
    restored.setlists.push({ id: list.id, name: list.name, sets });
  }
  if (value.activeSL == null || typeof value.activeSL === 'string' || Number.isFinite(value.activeSL)) restored.activeSL = value.activeSL;
  if (Number.isInteger(value.activeSet) && value.activeSet >= 0) restored.activeSet = value.activeSet;
  return restored;
}
function validateBackupManifest(value) {
  if (!value || value.format !== BACKUP_FORMAT || ![1, 2].includes(value.version) ||
      !Array.isArray(value.songs) || !Array.isArray(value.images)) throw new Error('รูปแบบไฟล์สำรองไม่รองรับ');
  const ids = new Set();
  for (const song of value.songs) {
    if (!song || !Number.isSafeInteger(song.id) || song.id < 1 || ids.has(String(song.id)) ||
        typeof song.title !== 'string' || typeof song.sig !== 'string' ||
        (song.type === 'text' && typeof song.content !== 'string')) {
      throw new Error('ข้อมูลเพลงในไฟล์สำรองไม่ถูกต้อง');
    }
    ids.add(String(song.id));
  }
  const imageIds = new Set();
  let totalImageSize = 0;
  for (const image of value.images) {
    if (!image || !Number.isSafeInteger(image.songId) || !ids.has(String(image.songId)) ||
        imageIds.has(String(image.songId)) || !Number.isSafeInteger(image.size) || image.size < 0 ||
        typeof image.type !== 'string') throw new Error('ข้อมูลไฟล์เพลงในไฟล์สำรองไม่ถูกต้อง');
    imageIds.add(String(image.songId));
    totalImageSize += image.size;
    if (!Number.isSafeInteger(totalImageSize)) throw new Error('ขนาดไฟล์สำรองใหญ่เกินกว่าจะกู้คืนได้');
  }
  if (value.songs.some(song => (song.type === 'text') === imageIds.has(String(song.id)))) {
    throw new Error('ไฟล์สำรองมีไฟล์เพลงหรือเนื้อหาที่ไม่ครบ');
  }
  const imageSongIds = new Set(value.songs.filter(song => song.type !== 'text').map(song => String(song.id)));
  const annotations = value.version === 2 ? value.annotations : [];
  if (!Array.isArray(annotations)) throw new Error('รายการโน้ตในไฟล์สำรองไม่ถูกต้อง');
  const annotationIds = new Set();
  let totalPoints = 0;
  for (const note of annotations) {
    if (!note || !Number.isSafeInteger(note.songId) || !imageSongIds.has(String(note.songId)) ||
        annotationIds.has(String(note.songId)) || typeof note.visible !== 'boolean' || !Array.isArray(note.strokes)) {
      throw new Error('รายการโน้ตในไฟล์สำรองไม่ถูกต้อง');
    }
    annotationIds.add(String(note.songId));
    for (const stroke of note.strokes) {
      if (!stroke || !['pen', 'highlighter', 'eraser'].includes(stroke.tool) ||
          typeof stroke.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(stroke.color) ||
          !Number.isFinite(stroke.width) || stroke.width < 0.0001 || stroke.width > 0.5 ||
          !Array.isArray(stroke.points) || !stroke.points.length) {
        throw new Error('ข้อมูลเส้นโน้ตในไฟล์สำรองไม่ถูกต้อง');
      }
      totalPoints += stroke.points.length;
      if (totalPoints > 1000000) throw new Error('ไฟล์สำรองมีข้อมูลโน้ตมากเกินไป');
      for (const point of stroke.points) {
        if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
            point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) {
          throw new Error('ตำแหน่งเส้นโน้ตในไฟล์สำรองไม่ถูกต้อง');
        }
      }
    }
  }
  return {
    settings: validateBackupSettings(value.settings),
    songs: value.songs,
    images: value.images,
    annotations,
    imageIds,
    totalImageSize
  };
}
async function readBackup(file) {
  const reader = new zip.ZipReader(new zip.BlobReader(file), {
    strictness: 'strict',
    checkOverlappingEntry: true
  });
  try {
    const entries = await reader.getEntries();
    const entriesByName = new Map();
    for (const entry of entries) {
      if (entry.directory || entriesByName.has(entry.filename)) throw new Error('ไฟล์สำรองมีรายการซ้ำหรือไม่ถูกต้อง');
      entriesByName.set(entry.filename, entry);
    }
    const manifestEntry = entriesByName.get('manifest.json');
    if (!manifestEntry || manifestEntry.uncompressedSize > 128 * 1024 * 1024) throw new Error('ไม่พบข้อมูลสำรองที่ถูกต้อง');
    const manifestBlob = await manifestEntry.getData(new zip.BlobWriter('application/json'), { checkCrc32: true });
    const checked = validateBackupManifest(JSON.parse(await manifestBlob.text()));
    checked.manifestSize = manifestEntry.uncompressedSize;
    if (entries.length !== checked.imageIds.size + 1) throw new Error('ไฟล์สำรองมีข้อมูลไม่ครบหรือไม่รู้จัก');
    for (const image of checked.images) {
      const name = `assets/${image.songId}`;
      const entry = entriesByName.get(name);
      if (!entry || entry.uncompressedSize !== image.size) throw new Error('ไฟล์เพลงในข้อมูลสำรองไม่ครบ');
    }
    for (const name of entriesByName.keys()) {
      if (name !== 'manifest.json' && !/^assets\/[1-9]\d*$/.test(name)) throw new Error('ไฟล์สำรองมีข้อมูลที่ไม่รองรับ');
    }
    const assets = new Map();
    let completed = 0;
    for (const image of checked.images) {
      const entry = entriesByName.get(`assets/${image.songId}`);
      backupStatus(I18n.t('กำลังตรวจสอบไฟล์สำรอง {current}/{total}', {
        current: completed + 1, total: checked.images.length
      }));
      const blob = await entry.getData(new zip.BlobWriter(image.type), {
        checkCrc32: true,
        onprogress: (progress, total) => {
          if (total) backupStatus(I18n.t('กำลังตรวจสอบไฟล์สำรอง {current}/{total} · {percent}%', {
            current: completed + 1, total: checked.images.length, percent: Math.floor(progress / total * 100)
          }));
        }
      });
      if (blob.size !== image.size) throw new Error('ขนาดไฟล์ในข้อมูลสำรองไม่ตรงกัน');
      assets.set(String(image.songId), blob);
      completed++;
    }
    return { checked, assets };
  } finally {
    await reader.close();
  }
}
function validateLegacyBackup(value) {
  if (!value || value.version !== 1 || !Array.isArray(value.songs)) throw new Error('ไฟล์สำรองนี้ไม่ถูกต้อง');
  const songs = value.songs;
  for (const song of songs) {
    if (!song || typeof song.sig !== 'string' || typeof song.title !== 'string' ||
        (song.type === 'text' && typeof song.content !== 'string')) {
      throw new Error('ข้อมูลเพลงในไฟล์สำรองไม่ถูกต้อง');
    }
  }
  return { settings: validateBackupSettings(value.settings), songs };
}
function persistRestoredSettings(restored) {
  Object.keys(settings).forEach(key => delete settings[key]);
  Object.assign(settings, restored);
  settings.language = settings.language === 'th' ? 'th' : 'en';
  saveSettings();
  I18n.setLanguage(settings.language);
  updateLanguageUI();
}
async function importBackup(file) {
  if (backupBusy) return;
  setBackupBusy(true);
  try {
    if (!file || !file.size) throw new Error('เลือกไฟล์สำรองที่มีข้อมูลก่อน');
    backupStatus('กำลังตรวจสอบไฟล์สำรอง...');
    const header = (await file.slice(0, 64).text()).trimStart();
    if (header.startsWith('{')) {
      if (file.size > 128 * 1024 * 1024) throw new Error('ไฟล์สำรองมีขนาดใหญ่เกินไป');
      const legacy = validateLegacyBackup(JSON.parse(await file.text()));
      if (!await appConfirm('ไฟล์สำรองนี้เป็นรูปแบบก่อนหน้า จะนำข้อมูลที่กู้คืนได้มารวมกับคลังปัจจุบัน ต้องการดำเนินการต่อหรือไม่?')) {
        backupStatus('ยกเลิกการกู้คืนแล้ว');
        return;
      }
      const newSettings = JSON.stringify(legacy.settings);
      const oldSettings = localStorage.getItem(CK_CONFIG.STORAGE_KEY);
      localStorage.setItem(CK_CONFIG.STORAGE_KEY, newSettings);
      if (oldSettings == null) localStorage.removeItem(CK_CONFIG.STORAGE_KEY);
      else localStorage.setItem(CK_CONFIG.STORAGE_KEY, oldSettings);
      backupStatus('กำลังกู้คืนข้อมูล...');
      const updated = await DB.mergeMetadataBySig(legacy.songs);
      localStorage.setItem(CK_CONFIG.STORAGE_KEY, newSettings);
      persistRestoredSettings(legacy.settings);
      await refresh();
      $('#settings').close();
      backupStatus('กู้คืนข้อมูลเสร็จแล้ว');
      toast(I18n.t('กู้คืนข้อมูลเสร็จแล้ว · อัปเดต {count} เพลง', { count: updated }));
      return;
    }
    const { checked, assets } = await readBackup(file);
    const storage = navigator.storage;
    if (storage && typeof storage.estimate === 'function') {
      const estimate = await storage.estimate();
        const available = estimate.quota - estimate.usage;
        const required = Math.ceil((checked.totalImageSize + checked.manifestSize) * 1.05);
        if (Number.isFinite(available) && required > available) {
        throw new Error('พื้นที่ว่างในเครื่องไม่เพียงพอสำหรับกู้คืนข้อมูล');
      }
    }
    if (!await appConfirm('การกู้คืนจะแทนที่คลังเพลงและการตั้งค่าบนเครื่องนี้ด้วยข้อมูลในไฟล์สำรอง ต้องการดำเนินการต่อหรือไม่?')) {
      backupStatus('ยกเลิกการกู้คืนแล้ว');
      return;
    }
    const oldSettings = localStorage.getItem(CK_CONFIG.STORAGE_KEY);
    const newSettings = JSON.stringify(checked.settings);
    localStorage.setItem(CK_CONFIG.STORAGE_KEY, newSettings);
    if (oldSettings == null) localStorage.removeItem(CK_CONFIG.STORAGE_KEY);
    else localStorage.setItem(CK_CONFIG.STORAGE_KEY, oldSettings);
    backupStatus('กำลังกู้คืนข้อมูล...');
    const annotations = new Map(checked.annotations.map(note => [
      String(note.songId),
      { visible: note.visible, strokes: note.strokes }
    ]));
    await DB.replaceAll(checked.songs, assets, annotations);
    localStorage.setItem(CK_CONFIG.STORAGE_KEY, newSettings);
    persistRestoredSettings(checked.settings);
    await refresh();
    $('#settings').close();
    backupStatus('กู้คืนข้อมูลเสร็จแล้ว');
    toast('กู้คืนข้อมูลเสร็จแล้ว');
  } catch (err) {
    console.error('[Backup] Restore failed', err);
    const message = I18n.t('กู้คืนข้อมูลไม่สำเร็จ: {error}', { error: I18n.t(err.message || String(err)) });
    backupStatus(message);
    toast(message);
  } finally {
    setBackupBusy(false);
    $('#inBackup').value = '';
    await updateBackupEstimate();
  }
}
$('#btnExport').onclick = exportBackup;
$('#inBackup').onchange = event => {
  const file = event.target.files[0];
  if (file) importBackup(file);
};
$('#btnSettings').addEventListener('click', updateBackupEstimate);

/* ---------- Boot ---------- */
async function wipeOverlays(onlyLegacy) {
  let n = 0;
  for (const m of await DB.allMeta()) {
    const legacy = (m.overlays || []).some(o => o.base == null);
    if (onlyLegacy ? legacy : (m.overlays?.length || m.semis || m.fs || m.flat)) {
      delete m.overlays; delete m.semis; delete m.fs; delete m.flat; await DB.putMeta(m); n++;
    }
  }
  return n;
}
$('#btnWipeOv').onclick = async () => {
  if (!await appConfirm('ล้างคอร์ดที่สแกน คีย์ที่ปรับ และขนาดตัวอักษรของทุกเพลง?')) return;
  toast(I18n.t('ล้างแล้ว {count} เพลง', { count: await wipeOverlays(false) })); refresh();
};
// One-time cleanup of overlays saved by the old format
DB.open().then(async () => {
  await normalizeStoredTypes();
  if (await wipeOverlays(true)) toast('ล้างกล่องคอร์ดรูปแบบเก่าแล้ว');
  refresh();
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

$('#barToggle')?.addEventListener('click', () => $('#stage').classList.toggle('zen'));
$('#stageScrim')?.addEventListener('click', () => $('#stage').classList.add('zen'));

/* ---------- Stage: touch gestures (swipe ←→ = เปลี่ยนเพลง, swipe ↓ ที่บนสุด = กลับคลัง) ---------- */
(() => {
  const sc = $('#stageScroll'), cv = $('#stageCanvas');
  const tx = $('#stageText'), preview = $('#stagePreview');
  const previewCanvas = $('#stagePreviewCanvas'), previewText = $('#stagePreviewText');
  let sx, sy, st, sTop, swipingX = false, dismissing = false, lockingY = false;
  let gesture = 'idle', manualGesture = false, panX = 0, panY = 0, panScrollLeft = 0, panScrollTop = 0;
  let pinchDistance = 0, pinchZoom = 1;
  let previewToken = 0, previewTask = Promise.resolve(false), previewReady = false;
  let previewDirection = 0, swipeDx = 0, transitionLocked = false, previewHideTimer = null;
  const activeSlide = () => tx.hidden ? $('#stageContent') : tx;
  const touchDistance = touches => Math.hypot(
    touches[0].clientX - touches[1].clientX,
    touches[0].clientY - touches[1].clientY
  );
  const touchCenter = (touches, rect) => ({
    x: (touches[0].clientX + touches[1].clientX) / 2 - rect.left,
    y: (touches[0].clientY + touches[1].clientY) / 2 - rect.top
  });
  const pauseForManualGesture = () => {
    if (!manualGesture) {
      manualGesture = true;
      pauseAutoScrollForGesture();
    }
  };
  const clearPreview = () => {
    preview.hidden = true;
    previewCanvas.hidden = true; previewCanvas.width = 0; previewCanvas.height = 0;
    previewCanvas.style.width = ''; previewCanvas.style.height = '';
    previewText.hidden = true; previewText.textContent = '';
    previewText.style.width = '';
    $('#stagePreviewContent').style.width = ''; $('#stagePreviewContent').style.height = '';
    preview.style.left = '100%'; preview.style.transform = '';
  };
  const resetSwipe = (animate = true) => {
    clearTimeout(previewHideTimer);
    const hadPreview = !preview.hidden;
    const token = ++previewToken;
    [$('#stageContent'), cv, tx, preview].forEach(el => el.classList.toggle('anim', animate));
    $('#stageContent').style.transform = '';
    tx.style.transform = '';
    cv.style.opacity = '';
    preview.style.transform = '';
    previewTask = Promise.resolve(false); previewReady = false;
    previewDirection = 0; swipeDx = 0;
    if (animate && hadPreview) {
      previewHideTimer = setTimeout(() => {
        if (token === previewToken) clearPreview();
      }, 260);
    } else clearPreview();
  };
  const preparePreview = direction => {
    clearTimeout(previewHideTimer);
    const token = ++previewToken, meta = adjacentSong(direction);
    previewReady = false; previewDirection = direction;
    previewTask = Promise.resolve(false);
    clearPreview();
    preview.style.left = direction > 0 ? '100%' : '-100%';
    if (!meta) return;
    previewTask = (async () => {
      const exact = meta.id != null ? (await DB.meta(meta.id)) || meta : meta;
      if (token !== previewToken) return false;
      if (exact.type === 'text') {
        DocTools.renderTextStage(exact, previewText, settings.theme);
        previewText.style.width = '100%';
        previewText.hidden = false;
        previewCanvas.hidden = true;
      } else {
        const blob = await DB.image(exact.id);
        if (!blob) throw new Error('ไม่พบไฟล์ภาพของเพลงถัดไป');
        const bmp = await CanvasEngine.load(blob);
        try {
          if (token !== previewToken) return false;
          CanvasEngine.render(bmp, previewCanvas, settings.theme);
          if (typeof drawOverlays === 'function') drawOverlays(previewCanvas.getContext('2d'), exact);
          fitPreviewImage();
          previewCanvas.hidden = false;
          previewText.hidden = true;
        } finally { bmp.close(); }
      }
      if (token !== previewToken) return false;
      preview.hidden = false;
      preview.style.transform = `translateX(${swipeDx}px)`;
      return true;
    })().then(ready => {
      if (token === previewToken) previewReady = ready;
      return ready;
    }).catch(err => {
      if (token === previewToken) {
        console.error('[Stage] Swipe preview failed', err);
        toast(I18n.t('โหลดตัวอย่างไฟล์ไม่สำเร็จ: {error}', { error: I18n.t(err.message || String(err)) }));
      }
      return false;
    });
  };
  const waitForTransition = element => new Promise(resolve => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true; clearTimeout(timer);
      element.removeEventListener('transitionend', onEnd);
      resolve();
    };
    const onEnd = event => {
      if (event.target === element && event.propertyName === 'transform') finish();
    };
    const timer = setTimeout(finish, 300);
    element.addEventListener('transitionend', onEnd);
  });
  sc.addEventListener('touchstart', e => {
    if (transitionLocked) { sx = null; gesture = 'idle'; return; }
    resetSwipe(false);
    if (stageInputLocked()) {
      showStrip();
      sx = null; gesture = 'idle'; swipingX = false; dismissing = false; lockingY = false;
      return;
    }
    showStrip();
    if (e.touches.length >= 2 && curBmp) {
      gesture = 'pinch'; sx = null; swipingX = false; dismissing = false; lockingY = false;
      pinchDistance = touchDistance(e.touches); pinchZoom = stageZoom;
      pauseForManualGesture();
      return;
    }
    if (e.touches.length !== 1) { sx = null; gesture = 'idle'; swipingX = false; dismissing = false; lockingY = false; return; }
    if (curBmp && stageZoom > 1) {
      const touch = e.touches[0];
      gesture = 'pan'; sx = null; panX = touch.clientX; panY = touch.clientY;
      panScrollLeft = sc.scrollLeft; panScrollTop = sc.scrollTop;
      return;
    }
    gesture = 'swipe'; manualGesture = false;
    sx = e.touches[0].clientX; sy = e.touches[0].clientY;
    st = Date.now(); sTop = sc.scrollTop; swipingX = false; dismissing = false; lockingY = false;
  }, { passive: true });
  sc.addEventListener('click', () => {
    showStrip();
  });
  const SW = CK_CONFIG.SWIPE;
  sc.addEventListener('touchmove', e => {
    if (gesture === 'pinch' && e.touches.length >= 2 && curBmp) {
      const rect = sc.getBoundingClientRect(), focus = touchCenter(e.touches, rect);
      setStageZoom(pinchZoom * touchDistance(e.touches) / Math.max(1, pinchDistance), focus.x, focus.y);
      if (e.cancelable) e.preventDefault();
      return;
    }
    if (gesture === 'pan' && e.touches.length === 1) {
      const touch = e.touches[0];
      if (Math.abs(touch.clientX - panX) > 2 || Math.abs(touch.clientY - panY) > 2) pauseForManualGesture();
      sc.scrollLeft = panScrollLeft - (touch.clientX - panX);
      sc.scrollTop = panScrollTop - (touch.clientY - panY);
      if (e.cancelable) e.preventDefault();
      return;
    }
    if (gesture !== 'swipe') return;
    if (sx == null || e.touches.length !== 1 || stageInputLocked()) return;
    const dx = e.touches[0].clientX - sx, dy = e.touches[0].clientY - sy;
    const ax = Math.abs(dx);
    if (ax > 4 || Math.abs(dy) > 4) pauseForManualGesture();
    if (dismissing || lockingY) {
      if (sTop <= 1 && dy > SW.START_Y && dy > ax * SW.COMMIT_RATIO_Y) dismissing = true;
      if (e.cancelable) e.preventDefault();
      return;
    }
    if (!swipingX && Math.abs(dx) > SW.START_DX && Math.abs(dx) > Math.abs(dy) * SW.RATIO_X) swipingX = true;
    if (swipingX) {
      swipeDx = dx;
      const direction = dx < 0 ? 1 : -1;
      if (direction !== previewDirection) preparePreview(direction);
      const hasNeighbor = !!adjacentSong(direction);
      const visualDx = hasNeighbor ? (previewReady ? dx : dx * SW.DRAG_FACTOR) : dx * SW.DRAG_FACTOR;
      activeSlide().style.transform = `translateX(${visualDx}px)`;
      if (previewReady && previewDirection === direction) preview.style.transform = `translateX(${dx}px)`;
    }
    const verticalSwipe = Math.abs(dy) > SW.LOCK_Y && Math.abs(dy) > ax * SW.COMMIT_RATIO_Y;
    if (verticalSwipe) {
      const contentFits = sc.scrollHeight <= sc.clientHeight + 1;
      const atTop = sc.scrollTop <= 1;
      const atBottom = sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 1;
      const downwardAtStart = dy > SW.START_Y && sTop <= 1;
      if (downwardAtStart) dismissing = true;
      if (contentFits || downwardAtStart || (dy > 0 && atTop) || (dy < 0 && atBottom)) {
        lockingY = true;
        if (e.cancelable) e.preventDefault();
      }
    }
  }, { passive: false });
  sc.addEventListener('touchcancel', () => {
    sx = null; gesture = 'idle'; swipingX = false; dismissing = false; lockingY = false;
    resetSwipe(true); resumeAutoScrollAfterGesture(); manualGesture = false;
  }, { passive: true });
  sc.addEventListener('touchend', async e => {
    if (gesture === 'pinch') {
      if (e.touches.length === 1) {
        const touch = e.touches[0];
        gesture = 'pan'; panX = touch.clientX; panY = touch.clientY;
        panScrollLeft = sc.scrollLeft; panScrollTop = sc.scrollTop;
        return;
      }
      if (e.touches.length > 1) return;
      gesture = 'idle'; resumeAutoScrollAfterGesture(); manualGesture = false;
      return;
    }
    if (gesture === 'pan') {
      if (e.touches.length) return;
      gesture = 'idle'; resumeAutoScrollAfterGesture(); manualGesture = false;
      return;
    }
    if (gesture !== 'swipe') return;
    if (sx == null) return;
    const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    const elapsed = Date.now() - st, wasSwipingX = swipingX, wasDismissing = dismissing;
    sx = null; gesture = 'idle'; swipingX = false; dismissing = false; lockingY = false;
    if (stageInputLocked()) { resetSwipe(false); return; }
    resumeAutoScrollAfterGesture(); manualGesture = false;
    const ax = Math.abs(dx), ay = Math.abs(dy);
    /* ปัดซ้าย = เพลงถัดไป, ปัดขวา = เพลงก่อนหน้า */
    if ((wasSwipingX || elapsed <= SW.MAX_MS_X) && ax > SW.COMMIT_X && ax > ay * SW.COMMIT_RATIO_X) {
      const direction = dx < 0 ? 1 : -1;
      if (adjacentSong(direction)) {
        if (previewDirection !== direction) preparePreview(direction);
        transitionLocked = true;
        const token = previewToken;
        const ready = await previewTask;
        if (token !== previewToken || $('#stage').hidden) {
          resetSwipe(false);
          transitionLocked = false;
          return;
        }
        if (ready) {
          const active = activeSlide(), offset = direction > 0 ? -sc.clientWidth : sc.clientWidth;
          active.classList.add('anim'); preview.classList.add('anim');
          active.style.transform = `translateX(${offset}px)`;
          preview.style.transform = `translateX(${offset}px)`;
          await waitForTransition(active);
          if (token === previewToken && !$('#stage').hidden) {
            try { await go(direction); }
            catch (err) {
              console.error('[Stage] Swipe navigation failed', err);
              toast(I18n.t('เปิดเพลงไม่สำเร็จ: {error}', { error: I18n.t(err.message || String(err)) }));
            }
          }
          resetSwipe(false);
          transitionLocked = false;
        } else {
          resetSwipe(true);
          try { await go(direction); }
          catch (err) {
            console.error('[Stage] Swipe navigation failed', err);
            toast(I18n.t('เปิดเพลงไม่สำเร็จ: {error}', { error: I18n.t(err.message || String(err)) }));
          }
          transitionLocked = false;
        }
      } else {
        resetSwipe(true);
        go(direction);
      }
      return;
    }
    resetSwipe(true);
    /* ปัดลง: กลับคลัง ถ้าเลื่อนถึงบนสุดแล้ว หรือเนื้อหาพอดีหน้าจอ */
    if (wasDismissing && elapsed <= SW.MAX_MS_Y && dy > SW.COMMIT_Y && ay > ax * SW.COMMIT_RATIO_Y) {
      if (e.cancelable) e.preventDefault();
      closeStage();
    }
  }, { passive: false });
})();
