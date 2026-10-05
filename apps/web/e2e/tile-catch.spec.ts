import { test, expect } from '@playwright/test';

test('a clicked background tile stays lit until it despawns', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Ambient tiles are desktop-only');
  await page.goto('/');
  await expect(page.locator('.catch-strip')).toHaveCount(0);
  const selected = page.locator('.ambient-tile--selected');
  // Flowers go straight to the box and are not selected, so keep clicking until a tile is selected.
  await expect(async () => {
    await page.locator('.ambient-tile--catchable').first().click({ timeout: 2000 });
    await expect(selected).toHaveCount(1, { timeout: 500 });
  }).toPass({ timeout: 60000 });
  await expect(selected).toHaveCount(0, { timeout: 15000 });
});
