import { t } from '../i18n/es';
import { ACHIEVEMENT_IDS } from '../progress/achievements';
import type { SaveData } from '../progress/save';
import { Icon } from './ui';

/** The nine achievements: earned or pending, told by icon and text, with their condition. */
export function AchievementsScreen({ save, onHome }: { save: SaveData; onHome(): void }) {
  const earned = ACHIEVEMENT_IDS.filter((id) => save.achievements[id]).length;
  return (
    <section className="page" aria-labelledby="achievements-title">
      <h1 id="achievements-title">{t.achievements.title}</h1>
      <p className="page-intro">{t.achievements.intro}</p>
      <p className="page-count">{t.achievements.count(earned, ACHIEVEMENT_IDS.length)}</p>
      <ul className="achievements">
        {ACHIEVEMENT_IDS.map((id) => {
          const unlocked = Boolean(save.achievements[id]);
          const item = t.achievements.items[id];
          return (
            <li key={id} className={`achievement ${unlocked ? 'achievement-on' : ''}`} data-testid={`achievement-${id}`}>
              <span className="achievement-icon" aria-hidden="true">
                <Icon name={unlocked ? 'trophy' : 'lock'} />
              </span>
              <div>
                <h2 className="achievement-name">{item.name}</h2>
                <p className="achievement-condition">{item.condition}</p>
                <p className={`status ${unlocked ? 'status-completed' : 'status-locked'}`}>
                  <Icon name={unlocked ? 'check' : 'lock'} /> {unlocked ? t.achievements.unlocked : t.achievements.locked}
                </p>
              </div>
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
