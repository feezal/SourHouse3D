// Made-up scans: a garden whose ground is known, seen with noise, trees, a house, a car and gaps. No real scan is in this repository.
import {describe, expect, it} from 'vitest';
import {readScan, scanFromAbove, ScanError} from '../src/io/scan.ts';
import {CELL, MOST, NEAR, scanGround, type ScanAsk} from '../src/geom/scan-ground.ts';
import {Net} from '../src/geom/triangulate.ts';
import {png} from '../src/io/png.ts';
import {byTwoPoints} from '../src/app/scan.ts';
import {addSpot, recordAsIs, takeScan} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import {earthwork} from '../src/geom/earthwork.ts';
import type {Pt, Underlay} from '../src/model/types.ts';

const rect = (x: number, y: number, w: number, h: number): Pt[] => [{x, y}, {x: x + w, y}, {x: x + w, y: y + h}, {x, y: y + h}];
function dice(seed: number): () => number { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const HOUSE = rect(0, 0, 10, 8);
/** falls 5 % away from the house; a terrace 0.8 m higher behind a wall at y = 18, for x from 12 to 20 */
const truth = (x: number, y: number): number => (x > 12 && x < 20 && y > 12 && y < 18 ? 0 : -0.05 * Math.max(0, y - 8));
function garden(n: number, {noise = 0.02, seed = 7} = {}): Float32Array {
    const r = dice(seed), gauss = (): number => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r()), out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
        let x = -5 + 30 * r(), y = -5 + 35 * r(), z = truth(x, y) + noise * gauss();
        const pick = r(), house = x > 0 && x < 10 && y > 0 && y < 8, crown = Math.hypot(x - 3, y - 20);
        if (house) z = 5 + noise * gauss();
        // a crown of 2.5 m over the lawn, under which only every fourth point reaches the ground
        else if (crown < 2.5 && pick < 0.75) z = 2.4 + 2.5 * r() + 0.3 * crown;
        else if (crown < 0.2) z = 3 * r() - 0.6;
        // a shed with a flat roof, and a car
        else if (x > -4 && x < -1 && y > 12 && y < 15) z = 2.3 + noise * gauss();
        else if (x > 15 && x < 17 && y > 0 && y < 4.5) z = 1.4 + noise * gauss();
        // nothing was scanned of a corner
        else if (x > 20 && y > 22) { x = 19 * r() - 5; y = 9 + 2 * r(); z = truth(x, y) + noise * gauss(); }
        // one in ten thousand is a reflection far below
        if (pick > 0.9999) z -= 1.5;
        out.set([x, y, z], i * 3);
    }
    return out;
}
const ask = (o: Partial<ScanAsk> = {}): ScanAsk => ({place: {x: 0, y: 0, rotation: 0}, middle: {x: 0, y: 0}, houses: [HOUSE], ground: 0, known: [], ...o});
const heights = (spots: readonly {x: number; y: number; z: number}[]): ((p: Pt) => number) => { const net = new Net(); for (const s of spots) net.add(s, s.z); return p => { const {corners, shares} = net.find(p); return corners.reduce((m, c, i) => m + net.z[c]! * shares[i]!, 0); }; };

describe('the ground of a scan', () => {
    it('is within three centimetres beside the edges, without trees, shed, car and house', () => {
        const g = scanGround(garden(500_000), ask())!, h = heights(g.spots), r = dice(3);
        expect(g.spots.length).toBeLessThanOrEqual(MOST);
        expect(g.by).toBe('house');
        const bad: string[] = [];
        let seen = 0;
        for (let i = 0; i < 6000; i++) {
            const x = -4.5 + 28.5 * r(), y = -4.5 + 34 * r(), box = (x0: number, x1: number, y0: number, y1: number, m: number): boolean => x > x0 - m && x < x1 + m && y > y0 - m && y < y1 + m;
            // beside the wall, in the gaps, and where house, shed and car stand nobody can know
            if (box(0, 10, 0, 8, 0.5) || box(-4, -1, 12, 15, 0.4) || box(15, 17, 0, 4.5, 0.4) || box(20, 30, 22, 40, 0.5) || (box(12, 20, 12, 18, 0.6) && !box(12, 20, 12, 18, -0.6))) continue;
            seen++;
            const off = Math.abs(h({x, y}) - truth(x, y));
            if (off > NEAR + 0.015) bad.push(`${x.toFixed(1)} ${y.toFixed(1)}: ${off.toFixed(3)}`);
        }
        expect(seen).toBeGreaterThan(3500);
        expect(bad.length / seen, bad.slice(0, 8).join('; ')).toBeLessThan(0.01);
        expect(Math.max(...g.spots.map(s => s.z))).toBeLessThan(0.1);
        expect(Math.min(...g.spots.map(s => s.z))).toBeGreaterThan(-1.3);
        expect(g.off).toBeLessThan(NEAR + 0.005);
    });
    it('says where nothing was scanned', () => {
        const g = scanGround(garden(300_000), ask())!, corner = g.holes.filter(h => h.x > 19.5 && h.y > 21.5).reduce((m, h) => m + h.w * CELL, 0);
        // of the corner what lies within the outline of the rest; shed and car are gaps as well
        expect(corner).toBeGreaterThan(8);
        expect(g.missing).toBeGreaterThan(corner);
        expect(g.missing / g.area).toBeLessThan(0.12);
    });
    it('is turned, moved and lifted as it was laid on the plan, and fits what was measured', () => {
        const flat = garden(200_000), a = scanGround(flat, ask())!, turn = Math.PI / 6, moved = new Float32Array(flat.length);
        for (let i = 0; i < flat.length; i += 3) { const x = flat[i]! - 4, y = flat[i + 1]! - 9; moved.set([x * Math.cos(turn) + y * Math.sin(turn) + 50, -x * Math.sin(turn) + y * Math.cos(turn) - 20, flat[i + 2]! + 312], i); }
        const b = scanGround(moved, ask({place: {x: 4, y: 9, rotation: 30}, middle: {x: 50, y: -20}}))!, [p, q] = [heights(a.spots), heights(b.spots)];
        for (const at of [{x: 5, y: 12}, {x: 16, y: 15}, {x: -3, y: 2}, {x: 14, y: 26}]) expect(Math.abs(p(at) - q(at))).toBeLessThan(0.05);
        const c = scanGround(flat, ask({known: [{x: 5, y: 12, z: 1.8}, {x: 16, y: 15, z: 2}]}))!;
        expect(c.by).toBe('spots');
        expect(heights(c.spots)({x: 5, y: 25})).toBeCloseTo(truth(5, 25) + 2, 1);
        expect(heights(scanGround(flat, ask({lift: 0.5}))!.spots)({x: 5, y: 25})).toBeCloseTo(truth(5, 25) + 0.5, 1);
    });
    it('of two million points is there in seconds, and in little memory', () => {
        const all = garden(2_000_000), before = process.memoryUsage().arrayBuffers, t = performance.now(), g = scanGround(all, ask())!;
        expect(performance.now() - t).toBeLessThan(8000);
        expect(process.memoryUsage().arrayBuffers - before + all.byteLength).toBeLessThan(300e6);
        expect(g.spots.length).toBeGreaterThan(20);
    });
});

describe('files of a scan', () => {
    const grid = Array.from({length: 441}, (_, i): [number, number, number] => { const x = (i % 21) * 0.1, y = Math.floor(i / 21) * 0.1; return [x, y, 0.1 * x]; }), bytes = (s: string): Uint8Array => new TextEncoder().encode(s);
    const sorted = (p: Float32Array, o: readonly number[]): string => Array.from({length: p.length / 3}, (_, i) => [0, 1, 2].map(k => (p[i * 3 + k]! + o[k]!).toFixed(3).replace('-0.000', '0.000')).join(' ')).toSorted().join('\n');
    const want = sorted(new Float32Array(grid.flat()), [0, 0, 0]);
    it('say the same whatever they are', () => {
        const read = (name: string, b: Uint8Array): string => { const s = readScan(name, b); return sorted(s.points, s.origin); };
        expect(read('a.obj', bytes(`# x\n${grid.map(([x, y, z]) => `v ${x} ${z} ${y}`).join('\n')}\nvn 0 1 0\n`))).toBe(want);
        expect(read('a.xyz', bytes(grid.map(([x, y, z]) => `${x.toExponential(6)};${-y};${z}`).join('\r\n')))).toBe(want);
        expect(read('a.ply', bytes(`ply\nformat ascii 1.0\nelement vertex 441\nproperty float x\nproperty float y\nproperty float z\nend_header\n${grid.map(([x, y, z]) => `${x} ${-y} ${z}`).join('\n')}\n`))).toBe(want);
        const head = bytes('ply\nformat binary_little_endian 1.0\nelement vertex 441\nproperty double x\nproperty double y\nproperty double z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n'), ply = new Uint8Array(head.length + 441 * 27), v = new DataView(ply.buffer);
        ply.set(head);
        grid.forEach(([x, y, z], i) => { const o = head.length + i * 27; v.setFloat64(o, x, true); v.setFloat64(o + 8, -y, true); v.setFloat64(o + 16, z, true); ply.set([200, 100, 50], o + 24); });
        expect(read('a.ply', ply)).toBe(want);
        expect([...readScan('a.ply', ply).colors!.slice(0, 3)]).toEqual([200, 100, 50]);
        // a node that is turned: what is up in the file lies along z there
        const pos = new Float32Array(grid.flatMap(([x, y, z]) => [x, -y, z])), json = bytes(JSON.stringify({asset: {version: '2.0'}, scenes: [{nodes: [0]}], nodes: [{mesh: 0, rotation: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]}], meshes: [{primitives: [{mode: 0, attributes: {POSITION: 0}}]}], accessors: [{bufferView: 0, componentType: 5126, count: 441, type: 'VEC3'}], bufferViews: [{byteOffset: 0, byteLength: pos.byteLength}]}).padEnd(600)), glb = new Uint8Array(28 + json.length + pos.byteLength), g = new DataView(glb.buffer);
        g.setUint32(0, 0x46546c67, true); g.setUint32(4, 2, true); g.setUint32(8, glb.length, true); g.setUint32(12, json.length, true); g.setUint32(16, 0x4e4f534a, true);
        glb.set(json, 20); g.setUint32(20 + json.length, pos.byteLength, true); glb.set(new Uint8Array(pos.buffer), 28 + json.length);
        expect(read('a.glb', glb)).toBe(want);
    });
    it('keep the millimetres of official coordinates', () => {
        const s = readScan('dgm.xyz', bytes('467000.00 5430000.00 312.45\n467001.00 5430000.00 312.55\n467000.00 5430001.00 312.65\n'));
        expect(s.points[3]! - s.points[0]!).toBeCloseTo(1, 5);
        expect(s.points[5]! - s.points[2]!).toBeCloseTo(0.1, 4);
        expect(s.points[7]! - s.points[1]!).toBeCloseTo(-1, 5);
    });
    it('of large triangles have points between their corners, and a wrong one says what is wrong', () => {
        const s = readScan('a.obj', bytes('v 0 0 0\nv 4 0 0\nv 4 0 4\nv 0 0 4\nf 1/1/1 2/2/2 3/3/3 4/4/4\n'));
        expect(s.points.length / 3).toBeGreaterThan(1000);
        for (const [name, text, fault] of [['a.obj', '', 'empty'], ['a.ply', 'nothing', 'format'], ['a.fbx', 'x', 'format']] as const) {
            try { readScan(name, bytes(text)); expect.unreachable(); } catch (e) { expect(e).toBeInstanceOf(ScanError); expect((e as ScanError).fault).toBe(fault); }
        }
    });
    it('are shown from above in true size', () => {
        const all = garden(100_000), v = scanFromAbove({points: all, colors: null, origin: [0, 0, 0]}, 400);
        expect(v.w).toBeCloseTo(30, 1);
        expect(v.h).toBeCloseTo(35, 1);
        expect(Math.max(v.width, v.height)).toBeLessThanOrEqual(401);
        expect(png(v).length).toBeGreaterThan(1000);
    });
});

describe('a scan on the plan', () => {
    it('is turned and moved by two points, never made larger, and says what is left between them', () => {
        const u = {x: 5, y: 5, rotation: 10} as Underlay, {place, off} = byTwoPoints(u, [{x: 0, y: 0}, {x: 10, y: 0}], [{x: 20, y: 0}, {x: 20, y: 10.04}]);
        expect(place.rotation).toBeCloseTo(100, 3);
        // it was 5 below the first line's middle, which now runs down the plan
        expect(place).toMatchObject({x: 15, y: 5.02});
        expect(off).toBeCloseTo(0.04, 6);
    });
    it('takes the place of guessed heights and of an earlier scan, not of measured ones', () => {
        const s = new Store(emptyHome());
        s.update('x', d => { for (const [id, x, from] of [['m', 2, 'measured'], ['e', 4, 'estimated'], ['far', 40, 'estimated'], ['old', 60, 'scan']] as const) d.spots[id] = {id, at: {x, y: 2}, z: 1, from}; });
        s.update('scan', d => takeScan(d, [{x: 0, y: 0, z: 0}, {x: 10, y: 0, z: 0}, {x: 10, y: 10, z: -1}, {x: 0, y: 10, z: -1}, {x: 2.1, y: 2, z: -0.2}]));
        const all = Object.values(s.doc.spots);
        expect(all.map(x => x.id).filter(id => id.length < 4).toSorted()).toEqual(['far', 'm']);
        expect(all.filter(x => x.from === 'scan')).toHaveLength(4);
    });
});
describe('where to measure', () => {
    it('names up to three places: the guessed heights on which most earthwork hangs, and none once they are measured', () => {
        const s = new Store(emptyHome()), paved = (id: string, x: number, w: number): void => s.update('zone', d => { d.zones[id] = {id, levelId: d.levels[0]!.id, kind: 'paving', polygon: rect(x, 0, w, 4), height: -0.5, lie: 'level', bank: 1, finish: {material: 'paving-slabs'}}; });
        s.update('ground', d => { for (const [id, x] of [['a', 2], ['b', 12], ['c', 22], ['e', 32]] as const) addSpot(d, {x, y: 2}, 0, 'estimated', id); for (const p of rect(-8, -8, 50, 20)) addSpot(d, p, 0, 'measured'); });
        s.update('today', d => recordAsIs(d, s.doc));
        paved('p', 10, 4); paved('q', 20, 6); paved('r', 1, 2); paved('s', 31.5, 1);
        const e = earthwork(s.doc)!;
        expect(e.measure.map(m => m.id)).toEqual(['c', 'b', 'a']);
        expect(e.measure[0]!.x).toBeCloseTo(22, 6);
        expect(e.measure[0]!.area).toBeGreaterThan(20);
        s.update('measured', d => { for (const x of Object.values(d.asIs!.spots)) x.from = 'measured'; });
        expect(earthwork(s.doc)!.measure).toEqual([]);
    });
    it('names a place also where nobody gave a height', () => {
        const s = new Store(emptyHome());
        s.update('today', d => recordAsIs(d, s.doc));
        s.update('zone', d => { d.zones['p'] = {id: 'p', levelId: d.levels[0]!.id, kind: 'paving', polygon: rect(1, 1, 4, 4), height: -0.5, lie: 'level', finish: {material: 'paving-slabs'}}; });
        const [m] = earthwork(s.doc)!.measure;
        expect(m).toMatchObject({id: null});
        expect(m!.x).toBeCloseTo(3, 0);
    });
});
