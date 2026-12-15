// @vitest-environment node
/**
 * Checks the production bundle: each engine lives in its own chunk, which the
 * home never imports. The e2e build (a production build plus the test hook)
 * is the one that contains a Three.js game today, the test game.
 */
import { build } from 'vite';
import { describe, expect, it } from 'vitest';

async function chunks(mode: string) {
  const result = await build({ mode, logLevel: 'silent', build: { write: false } });
  const [output] = [result].flat();
  if (!output || !('output' in output)) throw new Error('unexpected build result');
  return output.output.flatMap((c) => (c.type === 'chunk' ? [c] : []));
}

const fromPackage = (pkg: string) => (id: string) => id.includes(`/node_modules/${pkg}/`) || id.includes(`\\node_modules\\${pkg}\\`);

describe('production build', () => {
  it('puts Three.js in its own chunk, apart from the home and from Phaser', async () => {
    const all = await chunks('e2e');
    const withThree = all.filter((c) => c.moduleIds.some(fromPackage('three')));
    expect(withThree.map((c) => c.name)).toEqual(['three']);
    expect(withThree[0]!.moduleIds.every(fromPackage('three'))).toBe(true);

    const phaser = all.filter((c) => c.moduleIds.some(fromPackage('phaser')));
    expect(phaser.map((c) => c.name)).toEqual(['phaser']);
    expect(phaser[0]!.moduleIds.every(fromPackage('phaser'))).toBe(true);

    // The home (entry) only reaches the engines through dynamic imports.
    const entry = all.find((c) => c.isEntry)!;
    const staticImports = new Set<string>();
    const visit = (fileName: string) => {
      if (staticImports.has(fileName)) return;
      staticImports.add(fileName);
      all.find((c) => c.fileName === fileName)!.imports.forEach(visit);
    };
    visit(entry.fileName);
    expect([...staticImports].filter((f) => f === withThree[0]!.fileName || f === phaser[0]!.fileName)).toEqual([]);
  }, 60_000);

  it('leaves the test game, and so Three.js, out of the real production build', async () => {
    const all = await chunks('production');
    expect(all.some((c) => c.moduleIds.some(fromPackage('three')))).toBe(false);
    expect(all.some((c) => c.moduleIds.some((id) => id.includes('threeTest')))).toBe(false);
  }, 60_000);
});
