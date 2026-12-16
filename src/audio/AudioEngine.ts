import { CONFIG } from '../config';
import type { RecordedSound } from '../games/contract';
import type { Settings } from '../progress/save';
import { MUSIC_CHORDS, playChord, SOUNDS, type SoundName } from './sounds';

export type AudioSettings = Pick<Settings, 'masterVolume' | 'musicVolume' | 'effectsVolume' | 'ambienceVolume' | 'silent'>;

type Manifest = Readonly<Record<string, RecordedSound>>;

/** Recorded files by their path under src/assets/ (the e2e build adds the test game's files). */
const ASSET_URLS: Record<string, string> = import.meta.glob<string>('../assets/**/*.{mp3,m4a,wav}', {
  query: '?url',
  import: 'default',
  eager: true,
});
// Lazy, so the production build drops the test files along with this branch.
const TEST_URLS: Record<string, () => Promise<string>> =
  import.meta.env.VITE_TEST_MODE === 'true'
    ? import.meta.glob<string>('../../e2e/assets/**/*.wav', { query: '?url', import: 'default' })
    : {};
const find = <T,>(urls: Record<string, T>, file: string) =>
  Object.entries(urls).find(([path]) => path.endsWith(`/assets/${file}`))?.[1];

/** Downloads a recorded file; null when it is missing or fails. */
async function fetchAsset(file: string): Promise<ArrayBuffer | null> {
  const url = find(ASSET_URLS, file) ?? (await find(TEST_URLS, file)?.());
  if (!url) return null;
  return fetch(url).then(
    (r) => (r.ok ? r.arrayBuffer() : null),
    () => null,
  );
}

type Deps = { fetchFile?: (file: string) => Promise<ArrayBuffer | null>; random?: () => number };

/**
 * Owns the single AudioContext. Nothing is created (so nothing can sound)
 * until `unlock()` runs from a user interaction.
 *
 * Channels: master ← music, effects and ambience. Synthesised sounds play on
 * effects; recorded ones on the channel their manifest declares.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private channels: Record<RecordedSound['channel'], GainNode> | null = null;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private chordIndex = 0;
  private settings: AudioSettings;
  private readonly fetchFile: (file: string) => Promise<ArrayBuffer | null>;
  private readonly random: () => number;

  /** The current game's recorded sounds. */
  private manifest: Manifest = {};
  /** Downloads waiting for the AudioContext to be decoded. */
  private downloads = new Map<string, Promise<ArrayBuffer | null>>();
  private buffers = new Map<string, AudioBuffer>();
  /** Bumped on every load/unload: late downloads and decodes of a previous game are dropped. */
  private generation = 0;
  private voices = new Map<string, Set<AudioBufferSourceNode>>();
  private lastRate = new Map<string, number>();
  /** Ambience loops by name; the source is null while paused. */
  private loops = new Map<string, AudioBufferSourceNode | null>();
  private paused = false;

  constructor(
    settings: AudioSettings,
    private readonly createContext: () => AudioContext = () => new AudioContext(),
    { fetchFile = fetchAsset, random = Math.random }: Deps = {},
  ) {
    this.settings = settings;
    this.fetchFile = fetchFile;
    this.random = random;
  }

  get unlocked() {
    return this.ctx !== null;
  }

  /** Decoded buffers currently retained. */
  get retainedBuffers() {
    return this.buffers.size;
  }

  /** Call from a user gesture (pointer or key). */
  unlock() {
    if (!this.ctx) {
      const ctx = (this.ctx = this.createContext());
      this.master = ctx.createGain();
      this.master.connect(ctx.destination);
      const bus = () => {
        const gain = ctx.createGain();
        gain.connect(this.master!);
        return gain;
      };
      this.channels = { music: bus(), effects: bus(), ambience: bus() };
      this.apply();
      this.decodeDownloads();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  configure(settings: AudioSettings) {
    this.settings = settings;
    this.apply();
  }

  /** Entering a game: downloads its recorded sounds (decoded once audio is unlocked). */
  load(manifest: Manifest) {
    this.unload();
    this.manifest = manifest;
    for (const file of new Set(Object.values(manifest).flatMap((s) => s.files))) {
      this.downloads.set(file, this.fetchFile(file));
    }
    this.decodeDownloads();
  }

  /** Leaving a game: stops its loops and releases its buffers. */
  unload() {
    this.generation++;
    for (const source of this.loops.values()) source?.stop();
    this.loops.clear();
    this.manifest = {};
    this.downloads.clear();
    this.buffers.clear();
    this.voices.clear();
    this.lastRate.clear();
    this.paused = false;
  }

  /** Pausing the match stops the ambience loops; resuming starts them again. */
  setPaused(paused: boolean) {
    if (paused === this.paused) return;
    this.paused = paused;
    for (const [name, source] of this.loops) {
      source?.stop();
      this.loops.set(name, paused ? null : this.startLoop(name));
    }
  }

  /** Stops an ambience loop started by play(); a later resume does not restart it. */
  stop(name: string) {
    this.loops.get(name)?.stop();
    this.loops.delete(name);
  }

  play(name: SoundName | (string & {}), options: { step?: number; volume?: number } = {}) {
    if (!this.ctx || !this.channels || this.settings.silent || this.settings.masterVolume <= 0) return;
    if (Object.hasOwn(SOUNDS, name)) {
      SOUNDS[name as SoundName]({
        ctx: this.ctx,
        out: this.channels.effects,
        at: this.ctx.currentTime,
        volume: options.volume ?? 1,
        step: options.step ?? 1,
      });
      return;
    }
    const sound = this.manifest[name];
    if (!sound) return;
    if (sound.channel === 'ambience') {
      if (!this.loops.has(name)) this.loops.set(name, this.paused ? null : this.startLoop(name));
      return;
    }
    const playing = this.voices.get(name) ?? new Set();
    if (playing.size >= CONFIG.audio.maxVoicesPerSound) return;
    const source = this.startSource(name, sound, options.volume ?? 1);
    if (!source) return;
    this.voices.set(name, playing.add(source));
    source.onended = () => playing.delete(source);
  }

  private startLoop(name: string) {
    const source = this.startSource(name, this.manifest[name]!, 1);
    if (source) source.loop = true;
    return source;
  }

  /** Plays one of the sound's decoded files at a varied pitch; null when none is ready. */
  private startSource(name: string, sound: RecordedSound, volume: number) {
    const ready = sound.files.filter((f) => this.buffers.has(f));
    if (!this.ctx || !this.channels || ready.length === 0) return null;
    const source = this.ctx.createBufferSource();
    source.buffer = this.buffers.get(ready[Math.floor(this.random() * ready.length)]!)!;
    const variation = sound.pitchVariation ?? 0;
    let offset = (this.random() * 2 - 1) * variation;
    // The same pitch twice in a row is exactly what the variation is meant to avoid.
    if (variation > 0 && 1 + offset === this.lastRate.get(name)) offset = -offset || variation / 2;
    source.playbackRate.value = 1 + offset;
    this.lastRate.set(name, 1 + offset);
    const gain = this.ctx.createGain();
    gain.gain.value = (sound.volume ?? 1) * volume;
    source.connect(gain).connect(this.channels[sound.channel]);
    source.start();
    return source;
  }

  private decodeDownloads() {
    const ctx = this.ctx;
    if (!ctx) return;
    const generation = this.generation;
    for (const [file, download] of this.downloads) {
      this.downloads.delete(file);
      void download
        .then((data) => data && ctx.decodeAudioData(data))
        .then(
          (buffer) => {
            if (buffer && generation === this.generation) this.buffers.set(file, buffer);
          },
          () => {},
        );
    }
  }

  private apply() {
    if (!this.ctx || !this.master || !this.channels) return;
    const now = this.ctx.currentTime;
    const s = this.settings;
    this.master.gain.setValueAtTime(s.silent ? 0 : s.masterVolume, now);
    this.channels.effects.gain.setValueAtTime(s.effectsVolume, now);
    this.channels.ambience.gain.setValueAtTime(s.ambienceVolume, now);
    this.channels.music.gain.setValueAtTime(CONFIG.audio.musicGain * s.musicVolume, now);
    const musicOn = s.musicVolume > 0 && !s.silent;
    if (musicOn && !this.musicTimer) {
      this.playNextChord();
      this.musicTimer = setInterval(() => this.playNextChord(), CONFIG.audio.musicChordSeconds * 1000);
    } else if (!musicOn && this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private playNextChord() {
    if (!this.ctx || !this.channels) return;
    const chord = MUSIC_CHORDS[this.chordIndex++ % MUSIC_CHORDS.length]!;
    playChord(this.ctx, this.channels.music, chord, this.ctx.currentTime, CONFIG.audio.musicChordSeconds + 1);
  }
}
