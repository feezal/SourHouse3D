// Imported stairs, which are furniture, become stairs of ours: in place, whatever form, however turned, mirrored and stretched.
import {afterEach, describe, expect, it} from 'vitest';
import {stairHoles, stairParts} from '../src/build/stairs.ts';
import {registerItemType, unregisterItemType} from '../src/catalog/index.ts';
import type {ItemType} from '../src/catalog/types.ts';
import {MeshBuilder} from '../src/geom/mesh.ts';
import {layoutStair, stairLayoutOf, type StairLayout} from '../src/geom/stairs.ts';
import {add, dist, pointInPolygon, centroid, rotate} from '../src/geom/vec.ts';
import {importHome} from '../src/io/sh3d-import/import.ts';
import {itemTypeOf} from '../src/io/sh3d-import/item-type.ts';
import {readHome} from '../src/io/validate.ts';
import {modelStair, modelStairs, modelsBack, stairLooks, stairsFromModels, takeStairLook, usualLook, wear, type Converted, type ModelStair} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, Item, Pt, Stair, StairPreset} from '../src/model/types.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {describe as tell} from '../src/assistant/describe.ts';
import {Refs} from '../src/assistant/refs.ts';
import {Stroll} from './walk-kit.ts';
import {BLOCKS, RISE, asModel, meshType, ownStair, stairHome} from './stair-kit.ts';

const known: string[] = [];
const register = (t: ItemType): ItemType => {
    registerItemType(t);
    known.push(t.id);
    return t;
};
afterEach(() => known.splice(0).forEach(unregisterItemType));

function house(): HomeDoc {
    const doc = emptyHome('x');
    doc.levels = [{id: 'l0', name: 'Unten', elevation: 0, height: 2.5, slab: 0.3}, {id: 'l1', name: 'Oben', elevation: RISE, height: 2.5, slab: 0.3}];
    const room = (id: string, levelId: string) => ({id, levelId, name: id, auto: false, floor: {material: 'parquet'}, ceiling: {material: 'paint'}, polygon: [{x: -8, y: -8}, {x: 8, y: -8}, {x: 8, y: 8}, {x: -8, y: 8}]});
    doc.rooms = {r0: room('r0', 'l0'), r1: room('r1', 'l1')};
    return doc;
}
interface Way { rotation?: number; mirrored?: boolean; w?: number; d?: number; h?: number }
/** A stair of ours as a model in a house, and where each point of it is there. */
function placed(s: Stair, way: Way = {}, more: Partial<Item> = {}) {
    const doc = house(), m = asModel(s, `t-${known.length}`), k = {w: way.w ?? 1, d: way.d ?? 1, h: way.h ?? 1};
    register(m.type);
    doc.assets['a'] = {id: 'a', name: 'Treppe', kind: 'model', format: 'glb'};
    doc.items['i'] = {
        id: 'i', levelId: 'l0', type: m.type.id, x: 1.234, y: -0.567, elevation: 0, rotation: way.rotation ?? 0, w: m.size.w * k.w, d: m.size.d * k.d, h: m.size.h * k.h, ...(way.mirrored ? {mirrored: true} : {}), ...more,
    };
    const at = (p: Pt): Pt => add(rotate({x: (p.x + m.at.x) * k.w * (way.mirrored ? -1 : 1), y: (p.y + m.at.y) * k.d}, way.rotation ?? 0), {x: 1.234, y: -0.567});
    return {doc, at, was: layoutStair(s, RISE)};
}
/** Each step lies where it was, or one further where they are spread otherwise in a bend, and one gets on and off at the same places. */
function fits(now: StairLayout, was: StairLayout, at: (p: Pt) => Pt, near = 0.035): void {
    expect(now.steps.length).toBe(was.steps.length);
    for (const s of was.steps) {
        const c = at(centroid(s.polygon)), on = now.steps.find(q => pointInPolygon(c, q.polygon));
        expect(on, `step ${s.number}`).toBeDefined();
        expect(Math.abs(on!.number - s.number)).toBeLessThanOrEqual(1);
    }
    expect(dist(now.walkingLine[0]!, at(was.walkingLine[0]!))).toBeLessThan(near);
    expect(dist(now.walkingLine.at(-1)!, at(was.walkingLine.at(-1)!))).toBeLessThan(near);
}
const converted = (doc: HomeDoc): Stair => {
    const [c] = stairsFromModels(doc, [{item: 'i'}]);
    expect(c).toBeDefined();
    return doc.stairs[c!.to.id]!;
};

const FORMS: StairPreset[] = ['straight', 'quarter-winder', 'half-winder', 'winder-ends', 'double-quarter', 's-shape', 'quarter-landing', 'half-landing', 'curved', 'spiral'];
describe('an imported stair is read from its treads', () => {
    for (const form of FORMS) for (const style of ['closed', 'open', 'solid'] as const) it(`${form}, ${style}`, () => {
        for (const left of [false, true]) {
            const s = ownStair(form, {left, style}), {doc, at, was} = placed(s), m = modelStair(doc, 'i') as ModelStair;
            expect(m, String(m)).toBeTypeOf('object');
            expect(m.sure).toBe(true);
            expect(m.stair).toMatchObject({preset: form, style, steps: was.steps.length + 1});
            expect(m.stair.rise).toBeUndefined();
            expect(m.stair.width).toBeCloseTo(s.width, 1);
            fits(stairLayoutOf(doc, m.stair), was, at, form === 'curved' || form === 'spiral' ? 0.05 : 0.035);
        }
    });
    for (const form of FORMS) it(`${form}, turned, mirrored and stretched`, () => {
        for (const way of [{rotation: 90}, {rotation: 217.5}, {mirrored: true}, {mirrored: true, rotation: 301}, ...(form === 'spiral' || form === 'curved' ? [{w: 1.2, d: 1.2}] : [{w: 1.15, d: 0.9}, {w: 0.9, d: 1.1, mirrored: true, rotation: 180}])]) {
            const {doc, at, was} = placed(ownStair(form), way), m = modelStair(doc, 'i') as ModelStair;
            expect(m, `${form} ${JSON.stringify(way)}: ${String(m)}`).toBeTypeOf('object');
            expect(m.stair.preset).toBe(form);
            fits(stairLayoutOf(doc, m.stair), was, at, form === 'winder-ends' && 'd' in way ? 0.13 : 0.06);
        }
    });
    it('the side of the railing goes with the mirror image, and bars are told from a handrail alone', () => {
        for (const railing of ['left', 'right', 'both', 'none'] as const) for (const handrail of [true, false]) {
            const s = ownStair('quarter-winder', {railing, handrail}), plain = modelStair(placed(s).doc, 'i') as ModelStair, other = modelStair(placed(s, {mirrored: true}).doc, 'i') as ModelStair;
            expect(plain.stair.railing).toBe(railing);
            expect(other.stair.railing).toBe(railing === 'left' ? 'right' : railing === 'right' ? 'left' : railing);
            expect(plain.stair.handrail ?? false).toBe(railing !== 'none' && handrail);
        }
    });
    it('surfaces keep their finish, and what is hidden there is not there', () => {
        const s = ownStair('straight', {railing: 'left'}), {doc} = placed(s), i = doc.items['i']!;
        i.finishes = {Material__0: {material: 'marble', color: '#cccccc'}, Material__1: {material: 'paint', color: '#111111'}, Material__2: {material: 'lacquer', color: '#222222'}, Material__3: {material: 'paint', color: '#ff0000'}};
        expect((modelStair(doc, 'i') as ModelStair).stair).toMatchObject({treads: {material: 'marble'}, risers: {color: '#111111'}, structure: {color: '#222222'}, railingColor: '#ff0000'});
        const gone = {material: 'glass', color: '#000000', params: {opacity: 0.05}};
        i.finishes = {...i.finishes, Material__3: gone, Material__4: gone};
        const none = structuredClone(doc);
        expect((modelStair(none, 'i') as ModelStair).stair.railing).toBe('none');
    });
    it('a block whose last step lies in the floor above keeps its footprint and its steps', () => {
        const doc = house(), b = new MeshBuilder();
        for (let i = 0; i < 14; i++) for (const [y, n] of [[RISE * (i + 1) / 14, 1], [0, -1]] as const) b.polygon([[-0.5, y, 1.75 - i * 0.25], [0.5, y, 1.75 - i * 0.25], [0.5, y, 1.5 - i * 0.25], [-0.5, y, 1.5 - i * 0.25]], {normal: [0, n, 0]});
        register(meshType('flush', b.build()));
        doc.items['i'] = {id: 'i', levelId: 'l0', type: 'asset:flush', x: 0, y: 0, elevation: 0, rotation: 0, w: 1, d: 3.5, h: RISE};
        const m = modelStair(doc, 'i') as ModelStair, l = stairLayoutOf(doc, m.stair);
        expect(m.stair.steps).toBe(14);
        expect(l.end.y).toBeCloseTo(-1.75, 2);
        expect(l.walkingLine[0]!.y).toBeCloseTo(1.75, 2);
    });
    it('broken models and things without steps stay what they are, and say why', () => {
        const doc = house(), quad = (y: number, z: number, w = 0.25) => [[-0.5, y, z], [0.5, y, z], [0.5, y, z - w], [-0.5, y, z - w]] as [number, number, number][];
        const mesh = (list: [number, number][]) => {
            const b = new MeshBuilder();
            for (const [y, z] of list) b.polygon(quad(y, z), {normal: [0, 1, 0]});
            return b.build();
        };
        const nan = mesh([[0.2, 1], [0.4, 0.75], [0.6, 0.5], [0.8, 0.25]]);
        nan.positions.fill(NaN);
        const cases: [string, ItemType, string][] = [
            ['empty', meshType('empty', null), 'model'], ['nan', meshType('nan', nan), 'treads'], ['two', meshType('two', mesh([[0.2, 1], [0.4, 0.75]])), 'treads'],
            ['shelf', meshType('shelf', mesh([[0.4, 0], [0.8, 0], [1.2, 0], [1.6, 0]])), 'treads'],
            ['apart', meshType('apart', mesh([[0.2, 1], [0.4, 4], [0.6, -3], [0.8, 2], [1, -2]])), 'form'],
        ];
        for (const [name, type, why] of cases) {
            register(type);
            doc.items['i'] = {id: 'i', levelId: 'l0', type: type.id, x: 0, y: 0, elevation: 0, rotation: 0, w: 1, d: 3, h: 2.8};
            expect(['treads', 'form', 'model'], name).toContain(modelStair(doc, 'i'));
            if (why === 'model') expect(modelStair(doc, 'i')).toBe(why);
            expect(stairsFromModels(doc, [{item: 'i'}])).toEqual([]);
            expect(doc.items['i']).toBeDefined();
        }
        const {doc: raised} = placed(ownStair('straight'), {}, {elevation: 0.6}), {doc: locked} = placed(ownStair('straight'), {}, {locked: true});
        expect(modelStair(raised, 'i')).toBe('raised');
        expect(modelStair(locked, 'i')).toBe('locked');
    });
});

describe('converting', () => {
    it('one step to undo; name, storey, properties and "deactivated" stay; one hole, that of the stair', () => {
        const {doc} = placed(ownStair('quarter-winder'), {rotation: 90}, {name: 'Haupttreppe', props: {device: 'x'}}), store = new Store(emptyHome());
        store.load(doc);
        expect(stairHoles(store.doc)['l1']).toHaveLength(1);
        const before = structuredClone(store.doc);
        let done: Converted[] = [];
        store.update('x', d => void (done = stairsFromModels(d, [{item: 'i'}])));
        const s = store.doc.stairs[done[0]!.to.id]!;
        expect(s).toMatchObject({name: 'Haupttreppe', levelId: 'l0', props: {device: 'x'}});
        expect(store.doc.items).toEqual({});
        expect(stairHoles(store.doc)['l1']).toHaveLength(1);
        expect(readHome(JSON.parse(JSON.stringify(store.doc))).problems).toEqual([]);
        store.undo();
        expect(store.doc).toEqual(before);
        store.redo();
        store.update('back', d => modelsBack(d, done));
        expect(store.doc.stairs).toEqual({});
        expect(store.doc.items).toEqual(before.items);
        const off = placed(ownStair('straight'), {}, {hidden: true}).doc;
        expect(converted(off).hidden).toBe(true);
        expect(stairHoles(off)['l1']).toBeUndefined();
    });
    it('meets the floor above when the model nearly does, and says so; a low one keeps its height', () => {
        const near = modelStair(placed(ownStair('straight'), {h: 0.9}).doc, 'i') as ModelStair;
        expect(near.stair.rise).toBeUndefined();
        expect(near.told).toContainEqual({what: 'floor', from: expect.closeTo(RISE * 0.9, 1), to: RISE});
        const low = modelStair(placed(ownStair('straight'), {h: 0.6}).doc, 'i') as ModelStair;
        expect(low.stair.rise).toBeCloseTo(RISE * 0.6, 1);
        expect(low.told[0]).toMatchObject({what: 'short', floor: RISE});
        const doc = placed(ownStair('straight'), {h: 0.6}).doc;
        converted(doc);
        expect(stairHoles(doc)['l1']).toBeUndefined();
    });
    it('is walked up and down afterwards', () => {
        for (const form of ['straight', 'winder-ends', 'half-landing', 'spiral'] as const) {
            const {doc} = placed(ownStair(form), {rotation: 90}), s = converted(doc), l = stairLayoutOf(doc, s);
            const ahead = (p: Pt, a: number, by: number) => add(p, rotate({x: 0, y: -by}, a)), foot = ahead(s, s.rotation, -0.6), head = ahead(l.end, l.end.rotation, 0.6);
            const up = new Stroll(doc, 'l0').enter().put(foot).climb(s.id);
            expect(up.height, `${form} up`).toBeCloseTo(RISE, 1);
            const down = new Stroll(doc, 'l1').enter().put(head).climb(s.id);
            expect(down.height, `${form} down`).toBeCloseTo(0, 1);
        }
    }, 60_000);
});

describe('the look of another stair', () => {
    const two = () => {
        const {doc} = placed(ownStair('double-quarter', {railing: 'left'})), b = asModel(ownStair('double-quarter', {railing: 'right', handrail: true, left: false}), 'other', RISE, {treads: {material: 'marble', color: '#c9bda5'}, handrail: {material: 'lacquer', color: '#e0701c'}, railing: {material: 'metal'}});
        register(b.type);
        doc.items['j'] = {...doc.items['i']!, id: 'j', type: b.type.id, x: 6, w: b.size.w, d: b.size.d, h: b.size.h, name: 'Muster'};
        return doc;
    };
    it('one imported stair can be the pattern of another, both converted at once', () => {
        const doc = two(), done = stairsFromModels(doc, [{item: 'i', like: {kind: 'item', id: 'j'}}, {item: 'j'}]), [a, b] = done.map(c => doc.stairs[c.to.id]!);
        expect(b).toMatchObject({railing: 'right', handrail: true, treads: {material: 'marble'}});
        expect(a!.railing).toBe('left');
        const look = ({treads, risers, structure, handrail, railingColor, barGap, style}: Stair) => ({treads, risers, structure, handrail, railingColor, barGap, style});
        expect(look(a!)).toEqual(look(b!));
        expect(a!.x).not.toBe(b!.x);
    });
    it('a railing keeps its side, a new one goes to the same side of the bend', () => {
        const from = ownStair('quarter-winder', {railing: 'right'}), mirrored = ownStair('quarter-winder', {left: true, railing: 'none'}), kept = ownStair('quarter-winder', {railing: 'left'}), straight = ownStair('straight', {railing: 'left'}), bare = ownStair('straight', {railing: 'none'});
        for (const s of [mirrored, kept, straight, bare]) wear(s, from);
        expect([mirrored.railing, kept.railing, straight.railing, bare.railing]).toEqual(['left', 'left', 'left', 'right']);
    });
    it('is usual when there is exactly one stair of ours', () => {
        const doc = two();
        expect(usualLook(doc)).toBeNull();
        expect(stairLooks(doc, 'i')).toEqual([{kind: 'item', id: 'j'}]);
        doc.stairs['a'] = ownStair('straight', {id: 'a', style: 'open', barGap: 0.08, structure: {material: 'metal'}});
        expect(usualLook(doc)).toEqual({kind: 'stair', id: 'a'});
        doc.stairs['b'] = ownStair('straight', {id: 'b', risers: {material: 'paint'}, x: 3});
        expect(usualLook(doc)).toBeNull();
        const {x, segments, width} = doc.stairs['b'];
        takeStairLook(doc, 'b', {kind: 'stair', id: 'a'});
        expect(doc.stairs['b']).toMatchObject({style: 'open', barGap: 0.08, structure: {material: 'metal'}, x, segments, width});
        expect(doc.stairs['b'].risers).toBeUndefined();
    });
    it('a handrail alone has no bars and no posts', () => {
        const lowest = (handrail: boolean) => Math.min(...stairParts(ownStair('straight', {railing: 'left', handrail}), RISE, {id: 'l0', elevation: 0}).filter(p => p.role === 'railing').flatMap(p => [...p.mesh.positions].filter((_, i) => i % 3 === 1)));
        expect(lowest(false)).toBeCloseTo(0, 2);
        expect(lowest(true)).toBeGreaterThan(0.75);
    });
});

describe('a Sweet Home 3D file', () => {
    it('comes with its stairs as furniture, and those recognised can be converted; a thing without steps stays', async () => {
        const {doc, assets} = await importHome(stairHome());
        for (const a of assets) if (a.model) register(itemTypeOf(a.asset, a.model, a.meta ?? {}));
        expect(Object.keys(doc.items)).toHaveLength(3);
        const all = modelStairs(doc);
        expect(all.map(m => m.stair.name)).toEqual(['Treppe 1', 'Treppe 2']);
        expect(all[0]!.stair).toMatchObject({preset: 'straight', style: 'solid', width: 1, railing: 'none', steps: 14, treads: {material: 'paint', color: '#996633'}});
        expect(all[0]!.stair).toMatchObject({x: 1.5, y: 4.625, rotation: 0});
        expect(all[1]!.stair).toMatchObject({x: 3.5, y: 1.375, rotation: 180});
        expect(BLOCKS).toContain('usemtl oak');
    });
});

describe('the assistant', () => {
    it('is told which stairs are furniture, makes real ones of them and gives one the look of another', () => {
        const {doc} = placed(ownStair('quarter-winder')), store = new Store(emptyHome()), refs = new Refs();
        doc.stairs['a'] = ownStair('straight', {id: 'a', x: -5, style: 'open'});
        store.load(doc);
        const b = new Bench(store.doc, 'l0', refs, (d, r) => store.derive(d, r));
        expect(tell(b.doc, refs, 'l0')).toContain('still furniture');
        const {lines} = carryOut(b, [{op: 'stair_from_model', targets: [refs.name('item', 'i')]}]);
        expect(lines.join('\n')).toContain('quarter-winder, 16 risers');
        expect(tell(b.doc, refs, 'l0')).not.toContain('still furniture');
        const made = Object.keys(b.doc.stairs).find(k => k !== 'a')!;
        carryOut(b, [{op: 'stair_look', target: refs.name('stair', made), like: refs.name('stair', 'a')}]);
        expect(b.doc.stairs[made]!.style).toBe('open');
        expect(carryOut(b, [{op: 'stair_from_model', targets: [refs.name('stair', 'a')]}]).lines.join('\n')).toContain('NOT DONE');
    });
});
