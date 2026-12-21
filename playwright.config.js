import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'test/integration',
  outputDir: 'test-results',
  use: { baseURL: 'http://127.0.0.1:4173' },
  webServer: { command: 'npm start', url: 'http://127.0.0.1:4173', reuseExistingServer: true },
  projects: [
    { name: 'mac-chrome', use: devices['Desktop Chrome'] },
    { name: 'mac-safari', use: devices['Desktop Safari'] },
    { name: 'iphone-safari', use: devices['iPhone 15'] },
  ],
});
