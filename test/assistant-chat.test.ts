import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {anthropic, bodyOf, kept} from '../src/assistant/anthropic.ts';
import {Chat, type Answer, type Entry, type Going} from '../src/assistant/chat.ts';
import type {Draft, Kept, Keeper} from '../src/assistant/keep.ts';
import {operationText, systemText} from '../src/assistant/knowledge.ts';
import {recap} from '../src/assistant/recap.ts';
import {Refs} from '../src/assistant/refs.ts';
import {ProviderError, type Call, type Content, type Dump, type Hearing, type Provider, type Result, type Turn} from '../src/assistant/provider.ts';
import {allItemTypes, registerItemType} from '../src/catalog/index.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {findServer} from '../src/io/server.ts';
import {emptyHome} from '../src/model/doc.ts';
import {itemTypeOf} from '../src/io/sh3d-import/item-type.ts';
import {readSettings, spentHere, writeSettings} from '../src/assistant/settings.ts';
import {importModel} from '../src/io/sh3d-import/read-asset.ts';
import {Store} from '../src/model/store.ts';
import {namelessTable} from './sh3d-import-home.ts';

const usage = {in: 10, out: 5, read: 100, write: 0};
const turn = (stop: Turn['stop'], ...calls: Call[]): Turn => ({stop, calls, usage});
const HOUSE = {op: 'house', x: 0, y: 0, width: 10, depth: 8};
const build = (id: string, summary: string, ...operations: unknown[]): Call => ({id, name: 'change_house', input: {summary, operations}});

/** a model that follows a script; it notes down what it is told */
function setup(...script: ((hear: Hearing, signal: AbortSignal) => Turn | Promise<Turn>)[]) {
    const editor = new Editor(new Store(emptyHome('Test')));
    editor.store.addReconciler(reconcileRooms);
    const log: ({say: Content[]} | {answer: Result[]})[] = [];
    const opened: (Dump | undefined)[] = [], now = {model: 'a', held: 'a', ask: 0};
    const provider: Provider = {
        open: (_, dump) => (opened.push(dump), {
            say: c => void log.push({say: c}), answer: r => void log.push({answer: r}), mark: () => log.length, rounds: () => 1, price: u => u.write / 1e5 + u.read / 1e6, get switched() { return now.model !== now.held; }, adopt: () => void (now.held = now.model), back: n => void log.splice(n), dump: () => ({head: 'head', said: log}),
            turn: async (hear, signal) => {
                const next = script.shift();
                if (!next) throw new Error('the script is over');
                const r = await next(hear, signal);
                for (const c of r.calls) hear.call(c.id, c.name, c.input);
                return r;
            },
        }),
    };
    const chat = new Chat(editor, provider, async () => null, null, null, null, null, () => now.ask);
    const last = () => chat.entries.at(-1) as Answer;
    const words = (i: number) => (log[i] as {say: Content[]}).say.map(c => (c.kind === 'text' ? c.text : c.kind)).join('\n');
    const results = (i: number) => (log[i] as {answer: Result[]}).answer;
    return {opened, now, provider, editor, store: editor.store, chat, log, last, words, results};
}

/** a keeper as the browser has one */
function shelf() {
    const all = new Map<string, Kept>();
    const keeper: Keeper = {
        load: async house => structuredClone({kept: all.get(house) ?? null, draft: null}), save: async (house, k) => void all.set(house, structuredClone(k)), draft: async () => undefined, clear: async house => void all.delete(house),
    };
    return {keeper, all};
}

describe('the conversation', () => {
    it('can be had back after it was ended, also out of the middle of an answer, until something new is said', async () => {
        const s = setup(() => turn('done'), (_, signal) => new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('aborted')))), hear => { hear.text('Neu.'); return turn('done'); }), {keeper, all} = shelf();
        const chat = new Chat(s.editor, s.provider, async () => null, keeper), house = s.store.doc.id;
        await chat.send('Eins');
        const going = chat.send('Zwei');
        await vi.waitFor(() => expect(s.log).toHaveLength(2));
        chat.reset();
        expect([chat.entries.length, chat.canBringBack]).toEqual([0, true]);
        await chat.bringBack();
        await going;
        expect(chat.entries.map(e => (e.who === 'me' ? e.text : e.end))).toEqual(['Eins', 'done', 'Zwei', 'stopped']);
        expect([chat.canBringBack, chat.busy]).toEqual([false, false]);
        await vi.waitFor(() => expect(all.get(house)?.said).toHaveLength(2));
        chat.reset();
        await vi.waitFor(() => expect(all.has(house)).toBe(false));
        await chat.send('Drei');
        expect(chat.canBringBack).toBe(false);
        await chat.bringBack();
        expect(chat.entries.map(e => (e.who === 'me' ? e.text : e.end))).toEqual(['Drei', 'done']);
    });
    it('builds in steps, and all of an answer can be taken back at once', async () => {
        const s = setup(() => turn('tools', build('a', 'Haus bauen', HOUSE)), () => turn('tools', build('b', 'Sofa stellen', {op: 'item', type: 'sofa-3', at: [3, 3], back_to: 'left'}, {op: 'fly'})),
            hear => { hear.text('Fertig'); hear.text('.'); return turn('done'); });
        const was = s.store.doc;
        await s.chat.send('Bau ein Haus');
        const a = s.last();
        expect(a.end).toBe('done');
        expect(a.pieces).toMatchObject([{summary: 'Haus bauen', state: 'done'}, {summary: 'Sofa stellen', state: 'partly'}, {kind: 'text', text: 'Fertig.'}]);
        expect(s.store.undoLabel).toBe('Sofa stellen');
        expect(s.words(0)).toMatch(/<state>\nHouse "Test"[\s\S]*Bau ein Haus$/);
        expect(s.chat.usage).toEqual({in: 30, out: 15, read: 300, write: 0});
        expect(s.chat.canUndo(a)).toBe(true);
        s.chat.undo(a);
        expect(s.store.doc).toEqual(was);
        expect(a.undone).toBe(true);
        expect(s.chat.canUndo(a)).toBe(false);
    });
    it('finds the surfaces of an imported model in what it is told, and repaints the whole piece in one step', async () => {
        const made = await importModel('t.zip', namelessTable());
        registerItemType(itemTypeOf(made.asset, made.model!, made.meta ?? {}));
        const s = setup(() => turn('tools', build('a', 'Streichen', {op: 'set_item', item: 'i1', finishes: {all: {material: 'paint', color: '#224466'}}})), () => turn('done'));
        s.store.update('x', d => {
            d.assets[made.asset.id] = made.asset;
            d.items['table'] = {id: 'table', levelId: d.levels[0]!.id, type: `asset:${made.asset.id}`, x: 1, y: 1, elevation: 0, rotation: 0, w: 1, d: 1, h: 1};
        });
        await s.chat.send('Mach den Tisch blau');
        expect(s.words(0)).toMatch(/Material__93 #996633 \d+% top, Material__12 #808080 .*Material__7 #1a1a1a \d+% foot/);
        expect(s.last().pieces).toMatchObject([{state: 'done'}]);
        expect(Object.values(s.store.doc.items['table']!.finishes!).map(f => f.color)).toEqual(Array(4).fill('#224466'));
    });
    it('does not take back what the person did afterwards', async () => {
        const s = setup(() => turn('tools', build('a', 'x', HOUSE)), () => turn('done'));
        await s.chat.send('x');
        s.store.update('mine', d => void (d.name = 'Meins'));
        expect(s.chat.canUndo(s.last())).toBe(false);
    });
    it('says that the house has changed, and only then', async () => {
        const s = setup(() => turn('tools', build('a', 'x', HOUSE)), () => turn('done'), () => turn('done'), () => turn('done'));
        await s.chat.send('1');
        await s.chat.send('2');
        expect(s.words(2)).not.toContain('has changed');
        s.store.update('mine', d => void (d.name = 'Meins'));
        await s.chat.send('3');
        expect(s.words(3)).toContain('has changed the house');
        expect(s.words(3)).toContain('changed House "Meins"');
        // only what is different, not the walls it has built itself
        expect(s.words(3)).not.toContain('outer wall');
    });
    it('answers every call when it is stopped, so that the conversation can go on', async () => {
        const s = setup(() => { s.chat.stop(); return turn('tools', build('a', 'x', HOUSE), build('b', 'y', HOUSE)); }, () => turn('done'));
        await s.chat.send('x');
        expect(s.last().end).toBe('stopped');
        expect(s.results(1).map(r => [r.id, r.failed])).toEqual([['a', true], ['b', true]]);
        expect(Object.keys(s.store.doc.walls)).toHaveLength(0);
        await s.chat.send('weiter');
        expect(s.last().end).toBe('done');
    });
    it('stops in the middle of an answer', async () => {
        const s = setup((hear, signal) => new Promise((_, no) => {
            hear.text('Ich');
            signal.addEventListener('abort', () => no(new DOMException('', 'AbortError')));
            setTimeout(() => s.chat.stop(), 0);
        }));
        await s.chat.send('x');
        expect(s.last()).toMatchObject({end: 'stopped', pieces: [{text: 'Ich'}]});
        expect(s.chat.busy).toBe(false);
    });
    it('does not carry out what was cut off', async () => {
        const s = setup(() => turn('cut', build('a', 'x', HOUSE)), () => turn('done'));
        await s.chat.send('x');
        expect(s.results(1)[0]).toMatchObject({failed: true});
        expect(Object.keys(s.store.doc.walls)).toHaveLength(0);
    });
    it('takes back what was refused, and puts it into the field again', async () => {
        const s = setup(() => turn('refused'), () => { throw new ProviderError('large', 'too much'); });
        await s.chat.send('x');
        expect(s.last().end).toBe('refused');
        expect(s.log).toHaveLength(0);
        expect(s.chat.draft.text).toBe('x');
        await s.chat.send('y');
        expect(s.last()).toMatchObject({end: 'large', detail: 'too much'});
        expect(s.log).toHaveLength(0);
        expect(s.chat.canResume(s.last())).toBe(false);
    });
    it('goes on where the line broke, without saying again what was built', async () => {
        const broken = (hear: Hearing): Turn => { hear.text('Jetzt das'); throw new ProviderError('offline', 'gone'); };
        const s = setup(() => turn('tools', build('a', 'Haus', HOUSE)), broken, hear => { hear.text('Fertig.'); return turn('done'); });
        await s.chat.send('x');
        const a = s.last();
        expect(a).toMatchObject({end: 'offline', pieces: [{summary: 'Haus', state: 'done'}]});
        expect(s.chat.canResume(a)).toBe(true);
        await s.chat.resume(a);
        expect(s.chat.entries).toHaveLength(2);
        expect(a).toMatchObject({end: 'done', pieces: [{summary: 'Haus'}, {text: 'Fertig.'}]});
        // nothing had happened in between: no further word was needed
        expect(s.log).toHaveLength(2);
        s.chat.undo(a);
        expect(Object.keys(s.store.doc.walls)).toHaveLength(0);
    });
    it('is there again after the page was thrown away, in the middle of a step too', async () => {
        let stored: Kept | null = null, draft: Draft | null = null;
        const keeper: Keeper = {
            load: async () => structuredClone({kept: stored, draft}), save: async (_, k) => void (stored = structuredClone(k)), draft: async d => void (draft = structuredClone(d)), clear: async () => void (stored = null),
        };
        const s = setup(() => turn('tools', build('a', 'Haus', HOUSE)), () => new Promise(() => undefined));
        const chat = new Chat(s.editor, s.provider, async () => null, keeper);
        void chat.send('Bau');
        await vi.waitFor(() => expect(s.log).toHaveLength(2));
        chat.draft = {text: 'und dann', photos: []};
        chat.keepDraft();
        const again = new Chat(s.editor, s.provider, async () => null, keeper);
        await again.wake();
        const a = again.entries.at(-1) as Answer;
        expect(a).toMatchObject({end: 'lost', pieces: [{summary: 'Haus', state: 'done'}]});
        expect(again.draft.text).toBe('und dann');
        expect(again.canResume(a)).toBe(true);
        expect(again.canUndo(a)).toBe(true);
        expect(s.opened.at(-1)).toMatchObject({head: 'head', said: [{say: expect.anything()}, {answer: expect.anything()}]});
        again.reset();
        await vi.waitFor(() => expect(stored).toBeNull());
    });
    it('goes on by itself after the phone has thrown the page away, but not for ever, and not when the person has left it', async () => {
        const {keeper} = shelf();
        let broken: ReturnType<Going['read']> = null;
        const going: Going = {read: () => broken, write: b => void (broken = b)};
        const dead = () => new Promise<Turn>(() => undefined);
        const s = setup(() => turn('tools', build('a', 'Haus', HOUSE)), dead, dead, hear => { hear.text('Fertig.'); return turn('done'); });
        const page = () => new Chat(s.editor, s.provider, async () => null, keeper, null, null, null, () => 0, going);
        void page().send('Bau');
        await vi.waitFor(() => expect(s.log).toHaveLength(2));
        expect(broken).toMatchObject({times: 0});
        void page().wake();
        await vi.waitFor(() => expect(broken).toMatchObject({times: 1}));
        const third = page();
        await third.wake();
        expect(third.entries).toHaveLength(2);
        // going on may be what it dies of: once more only when somebody says so
        expect([third.busy, (third.entries.at(-1) as Answer).end]).toEqual([false, 'lost']);
        await third.resume(third.entries.at(-1) as Answer);
        // twice thrown away, and with each it stands what the page held, in numbers only
        const load = {things: 0, photos: 0, pictures: 0, said: 0};
        expect(third.entries.at(-1)).toMatchObject({end: 'done', pieces: [{summary: 'Haus', state: 'done'}, {text: 'Fertig.'}], breaks: [{why: 'anew', front: true, load}, {why: 'anew', front: true, load}]});
        expect(broken).toBeNull();
        // again and again, long ago, or left by the person: then it waits for a tap
        const again = setup(dead), other = shelf(), make = () => new Chat(again.editor, again.provider, async () => null, other.keeper, null, null, null, () => 0, going);
        void make().send('Bau');
        await vi.waitFor(() => expect(other.all.size).toBe(1));
        const was = broken!;
        broken = was;
        const quiet = make();
        quiet.quiet = true;
        await quiet.wake();
        expect([quiet.busy, (quiet.entries.at(-1) as Answer).end]).toEqual([false, 'lost']);
        for (const [b, why] of [[{...was, times: 1}, 'anew'], [{...was, at: Date.now() - 3_600_000}, 'anew'], [{...was, left: true as const}, 'left'], [null, undefined]] as const) {
            broken = b;
            const c = make();
            await c.wake();
            expect(c.busy).toBe(false);
            const last = c.entries.at(-1) as Answer;
            expect(last.end).toBe('lost');
            // where nothing is known nothing is said
            if (why) expect(last.breaks?.at(-1)).toMatchObject({why});
            else expect(broken).toBeNull();
        }
    });
    it('keeps with an answer which line broke, and counts its time without the pauses', async () => {
        vi.useFakeTimers({now: 1_800_000_000_000, toFake: ['Date', 'setInterval', 'clearInterval']});
        try {
            // waiting in the test moves the clock a little too
            const secs = (x: Answer): number => Math.round(x.ms! / 1000);
            const {keeper, all} = shelf();
            let broken: ReturnType<Going['read']> = null;
            const going: Going = {read: () => broken, write: b => void (broken = b)}, wait = (ms: number) => vi.setSystemTime(Date.now() + ms);
            const s = setup(() => { wait(40_000); throw new ProviderError('offline', ''); }, () => { wait(30_000); return turn('tools', build('a', 'Haus', HOUSE)); }, () => new Promise<Turn>(() => undefined), () => { wait(5000); return turn('done'); });
            const page = () => new Chat(s.editor, s.provider, async () => null, keeper, null, null, null, () => 0, going), first = page(), house = s.store.doc.id;
            await first.send('Bau');
            const a = first.entries.at(-1) as Answer;
            expect([a.end, secs(a), a.breaks]).toEqual(['offline', 40, undefined]);
            // a pause of two minutes
            wait(120_000);
            void first.resume(a);
            await vi.waitFor(() => expect(all.get(house)?.said).toHaveLength(2));
            // it is kept with every step, so it is there on another device as well
            expect(secs((all.get(house)!.head as {entries: Entry[]}).entries.at(-1) as Answer)).toBe(70);
            expect(broken).toMatchObject({ms: expect.any(Number)});
            // the page had given its last sign after that
            broken = {...broken!, ms: 82_000};
            wait(60_000);
            const second = page();
            await second.wake();
            const b = second.entries.at(-1) as Answer;
            expect([b.end, secs(b), b.breaks?.map(x => x.why)]).toEqual(['done', 87, ['offline', 'anew']]);
        } finally {
            vi.useRealTimers();
        }
    });
    it('does not go on with a conversation about another house', async () => {
        const s = setup(() => turn('done'));
        const {keeper, all} = shelf();
        await new Chat(s.editor, s.provider, async () => null, keeper).send('x');
        s.store.load(emptyHome('Anderes'));
        const again = new Chat(s.editor, s.provider, async () => null, keeper);
        await again.wake();
        expect(again.entries).toEqual([]);
        expect(all.size).toBe(1);
    });
    it('tells the model what was wrong with its input', async () => {
        const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const s = setup(() => turn('tools', {id: 'a', name: 'change_house', input: {summary: 'x'}}, {id: 'b', name: 'fly', input: {}}, {id: 'c', name: 'zoom_photo', input: {photo: 'photo9', x: 0, y: 0, w: 1, h: 1}}), () => turn('done'));
        await s.chat.send('x');
        expect(s.results(1).map(r => (r.content[0] as {text: string}).text)).toEqual(['operations: is missing', 'there is no tool "fly"', 'there is no photo9; there are no photos']);
        expect(quiet).not.toHaveBeenCalled();
        quiet.mockRestore();
    });
    it('every house has its own conversation, and it is there again when the house is', async () => {
        const s = setup(() => turn('done'), () => turn('done')), {keeper} = shelf(), chat = new Chat(s.editor, s.provider, async () => null, keeper), first = s.store.doc;
        await chat.wake();
        await chat.send('Haus eins');
        s.store.load(emptyHome('Anderes'));
        expect(chat.entries).toHaveLength(0);
        await chat.send('Haus zwei');
        s.store.load(first);
        await vi.waitFor(() => expect(chat.entries).toMatchObject([{text: 'Haus eins'}, {end: 'done'}]));
        chat.reset();
        s.store.load(emptyHome('Drittes'));
        s.store.load(first);
        await new Promise(go => setTimeout(go, 20));
        expect(chat.entries).toHaveLength(0);
    });
    it('an answer never goes on in another house: it stops, and can be gone on with in its own', async () => {
        const other = emptyHome('Anderes');
        const s = setup(() => { s.store.load(other); return turn('tools', build('a', 'x', HOUSE)); }, () => turn('done')), {keeper} = shelf(), first = s.store.doc;
        const chat = new Chat(s.editor, s.provider, async () => null, keeper);
        await chat.wake();
        await chat.send('Bau');
        await vi.waitFor(() => expect(chat.entries).toHaveLength(0));
        expect(Object.keys(s.store.doc.walls)).toHaveLength(0);
        expect(chat.busy).toBe(false);
        s.store.load(first);
        await vi.waitFor(() => expect(chat.entries).toHaveLength(2));
        const a = chat.entries[1] as Answer;
        expect(a.end).toBe('lost');
        // every call has its answer, or the conversation could not go on
        expect(s.results(1)).toMatchObject([{id: 'a', failed: true}]);
        await chat.resume(a);
        expect(a.end).toBe('done');
    });
    it('goes along when the house has to go on as a copy', async () => {
        const s = setup(() => turn('done')), {keeper, all} = shelf(), told = new Set<() => void>();
        const where = {projectId: 'p1', cameFrom: null as string | null, subscribe: (f: () => void) => (told.add(f), () => told.delete(f))};
        const chat = new Chat(s.editor, s.provider, async () => null, keeper, where);
        await chat.send('x');
        Object.assign(where, {projectId: 'p2', cameFrom: 'p1'});
        told.forEach(f => f());
        expect(chat.entries).toHaveLength(2);
        await vi.waitFor(() => expect([...all.keys()]).toEqual(['p1', 'p2']));
    });
    it('begins anew with another house', async () => {
        const s = setup(() => turn('done'));
        await s.chat.send('x');
        s.store.load(emptyHome('Anderes'));
        expect(s.chat.entries).toHaveLength(0);
    });
});

describe('after a long pause', () => {
    const HOUR = 3_600_000, much = {in: 0, out: 1000, read: 200_000, write: 99_000};
    const long = (say = 'Fertig.') => (hear: Hearing): Turn => { hear.text(say); return {stop: 'done', calls: [], usage: much}; };
    const photo = {id: 'photo1', name: 'bad.jpg', kind: 'picture', data: '', width: 1, height: 1, thumb: '', original: new Blob([])} as const;
    const later = (ms: number) => vi.setSystemTime(Date.now() + ms);
    beforeEach(() => void vi.useFakeTimers({toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true}));
    afterEach(() => void vi.useRealTimers());

    it('asks how to go on, but not before the time is over, and not for a short conversation', async () => {
        const s = setup(long(), () => turn('done')), told = vi.fn();
        await s.chat.send('Bau');
        expect(s.chat.pause).toBeNull();
        s.chat.subscribe(told);
        vi.advanceTimersByTime(HOUR - 5000);
        expect([s.chat.pause, told.mock.calls.length]).toEqual([null, 0]);
        // it appears by itself while the page is open
        vi.advanceTimersByTime(6000);
        expect(told).toHaveBeenCalled();
        expect(s.chat.pause!.tokens).toBe(300_000);
        expect(s.chat.pause!.costs.all).toBeCloseTo(3.6);
        expect(s.chat.pause!.costs.recap).toBeLessThan(0.6);
        expect(s.chat.pause!.costs.new).toBeLessThanOrEqual(s.chat.pause!.costs.recap);
        const few = setup(() => turn('done'));
        await few.chat.send('Bau');
        later(5 * HOUR);
        expect(few.chat.pause).toBeNull();
    });
    it('goes on with what was said when one just writes on, keeps what is on the screen, and the photos', async () => {
        const s = setup(() => ({...turn('tools', build('a', 'Haus bauen', HOUSE)), usage: much}), long('Das Bad ist 2,40 m breit.'), long('Ja.'));
        await s.chat.send('Bau das Bad, 2,40 m breit', [photo]);
        later(HOUR + 1);
        await s.chat.send('Und das Fenster?');
        expect(s.opened).toHaveLength(2);
        const words = s.words(2);
        expect(words).toMatch(/^<recap>[\s\S]*photos \(photo1\)[\s\S]*Person: Bau das Bad, 2,40 m breit \[photo1 \(bad\.jpg\)\]\nAssistant: → Haus bauen \[[^\]]*w1[\s\S]*Das Bad ist 2,40 m breit\.\n<\/recap>\n<state>\nHouse "Test"[\s\S]*Und das Fenster\?$/);
        expect(s.chat.entries.map(e => (e.who === 'me' ? [e.text, e.begins?.way] : e.end))).toEqual([['Bau das Bad, 2,40 m breit', undefined], 'done', ['Und das Fenster?', 'recap'], 'done']);
        expect(s.chat.photos.has('photo1')).toBe(true);
        expect([s.chat.pause, s.chat.way]).toEqual([null, 'recap']);
        // the next word is an ordinary one
        expect(s.chat.usage.out).toBe(3000);
    });
    it('begins anew without what was said, and a recap later knows only what came after', async () => {
        const s = setup(long('Alt.'), long('Neu.'), long());
        await s.chat.send('Erstens');
        later(HOUR + 1);
        s.chat.way = 'new';
        await s.chat.send('Zweitens');
        const second = s.opened.length;
        expect(second).toBe(2);
        expect(s.words(1)).not.toContain('Erstens');
        expect(s.words(1)).toContain('House "Test"');
        expect(s.chat.entries).toHaveLength(4);
        later(HOUR + 1);
        await s.chat.send('Drittens');
        expect(s.words(2)).toContain('Person: Zweitens\nAssistant: Neu.');
        expect(s.words(2)).not.toContain('Erstens');
    });
    it('sends everything again when that is wanted', async () => {
        const s = setup(long(), long());
        await s.chat.send('Eins');
        later(HOUR + 1);
        await s.chat.send('Zwei', [], 'all');
        expect([s.opened.length, s.log.length]).toEqual([1, 2]);
        expect(s.words(1)).not.toContain('recap');
    });
    it('is as before when the new beginning is not answered, and nothing written is lost', async () => {
        const s = setup(long(), () => { throw new ProviderError('other', 'no'); }, () => { throw new ProviderError('offline', 'gone'); }, long('Da.'));
        await s.chat.send('Eins');
        later(HOUR + 1);
        await s.chat.send('Zwei', [photo]);
        expect(s.last().end).toBe('other');
        expect([s.chat.draft.text, s.chat.draft.photos.length]).toEqual(['Zwei', 1]);
        expect(s.chat.entries.some(e => e.who === 'me' && e.begins)).toBe(false);
        // the line broke: it goes on from the recap
        await s.chat.send('Zwei');
        expect(s.last().end).toBe('offline');
        await s.chat.resume(s.last());
        expect(s.last().end).toBe('done');
        expect(s.words(1)).toContain('<recap>');
    });
    it('goes for a conversation from before any of this was kept too', async () => {
        const s = setup(long('Weiter.')), {keeper, all} = shelf(), house = s.store.doc.id;
        const usage = {in: 8, out: 985, read: 624_000, write: 318_000};
        all.set(house, {photos: [], said: [{say: []}, {answer: []}], head: {
            usage, count: 2, refs: new Refs().dump(), known: 'other', after: '', session: 'head',
            entries: [{who: 'me', id: 1, text: 'Alt', photos: []}, {who: 'it', id: 2, pieces: [{kind: 'text', text: 'Gebaut.'}], end: 'done', steps: 0, after: null, undone: false, usage, solid: 1}],
        }});
        const chat = new Chat(s.editor, s.provider, async () => null, keeper);
        await chat.wake();
        expect(chat.pause).not.toBeNull();
        // the price of what was used before is filled in
        expect(chat.usage.usd).toBeCloseTo(3.80, 1);
        await chat.send('Weiter');
        expect(s.words(0)).toContain('Person: Alt\nAssistant: Gebaut.');
        expect(chat.entries).toHaveLength(4);
    });
    it('shortens old answers in a recap, never what the person said', () => {
        const talk = Array.from({length: 40}, (_, i): Entry[] => [{who: 'me', id: 2 * i, text: `Wunsch ${i}`, photos: []},
            {who: 'it', id: 2 * i + 1, pieces: [{kind: 'note', text: 'laut gedacht'}, {kind: 'text', text: 'lang '.repeat(400)}], end: 'done', steps: 0, after: null, undone: false, usage, solid: 0}]).flat();
        const text = recap(talk);
        expect(text.length).toBeLessThan(26_000);
        for (let i = 0; i < 40; i++) expect(text).toContain(`Wunsch ${i}\n`);
    });
});

describe('another model, the choice when it is wanted, and what an answer may cost', () => {
    const large = (write: number, read = 0) => (): Turn => ({stop: 'done', calls: [], usage: {in: 0, out: 1000, read, write}});
    it('switches at once in a small conversation and asks in a large one', async () => {
        const s = setup(large(20_000), large(300_000), large(1));
        await s.chat.send('Eins');
        expect(s.chat.pause).toBeNull();
        s.now.model = 'b';
        // the instructions alone are larger than what was said: nothing would be saved
        expect(s.chat.pause).toBeNull();
        await s.chat.send('Zwei');
        expect([s.now.held, s.opened.length]).toEqual(['b', 1]);
        expect(s.chat.pause).toBeNull();
        s.now.model = 'a';
        expect(s.chat.pause).toMatchObject({why: 'model', cold: true, tokens: 301_000});
        // set back: nothing has happened
        s.now.model = 'b';
        expect(s.chat.pause).toBeNull();
        s.now.model = 'a';
        await s.chat.send('Drei', [], 'all');
        expect([s.now.held, s.opened.length]).toEqual(['a', 1]);
    });
    it('puts the choice there when somebody asks for it, and away again', async () => {
        const s = setup(large(100_000), () => turn('done'));
        await s.chat.send('Eins');
        expect(s.chat.weight).toMatchObject({cold: false, tokens: 101_000});
        expect(s.chat.weight!.costs.all).toBeCloseTo(0.303);
        s.chat.choose('new');
        expect([s.chat.pause?.why, s.chat.way]).toEqual(['asked', 'new']);
        s.chat.choose('all');
        expect([s.chat.pause, s.chat.way]).toEqual([null, 'recap']);
        s.chat.choose('recap');
        await s.chat.send('Zwei');
        expect(s.words(1)).toContain('<recap>');
        expect(s.chat.pause).toBeNull();
    });
    it('stops before the next request when the answer has cost as much as was said, and goes on for as much again', async () => {
        const dear = (id: string) => (): Turn => ({stop: 'tools', calls: [build(id, 'Bauen', {op: 'site', name: id})], usage: {in: 0, out: 1, read: 0, write: 0, usd: 0.6}});
        const s = setup(dear('a'), dear('b'), dear('c'), dear('d'), () => turn('done'));
        s.now.ask = 1;
        await s.chat.send('Bau');
        expect([s.last().end, s.last().steps, s.store.doc.name]).toEqual(['spent', 2, 'b']);
        expect(s.chat.canResume(s.last())).toBe(true);
        await s.chat.resume(s.last());
        expect([s.last().end, s.last().steps]).toEqual(['spent', 4]);
        s.now.ask = 0;
        await s.chat.resume(s.last());
        expect(s.last().end).toBe('done');
        expect(s.chat.entries).toHaveLength(2);
    });
    it('can go on after the limit of the month, with nothing lost', async () => {
        const s = setup(() => { throw new ProviderError('limit', ''); }, () => turn('done'));
        await s.chat.send('Bau');
        expect([s.last().end, s.chat.canResume(s.last())]).toEqual(['limit', true]);
        await s.chat.resume(s.last());
        expect(s.last().end).toBe('done');
        expect(s.words(0)).toContain('Bau');
    });
});

describe('what goes to the model', () => {
    it('leaves out the thinking and the calls of a model that was relieved', () => {
        const fallback = {type: 'fallback', from: {model: 'a'}, to: {model: 'b'}};
        const all = [{type: 'thinking', thinking: '', signature: 's'}, {type: 'text', text: '1'}, {type: 'tool_use', id: 'x', name: 'look', input: {}}, fallback, {type: 'thinking', thinking: '', signature: 't'}, {type: 'tool_use', id: 'y', name: 'look', input: {}}];
        expect(kept(all as never)).toEqual([all[1], fallback, all[4], all[5]]);
        expect(kept(all.slice(0, 3) as never)).toEqual(all.slice(0, 3));
    });
    it('knows every type of the catalogue and says the same every time', () => {
        const text = systemText();
        for (const t of allItemTypes()) if (!t.id.startsWith('asset:') && !t.retired) expect(text, t.id).toMatch(new RegExp(`[:;] ${t.id}[\\^*]? `));
        expect(systemText()).toBe(text);
        expect(operationText()).toContain('at: Point');
        expect(text).not.toContain('undefined');
    });
});

describe('the way to Claude', () => {
    it('asks again when the page was frozen and the line is dead, though nobody says so', async () => {
        const events = [['message_start', {message: {id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: {input_tokens: 1, output_tokens: 1}}}],
            ['content_block_start', {index: 0, content_block: {type: 'text', text: ''}}], ['content_block_delta', {index: 0, delta: {type: 'text_delta', text: 'Da.'}}], ['content_block_stop', {index: 0}],
            ['message_delta', {delta: {stop_reason: 'end_turn', stop_sequence: null}, usage: {output_tokens: 2}}], ['message_stop', {}]].map(([type, e]) => `event: ${type as string}\ndata: ${JSON.stringify({type, ...(e as object)})}\n\n`);
        let calls = 0;
        vi.stubGlobal('fetch', async (_: unknown, init: RequestInit) => new Response(new ReadableStream({
            start(c) {
                const dead = ++calls === 1;
                for (const e of dead ? events.slice(0, 3) : events) c.enqueue(new TextEncoder().encode(e));
                if (!dead) c.close();
                init.signal?.addEventListener('abort', () => { try { c.error(new DOMException('', 'AbortError')); } catch { /* over already */ } });
            },
        }), {headers: {'content-type': 'text/event-stream'}}));
        await import('@anthropic-ai/sdk');
        vi.useFakeTimers();
        try {
            const session = anthropic(() => ({key: 'k', model: 'claude-opus-5-6', effort: 'low', here: false, ask: 0, month: 0})).open({system: 's', tools: []}), heard: string[] = [];
            session.say([{kind: 'text', text: 'x'}]);
            const answer = session.turn({text: x => void heard.push(x), note: () => undefined, call: () => undefined, again: () => void heard.push('again')}, new AbortController().signal);
            await vi.advanceTimersByTimeAsync(6000);
            expect(heard).toEqual(['Da.']);
            // the phone is locked for five minutes
            vi.setSystemTime(Date.now() + 300_000);
            await vi.advanceTimersByTimeAsync(50_000);
            expect((await answer).stop).toBe('done');
            expect(heard).toEqual(['Da.', 'again', 'Da.']);
            const {head, said} = session.dump();
            expect(said).toHaveLength(2);
            expect(JSON.stringify(head)).not.toContain('"k"');
        } finally {
            vi.useRealTimers();
            vi.unstubAllGlobals();
        }
    });
    it('counts what is spent from this browser, stops at the limit, and takes another model from one message to the next', async () => {
        const kept = new Map<string, string>([['sh.assistant', JSON.stringify({key: 'k', month: 0.01})]]), bodies: {model: string; messages: unknown[]; system: unknown}[] = [];
        const sse = [['message_start', {message: {id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: {input_tokens: 1000, output_tokens: 1}}}],
            ['content_block_start', {index: 0, content_block: {type: 'text', text: ''}}], ['content_block_delta', {index: 0, delta: {type: 'text_delta', text: 'Da.'}}], ['content_block_stop', {index: 0}],
            ['message_delta', {delta: {stop_reason: 'end_turn', stop_sequence: null}, usage: {output_tokens: 100}}], ['message_stop', {}]].map(([type, e]) => `event: ${type as string}\ndata: ${JSON.stringify({type, ...(e as object)})}\n\n`).join('');
        vi.stubGlobal('localStorage', {getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v)});
        vi.stubGlobal('fetch', async (_: unknown, init: RequestInit) => (bodies.push(await new Response(init.body).json() as never), new Response(sse, {headers: {'content-type': 'text/event-stream'}})));
        try {
            await findServer(true);
            const session = anthropic(readSettings).open({system: 's', tools: []}), hear = {text: () => undefined, note: () => undefined, call: () => undefined, again: () => undefined};
            const ask = () => {
                session.say([{kind: 'text', text: 'x'}]);
                return session.turn(hear, new AbortController().signal).then(t => t.usage.usd, (e: ProviderError) => e.why);
            };
            expect(await ask()).toBeCloseTo(0.006);
            expect(spentHere()).toBeCloseTo(0.006);
            writeSettings({model: 'claude-sonnet-5-6'});
            expect([session.switched, session.price({in: 1e6, out: 0, read: 0, write: 0}), session.price({in: 1e6, out: 0, read: 0, write: 0}, true)]).toEqual([true, 4, 2]);
            session.adopt();
            expect(session.switched).toBe(false);
            expect(await ask()).toBeCloseTo(0.003);
            writeSettings({model: 'claude-opus-5-6'});
            session.adopt();
            await ask();
            // what was said before goes along word for word
            expect(bodies.map(b => b.model)).toEqual(['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-opus-5-6']);
            expect(bodies[2]!.system).toEqual(bodies[0]!.system);
            // put together from pieces, and letter for letter what it would be in one
            const said = [{role: 'user', content: 'Küche, „links“ → 3 m'}, {role: 'assistant', content: [{type: 'text', text: '["sourhouse:said"]'}]}], whole = {model: 'm', messages: said, system: 'ä'};
            expect(await bodyOf(JSON.stringify({...whole, messages: ['sourhouse:said']}), said).text()).toBe(JSON.stringify(whole));
            // 1.5 cents, with a limit of one
            expect(await ask()).toBe('limit');
            expect(bodies).toHaveLength(3);
            writeSettings({month: 1});
            expect(await ask()).toBeCloseTo(0.006);
            // another month
            kept.set('sh.assistant.spent', JSON.stringify({month: '2020-01', usd: 50}));
            expect(spentHere()).toBe(0);
        } finally {
            vi.unstubAllGlobals();
        }
    });
    it('says whose trouble it is: Anthropic\'s own, or that of the server on the way there', async () => {
        const json = (type: string, message = 'm') => JSON.stringify({type: 'error', error: {type, message}}), theirs = {'x-sourhouse-from': 'anthropic'};
        let next: () => Response;
        vi.stubGlobal('location', {protocol: 'https:'});
        vi.stubGlobal('document', {baseURI: 'https://house.example/'});
        vi.stubGlobal('window', undefined);
        vi.stubGlobal('fetch', async (url: unknown) => (String(url).endsWith('/status')
            ? new Response(JSON.stringify({service: 'sourhouse', login: false, user: null, projects: true, key: true}), {headers: {'content-type': 'application/json'}}) : next()));
        try {
            await findServer(true);
            const session = anthropic(() => ({key: '', model: 'claude-opus-5-6', effort: 'low', here: false, ask: 0, month: 0})).open({system: 's', tools: []});
            session.say([{kind: 'text', text: 'x'}]);
            const why = async (status: number, body: string, headers: Record<string, string> = {}): Promise<string> => {
                next = () => new Response(body, {status, headers: {'content-type': status === 200 ? 'text/event-stream' : 'application/json', 'x-should-retry': 'false', ...headers}});
                return session.turn({text: () => undefined, note: () => undefined, call: () => undefined, again: () => undefined}, new AbortController().signal).then(() => 'answered', (e: ProviderError) => e.why);
            };
            // the web server before ours, and ours
            for (const status of [500, 502, 503, 504]) expect(await why(status, '<html>Bad Gateway</html>', {'content-type': 'text/html'}), `${status}`).toBe('server');
            expect(await why(502, json('api_error', 'the server cannot reach Anthropic'))).toBe('offline');
            expect(await why(403, json('limit_reached'))).toBe('limit');
            expect(await why(403, json('permission_error'), theirs)).toBe('key');
            // passed on
            for (const status of [500, 503, 529]) expect(await why(status, json('api_error'), theirs), `${status}`).toBe('busy');
            expect(await why(529, json('overloaded_error'))).toBe('busy');
            expect(await why(200, `event: error\ndata: ${json('overloaded_error')}\n\n`, theirs)).toBe('busy');
        } finally {
            vi.unstubAllGlobals();
            await findServer(true);
        }
    });
});
