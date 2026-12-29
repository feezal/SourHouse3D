// Pictures of a piece without a browser: front, side, from the front right, and the plan view, in one PNG, so that whoever made it by text can see it.
// A small renderer of our own: every triangle into a depth buffer, lit from the upper left.
import {poseOf} from '../build/motion.ts';
import type {Part} from '../build/types.ts';
import type {ItemPart, SlotSpec} from '../catalog/types.ts';
import type {V3} from '../geom/mesh.ts';
import type {Finish} from '../model/types.ts';
import {MATERIALS} from './format.ts';

/** Materials whose colour comes from a setting; as in the material library, which a test compares. */
const TINTS: Record<string, Record<string, string>> = {
    wood: {
        oak: '#b98f5f', 'oak-smoked': '#6d4c33', 'oak-white': '#cdb491', grey: '#9c948a', ash: '#d3b88f', beech: '#cd9f74', birch: '#dfc79f', maple: '#dcc19b', cherry: '#ad6f45', walnut: '#75523a',
        pine: '#d3a267', spruce: '#dcb981', larch: '#b97f4e', douglas: '#c48b5c', teak: '#a4723f', bangkirai: '#8a5836',
    },
    metal: {
        steel: '#b9bab9', chrome: '#dadcdd', aluminium: '#c4c6c7', brass: '#c5a05a', gold: '#d6b05c', copper: '#bd7c5b', bronze: '#7b5d3f', black: '#29292a', white: '#ecebe7', iron: '#3b3a39', galvanised: '#a9afb1',
    },
};
export const tintOf = (f: Finish): string => {
    const by = TINTS[f.material], set = f.params?.['species'] ?? f.params?.['kind'];
    return f.color ?? (typeof set === 'string' ? by?.[set] : undefined) ?? MATERIALS[f.material]?.color ?? '#d8dcde';
};
const rgb = (c: string): V3 => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) as V3;
const unit = (v: V3): V3 => {
    const l = Math.hypot(...v) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
};

interface Solid { p: Float32Array; n: Float32Array; t: Uint32Array; color: V3; see: number }
function solids(parts: readonly ItemPart[], slots: readonly SlotSpec[]): Solid[] {
    return parts.map((q): Solid => {
        const finish = slots.find(s => s.id === q.slot)?.finish ?? q.finish ?? {material: 'paint'}, color = rgb(tintOf(finish));
        const pose = poseOf({mesh: q.mesh, motion: q.motion, state: q.state, node: {position: q.pivot ?? [0, 0, 0], rotationY: 0}} as Part), [cx, sx, cy, sy] = [Math.cos(pose.rotationX), Math.sin(pose.rotationX), Math.cos(pose.rotationY), Math.sin(pose.rotationY)];
        const p = new Float32Array(pose.mesh.positions.length), n = new Float32Array(p.length), turn = (from: Float32Array, to: Float32Array, o: V3): void => {
            for (let i = 0; i < from.length; i += 3) {
                const [x, y0, z0] = [from[i]!, from[i + 1]!, from[i + 2]!], y = y0 * cx - z0 * sx, z = y0 * sx + z0 * cx;
                to.set([x * cy + z * sy + o[0], y + o[1], z * cy - x * sy + o[2]], i);
            }
        };
        turn(pose.mesh.positions, p, pose.position);
        turn(pose.mesh.normals, n, [0, 0, 0]);
        return {p, n, t: pose.mesh.indices, color, see: q.glass ? 0.3 : finish.material === 'fabric-sheer' ? 0.6 : 1};
    });
}

export interface Sheet { width: number; height: number; color: Uint8ClampedArray; /** millimetres between two lines of the grid */ grid: number }
const VIEWS: {right: V3; up: V3; grid: boolean}[] = [
    {right: [1, 0, 0], up: [0, 1, 0], grid: true},
    {right: [0, 0, -1], up: [0, 1, 0], grid: true},
    {right: unit([1, 0, -0.62]), up: unit([-0.23, 0.9, -0.37]), grid: false},
    {right: [1, 0, 0], up: [0, 0, -1], grid: true},
];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Upper left: front. Upper right: its right side (the front is on the left). Lower left: from the front right. Lower right: from above (the front is below). */
export function drawSheet(parts: readonly ItemPart[], slots: readonly SlotSpec[], cell = 480): Sheet {
    const list = solids(parts, slots), gap = 8, side = 2 * cell + gap, color = new Uint8ClampedArray(side * side * 4).fill(255), min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
    for (const {p} of list) for (let i = 0; i < p.length; i++) {
        min[i % 3] = Math.min(min[i % 3]!, p[i]!);
        max[i % 3] = Math.max(max[i % 3]!, p[i]!);
    }
    const mid = min.map((v, i) => (v + max[i]!) / 2) as V3, reach = Math.hypot(...max.map((v, i) => v - min[i]!)) || 1;
    // one scale for the three straight views
    const flat = Math.max(...max.map((v, i) => v - min[i]!), 0.001), grid = flat > 5 ? 1000 : flat > 0.25 ? 100 : flat > 0.025 ? 10 : 1;
    VIEWS.forEach((v, i) => {
        const [x0, y0] = [(i % 2) * (cell + gap), (i >> 1) * (cell + gap)], seen = view(list, mid, v, cell * 2, (cell * 2 * 0.86) / (v.grid ? flat : reach * 0.92), v.grid ? grid / 1000 : 0);
        for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) for (let k = 0; k < 3; k++) {
            const o = ((y0 + y) * side + x0 + x) * 4 + k, a = (y * 2 * cell * 2 + x * 2) * 3 + k;
            color[o] = (seen[a]! + seen[a + 3]! + seen[a + cell * 6]! + seen[a + cell * 6 + 3]!) / 4;
        }
        // a line between the pictures
        for (let k = 0; k < cell; k++) for (const o of [(y0 + k) * side + x0 + (i % 2 ? -gap / 2 : cell + gap / 2 - 1), (y0 + (i > 1 ? -gap / 2 : cell + gap / 2 - 1)) * side + x0 + k]) if (o >= 0 && o < side * side) color.set([150, 150, 150], o * 4);
    });
    return {width: side, height: side, color, grid};
}
function view(list: readonly Solid[], mid: V3, {right, up}: {right: V3; up: V3}, n: number, scale: number, grid: number): Float32Array {
    const out = new Float32Array(n * n * 3).fill(255), depth = new Float32Array(n * n).fill(-Infinity), owner = new Int32Array(n * n).fill(-1), to = cross(right, up), light = unit([right, up, to].reduce<V3>((s, a, i) => s.map((v, k) => v + a[k]! * [-0.45, 0.75, 0.9][i]!) as V3, [0, 0, 0]));
    if (grid) {
        const [u0, v0] = [dot(mid, right), dot(mid, up)];
        const line = (at: number, across: boolean, main: boolean): void => {
            const q = Math.round(n / 2 + (across ? -(at - v0) : at - u0) * scale);
            for (let w = 0; w < (main ? 3 : 2); w++) for (let k = 0; k < n; k++) if (q + w >= 0 && q + w < n) out.set(main ? [120, 170, 210] : [222, 230, 236], (across ? (q + w) * n + k : k * n + q + w) * 3);
        };
        const reach = n / 2 / scale;
        for (const across of [false, true]) {
            const c = across ? v0 : u0;
            for (let g = Math.ceil((c - reach) / grid); g * grid < c + reach; g++) if (g) line(g * grid, across, false);
            // through the origin: the middle, and the floor
            line(0, across, true);
        }
    }
    list.map((s, i) => [s, i] as const).toSorted((a, b) => b[0].see - a[0].see).forEach(([s, id]) => {
        const xs = (i: number): V3 => {
            const q: V3 = [s.p[i * 3]! - mid[0], s.p[i * 3 + 1]! - mid[1], s.p[i * 3 + 2]! - mid[2]];
            return [n / 2 + dot(q, right) * scale, n / 2 - dot(q, up) * scale, dot(q, to)];
        };
        const lit = (i: number): number => {
            const m: V3 = [s.n[i * 3]!, s.n[i * 3 + 1]!, s.n[i * 3 + 2]!];
            return 0.5 + 0.5 * Math.max(0, dot(m, light)) + 0.08 * m[1];
        };
        for (let t = 0; t < s.t.length; t += 3) {
            const [i, j, k] = [s.t[t]!, s.t[t + 1]!, s.t[t + 2]!], [a, b, c] = [xs(i), xs(j), xs(k)], den = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
            // y runs down on the picture: what looks here runs the other way round; the back of a face is not drawn, so a face turned inside out is seen as a hole
            if (den >= -1e-9) continue;
            const [la, lb, lc] = [lit(i), lit(j), lit(k)];
            for (let y = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]))); y <= Math.min(n - 1, Math.floor(Math.max(a[1], b[1], c[1]))); y++) for (let x = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))); x <= Math.min(n - 1, Math.floor(Math.max(a[0], b[0], c[0]))); x++) {
                const u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / den, v = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / den;
                if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
                const z = a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]), o = y * n + x;
                if (z <= depth[o]!) continue;
                const l = la + u * (lb - la) + v * (lc - la);
                for (let q = 0; q < 3; q++) out[o * 3 + q] = Math.min(255, s.color[q]! * l) * s.see + out[o * 3 + q]! * (1 - s.see);
                if (s.see < 1) continue;
                depth[o] = z;
                owner[o] = id;
            }
        }
    });
    // edges: where another surface begins, or something lies clearly behind
    const step = 6 / scale;
    for (let y = 1; y < n; y++) for (let x = 1; x < n; x++) {
        const o = y * n + x;
        for (const q of [o - 1, o - n]) if (owner[o] !== owner[q] || (owner[o]! >= 0 && Math.abs(depth[o]! - depth[q]!) > step)) for (let k = 0; k < 3; k++) out[o * 3 + k]! *= 0.45;
    }
    return out;
}
