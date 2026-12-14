import { describe, expect, it } from 'vitest';
import { OFFICE } from './config';
import { HINTS, OfficeMatch, spawnSequence, starsFor, type LiveObject } from './logic';

const STEP = 1000 / 60;
const SEED = 1234;

/**
 * Plays a match: every `everyMs` the player swings; `aims(n)` says whether
 * swing number n (0-based) lands on an object. Swings stop after `maxSwings`.
 */
function play(o: { everyMs: number; aims: (n: number) => boolean; maxSwings?: number; seed?: number; assist?: boolean }) {
  const match = new OfficeMatch({ seed: o.seed ?? SEED, timeLimit: true, assist: o.assist ?? false });
  let swings = 0;
  let nextSwing = o.everyMs;
  while (!match.ended) {
    match.update(STEP);
    if (match.elapsedMs >= nextSwing && swings < (o.maxSwings ?? Infinity)) {
      nextSwing += o.everyMs;
      // A sensible player: specials first, then whatever is closest to breaking.
      const rank = (o: LiveObject) => (o.kind in OFFICE.specials ? -10 : 0) + o.hp - o.damage;
      const target = [...match.live.values()].sort((a, b) => rank(a) - rank(b))[0];
      if (o.aims(swings++) && target) match.hit(target.id);
      else match.miss();
    }
  }
  return match.result(match.elapsedMs);
}

describe('spawn sequence', () => {
  const take = (seed: number, n: number) => {
    const out = [];
    const gen = spawnSequence(seed);
    for (let i = 0; i < n; i++) out.push(gen.next().value!);
    return out;
  };

  it('is the same for the same seed and different for another', () => {
    expect(take(7, 50)).toEqual(take(7, 50));
    expect(take(7, 50)).not.toEqual(take(8, 50));
  });

  it('never exceeds the max on screen, reuses no busy slot and respects the min interval', () => {
    for (const seed of [1, 2, 3, 99, 4242]) {
      const seq = take(seed, 400);
      for (let i = 0; i < seq.length; i++) {
        const s = seq[i]!;
        if (i > 0) expect(s.at - seq[i - 1]!.at).toBeGreaterThanOrEqual(OFFICE.spawn.minIntervalMs);
        const alive = seq.slice(0, i).filter((p) => p.leaveAt > s.at);
        expect(alive.length).toBeLessThan(OFFICE.spawn.maxObjects);
        expect(alive.map((p) => p.slot)).not.toContain(s.slot);
        expect(OFFICE.slots[s.slot]!.place).toBe((OFFICE.objects as Record<string, { place: string }>)[s.kind]?.place ?? (OFFICE.specials as Record<string, { place: string }>)[s.kind]!.place);
      }
    }
  });

  it('shows every object kind and all seven specials within one match', () => {
    const kinds = new Set(take(SEED, 200).filter((s) => s.at < OFFICE.durationMs).map((s) => s.kind));
    for (const k of [...Object.keys(OFFICE.objects), ...Object.keys(OFFICE.specials)]) expect(kinds).toContain(k);
  });
});

describe('scoring', () => {
  it('sixty accurate hits beat a hundred and twenty with half missed', () => {
    const precise = play({ everyMs: 1000, aims: () => true, maxSwings: 60 });
    const spammer = play({ everyMs: 500, aims: (n) => n % 2 === 1, maxSwings: 120 });
    expect(precise.stats.accuracyPercent).toBe(100);
    expect(spammer.stats.accuracyPercent).toBe(50);
    expect(precise.score).toBeGreaterThan(spammer.score);
  });

  it('one hit per second at 80 % accuracy beats the goal; no hits loses', () => {
    for (const seed of [SEED, 1, 2, 3]) {
      const average = play({ seed, everyMs: 1000, aims: (n) => n % 5 !== 4 });
      expect(average.stats.accuracyPercent).toBeCloseTo(80, -1);
      expect(average.outcome).toBe('win');
      expect(average.score).toBeGreaterThan(OFFICE.goal);
    }
    const idle = play({ everyMs: 1000, aims: () => false, maxSwings: 0 });
    expect(idle).toMatchObject({ outcome: 'lose', score: 0, stars: 0, hint: HINTS.aim });
  });

  it('a miss breaks the combo and combos multiply the points', () => {
    const match = new OfficeMatch({ seed: SEED, timeLimit: true, assist: false });
    while (match.live.size < 3) match.update(STEP);
    const [a, b] = [...match.live.values()];
    const first = match.hit(a!.id)!;
    const second = match.hit(b!.id)!;
    expect(second.combo).toBe(2);
    expect(match.multiplier).toBeGreaterThan(1);
    match.miss();
    expect(match.combo).toBe(0);
    expect(match.stats.maxCombo).toBe(2);
    expect(first.points).toBeGreaterThan(0);
  });

  it('a mug breaks in one hit, a printer needs several and keeps its damage', () => {
    const match = new OfficeMatch({ seed: SEED, timeLimit: false, assist: false });
    const find = (kind: string) => {
      for (;;) {
        const obj = [...match.live.values()].find((o) => o.kind === kind);
        if (obj) return obj;
        match.update(STEP);
      }
    };
    expect(match.hit(find('mug').id)!.destroyed).toBe(true);
    const printer = find('printer');
    for (let i = 1; i < OFFICE.objects.printer.hp; i++) {
      expect(match.hit(printer.id)!.destroyed).toBe(false);
      expect(printer.damage).toBe(i);
    }
    expect(match.hit(printer.id)!.destroyed).toBe(true);
    expect(match.stats.printersDestroyed).toBe(1);
  });

  it('specials use the brief\'s humorous messages', () => {
    const messages = Object.fromEntries(Object.entries(OFFICE.specials).map(([kind, s]) => [kind, s.message]));
    expect(messages).toMatchObject({
      urgentTicket: '¡Ticket resuelto!',
      meeting: '¡Reunión cancelada!',
      prodBug: '¡Bug eliminado!',
      error500: '¡Error 500 solucionado!',
      failedDeploy: '¡Deploy exitoso!',
      offlinePrinter: '¡Impresora finalmente reparada!',
    });
  });

  it('specials give bonus points or multiply the score and bring their message', () => {
    const match = new OfficeMatch({ seed: SEED, timeLimit: false, assist: false });
    const seen = new Set<string>();
    while (seen.size < 7) {
      match.update(STEP);
      for (const obj of match.live.values()) {
        if (!(obj.kind in OFFICE.specials)) continue;
        const special = OFFICE.specials[obj.kind as keyof typeof OFFICE.specials];
        let out = match.hit(obj.id)!;
        while (!out.destroyed) out = match.hit(obj.id)!;
        expect(out.message).toBe(special.message);
        if ('bonus' in special.effect) expect(out.points).toBeGreaterThanOrEqual(special.effect.bonus);
        else expect(match.multiplier).toBeGreaterThanOrEqual(special.effect.boost);
        seen.add(obj.kind);
      }
    }
    expect(match.stats.specialsDestroyed).toBeGreaterThanOrEqual(7);
  });
});

describe('match time', () => {
  it('lasts 75 s, 90 s with the assist, and never ends without a time limit', () => {
    expect(new OfficeMatch({ seed: 1, timeLimit: true, assist: false }).durationMs).toBe(75_000);
    expect(new OfficeMatch({ seed: 1, timeLimit: true, assist: true }).durationMs).toBe(90_000);
    const free = new OfficeMatch({ seed: 1, timeLimit: false, assist: false });
    let appeared = 0;
    for (let i = 0; i < (10 * 60_000) / STEP; i++) appeared += free.update(STEP).spawned.length;
    expect(free.ended).toBe(false);
    expect(free.remainingMs).toBeNull();
    expect(appeared).toBeGreaterThan(400);
  });

  it('stops spawning and scoring once time is up', () => {
    const match = new OfficeMatch({ seed: 1, timeLimit: true, assist: false });
    while (!match.ended) match.update(STEP);
    expect(match.elapsedMs).toBe(75_000);
    expect(match.update(STEP).spawned).toHaveLength(0);
    const any = [...match.live.values()][0];
    if (any) expect(match.hit(any.id)).toBeNull();
  });
});

describe('stars', () => {
  it('follow the configured thresholds and a win always earns at least one', () => {
    expect(OFFICE.stars).toEqual([1500, 2200, 3000]);
    expect(starsFor(1499)).toBe(0);
    expect(starsFor(1500)).toBe(1);
    expect(starsFor(2199)).toBe(1);
    expect(starsFor(2200)).toBe(2);
    expect(starsFor(3000)).toBe(3);
    const lowGoal = { ...OFFICE, goal: 10 as number } as typeof OFFICE;
    const match = new OfficeMatch({ seed: 1, timeLimit: true, assist: false }, lowGoal);
    while (match.live.size === 0) match.update(STEP);
    for (const obj of [...match.live.values()]) while (match.live.has(obj.id)) match.hit(obj.id);
    const result = match.result(1000);
    expect(result.outcome).toBe('win');
    expect(result.stars).toBe(1);
  });
});
