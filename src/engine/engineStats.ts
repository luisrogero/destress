/**
 * Number of live game engine instances. Kept apart from the engine itself so
 * the app can read it without downloading the engine.
 */
export const engineStats = { live: 0 };
