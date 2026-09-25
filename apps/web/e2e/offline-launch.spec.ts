import { test, expect } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

let server: Server;
let origin: string;
const types: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json', woff2: 'font/woff2', m4a: 'audio/mp4' };

test.beforeAll(async () => {
  server = createServer(async (req, res) => {
    const path = new URL(req.url!, 'http://localhost').pathname;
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

test.afterAll(async () => {
  server?.closeAllConnections();
  if (server) await new Promise<void>(done => server.close(() => done()));
});

for (const ruleset of ['Hong Kong', 'Wenzhou']) {
  test(`${ruleset} launches from its installed URL and starts a new game offline`, async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'Offline service-worker automation runs in Chromium.');
    await page.goto(origin + '/mahjong');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) await new Promise<void>(resolve => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }));
    });
    const manifest = await page.evaluate(async () => (await fetch(document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!.href)).json());
    expect(manifest.display).toBe('fullscreen');
    const launched = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('ServiceWorker.enable');
    await cdp.send('ServiceWorker.stopAllWorkers');
    await cdp.detach();
    await page.close();
    server.closeAllConnections();
    await new Promise<void>(done => server.close(() => done()));
    await launched.goto(origin + manifest.start_url);
    await launched.getByRole('button', { name: new RegExp(ruleset) }).click();
    await launched.getByRole('button', { name: 'Play solo', exact: true }).click();
    await launched.getByRole('button', { name: 'Start game', exact: true }).click();
    const hand = launched.locator(':is(.hand-row, .ml-hand-row)');
    await expect(hand).toBeVisible();
    await hand.locator('.hand-tile-wrap').first().click();
    await expect.poll(() => launched.evaluate(() => JSON.parse(sessionStorage.getItem('mahjong-solo-session')!).game.discards)).toBeGreaterThan(0);
    await expect.poll(() => hand.locator('img').evaluateAll(images => images.every(img => (img as HTMLImageElement).naturalWidth > 0))).toBe(true);
    const resources = await launched.evaluate(async () => Promise.all(['/sounds/click.m4a', '/sounds/discard.m4a', '/fonts/notoserifsc.woff2'].map(async url => (await fetch(url)).status)));
    expect(resources).toEqual([200, 200, 200]);
  });
}
