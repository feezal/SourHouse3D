// On foot through whole houses, with keys and with clicks, on a fast machine and on a slow one.
import {beforeAll, describe, expect, it} from 'vitest';
import {registerItemType} from '../src/catalog/index.ts';
import {flipStair, stairLayoutOf, stairPresets, stripStair, type StairEnd} from '../src/geom/stairs.ts';
import {area, dist} from '../src/geom/vec.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {HomeDoc, Id, Item, Opening, Pt, Stair, StairSegment, Wall} from '../src/model/types.ts';
import type {Part} from '../src/build/types.ts';
import {Vector3} from 'three';
import {modelStair, Stroll} from './walk-kit.ts';

const PACES = [1 / 120, 1 / 60, 1 / 30, 1 / 20];
const box = (levelId: Id, x0: number, y0: number, x1: number, y1: number, thickness: number): Wall[] => {
    const c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({x: x!, y: y!}));
    return c.map((a, i) => ({id: `${levelId}${i}`, levelId, a, b: c[(i + 1) % 4]!, thickness}));
};
const FINISH = {material: 'parquet'};
/** The house stands on a slope: its basement at the height of the street, the garden behind it one storey higher, drawn as an area and bigger than the kitchen. */
export function slope(thickness: number, more: {items?: boolean; sill?: number} = {}): HomeDoc {
    const doc = emptyHome();
    doc.site.groundElevation = -0.02;
    doc.levels = [['low', 'Untergeschoss', 0], ['mid', 'Erdgeschoss', 2.6], ['top', 'Obergeschoss', 5.2]].map(([id, name, elevation]) => ({id: id as Id, name: name as string, elevation: elevation as number, height: 2.4, slab: 0.2}));
    for (const l of doc.levels) for (const w of box(l.id, 0, 0, 7, 8, thickness)) doc.walls[w.id] = w;
    const edge = -thickness / 2 - 0.01;
    doc.rooms.garden = {id: 'garden', levelId: 'mid', name: 'Garten', auto: false, floor: {material: 'grass'}, ceiling: {material: 'paint'}, polygon: [{x: -0.1, y: edge}, {x: -0.1, y: -10}, {x: 7.1, y: -10}, {x: 7.1, y: edge - 0.03}]};
    doc.openings.door = {id: 'door', wallId: 'mid0', kind: 'window', type: 'terrace', pos: 4.5, width: 2, height: 2.1, sill: more.sill ?? 0.1, sashes: 2};
    const stair = (id: Id, levelId: Id, type: string, x: number): Item => ({id, levelId, type, x, y: 4.6, elevation: 0, rotation: 0, w: 1, d: 3.6, h: 3.35});
    doc.items.down = stair('down', 'low', 'asset:turned', 0.75);
    doc.items.up = stair('up', 'mid', 'asset:straight', 3);
    return doc;
}
const middle = (doc: HomeDoc, id: Id): Vector3 => new Vector3(doc.items[id]!.x, 0, doc.items[id]!.y);
const itemPart = (doc: HomeDoc, id: Id) => ({role: 'item', ref: {kind: 'item', id}, levelId: doc.items[id]!.levelId}) as Part;
/** by a click on the stair; every step on the way is no higher than a step */
function take(s: Stroll, id: Id, up: boolean): void {
    const at = middle(s.editor.store.doc, id).setY(s.height + (up ? 1.2 : -0.6));
    s.walker.click(at, new Vector3(0, 1, 0), false, itemPart(s.editor.store.doc, id));
    let last = s.height;
    s.go(12, () => {
        expect(Math.abs(s.height - last)).toBeLessThan(0.5);
        last = s.height;
    });
}

beforeAll(() => {
    registerItemType(modelStair('turned', true));
    registerItemType(modelStair('straight', false));
});

describe.each([0.075, 0.365])('a house on a slope, walls of %s m', thickness => {
    const doc = slope(thickness);
    it('begins in the house, not in the garden, though that is bigger', () => {
        const s = new Stroll(doc, 'mid'), rooms = Object.values(s.editor.store.doc.rooms).filter(r => r.levelId === 'mid');
        expect(rooms.find(r => r.auto)).toBeDefined();
        expect(area(rooms.find(r => !r.auto)!.polygon)).toBeGreaterThan(area(rooms.find(r => r.auto)!.polygon));
        s.enter();
        expect(s.storey).toBe('Erdgeschoss');
        expect(s.at.y).toBeGreaterThan(0);
    });
    it('begins with a view, not before a thin partition in the room', () => {
        const parted = structuredClone(doc);
        parted.walls.part = {id: 'part', levelId: 'mid', a: {x: 1.9, y: 3}, b: {x: 1.9, y: 8 - thickness / 2}, thickness: 0.075};
        const s = new Stroll(parted, 'mid').enter(), {yaw} = s.rig;
        for (let d = 0; d < 1.5; d += 0.02) {
            const p = {x: s.at.x + d * Math.sin(yaw), y: s.at.y - d * Math.cos(yaw)};
            expect(p.y > 3 && Math.abs(p.x - 1.9) < 0.04).toBe(false);
        }
    });
    it('begins outside when the garden was chosen, or when there is nothing else', () => {
        expect(new Stroll(doc, 'mid').enter({roomId: 'garden'}).at.y).toBeLessThan(0);
        const bare = structuredClone(doc);
        for (const id in bare.walls) if (bare.walls[id]!.levelId === 'mid') delete bare.walls[id];
        bare.openings = {};
        const s = new Stroll(bare, 'mid').enter();
        expect(s.at.y).toBeLessThan(0);
        expect(s.storey).toBe('Erdgeschoss');
    });
    it.each(PACES)('goes through the garden door into the kitchen and back, a picture every %s s', dt => {
        const s = new Stroll(doc, 'mid').enter();
        s.dt = dt;
        const level = () => {
            expect(s.storey).toBe('Erdgeschoss');
            expect(Math.abs(s.height - 2.6)).toBeLessThan(0.2);
        };
        for (const run of [[], ['ShiftLeft']]) for (const x of [4.1, 4.4, 4.7, 5]) for (const off of [0, 0.011, 0.023]) for (const lean of [-0.3, 0, 0.3]) for (const from of [-1.4 - off, 1.4 + off]) {
            s.put({x, y: from}, {x: x + lean, y: -from});
            s.hold(run.length ? 1 : 1.9, ['KeyW', ...run], level);
            expect(Math.sign(s.at.y)).toBe(-Math.sign(from));
        }
    });
    it('goes through it by a click on the floor beyond, both ways', () => {
        const s = new Stroll(doc, 'mid').enter({p: {x: 2, y: -3}});
        s.click({x: 5, y: 2}, 2.6);
        expect(dist(s.at, {x: 5, y: 2})).toBeLessThan(0.2);
        s.click({x: 4, y: -4}, 2.6);
        expect(dist(s.at, {x: 4, y: -4})).toBeLessThan(0.2);
        expect(s.storey).toBe('Erdgeschoss');
    });
    it.each(PACES)('up and down its imported stairs by a click, a picture every %s s', dt => {
        const s = new Stroll(doc, 'mid').enter({p: {x: 4.5, y: -3}});
        s.dt = dt;
        for (const [id, up, storey] of [['up', true, 'Obergeschoss'], ['up', false, 'Erdgeschoss'], ['down', false, 'Untergeschoss'], ['down', true, 'Erdgeschoss']] as const) {
            take(s, id, up);
            expect(s.storey, JSON.stringify([id, up, s.at, s.height, s.editor.toast?.text])).toBe(storey);
            expect(s.height).toBeCloseTo({Untergeschoss: 0, Erdgeschoss: 2.6, Obergeschoss: 5.2}[storey], 1);
        }
    });
    it('up a stair by a click on the floor above', () => {
        const s = new Stroll(doc, 'mid').enter();
        s.click({x: 5.5, y: 6}, 5.2, 20);
        expect(s.storey).toBe('Obergeschoss');
        expect(dist(s.at, {x: 5.5, y: 6})).toBeLessThan(0.2);
    });
    it.each(PACES)('up and down with the keys, looking where one goes, a picture every %s s', dt => {
        const s = new Stroll(doc, 'mid').enter();
        s.dt = dt;
        const follow = (way: readonly Pt[], storey: string) => {
            let i = 1, seed = 3, t = 1;
            s.put(way[0]!);
            s.keys(['KeyW'], true);
            s.go(16, () => {
                while (i < way.length - 1 && dist(way[i]!, s.at) < 0.3) i++;
                if (i === way.length - 1 && dist(way[i]!, s.at) < 0.15) s.keys(['KeyW'], false);
                // the hand is not quite sure, and only follows a few times a second
                if ((t += dt) < 0.15) return;
                t = 0;
                seed = (seed * 16807) % 2147483647;
                s.face(way[i]!);
                s.walker.look(80 * (seed / 2147483647 - 0.5), 0);
            });
            s.keys(['KeyW'], false);
            expect(s.storey, JSON.stringify([i, s.at, s.height])).toBe(storey);
        };
        const straight = [{x: 3, y: 7.2}, {x: 3, y: 5}, {x: 3, y: 2.1}], turned = [{x: 1.9, y: 5.95}, {x: 1.1, y: 5.95}, {x: 0.75, y: 5.8}, {x: 0.7, y: 5.4}, {x: 0.7, y: 3.8}, {x: 0.75, y: 3.4}, {x: 1.1, y: 3.25}, {x: 1.9, y: 3.25}];
        follow(straight, 'Obergeschoss');
        follow(straight.toReversed(), 'Erdgeschoss');
        follow(turned.toReversed(), 'Untergeschoss');
        follow(turned, 'Erdgeschoss');
    });
    it('puts one into a room of the storey that is chosen on the way', () => {
        const s = new Stroll(doc, 'mid').enter({p: {x: 4.5, y: -3}});
        for (const [id, name] of [['low', 'Untergeschoss'], ['top', 'Obergeschoss'], ['mid', 'Erdgeschoss']] as const) {
            s.editor.store.setLevel(id);
            s.go(0.5);
            expect(s.storey).toBe(name);
            expect(s.at.y).toBeGreaterThan(0);
        }
    });
    it('never comes to another storey but over a stair, wherever one runs', () => {
        const s = new Stroll(doc, 'mid').enter({p: {x: 4.5, y: -3}});
        let seed = 11, last = s.height, over: boolean = false;
        const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (let run = 0; run < 120; run++) {
            s.dt = PACES[Math.floor(random() * 4)]!;
            s.walker.face(random() * 7);
            s.hold(1 + random(), random() < 0.5 ? ['KeyW'] : ['KeyW', 'ShiftLeft'], () => {
                expect(Math.abs(s.height - last)).toBeLessThan(0.45);
                last = s.height;
                over ||= s.house.ground().stairAt(s.at.x, s.at.y, s.height) !== null;
                if (!over) expect(Math.abs(s.height - 2.6)).toBeLessThan(0.2);
            });
        }
        expect(Number.isFinite(s.height)).toBe(true);
    });
});

/** one storey over the garden, a door to it */
function raised(drop: number, more: Partial<Opening> = {}): HomeDoc {
    const doc = emptyHome();
    doc.site.groundElevation = -drop;
    doc.levels = [{id: 'mid', name: 'Erdgeschoss', elevation: 0, height: 2.5, slab: 0.2}];
    for (const w of box('mid', 0, 0, 7, 6, 0.365)) doc.walls[w.id] = w;
    doc.openings.door = {id: 'door', wallId: 'mid0', kind: 'door', type: 'door-front', pos: 3.5, width: 1, height: 2.1, sill: 0, ...more};
    return doc;
}
describe('a door over the garden', () => {
    it.each([0.02, 0.15, 0.4, 0.6, 0.9, 1.2])('%s m: out and in again, as over steps, also along the house', drop => {
        for (const dt of PACES) {
            const s = new Stroll(raised(drop), 'mid').enter();
            s.dt = dt;
            s.put({x: 3.5, y: 1.2}, {x: 3.6, y: -4}).hold(3.2);
            expect(s.height).toBeCloseTo(-drop, 1);
            expect(s.storey).toBe('Erdgeschoss');
            expect(s.at.y).toBeLessThan(-2);
            s.face({x: 3.5, y: 0}).hold(3.6);
            expect(s.height).toBeCloseTo(0, 1);
            expect(s.at.y).toBeGreaterThan(0);
            s.click({x: 6, y: -1}, -drop);
            expect(s.height).toBeCloseTo(-drop, 1);
            s.click({x: 3.5, y: 3}, 0);
            expect(s.at.y).toBeGreaterThan(2.5);
        }
    });
    it('a click on the door itself leads through it, both ways', () => {
        for (const drop of [0.15, 0.9]) {
            const s = new Stroll(raised(drop), 'mid').enter(), leaf = {role: 'leaf', ref: {kind: 'opening', id: 'door'}, levelId: 'mid'} as Part;
            for (const sign of [-1, 1]) {
                s.walker.click(new Vector3(3.5, 1, 0), new Vector3(0, 0, 1), false, leaf);
                s.go(10);
                expect(Math.sign(s.at.y)).toBe(sign);
            }
        }
    });
    it.each([1.5, 2, 2.8])('%s m: it is a balcony door; one stays inside and is told why', drop => {
        for (const dt of PACES) {
            const s = new Stroll(raised(drop), 'mid').enter();
            s.dt = dt;
            s.put({x: 3.5, y: 1.2}, {x: 3.5, y: -4}).hold(3);
            expect(s.height).toBeCloseTo(0, 1);
            expect(s.editor.toast?.text).toBeTruthy();
        }
    });
    it('a floor that is taken away does not drop anybody', () => {
        const s = new Stroll(raised(2), 'mid').enter();
        s.editor.store.update('x', d => { for (const id in d.walls) delete d.walls[id]; d.openings = {}; });
        s.go(1);
        s.hold(1);
        expect(s.height).toBeCloseTo(0, 1);
    });
});

const ENDS = ['left', 'straight', 'right'] as const;
describe.each([...stairPresets.map(p => p.id as string), ...ENDS.flatMap(a => ENDS.map(b => `${a} ${b}`))])('our own stair, whatever its form: %s', id => {
    it.each([false, true])('is climbed by a click on a step and on the floor above, and with W; mirrored: %s', mirrored => {
        const doc = emptyHome(), [bottom, top] = id.split(' ') as StairEnd[], p = stairPresets.find(x => x.id === id);
        doc.levels = [['low', 0], ['high', 2.8]].map(([l, elevation]) => ({id: l as Id, name: l as string, elevation: elevation as number, height: 2.5, slab: 0.3}));
        for (const l of ['low', 'high']) for (const w of box(l, -8, -8, 8, 8, 0.3)) doc.walls[w.id] = w;
        const form: {x: number; y: number; rotation: number; preset: Stair['preset']; segments: StairSegment[]; width: number} =
            p ? {x: 0, y: 2, rotation: 0, preset: p.id, segments: p.segments(2.8, p.width), width: p.width} : stripStair({start: {x: 0, y: 2}, rotation: 0, length: 4, width: 0.9, bottom: bottom!, top: top!});
        doc.stairs.s = {id: 's', levelId: 'low', ...form, style: 'closed', railing: 'both', treads: FINISH};
        if (mirrored) Object.assign(doc.stairs.s, flipStair(doc.stairs.s));
        const layout = stairLayoutOf(doc, doc.stairs.s), mid = (i: number): Vector3 => {
            const q = layout.steps.at(i)!;
            return new Vector3(q.polygon.reduce((n, a) => n + a.x, 0) / q.polygon.length, q.z, q.polygon.reduce((n, a) => n + a.y, 0) / q.polygon.length);
        };
        const part = {role: 'stair', ref: {kind: 'stair', id: 's', part: 'tread'}, levelId: 'low'} as Part, floor = (levelId: Id) => ({role: 'floor', ref: {kind: 'room', id: 'r'}, levelId}) as Part, UP = new Vector3(0, 1, 0);
        const s = new Stroll(doc, 'low').enter();
        for (const dt of [1 / 60, 1 / 20]) {
            s.dt = dt;
            s.walker.click(mid(1), UP, true, part);
            s.go(16);
            expect(s.storey).toBe('high');
            s.walker.click(mid(-1), UP, true, part);
            s.go(16);
            expect(s.storey).toBe('low');
            s.walker.click(new Vector3(-6, 2.8, 6), UP, true, floor('high'));
            s.go(24);
            expect(s.storey).toBe('high');
            expect(dist(s.at, {x: -6, y: 6})).toBeLessThan(0.3);
            s.walker.click(new Vector3(6, 0, 6), UP, true, floor('low'));
            s.go(30);
            expect(s.storey).toBe('low');
            // on one's own feet: before the first step, and always towards the walking line a little ahead
            const line = layout.walkingLine, dir = {x: line[1]!.x - line[0]!.x, y: line[1]!.y - line[0]!.y}, l = Math.hypot(dir.x, dir.y);
            s.put({x: line[0]!.x - (0.6 * dir.x) / l, y: line[0]!.y - (0.6 * dir.y) / l});
            let i = 0;
            s.keys(['KeyW'], true);
            s.go(14, () => {
                while (i < line.length - 1 && dist(line[i]!, s.at) < 0.45) i++;
                if (Math.abs(s.height - 2.8) < 0.01) s.keys(['KeyW'], false);
                else s.face(line[i]!);
            });
            s.keys(['KeyW'], false);
            s.go(0.5);
            expect(s.storey, JSON.stringify([dt, i, line.length, s.at, s.height, line[i]])).toBe('high');
            s.editor.store.setLevel('low');
        }
    });
});
