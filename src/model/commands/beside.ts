// Where a copy goes: beside the original, edge to edge, as one would push the next shelf against the first.
import {add, boundsOf, dist, pointInPolygon, rotate, sub} from '../../geom/vec.ts';
import type {EntityRef, HomeDoc, Item, Pt, Room} from '../types.ts';
import {itemCorners} from './reshape.ts';

const TOUCH = 0.002;
/** Do two turned rectangles share more than an edge? */
function overlap(p: readonly Pt[], q: readonly Pt[]): boolean {
    for (const r of [p, q]) for (let i = 0; i < 2; i++) {
        const e = sub(r[i + 1]!, r[i]!), l = Math.hypot(e.x, e.y) || 1;
        const on = (list: readonly Pt[]) => list.map(c => (c.x * e.x + c.y * e.y) / l), a = on(p), b = on(q);
        if (Math.min(Math.max(...a), Math.max(...b)) - Math.max(Math.min(...a), Math.min(...b)) < TOUCH) return false;
    }
    return true;
}

/**
 * The step from furniture to its copy. `like`: the last step, to go on with a row. Otherwise beside it along its back, then
 * before and behind it, then the nearest free place of the room. Null: nothing free, or no furniture.
 */
export function besideStep(doc: HomeDoc, refs: readonly EntityRef[], like?: Pt): Pt | null {
    const list = refs.map(r => r.kind === 'item' ? doc.items[r.id] : undefined).filter(i => i !== undefined);
    if (!list.length || list.length !== refs.length) return null;
    const one = list.length === 1 ? list[0]! : null, box = boundsOf(list.flatMap(itemCorners))!;
    const w = one ? one.w : box.maxX - box.minX, d = one ? one.d : box.maxY - box.minY, turned = (v: Pt) => one ? rotate(v, one.rotation) : v;
    const inside = (p: Pt, r: Room) => pointInPolygon(p, r.polygon) && !(r.holes ?? []).some(h => pointInPolygon(p, h));
    const rooms = Object.values(doc.rooms).filter(r => r.levelId === list[0]!.levelId);
    const home = list.map(i => rooms.find(r => inside(i, r)));
    const mine = new Set(refs.map(r => r.id));
    const others = Object.values(doc.items).filter(i => i.levelId === list[0]!.levelId && (!i.hidden || refs.some(r => r.id === i.id)));
    // what lies on the floor or hangs above does not stand in the way
    const apart = (a: Item, b: Item) => a.h < 0.05 || b.h < 0.05 || a.elevation + a.h <= b.elevation + TOUCH || b.elevation + b.h <= a.elevation + TOUCH;
    const free = (v: Pt) => list.every((i, k) => {
        const at = {...i, ...add(i, v)}, corners = itemCorners(at), room = home[k];
        // a little in from the corners: with its back at the wall it still stands in the room
        if (!corners.every(c => { const q = add(c, {x: (at.x - c.x) * 0.02, y: (at.y - c.y) * 0.02}); return room ? inside(q, room) : !rooms.some(r => inside(q, r)); })) return false;
        // a table carries its things along: only what stands in the same height counts, and the group itself where it was
        return others.every(o => apart(i, o) || !overlap(corners, itemCorners(o)) || (mine.has(o.id) && dist(v, {x: 0, y: 0}) < TOUCH));
    });
    const first = [...(like ? [like] : []), ...[{x: w, y: 0}, {x: -w, y: 0}, {x: 0, y: d}, {x: 0, y: -d}].map(turned)].find(free);
    if (first) return first;
    const grid: Pt[] = [];
    for (let x = -24; x <= 24; x++) for (let y = -24; y <= 24; y++) if (x || y) grid.push(turned({x: x * 0.25, y: y * 0.25}));
    return grid.toSorted((p, q) => Math.hypot(p.x, p.y) - Math.hypot(q.x, q.y)).find(free) ?? null;
}
