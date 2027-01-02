// Ramps: drawn like any area, or pulled out of a garage door; and the heights of their ends, pulled up and down in 3D.
import {groundHeight} from '../geom/terrain.ts';
import {openingPlace} from '../geom/openings.ts';
import {groundLevel, ZONE_DEFAULTS} from '../geom/outside.ts';
import {levelRooms} from '../geom/rooms.ts';
import {isSloped, putHeights, riseOf as steepness, rightOf, slopeEnds, slopeFrame, upOf} from '../geom/slope.ts';
import {add, area, cross, dist, dot, lerp, mul, norm, r4, roundPt, sub} from '../geom/vec.ts';
import {language, t} from '../i18n/index.ts';
import {levelOf, newId} from '../model/doc.ts';
import type {Recipe} from '../model/store.ts';
import type {HomeDoc, Id, Opening, Pt, Zone} from '../model/types.ts';
import {alongRay, movedPx, notes, say} from './base.ts';
import {besideEnd, directionOf, likelySlope, slopeFor, zoneBase} from './commands.ts';
import type {Context, Drag} from './drags.ts';
import {OutlineTool} from './outline.ts';
import {riseOf} from './shape.ts';
import {snapValue, type Mark, type Word} from './snap.ts';
import {TUNE} from './tuning.ts';
import type {Hud, HudField, OverlayShape, PlanPointer} from './types.ts';

/** The heights worth stopping at beside an end: the floors, the sills of doors, areas next to it, the ground. They count from the zone's own base. */
function marksAt(doc: HomeDoc, z: Zone, end: Pt, out: Pt, other: number): Mark[] {
    const base = zoneBase(doc, z), beside = besideEnd(doc, z.levelId, end, out, z.id);
    return [
        {at: r4(beside.elevation - base), word: beside.what === 'door' ? 'sill' : beside.what === 'area' ? 'area' : 'ground', rank: 0},
        {at: 0, word: 'ground', rank: 1}, {at: r4(other), word: 'level', rank: 1},
        ...doc.levels.filter(l => Math.abs(l.elevation - base) < 5).map((l): Mark => ({at: r4(l.elevation - base), word: 'storey', rank: 1})),
    ];
}

/** The lower or the upper end of a ramp, up and down. */
export function dragSlopeEnd(ctx: Context, start: PlanPointer, id: Id, end: 'low' | 'high'): Drag | null {
    const z = ctx.doc.zones[id];
    if (!z || !isSloped(z)) return null;
    const ends = slopeEnds(z), up = upOf(z.slope.rotation), low0 = z.height, high0 = z.slope.high, from = end === 'low' ? low0 : high0;
    const rise = riseOf(start, ends[end]), marks = marksAt(ctx.doc, z, ends[end], mul(up, end === 'low' ? -1 : 1), end === 'low' ? high0 : low0);
    let h = from, held: string | null = null, word: Word | null = null;
    const now = (): [number, number] => (end === 'low' ? [h, high0] : [low0, h]);
    return {
        label: t('drag.slope'),
        move(e) {
            const s = snapValue(from + rise(e), marks, {...ctx.options(e), held});
            ({v: h, word} = s);
            held = s.key;
        },
        recipe(d) {
            const x = d.zones[id]!;
            if (isSloped(x)) putHeights(x, ...now());
        },
        fields: () => [{id: 'height', label: t(end === 'low' ? 'measure.ramp.low' : 'measure.ramp.high'), value: h, unit: 'm'}],
        set(_id, v) {
            h = v;
            word = null;
        },
        note() {
            const {percent} = steepness({...z, height: now()[0], slope: {...z.slope, high: now()[1]}});
            return notes(say(word), `${Math.abs(Math.round(percent * 10) / 10).toLocaleString(language())} %`);
        },
    };
}

/** A door in the outside of the house, as a ramp would begin at it: its two ends on the outer face, and the way out. */
interface Gate { id: Id; levelId: Id; a: Pt; b: Pt; out: Pt; width: number; garage: boolean }
function gatesOf(doc: HomeDoc, levelId: Id): Gate[] {
    const base = groundLevel(doc)?.elevation ?? 0;
    return Object.values(doc.openings).flatMap((o: Opening): Gate[] => {
        const w = doc.walls[o.wallId], level = w && levelOf(doc, w.levelId);
        if (!w || !level || o.hidden || w.sagitta || (o.kind !== 'door' && o.type !== 'passage' && !o.type.startsWith('terrace'))) return [];
        // seen from the garden there are the doors of the storey at the ground, and the garage below it
        if (level.id !== levelId && !(o.type === 'door-garage' && level.elevation <= base + 0.01)) return [];
        const st = levelRooms(doc, level.id).stretches.get(w.id)?.find(s => o.pos >= s.u0 - 1e-6 && o.pos <= s.u1 + 1e-6);
        if (!st || st.left < 0 === st.right < 0) return [];
        const pl = openingPlace(o, w), side = st.left < 0 ? 1 : -1, v = (side * pl.thickness) / 2;
        return [{id: o.id, levelId: level.id, a: pl.at(-pl.width / 2, v), b: pl.at(pl.width / 2, v), out: mul(pl.left, side), width: pl.width, garage: o.type === 'door-garage'}];
    });
}
/** how far before a door the pointer means it (metres), but never nearer than some pixels */
const BEFORE = 0.45;

export class RampTool extends OutlineTool {
    readonly id = 'ramp';
    readonly builds = true;
    readonly shows = 'house';
    protected override readonly docks = true;
    protected override get outside(): boolean { return true; }
    protected readonly prefix = 'zone';
    #typed: {low?: number; high?: number; rise?: number} = {};
    /** the door the pointer is at, the one that is pulled at, and how far */
    #near: Gate | null = null;
    #gate: Gate | null = null;
    #reach = 0;
    #fixed: number | undefined;
    #key: string | null = null;
    #word: Word | null = null;
    #pressed: PlanPointer | null = null;

    protected override reset(): void {
        super.reset();
        this.#typed = {};
        this.#near = this.#gate = this.#pressed = null;
        this.#reach = 0;
        this.#fixed = undefined;
        this.#key = this.#word = null;
    }
    protected override done(id: Id): void {
        const z = this.editor.store.doc.zones[id];
        // begun in the cellar, it lies in the garden all the same
        if (z && z.levelId !== this.levelId) this.editor.store.setLevel(z.levelId);
        this.selectNew({kind: 'zone', id});
    }
    /** A ramp out of the cellar is a piece of the garden: it leads down from the ground, and the lawn makes way for it. */
    get #on(): Id {
        const {doc} = this.editor.store, own = levelOf(doc, this.levelId), ground = groundLevel(doc);
        return own && ground && own.elevation < ground.elevation ? ground.id : this.levelId;
    }

    protected recipe(points: Pt[]): Recipe {
        const id = this.newId, {doc} = this.editor.store, levelId = this.#on, look = structuredClone(ZONE_DEFAULTS.paving), base = {...doc, zones: Object.fromEntries(Object.entries(doc.zones).filter(([k]) => k !== id))};
        const z = this.#gate ? slopeFor(base, levelId, points, directionOf(mul(this.#gate.out, -1))) : best(base, levelId, points), {low, high, rise} = this.#typed;
        const zone: Zone & {slope: NonNullable<Zone['slope']>} = {id, levelId, kind: 'paving', polygon: points.map(p => ({...p})), finish: look.finish, height: z.height, slope: {...z.slope}};
        if (low !== undefined || high !== undefined) putHeights(zone, low ?? zone.height, high ?? zone.slope.high);
        if (rise !== undefined && (low === undefined || high === undefined)) {
            // the end at a door is given, the other one follows
            const by = (rise / 100) * slopeFrame(zone).length, held = high !== undefined || (low === undefined && z.beside.high.what === 'door');
            if (held) zone.height = r4(zone.slope.high - by);
            else zone.slope.high = r4(zone.height + by);
        }
        return d => void (d.zones[id] = structuredClone(zone));
    }

    // ── out of a door ───────────────────────────────────────────────────────

    #gateAt(e: PlanPointer): Gate | null {
        const {doc} = this.editor.store, reach = Math.max(BEFORE, 12 / e.pxPerM);
        let near: Gate | null = null, far = Infinity;
        for (const g of gatesOf(doc, this.levelId)) {
            const u = norm(sub(g.b, g.a)), v = sub(e.p, g.a), s = dot(v, u), d = dot(v, g.out), wall = doc.walls[doc.openings[g.id]!.wallId]!.thickness;
            const hit = e.view === '3d' && e.hit?.kind === 'opening' && e.hit.id === g.id;
            if (!hit && (s < 0 || s > g.width || d < -wall - 0.05 || d > reach)) continue;
            // two above each other: the car comes first
            const rank = (hit ? -10 : 0) + (g.garage ? 0 : 1) + Math.abs(d) / 10;
            if (rank < far) { far = rank; near = g; }
        }
        return near;
    }
    /** How far out the pointer is: held at the edges of the areas that lie ahead, the street first of all. */
    #pull(e: PlanPointer): void {
        const g = this.#gate!, {doc} = this.editor.store, mid = lerp(g.a, g.b, 0.5), marks: Mark[] = [];
        for (const z of Object.values(doc.zones)) {
            if (z.id === this.newId || z.hidden || z.levelId !== this.#on) continue;
            z.polygon.forEach((p, i) => {
                const q = z.polygon[(i + 1) % z.polygon.length]!, along = sub(q, p), k = cross(g.out, along);
                if (Math.abs(k) < 1e-6) return;
                const w = sub(p, mid), at = cross(w, along) / k, on = cross(w, g.out) / k;
                if (at > 0.3 && on > -1e-6 && on < 1 + 1e-6) marks.push({at: r4(at), word: 'edge', rank: 0});
            });
        }
        const s = snapValue(Math.max(0, alongRay(e, mid, zoneFloor(doc, this.#on, mid), g.out) ?? dot(sub(e.p, mid), g.out)), marks, {pxPerM: e.pxPerM, grid: this.grid, off: this.free(e), held: this.#key});
        this.#reach = this.#fixed ?? s.v;
        this.#key = s.key;
        this.#word = s.word;
        this.points = this.#before(g, this.#reach);
        this.live.preview(this.recipe(this.points));
    }
    #before(g: Gate, reach: number): Pt[] {
        const l = Math.max(TUNE.minLength, reach), out = mul(g.out, l), ring = [g.a, g.b, add(g.b, out), add(g.a, out)].map(roundPt);
        return cross(sub(ring[1]!, ring[0]!), sub(ring[2]!, ring[1]!)) > 0 ? ring : ring.toReversed();
    }
    #accept(): void {
        const g = this.#gate!;
        if (this.#reach >= 0.3) this.finish(this.#before(g, this.#reach), true);
    }

    protected override update(): void {
        const e = this.last;
        if (this.#gate && e) return this.#pull(e);
        super.update();
        this.#near = e && !this.points.length ? this.#gateAt(e) : null;
    }
    override move(e: PlanPointer): void {
        if (this.#gate && !this.live.on) this.reset();
        super.move(e);
    }
    override down(e: PlanPointer): void {
        if (e.button !== 0) return;
        this.last = e;
        if (this.#gate) { this.#pressed = e; return this.update(); }
        if (!this.points.length) this.update();
        if (!this.#near || this.points.length) return super.down(e);
        this.#gate = this.#near;
        this.#near = null;
        this.#pressed = e;
        this.newId = newId(this.prefix);
        this.live.begin(t('tool.ramp.step'));
        this.update();
    }
    override up(e: PlanPointer): void {
        if (!this.#gate) return super.up(e);
        const from = this.#pressed;
        this.last = e;
        this.#pressed = null;
        this.update();
        // pulled out in one go, or a click at the door and one where it ends
        if (from && (movedPx(from, e) > TUNE.drag || this.#reach > 1)) this.#accept();
    }
    override cancel(): boolean {
        if (!this.#gate) return super.cancel();
        this.live.cancel();
        this.reset();
        return true;
    }
    override key(e: KeyboardEvent): boolean {
        if (!this.#gate) return super.key(e);
        if (e.key === 'Enter') this.#accept();
        else if (e.key === 'Backspace') this.cancel();
        else return false;
        return true;
    }

    // ── what is shown ───────────────────────────────────────────────────────

    get #zone(): (Zone & {slope: NonNullable<Zone['slope']>}) | null {
        const z = this.live.on ? this.editor.store.doc.zones[this.newId] : undefined;
        return z && isSloped(z) ? z : null;
    }
    protected override fields(): HudField[] {
        const z = this.#zone, {low, high, rise} = this.#typed;
        return z ? [
            {id: 'low', label: t('measure.ramp.low'), value: z.height, unit: 'm', fixed: low !== undefined},
            {id: 'high', label: t('measure.ramp.high'), value: z.slope.high, unit: 'm', fixed: high !== undefined},
            {id: 'rise', label: t('measure.ramp.rise'), value: Math.round(steepness(z).percent * 100) / 100, unit: '%', fixed: rise !== undefined},
        ] : [];
    }
    protected override setField(id: string, v: number): void {
        if (id === 'low' || id === 'high') this.#typed[id] = v;
        else if (id === 'rise') this.#typed.rise = Math.min(1000, Math.max(0, v));
        // of three that depend on each other the last two typed count
        if (id === 'rise' && this.#typed.low !== undefined && this.#typed.high !== undefined) delete this.#typed.high;
        else if (id !== 'rise' && this.#typed.low !== undefined && this.#typed.high !== undefined) delete this.#typed.rise;
    }
    protected override note(): string {
        return this.#near ? t('tool.ramp.gate') : '';
    }
    override hud(): Hud | null {
        if (!this.#gate) return super.hud();
        return {
            fields: [{id: 'length', label: t('hud.length'), value: this.#reach, unit: 'm', fixed: this.#fixed !== undefined}, ...this.fields()], note: notes(say(this.#word)),
            set: (id, v) => {
                if (id === 'length') this.#fixed = Math.max(0.3, Math.abs(v));
                else this.setField(id, v);
                this.update();
            },
            done: () => this.#accept(),
        };
    }
    override overlay(): OverlayShape[] {
        const g = this.#gate, z = this.#zone, rise = z ? this.#arrow(z) : [];
        if (g) return [{type: 'line', points: this.points, closed: true, style: 'accent', width: 1.5}, ...rise,
            {type: 'dimension', a: this.points[0]!, b: this.points.find(p => Math.abs(dot(sub(p, this.points[0]!), g.out)) > 1e-3 && Math.abs(cross(sub(p, this.points[0]!), g.out)) < 1e-3) ?? this.points[0]!, offset: 0.35, style: 'measure'}];
        const near = this.#near;
        if (near) return [{type: 'line', points: [near.a, near.b], style: 'accent', width: 5}, {type: 'line', points: this.#before(near, 1.2), closed: true, dash: true, style: 'accent', width: 1.5}];
        return [...super.overlay(), ...rise];
    }
    #arrow(z: Zone & {slope: NonNullable<Zone['slope']>}): OverlayShape[] {
        const {low, high} = slopeEnds(z), l = dist(low, high);
        if (l < 0.5) return [];
        const u = upOf(z.slope.rotation), r = rightOf(z.slope.rotation), tip = lerp(low, high, 0.75), k = Math.min(0.25, l * 0.08);
        return [{type: 'line', points: [lerp(low, high, 0.25), tip], style: 'accent', width: 1.5},
            {type: 'line', points: [add(tip, add(mul(u, -k), mul(r, k * 0.7))), tip, add(tip, add(mul(u, -k), mul(r, -k * 0.7)))], style: 'accent', width: 1.5}];
    }
    override hint(): string {
        return this.#gate ? t('tool.ramp.hint.pull') : super.hint();
    }
}

const zoneFloor = (doc: HomeDoc, levelId: Id, p: Pt): number => (groundLevel(doc)?.id === levelId ? groundHeight(doc, p) : levelOf(doc, levelId)?.elevation ?? 0);

/** Which way an outline rises: to the door at one of its ends, else where there is a difference of height, else along its longest side. */
function best(doc: HomeDoc, levelId: Id, points: readonly Pt[]): ReturnType<typeof slopeFor> {
    const first = likelySlope(doc, levelId, points), all = area(points) > 0 ? [first, (first + 90) % 360].map(r => slopeFor(doc, levelId, points, r)) : [slopeFor(doc, levelId, points, first)];
    const rank = (z: ReturnType<typeof slopeFor>): number => (z.beside.low.what === 'door' || z.beside.high.what === 'door' ? 2 : 0) + (Math.abs(z.beside.high.elevation - z.beside.low.elevation) > 0.02 ? 1 : 0);
    return all.reduce((a, b) => (rank(b) > rank(a) ? b : a));
}
