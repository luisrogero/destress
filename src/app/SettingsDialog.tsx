import { useEffect, useState } from 'react';
import { CONFIG } from '../config';
import type { GraphicsQuality } from '../games/contract';
import { t } from '../i18n/es';
import type { Settings } from '../progress/save';
import { Icon, Modal } from './ui';

type Props = {
  open: boolean;
  settings: Settings;
  onChange(patch: Partial<Settings>): void;
  onResetProgress(): void;
  onClose(): void;
};

const MOTION_VALUES = { system: null, on: true, off: false } as const;
type MotionKey = keyof typeof MOTION_VALUES;
const motionKey = (v: boolean | null): MotionKey => (v === null ? 'system' : v ? 'on' : 'off');
const QUALITIES: GraphicsQuality[] = ['low', 'medium', 'high'];

function useFullscreen() {
  const [active, setActive] = useState(() => document.fullscreenElement !== null);
  useEffect(() => {
    const onChange = () => setActive(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const toggle = () =>
    void (active ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  return { supported: document.fullscreenEnabled === true, active, toggle };
}

export function SettingsDialog({ open, settings, onChange, onResetProgress, onClose }: Props) {
  const [confirming, setConfirming] = useState(false);
  const fullscreen = useFullscreen();

  return (
    <>
      <Modal open={open && !confirming} title={t.settings.title} onCancel={onClose}>
        <div className="modal-head">
          <h2 className="modal-title">{t.settings.title}</h2>
          <button className="btn btn-icon" onClick={onClose} aria-label={t.nav.close}>
            <Icon name="close" />
          </button>
        </div>

        <fieldset className="field-group">
          <legend>{t.settings.sound}</legend>
          <label className="switch">
            <input type="checkbox" checked={settings.silent} onChange={(e) => onChange({ silent: e.target.checked })} />
            <span>{t.settings.muted}</span>
          </label>
          <label className="range">
            <span>{t.settings.volume}</span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(settings.masterVolume * 100)}
              onChange={(e) => onChange({ masterVolume: Number(e.target.value) / 100 })}
            />
            <output>{Math.round(settings.masterVolume * 100)}%</output>
          </label>
          <label className="switch">
            <input
              type="checkbox"
              checked={settings.musicVolume > 0}
              onChange={(e) => onChange({ musicVolume: e.target.checked ? CONFIG.audio.musicOnVolume : 0 })}
            />
            <span>{t.settings.music}</span>
          </label>
        </fieldset>

        <fieldset className="field-group">
          <legend>{t.settings.motion}</legend>
          <label className="select">
            <span>{t.settings.reducedMotion}</span>
            <select
              value={motionKey(settings.reducedMotion)}
              onChange={(e) => onChange({ reducedMotion: MOTION_VALUES[e.target.value as MotionKey] })}
            >
              {(Object.keys(MOTION_VALUES) as MotionKey[]).map((key) => (
                <option key={key} value={key}>
                  {t.settings.reducedMotionOptions[key]}
                </option>
              ))}
            </select>
          </label>
          <label className="switch">
            <input
              type="checkbox"
              checked={settings.screenShake}
              onChange={(e) => onChange({ screenShake: e.target.checked })}
            />
            <span>{t.settings.screenShake}</span>
          </label>
        </fieldset>

        <fieldset className="field-group">
          <legend>{t.settings.display}</legend>
          <label className="select">
            <span>{t.settings.graphicsQuality}</span>
            <select
              value={settings.graphicsQuality}
              onChange={(e) => onChange({ graphicsQuality: e.target.value as GraphicsQuality })}
            >
              {QUALITIES.map((q) => (
                <option key={q} value={q}>
                  {t.settings.graphicsQualityOptions[q]}
                </option>
              ))}
            </select>
          </label>
          {fullscreen.supported && (
            <button className="btn btn-secondary" onClick={fullscreen.toggle}>
              <Icon name="fullscreen" /> {fullscreen.active ? t.settings.exitFullscreen : t.settings.fullscreen}
            </button>
          )}
        </fieldset>

        <fieldset className="field-group">
          <legend>{t.settings.progress}</legend>
          <button className="btn btn-danger" onClick={() => setConfirming(true)}>
            <Icon name="restart" /> {t.settings.reset}
          </button>
        </fieldset>
      </Modal>

      <Modal open={open && confirming} title={t.settings.resetConfirmTitle} onCancel={() => setConfirming(false)}>
        <h2 className="modal-title">{t.settings.resetConfirmTitle}</h2>
        <p>{t.settings.resetConfirmText}</p>
        <div className="modal-actions">
          <button className="btn btn-ghost" onClick={() => setConfirming(false)} data-autofocus>
            {t.settings.cancel}
          </button>
          <button
            className="btn btn-danger"
            onClick={() => {
              onResetProgress();
              setConfirming(false);
            }}
          >
            {t.settings.resetConfirm}
          </button>
        </div>
      </Modal>
    </>
  );
}
