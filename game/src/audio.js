// Ember Isle — every sound is synthesized in the browser with WebAudio. No audio
// files, no network: short oscillators and filtered noise, quiet by design.
export function makeAudio() {
  return { ctx: null, muted: false, fireNodes: null };
}

function ensure(audio) {
  if (audio.muted) return null;
  try {
    if (!audio.ctx) audio.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (audio.ctx.state === 'suspended') void audio.ctx.resume();
    return audio.ctx;
  } catch {
    return null;
  }
}

function blip(ctx, freq, dur, type, vol, slideTo) {
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noiseBurst(ctx, dur, filterFreq, vol) {
  const t = ctx.currentTime;
  const len = Math.floor(ctx.sampleRate * dur);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFreq;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start(t);
}

export const sfx = {
  chop(audio) {
    const ctx = ensure(audio);
    if (ctx) noiseBurst(ctx, 0.12, 900, 0.25);
  },
  pickup(audio) {
    const ctx = ensure(audio);
    if (ctx) blip(ctx, 660, 0.09, 'sine', 0.18, 990);
  },
  eat(audio) {
    const ctx = ensure(audio);
    if (ctx) {
      blip(ctx, 300, 0.08, 'triangle', 0.2, 220);
      setTimeout(() => blip(ctx, 340, 0.08, 'triangle', 0.2, 240), 90);
    }
  },
  craft(audio) {
    const ctx = ensure(audio);
    if (ctx) {
      blip(ctx, 520, 0.1, 'triangle', 0.2);
      setTimeout(() => blip(ctx, 780, 0.12, 'triangle', 0.2), 100);
    }
  },
  hurt(audio) {
    const ctx = ensure(audio);
    if (ctx) blip(ctx, 180, 0.25, 'sawtooth', 0.22, 90);
  },
  wolfDie(audio) {
    const ctx = ensure(audio);
    if (ctx) blip(ctx, 320, 0.3, 'square', 0.15, 70);
  },
  growl(audio, near) {
    const ctx = ensure(audio);
    if (ctx) blip(ctx, 70, 0.5, 'sawtooth', near ? 0.12 : 0.05, 55);
  },
  dawn(audio) {
    const ctx = ensure(audio);
    if (ctx) {
      blip(ctx, 440, 0.2, 'sine', 0.15, 660);
      setTimeout(() => blip(ctx, 660, 0.25, 'sine', 0.15, 880), 180);
    }
  },
  win(audio) {
    const ctx = ensure(audio);
    if (ctx) {
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => blip(ctx, f, 0.3, 'triangle', 0.2), i * 140));
    }
  },
  click(audio) {
    const ctx = ensure(audio);
    if (ctx) blip(ctx, 800, 0.05, 'sine', 0.1);
  },
};
