// The real server in a process of its own, with a model behind it that this file plays.
import {execFileSync, spawn, type ChildProcess} from 'node:child_process';
import {existsSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import http, {type IncomingHttpHeaders} from 'node:http';
import type {AddressInfo} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {CLIENT, SECRET, type Provider} from './oidc-kit.ts';

export interface Asked { headers: IncomingHttpHeaders; url: string; body: string; closed: boolean }
export type Play = (asked: Asked, res: http.ServerResponse, nth: number) => void;

export async function fakeModel(play: Play): Promise<{url: string; asked: Asked[]; stop(): void}> {
    const asked: Asked[] = [];
    const s = http.createServer((req, res) => {
        const a: Asked = {headers: req.headers, url: req.url!, body: '', closed: false};
        res.on('close', () => { a.closed = !res.writableFinished; });
        req.on('data', p => { a.body += p; });
        req.on('end', () => play(a, res, asked.push(a) - 1));
    });
    await new Promise<void>(go => s.listen(0, '127.0.0.1', go));
    return {url: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, asked, stop: () => { s.closeAllConnections(); s.close(); }};
}

// what the server needs of the program; made anew each time, it takes a moment only
let bundled = false;
function bundle(): void {
    if (!bundled) execFileSync(process.execPath, [join(import.meta.dirname, '../scripts/server-bundle.mjs')]);
    bundled = existsSync(join(import.meta.dirname, '../server/house.mjs'));
}
export interface Backend { url: string; port: number; data: string; log(): string; stop(keep?: boolean): Promise<void> }
export async function backend(env: Record<string, string>, data = mkdtempSync(join(tmpdir(), 'sh-server-'))): Promise<Backend> {
    bundle();
    const p: ChildProcess = spawn(process.execPath, [join(import.meta.dirname, '../server/server.mjs')], {env: {PATH: process.env['PATH'], SH_PORT: '0', SH_DATA: data, ...env}});
    let log = '';
    const port = await new Promise<number>((go, no) => {
        const hear = (x: Buffer): void => {
            log += String(x);
            const m = /listening on \S+:(\d+)/.exec(log);
            if (m) go(Number(m[1]));
        };
        p.stdout!.on('data', hear);
        p.stderr!.on('data', hear);
        p.on('exit', code => no(new Error(`the server ended with ${code}: ${log}`)));
    });
    return {
        url: `http://127.0.0.1:${port}`, port, data, log: () => log,
        async stop(keep = false) {
            if (p.exitCode === null && p.signalCode === null) {
                const gone = new Promise(go => p.on('exit', go));
                p.kill();
                await gone;
            }
            if (!keep) rmSync(data, {recursive: true, force: true});
        },
    };
}
/** what the server is told about a login; `url`: where the page is opened */
export function withLogin(p: Provider, url: string): Record<string, string> {
    const file = join(mkdtempSync(join(tmpdir(), 'sh-secret-')), 'secret');
    writeFileSync(file, `${SECRET}\n`);
    return {SH_URL: url, SH_OIDC_ISSUER: p.issuer, SH_OIDC_CLIENT_ID: CLIENT, SH_OIDC_CLIENT_SECRET_FILE: file};
}
