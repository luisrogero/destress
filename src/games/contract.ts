/**
 * The minigame contract. Every game is an independent module, registered in
 * `registry.ts`, that the platform loads lazily and drives through
 * `GameInstance`. Nothing outside a game's folder knows how it plays.
 */
import type { SoundName } from '../audio/sounds';
import type { InstructionIcon } from '../i18n/es';

/** `quick` is «Pausa rápida»: one match that never touches the challenge. */
export type GameMode = 'challenge' | 'free' | 'quick';

export type GameStartOptions = {
  mode: GameMode;
  timeLimit: boolean;
  attemptLimit: boolean;
  /** At least one assist is on. */
  assist: boolean;
  /** Ids (from the definition's `assists`) of the assists that are on. */
  assists: readonly string[];
};

export type Stars = 0 | 1 | 2 | 3;

export type SiegeStats = {
  destructionPercent: number;
  shotsUsed: number;
  bestShotPercent: number;
  knightLaunches: number;
};

export type OfficeStats = {
  objectsDestroyed: number;
  printersDestroyed: number;
  bugsSquashed: number;
  specialsDestroyed: number;
  maxCombo: number;
  accuracyPercent: number;
};

export type ChainStats = {
  targetsActivatedPercent: number;
  actionsUsed: number;
  longestChain: number;
};

export type CleaningStats = {
  cleanPercent: number;
  sprayMs: number;
};

export type GameStats = Record<string, number>;

export type GameResult<S extends GameStats = GameStats> = {
  outcome: 'win' | 'lose';
  score: number;
  /** 1–3 on a win, 0 on a loss; each game computes them from its own config. */
  stars: Stars;
  /** Played time, excluding pauses. */
  activeTimeMs: number;
  /** Optional tip shown after a defeat. */
  hint?: string;
  stats: S;
};

/** User preferences a game must respect (screen shake, slow motion…). */
export type GameEnvironment = {
  reducedMotion: boolean;
  screenShake: boolean;
  /** Visual detail only: never part of progress, score or victory. */
  graphicsQuality: GraphicsQuality;
};

export type GraphicsQuality = 'low' | 'medium' | 'high';

/** Plays a synthesised sound (src/audio/sounds.ts) or one of the game's recorded `sounds`. */
export type SoundPlayer = {
  play(name: SoundName | (string & {}), options?: { step?: number; volume?: number }): void;
  /** Stops a recorded ambience loop started by play(); it does not come back on resume. */
  stop?(name: string): void;
};

export type GameContext = {
  /** Element the game renders into; the game owns its contents until destroy(). */
  container: HTMLElement;
  options: GameStartOptions;
  env: GameEnvironment;
  sound: SoundPlayer;
  /** Called once per match when it ends (by play or by finish()). */
  onFinish(result: GameResult): void;
};

export type GameInstance = {
  start(): void;
  pause(): void;
  resume(): void;
  /** Resets the match to its initial state and starts playing again. */
  restart(): void;
  /** Ends the match immediately with the given result. */
  finish(result: GameResult): void;
  /** Releases every resource: engine, listeners, timers, DOM. */
  destroy(): void;
};

export type GameModule = {
  /** Initialisation: builds the game inside `ctx.container`, ready to start(). */
  init(ctx: GameContext): Promise<GameInstance>;
};

export type GameCategory = 'destruction' | 'relaxation' | 'precision' | 'logic' | 'physics' | 'skill';

export type SoundChannel = 'effects' | 'ambience' | 'music';

/** A recorded sound: one of `files` (under src/assets/) is picked on each play. Ambience sounds loop until pause or exit. */
export type RecordedSound = {
  files: readonly string[];
  channel: SoundChannel;
  /** 0–1, 1 by default. */
  volume?: number;
  /** Random pitch change per play, as a fraction (0.1 = ±10 %). */
  pitchVariation?: number;
};

export type GameAssist = {
  /** Stable id, stored in the save and handed to the game in `options.assists`. */
  id: string;
  /** True when it changes the match conditions (more shots, more time…): its records are kept apart. */
  changesConditions: boolean;
};

type GameInfo = {
  /** Stable identifier, also used in URLs and saved data. */
  id: string;
  /** Position in the challenge; lower plays first. */
  order: number;
  title: string;
  /** Complementary accent colour of the game. */
  color: string;
  category: GameCategory;
  /** Estimated minutes per match. */
  durationMin: number;
  difficulty: 1 | 2 | 3;
  engine: 'phaser' | 'three';
  /** Presentation image URL, loaded on demand (e.g. `() => import('./cover.webp').then((m) => m.default)`). */
  image?: () => Promise<string>;
  /** Recorded sounds by name. */
  sounds?: Readonly<Record<string, RecordedSound>>;
  /** Assists offered after repeated defeats, in offering order. */
  assists: readonly GameAssist[];
};

export type PlayableGame = GameInfo & {
  status: 'playable';
  tagline: string;
  /** Short visual steps shown before playing. */
  instructions: readonly { icon: InstructionIcon; text: string }[];
  load(): Promise<GameModule>;
};

/** Registered but not built yet: shown as «Próximamente», nothing to load or play. */
export type ComingSoonGame = GameInfo & { status: 'comingSoon' };

export type GameDefinition = PlayableGame | ComingSoonGame;

export const isPlayable = (game: GameDefinition): game is PlayableGame => game.status === 'playable';
