import { test, expect } from '@playwright/test';
import { createGame } from '@mahjong/rules-engine';
import { DEFAULT_MATCH_CONFIG, jsonReplacer } from '@mahjong/protocol';

for (const ruleset of ['hongkong', 'wenzhou'] as const) {
  test(`${ruleset} keeps three portrait hand rows with browser chrome`, async ({ page }, testInfo) => {
    const game = createGame({ seed: 1, ruleset });
    const saved = JSON.stringify({ config: { ...DEFAULT_MATCH_CONFIG, ruleset }, game, started: true }, jsonReplacer);
    await page.addInitScript(value => sessionStorage.setItem('mahjong-solo-session', value), saved);
    await page.addInitScript(() => {
      const events: unknown[] = [];
      Object.assign(window, { layoutDiagnostics: events });
      const record = (event: string) => {
        const hand = document.querySelector('.hand-row');
        events.push({ event, time: performance.now(), visibility: document.visibilityState,
          width: innerWidth, height: innerHeight, visualHeight: visualViewport?.height, zoom: visualViewport?.scale,
          handBottom: hand?.getBoundingClientRect().bottom,
          scale: document.documentElement.style.getPropertyValue('--board-scale') });
        if (events.length > 100) events.shift();
      };
      window.addEventListener('resize', () => {
        record('resize');
        requestAnimationFrame(() => record('resize-frame'));
      });
      visualViewport?.addEventListener('resize', () => record('visual-resize'));
      document.addEventListener('visibilitychange', () => record('visibility'));
      document.addEventListener('DOMContentLoaded', () => {
        new MutationObserver(() => record('layout-style')).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
      });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const hand = page.locator('.hand-row');
    await expect(hand).toBeVisible();
    for (const height of [844, 664, 600, 844]) {
      await page.setViewportSize({ width: 390, height });
      await expect(async () => {
        const metrics = await page.evaluate(() => {
        const hand = document.querySelector('.hand-row')!;
        const rect = hand.getBoundingClientRect();
        const header = document.querySelector('.portrait-header-wrap')!.getBoundingClientRect();
        const board = document.querySelector('.board')!.getBoundingClientRect();
        return {
          rows: new Set([...hand.querySelectorAll('.hand-tile-wrap')].map(tile => Math.round(tile.getBoundingClientRect().top))).size,
          bottom: rect.bottom, left: rect.left, width: rect.width, viewportHeight: innerHeight,
          separated: board.top >= header.bottom && board.bottom < rect.top,
        };
        });
        expect(metrics.rows).toBe(3);
        expect(metrics.separated).toBe(true);
        expect(metrics.bottom).toBeLessThanOrEqual(metrics.viewportHeight - 10);
        expect(metrics.left).toBeGreaterThanOrEqual(9);
        expect(metrics.width).toBeGreaterThan(350);
      }).toPass({ timeout: 5000 }).catch(async error => {
        const diagnostics = await page.evaluate(() => (window as Window & { layoutDiagnostics?: unknown[] }).layoutDiagnostics);
        console.log('Layout diagnostics:', JSON.stringify(diagnostics));
        await testInfo.attach('layout-diagnostics', {
          body: JSON.stringify(diagnostics, null, 2),
          contentType: 'application/json',
        });
        throw error;
      });
      if (height === 600) await page.screenshot({ path: test.info().outputPath("short-portrait.png") });
    }
    await page.screenshot({ path: test.info().outputPath('portrait-hand.png') });
  });
}

for (const ruleset of ['hongkong', 'wenzhou'] as const) {
  for (const height of [844, 664, 600]) {
    test(`${ruleset} fits a fixed portrait viewport at ${height}px`, async ({ page }) => {
      const game = createGame({ seed: 1, ruleset });
      const saved = JSON.stringify({ config: { ...DEFAULT_MATCH_CONFIG, ruleset }, game, started: true }, jsonReplacer);
      await page.addInitScript(value => sessionStorage.setItem('mahjong-solo-session', value), saved);
      await page.setViewportSize({ width: 390, height });
      await page.goto('/');
      await expect(page.locator('.hand-row')).toBeVisible();
      await expect(async () => {
        const metrics = await page.evaluate(() => {
          const hand = document.querySelector('.hand-row')!;
          const rect = hand.getBoundingClientRect();
          const header = document.querySelector('.portrait-header-wrap')!.getBoundingClientRect();
          const board = document.querySelector('.board')!.getBoundingClientRect();
          return {
            rows: new Set([...hand.querySelectorAll('.hand-tile-wrap')].map(tile => Math.round(tile.getBoundingClientRect().top))).size,
            bottom: rect.bottom, left: rect.left, width: rect.width,
            separated: board.top >= header.bottom && board.bottom < rect.top,
          };
        });
        expect(metrics.rows).toBe(3);
        expect(metrics.separated).toBe(true);
        expect(metrics.bottom).toBeLessThanOrEqual(height - 10);
        expect(metrics.left).toBeGreaterThanOrEqual(9);
        expect(metrics.width).toBeGreaterThan(350);
      }).toPass({ timeout: 5000 });
    });
  }
}
