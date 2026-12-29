import {defineConfig} from '@playwright/test';

// The application itself, not a browser: `npm run desktop:test`. One at a time, each with a profile of its own (test/kit.ts).
export default defineConfig({
    testDir: './test', globalSetup: './test/screen.ts', testMatch: '**/*.e2e.ts', outputDir: '../test-results/desktop', timeout: 90_000, expect: {timeout: 15_000}, workers: 1, retries: 0, forbidOnly: Boolean(process.env['CI']),
});
