// What the page finds at `api/` beside itself. In a browser that is the optional server (server/server.mjs); here the application answers in its
// place, in the same words, so that the page needs to know no difference:
//  - without a server of one's own it keeps the assistant's key and sends the requests straight to Anthropic, with the key put in here;
//  - with one, everything is passed on to it. Its cookie stays in a session of its own, which the page cannot see either.
const LARGEST = 32 * 1024 * 1024;
export const KEY = /^[\x21-\x7e]{20,400}$/;
/** what an answer of Anthropic's needs besides its body, as in server/server.mjs */
const BACK = /^(content-type|request-id|retry-after|retry-after-ms|x-should-retry|anthropic-ratelimit-.*)$/;
const TO_MODEL = ['content-type', 'anthropic-version', 'anthropic-beta', 'accept'];
/** what of the page's request the server may hear, and what of its answer the page */
const ON = /^(accept|content-type|anthropic-(version|beta)|x-(sourhouse|device|base|have|token|replaces))$/, OFF = /^(set-cookie|content-encoding|content-length|transfer-encoding|connection|content-security-policy)$/;
const PASSED = /^\/(status|key|limit|logout|v1\/messages|projects|assets|models|events)(\/|$)/;
/** and what is only read there */
const READ = /^\/sets$/;

const json = (status, body) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json', 'cache-control': 'no-store'}});
const fail = (status, type, message) => json(status, {type: 'error', error: {type, message}});

/**
 * The address of a server as somebody types it, or why it is none. Unencrypted only where nobody on the internet can sit in between: this
 * machine, addresses and names of a home network.
 */
export function serverAddress(typed) {
    const text = String(typed).trim();
    let url;
    try {
        url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    } catch {
        return {why: 'address'};
    }
    if (!text || !['https:', 'http:'].includes(url.protocol) || url.username || url.password || !url.hostname) return {why: 'address'};
    if (url.protocol === 'http:' && !homely(url.hostname)) return {why: 'http'};
    return {base: `${url.origin}${url.pathname.replace(/(\/index\.html)?\/*$/, '/')}`};
}
function homely(name) {
    const n = name.replace(/^\[(.*)\]$/, '$1').toLowerCase();
    if (/^\d+\.\d+\.\d+\.\d+$/.test(n)) return /^(127|10|192\.168|169\.254|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(n);
    if (n.includes(':')) return /^(::1$|f[cd]|fe[89ab])/.test(n);
    return /^[a-z0-9_-]+$/.test(n) || /\.(localhost|local|lan|internal|home\.arpa)$/.test(n);
}

/**
 * @param o.keys    keys.mjs
 * @param o.server  the address of the own server, with a slash at its end, or ''
 * @param o.toServer, o.toModel  `fetch` of the session each belongs to
 * @param o.model   where Anthropic is
 */
export function makeApi(o) {
    const status = () => json(200, {service: 'sourhouse', login: false, user: null, projects: false, key: o.keys.there, ends: o.keys.ends, by: '', at: 0});

    async function ask(request) {
        const key = await o.keys.read();
        if (!key) return fail(401, 'authentication_error', 'there is no key');
        const body = await request.arrayBuffer();
        if (body.byteLength > LARGEST) return fail(413, 'request_too_large', 'the request is too large');
        const headers = {'x-api-key': key};
        for (const h of TO_MODEL) if (request.headers.has(h)) headers[h] = request.headers.get(h);
        let r;
        try {
            r = await o.toModel(`${o.model}/v1/messages${new URL(request.url).search}`, {method: 'POST', headers, body, credentials: 'omit', redirect: 'error', cache: 'no-store', signal: request.signal});
        } catch {
            return fail(502, 'api_error', 'the application cannot reach Anthropic');
        }
        const back = new Headers({'cache-control': 'no-store', 'x-sourhouse-from': 'anthropic'});
        for (const [k, v] of r.headers) if (BACK.test(k)) back.set(k, v);
        return new Response(r.body, {status: r.status, headers: back});
    }

    async function pass(request, path, search) {
        if (!PASSED.test(path) && !(READ.test(path) && request.method === 'GET')) return fail(404, 'not_found_error', 'there is nothing here');
        const headers = {origin: new URL(o.server).origin};
        for (const [k, v] of request.headers) if (ON.test(k)) headers[k] = v;
        const body = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer();
        let r;
        try {
            r = await o.toServer(`${o.server}api${path}${search}`, {method: request.method, headers, credentials: 'include', redirect: 'error', cache: 'no-store', signal: request.signal, ...(body?.byteLength ? {body} : {})});
        } catch {
            // the page takes that for "nobody there" and goes on with what it has
            return fail(502, 'api_error', 'the server cannot be reached');
        }
        const back = new Headers();
        for (const [k, v] of r.headers) if (!OFF.test(k)) back.append(k, v);
        return new Response([204, 205, 304].includes(r.status) ? null : r.body, {status: r.status, headers: back});
    }

    return async function answer(request) {
        const url = new URL(request.url), path = url.pathname.slice('/api'.length), what = `${request.method} ${path}`;
        if (o.server) return pass(request, path, url.search);
        if (what === 'GET /status') return status();
        if (what === 'PUT /key') {
            const {key} = await request.json().catch(() => ({}));
            // it is asked about where the system has no safe place, and may be left alone then
            if (typeof key !== 'string' || !KEY.test(key) || !(await o.keys.store(key))) return fail(400, 'invalid_request_error', 'the key was not stored');
            return status();
        }
        if (what === 'DELETE /key') {
            await o.keys.drop();
            return status();
        }
        if (what === 'POST /v1/messages' && ['', '?beta=true'].includes(url.search)) return ask(request);
        return fail(404, 'not_found_error', 'there is nothing here');
    };
}
