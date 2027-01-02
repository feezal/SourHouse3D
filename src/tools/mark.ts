// Measuring and cutting: two small tools that only point.
import {add, dist, dot, leftOf, mul, sub} from '../geom/vec.ts';
import {language, t} from '../i18n/index.ts';
import {newId} from '../model/doc.ts';
import type {Id, Opening, Pt, Wall} from '../model/types.ts';
import {BaseTool, aim, endNames, movedPx, notes, say} from './base.ts';
import {splitWall} from './commands.ts';
import {clearSpan, pointOn, wallAt} from './opening.ts';
import {buildScene, snapPoint, snapValue, type Mark, type Snap, type SnapScene, type Word} from './snap.ts';
import {TUNE} from './tuning.ts';
import type {Hud, OverlayShape, PlanPointer} from './types.ts';
import {showMeasure} from './units.ts';

/** From here to there, then how far off the number stands. It stays in the drawing. */
export class MeasureTool extends BaseTool {
    readonly id: string = 'measure';
    /** the line stands with its second end */
    protected readonly brief: boolean = false;
    #a: Pt | null = null;
    #b: Pt | null = null;
    #snap: Snap | null = null;
    #scene: SnapScene | null = null;
    #down: PlanPointer | null = null;

    protected override reset(): void {
        this.#a = this.#b = this.#snap = this.#scene = null;
        this.#down = null;
    }
    move(e: PlanPointer): void {
        this.last = e;
        if (this.#b) return;
        this.#scene ??= buildScene(this.editor.store.doc, this.levelId, {walls: 'faces', boxes: true});
        this.#snap = snapPoint(this.#scene, aim(e), {
            pxPerM: e.pxPerM, grid: this.grid, off: this.free(e), held: this.#snap?.held, ...(this.#a ? {from: this.#a} : {}),
        });
    }
    down(e: PlanPointer): void {
        if (e.button !== 0) return;
        this.move(e);
        this.#down = e;
        const p = this.#snap!.p;
        if (!this.#a) this.#a = p;
        else if (this.#b) this.#place(this.#offset);
        else if (dist(this.#a, p) > 0.005) { this.#b = p; if (this.brief) { this.#down = null; this.#place(0); } }
    }
    up(e: PlanPointer): void {
        const start = this.#down;
        this.#down = null;
        // drawn in one pull: the number stands beside it at once
        if (!start || !this.#a || this.#b || movedPx(start, e) < TUNE.drag) return;
        this.move(e);
        const p = this.#snap!.p;
        if (dist(this.#a, p) < 0.005) return;
        this.#b = p;
        this.#place(0.3);
    }
    get #offset(): number {
        const a = this.#a, b = this.#b, e = this.last;
        if (!a || !b || !e) return 0.3;
        const v = dot(sub(e.p, a), leftOf(mul(sub(b, a), 1 / dist(a, b))));
        return this.free(e) ? Math.round(v * 1000) / 1000 : Math.round(v * 20) / 20;
    }
    #place(offset: number): void {
        const a = this.#a!, b = this.#b!;
        this.take(a, b, offset);
        this.reset();
    }
    protected take(a: Pt, b: Pt, offset: number): void {
        const id = newId('dimension'), levelId = this.levelId;
        this.editor.store.update(t('tool.measure.step'), d => { d.dimensions[id] = {id, levelId, a: {...a}, b: {...b}, offset}; });
    }
    override cancel(): boolean {
        if (!this.#a) return false;
        this.reset();
        return true;
    }
    override hud(): Hud | null {
        const s = this.#snap;
        return s && {fields: [], set: () => {}, note: notes(this.#a && `${showMeasure(dist(this.#a, this.#b ?? s.p), 'm', language())} m`, !this.#b && say(s.word))};
    }
    override overlay(): OverlayShape[] {
        const s = this.#snap;
        if (!s) return [];
        if (!this.#a) return [...s.guides, {type: 'point', p: s.p, mark: 'cross', style: 'accent'}];
        return this.#b ? [{type: 'dimension', a: this.#a, b: this.#b, offset: this.#offset, style: 'accent'}]
            : [...s.guides, {type: 'dimension', a: this.#a, b: s.p, offset: 0, style: 'accent'}];
    }
    override hint(): string {
        return t(this.#b ? 'tool.measure.hint3' : this.#a ? 'tool.measure.hint2' : 'tool.measure.hint');
    }
}

/** A line across the garden: what the ground is like below it, today and as planned, is drawn beside the views (ui/garden-states.ts). */
export class SectionTool extends MeasureTool {
    override readonly id = 'section';
    protected override readonly brief = true;
    protected override take(a: Pt, b: Pt): void {
        this.editor.cutLine = {a: {...a}, b: {...b}};
        this.editor.emit('earth');
    }
    override overlay(): OverlayShape[] {
        const at = this.editor.cutLine;
        return [...(at ? [{type: 'line' as const, points: [at.a, at.b], style: 'accent' as const}] : []), ...super.overlay()];
    }
}

/** Cuts a wall in two, for another thickness, height or colour from there on. */
export class SplitTool extends BaseTool {
    readonly id = 'split';
    readonly builds = true;
    readonly shows = 'storey';
    #scene: SnapScene | null = null;
    #at: {wall: Wall; pos: number; d: Pt} | null = null;
    #held: string | null = null;
    #word: Word | null = null;
    #typed: {left?: number; right?: number} = {};

    protected override reset(): void {
        this.#scene = null;
        this.#at = null;
        this.#typed = {};
        this.#held = null;
    }
    move(e: PlanPointer): void {
        this.last = e;
        this.#update();
    }
    get #fixed(): boolean {
        return this.#typed.left !== undefined || this.#typed.right !== undefined;
    }
    #update(): void {
        const e = this.last;
        if (!e) return;
        const scene = this.#scene = buildScene(this.editor.store.doc, this.levelId, {walls: 'faces', below: false});
        const hit = wallAt(scene, aim(e), this.#fixed ? Infinity : TUNE.openingCatch / e.pxPerM, this.#fixed ? this.#at?.wall.id : undefined);
        if (!hit || hit.wall.sagitta) {
            this.#at = null;
            return;
        }
        const {wall} = hit, [s0, s1] = clearSpan(scene, wall), marks: Mark[] = [{at: (s0 + s1) / 2, word: 'middle', rank: 1}];
        for (const o of this.#openings(wall.id)) for (const s of [-1, 1]) marks.push({at: o.pos + s * o.width / 2, word: 'edge', rank: 1});
        // the faces of walls that end in this one
        for (const {p} of scene.points) {
            const v = sub(p, wall.a);
            if (Math.abs(dot(v, leftOf(hit.d))) < wall.thickness / 2 + 0.02) marks.push({at: dot(v, hit.d), word: 'corner'});
        }
        const s = snapValue(hit.pos, marks, {
            pxPerM: e.pxPerM, grid: this.grid, off: this.free(e), held: this.#held, origin: hit.pos - s0 < s1 - hit.pos ? s0 : s1,
        });
        this.#held = s.key;
        this.#word = this.#fixed ? null : s.word;
        this.#at = {wall, d: hit.d, pos: this.#typed.left !== undefined ? s0 + this.#typed.left : this.#typed.right !== undefined ? s1 - this.#typed.right : s.v};
    }
    #openings(id: Id): Opening[] {
        return Object.values(this.editor.store.doc.openings).filter(o => o.wallId === id);
    }
    up(e: PlanPointer): void {
        if (e.button !== 0) return;
        this.move(e);
        this.#cut();
    }
    #cut(): void {
        const at = this.#at;
        if (!at) return;
        let done = false;
        this.editor.store.update(t('tool.split.step'), d => { done = splitWall(d, at.wall.id, at.pos) !== null; });
        if (!done) this.editor.notify(t('tool.split.no'));
        this.reset();
    }
    override cancel(): boolean {
        if (!this.#fixed) return false;
        this.#typed = {};
        this.#update();
        return true;
    }
    override hud(): Hud | null {
        if (!this.#at || !this.#scene) return null;
        const [s0, s1] = clearSpan(this.#scene, this.#at.wall);
        const names = endNames(this.#at.d, this.last);
        const one = {id: 'left', label: names.start, value: this.#at.pos - s0, unit: 'm' as const, fixed: this.#typed.left !== undefined};
        const two = {id: 'right', label: names.end, value: s1 - this.#at.pos, unit: 'm' as const, fixed: this.#typed.right !== undefined};
        return {
            fields: names.first ? [one, two] : [two, one],
            note: say(this.#word),
            set: (id, v) => {
                this.#typed = {[id]: v};
                this.#update();
            },
            done: () => this.#cut(),
        };
    }
    override overlay(): OverlayShape[] {
        const at = this.#at, scene = this.#scene;
        if (!at || !scene) return [];
        const [s0, s1] = clearSpan(scene, at.wall), n = mul(leftOf(at.d), at.wall.thickness / 2), on = (p: number) => pointOn(scene, at.wall, p).p;
        const c = on(at.pos), far = mul(n, 1 + 0.16 / at.wall.thickness);
        return [
            {type: 'line', points: [add(c, far), sub(c, far)], style: 'accent', width: 2},
            {type: 'dimension', a: add(on(s0), n), b: add(c, n), offset: 0.35, style: 'measure'},
            {type: 'dimension', a: add(c, n), b: add(on(s1), n), offset: 0.35, style: 'measure'},
        ];
    }
}
