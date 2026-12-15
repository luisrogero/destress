/**
 * Test mode only (see testHook.ts): a game outside the registry, reachable at
 * #/free/sound-test, that declares two recorded sounds (files in e2e/assets/).
 * It plays its ambience loop on start and its effect on every click.
 */
import type { PlayableGame } from '../games/contract';

export const TEST_GAME: PlayableGame = {
  id: 'sound-test',
  order: 99,
  status: 'playable',
  title: 'Juego de prueba',
  tagline: '',
  instructions: [],
  color: '#ffffff',
  category: 'relaxation',
  durationMin: 1,
  difficulty: 1,
  engine: 'phaser',
  assists: [],
  sounds: {
    tap: { files: ['sound-test/tap.wav'], channel: 'effects', pitchVariation: 0.1 },
    wind: { files: ['sound-test/wind.wav'], channel: 'ambience' },
  },
  load: async () => ({
    init: async ({ container, sound, onFinish }) => {
      const tap = () => sound.play('tap');
      return {
        start() {
          container.addEventListener('click', tap);
          sound.play('wind');
        },
        pause() {},
        resume() {},
        restart() {},
        finish: onFinish,
        destroy: () => container.removeEventListener('click', tap),
      };
    },
  }),
};
