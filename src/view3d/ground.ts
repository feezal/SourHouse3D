// What one can stand on: the floors, the ground around the house, the doorways, imported stairs, and the steps somebody has before a
// door although nobody drew them. Asked by height: from where one stands only what a foot reaches counts. Nobody falls.
import {poseOf} from '../build/motion.ts';
import type {Part} from '../build/types.ts';
import {dormerDoors} from '../geom/dormer-doors.ts';
import {openingPlace} from '../geom/openings.ts';
import {groundHoles, inHouse} from '../geom/outside.ts';
import {isFoldedOut, isFolding} from '../geom/folding-stair.ts';
import {groundHeight} from '../geom/terrain.ts';
import {levelRooms} from '../geom/rooms.ts';
import {stairLayoutOf} from '../geom/stairs.ts';
import {add, dot, mul, nearestOnSegment, pointInPolygon, sub} from '../geom/vec.ts';
import {isModelStair} from '../model/commands/stair-model.ts';
import {levelAbove} from '../model/doc.ts';
import type {HomeDoc, Id, Pt} from '../model/types.ts';
import {isDoor} from './arrive.ts';

/** what one can step on without jumping */
export const STEP = 0.45;
/**
 * So much higher or lower than its door the ground outside may be: about seven steps, as many as before a raised ground floor. Whoever has
 * such a door has steps there, drawn or not. Beyond that it is a balcony door, and one stays inside.
 */
export const DOORSTEP = 1.25;
/** how steep steps are that nobody drew; the landing before the door is level */
const SLOPE = 0.7, LANDING = 0.3;
/** a gap between two floors is stepped over when both its edges are so near */
const GAP = 0.2;
/** so much may be missing between an imported stair's last step and the floor */
const LAST = 0.8;
const CELL = 0.5;

export interface Footing {
    y: number;
    /** 'terrain': the ground around the house; 'steps': before a door, nobody drew them */
    kind: 'floor' | 'terrain' | 'stair' | 'door' | 'steps' | 'gap';
    /** the storey it belongs to */
    levelId: Id | null;
    /** the imported stair */
    item?: Id;
}
interface Face { a: readonly number[]; b: readonly number[]; c: readonly number[]; f: Omit<Footing, 'y'> }
interface Doorway { a: Pt; b: Pt; /** out of the door */ out: Pt; from: number; to: number; levelId: Id }
interface Sill { a: Pt; dir: Pt; length: number; depth: number; y: number; levelId: Id }

export class Ground {
    readonly #faces = new Map<number, Face[]>();
    readonly #doc: HomeDoc;
    readonly #holes: Pt[][];
    readonly #steps: Doorway[] = [];
    readonly #sills: Sill[] = [];
    readonly #bare: {y: number; levelId: Id}[];
    /** the imported stairs, with a body's width around them */
    readonly stairs = new Map<Id, {x0: number; x1: number; y0: number; y1: number; low: number; high: number; levelId: Id}>();

    constructor(doc: HomeDoc, parts: readonly Part[]) {
        this.#doc = doc;
        this.#holes = groundHoles(doc);
        const hidden = new Set(doc.levels.filter(l => l.hidden).map(l => l.id)), floored = new Set<Id>();
        for (const p of parts) {
            if (hidden.has(p.levelId)) continue;
            const stair = p.ref.kind === 'item' && isModelStair(doc.items[p.ref.id]);
            // a stair of the plan is walked on its walking line (climb.ts)
            if (!stair && !['floor', 'slab', 'zone', 'board'].includes(p.role)) continue;
            if (p.role === 'floor') floored.add(p.levelId);
            this.#lay(p, stair ? {kind: 'stair', levelId: p.levelId, item: p.ref.id} : {kind: 'floor', levelId: p.levelId});
        }
        // the lid of an attic stair that is folded up closes its opening: one walks over it, and it holds
        for (const s of Object.values(doc.stairs)) {
            const above = isFolding(s) && !s.hidden && !isFoldedOut(s) ? levelAbove(doc, s.levelId) : undefined;
            if (!above || above.hidden) continue;
            const [a, b, c, d] = stairLayoutOf(doc, s).hatch!.map(p => [p.x, above.elevation, p.y]) as [number[], number[], number[], number[]];
            for (const f of [{a, b, c}, {a, b: c, c: d}]) this.#put({...f, f: {kind: 'floor', levelId: above.id}});
        }
        this.#lastSteps();
        // walls that enclose nothing yet have no floor to be seen, and one walks there all the same
        this.#bare = doc.levels.filter(l => !l.hidden && !floored.has(l.id)).map(l => ({y: l.elevation, levelId: l.id}));
        for (const {opening: o, wall: w, floor, levelId} of dormerDoors(doc).values()) {
            const q = openingPlace(o, w);
            if (!hidden.has(levelId)) this.#sills.push({a: q.at(-q.width / 2, 0), dir: q.dir, length: q.width, depth: w.thickness / 2 + 0.05, y: floor, levelId});
        }
        for (const o of Object.values(doc.openings)) {
            const w = doc.walls[o.wallId], level = w && doc.levels.find(l => l.id === w.levelId);
            if (!level || level.hidden || o.hidden || !isDoor(o)) continue;
            const q = openingPlace(o, w), deep = w.thickness + 0.1;
            // whatever lies in it: nobody falls between two floors
            this.#sills.push({a: q.at(-q.width / 2, 0), dir: q.dir, length: q.width, depth: deep / 2, y: level.elevation, levelId: level.id});
            const {exteriors} = levelRooms(doc, level.id);
            for (const side of [1, -1]) {
                const before = q.at(0, side * (w.thickness / 2 + 0.3)), y = level.elevation;
                if (inHouse(before, exteriors) || this.#reach(before, y)) continue;
                const down = this.#highest(before, y, f => f.kind !== 'stair'), ground = this.#terrain(before);
                const to = down && y - down.y <= DOORSTEP ? down.y : ground !== null && ground > y && ground - y <= DOORSTEP ? ground : null;
                if (to === null) continue;
                const v = side * w.thickness / 2;
                this.#steps.push({a: q.at(-q.width / 2, v), b: q.at(q.width / 2, v), out: mul(q.left, side), from: y, to, levelId: level.id});
            }
        }
    }
    #lay(p: Part, f: Face['f']): void {
        const {positions: P, indices} = p.mesh, {position: o, rotationY: r} = poseOf(p), c = Math.cos(r), s = Math.sin(r), m = p.node?.mirrored ? -1 : 1;
        const at = (i: number): number[] => {
            const x = m * P[i * 3]!, z = P[i * 3 + 2]!;
            return [o[0] + x * c + z * s, o[1] + P[i * 3 + 1]!, o[2] + z * c - x * s];
        };
        const N = p.mesh.normals;
        for (let i = 0; i < indices.length; i += 3) {
            const [u, v, w] = [indices[i]!, indices[i + 1]!, indices[i + 2]!];
            if (N[u * 3 + 1]! + N[v * 3 + 1]! + N[w * 3 + 1]! < 2.1) continue;
            const a = at(u), b = at(v), q = at(w);
            if (Math.abs((b[0]! - a[0]!) * (q[2]! - a[2]!) - (b[2]! - a[2]!) * (q[0]! - a[0]!)) < 1e-7) continue;
            const face: Face = {a, b, c: q, f}, x0 = Math.min(a[0]!, b[0]!, q[0]!), x1 = Math.max(a[0]!, b[0]!, q[0]!), z0 = Math.min(a[2]!, b[2]!, q[2]!), z1 = Math.max(a[2]!, b[2]!, q[2]!);
            this.#put(face);
            if (!f.item) continue;
            const l = Math.min(a[1]!, b[1]!, q[1]!), h = Math.max(a[1]!, b[1]!, q[1]!), e = this.stairs.get(f.item);
            this.stairs.set(f.item, {
                x0: Math.min(e?.x0 ?? Infinity, x0 - 0.3), x1: Math.max(e?.x1 ?? -Infinity, x1 + 0.3), y0: Math.min(e?.y0 ?? Infinity, z0 - 0.3), y1: Math.max(e?.y1 ?? -Infinity, z1 + 0.3),
                low: Math.min(e?.low ?? Infinity, l), high: Math.max(e?.high ?? -Infinity, h), levelId: p.levelId,
            });
        }
    }
    /** An imported stair was drawn for another storey height: from its last step to the floor there may be more than one step's height left. */
    #lastSteps(): void {
        for (const id of this.stairs.keys()) {
            const all = new Set([...this.#faces.values()].flat().filter(q => q.f.item === id)), by = new Map<number, Face[]>();
            for (const q of all) {
                const k = Math.round((q.a[1]! + q.b[1]! + q.c[1]!) / 0.06), list = by.get(k);
                if (list) list.push(q);
                else by.set(k, [q]);
            }
            const size = (l: Face[]): number => l.reduce((n, {a, b, c}) => n + Math.abs((b[0]! - a[0]!) * (c[2]! - a[2]!) - (b[2]! - a[2]!) * (c[0]! - a[0]!)) / 2, 0);
            const most = Math.max(...[...by.values()].map(size)), last = [...by].filter(([, l]) => size(l) > 0.4 * most).toSorted((a, b) => b[0] - a[0])[0]?.[1];
            if (!last) continue;
            const y = last[0]!.a[1]!, rest = Math.min(...this.#doc.levels.filter(l => !l.hidden && l.elevation > y).map(l => l.elevation - y));
            if (rest <= STEP || rest > LAST) continue;
            const up = (p: readonly number[]): number[] => [p[0]!, p[1]! + rest / 2, p[2]!];
            for (const q of last) this.#put({...q, a: up(q.a), b: up(q.b), c: up(q.c)});
        }
    }
    #put(face: Face): void {
        const {a, b, c} = face, x0 = Math.min(a[0]!, b[0]!, c[0]!), x1 = Math.max(a[0]!, b[0]!, c[0]!), z0 = Math.min(a[2]!, b[2]!, c[2]!), z1 = Math.max(a[2]!, b[2]!, c[2]!);
        for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) for (let k = Math.floor(x0 / CELL); k <= Math.floor(x1 / CELL); k++) {
            const key = j * 100_003 + k, list = this.#faces.get(key);
            if (list) list.push(face);
            else this.#faces.set(key, [face]);
        }
    }
    #terrain(p: Pt): number | null {
        return this.#holes.some(h => pointInPolygon(p, h)) ? null : groundHeight(this.#doc, p);
    }
    /** the highest thing under a place that is not higher than `top` */
    #highest(p: Pt, top: number, only?: (f: Face['f']) => boolean): Footing | null {
        let y = -Infinity, f: Face['f'] | null = null;
        for (const {a, b, c, f: g} of this.#faces.get(Math.floor(p.y / CELL) * 100_003 + Math.floor(p.x / CELL)) ?? []) {
            const vx = b[0]! - a[0]!, vz = b[2]! - a[2]!, wx = c[0]! - a[0]!, wz = c[2]! - a[2]!, d = vx * wz - vz * wx, x = p.x - a[0]!, z = p.y - a[2]!;
            const s = (x * wz - z * wx) / d, t = (vx * z - vz * x) / d;
            if (s < -1e-4 || t < -1e-4 || s + t > 1.0002) continue;
            const h = a[1]! + s * (b[1]! - a[1]!) + t * (c[1]! - a[1]!);
            if (h > y && h <= top && (!only || only(g))) { y = h; f = g; }
        }
        for (const l of this.#bare) if (l.y > y && l.y <= top) { y = l.y; f = {kind: 'floor', levelId: l.levelId}; }
        const ground = this.#terrain(p);
        if (ground !== null && ground > y && ground <= top) return {y: ground, kind: 'terrain', levelId: null};
        return f && {...f, y};
    }
    /** the steps before a door: from its landing down (or up) to the ground, to all sides */
    #step(p: Pt, y: number): Footing | null {
        let best: Footing | null = null;
        for (const s of this.#steps) {
            if (dot(sub(p, s.a), s.out) < 0) continue;
            const d = Math.max(0, nearestOnSegment(p, s.a, s.b).d - LANDING) * SLOPE, h = s.to < s.from ? s.from - d : s.from + d;
            if (s.to < s.from ? h <= s.to : h >= s.to) continue;
            if (Math.abs(h - y) <= STEP && (!best || Math.abs(h - y) < Math.abs(best.y - y))) best = {y: h, kind: 'steps', levelId: s.levelId};
        }
        return best;
    }
    #reach(p: Pt, y: number): Footing | null {
        const f = this.#highest(p, y + STEP);
        return f && y - f.y <= STEP ? f : null;
    }
    /** What one stands on at a place when one comes from the height y; null: there it goes down, or up, further than a step. */
    at(x: number, z: number, y: number): Footing | null {
        const p = {x, y: z}, step = this.#step(p, y);
        if (step) return step;
        for (const s of this.#sills) {
            const v = sub(p, s.a), u = dot(v, s.dir);
            if (Math.abs(s.y - y) <= STEP && u >= 0 && u <= s.length && Math.abs(v.x * s.dir.y - v.y * s.dir.x) <= s.depth) return {y: s.y, kind: 'door', levelId: s.levelId};
        }
        const f = this.#reach(p, y);
        // a tread is no crack: on a stair one stands on the step itself
        if (f && (f.kind === 'stair' || Math.abs(f.y - y) < 0.05)) return f;
        // the crack between two floors, over a wall or beside a stair: from one edge to the other
        for (let k = 0; k < 4; k++) {
            const d = {x: GAP * Math.cos(k * Math.PI / 4), y: GAP * Math.sin(k * Math.PI / 4)};
            const a = this.#reach(add(p, d), y), b = a && this.#reach(sub(p, d), y);
            if (!a || !b || (f && Math.min(a.y, b.y) <= f.y + 0.02)) continue;
            // from the last step to the floor, but not from the one before it: whoever stood there could go neither on nor back
            if (Math.abs(a.y - b.y) > STEP) continue;
            const g = a.y > b.y ? a : b;
            return g.kind === 'stair' ? g : {...g, kind: 'gap'};
        }
        return f;
    }
    /** the next thing below a height, however deep */
    below(x: number, z: number, y: number): Footing | null {
        return this.#highest({x, y: z}, y + STEP);
    }
    /** Is there a floor so low over a step, or a stair so low over a floor, that nobody gets through? */
    roofed(x: number, z: number, y: number, on: Footing['kind']): boolean {
        const over = on === 'stair' ? 'floor' : 'stair', f = this.#highest({x, y: z}, y + 1.4, q => q.kind === over);
        return !!f && f.y > y + STEP + 0.05;
    }
    nearStair(x: number, z: number): boolean {
        for (const s of this.stairs.values()) if (x > s.x0 && x < s.x1 && z > s.y0 && z < s.y1) return true;
        return false;
    }
    /** The imported stair whose steps are at one's feet: then it is a way and not a thing that stands there. */
    stairAt(x: number, z: number, y: number): Id | null {
        for (const [id, s] of this.stairs) {
            if (x < s.x0 || x > s.x1 || z < s.y0 || z > s.y1) continue;
            for (let k = -1; k < 8; k++) {
                const f = this.#reach(k < 0 ? {x, y: z} : {x: x + 0.24 * Math.cos(k * Math.PI / 4), y: z + 0.24 * Math.sin(k * Math.PI / 4)}, y);
                if (f?.item === id) return id;
            }
        }
        return null;
    }
    /** Is a place on a storey within its outer walls? */
    indoors(p: Pt, levelId: Id): boolean {
        return inHouse(p, levelRooms(this.#doc, levelId).exteriors);
    }
}
