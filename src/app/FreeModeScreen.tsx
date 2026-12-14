import type { CSSProperties } from 'react';
import type { GameDefinition } from '../games/contract';
import { t } from '../i18n/es';
import type { SaveData } from '../progress/save';
import { Icon } from './ui';

export type FreeLimits = { timeLimit: boolean; attemptLimit: boolean };

type Props = {
  games: GameDefinition[];
  save: SaveData;
  limits: FreeLimits;
  onLimitsChange(limits: FreeLimits): void;
  onPlay(id: string): void;
  onHome(): void;
};

/** Pick any game, optionally without limits; its stats stay apart from the challenge. */
export function FreeModeScreen({ games, save, limits, onLimitsChange, onPlay, onHome }: Props) {
  return (
    <section className="page" aria-labelledby="free-title">
      <h1 id="free-title">{t.free.title}</h1>
      <p className="page-intro">{t.free.intro}</p>

      <fieldset className="field-group">
        <legend>{t.free.options}</legend>
        <label className="switch">
          <input
            type="checkbox"
            checked={!limits.timeLimit}
            onChange={(e) => onLimitsChange({ ...limits, timeLimit: !e.target.checked })}
          />
          <span>{t.free.noTimeLimit}</span>
        </label>
        <label className="switch">
          <input
            type="checkbox"
            checked={!limits.attemptLimit}
            onChange={(e) => onLimitsChange({ ...limits, attemptLimit: !e.target.checked })}
          />
          <span>{t.free.noAttemptLimit}</span>
        </label>
      </fieldset>

      <h2 className="section-title">{t.free.stats}</h2>
      <ul className="cards">
        {games.map((game) => {
          const stats = save.freeModeStats[game.id] ?? {};
          return (
            <li key={game.id} className="card" style={{ '--game': game.color } as CSSProperties} data-testid={`free-${game.id}`}>
              <div className="card-body">
                <h3 className="card-title">{game.title}</h3>
                <p className="card-tagline">{game.tagline}</p>
                <p className="card-best">{t.free.plays(stats.plays ?? 0)}</p>
                <p className="card-best">{t.free.time(t.format.duration(stats.activeTimeMs ?? 0))}</p>
                <p className="card-best">{t.free.best(stats.bestScore ?? 0)}</p>
              </div>
              <button className="btn btn-card" onClick={() => onPlay(game.id)} aria-label={`${t.home.play}: ${game.title}`}>
                <Icon name="play" filled /> {t.home.play}
              </button>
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
