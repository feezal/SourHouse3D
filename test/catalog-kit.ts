// Checks every set of the catalogue has to pass; used by the tests of each set.
import {describe, expect, it} from 'vitest';
import type {MeshData} from '../src/geom/mesh.ts';
import {materialDef} from '../src/materials/index.ts';
import {resolveParams} from '../src/catalog/index.ts';
import {poseOf} from '../src/build/motion.ts';
import type {Part} from '../src/build/types.ts';
import type {ItemPart, ItemSize, ItemType} from '../src/catalog/types.ts';

/** How many triangles look against their own normals (inside out). */
export function insideOut(m: MeshData): number {
    let bad = 0;
    const v = (a: Float32Array, i: number) => [a[i * 3]!, a[i * 3 + 1]!, a[i * 3 + 2]!] as const;
    for (let t = 0; t < m.indices.length; t += 3) {
        const [i, j, k] = [m.indices[t]!, m.indices[t + 1]!, m.indices[t + 2]!];
        const [a, b, c] = [v(m.positions, i), v(m.positions, j), v(m.positions, k)];
        const e = b.map((x, q) => x - a[q]!), f = c.map((x, q) => x - a[q]!);
        const n = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!];
        const l = Math.hypot(...n);
        if (l < 1e-10) continue;
        const s = [i, j, k].reduce((sum, q) => sum + v(m.normals, q).reduce((x, y, r) => x + y * n[r]! / l, 0), 0);
        if (s < -0.3) bad++;
    }
    return bad;
}

/** A part's mesh where it is in the item, moved as its state says. */
export function posed(p: ItemPart): MeshData {
    // half of an arm stands at its joint
    if (!p.motion && p.limb && p.pivot) return {...p.mesh, positions: p.mesh.positions.map((x, i) => x + p.pivot![i % 3]!)};
    if (!p.motion) return p.mesh;
    const q = poseOf({mesh: p.mesh, motion: p.motion, state: p.state, node: {position: p.pivot ?? [0, 0, 0], rotationY: 0}} as Part), cx = Math.cos(q.rotationX), sx = Math.sin(q.rotationX), cy = Math.cos(q.rotationY), sy = Math.sin(q.rotationY);
    const positions = q.mesh.positions.slice();
    for (let i = 0; i < positions.length; i += 3) {
        const [x, y0, z0] = [positions[i]!, positions[i + 1]!, positions[i + 2]!], y = y0 * cx - z0 * sx, z = y0 * sx + z0 * cx;
        positions.set([x * cy + z * sy + q.position[0], y + q.position[1], z * cy - x * sy + q.position[2]], i);
    }
    return {...q.mesh, positions};
}

export function bounds(ms: MeshData[]): {min: number[]; max: number[]} {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const m of ms) m.positions.forEach((x, i) => {
        min[i % 3] = Math.min(min[i % 3]!, x);
        max[i % 3] = Math.max(max[i % 3]!, x);
    });
    return {min, max};
}

/** The closed bodies a mesh consists of, each a mesh of its own: what shares corners belongs together. */
export function bodiesOf(m: MeshData): MeshData[] {
    const p = m.positions, at = new Map<string, number>(), up: number[] = [];
    const root = (i: number): number => (up[i] === i ? i : (up[i] = root(up[i]!)));
    const node = (i: number): number => {
        const key = [0, 1, 2].map(k => p[i * 3 + k]!.toFixed(5)).join();
        if (!at.has(key)) at.set(key, up.push(up.length) - 1);
        return at.get(key)!;
    };
    for (let t = 0; t < m.indices.length; t += 3) for (const k of [1, 2]) up[root(node(m.indices[t + k]!))] = root(node(m.indices[t]!));
    const bodies = new Map<number, number[]>();
    for (let t = 0; t < m.indices.length; t += 3) {
        const r = root(node(m.indices[t]!));
        bodies.set(r, [...(bodies.get(r) ?? []), m.indices[t]!, m.indices[t + 1]!, m.indices[t + 2]!]);
    }
    return [...bodies.values()].map(indices => ({...m, indices: Uint32Array.from(indices)}));
}

/** Whether a point lies inside a closed body: a ray from there leaves it an odd number of times. */
export function inside(m: MeshData, at: readonly number[]): boolean {
    const p = m.positions;
    let n = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
        // a little off the grid, so that the ray meets no edge
        const [a, c, d] = [0, 1, 2].map(k => [p[m.indices[t + k]! * 3]! - at[0]!, p[m.indices[t + k]! * 3 + 1]! - at[1]! - 1.3e-5, p[m.indices[t + k]! * 3 + 2]! - at[2]! - 1.7e-5]) as [number[], number[], number[]];
        const side = (u: number[], v: number[]) => u[1]! * v[2]! - u[2]! * v[1]!, s = [side(c, d), side(d, a), side(a, c)], sum = s[0]! + s[1]! + s[2]!;
        if ((s.every(q => q > 0) || s.every(q => q < 0)) && (s[0]! * a[0]! + s[1]! * c[0]! + s[2]! * d[0]!) / sum > 0) n++;
    }
    return n % 2 === 1;
}

/** Whether `a` goes into the closed body `b`: some point of its surface, taken `depth` further out, lies inside. */
export function sunk(a: MeshData, b: MeshData, depth = 0.0008): boolean {
    const box = bounds([{...b, positions: Float32Array.from([...b.indices].flatMap(i => [...b.positions.subarray(i * 3, i * 3 + 3)]))}]), N = 8;
    const v = (i: number): number[] => [...a.positions.subarray(i * 3, i * 3 + 3)];
    for (let t = 0; t < a.indices.length; t += 3) {
        const [p, q, r] = [v(a.indices[t]!), v(a.indices[t + 1]!), v(a.indices[t + 2]!)], e = q.map((x, k) => x - p[k]!), f = r.map((x, k) => x - p[k]!);
        const n = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!], l = Math.hypot(...n);
        if (l < 1e-12) continue;
        for (let i = 0; i <= N; i++) for (let j = 0; i + j <= N; j++) {
            const at = p.map((x, k) => x + (e[k]! * i + f[k]! * j) / N + n[k]! / l * depth);
            if (at.every((x, k) => x > box.min[k]! && x < box.max[k]!) && inside(b, at)) return true;
        }
    }
    return false;
}

/**
 * The bodies of a piece that hang together with none of the others, as "slot at x y z": legs that begin in the air, a top that
 * hovers over its frame. What glows is left out: a bulb has its place inside the shade without a socket being drawn.
 */
export function loose(parts: ItemPart[]): string[] {
    const all = parts.filter(p => !p.glow).flatMap(p => bodiesOf(p.mesh).map(mesh => ({slot: p.slot, mesh})));
    const up = all.map((_, i) => i), root = (i: number): number => (up[i] === i ? i : (up[i] = root(up[i]!)));
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
        if (root(i) !== root(j) && (sunk(all[i]!.mesh, all[j]!.mesh) || sunk(all[j]!.mesh, all[i]!.mesh))) up[root(j)] = root(i);
    }
    const size = new Map<number, number>();
    all.forEach((_, i) => size.set(root(i), (size.get(root(i)) ?? 0) + 1));
    const main = [...size].sort((a, b) => b[1] - a[1])[0]?.[0];
    return all.flatMap(({slot, mesh}, i) => {
        if (root(i) === main) return [];
        const b = bounds([{...mesh, positions: Float32Array.from([...mesh.indices].flatMap(k => [...mesh.positions.subarray(k * 3, k * 3 + 3)]))}]);
        return [`${slot} at ${b.min.map((x, k) => ((x + b.max[k]!) / 2).toFixed(3)).join(' ')}`];
    });
}

/**
 * `slack`: metres a piece may stand out of (or stay inside) its size. `moving`: parameters that take a piece out of its full
 * size (a rolled-up screen, drawn curtains): with these it has to stay inside, but need not fill it.
 */
export function checkSet(name: string, set: ItemType[], o: {maxTriangles?: number; slack?: number; moving?: string[]} = {}): void {
    const {maxTriangles = 6000, slack = 0.012, moving = []} = o;
    describe(name, () => {
        for (const type of set) {
            const variants: [string, ItemSize, Record<string, number | string | boolean>][] = [['default', type.size, {}]];
            for (const s of type.sizes ?? []) variants.push([typeof s.label === 'string' ? s.label : s.label.en, s.size, s.params ?? {}]);
            const [lo, hi] = [type.min, type.max].map(m => ({...type.size, ...m}));
            if (type.min) variants.push(['smallest', lo!, {}]);
            if (type.max) variants.push(['largest', hi!, {}]);
            for (const p of type.params ?? []) {
                const values = p.type === 'boolean' ? [!p.default] : p.type === 'grid' ? [p.default] : p.type === 'select' ? p.options.map(x => x.value) : [p.min, p.max];
                for (const v of values) variants.push([`${p.id}=${v}`, type.size, {[p.id]: v}]);
            }
            it(type.id, () => {
                expect(type.name.de && type.name.en).toBeTruthy();
                expect(type.symbol, 'has a plan symbol').toBeTypeOf('function');
                for (const s of type.slots) expect(materialDef(s.finish.material).id, `material of ${s.id}`).toBeTruthy();
                for (const [label, size, given] of variants) {
                    const params = resolveParams(type, given), where = `${type.id} (${label})`;
                    const parts = type.build(size, params);
                    expect(parts.length, where).toBeGreaterThan(0);
                    for (const p of parts) {
                        if (!p.finish) expect(type.slots.map(s => s.id), where).toContain(p.slot);
                        expect([...p.mesh.positions, ...p.mesh.normals, ...p.mesh.uvs].every(Number.isFinite), `${where} ${p.slot}: numbers`).toBe(true);
                        // leaves lie across the way the light sees them (normals of the whole crown): only most of them have to agree
                        expect(insideOut(p.mesh), `${where} ${p.slot}: triangles inside out`).toBeLessThanOrEqual(type.category === 'plants' && p.doubleSided ? (p.mesh.indices.length / 3) * 0.3 : 0);
                    }
                    const b = bounds(parts.map(posed)), box = [[-size.w / 2, size.w / 2], [0, size.h], [-size.d / 2, size.d / 2]];
                    box.forEach(([from, to], i) => {
                        if (Object.keys(given).some(k => moving.includes(k))) {
                            expect(b.min[i]!, where).toBeGreaterThan(from! - slack);
                            expect(b.max[i]!, where).toBeLessThan(to! + slack);
                            return;
                        }
                        expect(Math.abs(b.min[i]! - from!), `${where}: ${'xyz'[i]} starts at ${b.min[i]}, not ${from}`).toBeLessThan(slack);
                        expect(Math.abs(b.max[i]! - to!), `${where}: ${'xyz'[i]} ends at ${b.max[i]}, not ${to}`).toBeLessThan(slack);
                    });
                    expect(parts.reduce((s, p) => s + p.mesh.indices.length / 3, 0), `${where}: triangles`).toBeLessThanOrEqual(maxTriangles);
                    for (const p of type.symbol!(size, params)) expect(p.d, where).toMatch(/^M[-\d.]/);
                    for (const p of type.symbol!(size, params)) expect(p.d, where).not.toMatch(/NaN|undefined|Infinity/);
                }
            });
        }
    });
}
