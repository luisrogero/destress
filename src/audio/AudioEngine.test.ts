import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine, type AudioSettings } from './AudioEngine';
import { CONFIG } from '../config';
import { SOUNDS } from './sounds';

/** Minimal Web Audio fake that records what gets created. */
function fakeContext() {
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });
  const node = () => ({ connect: vi.fn((n: unknown) => n) });
  const gains: { gain: ReturnType<typeof param> }[] = [];
  const oscillators: unknown[] = [];
  const sources: { buffer: unknown; loop: boolean; playbackRate: { value: number }; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[] = [];
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    state: 'running',
    destination: {},
    resume: vi.fn(),
    createGain: () => {
      const g = { ...node(), gain: param() };
      gains.push(g);
      return g;
    },
    createOscillator: () => {
      const o = { ...node(), type: 'sine', frequency: param(), start: vi.fn(), stop: vi.fn() };
      oscillators.push(o);
      return o;
    },
    createBufferSource: () => {
      const s = {
        ...node(),
        buffer: null as unknown,
        loop: false,
        playbackRate: param(),
        onended: null as (() => void) | null,
        start: vi.fn(),
        stop: vi.fn(),
      };
      sources.push(s);
      return s;
    },
    decodeAudioData: vi.fn(async (data: ArrayBuffer) => {
      if (data.byteLength === 0) throw new Error('EncodingError');
      return { length: data.byteLength } as unknown as AudioBuffer;
    }),
    createBiquadFilter: () => ({ ...node(), type: 'lowpass', frequency: param(), Q: param() }),
    createBuffer: (_c: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
  };
  return { ctx: ctx as unknown as AudioContext, gains, oscillators, sources };
}

const settings: AudioSettings = { silent: false, masterVolume: 0.5, musicVolume: 0, effectsVolume: 1, ambienceVolume: 1 };

const manifest = {
  hit: { files: ['shared/hit-1.mp3', 'shared/hit-2.mp3'], channel: 'effects', pitchVariation: 0.1 },
  wind: { files: ['zen/wind.mp3'], channel: 'ambience' },
  missing: { files: ['zen/missing.mp3'], channel: 'effects' },
  broken: { files: ['zen/broken.mp3'], channel: 'effects' },
} as const;

/** Every file downloads a few bytes, except missing (null) and broken (undecodable). */
const fetchFile = vi.fn(async (file: string) =>
  file.includes('missing') ? null : new ArrayBuffer(file.includes('broken') ? 0 : 8),
);
const flush = () => new Promise((r) => setTimeout(r, 0));

/** Unlocked engine with the test manifest loaded and decoded. */
async function loaded(random = Math.random) {
  const fake = fakeContext();
  const audio = new AudioEngine(settings, () => fake.ctx, { fetchFile, random });
  audio.load(manifest);
  audio.unlock();
  await flush();
  return { fake, audio };
}

afterEach(() => {
  vi.useRealTimers();
  fetchFile.mockClear();
});

describe('AudioEngine', () => {
  it('creates no audio context and plays nothing before the first interaction', () => {
    const create = vi.fn(() => fakeContext().ctx);
    const audio = new AudioEngine({ ...settings, musicVolume: 1 }, create, { fetchFile });
    audio.load(manifest);
    audio.play('victory');
    audio.play('hit');
    audio.configure({ ...settings, musicVolume: 1, masterVolume: 1 });
    expect(create).not.toHaveBeenCalled();
    expect(audio.unlocked).toBe(false);
  });

  it('plays after unlock and creates a single context', () => {
    const fake = fakeContext();
    const create = vi.fn(() => fake.ctx);
    const audio = new AudioEngine(settings, create);
    audio.unlock();
    audio.unlock();
    audio.play('ui-click');
    expect(create).toHaveBeenCalledTimes(1);
    expect(fake.oscillators.length).toBeGreaterThan(0);
  });

  it('each volume and the silent mode change only their own gain', () => {
    const fake = fakeContext();
    const audio = new AudioEngine(settings, () => fake.ctx);
    audio.unlock();
    const [master, music, effects, ambience] = fake.gains.map((g) => g.gain.setValueAtTime);
    const last = () => [master, music, effects, ambience].map((m) => m!.mock.lastCall![0]);
    expect(last()).toEqual([0.5, 0, 1, 1]);
    audio.configure({ ...settings, masterVolume: 0.8 });
    expect(last()).toEqual([0.8, 0, 1, 1]);
    audio.configure({ ...settings, musicVolume: 0.5 });
    expect(last()).toEqual([0.5, CONFIG.audio.musicGain * 0.5, 1, 1]);
    audio.configure({ ...settings, effectsVolume: 0.3 });
    expect(last()).toEqual([0.5, 0, 0.3, 1]);
    audio.configure({ ...settings, ambienceVolume: 0.2 });
    expect(last()).toEqual([0.5, 0, 1, 0.2]);
    audio.configure({ ...settings, silent: true });
    expect(last()).toEqual([0, 0, 1, 1]);
  });

  it('synthesised sounds play on the effects channel', () => {
    const fake = fakeContext();
    const audio = new AudioEngine(settings, () => fake.ctx);
    audio.unlock();
    const effects = fake.gains[2]!;
    audio.play('ui-click');
    const envelope = fake.gains[fake.gains.length - 1] as unknown as { connect: ReturnType<typeof vi.fn> };
    expect(envelope.connect).toHaveBeenCalledWith(effects);
  });

  it('does not synthesise sounds in silent mode', () => {
    const fake = fakeContext();
    const audio = new AudioEngine({ ...settings, silent: true }, () => fake.ctx);
    audio.unlock();
    audio.play('explosion');
    expect(fake.oscillators).toHaveLength(0);
  });

  it('ambient music is off by default and follows the setting', () => {
    vi.useFakeTimers();
    const fake = fakeContext();
    const audio = new AudioEngine(settings, () => fake.ctx);
    audio.unlock();
    expect(fake.oscillators).toHaveLength(0);
    audio.configure({ ...settings, musicVolume: 1 });
    const afterFirstChord = fake.oscillators.length;
    expect(afterFirstChord).toBeGreaterThan(0);
    vi.advanceTimersByTime(60_000);
    expect(fake.oscillators.length).toBeGreaterThan(afterFirstChord);
    audio.configure({ ...settings, musicVolume: 0 });
    const stopped = fake.oscillators.length;
    vi.advanceTimersByTime(60_000);
    expect(fake.oscillators).toHaveLength(stopped);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('every catalog sound synthesises without files', () => {
    const fake = fakeContext();
    const audio = new AudioEngine(settings, () => fake.ctx);
    audio.unlock();
    for (const name of Object.keys(SOUNDS) as (keyof typeof SOUNDS)[]) audio.play(name, { step: 3 });
    expect(Object.keys(SOUNDS)).toEqual(
      expect.arrayContaining([
        'impact-stone', 'impact-wood', 'impact-metal', 'impact-glass', 'impact-paper',
        'explosion', 'combo', 'victory', 'defeat', 'ui-click',
      ]),
    );
    expect(fake.oscillators.length).toBeGreaterThan(Object.keys(SOUNDS).length);
  });

  it('downloads the manifest on load, decodes only after unlock and plays by name', async () => {
    const fake = fakeContext();
    const audio = new AudioEngine(settings, () => fake.ctx, { fetchFile });
    audio.load(manifest);
    expect(fetchFile.mock.calls.map(([f]) => f).sort()).toEqual(
      ['shared/hit-1.mp3', 'shared/hit-2.mp3', 'zen/broken.mp3', 'zen/missing.mp3', 'zen/wind.mp3'],
    );
    await flush();
    expect(fake.ctx.decodeAudioData).not.toHaveBeenCalled();
    audio.unlock();
    await flush();
    expect(audio.retainedBuffers).toBe(3);
    audio.play('hit', { volume: 0.5 });
    expect(fake.sources).toHaveLength(1);
    expect(fake.sources[0]!.start).toHaveBeenCalled();
  });

  it('a missing or undecodable file is silent and nothing throws', async () => {
    const { fake, audio } = await loaded();
    expect(() => {
      audio.play('missing');
      audio.play('broken');
      audio.play('not-declared');
    }).not.toThrow();
    expect(fake.sources).toHaveLength(0);
  });

  it('two plays in a row never share the playback rate, even with the same random draw', async () => {
    const { fake, audio } = await loaded(() => 0.75);
    audio.play('hit');
    audio.play('hit');
    const [a, b] = fake.sources.map((s) => s.playbackRate.value);
    expect(a).toBeCloseTo(1.05);
    expect(b).not.toBe(a);
    expect(Math.abs(b! - 1)).toBeLessThanOrEqual(0.1);
  });

  it('limits the simultaneous voices of one sound', async () => {
    const { fake, audio } = await loaded();
    for (let i = 0; i < 10; i++) audio.play('hit');
    expect(fake.sources).toHaveLength(CONFIG.audio.maxVoicesPerSound);
  });

  it('ambience loops stop on pause, start again on resume and stop on unload', async () => {
    const { fake, audio } = await loaded();
    audio.play('wind');
    audio.play('wind');
    expect(fake.sources).toHaveLength(1);
    const first = fake.sources[0]!;
    expect(first.loop).toBe(true);
    audio.setPaused(true);
    expect(first.stop).toHaveBeenCalled();
    audio.setPaused(false);
    expect(fake.sources).toHaveLength(2);
    audio.unload();
    expect(fake.sources[1]!.stop).toHaveBeenCalled();
    expect(audio.retainedBuffers).toBe(0);
  });

  it('a stopped loop stays stopped on resume and plays again when asked', async () => {
    const { fake, audio } = await loaded();
    audio.play('wind');
    audio.stop('wind');
    expect(fake.sources[0]!.stop).toHaveBeenCalled();
    audio.setPaused(true);
    audio.setPaused(false);
    expect(fake.sources).toHaveLength(1);
    audio.play('wind');
    expect(fake.sources).toHaveLength(2);
  });

  it('entering and leaving a game 10 times does not grow the retained buffers', async () => {
    const fake = fakeContext();
    const audio = new AudioEngine(settings, () => fake.ctx, { fetchFile });
    audio.unlock();
    for (let i = 0; i < 10; i++) {
      audio.load(manifest);
      await flush();
      expect(audio.retainedBuffers).toBe(3);
      audio.play('wind');
      audio.unload();
      expect(audio.retainedBuffers).toBe(0);
    }
    // A download that finishes after leaving is dropped.
    audio.load(manifest);
    audio.unload();
    await flush();
    expect(audio.retainedBuffers).toBe(0);
    expect(fake.sources.every((s) => s.stop.mock.calls.length > 0)).toBe(true);
  });
});
