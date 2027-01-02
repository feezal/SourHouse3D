// How to start headless Chromium here so that WebGL works. One place for Playwright's config and all scripts.
//
// Under WSL the GPU is reached through Mesa's D3D12 driver, which wants a living X server. WSLg's X server may die while
// WSL runs on: then every getContext('webgl2') hangs for ever. So the server is asked first, and without an answer the
// software renderer is used (slower, same pictures; measure no frame times with it). SH_GL=gpu|software decides by hand,
// SH_CHROMIUM names another browser.
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {homedir} from 'node:os';

// newer revisions hang under WSL even with a living X server
const known = `${homedir()}/.cache/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-linux64/chrome-headless-shell`;

// Asked in a process of its own, because Playwright's config has to be there synchronously.
const PROBE = `
const {createConnection} = require('node:net');
const ask = path => new Promise(resolve => {
    const socket = createConnection({path});
    const end = result => { clearTimeout(timer); socket.destroy(); resolve(result); };
    const timer = setTimeout(() => end(false), 5000);
    socket.on('error', () => end(false));
    socket.on('data', () => end(true));
    // X11's connection setup: little endian, version 11.0, no authorization
    socket.on('connect', () => socket.write(Buffer.from([0x6c, 0, 11, 0, 0, 0, 0, 0, 0, 0, 0, 0])));
});
(async () => {
    for (const n of process.argv.slice(1)) {
        for (const path of ['/tmp/.X11-unix/X' + n, '\\0/tmp/.X11-unix/X' + n]) {
            if (await ask(path)) { process.stdout.write(':' + n); return; }
        }
    }
})().then(() => process.exit());`;

/** The first X display that answers: the session's, else one started by hand (Xvfb :17). */
function livingDisplay() {
    const own = /^:(\d+)/.exec(process.env.DISPLAY ?? '')?.[1];
    const numbers = [...new Set([own, '17'].filter(Boolean))];
    return spawnSync(process.execPath, ['-e', PROBE, ...numbers], {timeout: 20_000, encoding: 'utf8'}).stdout || null;
}

/** Options for chromium.launch() (also Playwright's `launchOptions`). */
export function launchOptions() {
    const executablePath = process.env.SH_CHROMIUM || (existsSync(known) ? known : undefined);
    // Asked once for a whole test run: Playwright reads its config again in every worker, and on a busy machine one of them may
    // get no answer in time. That one would paint in software, ten times slower, and its tests would seem to hang.
    const display = process.env.SH_GL === 'software' ? null : (process.env.SH_DISPLAY ??= livingDisplay() ?? '') || null;
    const gpu = display !== null || process.env.SH_GL === 'gpu';
    const env = {...process.env};
    if (gpu) {
        if (display) env.DISPLAY = display;
        if (existsSync('/dev/dxg')) env.GALLIUM_DRIVER ??= 'd3d12';
    } else {
        for (const k of ['DISPLAY', 'WAYLAND_DISPLAY', 'GALLIUM_DRIVER']) delete env[k];
    }
    return {
        ...(executablePath ? {executablePath} : {}),
        env,
        args: gpu
            ? ['--use-gl=angle', '--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist']
            : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    };
}
