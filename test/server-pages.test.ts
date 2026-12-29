import {mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import http from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {afterEach, expect, test} from 'vitest';
import {homely} from '../server/pages.mjs';
import {backend, type Backend} from './server-kit.ts';

const OURS = {'x-sourhouse': '1'}, VERSION = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {version: string}).version;
let done: (() => unknown)[] = [];
afterEach(async () => {
    for (const d of done.toReversed()) await d();
    done = [];
});
const SCRIPT = `export const x = '${'long '.repeat(500)}';`;
async function start(env: Record<string, string> = {}): Promise<Backend> {
    const over = mkdtempSync(join(tmpdir(), 'sh-www-')), www = join(over, 'dist');
    mkdirSync(join(www, 'assets'), {recursive: true});
    writeFileSync(join(over, 'secret.txt'), 'not for you');
    writeFileSync(join(www, '.hidden'), 'not for you');
    symlinkSync(join(over, 'secret.txt'), join(www, 'link.txt'));
    writeFileSync(join(www, 'index.html'), '<!doctype html><title>the page</title>');
    writeFileSync(join(www, 'assets/a-1234.js'), SCRIPT);
    writeFileSync(join(www, 'assets/w-1234.mjs'), 'w');
    const b = await backend({SH_WWW: www, ...env});
    done.push(() => rmSync(over, {recursive: true}), () => b.stop());
    return b;
}
/** fetch tidies an address up before it sends it, an attacker does not */
const raw = (b: Backend, path: string, headers: Record<string, string> = {}, method = 'GET') => new Promise<{status: number; headers: http.IncomingHttpHeaders; body: Buffer}>((go, no) => {
    http.request({host: '127.0.0.1', port: b.port, path, method, headers}, r => {
        const pieces: Buffer[] = [];
        r.on('data', (p: Buffer) => pieces.push(p));
        r.on('end', () => go({status: r.statusCode!, headers: r.headers, body: Buffer.concat(pieces)}));
    }).on('error', no).end();
});

test('delivers the page with types and cache headers like a web server', async () => {
    const b = await start(), page = await raw(b, '/');
    expect([page.status, page.headers['content-type'], page.headers['cache-control'], page.headers['x-content-type-options']]).toEqual([200, 'text/html; charset=utf-8', 'no-cache', 'nosniff']);
    expect(String(page.body)).toContain('the page');
    expect((await raw(b, '/index.html?x=1')).status).toBe(200);
    const script = await raw(b, '/assets/a-1234.js');
    expect([script.headers['content-type'], script.headers['cache-control'], String(script.body)]).toEqual(['text/javascript; charset=utf-8', 'public, max-age=31536000, immutable', SCRIPT]);
    // without the right type the browser refuses the worker for PDF files
    expect((await raw(b, '/assets/w-1234.mjs')).headers['content-type']).toMatch(/^text\/javascript/);
    const small = await raw(b, '/assets/a-1234.js', {'accept-encoding': 'gzip, br'});
    expect(small.headers['content-encoding']).toBe('gzip');
    expect(String(gunzipSync(small.body))).toBe(SCRIPT);
    expect(small.body.length).toBeLessThan(500);
    const same = await raw(b, '/', {'if-none-match': page.headers.etag!});
    expect([same.status, same.body.length]).toEqual([304, 0]);
    const head = await raw(b, '/', {}, 'HEAD');
    expect([head.status, head.headers['content-length'], head.body.length]).toEqual([200, String(page.body.length), 0]);
    expect((await raw(b, '/', {}, 'POST')).status).toBe(405);
});
test('nothing outside the page can be had, whatever the address', async () => {
    const b = await start();
    for (const path of ['/../secret.txt', '/..%2fsecret.txt', '/%2e%2e/secret.txt', '/assets/../../secret.txt', '/assets/..%2f..%2fsecret.txt', '/..\\secret.txt', '/..%5csecret.txt', '/.hidden', '/link.txt',
        '/index.html%00.txt', '/assets', '/assets/', '/constructor', '/__proto__', '/etc/passwd', '/%', '/server.mjs', '/anthropic-key']) {
        const r = await raw(b, path);
        expect([400, 404], path).toContain(r.status);
        expect(String(r.body), path).not.toContain('not for you');
        expect(r.headers['cache-control'], path).toBe('no-store');
    }
    // two slashes begin a host's name: that is the first page, of whatever host
    for (const path of ['//secret.txt', '//etc/']) expect(String((await raw(b, path)).body), path).toContain('the page');
});
test('the page lies in a folder when SH_URL says so, with or without a web server that cuts it off', async () => {
    const b = await start({SH_URL: 'https://example.org/house/'});
    for (const path of ['/house/', '/', '/house/assets/a-1234.js', '/assets/a-1234.js']) expect((await raw(b, path)).status, path).toBe(200);
    expect((await raw(b, '/house/assets/a-1234.js')).headers['cache-control']).toContain('immutable');
    expect((await raw(b, '/house/api/status', {...OURS, host: 'example.org'})).status).toBe(200);
    expect((await raw(b, '/house/api/status', {...OURS, host: 'elsewhere.example'})).status).toBe(403);
});
test('a name on the internet that leads here is not our page', async () => {
    const b = await start();
    expect((await raw(b, '/api/status', {...OURS, host: `localhost:${b.port}`})).status).toBe(200);
    expect((await raw(b, '/api/status', {...OURS, host: 'evil.example:5274', origin: 'http://evil.example:5274'})).status).toBe(403);
    for (const h of ['localhost', '127.0.0.1:5274', '[::1]:5274', '192.0.2.7', 'nas', 'nas:80', 'nas.local', 'house.home.arpa', 'NAS.LAN']) expect(homely(h), h).toBe(true);
    for (const h of ['', 'example.org', '127.0.0.1.example.org', 'local.example', 'x.local.example.com:80', 'a b']) expect(homely(h), h).toBe(false);
});
test('says its version to those who may be here, and that it is well to everybody', async () => {
    const b = await start();
    expect(JSON.parse(String((await raw(b, '/api/status', OURS)).body))).toMatchObject({service: 'sourhouse', version: VERSION});
    const well = await raw(b, '/api/health', {host: 'whoever.example'});
    expect([well.status, JSON.parse(String(well.body))]).toEqual([200, {status: 'ok'}]);
});
test('without the page it says what is missing', async () => {
    await expect(backend({SH_WWW: join(tmpdir(), 'sh-not-there')})).rejects.toThrow(/npm run build/);
});
