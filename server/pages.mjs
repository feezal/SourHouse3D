// The page itself, for whoever has no web server in front (SH_WWW). The files are listed once, at the start, and only what is in that
// list is ever opened: an address is a name to look up here, never a path.
import {createHash} from 'node:crypto';
import {readdirSync, readFileSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {isIP} from 'node:net';
import {extname, join} from 'node:path';
import {promisify} from 'node:util';
import {gzip} from 'node:zlib';

const TYPES = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.wasm': 'application/wasm', '.ttf': 'font/ttf',
};
const SMALLER = new Set(['.html', '.js', '.mjs', '.css', '.json', '.txt', '.svg', '.wasm', '.ttf']);
const pack = promisify(gzip);

/** @param www the folder `npm run build` makes; @param folder where the page lies on its host, with a slash at both ends */
export function makePages(www, folder = '/') {
    const files = new Map();
    const list = dir => {
        for (const e of readdirSync(join(www, dir), {withFileTypes: true})) {
            const name = dir + e.name;
            if (e.name.startsWith('.')) continue;
            if (e.isDirectory()) list(`${name}/`);
            else if (e.isFile()) {
                const path = join(www, name), type = extname(name), etag = `"${createHash('sha256').update(readFileSync(path)).digest('base64url').slice(0, 22)}"`;
                files.set(name, {path, etag, type: TYPES[type] ?? 'application/octet-stream', small: SMALLER.has(type), packed: null});
            }
        }
    };
    list('');
    if (!files.has('index.html')) throw new Error('there is no index.html');

    return async function send(req, res, pathname) {
        // some web servers cut the folder off before they pass a request on, others do not
        const name = pathname.startsWith(folder) ? pathname.slice(folder.length) : pathname.slice(1), f = files.get(name || 'index.html');
        const say = (status, text, more) => {
            res.writeHead(status, {'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(status === 405 ? {connection: 'close'} : {}), ...more});
            res.end(req.method === 'HEAD' ? undefined : `${text}\n`);
        };
        if (req.method !== 'GET' && req.method !== 'HEAD') return say(405, 'only for reading', {allow: 'GET, HEAD'});
        if (!f) return say(404, 'there is nothing here');
        const zip = f.small && /\bgzip\b/.test(req.headers['accept-encoding'] ?? ''), etag = zip ? f.etag.replace(/"$/, '-gz"') : f.etag;
        const headers = {
            // names in assets/ contain a checksum, they never change; everything else is asked for every time
            'cache-control': name.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
            etag, 'x-content-type-options': 'nosniff', ...(f.small ? {vary: 'accept-encoding'} : {}),
        };
        if ((req.headers['if-none-match'] ?? '').split(',').some(t => t.trim().replace(/^W\//, '') === etag)) {
            res.writeHead(304, headers);
            return void res.end();
        }
        const body = zip ? await (f.packed ??= readFile(f.path).then(b => pack(b)).catch(e => {
            f.packed = null;
            throw e;
        })) : await readFile(f.path);
        res.writeHead(200, {...headers, 'content-type': f.type, 'content-length': body.length, ...(zip ? {'content-encoding': 'gzip'} : {})});
        res.end(req.method === 'HEAD' ? undefined : body);
    };
}

/**
 * Without SH_URL nobody has said what this server is called. A page elsewhere can point a name of its own at this machine and would then count as
 * our page (DNS rebinding), so only names that nobody can register on the internet are taken: addresses, and those of a home network.
 */
export function homely(host = '') {
    const name = host.replace(/:\d+$/, '').replace(/^\[(.*)\]$/, '$1').toLowerCase();
    return isIP(name) !== 0 || /^[a-z0-9_-]+$/.test(name) || /\.(localhost|local|lan|internal|home\.arpa)$/.test(name);
}
