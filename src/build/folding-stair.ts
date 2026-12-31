// The parts of a folding attic stair (geom/folding-stair.ts), as they lie when it is folded up: the ladder's sections on the lid, the lid
// in the ceiling. Folding it out is a motion of each section about its hinges, so the 3D view shows it and the exports know where it ends.
import type {Finish, Id, Level, Stair} from '../model/types.ts';
import type {Motion, Part} from './types.ts';
import {MeshBuilder, type V3} from '../geom/mesh.ts';
import {cylinder, extrude, sweep} from '../catalog/kit/index.ts';
import type {P2} from '../catalog/kit/index.ts';
import {FOLDING, HATCH_WHITE, foldOf, hatchOf, type Fold} from '../geom/folding-stair.ts';
import {add, mul, pt, rad, rotate} from '../geom/vec.ts';
import {railingCoat} from '../model/coats.ts';

const STEEL: Finish = {material: 'metal', params: {kind: 'steel'}};
/** the ladder's sides and treads, the trim around the opening, the guard */
const SIDE = 0.026, BOARD = 0.022, TRIM = 0.05, GUARD = 0.9, POST = 0.045;

export const hatchLid = (s: Pick<Stair, 'hatch'>): Finish => s.hatch?.lid ?? HATCH_WHITE;
export const hatchFrame = (s: Pick<Stair, 'hatch'>): Finish => s.hatch?.frame ?? HATCH_WHITE;
/** The ladder's sides are of the wood of its treads as long as nothing else is wanted. */
export const ladderSides = (s: Pick<Stair, 'structure' | 'treads'>): Finish => s.structure ?? s.treads;

type Map3 = (p: V3) => V3;
/** a turn about an axis along x at (y, z) */
const turnX = (angle: number, [y0, z0]: readonly [number, number] = [0, 0]): Map3 => {
    const c = Math.cos(angle), s = Math.sin(angle);
    return ([x, y, z]) => [x, y0 + (y - y0) * c - (z - z0) * s, z0 + (y - y0) * s + (z - z0) * c];
};
const spin = (angle: number): Map3 => turnX(angle);

interface Section { from: number; to: number; /** from where it is unfolded to where it lies */ place: Map3; turn: number; motion: Motion }
/** Where each section lies on the lid, and how it gets from there to where it is used. */
function sectionsOf(f: Fold): Section[] {
    const n = f.sections.length, lid = 0.42, each = (1 - lid) / Math.max(1, n - 1), out: Section[] = [];
    const swing = {at: [0, 0] as [number, number], turn: f.angle, from: 0, to: lid + 0.03};
    let place: Map3 = p => p, turned = 0, joints: Extract<Motion, {type: 'fold'}>['joints'] = [swing];
    f.sections.forEach(([from, to], k) => {
        if (k) {
            // hinged at the front, then at the back, and so on: each one lies on the one before
            const way = k % 2 ? 1 : -1, pin: [number, number] = [k % 2 ? f.noses : f.noses - FOLDING.depth, from], outer = place;
            const [, y, z] = outer([0, ...pin]), own = turnX(-way * Math.PI, pin);
            place = p => outer(own(p));
            turned -= way * Math.PI;
            joints = [{at: [y, z], turn: way * Math.PI, from: lid + (k - 1) * each, to: Math.min(1, lid + k * each + 0.02)}, ...joints];
        }
        out.push({from, to, place, turn: turned, motion: {type: 'fold', joints}});
    });
    return out;
}

export function foldingParts(stair: Stair, rise: number, clear: number, level: Pick<Level, 'id' | 'elevation'>, above?: Id): Part[] {
    const f = foldOf(stair, rise, clear), hatch = hatchOf(stair), state = Math.min(1, Math.max(0, hatch.open ?? 0)), parts: Part[] = [];
    const up = rotate(pt(0, -1), stair.rotation), hinge = add(stair, mul(up, f.reach - f.inset)), turn = -rad(stair.rotation);
    const node = {position: [hinge.x, level.elevation + f.clear, hinge.y] as V3, rotationY: turn};
    // folded up it lies in the floor above, and is looked at from there; folded out it stands in the storey below
    const home = state > 0 ? level.id : above ?? level.id;
    const emit = (key: string, finish: Finish, mesh: MeshBuilder, motion?: Motion, o: {part?: string; role?: Part['role']} = {}) => {
        if (mesh.empty) return;
        parts.push({
            key: `stair:${stair.id}:${key}`, ref: {kind: 'stair', id: stair.id, part: o.part ?? key}, levelId: motion ? home : above ?? level.id, role: o.role ?? 'stair', finish, mesh: mesh.build(), node,
            ...(motion ? {motion, state} : {}),
        });
    };
    const lid = new MeshBuilder(), w = f.width / 2 - f.inset, long = f.length - 2 * f.inset, half = f.ladder / 2, sections = sectionsOf(f), fittings = new MeshBuilder();
    const swing = sections[0]!.motion;

    const slab = extrude([[-w, 0], [w, 0], [w, long], [-w, long]], FOLDING.lid, {axis: 'y', r: 0.003, seg: 1});
    // its grain runs along
    lid.append(slab);
    for (const z of [0.16, long - 0.12]) lid.append(extrude([[-w + 0.04, z], [w - 0.04, z], [w - 0.04, z + 0.07], [-w + 0.04, z + 0.07]], FOLDING.air, {axis: 'y', r: 0.002, seg: 1}), p => [p[0], p[1] + FOLDING.lid, p[2]]);
    emit('lid', hatchLid(stair), lid, swing);
    // the ring for the pole one pulls it down with, and the hinges at the opening's end
    const ring = Array.from({length: 13}, (_, i): V3 => [0.022 * Math.cos((i / 12) * 2 * Math.PI), -0.008 - 0.018 * (1 - Math.sin((i / 12) * 2 * Math.PI)), long - 0.07]);
    fittings.append(sweep(ring, 0.0028, {sides: 6}));
    fittings.append(cylinder(0.016, 0.006, {seg: 16, edge: 0.001}), p => [p[0], p[1] - 0.006, p[2] + long - 0.07]);
    for (const x of [-w + 0.09, w - 0.09]) fittings.append(cylinder(0.007, 0.07, {seg: 10, edge: 0.001}), p => [x - 0.035 + p[1], p[0] + FOLDING.lid / 2, p[2]], n => [n[1], n[0], n[2]], true);
    emit('fittings', STEEL, fittings, swing);

    const q = Math.sin(f.angle), cos = Math.cos(f.angle), back = f.noses - FOLDING.depth;
    const board = (FOLDING.depth - BOARD * cos - 0.004) / q, heel = (f.clear + back * cos) / q;
    sections.forEach((s, k) => {
        const last = k === sections.length - 1, name = k ? `-${k + 1}` : '';
        const sides = new MeshBuilder(), treads = new MeshBuilder(), joint = new MeshBuilder(), lie = spin(s.turn);
        // cut square where two sections meet, level at the floor
        const a = s.from + (k ? 0.001 : 0), b = s.to - 0.001, shape: P2[] = [[a, back], [last ? heel : b, back], [b, f.noses], [a, f.noses]];
        const side = extrude(shape, SIDE, {axis: 'y', r: 0.004, seg: 1});
        for (const x of [-half, half - SIDE]) sides.append(side, p => s.place([x + p[1], p[2], p[0]]), n => lie([n[1], n[2], n[0]]));
        emit(`structure${name}`, ladderSides(stair), sides, s.motion, {part: 'structure'});

        const tread = extrude([[-half + SIDE - 0.004, 0], [half - SIDE + 0.004, 0], [half - SIDE + 0.004, -board], [-half + SIDE - 0.004, -board]], BOARD, {axis: 'y', r: 0.004, seg: 1});
        const lean = spin(-f.angle);
        for (const t of f.treads.filter(t => t.s > s.from && t.s < s.to)) {
            // level when the ladder stands: drawn like that from the hinge, and turned back onto the lid
            const y = f.noses * cos - t.s * q - BOARD, z = f.noses * q + t.s * cos - 0.002;
            treads.append(tread, p => s.place(lean([p[0], p[1] + y, p[2] + z])), n => lie(lean(n)));
        }
        emit(`treads${name}`, stair.treads, treads, s.motion, {part: 'treads'});

        if (!last) {
            const at = k % 2 ? back : f.noses, out = k % 2 ? -1 : 1;
            for (const x of [-half - 0.003, half - SIDE - 0.001]) {
                const strap = extrude([[s.to - 0.07, at - out * 0.045], [s.to - 0.004, at - out * 0.045], [s.to - 0.004, at - out * 0.006], [s.to - 0.07, at - out * 0.006]], SIDE + 0.004, {axis: 'y', r: 0.001, seg: 1});
                joint.append(strap, p => s.place([x + p[1], p[2], p[0]]), n => lie([n[1], n[2], n[0]]));
                joint.append(cylinder(0.006, SIDE + 0.004, {seg: 10, edge: 0.001}), p => s.place([x + p[1], at + p[2], s.to + p[0]]), n => lie([n[1], n[2], n[0]]));
            }
            emit(`joint${name}`, STEEL, joint, s.motion, {part: 'fittings'});
        }
        // a rail to hold on to beside the upper two sections: folded up it lies beside the next one
        if (k < 2 && stair.railing !== 'none' && s.to - s.from > 0.4) {
            const rail = new MeshBuilder();
            for (const way of stair.railing === 'both' ? [-1, 1] : [stair.railing === 'left' ? -1 : 1]) {
                const x = way * (half + 0.03), y = f.noses + 0.065, from = s.from + 0.08, to = s.to - 0.05, foot = [x, f.noses - 0.03] as const;
                const path: V3[] = [[foot[0] - way * 0.012, foot[1], from], [x, y, from + 0.03], [x, y, to - 0.03], [foot[0] - way * 0.012, foot[1], to]];
                rail.append(sweep(path.map(p => s.place(p)), 0.012));
            }
            emit(`handrail${name}`, stair.railingColor ? railingCoat(stair) : STEEL, rail, s.motion, {part: 'handrail', role: 'railing'});
        }
    });

    // the opening is lined with boards from the ceiling to the floor above, with a trim that covers the joint
    const frame = new MeshBuilder(), h = f.rise - f.clear, W = f.width / 2, far = f.length - f.inset, near = -f.inset, T = FOLDING.casing;
    const plank = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
        const m = extrude([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y1 - y0, {axis: 'y', r: 0.002, seg: 1});
        frame.append(m, p => [p[0], p[1] + y0, p[2]]);
    };
    for (const k of [-1, 1]) {
        const side = (a: number, b: number): [number, number] => (k < 0 ? [-b, -a] : [a, b]);
        plank(...side(W - T, W), -0.004, h + 0.006, near, far);
        plank(...side(W - T, W + TRIM), -0.014, 0, near - TRIM, far + TRIM);
        const [z0, z1] = k < 0 ? [near, near + T] : [far - T, far];
        plank(-W + T, W - T, -0.004, h + 0.006, z0, z1);
        plank(-W + T, W - T, -0.014, 0, ...(k < 0 ? [near - TRIM, near + T] as const : [far - T, far + TRIM] as const));
    }
    emit('frame', hatchFrame(stair), frame);

    if (hatch.guard) {
        // open where one gets off
        const guard = new MeshBuilder(), x = W + 0.04 + POST / 2, z1 = far + 0.04 + POST / 2, z0 = near + POST / 2, r = POST / 2;
        const bar = (x0: number, x1: number, y0: number, y1: number, a: number, b: number) => guard.append(extrude([[x0, a], [x1, a], [x1, b], [x0, b]], y1 - y0, {axis: 'y', r: 0.004, seg: 1}), p => [p[0], p[1] + y0 + h, p[2]]);
        for (const k of [-1, 1]) for (const z of f.length > 1.5 ? [z0, (z0 + z1) / 2, z1] : [z0, z1]) bar(k * x - r, k * x + r, 0, GUARD - 0.03, z - r, z + r);
        for (const [y, t, wide] of [[GUARD - 0.03, 0.03, r + 0.006], [GUARD / 2, 0.05, 0.011]] as const) {
            for (const k of [-1, 1]) bar(k * x - wide, k * x + wide, y, y + t, z0 - r, z1 + wide);
            bar(-x + wide, x - wide, y, y + t, z1 - wide, z1 + wide);
        }
        emit('guard', stair.railingColor ? railingCoat(stair) : {...stair.treads, rotation: 0}, guard, undefined, {role: 'railing'});
    }
    return parts;
}
