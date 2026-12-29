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
