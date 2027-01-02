// What a sprinkler wets, pulled at and typed: its reach and its sector, or the two sides of its rectangle. They are parameters of its type, so
// whatever its type allows is the limit here too.
import {itemType, resolveParams} from '../../catalog/index.ts';
import type {HomeDoc, Id, Item, Pt} from '../types.ts';
import {add, mul, r4} from '../../geom/vec.ts';
import {wetDir, wetOf} from '../../geom/wet.ts';
import type {Measure} from './measures.ts';

export type SprayPart = 'reach' | 'sector' | 'width' | 'length';
function limits(i: Item, part: SprayPart): {min: number; max: number} | null {
    const spec = itemType(i.type)?.params?.find(p => p.id === part);
    return spec?.type === 'number' ? {min: spec.min ?? 0, max: spec.max ?? Infinity} : null;
}
const within = (v: number, l: {min: number; max: number}): number => Math.min(l.max, Math.max(l.min, v));
/** Sets one of its parameters to what is wanted, or the nearest its type can do; what that is. */
export function setSpray(i: Item, part: SprayPart, value: number): number | null {
    const l = limits(i, part);
    if (!l) return null;
    const v = r4(within(value, l));
    i.params = {...i.params, [part]: v};
    return v;
}
export function sprayPart(i: Item, part: SprayPart): number {
    const type = itemType(i.type);
    return type ? Number(resolveParams(type, i.params)[part]) : 0;
}

/** Where one pulls, on the plan: the middle of the edge, and the two ends of a sector; of a rectangle its far side and one beside. */
export interface SprayGrip { part: SprayPart; end?: 'from' | 'to'; p: Pt; /** the way it is pulled, degrees as everywhere */ angle: number }
export function sprayGrips(doc: HomeDoc, id: Id): SprayGrip[] {
    const i = doc.items[id], w = i && wetOf(doc, id);
    if (!i || !w) return [];
    const {spray, at} = w, turn = (u: Pt): number => (Math.atan2(u.y, u.x) * 180) / Math.PI, on = (degrees: number, far: number): Pt => add(at, mul(wetDir(i, degrees), far));
    if ('reach' in spray) {
        const mid = (spray.from + spray.to) / 2, whole = spray.to - spray.from >= 359.9, out: SprayGrip[] = [{part: 'reach', p: on(mid, spray.reach), angle: turn(wetDir(i, mid)) + 90}];
        // a whole circle has one seam, and that is where a sector can be made of it
        for (const end of whole ? ['to'] as const : ['from', 'to'] as const) out.push({part: 'sector', end, p: on(spray[end], spray.reach * 0.82), angle: turn(wetDir(i, spray[end]))});
        return out;
    }
    const front = wetDir(i, 0), side = wetDir(i, -90), [width, length] = spray.size;
    return [
        {part: 'length', p: add(at, mul(front, length)), angle: turn(front) + 90},
        ...[1, -1].map((s): SprayGrip => ({part: 'width', p: add(add(at, mul(front, length / 2)), mul(side, (s * width) / 2)), angle: turn(front)})),
    ];
}

/** Its reach as a line that can be typed; the sector as a number at the end that opens it. */
export function sprayMeasures(doc: HomeDoc, id: Id): Measure[] {
    const i = doc.items[id], w = i && wetOf(doc, id);
    if (!i || !w) return [];
    const {spray, at} = w, set = (part: SprayPart) => (d: HomeDoc, v: number): void => void setSpray(d.items[id]!, part, v);
    const near = (part: SprayPart) => (v: number): number[] | null => { const l = limits(i, part); return l && Math.abs(within(v, l) - v) > 1e-6 ? [within(v, l)] : null; };
    const line = (part: SprayPart, label: string, a: Pt, b: Pt, value: number, offset = 0): Measure => ({id: part === 'reach' ? part : `spray-${part}`, label, a, b, offset, elevation: 0, value, unit: 'm', kind: 'level', set: set(part), near: near(part)});
    if ('reach' in spray) {
        const mid = (spray.from + spray.to) / 2, grip = sprayGrips(doc, id).find(g => g.end === 'to');
        return [
            line('reach', 'measure.spray.reach', at, add(at, mul(wetDir(i, mid), spray.reach)), spray.reach),
            ...(grip ? [{id: 'sector', label: 'measure.spray.sector', a: grip.p, b: grip.p, offset: 0, elevation: 0, value: spray.to - spray.from, unit: '°' as const, kind: 'angle' as const, set: set('sector')}] : []),
        ];
    }
    const front = wetDir(i, 0), side = wetDir(i, -90), [width, length] = spray.size, corner = (s: number, f: number): Pt => add(add(at, mul(front, f * length)), mul(side, (s * width) / 2));
    return [line('length', 'measure.spray.length', corner(1, 0), corner(1, 1), length, -0.2), line('width', 'measure.spray.width', corner(1, 1), corner(-1, 1), width, -0.2)];
}
