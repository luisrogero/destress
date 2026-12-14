/**
 * The sound catalog. Every sound is synthesised with Web Audio at play time:
 * there are no audio files.
 */
type Voice = { ctx: AudioContext; out: AudioNode; at: number; volume: number; step: number };

const noiseBuffers = new WeakMap<AudioContext, AudioBuffer>();

function noiseBuffer(ctx: AudioContext): AudioBuffer {
  let buffer = noiseBuffers.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noiseBuffers.set(ctx, buffer);
  }
  return buffer;
}

/** Gain envelope: quick attack, exponential decay. */
function envelope(v: Voice, start: number, peak: number, duration: number, attack = 0.005): GainNode {
  const gain = v.ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * v.volume), start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  gain.connect(v.out);
  return gain;
}

type ToneOptions = {
  type?: OscillatorType;
  freq: number;
  freqEnd?: number;
  duration: number;
  gain: number;
  delay?: number;
  attack?: number;
};

function tone(v: Voice, o: ToneOptions) {
  const start = v.at + (o.delay ?? 0);
  const osc = v.ctx.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.freq, start);
  if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(o.freqEnd, start + o.duration);
  osc.connect(envelope(v, start, o.gain, o.duration, o.attack));
  osc.start(start);
  osc.stop(start + o.duration + 0.05);
}

type NoiseOptions = {
  filter: BiquadFilterType;
  freq: number;
  freqEnd?: number;
  q?: number;
  duration: number;
  gain: number;
  delay?: number;
};

function noise(v: Voice, o: NoiseOptions) {
  const start = v.at + (o.delay ?? 0);
  const src = v.ctx.createBufferSource();
  src.buffer = noiseBuffer(v.ctx);
  const filter = v.ctx.createBiquadFilter();
  filter.type = o.filter;
  filter.frequency.setValueAtTime(o.freq, start);
  if (o.freqEnd) filter.frequency.exponentialRampToValueAtTime(o.freqEnd, start + o.duration);
  filter.Q.value = o.q ?? 1;
  src.connect(filter).connect(envelope(v, start, o.gain, o.duration));
  src.start(start);
  src.stop(start + o.duration + 0.05);
}

const semitone = (base: number, n: number) => base * 2 ** (n / 12);

export const SOUNDS = {
  'impact-stone': (v: Voice) => {
    noise(v, { filter: 'lowpass', freq: 500, freqEnd: 120, duration: 0.35, gain: 0.9 });
    tone(v, { freq: 95, freqEnd: 45, duration: 0.3, gain: 0.7 });
  },
  'impact-wood': (v: Voice) => {
    noise(v, { filter: 'bandpass', freq: 900, q: 4, duration: 0.12, gain: 0.8 });
    tone(v, { type: 'triangle', freq: 240, freqEnd: 170, duration: 0.15, gain: 0.5 });
  },
  'impact-metal': (v: Voice) => {
    for (const [freq, gain] of [[523, 0.3], [1187, 0.2], [1871, 0.12], [2633, 0.08]] as const) {
      tone(v, { freq, duration: 0.8, gain });
    }
    noise(v, { filter: 'highpass', freq: 3000, duration: 0.05, gain: 0.3 });
  },
  'impact-glass': (v: Voice) => {
    noise(v, { filter: 'highpass', freq: 4000, duration: 0.25, gain: 0.5 });
    for (const [freq, delay] of [[2300, 0], [3400, 0.02], [2900, 0.05], [4100, 0.08]] as const) {
      tone(v, { freq, delay, duration: 0.25, gain: 0.12 });
    }
  },
  'impact-paper': (v: Voice) => {
    noise(v, { filter: 'bandpass', freq: 2500, q: 0.7, duration: 0.18, gain: 0.45 });
    noise(v, { filter: 'highpass', freq: 5000, duration: 0.08, gain: 0.25, delay: 0.06 });
  },
  explosion: (v: Voice) => {
    noise(v, { filter: 'lowpass', freq: 1800, freqEnd: 90, duration: 1.1, gain: 1 });
    tone(v, { freq: 70, freqEnd: 28, duration: 0.9, gain: 0.8 });
  },
  'funny-boing': (v: Voice) => {
    tone(v, { freq: 160, freqEnd: 620, duration: 0.16, gain: 0.45 });
    tone(v, { freq: 620, freqEnd: 240, duration: 0.3, gain: 0.35, delay: 0.16 });
  },
  'funny-squeak': (v: Voice) => {
    tone(v, { type: 'square', freq: 900, freqEnd: 1500, duration: 0.09, gain: 0.15 });
    tone(v, { type: 'square', freq: 1300, freqEnd: 800, duration: 0.1, gain: 0.12, delay: 0.1 });
  },
  'funny-slide': (v: Voice) => {
    tone(v, { type: 'triangle', freq: 1400, freqEnd: 260, duration: 0.55, gain: 0.35 });
  },
  /** Rising pitch: pass `step` (1, 2, 3…) to go up the scale with the combo. */
  combo: (v: Voice) => {
    const base = semitone(523.25, Math.min(v.step, 12) * 2);
    tone(v, { type: 'triangle', freq: base, duration: 0.18, gain: 0.35 });
    tone(v, { freq: base * 2, duration: 0.12, gain: 0.12, delay: 0.03 });
  },
  victory: (v: Voice) => {
    [0, 4, 7, 12, 16].forEach((n, i) =>
      tone(v, { type: 'triangle', freq: semitone(523.25, n), delay: i * 0.1, duration: 0.45, gain: 0.35 }),
    );
  },
  defeat: (v: Voice) => {
    [0, -1, -2].forEach((n, i) =>
      tone(v, { type: 'sawtooth', freq: semitone(311, n), delay: i * 0.28, duration: 0.3, gain: 0.12 }),
    );
    tone(v, { type: 'sawtooth', freq: semitone(311, -3), freqEnd: semitone(311, -5), delay: 0.84, duration: 0.7, gain: 0.12 });
  },
  'ui-click': (v: Voice) => {
    tone(v, { freq: 880, freqEnd: 660, duration: 0.06, gain: 0.2 });
  },
} satisfies Record<string, (v: Voice) => void>;

export type SoundName = keyof typeof SOUNDS;

/** Root frequencies of the ambient chord progression (soft triads). */
export const MUSIC_CHORDS = [
  [220, 277.18, 329.63],
  [196, 246.94, 293.66],
  [174.61, 220, 261.63],
  [196, 246.94, 329.63],
] as const;

export function playChord(ctx: AudioContext, out: AudioNode, freqs: readonly number[], at: number, duration: number) {
  for (const freq of freqs) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(0.3, at + duration * 0.4);
    gain.gain.linearRampToValueAtTime(0.0001, at + duration);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + duration + 0.05);
  }
}

export type { Voice };
