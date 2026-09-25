import { test, expect } from '@playwright/test';

test('install metadata refreshes online and remains available offline', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Service-worker offline checks run in Chromium.');
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise<void>(resolve => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }));
  });
  const manifestUrl = await page.locator('link[rel="manifest"]').getAttribute('href');
  const result = await page.evaluate(async url => {
    const request = new Request(url!);
    const key = (await caches.keys()).find(name => name.startsWith('mahjong-'))!;
    const cache = await caches.open(key);
    await cache.put(request, new Response(JSON.stringify({ icons: [{ src: '/obsolete.png' }] }), { headers: { 'Content-Type': 'application/manifest+json' } }));
    return (await fetch(request)).json();
  }, manifestUrl);
  expect(result.icons.every((icon: { src: string }) => icon.src !== '/obsolete.png')).toBe(true);
  await expect.poll(() => page.evaluate(async url => {
    const response = await caches.match(url!);
    return (await response!.json()).icons[0].src;
  }, manifestUrl)).toBe(result.icons[0].src);
  await context.setOffline(true);
  const offline = await page.evaluate(async url => (await fetch(url!)).json(), manifestUrl);
  expect(offline).toEqual(result);
  const iconStatuses = await page.evaluate(async icons => Promise.all(icons.map(async (icon: { src: string }) => (await fetch(icon.src)).status)), result.icons);
  expect(iconStatuses.every(status => status === 200)).toBe(true);
});
