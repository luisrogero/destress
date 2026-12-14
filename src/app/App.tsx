import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AudioEngine } from '../audio/AudioEngine';
import { registry } from '../games/registry';
import { t } from '../i18n/es';
import { unlockAchievements } from '../progress/achievements';
import {
  allCompleted,
  applyResult,
  firstUnfinished,
  getLevel,
  hasProgress,
  isNewRecord,
  levelStatus,
  nextGame,
  resetProgress,
  setAssist,
  shouldOfferAssist,
  type MatchRecord,
} from '../progress/progression';
import type { SaveData, Settings } from '../progress/save';
import { getBrowserStorage, loadSave, writeSave } from '../progress/storage';
import { AchievementsScreen } from './AchievementsScreen';
import { CongratsScreen } from './CongratsScreen';
import { FreeModeScreen, type FreeLimits } from './FreeModeScreen';
import { HomeScreen } from './HomeScreen';
import { PlayScreen, type ResultInfo } from './PlayScreen';
import { SettingsDialog } from './SettingsDialog';
import { Icon, Logo, Modal } from './ui';

type Route =
  | { name: 'home' }
  | { name: 'play'; id: string }
  | { name: 'congrats' }
  | { name: 'achievements' }
  | { name: 'free' }
  | { name: 'free-play'; id: string };

function parseRoute(hash: string): Route {
  const [, first, second] = hash.replace(/^#/, '').split('/');
  if (first === 'play' && second) return { name: 'play', id: decodeURIComponent(second) };
  if (first === 'free' && second) return { name: 'free-play', id: decodeURIComponent(second) };
  if (first === 'free') return { name: 'free' };
  if (first === 'congrats') return { name: 'congrats' };
  if (first === 'achievements') return { name: 'achievements' };
  return { name: 'home' };
}

const subscribeHash = (cb: () => void) => {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
};

const navigate = (path: string) => {
  window.location.hash = `#${path}`;
};

const reducedMotionQuery = '(prefers-reduced-motion: reduce)';
const subscribeMotion = (cb: () => void) => {
  const mq = window.matchMedia(reducedMotionQuery);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};

export function App() {
  const [storage] = useState(getBrowserStorage);
  const [initial] = useState(() => loadSave(storage));
  const [save, setSave] = useState<SaveData>(initial.data);
  const [persistent, setPersistent] = useState(initial.persistent);
  const saveRef = useRef(save);
  saveRef.current = save;
  const [audio] = useState(() => new AudioEngine(initial.data.settings));
  const [dialog, setDialog] = useState<'help' | 'settings' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [freeLimits, setFreeLimits] = useState<FreeLimits>({ timeLimit: true, attemptLimit: true });

  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash);
  const route = parseRoute(hash);
  const games = useMemo(() => registry.list(), []);
  const systemReducedMotion = useSyncExternalStore(subscribeMotion, () => window.matchMedia(reducedMotionQuery).matches);
  const reducedMotion = save.settings.reducedMotion ?? systemReducedMotion;
  const env = useMemo(
    () => ({ reducedMotion, screenShake: save.settings.screenShake }),
    [reducedMotion, save.settings.screenShake],
  );

  useEffect(() => {
    if (!writeSave(storage, save)) setPersistent(false);
  }, [storage, save]);

  useEffect(() => audio.configure(save.settings), [audio, save.settings]);

  useEffect(() => {
    document.documentElement.dataset.motion = reducedMotion ? 'reduced' : 'full';
  }, [reducedMotion]);

  // Browsers only allow sound after a user gesture, and nothing should sound
  // before one anyway: the audio context is created on the first interaction.
  useEffect(() => {
    const unlock = () => audio.unlock();
    const click = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest('button')) audio.play('ui-click');
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    document.addEventListener('click', click);
    return () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      document.removeEventListener('click', click);
    };
  }, [audio]);

  // A locked or unknown level cannot be entered, not even by its address; nor
  // can free mode or the congratulations before the three levels are completed.
  const done = allCompleted(games, save);
  const blocked =
    route.name === 'play'
      ? levelStatus(games, save, route.id) === 'locked'
      : route.name === 'free-play'
        ? !done || !registry.get(route.id)
        : (route.name === 'free' || route.name === 'congrats') && !done;
  const blockedNotice = route.name === 'play' ? t.app.lockedLevel : t.free.lockedNotice;
  useEffect(() => {
    if (!blocked) return;
    setNotice(blockedNotice);
    navigate('/');
  }, [blocked, blockedNotice]);

  const updateSettings = (patch: Partial<Settings>) =>
    setSave((s) => ({ ...s, settings: { ...s.settings, ...patch } }));

  const handleResult = useCallback((record: MatchRecord): ResultInfo => {
    const before = saveRef.current;
    const { save: after, unlocked } = unlockAchievements(applyResult(before, record), record, games);
    saveRef.current = after;
    setSave(after);
    return {
      newRecord: isNewRecord(before, record),
      offerAssist: record.mode === 'challenge' && shouldOfferAssist(after, record.gameId),
      unlocked,
    };
  }, [games]);

  const play = (id: string) => {
    setNotice(null);
    navigate(`/play/${id}`);
  };

  const goTo = (path: string) => {
    setNotice(null);
    navigate(path);
  };

  const continueFrom = (id: string) => {
    const next = nextGame(games, id);
    navigate(next ? `/play/${next.id}` : '/congrats');
  };

  const continuePlaying = () => {
    const next = firstUnfinished(games, save);
    if (next) play(next.id);
    else navigate('/congrats');
  };

  const playing = (route.name === 'play' || route.name === 'free-play') && !blocked ? registry.get(route.id) : undefined;
  const free = route.name === 'free-play';

  return (
    <div className="app">
      {!persistent && (
        <p className="banner" role="status">
          {t.app.storageUnavailable}
        </p>
      )}

      {playing ? (
        <main className="screen screen-play" key={`${route.name}-${playing.id}`}>
          <PlayScreen
            game={playing}
            assist={!free && getLevel(save, playing.id).assist}
            options={free ? { mode: 'free', ...freeLimits } : { mode: 'challenge', timeLimit: true, attemptLimit: true }}
            env={env}
            audio={audio}
            onResult={handleResult}
            onEnableAssist={() => setSave((s) => setAssist(s, playing.id, true))}
            onContinue={() => (free ? navigate('/free') : continueFrom(playing.id))}
            onMenu={() => navigate('/')}
          />
        </main>
      ) : (
        <>
          <header className="topbar">
            <a className="topbar-logo" href="#/" aria-label={t.app.name}>
              <Logo />
            </a>
            <nav className="topbar-actions" aria-label={t.nav.menu}>
              <button
                className="btn btn-icon"
                onClick={() => updateSettings({ muted: !save.settings.muted })}
                aria-label={save.settings.muted ? t.nav.soundOff : t.nav.soundOn}
                aria-pressed={!save.settings.muted}
                title={save.settings.muted ? t.nav.soundOff : t.nav.soundOn}
                data-testid="sound-toggle"
              >
                <Icon name={save.settings.muted ? 'soundOff' : 'soundOn'} />
              </button>
              <button className="btn btn-icon" onClick={() => setDialog('help')} aria-label={t.nav.help} title={t.nav.help}>
                <Icon name="help" />
              </button>
              <button
                className="btn btn-icon"
                onClick={() => setDialog('settings')}
                aria-label={t.nav.settings}
                title={t.nav.settings}
              >
                <Icon name="settings" />
              </button>
            </nav>
          </header>

          {notice && (
            <p className="notice" role="status">
              <Icon name="lock" /> {notice}
            </p>
          )}

          {route.name === 'congrats' && !blocked ? (
            <main className="screen" key="congrats">
              <CongratsScreen
                games={games}
                save={save}
                audio={audio}
                onReplay={() => play(games[0]!.id)}
                onFree={() => goTo('/free')}
                onHome={() => goTo('/')}
              />
            </main>
          ) : route.name === 'free' && !blocked ? (
            <main className="screen" key="free">
              <FreeModeScreen
                games={games}
                save={save}
                limits={freeLimits}
                onLimitsChange={setFreeLimits}
                onPlay={(id) => goTo(`/free/${id}`)}
                onHome={() => goTo('/')}
              />
            </main>
          ) : route.name === 'achievements' ? (
            <main className="screen" key="achievements">
              <AchievementsScreen save={save} onHome={() => goTo('/')} />
            </main>
          ) : (
            <main className="screen" key="home">
              <HomeScreen
                games={games}
                save={save}
                canContinue={hasProgress(save)}
                allDone={done}
                onStart={() => play(games[0]!.id)}
                onContinue={continuePlaying}
                onPlay={play}
                onOpen={goTo}
              />
            </main>
          )}
        </>
      )}

      <Modal open={dialog === 'help'} title={t.help.title} onCancel={() => setDialog(null)}>
        <div className="modal-head">
          <h2 className="modal-title">{t.help.title}</h2>
          <button className="btn btn-icon" onClick={() => setDialog(null)} aria-label={t.nav.close}>
            <Icon name="close" />
          </button>
        </div>
        <ul className="help-list">
          {t.help.items.map((item) => (
            <li key={item}>
              <Icon name="check" /> {item}
            </li>
          ))}
        </ul>
      </Modal>

      <SettingsDialog
        open={dialog === 'settings'}
        settings={save.settings}
        onChange={updateSettings}
        onResetProgress={() => setSave(resetProgress)}
        onClose={() => setDialog(null)}
      />
    </div>
  );
}
