/** Visible texts of "Asedio medieval" (Rioplatense Spanish, like the rest of the app). */
import type { Shot } from './castle';
import type { ProjectileKind } from './config';

export const TEXTS = {
  projectiles: {
    stone: 'Piedra gigante',
    knight: 'Caballero volador',
    barrel: 'Barril explosivo',
    iron: 'Bola de hierro',
  } satisfies Record<ProjectileKind, string>,
  projectilesWithArticle: {
    stone: 'la piedra gigante',
    knight: 'el caballero volador',
    barrel: 'el barril explosivo',
    iron: 'la bola de hierro',
  } satisfies Record<ProjectileKind, string>,
  hud: {
    destruction: 'Destrucción',
    goal: (target: number) => `Objetivo: ${target} %`,
    shots: 'Lanzamientos',
    unlimited: '∞',
    angle: 'Ángulo',
    power: 'Potencia',
    score: 'Puntos',
    projectile: 'Proyectil',
    keys: 'Flechas: ángulo y potencia · Espacio: lanzar · 1–4: proyectil',
    canvas: 'Catapulta: arrastrá hacia atrás desde la catapulta y soltá para lanzar',
  },
  // The six post-shot messages.
  shotMessages: {
    huge: '¡Arquitectura medieval: 0. Vos: 1!',
    great: 'Ese castillo pedía una remodelación a gritos.',
    good: '¡Buen golpe! El rey ya está pidiendo presupuesto.',
    knight: 'El caballero está bien. Su orgullo, no tanto.',
    small: 'Un rasguño. Los albañiles ni se enteraron.',
    miss: 'El castillo te mira y se ríe… por ahora.',
  },
  tips: {
    short: 'Quedó corto: subí la potencia o el ángulo.',
    long: 'Te pasaste: bajá un poco la potencia.',
    base: 'Apuntá a las bases: si caen, cae todo lo de arriba.',
  },
  hints: {
    short: 'Tus tiros quedaron cortos: probá con más potencia.',
    long: 'Tus tiros se pasaron del castillo: bajá la potencia o el ángulo.',
    generic: 'Apuntá a la base de las torres y del torreón: lo que sostienen se cae solo.',
    concrete: (s: Shot) =>
      `Probá con ${TEXTS.projectilesWithArticle[s.projectile]}, ${s.angleDeg}° y ${Math.round(s.power * 100)} % de potencia como primer tiro: deja el castillo temblando.`,
  },
} as const;
