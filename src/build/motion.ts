// Where a moving part (door leaf, shutter, garage door) is at a given state. For the 3D view and the exports.
import type {MeshData, V3} from '../geom/mesh.ts';
import type {Part} from './types.ts';

export interface PartPose {
    position: V3;
    /** three.js Euler angles, order YXZ */
    rotationY: number;
    rotationX: number;
    /** changed only by a roll and by gathering */
    mesh: MeshData;
}
/** `state` 0 = closed, as modelled; 1 = open. */
export function poseOf(part: Part, state = part.state ?? 0): PartPose {
    const {position: p, rotationY: r} = part.node ?? {position: [0, 0, 0] as V3, rotationY: 0};
    const m = part.motion, pose: PartPose = {position: p, rotationY: r, rotationX: 0, mesh: part.mesh};
    if (!m || state === 0) return pose;
    if (m.type === 'hinge') return {...pose, rotationY: r + m.turn * state};
    // about a line that is neither upright nor level no Euler angle of the node will do
    if (m.type === 'tilt' && m.axis) return {...pose, mesh: turned(part.mesh, m.axis, m.turn * state)};
    if (m.type === 'tilt') return {...pose, rotationX: m.turn * state};
    if (m.type === 'roll') return {...pose, mesh: rolled(part.mesh, m.by, state)};
    if (m.type === 'gather') return {...pose, mesh: gathered(part.mesh, 1 + (m.to - 1) * state)};
    if (m.type === 'fold') {
        let angle = 0, y = 0, z = 0;
        for (const j of m.joints) {
            const t = Math.min(1, Math.max(0, (state - j.from) / (j.to - j.from))), by = j.turn * t * t * (3 - 2 * t), c = Math.cos(by), s = Math.sin(by), v = y - j.at[0], w = z - j.at[1];
            angle += by;
            [y, z] = [j.at[0] + v * c - w * s, j.at[1] + v * s + w * c];
        }
        return {...pose, rotationX: angle, position: [p[0] + z * Math.sin(r), p[1] + y, p[2] + z * Math.cos(r)]};
    }
    const [x, y, z] = m.by, c = Math.cos(r), s = Math.sin(r);
    return {...pose, position: [p[0] + (x * c + z * s) * state, p[1] + y * state, p[2] + (z * c - x * s) * state]};
}
function turned(mesh: MeshData, k: V3, angle: number): MeshData {
    const c = Math.cos(angle), s = Math.sin(angle), spin = (from: Float32Array): Float32Array => {
        const to = from.slice();
        for (let i = 0; i < to.length; i += 3) {
            const x = from[i]!, y = from[i + 1]!, z = from[i + 2]!, d = (k[0] * x + k[1] * y + k[2] * z) * (1 - c);
            to[i] = x * c + (k[1] * z - k[2] * y) * s + k[0] * d;
            to[i + 1] = y * c + (k[2] * x - k[0] * z) * s + k[1] * d;
            to[i + 2] = z * c + (k[0] * y - k[1] * x) * s + k[2] * d;
        }
        return to;
    };
    return {...mesh, positions: spin(mesh.positions), normals: spin(mesh.normals)};
}
function gathered(mesh: MeshData, share: number): MeshData {
    const positions = mesh.positions.slice();
    for (let i = 0; i < positions.length; i += 3) positions[i]! *= share;
    return {...mesh, positions};
}
function rolled(mesh: MeshData, by: V3, state: number): MeshData {
    const l = Math.hypot(...by);
    if (l < 1e-9) return mesh;
    const n: V3 = [by[0] / l, by[1] / l, by[2] / l], positions = mesh.positions.slice();
    for (let i = 0; i < positions.length; i += 3) {
        const t = positions[i]! * n[0] + positions[i + 1]! * n[1] + positions[i + 2]! * n[2];
        const move = Math.min(l * state, Math.max(0, -t));
        for (let k = 0; k < 3; k++) positions[i + k]! += n[k]! * move;
    }
    return {...mesh, positions};
}
