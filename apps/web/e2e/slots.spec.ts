import { test, expect } from '@playwright/test';

test('eight title clicks open slots; Stop scores one hand and another spin resets the reels', async ({ page, isMobile }) => {
  await page.goto('/');
  const title = page.getByRole('button', { name: 'MAHJONG', exact: true });
  await title.click({ clickCount: 7 });
  await expect(page.getByRole('heading', { name: 'MAHJONG SLOTS' })).toHaveCount(0);
  await title.click();
  await expect(page.getByRole('heading', { name: 'MAHJONG SLOTS' })).toBeVisible();
  await expect(page.locator('.slots-reel-track')).toHaveCount(14);
  await page.getByRole('button', { name: 'Stop tiles' }).click();
  await expect(page.getByRole('button', { name: 'Spin again' })).toBeVisible();
  await expect(page.locator('.slots-reel--stopped')).toHaveCount(14);
  await expect(page.locator('.slots-score .rules-row')).not.toHaveCount(0);
  await expect(page.locator('.slots-meters > div').nth(2)).toContainText('1');
  const payout = Number((await page.getByRole('status').textContent())?.match(/^\+(\d+)/)?.[1] ?? 0);
  await expect(page.locator('.slots-meters strong').first()).toHaveText(String(payout));
  await expect(page.locator('.slots-meters strong').nth(1)).toHaveText(String(payout));
  if (isMobile) {
    const viewport = page.viewportSize()!;
    await expect.poll(() => page.locator('.slots-footer').evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(viewport.height);
    await expect.poll(() => page.locator('.slots-reel').last().evaluate(el => el.getBoundingClientRect().right)).toBeLessThanOrEqual(viewport.width);
    await expect(page.getByRole('button', { name: 'Spin again' })).toBeInViewport();
    await page.screenshot({ path: test.info().outputPath('mahjong-slots.png') });
    await page.getByRole('button', { name: 'Spin again' }).click();
    await expect(page.locator('.slots-reel-track')).toHaveCount(14);
    await page.getByRole('button', { name: 'Back to Mahjong' }).click();
    await expect(title).toBeVisible();
    return;
  }
  for (const height of [720, 600, 500]) {
    await page.setViewportSize({ width: 1280, height });
    await expect.poll(() => page.locator('.slots-footer').evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(height);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(height);
    await expect(page.getByRole('button', { name: 'Spin again' })).toBeInViewport();
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.screenshot({ path: test.info().outputPath('mahjong-slots.png') });
  await page.getByRole('button', { name: 'Spin again' }).click();
  await expect(page.locator('.slots-reel-track')).toHaveCount(14);
  await page.keyboard.press('Escape');
  await expect(title).toBeVisible();
  await page.reload();
  await title.click({ clickCount: 8 });
  await expect(page.locator('.slots-meters strong').nth(1)).toHaveText(String(payout));
  await expect(page.locator('.slots-meters strong').first()).toHaveText('0');
});
