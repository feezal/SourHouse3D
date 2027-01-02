import {describe, expect, test} from 'vitest';
import type {HomeDoc, Pt, Roof} from '../src/model/types.ts';
import {emptyHome, newLevel} from '../src/model/doc.ts';
import {area, centroid, pointInPolygon, signedArea} from '../src/geom/vec.ts';
import {type RoofKind, planeAt, roofCover, roofFaces, roofPreset, solveRoof} from '../src/geom/roof.ts';
import {roofKindOf} from '../src/model/commands/index.ts';
import {dissolve} from '../src/geom/clip.ts';

const T = (deg: number): number => Math.tan((deg * Math.PI) / 180);
const rect = (w: number, d: number, x = 0, y = 0): Pt[] => [{x, y}, {x: x + w, y}, {x: x + w, y: y + d}, {x, y: y + d}];
const L: Pt[] = [{x: 0, y: 0}, {x: 12, y: 0}, {x: 12, y: 5}, {x: 5, y: 5}, {x: 5, y: 10}, {x: 0, y: 10}];
const TEE: Pt[] = [{x: 0, y: 0}, {x: 14, y: 0}, {x: 14, y: 6}, {x: 10, y: 6}, {x: 10, y: 12}, {x: 4, y: 12}, {x: 4, y: 6}, {x: 0, y: 6}];
const U: Pt[] = [{x: 0, y: 0}, {x: 15, y: 0}, {x: 15, y: 11}, {x: 10, y: 11}, {x: 10, y: 5}, {x: 5, y: 5}, {x: 5, y: 11}, {x: 0, y: 11}];

let seq = 0;
function roof(footprint: Pt[], kind: RoofKind, more: Partial<Roof> = {}, options = {}): Roof {
    return {
        id: `roof-${seq++}`, levelId: 'l0', footprint, eave: 0.75, thickness: 0.3, overhang: 0.5, overhangGable: 0.3,
        covering: {material: 'roof-tiles'}, ...roofPreset(kind, footprint, options), ...more,
    };
}
/** ∫ (underside − eave) over the faces */
const volume = (r: Roof): number => roofFaces(r, 0).reduce((s, f) => s + area(f.polygon) * (planeAt(f.plane, centroid(f.polygon)) - r.eave), 0);
const faceArea = (r: Roof): number => roofFaces(r, 0).reduce((s, f) => s + area(f.polygon), 0);

/** every point belongs to exactly one face, and the surface has no steps inside */
function expectPartition(r: Roof, continuous = true): void {
    const faces = roofFaces(r, 0);
    expect(faceArea(r)).toBeCloseTo(area(r.footprint), 5);
    let rnd = 12345;
    const random = (): number => ((rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648);
    const xs = r.footprint.map(p => p.x), ys = r.footprint.map(p => p.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    for (let i = 0; i < 400; i++) {
        const p = {x: x0 + random() * (x1 - x0), y: y0 + random() * (y1 - y0)};
        const hits = faces.filter(f => pointInPolygon(p, f.polygon));
        expect(hits.length, `faces at ${p.x},${p.y}`).toBe(pointInPolygon(p, r.footprint) ? 1 : 0);
    }
    if (!continuous) return;
    // along every seam between two faces both planes agree
    for (const f of faces) {
        for (const g of faces) {
            if (f === g) continue;
            for (const p of f.polygon) {
                for (let i = 0; i < g.polygon.length; i++) {
                    const a = g.polygon[i]!, b = g.polygon[(i + 1) % g.polygon.length]!;
                    const l = Math.hypot(b.x - a.x, b.y - a.y);
                    const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (l * l);
                    const off = Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / l;
                    if (t > 1e-6 && t < 1 - 1e-6 && off < 1e-7) expect(Math.abs(planeAt(f.plane, p) - planeAt(g.plane, p))).toBeLessThan(1e-6);
                }
            }
        }
    }
}

describe('one roof', () => {
    test('Satteldach 10 × 8, 38°', () => {
        const r = roof(rect(10, 8), 'gable');
        expect(r.edges.map(e => e.type)).toEqual(['slope', 'gable', 'slope', 'gable']);
        const faces = roofFaces(r, 3);
        expect(faces.length).toBe(2);
        for (const f of faces) expect(area(f.polygon)).toBeCloseTo(40, 6);
        // eave at the outside face, ridge in the middle
        expect(planeAt(faces[0]!.plane, {x: 5, y: 0})).toBeCloseTo(3.75, 6);
        expect(planeAt(faces[0]!.plane, {x: 5, y: 4})).toBeCloseTo(3.75 + 4 * T(38), 6);
        expect(planeAt(faces[1]!.plane, {x: 5, y: 4})).toBeCloseTo(3.75 + 4 * T(38), 6);
        expect(volume(r)).toBeCloseTo(10 * 8 * 4 * T(38) / 2, 6);
        expectPartition(r);
    });
    test('the footprint may run either way round', () => {
        const r = roof(rect(10, 8).toReversed(), 'gable');
        expect(roofFaces(r, 0).length).toBe(2);
        expect(volume(r)).toBeCloseTo(10 * 8 * 4 * T(38) / 2, 6);
        const f = roofFaces(r, 0).find(q => q.edge === r.edges.findIndex(e => e.type === 'slope'))!;
        const i = f.edge, a = r.footprint[i]!, b = r.footprint[(i + 1) % 4]!;
        expect(planeAt(f.plane, {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2})).toBeCloseTo(0.75, 6);
    });
    test('Walmdach 10 × 8, 45°', () => {
        const r = roof(rect(10, 8), 'hip', {}, {pitch: 45});
        const faces = roofFaces(r, 0);
        expect(faces.map(f => Math.round(area(f.polygon))).sort((a, b) => a - b)).toEqual([16, 16, 24, 24]);
        expect(volume(r)).toBeCloseTo(4 * 8 * (3 * 10 - 8) / 6, 6);
        expectPartition(r);
    });
    test('Zeltdach on a rectangle: one point', () => {
        const r = roof(rect(10, 8), 'pyramid', {}, {pitch: 40});
        const faces = roofFaces(r, 0);
        expect(faces.length).toBe(4);
        for (const f of faces) expect(f.polygon.length).toBe(3);
        expect(volume(r)).toBeCloseTo(10 * 8 * 4 * T(40) / 3, 5);
        expectPartition(r);
    });
    test('Pultdach 10 × 8, 15°', () => {
        const r = roof(rect(10, 8), 'shed');
        const faces = roofFaces(r, 0);
        expect(faces.length).toBe(1);
        expect(volume(r)).toBeCloseTo(10 * 8 * 8 * T(15) / 2, 6);
        expectPartition(r);
    });
    test('Pultdach over an L is one plane', () => {
        for (const e of [0, 1, 2, 3, 4, 5]) {
            const r = roof(L, 'shed', {}, {eaveEdge: e});
            const faces = roofFaces(r, 0);
            expect(faces.length, `eave ${e}`).toBe(1);
            expect(area(faces[0]!.polygon)).toBeCloseTo(area(L), 6);
        }
    });
    describe('Pultdach: one plane, cut by its outline', () => {
        const P = (...v: [number, number][]): Pt[] => v.map(([x, y]) => ({x, y}));
        const NOTCH = P([0, 0], [1, 0], [1, 0.5], [5, 0.5], [5, 0], [6, 0], [6, 4], [0, 4]), HIGH = P([0, 0], [6, 0], [6, 4], [5, 4], [5, 3], [1, 3], [1, 4], [0, 4]);
        const STEPS = P([0, 0], [3, 0], [3, 1], [6, 1], [6, 2], [9, 2], [9, 8], [0, 8]), BAY = P([0, 0], [4, 0], [4, -0.5], [6, -0.5], [6, 0], [10, 0], [10, 8], [0, 8]);
        /** all faces in the plane that rises from y = low, and nothing higher than the ridge of the whole rectangle */
        function expectOne(r: Roof, low: number, high: number, pitch = 35): void {
            for (const variant of ['faces', 'under', 'top'] as const) {
                const s = solveRoof(r, 0, variant), thick = variant === 'top' ? r.thickness * Math.hypot(1, T(pitch)) : 0;
                expect(s.faces.reduce((a, f) => a + f.regions.reduce((b, q) => b + area(q.outer) - q.holes.reduce((c, h) => c + area(h), 0), 0), 0)).toBeCloseTo(area(s.outline), 6);
                for (const f of s.faces) for (const q of f.regions) for (const p of q.outer) {
                    expect(f.edge).toBeGreaterThanOrEqual(0);
                    expect(planeAt(f.plane, p)).toBeCloseTo(r.eave + thick + (p.y - low) * T(pitch), 6);
                    if (variant === 'faces') expect(planeAt(f.plane, p)).toBeLessThan(r.eave + (high - low) * T(pitch) + 1e-6);
                }
            }
            expect(roofKindOf(r)).toBe('shed');
        }
        test('a notch in the low side, whichever edge of that side is named', () => {
            for (const e of [0, 2, 4]) for (const fp of [NOTCH, NOTCH.toReversed()]) {
                const r = roof(fp, 'shed', {}, {pitch: 35, eaveEdge: fp === NOTCH ? e : 6 - e});
                expectOne(r, 0, 4);
                // both strips beside it have the eave, with its overhang and gutter; the notch is a cut
                expect(r.edges.filter(x => x.type === 'slope')).toHaveLength(2);
            }
        });
        test('a notch in the high side, a side in steps, a bay and an L', () => {
            expectOne(roof(HIGH, 'shed', {}, {pitch: 35, eaveEdge: 0}), 0, 4);
            expectOne(roof(STEPS, 'shed', {}, {pitch: 35, eaveEdge: 4}), 0, 8);
            expectOne(roof(BAY, 'shed', {}, {pitch: 35, eaveEdge: 0}), -0.5, 8);
            expectOne(roof(P([0, 0], [2, 0], [2, 3], [8, 3], [8, 8], [0, 8]), 'shed', {}, {pitch: 35, eaveEdge: 2}), 0, 8);
        });
        test('a flared foot goes on through the notch', () => {
            const r = roof(NOTCH, 'shed', {foot: {width: 1, pitch: 15}}, {pitch: 35, eaveEdge: 2}), whole = roof(rect(6, 4), 'shed', {foot: {width: 1, pitch: 15}}, {pitch: 35, eaveEdge: 0});
            const at = (x: Roof, p: Pt): number => planeAt(roofFaces(x, 0).find(f => pointInPolygon(p, f.polygon))!.plane, p);
            for (const p of [{x: 0.5, y: 0.2}, {x: 3, y: 0.7}, {x: 5.5, y: 0.9}, {x: 3, y: 2}]) expect(at(r, p)).toBeCloseTo(at(whole, p), 9);
        });
        test('one that was stored with its eave in the notch keeps what was right of it, and the rest joins in', () => {
            const r = roof(NOTCH, 'shed', {edges: NOTCH.map((_, i) => ({type: i === 2 ? 'slope' : 'gable', pitch: 35}))});
            expectOne(r, 0.5, 4);
        });
        test('a roof that came out right is solved as ever', () => {
            for (const r of [roof(rect(10, 8), 'shed'), roof(HIGH, 'shed', {}, {eaveEdge: 0}), roof(L, 'shed', {}, {eaveEdge: 0}), roof(L, 'gable')]) expect(solveRoof(r, 0).sheet).toBeUndefined();
        });
    });
    test('Flachdach', () => {
        const r = roof(L, 'flat');
        const faces = roofFaces(r, 0);
        expect(faces.length).toBe(1);
        expect(faces[0]!.part).toBe('flat');
        expect(planeAt(faces[0]!.plane, {x: 1, y: 1})).toBeCloseTo(0.75, 9);
        expectPartition(r);
    });
    test('Mansarddach 10 × 8: 70° to 2 m, then 30°', () => {
        const r = roof(rect(10, 8), 'mansard', {}, {breakHeight: 2});
        const faces = roofFaces(r, 0);
        expect(faces.length).toBe(4);
        const inset = 2 / T(70);
        expect(faces.filter(f => f.part === 'main').map(f => area(f.polygon))).toEqual([expect.closeTo(10 * inset, 6), expect.closeTo(10 * inset, 6)]);
        const top = 2 + (4 - inset) * T(30);
        expect(planeAt(faces.find(f => f.part === 'upper')!.plane, {x: 5, y: 4})).toBeCloseTo(0.75 + top, 6);
        expect(volume(r)).toBeCloseTo(10 * (2 * inset * 2 / 2 + (8 - 2 * inset) * 2 + (8 - 2 * inset) * (top - 2) / 2), 6);
        expectPartition(r);
    });
    test('Krüppelwalm: the gable stands to 60 % of its height', () => {
        const r = roof(rect(10, 8), 'halfhip');
        const faces = roofFaces(r, 0);
        expect(faces.length).toBe(4);
        const h = 4 * T(38), hips = faces.filter(f => f.part === 'upper');
        expect(hips.length).toBe(2);
        // the hip's eave lies on the gable at 0.6 h and the triangle reaches in by 0.4 h / tan
        const hip = hips.find(f => f.polygon.some(p => p.x < 1))!;
        expect(planeAt(hip.plane, {x: 0, y: 4})).toBeCloseTo(0.75 + 0.6 * h, 6);
        expect(Math.max(...hip.polygon.map(p => p.x))).toBeCloseTo(0.4 * h / T(38), 6);
        expectPartition(r);
    });
    test('flat top on a hip', () => {
        const r = roof(rect(10, 8), 'hip', {flatTop: 1.5}, {pitch: 45});
        const faces = roofFaces(r, 0);
        const flat = faces.find(f => f.part === 'flat')!;
        expect(area(flat.polygon)).toBeCloseTo(7 * 5, 6);
        expect(planeAt(flat.plane, {x: 5, y: 4})).toBeCloseTo(2.25, 9);
        expectPartition(r);
    });
    test('L, T and U with hips and with gables', () => {
        for (const fp of [L, TEE, U]) {
            for (const kind of ['hip', 'gable', 'halfhip', 'mansard', 'pyramid'] as const) {
                const r = roof(fp, kind);
                expectPartition(r, kind !== 'pyramid');
                expect(volume(r)).toBeGreaterThan(0);
            }
        }
    });
    test('L: the ends of the wings are the gables, valley and hip at the corners', () => {
        const r = roof(L, 'gable');
        expect(r.edges.map(e => e.type)).toEqual(['slope', 'gable', 'slope', 'slope', 'gable', 'slope']);
        const faces = roofFaces(r, 0);
        expect(faces.length).toBe(4);
        // both wings are 5 wide: one ridge height
        const top = Math.max(...faces.flatMap(f => f.polygon.map(p => planeAt(f.plane, p))));
        expect(top).toBeCloseTo(0.75 + 2.5 * T(38), 6);
        // the valley runs from the inner corner to where the ridges meet
        const inner = faces.filter(f => f.edge === 2 || f.edge === 3);
        for (const f of inner) expect(f.polygon.some(p => Math.abs(p.x - 2.5) < 1e-6 && Math.abs(p.y - 2.5) < 1e-6)).toBe(true);
        expect(volume(r)).toBeCloseTo(hipL(), 5);
    });
    test('different pitches, odd angles, points in a line', () => {
        const odd: Pt[] = [{x: 0, y: 0}, {x: 5, y: 0}, {x: 9, y: -1}, {x: 13, y: 4}, {x: 8, y: 9}, {x: 4, y: 7}, {x: 2, y: 7}, {x: 0, y: 7}];
        const r = roof(odd, 'hip');
        r.edges = r.edges.map((e, i) => ({...e, pitch: 25 + 5 * Math.min(i, 5)}));
        expectPartition(r);
        // two pitches in one line: a step between them, still a partition
        r.edges = r.edges.map((e, i) => ({...e, pitch: 25 + 5 * i}));
        expectPartition({...r}, false);
        const s = roof([{x: 0, y: 0}, {x: 5, y: 0}, {x: 10, y: 0}, {x: 10, y: 8}, {x: 6, y: 8}, {x: 0, y: 8}], 'gable', {}, {gables: [2, 5]});
        expect(volume(s)).toBeCloseTo(10 * 8 * 4 * T(38) / 2, 6);
        expectPartition(s);
    });
    test('random right-angled footprints stay a partition', () => {
        let rnd = 7;
        const random = (): number => ((rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648);
        for (let k = 0; k < 60; k++) {
            // a staircase outline: always simple
            const steps = 1 + Math.floor(random() * 4);
            const up: Pt[] = [], w = 3 + random() * 4;
            let x = 0, y = 0;
            for (let i = 0; i < steps; i++) {
                x += 1 + Math.round(random() * 40) / 10;
                up.push({x, y});
                y += 1 + Math.round(random() * 40) / 10;
                up.push({x, y});
            }
            const fp = [{x: 0, y: 0}, ...up, {x: x + w, y}, {x: x + w, y: y + w}, {x: -w, y: y + w}, {x: -w, y: 0}];
            const kinds = ['hip', 'gable', 'mansard', 'halfhip'] as const;
            const r = roof(fp, kinds[k % 4]!, {}, {pitch: 20 + Math.round(random() * 40)});
            if (k % 3 === 0) r.edges = r.edges.map(e => ({...e, pitch: 20 + Math.round(random() * 40)}));
            expect(faceArea(r), `case ${k}`).toBeCloseTo(area(fp), 5);
        }
    });
});
/** volume of the gabled L of the test by hand: two prisms, 5 wide, and the corner counted once */
function hipL(): number {
    const h = 2.5 * T(38);
    // prism of the long wing (12 long), prism of the other wing below it (5 long), and where they cross:
    // the crossing of two equal prisms over the 5 × 5 corner is a pyramid-like body of volume 2/3 · 5 · 5 · h … by parts:
    // long wing: full prism over x 5…12, other wing: full prism over y 5…10, corner square 5 × 5: hip on the outside
    // (union of both prisms cut by each other) = 5·5·h/2 (one prism) … minus the part the hip takes: 5·5·h/6·… see below
    const prism = (len: number): number => len * 5 * h / 2;
    // corner square: the roof is the lower of the two prisms on the outer half and the higher on the inner half.
    // min(a,b) + max(a,b) = a + b over the whole square, and by symmetry each half integrates the same share,
    // so the corner holds exactly one prism of length 5.
    return prism(7) + prism(5) + prism(5);
}

describe('several roofs', () => {
    function house(...roofs: Roof[]): HomeDoc {
        const doc = emptyHome('t');
        doc.levels[0]!.id = 'l0';
        doc.levels.push({...newLevel('DG', 2.8), id: 'l1'});
        for (const r of roofs) doc.roofs[r.id] = r;
        return doc;
    }
    test('cover of one roof answers the underside', () => {
        const doc = house(roof(rect(10, 8), 'gable'));
        const c = roofCover(doc, 'l0');
        expect(c.at({x: 5, y: 2})).toBeCloseTo(0.75 + 2 * T(38), 6);
        expect(c.at({x: 5, y: 6})).toBeCloseTo(0.75 + 2 * T(38), 6);
        expect(c.at({x: -1, y: 2})).toBeNull();
        expect(roofCover(doc, 'l0')).toBe(c);
        // along the gable wall: up to the ridge and down again
        const spans = c.profile({x: 0.2, y: 0}, {x: 0.2, y: 8});
        expect(spans.length).toBe(2);
        expect(spans[0]!.z1).toBeCloseTo(0.75 + 4 * T(38), 6);
        expect(spans[1]!.z1).toBeCloseTo(0.75, 6);
        // the roof of the ground floor also covers the level above it
        expect(roofCover(doc, 'l1').at({x: 5, y: 4})).toBeCloseTo(0.75 + 4 * T(38), 6);
    });
    test('a cross gable: the higher one wins, the cells are a partition', () => {
        const main = roof(rect(12, 8), 'gable');
        const cross = roof(rect(4, 6, 4, 4), 'gable', {}, {gables: [0, 2]});
        const doc = house(main, cross);
        const c = roofCover(doc, 'l0');
        const total = c.cells.reduce((s, q) => s + area(q.polygon) - q.holes.reduce((t, h) => t + area(h), 0), 0);
        // the union of both footprints
        expect(total).toBeCloseTo(12 * 8 + 4 * 2, 5);
        for (let x = 0.31; x < 12; x += 0.83) {
            for (let y = 0.17; y < 10; y += 0.71) {
                const p = {x, y};
                const zs: number[] = [];
                for (const r of [main, cross]) for (const f of roofFaces(r, 0)) if (pointInPolygon(p, f.polygon)) zs.push(planeAt(f.plane, p));
                const want = zs.length ? Math.max(...zs) : null;
                if (want === null) expect(c.at(p)).toBeNull();
                else expect(c.at(p)).toBeCloseTo(want, 6);
                const hits = c.cells.filter(q => pointInPolygon(p, q.polygon) && !q.holes.some(h => pointInPolygon(p, h)));
                expect(hits.length).toBe(want === null ? 0 : 1);
            }
        }
        // the cross gable's ridge is lower than the main one and runs into its slope
        expect(c.cells.filter(q => q.roofId === cross.id).length).toBe(2);
    });
    test('a porch on the ground floor does not reach the storey above', () => {
        const main = roof(rect(10, 8), 'gable', {levelId: 'l1'});
        const porch = roof(rect(3, 2, 3, 8), 'shed', {eave: 2.2}, {eaveEdge: 2});
        const doc = house(main, porch);
        expect(roofCover(doc, 'l0').cells.every(c => c.roofId === porch.id)).toBe(true);
        expect(roofCover(doc, 'l1').cells.every(c => c.roofId === main.id)).toBe(true);
    });
});

test('dissolve melts pieces that touch along parts of edges and keeps holes', () => {
    const sq = (x: number, y: number, w = 1, h = 1): Pt[] => [{x, y}, {x: x + w, y}, {x: x + w, y: y + h}, {x, y: y + h}];
    const ring = dissolve([sq(0, 0, 3, 1), sq(0, 1, 1, 1), sq(2, 1, 1, 1), sq(0, 2, 1.5, 1), sq(1.5, 2, 1.5, 1)]);
    expect(ring.length).toBe(1);
    expect(ring[0]!.outer.length).toBe(4);
    expect(ring[0]!.holes.length).toBe(1);
    expect(signedArea(ring[0]!.outer)).toBeCloseTo(9, 9);
    expect(signedArea(ring[0]!.holes[0]!)).toBeCloseTo(-1, 9);
});
