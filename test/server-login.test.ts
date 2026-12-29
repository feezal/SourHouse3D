import {mkdtempSync, readFileSync, statSync} from 'node:fs';
import http from 'node:http';
import type {AddressInfo} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach, expect, test, vi} from 'vitest';
import {provider, SECRET, type Provider} from './oidc-kit.ts';
import {backend, fakeModel, withLogin, type Backend} from './server-kit.ts';

const KEY = 'sk-ant-api03-for-tests-only-0123456789wxyz', OURS = {'x-sourhouse': '1'};
let done: (() => unknown)[] = [];
afterEach(async () => {
    for (const d of done.toReversed()) await d();
    done = [];
});
/** a port that is free now: the page's address has to be known before the server starts */
const freePort = () => new Promise<number>(go => {
    const s = http.createServer().listen(0, '127.0.0.1', () => {
        const {port} = s.address() as AddressInfo;
        s.close(() => go(port));
    });
});
async function start(data?: string): Promise<{p: Provider; b: Backend; env: Record<string, string>}> {
    const p = await provider(), port = await freePort(), m = await fakeModel((_, res) => res.end('{}'));
    const env = {...withLogin(p, `http://127.0.0.1:${port}/`), SH_PORT: String(port), SH_UPSTREAM: m.url}, b = await backend(env, data);
    done.push(p.stop, m.stop, () => b.stop());
    return {p, b, env};
}
/** a browser, as far as cookies go */
class Visitor {
    jar = new Map<string, string>();
    async go(url: string, init: RequestInit = {}): Promise<Response> {
        const r = await fetch(url, {redirect: 'manual', ...init, headers: {...init.headers as Record<string, string>, cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ')}});
        for (const c of r.headers.getSetCookie()) {
            const [, k, v] = /^([^=]+)=([^;]*)/.exec(c)!;
            if (/Max-Age=0/.test(c)) this.jar.delete(k!);
            else this.jar.set(k!, v!);
        }
        return r;
    }
    async api(b: Backend, path: string, init: RequestInit = {}): Promise<Response> {
        return this.go(`${b.url}/api/${path}`, {...init, headers: {...OURS, ...init.headers as Record<string, string>}});
    }
    /** through the provider; gives the last address it was sent to */
    async signIn(b: Backend, change: (callback: URL) => void = () => undefined): Promise<string> {
        const there = await this.go(`${b.url}/api/login`), to = there.headers.get('location')!;
        if (!to.includes('authorize')) return to;
        const back = new URL((await fetch(to, {redirect: 'manual'})).headers.get('location')!);
        change(back);
        return (await this.go(back.href)).headers.get('location')!;
    }
    who = async (b: Backend): Promise<unknown> => (await (await this.api(b, 'status')).json() as {user: unknown}).user;
}

test('nobody gets at anything without signing in, and everybody the provider knows gets in', async () => {
    const {p, b} = await start(), anna = new Visitor(), ben = new Visitor(), nobody = new Visitor();
    expect(await (await nobody.api(b, 'status')).json()).toEqual({service: 'sourhouse', login: true, user: null, projects: false, key: false, ends: '', by: '', at: 0});
    for (const [method, path] of [['PUT', 'key'], ['DELETE', 'key'], ['POST', 'v1/messages']]) {
        const r = await nobody.api(b, path!, {method: method!, ...(method === 'DELETE' ? {} : {body: JSON.stringify({key: KEY})})});
        expect([r.status, (await r.json() as {error: {type: string}}).error.type]).toEqual([401, 'login_required']);
    }
    expect(await anna.signIn(b)).toBe(`${b.url}/`);
    p.user = 'Ben';
    expect(await ben.signIn(b)).toBe(`${b.url}/`);
    expect(await anna.who(b)).toEqual({id: 'id-of-Anna', name: 'Anna'});
    expect(await ben.who(b)).toEqual({id: 'id-of-Ben', name: 'Ben'});
    // one key for all, and it is known who put it there
    expect((await anna.api(b, 'key', {method: 'PUT', body: JSON.stringify({key: KEY})})).status).toBe(200);
    expect(await (await ben.api(b, 'status')).json()).toMatchObject({key: true, ends: 'wxyz', by: 'Anna'});
    expect((await ben.api(b, 'v1/messages', {method: 'POST', body: '{}'})).status).toBe(200);
    expect(await (await nobody.api(b, 'status')).json()).toMatchObject({key: false, ends: '', by: ''});
    expect(p.seen.authorize[0]!.get('scope')).toBe('openid profile');
    for (const secret of [SECRET, 'for-tests-only', ...anna.jar.values()]) expect(b.log()).not.toContain(secret);
});
test('the cookie is out of reach for scripts and other sites; the server keeps only its hash', async () => {
    const {b} = await start(), v = new Visitor(), there = await v.go(`${b.url}/api/login`);
    expect(there.headers.get('set-cookie')).toMatch(/^sourhouse_login=.*; Path=\/api\/callback; Max-Age=600; HttpOnly; SameSite=Lax$/);
    const back = (await fetch(there.headers.get('location')!, {redirect: 'manual'})).headers.get('location')!, r = await v.go(back);
    expect(r.headers.getSetCookie()[1]).toMatch(/^sourhouse=[\w-]{43}; Path=\/; Max-Age=\d+; HttpOnly; SameSite=Lax$/);
    expect(r.headers.get('referrer-policy')).toBe('no-referrer');
    const file = join(b.data, 'sessions.json');
    expect(readFileSync(file, 'utf8')).not.toContain(v.jar.get('sourhouse'));
    expect(statSync(file).mode & 0o777).toBe(0o600);
    // signed in or not, a foreign page gets nothing
    expect((await v.api(b, 'status', {headers: {origin: 'https://evil.example'}})).status).toBe(403);
    expect((await v.go(`${b.url}/api/key`, {method: 'DELETE'})).status).toBe(403);
});
test('refuses what does not belong together: another state, a code used twice, an attempt of somebody else', async () => {
    const {b} = await start(), v = new Visitor();
    expect(await v.signIn(b, to => to.searchParams.set('state', 'another'))).toBe(`${b.url}/?login=state`);
    expect(await v.who(b)).toBeNull();
    let kept = '';
    await v.signIn(b, to => { kept = to.href; });
    // whoever is signed in and comes by once more is simply let through; somebody without the attempt is not
    expect((await v.go(kept)).headers.get('location')).toBe(`${b.url}/`);
    const other = new Visitor();
    expect((await other.go(kept)).headers.get('location')).toBe(`${b.url}/?login=state`);
    expect(await other.signIn(b, to => to.searchParams.set('code', 'made-up'))).toBe(`${b.url}/?login=failed`);
    expect(await other.signIn(b, to => { to.searchParams.delete('code'); to.searchParams.set('error', 'access_denied'); })).toBe(`${b.url}/?login=denied`);
    expect(await other.who(b)).toBeNull();
});
test('believes no token that is not made for it, now, by its provider', async () => {
    const {p, b} = await start(), t = Math.floor(Date.now() / 1000);
    const lies: Provider['lie'][] = [
        {claims: {nonce: 'another'}}, {claims: {nonce: undefined}}, {claims: {aud: 'another-app'}}, {claims: {iss: 'https://evil.example/'}}, {claims: {exp: t - 3600, iat: t - 7200}}, {claims: {sub: undefined}},
        {stranger: true}, {alg: 'HS256'}, {alg: 'none'},
    ];
    for (const lie of lies) {
        p.lie = lie;
        const v = new Visitor();
        expect(await v.signIn(b), JSON.stringify(lie)).toBe(`${b.url}/?login=failed`);
        expect(await v.who(b)).toBeNull();
    }
    p.lie = null;
    expect(await new Visitor().signIn(b)).toBe(`${b.url}/`);
});
test('a session outlives a restart, ends with signing out, and only that one', async () => {
    const data = mkdtempSync(join(tmpdir(), 'sh-server-')), {b, env} = await start(data), desk = new Visitor(), phone = new Visitor();
    await desk.signIn(b);
    await phone.signIn(b);
    const copy = desk.jar.get('sourhouse')!;
    await b.stop(true);
    const again = await backend(env, data);
    done.push(() => again.stop());
    expect(await desk.who(again)).toMatchObject({name: 'Anna'});
    expect(await (await desk.api(again, 'logout', {method: 'POST'})).json()).toMatchObject({user: null});
    expect(desk.jar.has('sourhouse')).toBe(false);
    desk.jar.set('sourhouse', copy);
    expect(await desk.who(again)).toBeNull();
    expect(await phone.who(again)).toMatchObject({name: 'Anna'});
});
test('a session ends when nobody comes for two months, and lives on while somebody does', async () => {
    const DAY = 86_400_000, p = await provider(), data = mkdtempSync(join(tmpdir(), 'sh-server-'));
    done.push(p.stop);
    let now = Date.now();
    const {makeLogin} = await import('../server/login.mjs' as string) as {makeLogin(o: object): Promise<{who(q: object, s: object): unknown}>};
    const {createHash} = await import('node:crypto'), {writeFileSync} = await import('node:fs');
    writeFileSync(join(data, 'sessions.json'), JSON.stringify({[createHash('sha256').update('tok').digest('base64url')]: {id: 'a', name: 'Anna', since: now, seen: now}}));
    const login = await makeLogin({url: 'https://house.example/', issuer: p.issuer, client: 'c', secret: 's', data, now: () => now}), setHeader = vi.fn();
    const who = () => login.who({headers: {cookie: 'x=1; sourhouse=tok'}}, {setHeader});
    expect(who()).toEqual({id: 'a', name: 'Anna'});
    expect(setHeader).not.toHaveBeenCalled();
    for (let i = 0; i < 6; i++) {
        now += 50 * DAY;
        expect(who()).toEqual({id: 'a', name: 'Anna'});
    }
    expect(setHeader.mock.calls[0]![1]).toMatch(/^sourhouse=tok;.*; Secure$/);
    now += 61 * DAY;
    expect(who()).toBeNull();
});
test('says so when the provider is not there, and starts without it', async () => {
    const {p, b} = await start();
    p.stop();
    expect(await new Visitor().signIn(b)).toBe(`${b.url}/?login=unavailable`);
    expect((await new Visitor().api(b, 'status')).status).toBe(200);
});
test('does not start half protected', async () => {
    for (const env of [{SH_LISTEN: '0.0.0.0'}, {SH_OIDC_ISSUER: 'https://x.example/'}, {SH_URL: 'https://a.example', SH_OIDC_ISSUER: 'https://x.example/', SH_OIDC_CLIENT_ID: 'x'}]) await expect(backend(env as unknown as Record<string, string>)).rejects.toThrow('ended with 1');
    const open = await backend({SH_LISTEN: '0.0.0.0', SH_OPEN: 'yes'});
    done.push(() => open.stop());
    expect(open.log()).toContain('NO LOGIN');
});
