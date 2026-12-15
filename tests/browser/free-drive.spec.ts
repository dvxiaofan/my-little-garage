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

test('multi-body SWAT customization, lightbar strobe, custom plate, and hydraulic lift work together', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

  await boot(page);
  await page.getByRole('tab', { name: '改一改', exact: true }).click();
  await page.getByRole('button', { name: '大G 圆灯', exact: true }).click();
  expect((await snapshot(page)).vehicle.design.body).toBe('gclass');
  await page.getByRole('button', { name: '流线运动', exact: true }).click();
  expect((await snapshot(page)).vehicle.design.body).toBe('sport');
  await page.getByRole('button', { name: '猛士特警', exact: true }).click();
  await page.getByRole('button', { name: '特警黑', exact: true }).click();
  await page.getByRole('button', { name: '红蓝警灯', exact: true }).click();
  await page.getByRole('button', { name: '澎湃 V8', exact: true }).click();
  await page.locator('#car-plate').fill('鄂A007');
  await page.locator('#car-plate').blur();

  const built = await snapshot(page);
  expect(built.vehicle.design.body).toBe('swat');
  expect(built.vehicle.design.roof).toBe('lightbar');
  expect(built.vehicle.design.plate).toBe('鄂A007');
  expect(built.vehicle.roof.lightbar).toBe(true);

  await page.getByRole('tab', { name: '玩一玩', exact: true }).click();
  await page.locator('#equipment-btn').click();
  expect((await snapshot(page)).equipmentActive).toBe(true);
  await page.locator('#wiper-btn').click();
  expect((await snapshot(page)).vehicle.wipersActive).toBe(true);

  await page.locator('#lift-btn').click();
  await expect.poll(async () => (await snapshot(page)).liftProgress).toBeGreaterThan(0.8);
  await page.locator('#lift-btn').click();
  await expect.poll(async () => (await snapshot(page)).liftProgress).toBeLessThan(0.1);
  expect(errors).toEqual([]);
});

test('missions and 6x6 modular track builder save to SQLite and launch playable 3D custom tracks', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

  await boot(page);
  await page.getByRole('tab', { name: '挑战', exact: true }).click();
  await expect(page.locator('#challenge-panel')).toBeVisible();

  // Launch Night Camp mission -> auto switches to night + lights on + mission banner visible
  await page.locator('[data-mission-id="night_camp"]').click();
  await expect(page.locator('#mission-banner')).toBeVisible();
  expect((await snapshot(page)).timeOfDay).toBe('night');
  expect((await snapshot(page)).freeDrive).toBe(true);

  // Full-screen free drive auto-collapses the side drawer; expand drawer to edit/load custom track
  await page.locator('#drawer-toggle-btn').click();
  await page.locator('[data-preset-track="preset-jump"]').click();
  await page.locator('#save-track-btn').click();
  await expect(page.locator('.saved-track-open')).toHaveText('父子飞跃大冒险');
  await page.locator('#run-track-btn').click();
  await expect(page.locator('#drive-zone-label')).toContainText('父子飞跃大冒险');

  const gas = page.getByRole('button', { name: '油门', exact: true });
  await gas.dispatchEvent('pointerdown', { pointerType: 'touch' });
  await expect.poll(async () => (await snapshot(page)).driveState.distance).toBeGreaterThan(1.5);
  await gas.dispatchEvent('pointerup', { pointerType: 'touch' });
  expect(errors).toEqual([]);
});

test('family showroom displays saved fleet in 3D and exports postcard cleanly', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

  await boot(page);
  await page.getByRole('tab', { name: '改一改', exact: true }).click();
  await page.getByRole('button', { name: '猛士特警', exact: true }).click();
  await page.getByRole('button', { name: '存进车库', exact: true }).click();
  await page.getByRole('button', { name: '猛禽皮卡', exact: true }).click();
  await page.getByRole('button', { name: '存进车库', exact: true }).click();

  await page.locator('#collection-button').click();
  await page.locator('#open-showroom-btn').click();
  await expect(page.locator('#showroom-bar')).toBeVisible();
  expect((await snapshot(page)).showroom).toBe(true);
  expect((await snapshot(page)).showroomCount).toBe(2);

  await page.locator('#showroom-photo-btn').click();
  await expect(page.locator('#discovery-text')).toContainText('明信片');
  await page.locator('#exit-showroom-btn').click();
  await expect(page.locator('#showroom-bar')).toBeHidden();
  expect((await snapshot(page)).showroom).toBe(false);
  expect(errors).toEqual([]);
});

test('exploded view disassembles car into layers, inspects parts with demos, and toggles X-Ray mode', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

  await boot(page);
  await page.locator('#explode-toggle-btn').click();
  await expect.poll(async () => (await snapshot(page)).explodeFactor).toBeGreaterThan(0.85);

  await page.locator('[data-part-guide="engine"]').click();
  await expect(page.locator('#part-card')).toBeVisible();
  await expect(page.locator('#part-card-title')).toContainText('发动机');
  await page.locator('#part-demo-btn').click();
  await page.locator('#part-next-btn').click();
  await expect(page.locator('#part-card-title')).toContainText('散热水箱');
  await page.locator('#part-card-close').click();
  await expect(page.locator('#part-card')).toBeHidden();

  await page.locator('#xray-btn').click();
  expect((await snapshot(page)).xrayActive).toBe(true);

  // Starting a stage trip while exploded must immediately clear exploded bar, 3D hotspots, and slider!
  await expect(page.locator('#explode-lab-bar')).toBeVisible();
  await page.getByRole('button', { name: '跑一跑', exact: true }).click();
  await expect.poll(async () => (await snapshot(page)).explodeFactor).toBe(0);
  await expect(page.locator('#explode-lab-bar')).toBeHidden();
  await expect(page.locator('#part-hotspots')).toBeHidden();
  await expect(page.locator('#explode-slider')).toHaveValue('0');
  await page.getByRole('button', { name: '重来', exact: true }).click();
  expect(errors).toEqual([]);
});

test('switching all 4 realistic offroad maps and rain weather auto-engages wipers without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

  await boot(page);
  await page.getByRole('button', { name: '去试车场开车' }).click();
  await expect(page.locator('#drive-hud')).toBeVisible();

  for (const id of ['canyon', 'snow', 'proving4x4', 'forest']) {
    await page.locator(`[data-offroad-map="${id}"]`).click();
    expect((await snapshot(page)).offroadMap).toBe(id);
  }

  await page.locator('#weather-button').click();
  const rainy = await snapshot(page);
  expect(rainy.weather).toBe('rain');
  expect(rainy.vehicle.wipersActive).toBe(true);
  expect(errors).toEqual([]);
});
