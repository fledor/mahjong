import { defineConfig, devices } from '@playwright/test';

// Tracing WebKit on macOS keeps the IOSurface of every captured frame in wired memory, which can't be
// compressed or swapped; tracing every test filled a 7 GB CI runner until it was shut down.
const macWebkitTrace = process.platform === 'darwin' ? { trace: 'on-first-retry' as const } : {};

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  failOnFlakyTests: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Start every page muted so test runs stay silent.
    storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:4173', localStorage: [{ name: 'mahjong-muted', value: '1' }] }] },
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], ...macWebkitTrace } },
    { name: 'touch-portrait', use: { ...devices['Pixel 7'], browserName: 'chromium' } },
    { name: 'touch-landscape', use: { ...devices['iPhone 13'], viewport: { width: 844, height: 390 }, browserName: 'webkit', ...macWebkitTrace } },
  ],
  webServer: [
    { command: 'pnpm --filter @mahjong/server start', port: 18080, env: { PORT: '18080' } },
    { command: 'pnpm build && pnpm preview --host 127.0.0.1 --port 4173 --strictPort', url: 'http://127.0.0.1:4173', env: { VITE_SERVER_URL: 'ws://127.0.0.1:18080' } },
  ],
});
