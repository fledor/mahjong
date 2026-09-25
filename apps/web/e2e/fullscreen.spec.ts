import { test, expect } from '@playwright/test';

for (const installed of [true, false]) {
  test(`${installed ? 'installed app' : 'browser tab'} fullscreen activation`, async ({ page }) => {
    await page.addInitScript(isInstalled => {
      const matchMedia = window.matchMedia.bind(window);
      window.matchMedia = query => {
        const result = matchMedia(query);
        if (query === '(display-mode: fullscreen), (display-mode: standalone)') {
          Object.defineProperty(result, 'matches', { value: isInstalled });
        }
        return result;
      };
      let element: Element | null = null;
      const calls: FullscreenOptions[] = [];
      Object.defineProperty(window, 'fullscreenCalls', { value: calls });
      Object.defineProperty(document, 'fullscreenEnabled', { value: true });
      Object.defineProperty(document, 'fullscreenElement', { get: () => element });
      Element.prototype.requestFullscreen = async options => {
        calls.push(options!);
        element = document.documentElement;
        document.dispatchEvent(new Event('fullscreenchange'));
      };
      document.exitFullscreen = async () => {
        element = null;
        document.dispatchEvent(new Event('fullscreenchange'));
      };
    }, installed);
    if (!test.info().project.use.hasTouch) await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const calls = () => page.evaluate(() => (window as unknown as { fullscreenCalls: FullscreenOptions[] }).fullscreenCalls);
    expect(await calls()).toHaveLength(0);
    await page.getByRole('button', { name: 'Enter fullscreen', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Play solo', exact: true }).click();
    expect(await calls()).toEqual(installed ? [{ navigationUI: 'hide' }] : []);
    if (!installed) await page.getByRole('button', { name: 'Enter fullscreen', exact: true }).click();
    await page.getByRole('button', { name: 'Exit fullscreen', exact: true }).click();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    expect(await calls()).toHaveLength(1);
    await expect(page.getByRole('button', { name: 'Enter fullscreen', exact: true })).toBeVisible();
  });
}
