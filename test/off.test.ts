// Deactivated things: on the plan, and nowhere else.
import {strFromU8, unzipSync} from 'fflate';
import {describe, expect, it} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {describe as tell, selectionText} from '../src/assistant/describe.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {itemType} from '../src/catalog/index.ts';
import {setLanguage, t} from '../src/i18n/index.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {modelGlb} from '../src/io/model-glb.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import {registerModelActions} from '../src/model/actions.ts';
import {canBeOff, copyEntities, hiddenWindows, itemClearance, pasteEntities, setOff} from '../src/model/commands/index.ts';
import type {EntityKind, EntityRef, HomeDoc, Id, Item} from '../src/model/types.ts';
import {planSvg} from '../src/plan2d/export.ts';
import {washPaper} from '../src/plan2d/palette.ts';
import {pick} from '../src/plan2d/pick.ts';
import {planScene} from '../src/plan2d/scene.ts';
import {surfaceAt} from '../src/tools/item.ts';
import {SelectTool} from '../src/tools/select.ts';
import {exportHouse} from './io-house.ts';

setLanguage('de');
const image = async () => ({bytes: new Uint8Array(8), mime: 'image/png' as const});
const start = (doc: HomeDoc = exportHouse()) => {
    const e = new Editor();
    registerModelActions(e);
    e.store.load(doc);
    return e;
};
const first = (doc: HomeDoc, kind: 'items' | 'zones' | 'barriers'): Id => Object.keys(doc[kind])[0]!;
const lampIn = (doc: HomeDoc): Item => Object.values(doc.items).find(i => itemType(i.type)?.light)!;
const some = (doc: HomeDoc): EntityRef[] => [{kind: 'item', id: lampIn(doc).id}, {kind: 'zone', id: first(doc, 'zones')}, {kind: 'barrier', id: first(doc, 'barriers')}];
const offDoc = (): {doc: HomeDoc; refs: EntityRef[]} => {
    const doc = structuredClone(exportHouse()), refs = some(doc);
    expect(setOff(doc, refs, true)).toBe(3);
    return {doc, refs};
};

describe('the command', () => {
    it('turns one thing off and on again, in one step each, and keeps it selected', () => {
        const e = start(), ref = some(e.store.doc)[0]!, before = e.store.doc;
        e.store.select([ref]);
        expect(t(e.actions.get('edit.hide')!.label)).toBe('Deaktivieren');
        e.run('edit.hide');
        expect(e.store.doc.items[ref.id]!.hidden).toBe(true);
        expect(e.store.selection).toEqual([ref]);
        expect(t(e.actions.get('edit.hide')!.label)).toBe('Aktivieren');
        e.run('edit.hide');
        expect('hidden' in e.store.doc.items[ref.id]!).toBe(false);
        e.store.undo();
        e.store.undo();
        expect(e.store.doc.items).toEqual(before.items);
    });
    it('of a mixed selection turns all off first, then all on, and leaves walls alone', () => {
        const e = start(), refs = some(e.store.doc), wall: EntityRef = {kind: 'wall', id: Object.keys(e.store.doc.walls)[0]!};
        e.store.update('one', d => void setOff(d, [refs[0]!], true));
        e.store.select([...refs, wall]);
        e.run('edit.hide');
        const off = () => [e.store.doc.items[refs[0]!.id]!, e.store.doc.zones[refs[1]!.id]!, e.store.doc.barriers[refs[2]!.id]!].map(x => x.hidden ?? false);
        expect(off()).toEqual([true, true, true]);
        expect(e.store.doc.walls[wall.id]!.hidden).toBeUndefined();
        expect(e.toast?.text).toContain('2 Dinge deaktiviert');
        expect(e.toast?.text).toContain('Möbel, Flächen und Zäune');
        e.run('edit.hide');
        expect(off()).toEqual([false, false, false]);
    });
    it('has nothing to say to walls, rooms, roofs, openings and stairs', () => {
        const e = start(), {doc} = e.store;
        for (const [kind, rec] of [['wall', doc.walls], ['room', doc.rooms], ['roof', doc.roofs], ['opening', doc.openings], ['stair', doc.stairs]] as [EntityKind, Record<Id, unknown>][]) {
            const id = Object.keys(rec)[0]!;
            expect(canBeOff(doc, {kind, id}), kind).toBe(false);
            e.store.select([{kind, id}]);
            expect(e.actions.get('edit.hide')!.enabled!(), kind).toBe(false);
        }
    });
    it('brings all back at once', () => {
        const e = start(offDoc().doc);
        expect(e.actions.get('edit.showAll')!.enabled!()).toBe(true);
        e.run('edit.showAll');
        expect(JSON.stringify(e.store.doc)).not.toContain('"hidden"');
        expect(e.actions.get('edit.showAll')!.enabled!()).toBe(false);
    });
    it('goes along with a copy, and "select all" takes it too', () => {
        const {doc, refs} = offDoc(), made = pasteEntities(doc, copyEntities(doc, refs), doc.levels[0]!.id, {x: 1, y: 0});
        expect(doc.items[made.find(r => r.kind === 'item')!.id]!.hidden).toBe(true);
        const e = start(offDoc().doc), on = e.store.doc.items[refs[0]!.id]!.levelId;
        e.store.setLevel(on);
        e.run('edit.selectAll');
        expect(e.store.isSelected('item', refs[0]!.id)).toBe(true);
    });
});

describe('where it is and is not', () => {
    it('is not built: no part, no light', () => {
        const {doc, refs} = offDoc(), all = new HouseBuilder().build(exportHouse()), m = new HouseBuilder().build(doc);
        for (const r of refs) {
            expect(all.parts.some(p => p.ref.id === r.id), r.kind).toBe(true);
            expect(m.parts.some(p => p.ref.id === r.id), r.kind).toBe(false);
        }
        expect(all.lights.some(l => l.ref.id === refs[0]!.id)).toBe(true);
        expect(m.lights.some(l => l.ref.id === refs[0]!.id)).toBe(false);
    });
    it('is drawn on the plan of the screen in its own look, and can be taken there', () => {
        const {doc, refs} = offDoc(), o = {furniture: true, roof: false, below: false, floors: true, dimensions: false, wash: washPaper};
        for (const r of refs) {
            const levelId = (r.kind === 'item' ? doc.items : r.kind === 'zone' ? doc.zones : doc.barriers)[r.id]!.levelId;
            const node = (off: boolean) => planScene(doc, levelId, {...o, off}).nodes.find(x => x.key === `${r.kind}:${r.id}`);
            expect(node(true)?.svg, r.kind).toMatch(/^<g class="off">.*class="off-edge"/);
            expect(node(false), r.kind).toBeUndefined();
        }
        const i = doc.items[refs[0]!.id]!;
        expect(pick(doc, i.levelId, i, {tolerance: 0.01, furniture: true, roof: false, selection: []})).toMatchObject({kind: 'item', id: i.id});
    });
    it('gives way to what is really there', () => {
        const doc = structuredClone(exportHouse()), i = lampIn(doc);
        doc.items['twin'] = {...i, id: 'twin', w: i.w * 1.5, d: i.d * 1.5};
        const at = () => pick(doc, i.levelId, i, {tolerance: 0.01, furniture: true, roof: false, selection: []})!.id;
        expect(at()).toBe(i.id);
        i.hidden = true;
        expect(at()).toBe('twin');
    });
    it('is not in the plan as a file', () => {
        const {doc} = offDoc();
        for (const l of doc.levels) expect(planSvg(doc, l.id)).not.toContain('class="off"');
    });
    it('has its handles and measures on the plan only', () => {
        const e = start(offDoc().doc), tool = new SelectTool(), ref = some(e.store.doc)[0]!;
        tool.activate(e);
        e.store.setLevel(e.store.doc.items[ref.id]!.levelId);
        e.store.select([ref]);
        expect(tool.overlay().length).toBeGreaterThan(0);
        expect(tool.overlay().every(s => s.view === '2d')).toBe(true);
        e.store.update('on', d => void setOff(d, [ref], false));
        expect(tool.overlay().some(s => s.view !== '2d')).toBe(true);
    });
    it('is in nobody\'s way', () => {
        const base = exportHouse(), levelId = base.levels[0]!.id;
        const doc: HomeDoc = {...structuredClone(base), walls: {}, openings: {}, rooms: {}, items: {}};
        const put = (id: string, x: number): Item => (doc.items[id] = {id, levelId, type: 'table', x, y: 50, elevation: 0, rotation: 0, w: 1, d: 1, h: 0.75});
        put('a', 0);
        put('b', 3);
        expect(itemClearance(doc, doc.items['a']!, 'right')?.value).toBeCloseTo(2, 6);
        const type = Object.values(base.items).find(i => itemType(i.type)?.surface === 1)!.type;
        doc.items['b']!.type = type;
        expect(surfaceAt(doc, levelId, {x: 3, y: 50}, new Set())).toBeCloseTo(0.75, 6);
        doc.items['b']!.hidden = true;
        expect(itemClearance(doc, doc.items['a']!, 'right')).toBeNull();
        expect(surfaceAt(doc, levelId, {x: 3, y: 50}, new Set())).toBeLessThan(0.75);
        expect(hiddenWindows(base, {...doc.items['b']!})).toEqual([]);
    });
});

describe('what leaves the program', () => {
    it('leaves it out of both GLB files', async () => {
        const {doc, refs} = offDoc(), m = new HouseBuilder().build(doc);
        const text = (glb: Uint8Array) => strFromU8(glb.subarray(20, 20 + new DataView(glb.buffer).getUint32(12, true)));
        const feezal = text((await feezalGlb(doc, m)).glb), plain = text((await modelGlb(doc, m, image)).glb);
        for (const r of refs) {
            expect(feezal).not.toContain(`"${r.id}"`);
            expect(plain).not.toContain(`"${r.id}"`);
        }
    });
    it('takes it to Sweet Home 3D as a piece that is not visible, with its model', async () => {
        const {doc, refs} = offDoc(), files = unzipSync(await sh3dFile(doc, new HouseBuilder().build(doc), image)), xml = strFromU8(files['Home.xml']!);
        for (const r of refs) {
            const tag = xml.match(new RegExp(`<\\w+ id=["']${r.id}["'][^>]*>`))![0], model = /model=["']([^"']+)/.exec(tag)![1]!;
            expect(tag).toMatch(/ visible=["']false/);
            expect(files[model]!.length).toBeGreaterThan(100);
        }
        const tags = xml.match(/<(pieceOfFurniture|light) [^>]*>/g)!;
        expect(tags.filter(x => / visible=["']false/.test(x))).toHaveLength(refs.length);
    });
});

it('the assistant knows it and can change it', () => {
    const {doc, refs} = offDoc(), names = new Refs(), item = refs[0]!, wall = Object.keys(doc.walls)[0]!, levelId = doc.items[item.id]!.levelId;
    expect(tell(doc, names, levelId).match(/deactivated \(not in 3D\)/g)).toHaveLength(3);
    expect(selectionText(doc, names, [item])).toContain('deactivated');
    const b = new Bench(doc, levelId, names, (d, r) => { const x = structuredClone(d); r(x); return x; }), name = names.name('item', item.id);
    expect(carryOut(b, [{op: 'set_active', targets: [name], active: true}]).lines[0]).toContain('1 activated');
    expect(b.doc.items[item.id]!.hidden).toBeUndefined();
    expect(carryOut(b, [{op: 'set_active', targets: [name], active: false}]).done).toBe(1);
    expect(b.doc.items[item.id]!.hidden).toBe(true);
    expect(carryOut(b, [{op: 'set_active', targets: [names.name('wall', wall)], active: false}]).lines[0]).toContain('cannot be deactivated');
});
