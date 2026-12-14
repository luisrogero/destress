import type { OfficeStats } from '../contract';
import { createPlaceholderGame } from '../placeholder';

/** Provisional module: replaced by the real "Oficina en crisis" game. */
export default createPlaceholderGame<OfficeStats>({
  color: 0xff6b9a,
  starTimesMs: [20_000, 45_000],
  scorePerStar: 1000,
  winStats: { objectsDestroyed: 1, printersDestroyed: 0, bugsSquashed: 0, specialsDestroyed: 0, maxCombo: 1, accuracyPercent: 100 },
  loseStats: { objectsDestroyed: 0, printersDestroyed: 0, bugsSquashed: 0, specialsDestroyed: 0, maxCombo: 0, accuracyPercent: 0 },
});
