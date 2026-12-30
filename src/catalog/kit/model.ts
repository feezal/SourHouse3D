// The place where a piece of furniture is put together (see index.ts).
import {MeshBuilder} from '../../geom/mesh.ts';
import type {MeshData, V3} from '../../geom/mesh.ts';
import type {ItemPart} from '../types.ts';
import {
    alongGrain, cushion, cylinder, extrude, lathe, pillow, rectOutline, roundedBox, sphere, surface, sweep, wrap,
} from './shapes.ts';
import type {CushionOpts, ExtrudeOpts, P2, SurfaceOpts, SweepOpts, WrapOpts} from './shapes.ts';

/** How a shape (or a group) is turned about its own foot point, in degrees. */
export interface Pose {
    /** clockwise seen from above, like an item's rotation */
    turn?: number;
    /** its top leans to the BACK (−Z), e.g. a backrest */
    tilt?: number;
    /** its top leans to the RIGHT (+X) */
    roll?: number;
}
export interface GroupPose extends Pose {
    at?: V3;
    /** left becomes right */
    mirror?: boolean;
}

/** Column-major 3×3 plus a shift. */
interface Affine { m: number[]; t: V3; flip: boolean }
const ID: Affine = {m: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0], flip: false};
const mul = (a: number[], b: number[]): number[] =>
    [0, 1, 2].flatMap(c => [0, 1, 2].map(r => a[r]! * b[c * 3]! + a[3 + r]! * b[c * 3 + 1]! + a[6 + r]! * b[c * 3 + 2]!));
const turned = (m: number[], p: V3): V3 => [
    m[0]! * p[0] + m[3]! * p[1] + m[6]! * p[2], m[1]! * p[0] + m[4]! * p[1] + m[7]! * p[2], m[2]! * p[0] + m[5]! * p[1] + m[8]! * p[2],
];
function affine(o: GroupPose): Affine {
    const rad = Math.PI / 180;
    const [y, x, z] = [-(o.turn ?? 0) * rad, -(o.tilt ?? 0) * rad, -(o.roll ?? 0) * rad];
    const ry = [Math.cos(y), 0, -Math.sin(y), 0, 1, 0, Math.sin(y), 0, Math.cos(y)];
    const rx = [1, 0, 0, 0, Math.cos(x), Math.sin(x), 0, -Math.sin(x), Math.cos(x)];
    const rz = [Math.cos(z), Math.sin(z), 0, -Math.sin(z), Math.cos(z), 0, 0, 0, 1];
    const s = [o.mirror ? -1 : 1, 0, 0, 0, 1, 0, 0, 0, 1];
    return {m: mul(mul(mul(ry, rx), rz), s), t: o.at ?? [0, 0, 0], flip: o.mirror ?? false};
}
const chain = (a: Affine, b: Affine): Affine => {
    const t = turned(a.m, b.t);
    return {m: mul(a.m, b.m), t: [t[0] + a.t[0], t[1] + a.t[1], t[2] + a.t[2]], flip: a.flip !== b.flip};
};

/** With `motion`, the part is still drawn where it is in the item when closed; `pivot` is the point it moves about. */
export interface SlotFlags extends Pick<ItemPart, 'glass' | 'glow' | 'bulbs' | 'doubleSided' | 'finish' | 'motion' | 'pivot' | 'state' | 'work' | 'limb' | 'making' | 'cable'> {}

/** Parts that move are kept relative to their pivot. */
function about(mesh: MeshData, pivot?: V3): MeshData {
    return pivot ? {...mesh, positions: mesh.positions.map((x, i) => x - pivot[i % 3]!)} : mesh;
}

/** Collects the shapes of a piece by slot. */
export class Model {
    private slots = new Map<string, {slot: string; flags: SlotFlags; shaper: Shaper}>();
    /** @internal */
    current: Affine = ID;

    /** The shaper of a slot; the same slot with other flags gives a part of its own. */
    slot(slot: string, flags: SlotFlags = {}): Shaper {
        const key = `${slot}|${JSON.stringify(flags)}`;
        let s = this.slots.get(key);
        if (!s) this.slots.set(key, s = {slot, flags, shaper: new Shaper(this)});
        return s.shaper;
    }
    /** Everything made inside is moved and turned together; groups nest. */
    group(pose: GroupPose, make: () => void): void {
        const before = this.current;
        this.current = chain(before, affine(pose));
        make();
        this.current = before;
    }
    parts(): ItemPart[] {
        return [...this.slots.values()].filter(s => !s.shaper.mesh.empty)
            .map(s => ({slot: s.slot, mesh: about(s.shaper.mesh.build(), s.flags.pivot), ...s.flags}));
    }
}

/** Makes shapes in one slot. Sizes are [width x, height y, depth z]; `at` is the middle of the shape's underside. */
export class Shaper {
    readonly mesh = new MeshBuilder();
    private model: Model;
    constructor(model: Model) {
        this.model = model;
    }

    /** Any mesh of one's own. */
    add(m: MeshData, at: V3 = [0, 0, 0], pose: Pose = {}): this {
        const a = chain(this.model.current, affine({...pose, at}));
        this.mesh.append(m, p => {
            const q = turned(a.m, p);
            return [q[0] + a.t[0], q[1] + a.t[1], q[2] + a.t[2]];
        }, n => turned(a.m, n), a.flip);
        return this;
    }
    /** `r` = radius of all edges, default 3 mm; 0 = sharp (12 triangles). The grain follows the longest side. */
    box(at: V3, size: V3, o: Pose & {r?: number; seg?: number} = {}): this {
        return this.add(alongGrain(roundedBox(size, o.r ?? 0.003, o.seg), ...size), at, o);
    }
    cushion(at: V3, size: V3, o: Pose & CushionOpts = {}): this {
        return this.add(cushion(size, o), at, o);
    }
    /** a scatter cushion, standing, face to the front */
    pillow(at: V3, size: V3, o: Pose = {}): this {
        return this.add(pillow(size), at, o);
    }
    cylinder(at: V3, r: number, h: number, o: Pose & {top?: number; edge?: number; seg?: number; squash?: number} = {}): this {
        return this.add(cylinder(r, h, o), at, o);
    }
    lathe(at: V3, profile: readonly P2[], o: Pose & {seg?: number; crease?: number; squash?: number} = {}): this {
        return this.add(lathe(profile, o.seg, o), at, o);
    }
    sphere(at: V3, r: number, o: Pose & {seg?: number; squash?: number; from?: number; to?: number} = {}): this {
        return this.add(sphere(r, o), at, o);
    }
    extrude(at: V3, outline: readonly P2[], h: number, o: Pose & ExtrudeOpts = {}): this {
        return this.add(extrude(outline, h, o), at, o);
    }
    /** a plate with rounded corners in plan (`corner`) and softened rims (`r`) */
    slab(at: V3, size: V3, o: Pose & {corner?: number; r?: number} = {}): this {
        return this.extrude(at, rectOutline(size[0], size[2], o.corner ?? 0.02, (o.corner ?? 0) > 0.06 ? 9 : 5), size[1], {...o, r: Math.min(o.r ?? 0.003, o.corner || 0.02)});
    }
    tube(path: readonly V3[], r: number, o: SweepOpts = {}): this {
        return this.add(sweep(path, r, o));
    }
    /** a flat or square bar along a path: `w` across, `h` up */
    bar(path: readonly V3[], w: number, h = w, o: Omit<SweepOpts, 'section'> & {r?: number} = {}): this {
        return this.add(sweep(path, w / 2, {...o, section: rectOutline(w, h, o.r ?? 0, 2)}));
    }
    surface(nu: number, nv: number, f: (u: number, v: number) => V3, o: SurfaceOpts = {}): this {
        return this.add(surface(nu, nv, f, o));
    }
    wrap(line: readonly P2[], o: WrapOpts): this {
        return this.add(wrap(line, o));
    }
    /** a tapered leg from its top to its foot (radii); `square` for an edged one. Both ends are cut level. */
    leg(top: V3, foot: V3, rTop: number, rFoot = rTop, o: {square?: boolean; seg?: number} = {}): this {
        const [dx, dz] = [top[0] - foot[0], top[2] - foot[2]];
        const h = top[1] - foot[1], lean = (m: MeshData): MeshData => {
            const p = m.positions.slice();
            for (let i = 0; i < p.length; i += 3) {
                const t = p[i + 1]! / h;
                const f = o.square ? (rFoot + (rTop - rFoot) * t) / rTop : 1;
                p[i] = p[i]! * f + dx * t;
                p[i + 2] = p[i + 2]! * f + dz * t;
            }
            return {...m, positions: p};
        };
        const m = o.square ? roundedBox([rTop * 2, h, rTop * 2], Math.min(0.004, rFoot * 0.4), 1)
            : cylinder(rFoot, h, {top: rTop, seg: o.seg ?? 12});
        // the grain runs along u, so along the leg
        const uvs = m.uvs.slice();
        for (let i = 0; i < uvs.length; i += 2) [uvs[i], uvs[i + 1]] = [m.uvs[i + 1]!, m.uvs[i]!];
        return this.add(lean({...m, uvs}), foot);
    }
    /** lamp shade: a thin open cone, radii below and above */
    shade(at: V3, rLow: number, rTop: number, h: number, o: Pose & {wall?: number; seg?: number} = {}): this {
        const w = o.wall ?? 0.002;
        return this.lathe(at, [[rLow - w, 0], [rLow, 0], [rTop, h], [rTop - w, h], [rLow - w, 0]], {seg: 36, ...o});
    }
    /** `count` equal bars side by side along `along`, filling the size from edge to edge */
    slats(at: V3, size: V3, count: number, along: 'x' | 'y' | 'z', o: {gap?: number; r?: number} = {}): this {
        const k = {x: 0, y: 1, z: 2}[along], total = size[k]!, gap = o.gap ?? total / count * 0.35;
        const each = (total - gap * (count - 1)) / count;
        for (let i = 0; i < count; i++) {
            const s = [...size] as V3, p = [...at] as V3;
            s[k] = each;
            p[k] = at[k]! + i * (each + gap) + (k === 1 ? 0 : each / 2 - total / 2);
            this.box(p, s, {r: o.r ?? 0.002, seg: 1});
        }
        return this;
    }
    /**
     * A handle on a front; `at` is its middle ON the front's surface, which looks to +Z.
     * 'bar': round bar on two posts, 'bow': bent flat bow, 'knob', 'edge': slim profile gripped from above.
     */
    handle(at: V3, kind: 'bar' | 'bow' | 'knob' | 'edge', length = 0.16, o: {vertical?: boolean; out?: number; r?: number} = {}): this {
        const [x, y, z] = at, l = length / 2, out = o.out ?? 0.028, r = o.r ?? 0.005;
        const p = (a: number, q: number): V3 => (o.vertical ? [x, y + a, z + q] : [x + a, y, z + q]);
        if (kind === 'knob') {
            return this.lathe(at, [[0.005, 0], [0.005, 0.012], [0.013, 0.018], [0.014, 0.024], [0.01, 0.027], [0, 0.027]], {seg: 14, tilt: -90});
        }
        if (kind === 'edge') return this.box([x, y - (o.vertical ? l : 0.004), z + 0.009], o.vertical ? [0.008, length, 0.018] : [length, 0.008, 0.018], {r: 0.002});
        if (kind === 'bow') return this.tube(roundPath3([p(-l, 0), p(-l * 0.86, out), p(l * 0.86, out), p(l, 0)]), r);
        this.tube([p(-l, out), p(l, out)], r, {sides: 10});
        for (const s of [-1, 1]) this.tube([p(s * l * 0.8, 0), p(s * l * 0.8, out)], r * 0.8);
        return this;
    }
    /** a curtain hanging down: `folds` waves over the width, ±depth/2 deep; `at` is the middle of its lower edge */
    drape(at: V3, size: V3, folds: number, o: {thickness?: number; gather?: number} = {}): this {
        const [w, h, d] = size, g = o.gather ?? 0.12;
        return this.surface(folds * 6, 6, (u, v) => {
            const a = u * folds * 2 * Math.PI;
            // falls wider and a little irregular towards the hem
            const amp = d / 2 * (1 - g * (1 - v) * (0.5 + 0.5 * Math.sin(a * 0.37 + 1)));
            return [at[0] + (u - 0.5) * w, at[1] + v * h, at[2] + Math.sin(a) * amp];
        }, {thickness: o.thickness ?? 0.002});
    }
}

function roundPath3(p: V3[]): V3[] {
    const mid = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const [a, b, c, d] = p as [V3, V3, V3, V3];
    const out: V3[] = [a];
    for (const [q, r, s] of [[mid(a, b, 0.5), b, mid(b, c, 0.12)], [mid(b, c, 0.88), c, mid(c, d, 0.5)]] as [V3, V3, V3][]) {
        for (let i = 0; i <= 4; i++) out.push(mid(mid(q, r, i / 4), mid(r, s, i / 4), i / 4));
    }
    return [...out, d];
}
