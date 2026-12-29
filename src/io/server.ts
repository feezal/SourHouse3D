// The optional server (server/server.mjs) that keeps things for all devices, and who is signed in there. Where the page is only a
// folder of files there is none, and everything stays in the browser.
import {newId} from '../model/doc.ts';

export interface Person { id: string; name: string }
export interface Server {
    /** where it is, without a slash at the end; the model is asked through it too */
    base: string;
    /** one has to sign in there */
    login: boolean;
    user: Person | null;
    /** it keeps houses, and this person may see them */
    projects: boolean;
    /** it has an Anthropic key; the last characters, to tell it from others; who put it there or took it away, and when */
    key: boolean;
    ends: string;
    by: string;
    at: number;
    /** what its key was used for in this month and where to stop, in dollars (0: nowhere); undefined: an older one, or not signed in */
    spent?: {limit: number; usd: number};
}
/** tells the server that it is this page that asks: other pages cannot send it */
export const OURS = {'x-sourhouse': '1'};

/** undefined: not asked yet, or nobody could be reached */
let known: Server | null | undefined;
let asking: Promise<Server | null> | null = null;
const listeners = new Set<() => void>();
const base = (): string => new URL('api', document.baseURI).href;

function learn(s: Server | null): Server | null {
    if (JSON.stringify(s) !== JSON.stringify(known)) {
        known = s;
        for (const fn of listeners) fn();
    }
    return s;
}
export const knownServer = (): Server | null | undefined => known;
/** Told when something about it has changed: it was found, the key, who is signed in. */
export function onServer(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
}
/** signed in, or nobody asks for it */
export const letIn = (s: Server | null | undefined): s is Server => Boolean(s && (!s.login || s.user));

/** The session is over, whoever noticed it. */
export function signedOut(): void {
    if (known?.user) learn({...known, user: null, projects: false, key: false, ends: '', spent: undefined});
}
/** nobody answered */
export class Unreachable extends Error {}
/** This device, so that the server can say where somebody worked last. No name and no trace of the machine, just a number. */
let device = '';
export function thisDevice(): string {
    if (device) return device;
    try {
        device = localStorage.getItem('sh.device') ?? '';
        if (!device) localStorage.setItem('sh.device', device = newId('device'));
    } catch {
        device ||= newId('device');
    }
    return device;
}
/** What sort of device this is, to tell two houses of the same name apart in the list. */
export function kindOfDevice(): 'iPhone' | 'iPad' | 'Android' | 'Computer' {
    const {userAgent: is, maxTouchPoints: fingers} = navigator;
    // an iPad says it is a Mac
    return is.includes('iPhone') ? 'iPhone' : is.includes('iPad') || (is.includes('Macintosh') && fingers > 1) ? 'iPad' : is.includes('Android') ? 'Android' : 'Computer';
}
/** A question to the server. Throws `Unreachable` when nobody answers in time; whoever is not signed in any more is noticed. */
export async function call(path: string, init: RequestInit = {}, patience = 30_000): Promise<Response> {
    let r: Response;
    try {
        r = await fetch(`${base()}/${path}`, {...init, headers: {...OURS, 'x-device': thisDevice(), ...init.headers as Record<string, string>}, cache: 'no-store', signal: init.signal ?? AbortSignal.timeout(patience)});
    } catch (e) {
        throw new Unreachable(e instanceof Error ? e.message : String(e));
    }
    if (r.status === 401) signedOut();
    // what stands before the server says so when it is not there
    if ([401, 502, 503, 504].includes(r.status)) throw new Unreachable(`${r.status}`);
    return r;
}

/** Is it there just now? */
export const answers = (): Promise<boolean> => call('status', {}, 5000).then(r => r.ok, () => false);

async function request(path: string, init: RequestInit = {}): Promise<Server | null> {
    const r = await fetch(`${base()}/${path}`, {...init, headers: {...OURS, ...init.headers as Record<string, string>}, cache: 'no-store'})
        .catch((e: unknown) => { throw new Unreachable(e instanceof Error ? e.message : String(e)); });
    if (r.status === 401) signedOut();
    // a web server without it says 404, or answers everything with the page
    const said = r.ok && r.headers.get('content-type')?.includes('json') ? await r.json() as Partial<Server> & {service?: unknown} : null;
    if (said?.service !== 'sourhouse') {
        if (r.status >= 500) throw new Unreachable(`${r.status}`);
        if (init.method) throw new Error(`the server said ${r.status}`);
        return null;
    }
    const {login, user, projects, key, ends = '', by = '', at = 0, spent} = said;
    return {base: base(), login: login === true, user: user ?? null, projects: projects === true, key: key === true, ends, by, at, ...(spent ? {spent: {limit: spent.limit, usd: spent.usd}} : {})};
}
/** Is there one? Asked once, and again with `anew`. */
export async function findServer(anew = false): Promise<Server | null> {
    // the desktop application answers in its place (desktop/main/api.mjs), under an address of its own
    if (typeof location === 'undefined' || !(__DESKTOP__ || /^https?:$/.test(location.protocol))) return known = null;
    if (known !== undefined && !anew) return known;
    try {
        return learn(await (asking ??= request('status')));
    } catch {
        return known ?? null;
    } finally {
        asking = null;
    }
}
export const storeKey = async (key: string): Promise<Server | null> =>
    learn(await request('key', {method: 'PUT', headers: {'content-type': 'application/json'}, body: JSON.stringify({key})}));
export const storeLimit = async (month: number): Promise<Server | null> =>
    learn(await request('limit', {method: 'PUT', headers: {'content-type': 'application/json'}, body: JSON.stringify({month})}));
export const removeKey = async (): Promise<Server | null> => learn(await request('key', {method: 'DELETE'}));
export const signOut = async (): Promise<Server | null> => learn(await request('logout', {method: 'POST'}));
/** The page goes to the provider and comes back signed in; in this window, or an app on the home screen would lose it. */
export const signInAddress = (): string => `${base()}/login`;
