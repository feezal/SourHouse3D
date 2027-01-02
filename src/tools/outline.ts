// Outlines: a rectangle when dragged, any shape when clicked corner by corner. Terraces, lawns, roofs — and open lines: fences, hedges.
import {setBasin, takesShelves} from '../model/commands/water.ts';
import {hasMaterial} from '../materials/index.ts';
import {onRamp} from '../geom/foot-lines.ts';
import {region} from '../geom/region.ts';
import {MIXES} from '../catalog/plants/low.ts';
import {NEW_HEDGE} from '../geom/planting.ts';
import {BARRIER_DEFAULTS, groundLevel, outlineRings, runsOf, standingHeight, ZONE_DEFAULTS} from '../geom/outside.ts';
import {roofPreset, type RoofKind} from '../geom/roof.ts';
import {levelRooms} from '../geom/rooms.ts';
import {area, centroid, dist, dot, leftOf, mul, add, norm, pointInPolygon, roundPt, same, sub} from '../geom/vec.ts';
import {t} from '../i18n/index.ts';
import {DEFAULTS, levelBelow, levelOf, newId, onLevel} from '../model/doc.ts';
import type {Recipe} from '../model/store.ts';
import type {Barrier, EntityRef, Finish, HomeDoc, Id, Pt, ZoneKind, Zone} from '../model/types.ts';
import {BaseTool, lacking, movedPx, notes, say} from './base.ts';
import {wallThickness} from '../geom/garden-walls.ts';
import {putNodes} from '../geom/shape.ts';
import {formed, setRaised, beforeEdge, type WallLook, dockedEdge, dockedOptions, plainWalls, runInto, seatZone, setRoofKind} from './commands.ts';
import {dockRect, gapField, gapLine, houseFaces, type Docked, type Face} from './dock.ts';
import {RoomTool} from './room.ts';
import {buildScene, dirOf, inGarden, snapPoint, type Snap, type SnapPoint, type SnapScene} from './snap.ts';
import {TUNE, roundStep, toStep} from './tuning.ts';
import type {Hud, HudField, OverlayShape, PlanPointer, Tool} from './types.ts';
import {shownAngle, typedDir} from './wall.ts';

interface Sides { from: Pt; w: number; d: number; way: Pt; corners: Pt[] }

export abstract class OutlineTool extends BaseTool {
    /** an open line may end anywhere */
    protected readonly open: boolean = false;
    protected newId: Id = '';
    protected points: Pt[] = [];
    protected snap: Snap | null = null;
    protected scene: SnapScene | null = null;
    #rect: Sides | null = null;
    #typed: {length?: number; dir?: Pt; w?: number; d?: number; gap?: number} = {};
    #faces: Face[] = [];
    #docked: Docked<Sides> | null = null;
    #downAt: PlanPointer | null = null;
    #first = false;

    /** a rectangle beside the house docks to it */
    protected readonly docks: boolean = false;
    /** it lies in the garden: what is indoors says nothing about it */
    protected get outside(): boolean { return false; }
    protected abstract readonly prefix: string;
    protected abstract recipe(points: Pt[], closed: boolean): Recipe;
    protected done(_id: Id): void {}

    protected override reset(): void {
        this.points = [];
        this.snap = null;
        this.scene = null;
        this.#rect = null;
        this.#typed = {};
        this.#downAt = null;
        this.#docked = null;
    }

    move(e: PlanPointer): void {
        this.last = e;
        if (this.points.length && !this.live.on) this.reset();
        this.update();
    }

    protected update(): void {
        const e = this.last;
        if (!e) return;
        if (!this.scene) {
            this.scene = buildScene(this.editor.store.doc, this.levelId, {walls: 'faces', ...(this.outside ? {outside: true} : {})});
            this.#faces = this.docks ? houseFaces(this.editor.store.doc, this.levelId, dirOf(this.scene.frame)) : [];
        }
        const from = this.points.at(-1), before = this.points.at(-2);
        const dragging = this.#downAt !== null && this.#first && movedPx(this.#downAt, e) > TUNE.drag;
        const extra: SnapPoint[] = this.points.map((p, i) => ({p, key: `own${i}`, word: i === 0 && this.points.length > 2 ? 'close' : 'corner'}));
        const o = {pxPerM: e.pxPerM, grid: this.grid, off: this.free(e), held: this.snap?.held};
        if (from && (dragging || this.#rect) && !this.open) {
            this.snap = snapPoint(this.scene, e.p, o);
            this.#stretch(from, e);
        } else {
            const held = from && e.shift && this.snap && !same(this.snap.p, from) ? norm(sub(this.snap.p, from)) : null;
            this.snap = snapPoint(this.scene, e.p, {
                ...o, extra, ...(from ? {from} : {}), ...(from && before ? {previous: sub(from, before)} : {}),
                ...(this.#typed.dir ? {lock: this.#typed.dir, oneWay: true} : held ? {lock: held} : {}),
                ...(this.#typed.length !== undefined ? {length: this.#typed.length} : {}),
            });
        }
        const line = this.line;
        if (from && line.length >= (this.open ? 2 : 3)) this.live.preview(this.recipe(line, this.closes || !this.open));
    }

    #stretch(from: Pt, e: PlanPointer): void {
        this.#docked = dockRect(this.#faces, from, dirOf(this.scene!.frame), (p, size) => this.#sides(p, e, size), (r, by) => ({...r, from: add(r.from, by), corners: r.corners.map(p => add(p, by))}), this.#typed, {off: this.free(e), held: this.#docked?.held ?? []});
        this.#rect = this.#docked.rect;
    }
    /** From this corner to the pointer; `size` is what counts more. */
    #sides(from: Pt, e: PlanPointer, size: {w?: number; d?: number}): Sides {
        const u = dirOf(this.scene!.frame), v = {x: -u.y, y: u.x}, diff = sub(this.snap!.p, from), held = this.snap!.held;
        let w = dot(diff, u), d = dot(diff, v);
        const way = {x: w < 0 ? -1 : 1, y: d < 0 ? -1 : 1}, step = roundStep(e.pxPerM, this.grid), off = this.free(e);
        w = Math.abs(w);
        d = Math.abs(d);
        if (!off && !held.point && !held.x) w = toStep(w, step);
        if (!off && !held.point && !held.y) d = toStep(d, step);
        if (e.shift) w = d = Math.max(w, d);
        w = this.#typed.w ?? size.w ?? w;
        d = this.#typed.d ?? size.d ?? d;
        const at = (a: number, b: number) => add(from, add(mul(u, a * way.x), mul(v, b * way.y)));
        return {from, w, d, way, corners: [at(0, 0), at(w, 0), at(w, d), at(0, d)]};
    }

    protected get closes(): boolean {
        const s = this.snap;
        return this.points.length > 2 && s !== null && same(s.p, this.points[0]!);
    }
    /** what there would be now */
    protected get line(): Pt[] {
        const r = this.#rect;
        if (r) {
            if (r.w < TUNE.minLength || r.d < TUNE.minLength) return [];
            const u = dirOf(this.scene!.frame), v = {x: -u.y, y: u.x};
            const at = (a: number, b: number) => roundPt(add(r.from, add(mul(u, a * r.way.x), mul(v, b * r.way.y))));
            const c = [at(0, 0), at(r.w, 0), at(r.w, r.d), at(0, r.d)];
            return r.way.x * r.way.y > 0 ? c : c.toReversed();
        }
        const s = this.snap, last = this.points.at(-1);
        return !s || !last || this.closes || dist(s.p, last) < TUNE.minLength ? this.points : [...this.points, s.p];
    }

    down(e: PlanPointer): void {
        if (e.button !== 0) return;
        this.last = e;
        if (this.points.length && !this.live.on) this.reset();
        this.update();
        this.#downAt = e;
        this.#first = this.points.length === 0;
        if (this.#first) {
            this.newId = newId(this.prefix);
            this.points = [this.snap!.p];
            this.live.begin(t(`tool.${this.id}.step`));
        }
    }

    up(e: PlanPointer): void {
        const start = this.#downAt;
        this.last = e;
        if (!start || !this.points.length) return;
        this.update();
        this.#downAt = null;
        if (this.#rect) this.#finishRect();
        else if (!this.#first) this.#corner();
        else if (movedPx(start, e) > TUNE.drag && this.open) this.finish(this.line);
    }

    /** a side typed as 0 ends nothing: the note says what is missing, and the hand may go on */
    #finishRect(): void {
        if (!lacking(this.#typed)) this.finish(this.line);
    }
    #corner(): void {
        if (this.closes) return this.finish(this.points, true);
        const line = this.line;
        if (line.length === this.points.length) return;
        this.points = line;
        this.#typed = {};
    }

    protected finish(points: Pt[], closed = !this.open): void {
        const enough = points.length >= (this.open && !closed ? 2 : 3) && (this.open || area(points) > 0.01), id = this.newId;
        if (enough) {
            this.live.preview(this.recipe(points, closed));
            this.live.commit();
        } else this.live.cancel();
        this.reset();
        if (enough) this.done(id);
    }

    doubleClick(): void {
        if (this.points.length > 1) this.finish(this.points);
    }

    override cancel(): boolean {
        if (!this.points.length) return false;
        this.live.cancel();
        this.reset();
        return true;
    }

    key(e: KeyboardEvent): boolean {
        if (!this.points.length) return false;
        const arrows: Record<string, Pt> = {ArrowRight: {x: 1, y: 0}, ArrowLeft: {x: -1, y: 0}, ArrowUp: {x: 0, y: -1}, ArrowDown: {x: 0, y: 1}};
        if (arrows[e.key] && !this.#rect) this.#typed.dir = arrows[e.key]!;
        else if (e.key === 'Enter') {
            this.finish(this.points);
            return true;
        } else if (e.key === 'Backspace' || (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey) && !e.shiftKey)) {
            if (this.points.length === 1 || this.#rect) return this.cancel();
            this.points = this.points.slice(0, -1);
            this.#typed = {};
        } else return false;
        this.update();
        return true;
    }

    protected fields(): HudField[] { return []; }
    protected setField(_id: string, _v: number): void {}
    protected note(): string { return ''; }

    override hud(): Hud | null {
        const s = this.snap, r = this.#rect, from = this.points.at(-1);
        if (!s) return null;
        const fields: HudField[] = r ? [
            {id: 'w', label: t('hud.width'), value: r.w, unit: 'm', fixed: this.#typed.w !== undefined},
            {id: 'd', label: t('hud.depth'), value: r.d, unit: 'm', fixed: this.#typed.d !== undefined},
            ...gapField(this.#docked, this.#typed.gap),
        ] : from ? [
            {id: 'length', label: t('hud.length'), value: dist(from, s.p), unit: 'm', fixed: this.#typed.length !== undefined},
            {id: 'angle', label: t('hud.angle'), value: same(from, s.p) ? 0 : shownAngle(sub(s.p, from)), unit: '°', fixed: this.#typed.dir !== undefined},
        ] : [];
        return {
            fields: [...fields, ...this.fields()], note: notes(r && lacking(this.#typed), say(r && this.#docked?.on ? 'docked' : s.word), this.note()),
            set: (id, v) => {
                if (id === 'w' || id === 'd') this.#typed[id] = Math.abs(v);
                else if (id === 'gap') this.#typed.gap = Math.max(0, v);
                else if (id === 'length') this.#typed.length = Math.abs(v);
                else if (id === 'angle') this.#typed.dir = typedDir(v);
                else this.setField(id, v);
                this.update();
            },
            done: () => {
                if (this.#rect) this.#finishRect();
                else if (this.points.length) this.#corner();
                this.update();
            },
        };
    }

    override overlay(): OverlayShape[] {
        const s = this.snap;
        if (!s) return [];
        const out: OverlayShape[] = [...s.guides], line = this.line;
        if (!this.points.length) out.push({type: 'point', p: s.p, mark: 'cross', style: 'accent'});
        else if (line.length > 1) {
            out.push({type: 'line', points: line, closed: this.#rect !== null || this.closes, style: 'accent', width: 1.5}, ...(this.#rect ? gapLine(this.#docked) : []));
            if (!this.#rect && this.points.length > 2) out.push({type: 'point', p: this.points[0]!, mark: 'dot', style: 'accent'});
        }
        return out;
    }

    override hint(): string {
        return t(!this.points.length ? `tool.${this.id}.hint` : this.#rect ? 'tool.rect.hint2' : 'tool.outline.hint2');
    }

    protected selectNew(ref: EntityRef): void {
        this.editor.setTool('select');
        this.editor.store.select([ref]);
    }
}

// ── outside ─────────────────────────────────────────────────────────────────

const finishOf = (material: string, otherwise: string): Finish => ({material: hasMaterial(material) ? material : otherwise});

export class ZoneTool extends OutlineTool {
    readonly id = 'zone';
    readonly builds = true;
    readonly shows = 'house';
    protected override readonly docks = true;
    protected override get outside(): boolean { return true; }
    protected readonly prefix = 'zone';
    protected override done(id: Id): void {
        this.selectNew({kind: 'zone', id});
    }
    get #kind(): ZoneKind {
        const kind = (this.options as {kind?: ZoneKind} | undefined)?.kind;
        return kind && kind in ZONE_DEFAULTS ? kind : 'lawn';
    }
    protected recipe(points: Pt[]): Recipe {
        const id = this.newId, levelId = this.levelId, kind = this.#kind, z: Omit<Zone, 'id' | 'levelId' | 'kind' | 'polygon'> = structuredClone(ZONE_DEFAULTS[kind]);
        if (kind === 'flowerbed') z.planting = structuredClone([...MIXES[0]!.planting]);
        const {raised, form} = (this.options ?? {}) as {raised?: boolean; form?: 'round' | 'angle'};
        // what it was chosen as ("Terrasse") stays its name: in the inspector, in the lists and in the export
        const name = (this.options as {name?: string} | undefined)?.name;
        return d => {
            d.zones[id] = {...structuredClone(z), id, levelId, kind, polygon: points.map(p => ({...p})), ...(name ? {name} : {})};
            if (form && points.length === 4) putNodes(d.zones[id], formed(points, form));
            if (raised) setRaised(d, id, true);
            if (kind === 'water' && takesShelves(d.zones[id]!.polygon)) setBasin(d.zones[id]!, true);
            seatZone(d, id);
        };
    }
}

export class BarrierTool extends OutlineTool {
    readonly id = 'barrier';
    readonly builds = true;
    readonly shows = 'house';
    protected override readonly open = true;
    protected readonly prefix = 'barrier';
    protected override done(id: Id): void {
        this.selectNew({kind: 'barrier', id});
    }
    #height: number | undefined;
    protected override get outside(): boolean { return inGarden({kind: 'barrier'}, this.#kind); }
    get #kind(): Barrier['kind'] {
        const kind = (this.options as {kind?: Barrier['kind']} | undefined)?.kind;
        return kind && kind in BARRIER_DEFAULTS ? kind : 'fence';
    }
    /** how a garden wall of this entry is built; its stone is the one usual for it as long as nobody chooses another */
    get #look(): WallLook {
        const o = this.options as {style?: string; cap?: Barrier['cap']; thickness?: number} | undefined;
        return {style: o?.style ?? 'dry', ...(o?.cap ? {cap: o.cap} : {}), ...(o?.thickness ? {thickness: o.thickness} : {})};
    }
    get #usual(): number {
        return (this.options as {height?: number} | undefined)?.height ?? BARRIER_DEFAULTS[this.#kind].height;
    }
    #without(id: Id): HomeDoc {
        const {doc} = this.editor.store;
        return doc.barriers[id] ? {...doc, barriers: Object.fromEntries(Object.entries(doc.barriers).filter(([k]) => k !== id))} : doc;
    }
    protected override start(): void {
        this.#height = undefined;
    }
    protected recipe(points: Pt[], closed: boolean): Recipe {
        const id = this.newId, levelId = this.levelId, kind = this.#kind, height = this.#height ?? this.#usual;
        const {doc} = this.editor.store;
        // looked at beside every stretch: what runs along the edge of a terrace has the ground on one side
        const under = runsOf({points, closed}).flatMap(r => [0.05, -0.05].map(k => standingHeight(doc, levelId, add(mul(add(r.a, r.b), 0.5), mul(leftOf(r.u), k)))));
        // beside a ramp or over it, it rises with it
        const rises = onRamp(doc, levelId, {points, closed});
        // fences and hedges stand on the ground, railings on the terrace
        const low = kind === 'fence' || kind === 'hedge' || kind === 'wall';
        // a railing drawn on an upper storey is for a balcony, also when that is not there yet
        const elevation = !under.length || (!low && groundLevel(doc)?.id !== levelId) ? 0 : (low ? Math.min : Math.max)(...under);
        const look = this.#look, at = kind === 'wall' ? beforeEdge(this.#without(id), levelId, points, closed, wallThickness(look) / 2) : points.map(p => ({...p}));
        return d => {
            const {finish, style} = structuredClone(BARRIER_DEFAULTS[kind]);
            d.barriers[id] = {id, levelId, kind, ...(kind === 'hedge' ? {species: NEW_HEDGE} : kind === 'wall' ? structuredClone(look) : {finish, style}), points: at, height, elevation: Math.round(elevation * 1e4) / 1e4, ...(closed ? {closed} : {}), ...(rises ? {follows: true} : {})};
        };
    }
    protected override fields(): HudField[] {
        return this.points.length ? [{id: 'height', label: t('hud.height'), value: this.#height ?? this.#usual, unit: 'm', fixed: this.#height !== undefined}] : [];
    }
    protected override setField(_id: string, v: number): void {
        this.#height = Math.max(0.1, v);
    }
}

/** A room without walls: terrace, balcony, open gallery. */
class RoomShapeTool extends OutlineTool {
    readonly id = 'room';
    readonly builds = true;
    protected readonly prefix = 'room';
    protected recipe(points: Pt[]): Recipe {
        const id = this.newId, levelId = this.levelId;
        const n = Object.values(this.editor.store.doc.rooms).filter(r => !r.auto && r.id !== id).length + 1;
        return d => {
            d.rooms[id] = {
                id, levelId, name: t('tool.room.free', {n}), polygon: points.map(p => ({...p})), auto: false, floor: finishOf('paving-slabs', 'parquet'),
                ceiling: {...DEFAULTS.ceiling}, openCeiling: true,
            };
        };
    }
    protected override done(id: Id): void {
        this.selectNew({kind: 'room', id});
    }
}

/** One tool for the user, two ways to draw: {shape: 'rect' | 'polygon'}. */
export class RoomTools implements Tool {
    readonly id = 'room';
    readonly builds = true;
    readonly shows = 'storey';
    #rect = new RoomTool();
    #free = new RoomShapeTool();
    #now: RoomTool | RoomShapeTool = this.#rect;
    get cursor(): string { return this.#now.cursor; }
    get options(): unknown { return this.#now.options; }
    activate(...[editor, options]: Parameters<NonNullable<Tool['activate']>>): void {
        this.#now = (options as {shape?: string} | undefined)?.shape === 'polygon' ? this.#free : this.#rect;
        this.#now.activate(editor, options);
    }
    deactivate(): void { this.#now.deactivate(); }
    down(e: PlanPointer): void { this.#now.down(e); }
    move(e: PlanPointer): void { this.#now.move(e); }
    up(e: PlanPointer): void { this.#now.up(e); }
    doubleClick(): void { if (this.#now === this.#free) this.#free.doubleClick(); }
    key(e: KeyboardEvent): boolean { return this.#now.key(e); }
    cancel(): boolean { return this.#now.cancel(); }
    overlay(): OverlayShape[] { return this.#now.overlay(); }
    hud(): Hud | null { return this.#now.hud(); }
    hint(): string { return this.#now.hint(); }
}

// ── the roof ────────────────────────────────────────────────────────────────

const PITCH: Record<RoofKind, number> = {gable: 38, hip: 30, halfhip: 42, pyramid: 25, shed: 12, mansard: 70, flat: 2};

export class RoofTool extends OutlineTool {
    readonly id = 'roof';
    readonly builds = true;
    readonly shows = 'house';
    protected readonly prefix = 'roof';
    #pitch: number | undefined;
    #eave: number | undefined;
    /** the outside of the storey under the pointer */
    #house: Pt[] | null = null;
    /** the document without the roof that is being shown */
    #base: HomeDoc | null = null;
    #ref: Id = '';
    /** the storey it goes on */
    #on: Id = '';
    /** pressed on a house: a click means the house, a pull a roof of its own */
    #pressed: PlanPointer | null = null;
    #pulling = false;
    /** everything under the pointer has its roof */
    #covered = false;

    get #kind(): RoofKind {
        const p = (this.options as {preset?: RoofKind} | undefined)?.preset;
        return p && p in PITCH ? p : 'gable';
    }
    protected override start(): void {
        this.#pitch = undefined;
        this.#eave = undefined;
    }
    protected override reset(): void {
        super.reset();
        this.#house = null;
        this.#base = null;
        this.#pressed = null;
        this.#pulling = false;
        this.#covered = false;
    }

    /** The roof that is there already, else the outline of the highest storey without what has a storey or a roof above it. */
    #under(doc: HomeDoc, p: Pt): {outline: Pt[]; levelId: Id} | null {
        const levels = doc.levels.slice(doc.levels.findIndex(l => l.id === this.levelId)).toReversed(), above: Pt[][] = [];
        this.#covered = false;
        for (const l of levels) {
            const roofs = onLevel(doc.roofs, l.id), roof = roofs.find(r => !r.locked && pointInPolygon(p, r.footprint));
            if (roof) return {outline: roof.footprint.map(q => ({x: q.x, y: q.y})), levelId: l.id};
            const exteriors = levelRooms(doc, l.id).exteriors, house = exteriors.find(x => pointInPolygon(p, x));
            above.push(...roofs.map(r => [...r.footprint]));
            if (house) {
                const free = above.length ? outlineRings(region([[house], ...above.map(a => [a])], i => i[0]! && !i.some((x, k) => k > 0 && x))) : [[...house]];
                const outline = free.find(r => pointInPolygon(p, r) && area(r) > 0.3);
                if (outline) return {outline: outline.map(roundPt), levelId: l.id};
                this.#covered = true;
                return null;
            }
            above.push(...exteriors.map(x => [...x]));
        }
        return null;
    }

    get #eaveHere(): number {
        const doc = this.#base ?? this.editor.store.doc, level = levelOf(doc, this.#on);
        // over an attic a knee wall, over a bungalow or a porch the walls' full height
        const attic = levelBelow(doc, this.#on) !== undefined && (level?.elevation ?? 0) > 1;
        return this.#eave ?? (attic ? 0.75 : level?.height ?? DEFAULTS.levelHeight);
    }

    protected recipe(points: Pt[]): Recipe {
        const doc = this.#base ?? this.editor.store.doc, kind = this.#kind, eave = this.#eave, pitch = this.#pitch ?? PITCH[kind];
        // another form for the roof that is there: its covering and heights stay
        const old = onLevel(doc.roofs, this.#on).find(r => same(centroid(r.footprint), centroid(points), 0.1) && Math.abs(area(r.footprint) - area(points)) < 0.5);
        this.#ref = old?.id ?? this.newId;
        // between pitched forms its pitch stays too, unless one was typed
        const own = this.#pitch !== undefined || !['gable', 'hip', 'halfhip'].includes(kind);
        if (old) return d => {
            setRoofKind(d, old.id, kind, own ? {pitch} : {});
            if (eave !== undefined) d.roofs[old.id]!.eave = eave;
        };
        const id = this.newId, levelId = this.#on, eaveHere = this.#eaveHere;
        // against a wall of the house: the gable faces away from it, and the roof runs on into the next slope
        const docked = points.length === 4 ? dockedEdge(plainWalls(doc, levelId), points) : -1;
        const {edges, mansard, flatTop} = roofPreset(kind, points, {pitch, ...dockedOptions(docked)});
        if (docked >= 0 && kind === 'hip') edges[docked] = {...edges[docked]!, type: 'gable'};
        return d => {
            const mine = points.map(p => ({...p})), footprint = docked >= 0 && kind !== 'flat' && kind !== 'shed' ? runInto(d, mine, docked, edges, eaveHere, levelId) : mine;
            d.roofs[id] = {
                id, levelId, footprint, edges, ...(mansard ? {mansard} : {}), ...(flatTop !== undefined ? {flatTop} : {}),
                eave: eaveHere, thickness: 0.28, overhang: 0.5, overhangGable: 0.3, covering: {...DEFAULTS.roof}, gutters: true,
            };
        };
    }

    protected override update(): void {
        const e = this.last;
        if (!e) return;
        // drawn by hand it stands on the storey that is shown
        if (this.#pulling || this.points.length) this.#on = this.levelId;
        super.update();
        if (this.#pulling || this.points.length) return;
        if (!this.live.on || !this.#base) {
            this.#base = this.editor.store.doc;
            this.newId = newId('roof');
        }
        const under = this.#under(this.#base, e.p);
        this.#house = under?.outline ?? null;
        this.#on = under?.levelId ?? this.levelId;
        if (!this.#house) return this.live.cancel();
        if (!this.live.on) this.live.begin(t('tool.roof.step'));
        this.live.preview(this.recipe(this.#house));
    }

    override down(e: PlanPointer): void {
        if (this.points.length || !(this.#house || this.#covered)) super.down(e);
        else if (e.button === 0) this.#pressed = e;
    }
    override move(e: PlanPointer): void {
        const from = this.#pressed;
        if (from && movedPx(from, e) > TUNE.drag) {
            this.live.cancel();
            this.reset();
            this.#pulling = true;
            super.down(from);
        }
        super.move(e);
    }
    override up(e: PlanPointer): void {
        this.#pressed = null;
        if (!this.points.length && this.#covered) return;
        if (this.points.length || !this.#house) super.up(e);
        else if (e.button === 0) this.#accept();
    }
    #accept(): void {
        this.live.commit();
        this.reset();
        this.done();
    }
    protected override done(): void {
        this.selectNew({kind: 'roof', id: this.#ref});
    }

    override hud(): Hud | null {
        const h = super.hud();
        return h && this.#house && !this.points.length ? {...h, done: () => this.#accept()} : h;
    }
    override overlay(): OverlayShape[] {
        return this.#house && !this.points.length ? [{type: 'line', points: this.#house, closed: true, style: 'accent', width: 1.5}] : super.overlay();
    }
    protected override note(): string {
        return this.#covered && !this.points.length ? t('tool.roof.covered') : '';
    }
    protected override fields(): HudField[] {
        if (!this.#house && !this.points.length) return [];
        const shown = this.live.on ? this.editor.store.doc.roofs[this.#ref] : undefined;
        return [
            {id: 'pitch', label: t('hud.pitch'), value: this.#pitch ?? shown?.edges.find(e => e.type === 'slope')?.pitch ?? PITCH[this.#kind], unit: '°', fixed: this.#pitch !== undefined},
            {id: 'eave', label: t('hud.eave'), value: shown?.eave ?? this.#eaveHere, unit: 'm', fixed: this.#eave !== undefined},
        ];
    }
    protected override setField(id: string, v: number): void {
        if (id === 'pitch') this.#pitch = Math.min(80, Math.max(0, v));
        else this.#eave = Math.max(0, v);
    }
}
