import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  snapshotDir: './e2e/__snapshots__',
  outputDir: './e2e/test-results',
  fullyParallel: false,
  retries: process.env['CI'] ? 1 : 0,
  reporter: [['html', { outputFolder: 'playwright-report', open: 'never' }], ['list']],
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'reduce',
  },
  // Two builds of the app. `chromium` runs against the build as production ships
  // it, with every feature flag off. `chromium-flags-on` runs only the
  // `*.flags-on.spec.ts` files, against a second build with every flag on, so the
  // code behind a flag is still exercised in a real browser (#137). Vite allows one
  // preview per project unless told otherwise, hence --bypass-lock on the second.
  projects: [
    {
      name: 'chromium',
      testIgnore: /\.flags-on\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'chromium-flags-on',
      testMatch: /\.flags-on\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:4174' },
    },
  ],
  // The suite runs against the built app in demo mode: sample data in memory, no
  // Supabase and no sign-in, so it needs no credentials (#119). dist/ is the
  // flags-off build, which CI also uploads as the pull request preview.
  webServer: [
    {
      command: 'npm run build && npm run preview -- --port 4173 --strictPort',
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env['CI'],
      timeout: 180_000,
      env: {
        VITE_DEMO: 'true',
      },
    },
    {
      command: 'npx vite build --outDir dist-flags-on && npx vite preview --outDir dist-flags-on --port 4174 --strictPort --bypass-lock',
      url: 'http://localhost:4174',
      reuseExistingServer: !process.env['CI'],
      timeout: 180_000,
      env: {
        VITE_DEMO: 'true',
        VITE_FLAG_TWEAKS: 'true',
        VITE_FLAG_SIGNIN_GOOGLE: 'true',
      },
    },
  ],
});
