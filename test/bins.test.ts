import {describe, expect, it} from 'vitest';
import {catalogueText, systemText} from '../src/assistant/knowledge.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {itemType, resolveParams, slotsOf} from '../src/catalog/index.ts';
import {bins} from '../src/catalog/sets/bins.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import {bounds, checkSet, posed} from './catalog-kit.ts';

// an open lid stands out of the bin's size: that is looked at below
checkSet('bins', bins.map(t => ({...t, params: t.params?.filter(p => p.id !== 'open')})), {maxTriangles: 7000, slack: 0.03, moving: ['lid']});

function bench() {
    const store = new Store(emptyHome());
    store.addReconciler(reconcileRooms);
    const b = new Bench(store.doc, store.doc.levels[0]!.id, new Refs(), (d, r) => store.derive(d, r));
    return {b, go: (...ops: Record<string, unknown>[]) => carryOut(b, ops)};
}
const bin = itemType('bin')!;

describe('refuse bins', () => {
    it('the bin of older houses is the one of 240 litres in dark grey, as it was', () => {
        expect(bin.size).toEqual({w: 0.58, d: 0.73, h: 1.07});
        expect(slotsOf(bin, resolveParams(bin, {})).map(s => [s.id, s.finish.color])).toEqual([['body', '#3f4244'], ['lid', '#3f4244'], ['rubber', '#222324']]);
        expect(bin.build(bin.size, resolveParams(bin, {})).filter(p => !p.finish).map(p => p.slot).toSorted()).toEqual(['body', 'lid', 'rubber']);
    });
    it('a size in litres gives the measures of the standard, what goes in the usual colours, and any colour can still be chosen', () => {
        const {b, go} = bench();
        const r = go({op: 'item', type: 'bin', at: [1, 1], facing: 'bottom', params: {litres: '120', waste: 'paper-green'}, as: 'paper'}, {op: 'item', type: 'bin', at: [2, 1], facing: 'bottom', params: {waste: 'bio'}, finishes: {lid: {material: 'plastic', color: '#ff00ff'}}},
            {op: 'item', type: 'bin-container', at: [4, 1], facing: 'bottom', params: {litres: '660', lid: 'round'}}, {op: 'item', type: 'bin-cart', at: [6, 1], facing: 'bottom', params: {gallons: '64'}}, {op: 'item', type: 'yellow-bag', at: [7, 1], facing: 'bottom', params: {count: 4}});
        expect(r.lines.join('\n')).not.toMatch(/NOT DONE|LEFT OUT/);
        const [paper, bio, big, cart, bags] = Object.values(b.doc.items);
        expect([paper!.w, paper!.d, paper!.h]).toEqual([0.48, 0.55, 0.935]);
        expect(slotsOf(bin, resolveParams(bin, paper!.params)).slice(0, 2).map(s => s.finish.color)).toEqual(['#2f6b3f', '#1f5a9e']);
        const parts = new HouseBuilder().build(b.doc).parts, colour = (id: string, slot: string) => parts.find(p => p.ref.id === id && p.ref.part === slot)!.finish.color;
        expect([colour(bio!.id, 'body'), colour(bio!.id, 'lid')]).toEqual(['#6b4a2f', '#ff00ff']);
        expect([big!.w, big!.d, big!.h]).toEqual([1.37, 0.78, 1.215]);
        expect([cart!.w, cart!.d, cart!.h]).toEqual([0.63, 0.8, 1.075]);
        // four bags take the room of two by two
        expect([bags!.w, bags!.d]).toEqual([0.96, 0.9]);
    });
    it('a lid opens about its hinge at the back, and the body stays', () => {
        for (const t of bins.filter(x => x.params?.some(p => p.id === 'open'))) {
            const shut = t.build(t.size, resolveParams(t, {})), open = t.build(t.size, resolveParams(t, {open: true}));
            const lid = (ps: typeof shut) => bounds(ps.filter(p => p.slot === 'lid').map(posed));
            expect(shut.filter(p => p.motion).map(p => p.slot), t.id).toContain('lid');
            expect(lid(open).max[1]!, t.id).toBeGreaterThan(lid(shut).max[1]! + 0.1);
            expect(lid(shut).max[1]!, t.id).toBeCloseTo(t.size.h, 1);
            expect(bounds(open.filter(p => p.slot === 'body').map(p => p.mesh))).toEqual(bounds(shut.filter(p => p.slot === 'body').map(p => p.mesh)));
        }
    });
    it('each one says what it holds: a box inside its size, its lid on top, litres that follow the size', () => {
        for (const t of bins) {
            const w = t.waste!(t.size, resolveParams(t, {}));
            expect(w.litres, t.id).toBeGreaterThan(10);
            expect(w.body.at[1] + w.body.size[1], t.id).toBeLessThanOrEqual(t.size.h + 1e-9);
            expect(w.top[1], t.id).toBe(t.size.h);
        }
        expect(bin.waste!(bin.size, resolveParams(bin, {})).litres).toBe(240);
        expect(bin.waste!({w: 0.48, d: 0.55, h: 0.935}, resolveParams(bin, {litres: '120', waste: 'bio-lid'}))).toMatchObject({kind: 'organic', litres: 120});
        expect(itemType('bin-cart')!.waste!(itemType('bin-cart')!.size, resolveParams(itemType('bin-cart')!, {waste: 'recycling'}))).toMatchObject({kind: 'packaging', litres: 363});
        expect(itemType('glass-igloo')!.waste!(itemType('glass-igloo')!.size, {}).kind).toBe('glass');
    });
    it('feezal gets every bin as a node of its own with its id, what it is, and its lid as a part that moves', async () => {
        const {b, go} = bench();
        go({op: 'house', x: 0, y: 0, width: 8, depth: 6, storeys: 1, roof: 'flat'}, {op: 'item', type: 'bin', at: [10, 1], facing: 'right', params: {waste: 'paper'}, name: 'Papiertonne', as: 'a'}, {op: 'item', type: 'bin', at: [10, 2], facing: 'right', as: 'c'},
            {op: 'item', type: 'garden-chair', at: [10, 4], facing: 'bottom'}, {op: 'item', type: 'food-caddy', at: [2, 2], facing: 'bottom'});
        const [paper, rest, chair, caddy] = Object.values(b.doc.items);
        const {glb} = await feezalGlb(b.doc, new HouseBuilder().build(b.doc), {budget: 2000}), n = new DataView(glb.buffer).getUint32(12, true);
        interface Node { name: string; extras?: {kind?: string; piece?: string; part?: string; motion?: {type: string; axis: number[]; turn: number}; pieces?: {id: string; waste?: {kind: string; litres: number; bag?: boolean; level: {position: number[]; size: number[]}; top: number[]}}[]} }
        const nodes = (JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + n))) as {nodes: Node[]}).nodes, of = (id: string) => nodes.filter(x => x.extras?.pieces?.some(p => p.id === id));
        for (const i of [paper!, rest!, caddy!]) {
            expect(of(i.id).length, i.type).toBe(1);
            expect(of(i.id)[0]!.extras!.pieces!.length, i.type).toBe(1);
            const [lid, wheels, ...more] = nodes.filter(x => x.extras?.kind === 'moving' && x.extras.piece === i.id);
            expect(lid!.extras).toMatchObject({part: 'lid', motion: {type: 'tilt'}});
            // what does not fill is apart from the body, and nothing moves it
            if (i.type === 'bin') expect(wheels!.extras).toEqual({kind: 'moving', piece: i.id, part: 'wheels'});
            else expect(wheels).toBeUndefined();
            expect(more).toEqual([]);
        }
        expect(of(paper!.id)[0]!.extras!.kind).toBe('outdoor');
        expect(of(caddy!.id)[0]!.extras!.kind).toBe('furniture');
        // the chair is merged with whatever else stands in the garden
        expect(of(chair!.id)[0]!.extras!.pieces!.some(p => p.waste)).toBe(false);
        const w = of(paper!.id)[0]!.extras!.pieces![0]!.waste!, ground = b.doc.levels[0]!.elevation + paper!.elevation;
        expect(w).toMatchObject({kind: 'paper', litres: 240});
        // it looks to the right: its width lies along y, and the sizes stay those of its own axes
        expect(w.level.position.map(v => Math.round(v * 1000) / 1000)).toEqual([10, Math.round((ground + 0.05) * 1000) / 1000, 1]);
        expect(w.level.size.map(v => Math.round(v * 1000) / 1000)).toEqual([0.58, 0.93, 0.73]);
        expect(w.top[1]).toBeCloseTo(ground + 1.07, 3);
        // a heap of bags is one node that can be hidden as a whole, and only bags say that they are bags
        go({op: 'item', type: 'yellow-bag', at: [12, 3], facing: 'bottom', params: {count: 5}, as: 'bags'});
        const bags = Object.values(b.doc.items).at(-1)!, again = await feezalGlb(b.doc, new HouseBuilder().build(b.doc), {budget: 2000}), k = new DataView(again.glb.buffer).getUint32(12, true);
        const all = (JSON.parse(new TextDecoder().decode(again.glb.subarray(20, 20 + k))) as {nodes: Node[]}).nodes, heap = all.filter(x => x.extras?.pieces?.some(q => q.id === bags.id));
        expect(heap.length).toBe(1);
        expect(heap[0]!.extras!.pieces!.length).toBe(1);
        expect(heap[0]!.extras!.pieces![0]!.waste).toMatchObject({kind: 'packaging', litres: 450, bag: true});
        expect(all.some(x => x.extras?.kind === 'moving' && x.extras.piece === bags.id)).toBe(false);
        expect(all.flatMap(x => x.extras?.pieces ?? []).filter(q => q.waste && 'bag' in q.waste).length).toBe(1);
    });
    it('with little room for triangles feezal still gets each bin whole: thinned, as large as it is, lid and all', async () => {
        const {b, go} = bench();
        go({op: 'item', type: 'bin', at: [1, 1], facing: 'bottom'}, {op: 'item', type: 'bin-container', at: [3, 1], facing: 'bottom'}, {op: 'item', type: 'yellow-bag', at: [5, 1], facing: 'bottom', params: {count: 3}}, {op: 'item', type: 'trash-can', at: [6, 1], facing: 'bottom'});
        const model = new HouseBuilder().build(b.doc), full = model.parts.reduce((n, p) => n + p.mesh.indices.length / 3, 0);
        const {glb, stats} = await feezalGlb(b.doc, model, {budget: 3000}), n = new DataView(glb.buffer).getUint32(12, true);
        const gltf = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + n))) as {nodes: {name: string; mesh?: number; children?: number[]; extras?: {pieces?: {id: string; size: number[]}[]}}[]; meshes: {primitives: {attributes: {POSITION: number}}[]}[]; accessors: {count: number; min?: number[]; max?: number[]}[]};
        expect(full).toBeGreaterThan(12000);
        expect(stats.triangles).toBeLessThan(full * 0.6);
        for (const i of Object.values(b.doc.items)) {
            const node = gltf.nodes.find(x => x.extras?.pieces?.some(q => q.id === i.id))!, prims = (node.mesh === undefined ? node.children!.map(c => gltf.nodes[c]!.mesh!) : [node.mesh]).flatMap(k => gltf.meshes[k]!.primitives);
            const boxes = prims.map(q => gltf.accessors[q.attributes.POSITION]!).filter(a => a.count > 0);
            const lowest = Math.min(...boxes.map(a => a.min![1]!)), highest = Math.max(...boxes.map(a => a.max![1]!));
            // what is left of it is nearly as high as the bin: nothing was thinned away
            expect(highest - lowest, i.type).toBeGreaterThan(i.h * 0.85);
        }
    });
    it('the assistant finds them by their words and sizes', () => {
        const text = catalogueText();
        for (const id of ['bin', 'bin-container', 'yellow-bag', 'glass-igloo', 'bin-street', 'food-caddy', 'recycling-box', 'bin-cart', 'trash-can', 'dumpster']) expect(systemText(), id).toMatch(new RegExp(`[:;] ${id} `));
        for (const word of ['bin|Wheelie bin', 'litres=240/60/80/120/360', 'bin-container|', 'yellow-bag|', 'glass-igloo|', 'bin-street|', 'food-caddy|', 'recycling-box|', 'bin-cart|', 'gallons=96/32/64', 'trash-can|', 'dumpster|']) expect(text).toContain(word);
        expect(bin.keywords).toEqual(expect.arrayContaining(['restmülltonne', 'papiertonne', 'biotonne', 'gelbe tonne', '120 l']));
    });
});
