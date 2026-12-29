// The installed packages on all devices of a person, through their own server: what is new on either side goes to the other. Both changed the same
// one: the newer version stays, and of equals the server's.
import type {Editor} from '../../app/editor.ts';
import {language} from '../../i18n/index.ts';
import type {Id} from '../../model/types.ts';
import {compareVersions, versionOf} from '../../packages/file.ts';
import {call, knownServer, letIn, onServer} from '../server.ts';
import {check} from './check.ts';
import {forgetRemoval, installed, installedRow, markShared, onInstalled, packageFile, removals, take, takeAway, type Row} from './store.ts';

export interface There { id: string; file: Id; version: string; gone?: boolean }
export interface Deed { do: 'fetch' | 'send' | 'remove-there' | 'remove-here' | 'same' | 'forget'; id: string; /** what the server has now */ file: Id }

/** What has to happen so that both have the same. Pure. */
export function deeds(here: readonly Pick<Row, 'id' | 'file' | 'shared' | 'pack'>[], removed: ReadonlyMap<string, Id>, there: readonly There[]): Deed[] {
    const out: Deed[] = [], remote = new Map(there.map(t => [t.id, t])), own = new Set(here.map(r => r.id));
    for (const r of here) {
        const t = remote.get(r.id);
        if (!t) out.push({do: 'send', id: r.id, file: ''});
        // removed on another device; what was changed here since then goes there again
        else if (t.gone) out.push({do: r.shared === r.file ? 'remove-here' : 'send', id: r.id, file: ''});
        else if (t.file === r.file) out.push({do: 'same', id: r.id, file: t.file});
        else if (r.shared !== r.file && (r.shared === t.file || compareVersions(versionOf(r.pack), t.version) > 0)) out.push({do: 'send', id: r.id, file: t.file});
        else out.push({do: 'fetch', id: r.id, file: t.file});
    }
    for (const t of there) {
        // somebody put a newer one there meanwhile: that was not what was removed
        if (!own.has(t.id) && !t.gone) out.push({do: removed.get(t.id) === t.file ? 'remove-there' : 'fetch', id: t.id, file: t.file});
    }
    for (const id of removed.keys()) if (remote.get(id)?.gone !== false && !out.some(d => d.id === id)) out.push({do: 'forget', id, file: ''});
    return out;
}

let running: Promise<void> | null = null, again = false, last = 0;
/** what the server would not take, or could not be read here: not tried again and again */
const refused = new Set<string>();

async function once(editor: Editor): Promise<void> {
    const r = await call('models', {}, 10_000);
    // a server from before does not know the question
    if (!r.ok) return;
    const said = (await r.json()) as {models?: unknown}, there = (Array.isArray(said.models) ? said.models : []) as There[];
    for (const d of deeds(installed(), removals(), there)) {
        const key = `${d.do}|${d.id}|${d.do === 'send' ? installedRow(d.id)?.file : d.file}`;
        if (refused.has(key)) continue;
        if (d.do === 'same') await markShared(d.id, d.file);
        else if (d.do === 'forget') await forgetRemoval(d.id);
        else if (d.do === 'remove-here') await takeAway(editor, d.id, false);
        else if (d.do === 'remove-there') {
            const a = await call(`models/${d.id}`, {method: 'DELETE', headers: {'x-replaces': d.file}});
            if (a.ok || a.status === 404) await forgetRemoval(d.id);
        } else if (d.do === 'send') {
            const row = installedRow(d.id), bytes = await packageFile(d.id);
            if (!row || !bytes) continue;
            const a = await call(`models/${d.id}`, {method: 'PUT', headers: {'x-replaces': d.file, 'content-type': 'application/octet-stream'}, body: bytes}, 120_000);
            if (a.ok) await markShared(d.id, row.file);
            else if (a.status !== 409) refused.add(key);
        } else {
            const a = await call(`models/${d.id}`, {}, 120_000);
            if (!a.ok) continue;
            const c = await check(new Uint8Array(await a.arrayBuffer()), language());
            // what lies on the server is no more to be trusted than a file
            if (c.pack?.id === d.id) await take(editor, c, d.file);
            else {
                refused.add(key);
                console.warn(`package ${d.id} from the server left out`, c.problems);
            }
        }
    }
}
export const sharing = (): boolean => {
    const s = knownServer();
    return letIn(s) && s.projects;
};
export function shareInstalled(editor: Editor): void {
    const go = (): void => {
        if (!sharing()) return;
        if (running) return void (again = true);
        last = Date.now();
        running = once(editor).catch(() => undefined).finally(() => {
            running = null;
            if (!again) return;
            again = false;
            go();
        });
    };
    onServer(go);
    onInstalled(go);
    // another device may have been at it
    addEventListener('focus', () => { if (Date.now() - last > 60_000) go(); });
    go();
}
