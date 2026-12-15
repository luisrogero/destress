import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { CONFIG } from '../src/config';
import type { GraphicsQuality } from '../src/games/contract';
import type {} from '../src/engine/kit/gallery';

const QUALITIES: GraphicsQuality[] = ['low', 'medium', 'high'];

async function openGallery(page: Page, route: string) {
  // A hash change alone does not reload: start from a blank page so each gallery is new.
  await page.goto('about:blank');
  await page.goto(`./#/kit/${route}`);
  await expect(page.getByTestId('kit-gallery')).toHaveAttribute('data-state', 'ready');
}

const stats = (page: Page) => page.evaluate(() => window.__kitGallery!.stats());

/** Breaks 60 pieces at once and returns the stats once the debris has flown for a while. */
async function stress(page: Page) {
  await page.evaluate(() => window.__kitGallery!.stress(60));
  await page.waitForTimeout(1500);
  return stats(page);
}

test.describe('Kit de materiales', () => {
  for (const quality of QUALITIES) {
    test(`gallery shows the 7 materials at rest, hit and broken in ${quality} quality`, async ({ page }) => {
      await openGallery(page, quality);
      const canvas = page.locator('[data-testid="kit-gallery"] canvas');
      await expect(canvas).toBeVisible();
      await page.waitForTimeout(500);
      await canvas.screenshot({ path: `test-results/kit-${quality}-rest.png` });
      await page.evaluate(() => window.__kitGallery!.hit());
      await page.waitForTimeout(120);
      await canvas.screenshot({ path: `test-results/kit-${quality}-hit.png` });
      await page.evaluate(() => window.__kitGallery!.break());
      await page.waitForTimeout(150);
      await canvas.screenshot({ path: `test-results/kit-${quality}-broken.png` });
      const s = await stats(page);
      // Every material sounded its impact and its break.
      for (const name of ['stone', 'wood', 'glass', 'metal', 'plastic', 'fruit', 'water']) {
        expect(s.sounds[`${name}-impact` as keyof typeof s.sounds], `${name}-impact`).toBeGreaterThan(0);
        expect(s.sounds[`${name}-break` as keyof typeof s.sounds], `${name}-break`).toBeGreaterThan(0);
      }
    });
  }

  test('the live particle cap holds in every quality', async ({ page }) => {
    for (const quality of QUALITIES) {
      await openGallery(page, quality);
      const s = await stress(page);
      expect(s.peakParticles, quality).toBeLessThanOrEqual(CONFIG.kit.quality[quality].maxParticles);
      expect(s.peakParticles, quality).toBeLessThanOrEqual(CONFIG.effects.maxAliveParticles);
    }
  });

  test('reduced motion: no shake and no slow motion', async ({ page }) => {
    await openGallery(page, 'high/reduced');
    await stress(page);
    expect(await stats(page)).toMatchObject({ shook: false, slowedDown: false });
  });

  test('screen shake off: no shake', async ({ page }) => {
    await openGallery(page, 'high/noshake');
    await stress(page);
    expect((await stats(page)).shook).toBe(false);
  });

  test('home downloads nothing from the kit', async ({ page }) => {
    const urls: string[] = [];
    const bodies: string[] = [];
    page.on('response', async (r) => {
      urls.push(r.url());
      if (r.url().endsWith('.js')) bodies.push(await r.text().catch(() => ''));
    });
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(urls.filter((u) => u.endsWith('.mp3'))).toEqual([]);
    expect(bodies.some((b) => b.includes('kit:particles'))).toBe(false);
    // Nor recordings inlined into the home's JS.
    expect(bodies.some((b) => b.includes('data:audio'))).toBe(false);
  });
});
