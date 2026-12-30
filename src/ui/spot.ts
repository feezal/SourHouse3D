// Where something that floats over the drawing stands: held by the corner it is nearest to, so that it stays there when the window
// or the panels change, and always all of it inside. Pure.

export interface Size { w: number; h: number }
/** the distances from two edges, pixels */
export interface Spot { from: 'left' | 'right'; x: number; edge: 'top' | 'bottom'; y: number }

/** between it and the edge of the drawing */
export const GAP = 12;
/** so near an edge it goes there */
const SNAP = 18;

export function readSpot(kept: unknown): Spot | null {
    const s = kept as Spot | null | undefined;
    return s && (s.from === 'left' || s.from === 'right') && (s.edge === 'top' || s.edge === 'bottom') && Number.isFinite(s.x) && Number.isFinite(s.y) ? {from: s.from, x: s.x, edge: s.edge, y: s.y} : null;
}
const inside = (v: number, size: number, all: number): number => Math.max(Math.min(GAP, Math.max(0, all - size)), Math.min(v, all - size - GAP));
/** Its upper left corner, inside whatever room there is; what is larger than the room begins at its edge. */
export function placed(s: Spot, size: Size, room: Size): {x: number; y: number} {
    return {x: inside(s.from === 'left' ? s.x : room.w - s.x - size.w, size.w, room.w), y: inside(s.edge === 'top' ? s.y : room.h - s.y - size.h, size.h, room.h)};
}
/** The place of something whose corner the hand has brought to x, y. `aside`: it may only stand at the left or right edge. */
export function spotAt(x: number, y: number, size: Size, room: Size, aside = false): Spot {
    const right = room.w - x - size.w, bottom = room.h - y - size.h, from = x <= right ? 'left' : 'right', edge = y <= bottom ? 'top' : 'bottom';
    const near = (d: number): number => Math.round(d < GAP + SNAP ? GAP : d);
    return {from, x: aside ? GAP : near(Math.min(x, right)), edge, y: near(Math.min(y, bottom))};
}
/** On which side of it something `wide` opens: towards the inside, unless only the other side has the space. */
export function opensTo(x: number, size: Size, room: Size, wide: number): 'left' | 'right' {
    const left = x, right = room.w - x - size.w;
    if (Math.max(left, right) >= wide && Math.min(left, right) < wide) return left > right ? 'left' : 'right';
    return x + size.w / 2 >= room.w / 2 ? 'left' : 'right';
}
/** What is left of the drawing above a sheet that covers its lower part from side to side. */
export function above(room: Size, over: readonly {x: number; y: number; w: number; h: number}[]): Size {
    const sheets = over.filter(r => r.w > 0.9 * room.w && r.y > 0.25 * room.h && r.y < room.h && r.y + r.h > room.h - 2);
    return {w: room.w, h: Math.min(room.h, ...sheets.map(r => r.y))};
}
