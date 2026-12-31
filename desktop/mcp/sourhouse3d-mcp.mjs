#!/usr/bin/env node
// The go-between for AI programs that can only start a command and talk to it line by line (MCP over stdio): every line goes to the SourHouse3D that is open
// on this computer, and its answer comes back as a line. It knows nothing of houses or tools. One file without packages, for any Node from 18 on; it lies in
// SourHouse3D-<version>.mcpb (desktop/scripts/mcpb.mjs) and in the folder of the application (docs/mcp.md).
//   SOURHOUSE_KEY      the key SourHouse3D has shown once
//   SOURHOUSE_ADDRESS  only if it is not to be found by itself, e.g. http://127.0.0.1:28350/mcp
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';

const KEY = (process.env.SOURHOUSE_KEY ?? '').trim(), {platform, env} = process;
const FOLDER = env.SOURHOUSE_FOLDER || join(platform === 'win32' ? env.APPDATA || join(homedir(), 'AppData/Roaming') : platform === 'darwin' ? join(homedir(), 'Library/Application Support') : env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'SourHouse3D');
const readJson = file => {
    try {
        return JSON.parse(readFileSync(file, 'utf8')) ?? {};
    } catch {
        return {};
    }
};
/** looked up each time: SourHouse3D may have had to take another port meanwhile */
const address = () => env.SOURHOUSE_ADDRESS || `http://127.0.0.1:${Number(readJson(join(FOLDER, 'mcp.json')).port) || 28350}/mcp`;

const AWAY = 'SourHouse3D is not open on this computer, or its access for AI programs is switched off. Ask the person to open SourHouse3D and to switch it on under "File > Your own AI program", then try again.';
const NO_KEY = 'The key is missing. SourHouse3D makes one under "File > Your own AI program"; it belongs into the settings of this program (SOURHOUSE_KEY).';

/**
 * Many programs ask only once, at their own start, what there is to be used. If SourHouse3D is not open then, they would do without it until they are started
 * again. So the last answers to these questions are kept (names and descriptions of tools, nothing of a house) and given in its place.
 */
const FIRST = ['initialize', 'server/discover', 'tools/list'];
const MEMORY = join(FOLDER, `mcp-tools-${createHash('sha256').update(`tools ${KEY}`).digest('hex').slice(0, 12)}.json`);
const seen = readJson(MEMORY);

const out = message => void process.stdout.write(`${JSON.stringify(message)}\n`);
const running = new Map();
let version = '', watch = null;

/** what a program is told that asks for something nobody can answer; a tool that failed is an answer the model gets to read */
function sorry(q, text, code = -32000) {
    if (q.id === undefined) return;
    out({jsonrpc: '2.0', id: q.id, ...(q.method === 'tools/call' ? {result: {...(era(q) >= '2026' ? {resultType: 'complete'} : {}), content: [{type: 'text', text}], isError: true}} : {error: {code, message: text}})});
}
const era = q => q.params?._meta?.['io.modelcontextprotocol/protocolVersion'] ?? version;

function instead(q) {
    if (q.method === 'ping') return out({jsonrpc: '2.0', id: q.id, result: {}});
    if (!FIRST.includes(q.method) || (q.method === 'server/discover' && !seen[q.method])) return sorry(q, AWAY, q.method === 'server/discover' ? -32601 : undefined);
    const first = {protocolVersion: '2025-06-18', capabilities: {tools: {listChanged: true}}, serverInfo: {name: 'SourHouse3D', version: '0'}, instructions: AWAY};
    const result = q.method === 'initialize' ? {...first, ...seen.initialize, ...(q.params?.protocolVersion ? {protocolVersion: q.params.protocolVersion} : {})} : seen[q.method] ?? {tools: []};
    if (q.method === 'initialize') version = result.protocolVersion;
    out({jsonrpc: '2.0', id: q.id, result});
    // once it is there, the program is told to ask again
    watch ??= setInterval(async () => {
        try {
            await fetch(address(), {method: 'GET', signal: AbortSignal.timeout(2000)});
        } catch {
            return;
        }
        clearInterval(watch);
        watch = null;
        out({jsonrpc: '2.0', method: 'notifications/tools/list_changed'});
    }, 4000);
}

const headerSafe = x => (/^[\x21-\x7e]([\x20-\x7e]*[\x21-\x7e])?$/.test(x) && !/^=\?base64\?.*\?=$/.test(x) ? x : `=?base64?${Buffer.from(x).toString('base64')}?=`);
/** an answer is one piece of JSON, or the same in the wrapping of an event stream */
function unwrap(text, type) {
    if (!text.trim()) return [];
    if (!type.includes('event-stream')) return [JSON.parse(text)];
    return text.split(/\r?\n\r?\n/).map(e => e.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5)).join('\n')).filter(d => d.trim()).map(d => JSON.parse(d));
}

async function pass(q) {
    if (q.method === 'notifications/cancelled') return running.get(q.params?.requestId)?.abort();
    if (!KEY) return sorry(q, NO_KEY);
    const stop = new AbortController(), v = era(q), name = q.params?.name ?? q.params?.uri;
    if (q.id !== undefined) running.set(q.id, stop);
    try {
        let r, text;
        try {
            r = await fetch(address(), {method: 'POST', redirect: 'error', signal: stop.signal, body: JSON.stringify(q), headers: {
                authorization: `Bearer ${KEY}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream',
                ...(v && q.method !== 'initialize' ? {'mcp-protocol-version': v} : {}), ...(q.method ? {'mcp-method': q.method} : {}), ...(typeof name === 'string' ? {'mcp-name': headerSafe(name)} : {}),
            }});
            text = await r.text();
        } catch {
            if (!stop.signal.aborted && q.id !== undefined) instead(q);
            return;
        }
        if (q.id === undefined) return;
        const answers = unwrap(text, r.headers.get('content-type') ?? ''), mine = answers.find(a => a.id === q.id);
        // refused at the door: that names no question
        if (!mine) return sorry(q, answers[0]?.error?.message ?? `SourHouse3D answered with ${r.status}.`);
        if (mine.result && q.method === 'initialize') {
            version = mine.result.protocolVersion ?? '';
            mine.result.capabilities = {...mine.result.capabilities, tools: {...mine.result.capabilities?.tools, listChanged: true}};
        }
        if (mine.result && FIRST.includes(q.method) && !q.params?.cursor && JSON.stringify(seen[q.method]) !== JSON.stringify(mine.result)) {
            seen[q.method] = mine.result;
            try {
                writeFileSync(MEMORY, JSON.stringify(seen), {mode: 0o600});
            } catch { /* then it is not remembered */ }
        }
        for (const a of answers) out(a);
    } catch {
        sorry(q, 'SourHouse3D gave an answer that cannot be read.');
    } finally {
        running.delete(q.id);
    }
}

if (!KEY) console.error(NO_KEY);
createInterface({input: process.stdin}).on('line', line => {
    if (!line.trim()) return;
    let q;
    try {
        q = JSON.parse(line);
    } catch {
        return out({jsonrpc: '2.0', id: null, error: {code: -32700, message: 'This line is not JSON.'}});
    }
    // older programs may send several at once
    for (const one of [q].flat()) if (one && typeof one === 'object') void pass(one);
}).on('close', () => process.exit(0));
