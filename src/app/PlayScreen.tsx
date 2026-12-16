import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { AudioEngine } from '../audio/AudioEngine';
import type { GameAssist, GameEnvironment, GameInstance, GameResult, GameStartOptions, PlayableGame } from '../games/contract';
import { t } from '../i18n/es';
import type { AchievementId } from '../progress/achievements';
import type { MatchRecord } from '../progress/progression';
import { setTestGame } from './testHook';
import { Icon, Modal } from './ui';

export type ResultInfo = { newRecord: boolean; assistOffer: GameAssist | undefined; unlocked: AchievementId[] };

type Props = {
  game: PlayableGame;
  /** Ids of the assists on. */
  assists: readonly string[];
  /** Mode and limits the game starts with (free mode can turn the limits off). */
  options: Omit<GameStartOptions, 'assist' | 'assists'>;
  env: GameEnvironment;
  audio: AudioEngine;
  /** Stores the match and tells the screen what to offer next. */
  onResult(record: MatchRecord): ResultInfo;
  /** Accepts the assist on offer; returns the assists now on. */
  onEnableAssist(): readonly string[];
  onContinue(): void;
  onMenu(): void;
};

type Phase = 'instructions' | 'loading' | 'playing' | 'paused' | 'result';
type Outcome = ResultInfo & { result: GameResult; message: string };

const pick = <T,>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)]!;

/** Common frame every game runs in: instructions, pause, restart, menu and result. */
export function PlayScreen({ game, assists, options, env, audio, onResult, onEnableAssist, onContinue, onMenu }: Props) {
  const [phase, setPhaseState] = useState<Phase>('instructions');
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  /** Assist on offer: a discreet message over the match; nothing changes until it is accepted. */
  const [offer, setOffer] = useState<GameAssist | undefined>(undefined);
  const phaseRef = useRef<Phase>('instructions');
  const stageRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<GameInstance | null>(null);
  const mountId = useRef(0);
  // Entering the level starts downloading the game (and the engine).
  const [modulePromise] = useState(() => game.load());

  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);

  const unmountGame = useCallback(() => {
    mountId.current++;
    instanceRef.current?.destroy();
    instanceRef.current = null;
    if (import.meta.env.VITE_TEST_MODE === 'true') setTestGame(null);
  }, []);

  const handleFinish = (result: GameResult) => {
    const info = onResult({ gameId: game.id, mode: options.mode, result });
    audio.play(result.outcome === 'win' ? 'victory' : 'defeat');
    setOutcome({ ...info, result, message: pick(t.play.loseMessages) });
    setOffer(info.assistOffer);
    setPhase('result');
  };
  const finishRef = useRef(handleFinish);
  finishRef.current = handleFinish;

  const mountGame = async (withAssists: readonly string[]) => {
    unmountGame();
    const id = mountId.current;
    setPhase('loading');
    const module = await modulePromise;
    if (id !== mountId.current || !stageRef.current) return;
    const startOptions = { ...options, assist: withAssists.length > 0, assists: withAssists };
    const instance = await module.init({
      container: stageRef.current,
      options: startOptions,
      env,
      sound: audio,
      onFinish: (result) => finishRef.current(result),
    });
    if (id !== mountId.current) {
      instance.destroy();
      return;
    }
    instanceRef.current = instance;
    if (import.meta.env.VITE_TEST_MODE === 'true') setTestGame(instance, startOptions, env);
    instance.start();
    setPhase('playing');
  };

  useEffect(() => unmountGame, [unmountGame]);

  // Its recorded sounds are downloaded on entering and released on leaving.
  useEffect(() => {
    audio.load(game.sounds ?? {});
    return () => audio.unload();
  }, [audio, game]);

  const pause = useCallback(() => {
    if (phaseRef.current !== 'playing') return;
    instanceRef.current?.pause();
    audio.setPaused(true);
    setPhase('paused');
  }, [setPhase, audio]);

  const resume = () => {
    if (phaseRef.current !== 'paused') return;
    instanceRef.current?.resume();
    audio.setPaused(false);
    setPhase('playing');
  };

  const restart = () => {
    if (!instanceRef.current) return;
    setOutcome(null);
    instanceRef.current.restart();
    audio.setPaused(false);
    setPhase('playing');
  };

  // Esc pauses (the pause dialog handles Esc to resume); leaving the tab or
  // the window pauses automatically.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || phaseRef.current !== 'playing') return;
      // Otherwise the same keystroke would close the pause dialog it opens.
      e.preventDefault();
      pause();
    };
    const onVisibility = () => {
      if (document.hidden) pause();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', pause);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', pause);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [pause]);

  const active = phase === 'playing' || phase === 'paused';
  const won = outcome?.result.outcome === 'win';

  return (
    <div className="play" style={{ '--game': game.color } as CSSProperties}>
      <header className="play-bar">
        <button className="btn btn-icon" onClick={onMenu} aria-label={t.play.menu} title={t.play.menu}>
          <Icon name="home" />
        </button>
        <h1 className="play-title">
          {game.title}
          {assists.length > 0 && <span className="badge">{t.play.assistOn}</span>}
          {options.mode === 'free' && <span className="badge">{t.free.badge}</span>}
          {options.mode === 'quick' && <span className="badge">{t.quick.badge}</span>}
        </h1>
        <button
          className="btn btn-icon"
          onClick={phase === 'paused' ? resume : pause}
          disabled={!active}
          aria-label={phase === 'paused' ? t.play.resume : t.play.pause}
          title={phase === 'paused' ? t.play.resume : t.play.pause}
        >
          <Icon name={phase === 'paused' ? 'play' : 'pause'} />
        </button>
        <button className="btn btn-icon" onClick={restart} disabled={!active} aria-label={t.play.restart} title={t.play.restart}>
          <Icon name="restart" />
        </button>
      </header>

      {offer && phase !== 'result' && (
        <aside className="assist-offer" aria-label={t.play.assistOffer} data-testid="assist-offer">
          <p>
            <Icon name="assist" /> <strong>{t.play.assistOffer}</strong> {t.assists[`${game.id}.${offer.id}`] ?? t.assists[offer.id]}
            {offer.changesConditions && <> {t.play.assistApart}</>}
          </p>
          <div className="assist-actions">
            <button className="btn btn-ghost" onClick={() => setOffer(undefined)}>
              {t.play.assistDecline}
            </button>
            <button
              className="btn btn-secondary"
              onClick={() => {
                const on = onEnableAssist();
                setOffer(undefined);
                setOutcome(null);
                void mountGame(on);
              }}
            >
              <Icon name="assist" /> {t.play.assistEnable}
            </button>
          </div>
        </aside>
      )}

      <div className="stage" ref={stageRef} data-testid="stage">
        {phase === 'loading' && <p className="stage-loading">{t.play.loading}</p>}
      </div>

      <Modal open={phase === 'instructions'} title={t.play.instructionsTitle} className="modal-game">
        <h2 className="modal-title">{game.title}</h2>
        <p className="modal-kicker">{t.play.instructionsTitle}</p>
        <ol className="instructions">
          {game.instructions.map((step) => (
            <li key={step.text}>
              <span className="instruction-icon">
                <Icon name={step.icon} />
              </span>
              {step.text}
            </li>
          ))}
        </ol>
        <div className="modal-actions">
          <button className="btn btn-ghost" onClick={onMenu}>
            <Icon name="home" /> {t.play.menu}
          </button>
          <button className="btn btn-primary" onClick={() => void mountGame(assists)} data-autofocus>
            <Icon name="play" filled /> {t.play.go}
          </button>
        </div>
      </Modal>

      <Modal open={phase === 'paused'} title={t.play.paused} onCancel={resume} className="modal-game">
        <h2 className="modal-title">{t.play.paused}</h2>
        <p>{t.play.pausedText}</p>
        <div className="modal-actions modal-actions-stack">
          <button className="btn btn-primary" onClick={resume} data-autofocus>
            <Icon name="play" filled /> {t.play.resume}
          </button>
          <button className="btn btn-secondary" onClick={restart}>
            <Icon name="restart" /> {t.play.restart}
          </button>
          <button className="btn btn-ghost" onClick={onMenu}>
            <Icon name="home" /> {t.play.menu}
          </button>
        </div>
      </Modal>

      <Modal open={phase === 'result'} title={won ? t.play.win : t.play.retry} className="modal-game modal-result">
        {outcome && won && (
          <div className="result result-win" data-testid="result-win">
            <div className="celebration" aria-hidden="true">
              {Array.from({ length: 12 }, (_, i) => (
                <span key={i} style={{ '--i': i } as CSSProperties} />
              ))}
            </div>
            <h2 className="modal-title">{t.play.win}</h2>
            <p className="stars-big" role="img" aria-label={t.play.stars(outcome.result.stars)}>
              {[1, 2, 3].map((n) => (
                <span key={n} className={n <= outcome.result.stars ? 'on' : ''} style={{ '--i': n } as CSSProperties}>
                  <Icon name="star" filled={n <= outcome.result.stars} />
                </span>
              ))}
            </p>
            <p className="score">
              <span>{t.play.score}</span>
              <strong data-testid="score">{outcome.result.score.toLocaleString('es-AR')}</strong>
            </p>
            {outcome.newRecord && <p className="badge badge-record">{t.play.newRecord}</p>}
            <AchievementNotice ids={outcome.unlocked} />
            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={restart}>
                <Icon name="restart" /> {t.play.replay}
              </button>
              <button className="btn btn-primary" onClick={onContinue} data-autofocus>
                {t.play.next} <Icon name="arrow" />
              </button>
            </div>
          </div>
        )}
        {outcome && !won && (
          <div className="result result-lose" data-testid="result-lose">
            <h2 className="modal-title">{outcome.message}</h2>
            {outcome.result.hint && (
              <p className="hint">
                <strong>{t.play.hint}:</strong> {outcome.result.hint}
              </p>
            )}
            <AchievementNotice ids={outcome.unlocked} />
            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={onMenu}>
                <Icon name="home" /> {t.play.menu}
              </button>
              <button className="btn btn-primary" onClick={restart} data-autofocus>
                <Icon name="restart" /> {t.play.retry}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

/** Non-blocking notice of the achievements a match just unlocked. */
function AchievementNotice({ ids }: { ids: AchievementId[] }) {
  if (ids.length === 0) return null;
  return (
    <ul className="achievement-toast" role="status" data-testid="achievement-toast">
      {ids.map((id) => (
        <li key={id}>
          <Icon name="trophy" /> {t.achievements.toast(t.achievements.items[id].name)}
        </li>
      ))}
    </ul>
  );
}
