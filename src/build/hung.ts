// What hangs on which wall, also by way of other things: the books on a wall shelf, the lamp under a wall cabinet, the picture on a panel. When
// the wall is lowered all of it goes, or it would hang in the air; when the storeys are lifted apart all of it goes with the same one. Worked out
// once per change of the pieces or the walls. Pure.
import {isLineShown} from '../catalog/fixed.ts';
import {itemType} from '../catalog/index.ts';
import type {TechCategory} from '../catalog/tech.ts';
import {wallArc} from '../geom/openings.ts';
import {dist, nearestOnSegment, rotate, sub} from '../geom/vec.ts';
import type {HomeDoc, Id, Item, Wall} from '../model/types.ts';

/** lower than this a thing stands on the floor, whatever is behind it */
const LOW = 0.25;
/** so far from a wall, or from what hangs there, it still hangs on it */
const GAP = 0.08;
/** boards, panels, stretched cloth: something else hangs in front of them as it would on the wall */
const THIN = 0.12;
/** so exactly one stands on the other, or hangs under it */
const TOUCH = 0.02;

/** What a thing hangs on: the wall, and what is between, from the thing itself to the one that hangs on the wall. */
export interface Hanging { wall: Id; chain: readonly Id[] }

const isLoose = (i: Item): boolean => i.type.startsWith('asset:');

function fromWall(p: {x: number; y: number}, w: Wall): number {
    const arc = wallArc(w);
    if (!arc) return nearestOnSegment(p, w.a, w.b).d;
    // how far along the arc, in the direction it runs
    const full = 2 * Math.PI, turn = (((Math.atan2(p.y - arc.c.y, p.x - arc.c.x) - arc.start) * arc.sense) % full + full) % full;
    return turn <= arc.angle ? Math.abs(dist(p, arc.c) - arc.r) : Math.min(dist(p, w.a), dist(p, w.b));
}
/** how deep a thing is, whichever way round it was modelled */
const depth = (i: Item): number => Math.min(i.w, i.d);

/** Is the middle of one within the outline of the other? */
function over(a: Item, b: Item): boolean {
    const q = rotate(sub(a, b), -b.rotation);
    return Math.abs(q.x) <= b.w / 2 && Math.abs(q.y) <= b.d / 2;
}
/** Stands on it, or on one of its boards. The lamp under a cabinet touches it too, but does not carry it: it is too small. */
const standsOn = (a: Item, b: Item): boolean => b.w * b.d > 0.5 * a.w * a.d && a.elevation > b.elevation - TOUCH && a.elevation < b.elevation + b.h + TOUCH && over(a, b);
/** Hangs right under it. */
const hangsUnder = (a: Item, b: Item): boolean => Math.abs(a.elevation + a.h - b.elevation) < TOUCH && over(a, b);
/** Hangs in front of a thin one: side by side across its face, and at its height. */
function hangsBefore(a: Item, b: Item): boolean {
    if (depth(b) > THIN || a.elevation > b.elevation + b.h || a.elevation + a.h < b.elevation) return false;
    const q = rotate(sub(a, b), -b.rotation), [along, off] = b.w >= b.d ? [q.x, q.y] : [q.y, q.x];
    return Math.abs(along) <= Math.max(b.w, b.d) / 2 && Math.abs(off) < (depth(a) + depth(b)) / 2 + GAP;
}

function find(doc: Pick<HomeDoc, 'items' | 'walls'>): Map<Id, Hanging> {
    const out = new Map<Id, Hanging>(), levels = new Map<Id, {items: Item[]; walls: Wall[]}>();
    const at = (id: Id) => { let l = levels.get(id); if (!l) levels.set(id, l = {items: [], walls: []}); return l; };
    for (const w of Object.values(doc.walls)) at(w.levelId).walls.push(w);
    for (const i of Object.values(doc.items)) at(i.levelId).items.push(i);
    for (const {items, walls} of levels.values()) {
        const wait: {item: Item; free: boolean}[] = [], queue: Item[] = [];
        for (const i of items) {
            const type = itemType(i.type), mount = type?.mount, loose = isLoose(i) && mount !== 'wall';
            if (i.elevation < LOW && !type?.fromWall) continue;
            // nobody said of an imported one that it hangs: it does when nothing is under it
            const free = mount === 'wall' || mount === 'ceiling' || (loose && !items.some(b => b !== i && standsOn(i, b)));
            let wall: Id | null = null, near = GAP;
            if (mount === 'wall' || (loose && free)) for (const w of walls) {
                const d = fromWall(i, w) - w.thickness / 2 - depth(i) / 2;
                if (d < near) [near, wall] = [d, w.id];
            }
            if (wall) {
                out.set(i.id, {wall, chain: [i.id]});
                queue.push(i);
            } else wait.push({item: i, free});
        }
        // from what hangs on the wall to what hangs on that, and so on
        for (let b = queue.shift(); b && wait.length; b = queue.shift()) {
            const {wall, chain} = out.get(b.id)!;
            for (let k = wait.length - 1; k >= 0; k--) {
                const {item, free} = wait[k]!;
                if (!standsOn(item, b) && !(free && (hangsUnder(item, b) || hangsBefore(item, b)))) continue;
                out.set(item.id, {wall, chain: [item.id, ...chain]});
                queue.push(item);
                wait.splice(k, 1);
            }
        }
    }
    return out;
}

let last: {items: HomeDoc['items']; walls: HomeDoc['walls']; of: Map<Id, Hanging>} | null = null;
/** What a piece hangs on, null for what stands on the floor or on something that does. */
export function hangingOf(doc: Pick<HomeDoc, 'items' | 'walls'>, id: Id): Hanging | null {
    // one in the middle of a change may still become another
    if (last?.items !== doc.items || last.walls !== doc.walls || !Object.isFrozen(doc.items)) last = {items: doc.items, walls: doc.walls, of: find(doc)};
    return last.of.get(id) ?? null;
}

/** Under a television, and so near to it, is what belongs to it: a soundbar, a shelf for the player. */
const UNDER_SCREEN = 0.4;
const isScreen = (i: Item): boolean => { const type = itemType(i.type); return !!type?.staysUp && type.category !== 'lighting' && !i.hidden; };
function underScreen(doc: Pick<HomeDoc, 'items' | 'walls'>, {wall, chain}: Hanging): boolean {
    const i = doc.items[chain.at(-1)!];
    // a picture is a picture wherever it hangs
    if (!i || i.type.startsWith('picture')) return false;
    return Object.values(doc.items).some(t => {
        if (t === i || t.levelId !== i.levelId || !isScreen(t) || hangingOf(doc, t.id)?.wall !== wall) return false;
        const gap = t.elevation - i.elevation - i.h;
        return gap > -TOUCH && gap <= UNDER_SCREEN + 1e-6 && Math.abs(rotate(sub(i, t), -t.rotation).x) < (i.w + t.w) / 2;
    });
}

let ends: {lines: HomeDoc['lines']; away: string; of: Set<Id>} | null = null;
/** The things a pipe or a cable ends at that is to be seen. */
function atLines(doc: Pick<HomeDoc, 'lines'>, away: readonly TechCategory[]): Set<Id> {
    const key = away.join();
    if (ends?.lines !== doc.lines || ends.away !== key || !Object.isFrozen(doc.lines)) {
        const of = new Set<Id>();
        for (const l of Object.values(doc.lines)) if (!l.hidden && isLineShown(l, away)) for (const e of [l.from, l.to]) if (e) of.add(e.item);
        ends = {lines: doc.lines, away: key, of};
    }
    return ends.of;
}

/**
 * Does it stay, whole and at its height, when its wall is lowered? A television and a wall lamp are looked for even then; so does what is on them,
 * what hangs right under a television, and a thing at which a line ends that is to be seen: lines do not give way, and it would end in nothing.
 * `linesAway`: the categories whose lines are hidden; without it no line is asked.
 */
export function staysUp(doc: Pick<HomeDoc, 'items' | 'walls' | 'lines'>, h: Hanging, linesAway?: readonly TechCategory[]): boolean {
    const at = linesAway && atLines(doc, linesAway);
    return h.chain.some(id => {
        const i = doc.items[id], type = i && itemType(i.type);
        return !!at?.has(id) || (!!type && (!!type.staysUp || (isLoose(i) && type.category === 'lighting')));
    }) || underScreen(doc, h);
}
