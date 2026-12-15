import type { CSSProperties } from 'react';
import type { PlayableGame } from '../games/contract';
import { t } from '../i18n/es';
import { getLevel } from '../progress/progression';
import type { SaveData } from '../progress/save';
import { Icon } from './ui';

const score = (n: number) => (n > 0 ? n.toLocaleString('es-AR') : t.stats.none);

/** Basic statistics: what the save already keeps for each built game. */
export function StatsScreen({ games, save, onHome }: { games: PlayableGame[]; save: SaveData; onHome(): void }) {
  return (
    <section className="page" aria-labelledby="stats-title">
      <h1 id="stats-title">{t.stats.title}</h1>
      <p className="page-intro">{t.stats.intro}</p>
      <ul className="cards">
        {games.map((game) => {
          const level = getLevel(save, game.id);
          return (
            <li key={game.id} className="card" style={{ '--game': game.color } as CSSProperties} data-testid={`stats-${game.id}`}>
              <h2 className="card-title">{game.title}</h2>
              <dl className="stats-list">
                <div>
                  <dt>{t.stats.stars}</dt>
                  <dd>{t.play.stars(level.bestStars)}</dd>
                </div>
                <div>
                  <dt>{t.stats.best}</dt>
                  <dd data-testid={`stats-best-${game.id}`}>{score(level.bestScore)}</dd>
                </div>
                <div>
                  <dt>{t.stats.assistedBest}</dt>
                  <dd data-testid={`stats-assisted-${game.id}`}>{score(level.assistedBestScore)}</dd>
                </div>
                <div>
                  <dt>{t.stats.attempts}</dt>
                  <dd data-testid={`stats-attempts-${game.id}`}>{level.attempts}</dd>
                </div>
                <div>
                  <dt>{t.stats.time}</dt>
                  <dd>{t.format.duration(level.activeTimeMs)}</dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ul>
      <button className="btn btn-secondary btn-lg" onClick={onHome}>
        <Icon name="home" /> {t.congrats.home}
      </button>
    </section>
  );
}
