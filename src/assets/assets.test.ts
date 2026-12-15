// @vitest-environment node
/**
 * Rules for external resources (textures, models, sounds): they live in
 * src/assets/<game id>/ or src/assets/shared/, each file has an entry in
 * credits.json (source, author, url, license) with an allowed license, audio
 * uses a format every current browser decodes, and sizes stay within the
 * limits of CONFIG.assets.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../config';
import { registry } from '../games/registry';

type AssetFile = { path: string; bytes: number };

const AUDIO = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|weba|webm|mid|midi)$/i;
const licenses: readonly string[] = CONFIG.assets.licenses;
const audioFormats: readonly string[] = CONFIG.assets.audioFormats;

function checkAssets(files: AssetFile[], credits: Record<string, unknown>, gameIds: string[]): string[] {
  const problems: string[] = [];
  const perFolder = new Map<string, number>();
  for (const { path, bytes } of files) {
    const [folder, ...rest] = path.split('/');
    if (rest.length === 0 || (folder !== 'shared' && !gameIds.includes(folder!))) {
      problems.push(`${path}: not in a game folder or shared/`);
    }
    perFolder.set(folder!, (perFolder.get(folder!) ?? 0) + bytes);
    const credit = credits[path] as Record<string, unknown> | undefined;
    if (!credit || !['source', 'author', 'url', 'license'].every((k) => typeof credit[k] === 'string' && credit[k] !== '')) {
      problems.push(`${path}: missing credit (source, author, url, license)`);
    } else if (!licenses.includes(credit.license as string)) {
      problems.push(`${path}: license ${String(credit.license)} not allowed`);
    }
    if (AUDIO.test(path) && !audioFormats.includes(extname(path).toLowerCase())) {
      problems.push(`${path}: audio format not decoded by every current browser`);
    }
    if (bytes > CONFIG.assets.maxFileBytes) problems.push(`${path}: ${bytes} bytes, over the per-file limit`);
  }
  for (const [folder, bytes] of perFolder) {
    if (bytes > CONFIG.assets.maxGameBytes) problems.push(`${folder}/: ${bytes} bytes, over the per-game limit`);
  }
  return problems;
}

const root = fileURLToPath(new URL('.', import.meta.url));
const ownFiles = new Set(['credits.json', 'assets.test.ts']);

function listFiles(dir: string): AssetFile[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return listFiles(full);
    const path = relative(root, full).split(sep).join('/');
    return ownFiles.has(path) ? [] : [{ path, bytes: statSync(full).size }];
  });
}

const ids = registry.list().map((g) => g.id);
const credit = { source: 'Kenney', author: 'Kenney', url: 'https://kenney.nl', license: 'CC0-1.0' };

describe('external resources', () => {
  it('every resource in the repository follows the rules', () => {
    const credits = JSON.parse(readFileSync(join(root, 'credits.json'), 'utf8'));
    expect(checkAssets(listFiles(root), credits, ids)).toEqual([]);
  });

  it('fails a file without credit, or with an incomplete one', () => {
    expect(checkAssets([{ path: 'siege/stone.webp', bytes: 10 }], {}, ids)).toHaveLength(1);
    const partial = { 'siege/stone.webp': { ...credit, author: '' } };
    expect(checkAssets([{ path: 'siege/stone.webp', bytes: 10 }], partial, ids)).toHaveLength(1);
  });

  it('fails a license that is not allowed', () => {
    const credits = { 'shared/hit.mp3': { ...credit, license: 'CC-BY-NC-4.0' } };
    expect(checkAssets([{ path: 'shared/hit.mp3', bytes: 10 }], credits, ids)).toEqual([
      'shared/hit.mp3: license CC-BY-NC-4.0 not allowed',
    ]);
  });

  it('fails files over the limits, audio not every browser decodes and files outside the folders', () => {
    const files = [
      { path: 'zen/big.png', bytes: CONFIG.assets.maxFileBytes + 1 },
      { path: 'zen/loop.ogg', bytes: 10 },
      { path: 'misc/a.png', bytes: 10 },
      ...Array.from({ length: 7 }, (_, i) => ({ path: `office/t${i}.png`, bytes: CONFIG.assets.maxFileBytes })),
    ];
    const credits = Object.fromEntries(files.map((f) => [f.path, credit]));
    expect(checkAssets(files, credits, ids)).toEqual([
      `zen/big.png: ${CONFIG.assets.maxFileBytes + 1} bytes, over the per-file limit`,
      'zen/loop.ogg: audio format not decoded by every current browser',
      'misc/a.png: not in a game folder or shared/',
      `office/: ${7 * CONFIG.assets.maxFileBytes} bytes, over the per-game limit`,
    ]);
  });

  it('passes a credited, allowed and light resource', () => {
    expect(checkAssets([{ path: 'shared/hit.mp3', bytes: 1000 }], { 'shared/hit.mp3': credit }, ids)).toEqual([]);
  });
});
