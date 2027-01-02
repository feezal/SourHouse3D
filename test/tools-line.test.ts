import {beforeEach, describe, expect, it} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {lineLength} from '../src/geom/lines.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {registerModelActions} from '../src/model/actions.ts';
import {addHouseBlock, followThings, followWalls, insertPoint, measuresOf, moveWallLine, setLaid, setPieceLength, setPointHeight} from '../src/model/commands/index.ts';
import type {EntityRef, Line, LinePoint} from '../src/model/types.ts';
import {registerTools} from '../src/tools/index.ts';
import type {OverlayShape, PlanPointer} from '../src/tools/types.ts';
import {P, line, portType, thing} from './lines-kit.ts';

type V = [number, number, number];
let e: Editor;
portType('test-valve');
portType('test-socket', 'pass', ['power', 'power']);
const plan = (x: number, y: number, more: Partial<PlanPointer> = {}): PlanPointer =>
    ({p: {x, y}, hit: null, handle: null, view: '2d', pxPerM: 60, clientX: x * 60, clientY: y * 60, shift: false, alt: false, ctrl: false, button: 0, ...more});
/** in 3D on a point in space: x, height, y, seen from the eye */
let eye: V = [5, 1.6, 4];
const see = (x: number, h: number, y: number, hit: EntityRef | null, more: Partial<PlanPointer> = {}): PlanPointer => {
    const v = [x - eye[0], h - eye[1], y - eye[2]], l = Math.hypot(...v), dir = v.map(q => q / l) as V, k = dir[1] < -1e-3 ? Math.min(60, -eye[1] / dir[1]) : 60;
    return {p: {x: eye[0] + dir[0] * k, y: eye[2] + dir[2] * k}, hit, handle: null, view: '3d', pxPerM: 100, ray: {origin: eye, dir}, world: [x, h, y],
        clientX: 100 * (x + h * 3), clientY: 100 * (y - h), shift: false, alt: false, ctrl: false, button: 0, ...more};
};
const click = (p: PlanPointer): void => {
    e.pointer('move', p);
    e.pointer('down', p);
    e.pointer('up', p);
};
const hud = () => e.tool!.hud!()!;
const type = (values: Record<string, number>): void => {
    for (const [id, v] of Object.entries(values)) hud().set(id, v);
    hud().done!();
};
const enter = () => e.tool!.key!({key: 'Enter', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false} as KeyboardEvent);
const press = (key: string) => e.tool!.key!({key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false} as KeyboardEvent);
const drawn = (): Line => Object.values(e.store.doc.lines).at(-1)!;
const near = (want: number[][]) => want.map(p => p.map(v => expect.closeTo(v, 4)));
const xyz = (l = drawn()) => l.points.map(p => [p.x, p.y, p.z]);
const wallAt = (x: number, y: number): EntityRef => {
    const w = Object.values(e.store.doc.walls).find(w => w.levelId === e.store.levelId && Math.abs((w.b.x - w.a.x) * (y - w.a.y) - (w.b.y - w.a.y) * (x - w.a.x)) / Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) < w.thickness / 2 + 0.01)!;
    return {kind: 'wall', id: w.id};
};
const see4 = (x: number, h: number, y: number, more: Partial<PlanPointer> = {}) => see(x, h, y, wallAt(x, y), more);
/** the inner faces of the house: from T to 10 − T and 8 − T */
const T = 0.365, R = 0.005;
/** places a round measure away from the corner, as a click falls on them */
const A = T + 2.6, B = T + 7.6;

beforeEach(() => {
    eye = [5, 1.6, 4];
    e = new Editor();
    for (const r of [reconcileRooms, followThings, followWalls]) e.store.addReconciler(r);
    registerTools(e);
    registerModelActions(e);
    e.store.update('house', d => {
        addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}, {full: 2, knee: null});
        for (const id of Object.keys(d.openings)) delete d.openings[id];
    });
});

describe('on the plan', () => {
    it('lengths and a height that are typed are what is stored, with a riser where one was', () => {
        e.setTool('line', {medium: 'power', kind: 'cable'});
        click(plan(2, 3));
        e.pointer('move', plan(4, 3.02));
        type({length: 4.2});
        type({height: 1.05});
        e.pointer('move', plan(6.2, 5));
        type({length: 1.2345});
        enter();
        expect(xyz()).toEqual([[2, 3, 0.3], [6.2, 3, 0.3], [6.2, 3, 1.05], [6.2, 4.2345, 1.05]]);
        expect(e.tool!.id).toBe('select');
        expect(e.store.selection).toEqual([{kind: 'line', id: drawn().id}]);
        e.store.undo();
        expect(Object.keys(e.store.doc.lines)).toHaveLength(0);
    });
    it('another height goes with the next click, and Escape takes the last point back', () => {
        e.setTool('line', {medium: 'water', kind: 'pipe'});
        click(plan(2, 3));
        click(plan(4, 3));
        e.pointer('move', plan(4, 5));
        hud().set('height', 2.2);
        expect(drawn().points).toHaveLength(4);
        expect(e.cancel()).toBeUndefined();
        click(plan(4, 5));
        e.cancel();
        enter();
        expect(xyz()).toEqual([[2, 3, 0.1], [4, 3, 0.1]]);
    });
    it('a port sets the end, one of another medium is no target', () => {
        e.store.update('things', d => {
            const id = e.store.levelId;
            d.items['v'] = thing(id, 'test-valve', 6, 3, {id: 'v'});
            d.items['s'] = thing(id, 'test-socket', 3, 6, {id: 's'});
        });
        e.setTool('line', {medium: 'water', kind: 'pipe'});
        click(plan(2, 3));
        click(plan(5.78, 3.03));
        expect(drawn().to).toEqual({item: 'v', port: 'in'});
        expect(drawn().points.at(-1)).toEqual({x: 5.8, y: 3, z: 0.3});
        e.setTool('line', {medium: 'water', kind: 'pipe'});
        click(plan(2.8, 6));
        click(plan(2.8, 7));
        enter();
        expect(drawn().from).toBeUndefined();
    });
    it('a hop through the air goes from device to device, also where the ridge runs across them', () => {
        e.store.update('things', d => {
            d.items['a'] = thing(e.store.levelId, 'router', 2, 4, {id: 'a', elevation: 1});
            d.items['b'] = thing(e.store.levelId, 'motion-sensor', 6, 4, {id: 'b', elevation: 2});
        });
        const roof: EntityRef = {kind: 'roof', id: Object.keys(e.store.doc.roofs)[0]!}, at = (x: number, id: string) => plan(x, 4, {hit: roof, under: () => [roof, {kind: 'item', id}]});
        e.setTool('line', {medium: 'data', kind: 'radio'});
        click(at(2, 'a'));
        click(at(6, 'b'));
        expect(drawn()).toMatchObject({kind: 'radio', from: {item: 'a'}, to: {item: 'b'}});
        expect(drawn().points).toHaveLength(2);
    });

    it('a hose lies on the ground with its radius, and is as long as was typed', () => {
        e.setTool('line', {medium: 'garden', kind: 'hose'});
        click(plan(2, 10));
        e.pointer('move', plan(6, 10));
        type({length: 5});
        e.pointer('move', plan(7, 14));
        type({length: 4.2});
        enter();
        const l = drawn(), ground = e.store.doc.site.groundElevation;
        expect(l.points.every(p => Math.abs(p.z - (ground + l.diameter / 2)) < 1e-4)).toBe(true);
        expect(lineLength(l)).toBeCloseTo(9.2, 4);
    });
});

describe('on the walls, in 3D', () => {
    beforeEach(() => e.setTool('line', {medium: 'power', kind: 'cable'}));
    it('lies on the face at the height one points at, up and along without slanting', () => {
        click(see4(3, 0.5, T));
        click(see4(5.5, 1.62, T));
        enter();
        const [a, b, c] = xyz();
        expect(a![1]).toBeCloseTo(T + R, 4);
        expect(a![2]).toBeCloseTo(0.5, 4);
        expect(b).toEqual([a![0], a![1], c![2]]);
        expect(c![1]).toBeCloseTo(T + R, 4);
        expect(c![0]).toBeGreaterThan(5.4);
    });
    it('comes to the typed height, distance from the corner and from the ceiling', () => {
        e.pointer('move', see4(1, 0.5, T));
        e.pointer('down', see4(1, 0.5, T));
        e.pointer('up', see4(1, 0.5, T));
        const start = drawn as unknown as () => Line;
        e.pointer('move', see4(2, 1.4, T));
        expect(hud().fields.map(f => f.id)).toEqual(['length', 'height', 'side', 'ceiling']);
        type({height: 1.05, side: 1.5});
        enter();
        expect(start().points.at(-1)).toEqual({x: T + 1.5, y: T + R, z: 1.05});
    });
    it('goes round the corner on the walls', () => {
        click(see4(B, 1, T));
        click(see4(10 - T, 1, 3));
        enter();
        expect(xyz()).toEqual(near([[B, T + R, 1], [10 - T - R, T + R, 1], [10 - T - R, 3, 1]]));
    });
    it('goes up the wall and on under the ceiling, and from the floor up a wall', () => {
        const h = e.store.doc.levels[0]!.height;
        click(see4(A, 1, T));
        click(see(A, h, T + R + 2.6, {kind: 'room', id: Object.keys(e.store.doc.rooms)[0]!}));
        enter();
        expect(xyz().slice(0, 2)).toEqual(near([[A, T + R, 1], [A, T + R, h - R]]));
        expect(xyz()[2]).toEqual([expect.closeTo(A, 4), expect.closeTo(T + 2.6, 1), h - R]);
        e.store.undo();
        e.setTool('line', {medium: 'power', kind: 'cable'});
        click(see(3, 0, 3, {kind: 'room', id: Object.keys(e.store.doc.rooms)[0]!}));
        click(see4(3, 1, T));
        enter();
        expect(xyz()).toEqual(near([[3, 3, R], [3, T + R, R], [3, T + R, 1]]));
    });
    it('goes straight through the wall by a key, and through the floor to the next storey', () => {
        click(see4(A, 1, T));
        e.pointer('move', see4(A + 2, 1, T));
        press('d');
        enter();
        expect(xyz()).toEqual(near([[A, T + R, 1], [A + 2, T + R, 1], [A + 2, -R, 1]]));
        const h = e.store.doc.levels[0]!.height, room = {kind: 'room', id: Object.keys(e.store.doc.rooms)[0]!} as const;
        e.setTool('line', {medium: 'power', kind: 'cable'});
        click(see4(A, 1, T));
        e.pointer('move', see(3, h, 2, room));
        press('d');
        expect(e.store.levelId).toBe(e.store.doc.levels[1]!.id);
        expect(xyz().at(-1)).toEqual([expect.closeTo(A, 4), expect.closeTo(2, 1), e.store.doc.levels[1]!.elevation]);
    });
    it('is laid in the wall as well, and changed from one to the other later', () => {
        press('i');
        click(see4(B, 1, T));
        click(see4(10 - T, 1, 3));
        enter();
        const deep = R + 0.02;
        expect(xyz()).toEqual(near([[B, T - deep, 1], [10 - T + deep, T - deep, 1], [10 - T + deep, 3, 1]]));
        e.store.update('on', d => setLaid(d, drawn().id, 'on'));
        expect(xyz()).toEqual(near([[B, T + R, 1], [10 - T - R, T + R, 1], [10 - T - R, 3, 1]]));
    });
    it('goes along when its wall is moved', () => {
        click(see4(B, 1, T));
        click(see4(10 - T, 1, 3));
        enter();
        const id = wallAt(5, T).id, w = e.store.doc.walls[id]!;
        e.store.update('move', d => void moveWallLine(d, [id], w.b.x > w.a.x ? 0.5 : -0.5));
        expect(xyz()).toEqual(near([[B, T + R - 0.5, 1], [10 - T - R, T + R - 0.5, 1], [10 - T - R, 3, 1]]));
    });
    it('a piece is pulled up on its wall and its neighbours follow', () => {
        e.store.update('line', d => { d.lines['l'] = line(e.store.levelId, [P(3, T + 0.009, 0.3), P(3, T + 0.009, 1), P(6, T + 0.009, 1), P(6, T + 0.009, 0.3)], {id: 'l'}); });
        e.setTool('select');
        e.store.select([{kind: 'line', id: 'l'}]);
        const on = (h: number, more = {}): PlanPointer => see(4.5, h, T + 0.009, {kind: 'line', id: 'l'}, more);
        e.pointer('move', on(1));
        e.pointer('down', on(1));
        e.pointer('move', on(1.2, {clientX: 900}));
        e.pointer('move', on(1.6, {clientX: 950}));
        e.pointer('up', on(1.6, {clientX: 950}));
        const z = xyz()[1]![2]!;
        expect(z).toBeCloseTo(1.6, 1);
        expect(xyz()).toEqual([[3, T + 0.009, 0.3], [3, T + 0.009, z], [6, T + 0.009, z], [6, T + 0.009, 0.3]]);
    });
});

describe('what is typed at a line that is there', () => {
    const put = (points: LinePoint[], more: Partial<Line> = {}) => e.store.update('line', d => { d.lines['l'] = line(e.store.levelId, points, {id: 'l', ...more}); });
    it('the length of a piece moves what follows, heights stay', () => {
        put([P(1, 3, 0.1), P(4, 3, 0.1), P(4, 5, 0.1), P(4, 5, 1)]);
        e.store.update('length', d => setPieceLength(d, 'l', 0, 4.2));
        expect(xyz()).toEqual([[1, 3, 0.1], [5.2, 3, 0.1], [5.2, 5, 0.1], [5.2, 5, 1]]);
        expect(measuresOf(e.store.doc, {kind: 'line', id: 'l'}).find(m => m.id === 'edge-0')!.value).toBeCloseTo(4.2, 6);
    });
    it('a height takes the level run along; one at a thing gets a riser', () => {
        put([P(1, 3, 0.1), P(4, 3, 0.1), P(4, 5, 0.1)]);
        e.store.update('height', d => setPointHeight(d, 'l', 1, 2.2));
        expect(xyz().map(p => p[2])).toEqual([2.2, 2.2, 2.2]);
    });
    it('a point is put in, and one pulled onto its neighbour is gone', () => {
        put([P(1, 3, 1), P(4, 3, 1), P(4, 6, 1)]);
        e.store.update('in', d => insertPoint(d, 'l', 0, P(2, 3, 1)));
        expect(xyz()).toHaveLength(4);
        e.setTool('select');
        e.store.select([{kind: 'line', id: 'l'}]);
        const h = (e.tool!.overlay!() as OverlayShape[]).find(s => s.type === 'handle' && s.id === 'vertex:1')!;
        expect(h).toBeTruthy();
        const at = (x: number, y: number) => plan(x, y, {handle: 'vertex:1', hit: {kind: 'line', id: 'l'}});
        e.pointer('move', at(2, 3));
        e.pointer('down', at(2, 3));
        e.pointer('move', at(1.5, 3));
        e.pointer('move', at(1.01, 3));
        e.pointer('up', at(1.01, 3));
        expect(xyz()).toEqual([[1, 3, 1], [4, 3, 1], [4, 6, 1]]);
    });
    it('on a wall it is measured from the corner and from the ceiling', () => {
        put([P(3, T + 0.009, 1), P(6, T + 0.009, 1)]);
        const of = (id: string) => measuresOf(e.store.doc, {kind: 'line', id: 'l'}).find(m => m.id === id)!;
        expect(of('side-0').value).toBeCloseTo(3 - T, 4);
        e.store.update('side', d => of('side-0').set(d, 2));
        expect(xyz()[0]![0]).toBeCloseTo(T + 2, 4);
        e.store.update('under', d => of('under-0').set(d, 0.3));
        expect(xyz()[0]![2]).toBeCloseTo(e.store.doc.levels[0]!.height - 0.3, 4);
    });
});
