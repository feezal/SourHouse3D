// The heights of the ground: single ones, lines of one height, edges with a height at every corner, and a plot that slopes as a whole.
// One clicks, and types the height; the ground between all of them follows at once.
import {groundHeight, groundLevel} from '../geom/terrain.ts';
import {add, dist, dot, leftOf, mul, norm, r4, sub} from '../geom/vec.ts';
import {language, t} from '../i18n/index.ts';
import {levelOf, newId} from '../model/doc.ts';
import type {HomeDoc, Id, Pt} from '../model/types.ts';
import {aim, BaseTool, movedPx, notes, say} from './base.ts';
import {addLandline, addSpot, setLandHeight, slopedPlot, zeroOf} from './commands.ts';
import type {Context, Drag} from './drags.ts';
import {riseOf} from './shape.ts';
import {buildScene, snapPoint, snapValue, type Mark, type Snap, type SnapScene, type Word} from './snap.ts';
import {TUNE} from './tuning.ts';
import type {Hud, HudField, OverlayShape, PlanPointer} from './types.ts';

export type TerrainMode = 'spot' | 'contour' | 'pad' | 'edge' | 'tilt';

/** ±0,00 first, as drawings have it; Tab leads to the height above the ground at the house. */
const fieldsOf = (doc: HomeDoc, z: number, fixed = false): HudField[] => [
    {id: 'zero', label: t('tool.terrain.zero'), value: z - zeroOf(doc), unit: 'm', fixed},
    {id: 'house', label: t('tool.terrain.house'), value: z - doc.site.groundElevation, unit: 'm', fixed},
];
const fromField = (doc: HomeDoc, id: string, v: number): number => r4(v + (id === 'house' ? doc.site.groundElevation : zeroOf(doc)));
const percent = (share: number): string => `${(Math.round(Math.abs(share) * 1000) / 10).toLocaleString(language())} %`;

/** A height of the ground pulled up and down. `index`: a corner of a line; without it the whole line. */
export function dragGround(ctx: Context, start: PlanPointer, ref: {kind: 'spot' | 'landline'; id: Id}, index?: number): Drag | null {
    const {doc} = ctx, l = ref.kind === 'landline' ? doc.landlines[ref.id] : undefined, s = ref.kind === 'spot' ? doc.spots[ref.id] : undefined;
    const p = s ? {...s.at, z: s.z} : l?.points[index ?? 0];
    if (!p) return null;
    const rise = riseOf(start, p), others = [...Object.values(doc.spots).filter(x => x.id !== ref.id).map(x => x.z), ...Object.values(doc.landlines).flatMap(x => x.points.filter(q => q !== p).map(q => q.z))];
    const marks: Mark[] = [{at: doc.site.groundElevation, word: 'ground', rank: 0}, {at: zeroOf(doc), word: 'storey', rank: 1}, ...[...new Set(others)].slice(0, 40).map((at): Mark => ({at, word: 'sameHeight', rank: 1}))];
    let z = p.z, held: string | null = null, word: Word | null = null;
    return {
        label: t('tool.terrain.drag'),
        move(e) {
            const at = snapValue(p.z + rise(e), marks, {...ctx.options(e), held});
            z = at.v; word = at.word; held = at.key;
        },
        recipe(d) {
            if (s) d.spots[ref.id]!.z = r4(z);
            else setLandHeight(d, ref.id, z, index);
        },
        fields: () => fieldsOf(doc, z),
        set(id, v) { z = fromField(doc, id, v); word = null; },
        note: () => say(word),
    };
}

export class TerrainTool extends BaseTool {
    readonly id = 'terrain';
    readonly builds = true;
    readonly shows = 'house';
    #scene: SnapScene | null = null;
    #snap: (Snap & {z?: number}) | null = null;
    /** what was typed before the click */
    #typed: number | undefined;
    /** set down last: what is typed now is its height */
    #last: {id: Id; index?: number} | null = null;
    #points: (Pt & {z: number})[] = [];
    #down: PlanPointer | null = null;
    #from: Pt | null = null;
    #fall: {by: number; as: 'fall' | 'share'} = {by: 0.05, as: 'share'};
    #rise: ((e: PlanPointer) => number) | null = null;
    #put: ((d: HomeDoc, z: number) => void) | null = null;

    get #mode(): TerrainMode {
        return (this.options as {mode?: TerrainMode} | undefined)?.mode ?? 'spot';
    }
    /** one height for all of it */
    get #even(): boolean {
        return this.#mode === 'contour' || this.#mode === 'pad';
    }
    get #doc(): HomeDoc {
        return this.editor.store.doc;
    }
    protected override start(): void {
        // there is one ground: it is seen and worked on at the storey that stands on it
        const level = groundLevel(this.#doc);
        if (level && level.id !== this.levelId) this.editor.store.setLevel(level.id);
        if (!this.editor.settings.showTerrain) this.editor.set({showTerrain: true});
    }
    protected override reset(): void {
        this.#scene = this.#snap = null;
        this.#typed = undefined;
        this.#last = this.#down = this.#from = null;
        this.#points = [];
        this.#rise = null;
    }

    move(e: PlanPointer): void {
        this.last = e;
        if (this.#rise && this.#last && this.live.on) {
            const was = this.#down!, by = this.#rise(e);
            if (movedPx(was, e) >= TUNE.drag) {
                const z = r4(Math.round((this.#start + by) * 100) / 100);
                this.live.preview(d => this.#put!(d, z));
            }
            return;
        }
        this.#scene ??= buildScene(this.#doc, this.levelId, {walls: 'faces', boxes: false});
        const from = this.#points.at(-1) ?? this.#from;
        const s = snapPoint(this.#scene, aim(e), {pxPerM: e.pxPerM, grid: this.grid, off: this.free(e), held: this.#snap?.held, ...(from ? {from} : {})});
        const near = this.free(e) ? null : this.#typedAt(s.p, 10 / e.pxPerM);
        this.#snap = near ? {...s, p: {x: near.x, y: near.y}, z: near.z, word: 'corner' as Word} : s;
    }
    /** a height that is there already: a line that ends at it has the same */
    #typedAt(p: Pt, reach: number): (Pt & {z: number}) | null {
        const all = [...Object.values(this.#doc.spots).map(s => ({...s.at, z: s.z})), ...Object.values(this.#doc.landlines).flatMap(l => l.points)];
        return all.reduce<(Pt & {z: number}) | null>((b, q) => (dist(p, q) < (b ? dist(p, b) : reach) ? q : b), null);
    }
    #start = 0;
    down(e: PlanPointer): void {
        if (e.button !== 0) return;
        if (!this.#rise) this.move(e);
        const s = this.#snap!;
        this.#down = e;
        if (this.#mode === 'tilt') {
            if (!this.#from) this.#from = s.p;
            else this.#tilt(s.p);
            return;
        }
        const z = this.#typed ?? s.z ?? r4(Math.round(groundHeight(this.#doc, s.p) * 1e3) / 1e3);
        if (this.#mode === 'spot') {
            const there = Object.values(this.#doc.spots).find(x => dist(x.at, s.p) < 1e-3), at = there?.at ?? s.p, from = there?.from ?? 'estimated', id = there?.id ?? newId('spot');
            this.#start = this.#typed ?? there?.z ?? z;
            this.#put = (d, to) => { addSpot(d, at, to, from, id); };
            this.live.begin(t('tool.terrain.step'));
            this.live.preview(d => this.#put!(d, this.#start));
            this.#last = {id};
            // in 3D one pulls it up or down at once; on the plan there is no up
            this.#rise = e.view === '3d' ? riseOf(e, s.p) : () => 0;
            return;
        }
        const first = this.#points[0], closes = first && this.#points.length > 2 && dist(first, s.p) < 10 / e.pxPerM;
        if (closes) return this.#finish(true);
        if (this.#points.length && dist(this.#points.at(-1)!, s.p) < 0.01) return this.#finish(false);
        this.#points.push({...s.p, z: this.#even ? this.#points[0]?.z ?? z : z});
        if (this.#mode === 'edge') this.#typed = undefined;
    }
    up(e: PlanPointer): void {
        const start = this.#down;
        this.#down = null;
        if (this.#rise) {
            this.#rise = null;
            this.live.commit();
            this.#typed = undefined;
            this.#scene = null;
            return;
        }
        if (start && this.#mode === 'tilt' && this.#from && movedPx(start, e) >= TUNE.drag) {
            this.move(e);
            if (dist(this.#from, this.#snap!.p) > 0.5) this.#tilt(this.#snap!.p);
        }
    }
    doubleClick(): void {
        if (this.#points.length > 1) this.#finish(false);
    }
    #finish(closed: boolean): void {
        const points = this.#points;
        this.#points = [];
        const pad = this.#mode === 'pad';
        if (points.length < (pad ? 3 : 2)) { this.#points = points; return; }
        let id: Id = '';
        this.editor.store.update(t(`tool.terrain.step.${this.#mode}`), d => { id = addLandline(d, points, closed || pad); if (pad) d.landlines[id]!.level = true; });
        this.#scene = null;
        this.#typed = undefined;
        this.#last = {id, ...(this.#mode === 'edge' ? {index: points.length - 1} : {})};
    }
    #tilt(to: Pt): void {
        const from = this.#from!;
        if (dist(from, to) < 0.5) return;
        const four = slopedPlot(this.#doc, from, to, this.#by(from, to));
        this.editor.store.update(t('tool.terrain.step.tilt'), d => { for (const x of four) addSpot(d, x.at, x.z); });
        this.reset();
    }
    #by(a: Pt, b: Pt): number {
        return this.#fall.as === 'fall' ? this.#fall.by : this.#fall.by * dist(a, b);
    }

    key(e: KeyboardEvent): boolean {
        if (e.key === 'Enter' && this.#points.length > 1) { this.#finish(false); return true; }
        if (e.key === 'Backspace' && this.#points.length) { this.#points.pop(); return true; }
        return false;
    }
    override cancel(): boolean {
        if (this.live.on) { this.live.cancel(); this.#rise = null; this.#last = null; return true; }
        if (!this.#points.length && !this.#from && !this.#last && this.#typed === undefined) return false;
        this.reset();
        return true;
    }

    override hud(): Hud | null {
        const doc = this.#doc, s = this.#snap;
        if (this.#mode === 'tilt') {
            const from = this.#from, l = from && s ? dist(from, s.p) : 0, by = from && s ? this.#by(from, s.p) : 0;
            return {
                fields: [{id: 'fall', label: t('tool.terrain.fall'), value: this.#fall.as === 'fall' ? this.#fall.by : by, unit: 'm', fixed: this.#fall.as === 'fall'}, {id: 'share', label: t('tool.terrain.share'), value: this.#fall.as === 'share' ? this.#fall.by * 100 : l ? (by / l) * 100 : 0, unit: '%', fixed: this.#fall.as === 'share'}],
                set: (id, v) => { this.#fall = id === 'fall' ? {by: v, as: 'fall'} : {by: v / 100, as: 'share'}; },
                ...(from ? {note: t('tool.terrain.over', {n: l.toLocaleString(language(), {maximumFractionDigits: 2})})} : {}),
            };
        }
        if (this.#points.length) {
            const last = this.#points.at(-1)!;
            return {fields: fieldsOf(doc, last.z, this.#typed !== undefined), note: this.#mode === 'edge' ? t('tool.terrain.corner', {n: this.#points.length}) : say(s?.word), set: (id, v) => {
                const z = fromField(doc, id, v);
                if (this.#even) { this.#typed = z; for (const p of this.#points) p.z = z; } else last.z = z;
            }};
        }
        const spot = this.#last && doc.spots[this.#last.id], line = this.#last && doc.landlines[this.#last.id];
        if (spot || line) {
            const z = spot ? spot.z : line!.points[this.#last!.index ?? 0]!.z;
            return {fields: fieldsOf(doc, z), note: t('tool.terrain.last'), set: (id, v) => {
                const to = fromField(doc, id, v), {id: of, index} = this.#last!;
                this.editor.store.update(t('tool.terrain.drag'), d => { if (d.spots[of]) d.spots[of].z = to; else setLandHeight(d, of, to, index); });
                // the next one is a new one
                this.#last = null;
            }};
        }
        if (!s) return null;
        return {fields: fieldsOf(doc, this.#typed ?? s.z ?? groundHeight(doc, s.p), this.#typed !== undefined), note: notes(say(s.word)), set: (id, v) => { this.#typed = fromField(doc, id, v); }};
    }

    override overlay(): OverlayShape[] {
        const doc = this.#doc, floor = levelOf(doc, this.levelId)?.elevation ?? 0, s = this.#snap, out: OverlayShape[] = [];
        for (const x of Object.values(doc.spots)) out.push({type: 'point', p: x.at, mark: 'triangle', style: x.id === this.#last?.id ? 'accent' : 'measure', elevation: x.z - floor, view: '3d'});
        for (const l of Object.values(doc.landlines)) out.push({type: 'line', points: l.points, heights: l.points.map(p => p.z - floor), closed: l.closed ?? false, style: 'measure', view: '3d'});
        if (!s) return out;
        const at = (p: Pt): number => groundHeight(doc, p) - floor;
        if (this.#mode === 'tilt') {
            if (!this.#from) return [...out, {type: 'point', p: s.p, mark: 'cross', style: 'accent', elevation: at(s.p)}];
            const four = slopedPlot(doc, this.#from, s.p, dist(this.#from, s.p) > 0.1 ? this.#by(this.#from, s.p) : 0), u = norm(sub(s.p, this.#from)), tip = s.p, wing = (k: number): Pt => add(add(tip, mul(u, -0.6)), mul(leftOf(u), k));
            if (dist(this.#from, s.p) < 0.1) return out;
            const low = four[2]!.z - floor;
            return [...out, {type: 'area', points: four.map(x => x.at), heights: four.map(x => x.z - floor), style: 'preview'},
                {type: 'line', points: [this.#from, tip], heights: [four[0]!.z - floor, low], style: 'accent', width: 1.5}, {type: 'line', points: [wing(0.35), tip, wing(-0.35)], heights: [low, low, low], style: 'accent', width: 1.5}];
        }
        if (this.#points.length) {
            const z = this.#even ? this.#points[0]!.z : groundHeight(doc, s.p), all = [...this.#points, {...s.p, z}];
            out.push({type: 'line', points: all, heights: all.map(p => p.z - floor), style: 'accent', width: 1.5}, ...this.#points.map(p => ({type: 'point' as const, p, mark: 'dot' as const, style: 'accent' as const, elevation: p.z - floor})));
        }
        return [...out, ...(this.live.on ? [] : s.guides), {type: 'point', p: s.p, mark: 'cross', style: 'accent', elevation: at(s.p)}];
    }
    override hint(): string {
        if (this.#mode === 'tilt') return t(this.#from ? 'tool.terrain.hint.tilt2' : 'tool.terrain.hint.tilt');
        if (this.#mode === 'spot') return t(this.#last ? 'tool.terrain.hint.type' : 'tool.terrain.hint.spot');
        return t(this.#points.length ? `tool.terrain.hint.${this.#mode}2` : this.#last ? 'tool.terrain.hint.type' : `tool.terrain.hint.${this.#mode}`);
    }
}
/** the fall between two heights, as it is said beside an edge */
export const fallBetween = (a: Pt & {z: number}, b: Pt & {z: number}): string => percent((b.z - a.z) / Math.max(0.01, Math.sqrt(dot(sub(b, a), sub(b, a)))));
