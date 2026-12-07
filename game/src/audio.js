// Lightweight procedural Web Audio synthesizer for kicks, whistles, posts, and crowd swells.

export function createAudio() {
  let ctx = null;
  let muted = false;
  let noiseBuffer = null;

  function ensureContext() {
    if (muted || typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      try {
        ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!noiseBuffer && ctx) {
      const len = Math.floor(ctx.sampleRate * 1.2);
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let s = 1337;
      for (let i = 0; i < len; i++) {
        s = (s * 1664525 + 1013904223) >>> 0;
        data[i] = (s / 4294967296) * 2 - 1;
      }
    }
    return ctx;
  }

  function playKick(power = 0.5) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'triangle';
    const baseFreq = 115 + power * 55;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.09);
    gain.gain.setValueAtTime(0.14 + power * 0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  function playWhistle(pattern = 'short') {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const pulses = pattern === 'fulltime'
      ? [[0, 0.16], [0.22, 0.16], [0.46, 0.42]]
      : pattern === 'goal'
        ? [[0, 0.34]]
        : [[0, 0.18]];
    for (const [offset, dur] of pulses) {
      const osc = c.createOscillator();
      const lfo = c.createOscillator();
      const lfoGain = c.createGain();
      const gain = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2680, now + offset);
      lfo.frequency.setValueAtTime(36, now + offset);
      lfoGain.gain.setValueAtTime(95, now + offset);
      lfo.connect(lfoGain).connect(osc.frequency);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.linearRampToValueAtTime(0.09, now + offset + 0.02);
      gain.gain.setValueAtTime(0.08, now + offset + Math.max(0.03, dur - 0.04));
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
      osc.connect(gain).connect(c.destination);
      osc.start(now + offset);
      lfo.start(now + offset);
      osc.stop(now + offset + dur + 0.01);
      lfo.stop(now + offset + dur + 0.01);
    }
  }

  function playPostClang() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    for (const freq of [520, 785, 1180]) {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain).connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    }
  }

  function playCrowdSwell(intensity = 0.7) {
    const c = ensureContext();
    if (!c || !noiseBuffer) return;
    const now = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(620 + intensity * 380, now);
    filter.Q.setValueAtTime(1.1, now);
    const gain = c.createGain();
    const peak = 0.06 + intensity * 0.11;
    const dur = 0.65 + intensity * 0.5;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.16);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter).connect(gain).connect(c.destination);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  function toggleMute() {
    muted = !muted;
    return muted;
  }

  function setMuted(flag) {
    muted = Boolean(flag);
  }

  function isMuted() {
    return muted;
  }

  return {
    playKick,
    playWhistle,
    playPostClang,
    playCrowdSwell,
    toggleMute,
    setMuted,
    isMuted,
  };
}
