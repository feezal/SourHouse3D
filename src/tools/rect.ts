// A rectangle by dragging or by two clicks, both sizes typed at any time: the room, the house block, and zones share it.
import type {Recipe} from '../model/store.ts';
import type {Id, Pt} from '../model/types.ts';
import {add, dot, mul, roundPt} from '../geom/vec.ts';
import {t} from '../i18n/index.ts';
import {BaseTool, lacking, movedPx, notes, say} from './base.ts';
import type {PlanRect} from './commands.ts';
import {dockRect, gapField, gapLine, houseFaces, type Docked, type Face} from './dock.ts';
import {buildScene, dirOf, snapPoint, type Held, type Snap, type SnapScene} from './snap.ts';
import {TUNE, roundStep, toStep} from './tuning.ts';
import type {Hud, HudField, OverlayShape, PlanPointer} from './types.ts';

export interface Rect {
    /** where it was begun */
    from: Pt;
    to: Pt;
    w: number;
    d: number;
    /** clockwise from the corner that is up left in the house's own directions */
    corners: [Pt, Pt, Pt, Pt];
    /** the house's direction, degrees */
    angle: number;
}

const moveRect = (r: Rect, by: Pt): Rect => {
    const [a, b, c, d] = r.corners, at = (p: Pt) => roundPt(add(p, by));
    return {...r, from: at(r.from), to: at(r.to), corners: [at(a), at(b), at(c), at(d)]};
};

/** as the commands take it: the corner before turning, turned about its centre */
export function planRect(r: Rect): PlanRect {
    const [p, , q] = r.corners, m = {x: (p.x + q.x) / 2, y: (p.y + q.y) / 2};
    return {x: m.x - r.w / 2, y: m.y - r.d / 2, w: r.w, h: r.d, ...(r.angle ? {rotation: r.angle} : {})};
}

export abstract class RectTool extends BaseTool {
    protected from: Pt | null = null;
    protected rect: Rect | null = null;
    protected snap: Snap | null = null;
    protected scene: SnapScene | null = null;
    #typed: {w?: number; d?: number; gap?: number} = {};
    #faces: Face[] = [];
    #docked: Docked<Rect> | null = null;
    #way = {x: 1, y: 1};
    #downAt: PlanPointer | null = null;
    #held: Held = {};
    /** what is there already is caught by its faces */
    protected walls: 'axis' | 'faces' | 'both' = 'faces';

    /** the storey whose outside it docks to, if it does */
    protected dockTo(): Id | null { return null; }

    protected abstract readonly step: string;
    /** the change for this rectangle; ids must stay the same over one gesture */
    protected abstract recipe(r: Rect): Recipe;
    /** one gesture begins: make the ids */
    protected prepare(): void {}
    protected finished(): void {}
    protected note(): string { return ''; }
    /** typed as nothing: the gesture goes on until there is a size */
    get #lacks(): string { return lacking(this.#typed); }

    protected override reset(): void {
        this.from = null;
        this.rect = null;
        this.snap = null;
        this.scene = null;
        this.#typed = {};
        this.#downAt = null;
        this.#held = {};
        this.#docked = null;
    }

    move(e: PlanPointer): void {
        this.last = e;
        if (this.from && !this.live.on) this.reset();
        this.update();
    }

    protected update(): void {
        const e = this.last;
        if (!e) return;
        if (!this.scene) {
            const {doc} = this.editor.store, to = this.dockTo();
            this.scene = buildScene(doc, this.levelId, {walls: this.walls});
            this.#faces = to === null ? [] : houseFaces(doc, to, dirOf(this.scene.frame));
        }
        const off = this.free(e);
        this.snap = snapPoint(this.scene, e.p, {pxPerM: e.pxPerM, grid: this.grid, off, held: this.#held});
        this.#held = this.snap.held;
        if (!this.from) return;
        const u = dirOf(this.scene.frame);
        this.#docked = dockRect(this.#faces, this.from, u, (from, size) => this.#make(from, e, size), moveRect, this.#typed, {off, held: this.#docked?.held ?? []});
        this.rect = this.#docked.rect;
        if (this.rect.w >= TUNE.minLength && this.rect.d >= TUNE.minLength) this.live.preview(this.recipe(this.rect));
    }
    /** From this corner to the pointer; `size` is what counts more. */
    #make(from: Pt, e: PlanPointer, size: {w?: number; d?: number}): Rect {
        const f = this.scene!.frame, u = dirOf(f), v = {x: -u.y, y: u.x}, snap = this.snap!, off = this.free(e);
        const diff = {x: snap.p.x - from.x, y: snap.p.y - from.y};
        let w = dot(diff, u), d = dot(diff, v);
        if (Math.abs(w) > 1e-4) this.#way.x = Math.sign(w);
        if (Math.abs(d) > 1e-4) this.#way.y = Math.sign(d);
        w = Math.abs(w);
        d = Math.abs(d);
        // sizes are round, not coordinates — unless something was caught there
        const step = roundStep(e.pxPerM, this.grid);
        if (!off && !snap.held.point) {
            if (!snap.held.x) w = toStep(w, step);
            if (!snap.held.y) d = toStep(d, step);
        }
        if (e.shift) w = d = Math.max(w, d);
        w = this.#typed.w ?? size.w ?? w;
        d = this.#typed.d ?? size.d ?? d;
        const at = (a: number, b: number): Pt => roundPt(add(from, add(mul(u, a * this.#way.x), mul(v, b * this.#way.y))));
        const x0 = this.#way.x > 0 ? 0 : w, x1 = w - x0, y0 = this.#way.y > 0 ? 0 : d, y1 = d - y0;
        return {from, to: at(w, d), w, d, angle: f, corners: [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)]};
    }

    down(e: PlanPointer): void {
        if (e.button !== 0) return;
        this.last = e;
        if (this.from && !this.live.on) this.reset();
        this.update();
        this.#downAt = e;
        if (this.from) return;
        this.from = this.snap!.p;
        this.#typed = {};
        this.#way = {x: 1, y: 1};
        this.prepare();
        this.live.begin(t(this.step));
        this.update();
    }

    up(e: PlanPointer): void {
        const start = this.#downAt;
        this.#downAt = null;
        if (!start || !this.from) return;
        this.last = e;
        this.update();
        const second = Math.hypot(this.rect?.w ?? 0, this.rect?.d ?? 0) * e.pxPerM > TUNE.drag;
        if (movedPx(start, e) > TUNE.drag || second) this.place();
    }

    protected place(): boolean {
        const r = this.rect;
        if (!r || r.w < TUNE.minLength || r.d < TUNE.minLength) return false;
        this.live.preview(this.recipe(r));
        this.live.commit();
        this.finished();
        this.reset();
        return true;
    }

    override cancel(): boolean {
        if (!this.from) return false;
        this.live.cancel();
        this.reset();
        return true;
    }

    key(e: KeyboardEvent): boolean {
        if (!this.from) return false;
        if (e.key === 'Enter') return this.place();
        if (e.key === 'Backspace' || (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey))) return this.cancel();
        return false;
    }

    protected extraFields(): HudField[] { return []; }
    protected setExtra(_id: string, _v: number): void {}

    override hud(): Hud | null {
        if (!this.snap) return null;
        const r = this.rect;
        if (!this.from || !r) return {fields: [], set: () => {}, note: notes(say(this.snap.word), this.note())};
        return {
            fields: [
                {id: 'w', label: t('hud.width'), value: r.w, unit: 'm', fixed: this.#typed.w !== undefined},
                {id: 'd', label: t('hud.depth'), value: r.d, unit: 'm', fixed: this.#typed.d !== undefined},
                ...this.extraFields(), ...gapField(this.#docked, this.#typed.gap),
            ],
            note: notes(this.#lacks, say(this.#docked?.on ? 'docked' : this.snap.word), this.note()),
            // begun with a click and not pulled yet: no measure to show, but one may be typed
            ...(r.w < TUNE.minLength && r.d < TUNE.minLength && this.#typed.w === undefined && this.#typed.d === undefined ? {quiet: true} : {}),
            set: (id, v) => {
                if (id === 'gap') this.#typed.gap = Math.max(0, v);
                else
                if (id === 'w' || id === 'd') {
                    this.#typed[id] = Math.abs(v);
                    if (v < 0) this.#way[id === 'w' ? 'x' : 'y'] *= -1;
                } else this.setExtra(id, v);
                this.update();
            },
            done: () => {
                // Enter after the first size: the second one is as the pointer says, once it says something
                if (r.w >= TUNE.minLength && r.d >= TUNE.minLength) this.place();
            },
        };
    }

    override overlay(): OverlayShape[] {
        if (!this.snap) return [];
        const out: OverlayShape[] = [...this.snap.guides];
        const r = this.rect;
        if (!this.from) out.push({type: 'point', p: this.snap.p, mark: 'cross', style: 'accent'});
        else if (r && r.w > 0 && r.d > 0) {
            out.push({type: 'line', points: r.corners, closed: true, style: 'accent', width: 1.5}, ...gapLine(this.#docked));
        }
        return out;
    }

    override hint(): string {
        return t(this.from ? 'tool.rect.hint2' : `tool.${this.id}.hint`);
    }
}
