// A recipe with its size and parameters → meshes. The shapes of the format are translated to the kit of the catalogue here, and nowhere else.
// Whatever a formula gives, it ends: every count has a limit (format.ts), and a shape that makes no sense is left out. With `watch`, what is left
// out and where every shape lies is written down, for the checker.
import {Model, type Shaper, type SlotFlags} from '../catalog/kit/model.ts';
import {cushion, cylinder, ellipseOutline, extrude, lathe, rectOutline, roundPath, roundedBox, alongGrain, sphere, spline, sweep, type P2} from '../catalog/kit/shapes.ts';
import type {ItemPart, ItemSize, Params, PlanPath} from '../catalog/types.ts';
import {ellipsePath, linePath, polyPath, rectPath} from '../catalog/kit/symbols.ts';
import type {MeshData, V3} from '../geom/mesh.ts';
import {compile, type Env, type Run, type Scope} from './formula.ts';
import {LIMITS, type ModelDef, type Num, type Opens, type Outline, type Shape} from './format.ts';

const MM = 0.001, RAD = Math.PI / 180;
/** metres → millimetres without the crumbs of binary fractions, or floor() would lose one */
export const toMm = (m: number): number => Math.round(m * 1e6) / 1e3;
export const toM = (mm: number): number => Math.round(mm * 10) / 1e4;

export interface Watch {
    /** a shape that was left out, or cut down to a limit */
    odd(path: string, wrong: string, right: string): void;
    /** the box around a shape, closed, in metres */
    box(path: string, min: V3, max: V3): void;
}
export class TooMuch extends Error {}
/** a number that is none, or a length of nothing: the shape is left out */
class Odd extends Error {
    readonly path: string;
    readonly right: string;
    constructor(path: string, wrong: string, right: string) {
        super(wrong);
        this.path = path;
        this.right = right;
    }
}

/** What a recipe can count with. */
export class Values {
    readonly #scope: Scope;
    readonly #runs = new Map<string, Run>();
    readonly #model: ModelDef;
    constructor(model: ModelDef) {
        this.#model = model;
        const scope = new Map<string, readonly string[] | null>([['width', null], ['depth', null], ['height', null]]);
        for (const p of model.parameters ?? []) scope.set(p.id, p.type === 'choice' ? p.options.map(o => o.id) : null);
        for (const k of Object.keys(model.values ?? {})) scope.set(k, null);
        const look = (list: readonly Shape[]): void => {
            for (const s of list) {
                if (s.shape === 'repeat') scope.set(s.index ?? 'i', null);
                if ('shapes' in s) look(s.shapes);
            }
        };
        look(model.shapes ?? []);
        this.#scope = scope;
    }
    /** `size` in metres, parameters as the house keeps them (lengths in metres) */
    env(size: ItemSize, params: Params): Env {
        const env = Object.create(null) as Env;
        Object.assign(env, {width: toMm(size.w), depth: toMm(size.d), height: toMm(size.h)});
        for (const p of this.#model.parameters ?? []) {
            const v = params[p.id];
            env[p.id] = p.type === 'number' ? (typeof v === 'number' ? (p.unit === 'mm' ? toMm(v) : v) : p.default)
                : p.type === 'switch' ? Number(typeof v === 'boolean' ? v : p.default) : Math.max(0, p.options.findIndex(o => o.id === (typeof v === 'string' ? v : p.default)));
        }
        for (const [k, n] of Object.entries(this.#model.values ?? {})) env[k] = this.of(n, env);
        return env;
    }
    of(n: Num, env: Env): number {
        if (typeof n === 'number') return n;
        let run = this.#runs.get(n);
        if (!run) this.#runs.set(n, run = compile(n, this.#scope));
        return run(env);
    }
}

export function buildRecipe(model: ModelDef, values: Values, size: ItemSize, params: Params, watch?: Watch): ItemPart[] {
    const m = new Model(), env = values.env(size, params), flags = new Map((model.surfaces ?? []).map(s => [s.id, {...(s.material === 'glass' ? {glass: true} : {}), ...(s.glows ? {glow: true} : {})}]));
    const seen: {shaper: Shaper; from: number; to: number; path: string}[] = [];
    let made = 0, triangles = 0, moves: SlotFlags = {};

    const num = (n: Num, path: string): number => {
        const v = values.of(n, env);
        if (!Number.isFinite(v)) throw new Odd(path, `${typeof n === 'string' ? `"${n}"` : n} gives no number (a division by zero, or the root of something negative)`, 'keep the divisor above zero with max(1, …)');
        if (Math.abs(v) > LIMITS.far) throw new Odd(path, `it is ${Math.round(v)} mm`, `at most ${LIMITS.far}`);
        return v;
    };
    const len = (n: Num, path: string): number => {
        const v = num(n, path);
        if (v < 0.05) throw new Odd(path, `it is ${Math.round(v * 100) / 100} mm long`, 'a length has to be more than 0 for every size and parameter that is possible: use max(…), "if", or a larger "min"');
        return v * MM;
    };
    const v3 = (v: readonly [Num, Num, Num], path: string): V3 => v.map((n, i) => num(n, `${path}[${i}]`) * MM) as V3;
    const outline = (o: Outline, path: string): P2[] => {
        if ('ellipse' in o) {
            const [a, b] = o.ellipse.map((n, i) => len(n, `${path}.ellipse[${i}]`)) as P2;
            return ellipseOutline(a / 2, b / 2, Math.max(a, b) < 0.06 ? 20 : 40);
        }
        if ('rectangle' in o) {
            const [a, b] = o.rectangle.map((n, i) => len(n, `${path}.rectangle[${i}]`)) as P2, r = o.round === undefined ? 0 : Math.max(0, num(o.round, `${path}.round`) * MM);
            return rectOutline(a, b, r, r > 0.06 ? 9 : 5);
        }
        const pts = o.map((p, i) => ({p: [num(p[0], `${path}[${i}][0]`) * MM, num(p[1], `${path}[${i}][1]`) * MM] as P2, r: p[2] === undefined ? 0 : Math.max(0, num(p[2], `${path}[${i}][2]`) * MM)}))
            .filter((q, i, all) => Math.hypot(q.p[0] - all.at(i - 1)!.p[0], q.p[1] - all.at(i - 1)!.p[1]) > 1e-5);
        const ring = pts.flatMap(({p, r}, i): P2[] => (r > 0 ? corner(pts.at(i - 1)!.p, p, pts[(i + 1) % pts.length]!.p, r) : [p]));
        const area = ring.reduce((s, p, i) => s + p[0] * ring[(i + 1) % ring.length]![1] - ring[(i + 1) % ring.length]![0] * p[1], 0) / 2;
        if (ring.length < 3 || Math.abs(area) < 1e-7) throw new Odd(path, 'the outline has no area', 'at least three points that are not on one line');
        return ring;
    };
    const add = (surface: string, mesh: MeshData, path: string, s: {at?: [Num, Num, Num]; turn?: Num; tilt?: Num; roll?: Num} = {}): void => {
        if ((triangles += mesh.indices.length / 3) > LIMITS.triangles.recipe) throw new TooMuch(`more than ${LIMITS.triangles.recipe} triangles`);
        const shaper = m.slot(surface, {...flags.get(surface), ...moves}), from = shaper.mesh.vertexCount;
        shaper.add(mesh, s.at ? v3(s.at, `${path}.at`) : [0, 0, 0], {turn: s.turn === undefined ? 0 : num(s.turn, `${path}.turn`), tilt: s.tilt === undefined ? 0 : num(s.tilt, `${path}.tilt`), roll: s.roll === undefined ? 0 : num(s.roll, `${path}.roll`)});
        if (watch) seen.push({shaper, from, to: shaper.mesh.vertexCount, path});
    };
    const opening = (o: Opens, path: string): SlotFlags => {
        const {m: a, t, flip} = m.current, state = Math.min(1, Math.max(0, num(o.share, `${path}.share`)));
        const turned = (p: V3): V3 => [0, 1, 2].map(r => a[r]! * p[0] + a[3 + r]! * p[1] + a[6 + r]! * p[2]) as V3;
        if (o.how === 'slides') return {motion: {type: 'slide', by: turned(v3(o.by!, `${path}.by`))}, pivot: [0, 0, 0], state};
        const q = turned(v3(o.at!, `${path}.at`)), pivot: V3 = [q[0] + t[0], q[1] + t[1], q[2] + t[2]], angle = num(o.angle!, `${path}.angle`) * RAD;
        // a door of a mirrored pair opens the other way round; a flap tips towards the side its front is on
        return o.how === 'turns' ? {motion: {type: 'hinge', turn: flip ? angle : -angle}, pivot, state} : {motion: {type: 'tilt', turn: a[8]! < 0 ? angle : -angle}, pivot, state};
    };

    const one = (s: Shape, path: string): void => {
        if (s.if !== undefined && !num(s.if, `${path}.if`)) return;
        if (!('shapes' in s) && ++made > LIMITS.made) throw new TooMuch(`more than ${LIMITS.made} shapes, counting what "repeat" and "mirror" make`);
        /** its depth ÷ its width */
        const oval = (n: Num | undefined): {squash?: number} => {
            if (n === undefined) return {};
            const v = num(n, `${path}.oval`);
            if (v < 0.01 || v > 100) throw new Odd(`${path}.oval`, `it is ${v}`, 'its depth divided by its width, like "depth / width"');
            return {squash: v};
        };
        const round = (n: Num | undefined, usual: number): number => (n === undefined ? usual : Math.max(0, num(n, `${path}.round`) * MM));
        switch (s.shape) {
            case 'box': {
                const z = s.size.map((n, i) => len(n, `${path}.size[${i}]`)) as V3;
                return add(s.surface, alongGrain(roundedBox(z, round(s.round, 0.002)), ...z), path, s);
            }
            case 'cushion': {
                const z = s.size.map((n, i) => len(n, `${path}.size[${i}]`)) as V3, low = Math.min(...z);
                const crown = Math.min(z[1] * 0.6, s.crown === undefined ? z[1] * 0.14 : Math.max(0, num(s.crown, `${path}.crown`) * MM));
                return add(s.surface, cushion(z, {r: Math.min(low / 2, round(s.round, low * 0.28)), crown, bulge: Math.min(0.008, low * 0.05)}), path, s);
            }
            case 'cylinder': {
                const r = len(s.radius, `${path}.radius`), top = s.topRadius === undefined ? r : Math.max(0, num(s.topRadius, `${path}.topRadius`) * MM), h = len(s.height, `${path}.height`);
                return add(s.surface, cylinder(r, h, {top, edge: round(s.round, 0.002), ...oval(s.oval)}), path, s);
            }
            case 'ball': {
                const [w, h, d] = s.size.map((n, i) => len(n, `${path}.size[${i}]`)) as V3, q = sphere(1, {seg: Math.max(w, h, d) < 0.05 ? 12 : Math.max(w, h, d) < 0.4 ? 24 : 32});
                const positions = q.positions.map((v, i) => v * [w, h, d][i % 3]! / 2), normals = q.normals.slice();
                for (let i = 0; i < normals.length; i += 3) {
                    const n = [normals[i]! / w, normals[i + 1]! / h, normals[i + 2]! / d], l = Math.hypot(...n) || 1;
                    normals.set(n.map(v => v / l), i);
                }
                return add(s.surface, {...q, positions, normals, uvs: q.uvs.map(v => v * Math.max(w, d) / 2)}, path, s);
            }
            case 'turned': {
                let p = s.profile.map(([r, y], i): P2 => [Math.max(0, num(r, `${path}.profile[${i}][0]`) * MM), num(y, `${path}.profile[${i}][1]`) * MM]);
                p = p.filter((q, i) => !i || Math.hypot(q[0] - p[i - 1]![0], q[1] - p[i - 1]![1]) > 1e-6);
                const [a, b] = [p[0]!, p.at(-1)!], ring = p.length > 3 && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-5;
                if (s.smooth && p.length > 2) p = spline(p, Math.max(1, Math.min(5, Math.floor(LIMITS.points / p.length))), false).map(([r, y]): P2 => [Math.max(0, r), y]);
                // what is not closed gets a flat end, so there is nothing to look into
                if (!ring) p = [...(a[0] > 1e-5 ? [[0, a[1]] as P2] : []), ...p, ...(b[0] > 1e-5 ? [[0, b[1]] as P2] : [])];
                const area = p.reduce((sum, q, i) => sum + q[0] * p[(i + 1) % p.length]![1] - p[(i + 1) % p.length]![0] * q[1], 0), wide = Math.max(...p.map(q => q[0]));
                if (Math.abs(area) < 1e-9) throw new Odd(`${path}.profile`, 'the profile has no area', 'points [radius, height] along the outside, from below upwards');
                return add(s.surface, lathe(area < 0 ? p.toReversed() : p, wide < 0.015 ? 10 : wide < 0.05 ? 16 : wide < 0.2 ? 28 : 40, {crease: s.smooth ? 60 : 38, ...oval(s.oval)}), path, s);
            }
            case 'extruded': {
                const t = len(s.thickness, `${path}.thickness`), holes = s.holes?.map((h, i) => outline(h, `${path}.holes[${i}]`));
                return add(s.surface, extrude(outline(s.outline, `${path}.outline`), t, {axis: s.faces === 'front' ? 'z' : s.faces === 'side' ? 'x' : 'y', r: Math.min(t / 2, round(s.round, 0.001)), ...(holes?.length ? {holes} : {})}), path, s);
            }
            case 'tube': {
                let p = s.path.map((q, i) => v3(q, `${path}.path[${i}]`));
                p = p.filter((q, i) => !i || Math.hypot(...q.map((v, k) => v - p[i - 1]![k]!)) > 1e-5);
                if (p.length < 2) throw new Odd(`${path}.path`, 'all its points are in one place', 'at least two different points');
                const bend = s.bend === undefined ? 0 : Math.max(0, num(s.bend, `${path}.bend`) * MM), closed = s.closed === true && p.length > 2;
                if (bend) p = roundPath(p, bend, 5, closed);
                if (!s.bar) return add(s.surface, sweep(p, len(s.radius!, `${path}.radius`), {closed}), path);
                const [w, h] = s.bar.map((n, i) => len(n, `${path}.bar[${i}]`)) as P2;
                return add(s.surface, sweep(p, w / 2, {closed, section: rectOutline(w, h, Math.min(0.001, w / 4, h / 4), 1)}), path);
            }
            case 'leg': {
                const [p, q] = [v3(s.from, `${path}.from`), v3(s.to, `${path}.to`)], [r, e] = [len(s.radius, `${path}.radius`), s.endRadius === undefined ? len(s.radius, `${path}.radius`) : len(s.endRadius, `${path}.endRadius`)];
                if (Math.abs(p[1] - q[1]) < 0.001) throw new Odd(path, 'both ends of the leg are at the same height', '"from" is its upper end and "to" its foot; use "tube" for what lies level');
                const [top, foot, a, b] = p[1] > q[1] ? [p, q, r, e] : [q, p, e, r], own = new Model();
                own.slot('x').leg(top, foot, a, b, {square: s.square ?? false});
                return add(s.surface, own.slot('x').mesh.build(), path);
            }
            case 'group': {
                const before = moves;
                m.group({at: s.at ? v3(s.at, `${path}.at`) : [0, 0, 0], turn: s.turn === undefined ? 0 : num(s.turn, `${path}.turn`), tilt: s.tilt === undefined ? 0 : num(s.tilt, `${path}.tilt`), roll: s.roll === undefined ? 0 : num(s.roll, `${path}.roll`)}, () => {
                    if (s.opens) moves = opening(s.opens, `${path}.opens`);
                    all(s.shapes, `${path}.shapes`);
                });
                moves = before;
                return;
            }
            case 'mirror': {
                all(s.shapes, `${path}.shapes`);
                if (s.across !== 'z') m.group({mirror: true}, () => all(s.shapes, `${path}.shapes`));
                if (s.across !== 'x') m.group({mirror: true, turn: 180}, () => all(s.shapes, `${path}.shapes`));
                if (s.across === 'xz') m.group({turn: 180}, () => all(s.shapes, `${path}.shapes`));
                return;
            }
            case 'repeat': {
                const name = s.index ?? 'i', before = env[name], asked = Math.round(num(s.count, `${path}.count`)), count = Math.min(LIMITS.repeats, asked);
                if (asked > count) watch?.odd(`${path}.count`, `it is ${asked}`, `at most ${LIMITS.repeats}`);
                const step = s.step ? v3(s.step, `${path}.step`) : [0, 0, 0] as V3, turn = s.turn === undefined ? 0 : num(s.turn, `${path}.turn`);
                for (let i = 0; i < count; i++) {
                    env[name] = i;
                    m.group({at: [step[0] * i, step[1] * i, step[2] * i], turn: turn * i}, () => all(s.shapes, `${path}.shapes`));
                }
                if (before === undefined) delete env[name];
                else env[name] = before;
            }
        }
    };
    const all = (list: readonly Shape[], path: string): void => list.forEach((s, i) => {
        const frame = m.current, moving = moves;
        try {
            one(s, `${path}[${i}]`);
        } catch (e) {
            if (!(e instanceof Odd)) throw e;
            m.current = frame;
            moves = moving;
            watch?.odd(e.path, e.message, e.right);
        }
    });
    all(model.shapes ?? [], 'shapes');
    if (watch) {
        const built = new Map<Shaper, Float32Array>();
        for (const {shaper, from, to, path} of seen) {
            if (!built.has(shaper)) built.set(shaper, shaper.mesh.build().positions);
            const p = built.get(shaper)!, min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
            for (let i = from * 3; i < to * 3; i++) {
                min[i % 3] = Math.min(min[i % 3]!, p[i]!);
                max[i % 3] = Math.max(max[i % 3]!, p[i]!);
            }
            watch.box(path, min, max);
        }
    }
    return m.parts();
}

/** The corner at `p` rounded with radius `r`, as far as its two sides are long enough. */
function corner(a: P2, p: P2, c: P2, r: number): P2[] {
    return roundPath([[a[0], a[1], 0], [p[0], p[1], 0], [c[0], c[1], 0]], r, r > 0.06 ? 8 : 5).slice(1, -1).map(([x, y]): P2 => [x, y]);
}

const STYLES: Record<string, PlanPath['style']> = {outline: 'body', soft: 'soft', line: 'line', hidden: 'dash'};
/** The symbol the package draws itself; null: it has none. */
export function planOf(model: ModelDef, values: Values, size: ItemSize, params: Params): PlanPath[] | null {
    if (!model.plan) return null;
    const env = values.env(size, params), mm = (n: Num): number => {
        const v = values.of(n, env) * MM;
        return Number.isFinite(v) ? Math.max(-LIMITS.far * MM, Math.min(LIMITS.far * MM, v)) : 0;
    };
    return model.plan.flatMap((p): PlanPath[] => {
        if (p.if !== undefined && !values.of(p.if, env)) return [];
        const style = STYLES[p.style ?? (p.draw === 'line' ? 'line' : 'outline')]!;
        if (p.draw === 'line') {
            const pts = p.points.map(([x, z]): P2 => [mm(x), mm(z)]);
            return [{style, d: p.closed ? polyPath(pts) : linePath(...pts)}];
        }
        const [x, z] = p.at ? [mm(p.at[0]), mm(p.at[1])] : [0, 0], [w, d] = [mm(p.size[0]), mm(p.size[1])];
        if (w <= 0 || d <= 0) return [];
        return [{style, d: p.draw === 'ellipse' ? ellipsePath(x, z, w / 2, d / 2) : rectPath(x, z, w, d, p.round === undefined ? 0 : Math.max(0, mm(p.round)))}];
    });
}
