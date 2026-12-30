// What comes in and goes out, for all parts of the server.
export class Refusal extends Error {
    constructor(status, type, message, more = {}) {
        super(message);
        Object.assign(this, {status, type, more});
    }
}
/** So much of a body nobody wants is still taken in, and for so long. */
const REST = 40 * 1024 * 1024, PATIENCE = 30_000;
export function json(res, status, body) {
    if (res.headersSent) return void res.destroy();
    const {req} = res, text = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    // a body that is not read to its end must not be taken for the next request
    res.writeHead(status, {'content-type': 'application/json', 'content-length': text.length, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(status >= 400 ? {connection: 'close'} : {})});
    if (status < 400 || req.complete || req.destroyed || Number(req.headers['content-length'] ?? 0) > REST) return void res.end(text);
    // Closed while the other side is still sending, the line breaks there, and whoever is told to sign in learns only that
    // nobody can be reached. So the answer goes out at once and the line is closed when all has come.
    res.write(text);
    let size = 0;
    const over = () => { clearTimeout(late); res.end(); }, late = setTimeout(over, PATIENCE);
    req.on('data', p => { if ((size += p.length) > REST) over(); }).on('end', over).on('close', over).on('error', over).resume();
}
/** in Anthropic's form, so that the page reads both alike */
export const fail = (res, status, type, message, more = {}) => json(res, status, {type: 'error', error: {type, message}, ...more});

export async function bytes(req, most) {
    const large = () => new Refusal(413, 'request_too_large', 'that is too large');
    if (Number(req.headers['content-length'] ?? 0) > most) throw large();
    const pieces = [];
    let size = 0;
    // one left early must stay open for the answer
    for await (const p of req.iterator({destroyOnReturn: false})) {
        if ((size += p.length) > most) throw large();
        pieces.push(p);
    }
    return Buffer.concat(pieces);
}
export async function data(req, most) {
    const text = (await bytes(req, most)).toString('utf8');
    let it;
    try {
        it = JSON.parse(text);
    } catch { /* said below */ }
    if (typeof it !== 'object' || it === null || Array.isArray(it)) throw new Refusal(400, 'invalid_request_error', 'that is no JSON object');
    return it;
}
