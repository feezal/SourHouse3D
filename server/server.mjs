// Optional. Keeps for all devices what otherwise lies in every browser of its own: the Anthropic key, and the houses (projects.mjs).
// Houses only behind a login, or where somebody has said that everybody may see everything (SH_OPEN).
// The key comes in and never goes out again: the browser sends its requests here, this adds the key and passes them on to Anthropic.
// Node 20 or later. How to install it behind a web server: README.md in this folder.
import {readFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import {join} from 'node:path';
import {ANYBODY, may} from './access.mjs';
import {data, fail, json, Refusal} from './body.mjs';
import {whole} from './files.mjs';
import {makeLogin} from './login.mjs';
import {homely, makePages} from './pages.mjs';
import {readSets} from './sets.mjs';
import {makeSpent, meter} from './spent.mjs';
import {VERSION} from './version.mjs';

const {
    SH_PORT = '5274', SH_LISTEN = '127.0.0.1', SH_DATA = '', SH_URL = '', SH_OPEN = '', SH_UPSTREAM = 'https://api.anthropic.com', SH_HELD = '', SH_WWW = '',
    SH_OIDC_ISSUER = '', SH_OIDC_CLIENT_ID = '', SH_OIDC_CLIENT_SECRET_FILE = '',
} = process.env;
const stop = why => {
    console.error(why);
    process.exit(1);
};
if (!SH_DATA) stop('SH_DATA is missing: the folder things are kept in');
const oidc = [SH_OIDC_ISSUER, SH_OIDC_CLIENT_ID, SH_OIDC_CLIENT_SECRET_FILE], LOGIN = oidc.some(Boolean);
// half a login would look like one
if (LOGIN && !(oidc.every(Boolean) && SH_URL)) stop('a login needs SH_URL, SH_OIDC_ISSUER, SH_OIDC_CLIENT_ID and SH_OIDC_CLIENT_SECRET_FILE');
if (!LOGIN && SH_OPEN !== 'yes' && !['127.0.0.1', '::1', 'localhost'].includes(SH_LISTEN)) stop('without a login this only listens on 127.0.0.1; SH_OPEN=yes if everybody who reaches it may use it');
/** the page's address, with a slash at its end */
const PAGE = SH_URL && new URL(SH_URL.replace(/\/*$/, '/')), HOST = PAGE ? PAGE.host : '';
const KEY_FILE = join(SH_DATA, 'anthropic-key'), WHO_FILE = join(SH_DATA, 'anthropic-key.json');
/** what Anthropic takes in one request; and a silence longer than any its answers have (ms) */
const LARGEST = 32 * 1024 * 1024, SILENCE = 10 * 60_000;
const upstream = new URL(SH_UPSTREAM), way = upstream.protocol === 'http:' ? http : https;
/** what an answer needs besides its body; nothing else of the exchange is anybody's business */
const BACK = /^(content-type|request-id|retry-after|retry-after-ms|x-should-retry|anthropic-ratelimit-.*)$/;

const read = path => {
    try {
        return readFileSync(path, 'utf8').trim();
    } catch (e) {
        if (e.code !== 'ENOENT') throw e;
        return '';
    }
};
let key = read(KEY_FILE);
/** who changed it last, and when; also when it was taken away */
let changed = {by: '', at: 0};
try {
    changed = {...changed, ...JSON.parse(read(WHO_FILE) || '{}')};
} catch { /* nobody knows then */ }
const spent = makeSpent(SH_DATA);
async function keep(next, user) {
    if (next) await whole(KEY_FILE, next);
    else await rm(KEY_FILE, {force: true});
    key = next;
    changed = {by: user.name, at: Date.now()};
    await whole(WHO_FILE, JSON.stringify({...changed, id: user.id}));
}
const login = LOGIN ? await makeLogin({url: PAGE.href, issuer: SH_OIDC_ISSUER, client: SH_OIDC_CLIENT_ID, secret: readFileSync(SH_OIDC_CLIENT_SECRET_FILE, 'utf8').trim(), data: SH_DATA}) : null;

let projects = null, packages = null;
if (LOGIN || SH_OPEN === 'yes') {
    const {makeProjects} = await import('./projects.mjs').catch(e => (e.code === 'ERR_MODULE_NOT_FOUND' ? stop('server/house.mjs is missing: "npm run build" in the folder above makes it') : Promise.reject(e)));
    projects = await makeProjects({data: SH_DATA, ...(SH_HELD ? {held: Number(SH_HELD)} : {})});
    packages = (await import('./packages.mjs').catch(e => (e.code === 'ERR_MODULE_NOT_FOUND' ? stop('server/models.mjs is missing: "npm run build" in the folder above makes it') : Promise.reject(e)))).makePackages({data: SH_DATA});
    const sweep = () => projects.sweep().catch(e => console.error('tidying up failed:', e.code ?? e.name));
    void sweep();
    setInterval(sweep, 6 * 3600_000).unref();
}
let pages = null;
try {
    if (SH_WWW) pages = makePages(SH_WWW, PAGE?.pathname);
} catch (e) {
    stop(`the page is not in ${SH_WWW}: ${e.message}; "npm run build" makes it`);
}
/** whoever has not signed in learns only that they have to */
const state = (res, user) => json(res, 200, {
    service: 'sourhouse', login: LOGIN, user: LOGIN ? user : null, projects: Boolean(projects && user),
    ...(user ? {version: VERSION, key: key !== '', ends: key.slice(-4), by: changed.by, at: changed.at, spent: spent.state()} : {key: false, ends: '', by: '', at: 0}),
});

/**
 * A page of somebody else, open in the same browser, must not get at it, signed in or not: it cannot send this header
 * without asking first, and nobody answers that; and the browser says itself where a request comes from.
 */
function own(req) {
    const {host = '', origin, 'sec-fetch-site': site} = req.headers;
    if (req.headers['x-sourhouse'] !== '1' || (site && site !== 'same-origin') || (HOST ? host !== HOST : pages && !homely(host))) return false;
    if (origin === undefined) return true;
    try {
        return new URL(origin).host === host;
    } catch {
        return false;
    }
}

async function store(req, res, user) {
    const {key: next} = await data(req, 2000);
    if (typeof next !== 'string' || !/^[\x21-\x7e]{20,400}$/.test(next)) return fail(res, 400, 'invalid_request_error', 'that is no key');
    await keep(next, user);
    state(res, user);
}

async function limit(req, res, user) {
    const {month} = await data(req, 2000);
    if (typeof month !== 'number' || !(month >= 0 && month <= 100_000)) return fail(res, 400, 'invalid_request_error', 'that is no amount');
    await spent.setLimit(Math.round(month * 100) / 100);
    state(res, user);
}

function ask(req, res, search) {
    if (!key) return fail(res, 401, 'authentication_error', 'there is no key on the server');
    if (spent.reached()) return fail(res, 403, 'limit_reached', 'the limit for this month is reached');
    if (Number(req.headers['content-length'] ?? 0) > LARGEST) return fail(res, 413, 'request_too_large', 'the request is too large');
    const headers = {'x-api-key': key, 'accept-encoding': 'identity'};
    for (const h of ['content-type', 'content-length', 'anthropic-version', 'anthropic-beta', 'accept']) if (req.headers[h]) headers[h] = req.headers[h];
    const up = way.request(new URL(`/v1/messages${search}`, upstream), {method: 'POST', headers, timeout: SILENCE}, answer => {
        if (res.headersSent) return void answer.destroy();
        // so that the page can tell a trouble of Anthropic's from one on the way there
        const back = {'cache-control': 'no-store', 'x-sourhouse-from': 'anthropic'};
        for (const [k, v] of Object.entries(answer.headers)) if (BACK.test(k)) back[k] = v;
        res.writeHead(answer.statusCode, back);
        res.flushHeaders();
        // half an answer has to look like one: cut off, not finished
        answer.on('error', () => res.destroy());
        const count = meter(answer.headers['content-type'], spent.add);
        answer.on('data', count.hear);
        answer.on('close', count.end);
        answer.pipe(res);
    });
    up.on('timeout', () => up.destroy(new Error('silence')));
    up.on('error', () => { if (!res.destroyed && !res.writableEnded) fail(res, 502, 'api_error', 'the server cannot reach Anthropic'); });
    // whoever stops or goes away does not pay for the rest of the answer
    res.on('close', () => up.destroy());
    let size = 0;
    req.on('data', piece => {
        if ((size += piece.length) <= LARGEST || res.headersSent) return;
        fail(res, 413, 'request_too_large', 'the request is too large');
        up.destroy();
    });
    req.pipe(up);
}

const server = http.createServer((req, res) => {
    let url;
    try {
        url = new URL(req.url, 'http://x');
    } catch {
        return fail(res, 400, 'invalid_request_error', 'what a strange address');
    }
    // whatever stands before it is the folder the page lies in
    const {search} = url, path = /\/api(\/.*)$/.exec(url.pathname)?.[1], what = `${req.method} ${path}`;
    const broken = e => {
        if (e instanceof Refusal) return fail(res, e.status, e.type, e.message, e.more);
        // whoever asked has gone away
        if (req.destroyed && !req.complete) return void res.destroy();
        console.error('could not be done:', e.code ?? e.name);
        fail(res, 500, 'api_error', 'the server could not do that');
    };
    if (pages && path === undefined) return void pages(req, res, url.pathname).catch(broken);
    // for whatever watches over the service; it says nothing about it
    if (what === 'GET /health') return json(res, 200, {status: 'ok'});
    // these two are opened like a page, from here and from the provider's page: state, nonce and the cookie watch over them
    if (login && what === 'GET /login' && (!HOST || req.headers.host === HOST)) return void login.start(req, res).catch(broken);
    if (login && what === 'GET /callback' && (!HOST || req.headers.host === HOST)) return void login.back(req, res, url).catch(broken);
    if (!own(req)) return fail(res, 403, 'permission_error', 'only the page itself may ask here');
    const user = login ? login.who(req, res) : ANYBODY;
    if (what === 'GET /status') return state(res, user);
    if (login && what === 'POST /logout') return void login.end(req, res).then(() => state(res, null), broken);
    const allowed = (it, project) => {
        if (may(user, it, project)) return true;
        if (user) fail(res, 403, 'permission_error', 'that is not yours');
        else fail(res, 401, 'login_required', 'please sign in');
        return false;
    };
    if (what === 'PUT /key') return void (allowed('change-key') && store(req, res, user).catch(broken));
    if (what === 'DELETE /key') return void (allowed('change-key') && keep('', user).then(() => state(res, user), broken));
    if (what === 'PUT /limit') return void (allowed('change-key') && limit(req, res, user).catch(broken));
    if (what === 'POST /v1/messages' && (search === '' || search === '?beta=true')) return void (allowed('ask') && ask(req, res, search));
    // nobody who may not see the houses learns that there are any
    if (projects && what === 'GET /sets') return void (allowed('sets') && readSets(join(SH_DATA, 'sets')).then(sets => json(res, 200, {sets}), broken));
    if (packages && /^\/models(\/|$)/.test(path) && search === '') {
        return void (allowed('models') && packages(user, req.method, path, req, res).then(known => { if (!known) fail(res, 404, 'not_found_error', 'there is nothing here'); }, broken));
    }
    if (projects && /^\/(projects|assets|events)(\/|$)/.test(path) && search === '') {
        return void (allowed('list') && projects.handle(user, req.method, path, req, res).then(known => { if (!known) fail(res, 404, 'not_found_error', 'there is nothing here'); }, broken));
    }
    fail(res, 404, 'not_found_error', 'there is nothing here');
});
// photos over a slow line take their time
server.requestTimeout = SILENCE;
server.listen(Number(SH_PORT), SH_LISTEN, () => console.log(`listening on ${SH_LISTEN}:${server.address().port}, ${key ? 'with' : 'without'} a key, ${LOGIN ? 'with a login' : 'NO LOGIN: whoever reaches this may use it'}`));
