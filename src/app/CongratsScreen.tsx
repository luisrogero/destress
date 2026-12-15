import { useEffect, useState, type CSSProperties } from 'react';
import type { AudioEngine } from '../audio/AudioEngine';
import { CONFIG } from '../config';
import type { GameDefinition } from '../games/contract';
import { t } from '../i18n/es';
import { ACHIEVEMENT_IDS } from '../progress/achievements';
import { getLevel, totalScore } from '../progress/progression';
import type { SaveData } from '../progress/save';
import { shareDeStress, wishlistMailto, type ShareOutcome } from './share';
import { Icon } from './ui';

type Props = {
  games: GameDefinition[];
  save: SaveData;
  audio: AudioEngine;
  onReplay(): void;
  /** Only while free mode is open. */
  onFree?: () => void;
  onHome(): void;
};

/** Final screen of the challenge: the reward, the summary and the invitation to ask for DeStress 2.0. */
export function CongratsScreen({ games, save, audio, onReplay, onFree, onHome }: Props) {
  const [share, setShare] = useState<ShareOutcome | null>(null);
  const levels = games.map((g) => getLevel(save, g.id));
  const totalTime = levels.reduce((sum, l) => sum + l.activeTimeMs, 0);
  const attempts = levels.reduce((sum, l) => sum + l.attempts, 0);
  const stars = levels.reduce((sum, l) => sum + l.bestStars, 0);
  const unlocked = ACHIEVEMENT_IDS.filter((id) => save.achievements[id]);
  const url = window.location.href.split('#')[0]!;

  useEffect(() => audio.play('victory'), [audio]);

  return (
    <section className="congrats">
      <div className="confetti" aria-hidden="true">
        {Array.from({ length: 28 }, (_, i) => (
          <span key={i} style={{ '--i': i } as CSSProperties} />
        ))}
      </div>
      <div className="congrats-trophy" aria-hidden="true">
        <Icon name="trophy" />
      </div>
      <h1>{t.congrats.title}</h1>
      {t.congrats.paragraphs.map((p) => (
        <p key={p}>{p}</p>
      ))}
      <a className="congrats-email" href={wishlistMailto()}>
        {CONFIG.contact.email}
      </a>
      <p>{t.congrats.closing}</p>
      <div className="hero-actions">
        <a className="btn btn-primary btn-lg" href={wishlistMailto()}>
          <Icon name="mail" /> {t.congrats.want}
        </a>
        <button className="btn btn-secondary btn-lg" onClick={async () => setShare(await shareDeStress(navigator, url))}>
          <Icon name="share" /> {t.congrats.share}
        </button>
      </div>
      {share === 'copied' && (
        <p className="notice" role="status">
          <Icon name="check" /> {t.congrats.shareCopied}
        </p>
      )}
      {share === 'manual' && (
        <label className="share-manual" role="status">
          <span>{t.congrats.shareManual}</span>
          <input readOnly value={url} aria-label={t.congrats.shareLinkLabel} onFocus={(e) => e.target.select()} />
        </label>
      )}

      <h2 className="section-title">{t.congrats.stats}</h2>
      <dl className="congrats-stats">
        <div>
          <dt>{t.congrats.totalScore}</dt>
          <dd data-testid="total-score">{totalScore(save).toLocaleString('es-AR')}</dd>
        </div>
        <div>
          <dt>{t.congrats.totalTime}</dt>
          <dd data-testid="total-time">{t.format.duration(totalTime)}</dd>
        </div>
        <div>
          <dt>{t.congrats.attempts}</dt>
          <dd data-testid="total-attempts">{attempts}</dd>
        </div>
        <div>
          <dt>{t.congrats.stars}</dt>
          <dd data-testid="total-stars">{t.congrats.starsValue(stars, games.length * 3)}</dd>
        </div>
      </dl>

      <h2 className="section-title">{t.congrats.challenges}</h2>
      <ul className="congrats-list">
        {games.map((game, i) => (
          <li key={game.id} style={{ '--game': game.color } as CSSProperties}>
            <strong>{game.title}</strong>
            <span className="stars-inline" role="img" aria-label={t.play.stars(levels[i]!.bestStars)}>
              {[1, 2, 3].map((n) => (
                <Icon key={n} name="star" filled={n <= levels[i]!.bestStars} />
              ))}
            </span>
            <span>{t.congrats.challengeLine(levels[i]!.bestScore, levels[i]!.attempts)}</span>
          </li>
        ))}
      </ul>

      <h2 className="section-title">{t.congrats.achievements}</h2>
      {unlocked.length === 0 ? (
        <p>{t.congrats.noAchievements}</p>
      ) : (
        <ul className="congrats-list">
          {unlocked.map((id) => (
            <li key={id}>
              <Icon name="trophy" /> {t.achievements.items[id].name}
            </li>
          ))}
        </ul>
      )}

      <div className="hero-actions">
        <button className="btn btn-secondary btn-lg" onClick={onReplay}>
          <Icon name="restart" /> {t.congrats.replay}
        </button>
        {onFree && (
          <button className="btn btn-secondary btn-lg" onClick={onFree}>
            <Icon name="play" filled /> {t.congrats.free}
          </button>
        )}
        <button className="btn btn-ghost btn-lg" onClick={onHome}>
          <Icon name="home" /> {t.congrats.home}
        </button>
      </div>
    </section>
  );
}
