import {expect, it} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {addHouseBlock, holdKnees, kneeInside, measuresOf, moveWallLine, ridgeOf, setKneeInside, setKneeOutside, setPitch, setRidge, setThickness, wallLength} from '../src/model/commands/index.ts';
import type {Wall} from '../src/model/types.ts';
import {registerTools} from '../src/tools/index.ts';
import type {PlanPointer} from '../src/tools/types.ts';
import {offsetLine} from '../src/tools/wall.ts';

it('a chain that turns straight back leaves the wall before it straight', () => {
    expect(offsetLine([{x: 0, y: 0}, {x: 5, y: 0}, {x: 2, y: 0}], 0.1, false).map(p => p.y)).toEqual([-0.1, -0.1, -0.1]);
    // and so does one that turns nearly back
    const near = offsetLine([{x: 0, y: 0}, {x: 5, y: 0}, {x: 2, y: 0.1}], 0.1, false);
    expect([near[0]!.y, near[1]!.y]).toEqual([-0.1, -0.1]);
    expect(offsetLine([{x: 0, y: 0}, {x: 5, y: 0}, {x: 5, y: 3}], 0.1, false)).toEqual([{x: 0, y: -0.1}, {x: 5.1, y: -0.1}, {x: 5.1, y: 3}]);
});

function start(): Editor {
    const e = new Editor();
    e.store.addReconciler(reconcileRooms);
    e.store.addReconciler(holdKnees);
    registerTools(e);
    e.store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 11.24, h: 8.74}, {full: 1, knee: 0.8}));
    return e;
}
const at = (x: number, y: number): PlanPointer => ({p: {x, y}, hit: null, handle: null, view: '2d', pxPerM: 60, clientX: x * 60, clientY: y * 60, shift: false, alt: false, ctrl: false, button: 0});
const move = (e: Editor, x: number, y: number) => e.pointer('move', at(x, y));
const click = (e: Editor, x: number, y: number) => { move(e, x, y); e.pointer('down', at(x, y)); e.pointer('up', at(x, y)); };
const type = (e: Editor, v: number) => { e.hud!.set('length', v); e.hud!.done!(); };
const drawn = (e: Editor, before: Set<string>): Wall[] => Object.values(e.store.doc.walls).filter(w => !before.has(w.id));
const chips = (e: Editor, id: string) => measuresOf(e.store.doc, {kind: 'wall', id}).filter(m => m.id.startsWith('length')).map(m => Math.round(m.value * 1e4) / 1e4);

it('a porch: what is typed is its outside measure and stands on the finished walls; the last wall is square', () => {
    for (const way of [1, -1]) {
        const e = start(), before = new Set(Object.keys(e.store.doc.walls)), y = way > 0 ? 3 : 6;
        // a partition meets the wall from inside, ten centimetres beside the place where the porch comes back
        e.store.update('hall', d => { d.walls['hall'] = {id: 'hall', levelId: e.store.levelId, a: {x: 5, y: y + way * 2.4}, b: {x: 11.24 - 0.1825, y: y + way * 2.4}, thickness: 0.115}; });
        before.add('hall');
        e.setTool('wall');
        click(e, 11.24, y);
        move(e, 12.7, y);
        expect(e.hud!.note).toMatch(/Außenseite|outside/);
        type(e, 1.6);
        move(e, 12.85, y + way * 2);
        type(e, 2.5);
        const c = drawn(e, before)[1]!.b;
        move(e, 11.2, c.y);
        click(e, 11.12, c.y - way * 0.03);
        const [p, q, r] = drawn(e, before) as [Wall, Wall, Wall];
        expect(e.toast).toBeNull();
        expect(chips(e, p.id)).toContain(1.6);
        expect(chips(e, q.id)).toContain(2.5);
        expect(r.a.y).toBeCloseTo(r.b.y, 4);
        expect(wallLength(e.store.doc, r.id, 'outside')).toBeCloseTo(1.6, 4);
    }
});
it('inside the house the typed length is the clear one, X says another', () => {
    for (const [presses, index] of [[0, 0], [2, 1]] as const) {
        const e = start(), before = new Set(Object.keys(e.store.doc.walls));
        e.setTool('wall');
        click(e, 0.18, 4);
        for (let i = 0; i < presses; i++) e.tool!.key!({key: 'x'} as KeyboardEvent);
        move(e, 3, 4);
        type(e, 3.5);
        move(e, 3.7, 2);
        type(e, 2);
        const [p, q] = drawn(e, before) as [Wall, Wall];
        const own = (id: string) => [wallLength(e.store.doc, id, 'inside', 'left'), wallLength(e.store.doc, id, 'inside', 'right')].toSorted((x, y) => x - y)[index];
        expect(own(p.id)).toBeCloseTo(3.5, 4);
        expect(own(q.id)).toBeCloseTo(2, 4);
        expect(chips(e, p.id)).toContain(3.5);
        // one back: the piece ends where it was typed to
        e.tool!.key!({key: 'Backspace'} as KeyboardEvent);
        expect(own(p.id)).toBeCloseTo(3.5, 4);
    }
});
it('a wall that ends a little askew says so, and one click straightens it', () => {
    const e = start(), before = new Set(Object.keys(e.store.doc.walls));
    e.setTool('wall');
    click(e, 11.24, 3);
    move(e, 13, 3);
    type(e, 2);
    const free = (x: number, y: number) => ({...at(x, y), alt: true});
    e.pointer('move', free(13.15, 5.1));
    e.pointer('down', free(13.18, 5.1));
    e.pointer('up', free(13.18, 5.1));
    expect(e.toast?.action).toBeDefined();
    e.toast!.action!.run();
    const w = drawn(e, before)[1]!;
    expect(w.a.x).toBeCloseTo(w.b.x, 4);
});
it('the knee wall keeps the measure that was typed last', () => {
    const e = start(), id = Object.keys(e.store.doc.roofs)[0]!, now = () => e.store.doc.roofs[id]!, inside = () => kneeInside(e.store.doc, now());
    e.store.update('', d => setKneeInside(d, id, 0.9));
    e.store.update('', d => setPitch(d, id, 42));
    expect(inside()).toBeCloseTo(0.9, 3);
    e.store.update('', d => setRidge(d, id, 4.5));
    expect([inside(), ridgeOf(now())!.height]).toEqual([expect.closeTo(0.9, 3), expect.closeTo(4.5, 3)]);
    e.store.update('', d => { for (const w of Object.values(d.walls)) setThickness(d, w.id, 0.24); });
    expect(inside()).toBeCloseTo(0.9, 3);
    // pulled at the eaves it goes along, and stays there
    e.store.update('', d => { d.roofs[id]!.eave += 0.3; });
    const pulled = inside();
    expect(pulled).toBeCloseTo(1.2, 3);
    e.store.update('', d => setPitch(d, id, 30));
    expect(inside()).toBeCloseTo(pulled, 3);
    e.store.update('', d => setKneeOutside(d, id, 0.7));
    e.store.update('', d => setPitch(d, id, 45));
    expect(now().eave).toBe(0.7);
    const line = Object.values(e.store.doc.walls)[0]!;
    e.store.update('', d => void moveWallLine(d, [line.id], 0.5));
    expect(now().eave).toBe(0.7);
});
it('a partition drawn to just before the wall ends in the wall, so the rooms close', () => {
    // the inner face lies at 8.375, two to nine pixels away
    for (const y of [8.34, 8.3, 8.23]) {
        const e = start(), rooms = () => Object.values(e.store.doc.rooms).filter(r => r.levelId === e.store.levelId).length;
        e.setTool('wall');
        click(e, 5, 0.3);
        click(e, 5, y);
        expect([y, rooms()]).toEqual([y, 2]);
    }
});
