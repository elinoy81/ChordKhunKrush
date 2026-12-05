'use strict';
/* Song metadata editor: single + batch, artist autocomplete. Opens via openSongEdit(ids). */
(() => {
  let editIds = [];
  let acItems = [], acIdx = -1;

  const dlg = $('#songEditDlg');
  const iTitle = $('#seTitle'), iArtist = $('#seArtist'), iFeat = $('#seFeat'), iCategory = $('#seCategory');
  const acList = $('#seArtistAc');
  const mergeDlg = $('#artistMergeDlg');
  const mergeSources = $('#artistMergeSources');
  const mergeTarget = $('#artistMergeTarget');
  const mergeSave = $('#artistMergeSave');
  const artistKey = name => normText(name).toLocaleLowerCase();

  /* ---------- Autocomplete ---------- */
  function artistCounts() {
    const m = new Map();
    for (const s of songs) {
      const a = normText(s.artist);
      if (a) m.set(a, (m.get(a) || 0) + 1);
    }
    return m;
  }
  function hideAc() { acList.hidden = true; acItems = []; acIdx = -1; }
  function renderAc() {
    const q = normText(iArtist.value).toLowerCase();
    const all = [...artistCounts()].sort((a, b) => a[0].localeCompare(b[0], 'th'));
    acItems = all.filter(([n]) => n.toLowerCase().includes(q) && n.toLowerCase() !== q).slice(0, 30);
    acList.textContent = '';
    if (!acItems.length) { hideAc(); return; }
    acItems.forEach(([name, n], i) => {
      const li = document.createElement('li');
      const sp = document.createElement('span'); sp.textContent = name;
      const sm = document.createElement('small'); sm.textContent = I18n.t('{count} เพลง', { count: n });
      li.append(sp, sm);
      li.onpointerdown = e => { e.preventDefault(); pickAc(i); };
      acList.append(li);
    });
    acIdx = -1; acList.hidden = false;
  }
  function pickAc(i) {
    if (!acItems[i]) return;
    iArtist.value = acItems[i][0];
    hideAc();
  }
  function moveAc(d) {
    if (acList.hidden || !acItems.length) return;
    acIdx = (acIdx + d + acItems.length) % acItems.length;
    [...acList.children].forEach((li, i) => li.classList.toggle('on', i === acIdx));
    acList.children[acIdx]?.scrollIntoView({ block: 'nearest' });
  }
  iArtist.addEventListener('input', renderAc);
  iArtist.addEventListener('focus', renderAc);
  iArtist.addEventListener('blur', () => setTimeout(hideAc, 120));
  iArtist.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); moveAc(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); moveAc(-1); }
    else if (e.key === 'Enter' && !acList.hidden && acIdx >= 0) { e.preventDefault(); e.stopPropagation(); pickAc(acIdx); }
    else if (e.key === 'Escape' && !acList.hidden) { e.preventDefault(); e.stopPropagation(); hideAc(); }
  });

  /* ---------- Merge artist names ---------- */
  function updateMergePreview() {
    const target = normText(mergeTarget.value);
    const targetKey = artistKey(target);
    const checks = [...mergeSources.querySelectorAll('input[type=checkbox]')];
    for (const cb of checks) {
      const isTarget = artistKey(cb.dataset.artist) === targetKey;
      cb.disabled = !target || isTarget;
      if (isTarget) cb.checked = false;
    }

    const selected = checks.filter(cb => cb.checked && !cb.disabled).map(cb => cb.dataset.artist);
    const sourceKeys = new Set(selected.map(artistKey));
    const count = songs.filter(s => sourceKeys.has(artistKey(s.artist))).length;
    mergeSave.disabled = !target || selected.length === 0 || count === 0;
    $('#artistMergePreview').textContent = !artistCounts().size
      ? I18n.t('ยังไม่มีชื่อศิลปินในคลัง')
      : !target
        ? I18n.t('เลือกชื่อศิลปินปลายทาง')
        : !selected.length
          ? I18n.t('เลือกชื่อศิลปินต้นทางอย่างน้อยหนึ่งชื่อ')
          : I18n.t('จะรวม {selected} ชื่อ เข้ากับ "{target}" รวม {count} เพลง', {
            selected: selected.length, target, count
          });
  }

  function openArtistMerge() {
    const counts = [...artistCounts()].sort((a, b) => a[0].localeCompare(b[0], 'th'));
    mergeTarget.textContent = '';
    mergeTarget.add(new Option(I18n.t('เลือกชื่อปลายทาง'), ''));
    counts.forEach(([name, count]) => mergeTarget.add(new Option(`${name} (${I18n.t('{count} เพลง', { count })})`, name)));

    mergeSources.textContent = '';
    counts.forEach(([name, count]) => {
      const li = document.createElement('li');
      const label = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.dataset.artist = name;
      const text = document.createElement('span');
      text.textContent = name;
      const amount = document.createElement('small');
      amount.textContent = I18n.t('{count} เพลง', { count });
      cb.addEventListener('change', updateMergePreview);
      label.append(cb, text, amount);
      li.append(label);
      mergeSources.append(li);
    });
    updateMergePreview();
    mergeDlg.showModal();
  }

  $('#btnMergeArtists').onclick = openArtistMerge;
  mergeTarget.addEventListener('change', updateMergePreview);
  $('#artistMergeCancel').onclick = () => mergeDlg.close();
  mergeSave.onclick = async () => {
    const target = normText(mergeTarget.value);
    const sourceNames = [...mergeSources.querySelectorAll('input[type=checkbox]:checked')]
      .filter(cb => !cb.disabled)
      .map(cb => cb.dataset.artist);
    const sourceKeys = new Set(sourceNames.map(artistKey));
    const affected = songs.filter(s => sourceKeys.has(artistKey(s.artist))).length;
    if (!target || !sourceNames.length || !affected) return updateMergePreview();
    if (!await appConfirm(I18n.t('รวม {selected} ชื่อศิลปินเป็น "{target}" ใน {count} เพลง? ข้อมูล feat. จะคงเดิม แต่แยกชื่อเดิมกลับไม่ได้หากไม่มีข้อมูลสำรอง', {
      selected: sourceNames.length, target, count: affected
    }))) return;

    mergeSave.disabled = true;
    try {
      const updated = await DB.mergeArtists(sourceNames, target);
      if (!updated) {
        mergeDlg.close();
        toast('ไม่พบเพลงที่ต้องอัปเดต');
        await refresh();
        return;
      }

      const copies = [cur, ...(nav?.list || []), ...(nav?.inserts || [])].filter(Boolean);
      const currentWasMerged = !!cur && sourceKeys.has(artistKey(cur.artist));
      for (const song of copies) {
        if (sourceKeys.has(artistKey(song.artist))) song.artist = target;
      }
      mergeDlg.close();
      try {
        await refresh();
      } catch (err) {
        console.error('[Artists] Merge succeeded but library refresh failed', err);
        toast(I18n.t('รวมชื่อแล้ว {count} เพลง แต่รีเฟรชคลังไม่สำเร็จ: {error}', {
          count: updated, error: I18n.t(err.message || String(err))
        }));
        return;
      }
      if (currentWasMerged) {
        $('#stTitle').textContent = `${cur.title}${cur.artist ? ' — ' + cur.artist : ''}`;
      }
      toast(I18n.t('รวมชื่อศิลปินแล้ว {count} เพลง', { count: updated }));
    } catch (err) {
      console.error('[Artists] Merge failed', { sourceNames, target, error: err }, err);
      toast(I18n.t('รวมชื่อศิลปินไม่สำเร็จ: {error}', {
        error: `${err.name || 'Error'}: ${I18n.t(err.message || String(err))}`
      }));
    } finally {
      mergeSave.disabled = false;
      updateMergePreview();
    }
  };

    /* ---------- Open dialog ---------- */
  window.openSongEdit = function (ids) {
    editIds = [...ids];
    if (!editIds.length) return;
    const batch = editIds.length > 1;
    hideAc();
    $('#seTitleWrap').hidden = batch;
    $('#seFeatWrap').hidden = batch;
    $('#seBatchClearWrap').hidden = !batch;
    $('#seBatchClear').checked = false;
    iArtist.disabled = false;

    const catList = $('#seCategoryList');
    if (catList) {
      catList.textContent = '';
      const cats = [...new Set(songs.map(s => normText(s.category)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'th'));
      cats.forEach(c => { const o = document.createElement('option'); o.value = c; catList.append(o); });
    }

    if (batch) {
      $('#seHeading').textContent = I18n.t('ตั้งศิลปิน {count} เพลง', { count: editIds.length });
      $('#seFile').textContent = '';
      iArtist.value = '';
      iArtist.placeholder = I18n.t('ชื่อศิลปินที่จะใส่ให้ทุกเพลงที่เลือก');
      if (iCategory) iCategory.value = '';
    } else {
      const m = songs.find(s => s.id === editIds[0]) || (cur && cur.id === editIds[0] ? cur : null);
      if (!m) return toast('ไม่พบเพลง');

      // If single text song in stage, allow editing lyrics text
      if (m.type === 'text' && !batch) {
        return openTextEdit(m);
      }

      $('#seHeading').textContent = I18n.t('แก้ไขข้อมูลเพลง');
      $('#seFile').textContent = (m.sig || '').split('|')[0];
      iTitle.value = m.title || '';
      iArtist.value = m.artist || '';
      iArtist.placeholder = I18n.t('ชื่อศิลปิน (พิมพ์เพื่อค้นหาที่มีอยู่)');
      iFeat.value = m.feat || '';
      if (iCategory) iCategory.value = m.category || '';
    }
    dlg.showModal();
    (batch ? iArtist : iTitle).blur();
  };

  window.openTextEdit = openTextEdit;

  /* ---------- Text Song Content Editor ---------- */
  function openTextEdit(meta) {
    const tdlg = $('#textEditDlg');
    const area = $('#teContent');
    if (!tdlg || !area) return;
    area.value = meta.content || '';
    $('#teCancel').onclick = () => tdlg.close();
    $('#teSave').onclick = async () => {
      const all = await DB.allMeta();
      const stored = all.find(m => m.id === meta.id);
      if (!stored) return toast('ไม่พบเพลง');
      stored.type = 'text';
      stored.content = area.value;
      delete stored.overlays;
      const parsed = DocTools.parseDirectives(stored.content);
      if (parsed.title) stored.title = parsed.title;
      if (parsed.artist) stored.artist = parsed.artist;
      await DB.putMeta(stored);
      await DB.putThumb(stored.id, await DocTools.makeTextThumb(stored));
      Object.assign(meta, stored);
      tdlg.close();
      toast('บันทึกเนื้อเพลงและคอร์ดแล้ว');
      if (cur && cur.id === meta.id) paint();
      refresh();
    };
    tdlg.showModal();
  }

  $('#seBatchClear').addEventListener('change', e => { iArtist.disabled = e.target.checked; });

  $('#seSwap').onclick = () => {
    const t = iTitle.value; iTitle.value = iArtist.value; iArtist.value = t;
    hideAc();
  };

  $('#seCancel').onclick = () => { hideAc(); dlg.close(); };

  /* ---------- Save ---------- */
  async function save() {
    const batch = editIds.length > 1;
    const all = await DB.allMeta();
    const byId = new Map(all.map(m => [m.id, m]));

    let title, artist, feat, category = '', clear = false;
    category = iCategory ? normText(iCategory.value) : '';
    if (batch) {
      clear = $('#seBatchClear').checked;
      artist = normText(iArtist.value);
      if (!clear && !artist && !category) return toast('กรอกชื่อศิลปิน หมวดหมู่ หรือติ๊กล้างชื่อศิลปิน');
    } else {
      title = normText(iTitle.value);
      artist = normText(iArtist.value);
      feat = normText(iFeat.value);
      if (!title) return toast('ชื่อเพลงห้ามว่าง');
    }

    for (const id of editIds) {
      const m = byId.get(id);
      if (!m) continue;
      if (batch) {
        if (clear) { delete m.artist; delete m.feat; }
        else if (artist) m.artist = artist;
        if (category) m.category = category;
      } else {
        m.title = title;
        if (artist) m.artist = artist; else delete m.artist;
        if (feat) m.feat = feat; else delete m.feat;
        if (category) m.category = category; else delete m.category;
      }
      await DB.putMeta(m);

      // sync in-memory copies so a later putMeta(cur) does not overwrite with stale data
      const copies = [cur, ...(nav?.list || []), ...(nav?.inserts || [])].filter(x => x && x.id === id);
      for (const c of copies) {
        c.title = m.title;
        if (m.artist) c.artist = m.artist; else delete c.artist;
        if (m.feat) c.feat = m.feat; else delete c.feat;
        if (m.category) c.category = m.category; else delete c.category;
      }
    }

    hideAc();
    dlg.close();
    toast(batch ? I18n.t('อัปเดต {count} เพลงแล้ว', { count: editIds.length }) : 'บันทึกข้อมูลเพลงแล้ว');
    if (cur && editIds.includes(cur.id)) {
      $('#stTitle').textContent = `${cur.title}${cur.artist ? ' — ' + cur.artist : ''}`;
    }
    if (typeof selMode !== 'undefined' && selMode) setSel(false);
    await refresh();
  }
  $('#seSave').onclick = save;
  [iTitle, iFeat].forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); save(); } }));

  /* ---------- Library selection bar: แก้ไข / ตั้งศิลปิน ---------- */
  $('#selEdit').onclick = () => {
    if (!selected.size) return toast('ยังไม่ได้เลือกเพลง');
    openSongEdit([...selected]);
  };
})();