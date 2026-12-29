// What the tools share.
import type {Editor} from '../app/editor.ts';
import type {Recipe} from '../model/store.ts';
import type {Id, Pt} from '../model/types.ts';
import {t} from '../i18n/index.ts';
import type {Word} from './snap.ts';
import {TUNE} from './tuning.ts';
import type {Hud, OverlayShape, PlanPointer, Tool} from './types.ts';

/** A change that is shown in the document while it is being made, and is one undo step in the end. */
export class Live {
    #editor: Editor;
    #on = false;
    constructor(editor: Editor) {
        this.#editor = editor;
    }
    /** false also when somebody else ended it (undo) */
    get on(): boolean {
        return this.#on && this.#editor.store.busy;
    }
    begin(label: string): void {
        this.#editor.store.begin(label);
        this.#on = true;
    }
    preview(recipe: Recipe): void {
        if (this.on) this.#editor.store.preview(recipe);
    }
    commit(): void {
        if (this.on) this.#editor.store.commit();
        this.#on = false;
    }
    cancel(): void {
        if (this.on) this.#editor.store.cancel();
        this.#on = false;
    }
}

export abstract class BaseTool implements Tool {
    abstract readonly id: string;
    cursor = 'crosshair';
    options: unknown = undefined;
    protected declare editor: Editor;
    protected declare live: Live;
    protected last: PlanPointer | null = null;

    activate(editor: Editor, options?: unknown): void {
        this.editor = editor;
        this.live = new Live(editor);
        this.options = options;
        this.last = null;
        // what was selected has nothing to do with what is drawn now; several things wait for the finish that is chosen next
        const several = editor.store.selection.length > 1;
        if (this.id !== 'select' && !(this.id === 'paint' && several) && editor.store.selection.length) editor.store.select([]);
        this.start();
    }
    deactivate(): void {
        this.live.cancel();
        this.reset();
    }
    /** a fresh start with `options` */
    protected start(): void {}
    protected reset(): void {}

    protected get levelId(): Id {
        return this.editor.store.levelId;
    }
    protected free(e: {alt: boolean}): boolean {
        return e.alt || !this.editor.settings.snap;
    }
    protected get grid(): number {
        return this.editor.settings.gridSize;
    }
    cancel(): boolean {
        return false;
    }
    overlay(): OverlayShape[] {
        return [];
    }
    hud(): Hud | null {
        return null;
    }
    hint(): string {
        return t(`tool.${this.id}.hint`);
    }
}

export const say = (w: Word | null | undefined): string => w ? t(`snap.${w}`) : '';
/** A side that was typed as 0, in words. */
export const lacking = (typed: {w?: number; d?: number}): string =>
    typed.w !== undefined && typed.w < TUNE.minLength ? t('hud.lacks.width') : typed.d !== undefined && typed.d < TUNE.minLength ? t('hud.lacks.depth') : '';
export const notes = (...parts: (string | null | undefined | false)[]): string => parts.filter(Boolean).join(' · ');

/**
 * What the two ends of something are called for whoever looks at it: left and right, above and below on the plan. `first`: the
 * end that is named first is the one `d` comes from.
 */
export function endNames(d: Pt, e: PlanPointer | null): {start: string; end: string; first: boolean} {
    if (e?.view === '3d' && e.ray) {
        const right = -d.x * e.ray.dir[2] + d.y * e.ray.dir[0];
        if (Math.abs(right) > 0.1) return right > 0 ? {start: t('hud.left'), end: t('hud.right'), first: true} : {start: t('hud.right'), end: t('hud.left'), first: false};
    }
    const [low, high, first] = Math.abs(d.x) >= Math.abs(d.y) ? ['hud.left', 'hud.right', d.x > 0] : ['hud.up', 'hud.down', d.y > 0];
    return first ? {start: t(low), end: t(high), first} : {start: t(high), end: t(low), first};
}

/** In 3D the pointer is on the wall it points at, not on the floor behind it. */
export function aim(e: PlanPointer): Pt {
    return e.view === '3d' && e.world && e.hit?.kind === 'wall' ? {x: e.world[0], y: e.world[2]} : e.p;
}
/** Where the pointer is at an absolute height: a thing grabbed by its top follows the hand exactly. */
export function atHeight(e: PlanPointer, elevation: number): Pt {
    if (!e.ray) return e.p;
    const {origin: o, dir: d} = e.ray, k = (elevation - o[1]) / d[1];
    return Number.isFinite(k) && k > 0 && k < 500 ? {x: o[0] + d[0] * k, y: o[2] + d[2] * k} : e.p;
}
/**
 * How far along `dir` from q, at an absolute height, the pointer is: the place on that line nearest to its ray. Unlike a level
 * plane this also works at eye level, where the plane is seen from its edge. null: one looks along the line.
 */
export function alongRay(e: PlanPointer, q: Pt, elevation: number, dir: Pt): number | null {
    if (!e.ray) return null;
    const {origin: o, dir: d} = e.ray, w = [q.x - o[0], elevation - o[1], q.y - o[2]] as const;
    const b = dir.x * d[0] + dir.y * d[2], den = 1 - b * b, far = d[0] * w[0] + d[1] * w[1] + d[2] * w[2];
    if (den < 0.01) return null;
    const k = (b * far - dir.x * w[0] - dir.y * w[2]) / den;
    return far + k * b > 0 ? k : null;
}
/** The same on a plane that leans, as a roof does. */
export function onPlane(e: PlanPointer, q: {a: number; b: number; c: number}): Pt {
    if (!e.ray) return e.p;
    const {origin: o, dir: d} = e.ray, k = (q.a * o[0] + q.b * o[2] + q.c - o[1]) / (d[1] - q.a * d[0] - q.b * d[2]);
    return Number.isFinite(k) && k > 0 && k < 500 ? {x: o[0] + d[0] * k, y: o[2] + d[2] * k} : e.p;
}
export const movedPx = (a: PlanPointer, b: PlanPointer): number => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
