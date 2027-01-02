import {describe, expect, it} from 'vitest';
import {itemType, reshaped, resolveParams} from '../src/catalog/index.ts';
import {givenHome, groupsOf, techCategory} from '../src/catalog/groups.ts';
import {openInGround, portsOf, sunkBy} from '../src/catalog/tech.ts';
import {techIrrigation} from '../src/catalog/sets/tech-irrigation.ts';
import type {ItemSize, ItemType, Params} from '../src/catalog/types.ts';
import {groundHoles} from '../src/geom/outside.ts';
import {emptyHome} from '../src/model/doc.ts';
import {carried} from '../src/tools/item.ts';
import {replaced} from '../src/tools/replace.ts';
import {addHouseBlock} from '../src/model/commands/index.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {bounds, checkSet, insideOut, loose, posed} from './catalog-kit.ts';
import {put, storeOf, thing} from './lines-kit.ts';

const T = (id: string): ItemType => itemType(id)!;
/** a type with all its ready-made sizes, and the most and the least of every number and switch */
function variants(t: ItemType): {size: ItemSize; params: Params}[] {
    const out = [{size: t.size, params: resolveParams(t)}, ...(t.sizes ?? []).map(s => ({size: s.size, params: resolveParams(t, s.params)}))];
    for (const p of t.params ?? []) {
        const values = p.type === 'number' ? [p.min, p.max] : p.type === 'boolean' ? [true, false] : p.type === 'select' ? p.options.map(o => o.value) : [];
        for (const v of values) {
            const from = resolveParams(t), now = reshaped(t, t.size, from, {...from, [p.id]: v});
            out.push({size: now.size, params: now.params});
        }
    }
    return out;
}
const triangles = (t: ItemType, size: ItemSize, params: Params): number => t.build(size, params).reduce((n, p) => n + p.mesh.indices.length / 3, 0);

// what comes out of its box while it is open is looked at below
checkSet('garden watering', techIrrigation.map(t => ({...t, params: (t.params ?? []).filter(p => p.type !== 'boolean')})), {maxTriangles: 5500, slack: 0.006, moving: ['valves']});

describe('the things of garden watering', () => {
    it('are at home in their group, in their category, and found by both languages', () => {
        expect(techIrrigation.length).toBe(19);
        for (const t of techIrrigation) {
            expect(givenHome(t)?.id, t.id).toBe('tech-irrigation');
            expect(techCategory(t.id), t.id).toBe('garden');
            expect(t.name.de !== t.name.en && t.keywords!.length > 3, t.id).toBe(true);
            expect(t.tech?.equipment, t.id).toBeTruthy();
        }
        expect(groupsOf(T('rain-barrel')).map(g => g.id)).toEqual(['garden-buildings', 'tech-irrigation']);
        expect(techCategory('rain-barrel')).toBeNull();
    });
    it('stay light, and whole in every state: there may be forty sprinklers', () => {
        for (const t of techIrrigation) for (const {size, params} of variants(t)) {
            expect(triangles(t, size, params), `${t.id} ${JSON.stringify(params)}`).toBeLessThan(t.tech!.equipment === 'sprinkler' || t.id === 'dripper' ? 600 : 5500);
            for (const p of t.build(size, params)) expect(insideOut(p.mesh) === 0 && p.mesh.positions.every(Number.isFinite), `${t.id} ${p.slot} ${JSON.stringify(params)}`).toBe(true);
        }
    });
    it('have nothing that hangs in the air', () => {
        // the digits lie on a display that shines, and what shines is left out
        for (const t of [...techIrrigation, T('rain-barrel')]) expect(loose(t.build(t.size, resolveParams(t)).filter(p => p.slot !== 'ink').map(p => ({...p, mesh: posed(p)}))), t.id).toEqual([]);
    });
    it('have their ports on or in their box, with names in both languages and ids of their own', () => {
        for (const t of [...techIrrigation, T('rain-barrel')]) for (const {size: s, params} of variants(t)) {
            const ports = t.tech!.ports?.(s, params) ?? [];
            expect(new Set(ports.map(p => p.id)).size, t.id).toBe(ports.length);
            for (const p of ports) {
                expect(p.label.de && p.label.en && t.tech!.media.includes(p.medium), `${t.id} ${p.id}`).toBeTruthy();
                [s.w / 2, s.h, s.d / 2].forEach((m, k) => {
                    expect(p.at[k]!, `${t.id} ${p.id}`).toBeLessThanOrEqual(m + 1e-9);
                    expect(p.at[k]!, `${t.id} ${p.id}`).toBeGreaterThanOrEqual((k === 1 ? 0 : -m) - 1e-9);
                });
            }
        }
    });
    it('have every port where the thing really is: some part of it is within a centimetre', () => {
        for (const t of [...techIrrigation, T('rain-barrel')]) {
            const points = t.build(t.size, resolveParams(t)).map(posed).flatMap(m => Array.from({length: m.positions.length / 3}, (_, i) => [...m.positions.subarray(i * 3, i * 3 + 3)]));
            for (const p of t.tech!.ports?.(t.size, resolveParams(t)) ?? []) expect(Math.min(...points.map(q => Math.hypot(q[0]! - p.at[0], q[1]! - p.at[1], q[2]! - p.at[2]))), `${t.id} ${p.id}`).toBeLessThan(0.03);
        }
    });
    it('move only from closed, and say how far they are open by their switch', () => {
        const states = (id: string, params: Params) => T(id).build(T(id).size, resolveParams(T(id), params)).filter(p => p.motion).map(p => p.state);
        for (const [id, gate] of [['outdoor-tap', 'open'], ['solenoid-valve', 'open'], ['sprinkler-popup', 'up'], ['valve-box', 'lid']] as const) {
            expect(states(id, {}).every(s => s === 0), id).toBe(true);
            expect(states(id, {[gate]: true}).some(s => s === 1), id).toBe(true);
        }
        // one lever each
        expect(states('valve-box', {open2: true}).filter(s => s === 1)).toHaveLength(1);
        // the riser comes up, and is flush with the cap before that
        const top = (up: boolean) => bounds(T('sprinkler-popup').build(T('sprinkler-popup').size, resolveParams(T('sprinkler-popup'), {up})).map(posed)).max[1]!;
        expect(top(false)).toBeCloseTo(0.1, 2);
        expect(top(true)).toBeCloseTo(0.19, 2);
    });
    it('let the tap take drinking water and give it to the garden', () => {
        const tap = T('outdoor-tap').tech!;
        expect([tap.role, tap.gate, tap.ports!(T('outdoor-tap').size, {}).map(p => p.medium)]).toEqual(['pass', 'open', ['water', 'garden']]);
        expect(T('garden-pump').tech).toMatchObject({pump: true, gate: 'on', role: 'pass'});
    });
    it('give the valve box an outlet with a switch for every valve, and make it wider for more than three', () => {
        const t = T('valve-box'), from = resolveParams(t);
        for (const n of [1, 3, 4, 6]) {
            const to = {...from, valves: n}, {size} = reshaped(t, t.size, from, to), ports = t.tech!.ports!(size, to);
            expect(ports.map(p => p.id)).toEqual(['in', ...Array.from({length: n}, (_, i) => `out${i + 1}`)]);
            expect(ports.slice(1).map(p => p.gate)).toEqual(Array.from({length: n}, (_, i) => `open${i + 1}`));
            expect(size.w).toBeCloseTo(0.4 + Math.max(0, n - 3) * 0.1);
            expect(t.silent!(to)).toEqual(Array.from({length: 6 - n}, (_, i) => `open${n + i + 1}`));
        }
        expect(reshaped(t, t.size, from, {...from, lid: true}).size).toBe(t.size);
    });
});

describe('what a sprinkler wets', () => {
    const area = (id: string, params: Params): string => T(id).facts!(T(id).size, resolveParams(T(id), params)).find(f => f.id === 'wetted')!.value.en;
    const edge = (id: string, params: Params): string => T(id).symbol!(T(id).size, resolveParams(T(id), params)).filter(p => p.style === 'wet').map(p => p.d).join();
    it('follows reach and sector', () => {
        expect(area('sprinkler-popup', {reach: 4, sector: 360})).toBe('50.3 m²');
        expect(area('sprinkler-popup', {reach: 4, sector: 90})).toBe('12.6 m²');
        expect(area('sprinkler-impact', {reach: 10, sector: 180})).toBe('157.1 m²');
        expect(area('sprinkler-oscillating', {width: 5, length: 8})).toBe('40 m²');
    });
    it('is drawn on the plan: clockwise from the front, or as a rectangle before it', () => {
        // the front is down (+y), a quarter clockwise from there is to the left (−x)
        expect(edge('sprinkler-popup', {reach: 4, sector: 90})).toBe('M0 4A4 4 0 0 1 -4 0L0 0z');
        expect(edge('sprinkler-popup', {reach: 4, sector: 360})).toContain('a4 4');
        expect(edge('sprinkler-popup', {reach: 4, sector: 270})).toContain('A4 4 0 1 1');
        expect(edge('sprinkler-oscillating', {width: 6, length: 9})).toBe('M-3 0h6v9h-6z');
    });
    it('begins at the nozzle, over the ground', () => {
        for (const t of techIrrigation) {
            const s = t.tech?.spray?.(t.size, resolveParams(t));
            if (!s) continue;
            expect(s.at[1], t.id).toBeGreaterThan(sunkBy(t) + 0.05);
            expect(s.rise, t.id).toBeGreaterThan(t.id === 'micro-sprayer' ? 0.1 : 0.5);
        }
    });
});

describe('tanks', () => {
    it('hold what is written on them, and say where their level is', () => {
        const t = T('water-tank'), [large, small] = t.sizes!;
        expect([large!, small!].map(s => t.tech!.tank!(s.size, {}).litres)).toEqual([1000, 600]);
        expect(t.facts!(small!.size, {})[0]!.value.de).toBe('600 l');
        const barrel = T('rain-barrel'), {litres, body, top} = barrel.tech!.tank!(barrel.size, {});
        expect(litres).toBeGreaterThan(250);
        expect(litres).toBeLessThan(330);
        expect(body.at[1] + body.size[1]).toBeLessThanOrEqual(top[1]);
        expect(barrel.tech!.role).toBe('store');
    });
});

describe('what turns while it waters', () => {
    it('is marked as one part each, and the rest stands', () => {
        const turning = (id: string) => itemType(id)!.build(itemType(id)!.size, resolveParams(itemType(id)!, {})).filter(p => p.work).map(p => `${p.slot} ${p.work!.part}`);
        expect([...new Set(turning('sprinkler-impact'))]).toEqual(['head head']);
        expect([...new Set(turning('sprinkler-oscillating'))].sort()).toEqual(['jets tube', 'tube tube']);
        expect(turning('sprinkler-popup')).toEqual([]);
    });
});

describe('what is let into the ground', () => {
    it('says how deep, and only that', () => {
        expect(['valve-box', 'sprinkler-popup', 'sprinkler-impact', 'soil-sensor', 'outdoor-tap', 'water-tank'].map(id => sunkBy(T(id)) > 0)).toEqual([true, true, true, true, false, false]);
        expect(sunkBy(undefined)).toBe(0);
    });
    it('opens the lawn only while its lid is up', () => {
        const doc = emptyHome(), level = doc.levels[0]!.id, {size} = T('valve-box'), box = thing(level, 'valve-box', 5, 6, {...size, rotation: 90, elevation: -0.43});
        expect(groundHoles(put(doc, box))).toEqual([]);
        const open = put(emptyHome(), {...box, levelId: level, params: {lid: true}});
        open.levels[0]!.id = level;
        const [hole] = openInGround(open, level), xs = hole!.map(p => p.x), ys = hole!.map(p => p.y);
        expect(groundHoles(open)).toHaveLength(1);
        expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(0.26);
        expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(0.38);
        expect(openInGround(open, 'another')).toEqual([]);
    });
    it('has its ports there too', () => {
        const box = thing('l', 'valve-box', 5, 6, {...T('valve-box').size, elevation: -0.43});
        expect(portsOf(box, 0).every(p => p.at[1] < -0.3)).toBe(true);
    });
    it('stands so deep wherever it comes to: put down by the assistant, carried, in the place of another thing', () => {
        const doc = emptyHome(), level = doc.levels[0]!.id;
        addHouseBlock(doc, {x: 0, y: 0, w: 8, h: 6}, {full: 1, knee: null, roof: 'none'});
        const store = storeOf(doc), b = new Bench(store.doc, level, new Refs(), (d, r) => store.derive(d, r));
        expect(carryOut(b, [{op: 'item', type: 'sprinkler-popup', at: [4, 9]}]).failed).toBe(0);
        const popup = Object.values(b.doc.items)[0]!;
        expect(popup.elevation).toBeCloseTo(-0.15 - 0.096);
        // into the house and out again
        const inside = {...popup, x: 4, y: 3, elevation: carried(b.doc, popup, {x: 4, y: 3})};
        expect(inside.elevation).toBeCloseTo(-0.096);
        expect(carried(b.doc, inside, popup)).toBeCloseTo(popup.elevation);
        // another one is let in as deep as it is made for, a thing that stands on the lawn stands on it
        expect(replaced(b.doc, [popup.id], 'sprinkler-impact')[0]!.elevation).toBeCloseTo(-0.15 - 0.12);
        const lying = replaced(b.doc, [popup.id], 'sprinkler-oscillating')[0]!;
        expect(lying.elevation).toBeCloseTo(-0.15);
        expect(replaced(put(emptyHome(), lying), [lying.id], 'valve-box')).toHaveLength(1);
    });
});
