// Optional. Keeps the Anthropic key once for every device, instead of one copy in every browser. No dependencies, Node 20 or later.
// The key comes in and never goes out again: the browser sends its requests here, this adds the key and passes them on to Anthropic.
// How to install it behind a web server: README.md in this folder.
import {chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import {join} from 'node:path';

const {SH_PORT = '5274', SH_LISTEN = '127.0.0.1', SH_DATA = '', SH_HOST = '', SH_UPSTREAM = 'https://api.anthropic.com'} = process.env;
if (!SH_DATA) {
    console.error('SH_DATA is missing: the folder things are kept in');
    process.exit(1);
}
const KEY_FILE = join(SH_DATA, 'anthropic-key');
/** what Anthropic takes in one request; and a silence longer than any its answers have (ms) */
const LARGEST = 32 * 1024 * 1024, SILENCE = 10 * 60_000;
const upstream = new URL(SH_UPSTREAM), way = upstream.protocol === 'http:' ? http : https;
/** what an answer needs besides its body; nothing else of the exchange is anybody's business */
const BACK = /^(content-type|request-id|retry-after|retry-after-ms|x-should-retry|anthropic-ratelimit-.*)$/;

let key = '';
try {
    key = readFileSync(KEY_FILE, 'utf8').trim();
} catch (e) {
    if (e.code !== 'ENOENT') throw e;
}
function keep(next) {
    mkdirSync(SH_DATA, {recursive: true, mode: 0o700});
    if (next) {
        // whole or not at all, and never readable for others, not even for a moment
        writeFileSync(`${KEY_FILE}.new`, next, {mode: 0o600});
        chmodSync(`${KEY_FILE}.new`, 0o600);
        renameSync(`${KEY_FILE}.new`, KEY_FILE);
    } else rmSync(KEY_FILE, {force: true});
    key = next;
}

function json(res, status, body) {
    if (res.headersSent) return void res.destroy();
    // a body that is not read to its end must not be taken for the next request
    res.writeHead(status, {'content-type': 'application/json', 'cache-control': 'no-store', ...(status >= 400 ? {connection: 'close'} : {})});
    res.end(JSON.stringify(body));
}
/** in Anthropic's form, so that the page reads both alike */
const fail = (res, status, type, message) => json(res, status, {type: 'error', error: {type, message}});
const state = res => json(res, 200, {service: 'sourhouse', key: key !== '', ends: key.slice(-4)});

/**
 * There is no login. But a page of somebody else, open in the same browser, must not get at it: it cannot send this header
 * without asking first, and nobody answers that; and the browser says itself where a request comes from.
 */
function own(req) {
    const {host = '', origin, 'sec-fetch-site': site} = req.headers;
    if (req.headers['x-sourhouse'] !== '1' || (site && site !== 'same-origin') || (SH_HOST && host !== SH_HOST)) return false;
    if (origin === undefined) return true;
    try {
        return new URL(origin).host === host;
    } catch {
        return false;
    }
}

async function store(req, res) {
    let text = '';
    for await (const piece of req.setEncoding('utf8')) if ((text += piece).length > 2000) return fail(res, 413, 'request_too_large', 'too long for a key');
    let next;
    try {
        next = JSON.parse(text).key;
    } catch { /* said below */ }
    if (typeof next !== 'string' || !/^[\x21-\x7e]{20,400}$/.test(next)) return fail(res, 400, 'invalid_request_error', 'that is no key');
    keep(next);
    state(res);
}

function ask(req, res, search) {
    if (!key) return fail(res, 401, 'authentication_error', 'there is no key on the server');
    if (Number(req.headers['content-length'] ?? 0) > LARGEST) return fail(res, 413, 'request_too_large', 'the request is too large');
    const headers = {'x-api-key': key, 'accept-encoding': 'identity'};
    for (const h of ['content-type', 'content-length', 'anthropic-version', 'anthropic-beta', 'accept']) if (req.headers[h]) headers[h] = req.headers[h];
    const up = way.request(new URL(`/v1/messages${search}`, upstream), {method: 'POST', headers, timeout: SILENCE}, answer => {
        if (res.headersSent) return void answer.destroy();
        const back = {'cache-control': 'no-store'};
        for (const [k, v] of Object.entries(answer.headers)) if (BACK.test(k)) back[k] = v;
        res.writeHead(answer.statusCode, back);
        res.flushHeaders();
        // half an answer has to look like one: cut off, not finished
        answer.on('error', () => res.destroy());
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
    if (!own(req)) return fail(res, 403, 'permission_error', 'only the page itself may ask here');
    const broken = e => {
        console.error('could not be written:', e.code ?? e.name);
        fail(res, 500, 'api_error', 'the server could not keep that');
    };
    if (what === 'GET /status') return state(res);
    if (what === 'PUT /key') return void store(req, res).catch(broken);
    if (what === 'DELETE /key') {
        try {
            keep('');
            return state(res);
        } catch (e) {
            return broken(e);
        }
    }
    if (what === 'POST /v1/messages' && (search === '' || search === '?beta=true')) return ask(req, res, search);
    fail(res, 404, 'not_found_error', 'there is nothing here');
});
// photos over a slow line take their time
server.requestTimeout = SILENCE;
server.listen(Number(SH_PORT), SH_LISTEN, () => console.log(`listening on ${SH_LISTEN}:${server.address().port}, ${key ? 'with' : 'without'} a key`));
