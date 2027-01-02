// The body a plant seems to have from some way off: a closed, smooth skin around its leaves. For outlines; a line around every leaf would be noise.
import type {MeshData} from '../../geom/mesh.ts';
import {formKey, plantForm, type FormChoice} from './form.ts';

const ROWS = 20, ROUND = 16;
const known = new Map<string, MeshData>();
/** In the same box of 1 × 1 × 1 as the form. */
export function envelope(c: FormChoice): MeshData {
    const key = formKey(c), there = known.get(key);
    if (there) return there;
    const out = new Float64Array((ROWS + 1) * ROUND), any = new Uint8Array(ROWS + 1);
    for (const {mesh: {positions: p, indices: x}} of plantForm(c, 'middle')) for (let i = 0; i < x.length; i++) {
        // the corners of a card are empty: the leaves end halfway to its middle
        const f = i - (i % 3), q = [0, 1, 2].map(k => p[x[i]! * 3 + k]! * 0.55 + ((p[x[f]! * 3 + k]! + p[x[f + 1]! * 3 + k]! + p[x[f + 2]! * 3 + k]!) / 3) * 0.45) as [number, number, number];
        const a = (Math.atan2(q[2], q[0]) / 6.2831853 + 1) * ROUND, j = Math.min(ROWS, Math.max(0, Math.round(q[1] * ROWS)));
        any[j] = 1;
        for (const k of [Math.floor(a), Math.ceil(a)]) out[j * ROUND + (k % ROUND)] = Math.max(out[j * ROUND + (k % ROUND)]!, Math.hypot(q[0], q[2]));
    }
    // along a bare trunk there are few points: there it is as slim as the slimmer of its neighbours
    const full = [...any.keys()].filter(j => any[j]);
    for (let j = 0; j <= ROWS; j++) if (!any[j]) {
        const below = full.findLast(x => x < j) ?? full[0]!, above = full.find(x => x > j) ?? full.at(-1)!;
        for (let k = 0; k < ROUND; k++) out[j * ROUND + k] = Math.min(out[below * ROUND + k]!, out[above * ROUND + k]!);
    }
    const at = (j: number, k: number): number => out[j * ROUND + ((k + ROUND) % ROUND)]!;
    const positions: number[] = [], indices: number[] = [];
    for (let j = 0; j <= ROWS; j++) for (let k = 0; k < ROUND; k++) {
        const a = (k / ROUND) * 6.2831853, r = Math.min(0.5, (at(j, k) * 2 + at(j, k - 1) + at(j, k + 1) + (any[j] ? at(Math.max(0, j - 1), k) + at(Math.min(ROWS, j + 1), k) : at(j, k) * 2)) / 6 + 0.004);
        positions.push(Math.cos(a) * r, j / ROWS, Math.sin(a) * r);
        if (j < ROWS) { const p = j * ROUND + k, q = j * ROUND + ((k + 1) % ROUND); indices.push(p, p + ROUND, q + ROUND, p, q + ROUND, q); }
    }
    const low = positions.length / 3;
    positions.push(0, 0, 0, 0, 1, 0);
    for (let k = 0; k < ROUND; k++) indices.push(low, k, (k + 1) % ROUND, low + 1, ROWS * ROUND + ((k + 1) % ROUND), ROWS * ROUND + k);
    const mesh: MeshData = {positions: Float32Array.from(positions), normals: new Float32Array(positions.length), uvs: new Float32Array((positions.length / 3) * 2), indices: Uint32Array.from(indices)};
    known.set(key, mesh);
    if (known.size > 300) known.delete(known.keys().next().value!);
    return mesh;
}
/** A box as large as what is cut with straight faces. */
export const BOX: MeshData = {positions: Float32Array.from([0, 1].flatMap(y => [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].flatMap(([x, z]) => [x!, y, z!]))), normals: new Float32Array(24), uvs: new Float32Array(16),
    indices: Uint32Array.from([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, ...[0, 1, 2, 3].flatMap(k => { const q = (k + 1) % 4; return [k, k + 4, q + 4, k, q + 4, q]; })])};
