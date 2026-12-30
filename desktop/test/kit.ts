// Starts the application as it lies here (not packed) with an empty profile. What the system would ask is answered by `answers`.
import type {ChildProcess} from 'node:child_process';
import {mkdirSync, mkdtempSync, rmSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {_electron, test, type ElectronApplication, type Page} from '@playwright/test';

export const HERE = join(import.meta.dirname, '..');
export const electron = createRequire(join(HERE, 'package.json'))('electron') as string;
/** a machine without a graphics card, or one Chromium does not trust, computes the picture itself. Not on macOS: there that does not start, and Metal is always there */
export const GRAPHICS = process.env['SH_GL'] === 'gpu' || process.platform === 'darwin' ? ['--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
export const FLAGS = process.env['SH_NO_SANDBOX'] ? ['--no-sandbox'] : [];

export interface App { app: ElectronApplication; page: Page; profile: string; folder: string; /** what it wrote to the console */ said: string[]; close(): Promise<void> }
const open: App[] = [], folders: string[] = [];
/** programs a test started by itself: they are ended with it, whatever happened */
export const started: ChildProcess[] = [];

export function folderFor(name: string): string {
    const f = mkdtempSync(join(tmpdir(), `sh-${name}-`));
    folders.push(f);
    return f;
}
export async function launch(o: {files?: string[]; profile?: string; env?: Record<string, string>; graphics?: string[]; lang?: string} = {}): Promise<App> {
    const profile = o.profile ?? join(folderFor('app'), 'profile'), folder = join(profile, '../files');
    mkdirSync(folder, {recursive: true});
    const app = await _electron.launch({
        executablePath: electron, cwd: folder, args: [HERE, ...FLAGS, `--user-data-dir=${profile}`, `--lang=${o.lang ?? 'de'}`, ...(o.graphics ?? GRAPHICS), ...(o.files ?? [])],
        env: {...process.env as Record<string, string>, LANGUAGE: o.lang ?? 'de', ...o.env}, timeout: 30_000,
    });
    const said: string[] = [];
    app.process().stderr?.on('data', (x: Buffer) => said.push(x.toString()));
    const page = await app.firstWindow({timeout: 30_000});
    page.on('console', m => { if (['error', 'warning'].includes(m.type())) said.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', e => said.push(`error: ${e.message}`));
    await page.waitForFunction(() => document.querySelector('sh-app') !== null);
    // the menu comes from the page, once it is up
    await test.expect.poll(() => app.evaluate(({Menu}) => Boolean(Menu.getApplicationMenu()?.getMenuItemById('file.open')))).toBe(true);
    const it: App = {app, page, profile, folder, said, close: async () => {
        const over = app.waitForEvent('close');
        await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().find((w: {webContents: {getURL(): string}}) => w.webContents.getURL() === 'sourhouse://app/')!.close());
        await over;
    }};
    open.push(it);
    app.on('close', () => { if (open.includes(it)) open.splice(open.indexOf(it), 1); });
    return it;
}
/** The next questions of the system get these answers: a number for a button, a path for a file, null for "cancel". What was asked is in `asked()`. */
export async function answers({app}: App, list: (number | string | null)[]): Promise<void> {
    await app.evaluate(({dialog}, list) => {
        const g = globalThis as unknown as {asked: unknown[]; left: (number | string | null)[]};
        g.asked ??= [];
        g.left = list;
        const next = (o: unknown) => {
            g.asked.push(o);
            if (!g.left.length) throw new Error(`nobody expected this question: ${JSON.stringify(o)}`);
            return g.left.shift()!;
        };
        Object.assign(dialog, {
            showMessageBox: (...a: unknown[]) => Promise.resolve({response: next(a.at(-1)), checkboxChecked: false}),
            showOpenDialog: (...a: unknown[]) => { const f = next(a.at(-1)); return Promise.resolve({canceled: f === null, filePaths: f === null ? [] : [f]}); },
            showSaveDialog: (...a: unknown[]) => { const f = next(a.at(-1)); return Promise.resolve({canceled: f === null, filePath: f ?? ''}); },
        });
    }, list);
}
export const asked = ({app}: App): Promise<Record<string, unknown>[]> => app.evaluate(() => ((globalThis as unknown as {asked?: Record<string, unknown>[]}).asked ?? []));
/** a line of the menu: whether it is there, grey, ticked */
export const line = ({app}: App, id: string) => app.evaluate(({Menu}, id) => {
    const m = Menu.getApplicationMenu()?.getMenuItemById(id);
    return m ? {label: m.label, enabled: m.enabled, checked: m.checked, keys: m.accelerator ?? ''} : null;
}, id);
export const choose = ({app}: App, id: string) => app.evaluate(({Menu}, id) => void Menu.getApplicationMenu()!.getMenuItemById(id)!.click(), id);
export const title = ({app}: App) => app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0]!.getTitle());

// one that a failure has left behind does not wait for an answer
test.afterEach(async () => {
    for (const {app} of open.splice(0)) {
        const p = app.process();
        if (p.exitCode === null) p.kill('SIGKILL');
        await app.close().catch(() => undefined);
    }
    for (const p of started.splice(0)) {
        if (p.exitCode !== null || p.signalCode !== null) continue;
        const over = new Promise(go => p.once('exit', go));
        p.kill('SIGKILL');
        await over;
    }
    // Windows holds on to the files of a program for a moment after its end
    for (const f of folders.splice(0)) rmSync(f, {recursive: true, force: true, maxRetries: 20, retryDelay: 100});
});
