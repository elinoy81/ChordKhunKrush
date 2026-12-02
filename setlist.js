'use strict';
/* Phase 2: setlists with sets (Set 1-2-3), key summary bar, Live Queue. Songs are referenced by sig so backups restore across devices. */
settings.setlists ||= [];
const SL = () => settings.setlists.find(l => l.id === settings.activeSL) || settings.setlists[0];
const bySig = sig => songs.find(s => s.sig === sig);
const activeSet = () => { const l = SL(); return l && (l.sets[settings.activeSet] || l.sets[0]); };

function newSetlist(name) {
  const l = { id: Date.now(), name, sets: [{ name: 'Set 1', sigs: [] }] };
  settings.setlists.push(l); settings.activeSL = l.id; settings.activeSet = 0; saveSettings(); return l;
}
function addToSetlist(sig) {
  if (!SL()) newSetlist('Setlist 1');
  activeSet().sigs.push(sig); saveSettings();
  const s = bySig(sig);
  toast(I18n.t('เพิ่ม "{title}" → {setlist} / {set}', {
    title: s ? s.title : '', setlist: SL().name, set: activeSet().name
  }));
}
function renderSetlist() {
  const sl = $('#slSelect'); sl.textContent = '';
  settings.setlists.forEach(l => sl.add(new Option(l.name, l.id)));
  const l = SL(); if (!l) { $('#slSets').textContent = ''; $('#slSongs').textContent = I18n.t('ยังไม่มี Setlist — กด "สร้างใหม่" หรือกด + ที่เพลง'); $('#slKeys').textContent = ''; return; }
  sl.value = l.id;
  const tabs = $('#slSets'); tabs.textContent = '';
  l.sets.forEach((s, i) => { const b = document.createElement('button'); b.textContent = s.name; b.classList.toggle('on', s === activeSet());
    b.onclick = () => { settings.activeSet = i; saveSettings(); renderSetlist(); }; tabs.append(b); });
  const add = document.createElement('button'); add.textContent = I18n.t('+ เซ็ต');
  add.onclick = () => { l.sets.push({ name: `Set ${l.sets.length + 1}`, sigs: [] }); settings.activeSet = l.sets.length - 1; saveSettings(); renderSetlist(); };
  tabs.append(add);
  const set = activeSet(), ul = $('#slSongs'); ul.textContent = '';
  const keys = [];
  set.sigs.forEach((sig, i) => {
    const m = bySig(sig); if (!m) return;
    const k = (typeof shownKey === 'function' && shownKey(m)) || '—'; keys.push(k);
    const li = document.createElement('li');
    const t = document.createElement('span'); t.className = 't'; t.textContent = m.title;
    t.onclick = () => play(set.sigs.map(bySig).filter(Boolean), set.sigs.slice(0, i).filter(bySig).length);
    const chip = document.createElement('span'); chip.className = 'chip'; chip.textContent = k;
    const mk = (txt, fn) => { const b = document.createElement('button'); b.textContent = txt; b.onclick = fn; return b; };
    const move = d => () => { const j = i + d; if (j < 0 || j >= set.sigs.length) return; [set.sigs[i], set.sigs[j]] = [set.sigs[j], set.sigs[i]]; saveSettings(); renderSetlist(); };
    li.append(t, chip, mk('↑', move(-1)), mk('↓', move(1)), mk('✕', () => { set.sigs.splice(i, 1); saveSettings(); renderSetlist(); }));
    ul.append(li);
  });
  $('#slKeys').textContent = keys.length
    ? I18n.t('คีย์ต่อเนื่อง: {keys}', { keys: keys.join(' → ') })
    : I18n.t('เซ็ตนี้ยังว่าง');
}
function play(list, start = 0) { if (!list.length) return toast('ไม่มีเพลง'); $('#setlistDlg').close(); openStage(start, list); }

$('#btnSetlist').onclick = () => { renderSetlist(); $('#setlistDlg').showModal(); };
$('#slClose').onclick = () => $('#setlistDlg').close();
$('#slSelect').onchange = e => { settings.activeSL = +e.target.value; settings.activeSet = 0; saveSettings(); renderSetlist(); };
$('#slNew').onclick = async () => {
  const name = await appPrompt({
    title: 'สร้าง Setlist',
    label: 'ชื่อ',
    placeholder: 'ชื่อ Setlist (เช่น งานแต่ง 25 ธ.ค.)'
  });
  if (name && name.trim()) { newSetlist(name.trim()); renderSetlist(); }
};
$('#slDel').onclick = async () => {
  const l = SL();
  if (l && await appConfirm(I18n.t('ลบ "{name}"?', { name: l.name }))) {
    settings.setlists = settings.setlists.filter(x => x !== l); settings.activeSL = null; saveSettings(); renderSetlist();
  }
};
$('#slPlaySet').onclick = () => play((activeSet()?.sigs || []).map(bySig).filter(Boolean));
$('#slPlayAll').onclick = () => play((SL()?.sets || []).flatMap(s => s.sigs).map(bySig).filter(Boolean));
