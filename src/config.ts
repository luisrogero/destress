/** Every tunable value of the platform lives here. */
export const CONFIG = {
  storage: {
    key: 'destress:save',
    version: 1,
  },
  progression: {
    /** Consecutive defeats on a level before the optional assist is offered. */
    defeatsBeforeAssistOffer: 3,
  },
  /** Provisional achievement thresholds; only challenge matches count. */
  achievements: {
    castleDestroyerPercent: 95,
    chaosArchitectShotPercent: 40,
    bugSpecialistTotal: 20,
    printerDestroyerTotal: 5,
    comboMasterCombo: 15,
    chainGeniusChain: 8,
  },
  contact: {
    email: 'luis.rogero@tallertechnologies.net',
  },
  audio: {
    defaultVolume: 0.7,
    /** Seconds between two chords of the ambient music. */
    musicChordSeconds: 8,
    musicGain: 0.18,
  },
  physics: {
    /** Fixed simulation step: the same input always produces the same result. */
    fixedStepMs: 1000 / 60,
    /** Steps allowed per rendered frame; extra time is dropped (avoids the spiral of death). */
    maxStepsPerFrame: 5,
  },
  effects: {
    maxAliveParticles: 240,
    shakeDurationMs: 220,
    shakeIntensity: 0.01,
    slowMotionScale: 0.3,
    slowMotionDurationMs: 700,
  },
} as const;
