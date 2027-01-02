// Pipes, hoses, cables: a tube along the middle line, and the emitters of a drip line on it.
import {sweep} from '../catalog/kit/shapes.ts';
import {DRIP_SPACING, lineFinish} from '../catalog/tech.ts';
import {centreOf, lineLength, placeAlong} from '../geom/lines.ts';
import {MeshBuilder, type V3} from '../geom/mesh.ts';
import {levelOf} from '../model/doc.ts';
import type {Line, LinePoint} from '../model/types.ts';
import type {BuildContext} from './house.ts';
import type {Part} from './types.ts';

/** A garden has hundreds of metres of them, and one looks at a tube from afar; a duct is as thick as an arm. */
const sidesOf = (diameter: number): number => (diameter < 0.012 ? 6 : diameter < 0.06 ? 8 : 16);
/** So many rings at the most: a length typed with a comma too few must not stop the program. */
const MOST_RINGS = 2000;

export function lineParts(l: Line, elevation: number): Part[] {
    const finish = lineFinish(l), r = l.diameter / 2;
    if (!finish || l.kind === 'radio' || r <= 0) return [];
    const at = (p: LinePoint): V3 => [p.x, elevation + p.z, p.y], path = centreOf(l).map(at);
    if (path.length < 2) return [];
    const mesh = new MeshBuilder(), sides = sidesOf(l.diameter);
    mesh.append(sweep(path, r, {sides}));
    if (l.kind === 'drip') {
        const step = Math.max(0.05, l.spacing ?? DRIP_SPACING), length = lineLength(l), half = Math.min(0.012, step / 4);
        for (let k = 0, s = step / 2; s < length && k < MOST_RINGS; k++, s += step) {
            const {p, piece} = placeAlong(l, s), a = l.points[piece]!, b = l.points[piece + 1]!, len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1;
            const d = {x: (b.x - a.x) / len * half, y: (b.y - a.y) / len * half, z: (b.z - a.z) / len * half};
            mesh.append(sweep([at({x: p.x - d.x, y: p.y - d.y, z: p.z - d.z}), at({x: p.x + d.x, y: p.y + d.y, z: p.z + d.z})], r * 1.45, {sides}));
        }
    }
    return [{key: `line:${l.id}:tube`, ref: {kind: 'line', id: l.id}, levelId: l.levelId, role: 'line', mesh: mesh.build(), finish}];
}

export function buildLines(ctx: BuildContext): void {
    for (const l of Object.values(ctx.doc.lines)) {
        const level = levelOf(ctx.doc, l.levelId);
        if (level && !l.hidden && l.points.length > 1) ctx.parts.push(...ctx.cache.get(`line:${l.id}`, [l, level.elevation], () => lineParts(l, level.elevation)));
    }
}
