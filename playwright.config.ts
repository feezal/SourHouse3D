import {defineConfig} from '@playwright/test';
import {launchOptions} from './scripts/browser.mjs';

// Every worktree uses a port of its own: SH_PORT=5301 npm run test:e2e. Vite runs one dev server per checkout: when one is up
// already, give its port.
const port = Number(process.env.SH_PORT || 5290);
// a machine without a graphics card, like GitHub's, paints the same pictures, but takes many times as long
const patient = process.env.SH_GL === 'software';

export default defineConfig({
    testDir: './e2e',
    testMatch: '**/*.e2e.ts',
    timeout: patient ? 180_000 : 60_000,
    expect: {timeout: patient ? 20_000 : 5_000},
    retries: patient ? 1 : 0,
    workers: 2,
    use: {
        baseURL: `http://localhost:${port}`,
        viewport: {width: 1440, height: 900},
        locale: 'de-DE',
        launchOptions: launchOptions(),
    },
    webServer: {command: `npx vite --port ${port} --strictPort`, url: `http://localhost:${port}`, reuseExistingServer: true},
});
