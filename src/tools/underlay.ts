// The picture of a plan under the drawing: give it its scale (two points and the real distance between them), set it straight,
// lay it onto the house. The points are taken as they are — nothing catches them — with a magnifier beside the pointer.
import {add, dist, dot, lerp, mul, norm, rotate, sub} from '../geom/vec.ts';
import {fmtLength, t} from '../i18n/index.ts';
import {onLevel} from '../model/doc.ts';
import type {Id, Pt, Underlay} from '../model/types.ts';
import {BaseTool, notes, say} from './base.ts';
import {calibrate, movePicture, skewOf, straighten} from './commands.ts';
import {buildScene, snapPoint, type Held, type Snap, type SnapScene} from './snap.ts';
import type {Hud, OverlayShape, PlanPointer} from './types.ts';

export type UnderlayMode = 'scale' | 'straighten' | 'place';
export interface UnderlayOptions { id?: Id; mode?: UnderlayMode }

/** px: a point that is there is taken again from this close; two points nearer to each other are a slip */
const GRAB = 14, APART = 10;
/** A line that misses the axis by more than this was not meant to be level; by less, one cannot see it. Degrees. */
const ASKEW = {min: 0.05, max: 8};

export class UnderlayTool extends BaseTool {
    readonly id = 'underlay';
    #mode: UnderlayMode = 'scale';
    #id: Id | null = null;
    #a: Pt | null = null;
    #b: Pt | null = null;
    /** the point that is under the finger or the pressed button */
    #grab: 'a' | 'b' | null = null;
    #typed: number | null = null;
    #near = false;
    #field = {x: 0, y: 0};
    #scene: SnapScene | null = null;
    #snap: Snap | null = null;
    #held: Held = {};

    protected override start(): void {
        const o = (this.options ?? {}) as UnderlayOptions, {store, settings} = this.editor;
        this.reset();
        this.#mode = o.mode ?? 'scale';
        const here = onLevel(store.doc.underlays, this.levelId).filter(u => !u.hidden);
        this.#id = (here.find(u => u.id === o.id) ?? here.at(-1))?.id ?? null;
        if (this.#id) store.select([{kind: 'underlay', id: this.#id}]);
        // the picture is on the plan; in 3D only when somebody has put it on the floor there
        if (settings.layout === '3d' && !this.#picture?.in3d) this.editor.set({layout: '2d'});
    }
    protected override reset(): void {
        this.#a = this.#b = this.#grab = this.#typed = this.#scene = this.#snap = null;
        this.#near = false;
        this.#held = {};
    }

    get #picture(): Underlay | undefined {
        const u = this.#id ? this.editor.store.doc.underlays[this.#id] : undefined;
        return u?.levelId === this.levelId ? u : undefined;
    }
    /** Points mean something only where the picture is seen. */
    #usable(e: PlanPointer): boolean {
        const u = this.#picture;
        return !!u && (e.view === '2d' || !!u.in3d);
    }
    /** Laying it down: the picture's point is taken, now its place in the house is looked for. */
    get #laying(): boolean {
        return this.#mode === 'place' && this.#a !== null && this.#grab !== 'a';
    }

    // ── pointer ─────────────────────────────────────────────────────────────

    down(e: PlanPointer): void {
        if (e.button !== 0 || !this.#usable(e)) return;
        this.last = e;
        if (this.#laying) return this.move(e);
        const near = (p: Pt | null): number => (p ? dist(p, e.p) * e.pxPerM : Infinity);
        const a = near(this.#a), b = near(this.#b);
        // both are there: the nearer one is corrected; one is there: it is the other's turn unless it is hit itself
        if (this.#b) this.#grab = a < b ? 'a' : 'b';
        else this.#grab = this.#a && a > GRAB ? 'b' : 'a';
        this.move(e);
    }

    move(e: PlanPointer): void {
        this.last = e;
        if (!this.#usable(e)) return;
        if (this.#laying) return this.#lay(e);
        if (this.#grab === 'a') this.#a = e.p;
        if (this.#grab === 'b') this.#b = e.p;
    }

    up(e: PlanPointer): void {
        if (!this.#usable(e)) return;
        this.last = e;
        if (this.#laying) {
            if (!this.live.on) return;
            this.#lay(e);
            this.live.commit();
            return this.#leave();
        }
        if (!this.#grab) return;
        this.move(e);
        const was = this.#grab;
        this.#grab = null;
        this.#near = !!this.#a && !!this.#b && dist(this.#a, this.#b) * e.pxPerM < APART;
        if (this.#near) {
            if (was === 'b') this.#b = null;
            else this.#a = null;
            // the remaining one is the first one
            if (!this.#a) [this.#a, this.#b] = [this.#b, null];
            return;
        }
        if (this.#mode === 'place') return this.live.begin(t('underlay.place.step'));
        if (!this.#a || !this.#b) return;
        if (this.#mode === 'straighten') return this.#straighten(this.#a, this.#b);
        // the field stands clear of the point that was just set
        this.#field = {x: e.clientX, y: e.clientY + 52};
    }

    /** The picture's point goes where the pointer is caught: corners of the house, of the storey below. */
    #lay(e: PlanPointer): void {
        const id = this.#id!, a = this.#a!;
        if (!this.live.on) {
            this.reset();
            return;
        }
        this.#scene ??= buildScene(this.editor.store.doc, this.levelId, {walls: 'both'});
        this.#snap = snapPoint(this.#scene, e.p, {pxPerM: e.pxPerM, off: this.free(e), held: this.#held});
        this.#held = this.#snap.held;
        const to = this.#snap.p;
        this.live.preview(d => {
            const u = d.underlays[id];
            if (u) movePicture(u, a, to);
        });
    }

    // ── what the points are for ─────────────────────────────────────────────

    #scale(): void {
        const id = this.#id!, a = this.#a, b = this.#b, {store} = this.editor;
        if (!a || !b) return;
        const metres = this.#typed ?? dist(a, b);
        let done = false;
        store.update(t('underlay.scale'), d => {
            const u = d.underlays[id];
            if (!u) return;
            done = calibrate(u, a, b, metres);
            if (done) u.locked = true;
        });
        if (!done) {
            this.#typed = null;
            this.editor.notify(t('underlay.scale.never'), 'error');
            return;
        }
        // the second point has moved with the picture, the first has not
        const end = add(a, mul(norm(sub(b, a)), metres)), skew = Math.abs(skewOf(a, b));
        this.#leave();
        const straight = {label: t('underlay.straighten'), run: () => this.#turn(id, a, end)};
        const walls = {label: t('underlay.draw'), run: () => this.editor.run('tool.wall')};
        this.editor.notify(t('underlay.scale.done', {length: fmtLength(metres)}), 'success', skew > ASKEW.min && skew < ASKEW.max ? straight : walls);
    }
    #straighten(a: Pt, b: Pt): void {
        const id = this.#id!;
        this.#leave();
        this.#turn(id, a, b);
    }
    #turn(id: Id, a: Pt, b: Pt): void {
        this.editor.store.update(t('underlay.straighten'), d => {
            const u = d.underlays[id];
            if (u) straighten(u, a, b);
        });
    }
    /** Back to selecting; the picture stays selected, so its other settings are at hand. */
    #leave(): void {
        this.editor.setTool('select');
    }

    override cancel(): boolean {
        if (this.#laying) {
            this.live.cancel();
            this.reset();
            return true;
        }
        this.#grab = null;
        this.#typed = null;
        if (this.#b) this.#b = null;
        else if (this.#a) this.#a = null;
        else return false;
        return true;
    }
    key(e: KeyboardEvent): boolean {
        return e.key === 'Backspace' && this.cancel();
    }

    // ── what is shown ───────────────────────────────────────────────────────

    /** Where the magnifier looks. */
    loupe(): Pt | null {
        const e = this.last;
        if (!e || !this.#usable(e) || this.#laying || (this.#b && !this.#grab)) return null;
        return e.p;
    }

    override hud(): Hud | null {
        const set = (): void => {};
        if (!this.#picture || !this.last) return null;
        if (this.#laying) return {fields: [], note: notes(say(this.#snap?.word), t('underlay.place.to')), set};
        const a = this.#a, b = this.#b;
        if (!a || !b || this.#grab) {
            const step = this.#mode === 'place' ? 'underlay.place.from' : a && this.#grab !== 'a' ? 'underlay.second' : 'underlay.first';
            return {fields: [], note: notes(this.#near && t('underlay.apart'), t(step)), set};
        }
        return {
            fields: [{id: 'distance', label: t('underlay.distance'), value: this.#typed ?? dist(a, b), unit: 'm'}],
            edit: 'distance', at: this.#field, note: t('underlay.distance.note'),
            set: (_id, v) => { this.#typed = Math.abs(v); },
            done: () => this.#scale(),
            cancel: () => void this.cancel(),
        };
    }

    override overlay(): OverlayShape[] {
        const e = this.last, a = this.#a, out: OverlayShape[] = [];
        if (!e || !this.#picture) return out;
        if (this.#laying) {
            if (!this.#snap) return out;
            return [...this.#snap.guides, {type: 'line', points: [a!, this.#snap.p], dash: true, style: 'guide'}, {type: 'point', p: this.#snap.p, mark: 'cross', style: 'accent'}];
        }
        const b = this.#b ?? (a && this.#grab !== 'a' && this.#usable(e) ? e.p : null);
        if (a && b && dist(a, b) > 1e-6) {
            if (this.#mode === 'straighten') {
                // the axis it will lie on
                const w = -skewOf(a, b), u = norm(rotate(sub(b, a), w)), q = add(a, mul(u, dot(sub(b, a), u) * 1.15));
                out.push({type: 'line', points: [lerp(a, q, -0.1), q], dash: true, style: 'guide'});
            }
            out.push({type: 'line', points: [a, b], style: 'accent', width: 1.5});
        }
        for (const p of [a, this.#b]) if (p) out.push({type: 'point', p, mark: 'cross', style: 'accent'});
        return out;
    }

    override hint(): string {
        if (!this.#picture) return t('underlay.none');
        if (this.#mode === 'scale' && this.#b) return t('underlay.scale.hint2');
        return t(this.#laying ? 'underlay.place.hint2' : `underlay.${this.#mode}.hint`);
    }
}
