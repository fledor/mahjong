import { test, expect } from '@playwright/test';
import { createGame } from '@mahjong/rules-engine';
import { DEFAULT_MATCH_CONFIG, jsonReplacer } from '@mahjong/protocol';

for (const ruleset of ['hongkong', 'wenzhou'] as const) {
  test(`${ruleset} keeps three portrait hand rows with browser chrome`, async ({ page }) => {
    const game = createGame({ seed: 1, ruleset });
    const saved = JSON.stringify({ config: { ...DEFAULT_MATCH_CONFIG, ruleset }, game, started: true }, jsonReplacer);
    await page.addInitScript(value => sessionStorage.setItem('mahjong-solo-session', value), saved);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const hand = page.locator('.hand-row');
    await expect(hand).toBeVisible();
    for (const height of [844, 664, 600, 844]) {
      await page.setViewportSize({ width: 390, height });
      await expect.poll(async () => hand.locator('.hand-tile-wrap').evaluateAll(tiles => new Set(tiles.map(tile => Math.round(tile.getBoundingClientRect().top))).size)).toBe(3);
      await expect.poll(async () => {
        const rect = await hand.boundingBox();
        return rect ? rect.y + rect.height : Infinity;
      }).toBeLessThanOrEqual(height - 10);
      const rect = (await hand.boundingBox())!;
      expect(rect.x).toBeGreaterThanOrEqual(9);
      expect(rect.width).toBeGreaterThan(350);
      const header = (await page.locator('.portrait-header-wrap').boundingBox())!;
      const board = (await page.locator('.board').boundingBox())!;
      expect(board.y).toBeGreaterThanOrEqual(header.y + header.height);
      expect(board.y + board.height).toBeLessThan(rect.y);
      if (height === 600) await page.screenshot({ path: test.info().outputPath("short-portrait.png") });
    }
    await page.screenshot({ path: test.info().outputPath('portrait-hand.png') });
  });
}
