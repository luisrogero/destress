import { useState, type CSSProperties } from 'react';
import type { GameDefinition } from '../games/contract';
import { t } from '../i18n/es';
import { completedCount, getLevel, levelStatus, type LevelStatus } from '../progress/progression';
import type { SaveData } from '../progress/save';
import { Icon, Logo, type IconName } from './ui';

type Props = {
  games: GameDefinition[];
  save: SaveData;
  canContinue: boolean;
  onStart(): void;
  onContinue(): void;
  onPlay(id: string): void;
};

const STATUS_ICON: Record<LevelStatus, IconName> = { locked: 'lock', available: 'play', completed: 'check' };

export function HomeScreen({ games, save, canContinue, onStart, onContinue, onPlay }: Props) {
  const [phrase] = useState(() => t.phrases[Math.floor(Math.random() * t.phrases.length)]);
  const done = completedCount(games, save);

  return (
    <div className="home">
      <section className="hero">
        <h1 className="hero-title">
          <Logo size="lg" />
        </h1>
        <p className="slogan">{t.app.slogan}</p>
        <p className="description">{t.app.description}</p>
        <p className="phrase" data-testid="phrase">
          “{phrase}”
        </p>
        <div className="hero-actions">
          <button className="btn btn-primary btn-lg" onClick={onStart}>
            <Icon name="play" filled /> {t.home.start}
          </button>
          {canContinue && (
            <button className="btn btn-secondary btn-lg" onClick={onContinue}>
              <Icon name="arrow" /> {t.home.continue}
            </button>
          )}
        </div>
      </section>

      <section className="progress-block" aria-label={t.home.progressLabel}>
        <div className="progress-head">
          <span>{t.home.progressLabel}</span>
          <span>{t.home.progress(done, games.length)}</span>
        </div>
        <div
          className="progress-bar"
          role="progressbar"
          aria-label={t.home.progressLabel}
          aria-valuemin={0}
          aria-valuemax={games.length}
          aria-valuenow={done}
          aria-valuetext={t.home.progress(done, games.length)}
        >
          <span style={{ width: `${(done / games.length) * 100}%` }} />
        </div>
      </section>

      <section aria-labelledby="levels-title">
        <h2 id="levels-title" className="section-title">
          {t.home.levels}
        </h2>
        <ul className="cards">
          {games.map((game, index) => {
            const status = levelStatus(games, save, game.id);
            const level = getLevel(save, game.id);
            return (
              <li
                key={game.id}
                className={`card card-${status}`}
                style={{ '--game': game.color } as CSSProperties}
                data-testid={`card-${game.id}`}
              >
                <div className="card-art" aria-hidden="true">
                  <span>{index + 1}</span>
                </div>
                <div className="card-body">
                  <p className="card-level">{t.home.level(index + 1)}</p>
                  <h3 className="card-title">{game.title}</h3>
                  <p className="card-tagline">{game.tagline}</p>
                  <p className={`status status-${status}`} data-testid={`status-${game.id}`}>
                    <Icon name={STATUS_ICON[status]} filled={status === 'available'} /> {t.home.status[status]}
                  </p>
                  {status === 'completed' && (
                    <p className="card-best">
                      <span className="stars-inline" aria-label={t.play.stars(level.bestStars)}>
                        {[1, 2, 3].map((n) => (
                          <Icon key={n} name="star" filled={n <= level.bestStars} />
                        ))}
                      </span>
                      {t.home.best(level.bestScore)}
                    </p>
                  )}
                </div>
                <button
                  className="btn btn-card"
                  disabled={status === 'locked'}
                  onClick={() => onPlay(game.id)}
                  aria-label={`${t.home.play}: ${game.title}`}
                >
                  {status === 'locked' ? <Icon name="lock" /> : <Icon name="play" filled />}
                  {t.home.play}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
