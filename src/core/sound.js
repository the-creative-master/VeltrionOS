/**
 * Tiny WebAudio UI sounds. No assets, no autoplay surprises: the context is
 * created on the first user gesture and gated by the user's sound setting.
 */
let ctx = null;
let enabled = true;
let volume = 0.35;

export function setSoundEnabled(next) {
  enabled = Boolean(next);
}

export function setVolume(next) {
  volume = Math.max(0, Math.min(1, next));
}

function context() {
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx();
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function blip({ freq = 520, to = 720, duration = 0.09, type = "sine", gain = 0.06, delay = 0 }) {
  if (!enabled || volume <= 0) return;
  const audio = context();
  if (!audio) return;
  const now = audio.currentTime + delay;
  const osc = audio.createOscillator();
  const amp = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, to), now + duration);
  amp.gain.setValueAtTime(0, now);
  amp.gain.linearRampToValueAtTime(gain * volume, now + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(amp).connect(audio.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export const sound = {
  open: () => blip({ freq: 380, to: 780, duration: 0.13, type: "sine", gain: 0.05 }),
  close: () => blip({ freq: 620, to: 300, duration: 0.11, type: "sine", gain: 0.045 }),
  click: () => blip({ freq: 720, to: 660, duration: 0.05, type: "triangle", gain: 0.03 }),
  success: () => {
    blip({ freq: 620, to: 820, duration: 0.1, gain: 0.05 });
    blip({ freq: 920, to: 1180, duration: 0.12, gain: 0.035, delay: 0.08 });
  },
  error: () => blip({ freq: 300, to: 160, duration: 0.18, type: "sawtooth", gain: 0.05 }),
  unlock: () => {
    blip({ freq: 420, to: 900, duration: 0.18, gain: 0.05 });
    blip({ freq: 900, to: 1320, duration: 0.2, gain: 0.03, delay: 0.1 });
  },
};
