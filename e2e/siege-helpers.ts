import { expect, type Locator, type Page } from '@playwright/test';
import { CASTLE_1, type Shot } from '../src/games/siege/castle';
import { PROJECTILES, SIEGE } from '../src/games/siege/config';

const LAUNCH_POINT = SIEGE.world.launch;
const DRAG_MAX = SIEGE.aim.dragMax;

const siege = (page: Page) => page.locator('.siege');

/**
 * Longest a shot may take to come to rest in real time: the game's own limit
 * of simulated time, plus a margin for slow motion after big hits (each one
 * adds about half a second) and for a slow CI runner.
 */
const FLIGHT_MARGIN_MS = 6_000;
export const FLIGHT_TIMEOUT_MS = SIEGE.physics.maxSettleMs + FLIGHT_MARGIN_MS;

/** A real input device: the mouse, or a finger on a touch screen. */
export type Pointer = {
  /** Smallest coordinate step the device delivers (mouse events land on whole pixels). */
  step: number;
  tap(target: Locator): Promise<void>;
  down(x: number, y: number): Promise<void>;
  move(x: number, y: number): Promise<void>;
  up(): Promise<void>;
};

export const mousePointer = (page: Page): Pointer => ({
  step: 1,
  tap: (target) => target.click(),
  down: async (x, y) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
  },
  move: (x, y) => page.mouse.move(x, y),
  up: () => page.mouse.up(),
});

/** Real touch events (touchstart/move/end) through the browser's input pipeline. */
export async function touchPointer(page: Page): Promise<Pointer> {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points }).then(() => {});
  return {
    step: 0.25,
    tap: (target) => target.tap(),
    down: (x, y) => touch('touchStart', [{ x, y }]),
    move: (x, y) => touch('touchMove', [{ x, y }]),
    up: () => touch('touchEnd', []),
  };
}

/** Aims by pulling back from the catapult with a real drag (mouse by default), then releases. */
export async function dragShot(page: Page, shot: Shot, pointer: Pointer = mousePointer(page)) {
  await expect(siege(page)).toHaveAttribute('data-phase', 'aiming');
  await pointer.tap(page.getByRole('button', { name: new RegExp(`^${PROJECTILES.indexOf(shot.projectile) + 1} `) }));
  const box = (await page.locator('[data-testid="stage"] canvas').boundingBox())!;
  const scale = box.width / SIEGE.world.width;
  const toPage = (x: number, y: number) => ({ x: box.x + x * scale, y: box.y + y * scale });
  const a = (shot.angleDeg * Math.PI) / 180;
  const from = toPage(LAUNCH_POINT.x, LAUNCH_POINT.y);
  const ideal = toPage(
    LAUNCH_POINT.x - Math.cos(a) * shot.power * DRAG_MAX,
    LAUNCH_POINT.y + Math.sin(a) * shot.power * DRAG_MAX,
  );
  // Pick the nearest point the device can deliver that maps to exactly this aim.
  const aimAt = (px: number, py: number) => {
    const dx = (px - box.x) / scale - LAUNCH_POINT.x;
    const dy = (py - box.y) / scale - LAUNCH_POINT.y;
    return {
      angle: Math.round((Math.atan2(dy, -dx) * 180) / Math.PI),
      power: Math.round((Math.hypot(dx, dy) / DRAG_MAX) * 100),
    };
  };
  // Try nearby pixels, predicted matches first, until the HUD shows exactly this aim.
  const wanted = { angle: `${shot.angleDeg}°`, power: `${Math.round(shot.power * 100)} %` };
  const candidates: { x: number; y: number; rank: number }[] = [];
  const snap = (v: number) => Math.round(v / pointer.step) * pointer.step;
  for (let ox = -6; ox <= 6; ox += pointer.step) {
    for (let oy = -6; oy <= 6; oy += pointer.step) {
      const x = snap(ideal.x) + ox;
      const y = snap(ideal.y) + oy;
      const got = aimAt(x, y);
      const hit = got.angle === shot.angleDeg && `${got.power} %` === wanted.power;
      candidates.push({ x, y, rank: Math.hypot(x - ideal.x, y - ideal.y) + (hit ? 0 : 100) });
    }
  }
  candidates.sort((p, q) => p.rank - q.rank);
  const hud = page.getByTestId('siege-hud');
  const shown = async () =>
    `${await hud.locator('[data-hud="angle"]').textContent()}|${await hud.locator('[data-hud="power"]').textContent()}`;
  await pointer.down(from.x, from.y);
  for (let i = 1; i <= 8; i++) {
    await pointer.move(from.x + ((candidates[0]!.x - from.x) * i) / 8, from.y + ((candidates[0]!.y - from.y) * i) / 8);
  }
  for (const c of candidates) {
    await pointer.move(c.x, c.y);
    await page.evaluate(() => new Promise(requestAnimationFrame));
    if ((await shown()) === `${wanted.angle}|${wanted.power}`) break;
  }
  await expect(hud.locator('[data-hud="angle"]')).toHaveText(wanted.angle);
  await expect(hud.locator('[data-hud="power"]')).toHaveText(wanted.power);
  await pointer.up();
}

/** Aims with the arrow keys from the current aim and fires with Space. */
export async function keyboardShot(page: Page, shot: Shot) {
  await expect(siege(page)).toHaveAttribute('data-phase', 'aiming');
  await page.keyboard.press(String(PROJECTILES.indexOf(shot.projectile) + 1));
  const hud = page.getByTestId('siege-hud');
  const angle = Number((await hud.locator('[data-hud="angle"]').textContent())!.replace('°', ''));
  const power = Number((await hud.locator('[data-hud="power"]').textContent())!.replace(' %', ''));
  const dAngle = shot.angleDeg - angle;
  const dPower = Math.round(shot.power * 100) - power;
  for (let i = 0; i < Math.abs(dAngle); i++) await page.keyboard.press(dAngle > 0 ? 'ArrowUp' : 'ArrowDown');
  for (let i = 0; i < Math.abs(dPower); i++) await page.keyboard.press(dPower > 0 ? 'ArrowRight' : 'ArrowLeft');
  await expect(hud.locator('[data-hud="angle"]')).toHaveText(`${shot.angleDeg}°`);
  await expect(hud.locator('[data-hud="power"]')).toHaveText(`${Math.round(shot.power * 100)} %`);
  await page.keyboard.press(' ');
}

/** Plays the castle's documented winning sequence. */
export async function playSolution(page: Page, shoot: typeof dragShot = dragShot) {
  for (const shot of CASTLE_1.solution) {
    await shoot(page, shot);
    await expect(siege(page)).not.toHaveAttribute('data-phase', 'flying', { timeout: FLIGHT_TIMEOUT_MS });
  }
}
