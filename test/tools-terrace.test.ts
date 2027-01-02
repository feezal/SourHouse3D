import {expect, it} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {boundsOf} from '../src/geom/vec.ts';
import {setDormerDoor, terraceOfCut, terracesOn} from '../src/model/commands/index.ts';
import {registerTools} from '../src/tools/index.ts';
import type {PlanPointer} from '../src/tools/types.ts';
import {terraceHouse} from './terrace-kit.ts';

function start(kind: 'flat' | 'shed') {
    const h = terraceHouse(kind), e = new Editor(h.store);
    registerTools(e);
    e.store.update('door', d => void setDormerDoor(d, h.left, true));
    e.store.setLevel(h.attic);
    return {h, e};
}
const at = (x: number, y: number): PlanPointer => ({p: {x, y}, hit: null, handle: null, view: '2d', pxPerM: 60, clientX: x * 60, clientY: y * 60, shift: false, alt: false, ctrl: false, button: 0});

it('a click on the annex makes a terrace of all of it, selected on the storey one steps out of', () => {
    const {h, e} = start('shed'), was = e.store.doc;
    e.setTool('terrace');
    // it is shown before the click, and gone again beside the roof
    e.pointer('move', at(4, 10));
    expect(terracesOn(e.store.doc, h.annex)).toHaveLength(1);
    e.pointer('move', at(20, 20));
    expect(e.store.doc).toBe(was);
    e.pointer('move', at(4, 10));
    e.pointer('down', at(4, 10));
    e.pointer('up', at(4, 10));
    const room = terracesOn(e.store.doc, h.annex)[0]!;
    expect(e.store.selection).toEqual([{kind: 'room', id: room.id}]);
    expect(e.store.levelId).toBe(h.attic);
    e.store.undo();
    expect(e.store.doc).toBe(was);
});
it('a pulled one takes a part, and ends clear of the frame of the door it is let go beside', () => {
    const {h, e} = start('shed');
    e.setTool('terrace', {guard: 'glass'});
    e.pointer('move', at(1.05, 11.1));
    e.pointer('down', at(1.05, 11.1));
    for (const [x, y] of [[2, 10], [3, 9], [3.62, 8.05]] as const) e.pointer('move', at(x, y));
    e.pointer('up', at(3.62, 8.05));
    const room = terracesOn(e.store.doc, h.annex)[0]!, b = boundsOf(room.polygon)!;
    expect(b.maxX).toBeCloseTo(3.65, 3);
    expect([b.minX, b.minY, b.maxY]).toEqual([1, 8, 11.2]);
    expect(room.terrace!.guard).toEqual({kind: 'glass'});
    expect(e.store.doc.roofs[h.annex]!.before!.rest).toHaveLength(1);
});
it('a cut is set with a click on the slope', () => {
    const {e} = start('flat');
    e.setTool('dormer', {kind: 'cut'});
    e.pointer('move', at(5.5, 1.5));
    e.pointer('up', at(5.5, 1.5));
    const cut = Object.values(e.store.doc.dormers).find(d => d.kind === 'cut')!;
    expect(terraceOfCut(e.store.doc, cut.id)).toBeDefined();
});
