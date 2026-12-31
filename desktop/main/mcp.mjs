// The door for a person's own AI program (MCP): an address on this computer only, closed unless somebody opens it in the settings. Here are the port, the
// keys and the checks; what is behind it, the MCP server itself, runs in the page, where the house is (src/mcp, and contract.ts for what goes to and fro).
//  - whoever knocks needs a key of its own. Of a key only a checksum is kept, it is shown once, and nothing here ever writes one to the log;
//  - a web page in the person's browser reaches this address too, also under a name that was bent to it: so `Host` has to be ours and `Origin` nobody's.
import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {readJson, writeJson} from './store.mjs';

/** Nobody has registered these, and no system gives them away by itself: those begin at 32768. The first one that is free is kept from then on. */
export const PORTS = Array.from({length: 10}, (_, i) => 28350 + i);
/** as in src/mcp/contract.ts */
export const PATH = '/mcp', LONGEST = 55_000, LARGEST = 4 * 1024 * 1024;
const AT_ONCE = 8, FOR_THE_PAGE = 15_000, MOST = 40;
/** what the page gets of a request; the key is not among it */
const ON = /^(accept|content-type|last-event-id|mcp-[a-z0-9-]+)$/, BACK = /^(content-type|allow|mcp-[a-z0-9-]+)$/;

const sum = key => createHash('sha256').update(key).digest();
const cleanName = x => (typeof x === 'string' ? x : '').replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, 60);
const checked = o => ({...(cleanName(o?.name) ? {name: cleanName(o.name)} : {}), ...(['read', 'change'].includes(o?.may) ? {may: o.may} : {}), ...(['full', 'short'].includes(o?.set) ? {set: o.set} : {})});

/**
 * An answer from here instead of from the page, in the words of MCP, so that the model learns what is the matter and can tell the person. A tool that
 * failed is an answer like any other (most programs show that to the model); everything else is a fault.
 */
export function excuse(status, text, body = '', version = '') {
    let q = null;
    try {
        q = JSON.parse(body);
    } catch { /* not JSON: then there is nothing to refer to */ }
    const id = ['string', 'number'].includes(typeof q?.id) ? q.id : null, tool = id !== null && q.method === 'tools/call';
    return {status: tool ? 200 : status, headers: {'content-type': 'application/json'}, body: JSON.stringify({jsonrpc: '2.0', id,
        ...(tool ? {result: {...(version >= '2026' ? {resultType: 'complete'} : {}), content: [{type: 'text', text}], isError: true}} : {error: {code: -32000, message: text}})})};
}

/**
 * @param o.folder   where the settings lie
 * @param o.toPage   hands a request to the page
 * @param o.gone     tells the page that nobody waits for that one any more
 * @param o.closed   why nothing can be answered just now, whatever the page says; '' = it can
 * @param o.between  where the go-between lies
 * @param o.opened   the address is there: whoever needs the go-between shall find it
 * @param o.busy     true with the first request that is waiting, false after the last
 */
export function makeMcp(o) {
    const file = join(o.folder, 'mcp.json'), kept = readJson(file), longest = o.longest ?? LONGEST, patience = o.patience ?? FOR_THE_PAGE, ports = o.ports ?? PORTS;
    let on = kept.on === true, port = Number.isInteger(kept.port) && kept.port > 1023 && kept.port < 65536 ? kept.port : 0;
    let programs = (Array.isArray(kept.programs) ? kept.programs : []).filter(p => p && typeof p.id === 'string' && /^[0-9a-f]{64}$/.test(p.sum))
        .map(p => ({id: p.id, name: 'MCP', may: 'read', set: 'full', ...checked(p), sum: p.sum, last: Number(p.last) || 0}));
    let server = null, error = '', up = false, count = 0, again, later;
    /** requests the page has, by their number, and those that wait for a page */
    const waiting = new Map(), forPage = new Set();

    const keep = () => {
        clearTimeout(later);
        later = undefined;
        try {
            writeJson(file, {on, port, programs});
        } catch (e) {
            console.error('the settings of MCP could not be kept:', e.code ?? e.name);
        }
    };
    const state = () => ({on, port: server ? port : 0, error, between: o.between ?? '', programs: programs.map(({id, name, may, set, last}) => ({id, name, may, set, last}))});

    // ---- one request

    const knows = header => {
        const key = /^Bearer +(\S{1,200})$/i.exec(header ?? '')?.[1];
        if (!key) return null;
        const it = sum(key);
        return programs.find(p => timingSafeEqual(Buffer.from(p.sum, 'hex'), it)) ?? null;
    };
    const ours = (host = '') => [`127.0.0.1:${port}`, `localhost:${port}`].includes(host.toLowerCase());
    const send = (res, {status, headers = {}, body = ''}) => {
        if (res.destroyed || res.headersSent) return;
        const bytes = Buffer.from(body);
        res.writeHead(status, {...headers, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-length': bytes.length});
        res.end(bytes);
    };
    const read = req => new Promise((go, no) => {
        const parts = [];
        let size = 0;
        req.on('data', d => {
            size += d.length;
            if (size > LARGEST) {
                req.pause();
                no(new Error('large'));
            } else parts.push(d);
        });
        req.on('end', () => go(Buffer.concat(parts).toString()));
        req.on('error', no);
        req.on('close', () => no(new Error('gone')));
    });
    /** right after the start, and when the page is loaded anew */
    const page = () => (up ? Promise.resolve(true) : new Promise(go => {
        const done = there => {
            clearTimeout(timer);
            forPage.delete(done);
            go(there);
        };
        const timer = setTimeout(() => done(false), patience);
        forPage.add(done);
    }));

    async function answer(req, res) {
        const refuse = (status, text, headers) => {
            // the rest of what is being sent is not wanted: without this the connection would stay open for it
            if (!req.complete) res.once('finish', () => req.destroy());
            const it = excuse(status, text);
            send(res, {...it, headers: {...it.headers, ...headers, ...(req.complete ? {} : {connection: 'close'})}});
        };
        if (!ours(req.headers.host)) return refuse(403, 'This address is for programs on this computer only.');
        const from = req.headers.origin;
        if (from !== undefined && !(URL.canParse(from) && new URL(from).protocol === 'http:' && ours(new URL(from).host))) return refuse(403, 'Web pages may not ask here.');
        if (new URL(req.url, 'http://x').pathname !== PATH) return refuse(404, `There is nothing here. The address ends in ${PATH}.`);
        const who = knows(req.headers.authorization);
        if (!who) return refuse(401, 'SourHouse3D does not know this key. A new one is made in SourHouse3D under "File > Your own AI program".', {'www-authenticate': 'Bearer'});
        // the older way of keeping a line open for news: there are none, every answer is whole
        if (req.method !== 'POST') return refuse(405, 'Only POST is answered.', {allow: 'POST'});
        if (Number(req.headers['content-length']) > LARGEST) return refuse(413, 'The request is too large.');
        if (count >= AT_ONCE) return refuse(429, 'Too many requests at the same time.', {'retry-after': '1'});
        count++;
        if (count === 1) o.busy?.(true);
        try {
            let body;
            try {
                body = await read(req);
            } catch (e) {
                if (e.message === 'large') refuse(413, 'The request is too large.');
                return;
            }
            who.last = Date.now();
            later ??= setTimeout(keep, 60_000).unref();
            const version = String(req.headers['mcp-protocol-version'] ?? ''), sorry = (status, text) => send(res, excuse(status, text, body, version));
            const there = await page(), shut = o.closed?.();
            if (shut) return sorry(503, shut);
            if (!there) return sorry(503, 'SourHouse3D is still starting, or shows a message the person has to answer first. Try again in a moment.');
            // it may have been taken away, or may no longer change anything, while the page was loading
            const now = programs.find(p => p === who);
            if (!now) return refuse(401, 'SourHouse3D no longer knows this key.');
            const id = randomBytes(12).toString('hex'), headers = Object.fromEntries(Object.entries(req.headers).filter(([k, v]) => ON.test(k) && typeof v === 'string'));
            await new Promise(done => {
                const end = it => {
                    clearTimeout(timer);
                    waiting.delete(id);
                    if (it) send(res, it);
                    done();
                };
                const timer = setTimeout(() => {
                    o.gone(id);
                    end(excuse(504, 'SourHouse3D did not answer in time. If this was a change it may have been made all the same: read the house before trying again.', body, version));
                }, longest);
                waiting.set(id, {program: who.id, end, sorry: text => end(excuse(503, text, body, version))});
                res.on('close', () => {
                    if (!waiting.has(id)) return;
                    o.gone(id);
                    end();
                });
                o.toPage({id, method: req.method, headers, body, program: {id: now.id, name: now.name, may: now.may, set: now.set}});
            });
        } finally {
            count--;
            if (!count) o.busy?.(false);
        }
    }
    const dropAll = (text, those = () => true) => {
        for (const [id, w] of waiting) if (those(w)) {
            o.gone(id);
            w.sorry(text);
        }
    };

    // ---- the port

    const listen = at => new Promise((go, no) => {
        const s = createServer({headersTimeout: 10_000, requestTimeout: 30_000, keepAliveTimeout: 5000, maxHeaderSize: 16 * 1024}, (req, res) => {
            answer(req, res).catch(e => {
                console.error('MCP:', e.name);
                send(res, excuse(500, 'Something went wrong in SourHouse3D.'));
            });
        });
        s.maxConnections = 64;
        s.once('error', no);
        s.listen({host: '127.0.0.1', port: at, exclusive: true}, () => {
            s.off('error', no);
            s.on('error', e => console.error('MCP:', e.code));
            go(s);
        });
    });
    /** `free`: nobody has written the address down yet, so any of ours will do. Otherwise it stays the one it was, or every program would have to be set up anew. */
    async function open(free) {
        clearTimeout(again);
        if (server || !on) return;
        const list = free || !port ? [...new Set([...(port ? [port] : []), ...ports])] : [port];
        for (const at of list) {
            try {
                const s = await listen(at);
                // switched off, or opened by somebody else, in the meantime
                if (!on || server) return void s.close();
                server = s;
                error = '';
                o.opened?.();
                if (port !== at) {
                    port = at;
                    keep();
                }
                return;
            } catch (e) {
                error = e.code === 'EADDRINUSE' || e.code === 'EACCES' ? 'taken' : 'failed';
            }
        }
        // whoever has it may go: a program that has just been started anew holds on to it for a moment
        again = setTimeout(() => void open(false), 5000);
        again.unref();
    }
    function shut() {
        clearTimeout(again);
        dropAll('SourHouse3D no longer answers programs: it was switched off there.');
        server?.close();
        server?.closeAllConnections();
        server = null;
        error = '';
    }

    return {
        get state() { return state(); },
        start: () => open(!programs.length),
        /** the program ends */
        stop() {
            if (later) keep();
            shut();
            for (const done of forPage) done(false);
        },
        /** the page has taken its place, and answers from now on */
        pageIsUp() {
            up = true;
            for (const done of forPage) done(true);
        },
        pageIsGone() {
            up = false;
            dropAll('SourHouse3D has loaded its page anew. If this was a change it may not have been made: read the house before trying again.');
        },
        answer(it) {
            const {id, status, headers, body} = it && typeof it === 'object' ? it : {}, w = waiting.get(id);
            if (!w || !Number.isInteger(status) || status < 200 || status > 599 || typeof body !== 'string') return;
            w.end({status, body, headers: Object.fromEntries(Object.entries(headers ?? {}).filter(([k, v]) => BACK.test(k) && typeof v === 'string' && /^[\x20-\x7e]*$/.test(v)))});
        },
        /** what the settings ask for */
        async ask(what, x) {
            if (what === 'on') {
                on = x === true;
                keep();
                if (on) await open(!programs.length);
                else shut();
            } else if (what === 'port') {
                // somebody else keeps the old one: the next that is free, and the programs have to be told
                if (on && !server) {
                    port = 0;
                    await open(true);
                }
            } else if (what === 'add') {
                if (programs.length >= MOST) throw new Error('too many programs');
                const key = `sh3d_${randomBytes(32).toString('base64url')}`, p = {id: randomBytes(6).toString('hex'), name: 'MCP', may: 'read', set: 'full', ...checked(x), sum: sum(key).toString('hex'), last: 0};
                programs.push(p);
                keep();
                return {key, state: state()};
            } else if (what === 'change') {
                const p = programs.find(q => q.id === x?.id);
                if (p) {
                    Object.assign(p, checked(x));
                    keep();
                }
            } else if (what === 'remove') {
                programs = programs.filter(p => p.id !== x);
                keep();
                dropAll('SourHouse3D no longer knows this key.', w => w.program === x);
            } else if (what !== 'state') throw new Error('nobody may ask that');
            return state();
        },
    };
}
