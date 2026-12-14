/**
 * The minigame contract. Every game is an independent module, registered in
 * `registry.ts`, that the platform loads lazily and drives through
 * `GameInstance`. Nothing outside a game's folder knows how it plays.
 */
import type { SoundName } from '../audio/sounds';
import type { InstructionIcon } from '../i18n/es';

export type GameMode = 'challenge' | 'free';

export type GameStartOptions = {
  mode: GameMode;
  timeLimit: boolean;
  attemptLimit: boolean;
  assist: boolean;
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
};

export type SoundPlayer = {
  play(name: SoundName, options?: { step?: number; volume?: number }): void;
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

export type GameDefinition = {
  /** Stable identifier, also used in URLs and saved data. */
  id: string;
  /** Position in the challenge; lower plays first. */
  order: number;
  title: string;
  tagline: string;
  /** Complementary accent colour of the game. */
  color: string;
  /** Short visual steps shown before playing. */
  instructions: readonly { icon: InstructionIcon; text: string }[];
  load(): Promise<GameModule>;
};
