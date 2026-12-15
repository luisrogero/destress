import { useState, type CSSProperties } from 'react';
import { isPlayable, type GameDefinition } from '../games/contract';
import { t } from '../i18n/es';
import { ACHIEVEMENT_IDS } from '../progress/achievements';
import { completedCount, getLevel, levelStatus, type LevelStatus } from '../progress/progression';
import type { SaveData } from '../progress/save';
import { CardArt } from './CardArt';
import { Icon, Logo, type IconName } from './ui';

type Props = {
  games: GameDefinition[];
  save: SaveData;
  /** There is progress and a playable level to continue with. */
  canContinue: boolean;
  /** Free mode is open (the 8 challenges completed, or kept from 1.0). */
  freeOpen: boolean;
  /** Title of the game «Pausa rápida» would play. */
  quickTitle: string;
  onStart(): void;
  onContinue(): void;
  onPlay(id: string): void;
  onOpen(path: string): void;
  onSettings(): void;
};

const STATUS_ICON: Record<LevelStatus, IconName> = { locked: 'lock', available: 'play', completed: 'check' };

export function HomeScreen(props: Props) {
  const { games, save, canContinue, freeOpen, quickTitle, onStart, onContinue, onPlay, onOpen, onSettings } = props;
  const [phrase] = useState(() => t.phrases[Math.floor(Math.random() * t.phrases.length)]);
  const done = completedCount(games, save);
  const earned = ACHIEVEMENT_IDS.filter((id) => save.achievements[id]).length;

  return (
    <div className="home">
      <section className="hero">
        <h1 className="hero-title">
          <Logo size="lg" /> <span className="version">{t.app.version}</span>
        </h1>
        <p className="slogan">{t.app.slogan}</p>
        <p className="description">{t.app.description}</p>
        <p className="phrase" data-testid="phrase">
          “{phrase}”
        </p>
        <div className="hero-actions">
          {canContinue && (
            <button className="btn btn-primary btn-lg" onClick={onContinue}>
              <Icon name="arrow" /> {t.home.continue}
            </button>
          )}
          <button className={`btn btn-lg ${canContinue ? 'btn-secondary' : 'btn-primary'}`} onClick={onStart}>
            <Icon name="play" filled /> {t.home.start}
          </button>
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

      <section className="modes" aria-labelledby="modes-title">
        <h2 id="modes-title" className="section-title">
          {t.home.modes}
        </h2>
        <div className="mode-list">
          <div className="mode" data-testid="quick-entry">
            <h3 className="mode-title">
              <Icon name="cup" /> {t.home.quick}
            </h3>
            <p className="mode-text">{t.home.quickText(quickTitle)}</p>
            <button className="btn btn-secondary" onClick={() => onOpen('/quick')}>
              <Icon name="play" filled /> {t.home.quick}
            </button>
          </div>
          <div className={`mode ${freeOpen ? '' : 'mode-locked'}`} data-testid="free-mode-entry">
            <h3 className="mode-title">
              <Icon name={freeOpen ? 'play' : 'lock'} /> {t.home.free}
            </h3>
            <p className="mode-text">{freeOpen ? t.home.freeText : t.free.locked}</p>
            <button className="btn btn-secondary" disabled={!freeOpen} onClick={() => onOpen('/free')}>
              <Icon name={freeOpen ? 'play' : 'lock'} filled={freeOpen} /> {t.home.free}
            </button>
          </div>
        </div>
      </section>

      <section aria-labelledby="levels-title">
        <h2 id="levels-title" className="section-title">
          {t.home.levels}
        </h2>
        <p className="section-intro">{t.home.levelsIntro}</p>
        <ul className="cards">
          {games.map((game, index) => {
            const status = levelStatus(games, save, game.id);
            const level = getLevel(save, game.id);
            const playable = isPlayable(game);
            const state = playable ? status : 'soon';
            const difficulty = t.home.difficulty[game.difficulty - 1]!;
            return (
              <li
                key={game.id}
                className={`card card-${state}`}
                style={{ '--game': game.color, '--i': index } as CSSProperties}
                data-testid={`card-${game.id}`}
              >
                <div className="card-media">
                  <CardArt game={game} />
                  {(state === 'locked' || state === 'soon') && (
                    <span className="card-lock" aria-hidden="true">
                      <Icon name="lock" />
                    </span>
                  )}
                </div>
                <div className="card-body">
                  <p className="card-level">{t.home.level(index + 1)}</p>
                  <h3 className="card-title">{game.title}</h3>
                  <ul className="card-meta">
                    <li data-testid={`category-${game.id}`}>
                      <span className="visually-hidden">{t.home.category(t.categories[game.category])}</span>
                      <span aria-hidden="true">{t.categories[game.category]}</span>
                    </li>
                    {/* Duration and difficulty are estimates until a game is built: not shown before. */}
                    {playable && (
                      <>
                        <li data-testid={`duration-${game.id}`}>
                          <span className="visually-hidden">{t.home.durationLabel(game.durationMin)}</span>
                          <span aria-hidden="true">{t.home.duration(game.durationMin)}</span>
                        </li>
                        <li data-testid={`difficulty-${game.id}`}>
                          <span className="visually-hidden">{t.home.difficultyLabel(difficulty)}</span>
                          <span className="dots" aria-hidden="true">
                            {[1, 2, 3].map((n) => (
                              <i key={n} className={n <= game.difficulty ? 'on' : ''} />
                            ))}
                            {difficulty}
                          </span>
                        </li>
                      </>
                    )}
                  </ul>
                  {playable && <p className="card-tagline">{game.tagline}</p>}
                  {playable ? (
                    <p className={`status status-${status}`} data-testid={`status-${game.id}`}>
                      <Icon name={STATUS_ICON[status]} filled={status === 'available'} /> {t.home.status[status]}
                    </p>
                  ) : (
                    <p className="status status-soon" data-testid={`status-${game.id}`}>
                      <Icon name="star" /> {t.home.comingSoon}
                    </p>
                  )}
                  {playable && status === 'completed' && (level.bestScore > 0 || level.assistedBestScore === 0) && (
                    <p className="card-best">
                      <span className="stars-inline" role="img" aria-label={t.play.stars(level.bestStars)}>
                        {[1, 2, 3].map((n) => (
                          <Icon key={n} name="star" filled={n <= level.bestStars} />
                        ))}
                      </span>
                      {t.home.best(level.bestScore)}
                    </p>
                  )}
                  {playable && level.assistedBestScore > 0 && (
                    <p className="card-best" data-testid={`assisted-best-${game.id}`}>
                      <Icon name="assist" /> {t.home.assistedBest(level.assistedBestScore)}
                    </p>
                  )}
                </div>
                {playable && (
                  <button
                    className="btn btn-card"
                    disabled={status === 'locked'}
                    onClick={() => onPlay(game.id)}
                    aria-label={`${t.home.play}: ${game.title}`}
                  >
                    {status === 'locked' ? <Icon name="lock" /> : <Icon name="play" filled />}
                    {t.home.play}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="more" aria-labelledby="more-title">
        <h2 id="more-title" className="section-title">
          {t.home.more}
        </h2>
        <div className="more-actions">
          <button className="btn btn-secondary btn-lg" onClick={() => onOpen('/achievements')}>
            <Icon name="trophy" /> {t.home.achievements} ({t.achievements.count(earned, ACHIEVEMENT_IDS.length)})
          </button>
          <button className="btn btn-secondary btn-lg" onClick={() => onOpen('/stats')}>
            <Icon name="stats" /> {t.home.stats}
          </button>
          <button className="btn btn-secondary btn-lg" onClick={onSettings}>
            <Icon name="settings" /> {t.home.settings}
          </button>
        </div>
      </section>
    </div>
  );
}
