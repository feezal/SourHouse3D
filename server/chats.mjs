// The conversation with the assistant about a house, beside it: `projects/<id>/chat.json` names the current state `chat-<rev>.json.gz`. What is in
// it is the page's own business, but for the pictures: they are taken out by the page and lie with the models, named by their content.
//  - one answer at a time: whoever lets the model answer holds the conversation, and says so again every few seconds. A device that has gone
//    away stops saying so, and after a moment another one may go on;
//  - like a house it is only written by somebody who knows the state it replaces;
//  - only the current one is kept. A new conversation takes the old one away, and its pictures with the next tidying up.
import {readFileSync} from 'node:fs';
import {readdir, readFile, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {gunzip, gzip} from 'node:zlib';
import {data, Refusal} from './body.mjs';
import {whole} from './files.mjs';

const zip = promisify(gzip), unzip = promisify(gunzip);
/** so long a conversation is held without a word from the one who holds it (ms) */
export const HELD = 45_000;
const LARGEST = 32 * 1024 * 1024, TOKEN = /^[\w-]{8,40}\.[\w-]{8,40}$/, BLOB = /"\$blob":"(asset-[a-z0-9]{22})"/g;

export function makeChats({home, now, held = HELD, line, find, tell, room, there, kinds}) {
    /** by house: what `chat.json` says, and who holds it */
    const all = new Map(), holding = new Map();
    const folder = id => join(home, id), file = (id, rev) => join(folder(id), `chat-${rev}.json.gz`);
    /** what `chat.json` says; nothing was said yet: rev 0 */
    function known(id) {
        if (!all.has(id)) {
            let c = {rev: 0, assets: []};
            try {
                c = JSON.parse(readFileSync(join(folder(id), 'chat.json'), 'utf8'));
            } catch (e) {
                if (e.code !== 'ENOENT') console.error(`the conversation of ${id} could not be read:`, e.code ?? e.name);
            }
            all.set(id, c);
        }
        return all.get(id);
    }
    const holder = id => {
        const h = holding.get(id);
        return h && h.until > now() ? h : null;
    };
    const running = id => {
        const h = holder(id);
        // the first half tells the page that it is its own; the second one stays between the two
        return h ? {page: h.token.split('.')[0], by: h.by, kind: h.kind} : null;
    };
    /** something was said about this house */
    const any = id => known(id).rev > 0 && !known(id).empty;
    const say = id => tell({type: 'chat', id, rev: known(id).rev, talk: any(id), running: running(id)});
    const free = id => {
        clearTimeout(holding.get(id)?.timer);
        holding.delete(id);
    };
    const other = (id, token) => {
        const h = holder(id);
        if (h && h.token !== token) throw new Refusal(409, 'running', 'an answer is being given on another device', {rev: known(id).rev, running: running(id)});
    };
    const same = (id, base) => {
        const c = known(id);
        if (c.rev !== base) throw new Refusal(409, 'changed', 'the conversation went on somewhere else', {rev: c.rev, running: running(id)});
    };

    async function put(user, id, req) {
        const {base, token, chat} = await data(req, LARGEST);
        if (!Number.isSafeInteger(base) || !TOKEN.test(token ?? '') || chat === undefined || typeof chat !== 'object') throw new Refusal(400, 'invalid_request_error', 'base, token and chat are needed');
        const text = JSON.stringify(chat), assets = [...new Set(Array.from(text.matchAll(BLOB), m => m[1]))];
        return line(id, async () => {
            find(user, id, 'write');
            other(id, token);
            same(id, base);
            const missing = [];
            for (const a of assets) if (!await there(a)) missing.push(a);
            if (missing.length) throw new Refusal(424, 'assets_missing', 'pictures are missing', {missing});
            const packed = await zip(text), rev = base + 1;
            await room(packed.length);
            if (chat !== null) await whole(file(id, rev), packed);
            const c = {rev, at: now(), by: {id: user.id, name: user.name}, empty: chat === null, assets};
            await whole(join(folder(id), 'chat.json'), JSON.stringify(c));
            all.set(id, c);
            await rm(file(id, base), {force: true});
            say(id);
            return {rev};
        });
    }
    /** `have`: the state the page has; then only the number comes back */
    const get = (user, id, have) => line(id, async () => {
        find(user, id, 'read');
        const c = known(id), text = have === c.rev || !c.rev || c.empty ? 'null' : (await unzip(await readFile(file(id, c.rev)))).toString('utf8');
        // who wrote it last, so that a page can say who has ended it
        return `{"rev":${c.rev},"running":${JSON.stringify(running(id))},${c.by ? `"by":${JSON.stringify(c.by.name)},` : ''}"chat":${text}}`;
    });
    async function hold(user, id, req) {
        const {token, base, kind} = await data(req, 1000);
        if (!Number.isSafeInteger(base) || !TOKEN.test(token ?? '')) throw new Refusal(400, 'invalid_request_error', 'base and token are needed');
        return line(id, async () => {
            find(user, id, 'write');
            other(id, token);
            same(id, base);
            const news = !holder(id);
            free(id);
            const timer = setTimeout(() => { holding.delete(id); say(id); }, held);
            timer.unref();
            holding.set(id, {token, by: {id: user.id, name: user.name}, kind: kinds.includes(kind) ? kind : '', until: now() + held, timer});
            if (news) say(id);
            return {rev: known(id).rev};
        });
    }
    const release = (user, id, token) => line(id, async () => {
        find(user, id, 'write');
        if (holding.get(id)?.token !== token) return {};
        free(id);
        say(id);
        return {};
    });
    return {
        put, get, hold, release, any,
        assets: id => known(id).assets,
        forget(id) {
            free(id);
            all.delete(id);
        },
        /** states whose `chat.json` never came, after a crash */
        async tidy(id) {
            const {rev} = known(id);
            for (const f of await readdir(folder(id))) if (/^chat-\d+\.json\.gz$/.test(f) && f !== `chat-${rev}.json.gz`) await rm(join(folder(id), f), {force: true});
        },
    };
}
