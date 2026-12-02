import { chromium, test, expect, type Page } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';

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

let server: Server;
let origin: string;
let stallNavigation = false;
const types: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json', woff2: 'font/woff2', m4a: 'audio/mp4' };

test.beforeEach(async () => {
  stallNavigation = false;
  server = createServer(async (req, res) => {
    const path = new URL(req.url!, 'http://localhost').pathname;
    if (stallNavigation && path.startsWith('/mahjong')) return;
    // Production's vanity host redirects these paths away from the game.
    if (path === '/' || path === '/index.html') {
      res.writeHead(302, { Location: 'https://example.invalid/' });
      res.end();
      return;
    }
    const file = path === '/mahjong' || path.startsWith('/mahjong/') ? '/index.html' : path;
    try {
      const body = await readFile(resolve('dist', '.' + file));
      res.writeHead(200, { 'Content-Type': types[file.split('.').pop()!] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

test.afterEach(async () => {
  server?.closeAllConnections();
  if (server) await new Promise<void>(done => server.close(() => done()));
});

// The service worker's caching does not depend on the ruleset, so one ruleset covers it.
for (const { ruleset, stalled } of [
  { ruleset: 'Hong Kong', stalled: false },
  { ruleset: 'Hong Kong', stalled: true },
]) {
  test(`${ruleset} cold launch with ${stalled ? 'a stalled network' : 'no server'}`, async ({ browserName }) => {
    test.skip(browserName !== 'chromium', 'Offline service-worker automation runs in Chromium.');
    test.setTimeout(60_000);
    const profile = await mkdtemp(join(tmpdir(), 'mahjong-offline-'));
    const options = { viewport: test.info().project.use.viewport, hasTouch: test.info().project.use.hasTouch, isMobile: test.info().project.use.isMobile, args: ['--mute-audio'] };
    let context = await chromium.launchPersistentContext(profile, options);
    try {
      const page = context.pages()[0]!;
      await page.goto(origin + '/mahjong');
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
        if (!navigator.serviceWorker.controller) await new Promise<void>(resolve => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }));
      });
      const manifest = await page.evaluate(async () => (await fetch(document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!.href)).json());
      expect(manifest.display).toBe('fullscreen');
      await context.close();
      if (stalled) {
        stallNavigation = true;
      } else {
        server.closeAllConnections();
        await new Promise<void>(done => server.close(() => done()));
      }
      context = await chromium.launchPersistentContext(profile, options);
      const launched = context.pages()[0]!;
      await launched.goto(origin + manifest.start_url, { timeout: 10_000 });
      await launched.getByRole('button', { name: new RegExp(ruleset) }).click();
      await launched.getByRole('button', { name: 'Play solo', exact: true }).click();
      await launched.getByRole('button', { name: 'Start game', exact: true }).click();
      const hand = launched.locator(':is(.hand-row, .ml-hand-row)');
      await expect(hand).toBeVisible();
      await waitForOwnDiscard(launched);
      const tile = hand.locator('.hand-tile-wrap').first();
      if (test.info().project.use.hasTouch) await tile.tap();
      else await tile.click();
      await expect.poll(() => launched.evaluate(() => JSON.parse(sessionStorage.getItem('mahjong-solo-session')!).game.players[0].discards.length)).toBeGreaterThan(0);
      await expect.poll(() => hand.locator('img').evaluateAll(images => images.every(img => (img as HTMLImageElement).naturalWidth > 0))).toBe(true);
      const resources = await launched.evaluate(async () => Promise.all(['/sounds/click.m4a', '/sounds/discard.m4a', '/fonts/notoserifsc.woff2'].map(async url => (await fetch(url)).status)));
      expect(resources).toEqual([200, 200, 200]);
    } finally {
      await context.close();
      await rm(profile, { recursive: true, force: true });
    }
  });
}
