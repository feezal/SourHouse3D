// What lies on a wall, in it or under a ceiling goes along with it, whatever command changes the wall or the storey.
import {describe, expect, it} from 'vitest';
import {followRoofs} from '../src/catalog/on-roofs.ts';
import {faceOf, laidOf, offFace, overheadAt} from '../src/geom/line-faces.ts';
import {lineLength} from '../src/geom/lines.ts';
import {openingDefaults} from '../src/geom/openings.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {add, dist, dot, leftOf, mul, norm, pt, sub} from '../src/geom/vec.ts';
import {
    addHouseBlock, addWallChain, followThings, followWalls, holdKnees, mergeCollinear, moveCorner, moveWallLine, remove, setFloorToFloor, setLevelHeight, setPitch, setThickness, splitWall, translate, turn,
} from '../src/model/commands/index.ts';
import {emptyHome, newLevel} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, Id, LinePoint, Pt, Wall} from '../src/model/types.ts';
import {line, P, portType, put, thing} from './lines-kit.ts';
import {rng} from './rng.ts';

const R = 0.01, D = 2 * R, H = 0.1;
/** 8 × 6 m between the axes, walls of 20 cm, and a wall of 10 cm from (5, 0) to (5, 6) */
function house(): HomeDoc {
    const d = emptyHome(), l = d.levels[0]!.id;
    addWallChain(d, l, [pt(0, 0), pt(8, 0), pt(8, 6), pt(0, 6), pt(0, 0)], {thickness: 0.2});
    addWallChain(d, l, [pt(5, 0), pt(5, 6)], {thickness: 0.1});
    return d;
}
function open(d: HomeDoc): Store {
    const s = new Store(emptyHome());
    for (const r of [reconcileRooms, holdKnees, followRoofs, followThings, followWalls]) s.addReconciler(r);
    s.load(d);
    return s;
}
const wall = (d: HomeDoc, a: Pt, b: Pt, level = d.levels[0]!.id): Wall => Object.values(d.walls).find(w => w.levelId === level && ((dist(w.a, a) < 0.01 && dist(w.b, b) < 0.01) || (dist(w.a, b) < 0.01 && dist(w.b, a) < 0.01)))!;
const north = (d: HomeDoc): Wall => wall(d, pt(0, 0), pt(8, 0));
const east = (d: HomeDoc): Wall => wall(d, pt(8, 0), pt(8, 6));
const laid = (points: LinePoint[], more = {}, d = house()): Store => open(put(d, line(d.levels[0]!.id, points, {id: 'l', diameter: D, ...more})));
const xyz = (s: Store, id = 'l') => s.doc.lines[id]!.points.map(p => [p.x, p.y, p.z]);
const near = (want: number[][]) => want.map(p => p.map(v => expect.closeTo(v, 3)));
const off = (w: Wall, p: Pt): number => Math.abs(dot(sub(p, w.a), leftOf(norm(sub(w.b, w.a))))) - w.thickness / 2;
const endAt = (w: Wall, p: Pt): 'a' | 'b' => (dist(w.a, p) < 0.01 ? 'a' : 'b');
/** pulls the corner at p to q, so that its walls turn */
const pull = (s: Store, p: Pt, q: Pt): void => s.update('pull', d => { const w = Object.values(d.walls).find(w => dist(w.a, p) < 0.01 || dist(w.b, p) < 0.01)!; moveCorner(d, {wallId: w.id, end: endAt(w, p)}, q, {mode: 'free'}); });

describe('a wall that turns', () => {
    it('takes along what lies on it, at the same distance from the corner that stayed, and the bend stays in the corner that moved', () => {
        // on the inner face of the north wall, round the corner, down the east wall
        const s = laid([P(6, H + R, 1), P(8 - H - R, H + R, 1), P(8 - H - R, 4, 1)]), before = s.doc;
        pull(s, pt(8, 0), pt(8, -1));
        const d = s.doc, n = wall(d, pt(0, 0), pt(8, -1)), e = wall(d, pt(8, -1), pt(8, 6)), [a, b, c] = d.lines['l']!.points as [LinePoint, LinePoint, LinePoint];
        for (const p of [a, b]) expect(off(n, p)).toBeCloseTo(R, 3);
        expect(off(e, b)).toBeCloseTo(R, 3);
        expect([c.x, c.y, c.z]).toEqual([8 - H - R, 4, 1]);
        expect(dot(sub(a, pt(0, 0)), norm(sub(pt(8, -1), pt(0, 0))))).toBeCloseTo(6, 3);
        expect(laidOf(d, d.lines['l']!)).toBe('on');
        s.undo();
        expect(s.doc).toBe(before);
    });
    it('does so for what is laid in it, and on its outer side round the corner of the house', () => {
        const deep = offFace(D, 'in'), s = laid([P(2, H + deep, 1), P(8 - H - deep, H + deep, 1), P(8 - H - deep, 3, 1)]);
        s.update('more', d => void put(d, line(d.levels[0]!.id, [P(2, -H - R, 0.5), P(8 + H + R, -H - R, 0.5), P(8 + H + R, 3, 0.5)], {id: 'out', diameter: D})));
        pull(s, pt(8, 0), pt(8.6, -0.8));
        const d = s.doc, n = wall(d, pt(0, 0), pt(8.6, -0.8)), e = wall(d, pt(8.6, -0.8), pt(8, 6));
        for (const [id, want] of [['l', deep], ['out', R]] as const) {
            const [a, b, c] = d.lines[id]!.points as [LinePoint, LinePoint, LinePoint];
            for (const [w, p] of [[n, a], [n, b], [e, b], [e, c]] as const) expect(off(w, p), id).toBeCloseTo(want, 3);
        }
        expect(laidOf(d, d.lines['l']!)).toBe('in');
    });
    it('keeps an upright piece upright, and a cable beside a door beside the door', () => {
        const d = house(), w = north(d), from = dist(w.a, pt(0, 0)) < 0.01 ? 2 : 6;
        d.openings['door'] = {id: 'door', wallId: w.id, ...openingDefaults('door'), pos: from};
        const width = d.openings['door'].width, x = 2 + width / 2 + 0.12, s = laid([P(x, H + R, 2.3), P(x, H + R, 1.05)], {}, d);
        for (const to of [pt(8, -1), pt(9, -1)]) {
            pull(s, Object.values(s.doc.walls).find(v => v.id === w.id)!.a.x > 1 ? s.doc.walls[w.id]!.a : s.doc.walls[w.id]!.b, to);
            const n = s.doc.walls[w.id]!, o = s.doc.openings['door']!, [a, b] = s.doc.lines['l']!.points as [LinePoint, LinePoint];
            expect([a.x, a.y]).toEqual([b.x, b.y]);
            expect([a.z, b.z]).toEqual([2.3, 1.05]);
            expect(off(n, a)).toBeCloseTo(R, 3);
            expect(dist(add(n.a, mul(norm(sub(n.b, n.a)), o.pos)), a)).toBeCloseTo(Math.hypot(width / 2 + 0.12, H + R), 3);
        }
    });
    it('puts a corner into a line that ran straight over a joint of two walls, and takes it out with the undo', () => {
        const d = emptyHome(), l = d.levels[0]!.id;
        addWallChain(d, l, [pt(0, 0), pt(8, 0)], {thickness: 0.2});
        splitWall(d, Object.keys(d.walls)[0]!, 4);
        const s = laid([P(1, H + R, 1), P(7, H + R, 2)], {}, d), old = lineLength(s.doc.lines['l']!);
        pull(s, pt(4, 0), pt(4, -1));
        const p = s.doc.lines['l']!.points, [v, w] = [wall(s.doc, pt(0, 0), pt(4, -1)), wall(s.doc, pt(4, -1), pt(8, 0))];
        expect(p).toHaveLength(3);
        for (const [x, q] of [[v, p[0]!], [v, p[1]!], [w, p[1]!], [w, p[2]!]] as const) expect(off(x, q)).toBeCloseTo(R, 3);
        expect(p[1]!.z).toBeCloseTo(1.5, 2);
        s.undo();
        expect(s.doc.lines['l']!.points).toHaveLength(2);
        expect(lineLength(s.doc.lines['l']!)).toBe(old);
    });
});

describe('a wall that is moved, gets longer or another thickness', () => {
    it('moves with the wall, and on the walls beside it the next piece grows', () => {
        const s = laid([P(1, H + R, 1), P(8 - H - R, H + R, 1), P(8 - H - R, 3, 1)]), n = north(s.doc);
        s.update('move', d => void moveWallLine(d, [n.id], n.b.x > n.a.x ? 0.5 : -0.5));
        expect(xyz(s)).toEqual(near([[1, H + R - 0.5, 1], [8 - H - R, H + R - 0.5, 1], [8 - H - R, 3, 1]]));
    });
    it('stays where it is in the world when its wall only gets longer, as the windows do, and is pushed no further than into the corner', () => {
        const s = laid([P(7, H + R, 1), P(7, H + R, 2)]), e = east(s.doc), out = e.b.y > e.a.y ? 1 : -1;
        s.update('longer', d => void moveWallLine(d, [e.id], out));
        expect(xyz(s)).toEqual([[7, H + R, 1], [7, H + R, 2]]);
        s.update('shorter', d => void moveWallLine(d, [e.id], -2.5 * out));
        expect(xyz(s)).toEqual(near([[6.5 - H - R, H + R, 1], [6.5 - H - R, H + R, 2]]));
    });
    it('keeps its distance from the face of a thicker wall, the outer one and the partition', () => {
        const s = laid([P(5 - 0.05 - R, 2, 1), P(5 - 0.05 - R, H + R, 1), P(H + R, H + R, 1)]);
        s.update('thick', d => setThickness(d, wall(d, pt(5, 0), pt(5, 6)).id, 0.3));
        expect(xyz(s)).toEqual(near([[5 - 0.15 - R, 2, 1], [5 - 0.15 - R, H + R, 1], [H + R, H + R, 1]]));
        // the outer wall grows inwards
        const id = north(s.doc).id;
        s.update('thick', d => setThickness(d, id, 0.3));
        expect(xyz(s)).toEqual(near([[5 - 0.15 - R, 2, 1], [5 - 0.15 - R, H + R + 0.1, 1], [H + R, H + R + 0.1, 1]]));
    });
    it('leaves alone what is on no wall, what is locked and what was put elsewhere in the same step', () => {
        const d = house(), l = d.levels[0]!.id, n = north(d), by = n.b.x > n.a.x ? 0.5 : -0.5;
        put(d, line(l, [P(2, 2, 1), P(3, 3, 1)], {id: 'free', diameter: D}), line(l, [P(1, H + R, 1), P(2, H + R, 1)], {id: 'locked', diameter: D, locked: true}), line(l, [P(1, H + R, 1), P(2, H + R, 1)], {id: 'put', diameter: D}));
        const s = open(d);
        s.update('move', x => { moveWallLine(x, [n.id], by); x.lines['put']!.points = [P(1, 1, 1), P(2, 1, 1)]; });
        expect([xyz(s, 'free'), xyz(s, 'locked'), xyz(s, 'put')]).toEqual([[[2, 2, 1], [3, 3, 1]], [[1, H + R, 1], [2, H + R, 1]], [[1, 1, 1], [2, 1, 1]]]);
        // selected together with its wall it does not go twice
        const t = laid([P(1, H + R, 1), P(2, H + R, 1)]);
        t.update('both', x => translate(x, [{kind: 'wall', id: north(x).id}, {kind: 'line', id: 'l'}], {x: 0, y: -0.4}));
        expect(xyz(t)).toEqual(near([[1, H + R - 0.4, 1], [2, H + R - 0.4, 1]]));
    });
    it('of a line through several walls only what is on the changed one moves', () => {
        const s = laid([P(2, H + R, 2), P(2, 3, 2), P(5 - 0.05 - R, 3, 2), P(5 + 0.05 + R, 3, 2), P(8 - H - R, 3, 2)]), w = wall(s.doc, pt(5, 0), pt(5, 6));
        s.update('move', d => void moveWallLine(d, [w.id], w.b.y > w.a.y ? 0.5 : -0.5));
        expect(xyz(s)).toEqual(near([[2, H + R, 2], [2, 3, 2], [5.45 - R, 3, 2], [5.55 + R, 3, 2], [8 - H - R, 3, 2]]));
    });
    it('stays when its wall is cut, joined or deleted, and goes with a house that is turned', () => {
        const points = [P(1, H + R, 1), P(7, H + R, 1)], s = laid(points), id = north(s.doc).id;
        s.update('cut', d => void splitWall(d, id, 3));
        expect(xyz(s)).toEqual(points.map(p => [p.x, p.y, p.z]));
        s.update('join', d => void mergeCollinear(d, Object.keys(d.walls)));
        expect(xyz(s)).toEqual(points.map(p => [p.x, p.y, p.z]));
        const w = s.doc.walls[id]!, along = s.doc.lines['l']!.points.map(p => dist(w.a, p));
        s.update('turn', d => turn(d, Object.keys(d.walls).map(v => ({kind: 'wall', id: v})), 30));
        const now = s.doc.walls[id]!, p = s.doc.lines['l']!.points;
        p.forEach((q, i) => { expect(off(now, q)).toBeCloseTo(R, 3); expect(dist(now.a, q)).toBeCloseTo(along[i]!, 3); });
        s.update('gone', d => void remove(d, [{kind: 'wall', id}]));
        expect(s.doc.lines['l']!.points).toEqual(p);
    });
    it('goes along on a wall that is bent, and when a bent wall is pulled', () => {
        const d = emptyHome(), l = d.levels[0]!.id;
        addWallChain(d, l, [pt(0, 0), pt(6, 0)], {thickness: 0.2});
        const id = Object.keys(d.walls)[0]!, s = laid([P(3, H + R, 1), P(3, H + R, 2)], {}, d);
        s.update('bend', x => { x.walls[id]!.sagitta = 1; });
        for (let i = 0; i < 2; i++) {
            const at = faceOf(s.doc, l, s.doc.lines['l']!.points[0]!, D);
            expect(at?.off).toBe(R);
            if (!i) expect(Math.abs(s.doc.lines['l']!.points[0]!.y)).toBeGreaterThan(0.8);
            s.update('pull', x => void moveCorner(x, {wallId: id, end: 'b'}, pt(6.5, 1), {mode: 'free'}));
        }
    });
});

describe('the height of a storey', () => {
    it('takes along what is within 30 cm of the ceiling; everything else keeps its height over the floor', () => {
        const s = laid([P(H + R, 3, 0.3), P(H + R, 3, 2.3), P(H + R, H + R, 2.3), P(4, H + R, 2.3), P(4, H + R, 1.05)]), l = s.doc.levels[0]!.id;
        s.update('higher', d => setLevelHeight(d, l, 2.8));
        expect(s.doc.lines['l']!.points.map(p => p.z)).toEqual([0.3, 2.6, 2.6, 2.6, 1.05]);
        s.update('back', d => setFloorToFloor(d, l, 2.5 + (s.doc.levels[0]!.slab || 0.25)));
        expect(s.doc.lines['l']!.points.map(p => p.x)).toEqual([H + R, H + R, H + R, 4, 4]);
        const t = laid([P(2, H + R, 2.15), P(4, H + R, 2.15)]);
        t.update('higher', d => setLevelHeight(d, d.levels[0]!.id, 2.8));
        expect(t.doc.lines['l']!.points.map(p => p.z)).toEqual([2.15, 2.15]);
    });
    it('an upright piece goes to a device that keeps its height, and a riser reaches the storey above as before', () => {
        portType('follow-box');
        const d = house(), l = d.levels[0]!.id;
        d.levels.push(newLevel('oben', 2.75));
        addWallChain(d, d.levels[1]!.id, [pt(0, 0), pt(8, 0), pt(8, 6), pt(0, 6), pt(0, 0)], {thickness: 0.2});
        put(d, thing(l, 'follow-box', 2, 0.2, {id: 'box', elevation: 2}));
        const port = P(2.2, 0.2, 2.3), s = laid([port, P(4, 0.2, 2.3), P(4, H + R, 2.3), P(4, H + R, 3.05)], {from: {item: 'box', port: 'out'}}, d);
        s.update('higher', x => setLevelHeight(x, l, 2.9));
        expect(xyz(s)).toEqual(near([[2.2, 0.2, 2.3], [2.2, 0.2, 2.7], [4, 0.2, 2.7], [4, H + R, 2.7], [4, H + R, 3.45]]));
    });
    it('under a slope it stays on the slope, when the roof gets steeper and when the wall is pulled', () => {
        const d = emptyHome();
        addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}, {full: 1, knee: 0.8, roof: 'gable', pitch: 40});
        const l = d.levels.at(-1)!.id, long = Object.values(d.walls).filter(w => w.levelId === l && Math.abs(w.a.y - w.b.y) < 0.01), y = Math.min(...long.map(w => w.a.y)) + 1, z = overheadAt(d, l, pt(4, y), R);
        expect(z).not.toBeNull();
        const s = open(put(d, line(l, [P(4, y, z!), P(7, y, z!)], {id: 'l', diameter: D}))), roof = Object.keys(d.roofs)[0]!;
        expect(z!).toBeLessThan(d.levels.at(-1)!.height);
        s.update('steeper', x => setPitch(x, roof, 44));
        for (const p of s.doc.lines['l']!.points) expect(p.z).toBeCloseTo(overheadAt(s.doc, l, p, R)!, 3);
        expect(s.doc.lines['l']!.points[0]!.z).not.toBeCloseTo(z!, 2);
    });
});

describe('a drag', () => {
    it('is one step, is shown on the way, and ends as if it had been done at once', () => {
        const points = [P(1, H + R, 1), P(8 - H - R, H + R, 1), P(8 - H - R, 3, 1)], s = laid(points), once = laid(points), before = s.doc, n = north(s.doc);
        const go = (d: HomeDoc, y: number): void => void moveCorner(d, {wallId: n.id, end: endAt(n, pt(8, 0))}, pt(8, y), {mode: 'free'});
        s.begin('pull');
        for (let i = 1; i <= 20; i++) {
            s.preview(d => go(d, -i / 20));
            expect(off(s.doc.walls[n.id]!, s.doc.lines['l']!.points[0]!)).toBeCloseTo(R, 3);
        }
        s.commit();
        const other = wall(once.doc, pt(0, 0), pt(8, 0));
        once.update('pull', d => void moveCorner(d, {wallId: other.id, end: endAt(other, pt(8, 0))}, pt(8, -1), {mode: 'free'}));
        expect(xyz(s)).toEqual(xyz(once));
        s.undo();
        expect(s.doc).toBe(before);
    });
    it('holds for what is tried on a copy and taken over afterwards', () => {
        const s = laid([P(1, H + R, 1), P(7, H + R, 1)]), n = north(s.doc), next = s.derive(s.doc, d => void moveWallLine(d, [n.id], 0.3));
        s.adopt('all', next);
        expect(s.doc.lines).toEqual(next.lines);
        expect(off(s.doc.walls[n.id]!, s.doc.lines['l']!.points[0]!)).toBeCloseTo(R, 3);
    });
});

it('whatever is done to the walls, what was on a face is on it', () => {
    const roll = rng(7), ids = (d: HomeDoc): Id[] => Object.keys(d.walls);
    for (let round = 0; round < 60; round++) {
        const s = open(house()), l = s.doc.levels[0]!.id, want: {id: Id; wall: Id; side: number}[] = [];
        s.update('lines', d => {
            for (const w of Object.values(d.walls)) for (const side of [1, -1]) {
                const e = norm(sub(w.b, w.a)), at = (t: number): Pt => add(add(w.a, mul(e, t * dist(w.a, w.b))), mul(leftOf(e), side * (w.thickness / 2 + R))), [p, q] = [at(0.3), at(0.7)], id = `${w.id}${side}`;
                put(d, line(l, [P(p.x, p.y, 1), P(q.x, q.y, 1)], {id, diameter: D}));
                want.push({id, wall: w.id, side});
            }
        });
        for (let k = 0; k < 4; k++) {
            const id = ids(s.doc)[Math.floor(roll() * ids(s.doc).length)]!, w = s.doc.walls[id]!, kind = Math.floor(roll() * 3);
            s.update('step', d => {
                if (kind === 0) moveWallLine(d, [id], roll() * 2 - 1);
                else if (kind === 1) moveCorner(d, {wallId: id, end: 'a'}, add(w.a, pt(roll() - 0.5, roll() - 0.5)), {mode: 'free'});
                else setThickness(d, id, 0.1 + roll() * 0.3);
            });
            for (const x of want) {
                const v = s.doc.walls[x.wall]!, e = norm(sub(v.b, v.a));
                for (const p of s.doc.lines[x.id]!.points) expect(dot(sub(p, v.a), leftOf(e)) * x.side - v.thickness / 2, `${round}.${k} ${kind}`).toBeCloseTo(R, 3);
            }
        }
    }
});
