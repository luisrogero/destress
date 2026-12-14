/**
 * "Oficina en crisis": a giant hammer against office objects. The rules live
 * in `logic.ts`; this scene draws them, turns clicks into hits and breaks the
 * objects into physical fragments.
 */
import { ActiveClock } from '../../engine/ActiveClock';
import { materialBody } from '../../engine/materials';
import { createEngine, Effects, FixedStepScene, Phaser } from '../../engine/phaser';
import type { GameInstance, GameModule, GameResult } from '../contract';
import { ART, bakeTextures, HAMMER, INK, textureKey } from './art';
import { OFFICE, isSpecial, specOf } from './config';
import { OfficeMatch, type LiveObject } from './logic';

const WIDTH = 960;
const HEIGHT = 540;
const FONT = "'Outfit Variable', system-ui, sans-serif";
const DESK_Y = 340;
const FLOOR_Y = 526;
/** Distance from the hammer's grip to the centre of its head. */
const HAMMER_REACH = HAMMER.w - 33;
const HAMMER_REST_ANGLE = 32;
/** Extra clickable margin around each object, friendlier on touch screens. */
const HIT_PAD = 8;

declare global {
  interface Window {
    /** Test mode only: where the live objects are, in page coordinates. */
    __officeTest?: { targets(): { x: number; y: number }[] };
  }
}

const text = (size: number, color = '#ffffff'): Phaser.Types.GameObjects.Text.TextStyle => ({
  fontFamily: FONT,
  fontSize: `${size}px`,
  fontStyle: '800',
  color,
  stroke: '#1b2440',
  strokeThickness: Math.max(3, size / 5),
});

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const formatScore = (n: number) => n.toLocaleString('es-AR');

type View = { obj: LiveObject; box: Phaser.GameObjects.Container; cracks: Phaser.GameObjects.Graphics; pips?: Phaser.GameObjects.Graphics };
type Fragment = { go: Phaser.GameObjects.Rectangle; bornAt: number };

const game: GameModule = {
  async init(ctx) {
    const root = document.createElement('div');
    root.style.cssText = 'aspect-ratio: 16 / 9; width: 100%;';
    ctx.container.append(root);

    const clock = new ActiveClock();
    const newMatch = () =>
      new OfficeMatch({ seed: Math.floor(Math.random() * 2 ** 32), timeLimit: ctx.options.timeLimit, assist: ctx.options.assist });
    let match = newMatch();
    let finished = false;
    let onReady: () => void = () => {};
    const ready = new Promise<void>((resolve) => (onReady = resolve));

    class Office extends FixedStepScene {
      private effects!: Effects;
      private views = new Map<number, View>();
      private fragments: Fragment[] = [];
      private hammer!: Phaser.GameObjects.Image;
      private hud!: { score: Phaser.GameObjects.Text; time: Phaser.GameObjects.Text; combo: Phaser.GameObjects.Text };
      private banner!: Phaser.GameObjects.Text;

      create() {
        this.views = new Map();
        this.fragments = [];
        this.stepper.timeScale = 1;
        bakeTextures(this);
        this.drawOffice();
        this.effects = new Effects(this, ctx.env);

        this.hammer = this.add.image(WIDTH / 2 + HAMMER_REACH, HEIGHT / 2, HAMMER.key).setOrigin(1, 0.5);
        this.hammer.setAngle(HAMMER_REST_ANGLE).setDepth(1500);
        this.input.setDefaultCursor('none');

        this.hud = {
          score: this.add.text(16, 12, '', text(24)).setDepth(2000),
          time: this.add.text(WIDTH / 2, 12, '', text(28)).setOrigin(0.5, 0).setDepth(2000),
          combo: this.add.text(WIDTH - 16, 12, '', text(24, '#ffd43b')).setOrigin(1, 0).setDepth(2000),
        };
        this.banner = this.add.text(WIDTH / 2, 236, '', { ...text(28, '#ffd43b'), align: 'center', wordWrap: { width: 720 } });
        this.banner.setOrigin(0.5).setDepth(2100).setAlpha(0);
        this.updateHud();

        this.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => this.aim(p.worldX, p.worldY));
        this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => this.swing(p.worldX, p.worldY));
        onReady();
      }

      /** The office set: wall, window, desk, floor and a plant. */
      private drawOffice() {
        const g = this.add.graphics();
        g.fillStyle(0xf1ecfb).fillRect(0, 0, WIDTH, 392);
        g.fillStyle(0xdcd3f2).fillRect(0, 372, WIDTH, 20);
        g.fillStyle(0x9b8fc4).fillRect(0, 392, WIDTH, HEIGHT - 392);
        g.lineStyle(2, 0x8a7db5);
        for (let y = 420; y < HEIGHT; y += 34) g.lineBetween(0, y, WIDTH, y);
        // Window with a calm sky.
        g.fillStyle(0xa5d8ff).fillRoundedRect(830, 56, 104, 120, 8);
        g.fillStyle(0xffe066).fillCircle(905, 86, 14);
        g.fillStyle(0xffffff).fillEllipse(860, 130, 46, 18).fillEllipse(878, 122, 30, 18);
        g.lineStyle(6, INK).strokeRoundedRect(830, 56, 104, 120, 8).lineBetween(882, 56, 882, 176).lineBetween(830, 116, 934, 116);
        // A motivational poster: a smiling cloud.
        g.fillStyle(0xffffff).fillRoundedRect(338, 70, 64, 82, 4);
        g.lineStyle(3, INK).strokeRoundedRect(338, 70, 64, 82, 4);
        g.fillStyle(0xb2f2bb).fillEllipse(370, 106, 42, 26);
        g.fillStyle(INK).fillCircle(362, 104, 2.5).fillCircle(378, 104, 2.5);
        // Desk.
        g.fillStyle(0xb07a43).fillRect(84, DESK_Y + 14, 18, FLOOR_Y - DESK_Y - 14).fillRect(858, DESK_Y + 14, 18, FLOOR_Y - DESK_Y - 14);
        g.fillStyle(0xc98b4e).fillRoundedRect(60, DESK_Y, 840, 18, 6);
        g.lineStyle(3, INK).strokeRoundedRect(60, DESK_Y, 840, 18, 6);
        // Plant between two floor spots.
        g.fillStyle(0x51cf66).fillEllipse(470, 470, 26, 50).fillEllipse(492, 462, 26, 56).fillEllipse(482, 452, 20, 50);
        g.fillStyle(0xe8590c).fillRoundedRect(462, 486, 40, 40, 6);
        g.lineStyle(3, INK).strokeRoundedRect(462, 486, 40, 40, 6);

        // Desk top and floor are solid: fragments land and bounce on them.
        this.matter.add.rectangle(480, DESK_Y + 9, 840, 18, { isStatic: true });
        this.matter.add.rectangle(WIDTH / 2, FLOOR_Y + 30, WIDTH * 3, 60, { isStatic: true });
      }

      protected fixedUpdate(dt: number) {
        if (finished) return;
        const { spawned, left } = match.update(dt);
        for (const obj of spawned) this.show(obj);
        for (const obj of left) this.leave(obj.id);
        this.updateFragments();
        this.updateHud();
        if (match.ended) instance.finish(match.result(clock.elapsedMs));
      }

      private show(obj: LiveObject) {
        const slot = OFFICE.slots[obj.slot]!;
        const art = ART[obj.kind];
        const box = this.add.container(slot.x, slot.y).setDepth(slot.place === 'floor' ? 20 : 10);
        if (isSpecial(obj.kind)) {
          const glow = this.add.ellipse(0, -art.h / 2, art.w + 30, art.h + 24, 0xffd43b, 0.45);
          this.tweens.add({ targets: glow, alpha: 0.15, duration: 420, yoyo: true, repeat: -1 });
          box.add(glow);
        }
        box.add(this.add.image(0, 0, textureKey(obj.kind)).setOrigin(0.5, 1));
        const cracks = this.add.graphics();
        box.add(cracks);
        const view: View = { obj, box, cracks };
        if (obj.hp > 1) {
          view.pips = this.add.graphics();
          box.add(view.pips);
          this.drawPips(view);
        }
        if (isSpecial(obj.kind)) {
          const label = this.add.text(0, -art.h - 8, specOf(obj.kind).name, {
            ...text(14),
            backgroundColor: '#1b2440',
            padding: { x: 6, y: 2 },
            strokeThickness: 0,
          });
          box.add(label.setOrigin(0.5, 1));
        }
        box.setScale(0.3);
        this.tweens.add({ targets: box, scale: 1, duration: 220, ease: 'Back.Out' });
        this.views.set(obj.id, view);
      }

      /** Remaining toughness, as dots under the object. */
      private drawPips(view: View) {
        const { hp, damage } = view.obj;
        const g = view.pips!.clear();
        for (let i = 0; i < hp; i++) {
          const x = (i - (hp - 1) / 2) * 14;
          g.fillStyle(i < hp - damage ? 0x51cf66 : 0x495057).fillCircle(x, 8, 5);
          g.lineStyle(2, INK).strokeCircle(x, 8, 5);
        }
      }

      /** Unbroken objects leave on their own when their time is up. */
      private leave(id: number) {
        const view = this.views.get(id);
        if (!view) return;
        this.views.delete(id);
        this.tweens.add({ targets: view.box, alpha: 0, scale: 0.6, duration: 220, onComplete: () => view.box.destroy() });
      }

      private aim(x: number, y: number) {
        if (!this.tweens.isTweening(this.hammer)) this.hammer.setPosition(x + HAMMER_REACH, y);
      }

      private swing(x: number, y: number) {
        if (finished || match.ended) return;
        this.tweens.killTweensOf(this.hammer);
        this.hammer.setPosition(x + HAMMER_REACH, y).setAngle(HAMMER_REST_ANGLE + 14);
        this.tweens.chain({
          targets: this.hammer,
          tweens: [
            { angle: 0, duration: 60, ease: 'Quad.In' },
            { angle: HAMMER_REST_ANGLE, duration: 180, ease: 'Quad.Out' },
          ],
        });
        const view = this.pick(x, y);
        if (view) this.hit(view, x, y);
        else this.miss(x, y);
      }

      /** Topmost live object under the point. */
      private pick(x: number, y: number): View | undefined {
        let best: View | undefined;
        for (const view of this.views.values()) {
          const slot = OFFICE.slots[view.obj.slot]!;
          const { w, h } = ART[view.obj.kind];
          const inside = Math.abs(x - slot.x) <= w / 2 + HIT_PAD && y <= slot.y + HIT_PAD && y >= slot.y - h - HIT_PAD;
          if (inside && (!best || view.box.depth >= best.box.depth)) best = view;
        }
        return best;
      }

      private hit(view: View, x: number, y: number) {
        const out = match.hit(view.obj.id);
        if (!out) return;
        const spec = specOf(view.obj.kind);
        ctx.sound.play(spec.sound);
        if (out.combo >= 2) ctx.sound.play('combo', { step: out.combo - 1, volume: 0.6 });
        this.effects.burst(x, y, 0xffd43b, 10);
        this.popup(x, y - 20, `+${out.points}`, out.destroyed ? '#ffd43b' : '#ffffff');
        if (isSpecial(view.obj.kind)) this.effects.slowMotion();
        if (out.destroyed) {
          this.views.delete(view.obj.id);
          this.shatter(view);
          this.effects.shake(spec.hp >= 3 || isSpecial(view.obj.kind) ? 1 : 0.6);
          if (spec.hp >= 3 || isSpecial(view.obj.kind)) ctx.sound.play('explosion', { volume: 0.45 });
          if (out.message) this.announce(out.message, spec);
        } else {
          this.effects.shake(0.3);
          this.drawDamage(view);
          this.tweens.add({ targets: view.box, angle: { from: -7, to: 0 }, duration: 260, ease: 'Elastic.Out' });
        }
        this.pulseCombo();
      }

      private miss(x: number, y: number) {
        const hadCombo = match.combo >= 2;
        match.miss();
        ctx.sound.play('funny-boing', { volume: 0.5 });
        this.effects.burst(x, y, 0xadb5bd, 8);
        this.popup(x, y - 20, hadCombo ? '¡Combo cortado!' : '¡Al aire!', '#ced4da');
        this.updateHud();
      }

      /** Cracks pile up with every hit; the dots show what is left. */
      private drawDamage(view: View) {
        const { w, h } = ART[view.obj.kind];
        const g = view.cracks.lineStyle(3, INK, 0.85);
        let px = rand(-w * 0.35, w * 0.35);
        let py = -rand(h * 0.3, h * 0.8);
        g.beginPath().moveTo(px, py);
        for (let i = 0; i < 4; i++) {
          px += rand(-14, 14);
          py += rand(-12, 12);
          g.lineTo(px, py);
        }
        g.strokePath();
        if (view.pips) this.drawPips(view);
      }

      /** Breaks an object into physical fragments, in the style of its kind. */
      private shatter(view: View) {
        const { kind } = view.obj;
        const spec = specOf(kind);
        const art = ART[kind];
        const slot = OFFICE.slots[view.obj.slot]!;
        const cx = slot.x;
        const cy = slot.y - art.h / 2;
        const style = spec.breakStyle;
        const count = OFFICE.fx.fragments[style];
        for (let i = 0; i < count; i++) {
          const color = art.colors[i % art.colors.length]!;
          const x = cx + rand(-art.w / 3, art.w / 3);
          const y = cy + rand(-art.h / 3, art.h / 3);
          if (style === 'keys') this.fragment(x, y, 11, 10, i % 3 ? art.colors[1]! : color, 'wood', [-3, 3], [-11, -6]);
          else if (style === 'papers') this.fragment(x, y, 20, 26, i % 2 ? 0xffffff : color, 'light', [-6, 6], [-10, -5], 0.06);
          else if (style === 'shatter') this.fragment(x, y, rand(6, 14), rand(6, 14), color, spec.material, [-4, 4], [-7, -2]);
          else if (style === 'squash') this.fragment(x, y, 8, 8, color, 'light', [-4, 4], [-8, -4]);
          else if (style === 'apart') this.fragment(x, y, rand(16, art.w / 2), rand(12, art.h / 2.5), color, spec.material, [-3, 3], [-6, -2]);
          else this.fragment(x, y, rand(10, 24), rand(10, 20), color, spec.material, [-5, 5], [-8, -3]);
        }
        if (style === 'sparks') this.effects.burst(cx, cy, 0xffd43b, OFFICE.fx.sparkParticles);
        if (style === 'squash') this.effects.burst(cx, slot.y - 6, 0xa78bfa, 14);
        // The object itself flattens away while its pieces fly.
        this.tweens.add({
          targets: view.box,
          scaleY: style === 'squash' ? 0.15 : 0.4,
          scaleX: 1.2,
          alpha: 0,
          duration: 160,
          onComplete: () => view.box.destroy(),
        });
      }

      private fragment(
        x: number,
        y: number,
        w: number,
        h: number,
        color: number,
        material: Parameters<typeof materialBody>[0],
        vx: [number, number],
        vy: [number, number],
        frictionAir?: number,
      ) {
        while (this.fragments.length >= OFFICE.fx.maxFragments) this.fragments.shift()!.go.destroy();
        const go = this.add.rectangle(x, y, w, h, color).setStrokeStyle(2, INK, 0.8).setDepth(30);
        const options = { ...materialBody(material), restitution: 0.4, chamfer: { radius: 2 }, ...(frictionAir ? { frictionAir } : {}) };
        const body = this.matter.add.gameObject(go, options) as Phaser.Physics.Matter.Image;
        body.setVelocity(rand(...vx), rand(...vy));
        body.setAngularVelocity(rand(-0.3, 0.3));
        this.fragments.push({ go, bornAt: this.time.now });
      }

      /** Fragments fade away after a while and vanish when they leave the screen. */
      private updateFragments() {
        const now = this.time.now;
        const life = OFFICE.fx.fragmentLifetimeMs;
        this.fragments = this.fragments.filter(({ go, bornAt }) => {
          const age = now - bornAt;
          if (age > life || go.y > HEIGHT + 40 || go.x < -60 || go.x > WIDTH + 60) {
            go.destroy();
            return false;
          }
          go.setAlpha(Math.min(1, (life - age) / 500));
          return true;
        });
      }

      private popup(x: number, y: number, label: string, color: string) {
        const t = this.add.text(x, y, label, text(22, color)).setOrigin(0.5).setDepth(1800);
        this.tweens.add({ targets: t, y: y - 46, alpha: 0, duration: 750, ease: 'Quad.Out', onComplete: () => t.destroy() });
      }

      private announce(message: string, spec: ReturnType<typeof specOf>) {
        const effect = 'effect' in spec ? spec.effect : null;
        const extra = !effect ? '' : 'bonus' in effect ? `+${effect.bonus} puntos` : `¡Puntos ×${effect.boost}!`;
        this.banner.setText(`${message}\n${extra}`).setAlpha(1).setScale(0.8);
        this.tweens.killTweensOf(this.banner);
        this.tweens.add({ targets: this.banner, scale: 1, duration: 200, ease: 'Back.Out' });
        this.tweens.add({ targets: this.banner, alpha: 0, delay: OFFICE.fx.messageMs, duration: 300 });
      }

      private pulseCombo() {
        this.updateHud();
        if (match.combo < 2) return;
        this.tweens.killTweensOf(this.hud.combo);
        this.tweens.add({ targets: this.hud.combo, scale: { from: 1.3, to: 1 }, duration: 220, ease: 'Quad.Out' });
      }

      private updateHud() {
        this.hud.score.setText(`${formatScore(match.score)} / ${formatScore(OFFICE.goal)} pts`);
        const remaining = match.remainingMs;
        if (remaining === null) this.hud.time.setText('∞');
        else {
          const s = Math.ceil(remaining / 1000);
          this.hud.time.setText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
          this.hud.time.setColor(s <= 10 ? '#ff8787' : '#ffffff');
        }
        const m = match.multiplier;
        this.hud.combo.setText(match.combo >= 2 ? `Combo ${match.combo}  ×${m.toFixed(2)}` : m > 1 ? `×${m.toFixed(2)}` : 'Combo —');
        this.hud.combo.setColor(match.combo >= 2 || m > 1 ? '#ffd43b' : '#ced4da');
      }

      /** Best target first, as a sensible player picks: specials, then what's closest to breaking. */
      liveTargets() {
        const left = (o: LiveObject) => (isSpecial(o.kind) ? 0 : o.hp - o.damage);
        const objs = [...this.views.values()].map((v) => v.obj).sort((a, b) => left(a) - left(b));
        return objs.map((obj) => {
          const slot = OFFICE.slots[obj.slot]!;
          return { x: slot.x, y: slot.y - ART[obj.kind].h / 2 };
        });
      }
    }

    const scene = new Office('office');
    const engine = createEngine({ container: root, scene, width: WIDTH, height: HEIGHT, backgroundColor: '#101d3d' });
    await ready;
    engine.pause();

    if (import.meta.env.VITE_TEST_MODE === 'true') {
      window.__officeTest = {
        targets: () => {
          if (finished) return [];
          const rect = engine.canvas.getBoundingClientRect();
          const k = rect.width / WIDTH;
          return scene.liveTargets().map((p) => ({ x: rect.left + p.x * k, y: rect.top + p.y * k }));
        },
      };
    }

    const instance: GameInstance = {
      start() {
        finished = false;
        clock.start();
        scene.stepper.reset();
        engine.resume();
      },
      pause() {
        clock.pause();
        engine.pause();
      },
      resume() {
        if (finished) return;
        scene.stepper.reset();
        clock.start();
        engine.resume();
      },
      restart() {
        clock.reset();
        match = newMatch();
        scene.scene.restart();
        instance.start();
      },
      finish(result: GameResult) {
        if (finished) return;
        finished = true;
        clock.pause();
        engine.pause();
        ctx.onFinish(result);
      },
      destroy() {
        finished = true;
        if (import.meta.env.VITE_TEST_MODE === 'true') delete window.__officeTest;
        engine.destroy(true);
        root.remove();
      },
    };
    return instance;
  },
};

export default game;
