// Where a room's name stands: in the middle, or beside the furniture when that leaves a better place.
import {boundsOf, dist, lerp, nearestOnSegment, pointInPolygon, type Bounds} from '../geom/vec.ts';
import {hatchCorners, hatchPlace, isFolding} from '../geom/folding-stair.ts';
import {dormerDoors} from '../geom/dormer-doors.ts';
import {openingPlace, sashesOf} from '../geom/openings.ts';
import {stairLayoutOf} from '../geom/stairs.ts';
import {levelBelow, onLevel} from '../model/doc.ts';
import type {HomeDoc, Id, Item, Pt, Room} from '../model/types.ts';
import {itemRect} from './geometry.ts';
import type {PlanText} from './scene.ts';

/** half the height of one of a label's lines, metres at an ordinary zoom */
const LINE = 0.15;

/** How far one can go from p to both sides (and up and down) before a label there meets the room's edge: metres, both sides together. */
function freeAt(p: Pt, room: Pick<Room, 'polygon' | 'holes'>, H: number): {w: number; h: number} {
    const out = {l: Infinity, r: Infinity, u: Infinity, d: Infinity};
    for (const ring of [room.polygon, ...(room.holes ?? [])]) ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length]!;
        for (const dy of [-H, 0, H]) {
            const y = p.y + dy;
            if (a.y > y === b.y > y) continue;
            const x = a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x) - p.x;
            if (x > 0) out.r = Math.min(out.r, x);
            else out.l = Math.min(out.l, -x);
        }
        if (a.x > p.x !== b.x > p.x) {
            const y = a.y + ((p.x - a.x) / (b.x - a.x)) * (b.y - a.y) - p.y;
            if (y > 0) out.d = Math.min(out.d, y);
            else out.u = Math.min(out.u, -y);
        }
    });
    const both = (m: number, n: number): number => (Number.isFinite(m) && Number.isFinite(n) ? 2 * Math.min(m, n) : 0);
    return {w: both(out.l, out.r), h: both(out.u, out.d)};
}

export function placeLabels(texts: PlanText[], doc: HomeDoc, levelId: Id, there: (i: Item) => boolean, off: boolean, lines: readonly [Pt, Pt][], keep?: ReadonlyMap<string, Pt>): void {
    const things: Bounds[] = [];
    // rugs and the like are written on; what hangs is drawn dashed and is in the way all the same
    for (const i of onLevel(doc.items, levelId)) if (there(i) && (off || !i.hidden) && i.h > 0.05) things.push(boundsOf(itemRect(i))!);
    for (const s of onLevel(doc.stairs, levelId)) { const b = !s.hidden && boundsOf(stairLayoutOf(doc, s).outline); if (b) things.push(b); }
    // a loggia in the middle of an attic, and the leaves of its door
    for (const r of onLevel(doc.rooms, levelId)) if (r.terrace?.dormerId) things.push(boundsOf(r.polygon)!);
    for (const {wall, opening: o, levelId: at} of dormerDoors(doc).values()) if (at === levelId) {
        const q = openingPlace(o, wall), deep = o.width / sashesOf(o);
        things.push(boundsOf([q.at(-q.width / 2, 0), q.at(q.width / 2, 0), q.at(q.width / 2, deep), q.at(-q.width / 2, deep)])!);
    }
    // the opening of an attic stair is small enough to vanish under a name
    const down = levelBelow(doc, levelId);
    if (down) for (const s of onLevel(doc.stairs, down.id)) if (isFolding(s) && !s.hidden && s.cutsFloor !== false) things.push(boundsOf(hatchCorners(hatchPlace(s)))!);
    // a ridge must not strike a name out
    for (const [a, b] of lines) {
        const k = Math.min(400, Math.max(1, Math.ceil(dist(a, b) / 0.25)));
        for (let i = 0; i <= k; i++) { const p = lerp(a, b, i / k); things.push({minX: p.x - 0.12, minY: p.y - 0.12, maxX: p.x + 0.12, maxY: p.y + 0.12}); }
    }
    for (const x of texts) if (!x.key.startsWith('room:')) {
        const w = x.key.startsWith('stair:') ? 0.5 : 0.25, h = LINE * x.lines.length;
        things.push({minX: x.p.x - w, minY: x.p.y - h, maxX: x.p.x + w, maxY: x.p.y + h});
    }
    for (const x of texts) {
        if (!x.key.startsWith('room:')) continue;
        const room = doc.rooms[x.key.slice(5)];
        if (!room) continue;
        const kept = keep?.get(x.key);
        const H = LINE * x.lines.length;
        // as wide as the longest line is at an ordinary zoom, but not wider than the room
        const span = boundsOf(room.polygon)!, W = Math.max(0.35, Math.min(0.075 * Math.max(...x.lines.map(l => l.text.length)), 1.3, (span.maxX - span.minX) * 0.42));
        if (kept) {
            if (pointInPolygon(kept, room.polygon)) x.p = kept;
            x.free = freeAt(x.p, room, LINE);
            continue;
        }
        x.free = freeAt(x.p, room, LINE);
        const covered = (p: Pt): number => {
            let s = 0;
            for (const b of things) {
                const w = Math.min(p.x + W, b.maxX) - Math.max(p.x - W, b.minX), h = Math.min(p.y + H, b.maxY) - Math.max(p.y - H, b.minY);
                if (w > 0 && h > 0) s += w * h;
            }
            return s / (4 * W * H);
        };
        const fits = (p: Pt): boolean => [[-W, -H], [W, -H], [W, H], [-W, H]].every(([dx, dy]) => {
            const q = {x: p.x + dx!, y: p.y + dy!};
            return pointInPolygon(q, room.polygon) && !(room.holes ?? []).some(h => pointInPolygon(q, h));
        }) && room.polygon.every((a, i) => nearestOnSegment(p, a, room.polygon[(i + 1) % room.polygon.length]!).d > H);
        let best = x.p, cost = covered(x.p) * 8;
        if (cost < 0.05) continue;
        const b = span, size = Math.max(1, Math.hypot(b.maxX - b.minX, b.maxY - b.minY));
        const step = Math.max(0.2, size / 24);
        for (let px = b.minX + step / 2; px < b.maxX; px += step) for (let py = b.minY + step / 2; py < b.maxY; py += step) {
            const p = {x: px, y: py}, c = (dist(p, x.p) / size) * 1.5;
            if (c >= cost || !fits(p)) continue;
            const k = c + covered(p) * 8;
            if (k < cost - 0.02) { best = p; cost = k; }
        }
        if (best !== x.p) {
            x.middle = {p: x.p, free: x.free};
            x.p = best;
            x.free = freeAt(best, room, LINE);
        }
    }
}
