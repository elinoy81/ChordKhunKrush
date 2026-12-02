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
  const visualTimers = new Set();
  const oscillators = new Set();

  const clampBpm = value => Math.min(
    MIDI_CFG.BPM_MAX,
    Math.max(MIDI_CFG.BPM_MIN, Math.round(Number(value) || MIDI_CFG.BPM_DEFAULT))
  );

  function scheduleClick(when) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.setValueAtTime(CFG.CLICK_FREQUENCY, when);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(CFG.CLICK_GAIN, when + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + CFG.CLICK_DURATION);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillators.add(oscillator);
    oscillator.onended = () => oscillators.delete(oscillator);
    oscillator.start(when);
    oscillator.stop(when + CFG.CLICK_DURATION + 0.005);

    const timer = setTimeout(() => {
      visualTimers.delete(timer);
      if (running) onBeat?.();
    }, Math.max(0, (when - context.currentTime) * 1000));
    visualTimers.add(timer);
  }

  function schedule() {
    if (!running || !context) return;
    if (nextBeatTime < context.currentTime - 0.1) nextBeatTime = context.currentTime + 0.05;
    const horizon = context.currentTime + CFG.SCHEDULE_MS / 1000;
    const interval = 60 / bpm;
    while (nextBeatTime <= horizon) {
      scheduleClick(nextBeatTime);
      nextBeatTime += interval;
    }
  }

  async function start(value) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) throw new Error('เบราว์เซอร์นี้ไม่รองรับ Web Audio');
    bpm = clampBpm(value);
    context ||= new AudioContextClass();
    await context.resume();
    if (context.state !== 'running') throw new Error('เปิดเสียง Metronome ไม่สำเร็จ');
    if (running) return true;
    running = true;
    nextBeatTime = context.currentTime + 0.05;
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
    if (context && context.state === 'running') {
      context.suspend().catch(error => console.error('[Metronome] Could not suspend audio', error));
    }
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
