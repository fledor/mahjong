import { expect, test } from '@playwright/test';
import { applyAction, createGame, parseHand, parseTile, scoreMcrWinner, type GameState } from '@mahjong/rules-engine';
import { DEFAULT_MATCH_CONFIG, jsonReplacer, normalizeMatchConfig } from '@mahjong/protocol';

async function restore(page: import('@playwright/test').Page, game: GameState) {
  const saved = JSON.stringify({ config: normalizeMatchConfig({ ...DEFAULT_MATCH_CONFIG, ruleset: 'mcr' }), game, started: true }, jsonReplacer);
  await page.addInitScript(value => sessionStorage.setItem('mahjong-solo-session', value), saved);
  await page.goto('/');
}

test('MCR picker offers fixed qualification without Hong Kong or Wenzhou settings', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'MCR', exact: true }).click();
  await page.getByRole('button', { name: 'Play solo', exact: true }).click();
  await page.getByRole('button', { name: 'Edit settings' }).click();
  await expect(page.getByText('Fan cap', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Minimum fan', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Simplified', { exact: true })).toHaveCount(0);
});

test('a pending flower can be replaced on every board layout', async ({ page }) => {
  const game = createGame({ ruleset: 'mcr', seed: 2 });
  game.current = 0;
  game.phase = 'flower';
  game.pendingFlower = 34;
  game.wall = [parseTile('2w'), parseTile('4t')];
  game.wallIndex = 0;
  game.replacementDraws = 0;
  await restore(page, game);
  await page.getByRole('button', { name: /replace flower/i }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('mahjong-solo-session')!).game.phase)).toBe('discard');
  await expect(page.getByRole('button', { name: /replace flower/i })).toHaveCount(0);
});

for (const winnerType of ['zimo', 'hu'] as const) {
test(`MCR ${winnerType} results explain payments and preserve mobile tile proportions`, async ({ page, isMobile }) => {
  let game = createGame({ ruleset: 'mcr', seed: 1 });
  game.phase = 'discard';
  game.current = 0;
  game.lastDraw = parseTile('bei');
  game.players[0]!.concealed = parseHand('1w 2w 3w 4w 5w 6w 7w 8w 9w 2t 3t 4t bei bei');
  game.players[0]!.flowers = [34, 35, 36, 37, 38, 39, 40, 41];
  game = applyAction(game, 0, { type: 'zimo' });
  if (winnerType === 'hu') {
    game.winnerType = 'hu';
    game.discarderSeat = 1;
    game.players[0]!.concealed[game.winningTile!]!--;
  }
  const score = scoreMcrWinner(game)!;
  await restore(page, game);
  const card = page.locator('.win-card--won');
  await expect(card).toContainText(`${score.totalPoints} points`);
  await expect(card).toContainText(`${score.qualifyingPoints} qualifying points + 8 flower points`);
  await expect(card).toContainText('You receive');
  await expect(card.locator('.win-fan')).toHaveCount(0);
  await expect(card).toContainText('8-point base payment from each opponent');
  await expect(card).toContainText(`8 base + ${score.totalPoints} hand value`);
  await expect(card).not.toContainText('cap');
  await expect(card).not.toContainText('spicy');
  await expect(card.locator('.win-hand > div')).toHaveCount(22);
  for (const dimensions of await card.locator('.win-hand > div').evaluateAll(tiles => tiles.map(tile => {
    const rect = tile.getBoundingClientRect();
    const parent = tile.parentElement!.getBoundingClientRect();
    return { ratio: rect.width / rect.height, right: parent.right - rect.right };
  }))) {
    expect(dimensions.ratio).toBeCloseTo(40 / 56, 2);
    expect(dimensions.right).toBeGreaterThanOrEqual(-1);
  }
  await page.screenshot({ path: test.info().outputPath('mcr-results.png') });
  const pattern = card.getByRole('button', { name: 'Pure Straight 16 points' });
  if (isMobile) await pattern.click();
  else await pattern.hover();
  await expect(page.getByRole('tooltip')).toContainText('123');
  await expect.poll(() => card.locator('.win-hand > div').evaluateAll(tiles => tiles.filter(tile => (tile as HTMLElement).style.boxShadow.includes('232, 163, 61')).length)).toBe(9);
});

}

test('the scoring reference searches all 81 patterns and shows an example', async ({ page, isMobile }) => {
  const game = createGame({ ruleset: 'mcr', seed: 2 });
  game.current = 0;
  game.phase = 'discard';
  await restore(page, game);
  const panel = page.getByRole('button', { name: 'Expand scoring patterns', exact: true });
  if (await panel.count()) await panel.click();
  else {
    await page.getByRole('button', { name: 'Rules & reference', exact: true }).click();
    await page.getByRole('button', { name: 'SCORING PATTERNS', exact: true }).click();
  }
  await expect(page.locator('.mcr-reference .win-fan-trigger')).toHaveCount(81);
  const list = page.getByRole('list', { name: 'Scoring patterns' });
  const values = await list.locator('.rules-fan').allTextContents();
  expect(values.map(Number)).toEqual(values.map(Number).sort((a, b) => a - b));
  await expect(page.locator('.mcr-reference')).not.toContainText('WMO');
  expect(await list.evaluate(element => {
    element.scrollTop = element.scrollHeight;
    return element.scrollTop > 0 && element.scrollHeight > element.clientHeight;
  })).toBe(true);
  expect(await page.getByRole('searchbox', { name: 'Find a pattern' }).evaluate(element => getComputedStyle(element).fontFamily)).toContain('Silkscreen');
  await page.getByRole('searchbox', { name: 'Find a pattern' }).fill('Nine Gates');
  await expect(page.locator('.mcr-reference .win-fan-trigger')).toHaveCount(1);
  const nineGates = page.getByRole('button', { name: 'Nine Gates 88' });
  if (isMobile) await nineGates.click();
  else await nineGates.hover();
  const detail = page.locator(isMobile ? '.rules-row-detail' : '.pattern-tooltip').filter({ hasText: '1112345678999' });
  await expect(detail).toBeVisible();
  await expect(detail).not.toContainText('Example hand');
  await expect.poll(() => detail.locator('img').evaluateAll(images => images.length === 14 && images.every(img => (img as HTMLImageElement).naturalWidth > 0))).toBe(true);
  await page.getByRole('searchbox', { name: 'Find a pattern' }).fill('Dragon Pung');
  const dragon = page.getByRole('button', { name: 'Dragon Pung 2', exact: true });
  if (isMobile) await dragon.click();
  else await dragon.hover();
  const dragonDetail = page.locator(isMobile ? '.rules-row-detail' : '.pattern-tooltip');
  await expect(dragonDetail).toBeVisible();
  const tileStyles = await dragonDetail.locator('.pattern-tooltip-tiles > div').evaluateAll(tiles => tiles.map(tile => ({
    filter: (tile as HTMLElement).style.filter, shadow: (tile as HTMLElement).style.boxShadow,
  })));
  expect(tileStyles.filter(tile => !tile.filter)).toHaveLength(3);
  expect(tileStyles.filter(tile => tile.filter.includes('grayscale'))).toHaveLength(11);
  expect(tileStyles.some(tile => tile.shadow.includes('232, 163, 61'))).toBe(false);
  if (!isMobile) {
    await dragon.click();
    await page.getByRole('searchbox', { name: 'Find a pattern' }).hover();
    await expect(dragonDetail).toBeVisible();
    await dragon.click();
    await page.getByRole('searchbox', { name: 'Find a pattern' }).hover();
    await expect(dragonDetail).toHaveCount(0);
  }
});
