import { test, expect } from '@playwright/test';
import { createGame, parseHand, parseTile } from '@mahjong/rules-engine';
import { DEFAULT_MATCH_CONFIG, jsonReplacer } from '@mahjong/protocol';

for (const claim of ['peng', 'hu'] as const) {
  test(`${claim} preview highlights exactly one discarded tile`, async ({ page }) => {
    const game = createGame({ seed: 1 });
    game.phase = 'claim';
    game.current = 3;
    game.lastDiscard = { seat: 3, tile: parseTile('zhong') };
    game.openClaims = [{ seat: 0, type: claim }];
    game.players[0]!.concealed = parseHand('1w 2w 3w 4w 5w 6w 7w 8w 9w dong dong zhong zhong');
    const saved = JSON.stringify({ config: DEFAULT_MATCH_CONFIG, game, started: true }, jsonReplacer);
    await page.addInitScript(value => sessionStorage.setItem('mahjong-solo-session', value), saved);
    await page.goto('/');
    const option = page.locator('.claim-option, .ml-claim-option').first();
    await expect(option).toBeVisible();
    const highlighted = option.locator('[aria-label="中"]').filter({ has: page.locator('img') });
    await expect.poll(() => highlighted.evaluateAll(tiles => tiles.filter(tile => (tile as HTMLElement).style.boxShadow.includes('232, 163, 61')).length)).toBe(1);
  });
}

test('winning tiles retain their proportions and stay inside the result card', async ({ page }) => {
  const game = createGame({ seed: 1 });
  game.phase = 'won';
  game.winner = 0;
  game.winnerType = 'zimo';
  game.winningTile = parseTile('dong');
  game.players[0]!.concealed = parseHand('1w 2w 3w 4w 5w 6w 7w 8w 9w 1t 2t 3t dong dong');
  game.players[0]!.flowers = [34, 35, 36, 37, 38, 39, 40, 41];
  const saved = JSON.stringify({ config: DEFAULT_MATCH_CONFIG, game, started: true }, jsonReplacer);
  await page.addInitScript(value => sessionStorage.setItem('mahjong-solo-session', value), saved);
  await page.goto('/');
  const tiles = page.locator('.win-card--won .win-hand > div');
  await expect(tiles).toHaveCount(22);
  const dimensions = await tiles.evaluateAll(elements => elements.map(el => {
    const rect = el.getBoundingClientRect();
    const parent = el.parentElement!.getBoundingClientRect();
    return { ratio: rect.width / rect.height, left: rect.left - parent.left, right: parent.right - rect.right };
  }));
  for (const tile of dimensions) {
    expect(tile.ratio).toBeCloseTo(40 / 56, 2);
    expect(tile.left).toBeGreaterThanOrEqual(-1);
    expect(tile.right).toBeGreaterThanOrEqual(-1);
  }
  await expect.poll(() => tiles.locator('img').evaluateAll(images => images.every(img => (img as HTMLImageElement).naturalWidth > 0))).toBe(true);
});
