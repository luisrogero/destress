import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

// The e2e build includes the test mode; it is served both from the root and
// from the GitHub Pages-like subpath, and every test runs against both.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  // Each test boots a WebGL game; leave headroom on slower machines.
  timeout: 60_000,
  workers: process.env.CI ? 2 : 4,
  reporter: 'list',
  use: { ...devices['Desktop Chrome'], trace: 'retain-on-failure' },
  projects: [
    { name: 'subpath', use: { baseURL: `http://localhost:${PORT}/destress/` } },
    { name: 'root', use: { baseURL: `http://localhost:${PORT}/` } },
  ],
  webServer: {
    command: `npm run build:e2e && node e2e/serve.mjs dist-e2e ${PORT} /destress/`,
    url: `http://localhost:${PORT}/destress/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
