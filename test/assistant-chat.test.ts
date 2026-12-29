import {describe, expect, it, vi} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {kept} from '../src/assistant/anthropic.ts';
import {Chat, type Answer} from '../src/assistant/chat.ts';
import {operationText, systemText} from '../src/assistant/knowledge.ts';
import {ProviderError, type Call, type Content, type Hearing, type Provider, type Result, type Turn} from '../src/assistant/provider.ts';
import {allItemTypes} from '../src/catalog/index.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';

const usage = {in: 10, out: 5, read: 100, write: 0};
const turn = (stop: Turn['stop'], ...calls: Call[]): Turn => ({stop, calls, usage});
const HOUSE = {op: 'house', x: 0, y: 0, width: 10, depth: 8};
const build = (id: string, summary: string, ...operations: unknown[]): Call => ({id, name: 'change_house', input: {summary, operations}});

/** a model that follows a script; it notes down what it is told */
function setup(...script: ((hear: Hearing, signal: AbortSignal) => Turn | Promise<Turn>)[]) {
    const editor = new Editor(new Store(emptyHome('Test')));
    editor.store.addReconciler(reconcileRooms);
    const log: ({say: Content[]} | {answer: Result[]})[] = [];
    const provider: Provider = {
        open: () => ({
            say: c => void log.push({say: c}), answer: r => void log.push({answer: r}), mark: () => log.length, back: n => void log.splice(n),
            turn: async (hear, signal) => {
                const next = script.shift();
                if (!next) throw new Error('the script is over');
                const r = await next(hear, signal);
                for (const c of r.calls) hear.call(c.id, c.name, c.input);
                return r;
            },
        }),
    };
    const chat = new Chat(editor, provider, async () => null);
    const last = () => chat.entries.at(-1) as Answer;
    const words = (i: number) => (log[i] as {say: Content[]}).say.map(c => (c.kind === 'text' ? c.text : c.kind)).join('\n');
    const results = (i: number) => (log[i] as {answer: Result[]}).answer;
    return {editor, store: editor.store, chat, log, last, words, results};
}

describe('the conversation', () => {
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
    it('forgets what was refused or never arrived', async () => {
        const s = setup(() => turn('refused'), () => { throw new ProviderError('key', 'invalid x-api-key'); }, () => turn('done'));
        await s.chat.send('x');
        expect(s.last().end).toBe('refused');
        expect(s.log).toHaveLength(0);
        await s.chat.send('y');
        expect(s.last()).toMatchObject({end: 'key', detail: 'invalid x-api-key'});
        await s.chat.send('z');
        expect(s.log).toHaveLength(1);
        expect(s.words(0)).toContain('House "Test"');
    });
    it('tells the model what was wrong with its input', async () => {
        const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const s = setup(() => turn('tools', {id: 'a', name: 'change_house', input: {summary: 'x'}}, {id: 'b', name: 'fly', input: {}}, {id: 'c', name: 'zoom_photo', input: {photo: 'photo9', x: 0, y: 0, w: 1, h: 1}}), () => turn('done'));
        await s.chat.send('x');
        expect(s.results(1).map(r => (r.content[0] as {text: string}).text)).toEqual(['operations: is missing', 'there is no tool "fly"', 'there is no photo9; there are no photos']);
        expect(quiet).not.toHaveBeenCalled();
        quiet.mockRestore();
    });
    it('begins anew with another house', async () => {
        const s = setup(() => turn('done'));
        await s.chat.send('x');
        s.store.load(emptyHome('Anderes'));
        expect(s.chat.entries).toHaveLength(0);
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
        for (const t of allItemTypes()) if (!t.id.startsWith('asset:')) expect(text).toContain(`\n${t.id}|`);
        expect(systemText()).toBe(text);
        expect(operationText()).toContain('at: Point');
        expect(text).not.toContain('undefined');
    });
});
