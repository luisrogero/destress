/**
 * "Asedio medieval": a catapult against a castle. The physics live in
 * `SiegeSim` (headless, fixed step); this module draws it, reads mouse, touch
 * and keyboard, and runs the match on the platform contract.
 */
import { ActiveClock } from '../../engine/ActiveClock';
import { FixedStepper } from '../../engine/FixedStepper';
import { MATERIALS, type MaterialName } from '../../engine/materials';
import { createEngine, Effects, FixedStepScene, Phaser } from '../../engine/phaser';
import type { GameInstance, GameModule, GameResult, SiegeStats } from '../contract';
import { CASTLE_1, type PieceKind, type Shot } from './castle';
import { PROJECTILES, SIEGE, type ProjectileKind } from './config';
import { correctionTip, defeatHint, scoreFor, shotLimit, shotMessage, starsFor, turnOutcome, type ShotReach } from './rules';
import { SiegeSim, trajectory, type Piece, type Projectile, type SimEvent } from './sim';
import { TEXTS } from './texts';
import './siege.css';

const { width: W, height: H, groundY: GROUND } = SIEGE.world;
const LAUNCH = SIEGE.world.launch;
const OUTLINE = 0x2a2440;
const COLORS: Record<MaterialName, number> = { stone: 0xa9b3c6, wood: 0xc98b4e, iron: 0x7d8aa3, light: 0xf4f1e8 };
const KIND_COLORS: Partial<Record<PieceKind, number>> = { roof: 0xd9614c, gate: 0x9c6434, barrel: 0xb07040, decor: 0x4f7bd9 };
const PROJECTILE_COLORS: Record<ProjectileKind, number> = { stone: 0x9aa0ad, knight: 0xd7dde8, barrel: 0xb07040, iron: 0x3d4457 };
const DUST = 0xe6dccb;

type Phase = 'aiming' | 'flying' | 'ended';

/** Matter vertices are plain {x, y} points, which is all Graphics needs. */
const pts = (body: MatterJS.BodyType) => body.vertices as unknown as Phaser.Math.Vector2[];

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

const siege: GameModule = {
  async init(ctx) {
    const castle = CASTLE_1;
    const limit = shotLimit(ctx.options);

    // ---------- DOM: HUD around the canvas ----------
    const root = document.createElement('div');
    root.className = 'siege';
    root.innerHTML = `
      <div class="siege-hud" data-testid="siege-hud">
        <div class="siege-stat siege-destruction">
          <span>${TEXTS.hud.destruction}</span>
          <strong data-hud="percent">0 %</strong>
          <span class="siege-meter"><i data-hud="meter"></i><b style="left:${SIEGE.rules.targetPercent}%"></b></span>
          <small>${TEXTS.hud.goal(SIEGE.rules.targetPercent)}</small>
        </div>
        <div class="siege-stat"><span>${TEXTS.hud.shots}</span><strong data-hud="shots"></strong></div>
        <div class="siege-stat"><span>${TEXTS.hud.angle}</span><strong data-hud="angle"></strong></div>
        <div class="siege-stat"><span>${TEXTS.hud.power}</span><strong data-hud="power"></strong></div>
        <div class="siege-stat"><span>${TEXTS.hud.score}</span><strong data-hud="score">0</strong></div>
      </div>
      <div class="siege-canvas">
        <p class="siege-toast" data-hud="toast" aria-live="polite"></p>
      </div>
      <div class="siege-bar">
        <div class="siege-picker" role="group" aria-label="${TEXTS.hud.projectile}">
          ${PROJECTILES.map(
            (p, i) =>
              `<button type="button" class="btn btn-secondary siege-pick" data-projectile="${p}" aria-pressed="false"><kbd>${i + 1}</kbd> ${TEXTS.projectiles[p]}</button>`,
          ).join('')}
        </div>
        <p class="siege-keys">${TEXTS.hud.keys}</p>
      </div>`;
    ctx.container.append(root);
    const canvasHost = root.querySelector<HTMLElement>('.siege-canvas')!;
    const hud = (name: string) => root.querySelector<HTMLElement>(`[data-hud="${name}"]`)!;
    const pickButtons = [...root.querySelectorAll<HTMLButtonElement>('.siege-pick')];

    // ---------- Match state ----------
    const clock = new ActiveClock();
    let sim = new SiegeSim(castle);
    let phase: Phase = 'aiming';
    /** Mirrors the phase on the DOM (tests wait on it). */
    const setPhase = (p: Phase) => {
      phase = p;
      root.dataset.phase = p;
    };
    let paused = true;
    let projectile: ProjectileKind = 'stone';
    let aim = { angleDeg: 40, power: 0.75 };
    let shotsUsed = 0;
    let knightLaunches = 0;
    let bestShotPercent = 0;
    let percentBefore = 0;
    let brokenBefore = 0;
    const brokenCount = () => sim.pieces.filter((p) => p.state.structural && p.state.broken).length;
    let lastReach: ShotReach | null = null;
    let finished = false;

    const shot = (): Shot => ({ projectile, angleDeg: aim.angleDeg, power: aim.power });
    const setAim = (angleDeg: number, power: number) => {
      aim = {
        angleDeg: Math.round(clamp(angleDeg, SIEGE.physics.minAngleDeg, SIEGE.physics.maxAngleDeg)),
        power: Math.round(clamp(power, SIEGE.physics.minPower, 1) * 100) / 100,
      };
    };

    const hudCache = new Map<string, string>();
    const setHud = (name: string, text: string) => {
      if (hudCache.get(name) === text) return;
      hudCache.set(name, text);
      hud(name).textContent = text;
    };
    const updateHud = () => {
      const percent = sim.percent;
      setHud('percent', `${Math.round(percent)} %`);
      hud('meter').style.width = `${Math.min(100, percent)}%`;
      setHud('shots', limit === Infinity ? TEXTS.hud.unlimited : `${limit - shotsUsed} / ${limit}`);
      setHud('angle', `${aim.angleDeg}°`);
      setHud('power', `${Math.round(aim.power * 100)} %`);
      setHud('score', scoreFor(percent, false, 0).toLocaleString('es-AR'));
      for (const b of pickButtons) b.setAttribute('aria-pressed', String(b.dataset.projectile === projectile));
    };

    const toast = hud('toast');
    const say = (text: string) => {
      toast.textContent = text;
      // Restart the fade animation.
      toast.classList.remove('show');
      void toast.offsetWidth;
      toast.classList.add('show');
    };

    const select = (kind: ProjectileKind) => {
      if (finished) return;
      projectile = kind;
      updateHud();
    };
    pickButtons.forEach((b) => b.addEventListener('click', () => select(b.dataset.projectile as ProjectileKind)));

    let onReady: () => void = () => {};
    const ready = new Promise<void>((resolve) => (onReady = resolve));

    const result = (outcome: 'win' | 'lose'): GameResult<SiegeStats> => {
      const win = outcome === 'win';
      const percent = Math.round(sim.percent);
      return {
        outcome,
        score: scoreFor(sim.percent, win, limit === Infinity ? 0 : limit - shotsUsed),
        stars: starsFor(win, shotsUsed),
        activeTimeMs: clock.elapsedMs,
        hint: win ? undefined : defeatHint(ctx.options.assist, lastReach, castle.solution),
        stats: { destructionPercent: percent, shotsUsed, bestShotPercent: Math.round(bestShotPercent), knightLaunches },
      };
    };

    // ---------- Scene ----------
    class SiegeScene extends FixedStepScene {
      override readonly stepper = new FixedStepper(undefined, SIEGE.physics.maxStepsPerFrame);
      private effects!: Effects;
      private chips!: Phaser.GameObjects.Particles.ParticleEmitter;
      private g!: Phaser.GameObjects.Graphics;
      private dragging = false;
      private dragPoint = { x: 0, y: 0 };
      /** Real time (ms) of the last launch, for the arm swing. */
      private launchedAt = -Infinity;
      private dizzy = new Map<Projectile, number>();
      private lastSound = new Map<string, number>();
      private lastSlowMo = -Infinity;

      create() {
        this.drawBackdrop();
        this.g = this.add.graphics();
        this.effects = new Effects(this, ctx.env);
        const g = this.make.graphics({}, false);
        g.fillStyle(0xffffff).fillRect(0, 0, 10, 8);
        g.generateTexture('siege-chip', 10, 8);
        g.destroy();
        this.chips = this.add.particles(0, 0, 'siege-chip', {
          emitting: false,
          lifespan: { min: 600, max: 1100 },
          speed: { min: 120, max: 420 },
          angle: { min: 200, max: 340 },
          rotate: { min: 0, max: 360 },
          scale: { start: 1, end: 0.4 },
          alpha: { start: 1, end: 0 },
          gravityY: 900,
          maxAliveParticles: SIEGE.maxParticles,
        });
        this.chips.setDepth(900);

        this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => {
          if (phase !== 'aiming' || paused) return;
          if (Math.hypot(p.worldX - LAUNCH.x, p.worldY - LAUNCH.y) > SIEGE.aim.grabRadius) return;
          this.dragging = true;
          this.drag(p);
        });
        this.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => {
          if (this.dragging) this.drag(p);
        });
        const release = (p: Phaser.Input.Pointer) => {
          if (!this.dragging) return;
          this.drag(p);
          this.dragging = false;
          if (Math.hypot(this.dragPoint.x - LAUNCH.x, this.dragPoint.y - LAUNCH.y) > 20) launch();
        };
        this.input.on(Phaser.Input.Events.POINTER_UP, release);
        this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, release);
        onReady();
      }

      /** Pull back from the catapult: the opposite direction is the shot. */
      private drag(p: Phaser.Input.Pointer) {
        this.dragPoint = { x: p.worldX, y: p.worldY };
        const dx = p.worldX - LAUNCH.x;
        const dy = p.worldY - LAUNCH.y;
        if (Math.hypot(dx, dy) < 4) return;
        setAim((Math.atan2(dy, -dx) * 180) / Math.PI, Math.hypot(dx, dy) / SIEGE.aim.dragMax);
        updateHud();
      }

      cancelDrag() {
        this.dragging = false;
      }

      reset() {
        this.dragging = false;
        this.dizzy.clear();
        this.chips.killAll();
        this.stepper.reset();
        this.stepper.timeScale = 1;
        this.cameras.main.resetFX();
      }

      onLaunch() {
        this.launchedAt = this.time.now;
        this.dragging = false;
      }

      protected fixedUpdate() {
        if (phase !== 'flying') return;
        sim.step();
        for (const e of sim.events) this.react(e);
        sim.events.length = 0;
        if (sim.settled) settle();
      }

      private react(e: SimEvent) {
        const now = this.time.now;
        if (e.type === 'impact') {
          this.effects.burst(e.x, e.y, DUST, Math.round(clamp(e.strength * 10, 4, 18)));
          this.playSound(MATERIALS[e.material].impactSound, clamp(e.strength, 0.25, 1));
          if (e.strength >= SIEGE.physics.bigImpact) this.bigHit(now, 0.6);
        } else if (e.type === 'break') {
          this.chips.setParticleTint(COLORS[e.material]);
          this.chips.explode(Math.round(clamp(e.size / 5, 6, 16)), e.x, e.y);
          this.effects.burst(e.x, e.y, DUST, 12);
          this.playSound(MATERIALS[e.material].impactSound, 1);
          this.effects.shake(0.35);
        } else if (e.type === 'explosion') {
          this.effects.burst(e.x, e.y, 0xffa94d, 30);
          this.effects.burst(e.x, e.y, 0xffe066, 20);
          ctx.sound.play('explosion');
          this.bigHit(now, 1);
        } else {
          const knight = sim.projectiles.find((p) => p.kind === 'knight' && !this.dizzy.has(p));
          if (knight) this.dizzy.set(knight, now);
          ctx.sound.play('funny-boing');
        }
      }

      private bigHit(now: number, strength: number) {
        this.effects.shake(strength);
        if (now - this.lastSlowMo > 1500) {
          this.lastSlowMo = now;
          this.effects.slowMotion();
        }
      }

      /** Plays a sound at most once per 80 ms each, so piles of debris do not deafen. */
      private playSound(name: Parameters<typeof ctx.sound.play>[0], volume: number) {
        const now = this.time.now;
        if (now - (this.lastSound.get(name) ?? -Infinity) < 80) return;
        this.lastSound.set(name, now);
        ctx.sound.play(name, { volume });
      }

      update(time: number, delta: number) {
        super.update(time, delta);
        this.draw();
      }

      // ---------- Drawing ----------
      private drawBackdrop() {
        const bg = this.add.graphics();
        bg.fillGradientStyle(0x6ec6ff, 0x6ec6ff, 0xd8f0ff, 0xd8f0ff, 1);
        bg.fillRect(0, 0, W, GROUND);
        bg.fillStyle(0xfff3b0).fillCircle(1120, 110, 46);
        bg.fillStyle(0xffffff, 0.9);
        for (const [x, y, s] of [[260, 120, 1], [560, 80, 1.3], [880, 150, 0.9]] as const) {
          bg.fillEllipse(x, y, 120 * s, 44 * s).fillEllipse(x + 40 * s, y - 18 * s, 80 * s, 50 * s).fillEllipse(x - 40 * s, y - 8 * s, 70 * s, 40 * s);
        }
        bg.fillStyle(0x8fd17a).fillEllipse(360, GROUND + 30, 900, 260).fillEllipse(1050, GROUND + 40, 1000, 220);
        bg.fillStyle(0x5fae4e).fillRect(0, GROUND, W, H - GROUND);
        bg.fillStyle(0x4d9440).fillRect(0, GROUND, W, 8);
        bg.lineStyle(3, OUTLINE, 0.5).lineBetween(0, GROUND, W, GROUND);
      }

      private draw() {
        const g = this.g;
        const now = this.time.now;
        g.clear();
        this.drawCatapult(g, now);
        for (const piece of sim.pieces) {
          if (!piece.state.broken && !piece.state.outOfStage) this.drawPiece(g, piece);
        }
        for (const f of sim.fragments) {
          g.fillStyle(COLORS[f.material]).lineStyle(2, OUTLINE, 0.8);
          g.fillPoints(pts(f.body), true).strokePoints(pts(f.body), true);
        }
        for (const p of sim.projectiles) this.drawProjectile(g, p.kind, p.body.position.x, p.body.position.y, p.body.angle, this.dizzy.get(p), now);
        if (phase === 'aiming' && !finished) this.drawAim(g);
      }

      private drawCatapult(g: Phaser.GameObjects.Graphics, now: number) {
        const pivot = { x: 150, y: 600 };
        // Arm swings forward right after a launch, then rests back.
        const swing = clamp((now - this.launchedAt) / 220, 0, 1);
        const flying = phase === 'flying' && swing < 1;
        const armAngle = flying ? Phaser.Math.Linear(-2.6, -0.9, swing) : Math.atan2(LAUNCH.y - pivot.y, LAUNCH.x - pivot.x);
        const tip = { x: pivot.x + Math.cos(armAngle) * 72, y: pivot.y + Math.sin(armAngle) * 72 };
        g.lineStyle(4, OUTLINE, 1);
        g.fillStyle(0x8a5a2b).fillRect(95, 605, 130, 18).strokeRect(95, 605, 130, 18);
        g.fillStyle(0x8a5a2b).fillTriangle(130, 606, 150, 585, 170, 606).strokeTriangle(130, 606, 150, 585, 170, 606);
        g.lineStyle(12, OUTLINE, 1).lineBetween(pivot.x, pivot.y, tip.x, tip.y);
        g.lineStyle(8, 0xb5793d, 1).lineBetween(pivot.x, pivot.y, tip.x, tip.y);
        g.fillStyle(0x6e4520).fillCircle(tip.x, tip.y, 14).lineStyle(3, OUTLINE, 1).strokeCircle(tip.x, tip.y, 14);
        for (const wx of [115, 205]) {
          g.fillStyle(0x6e4520).fillCircle(wx, 626, 16).lineStyle(4, OUTLINE, 1).strokeCircle(wx, 626, 16);
          g.fillStyle(OUTLINE).fillCircle(wx, 626, 4);
        }
      }

      private drawAim(g: Phaser.GameObjects.Graphics) {
        const points = trajectory(shot());
        const shown = ctx.options.assist ? points.length : Math.ceil(points.length * SIEGE.previewShare);
        for (let i = 3; i < shown; i += 4) {
          g.fillStyle(0xffffff, 0.9 - (0.6 * i) / Math.max(shown, 1)).fillCircle(points[i]!.x, points[i]!.y, 4);
        }
        if (this.dragging) {
          g.lineStyle(3, 0xffffff, 0.6).lineBetween(LAUNCH.x, LAUNCH.y, this.dragPoint.x, this.dragPoint.y);
        }
        this.drawProjectile(g, projectile, LAUNCH.x, LAUNCH.y, 0, undefined, 0);
      }

      private drawPiece(g: Phaser.GameObjects.Graphics, piece: Piece) {
        const { def, body } = piece;
        const color = KIND_COLORS[def.kind] ?? COLORS[def.material];
        const { x, y } = body.position;
        const cos = Math.cos(body.angle);
        const sin = Math.sin(body.angle);
        // Body-local → world.
        const at = (lx: number, ly: number) => ({ x: x + lx * cos - ly * sin, y: y + lx * sin + ly * cos });
        const line = (ax: number, ay: number, bx: number, by: number) => {
          const a = at(ax, ay);
          const b = at(bx, by);
          g.lineBetween(a.x, a.y, b.x, b.y);
        };
        const hw = def.w / 2;
        const hh = def.h / 2;

        if (def.kind === 'flag') {
          g.fillStyle(0x6e4520).fillPoints(pts(body), true);
          const top = at(0, -hh);
          const tip = at(34, -hh + 12);
          const low = at(0, -hh + 24);
          g.fillStyle(0xffa94d).fillTriangle(top.x, top.y, tip.x, tip.y, low.x, low.y);
          g.lineStyle(2, OUTLINE, 1).strokeTriangle(top.x, top.y, tip.x, tip.y, low.x, low.y);
          return;
        }

        g.fillStyle(color).fillPoints(pts(body), true);
        g.lineStyle(2, OUTLINE, 0.35);
        if (def.kind === 'tower' || def.kind === 'wall' || def.kind === 'block') {
          // Mortar lines.
          for (let ly = -hh + 20; ly < hh; ly += 20) line(-hw, ly, hw, ly);
        } else if (def.kind === 'gate' || def.kind === 'beam' || def.kind === 'platform') {
          for (let lx = -hw + 12; lx < hw; lx += 12) line(lx, -hh, lx, hh);
        } else if (def.kind === 'barrel') {
          line(-hw, -hh / 2, hw, -hh / 2);
          line(-hw, hh / 2, hw, hh / 2);
        } else if (def.kind === 'decor') {
          g.lineStyle(4, 0xffd166, 1);
          line(0, -hh + 4, 0, hh - 4);
          line(-hw + 4, -4, hw - 4, -4);
        }
        g.lineStyle(3, OUTLINE, 1).strokePoints(pts(body), true);

        // Damage: cracks grow with wear.
        if (piece.wear > 0.25) {
          g.lineStyle(2, 0x2a2440, 0.85);
          line(-hw * 0.6, -hh * 0.7, -hw * 0.1, -hh * 0.1);
          line(-hw * 0.1, -hh * 0.1, -hw * 0.3, hh * 0.4);
        }
        if (piece.wear > 0.6) {
          line(hw * 0.5, -hh * 0.5, hw * 0.05, hh * 0.05);
          line(hw * 0.05, hh * 0.05, hw * 0.45, hh * 0.6);
          g.fillStyle(0x000000, 0.12).fillPoints(pts(body), true);
        }
      }

      private drawProjectile(
        g: Phaser.GameObjects.Graphics,
        kind: ProjectileKind,
        x: number,
        y: number,
        angle: number,
        dizzySince: number | undefined,
        now: number,
      ) {
        const r = SIEGE.projectiles[kind].radius;
        const at = (lx: number, ly: number) => ({
          x: x + lx * Math.cos(angle) - ly * Math.sin(angle),
          y: y + lx * Math.sin(angle) + ly * Math.cos(angle),
        });
        g.fillStyle(PROJECTILE_COLORS[kind]).fillCircle(x, y, r);
        g.lineStyle(3, OUTLINE, 1).strokeCircle(x, y, r);
        if (kind === 'stone') {
          g.fillStyle(0x7d8390);
          for (const [lx, ly, s] of [[-7, -6, 5], [8, 4, 4], [-2, 10, 3]] as const) {
            const p = at(lx, ly);
            g.fillCircle(p.x, p.y, s);
          }
        } else if (kind === 'iron') {
          const p = at(-5, -5);
          g.fillStyle(0xffffff, 0.45).fillCircle(p.x, p.y, 4);
        } else if (kind === 'barrel') {
          g.lineStyle(3, 0x5b3a1c, 1);
          for (const ly of [-r * 0.5, r * 0.5]) {
            const a = at(-r * 0.85, ly);
            const b = at(r * 0.85, ly);
            g.lineBetween(a.x, a.y, b.x, b.y);
          }
          const fuse = at(0, -r - 4);
          g.fillStyle(0xffd166).fillCircle(fuse.x, fuse.y, 4);
        } else {
          // Knight: helmet with a visor and a plume; always cheerful, never hurt.
          const visor = [at(-r * 0.6, -2), at(r * 0.7, -2)];
          g.lineStyle(4, OUTLINE, 1).lineBetween(visor[0]!.x, visor[0]!.y, visor[1]!.x, visor[1]!.y);
          const plume = at(0, -r - 6);
          g.fillStyle(0xff6b6b).fillCircle(plume.x, plume.y, 7);
          g.lineStyle(2, OUTLINE, 1).strokeCircle(plume.x, plume.y, 7);
          if (dizzySince !== undefined && now - dizzySince < 2200) {
            // Funny landing: little stars spin around the helmet.
            const t = (now - dizzySince) / 180;
            for (let i = 0; i < 3; i++) {
              const a = t + (i * Math.PI * 2) / 3;
              g.fillStyle(0xffd166).fillCircle(x + Math.cos(a) * (r + 10), y - r - 8 + Math.sin(a) * 5, 4);
            }
          }
        }
      }
    }

    const scene = new SiegeScene('siege');
    const game = createEngine({ container: canvasHost, scene, width: W, height: H, backgroundColor: '#6ec6ff' });
    await ready;
    game.pause();
    game.canvas.setAttribute('aria-label', TEXTS.hud.canvas);
    game.canvas.setAttribute('role', 'img');

    function launch() {
      if (phase !== 'aiming' || paused || finished) return;
      shotsUsed++;
      if (projectile === 'knight') knightLaunches++;
      percentBefore = sim.percent;
      brokenBefore = brokenCount();
      sim.launch(shot());
      setPhase('flying');
      scene.onLaunch();
      ctx.sound.play(projectile === 'knight' ? 'funny-squeak' : 'ui-click');
      updateHud();
    }

    /** The scene came to rest after a shot: report it and decide the turn. */
    function settle() {
      const gain = sim.percent - percentBefore;
      bestShotPercent = Math.max(bestShotPercent, gain);
      lastReach = sim.reach;
      const tip = correctionTip(gain, sim.reach);
      const structural = sim.pieces.filter((p) => p.state.structural).length;
      const destroyedNow = (gain / 100) * structural;
      const collapse = destroyedNow > 0 ? Math.min(1, Math.max(0, 1 - (brokenCount() - brokenBefore) / destroyedNow)) : 0;
      const message = shotMessage(gain, projectile, sim.reach, collapse);
      say(tip ? `${message} ${tip}` : message);
      updateHud();
      const outcome = turnOutcome(sim.percent, shotsUsed, limit);
      if (outcome === 'continue') setPhase('aiming');
      else instance.finish(result(outcome));
    }

    const onKey = (e: KeyboardEvent) => {
      if (paused || finished || e.altKey || e.ctrlKey || e.metaKey) return;
      const step = e.shiftKey ? 5 : 1;
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        setAim(aim.angleDeg + (e.key === 'ArrowUp' ? step : -step), aim.power);
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        setAim(aim.angleDeg, aim.power + (e.key === 'ArrowRight' ? step : -step) / 100);
      } else if (e.key === ' ') {
        if (!e.repeat) launch();
      } else if (/^[1-4]$/.test(e.key)) {
        select(PROJECTILES[Number(e.key) - 1]!);
      } else {
        return;
      }
      e.preventDefault();
      updateHud();
    };
    window.addEventListener('keydown', onKey);

    const resetMatch = () => {
      sim = new SiegeSim(castle);
      setPhase('aiming');
      shotsUsed = 0;
      knightLaunches = 0;
      bestShotPercent = 0;
      lastReach = null;
      toast.classList.remove('show');
      scene.reset();
      updateHud();
    };
    setPhase('aiming');
    updateHud();

    const instance: GameInstance = {
      start() {
        finished = false;
        paused = false;
        clock.start();
        scene.stepper.reset();
        game.resume();
      },
      pause() {
        paused = true;
        scene.cancelDrag();
        clock.pause();
        game.pause();
      },
      resume() {
        if (finished) return;
        paused = false;
        scene.stepper.reset();
        clock.start();
        game.resume();
      },
      restart() {
        clock.reset();
        resetMatch();
        instance.start();
      },
      finish(r: GameResult) {
        if (finished) return;
        finished = true;
        setPhase('ended');
        clock.pause();
        game.pause();
        ctx.onFinish(r);
      },
      destroy() {
        finished = true;
        window.removeEventListener('keydown', onKey);
        game.destroy(true);
        root.remove();
      },
    };
    return instance;
  },
};

export default siege;
