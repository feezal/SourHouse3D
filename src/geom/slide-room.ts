// What is in the way of a sliding door: for a hint in its panel, nothing gives way by itself.
import {itemType} from '../catalog/index.ts';
import type {HomeDoc, Id, Opening, Pt} from '../model/types.ts';
import {openingPlace, sashesOf, slideWays, wallAxisLength, wallArc} from './openings.ts';
import {roofCover} from './roof.ts';
import {isOpenAbove} from './rooms.ts';
import {SLIDE_SIZE, pocketWall, slideOf, slideTracks} from './sliding.ts';
import {add, dist, dot, mul, norm, pointInPolygon, rotate, sub} from './vec.ts';

/** `need` and `has`, in metres: of the wall beside the opening, of its thickness, or of the height above the opening */
export type SlideBlock = {by: 'corner' | 'opening' | 'thin' | 'ceiling'; pocket: boolean; need: number; has: number} | {by: 'leaf' | 'roof' | 'curve'; pocket: boolean} | {by: 'thing'; pocket: boolean; id: Id};

const HAIR = 1e-3;
/** What the leaves of this sliding door meet on their way; null: nothing. */
export function slideBlock(doc: HomeDoc, o: Opening): SlideBlock | null {
    const wall = doc.walls[o.wallId], level = wall && doc.levels.find(l => l.id === wall.levelId);
    if (o.type !== 'door-sliding' || !wall || !level || slideOf(o).run === 'niche') return null;
    const {run} = slideOf(o), pocket = run === 'pocket', pl = openingPlace(o, wall), ways = slideWays(o, pl.width, wall.thickness);
    const arc = wallArc(wall);
    // on the outside of a bend a leaf stands off the wall, on the inside it runs into it
    if (arc && (pocket || arc.sense !== pl.inner)) return {by: 'curve', pocket};
    const least = pocketWall(slideTracks(o, sashesOf(o)));
    if (pocket && wall.thickness < least - 1e-6) return {by: 'thin', pocket, need: least, has: wall.thickness};

    const low = o.sill, high = o.sill + o.height, top = high + SLIDE_SIZE[run].over, half = o.width / 2, length = wallAxisLength(wall);
    const over = (a0: number, a1: number, b0: number, b1: number): boolean => a0 < b1 - HAIR && b0 < a1 - HAIR;
    const others = Object.values(doc.walls).filter(w => w.levelId === wall.levelId && w.id !== wall.id && !w.hidden), along = norm(sub(wall.b, wall.a));
    for (const {side, need, out} of ways) {
        const edge = o.pos + side * half;
        // openings and other sliding doors, along the wall
        let next: number | null = null;
        for (const x of Object.values(doc.openings)) {
            if (x.id === o.id || x.wallId !== wall.id || x.hidden) continue;
            const near = side * (x.pos - edge) - x.width / 2;
            if (near > -half && near < need - HAIR && over(low, high, x.sill, x.sill + x.height)) next = Math.min(next ?? Infinity, Math.max(0, near));
        }
        if (next !== null) return {by: 'opening', pocket, need, has: next};
        for (const x of Object.values(doc.openings)) {
            if (x.id === o.id || x.wallId !== wall.id || x.hidden || x.type !== 'door-sliding' || !over(low, high, x.sill, x.sill + x.height)) continue;
            if ((slideOf(x).run === 'pocket') !== pocket || (!pocket && !x.flipSide !== !o.flipSide)) continue;
            for (const w of slideWays(x, openingPlace(x, wall).width, wall.thickness)) {
                const a = [edge, edge + side * need].toSorted((p, q) => p - q), from = x.pos + w.side * (x.width / 2), b = [from, from + w.side * w.need].toSorted((p, q) => p - q);
                if (over(a[0]!, a[1]!, b[0]!, b[1]!)) return {by: 'leaf', pocket};
            }
        }
        // other walls, along the two faces of what the leaves pass through
        const at = (u: number, v: number): Pt => pl.at(side * (pl.width / 2 + u), pl.inner * v), lines = (pocket ? [0] : out).map((v): [Pt, Pt] => [at(0, v), at(need, v)]);
        let free = Infinity;
        for (const w of others) {
            if (w.sagitta) continue;
            const d = norm(sub(w.b, w.a)), mid = mul(add(w.a, w.b), 0.5), l = dist(w.a, w.b) / 2, straight = Math.abs(dot(along, d)) > 0.999;
            // a pocket goes on into a wall in the same line, and past one that only ends at this one
            if (pocket && (straight || [w.a, w.b].some(p => Math.abs(dot(sub(p, wall.a), {x: -along.y, y: along.x})) < wall.thickness / 2 + HAIR && dot(sub(p, wall.a), along) > HAIR && dot(sub(p, wall.b), along) < -HAIR))) continue;
            for (const [p, q] of lines) {
                const t = enters(p, q, mid, Math.atan2(d.y, d.x), l, w.thickness / 2);
                if (t !== null) free = Math.min(free, t * need);
            }
        }
        const last = side > 0 ? wall.b : wall.a, joined = others.filter(w => dist(w.a, last) < 0.02 || dist(w.b, last) < 0.02);
        if (!joined.some(w => !wall.sagitta && Math.abs(dot(along, norm(sub(w.b, w.a)))) > 0.999)) {
            // round an outer corner the face goes on by half of the other wall; a pocket ends before it
            const on = Math.max(0, ...joined.map(w => w.thickness / 2));
            free = Math.min(free, (side > 0 ? length - edge : edge) + (pocket ? -on : on));
        }
        if (free < need - HAIR) return {by: 'corner', pocket, need, has: Math.max(0, free)};
        // above: the slope, and the ceiling
        const ends = lines.flat(), cover = roofCover(doc, level.id);
        if (ends.some(p => { const c = cover.at(p); return c !== null && c < level.elevation + (pocket ? high : top) - HAIR; })) return {by: 'roof', pocket};
        if (!pocket && top > level.height + HAIR && !Object.values(doc.rooms).some(r => r.levelId === level.id && pointInPolygon(at(need / 2, out[1]), r.polygon) && isOpenAbove(doc, r)))
            return {by: 'ceiling', pocket, need: top - high, has: Math.max(0, level.height - high)};
        if (pocket) continue;
        for (const i of Object.values(doc.items)) {
            if (i.levelId !== level.id || i.hidden || !over(low + 0.01, high, i.elevation, i.elevation + i.h) || itemType(i.type)?.mount === 'ceiling') continue;
            const mid = (out[0] + out[1]) / 2;
            if ([...lines, [at(0, mid), at(need, mid)] as const].some(([p, q]) => enters(p, q, i, (i.rotation * Math.PI) / 180, i.w / 2, i.d / 2) !== null)) return {by: 'thing', pocket, id: i.id};
        }
    }
    return null;
}
/** Where the way from p to q enters a turned box, as a share of it; null: it does not. */
function enters(p: Pt, q: Pt, mid: Pt, angle: number, hw: number, hd: number): number | null {
    const own = (x: Pt): Pt => rotate(sub(x, mid), (-angle * 180) / Math.PI), a = own(p), b = own(q);
    let t0 = 0, t1 = 1;
    for (const [from, to, h] of [[a.x, b.x, hw - HAIR], [a.y, b.y, hd - HAIR]] as const) {
        const d = to - from;
        if (Math.abs(d) < 1e-9) {
            if (Math.abs(from) >= h) return null;
            continue;
        }
        const s = [(-h - from) / d, (h - from) / d].toSorted((x, y) => x - y);
        t0 = Math.max(t0, s[0]!);
        t1 = Math.min(t1, s[1]!);
    }
    return t1 > t0 ? t0 : null;
}
