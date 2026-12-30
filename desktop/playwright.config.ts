import {defineConfig} from '@playwright/test';

// The application itself, not a browser: `npm run desktop:test`. One at a time, each with a profile of its own (test/kit.ts).
// GitHub's machines have no graphics card: the picture of the house that goes into a saved file takes them longer than 15 seconds
const patient = Boolean(process.env['CI']);

export default defineConfig({
    testDir: './test', globalSetup: './test/screen.ts', testMatch: '**/*.e2e.ts', outputDir: '../test-results/desktop', timeout: patient ? 360_000 : 90_000, expect: {timeout: patient ? 60_000 : 15_000}, workers: 1, retries: 0, forbidOnly: patient,
});
