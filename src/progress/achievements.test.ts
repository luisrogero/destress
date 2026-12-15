import { describe, expect, it } from 'vitest';
import type { GameMode, GameResult, Stars } from '../games/contract';
import { registry } from '../games/registry';
import { ACHIEVEMENT_IDS, unlockAchievements, type AchievementId } from './achievements';
import { applyResult, resetProgress } from './progression';
import { createInitialSave, normalizeSave, type SaveData } from './save';

const games = registry.list();

const result = (stats: Record<string, number> = {}, stars: Stars = 1, outcome: 'win' | 'lose' = 'win'): GameResult => ({
  outcome,
  score: outcome === 'win' ? 1000 : 0,
  stars: outcome === 'win' ? stars : 0,
  activeTimeMs: 1000,
  stats,
});

/** Plays one match the way the app does: progression first, then achievements. */
function play(save: SaveData, gameId: string, r: GameResult, mode: GameMode = 'challenge', now = 1) {
  const record = { gameId, mode, result: r };
  return unlockAchievements(applyResult(save, record), record, games, now);
}

describe('achievements', () => {
  it('there are nine, all pending at first', () => {
    expect(ACHIEVEMENT_IDS).toHaveLength(9);
    expect(createInitialSave().achievements).toEqual({});
  });

  const single: [AchievementId, string, Record<string, number>, Record<string, number>, Stars?][] = [
    ['castleDestroyer', 'siege', { destructionPercent: 94 }, { destructionPercent: 95 }],
    ['chaosArchitect', 'siege', { bestShotPercent: 39 }, { bestShotPercent: 40 }],
    ['comboMaster', 'office', { maxCombo: 14 }, { maxCombo: 15 }],
    ['chainGenius', 'chain', { longestChain: 7 }, { longestChain: 8 }],
  ];
  for (const [id, gameId, below, reached] of single) {
    it(`${id}: unlocks when one match reaches the threshold`, () => {
      const miss = play(createInitialSave(), gameId, result(below));
      expect(miss.unlocked).not.toContain(id);
      const hit = play(miss.save, gameId, result(reached), 'challenge', 42);
      expect(hit.unlocked).toContain(id);
      expect(hit.save.achievements[id]).toEqual({ unlockedAt: 42 });
    });
  }

  it('a stat of another game never counts', () => {
    expect(play(createInitialSave(), 'office', result({ destructionPercent: 100 })).unlocked).not.toContain(
      'castleDestroyer',
    );
  });

  it('catapultMaster: winning Asedio medieval with three stars', () => {
    expect(play(createInitialSave(), 'siege', result({}, 2)).unlocked).not.toContain('catapultMaster');
    expect(play(createInitialSave(), 'siege', result({}, 3)).unlocked).toContain('catapultMaster');
    expect(play(createInitialSave(), 'office', result({}, 3)).unlocked).not.toContain('catapultMaster');
  });

  it('bugSpecialist and printerDestroyer accumulate across matches, defeats included', () => {
    let state = play(createInitialSave(), 'office', result({ bugsSquashed: 8, printersDestroyed: 2 }));
    state = play(state.save, 'office', result({ bugsSquashed: 8, printersDestroyed: 2 }, 0, 'lose'));
    expect(state.save.challengeTotals.office).toEqual({ bugsSquashed: 16, printersDestroyed: 4 });
    expect(state.save.achievements).toEqual({});
    state = play(state.save, 'office', result({ bugsSquashed: 4, printersDestroyed: 1 }));
    expect(state.unlocked).toEqual(['bugSpecialist', 'printerDestroyer']);
  });

  it('stressEliminated on completing every registered level; champion with three stars in all', () => {
    const [last, ...others] = [...games].reverse();
    let state = { save: createInitialSave(), unlocked: [] as AchievementId[] };
    for (const game of others) state = play(state.save, game.id, result({}, 3));
    expect(state.unlocked).not.toContain('stressEliminated');
    state = play(state.save, last!.id, result({}, 2));
    expect(state.unlocked).toEqual(['stressEliminated']);
    state = play(state.save, last!.id, result({}, 3));
    expect(state.unlocked).toEqual(['champion']);
  });

  it('each achievement is granted only once and keeps its first date', () => {
    const first = play(createInitialSave(), 'office', result({ maxCombo: 20 }), 'challenge', 10);
    const again = play(first.save, 'office', result({ maxCombo: 30 }), 'challenge', 99);
    expect(again.unlocked).toEqual([]);
    expect(again.save.achievements.comboMaster).toEqual({ unlockedAt: 10 });
  });

  it('survives a reload (stored and normalised)', () => {
    const { save } = play(createInitialSave(), 'office', result({ maxCombo: 20, bugsSquashed: 3 }));
    const reloaded = normalizeSave(JSON.parse(JSON.stringify(save)));
    expect(reloaded.achievements).toEqual(save.achievements);
    expect(reloaded.challengeTotals).toEqual({ office: { maxCombo: 20, bugsSquashed: 3 } });
  });
});

describe('free mode', () => {
  it('grants no achievement and leaves records, stars, progress and challenge stats untouched', () => {
    let state = play(createInitialSave(), 'siege', result({ destructionPercent: 50 }, 1));
    const before = state.save;
    const big = result({ destructionPercent: 100, bestShotPercent: 100, maxCombo: 99, bugsSquashed: 99 }, 3);
    state = play(before, 'siege', big, 'free');
    state = play(state.save, 'office', big, 'free');
    expect(state.unlocked).toEqual([]);
    expect(state.save.achievements).toEqual(before.achievements);
    expect(state.save.levels).toEqual(before.levels);
    expect(state.save.challengeTotals).toEqual(before.challengeTotals);
  });

  it('keeps its own stats: plays, time and best score per game', () => {
    let save = createInitialSave();
    save = applyResult(save, { gameId: 'siege', mode: 'free', result: { ...result(), score: 700, activeTimeMs: 2000 } });
    save = applyResult(save, { gameId: 'siege', mode: 'free', result: { ...result(), score: 400, activeTimeMs: 3000 } });
    expect(save.freeModeStats).toEqual({ siege: { plays: 2, activeTimeMs: 5000, bestScore: 700 } });
  });
});

describe('reset', () => {
  it('erases achievements, challenge totals and free mode stats too', () => {
    let { save } = play(createInitialSave(), 'office', result({ maxCombo: 20 }));
    save = applyResult(save, { gameId: 'chain', mode: 'free', result: result() });
    const reset = resetProgress(save);
    expect(reset.achievements).toEqual({});
    expect(reset.freeModeStats).toEqual({});
    expect(reset.challengeTotals).toEqual({});
  });
});
