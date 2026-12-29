// Walls, one after the other: click, click, click — or drag one. Numbers typed at any time are lengths; the arrows give the direction.
import {DEFAULTS, newId, onLevel, wallsOf} from '../model/doc.ts';
import type {HomeDoc, Id, Pt} from '../model/types.ts';
import {add, cross, dist, dot, leftOf, lineIntersect, mul, nearestOnSegment, norm, pointInPolygon, roundPt, same, sub} from '../geom/vec.ts';
import {language, t} from '../i18n/index.ts';
import {BaseTool, aim, movedPx, notes, say} from './base.ts';
import {angleOf, buildScene, dirOf, snapPoint, type Snap, type SnapPoint, type SnapScene} from './snap.ts';
import {outerSide, plainWalls} from './commands.ts';
import {TUNE} from './tuning.ts';
import type {Hud, HudField, OverlayShape, PlanPointer} from './types.ts';

/** which line of the wall the pointer draws */
type Face = 'inside' | 'middle' | 'outside';
const FACES: Face[] = ['inside', 'middle', 'outside'];

/** Angles as people know them: 0 to the right, 90 up, counter-clockwise. */
export const shownAngle = (d: Pt): number => Math.round((((-angleOf(d)) % 360) + 360) % 360 * 10) / 10 % 360;
export const typedDir = (a: number): Pt => dirOf(-a);

/** The axis of walls whose one face runs along `refs`: moved to the left of the way by `offset`, corners mitred. */
export function offsetLine(refs: readonly Pt[], offset: number, closed: boolean): Pt[] {
    if (offset === 0 || refs.length < 2) return refs.map(roundPt);
    const n = refs.length;
    const dirs = refs.map((p, i) => i + 1 < n || closed ? norm(sub(refs[(i + 1) % n]!, p)) : null);
    // straight back: the wall goes on along the same side of the room, on top of the one before, which stays as it is
    const side: number[] = [];
    dirs.forEach((d, i) => {
        const was = i > 0 ? dirs[i - 1] : null, fold = was && d && Math.abs(cross(was, d)) < 1e-6 && dot(was, d) < 0;
        side.push((side[i - 1] ?? 1) * (fold ? -1 : 1));
    });
    return refs.map((p, i) => {
        const k = i > 0 ? i - 1 : closed ? n - 1 : 0, was = offset * side[k]!, now = offset * (dirs[i] ? side[i]! : side[k]!);
        const after = dirs[i] ?? null, before = i > 0 ? dirs[i - 1]! : closed ? dirs[n - 1]! : null;
        const one = after ?? before!;
        const q = add(p, mul(leftOf(one), now));
        if (!after || !before || Math.abs(cross(before, after)) < 1e-6) return roundPt(q);
        const x = lineIntersect(add(p, mul(leftOf(before), was)), before, q, after);
        // nearly back: a mitre would be endless; the wall that is there stays straight
        return roundPt(x && dist(x.p, p) < Math.abs(offset) * 6 ? x.p : add(p, mul(leftOf(before), was)));
    });
}

/** How far the way p → d runs inside walls that are there: clear lengths start at their faces. */
export function bodyExit(scene: SnapScene, p: Pt, d: Pt, skip: ReadonlySet<Id>): number {
    let out = 0;
    for (const o of scene.outlines.values()) {
        if (skip.has(o.wall.id) || o.wall.sagitta) continue;
        // along a wall there is no face to come out of
        if (Math.abs(dot(norm(sub(o.wall.b, o.wall.a)), d)) > 0.94) continue;
        const poly = o.polygon;
        if (!pointInPolygon(add(p, mul(d, 0.001)), poly)) continue;
        for (let i = 0; i < poly.length; i++) {
            const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
            const x = lineIntersect(p, d, a, sub(b, a));
            if (x && x.u >= -1e-6 && x.u <= 1 + 1e-6 && x.t > out) out = x.t;
        }
    }
    return out;
}

/** Where a partition ends inside another wall: a joint one can see only from its own side. */
function jointsOf(scene: SnapScene): {key: string; p: Pt; n: Pt; half: number; side: number}[] {
    const walls = [...scene.outlines.values()].map(o => o.wall).filter(w => !w.sagitta), out: ReturnType<typeof jointsOf> = [];
    for (const s of scene.points) {
        if (s.word !== 'corner') continue;
        const ends = walls.flatMap(w => same(w.a, s.p) ? [w.b] : same(w.b, s.p) ? [w.a] : []);
        const host = walls.find(h => !same(h.a, s.p) && !same(h.b, s.p) && nearestOnSegment(s.p, h.a, h.b).d < h.thickness / 2 + 1e-3);
        if (!host || !ends.length) continue;
        const n = leftOf(norm(sub(host.b, host.a))), sides = new Set(ends.map(q => Math.sign(dot(sub(q, s.p), n))));
        if (sides.size === 1) out.push({key: s.key, p: s.p, n, half: host.thickness / 2, side: [...sides][0]!});
    }
    return out;
}
const isSquare = (scene: SnapScene, d: Pt): boolean => {
    const off = (((angleOf(d) - scene.frame) % 90) + 90) % 90;
    return Math.min(off, 90 - off) < 0.1;
};

/** By how many degrees a wall misses the directions of the others; null: it runs with them, or is meant to be slanted. */
export function askew(doc: HomeDoc, id: Id): number | null {
    const w = doc.walls[id];
    if (!w || w.sagitta) return null;
    const off = turnToSquare(doc, w);
    return off !== null && Math.abs(off) > 0.05 && Math.abs(off) < 5 ? Math.abs(off) : null;
}
/** The turn that brings it in line with the others. */
function turnToSquare(doc: HomeDoc, w: {id: Id; levelId: Id; a: Pt; b: Pt}): number | null {
    const all = buildScene(doc, w.levelId, {walls: 'axis', skip: new Set([w.id]), below: false}), a = angleOf(sub(w.b, w.a));
    if (!all.lengths.length) return null;
    return all.directions.map(q => { const m = (((q - a) % 90) + 90) % 90; return m > 45 ? m - 90 : m; })
        .toSorted((x, y) => Math.abs(x) - Math.abs(y))[0] ?? null;
}
/** Its end slides along the wall it ends at; where that is a corner of others, its beginning gives way instead. */
export function straightenWall(draft: HomeDoc, id: Id): void {
    const w = draft.walls[id], by = w && turnToSquare(draft, w);
    if (!w || by === null || by === undefined) return;
    const d = dirOf(angleOf(sub(w.b, w.a)) + by), others = Object.values(draft.walls).filter(u => u.levelId === w.levelId && u.id !== id && !u.sagitta);
    const corner = (p: Pt) => others.filter(u => same(u.a, p) || same(u.b, p));
    const move = (end: 'a' | 'b'): boolean => {
        const p = {...w[end]}, still = {...w[end === 'a' ? 'b' : 'a']}, at = corner(p);
        // the line it has to stay on: the one wall that ends there too, or the one it stands against
        const host = at.length === 1 ? at[0]! : at.length ? null : others.find(u => nearestOnSegment(p, u.a, u.b).d < u.thickness / 2 + 1e-3);
        if (host === null) return false;
        const x = host ? lineIntersect(still, d, host.a, sub(host.b, host.a)) : null;
        const q = roundPt(host ? x?.p ?? p : add(still, mul(d, dot(sub(p, still), d))));
        if (host && (!x || dist(q, p) > 0.6)) return false;
        for (const u of at) for (const e of ['a', 'b'] as const) if (same(u[e], p)) u[e] = {...q};
        w[end] = q;
        return true;
    };
    // the wall that carries on behind it is the freshly drawn one: a corner of the house stays where it is
    if (corner(w.b).length === 0 ? !move('b') && !move('a') : !move('a')) move('b');
}

export interface WallOptions { thickness?: number; height?: number }

export class WallTool extends BaseTool {
    readonly id = 'wall';
    readonly builds = true;
    readonly shows = 'storey';
    /** the line the pointer drew; the walls' axes follow from it */
    #refs: Pt[] = [];
    /** one per finished piece */
    #ids: Id[] = [];
    #next: Id = '';
    /** chosen with X; else the place says it */
    #chosen: Face | null = null;
    /** the chain leaves the house: there one measures outside */
    #outward = false;
    /**
     * Of every finished piece: where it ended before it had a corner there, and whether its length is a number to be kept.
     * A corner makes the measured face longer or shorter than the axis, so the corner gives way and the number stays.
     */
    #done: {end: Pt; keep: boolean}[] = [];
    /** where the piece in hand begins */
    #from: Pt | null = null;
    #inset = 0;
    /** joints of partitions at the far face of a wall: no targets from this side */
    #joints: {key: string; p: Pt; n: Pt; half: number; side: number}[] = [];
    /** the chain hangs on a wall that is there: then it is a partition, drawn by its middle */
    #joined = false;
    #thickness: number = DEFAULTS.wallThickness;
    #length: number | undefined;
    #dir: Pt | undefined;
    #shift: Pt | undefined;
    #scene: SnapScene | null = null;
    #snap: Snap | null = null;
    #downAt: PlanPointer | null = null;
    #startedByDown = false;

    protected override reset(): void {
        this.#refs = [];
        this.#ids = [];
        this.#done = [];
        this.#from = null;
        this.#inset = 0;
        this.#outward = false;
        this.#snap = null;
        this.#scene = null;
        this.#downAt = null;
        this.#untype();
    }
    #untype(): void {
        this.#length = undefined;
        this.#dir = undefined;
        this.#shift = undefined;
    }

    get #face(): Face {
        return this.#chosen ?? (this.#joined && this.#outward ? 'outside' : 'inside');
    }

    get #drawing(): boolean {
        return this.#refs.length > 0;
    }

    /** What is there, without the chain itself: its corners are the drawn line's, not the axes'. */
    #targets(): SnapScene {
        if (!this.#scene) {
            const mine = new Set(this.#ids);
            const scene = buildScene(this.editor.store.doc, this.levelId, {walls: 'axis', skip: mine});
            scene.outlines = new Map([...scene.outlines].filter(([id]) => !mine.has(id)));
            this.#refs.forEach((p, i) => {
                const q = this.#refs[i + 1];
                if (q) {
                    scene.segments.push({a: p, b: q, word: 'wall', key: `own${i}`});
                    scene.lengths.push(dist(p, q));
                }
            });
            this.#joints = jointsOf(scene);
            this.#scene = scene;
        }
        return this.#scene;
    }
    #extra(): SnapPoint[] {
        return this.#refs.map((p, i) => ({p, key: `ref${i}`, word: i === 0 && this.#refs.length > 2 ? 'close' : 'corner'}));
    }

    #chooseThickness(p: Pt): number {
        const o = this.options as WallOptions | undefined;
        if (o?.thickness) return o.thickness;
        const doc = this.editor.store.doc;
        if (this.#joined) return DEFAULTS.wallThickness;
        const inRoom = onLevel(doc.rooms, this.levelId).some(r => r.auto && pointInPolygon(p, r.polygon));
        return inRoom ? DEFAULTS.wallThickness : DEFAULTS.outerWallThickness;
    }

    move(e: PlanPointer): void {
        this.last = e;
        this.#check();
        this.#update();
    }

    #update(): void {
        const e = this.last;
        if (!e) return;
        const from = this.#refs.at(-1);
        if (from && e.shift) this.#shift ??= this.#snap && !same(this.#snap.p, from) ? norm(sub(this.#snap.p, from)) : undefined;
        else this.#shift = undefined;
        const before = this.#refs.at(-2);
        const whole = this.#targets(), hidden = new Set(this.#joints.filter(j => {
            const off = dot(sub(from ?? aim(e), j.p), j.n);
            return Math.abs(off) > j.half && Math.sign(off) !== j.side;
        }).map(j => j.key));
        const scene = hidden.size ? {...whole, points: whole.points.filter(s => !hidden.has(s.key))} : whole;
        const base = {pxPerM: e.pxPerM, grid: this.grid, off: this.free(e), held: this.#snap?.held, extra: this.#extra()};
        if (!from) {
            this.#snap = snapPoint(scene, aim(e), base);
            return;
        }
        const p = aim(e);
        const lock = this.#dir ?? this.#shift;
        const options = {
            ...base, from, ...(before ? {previous: sub(from, before)} : {}), ...(lock ? {lock} : {}), oneWay: this.#dir !== undefined,
            ...(this.#length !== undefined ? {length: this.#length} : {}),
            ...(before && isSquare(scene, sub(from, before)) ? {near: Math.max(this.#thickness, ...[...scene.outlines.values()].map(o => o.wall.thickness))} : {}),
        };
        let snap = snapPoint(scene, p, options);
        // the clear length begins where the way comes out of the wall it starts from
        const way = same(from, snap.p) ? lock ?? null : norm(sub(snap.p, from));
        this.#from = from;
        this.#inset = 0;
        if (this.#joined && way) {
            if (before) {
                this.#inset = this.#gain(way);
                if (this.#done.at(-1)?.keep) this.#from = roundPt(add(from, mul(norm(sub(from, before)), this.#inset)));
            } else {
                this.#outward = this.#leaves(from, way);
                this.#inset = this.#face === 'middle' ? 0 : bodyExit(whole, from, way, new Set(this.#ids));
            }
            if (this.#inset !== 0) snap = snapPoint(scene, p, {...options, from: this.#from, inset: this.#inset, lock: lock ?? (snap.held.point ? undefined : way)});
        }
        this.#snap = snap;
        this.#preview();
    }

    /** How much longer the axis is than the measured face, at the corner where the chain goes on in direction d. */
    #gain(d: Pt): number {
        if (this.#face === 'middle') return 0;
        const dirs = [...this.#refs.slice(1).map((p, i) => norm(sub(p, this.#refs[i]!))), d];
        const bends = dirs.slice(1).map((v, i) => Math.sign(Math.round(cross(dirs[i]!, v) * 1e6)));
        const first = bends.find(b => b !== 0), here = bends.at(-1)!;
        if (!first || !here) return 0;
        // half the angle it turns by
        const half = Math.atan2(Math.abs(cross(dirs.at(-2)!, d)), dot(dirs.at(-2)!, d)) / 2;
        return half > 1.3 ? 0 : this.#thickness / 2 * Math.tan(half) * first * here * (this.#face === 'inside' ? 1 : -1);
    }
    /** Does the way go out of the house? */
    #leaves(from: Pt, d: Pt): boolean {
        const walls = plainWalls(this.editor.store.doc, this.levelId).filter(w => !this.#ids.includes(w.id) && w.id !== this.#next);
        return walls.some(w => {
            const o = this.#targets().outlines.get(w.id);
            if (!o || !(pointInPolygon(from, o.polygon) || same(w.a, from) || same(w.b, from))) return false;
            const out = outerSide(walls, w);
            return out !== null && dot(d, mul(leftOf(norm(sub(w.b, w.a))), out === 'left' ? 1 : -1)) > 0.1;
        });
    }

    get #line(): Pt[] {
        const s = this.#snap, from = this.#from ?? this.#refs.at(-1);
        return s && from && dist(s.p, from) >= TUNE.minLength ? [...this.#refs.slice(0, -1), from, s.p] : this.#refs;
    }
    #closes(line: readonly Pt[]): boolean {
        return line.length > 3 && same(line[0]!, line.at(-1)!);
    }

    #axes(line: readonly Pt[]): Pt[] {
        const closed = this.#closes(line);
        const open = closed ? line.slice(0, -1) : line;
        let offset = 0;
        if (!this.#joined && this.#face !== 'middle') {
            let bend = 0;
            for (let i = 0; i + 2 < line.length; i++) bend += Math.sign(Math.round(cross(norm(sub(line[i + 1]!, line[i]!)), norm(sub(line[i + 2]!, line[i + 1]!))) * 1e6));
            // turning right the inside is on the right, so the wall lies to the left of the drawn line
            offset = (bend < 0 ? -1 : 1) * (this.#face === 'inside' ? 1 : -1) * this.#thickness / 2;
        }
        const axes = offsetLine(open, offset, closed);
        return closed ? [...axes, axes[0]!] : axes;
    }

    /** Writes the chain into a draft: finished pieces are moved (their corner may have changed), missing ones are made. */
    #write(draft: HomeDoc, axes: readonly Pt[], ids: readonly Id[]): void {
        const height = (this.options as WallOptions | undefined)?.height;
        ids.forEach((id, i) => {
            const a = axes[i], b = axes[i + 1];
            if (!a || !b) return;
            const w = draft.walls[id];
            if (w) {
                if (!same(w.a, a, 1e-6)) w.a = {...a};
                if (!same(w.b, b, 1e-6)) w.b = {...b};
            } else {
                draft.walls[id] = {id, levelId: this.levelId, a: {...a}, b: {...b}, thickness: this.#thickness, ...(height ? {height} : {})};
            }
        });
    }

    #preview(): void {
        const line = this.#line, ids = line.length > this.#refs.length ? [...this.#ids, this.#next] : this.#ids;
        const axes = this.#axes(line);
        this.live.preview(d => this.#write(d, axes, ids));
    }

    /** Undo from outside may have taken the chain, or a piece of it. */
    #check(): void {
        if (!this.#drawing || this.live.on) return;
        const walls = this.editor.store.doc.walls;
        const lost = this.#ids.findIndex(id => !walls[id]);
        if (lost >= 0) {
            this.#ids.length = lost;
            this.#refs.length = lost + 1;
            this.#done.length = lost;
            if (lost) this.#refs[lost] = this.#done[lost - 1]!.end;
        }
        this.#scene = null;
        if (this.#refs.length <= 1 && !this.#ids.length) this.reset();
        else this.#beginPiece();
    }

    #beginPiece(): void {
        this.#next = newId('wall');
        this.#scene = null;
        this.live.begin(t('tool.wall.step'));
    }

    down(e: PlanPointer): void {
        if (e.button !== 0) return;
        this.last = e;
        this.#downAt = e;
        this.#startedByDown = false;
        this.#check();
        this.#update();
        if (this.#drawing) return;
        const s = this.#snap!;
        // a corner or the body of a wall that is there
        this.#joined = wallsOf(this.editor.store.doc, this.levelId).length > 0 && (s.wallId !== undefined || this.#onWall(s.p));
        this.#thickness = this.#chooseThickness(s.p);
        this.#refs = [s.p];
        this.#startedByDown = true;
        this.#beginPiece();
    }

    #onWall(p: Pt): boolean {
        for (const o of this.#targets().outlines.values()) if (same(o.wall.a, p) || same(o.wall.b, p) || pointInPolygon(p, o.polygon)) return true;
        return false;
    }

    up(e: PlanPointer): void {
        const start = this.#downAt;
        this.#downAt = null;
        if (!start || !this.#drawing) return;
        this.last = e;
        const dragged = movedPx(start, e) > TUNE.drag;
        if (this.#startedByDown && !dragged) return;
        this.#update();
        if (this.#place() && this.#startedByDown) this.#finish();
    }

    /** The piece under the pointer becomes a wall. */
    #place(): boolean {
        const line = this.#line, s = this.#snap;
        if (!s || line.length === this.#refs.length) return false;
        this.#preview();
        const closed = this.#closes(line);
        const onOther = !closed && this.#onWall(s.p);
        const typedWay = this.#dir !== undefined, id = this.#next;
        this.live.commit();
        this.#ids.push(id);
        this.#refs = [...line];
        // a number that was typed or read as a round one; a corner or a line that was caught is where it is
        this.#done.push({end: s.p, keep: this.#length !== undefined || (!s.held.point && !s.held.t && this.last !== null && !this.free(this.last))});
        this.#from = null;
        this.#untype();
        this.#snap = null;
        if (closed || onOther) this.#finish();
        else this.#beginPiece();
        if (!typedWay) this.#sayAskew(id);
        return true;
    }

    /** Nearly square is nearly never meant: said, and put right with one click. */
    #sayAskew(id: Id): void {
        const {store} = this.editor, by = askew(store.doc, id);
        if (by === null) return;
        this.editor.notify(t('tool.wall.askew', {angle: by.toLocaleString(language(), {maximumFractionDigits: 1})}), 'info', {
            label: t('tool.wall.straighten'),
            run: () => {
                if (this.#drawing) this.#finish();
                store.update(t('tool.wall.straighten'), d => straightenWall(d, id));
            },
        });
    }

    #finish(): void {
        this.live.cancel();
        this.reset();
    }

    doubleClick(): void {
        // the first click of the two has placed the last corner
        if (this.#drawing) this.#finish();
    }

    override cancel(): boolean {
        if (!this.#drawing) return false;
        if (this.#length !== undefined || this.#dir) {
            this.#untype();
            this.#update();
        } else this.#finish();
        return true;
    }

    #back(): void {
        this.live.cancel();
        this.#untype();
        if (!this.#ids.length) {
            this.reset();
            return;
        }
        this.editor.store.undo();
        this.#ids.pop();
        this.#refs.pop();
        this.#done.pop();
        if (this.#done.length) this.#refs[this.#refs.length - 1] = this.#done.at(-1)!.end;
        this.#beginPiece();
        this.#update();
    }

    key(e: KeyboardEvent): boolean {
        const arrows: Record<string, Pt> = {ArrowRight: {x: 1, y: 0}, ArrowLeft: {x: -1, y: 0}, ArrowUp: {x: 0, y: -1}, ArrowDown: {x: 0, y: 1}};
        if ((e.key === 'x' || e.key === 'X') && !e.ctrlKey && !e.metaKey) {
            this.#chosen = FACES[(FACES.indexOf(this.#face) + 1) % 3]!;
            this.#update();
        } else if (!this.#drawing) return false;
        else if (arrows[e.key]) {
            this.#dir = arrows[e.key];
            this.#update();
        } else if (e.key === 'Enter') this.#finish();
        else if (e.key === 'Backspace' || (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey) && !e.shiftKey)) this.#back();
        else return false;
        return true;
    }

    override hud(): Hud | null {
        const s = this.#snap;
        if (!s) return null;
        const from = this.#from ?? this.#refs.at(-1);
        const face = t(`tool.wall.${this.#face}`);
        if (!from) return {fields: [], set: () => {}, note: notes(say(s.word), t(`tool.wall.${this.#face}`))};
        const d = sub(s.p, from), dir = same(s.p, from) ? this.#dir ?? {x: 1, y: 0} : norm(d);
        const start = this.#inset;
        // up to the face of the wall it ends at
        const end = this.#length === undefined && !same(s.p, from) && !(this.#joined && this.#face === 'middle') ? bodyExit(this.#targets(), s.p, mul(dir, -1), new Set(this.#ids)) : 0;
        const fields: HudField[] = [
            {id: 'length', label: t('hud.length'), value: Math.max(0, dist(s.p, from) - start - end), unit: 'm', fixed: this.#length !== undefined},
            {id: 'angle', label: t('hud.angle'), value: shownAngle(dir), unit: '°', fixed: this.#dir !== undefined},
        ];
        return {
            fields, note: notes(say(s.word), end > 0 && (this.#face === 'inside' || !this.#joined) ? t('hud.clear') : face),
            set: (id, v) => {
                if (id === 'length') {
                    this.#length = Math.abs(v);
                    // a negative length goes the other way
                    if (v < 0) this.#dir = mul(dir, -1);
                } else this.#dir = typedDir(v);
                this.#update();
            },
            done: () => {
                this.#place();
                this.#update();
            },
        };
    }

    override overlay(): OverlayShape[] {
        const s = this.#snap;
        if (!s) return [];
        const out: OverlayShape[] = [...s.guides];
        const from = this.#from ?? this.#refs.at(-1);
        if (!from) out.push({type: 'point', p: s.p, mark: 'cross', style: 'accent'});
        else if (!same(from, s.p)) {
            out.push({type: 'line', points: [from, s.p], style: 'accent', width: 1.5});
            if (this.#refs.length > 2) out.push({type: 'point', p: this.#refs[0]!, mark: 'dot', style: 'accent'});
        }
        return out;
    }

    override hint(): string {
        return t(this.#drawing ? 'tool.wall.hint2' : 'tool.wall.hint');
    }
}
