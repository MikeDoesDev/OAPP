import {defineConfig, devices} from '@playwright/test';

// The service worker only runs in the production build (docs/mobile-ux-plan.md item 12), so this check builds the
// app and serves it with Vite's preview server on its own port. Run: npx playwright test -c e2e/offline-shell.config.ts
export default defineConfig({
  testDir: '.', testMatch: 'offline-shell.check.ts', outputDir: '../test-results-offline', workers: 1, timeout: 60_000,
  use: {baseURL: 'http://127.0.0.1:5187'},
  webServer: {command: 'npm run build && npx vite preview --host 127.0.0.1 --port 5187 --strictPort', url: 'http://127.0.0.1:5187', reuseExistingServer: false, timeout: 240_000, cwd: '..'},
  projects: [{name: 'desktop', use: {...devices['Desktop Chrome']}}],
});
