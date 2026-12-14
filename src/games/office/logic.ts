/**
 * Rules of "Oficina en crisis", free of any engine: the seeded spawn sequence,
 * hits, combos, scoring and the final result. The scene only draws them.
 */
import type { GameResult, OfficeStats, Stars } from '../contract';
import { OFFICE, isSpecial, specOf, type ObjectKind, type OfficeConfig, type RegularKind, type SpecialKind } from './config';

export const HINTS = {
  aim: 'Los combos valen más que la velocidad: apuntá antes de golpear.',
  heavy: 'Impresoras, servidores y especiales dan muchos más puntos.',
};

/** Small, fast, seedable random generator (mulberry32): returns [0, 1). */
export function seededRandom(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Spawn = {
  id: number;
  kind: ObjectKind;
  slot: number;
  /** Match time when it appears and when it leaves if nobody breaks it. */
  at: number;
  leaveAt: number;
};

/**
 * Endless, deterministic sequence of appearances. It assumes the worst case
 * (nothing gets broken), so its limits hold whatever the player does: never
 * more than `maxObjects` at once, never two in the same slot, never two
 * appearances closer than `minIntervalMs`.
 */
export function* spawnSequence(seed: number, cfg: OfficeConfig = OFFICE): Generator<Spawn> {
  const rand = seededRandom(seed);
  const s = cfg.spawn;
  const slotFreeAt = cfg.slots.map(() => 0);
  const bags = new Map<string, ObjectKind[]>();
  // Shuffled bags: every kind of a group shows up before any repeats.
  const draw = (key: string, kinds: ObjectKind[]): ObjectKind => {
    let bag = bags.get(key);
    if (!bag?.length) {
      bag = [...kinds];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [bag[i], bag[j]] = [bag[j]!, bag[i]!];
      }
      bags.set(key, bag);
    }
    return bag.pop()!;
  };
  const regular = Object.keys(cfg.objects) as RegularKind[];
  const specials = Object.keys(cfg.specials) as SpecialKind[];
  const nextSpecialGap = () => s.specialEvery[0] + Math.floor(rand() * (s.specialEvery[1] - s.specialEvery[0] + 1));

  let t: number = s.firstAtMs;
  let untilSpecial = nextSpecialGap();
  let pendingSpecial: SpecialKind | null = null;
  for (let id = 1; ; id++) {
    // Wait for room: fewer than maxObjects alive and a free slot.
    const free = () => slotFreeAt.flatMap((at, i) => (at <= t ? [i] : []));
    const alive = () => slotFreeAt.filter((at) => at > t).length;
    while (alive() >= s.maxObjects || free().length === 0) {
      t = Math.min(...slotFreeAt.filter((at) => at > t));
    }

    if (--untilSpecial <= 0 && !pendingSpecial) pendingSpecial = draw('special', specials) as SpecialKind;
    let kind: ObjectKind;
    let options = free();
    const forSpecial = pendingSpecial ? options.filter((i) => cfg.slots[i]!.place === specOf(pendingSpecial!).place) : [];
    if (pendingSpecial && forSpecial.length) {
      kind = pendingSpecial;
      options = forSpecial;
      pendingSpecial = null;
      untilSpecial = nextSpecialGap();
    } else {
      // A random free slot first, then a kind that fits there.
      const slot = options[Math.floor(rand() * options.length)]!;
      options = [slot];
      const place = cfg.slots[slot]!.place;
      kind = draw(place, regular.filter((k) => cfg.objects[k].place === place));
    }
    const slot = options[Math.floor(rand() * options.length)]!;
    const leaveAt = t + (isSpecial(kind) ? s.specialLifetimeMs : s.lifetimeMs);
    slotFreeAt[slot] = leaveAt;
    yield { id, kind, slot, at: t, leaveAt };

    const progress = Math.min(1, t / s.rampMs);
    const base = s.startIntervalMs + (s.endIntervalMs - s.startIntervalMs) * progress;
    t += Math.max(s.minIntervalMs, base * (1 + s.jitter * (rand() * 2 - 1)));
  }
}

export type LiveObject = Spawn & { hp: number; damage: number };

export type HitOutcome = {
  object: LiveObject;
  destroyed: boolean;
  points: number;
  combo: number;
  /** Set when breaking a special. */
  message?: string;
};

export type MatchOptions = { seed: number; timeLimit: boolean; assist: boolean };

export function starsFor(score: number, cfg: OfficeConfig = OFFICE): Stars {
  const [one, two, three] = cfg.stars;
  return score >= three ? 3 : score >= two ? 2 : score >= one ? 1 : 0;
}

/** One match: advance it with `update`, act on it with `hit` and `miss`. */
export class OfficeMatch {
  readonly durationMs: number | null;
  elapsedMs = 0;
  score = 0;
  combo = 0;
  readonly live = new Map<number, LiveObject>();
  readonly stats: OfficeStats = {
    objectsDestroyed: 0,
    printersDestroyed: 0,
    bugsSquashed: 0,
    specialsDestroyed: 0,
    maxCombo: 0,
    accuracyPercent: 0,
  };
  hits = 0;
  shots = 0;
  private boost = 1;
  private boostUntil = 0;
  private readonly spawns: Generator<Spawn>;
  private next: Spawn;

  constructor(
    opts: MatchOptions,
    private readonly cfg: OfficeConfig = OFFICE,
  ) {
    this.durationMs = opts.timeLimit ? cfg.durationMs + (opts.assist ? cfg.assistExtraMs : 0) : null;
    this.spawns = spawnSequence(opts.seed, cfg);
    this.next = this.spawns.next().value as Spawn;
  }

  get ended() {
    return this.durationMs !== null && this.elapsedMs >= this.durationMs;
  }

  get remainingMs() {
    return this.durationMs === null ? null : Math.max(0, this.durationMs - this.elapsedMs);
  }

  /** Current multiplier: combo times any active special boost. */
  get multiplier() {
    const c = this.cfg.combo;
    const combo = Math.min(c.maxMultiplier, 1 + Math.max(0, this.combo - 1) * c.step);
    return combo * (this.elapsedMs < this.boostUntil ? this.boost : 1);
  }

  get accuracy() {
    return this.shots === 0 ? 0 : this.hits / this.shots;
  }

  get accuracyBonus() {
    return Math.round(this.hits * this.accuracy * this.cfg.accuracyBonusPerHit);
  }

  /** Advances match time; returns what appeared and what left on its own. */
  update(dtMs: number) {
    const spawned: LiveObject[] = [];
    const left: LiveObject[] = [];
    if (this.ended) return { spawned, left };
    this.elapsedMs += dtMs;
    if (this.durationMs !== null) this.elapsedMs = Math.min(this.elapsedMs, this.durationMs);
    for (const obj of this.live.values()) {
      if (obj.leaveAt <= this.elapsedMs) {
        this.live.delete(obj.id);
        left.push(obj);
      }
    }
    while (this.next.at <= this.elapsedMs && !this.ended) {
      const obj: LiveObject = { ...this.next, hp: specOf(this.next.kind).hp, damage: 0 };
      this.live.set(obj.id, obj);
      spawned.push(obj);
      this.next = this.spawns.next().value as Spawn;
    }
    return { spawned, left };
  }

  /** An accurate hit on a live object. */
  hit(id: number): HitOutcome | null {
    const object = this.live.get(id);
    if (!object || this.ended) return null;
    this.shots++;
    this.hits++;
    this.combo++;
    this.stats.maxCombo = Math.max(this.stats.maxCombo, this.combo);
    object.damage++;
    const spec = specOf(object.kind);
    const destroyed = object.damage >= object.hp;
    let message: string | undefined;
    let base = destroyed ? spec.points : this.cfg.chipPoints;
    if (destroyed) {
      this.live.delete(id);
      this.stats.objectsDestroyed++;
      if (object.kind === 'printer' || object.kind === 'offlinePrinter') this.stats.printersDestroyed++;
      if (object.kind === 'bug' || object.kind === 'prodBug') this.stats.bugsSquashed++;
      if (isSpecial(object.kind)) {
        const special = this.cfg.specials[object.kind];
        this.stats.specialsDestroyed++;
        message = special.message;
        if ('bonus' in special.effect) base += special.effect.bonus;
        else {
          this.boost = special.effect.boost;
          this.boostUntil = this.elapsedMs + special.effect.boostMs;
        }
      }
    }
    const points = Math.round(base * this.multiplier);
    this.score += points;
    this.updateAccuracy();
    return { object, destroyed, points, combo: this.combo, message };
  }

  /** A swing that hit nothing: it breaks the combo. */
  miss() {
    if (this.ended) return;
    this.shots++;
    this.combo = 0;
    this.updateAccuracy();
  }

  private updateAccuracy() {
    this.stats.accuracyPercent = Math.round(this.accuracy * 100);
  }

  /** Final result: score plus the accuracy bonus. */
  result(activeTimeMs: number): GameResult<OfficeStats> {
    const score = this.score + this.accuracyBonus;
    const win = score >= this.cfg.goal;
    return {
      outcome: win ? 'win' : 'lose',
      score,
      stars: win ? (Math.max(1, starsFor(score, this.cfg)) as Stars) : 0,
      activeTimeMs,
      hint: win ? undefined : this.accuracy < this.cfg.hintAccuracy ? HINTS.aim : HINTS.heavy,
      stats: { ...this.stats },
    };
  }
}
