import type { ChainStats } from '../contract';
import { createPlaceholderGame } from '../placeholder';

/** Provisional module: replaced by the real "Reacción en cadena" game. */
export default createPlaceholderGame<ChainStats>({
  color: 0xa78bfa,
  starTimesMs: [20_000, 45_000],
  scorePerStar: 1000,
  winStats: { targetsActivatedPercent: 100, actionsUsed: 1, longestChain: 1 },
  loseStats: { targetsActivatedPercent: 0, actionsUsed: 0, longestChain: 0 },
});
