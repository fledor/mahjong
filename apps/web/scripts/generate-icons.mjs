import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const publicDir = new URL('../public/', import.meta.url);
const svg = await readFile(new URL('favicon.svg', publicDir), 'utf8');
const font = await readFile(new URL('fonts/notoserifsc.woff2', publicDir));
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  await page.setContent(`<style>
    @font-face { font-family: 'Noto Serif SC'; src: url(data:font/woff2;base64,${font.toString('base64')}) format('woff2'); font-weight: 100 900; }
    html, body { margin: 0; width: 100%; height: 100%; }
    svg { display: block; width: 100%; height: 100%; }
  </style>${svg}`);
  await page.evaluate(() => document.fonts.ready);
  for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
    await page.setViewportSize({ width: size, height: size });
    await page.screenshot({ path: fileURLToPath(new URL(name, publicDir)) });
  }
} finally {
  await browser.close();
}
