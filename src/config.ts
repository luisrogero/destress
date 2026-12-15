/** Every tunable value of the platform lives here. */
export const CONFIG = {
  storage: {
    key: 'destress:save',
    version: 2,
    /** The original text of an older or unreadable save, copied once before it is replaced; never deleted. */
    backupKey: 'destress:save:backup',
  },
  progression: {
    /** Consecutive defeats on a level before an optional assist is offered. */
    defeatsBeforeAssistOffer: 3,
  },
  /** The games of DeStress 1.0: whoever finished 1.0 keeps free mode for them. */
  legacyGames: ['siege', 'office', 'chain'],
  /** «Pausa rápida» plays the first unlocked game of this list; else the shortest unlocked one. */
  quickPause: {
    priority: ['cleaning', 'zen', 'pressure'],
  },
  graphics: {
    defaultQuality: 'medium',
    /** Three.js games by graphics quality: device pixel ratio cap, shadows and antialias. */
    three: {
      low: { maxPixelRatio: 1, shadows: false, antialias: false },
      medium: { maxPixelRatio: 1.5, shadows: true, antialias: false },
      high: { maxPixelRatio: 2, shadows: true, antialias: true },
    },
  },
  /** External resources (src/assets/<game id>/ and src/assets/shared/), checked by src/assets/assets.test.ts. */
  assets: {
    maxFileBytes: 1_500_000,
    maxGameBytes: 8_000_000,
    licenses: ['CC0-1.0', 'CC-BY-3.0', 'CC-BY-4.0'],
    /** Audio formats current Chrome, Firefox and Safari all decode. */
    audioFormats: ['.mp3', '.m4a', '.wav'],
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
    /** Music volume a 1.0 save with music on gets. */
    musicOnVolume: 1,
    /** Seconds between two chords of the ambient music. */
    musicChordSeconds: 8,
    musicGain: 0.18,
    /** Simultaneous plays of one recorded sound; more are skipped so it never saturates. */
    maxVoicesPerSound: 4,
  },
  physics: {
    /** Fixed simulation step: the same input always produces the same result. */
    fixedStepMs: 1000 / 60,
    /** Steps allowed per rendered frame; extra time is dropped (avoids the spiral of death). */
    maxStepsPerFrame: 5,
  },
  /** Material kit (src/engine/kit/): its simulation is the same in every quality. */
  kit: {
    /** Relative speed (px per step) of a full-strength hit. */
    fullStrengthSpeed: 24,
    /** Hits weaker than this make no event. */
    minStrength: 0.08,
    /** A break makes area / fragmentArea pieces, between 2 and maxFragments. */
    fragmentArea: 900,
    maxFragments: 4,
    /** Steps a fragment lives before it is removed. */
    fragmentSteps: 180,
    /** Velocity kept per step by a fully submerged body (1 - drag). */
    waterDrag: 0.06,
    /**
     * What each quality changes in the kit: only
     * drawing, never physics, logic or victory. `textureScale` multiplies the
     * texture resolution, `particles` the particles per burst, `maxParticles`
     * caps the live ones (never above effects.maxAliveParticles), `shadow` is
     * the soft shadow offset in px (0: none) and `lightSteps` the directions
     * the light overlay is drawn for (0: no overlay).
     */
    quality: {
      low: { textureScale: 0.5, particles: 0.35, maxParticles: 100, shadow: 0, lightSteps: 0, waterColumnPx: 16 },
      medium: { textureScale: 1, particles: 0.65, maxParticles: 170, shadow: 4, lightSteps: 8, waterColumnPx: 10 },
      high: { textureScale: 1.5, particles: 1, maxParticles: 240, shadow: 7, lightSteps: 16, waterColumnPx: 6 },
    },
    /** Where the shared light comes from, in radians on screen (top left). */
    lightAngle: (-3 * Math.PI) / 4,
  },
  effects: {
    maxAliveParticles: 240,
    shakeDurationMs: 220,
    shakeIntensity: 0.01,
    slowMotionScale: 0.3,
    slowMotionDurationMs: 700,
  },
} as const;
