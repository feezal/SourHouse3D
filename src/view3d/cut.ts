// Cuts walls at a height, with a clean top like the section on a paper plan. Runs on the CPU for the few walls that are moving,
// so shadows, picking and outlines all see the same shape. Pure.
import {MeshBuilder, type MeshData, type V3} from '../geom/mesh.ts';
import type {Pt} from '../model/types.ts';

export type Segment = [Pt, Pt];

export function topOf(m: MeshData): number {
    let y = -Infinity;
    for (let i = 1; i < m.positions.length; i += 3) if (m.positions[i]! > y) y = m.positions[i]!;
    return y;
}

/** What is below `y`; the edges of the cut are added to `edges`. */
export function clipBelow(m: MeshData, y: number, edges: Segment[]): MeshData {
    const P = m.positions, N = m.normals, T = m.uvs;
    const p: number[] = [], n: number[] = [], t: number[] = [], idx: number[] = [];
    const kept = new Map<number, number>();
    const keep = (i: number): number => {
        let k = kept.get(i);
        if (k === undefined) {
            k = p.length / 3;
            p.push(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!);
            n.push(N[i * 3]!, N[i * 3 + 1]!, N[i * 3 + 2]!);
            t.push(T[i * 2]!, T[i * 2 + 1]!);
            kept.set(i, k);
        }
        return k;
    };
    const between = (a: number, b: number): number => {
        const ya = P[a * 3 + 1]!, f = (y - ya) / (P[b * 3 + 1]! - ya);
        const mix = (A: Float32Array, s: number, o: number) => A[a * s + o]! + (A[b * s + o]! - A[a * s + o]!) * f;
        p.push(mix(P, 3, 0), y, mix(P, 3, 2));
        n.push(mix(N, 3, 0), mix(N, 3, 1), mix(N, 3, 2));
        t.push(mix(T, 2, 0), mix(T, 2, 1));
        return p.length / 3 - 1;
    };
    const eps = 1e-5;
    for (let i = 0; i < m.indices.length; i += 3) {
        const tri = [m.indices[i]!, m.indices[i + 1]!, m.indices[i + 2]!] as const;
        const up = tri.map(v => P[v * 3 + 1]! > y + eps);
        const count = up.filter(Boolean).length;
        if (count === 3) continue;
        if (count === 0) {
            idx.push(keep(tri[0]), keep(tri[1]), keep(tri[2]));
            continue;
        }
        // start with the vertex that is alone on its side
        const lone = up.findIndex(u => u === (count === 1));
        const a = tri[lone as 0]!, b = tri[((lone + 1) % 3) as 0]!, c = tri[((lone + 2) % 3) as 0]!;
        const ab = between(a, b), ac = between(a, c);
        if (count === 2) idx.push(keep(a), ab, ac);
        else {
            const kb = keep(b), kc = keep(c);
            idx.push(ab, kb, kc, ab, kc, ac);
        }
        edges.push([{x: p[ab * 3]!, y: p[ab * 3 + 2]!}, {x: p[ac * 3]!, y: p[ac * 3 + 2]!}]);
    }
    return {positions: new Float32Array(p), normals: new Float32Array(n), uvs: new Float32Array(t), indices: new Uint32Array(idx)};
}

/** The cut surface from its edges: chained to outlines; small openings (a joint without an end face) are bridged. */
export function capOf(edges: readonly Segment[], y: number): MeshData | null {
    const rest = edges.filter(([a, b]) => Math.hypot(a.x - b.x, a.y - b.y) > 1e-5).map(([a, b]) => ({a, b, used: false}));
    if (rest.length < 2) return null;
    const near = (a: Pt, b: Pt, d: number) => Math.hypot(a.x - b.x, a.y - b.y) <= d;
    const chains: Pt[][] = [];
    for (const s of rest) {
        if (s.used) continue;
        s.used = true;
        const chain = [s.a, s.b];
        for (let grown = true; grown;) {
            grown = false;
            for (const o of rest) {
                if (o.used) continue;
                const tail = chain.at(-1)!, head = chain[0]!;
                if (near(o.a, tail, 1e-3)) chain.push(o.b);
                else if (near(o.b, tail, 1e-3)) chain.push(o.a);
                else if (near(o.b, head, 1e-3)) chain.unshift(o.a);
                else if (near(o.a, head, 1e-3)) chain.unshift(o.b);
                else continue;
                o.used = true;
                grown = true;
            }
        }
        chains.push(chain);
    }
    const loops: Pt[][] = [];
    const open: Pt[][] = [];
    for (const c of chains) (near(c[0]!, c.at(-1)!, 1e-3) ? loops : open).push(c);
    // open ones: join the nearest ends until each is closed
    while (open.length) {
        const c = open.pop()!;
        const tail = c.at(-1)!;
        let best = Math.hypot(tail.x - c[0]!.x, tail.y - c[0]!.y), with_ = -1, flip = false;
        open.forEach((o, i) => {
            const d0 = Math.hypot(tail.x - o[0]!.x, tail.y - o[0]!.y), d1 = Math.hypot(tail.x - o.at(-1)!.x, tail.y - o.at(-1)!.y);
            if (Math.min(d0, d1) < best) {
                best = Math.min(d0, d1);
                with_ = i;
                flip = d1 < d0;
            }
        });
        if (with_ < 0) loops.push(c);
        else {
            const o = open.splice(with_, 1)[0]!;
            open.push([...c, ...(flip ? o.toReversed() : o)]);
        }
    }
    const b = new MeshBuilder();
    for (const l of loops) if (l.length >= 3) b.polygon(l.map((q): V3 => [q.x, y, q.y]), {normal: [0, 1, 0]});
    return b.empty ? null : b.build();
}
