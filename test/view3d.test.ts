import {Box3, Vector3} from 'three';
import {describe, expect, it} from 'vitest';
import {MeshBuilder} from '../src/geom/mesh.ts';
import {CameraRig} from '../src/view3d/camera.ts';
import {capOf, clipBelow, topOf, type Segment} from '../src/geom/level-cut.ts';
import {sunDirection, sunPosition} from '../src/view3d/sun.ts';

describe('sun', () => {
    it('stands high in the south at noon in June and low in December (Stuttgart)', () => {
        const june = sunPosition(172, 13.4, 48.78, 9.18), december = sunPosition(355, 12.4, 48.78, 9.18);
        expect(june.elevation).toBeCloseTo(64.7, 0);
        expect(Math.abs(june.azimuth - 180)).toBeLessThan(3);
        expect(december.elevation).toBeCloseTo(17.8, 0);
    });
    it('rises in the east and sets in the west', () => {
        expect(sunPosition(80, 7, 48.78, 9.18).azimuth).toBeLessThan(100);
        expect(sunPosition(80, 18, 48.78, 9.18).azimuth).toBeGreaterThan(255);
        expect(sunPosition(172, 23.5, 48.78, 9.18).elevation).toBeLessThan(0);
    });
    it('north turns with the plan', () => {
        const [x, y, z] = sunDirection({elevation: 0, azimuth: 180}, 0);
        expect([x, y, z].map(v => Math.round(v * 1e6) / 1e6 + 0)).toEqual([0, 0, 1]);
        expect(sunDirection({elevation: 0, azimuth: 180}, 90)[0]).toBeCloseTo(-1);
    });
});

describe('cut', () => {
    const areaOf = (m: {positions: Float32Array; indices: Uint32Array}): number => {
        let a = 0;
        const p = (i: number) => new Vector3(m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]);
        for (let i = 0; i < m.indices.length; i += 3) {
            const [u, v, w] = [p(m.indices[i]!), p(m.indices[i + 1]!), p(m.indices[i + 2]!)];
            a += v.sub(u).cross(w.sub(u)).length() / 2;
        }
        return a;
    };
    it('cuts a wall with a window at a height and closes the top, except in the window', () => {
        const b = new MeshBuilder();
        const face = (z: number, n: number) => b.polygon([[0, 0, z], [5, 0, z], [5, 2.5, z], [0, 2.5, z]], {normal: [0, 0, n], holes: [[[2, 0.9, z], [3, 0.9, z], [3, 2.1, z], [2, 2.1, z]]]});
        face(0, -1);
        face(0.3, 1);
        for (const x of [0, 2, 3, 5]) b.polygon([[x, x % 5 ? 0.9 : 0, 0], [x, x % 5 ? 0.9 : 0, 0.3], [x, x % 5 ? 2.1 : 2.5, 0.3], [x, x % 5 ? 2.1 : 2.5, 0]], {normal: [1, 0, 0]});
        const edges: Segment[] = [];
        const low = clipBelow(b.build(), 1.2, edges);
        expect(topOf(low)).toBeCloseTo(1.2);
        const cap = capOf(edges, 1.2)!;
        expect(areaOf(cap)).toBeCloseTo(4 * 0.3, 4);
    });
    it('bridges a missing end face', () => {
        const edges: Segment[] = [[{x: 0, y: 0}, {x: 4, y: 0}], [{x: 0, y: 0.2}, {x: 4, y: 0.2}]];
        expect(areaOf(capOf(edges, 1)!)).toBeCloseTo(0.8, 4);
    });
});

describe('camera', () => {
    it('frames a box from any side, also straight down', () => {
        const rig = new CameraRig(), box = new Box3(new Vector3(-5, 0, -4), new Vector3(5, 6, 4));
        rig.resize(1.6);
        for (const [yaw, pitch] of [[0, -0.5], [2, -0.3], [0, -Math.PI / 2]] as const) {
            const {pose, focus} = rig.frame(box, yaw, pitch);
            rig.fly(pose, focus, 0);
            for (let i = 0; i < 8; i++) {
                const p = new Vector3(i & 1 ? 5 : -5, i & 2 ? 6 : 0, i & 4 ? 4 : -4).project(rig.camera);
                expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThanOrEqual(1);
            }
        }
    });
    it('turning keeps the point under the hand at its distance; zooming keeps it under the pointer', () => {
        const rig = new CameraRig(), at = new Vector3(1, 0, 2);
        const d = rig.position.distanceTo(at);
        rig.startTurn(at);
        rig.turn(120, -30);
        expect(rig.position.distanceTo(at)).toBeCloseTo(d, 5);
        rig.apply();
        const before = at.clone().project(rig.camera);
        rig.reduced = true;
        rig.zoom(0.5, at);
        rig.apply();
        const after = at.clone().project(rig.camera);
        expect(after.x).toBeCloseTo(before.x, 5);
        expect(after.y).toBeCloseTo(before.y, 5);
        expect(rig.position.distanceTo(at)).toBeCloseTo(d * Math.exp(-0.5), 4);
    });
    it('does not go below the ground', () => {
        const rig = new CameraRig();
        rig.startTurn(new Vector3());
        for (let i = 0; i < 50; i++) rig.turn(0, -40);
        expect(rig.position.y).toBeGreaterThanOrEqual(rig.floor);
    });
});
