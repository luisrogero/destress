import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AudioEngine, type AudioSettings } from '../audio/AudioEngine';
import { CONFIG } from '../config';
import { isPlayable } from '../games/contract';
import { registry, testGames } from '../games/registry';
import { t } from '../i18n/es';
import { unlockAchievements } from '../progress/achievements';
import {
  acceptAssist,
  applyResult,
  assistedRecords,
  assistToOffer,
  canStart,
  firstUnfinished,
  freeModeGames,
  getLevel,
  hasProgress,
  isNewRecord,
  nextGame,
  quickPauseGame,
  resetProgress,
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
import { StatsScreen } from './StatsScreen';
import { Icon, Logo, Modal } from './ui';

type Route =
  | { name: 'home' }
  | { name: 'play'; id: string }
  | { name: 'congrats' }
  | { name: 'achievements' }
  | { name: 'stats' }
  | { name: 'quick' }
  | { name: 'free' }
  | { name: 'free-play'; id: string };

function parseRoute(hash: string): Route {
  const [, first, second] = hash.replace(/^#/, '').split('/');
  if (first === 'play' && second) return { name: 'play', id: decodeURIComponent(second) };
  if (first === 'free' && second) return { name: 'free-play', id: decodeURIComponent(second) };
  if (first === 'free') return { name: 'free' };
  if (first === 'congrats') return { name: 'congrats' };
  if (first === 'achievements') return { name: 'achievements' };
  if (first === 'stats') return { name: 'stats' };
  if (first === 'quick') return { name: 'quick' };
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

// Until the settings dialog is redesigned, the audio engine only knows one volume, mute and music on/off.
const audioSettings = (s: Settings): AudioSettings => ({ muted: s.silent, volume: s.masterVolume, music: s.musicVolume > 0 });

export function App() {
  const [storage] = useState(getBrowserStorage);
  const [initial] = useState(() => loadSave(storage));
  const [save, setSave] = useState<SaveData>(initial.data);
  const [persistent, setPersistent] = useState(initial.persistent);
  const saveRef = useRef(save);
  saveRef.current = save;
  const [audio] = useState(() => new AudioEngine(audioSettings(initial.data.settings)));
  const [dialog, setDialog] = useState<'help' | 'settings' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [freeLimits, setFreeLimits] = useState<FreeLimits>({ timeLimit: true, attemptLimit: true });

  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash);
  const route = parseRoute(hash);
  const games = useMemo(() => registry.list(), []);
  const systemReducedMotion = useSyncExternalStore(subscribeMotion, () => window.matchMedia(reducedMotionQuery).matches);
  const reducedMotion = save.settings.reducedMotion ?? systemReducedMotion;
  const { screenShake, graphicsQuality } = save.settings;
  const env = useMemo(
    () => ({ reducedMotion, screenShake, graphicsQuality }),
    [reducedMotion, screenShake, graphicsQuality],
  );

  // Not persistent also protects what is stored (e.g. a save whose backup could not be made).
  useEffect(() => {
    if (persistent && !writeSave(storage, save)) setPersistent(false);
  }, [storage, save, persistent]);

  useEffect(() => audio.configure(audioSettings(save.settings)), [audio, save.settings]);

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

  // A locked, unknown or «Próximamente» level cannot be entered, not even by
  // its address; nor can free mode before it opens. The 1.0 congratulations
  // are no longer part of the journey: only their address, for whoever
  // completed the three original games.
  const freeGames = freeModeGames(games, save);
  // Test build only: a test game opens by its address, outside the challenge.
  const testGame =
    import.meta.env.VITE_TEST_MODE === 'true' && route.name === 'play' ? testGames.get(route.id) : undefined;
  const freeOpen = freeGames.length > 0;
  const congratsOpen = CONFIG.legacyGames.every((id) => getLevel(save, id).completed);
  const blocked =
    route.name === 'play'
      ? !testGame && !canStart(games, save, route.id)
      : route.name === 'free-play'
        ? !freeGames.some((g) => g.id === route.id)
        : (route.name === 'free' && !freeOpen) || (route.name === 'congrats' && !congratsOpen);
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
    const game = registry.get(record.gameId)!;
    const full = { ...record, assisted: record.mode === 'challenge' && assistedRecords(game, before) };
    const { save: after, unlocked } = unlockAchievements(applyResult(before, full), full, games);
    saveRef.current = after;
    setSave(after);
    return {
      newRecord: isNewRecord(before, full),
      assistOffer: record.mode === 'challenge' ? assistToOffer(game, after) : undefined,
      unlocked,
    };
  }, [games]);

  /** Accepts the assist on offer and returns the assists now on. */
  const enableAssist = (id: string): readonly string[] => {
    const current = saveRef.current;
    const offer = assistToOffer(registry.get(id)!, current);
    const after = offer ? acceptAssist(current, id, offer.id) : current;
    saveRef.current = after;
    setSave(after);
    return getLevel(after, id).assists;
  };

  const play = (id: string) => {
    setNotice(null);
    navigate(`/play/${id}`);
  };

  const goTo = (path: string) => {
    setNotice(null);
    navigate(path);
  };

  // Past the last playable level (the next one is «Próximamente» or there is none): home.
  const continueFrom = (id: string) => {
    const next = nextGame(games, id);
    navigate(next && isPlayable(next) ? `/play/${next.id}` : '/');
  };

  const nextLevel = firstUnfinished(games, save);
  const quickGame = quickPauseGame(games, save);

  const routeGame =
    testGame ?? ((route.name === 'play' || route.name === 'free-play') && !blocked ? registry.get(route.id) : undefined);
    route.name === 'quick'
      ? quickGame
      : (route.name === 'play' || route.name === 'free-play') && !blocked
        ? registry.get(route.id)
        : undefined;
  const playing = routeGame && isPlayable(routeGame) ? routeGame : undefined;
  const free = route.name === 'free-play';
  const quick = route.name === 'quick';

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
            assists={free ? [] : getLevel(save, playing.id).assists}
            options={
              free
                ? { mode: 'free', ...freeLimits }
                : { mode: testGame ? 'quick' : 'challenge', timeLimit: true, attemptLimit: true }
            assists={free || quick ? [] : getLevel(save, playing.id).assists}
            options={
              free
                ? { mode: 'free', ...freeLimits }
                : { mode: quick ? 'quick' : 'challenge', timeLimit: true, attemptLimit: true }
            }
            env={env}
            audio={audio}
            onResult={handleResult}
            onEnableAssist={() => enableAssist(playing.id)}
            onContinue={() => (free ? navigate('/free') : quick ? navigate('/') : continueFrom(playing.id))}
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
                onClick={() => updateSettings({ silent: !save.settings.silent })}
                aria-label={save.settings.silent ? t.nav.soundOff : t.nav.soundOn}
                aria-pressed={!save.settings.silent}
                title={save.settings.silent ? t.nav.soundOff : t.nav.soundOn}
                data-testid="sound-toggle"
              >
                <Icon name={save.settings.silent ? 'soundOff' : 'soundOn'} />
              </button>
              <button className="btn btn-icon" onClick={() => setDialog('help')} aria-label={t.nav.help} title={t.nav.help}>
                <Icon name="help" />
              </button>
              <button className="btn btn-icon" onClick={() => goTo('/stats')} aria-label={t.nav.stats} title={t.nav.stats}>
                <Icon name="stats" />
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
                games={games.filter(isPlayable)}
                save={save}
                audio={audio}
                onReplay={() => play(games[0]!.id)}
                onFree={freeOpen ? () => goTo('/free') : undefined}
                onHome={() => goTo('/')}
              />
            </main>
          ) : route.name === 'free' && !blocked ? (
            <main className="screen" key="free">
              <FreeModeScreen
                games={freeGames}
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
          ) : route.name === 'stats' ? (
            <main className="screen" key="stats">
              <StatsScreen games={games.filter(isPlayable)} save={save} onHome={() => goTo('/')} />
            </main>
          ) : (
            <main className="screen" key="home">
              <HomeScreen
                games={games}
                save={save}
                canContinue={hasProgress(save) && nextLevel !== undefined}
                freeOpen={freeOpen}
                quickTitle={quickGame?.title ?? ''}
                onStart={() => play(games[0]!.id)}
                onContinue={() => nextLevel && play(nextLevel.id)}
                onPlay={play}
                onOpen={goTo}
                onSettings={() => setDialog('settings')}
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
