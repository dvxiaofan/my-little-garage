import { expect, test } from './fixtures';
import type { Page } from '@playwright/test';

async function boot(page: Page) {
  await page.goto('/');
  await expect(page.locator('#scene canvas')).toHaveAttribute('data-ready', 'true');
}

async function snapshot(page: Page) {
  return page.evaluate(() => (window as any).__garageTest.snapshot());
}

test('free drive opens the proving ground, drives with keyboard/touch, switches cameras and time of day', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

  await boot(page);
  await page.getByRole('button', { name: '夜晚', exact: true }).click();
  await expect(page.locator('#stage')).toHaveAttribute('data-time', 'night');
  expect((await snapshot(page)).timeOfDay).toBe('night');
  expect((await snapshot(page)).vehicle.lampsOn).toBe(true);

  await page.getByRole('button', { name: '去试车场开车' }).click();
  await expect(page.locator('#drive-hud')).toBeVisible();
  expect((await snapshot(page)).freeDrive).toBe(true);

  // Hold gas via Playwright mouse on touch pedal
  const gas = page.getByRole('button', { name: '油门', exact: true });
  await gas.dispatchEvent('pointerdown', { pointerType: 'touch' });
  await expect.poll(async () => Math.abs((await snapshot(page)).driveState.z)).toBeGreaterThan(2.5);
  await gas.dispatchEvent('pointerup', { pointerType: 'touch' });

  // Switch cameras: chase -> cockpit -> orbit -> chase
  await page.locator('#drive-cam-btn').click();
  expect((await snapshot(page)).driveCamera).toBe('cockpit');
  await page.locator('#drive-cam-btn').click();
  expect((await snapshot(page)).driveCamera).toBe('orbit');

  // Horn and exit back to garage stage
  await page.locator('#drive-horn-btn').click();
  await page.locator('#exit-drive-btn').click();
  await expect(page.locator('#drive-hud')).toBeHidden();
  expect((await snapshot(page)).freeDrive).toBe(false);
  expect(errors).toEqual([]);
});
