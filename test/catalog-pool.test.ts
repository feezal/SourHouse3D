import {describe, expect, it} from 'vitest';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {intoWater, poolOf, tankOf} from '../src/catalog/at-water.ts';
import {givenHome, groupsOf, techCategory} from '../src/catalog/groups.ts';
import {itemType, reshaped, resolveParams} from '../src/catalog/index.ts';
import {techPool} from '../src/catalog/sets/tech-pool.ts';
import {portsOf} from '../src/catalog/tech.ts';
import type {ItemSize, ItemType, Params} from '../src/catalog/types.ts';
import {flowOf, neighboursOf, stillOf} from '../src/geom/flow.ts';
import {hangsOn, installationOf, waysBetween} from '../src/geom/installation.ts';
import {ZONE_DEFAULTS} from '../src/geom/outside.ts';
import {ridersOf} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {HomeDoc, Item, Line, Pt, Zone} from '../src/model/types.ts';
import {bounds, checkSet, insideOut, loose, posed} from './catalog-kit.ts';
import {line, put, storeOf, thing} from './lines-kit.ts';

const T = (id: string): ItemType => itemType(id)!;
function variants(t: ItemType): {size: ItemSize; params: Params}[] {
    const out = [{size: t.size, params: resolveParams(t)}, ...(t.sizes ?? []).map(s => ({size: s.size, params: resolveParams(t, s.params)}))];
    for (const limit of [t.min, t.max]) if (limit) out.push({size: {...t.size, ...limit}, params: resolveParams(t)});
    for (const p of t.params ?? []) for (const v of p.type === 'boolean' ? [true, false] : p.type === 'select' ? p.options.map(o => o.value) : []) {
        const from = resolveParams(t), now = reshaped(t, t.size, from, {...from, [p.id]: v});
        out.push({size: now.size, params: now.params});
    }
    return out;
}
const GREEN = new Set(['leaves', 'young', 'red']);

// what grows stands out of its size, and an open lid too: both are looked at below
checkSet('pool and growing', techPool.map(t => ({...t, params: (t.params ?? []).filter(p => p.type !== 'boolean' && p.id !== 'plants'), build: (s: ItemSize, p: Params) => t.build(s, {stand: true, ...p})})), {maxTriangles: 8000, slack: 0.006});

describe('the things of pools and grow systems', () => {
    it('are at home in their group and category, and the tub is a guest there', () => {
        expect(techPool.map(t => t.id)).toEqual(['pool-skimmer', 'pool-inlet', 'pool-pump', 'sand-filter', 'nutrient-tank', 'grow-channel', 'grow-table', 'submersible-pump',
            'pool-heat-pump', 'dosing-unit', 'salt-chlorinator', 'solar-absorber', 'pool-above-ground', 'grow-tower', 'grow-tent', 'plant-lamp', 'air-pump', 'dosing-pump', 'water-probe']);
        const media: Record<string, string[]> = {'pool-heat-pump': ['garden', 'power'], 'salt-chlorinator': ['garden', 'power'], 'grow-tent': ['air'], 'plant-lamp': ['power'], 'water-probe': ['data']};
        for (const t of techPool) {
            expect([givenHome(t)?.id, techCategory(t.id), t.category, t.tech?.media], t.id).toEqual(['tech-pool', 'garden', 'outdoor', media[t.id] ?? ['garden']]);
            expect(t.name.de !== t.name.en && t.keywords!.length > 3, t.id).toBe(true);
        }
        expect(groupsOf(T('hot-tub')).map(g => g.id)).toEqual(['barbecue', 'tech-pool']);
        expect(groupsOf(T('pool-pump')).map(g => g.id)).toEqual(['tech-pool', 'barbecue']);
        expect(Object.fromEntries(techPool.map(t => [t.id, [t.tech!.role, t.tech!.equipment, t.tech!.gate]]))).toEqual({
            'pool-skimmer': ['store', 'pool-skimmer', undefined], 'pool-inlet': ['store', 'pool-inlet', undefined], 'pool-pump': ['pass', 'pump', 'on'], 'sand-filter': ['pass', 'filter', undefined],
            'nutrient-tank': ['store', 'tank', undefined], 'grow-channel': ['pass', 'grow-bed', undefined], 'grow-table': ['pass', 'grow-bed', undefined], 'submersible-pump': ['pass', 'pump', 'on'],
            'pool-heat-pump': ['pass', 'heat-pump', undefined], 'dosing-unit': ['source', 'dosing-pump', 'on'], 'salt-chlorinator': ['pass', 'salt-chlorinator', undefined], 'solar-absorber': ['pass', 'solar-absorber', undefined],
            'pool-above-ground': ['store', 'pool', undefined], 'grow-tower': ['pass', 'grow-bed', undefined], 'grow-tent': ['pass', 'grow-tent', undefined], 'plant-lamp': ['sink', 'plant-lamp', undefined],
            'air-pump': ['source', 'air-pump', 'on'], 'dosing-pump': ['pass', 'dosing-pump', 'on'], 'water-probe': ['sink', 'water-probe', undefined],
        });
    });
    it('are whole in every state, and light', () => {
        for (const t of techPool) for (const {size, params} of variants(t)) {
            const parts = t.build(size, params), what = `${t.id} ${JSON.stringify(size)} ${JSON.stringify(params)}`;
            expect(parts.reduce((n, p) => n + p.mesh.indices.length / 3, 0), what).toBeLessThan(size.w * size.d > 1 ? 15_000 : 10_000);
            for (const p of parts) expect(insideOut(p.mesh) === 0 && p.mesh.positions.every(Number.isFinite), `${what} ${p.slot}`).toBe(true);
        }
    });
    it.each(techPool.map(t => [t.id, t] as const))('have nothing that hangs in the air: %s', (_, t) => {
        // the digits lie on a display that shines, and what shines is left out
        const parts = t.build(t.size, {...resolveParams(t), plants: 'none'}).filter(p => p.slot !== 'ink');
        expect(loose(parts.map(p => ({...p, mesh: posed(p)})))).toEqual([]);
    });
    it('have their connections in their box and at something one sees', () => {
        for (const t of techPool) for (const {size: s, params} of variants(t)) {
            const points = t.build(s, params).map(posed).flatMap(m => Array.from({length: m.positions.length / 3}, (_, i) => [...m.positions.subarray(i * 3, i * 3 + 3)]));
            for (const p of t.tech!.ports?.(s, params) ?? []) {
                expect(Math.abs(p.at[0]) <= s.w / 2 + 1e-9 && p.at[1] >= 0 && p.at[1] <= s.h + 1e-9 && Math.abs(p.at[2]) <= s.d / 2 + 1e-9, `${t.id} ${p.id}`).toBe(true);
                expect(Math.min(...points.map(q => Math.hypot(q[0]! - p.at[0], q[1]! - p.at[1], q[2]! - p.at[2]))), `${t.id} ${p.id}`).toBeLessThan(0.03);
            }
        }
    });
});

describe('what grows', () => {
    const plants = (id: string, size: ItemSize, kind: string) => T(id).build(size, {...resolveParams(T(id)), plants: kind}).filter(p => GREEN.has(p.slot));
    it('stands every 20 cm in the channel, as high as a hand over it, or not at all', () => {
        const {size} = T('grow-channel');
        expect(plants('grow-channel', size, 'none')).toEqual([]);
        for (const kind of ['lettuce', 'seedlings']) {
            const b = bounds(plants('grow-channel', size, kind).map(p => p.mesh));
            expect(b.max[1]! - size.h, kind).toBeGreaterThan(0.04);
            expect(b.max[1]! - size.h, kind).toBeLessThan(0.15);
            expect(b.min[1]!, kind).toBeGreaterThan(size.h - 0.05);
        }
        const holes = (w: number) => T('grow-channel').symbol!({...size, w}, {plants: 'none'}).filter(p => p.style === 'line').length;
        expect([0.6, 1, 1.2, 3].map(holes)).toEqual([3, 5, 6, 15]);
    });
    it('falls a little to the way out, in every length, and never under what it stands on', () => {
        for (const w of [0.6, 1.2, 3]) for (const stand of [true, false]) {
            const t = T('grow-channel'), from = resolveParams(t), {size} = reshaped(t, {...t.size, w}, {...from, stand: true}, {...from, stand}), [a, b] = t.tech!.ports!(size, {stand});
            expect(a!.at[1] - b!.at[1]).toBeGreaterThan(0.004);
            expect(bounds(t.build(size, {stand, plants: 'none'}).map(p => p.mesh)).min[1]!).toBeCloseTo(0, 3);
        }
    });
    it('comes with or without a stand, for a shelf', () => {
        for (const [id, h] of [['grow-channel', 0.07], ['grow-table', 0.2]] as const) {
            const t = T(id), from = resolveParams(t), {size} = reshaped(t, t.size, from, {...from, stand: false});
            expect([size.h, size.w]).toEqual([h, t.size.w]);
            expect(reshaped(t, size, {...from, stand: false}, from).size).toEqual(t.size);
        }
    });
    it('has a level that can be shown in tank and table', () => {
        expect(T('nutrient-tank').sizes!.map(s => T('nutrient-tank').tech!.tank!(s.size, {}).litres)).toEqual([80, 40, 150]);
        for (const id of ['nutrient-tank', 'grow-table']) {
            const {size, tech} = T(id), {litres, body, top} = tech!.tank!(size, {});
            expect(litres, id).toBeGreaterThan(40);
            expect(body.at[1] + body.size[1], id).toBeLessThanOrEqual(top[1]);
        }
        expect(T('grow-channel').tech!.tank).toBeUndefined();
    });
});

const pool = (levelId: string, polygon: Pt[], more: Partial<Zone> = {}): Zone => ({id: 'pool', levelId, polygon, kind: 'pool', ...structuredClone(ZONE_DEFAULTS.pool), ...more});
const BASIN: Pt[] = [{x: 0, y: 0}, {x: 8, y: 0}, {x: 8, y: 4}, {x: 0, y: 4}];
function garden(...all: (Line | Item | Zone)[]): HomeDoc {
    const d = emptyHome();
    d.levels[0]!.id = 'l';
    for (const x of all) if ('polygon' in x) d.zones[x.id] = x; else put(d, x);
    return d;
}
const at = (id: string, type: string, x: number, y: number, more: Partial<Item> = {}): Item => ({...thing('l', type, x, y, {...T(type).size, ...more}), id});

describe('at the edge of a pool', () => {
    it('a skimmer goes into the nearest edge, its front to the water, its lid level with the rim', () => {
        const d = garden(pool('l', BASIN)), ground = d.site.groundElevation;
        for (const [x, y, rotation] of [[3, -0.3, 0], [3, 0.3, 0], [8.2, 2, 90], [3, 4.3, 180], [-0.1, 2, 270]] as const) {
            const i = {...at('s', 'pool-skimmer', x, y)}, to = intoWater(d, i)!;
            expect(to.rotation % 360, `${x} ${y}`).toBeCloseTo(rotation);
            // the front stands 3 cm out of the basin, which begins half a rim within the drawn edge
            const turn = (rotation * Math.PI) / 180, front = {x: to.x - Math.sin(turn) * 0.125, y: to.y + Math.cos(turn) * 0.125};
            expect(Math.min(front.x, 8 - front.x, front.y, 4 - front.y), `${x} ${y}`).toBeCloseTo(0.205);
            expect(to.elevation + 0.3).toBeCloseTo(ground + 0.034);
        }
        // in the middle of the water and far from it nothing draws it
        expect(intoWater(d, at('s', 'pool-skimmer', 4, 2))).toBeNull();
        expect(intoWater(d, at('s', 'pool-skimmer', 4, -2))).toBeNull();
        expect(intoWater(d, at('s', 'pool-pump', 3, -0.3))).toBeNull();
    });
    it('an inlet goes 30 cm under the water, and keeps off the corner', () => {
        const d = garden(pool('l', BASIN)), to = intoWater(d, at('i', 'pool-inlet', 0.19, 0))!;
        expect(to.elevation + 0.03).toBeCloseTo(d.site.groundElevation - 0.1 - 0.3);
        expect(to.x).toBeCloseTo(0.175 + 0.03);
    });
    it('belongs to the nearest pool, or to a tub', () => {
        const d = garden(pool('l', BASIN), pool('l', BASIN.map(p => ({x: p.x + 9, y: p.y})), {id: 'other', kind: 'water'}), at('tub', 'hot-tub', 20, 0));
        const of = (x: number, y: number) => poolOf(d, {levelId: 'l', x, y});
        expect([of(4, 2), of(3, -0.3), of(8.4, 2), of(8.6, 2), of(3, -0.6), of(20, 1.5), of(20, 1.6)]).toEqual(['pool', 'pool', 'pool', 'other', null, 'tub', null]);
        expect(poolOf(d, {levelId: 'another', x: 4, y: 2})).toBeNull();
    });
    it('the assistant puts them there too', () => {
        const d = garden(pool('l', BASIN)), store = storeOf(d), b = new Bench(store.doc, 'l', new Refs(), (x, r) => store.derive(x, r));
        expect(carryOut(b, [{op: 'item', type: 'pool-skimmer', at: [3, -0.2]}]).failed).toBe(0);
        const i = Object.values(b.doc.items)[0]!;
        expect(i.y).toBeCloseTo(0.08);
    });
});

/** A hose from a connection to another one. */
const hose = (d: HomeDoc, id: string, [a, out]: [string, string], [b, into]: [string, string]): void => {
    const [p, q] = ([[a, out], [b, into]] as const).map(([i, port]) => { const [x, z, y] = portsOf(d.items[i]!).find(x => x.id === port)!.at; return {x, y, z}; });
    put(d, {...line('l', [p!, q!], {medium: 'garden', kind: 'hose', diameter: 0.05, from: {item: a, port: out}, to: {item: b, port: into}}), id});
};
function filterCircle(more: Partial<Item> = {}): HomeDoc {
    const d = garden(pool('l', BASIN));
    for (const [id, type, x, y] of [['skimmer', 'pool-skimmer', 2, 0], ['inlet', 'pool-inlet', 6, 0]] as const) { const i = at(id, type, x, y); put(d, {...i, ...intoWater(d, i)}); }
    put(d, at('pump', 'pool-pump', 3, -2, more), at('filter', 'sand-filter', 4, -2));
    hose(d, 'suction', ['skimmer', 'out'], ['pump', 'in']);
    hose(d, 'pressure', ['pump', 'out'], ['filter', 'in']);
    hose(d, 'clean', ['filter', 'out'], ['inlet', 'in']);
    return d;
}
function growCircle(more: Partial<Item> = {}, bed = 'grow-channel'): HomeDoc {
    const d = garden(at('tank', 'nutrient-tank', 0, 0), at('channel', bed, 0, 1)), i = at('pump', 'submersible-pump', 0.1, 0.05, more);
    put(d, {...i, ...intoWater(d, i)});
    hose(d, 'up', ['pump', 'out'], ['channel', 'in']);
    hose(d, 'down', ['channel', 'out'], ['tank', 'in']);
    return d;
}

describe('what hangs together without a line', () => {
    it('skimmer and inlet of one pool are one store', () => {
        const d = filterCircle();
        expect(hangsOn(d, 'skimmer').map(x => x.thing).toSorted()).toEqual(['inlet', 'pump']);
        expect(hangsOn(d, 'skimmer')[0]).toMatchObject({thing: 'inlet', way: {length: 0, medium: 'garden', steps: [{thing: 'skimmer'}, {thing: 'inlet'}]}});
        // the way round over pump and filter
        expect(waysBetween({...d, zones: {}}, 'skimmer', 'inlet')[0]!.steps.map(s => ('thing' in s ? s.thing : s.line))).toEqual(['skimmer', 'suction', 'pump', 'pressure', 'filter', 'clean', 'inlet']);
        expect(hangsOn({...d, zones: {}}, 'skimmer').map(x => x.thing)).toEqual(['pump']);
        // in the water of two pools they are two
        const two = garden(pool('l', BASIN), pool('l', BASIN.map(p => ({x: p.x + 9, y: p.y})), {id: 'other'}), at('a', 'pool-skimmer', 2, 0), at('b', 'pool-inlet', 12, 0));
        expect(hangsOn(two, 'a')).toEqual([]);
    });
    it('is found again when one of them is put elsewhere', () => {
        const store = storeOf(filterCircle()), joined = () => hangsOn(store.doc, 'skimmer').some(x => x.thing === 'inlet');
        expect(joined()).toBe(true);
        expect(installationOf(store.doc)).toBe(installationOf(store.doc));
        store.update('away', d => { d.items['inlet']!.y -= 3; });
        expect(joined()).toBe(false);
    });
    it('a pump belongs to the tank it stands in, and not to one beside it', () => {
        const d = growCircle();
        expect(tankOf(d, d.items['pump']!)?.id).toBe('tank');
        expect(d.items['pump']!.elevation).toBeCloseTo(0.004);
        expect(hangsOn(d, 'pump').map(x => x.thing).toSorted()).toEqual(['channel', 'tank']);
        const beside = put(d, {...d.items['pump']!, x: 0.5});
        expect(hangsOn(beside, 'tank').map(x => x.thing)).toEqual(['channel']);
    });
    it('a pump let down into a tank keeps within its walls, goes along with it, and fits into a barrel and a pallet tank too', () => {
        for (const type of ['nutrient-tank', 'rain-barrel', 'water-tank']) {
            const d = garden(at('tank', type, 5, 5, {rotation: 30, elevation: -0.15})), i = at('pump', 'submersible-pump', 5.2, 5.02), to = {...i, ...intoWater(d, i)};
            expect(tankOf(d, to)?.id, type).toBe('tank');
            expect(to.elevation, type).toBeGreaterThanOrEqual(-0.15);
            expect(ridersOf(put(d, to), d.items['tank']!).map(x => x.id), type).toEqual(['pump']);
        }
        // the table has a level, but it is no store one draws from
        const d = garden(at('table', 'grow-table', 0, 0)), i = at('pump', 'submersible-pump', 0, 0);
        expect(intoWater(d, i)).toBeNull();
    });
});

describe('what stands at the water stays there', () => {
    const shift = (z: Zone, x: number, y: number): void => { for (const p of z.polygon) { p.x += x; p.y += y; } };
    const where = (i: Item) => [i.x, i.y, i.rotation, i.elevation].map(v => Math.round(v * 1000) / 1000);
    /** sits exactly where it would be put into the edge here */
    const seated = (d: HomeDoc, id: string): void => {
        const i = d.items[id]!, to = intoWater(d, i)!;
        expect([to.x, to.y, to.elevation].map((v, k) => Math.abs(v - [i.x, i.y, i.elevation][k]!) < 2e-3), id).toEqual([true, true, true]);
    };
    it('goes along with the pool, its hoses too, and one step takes all of it back', () => {
        const store = storeOf(filterCircle()), before = store.doc, s = before.items['skimmer']!;
        store.update('move', d => shift(d.zones['pool']!, 1.5, 3));
        expect(where(store.doc.items['skimmer']!)).toEqual(where({...s, x: s.x + 1.5, y: s.y + 3}));
        expect(store.doc.lines['suction']!.points[0]!.y).toBeCloseTo(before.lines['suction']!.points[0]!.y + 3);
        expect(store.doc.items['pump']).toBe(before.items['pump']);
        expect(runs(put(structuredClone(store.doc), {...store.doc.items['pump']!, params: {on: true}}))).toEqual(['clean', 'pressure', 'suction']);
        store.undo();
        expect(store.doc.items).toEqual(before.items);
        expect(store.doc.lines).toEqual(before.lines);
    });
    it('keeps its distance from the corner that stays when a corner is pulled, and turns with its edge', () => {
        const store = storeOf(filterCircle()), {skimmer, inlet} = store.doc.items;
        // the far corner away: both keep their places
        store.update('longer', d => { d.zones['pool']!.polygon[1]!.x = 10; d.zones['pool']!.polygon[2]!.x = 10; });
        expect([where(store.doc.items['skimmer']!), where(store.doc.items['inlet']!)]).toEqual([where(skimmer!), where(inlet!)]);
        // the near one: as far from the corner that stays
        store.update('shorter', d => { d.zones['pool']!.polygon[0]!.x = 1; d.zones['pool']!.polygon[3]!.x = 1; });
        expect(where(store.doc.items['skimmer']!)).toEqual(where(skimmer!));
        // so short that there is no room left: as far as the edge goes
        store.update('short', d => { d.zones['pool']!.polygon[1]!.x = 5; d.zones['pool']!.polygon[2]!.x = 5; });
        expect(store.doc.items['inlet']!.x).toBeCloseTo(5 - 0.175 - 0.03);
        seated(store.doc, 'inlet');
        store.update('slanted', d => { d.zones['pool']!.polygon[1]!.y = 2; });
        for (const id of ['skimmer', 'inlet']) seated(store.doc, id);
        expect(store.doc.items['skimmer']!.rotation).toBeCloseTo((Math.atan2(2, 4) * 180) / Math.PI, 1);
    });
    it('finds its edge again when a corner is added, and goes down with the water', () => {
        const store = storeOf(filterCircle()), was = where(store.doc.items['skimmer']!);
        store.update('corner', d => { d.zones['pool']!.polygon.splice(1, 0, {x: 4, y: 0}); });
        expect(where(store.doc.items['skimmer']!)).toEqual(was);
        const {elevation} = store.doc.items['inlet']!;
        store.update('lower', d => { d.zones['pool']!.height = -0.2; });
        expect(store.doc.items['inlet']!.elevation).toBeCloseTo(elevation - 0.1);
        store.update('ground', d => { d.site.groundElevation -= 0.5; });
        expect(store.doc.items['inlet']!.elevation).toBeCloseTo(elevation - 0.6);
        seated(store.doc, 'skimmer');
    });
    it('keeps the depth somebody gave it, and stays where it is when it was never in the edge, was moved itself, or the pool is gone', () => {
        const d = filterCircle();
        d.items['inlet']!.elevation -= 0.3;
        d.items['skimmer']!.y -= 0.1;
        const store = storeOf(d), {skimmer, inlet} = store.doc.items;
        store.update('move', x => shift(x.zones['pool']!, 0, 2));
        expect(where(store.doc.items['inlet']!)).toEqual(where({...inlet!, y: inlet!.y + 2}));
        expect(store.doc.items['skimmer']).toBe(skimmer);
        store.update('both', x => { shift(x.zones['pool']!, 0, 2); x.items['inlet']!.y += 1; });
        expect(store.doc.items['inlet']!.y).toBeCloseTo(inlet!.y + 3);
        const now = store.doc.items['inlet'];
        store.update('gone', x => { delete x.zones['pool']; });
        expect(store.doc.items['inlet']).toBe(now);
    });
    it('a pump goes along with its tank, however that is moved, turned, made smaller or carried to another storey', () => {
        const store = storeOf(growCircle()), local = () => { const {tank, pump} = store.doc.items, a = (-tank!.rotation * Math.PI) / 180, x = pump!.x - tank!.x, y = pump!.y - tank!.y; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), pump!.elevation - tank!.elevation]; }, was = local();
        store.update('move', d => { Object.assign(d.items['tank']!, {x: 3, y: 2, rotation: 90, elevation: 0.4}); });
        local().forEach((v, k) => expect(v).toBeCloseTo(was[k]!, 3));
        expect(store.doc.items['pump']!.rotation).toBe(90);
        expect(tankOf(store.doc, store.doc.items['pump']!)?.id).toBe('tank');
        const {from} = store.doc.lines['up']!, at = portsOf(store.doc.items['pump']!).find(p => p.id === 'out')!.at;
        expect(from).toEqual({item: 'pump', port: 'out'});
        expect(store.doc.lines['up']!.points[0]).toMatchObject({x: expect.closeTo(at[0], 3), y: expect.closeTo(at[2], 3)});
        store.update('small', d => { Object.assign(d.items['tank']!, T('nutrient-tank').sizes![1]!.size); });
        expect(tankOf(store.doc, store.doc.items['pump']!)?.id).toBe('tank');
        store.update('pump', d => { d.items['pump']!.x += 2; });
        const beside = store.doc.items['pump'];
        store.update('away', d => { d.items['tank']!.x += 5; });
        expect(store.doc.items['pump']).toBe(beside);
    });
    it('costs nothing where nothing stands at the water, and little where something does', () => {
        const store = storeOf(filterCircle()), {items} = store.doc;
        store.update('other', d => { d.zones['other'] = pool('l', BASIN.map(p => ({x: p.x + 20, y: p.y})), {id: 'other'}); });
        expect(store.doc.items).toBe(items);
    });
});

describe('a pool that stands on the ground', () => {
    const P = 'pool-above-ground';
    const round = (more: Partial<Item> = {}, skimmer: Partial<Item> = {}): HomeDoc => {
        const d = garden(at('basin', P, 5, 5, {elevation: -0.15, ...more}));
        const b = d.items['basin']!, a = (b.rotation * Math.PI) / 180, near = (x: number, y: number): [number, number] => [b.x + x * Math.cos(a) - y * Math.sin(a), b.y + x * Math.sin(a) + y * Math.cos(a)];
        for (const [id, type, [x, y]] of [['skimmer', 'pool-skimmer', near(0, -b.d / 2)], ['inlet', 'pool-inlet', near(b.w / 2 - 0.1, 0.3)]] as const) { const i = at(id, type, x, y, id === 'skimmer' ? skimmer : {}); put(d, {...i, ...intoWater(d, i)}); }
        return d;
    };
    it('takes skimmer and inlet into its wall, their front to the water, at the height of its water', () => {
        for (const more of [{}, {rotation: 30}, {w: 5.5, h: 1.2}, {w: 5.5, h: 1.2, rotation: 200}]) {
            const d = round(more), b = d.items['basin']!;
            for (const id of ['skimmer', 'inlet']) {
                const i = d.items[id]!, turn = (i.rotation * Math.PI) / 180, out = (id === 'skimmer' ? 0.03 : 0.01) - i.d / 2, a = (-b.rotation * Math.PI) / 180;
                // the place of the wall it goes through lies on the inner oval
                const q = {x: i.x + Math.sin(turn) * out - b.x, y: i.y - Math.cos(turn) * out - b.y}, x = q.x * Math.cos(a) - q.y * Math.sin(a), y = q.x * Math.sin(a) + q.y * Math.cos(a);
                expect(Math.hypot(x / (b.w / 2 - 0.045), y / (b.d / 2 - 0.045)), `${id} ${JSON.stringify(more)}`).toBeCloseTo(1, 2);
                expect(poolOf(d, i)).toBe('basin');
                expect(i.elevation > b.elevation && i.elevation + i.h / 2 < b.elevation + b.h, id).toBe(true);
            }
        }
    });
    it('takes them along when it is moved, turned or gets another size', () => {
        const store = storeOf(round()), b = store.doc.items['basin']!, s = store.doc.items['skimmer']!;
        store.update('move', d => { d.items['basin']!.x += 2; });
        expect(store.doc.items['skimmer']).toMatchObject({x: expect.closeTo(s.x + 2, 3), y: expect.closeTo(s.y, 3)});
        store.update('turn', d => { d.items['basin']!.rotation = 90; });
        const now = store.doc.items['skimmer']!;
        expect([now.x - b.x - 2, now.y - b.y]).toEqual([expect.closeTo(-(s.y - b.y), 2), expect.closeTo(s.x - b.x, 2)]);
        expect(now.rotation).toBeCloseTo((s.rotation + 90) % 360, 1);
        store.update('larger', d => { Object.assign(d.items['basin']!, {w: 5.5, d: 3.66, h: 1.2}); });
        for (const id of ['skimmer', 'inlet']) {
            const i = store.doc.items[id]!, to = intoWater(store.doc, i)!;
            expect(Math.hypot(to.x - i.x, to.y - i.y), id).toBeLessThan(2e-3);
            expect(to.elevation, id).toBeCloseTo(i.elevation, 3);
        }
        store.undo();
        store.undo();
        store.undo();
        expect(store.doc.items['skimmer']).toEqual(s);
    });
    it('is one water with what is in it and with its own connections', () => {
        const d = put(round(), at('pump', 'pool-pump', 8, 3, {params: {on: true}}), at('filter', 'sand-filter', 9, 3));
        hose(d, 'suction', ['skimmer', 'out'], ['pump', 'in']);
        hose(d, 'pressure', ['pump', 'out'], ['filter', 'in']);
        hose(d, 'clean', ['filter', 'out'], ['inlet', 'in']);
        expect(runs(d)).toEqual(['clean', 'pressure', 'suction']);
        expect(hangsOn(d, 'basin').map(x => x.thing).toSorted()).toEqual(['inlet', 'skimmer']);
        // and without them, by its own fittings
        delete d.lines['suction'];
        delete d.lines['clean'];
        hose(d, 'suction', ['basin', 'out'], ['pump', 'in']);
        hose(d, 'clean', ['filter', 'out'], ['basin', 'in']);
        expect(runs(d)).toEqual(['clean', 'pressure', 'suction']);
    });
});

/** the lines that carry something, `-` before one that runs against its direction */
const runs = (d: HomeDoc): string[] => [...flowOf(d).lines].flatMap(([id, all]) => all.map(s => (s.till < s.from ? '-' : '') + id)).toSorted();
describe('a circle runs when its pump does', () => {
    it('round the pool: skimmer, pump, filter, inlet', () => {
        expect(runs(filterCircle({params: {on: true}}))).toEqual(['clean', 'pressure', 'suction']);
        expect(runs(filterCircle())).toEqual([]);
        expect(stillOf(filterCircle(), 'garden')).toEqual({why: 'off', thing: 'pump', gate: 'on'});
    });
    it('from the tank to what grows and back', () => {
        for (const bed of ['grow-channel', 'grow-table']) {
            expect(runs(growCircle({params: {on: true}}, bed)), bed).toEqual(['down', 'up']);
            expect(runs(growCircle({}, bed)), bed).toEqual([]);
            expect(stillOf(growCircle({}, bed), 'garden'), bed).toEqual({why: 'off', thing: 'pump', gate: 'on'});
        }
        expect(neighboursOf(growCircle(), 'pump').map(n => [n.thing, n.how])).toEqual([['tank', 'from'], ['channel', 'to']]);
    });
    it('through two channels side by side: one pump feeds both, and both run back into the tank', () => {
        const d = put(growCircle({params: {on: true}}), at('channel2', 'grow-channel', 0, 1.5)), up = d.lines['up']!, fork = up.points[1]!, {at: [x, z, y]} = portsOf(d.items['channel2']!)[0]!;
        put(d, {...line('l', [fork, {x, y, z}], {medium: 'garden', kind: 'hose', diameter: 0.019, to: {item: 'channel2', port: 'in'}}), id: 'up2'});
        hose(d, 'down2', ['channel2', 'out'], ['tank', 'in']);
        expect(runs(d)).toEqual(['down', 'down2', 'up', 'up2']);
    });
    it('not with the pump beside the tank: there it has nothing to draw on', () => {
        const d = growCircle({params: {on: true}});
        expect(runs(put(d, {...d.items['pump']!, x: 0.6}))).toEqual([]);
    });
    it('does not run to and fro for ever between things joined without a line', () => {
        // nothing but the water they share: skimmer and inlet with a pump on a hose to nowhere, two pumps side by side in one tank
        const ways = (d: HomeDoc): number => { let n = 0; for (const from of Object.keys(d.items)) n += hangsOn(d, from).length; return n; };
        const alone = garden(pool('l', BASIN), at('skimmer', 'pool-skimmer', 2, 0), at('inlet', 'pool-inlet', 6, 0), at('pump', 'pool-pump', 3, -2, {params: {on: true}}));
        hose(alone, 'suction', ['skimmer', 'out'], ['pump', 'in']);
        expect([runs(alone), ways(alone)]).toEqual([[], 4]);
        for (const [first, second] of [[true, true], [true, false], [false, true], [false, false]] as const) {
            const d = growCircle({params: {on: first}}), other = at('pump2', 'submersible-pump', -0.1, 0.05, {params: {on: second}});
            put(d, {...other, ...intoWater(d, other)}, at('channel2', 'grow-channel', 0, 2));
            hose(d, 'up2', ['pump2', 'out'], ['channel2', 'in']);
            // a return of its own, over the rim
            hose(d, 'down2', ['channel2', 'out'], ['tank', 'in']);
            const back = d.lines['down2']!;
            d.lines['down2'] = {...back, points: [back.points[0]!, {...back.points[1]!, x: back.points[1]!.x + 0.1}], to: {item: 'tank'}};
            // each drives its own circle, and none presses water back through the other
            expect(runs(d), `${first} ${second}`).toEqual([...(first ? ['down', 'up'] : []), ...(second ? ['down2', 'up2'] : [])].toSorted());
        }
        // pressed from one pump straight into the other nothing arrives anywhere
        const d = growCircle({params: {on: true}}), other = at('pump2', 'submersible-pump', -0.1, 0.05, {params: {on: true}});
        put(d, {...other, ...intoWater(d, other)});
        delete d.lines['up'];
        delete d.lines['down'];
        hose(d, 'between', ['pump', 'out'], ['pump2', 'out']);
        expect(runs(d)).toEqual([]);
    });
});

describe('what warms and treats the water', () => {
    /** filter → heater → cell → inlet */
    const longer = (on: boolean, pump = true): HomeDoc => {
        const d = filterCircle({params: {on: pump}});
        put(d, at('heater', 'pool-heat-pump', 5.5, -2, {params: {on}}), at('cell', 'salt-chlorinator', 7, -2, {params: {on}}));
        delete d.lines['clean'];
        hose(d, 'warm', ['filter', 'out'], ['heater', 'in']);
        hose(d, 'salt', ['heater', 'out'], ['cell', 'in']);
        hose(d, 'clean', ['cell', 'out'], ['inlet', 'in']);
        return d;
    };
    it('lets the water through, switched on or off', () => {
        for (const on of [true, false]) expect(runs(longer(on)), String(on)).toEqual(['clean', 'pressure', 'salt', 'suction', 'warm']);
        expect(stillOf(longer(false, false), 'garden')).toEqual({why: 'off', thing: 'pump', gate: 'on'});
    });
    it('takes power only while it is on, and is called off and not shut', () => {
        const fed = (on: boolean): HomeDoc => {
            const d = put(longer(on), at('plug', 'service-head', 4, -3));
            hose(d, 'cable', ['plug', 'out'], ['heater', 'feed']);
            Object.assign(d.lines['cable']!, {medium: 'power', kind: 'cable'});
            return d;
        };
        expect(flowOf(fed(true)).lines.has('cable')).toBe(true);
        expect(flowOf(fed(false)).lines.has('cable')).toBe(false);
        expect(stillOf(fed(false), 'power')).toEqual({why: 'off', thing: 'heater', gate: 'on'});
    });
    it('a dosing unit gives into the pipe to the pool while it runs', () => {
        const dosed = (on: boolean): HomeDoc => {
            const d = put(filterCircle({params: {on: true}}), at('dosing', 'dosing-unit', 5, -3, {params: {on}})), pipe = d.lines['clean']!.points, mid = {x: (pipe[0]!.x + pipe[1]!.x) / 2, y: (pipe[0]!.y + pipe[1]!.y) / 2, z: (pipe[0]!.z + pipe[1]!.z) / 2};
            const [x, z, y] = portsOf(d.items['dosing']!)[0]!.at;
            return put(d, {...line('l', [{x, y, z}, mid], {medium: 'garden', kind: 'hose', diameter: 0.006, from: {item: 'dosing', port: 'out1'}}), id: 'acid'});
        };
        expect(runs(dosed(true))).toEqual(['acid', 'clean', 'pressure', 'suction']);
        expect(runs(dosed(false))).not.toContain('acid');
    });
    it('a dosing pump sucks out of a bottle nobody drew, and an air pump blows into the tank', () => {
        const d = put(growCircle(), at('dose', 'dosing-pump', 1, 0, {params: {on: true}}), at('air', 'air-pump', -1, 0, {params: {on: true}}));
        for (const [id, from] of [['drops', 'dose'], ['bubbles', 'air']] as const) {
            const [x, z, y] = portsOf(d.items[from]!).find(p => p.id === 'out')!.at;
            put(d, {...line('l', [{x, y, z}, {x: 0, y: 0, z: 0.3}], {medium: 'garden', kind: 'hose', diameter: 0.006, from: {item: from, port: 'out'}, to: {item: 'tank'}}), id});
        }
        expect(runs(d)).toEqual(['bubbles', 'drops']);
        d.items['air']!.params = {on: false};
        d.items['dose']!.params = {on: false};
        expect(runs(d)).toEqual([]);
    });
});
