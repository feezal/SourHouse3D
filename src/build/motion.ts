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
    if (m.type === 'tilt') return {...pose, rotationX: m.turn * state};
    if (m.type === 'roll') return {...pose, mesh: rolled(part.mesh, m.by, state)};
    if (m.type === 'gather') return {...pose, mesh: gathered(part.mesh, 1 + (m.to - 1) * state)};
    const [x, y, z] = m.by, c = Math.cos(r), s = Math.sin(r);
    return {...pose, position: [p[0] + (x * c + z * s) * state, p[1] + y * state, p[2] + (z * c - x * s) * state]};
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
