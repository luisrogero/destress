import { describe, expect, it } from 'vitest';
import { ActiveClock } from './ActiveClock';
import { FixedStepper } from './FixedStepper';
import { MATERIALS } from './materials';

/** Toy simulation: integrates a falling body with the fixed step. */
function simulate(frameMs: number, totalMs: number) {
  const stepper = new FixedStepper(10, 5);
  let y = 0;
  let v = 0;
  for (let frame = 0; frame < totalMs / frameMs; frame++) {
    stepper.advance(frameMs, (dt) => {
      v += 0.001 * dt;
      y += v * dt;
    });
  }
  return y;
}

describe('FixedStepper', () => {
  it('gives the same result at different refresh rates', () => {
    const at100Hz = simulate(10, 2000);
    expect(simulate(5, 2000)).toBe(at100Hz);
    expect(simulate(25, 2000)).toBe(at100Hz);
    expect(simulate(40, 2000)).toBe(at100Hz);
  });

  it('always steps with the same size', () => {
    const stepper = new FixedStepper(10, 5);
    const sizes: number[] = [];
    stepper.advance(7, (dt) => sizes.push(dt));
    stepper.advance(7, (dt) => sizes.push(dt));
    stepper.advance(26, (dt) => sizes.push(dt));
    expect(sizes).toEqual([10, 10, 10, 10]);
  });

  it('caps the steps per frame and drops the backlog', () => {
    const stepper = new FixedStepper(10, 3);
    expect(stepper.advance(1000, () => {})).toBe(3);
    expect(stepper.advance(0, () => {})).toBe(1);
    expect(stepper.advance(0, () => {})).toBe(0);
  });

  it('slow motion runs fewer steps of the same size', () => {
    const stepper = new FixedStepper(10, 10);
    stepper.timeScale = 0.5;
    expect(stepper.advance(40, () => {})).toBe(2);
  });

  it('reset forgets pending time', () => {
    const stepper = new FixedStepper(10, 10);
    stepper.advance(9, () => {});
    stepper.reset();
    expect(stepper.advance(5, () => {})).toBe(0);
  });
});

describe('ActiveClock', () => {
  it('does not count paused time', () => {
    let now = 0;
    const clock = new ActiveClock(() => now);
    clock.start();
    now = 1000;
    clock.pause();
    now = 61_000;
    expect(clock.elapsedMs).toBe(1000);
    clock.start();
    now = 61_500;
    expect(clock.elapsedMs).toBe(1500);
    clock.reset();
    expect(clock.elapsedMs).toBe(0);
  });
});

describe('materials', () => {
  it('defines stone, wood, iron and light with their own physics', () => {
    expect(Object.keys(MATERIALS)).toEqual(['stone', 'wood', 'iron', 'light']);
    expect(MATERIALS.iron.density).toBeGreaterThan(MATERIALS.stone.density);
    expect(MATERIALS.stone.density).toBeGreaterThan(MATERIALS.wood.density);
    expect(MATERIALS.wood.density).toBeGreaterThan(MATERIALS.light.density);
    expect(MATERIALS.light.restitution).toBeGreaterThan(MATERIALS.stone.restitution);
  });
});
