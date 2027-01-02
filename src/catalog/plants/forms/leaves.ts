// What grows is put together from: cards with a twig of the sheet on them (atlas.ts), dark bodies inside a crown, and wood.
// For a file without pictures the same twigs become ragged stars of triangles.
import {norm3, type MeshData, type V3} from '../../../geom/mesh.ts';
import {random, type Rnd} from '../../kit/plants.ts';
import {cellAt, type Cell} from '../atlas.ts';

export {random, type Rnd};
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const far = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const clamp = (v: number, a = 0, b = 1): number => Math.max(a, Math.min(b, v));
export const around = (r: Rnd, v: number, by: number): number => v * (1 + (r() * 2 - 1) * by);
export const norm3At = (x: number, y: number, z: number): V3 => norm3([x, y, z]);
/** any direction */
export function anyway(r: Rnd): V3 {
    const y = r() * 2 - 1, a = r() * 6.2832, k = Math.sqrt(1 - y * y);
    return [Math.cos(a) * k, y, Math.sin(a) * k];
}
/** square to `n` */
export function beside(n: V3): V3 {
    return norm3(Math.abs(n[1]) > 0.9 ? cross(n, [1, 0, 0]) : cross([0, 1, 0], n));
}

/**
 * near: a few steps away. middle: across the garden. far: an outline with colour. file: for a file, without pictures.
 * Each has the same wood and the same crown, with fewer and larger pieces.
 */
export type Detail = 'near' | 'middle' | 'far' | 'file';

/** How a card is lit and coloured besides its finish: `light` 1 = as the finish says, deep in a crown less; `hue` > 0 young and yellowish, < 0 older and bluish. */
export interface Tone { light: number; hue: number }

/** Triangles with light and hue at every corner. */
export class Foliage {
    #p: number[] = [];
    #n: number[] = [];
    #t: number[] = [];
    #c: number[] = [];
    #i: number[] = [];
    readonly flat: boolean;
    /** `flat`: no pictures, so leaves are cut out of triangles */
    constructor(flat = false) {
        this.flat = flat;
    }
    get empty(): boolean { return !this.#i.length; }
    get triangles(): number { return this.#i.length / 3; }
    point(p: V3, n: V3, u: number, v: number, t: Tone): number {
        this.#p.push(...p);
        this.#n.push(...n);
        this.#t.push(u, v);
        this.#c.push(t.light, t.hue);
        return this.#p.length / 3 - 1;
    }
    /** `soft`: where its light comes from, the shape the plant has as a whole; the face looks there, too */
    face(a: number, b: number, c: number, soft: V3): void {
        const at = (i: number): V3 => [this.#p[i * 3]!, this.#p[i * 3 + 1]!, this.#p[i * 3 + 2]!], o = at(a), n = cross(sub(at(b), o), sub(at(c), o));
        this.#i.push(...(dot(n, soft) < 0 ? [a, c, b] : [a, b, c]));
    }
    /**
     * A twig from `base` along `way`, `long` and `wide`, lying across `out`. `soft` = its normal for the light, at the tip and at the base.
     * `droop` bends it in the middle.
     */
    card(cell: Cell, base: V3, way: V3, out: V3, long: number, wide: number, soft: V3, tone: Tone, droop = 0): void {
        const a = norm3(way), s = norm3(cross(a, out)), [u0, v0, q] = cellAt(cell);
        if (this.flat) return this.#star(base, a, s, long, wide, soft, tone);
        const rows = droop ? 3 : 2, ids: number[] = [];
        for (let k = 0; k < rows; k++) {
            const t = k / (rows - 1), p = add(add(base, a, long * t), [0, 1, 0], -droop * long * t * t), deep = {light: tone.light * (0.82 + 0.18 * t), hue: tone.hue};
            for (const x of [-0.5, 0.5]) ids.push(this.point(add(p, s, x * wide), norm3(add(soft, s, x * 0.35)), u0 + (x + 0.5) * q, v0 + t * q, deep));
        }
        for (let k = 0; k + 1 < rows; k++) {
            this.face(ids[k * 2]!, ids[k * 2 + 1]!, ids[k * 2 + 3]!, soft);
            this.face(ids[k * 2]!, ids[k * 2 + 3]!, ids[k * 2 + 2]!, soft);
        }
    }
    /** Four leaves of a spray, two triangles each. */
    #star(base: V3, a: V3, s: V3, long: number, wide: number, soft: V3, tone: Tone): void {
        const c = add(base, a, long * 0.42), out = norm3(soft);
        const tips: [number, number][] = [[0, 0.62], [0.52, 0.12], [-0.5, 0.2]];
        const at = (x: number, y: number, up = 0): V3 => add(add(add(c, s, x * wide), a, y * long), out, up * long);
        // for a file the texture of its leaves is laid in metres
        const pt = (x: number, y: number, up: number): number => this.point(at(x, y, up), soft, x * wide, y * long, tone);
        for (const [x, y] of tips) {
            const l = Math.hypot(x, y), ax = x / l, ay = y / l, m = l * 0.5, w = 0.19;
            const ids = [pt(-ax * 0.1, -ay * 0.1, 0.06), pt(ax * m - ay * w, ay * m + ax * w, 0.05), pt(x, y, -0.06), pt(ax * m + ay * w, ay * m - ax * w, 0.05)] as const;
            this.face(ids[0], ids[1], ids[2], soft);
            this.face(ids[0], ids[2], ids[3], soft);
        }
    }
    /** A lumpy body that fills a crown from within, so that one does not look through it. Its picture cannot be repeated on a sheet: it is laid to and fro. `shape`: where its skin is in a direction. */
    body(cell: 'mass' | 'needlemass', centre: V3, seg: number, rows: number, shape: (d: V3) => V3, tone: (d: V3) => Tone): void {
        const ids: number[][] = [], [u0, v0, q] = cellAt(cell);
        for (let j = 0; j <= rows; j++) {
            const la = (j / rows - 0.5) * Math.PI, row: number[] = [];
            for (let i = 0; i <= seg; i++) {
                const a = ((i % seg) / seg) * 6.2832, d: V3 = [Math.cos(la) * Math.cos(a), Math.sin(la), Math.cos(la) * Math.sin(a)];
                row.push(this.point(add(centre, shape(d)), norm3([d[0], d[1] + 0.12, d[2]]), u0 + (i % 2) * q, v0 + (j % 2) * q, tone(d)));
            }
            ids.push(row);
        }
        for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
            const la = ((j + 0.5) / rows - 0.5) * Math.PI, a = ((i + 0.5) / seg) * 6.2832, d: V3 = [Math.cos(la) * Math.cos(a), Math.sin(la), Math.cos(la) * Math.sin(a)];
            if (j > 0) this.face(ids[j]![i]!, ids[j + 1]![i + 1]!, ids[j]![i + 1]!, d);
            if (j < rows - 1) this.face(ids[j]![i]!, ids[j + 1]![i]!, ids[j + 1]![i + 1]!, d);
        }
    }
    /** A small round fruit, 8 triangles. */
    fruit(at: V3, radius: number, tone: Tone): void {
        const [u, v, q] = cellAt('mass'), ids = ([[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0, 1, 0], [0, -1, 0]] as V3[]).map(n => this.point(add(at, n, radius), n, u + q / 2, v + q / 2, tone));
        for (let i = 0; i < 4; i++) for (const k of [4, 5]) {
            const a = ids[i]!, b = ids[(i + 1) % 4]!, c = ids[k]!;
            this.#i.push(...(k === 4 ? [a, c, b] : [a, b, c]));
        }
    }
    build(): MeshData {
        return {positions: Float32Array.from(this.#p), normals: Float32Array.from(this.#n), uvs: Float32Array.from(this.#t), indices: Uint32Array.from(this.#i), tint: Float32Array.from(this.#c)};
    }
}

/** A place on the wood: new wood can begin there. */
export interface Node { at: V3; r: number; way: V3 }
