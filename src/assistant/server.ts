// The optional server (server/server.mjs) that keeps the key for all devices. Where the page is only a folder of files there is
// none, and the key stays in the browser.
export interface KeyServer {
    /** where the model is asked through it */
    base: string;
    /** it has a key */
    key: boolean;
    /** the key's last characters, to tell it from others */
    ends: string;
}
/** tells the server that it is this page that asks: other pages cannot send it */
export const OURS = {'x-sourhouse': '1'};

/** undefined: not asked yet, or nobody could be reached */
let known: KeyServer | null | undefined;
let asking: Promise<KeyServer | null> | null = null;
const base = (): string => new URL('api', document.baseURI).href;

async function request(path: string, init: RequestInit = {}): Promise<KeyServer | null> {
    const r = await fetch(`${base()}/${path}`, {...init, headers: {...OURS, ...init.headers as Record<string, string>}, cache: 'no-store'});
    // a web server without it says 404, or answers everything with the page
    const said = r.ok && r.headers.get('content-type')?.includes('json') ? await r.json() as {service?: unknown; key?: unknown; ends?: unknown} : null;
    if (said?.service !== 'sourhouse') {
        if (init.method || r.status >= 500) throw new Error(`the server said ${r.status}`);
        return null;
    }
    return {base: base(), key: said.key === true, ends: typeof said.ends === 'string' ? said.ends : ''};
}
export const knownServer = (): KeyServer | null | undefined => known;
/** Is there one? Asked once, and again with `anew`. */
export async function findServer(anew = false): Promise<KeyServer | null> {
    if (typeof location === 'undefined' || !/^https?:$/.test(location.protocol)) return known = null;
    if (known !== undefined && !anew) return known;
    try {
        return known = await (asking ??= request('status'));
    } catch {
        return known ?? null;
    } finally {
        asking = null;
    }
}
export async function storeKey(key: string): Promise<KeyServer | null> {
    return known = await request('key', {method: 'PUT', headers: {'content-type': 'application/json'}, body: JSON.stringify({key})});
}
export async function removeKey(): Promise<KeyServer | null> {
    return known = await request('key', {method: 'DELETE'});
}
