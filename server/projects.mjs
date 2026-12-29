// The houses, for all devices. Losing one is the worst that could happen here, so:
//  - every state is a file of its own, written whole; only then does `project.json` name it. A crash leaves the old state or the new one;
//  - whoever writes has to know the state it replaces, by its number. Nobody overwrites what they have not seen;
//  - older states stay, thinned out like in the browser; a deleted house can be brought back for a month;
//  - a house the program itself could not read is not taken.
//
//   projects/<id>/project.json     names, owner, who changed what last, the list of states
//   projects/<id>/<rev>.json.gz    a state: the document, as in a project file
//   projects/<id>/chat*.json*     the conversation about it, see chats.mjs
//   assets/<id>                    bytes of models and pictures, named by their content, shared by all houses
//   people.json                    which house somebody worked on last
import {mkdirSync, readdirSync, readFileSync, renameSync, statSync} from 'node:fs';
import {readdir, readFile, rm, stat, statfs, utimes} from 'node:fs/promises';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {gunzip, gzip} from 'node:zlib';
import {may} from './access.mjs';
import {bytes, data, json, Refusal} from './body.mjs';
import {makeChats} from './chats.mjs';
import {whole} from './files.mjs';
import {contentId, readHome, size, surplusVersions} from './house.mjs';

const zip = promisify(gzip), unzip = promisify(gunzip);
const DAY = 86_400_000, MIN = 60_000;
/** largest document and largest model or picture; so much has to stay free on the disk (bytes) */
export const DOCUMENT = 32 * 1024 * 1024, ASSET = 100 * 1024 * 1024, SPARE = 300 * 1024 * 1024;
/** how long a deleted house can be brought back, and how long bytes without a house are kept: they may be on their way into one */
export const RECOVER = 30 * DAY, ORPHAN = 2 * DAY;
const PROJECT = /^project-[a-z0-9]{6,40}$/, ASSET_ID = /^asset-[a-z0-9]{22}$/, STAMP = /^[\w-]{1,60}$/;
/** what a device may say of itself */
const KINDS = ['iPhone', 'iPad', 'Android', 'Computer'];

export async function makeProjects({data: folder, now = Date.now, spare = SPARE, held}) {
    const home = join(folder, 'projects'), store = join(folder, 'assets'), peopleFile = join(folder, 'people.json');
    mkdirSync(home, {recursive: true, mode: 0o700});
    mkdirSync(store, {recursive: true, mode: 0o700});

    /** every house's `project.json`, by id */
    const all = new Map();
    for (const id of readdirSync(home)) {
        if (!PROJECT.test(id)) continue;
        try {
            all.set(id, JSON.parse(readFileSync(join(home, id, 'project.json'), 'utf8')));
        } catch (e) {
            // put aside for whoever repairs it: a device that still has the house may send it anew, and must not write over this one
            renameSync(join(home, id), join(home, `${id}.damaged-${now()}`));
            console.error(`project ${id} could not be read:`, e.code ?? e.name);
        }
    }
    let people = {};
    try {
        people = JSON.parse(readFileSync(peopleFile, 'utf8'));
    } catch { /* then nobody has worked on anything yet */ }

    /** One after the other for each house: what is read stays true until it is written. */
    const lines = new Map();
    function line(id, work) {
        const run = (lines.get(id) ?? Promise.resolve()).then(work), quiet = run.catch(() => undefined);
        lines.set(id, quiet);
        void quiet.then(() => { if (lines.get(id) === quiet) lines.delete(id); });
        return run;
    }
    const listeners = new Set();
    const tell = event => { for (const fn of listeners) fn(event); };

    const file = (id, rev) => join(home, id, `${rev}.json.gz`);
    const who = user => ({id: user.id, name: user.name});
    const summary = p => ({id: p.id, name: p.name, rev: p.rev, stamp: p.stamp, at: p.at, saved: p.saved, kind: p.kind, by: p.by, owner: p.owner, created: p.created, from: p.from ?? p.kind, talk: chats.any(p.id), ...(p.deleted ? {deleted: p.deleted} : {})});
    function find(user, id, what) {
        const p = PROJECT.test(id) ? all.get(id) : undefined;
        if (!p) throw new Refusal(404, 'not_found_error', 'there is no such house');
        if (!may(user, what, p)) throw new Refusal(403, 'permission_error', 'that is not yours');
        return p;
    }
    async function save(p) {
        await whole(join(home, p.id, 'project.json'), JSON.stringify(p));
        all.set(p.id, p);
    }
    async function room(need) {
        const s = await statfs(folder);
        if (s.bavail * s.bsize - need < spare) throw new Refusal(507, 'storage_full', 'the disk is full');
    }
    const there = async id => ASSET_ID.test(id) && await stat(join(store, id)).then(() => true, () => false);

    const chats = makeChats({home, now, held, line, find, tell: event => tell(event), room, there, kinds: KINDS});

    async function worked(user, id, device, at = now()) {
        // work that arrives late does not push aside what was done since
        if (people[user.id]?.at > at) return;
        if (people[user.id]?.last === id && people[user.id]?.device === device && at - people[user.id].at < MIN) return;
        people = {...people, [user.id]: {last: id, at, device}};
        await whole(peopleFile, JSON.stringify(people));
    }
    const device = req => String(req.headers['x-device'] ?? '').replace(/[^\w-]/g, '').slice(0, 60);

    async function put(user, id, req) {
        if (!PROJECT.test(id)) throw new Refusal(400, 'invalid_request_error', 'that is no name for a house');
        const {base, stamp, doc: raw, without = [], saved, kind, worked: here = true} = await data(req, DOCUMENT);
        if (!(base === null || Number.isSafeInteger(base)) || typeof stamp !== 'string' || !STAMP.test(stamp) || !Array.isArray(without)) throw new Refusal(400, 'invalid_request_error', 'base, stamp and doc are needed');
        let read;
        try {
            read = readHome(raw);
        } catch (e) {
            throw new Refusal(422, 'damaged', String(e.message).slice(0, 200));
        }
        // the page repairs what it reads before it shows it, so a damaged house did not come from there
        if (read.problems.length) throw new Refusal(422, 'damaged', `${read.problems.length} parts are not sound: ${read.problems.slice(0, 5).join(', ').slice(0, 200)}`);
        const {doc} = read, assets = Object.keys(doc.assets);
        return line(id, async () => {
            const old = all.get(id);
            if (!may(user, old ? 'write' : 'create', old)) throw new Refusal(403, 'permission_error', 'that is not yours');
            // the same once more: the answer did not arrive
            if (old?.stamp === stamp) return summary(old);
            if (old ? old.rev !== base : base !== null) throw new Refusal(409, 'changed', 'somebody has changed it since', {project: old ? summary(old) : null});
            const missing = [];
            for (const a of assets) if (!without.includes(a) && !await there(a)) missing.push(a);
            if (missing.length) throw new Refusal(424, 'assets_missing', 'models or pictures are missing', {missing});
            const packed = await zip(JSON.stringify(doc)), t = Math.max(now(), (old?.at ?? 0) + 1), rev = (old?.rev ?? 0) + 1, n = size(doc);
            await room(packed.length);
            // when it was changed on the device, which may have been without a connection for long
            const when = Number.isFinite(saved) ? Math.min(saved, t) : t;
            let states = old?.states ?? [];
            const gone = [];
            if (old) {
                const is = {rev: old.rev, at: old.at, by: old.by, name: old.name, assets: old.assets}, last = states.at(-1)?.at ?? 0;
                // as in the browser; and the last state of somebody else always
                if (old.at - last > 5 * MIN || n < old.size * 0.8 || old.by.id !== user.id || old.device !== device(req)) {
                    states = [...states, is];
                    const surplus = surplusVersions(states.map(s => s.at), t);
                    gone.push(...states.filter(s => surplus.includes(s.at)).map(s => s.rev));
                    states = states.filter(s => !surplus.includes(s.at));
                } else gone.push(old.rev);
            }
            await whole(file(id, rev), packed);
            const sort = KINDS.includes(kind) ? kind : '';
            const p = {id, owner: old?.owner ?? who(user), created: old?.created ?? t, name: doc.name, rev, stamp, at: t, saved: when, kind: sort,
                // the sort of device it was begun on: with it two houses of the same name are told apart. Older houses have only the last one
                from: old ? old.from ?? old.kind ?? '' : sort, by: who(user), device: device(req), size: n, assets, states};
            await save(p);
            await Promise.all(gone.map(r => rm(file(id, r), {force: true})));
            if (here) await worked(user, id, device(req), when);
            tell({type: 'project', project: summary(p)});
            return summary(p);
        });
    }
    /** `rev`: an older state */
    async function read(user, id, rev) {
        return line(id, async () => {
            const p = find(user, id, 'read');
            if (rev !== undefined && rev !== p.rev && !p.states.some(s => s.rev === rev)) throw new Refusal(404, 'not_found_error', 'that state is no longer there');
            const text = (await unzip(await readFile(file(id, rev ?? p.rev)))).toString('utf8');
            return `{"project":${JSON.stringify(summary(p))},"doc":${text}}`;
        });
    }
    const remove = (user, id, base) => line(id, async () => {
        const p = find(user, id, 'delete');
        if (p.deleted) return summary(p);
        if (Number.isSafeInteger(base) && base !== p.rev) throw new Refusal(409, 'changed', 'somebody has changed it since', {project: summary(p)});
        await save({...p, deleted: {at: now(), by: who(user)}});
        tell({type: 'project', project: summary(all.get(id))});
        return summary(all.get(id));
    });
    const restore = (user, id) => line(id, async () => {
        const {deleted: _, ...p} = find(user, id, 'write');
        await save(p);
        tell({type: 'project', project: summary(p)});
        return summary(p);
    });

    async function takeAsset(id, req) {
        if (!ASSET_ID.test(id)) throw new Refusal(400, 'invalid_request_error', 'that is no name for a model or picture');
        await room(Number(req.headers['content-length'] ?? 0));
        const it = await bytes(req, ASSET);
        if (contentId(it) !== id) throw new Refusal(422, 'damaged', 'these are not the bytes of that name');
        await whole(join(store, id), it);
    }
    /** Which of these are not here. What is here stays for a while, a house that names it is about to come. */
    async function missing(ids) {
        const out = [], t = new Date(now());
        for (const id of ids) {
            if (await there(id)) await utimes(join(store, id), t, t).catch(() => undefined);
            else out.push(id);
        }
        return out;
    }

    /** Puts away what nobody can ask for any more. */
    async function sweep() {
        for (const p of Array.from(all.values())) {
            if (p.deleted && now() - p.deleted.at > RECOVER) {
                await line(p.id, async () => {
                    if (!all.get(p.id)?.deleted) return;
                    all.delete(p.id);
                    chats.forget(p.id);
                    await rm(join(home, p.id), {recursive: true, force: true});
                    tell({type: 'gone', id: p.id});
                });
                continue;
            }
            // states whose `project.json` never came, after a crash
            await line(p.id, async () => {
                await chats.tidy(p.id);
                const q = all.get(p.id), known = new Set([q.rev, ...q.states.map(s => s.rev)].map(r => `${r}.json.gz`));
                for (const f of await readdir(join(home, p.id))) {
                    if ((/^\d+\.json\.gz$/.test(f) && !known.has(f)) || (f.endsWith('.part') && now() - statSync(join(home, p.id, f)).mtimeMs > DAY)) await rm(join(home, p.id, f), {force: true});
                }
            });
        }
        const used = new Set([...all.values()].flatMap(p => [...p.assets, ...chats.assets(p.id), ...p.states.flatMap(s => s.assets)]));
        for (const f of await readdir(store)) {
            const s = await stat(join(store, f)).catch(() => null);
            // once more after the wait: a house may have come that names it
            if (s && !used.has(f) && now() - s.mtimeMs > ORPHAN && ![...all.values()].some(p => p.assets.includes(f) || chats.assets(p.id).includes(f))) await rm(join(store, f), {force: true});
        }
    }

    function events(user, req, res) {
        res.writeHead(200, {'content-type': 'text/event-stream', 'cache-control': 'no-store'});
        const say = e => {
            const p = all.get(e.project?.id ?? e.id);
            if (!p || may(user, 'read', p)) res.write(`data: ${JSON.stringify(e)}\n\n`);
        };
        say({type: 'hello'});
        // a line that is dead is noticed by both sides
        const pulse = setInterval(() => res.write(': \n\n'), 25_000);
        listeners.add(say);
        // whoever listens is asked now and then whether they still may
        const over = setTimeout(() => res.end(), 60 * MIN);
        res.on('close', () => {
            clearInterval(pulse);
            clearTimeout(over);
            listeners.delete(say);
        });
    }

    /** Answers, or gives false: not for this part. */
    async function handle(user, method, path, req, res) {
        const [, first, id, more, rest] = path.split('/');
        const what = `${method} ${first}${id === undefined ? '' : '/:id'}${more === undefined ? '' : `/${more}`}${rest === undefined ? '' : rest === 'hold' ? '/hold' : '/:rev'}`;
        switch (what) {
            case 'GET projects':
                json(res, 200, {projects: [...all.values()].filter(p => may(user, 'read', p)).map(summary), last: people[user.id] ?? null});
                return true;
            case 'GET events':
                events(user, req, res);
                return true;
            case 'GET projects/:id':
                json(res, 200, await read(user, id));
                return true;
            case 'PUT projects/:id':
                json(res, 200, {project: await put(user, id, req)});
                return true;
            case 'DELETE projects/:id': {
                const base = req.headers['x-base'];
                json(res, 200, {project: await remove(user, id, base === undefined ? undefined : Number(base))});
                return true;
            }
            case 'POST projects/:id/restore':
                json(res, 200, {project: await restore(user, id)});
                return true;
            case 'POST projects/:id/opened':
                find(user, id, 'read');
                await worked(user, id, device(req));
                json(res, 200, {});
                return true;
            case 'GET projects/:id/states': {
                const p = find(user, id, 'read');
                json(res, 200, {states: p.states.map(({rev, at, by, name}) => ({rev, at, by, name})).reverse()});
                return true;
            }
            case 'GET projects/:id/states/:rev':
                json(res, 200, await read(user, id, Number(rest)));
                return true;
            case 'GET projects/:id/chat': {
                const have = req.headers['x-have'];
                json(res, 200, await chats.get(user, id, have === undefined ? undefined : Number(have)));
                return true;
            }
            case 'PUT projects/:id/chat':
                json(res, 200, await chats.put(user, id, req));
                return true;
            case 'POST projects/:id/chat/hold':
                json(res, 200, await chats.hold(user, id, req));
                return true;
            case 'DELETE projects/:id/chat/hold':
                json(res, 200, await chats.release(user, id, String(req.headers['x-token'] ?? '')));
                return true;
            case 'POST assets': {
                const {ids} = await data(req, 1024 * 1024);
                if (!Array.isArray(ids) || !ids.every(x => typeof x === 'string')) throw new Refusal(400, 'invalid_request_error', 'ids are needed');
                json(res, 200, {missing: await missing(ids)});
                return true;
            }
            case 'PUT assets/:id':
                await takeAsset(id, req);
                json(res, 200, {});
                return true;
            case 'GET assets/:id': {
                if (!ASSET_ID.test(id)) throw new Refusal(404, 'not_found_error', 'there is no such thing');
                // named by houses this person may see, not by guessing
                if (![...all.values()].some(p => (p.assets.includes(id) || chats.assets(p.id).includes(id) || p.states.some(s => s.assets.includes(id))) && may(user, 'read', p))) throw new Refusal(404, 'not_found_error', 'there is no such thing');
                const it = await readFile(join(store, id)).catch(() => null);
                if (!it) throw new Refusal(404, 'not_found_error', 'there is no such thing');
                res.writeHead(200, {'content-type': 'application/octet-stream', 'content-length': it.length, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-disposition': 'attachment'});
                res.end(it);
                return true;
            }
        }
        return false;
    }
    return {handle, sweep, room};
}
