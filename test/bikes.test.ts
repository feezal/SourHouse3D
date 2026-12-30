import {describe, expect, it} from 'vitest';
import {HouseBuilder} from '../src/build/house.ts';
import {bikeTypes} from '../src/catalog/bikes/all.ts';
import {socketOf} from '../src/catalog/bikes/entry.ts';
import {KINDS, THINGS, bikeLayout, isBike, thingSize} from '../src/catalog/bikes/layout.ts';
import {itemType, loadShapes, resolveParams} from '../src/catalog/index.ts';
import {loadBikes, twoWheelers} from '../src/catalog/sets/two-wheelers.ts';
import type {ItemPart, ItemType, Params} from '../src/catalog/types.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {modelGlb} from '../src/io/model-glb.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import type {HomeDoc} from '../src/model/types.ts';
import {bounds, checkSet} from './catalog-kit.ts';
import {exportHouse} from './io-house.ts';

// six bicycles in a shed have to turn freely: about 15,000 triangles each as it comes, a few more with a child seat and a basket
const BIKE = 16_500, LOADED = 19_500, SCOOTER = 30_000;
const shaped = bikeTypes();
checkSet('two-wheelers', shaped, {maxTriangles: SCOOTER, slack: 0.012});

const triangles = (parts: ItemPart[]): number => parts.reduce((s, p) => s + p.mesh.indices.length / 3, 0);
/** every way a type can be chosen, one parameter at a time and all the extras at once */
function ways(t: ItemType): Params[] {
    const out: Params[] = [{}], extras: Params = {};
    for (const p of t.params ?? []) {
        if (p.type === 'select') for (const o of p.options) out.push({[p.id]: o.value});
        if (p.type === 'boolean') { out.push({[p.id]: true}); extras[p.id] = true; }
    }
    for (const p of t.params ?? []) if (p.type === 'select' && p.id === 'pose') for (const o of p.options) out.push({...extras, pose: o.value});
    return out;
}

describe('two-wheelers come when they are asked for', () => {
    it('the catalogue knows each from its table, and the shape says the same', () => {
        expect(twoWheelers.map(t => t.id)).toEqual([...KINDS, ...THINGS].map(k => k.id));
        const whole = (t: ItemType) => JSON.parse(JSON.stringify({...t, facts: t.facts?.(t.size, {}), symbol: t.symbol!(t.size, {})})) as unknown;
        twoWheelers.forEach((t, i) => expect(whole(t), t.id).toEqual(whole(shaped[i]!)));
        expect(new Set(KINDS.map(k => k.name.de)).size).toBe(KINDS.length);
    });
    it('one is wheels and a bar until its shape is there, and then itself', async () => {
        const first = twoWheelers[0]!, block = first.build(first.size, {});
        expect(first.load).toBeTypeOf('function');
        expect(triangles(block)).toBeLessThan(1500);
        expect(await loadShapes([first.id])).toBe(true);
        const now = itemType(first.id)!;
        expect(now.load).toBeUndefined();
        expect(triangles(now.build(now.size, {}))).toBeGreaterThan(8000);
    });
    it('the bicycle of older houses is still there, about as large as it was', () => {
        const t = itemType('bicycle')!, was = {w: 0.6, d: 1.78, h: 1.05};
        expect(t.category).toBe('vehicles');
        for (const k of ['w', 'd', 'h'] as const) expect(Math.abs(t.size[k] - was[k])).toBeLessThan(0.06);
        for (const s of ['paint', 'steel', 'rubber']) expect(t.slots.map(x => x.id)).toContain(s);
        // in the size it was stored with it is built to that size
        const b = bounds(shaped.find(x => x.id === 'bicycle')!.build(was, {}).map(p => p.mesh));
        expect(b.max[1]).toBeCloseTo(was.h, 2);
        expect(b.max[2]! - b.min[2]!).toBeCloseTo(was.d, 2);
    });
});

describe.each(shaped.filter(t => KINDS.some(k => k.id === t.id)).map(t => [t.id, t] as const))('%s', (id, t) => {
    const kind = KINDS.find(k => k.id === id)!;
    it('takes the room its table says, however it is chosen and parked', () => {
        for (const given of ways(t)) {
            const p = resolveParams(t, given), size = t.resized!(t.size, {}, p), parts = t.build(size, p), b = bounds(parts.map(q => q.mesh)), where = `${id} ${JSON.stringify(given)}`;
            [[-size.w / 2, size.w / 2], [0, size.h], [-size.d / 2, size.d / 2]].forEach(([from, to], i) => {
                expect(Math.abs(b.min[i]! - from!), `${where}: ${'xyz'[i]} starts at ${b.min[i]}, not ${from}`).toBeLessThan(0.012);
                expect(Math.abs(b.max[i]! - to!), `${where}: ${'xyz'[i]} ends at ${b.max[i]}, not ${to}`).toBeLessThan(0.012);
            });
            const extras = Object.values(given).filter(v => v === true).length;
            expect(triangles(parts), where).toBeLessThanOrEqual(isBike(kind) ? (extras ? LOADED : BIKE) : SCOOTER);
        }
    });
    if (isBike(kind)) it('has the handlebar width and the wheelbase of its table, in every frame size', () => {
        for (const g of kind.sizes) {
            const l = bikeLayout(kind, {frame: g.id, pose: 'upright'}), parts = t.build(l.size, resolveParams(t, {frame: g.id, pose: 'upright'}));
            expect(l.front[0] - l.rear[0]).toBeCloseTo(g.wheelbase, 6);
            // the head tube stands where stack and the fork's offset put it: above the front wheel, behind its axle
            expect(l.headLow[1]).toBeGreaterThan(l.rf * 2 + 0.01);
            expect(l.headTop[0]).toBeLessThan(g.wheelbase);
            if (kind.poses.includes('upright')) {
                const grips = bounds(parts.filter(q => q.slot === 'saddle' || q.slot === 'parts').map(q => q.mesh));
                expect(grips.max[0]! - grips.min[0]!, `${id} ${g.id}`).toBeGreaterThan(g.bar - 0.004);
                if (kind.frame !== 'cargo') expect(grips.max[0]! - grips.min[0]!, `${id} ${g.id}`).toBeLessThan(g.bar + (kind.bars === 'drop' ? 0.06 : 0.04));
            }
        }
    });
    if (isBike(kind)) it('draws its handlebar in the plan as wide as it is', () => {
        const paths = t.symbol!(t.size, resolveParams(t, {})), xs = paths.flatMap(q => [...q.d.matchAll(/[ML](-?[\d.]+) /g)].map(m => Number(m[1])));
        expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(t.size.w - 0.03);
        expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(t.size.w + 0.03);
    });
});

describe('what goes with two-wheelers', () => {
    const of = (id: string): ItemType => shaped.find(t => t.id === id)!;
    it('a rack is as long as it has places, and each place keeps its width', () => {
        const t = of('bike-rack'), x = THINGS.find(q => q.id === 'bike-rack')!;
        for (const places of [2, 4, 7, 10]) {
            const size = t.resized!(t.size, {}, {places}), b = bounds(t.build(size, {places}).map(p => p.mesh));
            expect(size).toEqual(thingSize(x, {places}));
            expect(size.w).toBeCloseTo(places * 0.36 + 0.1, 6);
            expect(b.max[0]! - b.min[0]!).toBeCloseTo(size.w, 2);
            expect(b.max[1]).toBeCloseTo(0.4, 2);
        }
        expect(t.pull).toEqual({w: 'places'});
    });
    it('a hook hangs on the wall, a trailer and a kick scooter come in one size', () => {
        expect(of('bike-hook')).toMatchObject({mount: 'wall', elevation: 1.85});
        expect(of('bike-trailer').oneSize).toBe(true);
        expect(of('kick-scooter').oneSize).toBe(true);
        expect(socketOf('kick-scooter')).toEqual([0.078, 0.13, 0.1]);
        for (const x of THINGS) expect(triangles(of(x.id).build(of(x.id).size, resolveParams(of(x.id), {}))), x.id).toBeLessThan(BIKE);
    });
});

describe('e-bikes', () => {
    it('say where their charging plug goes in, and have a cap there', () => {
        for (const id of ['ebike-city', 'ebike-trekking', 'bike-cargo']) {
            const t = shaped.find(x => x.id === id)!;
            for (const pose of id === 'bike-cargo' ? ['stand', 'lean'] : ['stand', 'lean', 'upright']) {
                const at = socketOf(id, {pose})!, size = t.resized!(t.size, {}, {pose}), cap = t.build(size, resolveParams(t, {pose})).filter(p => p.slot === 'black');
                expect(Math.abs(at[0])).toBeLessThan(size.w / 2);
                let near = Infinity;
                for (const p of cap) for (let i = 0; i < p.mesh.positions.length; i += 3) near = Math.min(near, Math.hypot(p.mesh.positions[i]! - at[0], p.mesh.positions[i + 1]! - at[1], p.mesh.positions[i + 2]! - at[2]));
                expect(near, `${id} ${pose}`).toBeLessThan(0.02);
            }
        }
        expect(socketOf('bicycle')).toBeUndefined();
        expect(socketOf('scooter-modern')).toBeUndefined();
    });
});

describe('two-wheelers in the exports', () => {
    it('six bicycles and two scooters go into every file', async () => {
        await loadBikes();
        const plain = exportHouse(), doc = structuredClone(plain) as HomeDoc, levelId = doc.levels[0]!.id;
        KINDS.forEach((k, i) => {
            const {w, d, h} = itemType(k.id)!.size;
            doc.items[`two${i}`] = {id: `two${i}`, levelId, type: k.id, x: 13 + i * 0.9, y: 4, rotation: 0, w, d, h, elevation: 0};
        });
        const png = async () => ({bytes: new Uint8Array(8), mime: 'image/png'});
        const bare = new HouseBuilder().build(plain), model = new HouseBuilder().build(doc);
        const own = model.parts.filter(p => p.ref.kind === 'item' && p.ref.id.startsWith('two')).reduce((s, p) => s + p.mesh.indices.length / 3, 0);
        expect(own).toBeGreaterThan(80_000);
        const feezal = await feezalGlb(doc, model), before = await feezalGlb(plain, bare);
        expect(feezal.stats.triangles - before.stats.triangles).toBeGreaterThan(5000);
        const names = new TextDecoder().decode(feezal.glb.subarray(20, 20 + new DataView(feezal.glb.buffer).getUint32(12, true)));
        for (const k of KINDS) expect(names).toContain(`SourHouse3D#${k.id}`);
        const glb = await modelGlb(doc, model, png), glbBare = await modelGlb(plain, bare, png);
        expect(glb.stats.triangles - glbBare.stats.triangles).toBe(own);
        const sh3d = await sh3dFile(doc, model, png);
        expect(sh3d.length).toBeGreaterThan((await sh3dFile(plain, bare, png)).length);
        console.info(`two-wheelers in exports: ${own} triangles; feezal +${feezal.stats.triangles - before.stats.triangles}; GLB +${glb.stats.bytes - glbBare.stats.bytes} bytes; SH3D +${sh3d.length - (await sh3dFile(plain, bare, png)).length} bytes`);
    }, 60_000);
});
