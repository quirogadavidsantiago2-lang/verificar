import { defineConfig, devices } from '@playwright/test';
const publicSpecs = /(?:verificar|verifier-[\w-]+|brand-palette|accessibility|security-headers|pdf-web|qr-brand|text-fit)\.spec\.mjs$/;
const chromiumOptions = process.env.PW_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE } : {};
export default defineConfig({
  testDir: './tests/browser', fullyParallel: true, workers: 2, timeout: 30_000,
  use: { baseURL: 'http://127.0.0.1:4173', viewport: { width: 390, height: 844 }, trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', launchOptions: chromiumOptions } },
    { name: 'firefox', testMatch: publicSpecs, use: { browserName: 'firefox', viewport: { width: 1365, height: 900 } } },
    { name: 'webkit', testMatch: publicSpecs, use: { browserName: 'webkit', viewport: { width: 1365, height: 900 } } },
    { name: 'iphone14', testMatch: publicSpecs, use: { ...devices['iPhone 14'], browserName: 'webkit' } },
    { name: 'pixel7', testMatch: publicSpecs, use: { ...devices['Pixel 7'], browserName: 'chromium', launchOptions: chromiumOptions } },
  ],
  webServer: { command: 'node tests/server.mjs', url: 'http://127.0.0.1:4173', reuseExistingServer: !process.env.CI },
  reporter: [['list'], ['json', { outputFile: 'test-results/results.json' }]],
});
