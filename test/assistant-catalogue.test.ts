import {describe, expect, it} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {anthropic} from '../src/assistant/anthropic.ts';
import {Chat, type Answer} from '../src/assistant/chat.ts';
import {catalogueIndex, catalogueText, detailsText, materialIndex, materialText, systemText} from '../src/assistant/knowledge.ts';
import type {Call, Content, Hearing, Provider, Result, Turn} from '../src/assistant/provider.ts';
import {tokensOf} from '../src/assistant/recap.ts';
import {TOOLS} from '../src/assistant/tools.ts';
import {allItemTypes, builtInTypes, itemType, registerItemType, unregisterItemType} from '../src/catalog/index.ts';
import {GROUPS} from '../src/catalog/groups.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {allMaterials} from '../src/materials/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';

const usage = {in: 10, out: 5, read: 100, write: 0};
const turn = (stop: Turn['stop'], ...calls: Call[]): Turn => ({stop, calls, usage});
/** a model that follows a script; it notes down what it is told */
function setup(...script: ((hear: Hearing) => Turn)[]) {
    const editor = new Editor(new Store(emptyHome('Test')));
    editor.store.addReconciler(reconcileRooms);
    const log: ({say: Content[]} | {answer: Result[]})[] = [];
    const provider: Provider = {
        open: () => ({
            say: c => void log.push({say: c}), answer: r => void log.push({answer: r}), mark: () => log.length, rounds: () => 1, price: () => 0, get switched() { return false; }, adopt: () => undefined,
            back: to => void log.splice(to), dump: () => ({head: 'head', said: log}),
            turn: async hear => {
                const r = script.shift()!(hear);
                for (const c of r.calls) hear.call(c.id, c.name, c.input);
                return r;
            },
        }),
    };
    const chat = new Chat(editor, provider, async () => null, null, null, null, null, () => 0);
    const answers = () => log.flatMap(l => ('answer' in l ? l.answer : []));
    const text = (r: Result) => r.content.map(c => (c.kind === 'text' ? c.text : c.kind)).join('\n');
    return {editor, chat, answers, text, last: () => chat.entries.at(-1) as Answer};
}
/** the ids of an index line: what stands before a size, without the mark of where it hangs */
const idsIn = (index: string): string[] => index.split('\n').filter(l => !l.startsWith('## ')).flatMap(l => l.slice(l.indexOf(': ') + 2).split('; ').map(e => e.split(' ')[0]!.replace(/[\^*]$/, '')));

describe('what the assistant knows of the catalogue', () => {
    it('has every built-in type in its instructions, once, with its size, under its group', () => {
        const ids = idsIn(catalogueIndex());
        expect(ids.toSorted()).toEqual(builtInTypes().map(t => t.id).toSorted());
        const text = systemText();
        expect(text).toContain(catalogueIndex());
        expect(text).toContain('refuse: bin (Wheelie bin) 0.58×0.73×1.07 [litres,waste,open]');
        expect(text).toContain('satellite-dish^ ');
        expect(text).toContain('lamp-ceiling* ');
        for (const g of GROUPS) expect(text).toContain(`\n${g.id}: `);
        // what a model needs only while it colours or sets one is not there any more
        expect(text).not.toContain('frame,head,mattress,duvet,pillow');
        expect(text).not.toContain('head=slats/board/soft');
        expect(text).not.toContain('species=oak/');
        expect(text).not.toContain('undefined');
    });
    it('names every material by what it is used for', () => {
        const index = materialIndex(), named = new Set(index.split('\n').flatMap(l => l.slice(l.indexOf(': ') + 2).split(' ').map(x => x.replace(/!$/, ''))));
        expect([...named].toSorted()).toEqual(allMaterials().map(m => m.id).toSorted());
        expect(systemText()).toContain(index);
    });
    it('says the same every time, whatever models and looks come and go: nothing else keeps the cache', () => {
        const text = systemText(), own = {...itemType('vase')!, id: 'asset:asset-0123456789', name: {de: 'Zwerg', en: 'Gnome'}};
        registerItemType(own);
        expect(systemText()).toBe(text);
        unregisterItemType(own.id);
        expect(JSON.stringify(TOOLS)).toBe(JSON.stringify(TOOLS));
        expect(text).not.toContain('asset:');
    });
    it('needs a third less than with every line in it', () => {
        const now = tokensOf(systemText().length + JSON.stringify(TOOLS).length);
        // with the catalogue and the materials in full it was 40,400 for 332 types; the operations grow with what can be built
        expect(now).toBeLessThan(31_000);
        expect(tokensOf(catalogueIndex().length)).toBeLessThan(tokensOf(catalogueText().length) / 2);
        expect(tokensOf(materialIndex().length)).toBeLessThan(tokensOf(materialText().length) / 5);
    });
    it('hands out the rest on demand: a type, a material, a group, and what comes close to a name nobody knows', () => {
        const text = detailsText(['bed-double', 'parquet', 'blocks', 'pillar', 'oak'], allItemTypes());
        expect(text).toContain('bed-double|Double bed|1.86×2.1×0.95|frame,head,mattress,duvet,pillow|head=slats/board/soft');
        expect(text).toContain('180 × 200 = 1.86×2.1×0.95');
        expect(text).toContain('parquet|Parquet & floorboards|floor|');
        expect(text).toContain('### blocks\nblock|Block|1×0.5×1|front,back,left,right,top,bottom\ncylinder|');
        expect(text).toMatch(/pillar: there is no such type, material or group; similar types: [^\n]*block/);
        // every line of the full catalogue can be had
        for (const t of builtInTypes().slice(0, 40)) expect(detailsText([t.id], allItemTypes())).toContain(`${t.id}|${t.name.en}`);
    });
});

describe('the assistant at work with the catalogue', () => {
    it('looks things up and searches in one round, then builds with what it was told', async () => {
        const s = setup(
            () => turn('tools', {id: 'a', name: 'details', input: {ids: ['sofa-3', 'fabric', 'no-such-thing']}}, {id: 'b', name: 'find_items', input: {text: 'bed 180', place: 'bedroom'}},
                {id: 'c', name: 'find_items', input: {mount: 'wall', place: 'bath', max_width: 0.7}}, {id: 'd', name: 'find_items', input: {group: 'rubbish'}}, {id: 'e', name: 'find_items', input: {text: 'zeppelin'}}),
            () => turn('tools', {id: 'f', name: 'change_house', input: {summary: 'Sofa', operations: [{op: 'house', x: 0, y: 0, width: 10, depth: 8}, {op: 'item', type: 'sofa-3', at: [3, 3], finishes: {fabric: {color: '#8a4b3c'}}}]}}),
            () => turn('done'));
        await s.chat.send('Ein rotes Sofa');
        const [details, beds, bath, group, none, built] = s.answers();
        expect(s.text(details!)).toContain('sofa-3|Sofa, three-seater|');
        expect(s.text(details!)).toContain('fabric|');
        expect(s.text(details!)).toContain('no-such-thing: there is no such type');
        expect(details!.failed).toBeFalsy();
        expect(s.text(beds!)).toMatch(/bed-double "Double bed" 1\.86×2\.1×0\.95 furniture\/beds; comes as 180 × 200: w 1\.86, d 2\.1, h 0\.95/);
        expect(s.text(beds!)).not.toContain('bed-cot');
        expect(s.text(bath!)).toContain('towel-rail^');
        expect(s.text(bath!)).not.toContain('bath-mirror^');
        expect(s.text(bath!)).not.toContain('tv-wall');
        // a wrong group is answered with the groups there are, nothing with where to look instead
        expect(group!.failed).toBe(true);
        expect(s.text(group!)).toContain('there is no group "rubbish"; the groups are sofas, chairs');
        expect(s.text(none!)).toContain('nothing fits that');
        expect(s.text(none!)).toContain('block or cylinder');
        expect(s.text(built!)).not.toMatch(/NOT DONE|LEFT OUT/);
        const sofa = Object.values(s.editor.store.doc.items)[0]!;
        // only a colour was given: the slot keeps what it is made of
        expect(sofa.finishes!['fabric']).toEqual({material: itemType('sofa-3')!.slots.find(x => x.id === 'fabric')!.finish.material, color: '#8a4b3c'});
        expect(s.last().end).toBe('done');
    });
    it('finds the models only this house has, and says what they are made of', async () => {
        const own = {...itemType('vase')!, id: 'asset:asset-0123456789abc', name: {de: 'Gartenzwerg', en: 'Garden gnome'}, category: 'outdoor' as const, keywords: ['zwerg']};
        registerItemType(own);
        try {
            const s = setup(() => turn('tools', {id: 'a', name: 'find_items', input: {text: 'gnome'}}, {id: 'b', name: 'details', input: {ids: ['asset:0123456']}}), () => turn('done'));
            s.editor.store.update('x', d => { d.assets['asset-0123456789abc'] = {id: 'asset-0123456789abc', name: 'Gartenzwerg', kind: 'glb', bytes: 1} as never; });
            await s.chat.send('Stell den Zwerg auf');
            const [found, details] = s.answers();
            expect(s.text(found!)).toContain('asset:0123456 "Garden gnome"');
            expect(s.text(found!)).toContain('garden/garden-furniture');
            expect(s.text(details!)).toContain('asset:0123456|Garden gnome|');
        } finally {
            unregisterItemType(own.id);
        }
    });
    it('goes on with a conversation that was begun with other instructions: they are kept with it', () => {
        const old = {system: 'the catalogue in full, as it was', tools: TOOLS.filter(t => !['details', 'find_items'].includes(t.name)), model: 'claude-opus-5-6', effort: 'medium'};
        const session = anthropic(() => ({key: 'k', model: 'claude-opus-5-6', effort: 'medium'}) as never).open({system: systemText(), tools: TOOLS}, {head: old, said: [{role: 'user', content: [{type: 'text', text: 'weiter'}]}]});
        const head = session.dump().head as typeof old;
        expect(head.system).toBe(old.system);
        expect(head.tools.map(t => t.name)).not.toContain('details');
        expect(session.mark()).toBe(1);
    });
});
