// A window of the attic in a roof that belongs to the storey below: where it is told, drawn, taken, and how its opening goes through.
import {expect, test} from 'vitest';
import {HouseBuilder} from '../src/build/house.ts';
import {roofParts} from '../src/build/roofs.ts';
import {poseOf} from '../src/build/motion.ts';
import {windowStorey} from '../src/geom/roof-storeys.ts';
import {planeAt, roofSurfaces, roofWindowFrame} from '../src/geom/roof.ts';
import type {MeshData} from '../src/geom/mesh.ts';
import {area} from '../src/geom/vec.ts';
import {levelIdOf, measuresOf} from '../src/model/commands/index.ts';
import type {HomeDoc, RoofWindow} from '../src/model/types.ts';
import {planScene, shapeOf} from '../src/plan2d/scene.ts';
import {pickAll} from '../src/plan2d/pick.ts';
import {onRoofBody} from '../src/tools/roof-handles.ts';
import {slopeAt} from '../src/tools/onroof.ts';
import {loft} from './attic-kit.ts';

const FLOOR = 2.62;
function meshArea({positions: P, indices: I}: MeshData): number {
    let sum = 0;
    for (let i = 0; i < I.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map(k => [0, 1, 2].map(j => P[I[i + k]! * 3 + j]!)) as [number[], number[], number[]], u = b.map((v, j) => v - a[j]!), v = c.map((w, j) => w - a[j]!);
        sum += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
    }
    return sum;
}
function withWindow(more: Partial<RoofWindow> = {}): {doc: HomeDoc; x: RoofWindow} {
    const doc = loft(), s = slopeAt(doc, {x: 5, y: 3})!, x: RoofWindow = {id: 'w', roofId: s.roof.id, edge: s.edge, along: s.along, sill: FLOOR + 0.6, width: 0.6, height: 0.9, reveal: 'square', ...more};
    doc.roofWindows = {w: x};
    return {doc, x};
}
const ref = {kind: 'roofWindow', id: 'w'} as const;

test('it belongs to the storey it lights: its sill is told and typed above the floor there', () => {
    const {doc, x} = withWindow(), [, upper, attic] = doc.levels;
    expect(windowStorey(doc, x)).toMatchObject({level: {id: attic!.id}, up: FLOOR});
    expect(levelIdOf(doc, ref)).toBe(attic!.id);
    const sill = measuresOf(doc, ref).find(m => m.id === 'sill')!;
    expect(sill.value).toBeCloseTo(0.6, 4);
    sill.set!(doc, 1);
    expect(x.sill).toBeCloseTo(FLOOR + 1, 4);
    x.sill = 0.4;
    expect(levelIdOf(doc, ref)).toBe(upper!.id);
    expect(measuresOf(doc, ref).find(m => m.id === 'sill')!.value).toBeCloseTo(0.4, 4);
});

test('it is drawn and taken on the plan of the attic and on that of its roof, not on others', () => {
    const {doc, x} = withWindow(), rect = roofWindowFrame(x, doc.roofs[x.roofId]!, doc.levels[1]!.elevation)!.rect, p = {x: (rect[0]!.x + rect[2]!.x) / 2, y: (rect[0]!.y + rect[2]!.y) / 2};
    for (const [i, there] of [[0, false], [1, true], [2, true]] as const) {
        const levelId = doc.levels[i]!.id;
        expect(shapeOf(doc, levelId, ref) !== null, `storey ${i}`).toBe(there);
        expect(JSON.stringify(planScene(doc, levelId, {roof: true, floors: false} as never).nodes).includes('roofWindow:w')).toBe(there);
        expect(pickAll(doc, levelId, p, {tolerance: 0.05, selection: [], roof: true} as never).some(r => r.id === 'w')).toBe(there);
    }
    // its body stands above the floor of the attic
    const body = onRoofBody(doc, ref)!;
    expect(body.elevation).toBeGreaterThan(0.6);
    expect(body.elevation).toBeLessThan(1);
});

test('square through the slope, level above and plumb below, or plumb: the sill is where it opens into the room', () => {
    for (const reveal of ['square', 'flared', undefined] as const) {
        const {doc, x} = withWindow(reveal ? {reveal} : {});
        if (!reveal) delete x.reveal;
        const own = doc.levels[1]!.elevation, f = roofWindowFrame(x, doc.roofs[x.roofId]!, own)!, z = f.inner.map(p => planeAt(f.plane, p) - own);
        expect(f.moved).toBe(false);
        expect(z[0]).toBeCloseTo(x.sill, 6);
        const pitch = Math.atan(f.m), t = doc.roofs[x.roofId]!.thickness, flat = (p: typeof f.rect) => Math.hypot(p[3]!.x - p[0]!.x, p[3]!.y - p[0]!.y);
        expect(flat(f.rect)).toBeCloseTo(0.9 * Math.cos(pitch), 6);
        const between = Math.hypot(f.inner[0]!.x - f.rect[0]!.x, f.inner[0]!.y - f.rect[0]!.y), top = planeAt(f.plane, f.rect[2]!) + t / Math.cos(pitch) - own;
        expect(between).toBeCloseTo(reveal === 'square' ? t * Math.sin(pitch) : 0, 6);
        if (reveal === 'flared') expect(z[2]).toBeCloseTo(top, 6);
        else expect(flat(f.inner)).toBeCloseTo(flat(f.rect), 6);
        // and the inside of the roof has just that hole
        const without = {...doc, roofWindows: {}}, sum = (d: HomeDoc) => roofSurfaces(d).under.reduce((s, q) => s + q.regions.reduce((a, r) => a + area(r.outer) - r.holes.reduce((b, h) => b + area(h), 0), 0), 0);
        expect(sum(without) - sum(doc)).toBeCloseTo(area(f.inner), 4);
    }
});

test('one sees it in the room: the sloped ceiling has the same hole, a flat one has none', () => {
    const {doc, x} = withWindow({sill: FLOOR + 1.45}), f = roofWindowFrame(x, doc.roofs[x.roofId]!, doc.levels[1]!.elevation)!, slope = Math.sqrt(1 + f.m * f.m);
    const ceilings = (d: HomeDoc) => new HouseBuilder().build(d).parts.filter(p => p.role === 'ceiling' && p.key.startsWith('room:')).reduce((s, p) => s + meshArea(p.mesh), 0);
    expect(ceilings({...doc, roofWindows: {}}) - ceilings(doc)).toBeCloseTo(area(f.inner) * slope, 2);
});

test('a hatch has one pane that opens outwards wherever it hangs', () => {
    for (const hinge of ['top', 'left', 'right'] as const) for (const y of [3, 6]) {
        const {doc} = withWindow({type: 'hatch', open: 1, ...(hinge === 'top' ? {} : {hinge})}), s = slopeAt(doc, {x: 5, y})!;
        Object.assign(doc.roofWindows.w!, {edge: s.edge, roofId: s.roof.id, along: s.along});
        const parts = roofParts(doc).filter(p => p.ref.id === 'w'), glass = parts.find(p => p.role === 'glass')!;
        expect(parts).toHaveLength(4);
        const f = roofWindowFrame(doc.roofWindows.w!, doc.roofs[s.roof.id]!, 0)!, out = [-f.n.x * f.m, 1, -f.n.y * f.m], l = Math.hypot(...out);
        const far = (state: number) => {
            const q = poseOf(glass, state), [cx, sx, cy, sy] = [Math.cos(q.rotationX), Math.sin(q.rotationX), Math.cos(q.rotationY), Math.sin(q.rotationY)], P = q.mesh.positions, all: number[] = [];
            for (let i = 0; i < P.length; i += 3) {
                const z = P[i + 1]! * sx + P[i + 2]! * cx, w = [P[i]! * cy + z * sy + q.position[0], P[i + 1]! * cx - P[i + 2]! * sx + q.position[1], -P[i]! * sy + z * cy + q.position[2]];
                all.push((w[0]! * out[0]! + w[1]! * out[1]! + w[2]! * out[2]!) / l);
            }
            return [Math.min(...all), Math.max(...all)] as const;
        };
        const [shut, open] = [far(0), far(1)];
        expect(shut[1] - shut[0], hinge).toBeLessThan(0.01);
        expect(open[1] - shut[1], `${hinge} ${y}`).toBeGreaterThan(0.4);
        expect(open[0]).toBeGreaterThan(shut[0] - 0.05);
    }
});
