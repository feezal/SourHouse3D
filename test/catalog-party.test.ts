import {describe, expect, it} from 'vitest';
import {party} from '../src/catalog/sets/party.ts';
import {allItemTypes, reshaped, resolveParams, slotsOf} from '../src/catalog/index.ts';
import {groupOf, isOutdoor, placesOf} from '../src/catalog/groups.ts';
import {findItems} from '../src/catalog/search.ts';
import type {ItemPart, ItemSize, ItemType, Params} from '../src/catalog/types.ts';
import {bodiesOf, bounds, checkSet} from './catalog-kit.ts';

const of = (id: string): ItemType => party.find(t => t.id === id)!;
/** parameters with which a piece is another size, or reaches out of its own (ropes): those are checked below, each with the size that goes with it */
const SIZING = ['benches', 'back', 'folded', 'sides', 'anchor'];
checkSet('party', party.map(t => ({...t, params: t.params?.filter(p => !SIZING.includes(p.id))})), {maxTriangles: 12000, slack: 0.006});

/** a piece with other parameters, in the size they give it */
const shaped = (t: ItemType, given: Params, size: ItemSize = t.size, from: Params = {}): {size: ItemSize; params: Params; parts: ItemPart[]} => {
    const r = reshaped(t, size, resolveParams(t, from), resolveParams(t, {...from, ...given}));
    return {...r, parts: t.build(r.size, r.params)};
};
const filled = (parts: ItemPart[], size: ItemSize, slack = 0.006): void => {
    const b = bounds(parts.map(p => p.mesh));
    [[-size.w / 2, size.w / 2], [0, size.h], [-size.d / 2, size.d / 2]].forEach(([from, to], i) => {
        expect(Math.abs(b.min[i]! - from!), `${'xyz'[i]} starts at ${b.min[i]}, not ${from}`).toBeLessThan(slack);
        expect(Math.abs(b.max[i]! - to!), `${'xyz'[i]} ends at ${b.max[i]}, not ${to}`).toBeLessThan(slack);
    });
};
const box = (mesh: ItemPart['mesh']): {min: number[]; max: number[]} =>
    bounds([{...mesh, positions: Float32Array.from([...mesh.indices].flatMap(i => [...mesh.positions.subarray(i * 3, i * 3 + 3)]))}]);
const extent = (mesh: ItemPart['mesh']): number[] => {
    const b = box(mesh);
    return b.max.map((x, i) => x - b.min[i]!);
};
const slotMeshes = (parts: ItemPart[], slot: string): ItemPart['mesh'][] => parts.filter(p => p.slot === slot).map(p => p.mesh);
const bodies = (parts: ItemPart[], slot: string): number[][] => slotMeshes(parts, slot).flatMap(bodiesOf).map(extent);
const fact = (t: ItemType, id: string, size: ItemSize = t.size, params: Params = {}): string | undefined => t.facts?.(size, resolveParams(t, params)).find(f => f.id === id)?.value.en;
const styles = (t: ItemType, size: ItemSize, params: Params, style: string): number => t.symbol!(size, resolveParams(t, params)).filter(p => p.style === style).length;
const ids = (text: string): string[] => findItems(allItemTypes(), {text}).map(h => h.type.id);
/** how high the roof's cloth is over a point of the plan: that of its nearest corner */
const clothAt = (parts: ItemPart[], x: number, z: number): number => {
    let best = Infinity, y = 0;
    for (const m of slotMeshes(parts, 'roof')) for (let i = 0; i < m.positions.length; i += 3) {
        const far = Math.hypot(m.positions[i]! - x, m.positions[i + 2]! - z);
        if (far < best - 1e-9 || (Math.abs(far - best) < 1e-9 && m.positions[i + 1]! > y)) [best, y] = [far, m.positions[i + 1]!];
    }
    return y;
};
const OPEN = {back: 'none', left: 'none', right: 'none', front: 'none'};

describe('the folding pavilion', () => {
    const tent = of('pavilion-folding');
    it('comes in the three sizes one can buy, and says how high one walks in under it', () => {
        expect(tent.sizes!.map(s => [s.size.w, s.size.d])).toEqual([[3, 3], [4.5, 3], [6, 3]]);
        expect(fact(tent, 'passage')).toBe('1.98 m');
        expect(fact(tent, 'eave')).toBe('2.45 m');
        expect(fact(tent, 'area')).toBe('9.0 m²');
        expect(fact(tent, 'area', {w: 6, d: 3, h: 3.2})).toBe('18.0 m²');
        // a higher one has longer legs, not a steeper roof
        expect(fact(tent, 'passage', {w: 3, d: 3, h: 3.4})).toBe('2.18 m');
    });
    it('has a roof of cloth that hangs: between its hips, and the hips themselves', () => {
        const parts = tent.build(tent.size, resolveParams(tent, {})), flat = (x: number, z: number): number => 2.45 + 0.75 * (1 - Math.max(Math.abs(x), Math.abs(z)) / 1.5);
        // the peak and the eave are where a pyramid has them
        expect(clothAt(parts, 0, 0)).toBeCloseTo(3.2, 3);
        expect(clothAt(parts, 0, 1.5)).toBeCloseTo(2.45, 3);
        // half-way up a hip the cloth is lower than a straight line, and in the middle of a side lower still
        const hip = flat(0.75, 0.75) - clothAt(parts, 0.75, 0.75), field = flat(0, 0.75) - clothAt(parts, 0, 0.75);
        expect(hip).toBeGreaterThan(0.04);
        expect(hip).toBeLessThan(0.1);
        expect(field).toBeGreaterThan(hip + 0.05);
        expect(field).toBeLessThan(0.25);
        // the strip at the eave hangs down over the lattice, but not into the way
        const low = Math.min(...slotMeshes(parts, 'roof').map(m => box(m).min[1]!));
        expect(low).toBeCloseTo(2.45 - 0.26, 2);
        expect(low).toBeGreaterThan(1.98);
    });
    it('stands on a leg every three metres at most, with the lattice between them', () => {
        for (const [w, legs] of [[3, 4], [4.5, 6], [6, 6], [8, 8]] as const) {
            const size = {w, d: 3, h: 3.2};
            expect(styles(tent, size, {}, 'body'), `${w} m`).toBe(legs);
            filled(tent.build(size, resolveParams(tent, {})), size);
        }
        // a roof longer than deep has a ridge, drawn dashed with its hips
        expect(styles(tent, tent.size, {}, 'dash')).toBe(5);
        expect(styles(tent, {w: 6, d: 3, h: 3.2}, {}, 'dash')).toBe(6);
    });
    it('gets a wall of cloth on each side as asked for: closed, with a window, or with a way in', () => {
        const none = tent.build(tent.size, resolveParams(tent, {}));
        expect(none.map(p => p.slot)).not.toContain('walls');
        expect(none.map(p => p.slot)).not.toContain('window');
        const {parts} = shaped(tent, {back: 'closed', left: 'window', right: 'door'});
        filled(parts, tent.size);
        const glass = parts.filter(p => p.slot === 'window');
        expect(glass.length).toBe(1);
        expect(glass[0]!.glass).toBe(true);
        // the window is in the wall on the left and nowhere else
        expect(box(glass[0]!.mesh).max[0]).toBeLessThan(-1.45);
        expect(box(slotMeshes(parts, 'walls')[0]!).max[1]).toBeLessThan(2.45);
        // a wall at the back is at the back, and nothing of it in front
        const back = box(slotMeshes(shaped(tent, {back: 'closed'}).parts, 'walls')[0]!);
        expect(back.min[2]).toBeCloseTo(-1.5, 1);
        expect(back.max[2]).toBeLessThan(-1.45);
        // on the plan: a bar where it is closed, a line for the window, a gap for the way in
        expect(styles(tent, tent.size, {back: 'closed'}, 'body')).toBe(4 + 1);
        expect(styles(tent, tent.size, {left: 'window'}, 'body')).toBe(4 + 2);
        expect(styles(tent, tent.size, {left: 'window'}, 'line')).toBe(1);
        expect(styles(tent, tent.size, {right: 'door'}, 'body')).toBe(4 + 2);
        expect(styles(tent, tent.size, {right: 'door'}, 'line')).toBe(0);
    });
    it('is held down by weights inside its measure, or by ropes and pegs that reach out of it', () => {
        const heavy = shaped(tent, {anchor: 'weights'});
        filled(heavy.parts, tent.size);
        expect(bodies(heavy.parts, 'weights').length).toBe(8);
        const roped = shaped(tent, {anchor: 'ropes'});
        // the measure stays that of the roof: one plans with it
        expect(roped.size).toEqual(tent.size);
        expect(bodies(roped.parts, 'ropes').length).toBe(4);
        expect(bodies(roped.parts, 'pegs').length).toBe(4);
        const b = bounds(roped.parts.map(p => p.mesh));
        expect(b.max[0]! - 1.5).toBeGreaterThan(0.6);
        expect(b.max[0]! - 1.5).toBeLessThan(1);
        expect(b.min[1]).toBeGreaterThan(-0.001);
        // and the plan shows where the pegs are
        expect(styles(tent, tent.size, {anchor: 'ropes'}, 'line')).toBe(8);
    });
});

describe('cloth', () => {
    it('looks up and out with every face, so that the sun lies on its upper side', () => {
        for (const t of party) for (const size of [t.size, ...(t.sizes ?? []).map(x => x.size)]) {
            for (const p of t.build(size, resolveParams(t, {curtains: 'curtains', cover: true})).filter(x => x.doubleSided)) {
                const m = p.mesh;
                for (let i = 0; i < m.positions.length; i += 3) {
                    const [x, y, z] = [m.positions[i]!, m.positions[i + 1]!, m.positions[i + 2]!], [nx, ny, nz] = [m.normals[i]!, m.normals[i + 1]!, m.normals[i + 2]!];
                    // a roof looks up; what hangs (a valance, a cover, a curtain) looks away from its own middle, which for a curtain is not the pavilion's
                    if (p.slot === 'roof' && Math.abs(ny) > 0.3) expect(ny, `${t.id} ${p.slot} at ${x} ${y} ${z}`).toBeGreaterThan(0);
                    else if (p.slot !== 'curtain' && Math.hypot(nx, nz) > 0.9 && Math.hypot(x, z) > 0.2) expect(nx * x + nz * z, `${t.id} ${p.slot} at ${x} ${y} ${z}`).toBeGreaterThan(-0.05);
                }
            }
        }
    });
});

describe('the party tent', () => {
    const tent = of('party-tent');
    it('is a long gable roof on poles, two metres high at its sides', () => {
        for (const s of tent.sizes!) {
            expect(fact(tent, 'passage', s.size), String(s.label)).toMatch(/^(1\.9\d|2\.0\d) m$/);
            filled(tent.build(s.size, resolveParams(tent, {})), s.size);
        }
        expect(fact(tent, 'area')).toBe('32.0 m²');
        const parts = tent.build(tent.size, resolveParams(tent, OPEN));
        expect(clothAt(parts, 0, 0)).toBeCloseTo(2.85, 2);
        expect(clothAt(parts, 0, 3.9)).toBeCloseTo(2.85, 2);
        // the tarpaulin is held at the rafters and hangs a little between them
        expect(clothAt(parts, 1, 2)).toBeCloseTo(2.425, 2);
        expect(2.425 - clothAt(parts, 1, 1)).toBeGreaterThan(0.03);
    });
    it('starts closed at the back, with arched windows at its sides and the way in at its gable', () => {
        const parts = tent.build(tent.size, resolveParams(tent, {}));
        filled(parts, tent.size);
        // four windows a side
        expect(bodiesOf(parts.find(p => p.slot === 'window')!.mesh).length).toBe(8);
        // a gable wall goes up to the ridge
        const open = tent.build(tent.size, resolveParams(tent, {...OPEN, front: 'door'}));
        expect(box(slotMeshes(open, 'walls')[0]!).max[1]).toBeGreaterThan(2.8);
        expect(styles(tent, tent.size, {}, 'line')).toBe(8);
    });
    it('has a pair of legs every two metres', () => {
        expect(styles(tent, tent.size, OPEN, 'body')).toBe(10);
        expect(styles(tent, {w: 6, d: 12, h: 3.25}, OPEN, 'body')).toBe(14);
        expect(bodies(shaped(tent, {anchor: 'ropes'}).parts, 'pegs').length).toBe(10);
    });
});

describe('the garden pavilion', () => {
    const gazebo = of('pavilion-garden');
    it('has a hipped roof with a vented top over four posts', () => {
        const parts = gazebo.build(gazebo.size, resolveParams(gazebo, {}));
        expect(fact(gazebo, 'passage')).toBe('1.96 m');
        expect(clothAt(parts, 0, 0)).toBeCloseTo(2.8, 2);
        expect(styles(gazebo, gazebo.size, {}, 'body')).toBe(4);
        // without the vent the roof is one, as high as before
        const plain = shaped(gazebo, {vent: false});
        filled(plain.parts, gazebo.size);
        expect(clothAt(plain.parts, 0, 0)).toBeCloseTo(2.8, 2);
        expect(styles(gazebo, gazebo.size, {vent: false}, 'dash')).toBe(5);
        expect(styles(gazebo, gazebo.size, {}, 'dash')).toBe(6);
    });
    it('stands on slim metal or on sturdy wood, and wears what that is made of', () => {
        const thick = (p: Params): number => Math.max(...bodies(gazebo.build(gazebo.size, resolveParams(gazebo, p)), 'frame').filter(e => e[1]! > 1.8).map(e => e[0]!));
        expect(thick({})).toBeCloseTo(0.07, 3);
        expect(thick({posts: 'wood'})).toBeCloseTo(0.12, 3);
        // a stay from every post to each of its two beams, whatever it is made of
        const stays = (p: Params): number => slotMeshes(gazebo.build(gazebo.size, resolveParams(gazebo, p)), 'frame').flatMap(bodiesOf).map(box).filter(b => b.min[1]! > 1.2 && b.max[1]! < 2 && b.max[1]! - b.min[1]! > 0.35).length;
        expect(stays({})).toBe(8);
        expect(stays({posts: 'wood'})).toBe(8);
        expect(slotsOf(gazebo, resolveParams(gazebo, {})).find(s => s.id === 'frame')!.finish.material).toBe('metal-painted');
        expect(slotsOf(gazebo, resolveParams(gazebo, {posts: 'wood'})).find(s => s.id === 'frame')!.finish.material).toBe('wood');
        filled(gazebo.build(gazebo.size, resolveParams(gazebo, {posts: 'wood'})), gazebo.size);
    });
    it('gets curtains or a mosquito net, drawn back to the posts', () => {
        expect(gazebo.build(gazebo.size, resolveParams(gazebo, {})).map(p => p.slot)).not.toContain('curtain');
        const {parts} = shaped(gazebo, {curtains: 'curtains'});
        filled(parts, gazebo.size);
        const curtain = box(slotMeshes(parts, 'curtain')[0]!);
        // from the floor up to the beam, and no further out than the posts
        expect(curtain.min[1]).toBeLessThan(0.05);
        expect(curtain.max[1]).toBeCloseTo(1.96, 2);
        expect(curtain.max[0]).toBeLessThan(1.5);
        expect(slotsOf(gazebo, resolveParams(gazebo, {curtains: 'net'})).find(s => s.id === 'curtain')!.finish.material).toBe('fabric-sheer');
    });
});

describe('the wooden pavilion', () => {
    const arbour = of('pavilion-wood');
    it('has six corners or eight, and is as deep as that makes it', () => {
        expect(arbour.size.d).toBeCloseTo(3.5 * Math.sin(Math.PI / 3), 3);
        expect(styles(arbour, arbour.size, {}, 'body')).toBe(6);
        const eight = shaped(arbour, {sides: 'eight'});
        expect(eight.size).toEqual({w: 3.5, d: 3.5, h: 3.35});
        filled(eight.parts, eight.size);
        expect(styles(arbour, eight.size, {sides: 'eight'}, 'body')).toBe(8);
        expect(shaped(arbour, {sides: 'six'}, eight.size, {sides: 'eight'}).size).toEqual(arbour.size);
    });
    it('has a parapet on every side but the one in front, and a floor one steps up to', () => {
        expect(styles(arbour, arbour.size, {}, 'line')).toBe(5);
        expect(styles(arbour, arbour.size, {rail: false}, 'line')).toBe(0);
        expect(arbour.build(arbour.size, resolveParams(arbour, {})).map(p => p.slot)).toContain('deck');
        expect(arbour.build(arbour.size, resolveParams(arbour, {floor: false})).map(p => p.slot)).not.toContain('deck');
        // without the floor one has as much more room under the beam
        const [on, off] = [fact(arbour, 'passage')!, fact(arbour, 'passage', arbour.size, {floor: false})!].map(parseFloat);
        expect(on).toBeGreaterThan(1.9);
        expect(off! - on!).toBeCloseTo(0.12, 2);
    });
});

describe('the beer table set', () => {
    const set = of('beer-set'), bench = of('beer-bench');
    /** the boards of a piece: long ones that are thin */
    const boards = (parts: ItemPart[]): number[][] => bodies(parts, 'wood').filter(e => e[0]! > 1 && e[1]! < 0.03 && e[2]! > 0.2);
    it('is a table of 2.20 × 0.50 m, 77 cm high, between two benches of 25 cm, 48 cm high', () => {
        const parts = set.build(set.size, resolveParams(set, {}));
        expect(set.size).toEqual({w: 2.2, d: 1.26, h: 0.77});
        filled(parts, set.size);
        const top = boards(parts);
        // two boards the table, one each bench
        expect(top.length).toBe(4);
        for (const e of top) expect(e[0]!).toBeCloseTo(2.2, 3);
        expect(top.map(e => Number(e[2]!.toFixed(3))).toSorted()).toEqual([0.249, 0.249, 0.25, 0.25]);
        const wood = slotMeshes(parts, 'wood').flatMap(bodiesOf).map(box).filter(b => b.max[0]! - b.min[0]! > 1);
        expect(Math.max(...wood.map(b => b.max[1]!))).toBeCloseTo(0.77, 3);
        expect(wood.filter(b => Math.abs(b.max[1]! - 0.48) < 1e-3).length).toBe(2);
        expect(fact(set, 'table')).toBe('2.20 × 0.50 m');
        expect(fact(set, 'seat')).toBe('0.48 m');
        expect(fact(set, 'places')).toBe('8');
        // between a bench and the table is room for knees: 13 cm
        const edges = wood.filter(b => b.max[1]! < 0.5 && b.min[2]! > 0).map(b => b.min[2]!);
        expect(Math.min(...edges) - 0.25).toBeCloseTo(0.13, 3);
    });
    it('comes with a table of 70 cm, which is three boards', () => {
        const wide = set.sizes![1]!;
        expect(wide.size.d).toBeCloseTo(1.46, 4);
        const parts = set.build(wide.size, resolveParams(set, wide.params));
        filled(parts, wide.size);
        expect(boards(parts).length).toBe(5);
        expect(fact(set, 'table', wide.size, wide.params)).toBe('2.20 × 0.70 m');
    });
    it('gives up a bench or both, and the table keeps its width', () => {
        const one = shaped(set, {benches: 'one'});
        expect(one.size).toEqual({w: 2.2, d: 0.88, h: 0.77});
        filled(one.parts, one.size);
        expect(fact(set, 'places', one.size, one.params)).toBe('4');
        const none = shaped(set, {benches: 'none'}, one.size, {benches: 'one'});
        expect(none.size).toEqual({w: 2.2, d: 0.5, h: 0.77});
        filled(none.parts, none.size);
        expect(fact(set, 'seat', none.size, none.params)).toBeUndefined();
        expect(shaped(set, {benches: 'two'}, none.size, {benches: 'none'}).size).toEqual(set.size);
        // a table somebody made 60 cm wide stays so
        const own = shaped(set, {benches: 'none'}, {w: 2, d: 1.36, h: 0.77});
        expect(own.size).toEqual({w: 2, d: 0.6, h: 0.77});
    });
    it('has benches with backrests, which take a hand more room each', () => {
        const backed = shaped(set, {back: true});
        expect(backed.size).toEqual({w: 2.2, d: 1.46, h: 0.77});
        filled(backed.parts, backed.size);
        expect(fact(set, 'table', backed.size, backed.params)).toBe('2.20 × 0.50 m');
        expect(shaped(set, {back: false}, backed.size, {back: true}).size).toEqual(set.size);
        expect(set.silent!(resolveParams(set, {benches: 'none'}))).toEqual(['back']);
    });
    it('folds up into a stack as wide as its table', () => {
        const stack = shaped(set, {folded: true});
        expect(stack.size).toEqual({w: 2.2, d: 0.5, h: 0.15});
        filled(stack.parts, stack.size);
        // the table's two boards, and the benches on it edge to edge
        expect(boards(stack.parts).length).toBe(3);
        expect(shaped(set, {folded: false}, stack.size, {folded: true}).size).toEqual(set.size);
        const table = shaped(set, {folded: true}, {w: 2.2, d: 0.7, h: 0.77}, {benches: 'none'});
        expect(table.size).toEqual({w: 2.2, d: 0.7, h: 0.075});
        filled(table.parts, table.size);
    });
    it('is to be had as a bench alone, for rows of them', () => {
        expect(bench.size).toEqual({w: 2.2, d: 0.25, h: 0.48});
        filled(bench.build(bench.size, resolveParams(bench, {})), bench.size);
        const backed = shaped(bench, {back: true});
        expect(backed.size).toEqual({w: 2.2, d: 0.35, h: 0.78});
        filled(backed.parts, backed.size);
        expect(fact(bench, 'seat', backed.size, backed.params)).toBe('0.48 m');
        expect(shaped(bench, {back: false}, backed.size, {back: true}).size).toEqual(bench.size);
    });
    it('is longer or shorter without its legs and boards getting thicker', () => {
        for (const w of [1.1, 2.5]) {
            const size = {...set.size, w}, parts = set.build(size, resolveParams(set, {}));
            filled(parts, size);
            for (const e of boards(parts)) expect(e[1]!).toBeCloseTo(0.028, 3);
        }
    });
});

describe('the bar table of a party', () => {
    const table = of('party-table');
    it('is 1.10 m high and 80 cm across, with or without a stretch cover', () => {
        expect(table.size).toEqual({w: 0.8, d: 0.8, h: 1.1});
        expect(table.build(table.size, resolveParams(table, {})).map(p => p.slot)).not.toContain('cover');
        const covered = shaped(table, {cover: true});
        filled(covered.parts, table.size);
        // the cover is drawn in between the top and the feet
        const waist: number[] = [];
        for (const m of slotMeshes(covered.parts, 'cover')) for (let i = 0; i < m.positions.length; i += 3) if (Math.abs(m.positions[i + 1]! - 0.55) < 0.06) waist.push(Math.hypot(m.positions[i]!, m.positions[i + 2]!));
        expect(waist.length).toBeGreaterThan(20);
        expect(Math.max(...waist)).toBeLessThan(0.37);
        expect(Math.min(...waist)).toBeGreaterThan(0.2);
    });
});

describe('where they are found', () => {
    it('in the garden: the pavilions with the buildings, the tables with the furniture', () => {
        for (const id of ['pavilion-folding', 'pavilion-garden', 'pavilion-wood', 'party-tent']) expect(groupOf(of(id)).id, id).toBe('garden-buildings');
        for (const id of ['beer-set', 'beer-bench', 'party-table']) expect(groupOf(of(id)).id, id).toBe('garden-furniture');
        for (const t of party) expect(isOutdoor(t), t.id).toBe(true);
        expect(placesOf(of('pavilion-garden'))).toEqual(['garden', 'terrace']);
        expect(placesOf(of('beer-set'))).toContain('terrace');
        // one walks under them: in front of a door they are in nobody's way
        for (const id of ['pavilion-folding', 'pavilion-garden', 'pavilion-wood', 'party-tent']) expect(of(id).shelter, id).toBe(true);
    });
    it('by the words people use for them', () => {
        expect(ids('Pavillon')).toEqual(expect.arrayContaining(['pavilion-folding', 'pavilion-garden', 'pavilion-wood']));
        expect(ids('Faltpavillon')[0]).toBe('pavilion-folding');
        expect(ids('Partyzelt')[0]).toBe('party-tent');
        expect(ids('Festzelt')).toContain('party-tent');
        expect(ids('Gartenlaube')).toEqual(expect.arrayContaining(['pavilion-wood', 'pavilion-garden']));
        expect(ids('Biertisch')).toContain('beer-set');
        expect(ids('Bierbank')).toEqual(expect.arrayContaining(['beer-bench', 'beer-set']));
        expect(ids('Bierzeltgarnitur')[0]).toBe('beer-set');
        expect(ids('Biergarnitur')).toContain('beer-set');
        expect(ids('Festzeltgarnitur')).toContain('beer-set');
        expect(ids('Stehtisch')).toEqual(expect.arrayContaining(['party-table', 'table-bar']));
        expect(ids('Husse')[0]).toBe('party-table');
        expect(ids('gazebo')).toEqual(expect.arrayContaining(['pavilion-folding', 'pavilion-garden', 'pavilion-wood']));
        expect(ids('beer bench')).toContain('beer-bench');
        expect(ids('Gartenparty').length).toBeGreaterThanOrEqual(7);
    });
});
