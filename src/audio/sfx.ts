/** Little synthesised sounds. Nothing to download, and they obey the mute button. */
let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let muted = false;

export function unlockAudio() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    if (!ctx) {
      ctx = new AC();
      out = ctx.createGain();
      out.gain.value = muted ? 0 : 0.5;
      out.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') void ctx.resume();
  } catch { /* no audio on this device */ }
}

export function muteSfx(m: boolean) {
  muted = m;
  if (out) out.gain.value = m ? 0 : 0.5;
}

function tone(type: OscillatorType, f: [number, number][], len: number, vol: number, at = 0, filter?: [BiquadFilterType, number, number]) {
  if (!ctx || !out) return;
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  f.forEach(([k, hz], i) => (i ? o.frequency.exponentialRampToValueAtTime(hz, t + k * len) : o.frequency.setValueAtTime(hz, t)));
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, len * 0.2));
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  let node: AudioNode = o;
  if (filter) {
    const b = ctx.createBiquadFilter();
    [b.type, b.frequency.value, b.Q.value] = filter;
    o.connect(b);
    node = b;
  }
  // connect() returns nothing in older Safari, so never chain it
  node.connect(g);
  g.connect(out);
  o.start(t);
  o.stop(t + len + 0.02);
}

function hiss(type: BiquadFilterType, from: number, to: number, len: number, vol: number, at = 0, q = 1) {
  if (!ctx || !out || !noiseBuf) return;
  const t = ctx.currentTime + at, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf;
  b.type = type;
  b.Q.value = q;
  b.frequency.setValueAtTime(from, t);
  b.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + len * 0.25);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  s.connect(b);
  b.connect(g);
  g.connect(out);
  s.start(t, Math.random() * 0.5);
  s.stop(t + len + 0.02);
}

const sounds = {
  rustle: () => { hiss('highpass', 2500, 5200, 0.22, 0.12); hiss('highpass', 3000, 4200, 0.18, 0.10, 0.16); },
  pop: () => { tone('sine', [[0, 620], [1, 90]], 0.16, 0.7); hiss('bandpass', 1800, 500, 0.10, 0.4); },
  whoosh: () => hiss('bandpass', 300, 1900, 0.42, 0.22, 0, 1.4),
  boing: () => tone('sine', [[0, 190], [0.35, 420], [1, 250]], 0.26, 0.28),
  step: () => tone('sine', [[0, 130], [1, 62]], 0.09, 0.22),
  chime: () => [1046.5, 1318.5, 1568, 2093, 2637].forEach((f, i) => tone('sine', [[0, f], [1, f]], 0.75, 0.13, i * 0.075)),
  /** A very small, very happy trumpet. */
  toot: () => {
    for (const d of [0, 7]) tone('sawtooth', [[0, 340 + d], [0.22, 690 + d], [0.55, 640 + d], [0.75, 760 + d], [1, 480 + d]], 0.52, 0.13, 0, ['bandpass', 1150, 1.6]);
  },
  blow: () => hiss('lowpass', 900, 260, 0.5, 0.35),
  slice: () => { hiss('highpass', 3800, 6500, 0.16, 0.10); tone('sine', [[0, 170], [1, 80]], 0.12, 0.25, 0.10); },
  cheer: () => {
    sounds.chime();
    for (let i = 0; i < 26; i++) hiss('bandpass', 1100 + Math.random() * 900, 900, 0.05, 0.10 + Math.random() * 0.10, Math.random() * 1.5, 2);
  },
};

/** A sound that can't play must never stop the show. */
const safely = (play: () => void) => () => { try { play(); } catch { /* carry on in silence */ } };

export const sfx = Object.fromEntries(Object.entries(sounds).map(([name, play]) => [name, safely(play)])) as typeof sounds;
