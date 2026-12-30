import {describe, expect, it} from 'vitest';
import {describe as tell} from '../src/assistant/describe.ts';
import {catalogueText, systemText} from '../src/assistant/knowledge.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {barrierParts} from '../src/build/barriers.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {SNOW} from '../src/build/roofs.ts';
import {underEave} from '../src/catalog/eaves.ts';
import {itemType, resolveParams} from '../src/catalog/index.ts';
import {followRoofs, standInRoofs, stemOf} from '../src/catalog/on-roofs.ts';
import {roofTopAt, standsInRoof, throughRoof} from '../src/geom/on-roof.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {modelGlb} from '../src/io/model-glb.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import {readHome} from '../src/io/validate.ts';
import {holdKnees} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, Item} from '../src/model/types.ts';
import {bounds, posed} from './catalog-kit.ts';

function bench() {
    const store = new Store(emptyHome()), refs = new Refs();
    for (const r of [reconcileRooms, holdKnees, followRoofs, standInRoofs]) store.addReconciler(r);
    const b = new Bench(store.doc, store.doc.levels[0]!.id, refs, (d, r) => store.derive(d, r));
    const go = (...ops: Record<string, unknown>[]) => carryOut(b, ops);
    return {store, refs, b, go};
}
// the ridge runs along x in the middle, at y = 4
const HOUSE = {op: 'house', x: 0, y: 0, width: 10, depth: 8, storeys: 1, attic_knee: 0.8, roof: 'gable', pitch: 40, ridge: 'horizontal'};
const parts = (doc: HomeDoc) => new HouseBuilder().build(doc).parts;
const only = (doc: HomeDoc, type: string): Item => Object.values(doc.items).find(i => i.type === type)!;
const world = (doc: HomeDoc, i: Item) => { const base = doc.levels.find(l => l.id === i.levelId)!.elevation + i.elevation; return {bottom: base, top: base + i.h}; };

describe('a chimney', () => {
    it('comes out of the roof over its place and ends as far above it as asked', () => {
        const {b, go} = bench();
        const r = go(HOUSE, {op: 'item', type: 'chimney', at: [3, 2.5], above_roof: 1.2, as: 'c'});
        expect(r.lines.join('\n')).not.toMatch(/NOT DONE|LEFT OUT|NOTE/);
        expect(r.lines[1]).toMatch(/comes out of the roof and ends 1\.2 above it/);
        const c = only(b.doc, 'chimney'), s = standsInRoof(b.doc, c)!, at = world(b.doc, c);
        // measured at its upper side, and its foot is hidden in the roof
        expect(at.top - s.high).toBeCloseTo(1.2, 3);
        expect(s.high).toBeCloseTo(roofTopAt(b.doc, {x: 3, y: 2.75})!.z, 6);
        expect(at.bottom).toBeLessThan(s.low);
        expect(at.bottom).toBeGreaterThan(s.low - s.deep);
        // it belongs to the storey of the roof, whatever storey was on the screen
        expect(c.levelId).toBe(Object.values(b.doc.roofs)[0]!.levelId);
    });
    it('without a height it takes the usual one; with `elevation` it comes up through the storey', () => {
        const {b, go} = bench();
        go(HOUSE, {op: 'item', type: 'chimney', at: [3, 2.5], as: 'a'}, {op: 'item', type: 'chimney', at: [7, 5], elevation: 0, above_roof: 0.5, level: 'L1', as: 'through'});
        const [a, t] = Object.values(b.doc.items) as [Item, Item];
        expect(world(b.doc, a).top - standsInRoof(b.doc, a)!.high).toBeCloseTo(0.8, 3);
        expect(t.elevation).toBe(0);
        expect(t.levelId).toBe(b.doc.levels[0]!.id);
        expect(world(b.doc, t).top - standsInRoof(b.doc, t)!.high).toBeCloseTo(0.5, 3);
    });
    it('is not said to stand in a wall, and says so when no roof is there', () => {
        const {go} = bench();
        // on the outer wall of the gable
        const r = go(HOUSE, {op: 'item', type: 'chimney', at: [0.2, 3], above_roof: 1}, {op: 'item', type: 'chimney', at: [20, 20]}, {op: 'item', type: 'block', at: [20, 22], above_roof: 1});
        expect(r.lines[1]).not.toMatch(/NOTE|wall/);
        expect(r.lines[2]).toMatch(/no roof is over/);
        expect(r.lines[3]).toMatch(/above_roof LEFT OUT/);
    });
    it('goes on standing as far out of the roof when the roof gets steeper or it is moved along it', () => {
        const {b, go} = bench();
        go(HOUSE, {op: 'item', type: 'chimney', at: [3, 2.5], above_roof: 1, as: 'c'});
        const store = new Store(b.doc);
        for (const r of [reconcileRooms, holdKnees, followRoofs, standInRoofs]) store.addReconciler(r);
        const id = only(store.doc, 'chimney').id, out = () => { const c = store.doc.items[id]!, s = standsInRoof(store.doc, c)!; return {above: world(store.doc, c).top - s.high, sunk: s.low - world(store.doc, c).bottom}; };
        const before = out(), top = world(store.doc, store.doc.items[id]!).top;
        store.update('steeper', d => { for (const e of Object.values(d.roofs)[0]!.edges) if (e.type === 'slope') e.pitch = 50; });
        expect(world(store.doc, store.doc.items[id]!).top).toBeGreaterThan(top + 0.2);
        expect(out().above).toBeCloseTo(before.above, 3);
        expect(out().sunk).toBeCloseTo(before.sunk, 3);
        store.update('moved', d => void (d.items[id]!.y = 1.5));
        expect(out().above).toBeCloseTo(before.above, 3);
        // a height that was typed stays as typed
        store.update('typed', d => void (d.items[id]!.h = 3));
        expect(store.doc.items[id]!.h).toBe(3);
    });
    it('gets sheet metal around it where it leaves the roof, also over the ridge, and none on the floor', () => {
        const {b, go} = bench();
        go(HOUSE, {op: 'item', type: 'chimney', at: [3, 2.5], above_roof: 1}, {op: 'item', type: 'chimney', at: [6, 4], above_roof: 0.6}, {op: 'item', type: 'chimney', at: [20, 20]});
        const metal = parts(b.doc).filter(p => p.ref.part === 'flashing');
        expect(metal.length).toBe(2);
        for (const m of metal) {
            const c = b.doc.items[m.ref.id]!, s = standsInRoof(b.doc, c)!, box = bounds([m.mesh]);
            expect(m.role).toBe('roof');
            expect(box.max[1]!).toBeCloseTo(s.high + 0.15, 1);
            expect(box.min[1]!).toBeGreaterThan(s.low - 0.2);
            expect(box.max[0]! - box.min[0]!).toBeCloseTo(c.w + 2 * 0.122, 2);
        }
        // the one on the ridge is highest in its middle
        const ridge = metal.find(m => Math.abs(b.doc.items[m.ref.id]!.y - 4) < 1e-6)!, p = ridge.mesh.positions;
        let best = -Infinity, at = 0;
        for (let i = 0; i < p.length; i += 3) if (p[i + 1]! > best) [best, at] = [p[i + 1]!, p[i + 2]!];
        expect(at).toBeCloseTo(4, 1);
    });
    it('of an aerial only the mast counts', () => {
        const {b, go} = bench();
        go(HOUSE, {op: 'item', type: 'tv-aerial', at: [5, 3], above_roof: 1.5});
        const a = only(b.doc, 'tv-aerial');
        expect(stemOf(a).w).toBe(0.04);
        expect(world(b.doc, a).top - roofTopAt(b.doc, {x: 5, y: 3.02})!.z).toBeCloseTo(1.5, 3);
        expect(throughRoof(b.doc, {...a, x: 30})).toBeNull();
    });
});

describe('snow guards', () => {
    const guards = (doc: HomeDoc) => parts(doc).filter(p => p.key.endsWith('snow'));
    it('are off unless asked for, a field of the roof, and run along both eaves a little above them', () => {
        const {b, go} = bench();
        go(HOUSE);
        expect(guards(b.doc)).toEqual([]);
        const r = go({op: 'set_roof', roof: 'roof1', snow_guards: 'lattice'});
        expect(r.lines.join()).not.toMatch(/NOT DONE|LEFT OUT/);
        const roof = Object.values(b.doc.roofs)[0]!;
        expect(roof.snowGuards).toBe('lattice');
        expect(tell(b.doc, b.refs, b.levelId)).toContain('snow guards lattice');
        const [g] = guards(b.doc), box = bounds([g!.mesh]), low = roofTopAt(b.doc, {x: 5, y: -0.4})!.z;
        expect(g!.mesh.indices.length / 3).toBeLessThan(1500);
        // from near one verge to near the other, on both sides of the ridge
        expect(box.min[0]!).toBeLessThan(0.2);
        expect(box.max[0]!).toBeGreaterThan(9.8);
        expect(box.min[2]!).toBeLessThan(0.3);
        expect(box.max[2]!).toBeGreaterThan(7.7);
        expect(box.min[1]!).toBeGreaterThan(low);
        expect(box.min[1]!).toBeLessThan(low + SNOW.up + 0.4);
        go({op: 'set_roof', roof: 'roof1', snow_guards: 'tubes'});
        expect(guards(b.doc)[0]!.mesh.indices.length).not.toBe(g!.mesh.indices.length);
        go({op: 'set_roof', roof: 'roof1', snow_guards: 'none'});
        expect('snowGuards' in Object.values(b.doc.roofs)[0]!).toBe(false);
    });
    it('stop at a dormer that reaches down to them', () => {
        const {b, go} = bench();
        go(HOUSE, {op: 'set_roof', roof: 'roof1', snow_guards: 'tubes'});
        const whole = guards(b.doc)[0]!.mesh.positions;
        go({op: 'dormer', at: [5, 7.3], width: 2.4, setback: 0, kind: 'shed'});
        const cut = guards(b.doc)[0]!.mesh.positions, inFront = (p: Float32Array) => { let n = 0; for (let i = 0; i < p.length; i += 3) if (p[i + 2]! > 6 && p[i]! > 4.3 && p[i]! < 5.7) n++; return n; };
        expect(inFront(whole)).toBeGreaterThan(0);
        expect(inFront(cut)).toBe(0);
    });
    it('survive a file, and a wrong word does not', () => {
        const {b, go} = bench();
        go(HOUSE, {op: 'set_roof', roof: 'roof1', snow_guards: 'lattice'});
        const back = readHome(JSON.parse(JSON.stringify(b.doc)));
        expect(Object.values(back.doc.roofs)[0]!.snowGuards).toBe('lattice');
        const bad = JSON.parse(JSON.stringify(b.doc));
        Object.values(bad.roofs as HomeDoc['roofs'])[0]!.snowGuards = 'nets' as 'lattice';
        expect('snowGuards' in Object.values(readHome(bad).doc.roofs)[0]!).toBe(false);
    });
});

describe('the other parts of the outside', () => {
    it('an awning hangs on the wall, falls as its height says, and shows only case and valance when it is in', () => {
        const {b, go} = bench();
        const r = go(HOUSE, {op: 'item', type: 'awning', at: [5, 8.2], back_to: 'top', w: 4.5, d: 3, h: 1.1, params: {valance: 'wavy', extension: 100}, finishes: {stripe: {material: 'fabric', color: '#2f6b3a'}}});
        expect(r.lines.join('\n')).not.toMatch(/NOT DONE|LEFT OUT/);
        const a = only(b.doc, 'awning'), type = itemType('awning')!;
        expect(a.y - a.d / 2).toBeCloseTo(8, 3);
        expect(a.rotation).toBe(0);
        expect(a.elevation).toBe(2.05);
        const size = {w: a.w, d: a.d, h: a.h}, out = type.build(size, resolveParams(type, a.params)), slope = type.facts!(size, resolveParams(type, a.params))[0]!;
        expect([...new Set(out.map(p => p.slot))].toSorted()).toEqual(['cloth', 'frame', 'stripe']);
        expect(slope.value.en).toBe('15.6°');
        const far = (extension: number) => bounds(type.build(size, resolveParams(type, {extension})).map(posed)).max[2]!;
        expect(far(100)).toBeCloseTo(1.5, 1);
        expect(far(50)).toBeCloseTo(0.14, 1);
        expect(far(0)).toBeLessThan(-1.15);
        // no stripes: one cloth
        expect([...new Set(type.build(size, resolveParams(type, {stripes: 0})).map(p => p.slot))].toSorted()).toEqual(['cloth', 'frame']);
    });
    it('a new awning under a low eave begins below it and falls less; a height that was given stays', () => {
        const HUT = {...HOUSE, attic_knee: 0}, type = itemType('awning')!;
        /** the lowest thing of the roof over the awning, and the awning's upper side there: is there room between them everywhere? */
        const clear = (doc: HomeDoc, i: Item): boolean => {
            const top = type.awning!(i, resolveParams(type, i.params)).top;
            return parts(doc).filter(p => p.ref.kind === 'roof').every(p => {
                const P = p.mesh.positions;
                for (let k = 0; k < P.length; k += 3) if (P[k + 2]! > 8.005 && P[k + 2]! < 8 + i.d && P[k + 1]! < i.elevation + top(P[k + 2]! - i.y)) return false;
                return true;
            });
        };
        const {b, go} = bench();
        const r = go(HUT, {op: 'item', type: 'awning', at: [5, 8.2], back_to: 'top', as: 'aw'}), a = only(b.doc, 'awning');
        expect(r.lines.join('\n')).toMatch(/eave is low/);
        expect(clear(b.doc, a)).toBe(true);
        expect(clear(b.doc, {...a, h: 1, elevation: 2.05})).toBe(false);
        expect(a.h).toBeLessThan(1);
        expect(a.h).toBeGreaterThanOrEqual(type.min!.h!);
        expect(a.elevation).toBeGreaterThanOrEqual(1.8);
        expect(a.elevation).toBeLessThanOrEqual(2.05);
        // the same in the hand, without the assistant
        expect(underEave(b.doc, {...a, h: 1, elevation: 2.05})).toEqual({h: a.h, elevation: a.elevation});
        const given = bench();
        given.go(HUT, {op: 'item', type: 'awning', at: [5, 8.2], back_to: 'top', h: 1});
        expect(only(given.b.doc, 'awning')).toMatchObject({h: 1, elevation: 2.05});
        // a high eave, and a gable end, leave it as it is
        const high = bench();
        high.go({...HOUSE, storeys: 2}, {op: 'item', type: 'awning', at: [5, 8.2], back_to: 'top'});
        expect(only(high.b.doc, 'awning')).toMatchObject({h: 1, elevation: 2.05});
    });
    it('a porch has the sides one asks for, a solid panel below and a door; the terrace roof is the same thing on posts', () => {
        const porch = itemType('porch')!, roof = itemType('terrace-roof')!, slots = (t: typeof porch, p: Record<string, string | number | boolean>) => new Set(t.build(t.size, resolveParams(t, p)).map(x => x.slot));
        expect([...slots(porch, {})].toSorted()).toEqual(['frame', 'glass', 'handle', 'roof']);
        expect(slots(porch, {panel: 0.8}).has('panel')).toBe(true);
        expect(slots(porch, {front: 'opening'}).has('handle')).toBe(false);
        expect([...slots(roof, {})].toSorted()).toEqual(['frame', 'roof']);
        expect(slots(roof, {left: true}).has('glass')).toBe(true);
        const glassAt = (p: Record<string, string | number | boolean>) => bounds(porch.build(porch.size, resolveParams(porch, p)).filter(x => x.slot === 'glass').map(x => x.mesh));
        expect(glassAt({right: false, front: 'open'}).max[0]!).toBeLessThan(-0.9);
        // glass is glass, and the roof falls to the front
        const built = porch.build(porch.size, resolveParams(porch, {}));
        expect(built.filter(x => x.glass).map(x => x.slot).toSorted()).toEqual(['glass', 'roof']);
        const top = built.find(x => x.slot === 'roof')!.mesh.positions;
        let back = 0, front = 0;
        for (let i = 0; i < top.length; i += 3) { if (top[i + 2]! < -0.6) back = Math.max(back, top[i + 1]!); if (top[i + 2]! > 0.6) front = Math.max(front, top[i + 1]!); }
        expect(back - front).toBeCloseTo(1.3 * Math.tan((9 * Math.PI) / 180), 2);
    });
    it('a block takes any finish on each of its six faces, in any size', () => {
        const {b, go} = bench();
        const r = go(HOUSE, {op: 'item', type: 'block', at: [12, 2], w: 0.4, d: 0.4, h: 2.2, finishes: {all: {material: 'clinker'}, top: {material: 'concrete'}}, as: 'pier'}, {op: 'item', type: 'cylinder', at: [13, 2], w: 0.2, d: 0.2, h: 2.2, finishes: {all: {material: 'metal-painted', color: '#333333'}}});
        expect(r.lines.join('\n')).not.toMatch(/NOT DONE|LEFT OUT|NOTE/);
        const pier = only(b.doc, 'block');
        expect(Object.keys(pier.finishes!).toSorted()).toEqual(['back', 'bottom', 'front', 'left', 'right', 'top']);
        expect(pier.finishes!.top!.material).toBe('concrete');
        expect(pier.finishes!.left!.material).toBe('clinker');
        const built = parts(b.doc).filter(p => p.ref.id === pier.id);
        expect(built.length).toBe(6);
        expect(built.reduce((n, p) => n + p.mesh.indices.length / 3, 0)).toBe(12);
    });
    it('a dish stands on a chimney, and the assistant is told what there is', () => {
        const {b, go} = bench();
        const r = go(HOUSE, {op: 'item', type: 'chimney', at: [3, 2.5], above_roof: 1, as: 'c'}, {op: 'item', type: 'satellite-dish', on: 'c', facing: 'bottom', params: {mount: 'mast', tilt: 30, turn: -20}});
        expect(r.lines.join('\n')).not.toMatch(/NOT DONE|LEFT OUT/);
        const c = only(b.doc, 'chimney'), dish = only(b.doc, 'satellite-dish');
        expect(dish.elevation).toBeCloseTo(c.elevation + c.h, 3);
        const text = systemText(), full = catalogueText();
        for (const word of ['chimney|Chimney', 'awning|Awning', 'porch|Glazed porch', 'terrace-roof|', 'block|Block', 'cylinder|', 'satellite-dish|', 'tv-aerial|', 'garden-lounge-table|']) expect(full).toContain(word);
        for (const word of [' chimney ', ' awning^ ', 'porch (Glazed porch) ', ' terrace-roof ', ' block ', ' cylinder ', ' satellite-dish^ ', ' tv-aerial ', ' garden-lounge-table ', 'above_roof', 'snow_guards', 'never a shelf']) expect(text).toContain(word);
        expect(text).toMatch(/railing: [^;\n]*panel/);
    });
    it('a railing can be closed with panels, and a lounge seat can stand on a slim metal frame', () => {
        const rail = {id: 'b', levelId: 'l', kind: 'railing' as const, points: [{x: 0, y: 0}, {x: 3, y: 0}], height: 1, elevation: 0, style: 'panel', finish: {material: 'metal-painted', color: '#5a4334'}};
        const made = barrierParts(rail, 0), bars = barrierParts({...rail, style: 'bars'}, 0);
        expect(made.every(p => p.finish.color === '#5a4334')).toBe(true);
        expect(made.reduce((n, p) => n + p.mesh.indices.length, 0)).toBeLessThan(bars.reduce((n, p) => n + p.mesh.indices.length, 0));
        const lounge = itemType('garden-lounge')!, wood = lounge.build(lounge.size, resolveParams(lounge, {})), metal = lounge.build(lounge.size, resolveParams(lounge, {frame: 'metal'}));
        const volume = (ps: typeof wood) => { const x = bounds(ps.filter(p => p.slot === 'wood').map(p => p.mesh)); return ps.filter(p => p.slot === 'wood').reduce((n, p) => n + p.mesh.indices.length, 0) + (x.max[0]! - x.min[0]!); };
        expect(volume(metal)).not.toBe(volume(wood));
        expect(lounge.wears!(resolveParams(lounge, {frame: 'metal'})).wood!.material).toBe('metal-painted');
        expect(lounge.wears!(resolveParams(lounge, {}))).toEqual({});
    });
    it('go to feezal like every other piece', async () => {
        const {b, go} = bench();
        go(HOUSE, {op: 'set_roof', roof: 'roof1', snow_guards: 'lattice'}, {op: 'item', type: 'chimney', at: [3, 2.5], above_roof: 1, name: 'Kamin'}, {op: 'item', type: 'awning', at: [5, 8.2], back_to: 'top', name: 'Markise'},
            {op: 'item', type: 'porch', at: [8, 8.3], back_to: 'top'}, {op: 'item', type: 'block', at: [12, 2]}, {op: 'item', type: 'satellite-dish', at: [10.2, 6], back_to: 'left'});
        const {glb} = await feezalGlb(b.doc, new HouseBuilder().build(b.doc)), n = new DataView(glb.buffer).getUint32(12, true);
        const nodes = (JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + n))) as {nodes: {extras?: {pieces?: {id: string; type?: string}[]}}[]}).nodes;
        const pieces = nodes.flatMap(x => x.extras?.pieces ?? []), ids = new Set(pieces.map(x => x.id));
        for (const i of Object.values(b.doc.items)) expect(ids.has(i.id), i.type).toBe(true);
        // and to the other files, the sheet metal at the chimney among the parts
        const model = new HouseBuilder().build(b.doc);
        expect((await modelGlb(b.doc, model, async () => ({bytes: new Uint8Array(8), mime: 'image/png'}))).glb.length).toBeGreaterThan(1000);
        expect((await sh3dFile(b.doc, model, async () => ({bytes: new Uint8Array(8), mime: 'image/png'}))).length).toBeGreaterThan(1000);
    });
});

describe('an awning that a home automation moves', () => {
    const type = itemType('awning')!, size = {w: 4, d: 3, h: 1};
    const built = (extension: number) => type.build(size, resolveParams(type, {extension}));
    const edge = (ps: ReturnType<typeof built>, state?: number) => { const b = bounds(ps.map(p => (state === undefined ? posed(p) : posed({...p, state})))); return {z: b.max[2]!, low: b.min[1]!}; };
    it('the bar slides, the cloth rolls, and the cloth stays on the bar all the way', () => {
        for (const extension of [0, 40, 100]) {
            const ps = built(extension), bar = ps.filter(p => p.motion?.type === 'slide' && p.slot === 'frame'), cloth = ps.filter(p => p.motion?.type === 'roll');
            expect(bar.length).toBe(1);
            expect(cloth.length).toBe(2);
            // the bar says how far it is out, the cloth how far it is rolled in
            expect(bar[0]!.state).toBeCloseTo(extension / 100, 9);
            expect(cloth[0]!.state).toBeCloseTo(1 - extension / 100, 9);
            // whatever the state it was built with, it is the same thing: any state of one gives the other
            for (const s of [0, 0.25, 0.4, 0.7, 1]) {
                const b = edge(bar, s), c = bounds(cloth.map(p => posed({...p, state: 1 - s})));
                expect(c.max[2]!).toBeCloseTo(b.z - 0.025, 3);
                expect(edge(built(s * 100).filter(p => p.motion?.type === 'slide' && p.slot === 'frame')).z).toBeCloseTo(b.z, 5);
            }
        }
        // in: the cloth is gone into the case; out: it reaches the front
        expect(bounds(built(0).filter(p => p.motion?.type === 'roll').map(posed)).max[2]! - bounds(built(0).filter(p => p.motion?.type === 'roll').map(posed)).min[2]!).toBeLessThan(0.01);
        expect(bounds(built(100).filter(p => p.motion?.type === 'roll').map(posed)).max[2]!).toBeCloseTo(1.47, 2);
    });
    it('each arm is two halves at their joints, and its numbers give the elbow at every state', () => {
        const facts = (extension: number) => type.awning!(size, resolveParams(type, {extension}));
        expect(facts(40)).toMatchObject({state: 0.4, arms: [{elbow: [1, 0, 0]}, {elbow: [-1, 0, 0]}]});
        expect(facts(0).travel).toEqual(facts(100).travel);
        for (const extension of [0, 40, 100]) {
            const a = facts(extension), limbs = built(extension).filter(p => p.limb);
            expect(limbs.map(p => [p.limb!.arm, p.limb!.half])).toEqual([[0, 0], [0, 1], [1, 0], [1, 1]]);
            expect(limbs.every(p => !p.motion)).toBe(true);
            a.arms.forEach((arm, k) => {
                const hand = arm.hand.map((v, i) => v + a.travel[i]! * a.state), half = Math.hypot(...hand.map((v, i) => v - arm.shoulder[i]!)) / 2;
                const elbow = hand.map((v, i) => (v + arm.shoulder[i]!) / 2 + arm.elbow[i]! * Math.sqrt(Math.max(0, arm.length ** 2 - half ** 2)));
                // the upper half stands at the shoulder, the lower one at the elbow the numbers give
                expect(limbs[k * 2]!.pivot).toEqual(arm.shoulder);
                limbs[k * 2 + 1]!.pivot!.forEach((v, i) => expect(v).toBeCloseTo(elbow[i]!, 6));
                // and the hand is on the bar
                expect(bounds([posed(limbs[k * 2 + 1]!)]).max[2]!).toBeCloseTo(hand[2]!, 1);
            });
        }
    });
    it('goes to feezal as a piece with its numbers, a bar that slides, a cloth with a morph target, and four halves of arms without a motion', async () => {
        const {b, go} = bench();
        for (const extension of [0, 40, 100]) {
            go(...(extension ? [] : [HOUSE]), {op: extension ? 'set_item' : 'item', ...(extension ? {item: 'aw'} : {type: 'awning', at: [5, 8.2], back_to: 'top', as: 'aw'}), params: {extension}});
            const it = only(b.doc, 'awning'), {glb} = await feezalGlb(b.doc, new HouseBuilder().build(b.doc)), n = new DataView(glb.buffer).getUint32(12, true);
            interface Node { name: string; translation?: number[]; weights?: number[]; mesh?: number; extras?: {kind?: string; piece?: string; part?: string; arm?: number; half?: number; state?: number; morph?: boolean; motion?: {type: string; by?: number[]}; pieces?: {id: string; awning?: {state: number; travel: number[]; arms: {shoulder: number[]; hand: number[]; elbow: number[]; length: number}[]}}[]} }
            const gltf = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + n))) as {nodes: Node[]; meshes: {weights?: number[]; primitives: {targets?: object[]}[]}[]}, nodes = gltf.nodes;
            const piece = nodes.flatMap(x => x.extras?.pieces ?? []).find(q => q.id === it.id)!, mine = nodes.filter(x => x.extras?.kind === 'moving' && x.extras.piece === it.id);
            const bar = mine.find(x => x.extras!.motion?.type === 'slide')!, cloth = mine.find(x => x.extras!.motion?.type === 'roll')!, arms = mine.filter(x => x.extras!.part === 'arm');
            const a = piece.awning!, floor = b.doc.levels.find(l => l.id === it.levelId)!.elevation + it.elevation, e = extension / 100;
            expect(a.state).toBeCloseTo(e, 6);
            // it looks down the plan: out is +z, and it falls
            expect(a.travel[0]).toBeCloseTo(0, 6);
            expect(a.travel[2]!).toBeGreaterThan(2.5);
            expect(a.travel[1]!).toBeLessThan(-0.5);
            // an older reader shows it as drawn: the bar stands where its state has it, the cloth is rolled in by the rest
            expect(bar.extras!.state).toBeCloseTo(e, 6);
            bar.extras!.motion!.by!.forEach((v, i) => expect(v).toBeCloseTo(a.travel[i]!, 5));
            expect(bar.translation![2]! - it.y).toBeCloseTo(-1.24 + a.travel[2]! * e, 3);
            expect(cloth.extras).toMatchObject({morph: true, part: 'cloth'});
            expect(cloth.extras!.state).toBeCloseTo(1 - e, 6);
            const weights = cloth.weights ?? gltf.meshes[cloth.mesh ?? -1]?.weights ?? gltf.meshes.find(q => q.primitives.some(pr => pr.targets))?.weights;
            expect(weights?.[0]).toBeCloseTo(1 - e, 6);
            expect(arms.map(x => [x.extras!.arm, x.extras!.half])).toEqual([[0, 0], [0, 1], [1, 0], [1, 1]]);
            expect(arms.every(x => !x.extras!.motion && x.extras!.state === undefined)).toBe(true);
            // the upper halves stand at the shoulders the piece names, in the house's own coordinates
            [0, 1].forEach(k => arms[k * 2]!.translation!.forEach((v, i) => expect(v).toBeCloseTo(a.arms[k]!.shoulder[i]!, 5)));
            expect(a.arms[0]!.shoulder[1]!).toBeCloseTo(floor + 1 - 0.18, 3);
            expect(a.arms.map(x => x.elbow[0])).toEqual([1, -1]);
        }
    });
});

it('what stands on the roof goes with it when the roof is taken off', () => {
    const {b, go} = bench();
    go(HOUSE, {op: 'item', type: 'chimney', at: [3, 2.5], as: 'a'}, {op: 'item', type: 'chimney', at: [7, 5], elevation: 0, above_roof: 0.5, level: 'L1', as: 'through'},
        {op: 'item', type: 'tv-aerial', at: [5, 3], elevation: 0, above_roof: 1, level: 'L2'}, {op: 'item', type: 'solar-panels', at: [6, 6]}, {op: 'item', type: 'chair-wood', at: [5, 4], level: 'L2'}, {op: 'item', type: 'table-dining', at: [5, 1.5], level: 'L1'},
        {op: 'item', type: 'bin', at: [14, 3]});
    const top = roofTopAt(b.doc, {x: 5, y: 4.2})!, attic = b.doc.levels.at(-1)!;
    go({op: 'item', type: 'satellite-dish', at: [5, 4.2], level: 'L2', elevation: top.z - attic.elevation, params: {mount: 'mast'}});
    // the sheet metal around a chimney is the roof's in any case
    const up = new Set(parts(b.doc).filter(p => p.role === 'roof' && !p.key.endsWith(':flashing')).map(p => p.ref.id)), named = Object.values(b.doc.items).map(i => `${i.type}${up.has(i.id) ? ' up' : ''}`).sort();
    expect(named).toEqual(['bin', 'chair-wood', 'chimney', 'chimney up', 'satellite-dish up', 'solar-panels up', 'table-dining', 'tv-aerial up']);
});
