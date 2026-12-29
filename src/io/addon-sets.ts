// The add-on sets of the optional server (docs/addon-sets.md): asked for when it is found and somebody is signed in, and kept in this browser, so
// that a house looks the same without a connection. Without any, everything is as it always was.
import type {DBSchema} from 'idb';
import type {Editor} from '../app/editor.ts';
import {adoptLooks} from '../catalog/index.ts';
import {readSet, type Look} from '../catalog/looks.ts';
import {OWN} from '../catalog/sets/metal.ts';
import {connection} from './connection.ts';
import {call, knownServer, letIn, onServer} from './server.ts';

interface Schema extends DBSchema { sets: {key: string; value: string} }
// a database of its own: what is in it can always be fetched again
const db = connection<Schema>('sourhouse-sets', 1, d => void d.createObjectStore('sets'));
const KEPT = 'all';

/** What of it can be used: a set with a mistake is left out, and the console says where the mistake is. */
export function looksOf(sets: readonly unknown[]): Look[] {
    const out = new Map<string, Look>();
    for (const raw of sets) {
        try {
            for (const l of readSet(raw, OWN).looks) if (!out.has(l.id)) out.set(l.id, l);
        } catch (e) {
            console.warn('add-on set left out:', e instanceof Error ? e.message : e);
        }
    }
    return [...out.values()];
}

let shown = '[]';
function show(editor: Editor, text: string): void {
    if (text === shown) return;
    let sets: unknown;
    try {
        sets = JSON.parse(text);
    } catch {
        return;
    }
    if (!Array.isArray(sets)) return;
    shown = text;
    adoptLooks(looksOf(sets));
    editor.rebuild();
}

async function fetchSets(editor: Editor): Promise<void> {
    try {
        const r = await call('sets', {}, 10_000);
        // a server from before does not know the question, one that keeps no houses has no sets either
        const text = r.ok ? JSON.stringify(((await r.json()) as {sets?: unknown}).sets ?? []) : r.status === 404 ? '[]' : null;
        if (text === null) return;
        show(editor, text);
        await db.sure(d => d.put('sets', text, KEPT));
    } catch { /* not there just now: what was kept is shown */ }
}

/** Before the first house is shown: what is kept here. The server is asked beside it. */
export async function startSets(editor: Editor): Promise<void> {
    let asked = '';
    const ask = (): void => {
        const s = knownServer(), who = letIn(s) && s.projects ? `${s.base}|${s.user?.id ?? ''}` : '';
        if (who && who !== asked) void fetchSets(editor);
        asked = who;
    };
    onServer(ask);
    const kept = await db.sure(d => d.get('sets', KEPT), 1500).catch(() => undefined);
    // the server may have been quicker
    if (kept && shown === '[]') show(editor, kept);
    ask();
}
