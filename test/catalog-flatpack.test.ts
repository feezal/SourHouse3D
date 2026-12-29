// What comes flat-packed: the pieces in the common sizes of shops, in the sets they belong to.
import {expect, it} from 'vitest';
import {allItemTypes, itemType, reshaped, resolveParams} from '../src/catalog/index.ts';
import {resizeItem} from '../src/model/commands/index.ts';
import type {Item} from '../src/model/types.ts';
import {lounge} from '../src/catalog/sets/lounge.ts';
import {flatpack} from '../src/catalog/sets/flatpack.ts';
import {household} from '../src/catalog/sets/household.ts';
import {checkSet} from './catalog-kit.ts';

checkSet('seats and beds that change', lounge.filter(x => x.id !== 'bed-day'), {maxTriangles: 9500, slack: 0.035});
// its pillow lies higher than the sides of the lowest one
checkSet('day-bed', lounge.filter(x => x.id === 'bed-day'), {slack: 0.09});
checkSet('small household furniture', flatpack.filter(x => x.id !== 'bench-toys'), {slack: 0.035});
// its box can be pulled out
checkSet('bench with toys', flatpack.filter(x => x.id === 'bench-toys'), {slack: 0.25});
checkSet('small pieces', household, {slack: 0.015});

it('what is pulled out to a bed keeps its back where it is, however it is turned, and is as before when pushed back', () => {
    for (const id of ['sofa-bed', 'bed-day']) for (const rotation of [0, 90, 200]) {
        const type = itemType(id)!, x = {id: 'i', levelId: 'l', type: id, x: 3, y: 2, elevation: 0, rotation, ...type.size} as Item, a = rotation * Math.PI / 180;
        const back = () => [x.x + Math.sin(a) * x.d / 2, x.y - Math.cos(a) * x.d / 2], before = {...x}, wall = back();
        const shut = resolveParams(type), open = {...shut, open: true};
        resizeItem(x, reshaped(type, {w: x.w, d: x.d, h: x.h}, shut, open).size);
        expect(x.d, id).toBeGreaterThan(before.d + 0.7);
        back().forEach((v, i) => expect(v).toBeCloseTo(wall[i]!, 3));
        resizeItem(x, reshaped(type, {w: x.w, d: x.d, h: x.h}, open, shut).size);
        expect(x.d).toBeCloseTo(before.d, 4);
        expect([x.x, x.y].map((v, i) => Math.abs(v - [3, 2][i]!) < 2e-3)).toEqual([true, true]);
    }
});

it('ready-made sizes of one piece can be told apart, and lie within what it can be', () => {
    for (const x of allItemTypes().filter(q => q.flatpack)) {
        const labels = (x.sizes ?? []).map(s => JSON.stringify(s.label));
        expect(new Set(labels).size, x.id).toBe(labels.length);
        for (const s of x.sizes ?? []) for (const k of ['w', 'd', 'h'] as const) {
            expect(s.size[k], `${x.id} ${k}`).toBeGreaterThanOrEqual((x.min?.[k] ?? 0) - 1e-9);
            expect(s.size[k], `${x.id} ${k}`).toBeLessThanOrEqual((x.max?.[k] ?? Infinity) + 1e-9);
        }
    }
});

it('a leaf put up makes the folding table wider, and put down again it is what it was', () => {
    const type = itemType('table-gateleg')!, w = (from: string, to: string, at: number): number => reshaped(type, {...type.size, w: at}, {...resolveParams(type), leaves: from}, {...resolveParams(type), leaves: to}).size.w;
    expect(w('none', 'one', 0.26)).toBeCloseTo(0.89, 6);
    expect(w('one', 'both', 0.89)).toBeCloseTo(1.52, 6);
    expect(w('both', 'none', 1.52)).toBeCloseTo(0.26, 6);
});

it('a bed keeps its mattress whether it stands on legs, has boxes or is closed below', () => {
    const type = itemType('bed-double')!, of = (under: string) => type.build(type.size, resolveParams(type, {under})).find(p => p.slot === 'mattress')!.mesh.positions;
    for (const under of ['boxes', 'chest']) expect([...of(under)]).toEqual([...of('none')]);
});
