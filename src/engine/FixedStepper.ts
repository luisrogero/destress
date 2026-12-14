import { CONFIG } from '../config';

/**
 * Turns variable frame times into a whole number of fixed simulation steps, so
 * the simulation does not depend on the display refresh rate: the same input
 * produces the same result at 30, 60 or 144 Hz.
 */
export class FixedStepper {
  private accumulator = 0;
  /** Below 1 the simulation runs in slow motion; the step size never changes. */
  timeScale = 1;

  constructor(
    readonly stepMs: number = CONFIG.physics.fixedStepMs,
    private readonly maxSteps: number = CONFIG.physics.maxStepsPerFrame,
  ) {}

  /** Runs `step` as many times as the elapsed frame time allows; returns the count. */
  advance(frameMs: number, step: (stepMs: number) => void): number {
    this.accumulator += Math.max(0, frameMs) * this.timeScale;
    let steps = 0;
    while (this.accumulator >= this.stepMs && steps < this.maxSteps) {
      step(this.stepMs);
      this.accumulator -= this.stepMs;
      steps++;
    }
    // Too far behind (tab throttled, slow device): drop the backlog.
    if (steps === this.maxSteps) this.accumulator = Math.min(this.accumulator, this.stepMs);
    return steps;
  }

  /** Forget pending time, e.g. after a pause. */
  reset() {
    this.accumulator = 0;
  }
}
