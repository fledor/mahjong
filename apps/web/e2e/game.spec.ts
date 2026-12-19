import { test, expect, type Page, type Locator } from '@playwright/test';

async function tapTile(tile: Locator) {
  if (test.info().project.use.hasTouch) await tile.tap();
  else await tile.click();
}

/* Solo matches start with a random dealer, so bots may play first. Waits until the player is the
 * one to discard, passing on claims and replacing any flower MCR offers on the way. */
async function waitForOwnDiscard(page: Page) {
  await expect(async () => {
    const pass = page.getByRole('button', { name: /^pass$/i });
    if (await pass.count()) await pass.first().click();
    const replace = page.getByRole('button', { name: /^replace$/i });
    if (await replace.count()) await replace.first().click();
    const game = await page.evaluate(() => JSON.parse(sessionStorage.getItem('mahjong-solo-session')!).game);
    expect(game.phase === 'discard' && game.current === 0).toBe(true);
  }).toPass({ timeout: 30_000 });
}

async function solo(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Play solo', exact: true }).click();
  await page.getByRole('button', { name: 'Start game', exact: true }).click();
  await expect(page.locator(':is(.hand-row, .ml-hand-row)')).toBeVisible();
}

for (const ruleset of ['Hong Kong', 'Wenzhou', 'Classical', 'MCR']) {
  test(`${ruleset} solo starts, discards, and restores on reload`, async ({ page, browserName }) => {
    if (browserName === 'webkit') test.setTimeout(60_000);
    await page.goto('/');
    await page.getByRole('button', { name: new RegExp(ruleset) }).click();
    await page.getByRole('button', { name: 'Play solo', exact: true }).click();
    await page.getByRole('button', { name: 'Start game', exact: true }).click();
    await expect(page.locator(':is(.hand-row, .ml-hand-row)')).toBeVisible();
    await waitForOwnDiscard(page);
    const readGame = () => page.evaluate(() => JSON.stringify(JSON.parse(sessionStorage.getItem('mahjong-solo-session')!).game));
    const before = await readGame();
    const hand = page.locator(':is(.hand-row, .ml-hand-row) .hand-tile-wrap').first();
    await tapTile(hand);
    // A claimed discard leaves the discarder's pile, so check that the game moved on instead of counting discards.
    await expect.poll(readGame).not.toBe(before);
    await page.reload();
    await expect(page.locator(':is(.hand-row, .ml-hand-row)')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play solo', exact: true })).toHaveCount(0);
  });
}

for (const ruleset of ['Hong Kong', 'MCR']) {
test(`${ruleset} players join and restore the same seat after reload`, async ({ page, context }) => {
  // A real close, backoff and reconnect can exceed the default timeout under CI load.
  test.setTimeout(60_000);
  await page.goto('/');
  await page.getByRole('button', { name: ruleset, exact: true }).click();
  await page.getByRole('button', { name: 'Play online', exact: true }).click();
  await page.locator('.setup-name-section input').fill('Host');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Start game', exact: true })).toBeVisible();
  const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem('mahjong-mp-session')!));
  const guest = await context.newPage();
  await guest.addInitScript(() => {
    const NativeWebSocket = window.WebSocket;
    window.WebSocket = class extends NativeWebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        (window as unknown as { testSocket: WebSocket }).testSocket = this;
      }
    };
  });
  await guest.goto('/');
  await guest.getByRole('button', { name: 'Play online', exact: true }).click();
  await guest.locator('.setup-name-section input').fill('Guest');
  await guest.getByLabel('Room code', { exact: true }).fill(session.code);
  await guest.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(guest.getByText('Waiting for the host to start the game…')).toBeVisible();
  await expect(page.getByText('Guest', { exact: true })).toBeVisible();
  const before = await guest.evaluate(() => sessionStorage.getItem('mahjong-mp-session'));
  await page.getByRole('button', { name: 'Start game', exact: true }).click();
  await expect(guest.locator(':is(.hand-row, .ml-hand-row)')).toBeVisible();
  await guest.evaluate(() => (window as unknown as { testSocket: WebSocket }).testSocket.close());
  // Backoff of up to 1s plus a full reconnect handshake.
  await expect.poll(() => guest.evaluate(() => (window as unknown as { testSocket: WebSocket }).testSocket.readyState), { timeout: 20_000 }).toBe(1);
  await expect(guest.locator('.connection-notice')).toHaveCount(0);
  expect(await guest.evaluate(() => sessionStorage.getItem('mahjong-mp-session'))).toBe(before);
  await guest.reload();
  await expect(guest.locator(':is(.hand-row, .ml-hand-row)')).toBeVisible();
  expect(await guest.evaluate(() => sessionStorage.getItem('mahjong-mp-session'))).toBe(before);
  await expect(guest.locator('.connection-notice')).toHaveCount(0);
});
}

test('installed app reloads and plays solo offline', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Offline service-worker automation runs in Chromium.');
  await solo(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise<void>(resolve => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }));
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(':is(.hand-row, .ml-hand-row)')).toBeVisible();
  await waitForOwnDiscard(page);
  await tapTile(page.locator(':is(.hand-row, .ml-hand-row) .hand-tile-wrap').first());
  await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('mahjong-solo-session')!).game.players[0].discards.length)).toBeGreaterThan(0);
  await expect.poll(() => page.locator(':is(.hand-row, .ml-hand-row) img').evaluateAll(images => images.every(img => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0))).toBe(true);
});
