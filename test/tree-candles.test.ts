// Candles on a conifer: where they stand, that they belong to the tree, and that others see them as one lamp with a name.
import {strFromU8, unzipSync} from 'fflate';
import {describe, expect, it, vi} from 'vitest';

vi.hoisted(() => {
    vi.stubGlobal('customElements', {define: () => {}, get: () => undefined});
    vi.stubGlobal('matchMedia', () => ({matches: false, addEventListener: () => {}}));
    vi.stubGlobal('document', {documentElement: {dataset: {}, style: {}, lang: ''}, createElement: () => ({getContext: () => null}), createTreeWalker: () => ({}), addEventListener: () => {}});
});

import {Editor} from '../src/app/editor.ts';
import {describe as tell} from '../src/assistant/describe.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {itemType, lightsOf, resolveParams} from '../src/catalog/index.ts';
import type {ItemPart} from '../src/catalog/types.ts';
import type {MeshData, V3} from '../src/geom/mesh.ts';
import {setLanguage} from '../src/i18n/index.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import {readHome} from '../src/io/validate.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, Item} from '../src/model/types.ts';
import {registerObjectActions} from '../src/ui/object-actions.ts';
import {propertiesOf} from '../src/ui/properties.ts';

const SIZE = {w: 1.4, d: 1.4, h: 2.15}, type = itemType('tree-spruce')!;
const grow = (params: Record<string, number>, size = SIZE): ItemPart[] => type.build(size, resolveParams(type, params));
const part = (parts: ItemPart[], slot: string): MeshData => parts.find(p => p.slot === slot)!.mesh;
const flames = (parts: ItemPart[]): V3[] => parts.find(p => p.slot === 'leaves')!.gleam!.at;
/** the heights at which a plumb line through (x, z) meets the boughs */
function heights(x: number, z: number, meshes: MeshData[]): number[] {
    const out: number[] = [];
    for (const {positions: v, indices} of meshes) for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map(k => [0, 1, 2].map(q => v[indices[i + k]! * 3 + q]!)) as [V3, V3, V3];
        const area = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
        if (Math.abs(area) < 1e-12) continue;
        const s = ((x - a[0]) * (c[2] - a[2]) - (z - a[2]) * (c[0] - a[0])) / area, t = ((b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0])) / area;
        if (s >= -1e-4 && t >= -1e-4 && s + t <= 1 + 1e-4) out.push(a[1] + s * (b[1] - a[1]) + t * (c[1] - a[1]));
    }
    return out;
}

describe('where the candles are', () => {
    it.each([1, 2, 3, 7, 23, 99])('twenty, each on a bough with free air above it, spread over the whole tree (shape %i)', seed => {
        const parts = grow({seed, candles: 20}), at = flames(parts), green = [part(parts, 'leaves'), part(parts, 'young')];
        expect(at).toHaveLength(20);
        for (const [x, y, z] of at) {
            const here = heights(x, z, green), foot = y - 0.115;
            expect(Math.min(...here.map(h => Math.abs(h - foot))), 'stands on a bough').toBeLessThan(0.01);
            expect(here.filter(h => h > foot + 0.014 && h < y + 0.02), 'no needles in it').toEqual([]);
        }
        for (const [i, p] of at.entries()) for (const q of at.slice(0, i)) expect(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])).toBeGreaterThan(0.12);
        // from every side one sees some, below and above
        for (let k = 0; k < 4; k++) expect(at.filter(p => Math.floor(((Math.atan2(p[2], p[0]) + Math.PI) / Math.PI) * 2) % 4 === k).length).toBeGreaterThanOrEqual(3);
        expect(at.filter(p => p[1] < 1).length).toBeGreaterThanOrEqual(6);
        expect(at.filter(p => p[1] > 1.2).length).toBeGreaterThanOrEqual(3);
    });
    it('does not change the tree, and gives as many as asked for', () => {
        const bare = grow({seed: 7}), lit = grow({seed: 7, candles: 20});
        expect(part(lit, 'leaves').positions).toEqual(part(bare, 'leaves').positions);
        expect(bare.map(p => p.slot)).not.toContain('candle');
        for (const n of [1, 5, 40, 60]) expect(flames(grow({candles: n}))).toHaveLength(n);
        for (const size of [{w: 0.8, d: 0.8, h: 1.2}, {w: 3.8, d: 3.8, h: 8}]) expect(flames(grow({candles: 20}, size))).toHaveLength(20);
        expect(type.symbol!(SIZE, resolveParams(type, {candles: 20})).length - type.symbol!(SIZE, resolveParams(type, {})).length).toBe(20);
    });
    it('is a lamp only with candles: one weak light, however many there are', () => {
        expect(lightsOf(type, SIZE, {})).toEqual([]);
        expect(lightsOf(type, SIZE, {candles: 20})).toHaveLength(1);
        expect(lightsOf(type, SIZE, {candles: 60})[0]!.power).toBeLessThan(0.6);
        expect(lightsOf(itemType('tree-christmas'), SIZE)).toHaveLength(1);
    });
});

const home = (more: Partial<Item> = {}): HomeDoc => {
    const doc = structuredClone(emptyHome()) as HomeDoc;
    doc.items['t'] = {id: 't', levelId: doc.levels[0]!.id, type: 'tree-spruce', name: 'Weihnachtsbaum', x: 2, y: 3, elevation: 0, rotation: 30, ...SIZE, ...more};
    return doc;
};
interface Node { name: string; scale?: number[]; extras?: {kind?: string; pieces?: {id: string; name: string; kind: string; lightSources?: {position: number[]}[]; ranges: {opaque: number[]}}[]} }
async function exported(doc: HomeDoc): Promise<Node[]> {
    const {glb} = await feezalGlb(doc, new HouseBuilder().build(doc)), n = new DataView(glb.buffer).getUint32(12, true);
    return (JSON.parse(strFromU8(glb.subarray(20, 20 + n))) as {nodes: Node[]}).nodes;
}

describe('what others see', () => {
    it('feezal gets the tree as furniture and all candles as one lamp with one light', async () => {
        setLanguage('de');
        const nodes = await exported(home({params: {candles: 20}})), pieces = nodes.flatMap(n => n.extras?.pieces ?? []), lamp = pieces.find(p => p.kind === 'light')!;
        expect(pieces.map(p => [p.id, p.kind, p.name])).toEqual([['t', 'furniture', 'Weihnachtsbaum'], ['t~candles', 'light', 'Licht Weihnachtsbaum']]);
        expect(lamp.lightSources).toHaveLength(1);
        expect(lamp.lightSources![0]!.position[0]).toBeCloseTo(2, 2);
        expect(pieces[0]!.lightSources).toBeUndefined();
        // all twenty are in its mesh, and none in the tree's
        expect(lamp.ranges.opaque[1]).toBeGreaterThan(20 * 100);
        const own = (await exported(home({params: {candles: 20}, lightName: 'Lichterkette'}))).flatMap(n => n.extras?.pieces ?? []);
        expect(own.find(p => p.kind === 'light')!.name).toBe('Lichterkette');
        expect((await exported(home())).flatMap(n => n.extras?.pieces ?? []).map(p => p.kind)).toEqual(['furniture']);
    });
    it('a group of pieces brings its mesh back to metres itself: feezal hangs the lamp that is on beside the mesh', async () => {
        const nodes = await exported(home({params: {candles: 20}}));
        for (const kind of ['lights', 'outdoor']) {
            expect(nodes.find(n => n.name === kind)!.scale, kind).toHaveLength(3);
            expect(nodes.find(n => n.name === `${kind}#mesh`)!.scale, kind).toBeUndefined();
        }
    });
    it('Sweet Home 3D gets a tree and a light', async () => {
        setLanguage('de');
        const doc = home({params: {candles: 20}}), xml = strFromU8(unzipSync(await sh3dFile(doc, new HouseBuilder().build(doc)))['Home.xml']!);
        expect(xml).toMatch(/<pieceOfFurniture [^>]*name=['"]Weihnachtsbaum['"]/);
        expect(xml).toMatch(/<light [^>]*name=['"]Licht Weihnachtsbaum['"]/);
        expect(xml.match(/<lightSource /g)).toHaveLength(1);
    });
    it('a file keeps the name', () => {
        const {doc, problems} = readHome(JSON.parse(JSON.stringify(home({params: {candles: 20}, lightName: 'Lichterkette'}))));
        expect(problems).toEqual([]);
        expect(doc.items['t']!.lightName).toBe('Lichterkette');
    });
});

it('one command puts them on, as one step, and they go where the tree goes', () => {
    const editor = new Editor(), {store} = editor;
    registerObjectActions(editor);
    store.load(home());
    store.select([{kind: 'item', id: 't'}]);
    const has = (id: string) => editor.actions.get(id)!.enabled!();
    expect([has('tree.candles'), has('tree.candles.off')]).toEqual([true, false]);
    editor.run('tree.candles');
    expect(store.doc.items['t']!.params).toMatchObject({candles: 20});
    expect([has('tree.candles'), has('tree.candles.off')]).toEqual([false, true]);
    const at = () => { const m = new HouseBuilder().build(store.doc); return {light: m.lights[0]?.position, candle: m.parts.find(p => p.ref.part === 'candle')?.node?.position}; };
    store.update('move', d => { d.items['t']!.x = 5; });
    expect(at().light![0]).toBeCloseTo(5);
    expect(at().candle![0]).toBeCloseTo(5);
    store.update('delete', d => { delete d.items['t']; });
    expect(at()).toEqual({light: undefined, candle: undefined});
    store.undo();
    store.undo();
    store.undo();
    expect(store.doc.items['t']!.params?.['candles']).toBeUndefined();
    const rows = propertiesOf(store.doc, {kind: 'item', id: 't'}).map(p => p.id);
    for (const id of ['light', 'light-color', 'candle', 'flame']) expect(rows).not.toContain(id);
    store.select([{kind: 'item', id: 't'}]);
    editor.run('tree.candles');
    expect(propertiesOf(store.doc, {kind: 'item', id: 't'}).map(p => p.id)).toEqual(expect.arrayContaining(['candles', 'light', 'light-color', 'candle', 'flame']));
});

it('the assistant can do it and hears the name', () => {
    setLanguage('de');
    const store = new Store(home()), refs = new Refs(), b = new Bench(store.doc, store.doc.levels[0]!.id, refs, (d, r) => store.derive(d, r)), id = refs.name('item', 't');
    expect(tell(b.doc, refs)).not.toContain('candles are a lamp');
    expect(carryOut(b, [{op: 'set_item', item: id, light: true}]).lines.join()).toContain('candles: 20');
    expect(carryOut(b, [{op: 'set_item', item: id, params: {candles: 20}, light: true}]).lines.join()).not.toContain('NOT DONE');
    expect(tell(b.doc, refs)).toContain('its candles are a lamp called "Licht Weihnachtsbaum"');
    carryOut(b, [{op: 'set_item', item: id, light_name: 'Lichterkette'}]);
    expect(b.doc.items['t']).toMatchObject({lightName: 'Lichterkette', light: {on: true}, params: {candles: 20}});
});
