// The neutral mesh every builder produces and every consumer (3D view, GLB, OBJ) reads. World axes (Y up), metres.
import earcut from 'earcut';

export type V3 = [number, number, number];

export interface MeshData {
    positions: Float32Array;
    normals: Float32Array;
    /** texture coordinates in METRES along the surface, so a material's real-world scale just works */
    uvs: Float32Array;
    indices: Uint32Array;
    /** leaves: two for each vertex, how much light comes there and how young the leaf is (catalog/plants) */
    tint?: Float32Array;
}

const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function norm3(a: V3): V3 {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
}
/** The normal of a polygon that runs counter-clockwise seen from outside (Newell). */
export function polygonNormal(pts: readonly V3[]): V3 {
    const n: V3 = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) {
        const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
        n[0] += (a[1] - b[1]) * (a[2] + b[2]);
        n[1] += (a[2] - b[2]) * (a[0] + b[0]);
        n[2] += (a[0] - b[0]) * (a[1] + b[1]);
    }
    return norm3(n);
}

/** Default texture axes for a flat face: u horizontal along the face, v up the face (floors: u = +X, v = +Z). */
export function faceAxes(n: V3): {u: V3; v: V3} {
    if (Math.abs(n[1]) > 0.999) return {u: [1, 0, 0], v: [0, 0, 1]};
    const u = norm3(cross3([0, 1, 0], n));
    const v = norm3(cross3(n, u));
    return {u, v};
}

export class MeshBuilder {
    private p: number[] = [];
    private n: number[] = [];
    private t: number[] = [];
    private i: number[] = [];

    get vertexCount(): number {
        return this.p.length / 3;
    }
    get triangleCount(): number {
        return this.i.length / 3;
    }
    get empty(): boolean {
        return this.i.length === 0;
    }

    vertex(p: V3, n: V3, u = 0, v = 0): number {
        this.p.push(p[0], p[1], p[2]);
        this.n.push(n[0], n[1], n[2]);
        this.t.push(u, v);
        return this.p.length / 3 - 1;
    }

    /** Gives the vertices from `from` on another place in the texture. */
    texture(from: number, at: (p: V3) => readonly [number, number]): void {
        for (let k = from; k < this.vertexCount; k++) [this.t[2 * k], this.t[2 * k + 1]] = at([this.p[3 * k]!, this.p[3 * k + 1]!, this.p[3 * k + 2]!]);
    }

    /** Counter-clockwise from outside. */
    triangle(a: number, b: number, c: number): void {
        this.i.push(a, b, c);
    }

    /**
     * A flat polygon with holes in space. The winding does not matter: the face looks along `normal` (default: the
     * outline's own normal). UVs are the projection onto the face axes; `uvOrigin` shifts them.
     */
    polygon(outline: readonly V3[], opts: {holes?: readonly (readonly V3[])[]; normal?: V3; axes?: {u: V3; v: V3}; uvOrigin?: V3} = {}): void {
        if (outline.length < 3) return;
        const own = polygonNormal(outline);
        const n = opts.normal ? norm3(opts.normal) : own;
        const {u, v} = opts.axes ?? faceAxes(n);
        const o = opts.uvOrigin ?? [0, 0, 0];
        const flat: number[] = [], holeStarts: number[] = [];
        const all: V3[] = [];
        // triangulate in a basis of the face itself, whatever the texture axes are
        const b = faceAxes(own);
        const put = (ring: readonly V3[]) => {
            for (const q of ring) {
                all.push(q);
                flat.push(dot3(q, b.u), dot3(q, b.v));
            }
        };
        put(outline);
        for (const h of opts.holes ?? []) {
            if (h.length < 3) continue;
            holeStarts.push(all.length);
            put(h);
        }
        const tris = earcut(flat, holeStarts);
        const base = this.vertexCount;
        for (const q of all) {
            const r = sub3(q, o);
            this.vertex(q, n, dot3(r, u), dot3(r, v));
        }
        for (let k = 0; k < tris.length; k += 3) {
            const a = tris[k]!, c1 = tris[k + 1]!, c2 = tris[k + 2]!;
            const m = cross3(sub3(all[c1]!, all[a]!), sub3(all[c2]!, all[a]!));
            if (dot3(m, n) >= 0) this.triangle(base + a, base + c1, base + c2);
            else this.triangle(base + a, base + c2, base + c1);
        }
    }

    /** An axis-aligned box from min to max. */
    box(min: V3, max: V3): void {
        const [x0, y0, z0] = min, [x1, y1, z1] = max;
        const f = (pts: V3[], n: V3) => this.polygon(pts, {normal: n, uvOrigin: min});
        f([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
        f([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1]);
        f([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0]);
        f([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]);
        f([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0]);
        f([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
    }

    /** Append another mesh, optionally moved by a function on points (and one on normals). */
    append(m: MeshData, point: (p: V3) => V3 = p => p, normal: (n: V3) => V3 = n => n, flip = false): void {
        const base = this.vertexCount;
        for (let k = 0; k < m.positions.length / 3; k++) {
            this.vertex(
                point([m.positions[k * 3]!, m.positions[k * 3 + 1]!, m.positions[k * 3 + 2]!]),
                normal([m.normals[k * 3]!, m.normals[k * 3 + 1]!, m.normals[k * 3 + 2]!]),
                m.uvs[k * 2]!, m.uvs[k * 2 + 1]!,
            );
        }
        for (let k = 0; k < m.indices.length; k += 3) {
            const a = base + m.indices[k]!, b = base + m.indices[k + 1]!, c = base + m.indices[k + 2]!;
            if (flip) this.triangle(a, c, b);
            else this.triangle(a, b, c);
        }
    }

    build(): MeshData {
        return {
            positions: new Float32Array(this.p), normals: new Float32Array(this.n),
            uvs: new Float32Array(this.t), indices: new Uint32Array(this.i),
        };
    }
}
