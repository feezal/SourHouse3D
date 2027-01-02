// Furniture and everything else from the catalogue: it hangs on the pointer as the real thing and turns its back to walls.
import {calledAs, itemType, resolveParams} from '../catalog/index.ts';
import {intoWater} from '../catalog/at-water.ts';
import {underEave} from '../catalog/eaves.ts';
import {intoRoof} from '../catalog/on-roofs.ts';
import {sunkBy} from '../catalog/tech.ts';
import type {ItemSize, ItemType} from '../catalog/types.ts';
import {levelOf, newId, onLevel} from '../model/doc.ts';
import type {HomeDoc, Id, Item, Pt} from '../model/types.ts';
import {type OnRoof, ceilingAt, onRoof, restsOnRoof, roofUnderRay} from '../geom/on-roof.ts';
import {standingHeight} from '../geom/outside.ts';
import {add, dist, dot, leftOf, mul, norm, r4, rotate, roundPt, sub} from '../geom/vec.ts';
import {hiddenWindows, itemCorners} from './commands.ts';
import {t, tx} from '../i18n/index.ts';
import {BaseTool, aim, notes, say} from './base.ts';
import {backWall, buildScene, snapBox, turn, type BoxSnap, type Held, type SnapScene} from './snap.ts';
import {aimAt, beamsAt} from './aim.ts';
import {isSeat, seatAt} from './seats.ts';
import {TUNE} from './tuning.ts';
import type {Hud, OverlayShape, PlanPointer} from './types.ts';

/** What one can put things on under p: the top of the highest table there, else the floor or the ground outside; above the level's floor. */
export function surfaceAt(doc: HomeDoc, levelId: Id, p: Pt, skip: ReadonlySet<Id>, below = Infinity): number {
    let top = standingHeight(doc, levelId, p);
    for (const i of onLevel(doc.items, levelId)) {
        const share = skip.has(i.id) || i.hidden ? undefined : itemType(i.type)?.surface;
        if (share === undefined) continue;
        const q = rotate(sub(p, i), -i.rotation);
        const h = i.elevation + i.h * share;
        if (Math.abs(q.x) <= i.w / 2 && Math.abs(q.y) <= i.d / 2 && h > top && h <= below) top = h;
    }
    return top;
}
/** A wardrobe before a window is allowed; it is only said. */
export function coversNote(doc: HomeDoc, i: Item | undefined): string {
    const n = i ? hiddenWindows(doc, i).length : 0;
    return n ? t(n > 1 ? 'tool.item.covers.many' : 'tool.item.covers', {n}) : '';
}
/** small enough to stand on something */
export const standsOnThings = (size: ItemSize): boolean => size.h <= 1.2 && (size.w <= 1.3 && size.d <= 0.7 || size.w <= 2.3 && size.d <= 0.3);
/** What has a usual height (a monitor: that of a desk) stands on what is there, if it is something one stands it on: no wall cabinet, no rug. Null: nothing there. */
export function tableAt(doc: HomeDoc, levelId: Id, p: Pt, skip: ReadonlySet<Id>): number | null {
    const top = surfaceAt(doc, levelId, p, skip, 1.3);
    return top > standingHeight(doc, levelId, p) + 0.05 ? top : null;
}

/** Its height after a way to `to`: what is carried out of the door steps down to the ground; a height given by hand stays above it. */
export function carried(doc: HomeDoc, i: Item, to: Pt): number {
    const type = itemType(i.type);
    if (type?.mount === 'ceiling') {
        // a lamp taken out into the garden does not hang in the sky; back in the house it goes up again
        const was = ceilingAt(doc, i.levelId, i), now = ceilingAt(doc, i.levelId, to), ground = standingHeight(doc, i.levelId, i);
        if (now === null) return was === null ? i.elevation - ground + standingHeight(doc, i.levelId, to) : standingHeight(doc, i.levelId, to);
        if (was === null) return Math.abs(i.elevation - ground) < 0.01 ? Math.max(0, now - i.h) : i.elevation;
        // what hung from the ceiling does so under a lower one, too
        return Math.abs(i.elevation + i.h - was) < 0.01 ? Math.max(0, now - i.h) : i.elevation;
    }
    if (type && (type.mount !== 'floor' || (type.elevation !== undefined && !sunkBy(type)))) return i.elevation;
    // out of the edge of a pool, or out of a tank: it stands as it would have been put down here
    const wet = intoWater(doc, i);
    if (wet && Math.abs(wet.elevation - i.elevation) < 0.01) return standingHeight(doc, i.levelId, to) - sunkBy(type);
    const from = standingHeight(doc, i.levelId, i), next = standingHeight(doc, i.levelId, to);
    if (from === next) return i.elevation;
    // outside at the height of the floor: put there before the ground was known
    return from < 0 && i.elevation === 0 ? next : i.elevation - from + next;
}

/**
 * Which roof is pointed at with something made for roofs. In the plan the highest one over that place, whichever storey is shown:
 * the roof belongs to the attic, and nobody has to know that. In 3D the thing itself, or its like, lies between pointer and roof.
 */
export function roofAt(doc: HomeDoc, e: PlanPointer, self?: Id): {p: Pt; levelId?: Id} | null {
    if (e.view !== '3d' || !e.ray) return {p: e.p};
    const {hit} = e, other = hit?.kind === 'item' ? itemType(doc.items[hit.id]?.type ?? '') : undefined;
    return hit?.kind === 'roof' || other?.onRoof || (hit && hit.id === self) ? roofUnderRay(doc, e.ray) : null;
}
/** After a way: what lay on the roof lies on it again, or comes down to the ground beside it. False = it was not on one. */
export function carriedOnRoof(doc: HomeDoc, was: Item, now: Item): boolean {
    if (!itemType(was.type)?.onRoof) return false;
    const from = restsOnRoof(doc, was);
    if (!from) return false;
    const to = onRoof(doc, now, was, was.rotation, undefined, true);
    if (!to) {
        // it stays with its storey, so it does not vanish from the plan, but stands on the ground
        now.elevation = r4(standingHeight(doc, was.levelId, now));
        return true;
    }
    // who leaned or turned it by hand keeps that
    const same = Math.abs(from.d - was.d) < 1e-3 && Math.abs(from.h - was.h) < 1e-3 && Math.abs(turn(from.rotation, was.rotation)) < 0.1;
    if (same) lay(now, to);
    now.levelId = to.levelId;
    now.elevation = r4(was.elevation + to.elevation - from.elevation);
    return true;
}
export function lay(i: Item, on: OnRoof): void {
    Object.assign(i, {levelId: on.levelId, x: r4(on.p.x), y: r4(on.p.y), rotation: on.rotation, d: r4(on.d), h: r4(on.h), elevation: r4(on.elevation)});
}

/** What panels are lined up with: the others on the roofs of that storey. */
export function roofScene(doc: HomeDoc, levelId: Id, skip: ReadonlySet<Id> = new Set()): SnapScene {
    const s = buildScene(doc, levelId, {walls: 'faces', below: false, boxes: true, skip});
    return {...s, points: [], segments: [], boxes: s.boxes.filter(b => itemType(doc.items[b.id]!.type)?.onRoof)};
}

export interface Placed { p: Pt; rotation: number; snap: BoxSnap; back: boolean; backWallId: Id | null }

/** Where an item goes when the pointer says p: back to a wall near it, sides to the neighbours, equal gaps, round coordinates. */
export function placeItem(
    scene: SnapScene, type: Pick<ItemType, 'snapBack' | 'mount'> | undefined, i: {id: Id; w: number; d: number; rotation: number}, p: Pt,
    o: {pxPerM: number; grid: number; off: boolean; held?: Held | undefined; turn: boolean; backWallId?: Id | null},
): Placed {
    let q = p, rotation = i.rotation, back = false, backWallId: Id | null = null;
    if (o.turn && !o.off && (type?.snapBack || type?.mount === 'wall')) {
        const reach = type.mount === 'wall' ? 60 / o.pxPerM : TUNE.backTurn * (o.backWallId ? TUNE.hold : 1);
        const wall = backWall(scene, p, i.d, reach);
        if (wall) {
            rotation = wall.rotation;
            backWallId = wall.wallId;
            back = type.mount === 'wall' || wall.distance * o.pxPerM <= TUNE.backTouch * 1.5;
            if (back) q = wall.p;
        }
    }
    const snap = snapBox(scene, {id: i.id, p: q, w: i.w, d: i.d, rotation}, {pxPerM: o.pxPerM, grid: o.grid, off: o.off, held: o.held});
    return {p: snap.p, rotation, snap, back, backWallId};
}

/** What p lies on: the highest thing there that others may stand on. */
function carrierAt(doc: HomeDoc, levelId: Id, p: Pt, skip: ReadonlySet<Id>, below = Infinity): Item | null {
    let best: Item | null = null, top = standingHeight(doc, levelId, p) + 0.05;
    for (const i of onLevel(doc.items, levelId)) {
        const share = skip.has(i.id) || i.hidden ? undefined : itemType(i.type)?.surface, q = rotate(sub(p, i), -i.rotation), h = i.elevation + i.h * (share ?? 0);
        if (share === undefined || Math.abs(q.x) > i.w / 2 || Math.abs(q.y) > i.d / 2 || h <= top || h > below) continue;
        best = i;
        top = h;
    }
    return best;
}
/** The nearest place for the box on what carries it: inside its rim, or in its middle where the box is the wider one. */
function keepOn(on: Item, i: {w: number; d: number; rotation: number}, p: Pt): Pt {
    const q = rotate(sub(p, on), -on.rotation), a = (i.rotation - on.rotation) * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    const x = Math.max(0, (on.w - i.w * c - i.d * s) / 2), y = Math.max(0, (on.d - i.w * s - i.d * c) / 2);
    return add(on, rotate({x: Math.min(x, Math.max(-x, q.x)), y: Math.min(y, Math.max(-y, q.y))}, on.rotation));
}

/**
 * `placeItem`, and what other things there make of it: a chair goes to its table, a lamp stays on the night table that is pointed at.
 * Placing and dragging both end here, so what was caught is rounded here, like what is typed.
 */
export function placeAmong(...args: Parameters<typeof among>): Placed {
    const placed = among(...args);
    return {...placed, p: roundPt(placed.p)};
}
function among(
    doc: HomeDoc, levelId: Id, scene: SnapScene, type: ItemType | undefined, i: {id: Id; w: number; d: number; h: number; rotation: number; params?: Item['params']; mirrored?: boolean}, p: Pt,
    o: Parameters<typeof placeItem>[4] & {skip: ReadonlySet<Id>; /** a table it was turned away from by hand */ loose?: Id | null},
): Placed {
    const seat = o.turn && !o.off ? seatAt(doc, levelId, type, i, p, o) : null;
    if (seat && seat.table !== o.loose) {
        const {rotation, words, held} = seat;
        return {p: seat.p, rotation, snap: {p: seat.p, words, held, guides: []}, back: false, backWallId: null};
    }
    const placed = placeItem(scene, type, i, p, o);
    const aimed = o.turn && !o.off && type?.lens ? aimAt(doc, levelId, {...i, type: type.id}, p, o) : null;
    if (aimed) {
        const {rotation, words, held, guides} = aimed, on = carrierAt(doc, levelId, p, o.skip, 1.3), free = !on || type!.mount !== 'floor';
        // on a sideboard it stays on that, turned to the screen
        if (free || dist(aimed.p, keepOn(on, {...i, rotation}, aimed.p)) < 1e-3) return {p: aimed.p, rotation, snap: {p: aimed.p, words, held, guides}, back: false, backWallId: null};
        const q = keepOn(on, {...i, rotation}, p), again = aimAt(doc, levelId, {...i, type: type!.id}, q, {...o, stay: true}) ?? aimed;
        return {p: q, rotation: again.rotation, snap: {p: q, words: ['aimed'], held: {}, guides: []}, back: false, backWallId: null};
    }
    const on = !o.off && type?.mount === 'floor' && standsOnThings(i) && !isSeat(type) && !sunkBy(type) ? carrierAt(doc, levelId, p, o.skip, type.elevation === undefined ? Infinity : 1.3) : null;
    const box = {...i, rotation: placed.rotation}, there = (q: Pt) => !on || dist(q, keepOn(on, box, q)) < 1e-3;
    if (!on || there(placed.p)) return placed;
    // walls and what stands beside it are out of reach up here: only its rim counts, and what stands on it already
    const top = on.elevation + on.h * itemType(on.type)!.surface!;
    const boxes = scene.boxes.filter(b => b.id === on.id || (doc.items[b.id] && Math.abs(doc.items[b.id]!.elevation - top) < 0.02));
    const snap = snapBox({...scene, points: [], segments: [], boxes}, {id: i.id, p: keepOn(on, box, p), w: i.w, d: i.d, rotation: placed.rotation}, {pxPerM: o.pxPerM, grid: o.grid, held: o.held});
    return {...placed, p: there(snap.p) ? snap.p : roundPt(keepOn(on, box, snap.p)), snap, back: false};
}

/** Pushed under something that stands on the floor there (a lowboard under the television): that comes up onto it. */
export function liftOnto(doc: HomeDoc, i: Item, skip: ReadonlySet<Id> = new Set()): void {
    const type = itemType(i.type);
    // only what is closed below; under a table there is room for things
    if (i.hidden || type?.surface !== 1 || type.mount !== 'floor' || !type.snapBack || /^(table|desk)/.test(type.id) || i.h > 1.3) return;
    const top = i.elevation + i.h;
    for (const x of onLevel(doc.items, i.levelId)) {
        const t = itemType(x.type);
        if (x.id === i.id || skip.has(x.id) || x.locked || t?.mount !== 'floor' || !standsOnThings(x) || !(t.id === 'tv-stand' || (x.h > 0.05 && x.h <= 0.7 && t.surface === undefined && LIFTED.has(t.category)))) continue;
        const q = rotate(sub(x, i), -i.rotation);
        if (Math.abs(q.x) <= i.w / 2 && Math.abs(q.y) <= i.d / 2 && x.elevation < top - 0.005 && x.elevation > i.elevation - 0.02) x.elevation = r4(top);
    }
}
const LIFTED = new Set(['media', 'lighting', 'decor', 'office']);

/** From the box's four sides to the wall in front of each: what is free around it. */
export function freeSpace(scene: SnapScene, i: {w: number; d: number; rotation: number}, p: Pt, most = 6): {a: Pt; b: Pt}[] {
    const out: {a: Pt; b: Pt}[] = [];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const d = rotate({x: dx, y: dy}, i.rotation);
        const a = {x: p.x + d.x * (dx ? i.w : i.d) / 2, y: p.y + d.y * (dx ? i.w : i.d) / 2};
        let best = most;
        for (const s of scene.segments) {
            if (s.word !== 'face') continue;
            const ex = s.b.x - s.a.x, ey = s.b.y - s.a.y, den = d.x * ey - d.y * ex;
            if (Math.abs(den) < 1e-9) continue;
            const wx = s.a.x - a.x, wy = s.a.y - a.y;
            const k = (wx * ey - wy * ex) / den, u = (wx * d.y - wy * d.x) / den;
            if (u >= 0 && u <= 1 && k > -1e-6 && k < best) best = k;
        }
        if (best < most && best > 0.005) out.push({a, b: {x: a.x + d.x * best, y: a.y + d.y * best}});
    }
    return out;
}

export interface ItemOptions { type?: string; size?: ItemSize; params?: Item['params']; /** ready-made, e.g. from the clipboard */ item?: Partial<Item> }

export class ItemTool extends BaseTool {
    readonly id = 'item';
    get shows(): 'house' | 'storey' | undefined {
        const type = this.#type;
        if (!type || type.category === 'plants') return undefined;
        return type.category === 'outdoor' || type.category === 'vehicles' ? 'house' : 'storey';
    }
    get onRoofs(): boolean {
        return Boolean(this.#type?.onRoof || this.#type?.inRoof);
    }
    #newId: Id = '';
    /** every plant grows its own way */
    #seed = 1;
    #rotation = 0;
    /** turned by hand: the wall does not turn it any more */
    #turned = false;
    #scene: SnapScene | null = null;
    #placed: Placed | null = null;
    #roof: OnRoof | null = null;
    #roofScene: {levelId: Id; scene: SnapScene} | null = null;
    #typed: number | undefined;
    /** the wall that was pointed at last, 3D */
    #wall: Id | null = null;

    get #type(): ItemType | undefined {
        return itemType((this.options as ItemOptions | undefined)?.type ?? '');
    }
    get #size(): ItemSize {
        const o = this.options as ItemOptions | undefined;
        return o?.size ?? this.#type?.size ?? {w: 0.5, d: 0.5, h: 0.5};
    }

    protected override start(): void {
        this.#rotation = 0;
        this.#turned = false;
        if (this.#type) this.editor.welcome([{id: '', type: this.#type.id}]);
        this.#begin();
    }
    protected override reset(): void {
        this.#scene = null;
        this.#placed = null;
        this.#roof = null;
        this.#roofScene = null;
        this.#typed = undefined;
    }
    #begin(): void {
        this.reset();
        this.#newId = newId('item');
        this.#seed = 1 + Math.floor(Math.random() * 99);
    }

    move(e: PlanPointer): void {
        this.last = e;
        this.#update();
    }

    #update(): void {
        const e = this.last, type = this.#type;
        if (!e || !type) return;
        if (!this.live.on) {
            this.#scene = buildScene(this.editor.store.doc, this.levelId, {walls: 'faces', below: false, boxes: true});
            this.live.begin(t('tool.item.step', {name: tx(calledAs(type, (this.options as ItemOptions).params))}));
        }
        const size = this.#size, id = this.#newId;
        const aimed = (type.onRoof || type.inRoof) && !this.free(e) ? roofAt(this.editor.store.doc, e, id) : null;
        const roof = type.onRoof && aimed ? onRoof(this.editor.store.doc, aimed.p, size, this.#rotation, aimed.levelId) : null;
        // up there no wall is in reach, only what lies on that roof already
        if (roof && this.#roofScene?.levelId !== roof.levelId) this.#roofScene = {levelId: roof.levelId, scene: roofScene(this.editor.store.doc, roof.levelId)};
        const {params, item} = this.options as ItemOptions;
        const box = {id, params: {...item?.params, ...params}, ...size, d: roof?.d ?? size.d, rotation: roof?.rotation ?? this.#rotation}, among = (p: Pt, o: Parameters<typeof placeItem>[4]) =>
            roof ? placeItem(this.#roofScene!.scene, type, box, p, o) : placeAmong(this.editor.store.doc, this.levelId, this.#scene!, type, box, p, {...o, skip: new Set([id])});
        const placed = among(aimed && (roof || type.inRoof) ? aimed.p : this.#point(e), {
            pxPerM: e.pxPerM, grid: this.grid, off: this.free(e), held: this.#placed?.snap.held, turn: !this.#turned, backWallId: this.#placed?.backWallId ?? null,
        });
        this.#roof = roof && (onRoof(this.editor.store.doc, placed.p, size, placed.rotation, roof.levelId) ?? roof);
        if (this.#roof) placed.p = this.#roof.p;
        this.#placed = placed;
        const lies = this.#roof, o = this.options as ItemOptions, level = levelOf(this.editor.store.doc, this.levelId);
        const mount = type.mount;
        const {doc} = this.editor.store, skip = new Set([id]);
        const small = mount === 'floor' && standsOnThings(size);
        const ceiling = mount === 'ceiling' ? ceilingAt(doc, this.levelId, placed.p) : null;
        if (mount === 'ceiling' && ceiling === null) placed.snap = {...placed.snap, words: ['noceiling', ...placed.snap.words]};
        const elevation = mount === 'ceiling' ? ceiling === null ? standingHeight(doc, this.levelId, placed.p) : Math.max(0, ceiling - size.h)
            // what hangs from its top (a screen) stays under the ceiling
            : mount === 'wall' && type.hangs && level ? Math.max(0, Math.min(type.elevation ?? 0, level.height - size.h - 0.03))
            : sunkBy(type) ? standingHeight(doc, this.levelId, placed.p) - sunkBy(type)
            : type.elevation !== undefined ? (small ? tableAt(doc, this.levelId, placed.p, skip) : null) ?? type.elevation
            : standsOnThings(size) && !isSeat(type) ? surfaceAt(doc, this.levelId, placed.p, skip) : standingHeight(doc, this.levelId, placed.p);
        const grown: Item['params'] = type.params?.some(p => p.id === 'seed') ? {seed: this.#seed} : {};
        this.live.preview(d => {
            const params = resolveParams(type, {...grown, ...o.params});
            d.items[id] = {
                ...o.item, id, levelId: this.levelId, type: type.id, x: placed.p.x, y: placed.p.y, elevation: Math.round(elevation * 1e4) / 1e4,
                rotation: placed.rotation, ...size, ...(Object.keys(params).length ? {params} : {}),
            };
            // a chimney over a roof comes out of it
            const through = lies ? null : intoRoof(doc, d.items[id]!);
            // one that was taken in a size of its own keeps it
            const low = !o.size && underEave(doc, {...d.items[id]!});
            if (low) Object.assign(d.items[id]!, low);
            const wet = this.free(e) ? null : intoWater(doc, d.items[id]!);
            if (lies) lay(d.items[id]!, lies);
            else if (wet) Object.assign(d.items[id]!, wet);
            else if (through) Object.assign(d.items[id]!, through);
            else liftOnto(d, d.items[id]!);
        });
    }

    /**
     * In 3D one points at a wall and means the room in front of it, on the side one looks from. The thing itself soon stands
     * between pointer and wall: then the wall it was on still counts, as long as the pointer is over it.
     */
    #point(e: PlanPointer): Pt {
        if (e.view !== '3d' || !e.ray) return aim(e);
        const {origin: o, dir} = e.ray, doc = this.editor.store.doc;
        if (e.hit?.kind === 'wall') this.#wall = e.hit.id;
        else if (e.hit?.id !== this.#newId) this.#wall = null;
        const w = this.#wall ? doc.walls[this.#wall] : undefined;
        if (!w || w.sagitta) return aim(e);
        const d = norm(sub(w.b, w.a)), n = leftOf(d), off = dot({x: o[0] - w.a.x, y: o[2] - w.a.y}, n), side = off < 0 ? -1 : 1;
        const face = side * (w.thickness / 2), k = (face - off) / dot({x: dir[0], y: dir[2]}, n);
        const p = {x: o[0] + dir[0] * k, y: o[2] + dir[2] * k}, along = dot(sub(p, w.a), d);
        const level = levelOf(doc, this.levelId), h = o[1] + dir[1] * k - (level?.elevation ?? 0);
        if (!(k > 0) || along < 0 || along > dist(w.a, w.b) || h < 0 || h > (w.height ?? level?.height ?? 2.5) + 0.1) return aim(e);
        return add(p, mul(n, side * 0.05));
    }

    up(e: PlanPointer): void {
        if (e.button !== 0) return;
        this.last = e;
        this.#update();
        this.#place(e.shift);
    }

    #place(more: boolean): void {
        if (!this.live.on || !this.#placed) return;
        const id = this.#newId;
        this.live.commit();
        // the plan goes to the storey it belongs to, or it would be gone from the drawing
        this.editor.store.setLevel(this.editor.store.doc.items[id]?.levelId ?? this.levelId);
        if (more) {
            this.#rotation = this.#placed.rotation;
            this.#begin();
            return;
        }
        this.editor.setTool('select');
        this.editor.store.select([{kind: 'item', id}]);
    }

    key(e: KeyboardEvent): boolean {
        if (e.ctrlKey || e.metaKey) return false;
        if (e.key.toLowerCase() === 'r') {
            this.#rotation = (((this.#placed?.rotation ?? this.#rotation) + (e.shiftKey ? -TUNE.turn : TUNE.turn)) % 360 + 360) % 360;
            this.#turned = true;
            this.#update();
            return true;
        }
        if (e.key === 'Enter') {
            this.#place(false);
            return true;
        }
        return false;
    }

    override hud(): Hud | null {
        const s = this.#placed;
        if (!s) return null;
        return {
            fields: [{id: 'rotation', label: t('hud.rotation'), value: s.rotation, unit: '°', fixed: this.#typed !== undefined}],
            note: notes(...s.snap.words.map(say), coversNote(this.editor.store.doc, this.editor.store.doc.items[this.#newId])),
            set: (_id, v) => {
                this.#rotation = ((v % 360) + 360) % 360;
                this.#typed = v;
                this.#turned = true;
                this.#update();
            },
        };
    }

    override overlay(): OverlayShape[] {
        const s = this.#placed;
        if (!s || !this.#scene) return [];
        return [
            ...s.snap.guides,
            // the plan of another storey does not draw it
            ...(this.#roof && this.#roof.levelId !== this.levelId ? [{type: 'line' as const, points: itemCorners({...this.#size, ...this.#roof, ...s.p}), closed: true, style: 'accent' as const, view: '2d' as const}] : []),
            ...beamsAt(this.editor.store.doc, this.editor.store.doc.items[this.#newId]),
            ...(this.#roof ? [] : freeSpace(this.#scene, {...this.#size, rotation: s.rotation}, s.p).map(f => ({type: 'dimension' as const, ...f, offset: 0, style: 'measure' as const}))),
        ];
    }
}

