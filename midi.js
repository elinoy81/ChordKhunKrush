'use strict';
/**
 * Hybrid Web MIDI Engine (Phase 3):
 * - MIDI In: Note On, Control Change, Program Change -> action codes for Foot Switch / Learn
 * - MIDI Out: Bank Select (CC 0 / CC 32), Program Change, Control Change per song
 * - MIDI Clock: 24 PPQN lookahead scheduler using DOMHighResTimeStamp for low jitter
 */
const MidiEngine = (() => {
  const CFG = CK_CONFIG.MIDI;
  let access = null;
  let onCodeCb = null;
  let onStateCb = null;
  let clockTimer = null;
  let nextTickTime = 0;
  let currentBpm = CFG.BPM_DEFAULT;
  let clockRunning = false;
  let getOutId = () => '';
  let getDefaultCh = () => CFG.DEFAULT_CHANNEL;

  const clampBpm = v => Math.min(CFG.BPM_MAX, Math.max(CFG.BPM_MIN, Math.round(Number(v) || CFG.BPM_DEFAULT)));
  const clampCh = v => Math.min(16, Math.max(1, Math.round(Number(v) || CFG.DEFAULT_CHANNEL)));
  const clampByte = v => Math.min(127, Math.max(0, Math.round(Number(v) || 0)));

  function handleMessage(m) {
    const data = m.data;
    if (!data || !data.length) return;
    const st = data[0];
    if (st >= 0xf8) return; // Ignore real-time clock/active sensing on input
    const type = st & 0xf0;
    const d1 = data[1] ?? 0;
    const d2 = data[2] ?? 0;
    if ((type === 0x90 && d2 > 0) || (type === 0xb0 && d2 > 0) || type === 0xc0) {
      if (onCodeCb) onCodeCb(`MIDI:${type.toString(16)}:${d1}`, data);
    }
  }

  function bindInputs() {
    if (!access) return;
    access.inputs.forEach(inp => { inp.onmidimessage = handleMessage; });
  }

  async function connect(silent = false) {
    if (!navigator.requestMIDIAccess) {
      return { ok: false, reason: 'unsupported' };
    }
    try {
      access = await navigator.requestMIDIAccess({ sysex: false });
      bindInputs();
      access.onstatechange = () => {
        bindInputs();
        if (onStateCb) onStateCb(status());
      };
      const st = status();
      if (onStateCb) onStateCb(st);
      return { ok: true, ...st };
    } catch (err) {
      if (!silent) return { ok: false, reason: err?.message || 'denied' };
      return { ok: false, reason: 'silent-skip' };
    }
  }

  async function init(opts = {}) {
    onCodeCb = opts.onCode || null;
    onStateCb = opts.onState || null;
    if (opts.getOutId) getOutId = opts.getOutId;
    if (opts.getDefaultCh) getDefaultCh = opts.getDefaultCh;

    if (!navigator.requestMIDIAccess) return;
    try {
      const perm = await navigator.permissions?.query({ name: 'midi' });
      if (perm && perm.state === 'granted') await connect(true);
    } catch {
      // Safari / browsers without permissions.query('midi') will connect on user click
    }
  }

  function getInputs() {
    if (!access) return [];
    return [...access.inputs.values()].map(i => ({ id: i.id, name: i.name || 'MIDI In', manufacturer: i.manufacturer || '' }));
  }

  function getOutputs() {
    if (!access) return [];
    return [...access.outputs.values()].map(o => ({ id: o.id, name: o.name || 'MIDI Out', manufacturer: o.manufacturer || '' }));
  }

  function status() {
    return {
      supported: !!navigator.requestMIDIAccess,
      connected: !!access,
      inputs: getInputs(),
      outputs: getOutputs(),
      clockRunning,
      bpm: currentBpm
    };
  }

  function resolveOutput() {
    if (!access) return null;
    const id = getOutId();
    if (!id) return null;
    if (id === 'auto') return access.outputs.values().next().value || null;
    return access.outputs.get(id) || null;
  }

  function sendRaw(bytes, timestamp) {
    const out = resolveOutput();
    if (!out) return false;
    try {
      timestamp != null ? out.send(bytes, timestamp) : out.send(bytes);
      return true;
    } catch {
      return false;
    }
  }

  function sendCC(cc, val, ch = getDefaultCh()) {
    const c = (clampCh(ch) - 1) & 0x0f;
    return sendRaw([0xb0 | c, clampByte(cc), clampByte(val)]);
  }

  function sendPC(pc, ch = getDefaultCh(), bankMsb = null, bankLsb = null) {
    const c = (clampCh(ch) - 1) & 0x0f;
    if (bankMsb !== null && bankMsb !== '' && !Number.isNaN(Number(bankMsb))) {
      sendRaw([0xb0 | c, 0, clampByte(bankMsb)]);
    }
    if (bankLsb !== null && bankLsb !== '' && !Number.isNaN(Number(bankLsb))) {
      sendRaw([0xb0 | c, 32, clampByte(bankLsb)]);
    }
    return sendRaw([0xc0 | c, clampByte(pc)]);
  }

  function sendSong(meta) {
    const cfg = meta?.midi;
    if (!cfg) return false;
    if (cfg.bpm) setBpm(cfg.bpm);
    const ch = cfg.ch || getDefaultCh();
    let sent = false;
    if (cfg.pc !== undefined && cfg.pc !== null && cfg.pc !== '') {
      sent = sendPC(cfg.pc, ch, cfg.bankMsb ?? null, cfg.bankLsb ?? null) || sent;
    }
    if (Array.isArray(cfg.cc)) {
      for (const item of cfg.cc) {
        if (item && item.cc != null) sent = sendCC(item.cc, item.val ?? 0, ch) || sent;
      }
    }
    return sent;
  }

  /* ---------- MIDI Clock (24 PPQN Lookahead Scheduler) ---------- */
  function tickInterval() {
    return 60000 / (currentBpm * CFG.CLOCK_PPQN);
  }

  function scheduleClock() {
    if (!clockRunning) return;
    const out = resolveOutput();
    if (!out) { stopClock(); return; }
    const horizon = performance.now() + CFG.CLOCK_SCHEDULE_MS;
    const step = tickInterval();
    while (nextTickTime <= horizon) {
      try { out.send([0xf8], nextTickTime); } catch { stopClock(); return; }
      nextTickTime += step;
    }
  }

  function startClock(bpm) {
    if (bpm != null) currentBpm = clampBpm(bpm);
    const out = resolveOutput();
    if (!out) return false;
    if (clockRunning) stopClock();
    const now = performance.now();
    try { out.send([0xfa], now); } catch { return false; }
    clockRunning = true;
    nextTickTime = now;
    scheduleClock();
    clockTimer = setInterval(scheduleClock, CFG.CLOCK_LOOKAHEAD_MS);
    if (onStateCb) onStateCb(status());
    return true;
  }

  function stopClock() {
    if (clockTimer) { clearInterval(clockTimer); clockTimer = null; }
    if (clockRunning) {
      clockRunning = false;
      sendRaw([0xfc], performance.now());
      if (onStateCb) onStateCb(status());
    }
  }

  function toggleClock(bpm) {
    if (clockRunning) { stopClock(); return false; }
    return startClock(bpm);
  }

  function setBpm(bpm) {
    currentBpm = clampBpm(bpm);
    if (onStateCb) onStateCb(status());
    return currentBpm;
  }

  return {
    init,
    connect,
    status,
    getInputs,
    getOutputs,
    sendCC,
    sendPC,
    sendSong,
    startClock,
    stopClock,
    toggleClock,
    setBpm,
    isClockRunning: () => clockRunning,
    getBpm: () => currentBpm
  };
})();
