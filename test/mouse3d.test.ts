import {Vector3} from 'three';
import {describe, expect, it} from 'vitest';
import {MOUSE3D, SPEED, curve, driveOf, findMouse3d, isMouse3d, mouse3dSettings, pushOf, slideOf, stepsOf, type Pad, type Push} from '../src/app/mouse3d.ts';
import {demoHome} from '../src/model/demo.ts';
import {CameraRig} from '../src/view3d/camera.ts';
import {Stroll} from './walk-kit.ts';

const pad = (id: string, axes: number[], pressed: boolean[] = [false, false]): Pad => ({id, axes, buttons: pressed.map(p => ({pressed: p}))});
const REST = [0, 0, 0, 0, 0, 0], OURS = 'Six axes (Vendor: 256f Product: c635)';
const EMULATED = pad('Unknown Gamepad (Vendor: beef Product: 046d)', [0, 0, 0, 0, 0, 0, 0, 0, 0, 3.29], [false, false, false, false]);
const only = (p: Partial<Push>): Push => ({right: 0, ahead: 0, up: 0, tilt: 0, turn: 0, ...p});

describe('which device it is', () => {
    it('goes by the numbers of the device, in the words of either browser', () => {
        expect(isMouse3d(pad(OURS, REST))).toBe(true);
        expect(isMouse3d(pad('256f-c635-Six axes', REST))).toBe(true);
        expect(isMouse3d(pad('Older one (Vendor: 046d Product: c626)', REST))).toBe(true);
    });
    it('is no game controller, no wheel and nothing emulated', () => {
        for (const p of [EMULATED, pad('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', [0, 0, 0, 0]), pad('Racing wheel (Vendor: 046d Product: c24f)', REST), pad('Pad (Vendor: 046d Product: c626)', [0, 0, 0, 0]), pad('256f', REST), pad('', REST)]) expect(isMouse3d(p), p.id).toBe(false);
    });
    it('is found among the others; the one that is moved comes first', () => {
        const still = pad(OURS, REST), moved = pad(OURS, [0, 0.2, 0, 0, 0, 0]);
        expect(findMouse3d([null, EMULATED])).toBeNull();
        expect(findMouse3d([EMULATED, null, still])).toBe(still);
        expect(findMouse3d([still, EMULATED, moved])).toBe(moved);
    });
});

describe('what a push means', () => {
    it('begins softly after a small dead zone, reaches everything and never more', () => {
        expect([0, 0.05, -0.05].map(curve).every(v => v === 0)).toBe(true);
        expect(curve(0.08)).toBeLessThan(0.01);
        expect(curve(0.5)).toBeLessThan(0.4);
        expect([1, -1, 3.29].map(curve)).toEqual([1, -1, 1]);
        expect(curve(-0.4)).toBe(-curve(0.4));
        for (const v of [NaN, Infinity]) expect(curve(v)).toBe(0);
        for (let v = 0.07; v < 1; v += 0.01) expect(curve(v + 0.01)).toBeGreaterThan(curve(v));
    });
    it('is nothing at rest, also with sideways tilt alone', () => {
        expect(pushOf(REST, MOUSE3D)).toBeNull();
        expect(pushOf([0.03, -0.05, 0, 0.01, 0, 0], MOUSE3D)).toBeNull();
        expect(pushOf([0, 0, 0, 0, 1, 0], MOUSE3D)).toBeNull();
        expect(pushOf([], MOUSE3D)).toBeNull();
    });
    it('knows each axis; each can be turned round, and the speed counts for all', () => {
        expect(pushOf([1, -1, -1, -1, 0, 1], MOUSE3D)).toEqual({right: 1, ahead: 1, up: 1, tilt: 1, turn: 1});
        expect(pushOf([1, -1, -1, -1, 0, 1], {speed: 2, reversed: ['ahead', 'turn']})).toEqual({right: 2, ahead: -2, up: 2, tilt: 2, turn: -2});
    });
    it('moves the house or the camera, one the opposite of the other; on foot always oneself', () => {
        const p = only({right: 1, up: 0.5, ahead: -1, turn: 1, tilt: 0.3}), house = driveOf(p, 'house'), camera = driveOf(p, 'camera');
        for (const k of Object.keys(house) as (keyof typeof house)[]) expect(house[k]).toBeCloseTo(-camera[k]);
        expect(camera.right).toBeGreaterThan(0);
        expect(stepsOf(only({right: 1, ahead: 1, turn: 1, tilt: 1}))).toEqual({right: 2.4, ahead: 2.4, yaw: 1.9, pitch: -1.1});
        // a sheet of paper: pushed away it goes up the screen, lifted it comes nearer
        expect(slideOf(only({ahead: 1, up: 1}), 'house')).toEqual({x: 0, y: -0.8, zoom: 1.3});
    });
    it('takes stored settings from any version', () => {
        expect(mouse3dSettings(undefined)).toEqual(MOUSE3D);
        expect(mouse3dSettings({speed: 99, reversed: ['turn', 'x'], buttons: ['view.roof'], moves: 7, on: 'yes', seen: true})).toEqual({...MOUSE3D, speed: SPEED.max, reversed: ['turn'], buttons: ['view.roof', 'view.walk'], seen: true});
        expect(mouse3dSettings({speed: NaN, buttons: ['', '']})).toEqual({...MOUSE3D, buttons: ['', '']});
    });
});

describe('the camera from outside', () => {
    const fly = (p: Partial<Push>, seconds: number, hz: number, moves: 'house' | 'camera' = 'house', from = new Vector3(0, 12, 20)) => {
        const rig = new CameraRig(), pivot = new Vector3(0, 1, 0);
        rig.position.copy(from);
        rig.yaw = 0;
        rig.pitch = -Math.atan2(from.y - 1, from.z);
        for (let i = 0; i < Math.round(seconds * hz); i++) rig.drive(driveOf(only(p), moves), pivot, 1 / hz);
        return rig;
    };
    it('gets equally far with many pictures a second and with few', () => {
        const p = {right: 0.4, ahead: -0.5, turn: 0.6, up: 0.2}, a = fly(p, 1, 144), b = fly(p, 1, 20);
        expect(a.position.distanceTo(b.position)).toBeLessThan(0.04 * a.position.distanceTo(new Vector3(0, 12, 20)));
        expect(a.yaw).toBeCloseTo(b.yaw);
    });
    it('is as fast as what is looked at is far away', () => {
        const way = (d: number) => fly({right: 1}, 0.1, 60, 'camera', new Vector3(0, 1 + d * 0.6, d * 0.8)).position.x;
        expect(way(40) / way(10)).toBeCloseTo(4, 1);
    });
    it('the house goes where the hand pushes it', () => {
        expect(fly({right: 1}, 0.2, 60).position.x).toBeLessThan(0);
        // pushed away it is further away
        expect(fly({ahead: 1}, 0.2, 60).position.length()).toBeGreaterThan(24);
        // clockwise: the camera goes round it the other way, still looking at it
        const r = fly({turn: 1}, 0.5, 60), to = new Vector3(0, 1, 0).sub(r.position).normalize();
        expect(r.yaw).toBeLessThan(-0.5);
        expect(to.dot(r.forward())).toBeCloseTo(1, 4);
        // tilted away one sees more of its front, less of its top
        expect(fly({tilt: 1}, 0.2, 60).pitch).toBeGreaterThan(fly({}, 0.2, 60).pitch);
    });
    it('never goes under the ground, over the top or out of the world', () => {
        for (const moves of ['house', 'camera'] as const) for (let i = 0; i < 32; i++) {
            const s = (b: number) => (i >> b & 1 ? 3 : -3), rig = fly({right: s(0), up: s(1), ahead: s(2), tilt: s(3), turn: s(4)}, 8, 30, moves);
            expect(rig.position.toArray().every(Number.isFinite)).toBe(true);
            expect(rig.position.y).toBeGreaterThanOrEqual(rig.floor - 1e-6);
            expect(rig.position.length()).toBeLessThanOrEqual(260 + rig.floor);
            expect(rig.pitch).toBeGreaterThanOrEqual(-Math.PI / 2 - 1e-9);
            expect(rig.pitch).toBeLessThanOrEqual(Math.PI / 3 + 1e-9);
            expect(rig.focus).toBeGreaterThan(0);
        }
    });
    it('lets a flight come to its end', () => {
        const rig = new CameraRig();
        rig.fly({position: new Vector3(0, 5, 5), yaw: 0, pitch: -0.5}, 7, 300);
        expect(rig.drive(driveOf(only({right: 1}), 'house'), new Vector3(), 0.016)).toBe(false);
        while (rig.update(0.05));
        expect(rig.position.toArray()).toEqual([0, 5, 5]);
        expect(rig.drive(driveOf(only({right: 1}), 'house'), new Vector3(), 0.016)).toBe(true);
    });
});

describe('on foot', () => {
    const stroll = () => {
        const doc = demoHome();
        return new Stroll(doc, doc.levels.find(l => Object.values(doc.rooms).some(r => r.levelId === l.id))!.id).enter();
    };
    it('walks, sidesteps, turns and looks, and stands still when it is let go', () => {
        const s = stroll(), from = s.at, yaw = s.rig.yaw;
        s.walker.drive(stepsOf(only({turn: 0.5, tilt: 0.5})));
        expect(s.go(0.5)).toBe(true);
        expect(s.rig.yaw).toBeCloseTo(yaw + 0.475, 1);
        expect(s.at).toEqual(from);
        s.walker.drive(null);
        s.go(1);
        expect(s.go(0.1)).toBe(false);
    });
    it('is stopped by walls like with the keys, however hard it is pushed', () => {
        const s = stroll(), {doc} = s.editor.store;
        for (let i = 0; i < 12; i++) {
            s.walker.drive(stepsOf(only({ahead: 3, right: i % 3 - 1, turn: 0.4})));
            s.go(1.5, () => expect(s.walker.going.length()).toBeLessThanOrEqual(3.6 + 1e-6));
        }
        s.walker.drive(null);
        s.go(1);
        const inWall = Object.values(doc.walls).some(w => {
            if (w.levelId !== s.editor.store.levelId) return false;
            const dx = w.b.x - w.a.x, dy = w.b.y - w.a.y, l = Math.hypot(dx, dy), u = ((s.at.x - w.a.x) * dx + (s.at.y - w.a.y) * dy) / l;
            return u > 0 && u < l && Math.abs((s.at.x - w.a.x) * dy - (s.at.y - w.a.y) * dx) / l < w.thickness / 2 - 0.02 && !Object.values(doc.openings).some(o => o.wallId === w.id);
        });
        expect(inWall).toBe(false);
    });
});
