import {expect, test} from 'vitest';
import {describe as tell} from '../src/assistant/describe.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {hatchPlace, isFoldedOut} from '../src/geom/folding-stair.ts';
import {Store} from '../src/model/store.ts';
import {loft} from './attic-kit.ts';

function bench(level: number) {
    const store = new Store(loft()), refs = new Refs(), b = new Bench(store.doc, store.doc.levels[level]!.id, refs, (d, r) => store.derive(d, r));
    return {b, refs, go: (...ops: Record<string, unknown>[]) => carryOut(b, ops), read: () => tell(b.doc, {refs} as never)};
}

test('the assistant hangs a folding stair into a ceiling, changes it and folds it up', () => {
    const {b, go} = bench(1), r = go({op: 'attic_stair', at: [7, 4.5], ladder_towards: 'left', length: 1.3, guard: true, as: 'luke'});
    expect(r).toMatchObject({done: 1, failed: 0});
    const s = Object.values(b.doc.stairs)[0]!, p = hatchPlace(s);
    expect(p).toMatchObject({length: 1.3, width: 0.7, rotation: 90});
    expect(p.c.x).toBeCloseTo(7, 4);
    expect(s.x).toBeLessThan(6.4);
    expect(isFoldedOut(s)).toBe(true);
    const again = go({op: 'set_attic_stair', stair: 'luke', open: false, angle: 70, guard: false, handrail: 'right', lid: {material: 'wood'}}, {op: 'paint', target: 'luke', surface: 'frame', finish: {material: 'wood'}});
    expect(again.lines.filter(l => l.includes('NOT DONE'))).toEqual([]);
    const now = Object.values(b.doc.stairs)[0]!;
    expect(hatchPlace(now).c.x).toBeCloseTo(7, 4);
    expect(now).toMatchObject({railing: 'right', hatch: {length: 1.3, lid: {material: 'wood'}, frame: {material: 'wood'}}});
    expect([now.hatch!.open, now.hatch!.guard]).toEqual([undefined, undefined]);
    expect(again.lines[0]).toContain('closed');
    expect(again.lines[0]).toContain('ladder towards left');
});

test('and windows into the roof over the attic, their sill above its floor', () => {
    const {b, go} = bench(2), r = go({op: 'roof_window', at: [5, 3], kind: 'hatch', sill: 0.7, hinge: 'left', as: 'dl'}, {op: 'roof_window', at: [7, 3], level: 'Obergeschoss', sill: 0.5, height: 1});
    expect(r.lines.filter(l => l.includes('NOT DONE'))).toEqual([]);
    const [hatch, low] = Object.values(b.doc.roofWindows);
    expect(hatch).toMatchObject({type: 'hatch', hinge: 'left', sill: 3.32, width: 0.45, height: 0.73, reveal: 'square'});
    expect(low!.sill).toBeCloseTo(0.5, 4);
    const s = go({op: 'set_roof_window', window: 'dl', sill: 0.9, open: 1, kind: 'window'});
    expect(s.lines[0]).toContain('sill 0.9 above the floor of');
    expect(Object.values(b.doc.roofWindows)[0]).toMatchObject({sill: 3.52, open: 1});
    expect(Object.values(b.doc.roofWindows)[0]!.type).toBeUndefined();
});
