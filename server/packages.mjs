// The model packages somebody installed, for all their devices. Each is looked at before it is taken: what the program could not read is not kept, and
// nothing in it is ever run. Houses do not need this folder, they have in themselves what they show.
//
//   models/index.json       by id: the content id of its file, version, size, who and when; also of those that were removed, so that the
//                           other devices hear of it
//   models/<id>.sourmodel   the package
import {mkdirSync, readFileSync} from 'node:fs';
import {readFile, rm, statfs} from 'node:fs/promises';
import {join} from 'node:path';
import {may} from './access.mjs';
import {bytes, json, Refusal} from './body.mjs';
import {whole} from './files.mjs';
import {contentId} from './house.mjs';
import {EXTENSION, LIMITS, openPackage, versionOf} from './models.mjs';

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** packages, and all together (bytes); so much has to stay free on the disk; how long a removal is remembered */
const MOST = 300, ROOM = 1024 ** 3, SPARE = 300 * 1024 ** 2, REMEMBER = 365 * 86_400_000;

export function makePackages({data: folder, now = Date.now, spare = SPARE, most = MOST}) {
    const home = join(folder, 'models'), list = join(home, 'index.json'), file = id => join(home, `${id}${EXTENSION}`);
    mkdirSync(home, {recursive: true, mode: 0o700});
    let index = new Map();
    try {
        index = new Map(Object.entries(JSON.parse(readFileSync(list, 'utf8'))).filter(([id]) => ID.test(id)));
    } catch (e) {
        if (e.code !== 'ENOENT') console.error('models/index.json could not be read, it is begun anew:', e.code ?? e.name);
    }
    /** one after the other: what is read stays true until it is written */
    let before = Promise.resolve();
    const line = work => {
        const run = before.then(work);
        before = run.catch(() => undefined);
        return run;
    };
    async function keep(next) {
        for (const [id, x] of next) if (x.gone && x.at < now() - REMEMBER) next.delete(id);
        await whole(list, JSON.stringify(Object.fromEntries(next)));
        index = next;
    }
    const there = id => (index.get(id)?.gone ? undefined : index.get(id));
    /** whoever changes one has to know what is there now, by its content */
    const sure = (id, req) => {
        const is = there(id)?.file ?? '';
        if ((req.headers['x-replaces'] ?? '') !== is) throw new Refusal(409, 'conflict', 'another device has changed it meanwhile', {file: is});
    };

    async function put(user, id, req, res) {
        const body = await bytes(req, LIMITS.file), {pack, problems} = openPackage(new Uint8Array(body));
        if (!pack || pack.id !== id) throw new Refusal(400, 'invalid_request_error', pack ? 'the package has another id' : `that is no model package: ${problems.find(p => p.grave)?.wrong ?? ''}`.slice(0, 300));
        await line(async () => {
            sure(id, req);
            const kept = [...index].filter(([k, x]) => k !== id && !x.gone);
            if (kept.length >= most || kept.reduce((s, [, x]) => s + x.size, body.length) > ROOM) throw new Refusal(507, 'storage_full', 'there are too many packages');
            const disk = await statfs(folder);
            if (disk.bavail * disk.bsize - body.length < spare) throw new Refusal(507, 'storage_full', 'the disk is full');
            await whole(file(id), body);
            await keep(new Map(index).set(id, {file: contentId(body), version: versionOf(pack), size: body.length, at: now(), by: user.name}));
        });
        json(res, 200, {id, ...index.get(id)});
    }
    async function remove(user, id, req, res) {
        await line(async () => {
            if (!there(id)) throw new Refusal(404, 'not_found_error', 'there is nothing here');
            sure(id, req);
            await keep(new Map(index).set(id, {file: there(id).file, version: there(id).version, size: 0, at: now(), by: user.name, gone: true}));
            await rm(file(id), {force: true});
        });
        json(res, 200, {});
    }

    /** Resolves to false when it knows no such address. */
    return async function handle(user, method, path, req, res) {
        const need = what => { if (!may(user, what)) throw new Refusal(403, 'permission_error', 'that is not yours'); };
        if (path === '/models') {
            if (method !== 'GET') return false;
            json(res, 200, {models: [...index].map(([id, x]) => ({id, ...x}))});
            return true;
        }
        const id = path.slice('/models/'.length);
        if (!ID.test(id) || id.length > 60) return false;
        if (method === 'GET') {
            const data = there(id) && await readFile(file(id)).catch(() => null);
            if (!data) return false;
            res.writeHead(200, {'content-type': 'application/octet-stream', 'content-length': data.length, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-disposition': `attachment; filename="${id}${EXTENSION}"`});
            res.end(data);
        } else if (method === 'PUT') {
            need('install');
            await put(user, id, req, res);
        } else if (method === 'DELETE') {
            need('install');
            await remove(user, id, req, res);
        } else return false;
        return true;
    };
}
