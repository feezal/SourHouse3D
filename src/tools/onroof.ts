// Dormers and roof windows: they ride on the slope under the pointer as doors do on walls.
import {roofCuts, storeyAt, windowStorey} from '../geom/roof-storeys.ts';
import {dormerLimit, dormerPitch, planeAt, roofFaces, slopeSpan, squareShift} from '../geom/roof.ts';
import {add, cross, dot, leftOf, mul, nearestOnSegment, norm, pointInPolygon, signedArea, sub} from '../geom/vec.ts';
import {t} from '../i18n/index.ts';
import {levelOf, newId} from '../model/doc.ts';
import type {Dormer, DormerKind, HomeDoc, Id, Pt, Roof, RoofWindow} from '../model/types.ts';
import {newCut} from '../model/commands/index.ts';
import {BaseTool, atHeight, notes, say} from './base.ts';
import {otherStoreysOpenings} from './opening.ts';
import {snapValue, type Mark, type Word} from './snap.ts';
import type {Hud, HudField, OverlayShape, PlanPointer} from './types.ts';

/** `along`: from the edge's start, `up`: horizontally in from the edge, `from`: where the slope begins along it, `length`: how long it is from there */
export interface Slope { roof: Roof; edge: number; a: Pt; d: Pt; inward: Pt; from: number; length: number; pitch: number; along: number; up: number }

/** The boards at the eaves stick out over the house: who points there means the slope they belong to, at its foot. */
function overEaves(doc: HomeDoc, p: Pt): Pt {
    let best = p, far = Infinity;
    for (const roof of Object.values(doc.roofs)) {
        if (roof.hidden) continue;
        if (pointInPolygon(p, roof.footprint)) return p;
        roof.footprint.forEach((a, i) => {
            const b = roof.footprint[(i + 1) % roof.footprint.length]!, q = nearestOnSegment(p, a, b);
            if (roof.edges[i]?.type !== 'slope' || q.d > roof.overhang + 0.05 || q.d >= far || q.d < 1e-6) return;
            far = q.d;
            best = add(q.p, mul(norm(sub(q.p, p)), 0.005));
        });
    }
    return best;
}

/** The slope under a plan point, of roofs that run into each other the one that is seen there: which edge it rises from, how far along that edge and how far in from it. */
export function slopeAt(doc: HomeDoc, p: Pt): Slope | null {
    let best: Slope | null = null, high = -Infinity;
    for (const roof of Object.values(doc.roofs)) {
        if (roof.hidden) continue;
        const face = roofFaces(roof, levelOf(doc, roof.levelId)?.elevation ?? 0).find(f => pointInPolygon(p, f.polygon)), z = face ? planeAt(face.plane, p) : -Infinity;
        if (!face || z <= high) continue;
        [best, high] = [null, z];
        // a flat top is none
        const a = roof.footprint[face.edge], b = face.edge >= 0 && roof.footprint[(face.edge + 1) % roof.footprint.length];
        if (!a || !b) continue;
        const d = norm(sub(b, a)), v = sub(p, a), inward = mul(leftOf(d), signedArea(roof.footprint) > 0 ? -1 : 1), span = slopeSpan(roof, face.edge);
        best = {roof, edge: face.edge, a, d, inward, from: span.from, length: span.to - span.from, pitch: roof.edges[face.edge]?.pitch ?? 38, along: dot(v, d), up: dot(v, inward)};
    }
    return best;
}

/** The middle of the slope, in line with others on it, the same way from the other end, over windows below. */
export function slopeMarks(doc: HomeDoc, s: Pick<Slope, 'roof' | 'edge' | 'a' | 'd' | 'from' | 'length'>, windows: readonly Pt[], skip?: Id): Mark[] {
    const row = [...Object.values(doc.dormers), ...Object.values(doc.roofWindows)]
        .filter(x => x.roofId === s.roof.id && x.edge === s.edge && x.id !== skip).map(x => x.along).toSorted((a, b) => a - b);
    const marks: Mark[] = [{at: s.from + s.length / 2, word: 'middle', rank: 1}];
    for (const x of row) marks.push({at: x, word: 'level', rank: 1}, {at: 2 * s.from + s.length - x, word: 'gap', rank: 1});
    for (let i = 0; i + 1 < row.length; i++) {
        const gap = row[i + 1]! - row[i]!;
        marks.push({at: row[i + 1]! + gap, word: 'gap', rank: 1}, {at: row[i]! - gap, word: 'gap', rank: 1}, {at: row[i]! + gap / 2, word: 'centred', rank: 1});
    }
    for (const p of windows) if (Math.abs(cross(s.d, sub(p, s.a))) < 1) marks.push({at: dot(sub(p, s.a), s.d), word: 'window', rank: 1, from: p});
    return marks;
}

abstract class OnRoofTool extends BaseTool {
    protected newId: Id = '';
    protected at: (Slope & {width: number}) | null = null;
    #width: number | undefined;
    #typed: number | undefined;
    #held: string | null = null;
    #word: Word | null = null;
    #base: HomeDoc | null = null;
    #windows: Pt[] = [];
    /** a slope, but too short for it */
    #narrow = false;

    readonly onRoofs = true;
    protected abstract readonly standard: number;
    protected abstract put(d: HomeDoc, s: Slope & {width: number}): void;
    /** how far it reaches up the slope, on the plan */
    protected abstract depth(s: Slope): number;
    /** more to type than its place along the eaves and its width; true: it was that */
    protected fields(): HudField[] { return []; }
    protected type(_id: string, _v: number): boolean { return false; }
    /** why nothing is there although there is a slope */
    protected lacks(): string { return ''; }
    protected abstract ref(id: Id): {kind: 'dormer' | 'roofWindow'; id: Id};

    protected override start(): void {
        this.#width = undefined;
    }
    protected override reset(): void {
        this.at = null;
        this.#typed = undefined;
        this.#held = null;
        this.#base = null;
    }

    move(e: PlanPointer): void {
        this.last = e;
        this.#update();
    }
    #update(): void {
        const e = this.last;
        if (!e) return;
        if (!this.live.on || !this.#base) {
            this.#base = this.editor.store.doc;
            this.#windows = otherStoreysOpenings({editor: this.editor}, this.levelId);
            this.newId = newId(this.ref('').kind);
        }
        // in 3D the pointer is where it touches the slope, or in that height when the new thing itself is in between
        const p = e.view === '3d' && e.world ? (e.hit?.kind === 'roof' ? {x: e.world[0], y: e.world[2]} : atHeight(e, e.world[1])) : e.p;
        const s = slopeAt(this.#base, overEaves(this.#base, p)), width = this.#width ?? this.standard;
        if (!s || s.length < width) {
            this.live.cancel();
            this.at = null;
            this.#narrow = s !== null;
            return;
        }
        const o = {pxPerM: e.pxPerM, grid: this.grid, off: this.free(e)};
        const x = snapValue(s.along, slopeMarks(this.#base, s, this.#windows), {...o, held: this.#held, origin: s.from + width / 2});
        this.#held = x.key;
        this.#word = x.word;
        const along = this.#typed !== undefined ? s.from + this.#typed + width / 2 : x.v;
        const at = {...s, width, along: Math.min(s.from + s.length - width / 2, Math.max(s.from + width / 2, along)), up: Math.max(0, snapValue(s.up, [], {...o, held: null}).v)};
        this.at = at;
        if (!this.live.on) this.live.begin(t(`tool.${this.id}.step`));
        this.live.preview(d => this.put(d, at));
    }

    up(e: PlanPointer): void {
        if (e.button !== 0) return;
        this.last = e;
        this.#update();
        this.#place(e.shift);
    }
    #place(more: boolean): void {
        if (!this.live.on) return;
        const ref = this.ref(this.newId);
        if (!this.editor.store.doc[ref.kind === 'dormer' ? 'dormers' : 'roofWindows'][ref.id]) return;
        this.live.commit();
        this.reset();
        if (more) return;
        this.editor.setTool('select');
        this.editor.store.select([ref]);
    }

    override hud(): Hud | null {
        const s = this.at;
        if (!s) return this.last ? {fields: [], set: () => {}, note: t(this.#narrow ? 'tool.onroof.narrow' : 'tool.onroof.none')} : null;
        const fields: HudField[] = [
            {id: 'along', label: t('hud.along'), value: s.along - s.from - s.width / 2, unit: 'm', fixed: this.#typed !== undefined},
            {id: 'width', label: t('hud.width'), value: s.width, unit: 'm', fixed: this.#width !== undefined},
            ...this.fields(),
        ];
        return {
            fields, note: notes(say(this.#word), this.lacks()),
            set: (id, v) => {
                if (id === 'width') this.#width = Math.max(0.3, v);
                else if (!this.type(id, v)) this.#typed = v;
                this.#update();
            },
            done: () => this.#place(false),
        };
    }
    override overlay(): OverlayShape[] {
        const s = this.at;
        if (!s) return [];
        const on = (x: number) => add(s.a, mul(s.d, x)), h = s.width / 2, {doc} = this.editor.store;
        const eave = s.roof.eave + (levelOf(doc, s.roof.levelId)?.elevation ?? 0) - (levelOf(doc, this.levelId)?.elevation ?? 0);
        // the thing itself lies above the storey that is drawn: its place on the plan
        const c = [s.along - h, s.along + h].map(on), into = (p: Pt) => add(p, mul(s.inward, s.up + this.depth(s)));
        const box: OverlayShape = {type: 'line', points: [add(c[0]!, mul(s.inward, s.up)), add(c[1]!, mul(s.inward, s.up)), into(c[1]!), into(c[0]!)], closed: true, style: 'accent', width: 1.5, view: '2d'};
        return [box, ...([[s.from, s.along - h], [s.along + h, s.from + s.length]] as const).flatMap(([a, b]) => b - a > 0.02
            ? [{type: 'dimension' as const, a: on(a), b: on(b), offset: 0.3, style: 'measure' as const, elevation: eave}] : [])];
    }
}

const round = (v: number, step = 1e-4): number => Math.round(Math.round(v / step) * step * 1e4) / 1e4;

export class DormerTool extends OnRoofTool {
    readonly id = 'dormer';
    readonly builds = true;
    readonly shows = 'house';
    get #cut(): boolean { return (this.options as {kind?: DormerKind} | undefined)?.kind === 'cut'; }
    protected get standard(): number { return this.#cut ? 3 : 1.8; }
    protected override lacks(): string { return this.#cut && this.live.on && !this.editor.store.doc.dormers[this.newId] ? t('tool.dormer.cut.none') : ''; }
    override hint(): string { return t(this.#cut ? 'tool.dormer.cut.hint' : 'tool.dormer.hint'); }
    protected ref(id: Id) { return {kind: 'dormer' as const, id}; }
    protected depth(s: Slope): number { return this.#cut ? 1.8 : Math.min(4, 1.3 / Math.max(0.2, Math.tan(s.pitch * Math.PI / 180))); }
    protected put(d: HomeDoc, s: Slope & {width: number}): void {
        const wish = (this.options as {kind?: DormerKind} | undefined)?.kind, kind = wish ?? 'gable';
        if (this.#cut) {
            const cut = newCut(this.editor.store.doc, s.roof, s.edge, s.along, {id: this.newId, width: s.width, setback: round(Math.max(0.8, s.up))});
            if (cut) d.dormers[cut.id] = cut;
            return;
        }
        // the front is as high as a window needs, always clear of the slope it stands on
        const foot = s.roof.eave + s.up * Math.tan(s.pitch * Math.PI / 180), eave = round(Math.max(2.1, foot + 1.1), 0.01);
        const dormer: Dormer = {
            id: this.newId, roofId: s.roof.id, edge: s.edge, along: round(s.along), setback: round(s.up), width: s.width, eave, kind, pitch: dormerPitch(kind, s.pitch),
            window: {width: round(Math.max(0.5, s.width - 0.6)), height: round(Math.max(0.5, Math.min(1.2, eave - foot - 0.3))), sashes: s.width > 1.4 ? 2 : 1},
        };
        // where its roof would pass the ridge it stays below
        const top = round(dormerLimit(dormer, s.roof));
        if (top < dormer.setback) {
            dormer.eave = round(eave - (dormer.setback - top) * Math.tan(s.pitch * Math.PI / 180));
            dormer.setback = top;
        }
        d.dormers[dormer.id] = dormer;
    }
}

/** What is sold: width by height along the slope. */
export const WINDOW_SIZES = [[0.55, 0.78], [0.78, 0.98], [0.78, 1.18], [0.78, 1.4], [0.94, 1.18], [1.14, 1.18]] as const;
export const ROOF_HATCH_SIZES = [[0.45, 0.55], [0.45, 0.73], [0.5, 0.75], [0.6, 0.6], [0.6, 0.9]] as const;

export class RoofWindowTool extends OnRoofTool {
    readonly id = 'roofwindow';
    readonly builds = true;
    readonly shows = 'house';
    /** typed, above the floor its roof belongs to, as it is stored */
    #sill: number | undefined;
    get #hatch(): boolean { return (this.options as {type?: string} | undefined)?.type === 'hatch'; }
    get #height(): number { return this.#hatch ? 0.73 : 1.4; }
    protected get standard(): number { return this.#hatch ? 0.45 : 0.78; }
    protected ref(id: Id) { return {kind: 'roofWindow' as const, id}; }
    protected depth(s: Slope): number { return this.#height * Math.cos(s.pitch * Math.PI / 180); }
    protected override reset(): void {
        super.reset();
        this.#sill = undefined;
    }
    #now(): RoofWindow | undefined { return this.live.on ? this.editor.store.doc.roofWindows[this.newId] : undefined; }
    /** How much higher than the roof's own floor the one is that the sill is told above. */
    #floor(): number {
        const x = this.#now();
        return (x && windowStorey(this.editor.store.doc, x)?.up) ?? 0;
    }
    protected override fields(): HudField[] {
        const x = this.#now();
        return x ? [{id: 'sill', label: t('measure.sill'), value: x.sill - this.#floor(), unit: 'm', fixed: this.#sill !== undefined}] : [];
    }
    protected override type(id: string, v: number): boolean {
        if (id === 'sill') this.#sill = round(Math.max(0, v) + this.#floor());
        return id === 'sill';
    }
    protected put(d: HomeDoc, s: Slope & {width: number}): void {
        const m = Math.tan(s.pitch * Math.PI / 180), {roof} = s, {doc} = this.editor.store, own = levelOf(doc, roof.levelId)?.elevation ?? 0;
        const wish = roof.eave + (s.up + squareShift(roof.thickness, m)) * m, cuts = roofCuts(doc).get(roof.id) ?? [];
        // whoever works on the plan of the attic means a window of the attic, also where the slope is lower
        const plan = this.last?.view !== '3d' && cuts.some(c => c.levelId === this.levelId) ? this.levelId : null;
        const floor = (levelOf(doc, plan ?? storeyAt(roof.levelId, cuts, own + wish + this.#height * Math.sin(s.pitch * Math.PI / 180) / 2))?.elevation ?? own) - own;
        const sill = this.#sill ?? round(floor + round(plan ? Math.max(0, wish - floor) : wish - floor, 0.05));
        d.roofWindows[this.newId] = {
            id: this.newId, roofId: roof.id, edge: s.edge, along: round(s.along), sill: Math.max(0, sill), width: s.width, height: this.#height, reveal: 'square', ...(this.#hatch ? {type: 'hatch' as const} : {}),
        };
    }
}
