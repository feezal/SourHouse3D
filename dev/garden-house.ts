// A garden full of plants around a small house: 60 trees, 240 shrubs, 1,500 perennials, half of them in beds, and 200 m of hedge. For counting and measuring.
import type {HomeDoc, Item} from '../src/model/types.ts';
import {SPECIES, type Species} from '../src/catalog/plants/species.ts';
import {MIXES} from '../src/catalog/plants/low.ts';
import {HouseMaker} from './houses.ts';

const W = 64, D = 52;
/** always the same numbers between 0 and 1 */
function numbers(seed: number): () => number {
    let a = seed;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
export type Planted = 'tree' | 'shrub' | 'perennial';
/** `of`: what each plant stands for. Without plants it is the house alone. */
export function gardenHouse(plants = true): {doc: HomeDoc; of: Map<string, Planted>} {
    const m = new HouseMaker(), g = m.ground, of = new Map<string, Planted>(), next = numbers(7), y = m.doc.site.groundElevation;
    m.loop(g, [[-5, -4], [5, -4], [5, 4], [-5, 4]]);
    m.doc.zones['lawn'] = {id: 'lawn', levelId: g, kind: 'lawn', height: 0, finish: {material: 'grass'}, polygon: [{x: -W / 2, y: -D / 2}, {x: W / 2, y: -D / 2}, {x: W / 2, y: D / 2}, {x: -W / 2, y: D / 2}]};
    if (!plants) return {doc: m.doc, of};
    const put = (kind: Planted, s: Species, x: number, z: number, h: number, w: number): void => {
        const id = `${kind}${of.size}`;
        of.set(id, kind);
        m.doc.items[id] = {id, levelId: g, type: s.type, params: {species: s.id}, x, y: z, elevation: y, rotation: 0, w, d: w, h} satisfies Item;
    };
    const free = (): [number, number] => {
        for (;;) {
            const x = (next() - 0.5) * (W - 3), z = (next() - 0.5) * (D - 3);
            if (Math.abs(x) > 6.5 || Math.abs(z) > 5.5) return [x, z];
        }
    };
    const big = SPECIES.filter(s => s.type === 'garden-tree' || s.type === 'garden-conifer'), low = SPECIES.filter(s => s.type === 'garden-shrub');
    for (let i = 0; i < 60; i++) { const s = big[i % big.length]!, k = 0.35 + next() * 0.4; put('tree', s, ...free(), Math.min(11, s.grown[0] * k), Math.min(7, s.grown[1] * k)); }
    for (let i = 0; i < 240; i++) { const s = low[i % low.length]!, k = 0.5 + next() * 0.5; put('shrub', s, ...free(), Math.min(2.5, s.grown[0] * k), Math.min(2.5, s.grown[1] * k)); }
    const herbs = SPECIES.filter(s => s.type === 'garden-perennial');
    for (let i = 0; i < 750; i++) { const s = herbs[i % herbs.length]!, k = 0.7 + next() * 0.4; put('perennial', s, ...free(), s.grown[0] * k, s.grown[1] * k); }
    // the other half in beds, each with a mix
    MIXES.slice(0, 6).forEach((mix, i) => {
        const x = -24 + i * 8.5, z = i % 2 ? 9 : -12;
        m.doc.zones[`bed${i}`] = {id: `bed${i}`, levelId: g, kind: 'soil', height: 0.02, finish: {material: 'soil'}, planting: structuredClone([...mix.planting]), polygon: [{x, y: z}, {x: x + 6, y: z}, {x: x + 6, y: z + 3}, {x, y: z + 3}]};
    });
    const edge = (x: number, z: number): {x: number; y: number} => ({x, y: z}), X = W / 2, Z = D / 2;
    (['hornbeam', 'yew', 'arborvitae', 'mixed'] as const).forEach((species, i) => {
        const points = [[edge(-X, -Z), edge(X, -Z)], [edge(X, -Z), edge(X, Z - 10)], [edge(X, Z), edge(-X, Z)], [edge(-X, Z), edge(-X, Z - 30)]][i]!;
        m.doc.barriers[`hedge${i}`] = {id: `hedge${i}`, levelId: g, kind: 'hedge', species, points, height: 1.8, elevation: y};
    });
    return {doc: m.doc, of};
}
