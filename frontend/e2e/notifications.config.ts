import {defineConfig, devices} from '@playwright/test';

// Dedicated port/output: safe alongside other agents' preview and browser checks.
export default defineConfig({
  testDir: '.', testMatch: 'notifications.spec.ts', outputDir: '../test-results-notifications', workers: 1,
  use: {baseURL: 'http://127.0.0.1:5186'},
  webServer: {command: 'npm run dev -- --port 5186 --strictPort', url: 'http://127.0.0.1:5186', reuseExistingServer: false},
  projects: [{name: 'desktop', use: {...devices['Desktop Chrome']}}, {name: 'mobile', use: {...devices['iPhone 13'], defaultBrowserType: 'chromium'}}],
});
