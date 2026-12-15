/**
 * Live game engine instances, WebGL contexts and registered game resources.
 * Kept apart from the engines themselves so the app can read them without
 * downloading any engine.
 */
export const engineStats = { live: 0, webgl: 0, resources: 0 };

/** Counts the canvas's WebGL context as live until the context is lost. */
export function countWebGLContext(canvas: HTMLCanvasElement) {
  engineStats.webgl++;
  canvas.addEventListener('webglcontextlost', () => engineStats.webgl--, { once: true });
}
