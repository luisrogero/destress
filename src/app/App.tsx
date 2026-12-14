import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AudioEngine } from '../audio/AudioEngine';
import { registry } from '../games/registry';
import { t } from '../i18n/es';
import {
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
import { HomeScreen } from './HomeScreen';
import { PlayScreen, type ResultInfo } from './PlayScreen';
import { SettingsDialog } from './SettingsDialog';
import { Icon, Logo, Modal } from './ui';

type Route = { name: 'home' } | { name: 'play'; id: string } | { name: 'congrats' };

function parseRoute(hash: string): Route {
  const [, first, second] = hash.replace(/^#/, '').split('/');
  if (first === 'play' && second) return { name: 'play', id: decodeURIComponent(second) };
  if (first === 'congrats') return { name: 'congrats' };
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

  // A locked or unknown level cannot be entered, not even by its address.
  const blocked = route.name === 'play' && levelStatus(games, save, route.id) === 'locked';
  useEffect(() => {
    if (!blocked) return;
    setNotice(t.app.lockedLevel);
    navigate('/');
  }, [blocked]);

  const updateSettings = (patch: Partial<Settings>) =>
    setSave((s) => ({ ...s, settings: { ...s.settings, ...patch } }));

  const handleResult = useCallback((record: MatchRecord): ResultInfo => {
    const before = saveRef.current;
    const after = applyResult(before, record);
    saveRef.current = after;
    setSave(after);
    return { newRecord: isNewRecord(before, record), offerAssist: shouldOfferAssist(after, record.gameId) };
  }, []);

  const play = (id: string) => {
    setNotice(null);
    navigate(`/play/${id}`);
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

  const playing = route.name === 'play' && !blocked ? registry.get(route.id) : undefined;

  return (
    <div className="app">
      {!persistent && (
        <p className="banner" role="status">
          {t.app.storageUnavailable}
        </p>
      )}

      {playing ? (
        <main className="screen screen-play" key={playing.id}>
          <PlayScreen
            game={playing}
            assist={getLevel(save, playing.id).assist}
            env={env}
            audio={audio}
            onResult={handleResult}
            onEnableAssist={() => setSave((s) => setAssist(s, playing.id, true))}
            onContinue={() => continueFrom(playing.id)}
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

          {route.name === 'congrats' ? (
            <main className="screen" key="congrats">
              <section className="congrats">
                <div className="congrats-trophy" aria-hidden="true">
                  <Icon name="trophy" />
                </div>
                <h1>{t.congrats.title}</h1>
                <p>{t.congrats.text}</p>
                <button className="btn btn-primary btn-lg" onClick={() => navigate('/')}>
                  <Icon name="home" /> {t.congrats.home}
                </button>
              </section>
            </main>
          ) : (
            <main className="screen" key="home">
              <HomeScreen
                games={games}
                save={save}
                canContinue={hasProgress(save)}
                onStart={() => play(games[0]!.id)}
                onContinue={continuePlaying}
                onPlay={play}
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
