// The page, delivered under an address of its own that never changes: what a browser keeps (houses, settings) hangs on it, and is there after
// every update. As in server/pages.mjs the files are listed once, and an address is a name to look up in that list, never a path.
import {readdirSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {extname, join} from 'node:path';

export const SCHEME = 'sourhouse', ORIGIN = `${SCHEME}://app`;
const TYPES = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
    '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.wasm': 'application/wasm', '.ttf': 'font/ttf', '.bcmap': 'application/octet-stream',
};
/** Nothing from anywhere else, and no way out: what the page asks for goes through this address too (server.mjs). Models and fonts are unpacked into blobs. */
export const POLICY = [
    "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self' data: blob:",
    "connect-src 'self' data: blob:", "worker-src 'self' blob:", "manifest-src 'self'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join('; ');

export function makePages(folder) {
    const files = new Map();
    const list = dir => {
        for (const e of readdirSync(join(folder, dir), {withFileTypes: true})) {
            if (e.isDirectory()) list(`${dir}${e.name}/`);
            else files.set(dir + e.name, join(folder, dir, e.name));
        }
    };
    list('');
    if (!files.has('index.html')) throw new Error(`there is no page in ${folder}: npm run desktop makes it`);
    return async function send(pathname) {
        const name = pathname === '/' ? 'index.html' : pathname.slice(1).replaceAll('%20', ' '), path = files.get(name);
        if (!path) return new Response('there is nothing here\n', {status: 404, headers: {'content-type': 'text/plain; charset=utf-8'}});
        return new Response(await readFile(path), {headers: {
            'content-type': TYPES[extname(name)] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff', 'content-security-policy': POLICY, 'referrer-policy': 'no-referrer',
            'cache-control': name.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
        }});
    };
}
