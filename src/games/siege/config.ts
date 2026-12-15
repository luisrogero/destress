/** Every tunable value of "Asedio medieval" (difficulty and physics) lives here. */
export const SIEGE = {
  world: {
    width: 1280,
    height: 720,
    groundY: 640,
    /** Where projectiles leave the catapult. */
    launch: { x: 190, y: 548 },
  },
  aim: {
    /** Pointer drags starting this close (px) to the catapult aim it. */
    grabRadius: 170,
    /** Drag length (px) that gives 100 % power. */
    dragMax: 200,
  },
  rules: {
    /** Destruction percent needed to win. */
    targetPercent: 75,
    shots: 6,
    /** Extra shots granted by the optional assist. */
    assistExtraShots: 1,
    /** A win with at most this many shots earns 3 / 2 stars; any other win earns 1. */
    threeStarsMaxShots: 3,
    twoStarsMaxShots: 4,
    /** A structural piece counts as destroyed once it moves this far (px) from its rest position. */
    displacedPx: 40,
  },
  score: {
    perPercent: 20,
    perUnusedShot: 400,
  },
  physics: {
    /** Matter gravity (y), with Matter's default scale of 0.001. */
    gravity: 1,
    /** Launch speed at 100 % power, in px per 1/60 s step. */
    maxLaunchSpeed: 20,
    /** Lowest power the catapult can fire with (0–1). */
    minPower: 0.25,
    minAngleDeg: 5,
    maxAngleDeg: 80,
    /** Below these speeds (px and rad per step) a body counts as resting. */
    restSpeed: 0.12,
    restAngularSpeed: 0.01,
    /** Consecutive resting steps needed to consider the scene settled. */
    restSteps: 30,
    /** Maximum wait (ms of simulation) for the scene to settle after a shot. */
    maxSettleMs: 6000,
    /**
     * Steps allowed per rendered frame (the platform default is 5). A step
     * costs far less than a frame on slow devices, so this keeps shots at
     * real-time speed down to 5 frames per second.
     */
    maxStepsPerFrame: 12,
    /** Simulated time used to let the intact castle settle before playing. */
    presettleMs: 1000,
    /** Maximum physical bodies alive at once (castle + projectiles + fragments). */
    maxBodies: 110,
    /** Physical fragments spawned when a piece breaks (if under the cap). */
    fragmentsPerBreak: 3,
    fragmentLifeMs: 2500,
    /** Collision energy per px² below which nothing is damaged (avoids resting contact wear). */
    minDamage: 0.02,
    /** Impacts above this energy per px² trigger screen shake and slow motion. */
    bigImpact: 1.2,
  },
  /** Hit points per material: collision energy per px² a piece absorbs before breaking. */
  resistance: {
    stone: 0.9,
    wood: 0.5,
    iron: 3,
    light: 0.25,
  },
  projectiles: {
    stone: { radius: 22, density: 0.012, restitution: 0.08, friction: 0.9, frictionAir: 0.001, spin: 0 },
    knight: { radius: 18, density: 0.004, restitution: 0.65, friction: 0.4, frictionAir: 0.001, spin: 0.35 },
    barrel: {
      radius: 19,
      density: 0.003,
      restitution: 0.15,
      friction: 0.6,
      frictionAir: 0.001,
      spin: 0.05,
      /** Area impulse on its first impact: reach (px), push (px/step at the centre) and damage. */
      blastRadius: 190,
      blastSpeed: 14,
      blastDamage: 1.4,
    },
    iron: { radius: 15, density: 0.035, restitution: 0.02, friction: 0.3, frictionAir: 0.0005, spin: 0 },
  },
  /** Cap of the debris/fragment particles this game emits (dust uses the base cap). */
  maxParticles: 160,
  /** Share of the estimated trajectory shown without assist (assist shows all of it). */
  previewShare: 0.35,
  previewSteps: 160,
} as const;

export type ProjectileKind = keyof typeof SIEGE.projectiles;
export const PROJECTILES = Object.keys(SIEGE.projectiles) as ProjectileKind[];
