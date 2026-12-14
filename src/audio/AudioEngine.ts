import { CONFIG } from '../config';
import { MUSIC_CHORDS, playChord, SOUNDS, type SoundName } from './sounds';

export type AudioSettings = { muted: boolean; volume: number; music: boolean };

/**
 * Owns the single AudioContext. Nothing is created (so nothing can sound)
 * until `unlock()` runs from a user interaction.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private chordIndex = 0;
  private settings: AudioSettings;

  constructor(
    settings: AudioSettings,
    private readonly createContext: () => AudioContext = () => new AudioContext(),
  ) {
    this.settings = settings;
  }

  get unlocked() {
    return this.ctx !== null;
  }

  /** Call from a user gesture (pointer or key). */
  unlock() {
    if (!this.ctx) {
      this.ctx = this.createContext();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.musicBus = this.ctx.createGain();
      this.musicBus.connect(this.master);
      this.apply();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  configure(settings: AudioSettings) {
    this.settings = settings;
    this.apply();
  }

  play(name: SoundName, options: { step?: number; volume?: number } = {}) {
    if (!this.ctx || !this.master || this.settings.muted || this.settings.volume <= 0) return;
    SOUNDS[name]({
      ctx: this.ctx,
      out: this.master,
      at: this.ctx.currentTime,
      volume: options.volume ?? 1,
      step: options.step ?? 1,
    });
  }

  private apply() {
    if (!this.ctx || !this.master || !this.musicBus) return;
    const now = this.ctx.currentTime;
    this.master.gain.setValueAtTime(this.settings.muted ? 0 : this.settings.volume, now);
    const musicOn = this.settings.music && !this.settings.muted;
    this.musicBus.gain.setValueAtTime(musicOn ? CONFIG.audio.musicGain : 0, now);
    if (musicOn && !this.musicTimer) {
      this.playNextChord();
      this.musicTimer = setInterval(() => this.playNextChord(), CONFIG.audio.musicChordSeconds * 1000);
    } else if (!musicOn && this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private playNextChord() {
    if (!this.ctx || !this.musicBus) return;
    const chord = MUSIC_CHORDS[this.chordIndex++ % MUSIC_CHORDS.length]!;
    playChord(this.ctx, this.musicBus, chord, this.ctx.currentTime, CONFIG.audio.musicChordSeconds + 1);
  }
}
