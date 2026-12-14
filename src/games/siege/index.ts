import type { SiegeStats } from '../contract';
import { createPlaceholderGame } from '../placeholder';

/** Provisional module: replaced by the real "Asedio medieval" game. */
export default createPlaceholderGame<SiegeStats>({
  color: 0xffa94d,
  starTimesMs: [20_000, 45_000],
  scorePerStar: 1000,
  winStats: { destructionPercent: 100, shotsUsed: 1, bestShotPercent: 100, knightLaunches: 0 },
  loseStats: { destructionPercent: 0, shotsUsed: 0, bestShotPercent: 0, knightLaunches: 0 },
});
