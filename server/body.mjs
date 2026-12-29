// What comes in and goes out, for all parts of the server.
export class Refusal extends Error {
    constructor(status, type, message, more = {}) {
        super(message);
        Object.assign(this, {status, type, more});
    }
}
export function json(res, status, body) {
    if (res.headersSent) return void res.destroy();
    // a body that is not read to its end must not be taken for the next request
    res.writeHead(status, {'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(status >= 400 ? {connection: 'close'} : {})});
    res.end(typeof body === 'string' ? body : JSON.stringify(body));
}
/** in Anthropic's form, so that the page reads both alike */
export const fail = (res, status, type, message, more = {}) => json(res, status, {type: 'error', error: {type, message}, ...more});

export async function bytes(req, most) {
    const large = () => new Refusal(413, 'request_too_large', 'that is too large');
    if (Number(req.headers['content-length'] ?? 0) > most) throw large();
    const pieces = [];
    let size = 0;
    for await (const p of req) {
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
