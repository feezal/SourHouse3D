// What was copied hangs on the pointer until the click, as a new piece from the catalogue does.
import {t} from '../i18n/index.ts';
import type {EntityRef, HomeDoc, Id, Item, Line} from '../model/types.ts';
import {BaseTool} from './base.ts';
import {centreOf, clipIds, pasteEntities, turn, type Clip} from './commands.ts';
import {Context, dragThings, type Drag} from './drags.ts';
import {TUNE} from './tuning.ts';
import type {Hud, OverlayShape, PlanPointer} from './types.ts';

export interface PasteOptions { clip: Clip; /** where the pointer is already */ at?: PlanPointer }

export class PasteTool extends BaseTool {
    readonly id = 'paste';
    #ids: Map<Id, Id> = new Map();
    #made: EntityRef[] = [];
    #drag: Drag | null = null;
    #turned = 0;

    get #clip(): Clip | undefined {
        return (this.options as PasteOptions | undefined)?.clip;
    }
    protected override start(): void {
        this.#turned = 0;
        const all = this.#clip?.entries ?? [];
        this.editor.welcome(all.flatMap(e => (e.kind === 'item' ? [e.entity as Item] : [])), all.flatMap(e => (e.kind === 'line' ? [e.entity as Line] : [])));
        this.#begin((this.options as PasteOptions | undefined)?.at ?? null);
    }
    protected override reset(): void {
        this.#drag = null;
        this.#made = [];
    }
    #begin(e: PlanPointer | null): void {
        this.reset();
        if (this.#clip) this.#ids = clipIds(this.#clip);
        if (e) this.move(e);
    }

    /** the copies where their originals were, turned as wished */
    #put(d: HomeDoc, clip: Clip): EntityRef[] {
        const made = pasteEntities(d, clip, this.levelId, undefined, this.#ids);
        if (this.#turned) turn(d, made, this.#turned);
        return made;
    }

    move(e: PlanPointer): void {
        this.last = e;
        const clip = this.#clip;
        if (!clip) return;
        if (!this.live.on || !this.#drag) {
            if (this.live.on) this.live.cancel();
            this.live.begin(t('edit.paste'));
            this.live.preview(d => void (this.#made = this.#put(d, clip)));
            if (!this.#made.length) return this.live.cancel();
            // they are dragged by their middle, from where they were copied
            const doc = this.editor.store.doc, middle = centreOf(doc, this.#made), {ray: _r, world: _w, ...flat} = e;
            const one = this.#made.find(r => r.kind === 'item') ?? this.#made[0]!, i = this.#made.length === 1 ? doc.items[one.id] : undefined;
            this.#drag = dragThings(new Context(this.editor), {...flat, view: '2d', p: i ? {x: i.x, y: i.y} : middle}, this.#made, one, null, true);
        }
        const drag = this.#drag;
        // Shift is for one more, not for straight ways
        drag.move({...e, shift: false});
        this.live.preview(d => {
            this.#put(d, clip);
            drag.recipe(d);
        });
    }

    up(e: PlanPointer): void {
        if (e.button !== 0) return;
        this.move(e);
        this.place(e.shift);
    }
    /** Sets it down; `more`: and takes the next copy. */
    place(more: boolean): void {
        if (!this.live.on) return;
        const made = this.#made, at = this.last;
        this.live.commit();
        if (more) return this.#begin(at);
        this.reset();
        this.editor.setTool('select');
        this.editor.store.select(made);
    }
    key(e: KeyboardEvent): boolean {
        if (e.ctrlKey || e.metaKey) return false;
        if (e.key === 'Enter') {
            this.place(false);
            return true;
        }
        if (e.key.toLowerCase() !== 'r' || !this.last) return false;
        const step = this.#made.every(r => r.kind === 'item') ? TUNE.turn : 90;
        this.#turned = (this.#turned + (e.shiftKey ? 360 - step : step)) % 360;
        this.#drag = null;
        this.move(this.last);
        return true;
    }

    override hud(): Hud | null {
        const d = this.live.on ? this.#drag : null;
        return d ? {fields: [], note: d.note?.() ?? '', set: () => {}} : null;
    }
    override overlay(): OverlayShape[] {
        return this.live.on ? this.#drag?.guides?.() ?? [] : [];
    }
}
