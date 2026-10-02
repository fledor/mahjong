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
  game.win = { seat: 0, type: 'zimo', tile: parseTile('dong'), discarder: null, robbingGang: false, byGang: false, byDoubleGang: false, lastCatch: false, heavenly: false, earthly: false, flowerHand: false, eightImmortals: false };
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

for (const { fanCap, halfSpicy, limit, points, capped } of [
  { fanCap: 5, halfSpicy: false, limit: false, points: 32, capped: true },
  { fanCap: 10, halfSpicy: false, limit: false, points: 256, capped: false },
  { fanCap: 10, halfSpicy: true, limit: false, points: 64, capped: false },
  { fanCap: 8, halfSpicy: false, limit: true, points: 256, capped: true },
  { fanCap: 13, halfSpicy: true, limit: true, points: 8192, capped: true },
]) {
  test(`score explains ${fanCap}-fan cap, half spicy ${halfSpicy}, limit ${limit}`, async ({ page }) => {
    const game = createGame({ seed: 1, fanCap, halfSpicy });
    game.phase = 'won';
    game.win = { seat: 0, type: 'zimo', tile: null, discarder: null, robbingGang: false, byGang: false, byDoubleGang: false, lastCatch: false, heavenly: false, earthly: false, flowerHand: false, eightImmortals: false };
    game.players[0]!.concealed = parseHand(limit
      ? '1w 9w 1t 9t 1o 9o dong dong nan xi bei zhong fa bai'
      : '1w 2w 3w 4w 5w 6w 7w 8w 9w 2w 3w 4w dong dong');
    game.players[0]!.flowers = limit ? [] : [34, 38];
    const saved = JSON.stringify({ config: { ...DEFAULT_MATCH_CONFIG, fanCap, halfSpicy }, game, started: true }, jsonReplacer);
    await page.addInitScript(value => sessionStorage.setItem('mahjong-solo-session', value), saved);
    await page.goto('/');
    const base = page.locator('.win-base li').first();
    await expect(base).toContainText(`= ${points} points`);
    if (capped) await expect(base).toContainText('(capped)');
    else await expect(base).not.toContainText('(capped)');
    if (capped) await expect(page.locator('.win-base li').last()).toHaveText(`${fanCap}-fan cap${2 ** fanCap} points`);
    else await expect(page.locator('.win-base')).not.toContainText("cap");
    await expect(page.locator('.win-payment-total')).toContainText('You receive');
    await expect(page.locator('.win-payment-total')).not.toContainText('You receives');
  });
}

test('mobile center turn announcement keeps the wind glyph fixed', async ({ page }) => {
  if (!test.info().project.use.hasTouch) await page.setViewportSize({ width: 390, height: 844 });
  const game = createGame({ seed: 1 });
  game.phase = 'claim';
  game.lastDiscard = { seat: 3, tile: parseTile('zhong') };
  game.provisionalClaim = { seat: 0, type: 'peng' };
  game.openClaims = [];
  const saved = JSON.stringify({ config: DEFAULT_MATCH_CONFIG, game, started: true }, jsonReplacer);
  await page.addInitScript(value => sessionStorage.setItem('mahjong-solo-session', value), saved);
  // Freeze automatic game advancement while measuring the announcement.
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
  await page.goto('/');
  const status = page.locator('.prompt-text, .ml-felt-status').first();
  await expect(status).toHaveText("BOT 4'STURN");
  await expect(status.locator('br')).toHaveCount(1);
  const glyph = page.locator('.prompt-glyph, .ml-felt-wind-glyph').first();
  await page.evaluate(() => document.fonts.ready);
  const before = (await glyph.boundingBox())!;
  for (const label of ['DISCARD?', "A LONG PLAYER NAME'S<br>TURN", 'CLAIM?']) {
    await status.evaluate((element, text) => { element.innerHTML = text; }, label);
    const after = (await glyph.boundingBox())!;
    expect(after.x).toBeCloseTo(before.x, 2);
    expect(after.y).toBeCloseTo(before.y, 2);
  }
});

for (const ruleset of ['hongkong', 'mcr'] as const) {
  test(`${ruleset} concealed gangs show their face-up tiles`, async ({ page }) => {
    const game = createGame({ seed: 1, ruleset });
    const fa = parseTile('fa');
    const bai = parseTile('bai');
    for (const [seat, tile] of [[0, fa], [1, bai]] as const) {
      game.players[seat]!.concealed[tile] = 0;
      game.players[seat]!.melds = [{ kind: 'gang', tiles: [tile, tile, tile, tile], exposed: false }];
    }
    const saved = JSON.stringify({ config: { ...DEFAULT_MATCH_CONFIG, ruleset }, game, started: true }, jsonReplacer);
    await page.addInitScript(value => sessionStorage.setItem('mahjong-solo-session', value), saved);
    await page.goto('/');
    const faceUp = (label: string) => page.locator('.meld').filter({ has: page.locator(`[aria-label="${label}"]`) });
    await expect(faceUp('發')).toHaveCount(1);
    await expect(faceUp('發').locator('[aria-label="發"]')).toHaveCount(2);
    await expect(faceUp('白')).toHaveCount(ruleset === 'mcr' ? 0 : 1);
  });
}
