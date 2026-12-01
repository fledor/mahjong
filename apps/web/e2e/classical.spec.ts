import { test, expect } from '@playwright/test';
import { createGame, parseHand, parseTile, type GameState } from '@mahjong/rules-engine';
import { DEFAULT_MATCH_CONFIG, jsonReplacer } from '@mahjong/protocol';

const t = parseTile;

/* South wins on East's discard: 40 points × 2² = 160. East holds a green dragon peng, West an exposed
 * east-wind peng and a white dragon pair; North holds nothing that scores. */
function wonHand(): GameState {
  const game = createGame({ ruleset: 'classical', seed: 4 });
  game.phase = 'won';
  game.players[1] = { concealed: parseHand('2w 3w 4w 6t 7t 8t 5o 5o 5o 9t'), melds: [{ kind: 'peng', tiles: [t('zhong'), t('zhong'), t('zhong')], exposed: true, claimedFrom: 0, claimedTile: t('zhong') }], discards: [], flowers: [35, 39] };
  game.players[0] = { concealed: parseHand('fa fa fa 1w 1w 3o 4o 7w 8w 9w nan nan 2t'), melds: [], discards: [], flowers: [36] };
  game.players[2] = { concealed: parseHand('3t 4t 6o 6o 7o 8o 1o 1o 1o 4w'), melds: [{ kind: 'peng', tiles: [t('dong'), t('dong'), t('dong')], exposed: true, claimedFrom: 1, claimedTile: t('dong') }], discards: [], flowers: [] };
  game.players[3] = { concealed: parseHand('2t 3t 5t 5t 6w 7w 8o 9o xi xi bai bai 9w'), melds: [], discards: [], flowers: [34, 40] };
  game.win = { seat: 1, type: 'hu', tile: t('9t'), discarder: 0, robbingGang: false, byGang: false, byDoubleGang: false, lastCatch: false, heavenly: false, earthly: false, flowerHand: false, eightImmortals: false };
  return game;
}

test('the classical score card shows every hand and a zero-sum result', async ({ page }) => {
  const saved = JSON.stringify({ config: { ...DEFAULT_MATCH_CONFIG, ruleset: 'classical' }, game: wonHand(), started: true }, jsonReplacer);
  await page.addInitScript(value => sessionStorage.setItem('mahjong-solo-session', value), saved);
  await page.goto('/');
  const card = page.locator('.win-card--won');
  await expect(card.locator('.win-fan')).toHaveText('160 points');
  await expect(card.locator('.win-base')).toContainText('= 160');
  const results = card.locator('.classical-table .classical-row-net');
  await expect(results).toHaveCount(4);
  const nets = (await results.allTextContents()).map(text => Number(text.replace('−', '-')));
  expect(nets.reduce((a, b) => a + b, 0)).toBe(0);
  expect(nets[0]).toBe(640);

  const losing = card.locator('.classical-row--button').first();
  await losing.click();
  await expect(card.locator('.classical-losing-hand')).toContainText('Prevalent Wind');
  await card.locator('.classical-losing-hand .win-fan-trigger', { hasText: 'Prevalent Wind' }).hover();
  await expect(page.locator('.pattern-tooltip--winning')).toContainText('prevalent wind');
  await card.getByRole('button', { name: /Show payments/ }).click();
  await expect(card.locator('.win-payment-line', { hasText: '→' })).not.toHaveCount(0);
});

test('a classical entry highlights the tiles behind it', async ({ page }) => {
  const saved = JSON.stringify({ config: { ...DEFAULT_MATCH_CONFIG, ruleset: 'classical' }, game: wonHand(), started: true }, jsonReplacer);
  await page.addInitScript(value => sessionStorage.setItem('mahjong-solo-session', value), saved);
  await page.goto('/');
  const card = page.locator('.win-card--won');
  await card.getByRole('button', { name: /Red Dragon/ }).hover();
  const dimmed = card.locator('.win-hand > div[style*="grayscale"]');
  await expect(dimmed).toHaveCount(16 - 3);
});
