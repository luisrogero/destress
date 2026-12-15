import type { Page } from '@playwright/test';
import { expect, finishWith, startLevel, test } from './fixtures';

/** Unlocks level 3 by winning the first two, then starts it. */
async function openChain(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Comenzar desafío' }).click();
  for (const title of ['Asedio medieval', 'Oficina en crisis']) {
    await expect(page.getByRole('heading', { name: title, level: 2 })).toBeVisible();
    await startLevel(page);
    await finishWith(page, 'win');
    await page.getByTestId('result-win').getByRole('button', { name: 'Continuar' }).click();
  }
  await expect(page.getByRole('heading', { name: 'Reacción en cadena', level: 2 })).toBeVisible();
  await startLevel(page);
}

const game = (page: Page) => page.locator('.chain-game');

/** Triggers an activable and waits until the scene is still again. */
async function act(page: Page, label: string, how: 'click' | 'keyboard' = 'click') {
  const button = page.getByRole('button', { name: label });
  if (how === 'click') {
    await button.click();
  } else {
    await button.focus();
    await page.keyboard.press('Enter');
  }
  await expect(game(page)).toHaveAttribute('data-state', 'idle', { timeout: 20_000 });
}

test.describe('Reacción en cadena', () => {
  test.setTimeout(120_000);

  test('wins with real clicks: domino then pendulum gives 3 stars', async ({ page }) => {
    await openChain(page);
    await expect(page.getByTestId('chain-targets')).toHaveText('Objetivos: 0 de 9');
    await expect(page.getByTestId('chain-actions')).toHaveText('Acciones restantes: 3');
    await act(page, 'Empujar la primera ficha de dominó');
    await expect(page.getByTestId('chain-actions')).toHaveText('Acciones restantes: 2');
    await expect(page.getByTestId('result-win')).toHaveCount(0);
    await act(page, 'Soltar el péndulo');
    const result = page.getByTestId('result-win');
    await expect(result).toBeVisible();
    await expect(result.getByLabel('3 de 3 estrellas')).toBeVisible();
  });

  test('loses with the keyboard after three actions under 80%, with a hint', async ({ page }) => {
    await openChain(page);
    await act(page, 'Empujar la primera ficha de dominó', 'keyboard');
    await act(page, 'Quitar el soporte derecho del puente', 'keyboard');
    await act(page, 'Soltar la bola de la rampa', 'keyboard');
    const result = page.getByTestId('result-lose');
    await expect(result).toBeVisible();
    await expect(result.getByText(/péndulo/)).toBeVisible();
    // Retrying brings back the initial scene at once.
    await result.getByRole('button', { name: 'Reintentar' }).click();
    await expect(result).toBeHidden();
    await expect(page.getByTestId('chain-actions')).toHaveText('Acciones restantes: 3');
    await expect(page.getByRole('button', { name: 'Soltar el péndulo' })).toBeEnabled();
  });

  test('restart during the reaction brings back the initial scene at once', async ({ page }) => {
    await openChain(page);
    await page.getByRole('button', { name: 'Soltar el péndulo' }).click();
    await expect(game(page)).toHaveAttribute('data-state', 'running');
    // Time the restart inside the page: from the click until the scene is back.
    const restartMs = await page.evaluate(() => {
      const button = [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Reiniciar')!;
      const t0 = performance.now();
      button.click();
      return new Promise<number>((resolve) => {
        const check = () =>
          document.querySelector<HTMLElement>('.chain-game')?.dataset.state === 'idle' &&
          document.querySelector('[data-testid="chain-actions"]')?.textContent === 'Acciones restantes: 3'
            ? resolve(performance.now() - t0)
            : requestAnimationFrame(check);
        check();
      });
    });
    expect(restartMs).toBeLessThan(1000);
    await expect(page.getByTestId('chain-targets')).toHaveText('Objetivos: 0 de 9');
    await expect(page.getByRole('button', { name: 'Soltar el péndulo' })).toBeEnabled();
  });
});
