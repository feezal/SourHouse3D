// Hoses, pipes and cables, point by point: click, click, double click. Length, height and direction are typed; another height puts an upright
// piece where one is. On a port of a thing it begins or ends there. What one goes on with in the next storey is joined through the floor.
import {LINE_KINDS, MEDIA, categoryOf, lineSpec} from '../catalog/tech.ts';
import {besideOnFace, cornersBetween, crossesOpening, offFace, offRing, overheadAt, ringAt, sideOf, throughWall, type Beside, type Laid} from '../geom/line-faces.ts';
import {dist3, lineLength} from '../geom/lines.ts';
import {ceilingAt} from '../geom/on-roof.ts';
import {add, cross, dist, dot, mul, norm, r4, roundPt, same, sub} from '../geom/vec.ts';
import {fmtLength, t} from '../i18n/index.ts';
import {idFor, levelOf} from '../model/doc.ts';
import type {HomeDoc, Id, Line, LineEnd, LineKind, LineMedium, LinePoint, Pt} from '../model/types.ts';
import {BaseTool, atHeight, movedPx, notes, say} from './base.ts';
import {SLIGHT, wallSide, routeOnto, routeTo, routeToPort} from '../geom/line-route.ts';
import {groundAt, isOutside, lies} from '../geom/line-way.ts';
import {Catcher, catchShapes, groundUnder, lineScene, portMarks, spotUnder, usualHeights, type Catch, type Sort, type Spot} from './line-snap.ts';
import {snapPoint, snapValue, type Held, type Mark, type SnapPoint, type SnapScene, type Word} from './snap.ts';
import {TUNE} from './tuning.ts';
import type {Hud, HudField, OverlayShape, PlanPointer} from './types.ts';
import {shownAngle, typedDir} from './wall.ts';

export interface LineOptions { medium?: LineMedium; kind?: LineKind; role?: Line['role']; diameter?: number; /** it begins here at once, at a port of a thing */ from?: Required<LineEnd> }

/** What a finger or a hurried mouse moves during a click is no line. */
const PULL = 3 * TUNE.drag;

interface Typed { length?: number; dir?: Pt; z?: number; /** so far from this place of the wall */ side?: {v: number; p: Pt; way: 1 | -1} }
interface Aim {
    /** where it would go, as points after the last one */
    path: LinePoint[];
    at: LinePoint;
    /** the height it runs at */
    run: number;
    /** the typed length and direction belong to the piece from here */
    from: LinePoint | null;
    caught: Catch | null;
    word: Word | null;
    zWord: Word | null;
    guides: OverlayShape[];
    closes: boolean;
    upright: boolean;
    /** the surface it is on, in 3D */
    spot?: Spot | undefined;
    /** on a wall: the corner or the opening it is measured from */
    side?: {to: Beside; way: 1 | -1} | undefined;
    /** clear height there */
    ceiling?: number | undefined;
}

export class LineTool extends BaseTool {
    readonly id = 'line';
    readonly builds = true;
    get shows(): 'house' | 'storey' { return this.#sort.medium === 'garden' ? 'house' : 'storey'; }
    #id: Id = '';
    #level: Id = '';
    #points: LinePoint[] = [];
    /** how many points there were before each click: one step back */
    #steps: number[] = [];
    #from: LineEnd | undefined;
    /** the storey was changed on the way: the first piece there goes to the height such a line usually has */
    #arrived = false;
    #typed: Typed = {};
    /** on the wall or in it; stays until it is changed */
    #laid: Laid = 'on';
    /** the pointer has been over a view since the last step through a wall */
    #aimed = false;
    #aim: Aim | null = null;
    #held: Held = {};
    #heldZ: string | null = null;
    #heldS: string | null = null;
    #heldAt: string | undefined;
    #downAt: PlanPointer | null = null;
    #first = false;
    /** where the last point was put */
    #clicked: PlanPointer | null = null;
    /** what that point was, and whether its numbers are being corrected: a finger types after it has tapped */
    #set: Aim | null = null;
    #again = false;
    #kept: Typed = {};
    /** the house without the line that is being drawn, and what it offers */
    #base: HomeDoc | null = null;
    #catcher: Catcher | null = null;
    #scenes = new Map<boolean, SnapScene>();

    get #sort(): Sort {
        const o = (this.options ?? {}) as LineOptions, medium = o.medium && MEDIA.includes(o.medium) ? o.medium : 'garden';
        const kind = o.kind && LINE_KINDS.includes(o.kind) ? o.kind : medium === 'garden' ? 'hose' : medium === 'power' || medium === 'data' ? 'cable' : medium === 'air' ? 'duct' : 'pipe';
        return {medium, kind, diameter: o.diameter ?? lineSpec({medium, kind}).diameters[0]!};
    }
    protected override start(): void {
        // what one draws is seen
        const category = categoryOf(this.#sort.medium), {flow} = this.editor.settings;
        this.editor.showTech(category);
        // whoever looks at the water and takes a cable looks at the cables now
        if (category && flow !== 'off' && flow !== category) this.editor.set({flow: category});
        const {from, ...rest} = (this.options ?? {}) as LineOptions;
        if (!from) return;
        // the next line with this tool begins where one clicks
        this.options = rest;
        this.#check();
        const {doc} = this.editor.store, item = doc.items[from.item], port = item && portMarks(doc, this.levelId, [item], this.#sort).find(p => p.id === from.port);
        if (!port) return;
        this.#points = [port.p];
        this.#from = {...from};
        this.#begin();
    }
    protected override reset(): void {
        this.#points = [];
        this.#steps = [];
        this.#from = undefined;
        this.#arrived = false;
        this.#typed = {};
        this.#aim = null;
        this.#downAt = null;
        this.#clicked = null;
        this.#set = null;
        this.#again = false;
        this.#first = false;
        this.#fresh();
        this.#base = null;
    }
    #fresh(): void {
        this.#held = {};
        this.#heldZ = null;
        this.#heldS = null;
        this.#heldAt = undefined;
        this.#catcher = null;
        this.#scenes.clear();
    }

    /** the last point is at the thing it began at */
    get #atPort(): boolean { return this.#points.length === 1 && !!this.#from; }
    get #typedAny(): boolean { return !!this.#typed.side || this.#typed.length !== undefined || this.#typed.z !== undefined || !!this.#typed.dir; }
    /** How far its middle is in front of what it is laid on. */
    get #off(): number { return offFace(this.#sort.diameter, this.#laid); }

    /** taken by its key it starts with the hose: the bar says so */
    get now(): LineOptions {
        const {medium, kind} = this.#sort, {role} = (this.options ?? {}) as LineOptions;
        return {medium, kind, ...(role ? {role} : {})};
    }
    // what the bar over the views offers, for a hand without keys
    get drawing(): boolean { return this.#drawing; }
    /** null: neither on a wall nor in it, it lies on the ground or goes through the air */
    get laid(): Laid | null { return this.#sort.kind === 'radio' || lies(this.#sort) ? null : this.#laid; }
    setLaid(laid: Laid): void {
        if (laid === this.#laid) return;
        this.#laid = laid;
        this.#fresh();
        this.#shown();
        this.editor.emit('tool');
    }
    get canGoThrough(): boolean { return this.#drawing && this.laid !== null; }
    finish(): void {
        this.#finish();
        this.editor.emit('overlay');
    }
    back(): void {
        this.#back();
        this.editor.emit('overlay');
    }
    #shown(): void {
        this.#check();
        this.#update();
        this.editor.emit('overlay');
    }
    /** Straight through what it is on: the wall, or the floor and the ceiling to the next storey. */
    through(): void {
        const {store} = this.editor, {doc} = store, last = this.#points.at(-1), a = this.#aim, spot = a?.spot;
        if (!last || !this.canGoThrough) return;
        // pressed in the bar it means the last point: the pointer has left what it was on
        const aimed = this.#aimed && a && spot && a.path.length > 0, at = aimed ? a.at : last, wall = aimed ? spot.at : ringAt(doc, this.levelId, last, this.#off), other = wall && throughWall(doc, this.levelId, wall, at);
        this.#aimed = false;
        if (other) {
            this.#push([...(aimed ? a.path : []), {...other, z: at.z}]);
            return this.#shown();
        }
        const high = ceilingAt(doc, this.levelId, at) ?? 2.5, order = doc.levels.toSorted((p, q) => p.elevation - q.elevation), next = order[order.findIndex(l => l.id === this.levelId) + (at.z > high / 2 ? 1 : -1)];
        if (!next || wall) return this.editor.notify(t('tool.line.through.none'));
        if (aimed) this.#push(a.path);
        store.setLevel(next.id);
        this.#shown();
    }
    get #drawing(): boolean { return this.#points.length > 0; }
    get #floor(): number { return levelOf(this.editor.store.doc, this.levelId)?.elevation ?? 0; }
    get #doc(): HomeDoc { return this.#base ?? this.editor.store.doc; }

    /** The document may have changed, by undo or by another storey, since the pointer was here last. */
    #check(): void {
        if (this.#drawing && !this.live.on) this.reset();
        if (this.#drawing && this.#level !== this.levelId) this.#climb();
        const doc = this.live.on ? this.#base ?? this.editor.store.doc : this.editor.store.doc;
        if (doc !== this.#base || this.#level !== this.levelId || !this.#catcher) {
            this.#fresh();
            this.#base = doc;
            this.#level = this.levelId;
            this.#catcher = new Catcher(doc, this.levelId, this.#sort, i => this.editor.shows(i), l => this.editor.showsLine(l));
        }
    }
    #scene(outside: boolean): SnapScene {
        let s = this.#scenes.get(outside);
        if (!s) this.#scenes.set(outside, s = lineScene(this.#doc, this.levelId, this.#off, outside));
        return s;
    }

    /** Another storey was chosen with the line in hand: it goes through the floor, and on from there as a line of that storey. */
    #climb(): void {
        const {store} = this.editor, was = levelOf(store.doc, this.#level), now = levelOf(store.doc, this.levelId), last = this.#points.at(-1)!, from = this.#from;
        if (!was || !now || this.#sort.kind === 'radio') return this.#drop();
        const joint = Math.max(was.elevation, now.elevation), up = r4(joint - was.elevation);
        if (Math.abs(up - last.z) > 1e-4) this.#points.push({x: last.x, y: last.y, z: up});
        if (this.#points.length > 1) {
            this.live.preview(this.#recipe(this.#points, this.#level, undefined));
            this.live.commit();
        } else this.live.cancel();
        const single = this.#points.length < 2;
        this.reset();
        // the joint lies at the floor of the upper one of the two
        this.#points = [{x: last.x, y: last.y, z: r4(joint - now.elevation)}];
        this.#from = single ? from : undefined;
        this.#arrived = true;
        this.#begin();
        // in 3D the pointer is still where it was in the storey one has left
        if (this.last?.view === '3d') this.last = null;
        this.editor.notify(t('tool.line.storey', {name: now.name}));
    }
    #drop(): void {
        this.live.cancel();
        this.reset();
        this.editor.emit('tool');
    }
    #begin(): void {
        this.#id = idFor('line');
        this.#level = this.levelId;
        this.#base = this.editor.store.doc;
        this.live.begin(t('tool.line.step'));
        this.editor.emit('tool');
    }

    #recipe(points: readonly LinePoint[], levelId: Id, to: LineEnd | undefined): (d: HomeDoc) => void {
        const {medium, kind, diameter} = this.#sort, {role} = (this.options ?? {}) as LineOptions, id = this.#id, from = this.#from;
        return d => {
            d.lines[id] = {id, levelId, medium, kind, diameter, points: points.map(p => ({...p})), ...(from ? {from: {...from}} : {}), ...(to ? {to: {...to}} : {}), ...(role && medium === 'heat' ? {role} : {})};
        };
    }

    // ── where it goes ───────────────────────────────────────────────────────

    /** The height the next piece runs at when nobody says another: a hose drops to the ground, everything else goes on level. */
    #usual(last: LinePoint | undefined): number {
        const {start} = lineSpec(this.#sort);
        if (start === 'ground') return last ? groundAt(this.#doc, this.levelId, last, this.#sort.diameter) : 0;
        return last && !this.#arrived ? last.z : start;
    }

    #update(): void {
        const e = this.last;
        if (!e) return;
        // the first point was just taken back: the pointer is still there, and the line begins anew
        if (!this.#catcher) this.#check();
        if (e.touch && e === this.#clicked && !this.#again && this.#drawing) {
            // the finger is gone: nothing goes on from the tapped point before the next tap
            this.#aim = null;
            return this.#preview();
        }
        const sort = this.#sort, doc = this.#doc, typed = this.#typed, last = this.#points.at(-1), free = this.free(e), low = lies(sort) && typed.z === undefined;
        const before = this.#before(), run = typed.z ?? this.#usual(last), airy = sort.kind === 'radio';
        const plane = low ? groundUnder(doc, this.levelId, e, sort.diameter) : atHeight(e, this.#floor + run), outside = isOutside(doc, this.levelId, plane);
        const held = last && e.shift && this.#aim && !same(this.#aim.at, last) ? norm(sub(this.#aim.at, last)) : undefined;
        const lock = typed.dir ?? held, blank = {caught: null, word: null, zWord: null, guides: [], closes: false, upright: false};

        // 1. something to hold on to
        const catches = !free && !lock && typed.length === undefined;
        const caught = catches || airy ? this.#catcher!.find(e, {
            skip: this.#id, run, held: this.#heldAt, ...(this.#points.length === 1 && this.#from ? {from: this.#from} : {}), ...(last ? {last} : {}), ...(before ? {previous: before} : {}),
        }) : null;
        this.#heldAt = caught?.key;
        if (caught) {
            const end = low ? groundAt(doc, this.levelId, caught.p, sort.diameter) : run;
            this.#aim = {...blank, caught, at: caught.p, run, from: last ?? null, path: last ? airy ? [caught.p] : (typed.z === undefined && !low && e.view === '3d' ? routeToPort(doc, this.levelId, this.#off, last, caught.p, this.#atPort) : null) ?? routeTo(last, caught.p, run, end, typed.z !== undefined) : [caught.p]};
            return this.#preview();
        }
        if (airy) {
            this.#aim = null;
            return this.#preview();
        }

        // 2. on what the pointer is on in 3D
        const {start} = lineSpec(sort), deep = typeof start === 'number' && start < 0 && (sort.medium === 'garden' || this.#laid === 'in') ? start : undefined, spot = low ? null : spotUnder(doc, this.levelId, e, this.#off, deep);
        if (spot?.kind === 'wall') return this.#onWall(spot, last, free);
        const flat = spot && typed.z === undefined ? spot : null;

        // 3. under the ceiling, on the floor, or level at the height it runs at
        const extra: SnapPoint[] = this.#points.slice(0, -1).map((p, i) => ({p, key: `own${i}`, word: i === 0 && this.#points.length > 2 ? 'close' : 'corner'}));
        const s = snapPoint(this.#scene(outside), flat?.p ?? plane, {
            pxPerM: flat?.px ?? e.pxPerM, grid: this.grid, off: free, held: this.#held, extra, ...(last ? {from: last} : {}), ...(before ? {previous: before} : {}),
            ...(lock ? {lock} : {}), oneWay: typed.dir !== undefined, ...(typed.length !== undefined ? {length: typed.length} : {}),
        });
        this.#held = s.held;
        if (flat) {
            const goal = {...flat, p: s.p, z: flat.kind === 'overhead' ? overheadAt(doc, this.levelId, s.p, this.#off) ?? flat.z : flat.z};
            this.#aim = {...blank, at: {...s.p, z: goal.z}, run: goal.z, from: last ?? null, word: s.word, zWord: flat.kind === 'overhead' ? 'ceiling' : null, guides: s.guides, spot: goal,
                path: last ? routeOnto(doc, this.levelId, this.#off, last, goal) : [{...s.p, z: goal.z}]};
            return this.#preview();
        }
        let at: LinePoint = {...s.p, z: low ? groundAt(doc, this.levelId, s.p, sort.diameter) : run};
        if (low && last && typed.length !== undefined) at = this.#downhill(last, s.p, run, typed.length);
        const first = this.#points[0], closes = this.#points.length > 2 && !!first && same(at, first);
        this.#aim = {
            ...blank, at: closes ? {...first} : at, run, from: last ?? null, word: s.word, closes, guides: s.guides,
            path: last ? routeTo(last, closes ? first : at, run, at.z, typed.z !== undefined) : [at],
        };
        this.#preview();
    }
    /** The direction of the last piece that is one on the plan. */
    #before(): Pt | undefined {
        for (let i = this.#points.length - 1; i > 0; i--) {
            const v = sub(this.#points[i]!, this.#points[i - 1]!);
            if (Math.hypot(v.x, v.y) > 1e-3) return v;
        }
        return undefined;
    }
    /** A typed length is the length of the piece, also where the ground falls away under it. */
    #downhill(last: LinePoint, to: Pt, from: number, length: number): LinePoint {
        const d = norm(sub(to, last));
        let run = length, z = from;
        for (let i = 0; i < 12; i++) {
            z = groundAt(this.#doc, this.levelId, add(last, mul(d, run)), this.#sort.diameter);
            run = Math.sqrt(Math.max(0, length ** 2 - (z - from) ** 2));
        }
        return {...add(last, mul(d, run)), z};
    }
    /** On a wall there are two ways, along it and up it, and nothing slants by accident. */
    #onWall(spot: Spot, last: LinePoint | undefined, free: boolean): void {
        const doc = this.#doc, typed = this.#typed, off = this.#off, {ring, side, dir} = spot.at!, run = offRing(ring.points, off), a = run[side]!, long = dist(a, run[(side + 1) % run.length]!);
        const along = (p: Pt): number => dot(sub(p, a), dir), here = last ? this.#atPort ? wallSide(ring, off, last) : sideOf(ring, off, last) : -1, own = here === side, level: Mark[] = [], up: Mark[] = [];
        // round the corner a length counts from the corner
        const turn = last && here >= 0 && !own ? cornersBetween(ring, off, last, spot.p, here, side).at(-1) : undefined, came = own ? along(last!) : turn && along(turn);
        if (own) level.push({at: came!, word: 'upright', rank: 0});
        else if (last && !turn) level.push({at: along(last), word: 'square', rank: 0, from: last});
        level.push({at: 0, word: 'corner', rank: 0}, {at: long, word: 'corner', rank: 0}, {at: long / 2, word: 'middle', rank: 1});
        // above and below the ports of things on this wall one goes straight to them
        for (const m of this.last ? this.#catcher!.ports(this.last, this.#id) : []) {
            const s = along(m.p);
            if (s <= 0 || s >= long || Math.abs(cross(dir, sub(m.p, a))) > 0.4) continue;
            level.push({at: s, word: 'level', rank: 1, from: m.p});
            up.push({at: m.p.z, word: 'level', rank: 1});
        }
        const s = snapValue(along(spot.p), level, {pxPerM: spot.px, grid: this.grid, off: free, held: this.#heldS, origin: came ?? along(ring.points[side]!)});
        this.#heldS = s.key;
        let at = Math.min(long, Math.max(0, s.v)), word = s.word;
        const high = ceilingAt(doc, this.levelId, spot.p) ?? levelOf(doc, this.levelId)?.height ?? 2.5;
        up.push(...(last ? [{at: last.z, word: 'sameHeight' as const, rank: 0}] : []), ...usualHeights(doc, this.levelId, this.#sort), {at: r4(off), word: 'floor', rank: 1}, {at: r4(high - off), word: 'ceiling', rank: 1});
        const h = snapValue(spot.z, up, {pxPerM: spot.px, grid: this.grid, off: free, held: this.#heldZ});
        this.#heldZ = h.key;
        let z = typed.z ?? r4(h.v);
        if (typed.side) at = along(typed.side.p) + typed.side.way * typed.side.v;
        const upright = own && !typed.side && Math.abs(at - came!) < 1e-4 && Math.abs(spot.z - last!.z) * spot.px > TUNE.corner;
        if (typed.length !== undefined && last) {
            if (upright && typed.z === undefined) z = r4(last.z + Math.sign(spot.z - last.z) * typed.length);
            else if (came !== undefined && !typed.side) at = came + (Math.sign(along(spot.p) - came) || 1) * typed.length;
            word = null;
        }
        const p = roundPt(add(a, mul(dir, at))), goal = {...spot, p, z}, beside = besideOnFace(doc, this.levelId, spot.at!, p, z), near = beside.back.d <= beside.on.d ? {to: beside.back, way: 1 as const} : {to: beside.on, way: -1 as const};
        this.#aim = {
            caught: null, word, zWord: typed.z === undefined ? h.word : null, guides: s.mark?.from ? [{type: 'line', points: [s.mark.from, p], dash: true, style: 'guide'}] : [], closes: false, upright,
            at: {...p, z}, run: z, from: last ?? null, path: last ? routeOnto(doc, this.levelId, off, last, goal, free, this.#atPort) : [{...p, z}], spot: goal,
            side: typed.side ? {to: {p: typed.side.p, what: near.to.what, d: typed.side.v}, way: typed.side.way} : near, ceiling: high,
        };
        this.#preview();
    }

    get #line(): LinePoint[] {
        return this.#aim && this.#drawing ? [...this.#points, ...this.#aim.path] : this.#points;
    }
    #preview(): void {
        if (!this.live.on) return;
        const points = this.#line;
        this.live.preview(points.length > 1 ? this.#recipe(points, this.#level, this.#aim?.caught?.end) : () => {});
    }

    // ── the hand ────────────────────────────────────────────────────────────

    move(e: PlanPointer): void {
        this.last = e;
        this.#aimed = true;
        this.#check();
        this.#update();
        // the wall in hand does not sink out of the way
        const wall = this.#aim?.spot?.wallId;
        if (wall || !this.#drawing) this.editor.holdWall(wall ?? null);
    }
    down(e: PlanPointer): void {
        if (e.button !== 0) return;
        this.#settle();
        this.last = e;
        this.#check();
        this.#update();
        this.#downAt = e;
        this.#first = !this.#drawing;
        if (this.#first) this.#start();
    }
    #start(): void {
        const a = this.#aim;
        if (!a) return;
        this.#set = a;
        this.#kept = {};
        this.#points = [a.at];
        this.#from = a.caught?.end;
        this.#typed = {};
        this.#begin();
        this.#update();
    }
    up(e: PlanPointer): void {
        const start = this.#downAt;
        this.#downAt = null;
        if (!start || !this.#drawing) return;
        this.last = e;
        this.#check();
        const pulled = movedPx(start, e) > PULL;
        if (this.#first && !pulled) {
            this.#clicked = e;
            return;
        }
        this.#update();
        // so close to the last click it is its second half
        if (this.#clicked && !this.#typedAny && movedPx(this.#clicked, e) < TUNE.drag) return;
        const was = this.#aim;
        if (!this.#place()) return;
        this.#clicked = e;
        this.#set = was;
        this.#kept = {};
        if (this.#first && this.#drawing) return this.#finish();
        if (this.#drawing) this.#update();
    }
    doubleClick(): void {
        // the first of the two clicks has placed the last point
        if (this.#drawing) this.#finish();
    }

    /** What is shown becomes points of the line. At a thing, at another line, and back at its beginning it ends. */
    #place(): boolean {
        const a = this.#aim;
        if (!a || !this.#drawing || !a.path.length) return false;
        // the second click of a double click is a hair beside the first
        if (!a.caught && this.#typed.length === undefined && dist3(a.path.at(-1)!, this.#points.at(-1)!) < TUNE.minLength) return false;
        this.#push(a.path);
        if (a.caught || a.closes) this.#finish(a.caught?.end);
        return true;
    }
    #push(path: readonly LinePoint[]): void {
        this.#steps.push(this.#points.length);
        this.#points.push(...path);
        this.#typed = {};
        this.#arrived = false;
        this.#held = {};
        this.#heldZ = null;
        this.#heldS = null;
    }
    #finish(to?: LineEnd): void {
        this.#settle();
        const id = this.#id, enough = this.#points.length > 1;
        if (enough) {
            this.live.preview(this.#recipe(this.#points, this.#level, to));
            this.live.commit();
        } else this.live.cancel();
        this.reset();
        if (!enough) return this.editor.emit('tool');
        this.editor.setTool('select');
        this.editor.store.select([{kind: 'line', id}]);
    }
    #back(): boolean {
        if (!this.#drawing) return false;
        const n = this.#steps.pop();
        this.#typed = {};
        if (n === undefined) this.#drop();
        else this.#points.length = n;
        this.#update();
        return true;
    }
    override cancel(): boolean {
        if (!this.#typedAny) return this.#back();
        this.#typed = {};
        this.#update();
        return true;
    }

    key(e: KeyboardEvent): boolean {
        const bare = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey, letter = e.key.toLowerCase();
        if (letter === 'i' && bare && this.laid) {
            this.setLaid(this.#laid === 'on' ? 'in' : 'on');
            return true;
        }
        if (!this.#drawing) return false;
        if (letter === 'd' && bare && this.canGoThrough) {
            this.through();
            return true;
        }
        const arrows: Record<string, Pt> = {ArrowRight: {x: 1, y: 0}, ArrowLeft: {x: -1, y: 0}, ArrowUp: {x: 0, y: -1}, ArrowDown: {x: 0, y: 1}}, plain = !e.ctrlKey && !e.metaKey && !e.altKey;
        if (arrows[e.key] && plain) this.#typed.dir = arrows[e.key]!;
        else if (e.key.toLowerCase() === 'h' && plain && !e.shiftKey && this.#sort.kind !== 'radio') {
            // one usual height after the other
            const now = this.#typed.z ?? this.#aim?.run ?? this.#points.at(-1)!.z, all = usualHeights(this.#doc, this.levelId, this.#sort).map(m => m.at).toSorted((a, b) => a - b);
            this.#typed.z = all.find(v => v > now + 1e-3) ?? all[0]!;
        } else if (e.key === 'Enter') {
            this.#finish();
            return true;
        } else if (e.key === 'Backspace' || (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey) && !e.shiftKey)) return this.#back();
        else return false;
        this.#update();
        return true;
    }

    // ── what is said ────────────────────────────────────────────────────────

    /** By touch the numbers are those of the point just tapped, until the finger goes on. */
    get #tapped(): boolean { return !!this.last?.touch && !!this.#clicked && !this.#again && !!this.#set && !this.#set.caught && this.last === this.#clicked; }
    /** That point is in the hand once more. */
    #reopen(): void {
        this.#again = true;
        this.#typed = this.#kept;
        this.#points.length = this.#steps.pop() ?? 0;
        this.#update();
    }

    #settle(): void {
        if (!this.#again) return;
        const now = this.#aim, kept = this.#typed;
        this.#again = false;
        if (this.#points.length) this.#place();
        else if (now) this.#points = [now.at];
        this.#kept = kept;
        this.#typed = {};
        this.#set = now;
        this.#clicked = this.last;
        this.#update();
    }

    override hud(): Hud | null {
        const tapped = this.#tapped, a = tapped ? this.#set : this.#aim, last = tapped ? this.#points[(this.#steps.at(-1) ?? 0) - 1] : this.#points.at(-1), typed = this.#typed, airy = this.#sort.kind === 'radio';
        if (!a) return airy && this.last ? {fields: [], note: t(this.#drawing ? 'tool.line.radio.to' : 'tool.line.radio.from'), set: () => {}} : null;
        if (airy) return {fields: [], note: notes(a.caught?.name, last && fmtLength(dist3(last, a.at))), set: () => {}};
        const height: HudField = {id: 'height', label: t('hud.height'), value: last ? a.run : a.at.z, unit: 'm', fixed: typed.z !== undefined};
        // the piece itself, without what goes up and down at its ends
        const legs = last ? [last, ...a.path] : [], main = legs.findIndex((p, i) => i > 0 && dist(p, legs[i - 1]!) > 1e-4), whole = main > 0 ? dist3(legs[main - 1]!, legs[main]!) : 0;
        const fields: HudField[] = last ? [
            {id: 'length', label: t('hud.length'), value: a.upright ? Math.abs(a.at.z - last.z) : whole, unit: 'm', fixed: typed.length !== undefined},
            height,
            ...(a.upright ? [] : [{id: 'angle', label: t('hud.angle'), value: main > 0 ? shownAngle(sub(legs[main]!, legs[main - 1]!)) : 0, unit: '°' as const, fixed: typed.dir !== undefined}]),
        ] : [height];
        if (a.spot?.kind === 'wall') {
            const turn = fields.findIndex(f => f.id === 'angle');
            if (turn >= 0) fields.splice(turn, 1);
            if (a.side) fields.push({id: 'side', label: t(`hud.line.${a.side.to.what}`), value: a.side.to.d, unit: 'm', fixed: typed.side !== undefined});
            if (a.ceiling !== undefined) fields.push({id: 'ceiling', label: t('hud.line.ceiling'), value: r4(a.ceiling - a.at.z), unit: 'm'});
        }
        return {
            fields, tab: 'height', note: this.#note(a, last),
            set: (id, v) => {
                if (tapped) this.#reopen();
                if (id === 'length') {
                    this.#typed.length = Math.abs(v);
                    delete this.#typed.side;
                    // a negative length goes the other way
                    if (v < 0 && last && !a.upright && main > 0) this.#typed.dir = mul(norm(sub(legs[main]!, legs[main - 1]!)), -1);
                } else if (id === 'height') this.#typed.z = r4(v);
                else if (id === 'ceiling') this.#typed.z = r4((a.ceiling ?? 0) - v);
                else if (id === 'side') {
                    if (a.side) this.#typed.side = {v, p: a.side.to.p, way: a.side.way};
                    delete this.#typed.length;
                }
                else this.#typed.dir = typedDir(v);
                this.#update();
            },
            done: () => {
                const {z, length, dir, side} = this.#typed, at = this.#points.at(-1);
                if (this.#again) return this.#settle();
                // only a height: up or down where one is; the pointer goes on from there
                if (z !== undefined && length === undefined && !dir && !side) {
                    if (at && Math.abs(z - at.z) > 5e-5) this.#push([{x: at.x, y: at.y, z}]);
                } else if (at) this.#place();
                this.#update();
            },
        };
    }
    #note(a: Aim, last: LinePoint | undefined): string {
        const high = levelOf(this.#doc, this.levelId)?.height, z = last ? a.run : a.at.z, up = last && !a.upright && Math.abs(a.run - last.z) > SLIGHT ? a.run - last.z : 0;
        // under a ceiling one measures from the ceiling
        const under = high !== undefined && !lies(this.#sort) && (!a.spot || a.spot.kind === 'floor') && z > high * 0.6 && z < high ? t('tool.line.under', {length: fmtLength(high - z)}) : '';
        const crosses = last && a.spot?.kind === 'wall' && a.path.some((p, i) => crossesOpening(this.#doc, this.levelId, this.#off, i ? a.path[i - 1]! : last, p)) ? t('tool.line.crosses') : '';
        const so = last && this.#points.length > 1 ? t('tool.line.total', {length: fmtLength(lineLength({points: this.#line}))}) : '';
        return notes(a.caught?.name ?? say(a.word), a.zWord !== a.word && say(a.zWord), up > 0 ? t('tool.line.up', {height: fmtLength(a.run)}) : up < 0 ? t('tool.line.down', {height: fmtLength(a.run)}) : '', under, crosses, so);
    }

    override overlay(): OverlayShape[] {
        const a = this.#aim, e = this.last, out: OverlayShape[] = [], last = this.#points.at(-1);
        if (e && this.#catcher) out.push(...catchShapes(this.#catcher.ports(e, this.#id), a?.caught ?? null, e));
        if (!a) {
            if (last) out.push({type: 'point', p: last, mark: 'dot', style: 'accent', elevation: last.z});
            return out;
        }
        const z = a.at.z;
        for (const g of a.guides) out.push({...g, elevation: z} as OverlayShape);
        // how high it is shows best at a plumb line to the floor
        if (!a.caught && Math.abs(z) > 0.05) out.push({type: 'line', points: [a.at, a.at], heights: [0, z], dash: true, style: 'guide', view: '3d'});
        if (last && a.path.length) {
            const way = [last, ...a.path];
            out.push({type: 'line', points: way, heights: way.map(p => p.z), style: 'accent', width: 1.5, ...(this.#sort.kind === 'radio' ? {dash: true} : {})});
        }
        if (!last && !a.caught) out.push({type: 'point', p: a.at, mark: 'cross', style: 'accent', elevation: z});
        if (this.#points.length > 2) out.push({type: 'point', p: this.#points[0]!, mark: 'dot', style: 'accent', elevation: this.#points[0]!.z});
        return out;
    }

    override hint(): string {
        const airy = this.#sort.kind === 'radio' ? '.radio' : lies(this.#sort) ? '.ground' : '';
        return t(this.#drawing ? airy === '.radio' ? 'tool.line.hint2.radio' : 'tool.line.hint2' : `tool.line.hint${airy}`);
    }
}
