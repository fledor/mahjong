import { test, expect, type Page } from '@playwright/test';
import { createGame, parseHand, parseTile } from '@mahjong/rules-engine';
import { DEFAULT_MATCH_CONFIG, jsonReplacer } from '@mahjong/protocol';

/* Every open tooltip lies fully inside the viewport and covers neither the hand, the claim choices,
 * the winning hand nor the desktop side panels. */
async function expectTooltipsOnScreen(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const tooltips = [...document.querySelectorAll('.pattern-tooltip')].filter(el => getComputedStyle(el).visibility !== 'hidden');
    if (tooltips.length === 0) return 'no tooltip';
    // Areas under an overlay, such as the board's hand behind the score card, cannot be covered.
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const x = (Math.max(r.left, 0) + Math.min(r.right, window.innerWidth)) / 2;
      const y = (Math.max(r.top, 0) + Math.min(r.bottom, window.innerHeight)) / 2;
      const hit = r.width > 0 && x > 0 && y > 0 ? document.elementFromPoint(x, y) : null;
      return hit !== null && (hit === el || el.contains(hit));
    };
    const clear = [...document.querySelectorAll('.hand-row, .ml-hand-row, .action-overlay-card, .ml-claim-card, .win-card .win-hand, .corner')]
      .filter(visible).map(el => el.getBoundingClientRect());
    for (const el of tooltips) {
      const r = el.getBoundingClientRect();
      if (r.left < 0 || r.top < 0 || r.right > window.innerWidth || r.bottom > window.innerHeight) return 'outside';
      if (clear.some(c => r.left < c.right && c.left < r.right && r.top < c.bottom && c.top < r.bottom)) return 'covers';
    }
    return 'inside';
  })).toBe('inside');
}

async function startSolo(page: Page, game: ReturnType<typeof createGame>, ruleset: string) {
  const saved = JSON.stringify({ config: { ...DEFAULT_MATCH_CONFIG, ruleset }, game, started: true }, jsonReplacer);
  await page.addInitScript(value => sessionStorage.setItem('mahjong-solo-session', value), saved);
  await page.goto('/');
}

test('scoring reference tooltips stay on screen on a short desktop window', async ({ page, isMobile }) => {
  test.skip(isMobile, 'The reference opens as an inline sheet on mobile.');
  await page.setViewportSize({ width: 1024, height: 560 });
  for (const ruleset of ['classical', 'hongkong']) {
    await startSolo(page, createGame({ ruleset: ruleset as 'classical', seed: 2 }), ruleset);
    await page.getByRole('button', { name: /Expand (fan values|scoring patterns)/ }).click();
    const rows = page.locator('.rules-box .rules-row-button');
    const count = await rows.count();
    for (const index of [0, Math.floor(count / 2), count - 1]) {
      await rows.nth(index).scrollIntoViewIfNeeded();
      await rows.nth(index).hover();
      await expectTooltipsOnScreen(page);
    }
  }
});

test('score card tooltips stay on screen on a phone', async ({ page }) => {
  const t = parseTile;
  const game = createGame({ ruleset: 'classical', seed: 4 });
  game.phase = 'won';
  game.players[1] = { concealed: parseHand('2w 3w 4w 6t 7t 8t 5o 5o 5o 9t'), melds: [{ kind: 'peng', tiles: [t('zhong'), t('zhong'), t('zhong')], exposed: true }], discards: [], flowers: [35, 39] };
  game.win = { seat: 1, type: 'hu', tile: t('9t'), discarder: 0, robbingGang: false, byGang: false, byDoubleGang: false, lastCatch: false, heavenly: false, earthly: false, flowerHand: false, eightImmortals: false };
  await page.setViewportSize({ width: 360, height: 640 });
  await startSolo(page, game, 'classical');
  const entries = page.locator('.win-card--won .win-fan-trigger');
  for (const index of [0, (await entries.count()) - 1]) {
    await entries.nth(index).hover();
    await expectTooltipsOnScreen(page);
  }
});

test('the best-wait hint stays on screen with a full hand', async ({ page, isMobile }) => {
  test.skip(isMobile, 'The best-wait badge is desktop only.');
  const game = createGame({ ruleset: 'hongkong', seed: 1, minFan: 0 });
  game.phase = 'discard';
  game.current = 0;
  game.drewThisTurn = true;
  game.players[0]!.concealed = parseHand('1w 2w 3w 4w 5w 6w 7w 8w 9w 1t 1t 2o 3o 9o');
  game.lastDraw = parseTile('9o');
  await page.setViewportSize({ width: 900, height: 600 });
  await startSolo(page, game, 'hongkong');
  await page.locator('.max-fan-badge').first().hover();
  await expectTooltipsOnScreen(page);
  // Hovering a discard candidate shows the waits it would leave.
  await page.locator(`.hand-row [data-tile-id="${parseTile('9o')}"]`).first().hover();
  await expectTooltipsOnScreen(page);
});

test('hand hints stay off the hand on a phone', async ({ page }) => {
  const game = createGame({ ruleset: 'hongkong', seed: 1, minFan: 0 });
  game.phase = 'discard';
  game.current = 0;
  game.drewThisTurn = false;
  game.players[0]!.concealed = parseHand('1w 2w 3w 4w 5w 6w 7w 8w 9w 1t 1t 2o 3o');
  game.phase = 'draw';
  await page.setViewportSize({ width: 390, height: 844 });
  await startSolo(page, game, 'hongkong');
  const tile = page.locator(':is(.hand-row, .ml-hand-row) .hand-tile-wrap').first();
  await tile.hover();
  const anyTooltip = await page.locator('.pattern-tooltip').count();
  if (anyTooltip > 0) await expectTooltipsOnScreen(page);
});

test('ruleset tooltips stay on screen', async ({ page }) => {
  await page.goto('/');
  for (const name of ['Hong Kong', 'Wenzhou', 'Classical', 'MCR']) {
    await page.getByRole('button', { name, exact: true }).hover();
    await expectTooltipsOnScreen(page);
  }
});
