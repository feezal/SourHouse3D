// Everything real but the model and the provider of the login: the server of server/, and in front of it what nginx does in life.
import http from 'node:http';
import type {AddressInfo} from 'node:net';
import {provider, type Provider} from '../test/oidc-kit.ts';
import {backend, fakeModel, withLogin, type Asked, type Backend, type Play} from '../test/server-kit.ts';

export const words = (text: string): string => ([
    ['message_start', {message: {id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: {input_tokens: 10, output_tokens: 1}}}],
    ['content_block_start', {index: 0, content_block: {type: 'text', text: ''}}], ['content_block_delta', {index: 0, delta: {type: 'text_delta', text}}], ['content_block_stop', {index: 0}],
    ['message_delta', {delta: {stop_reason: 'end_turn', stop_sequence: null}, usage: {output_tokens: 5}}], ['message_stop', {}],
] as [string, object][]).map(([type, e]) => `event: ${type}\ndata: ${JSON.stringify({type, ...e})}\n\n`).join('');

export interface Site { url: string; asked: Asked[]; b: Backend; p: Provider;
    /** the server comes back after `b.stop(true)`, with what it had */
    again(): Promise<void>;
    stop(): Promise<void> }
/** `login`: one has to sign in, at the provider of oidc-kit */
export async function site(pages: string, login = false, play?: Play, more: Record<string, string> = {}): Promise<Site> {
    const m = await fakeModel(play ?? ((_, res) => { res.writeHead(200, {'content-type': 'text/event-stream'}); res.end(words('Hallo vom Server')); }));
    const page = new URL(pages);
    let b: Backend;
    const front = http.createServer((req, res) => {
        const api = req.url!.startsWith('/api/'), to = http.request({host: api ? '127.0.0.1' : page.hostname, port: api ? b.port : page.port, path: req.url, method: req.method, headers: api ? req.headers : {...req.headers, host: page.host}}, r => {
            res.writeHead(r.statusCode!, r.headers);
            r.pipe(res);
        });
        // nginx says so when the server is away
        to.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
        res.on('close', () => to.destroy());
        req.pipe(to);
    });
    await new Promise<void>(go => front.listen(0, go));
    const url = `http://localhost:${(front.address() as AddressInfo).port}`, p = await provider();
    const env = {SH_UPSTREAM: m.url, ...more, ...(login ? withLogin(p, url) : {})};
    b = await backend(env);
    return {url, asked: m.asked, get b() { return b; }, p, again: async () => { b = await backend(env, b.data); }, stop: async () => { front.closeAllConnections(); front.close(); m.stop(); p.stop(); await b.stop(); }};
}
