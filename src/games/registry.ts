import type { GameDefinition } from './contract';
import { t } from '../i18n/es';

export type GameRegistry = {
  register(def: GameDefinition): void;
  /** Games sorted by their order in the challenge. */
  list(): GameDefinition[];
  get(id: string): GameDefinition | undefined;
};

export function createRegistry(defs: GameDefinition[] = []): GameRegistry {
  const games = new Map<string, GameDefinition>();
  const registry: GameRegistry = {
    register(def) {
      if (games.has(def.id)) throw new Error(`Game "${def.id}" is already registered`);
      games.set(def.id, def);
    },
    list: () => [...games.values()].sort((a, b) => a.order - b.order),
    get: (id) => games.get(id),
  };
  defs.forEach(registry.register);
  return registry;
}

/** The central registry: order, title, colour and lazy loading of every game. */
export const registry = createRegistry([
  {
    id: 'siege',
    order: 1,
    title: t.games.siege.title,
    tagline: t.games.siege.tagline,
    instructions: t.games.siege.instructions,
    color: '#ffa94d',
    load: () => import('./siege').then((m) => m.default),
  },
  {
    id: 'office',
    order: 2,
    title: t.games.office.title,
    tagline: t.games.office.tagline,
    instructions: t.games.office.instructions,
    color: '#ff6b9a',
    load: () => import('./office').then((m) => m.default),
  },
  {
    id: 'chain',
    order: 3,
    title: t.games.chain.title,
    tagline: t.games.chain.tagline,
    instructions: t.games.chain.instructions,
    color: '#a78bfa',
    load: () => import('./chain').then((m) => m.default),
  },
]);
