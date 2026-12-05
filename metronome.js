'use strict';
const Metronome = (() => {
  const CFG = CK_CONFIG.METRONOME;
  const MIDI_CFG = CK_CONFIG.MIDI;
  let context = null;
  let scheduleTimer = null;
  let nextBeatTime = 0;
  let bpm = MIDI_CFG.BPM_DEFAULT;
  let running = false;
  let onBeat = null;
  let unlocked = false;
  const visualTimers = new Set();
  const oscillators = new Set();

  const clampBpm = value => Math.min(
    MIDI_CFG.BPM_MAX,
    Math.max(MIDI_CFG.BPM_MIN, Math.round(Number(value) || MIDI_CFG.BPM_DEFAULT))
  );

  function ensurePlaybackSession() {
    try {
      if (navigator.audioSession && navigator.audioSession.type !== 'playback') {
        navigator.audioSession.type = 'playback';
      }
    } catch (err) {
      console.warn('[Metronome] Could not set audioSession', err);
    }
  }

  function getAudioContext() {
    ensurePlaybackSession();
    if (!context) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        context = new AudioContextClass({ latencyHint: 'interactive' });
      }
    }
    return context;
  }

  function playSilentUnlock(ctx) {
    if (unlocked) return;
    try {
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
      if (ctx.state === 'running') unlocked = true;
    } catch (err) {
      console.warn('[Metronome] Silent buffer unlock failed', err);
    }
  }

  function unlockAudio() {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().then(() => playSilentUnlock(ctx))
        .catch(err => console.warn('[Metronome] Resume suspended context', err));
    } else {
      playSilentUnlock(ctx);
    }
  }

  ['touchstart', 'touchend', 'pointerdown', 'click', 'keydown'].forEach(evt => {
    window.addEventListener(evt, unlockAudio, { capture: true, passive: true });
  });

  function scheduleClick(when) {
    const startTime = Math.max(when, context.currentTime + 0.002);
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(CFG.CLICK_FREQUENCY, startTime);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(CFG.CLICK_GAIN, startTime + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + CFG.CLICK_DURATION);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillators.add(oscillator);
    oscillator.onended = () => oscillators.delete(oscillator);
    oscillator.start(startTime);
    oscillator.stop(startTime + CFG.CLICK_DURATION + 0.01);

    const timer = setTimeout(() => {
      visualTimers.delete(timer);
      if (running) onBeat?.();
    }, Math.max(0, (startTime - context.currentTime) * 1000));
    visualTimers.add(timer);
  }

  function schedule() {
    if (!running || !context) return;
    if (context.state === 'suspended') {
      context.resume().catch(() => {});
    }
    if (nextBeatTime < context.currentTime - 0.1) nextBeatTime = context.currentTime + 0.05;
    const horizon = context.currentTime + CFG.SCHEDULE_MS / 1000;
    const interval = 60 / bpm;
    while (nextBeatTime <= horizon) {
      scheduleClick(nextBeatTime);
      nextBeatTime += interval;
    }
  }

  async function start(value) {
    const ctx = getAudioContext();
    if (!ctx) throw new Error('เบราว์เซอร์นี้ไม่รองรับ Web Audio');
    bpm = clampBpm(value);
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    playSilentUnlock(ctx);
    if (ctx.state !== 'running') throw new Error('เปิดเสียง Metronome ไม่สำเร็จ');
    if (running) return true;
    running = true;
    nextBeatTime = ctx.currentTime + 0.05;
    schedule();
    scheduleTimer = setInterval(schedule, CFG.LOOKAHEAD_MS);
    return true;
  }

  function stop() {
    if (scheduleTimer) clearInterval(scheduleTimer);
    scheduleTimer = null;
    running = false;
    visualTimers.forEach(clearTimeout);
    visualTimers.clear();
    oscillators.forEach(oscillator => {
      try { oscillator.stop(); } catch (error) { console.error('[Metronome] Could not stop scheduled click', error); }
    });
    oscillators.clear();
  }

  function setBpm(value) {
    bpm = clampBpm(value);
    return bpm;
  }

  return {
    start,
    stop,
    setBpm,
    getBpm: () => bpm,
    isRunning: () => running,
    setOnBeat: callback => { onBeat = typeof callback === 'function' ? callback : null; }
  };
})();
