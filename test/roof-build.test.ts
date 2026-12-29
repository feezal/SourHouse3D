import {expect, test} from 'vitest';
import type {Dormer, HomeDoc, Pt, Roof} from '../src/model/types.ts';
import {emptyHome} from '../src/model/doc.ts';
import {area} from '../src/geom/vec.ts';
import {type RoofKind, dormerDefaults, dormerFrame, dormerPitch, faceLines, roofCover, roofLines, roofPreset, roofSurfaces, roofWindowDefaults, roofWindowFrame} from '../src/geom/roof.ts';
import {downpipeParts, roofParts} from '../src/build/roofs.ts';
import type {MeshData} from '../src/geom/mesh.ts';
import {inRegion} from '../src/geom/clip.ts';
import type {Part} from '../src/build/types.ts';
import {poseOf} from '../src/build/motion.ts';

const T = (deg: number): number => Math.tan((deg * Math.PI) / 180);
const rect = (w: number, d: number, x = 0, y = 0): Pt[] => [{x, y}, {x: x + w, y}, {x: x + w, y: y + d}, {x, y: y + d}];
let seq = 0;
function roof(footprint: Pt[], kind: RoofKind, more: Partial<Roof> = {}, options = {}): Roof {
    return {
        id: `roof-${seq++}`, levelId: 'l0', footprint, eave: 0.75, thickness: 0.3, overhang: 0.5, overhangGable: 0.3,
        covering: {material: 'roof-tiles'}, ...roofPreset(kind, footprint, options), ...more,
    };
}
function house(...roofs: Roof[]): HomeDoc {
    const doc = emptyHome('t');
    doc.levels[0]!.id = 'l0';
    for (const r of roofs) doc.roofs[r.id] = r;
    return doc;
}
/** surface area of a mesh, and how much of it looks up */
function meshArea(m: MeshData): {total: number; up: number} {
    let total = 0, up = 0;
    const p = m.positions;
    for (let i = 0; i < m.indices.length; i += 3) {
        const a = m.indices[i]! * 3, b = m.indices[i + 1]! * 3, c = m.indices[i + 2]! * 3;
        const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!;
        const vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const s = Math.hypot(nx, ny, nz) / 2;
        total += s;
        if (ny > 0) up += s;
    }
    return {total, up};
}

test('Satteldach as parts: covering and lining have the areas of the slopes, tiles run level', () => {
    const r = roof(rect(10, 8), 'gable');
    const parts = roofParts(house(r));
    const faces = parts.filter(p => p.ref.part?.startsWith('face:'));
    expect(faces.map(p => p.ref.part).sort()).toEqual(['face:0', 'face:2']);
    // each slope: (10 + 2 × 0.3) long, from the overhang to the ridge of the upper surface
    const cos = Math.cos((38 * Math.PI) / 180);
    for (const f of faces) {
        const a = meshArea(f.mesh);
        expect(a.total).toBeCloseTo(10.6 * (4.5 / cos), 4);
        expect(a.up).toBeCloseTo(a.total, 6);
        // v is the way up the slope: the same along the eave, 0 there
        const {positions: p, uvs} = f.mesh;
        let low = Infinity;
        for (let i = 0; i < p.length / 3; i++) low = Math.min(low, p[i * 3 + 1]!);
        for (let i = 0; i < p.length / 3; i++) expect(uvs[i * 2 + 1]!).toBeCloseTo((p[i * 3 + 1]! - low) / Math.sin((38 * Math.PI) / 180), 4);
    }
    // the upper surface lies the thickness above the underside, measured square to the slope
    const top = Math.max(...faces.flatMap(f => Array.from(f.mesh.positions).filter((_, i) => i % 3 === 1)));
    expect(top).toBeCloseTo(0.75 + 4 * T(38) + 0.3 / cos, 5);
    const lining = parts.find(p => p.role === 'roof-lining')!;
    expect(meshArea(lining.mesh).total).toBeCloseTo(2 * 10.6 * (4.5 / cos), 4);
    expect(meshArea(lining.mesh).up).toBeCloseTo(0, 6);
    expect(parts.some(p => p.ref.part === 'gutter')).toBe(true);
    expect(parts.some(p => p.ref.part === 'ridge')).toBe(true);
    expect(parts.every(p => p.key.startsWith('roof:' + r.id))).toBe(true);
    expect(new Set(parts.map(p => p.key)).size).toBe(parts.length);
});

test('lines of a hip roof and of an L', () => {
    const count = (r: Roof): Record<string, number> => {
        const c: Record<string, number> = {};
        for (const l of roofLines(r, 0)) c[l.kind] = (c[l.kind] ?? 0) + 1;
        return c;
    };
    expect(count(roof(rect(10, 8), 'hip'))).toEqual({ridge: 1, hip: 4, eave: 4});
    expect(count(roof(rect(10, 8), 'gable'))).toEqual({ridge: 1, eave: 2, verge: 4});
    expect(count(roof(rect(10, 8), 'mansard'))).toMatchObject({ridge: 1, break: 2, eave: 2});
    const L: Pt[] = [{x: 0, y: 0}, {x: 12, y: 0}, {x: 12, y: 5}, {x: 5, y: 5}, {x: 5, y: 10}, {x: 0, y: 10}];
    expect(count(roof(L, 'gable'))).toEqual({ridge: 2, hip: 1, valley: 1, eave: 4, verge: 4});
});

test('a cross gable cuts the main roof and is cut by it: nothing is covered twice', () => {
    const main = roof(rect(12, 8), 'gable'), cross = roof(rect(4, 6, 4, 4), 'gable', {}, {gables: [0, 2]});
    const s = roofSurfaces(house(main, cross));
    const plan = (id: string): number => s.top.filter(f => f.body.owner.id === id).reduce((sum, f) => sum + f.regions.reduce((t, r) => t + area(r.outer) - r.holes.reduce((h, q) => h + area(q), 0), 0), 0);
    // alone the main roof covers (12 + 0.6) × (8 + 1); the cross gable takes a piece out of it
    expect(plan(main.id)).toBeLessThan(12.6 * 9 - 4);
    expect(plan(main.id)).toBeGreaterThan(12.6 * 9 - 4 * 4.5);
    expect(plan(cross.id)).toBeLessThan(5 * 6.6);
    expect(roofParts(house(main, cross)).length).toBeGreaterThan(8);
});

test('dormers: the room gains the headroom, the roof gets a hole, there are walls and a window', () => {
    const main = roof(rect(14, 9), 'gable', {eave: 1}, {pitch: 42});
    const doc = house(main);
    const before = roofCover(doc, 'l0');
    const at = {x: 5, y: 9 - 1.2};
    expect(before.at(at)).toBeCloseTo(1 + 1.2 * T(42), 6);
    for (const kind of ['gable', 'shed', 'flat', 'hip'] as const) {
        const d: Dormer = {id: 'd-' + kind, roofId: main.id, edge: 2, along: 9, setback: 0.3, width: 1.6, eave: 2.6, kind, pitch: kind === 'shed' ? 12 : 35, window: {width: 1, height: 1, sashes: 1}};
        const withDormer = {...doc, dormers: {[d.id]: d}};
        const cover = roofCover(withDormer, 'l0');
        // edge 2 runs from x = 14 to x = 0: 9 m along it is x = 5; behind the front wall the dormer's eave height
        const h = cover.at({x: kind === 'gable' || kind === 'hip' ? 5.6 : 5, y: 9 - 0.5})!;
        // under its front wall the big roof is what is above: the outer wall below must not rise behind the window
        expect(cover.at({x: 5, y: 9 - 0.37})).toBeCloseTo(1 + 0.37 * T(42), 6);
        expect(h, kind).toBeGreaterThanOrEqual(2.6 - 1e-6);
        expect(cover.cells.some(c => c.dormerId === d.id)).toBe(true);
        // beside the dormer nothing changes
        expect(cover.at({x: 2, y: 9 - 1.2})).toBeCloseTo(1 + 1.2 * T(42), 6);
        const parts = roofParts(withDormer);
        expect(parts.filter(p => p.ref.kind === 'dormer' && p.role === 'roof').length, kind).toBeGreaterThan(0);
        expect(parts.some(p => p.ref.kind === 'dormer' && p.role === 'wall')).toBe(true);
        expect(parts.some(p => p.ref.kind === 'dormer' && p.role === 'glass'), kind).toBe(true);
        const barred = {...doc, dormers: {[d.id]: {...d, window: {...d.window!, panes: [2, 3] as [number, number]}}}};
        expect(roofParts(barred).filter(p => p.ref.kind === 'dormer' && p.key.endsWith('-bars')), kind).toHaveLength(1);
        expect(new Set(parts.map(p => p.key)).size).toBe(parts.length);
        const plain = meshArea(roofParts(doc).find(p => p.ref.part === 'face:2')!.mesh).total;
        expect(meshArea(parts.find(p => p.ref.kind === 'roof' && p.ref.part === 'face:2')!.mesh).total).toBeLessThan(plain - 0.5);
    }
});

test('roof windows: a hole through covering and lining, frame, glass and shaft', () => {
    const main = roof(rect(10, 8), 'gable');
    const doc = house(main);
    const withWindow = {...doc, roofWindows: {w: {id: 'w', roofId: main.id, edge: 0, along: 5, sill: 1.6, width: 0.78, height: 1.4}}};
    const cos = Math.cos((38 * Math.PI) / 180);
    const face = (d: HomeDoc): number => meshArea(roofParts(d).find(p => p.ref.part === 'face:0')!.mesh).total;
    expect(face(doc) - face(withWindow)).toBeCloseTo(0.78 * 1.4, 4);
    const lining = (d: HomeDoc): number => meshArea(roofParts(d).find(p => p.role === 'roof-lining' && p.ref.kind === 'roof')!.mesh).total;
    expect(lining(doc) - lining(withWindow)).toBeCloseTo(0.78 * 1.4, 4);
    const parts = roofParts(withWindow).filter(p => p.ref.kind === 'roofWindow');
    expect(parts.map(p => p.role).sort()).toEqual(['frame', 'glass', 'leaf', 'roof-lining']);
    // the glass lies on the upper surface at the height the sill says
    const glass = parts.find(p => p.role === 'glass')!;
    const ys = placed(glass).map(p => p[1]);
    expect(Math.min(...ys)).toBeGreaterThan(1.6 + 0.3 / cos - 0.1);
    expect(Math.min(...ys)).toBeLessThan(1.6 + 0.3 / cos + 0.2);
});

test('fast enough to follow a drag', () => {
    const L: Pt[] = [{x: 0, y: 0}, {x: 12, y: 0}, {x: 12, y: 5}, {x: 5, y: 5}, {x: 5, y: 10}, {x: 0, y: 10}];
    // the best of the steps: a busy machine makes single ones slow
    let best = Infinity;
    for (let i = 0; i < 20; i++) {
        const t0 = performance.now();
        const main = roof(L.map(p => ({x: p.x + i * 0.01, y: p.y})), 'gable'), cross = roof(rect(4, 6, 6, -2 + i * 0.01), 'gable');
        const doc = house(main, cross);
        doc.dormers.d = {id: 'd', roofId: main.id, edge: 0, along: 2, setback: 0.3, width: 1.6, eave: 2.4, kind: 'gable', pitch: 35};
        roofCover(doc, 'l0');
        roofParts(doc);
        best = Math.min(best, performance.now() - t0);
    }
    expect(best).toBeLessThan(16);
});

test('a new dormer and a new roof window are real ones on any roof', () => {
    for (const [fp, kind, eave, pitch] of [[rect(10, 8), 'gable', 0.75, 38], [rect(14, 9).toReversed(), 'gable', 1, 45], [rect(8, 6), 'hip', 0.3, 30], [rect(10, 9), 'mansard', 0, 30]] as const) {
        const main = roof([...fp], kind, {eave}, {pitch});
        const edge = main.edges.findIndex(e => e.type === 'slope');
        for (const dk of ['gable', 'shed', 'flat', 'hip'] as const) {
            const d = dormerDefaults(main, edge, 4, dk)!;
            const doc = {...house(main), dormers: {d: {...d, id: 'd'}}};
            const walls = roofParts(doc).find(p => p.ref.kind === 'dormer' && p.role === 'wall');
            expect(walls, `${kind} ${dk}`).toBeDefined();
            // the front stands at least 40 cm out of the tiles
            const ys = Array.from(walls!.mesh.positions).filter((_, i) => i % 3 === 1);
            expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.4 + main.thickness);
            expect(roofCover(doc, 'l0').cells.some(c => c.dormerId === 'd')).toBe(true);
        }
        const w = roofWindowDefaults(main, edge, 4)!;
        const parts = roofParts({...house(main), roofWindows: {w: {...w, id: 'w'}}});
        expect(parts.filter(p => p.ref.kind === 'roofWindow').length).toBe(4);
    }
    expect(dormerDefaults(roof(rect(10, 8), 'gable'), 1, 4)).toBeNull();
});

test('inside a dormer the walls are lining, and its window takes a frame colour', () => {
    const main = roof(rect(14, 9), 'gable', {eave: 1, lining: {material: 'paint', color: '#eeeeee'}}, {pitch: 42});
    const d = {...dormerDefaults(main, 2, 7, 'shed')!, id: 'd', cheeks: {material: 'wood'}};
    d.window = {...d.window!, frameColor: '#3f4448'};
    const parts = roofParts({...house(main), dormers: {d}}).filter(p => p.ref.kind === 'dormer');
    const inside = parts.find(p => p.ref.part === 'inside')!, outside = parts.find(p => p.ref.part === 'cheeks')!;
    expect(inside.finish).toEqual({material: 'paint', color: '#eeeeee'});
    expect(outside.finish).toEqual({material: 'wood'});
    // the inside faces are about as large as the outside ones
    expect(meshArea(inside.mesh).total).toBeGreaterThan(1);
    expect(parts.filter(p => p.role === 'frame').every(p => p.finish.color === '#3f4448')).toBe(true);
});

/** the points of a part where its pose puts them (three.js: turn about x first, then about y, then move) */
function placed(part: Part, state?: number): [number, number, number][] {
    const pose = poseOf(part, state), out: [number, number, number][] = [];
    const cx = Math.cos(pose.rotationX), sx = Math.sin(pose.rotationX), cy = Math.cos(pose.rotationY), sy = Math.sin(pose.rotationY);
    const p = pose.mesh.positions;
    for (let i = 0; i < p.length; i += 3) {
        const x = p[i]!, y = p[i + 1]! * cx - p[i + 2]! * sx, z = p[i + 1]! * sx + p[i + 2]! * cx;
        out.push(part.node ? [pose.position[0] + x * cy + z * sy, pose.position[1] + y, pose.position[2] - x * sy + z * cy] : [x, p[i + 1]!, p[i + 2]!]);
    }
    return out;
}

test('a roof window swings open about its middle and its shutter rolls up, on every side of the house', () => {
    const main = roof(rect(10, 8), 'hip', {}, {pitch: 40});
    const cos = Math.cos((40 * Math.PI) / 180), tan = T(40);
    for (let edge = 0; edge < 4; edge++) {
        const w = {...roofWindowDefaults(main, edge, 4)!, id: 'w', open: 0, shutter: {kind: 'roller' as const, closed: 1}};
        const parts = roofParts({...house(main), roofWindows: {w}}).filter(p => p.ref.kind === 'roofWindow');
        expect(parts.map(p => p.key.split(':')[2]).sort()).toEqual(['frame', 'leaf1', 'leaf1-glass', 'shaft', 'shutter', 'shutter-box']);
        // height above the upper surface of the roof: by the distance from the footprint edge
        const a = main.footprint[edge]!, b = main.footprint[(edge + 1) % 4]!, l = Math.hypot(b.x - a.x, b.y - a.y);
        const above = (p: [number, number, number]): number => {
            const inwards = (-(b.y - a.y) * (p[0] - a.x) + (b.x - a.x) * (p[2] - a.y)) / l;
            return (p[1] - (0.75 + inwards * tan + 0.3 / cos)) * cos;
        };
        const glass = parts.find(p => p.role === 'glass')!, shutter = parts.find(p => p.role === 'shutter')!;
        // closed: the pane lies in the roof, the shutter just over it and as long as the window
        for (const p of placed(glass, 0)) expect(above(p), `edge ${edge}`).toBeCloseTo(0.032, 1);
        const lowest = (pts: [number, number, number][]): [number, number, number] => pts.reduce((m, p) => (p[1] < m[1] ? p : m));
        expect(Math.max(...placed(shutter, 0).map(p => p[1])) - lowest(placed(shutter, 0))[1]).toBeCloseTo((w.height + 0.06) * Math.sin((40 * Math.PI) / 180), 1);
        for (const p of placed(shutter, 0)) expect(above(p)).toBeGreaterThan(0.05);
        // open: the lower edge has come out of the roof, the upper one has gone in
        const open = placed(glass, 1);
        const inwards = (p: [number, number, number]): number => (-(b.y - a.y) * (p[0] - a.x) + (b.x - a.x) * (p[2] - a.y)) / l;
        expect(above(open.reduce((m, p) => (inwards(p) < inwards(m) ? p : m)))).toBeGreaterThan(0.25);
        expect(above(open.reduce((m, p) => (inwards(p) > inwards(m) ? p : m)))).toBeLessThan(-0.2);
        // rolled up, the shutter is a strip at the top of the window
        const up = placed(shutter, 1).map(p => p[1]);
        expect(Math.max(...up) - Math.min(...up)).toBeLessThan(0.05);
        expect(shutter.state).toBe(0);
        expect(Math.min(...up)).toBeGreaterThan(Math.max(...placed(glass, 0).map(p => p[1])) - 0.05);
    }
});

test('valleys get sheet metal, also between two roofs', () => {
    const L: Pt[] = [{x: 0, y: 0}, {x: 12, y: 0}, {x: 12, y: 5}, {x: 5, y: 5}, {x: 5, y: 10}, {x: 0, y: 10}];
    const one = roofParts(house(roof(L, 'gable'))).filter(p => p.ref.part === 'valley');
    expect(one.length).toBe(1);
    // one valley from the inner corner of the overhang up to the ridge: plan length (2.5 + 0.5) √2 and more, two strips of 9 cm
    const cos = Math.cos((38 * Math.PI) / 180);
    expect(meshArea(one[0]!.mesh).total).toBeGreaterThan(2 * 0.09 * 3 * Math.SQRT2 * 0.8);
    expect(meshArea(one[0]!.mesh).total).toBeLessThan((2 * 0.09 * 3.4 * Math.SQRT2) / cos);
    expect(meshArea(one[0]!.mesh).up).toBeCloseTo(meshArea(one[0]!.mesh).total, 6);
    const main = roof(rect(12, 8), 'gable'), cross = roof(rect(4, 6, 4, 4), 'gable', {}, {gables: [0, 2]});
    expect(roofParts(house(main, cross)).filter(p => p.ref.part === 'valley').length).toBeGreaterThan(0);
    expect(roofParts(house(roof(rect(10, 8), 'hip'))).some(p => p.ref.part === 'valley')).toBe(false);
});

test('downpipes stand near the ends of the eaves and keep clear of windows', () => {
    const main = roof(rect(10, 8), 'gable', {eave: 3});
    const doc = house(main);
    const xs = (d: HomeDoc): number[] => {
        const pipes = downpipeParts(d);
        expect(pipes.length).toBe(1);
        const p = pipes[0]!.mesh.positions, out = new Set<number>();
        // the long upright pieces: points at the ground
        for (let i = 0; i < p.length; i += 3) if (p[i + 1]! < d.site.groundElevation + 0.01 && p[i + 2]! < 0) out.add(Math.round(p[i]! * 2) / 2);
        return [...out].sort((a, b) => a - b);
    };
    // on the wall y = 0: one near each end, in front of the wall
    expect(xs(doc)).toEqual([0.5, 9.5]);
    // a window where the left one stood: it moves along
    doc.walls.w = {id: 'w', levelId: 'l0', a: {x: 0, y: 0.18}, b: {x: 10, y: 0.18}, thickness: 0.36};
    doc.openings.o = {id: 'o', wallId: 'w', kind: 'window', type: 'window', pos: 0.7, width: 1, height: 1.2, sill: 0.9};
    expect(xs(doc)).toEqual([1.5, 9.5]);
    // a hip roof has one at each corner, not two
    const hip = roof(rect(10, 8), 'hip', {eave: 3});
    const p = downpipeParts(house(hip))[0]!.mesh.positions;
    const feet = new Set<string>();
    for (let i = 0; i < p.length; i += 3) if (p[i + 1]! < -0.14) feet.add(`${Math.round(p[i]!)},${Math.round(p[i + 2]!)}`);
    expect(feet.size).toBe(4);
});

test('a gable in the middle of an eave is a cross gable: the wall below rises, the eave is interrupted', () => {
    const fp: Pt[] = [{x: 0, y: 0}, {x: 12, y: 0}, {x: 12, y: 8}, {x: 8, y: 8}, {x: 4, y: 8}, {x: 0, y: 8}];
    const plain = roof(fp, 'gable', {}, {gables: [1, 5]}), cross = roof(fp, 'gable', {}, {gables: [1, 3, 5]});
    const a = roofCover(house(plain), 'l0'), b = roofCover(house(cross), 'l0');
    // on the outer wall under the middle of the cross gable: eave height before, its ridge now
    expect(a.at({x: 6, y: 7.9})).toBeCloseTo(0.75 + 0.1 * T(38), 6);
    expect(b.at({x: 6, y: 7.9})).toBeCloseTo(0.75 + 2 * T(38), 6);
    expect(b.at({x: 4.5, y: 7.9})).toBeCloseTo(0.75 + 0.5 * T(38), 6);
    // beside it and behind its ridge nothing changes
    expect(b.at({x: 2, y: 7})).toBeCloseTo(a.at({x: 2, y: 7})!, 9);
    expect(b.at({x: 6, y: 5})).toBeCloseTo(a.at({x: 6, y: 5})!, 9);
    expect(b.cells.filter(c => c.edge === 3).length).toBe(2);
    const parts = roofParts(house(cross));
    expect(new Set(parts.map(p => p.key)).size).toBe(parts.length);
    expect(parts.filter(p => p.ref.part === 'face:3').length).toBe(2);
    expect(parts.some(p => p.ref.part === 'valley')).toBe(true);
    // the gutter of that eave is shorter by the gable's width and more
    const gutter = (d: HomeDoc): number => meshArea(roofParts(d).find(p => p.ref.part === 'gutter')!.mesh).total;
    expect(gutter(house(cross))).toBeLessThan(gutter(house(plain)) * (1 - 3 / 25));
});

test('a dormer whose eave lies below the tiles is built at the lowest sensible height and says so', () => {
    const main = roof(rect(14, 9), 'gable', {eave: 1}, {pitch: 42});
    const good = {...dormerDefaults(main, 2, 7)!, id: 'd'};
    expect(dormerFrame(good, main, 0)!.low).toBe(false);
    const bump = {...good, setback: 2, eave: 2.2};
    const frame = dormerFrame(bump, main, 0)!;
    expect(frame.low).toBe(true);
    expect(frame.minEave).toBeCloseTo(1 + 2 * T(42) + 0.3 / Math.cos((42 * Math.PI) / 180) + 0.3, 6);
    const walls = roofParts({...house(main), dormers: {d: bump}}).find(p => p.ref.kind === 'dormer' && p.role === 'wall')!;
    const ys = Array.from(walls.mesh.positions).filter((_, i) => i % 3 === 1);
    expect(Math.max(...ys)).toBeGreaterThan(frame.minEave);
});

test('two eaves that meet in an inner corner cut each other along the valley, also in the overhang', () => {
    // a cross gable that stands 1 m out of the main house, as steep as it
    const main = roof(rect(10, 9), 'gable', {eave: 1}), cross = roof(rect(4, 4, 5, 6), 'gable', {eave: 1}, {gables: [0, 2]});
    const s = roofSurfaces(house(main, cross));
    const covered = (p: Pt, where: typeof s.top): number => where.filter(f => f.regions.some(r => inRegion(p, r.outer, r.holes))).length;
    // in the square where both overhangs lie (x 4.5…5, y 9…9.5) every point has one roof above it, not two
    for (const p of [{x: 4.6, y: 9.1}, {x: 4.9, y: 9.4}, {x: 4.7, y: 9.45}, {x: 4.55, y: 9.15}, {x: 4.75, y: 9.2}]) {
        expect(covered(p, s.top), `top at ${p.x},${p.y}`).toBe(1);
        expect(covered(p, s.under), `underside at ${p.x},${p.y}`).toBe(1);
    }
    // the valley runs down to the corner of the two eaves
    const valleys = faceLines(s.top.map(f => ({plane: f.face.plane, regions: f.regions}))).filter(l => l.kind === 'valley');
    expect(Math.max(...valleys.flatMap(l => [l.a.y, l.b.y]))).toBeCloseTo(9.5, 2);
    // a porch roof under the eave of the house keeps its overhang: nothing crosses there
    const porch = roof(rect(3, 2, 3, 9), 'shed', {eave: -0.6, overhang: 0.3}, {eaveEdge: 2});
    const t = roofSurfaces(house(main, porch));
    expect(covered({x: 2.85, y: 9.2}, t.top)).toBe(2);
});

test('a roof that got flatter keeps its windows on their slope', () => {
    const w = {id: 'w', roofId: 'r', edge: 2, along: 4, sill: 2.75, width: 0.78, height: 1.4};
    const steep = roof(rect(10, 8), 'gable', {eave: 0.8}, {pitch: 38}), flat = roof(rect(10, 8), 'gable', {eave: 0.8}, {pitch: 25});
    expect(roofWindowFrame(w, steep, 0)!.moved).toBe(false);
    const f = roofWindowFrame(w, flat, 0)!, inwards = f.rect.map(p => (p.x - f.a.x) * f.n.x + (p.y - f.a.y) * f.n.y);
    expect(f.moved).toBe(true);
    expect(Math.min(...inwards)).toBeGreaterThan(0);
    expect(Math.max(...inwards)).toBeLessThanOrEqual(4 + 1e-6);
    // a lean-to dormer is flatter than any slope it stands on
    for (const pitch of [20, 30, 38, 45]) expect(dormerPitch('shed', pitch)).toBeLessThan(pitch);
});
