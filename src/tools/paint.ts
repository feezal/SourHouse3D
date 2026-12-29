// Colour and material: the thing under the pointer wears the finish before one clicks. Shift: the whole room. I: take one up.
import {area, pointInPolygon} from '../geom/vec.ts';
import {t} from '../i18n/index.ts';
import {materialDef} from '../materials/index.ts';
import {DEFAULTS, onLevel} from '../model/doc.ts';
import {finishAt, paintSurface, wholeRoom} from '../model/commands/index.ts';
import type {EntityRef, Finish} from '../model/types.ts';
import {BaseTool, notes} from './base.ts';
import type {Hud, PlanPointer} from './types.ts';

const same = (a: EntityRef | null, b: EntityRef | null): boolean => a?.kind === b?.kind && a?.id === b?.id && a?.part === b?.part;

export class PaintTool extends BaseTool {
    readonly id = 'paint';
    /** tiles and façades are seen from outside, all else is painted in the room */
    get shows(): 'house' | 'storey' {
        const uses = materialDef(this.#finish.material).uses;
        return uses.length > 0 && uses.every(u => u === 'roof' || u === 'facade' || u === 'outdoor') ? 'house' : 'storey';
    }
    override cursor = 'cell';
    #on: EntityRef | null = null;
    /** what lies over the floor that is painted */
    #over: 'stair' | 'item' | null = null;
    #whole = false;

    get #finish(): Finish {
        return (this.options as {finish?: Finish} | undefined)?.finish ?? DEFAULTS.wallInside;
    }
    protected override reset(): void {
        this.#on = null;
        this.#over = null;
    }

    /**
     * In the plan a floor lies under the sign of a stair and under furniture: a floor material means the floor there, and
     * Alt the thing itself. In 3D one points at the surface that is meant, so nothing is guessed.
     */
    #aim(e: PlanPointer): {on: EntityRef | null; over: 'stair' | 'item' | null} {
        const {hit} = e, {uses} = materialDef(this.#finish.material);
        const through = hit?.kind === 'stair' || (hit?.kind === 'item' && !uses.includes('furniture'));
        if (e.view !== '2d' || e.alt || !hit || !through || !uses.includes('floor')) return {on: hit, over: null};
        const rooms = onLevel(this.editor.store.doc.rooms, this.levelId)
            .filter(r => !r.hidden && pointInPolygon(e.p, r.polygon) && !(r.holes ?? []).some(h => pointInPolygon(e.p, h)));
        if (!rooms.length) return {on: hit, over: null};
        const room = rooms.reduce((a, b) => area(b.polygon) < area(a.polygon) ? b : a);
        return {on: {kind: 'room', id: room.id, part: 'floor'}, over: hit.kind as 'stair' | 'item'};
    }

    move(e: PlanPointer): void {
        this.last = e;
        const {on, over} = this.#aim(e);
        this.#over = over;
        if (same(on, this.#on) && e.shift === this.#whole && (this.live.on || !on)) return;
        this.live.cancel();
        this.#on = on;
        this.#whole = e.shift;
        this.editor.store.setHover(on);
        if (!on) return;
        const doc = this.editor.store.doc, refs = e.shift ? wholeRoom(doc, this.levelId, on) : [on], f = this.#finish;
        this.live.begin(t('tool.paint.step'));
        this.live.preview(d => {
            for (const r of refs) paintSurface(d, r, f);
        });
    }
    down(e: PlanPointer): void {
        if (e.button !== 0) return;
        // from here on it is the brush that paints, thing by thing
        if (this.editor.store.selection.length) this.editor.store.select([]);
        this.move(e);
    }
    up(e: PlanPointer): void {
        if (e.button !== 0) return;
        this.move(e);
        this.live.commit();
        this.#on = null;
    }

    key(e: KeyboardEvent): boolean {
        if (e.key.toLowerCase() !== 'i' || e.ctrlKey || e.metaKey) return false;
        const hit = this.last && this.#aim(this.last).on;
        this.live.cancel();
        const f = hit && finishAt(this.editor.store.doc, hit);
        if (f) this.editor.setTool('paint', {finish: structuredClone(f)});
        return true;
    }
    override hud(): Hud | null {
        if (!this.#on) return null;
        const note = notes(this.#whole && t(this.#on.kind === 'room' ? 'tool.paint.storey' : 'tool.paint.room'), this.#over && t(`tool.paint.under.${this.#over}`));
        return note ? {fields: [], set: () => {}, note} : null;
    }
}
