import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine, type AudioSettings } from './AudioEngine';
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
    createBufferSource: () => ({ ...node(), buffer: null, start: vi.fn(), stop: vi.fn() }),
    createBiquadFilter: () => ({ ...node(), type: 'lowpass', frequency: param(), Q: param() }),
    createBuffer: (_c: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
  };
  return { ctx: ctx as unknown as AudioContext, gains, oscillators };
}

const settings: AudioSettings = { muted: false, volume: 0.5, music: false };

afterEach(() => vi.useRealTimers());

describe('AudioEngine', () => {
  it('creates no audio context and plays nothing before the first interaction', () => {
    const create = vi.fn(() => fakeContext().ctx);
    const audio = new AudioEngine({ ...settings, music: true }, create);
    audio.play('victory');
    audio.configure({ ...settings, music: true, volume: 1 });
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

  it('applies volume and mute to the master gain', () => {
    const fake = fakeContext();
    const audio = new AudioEngine(settings, () => fake.ctx);
    audio.unlock();
    const master = fake.gains[0]!.gain.setValueAtTime;
    expect(master).toHaveBeenLastCalledWith(0.5, 0);
    audio.configure({ ...settings, volume: 0.8 });
    expect(master).toHaveBeenLastCalledWith(0.8, 0);
    audio.configure({ ...settings, muted: true });
    expect(master).toHaveBeenLastCalledWith(0, 0);
  });

  it('does not synthesise sounds while muted', () => {
    const fake = fakeContext();
    const audio = new AudioEngine({ ...settings, muted: true }, () => fake.ctx);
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
    audio.configure({ ...settings, music: true });
    const afterFirstChord = fake.oscillators.length;
    expect(afterFirstChord).toBeGreaterThan(0);
    vi.advanceTimersByTime(60_000);
    expect(fake.oscillators.length).toBeGreaterThan(afterFirstChord);
    audio.configure({ ...settings, music: false });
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
});
