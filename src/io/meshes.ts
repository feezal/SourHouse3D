// Parts of the house → meshes in world coordinates, put together for a file.
import {MeshBuilder, type MeshData, type V3} from '../geom/mesh.ts';
import {poseOf} from '../build/motion.ts';
import type {Part} from '../build/types.ts';

/** What the files for others need of a number: whole millimetres, and no minus before a zero. */
export const mm = (v: number): number => Math.round(v * 1000) / 1000 + 0;
export const mm3 = (p: V3): V3 => [mm(p[0]), mm(p[1]), mm(p[2])];

/** How a point of the part's own mesh gets into the world. */
export function placed(part: Part, state = part.state ?? 0): {mesh: MeshData; point(p: V3): V3; turn(n: V3): V3; flip: boolean} {
    const {position: o, rotationY, rotationX, mesh} = poseOf(part, state);
    const cy = Math.cos(rotationY), sy = Math.sin(rotationY), cx = Math.cos(rotationX), sx = Math.sin(rotationX), m = part.node?.mirrored ? -1 : 1;
    const turn = ([x0, y0, z0]: V3): V3 => {
        const x = x0 * m, y = y0 * cx - z0 * sx, z = y0 * sx + z0 * cx;
        return [x * cy + z * sy, y, z * cy - x * sy];
    };
    return {mesh, turn, flip: m < 0, point: p => {
        const q = turn(p);
        return [q[0] + o[0], q[1] + o[1], q[2] + o[2]];
    }};
}

/** The part as it stands in the house, relative to `origin`. */
export function append(b: MeshBuilder, part: Part, state?: number, origin: V3 = [0, 0, 0]): void {
    const p = placed(part, state);
    b.append(p.mesh, q => {
        const w = p.point(q);
        return [w[0] - origin[0], w[1] - origin[1], w[2] - origin[2]];
    }, p.turn, p.flip);
}
export function worldMesh(part: Part, state?: number, origin?: V3): MeshData {
    if (!part.node && !part.motion && !origin) return part.mesh;
    const b = new MeshBuilder();
    append(b, part, state, origin);
    return b.build();
}

export interface Box { min: V3; max: V3 }
export function boxOf(meshes: Iterable<MeshData>): Box | null {
    const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
    for (const {positions: p} of meshes) {
        for (let i = 0; i < p.length; i++) {
            const k = i % 3, v = p[i]!;
            if (v < min[k]!) min[k] = v;
            if (v > max[k]!) max[k] = v;
        }
    }
    return min[0] <= max[0] ? {min, max} : null;
}

/** The box along a direction (radians, clockwise on the plan): centre on the plan, bottom, and width × height × depth. */
export function turnedBox(meshes: readonly MeshData[], angle: number): {centre: V3; size: V3} | null {
    const c = Math.cos(angle), s = Math.sin(angle);
    const b = boxOf(meshes.map(m => {
        const positions = new Float32Array(m.positions.length);
        for (let i = 0; i < positions.length; i += 3) {
            const x = m.positions[i]!, z = m.positions[i + 2]!;
            positions[i] = x * c + z * s;
            positions[i + 1] = m.positions[i + 1]!;
            positions[i + 2] = z * c - x * s;
        }
        return {...m, positions};
    }));
    if (!b) return null;
    const x = (b.min[0] + b.max[0]) / 2, z = (b.min[2] + b.max[2]) / 2;
    return {centre: [x * c - z * s, b.min[1], x * s + z * c], size: [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]]};
}

/** '#rrggbb' → 0…1 each, sRGB */
export function rgb(color: string): V3 {
    const v = parseInt(color.slice(1), 16);
    return Number.isFinite(v) ? [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255] : [0.8, 0.8, 0.8];
}
export const linear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
