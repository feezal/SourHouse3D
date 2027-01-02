// A roof terrace: a click on a roof takes all of it, a pulled rectangle a part. It may end where something else does: at a door, a dormer, a wall.
import {groundRoofs} from '../geom/ground-roofs.ts';
import {isFlatRoof, roofTop} from '../geom/terraces.ts';
import {pointInPolygon} from '../geom/vec.ts';
import {t} from '../i18n/index.ts';
import {levelOf, newId} from '../model/doc.ts';
import type {Recipe} from '../model/store.ts';
import type {Guard, HomeDoc, Id, Pt, Roof} from '../model/types.ts';
import {atHeight, movedPx} from './base.ts';
import {canBeTerrace, makeTerrace} from './commands.ts';
import {OutlineTool} from './outline.ts';
import {buildScene} from './snap.ts';
import {TUNE} from './tuning.ts';
import type {OverlayShape, PlanPointer} from './types.ts';

/** The roof one points at that could carry a terrace: the lowest there, for the one over it is the roof of the house. */
export function roofForTerrace(doc: HomeDoc, p: Pt): Roof | null {
    const ground = groundRoofs(doc), high = (r: Roof): number => roofTop(r, levelOf(doc, r.levelId)!);
    const all = Object.values(doc.roofs).filter(r => !r.hidden && !ground.has(r.id) && levelOf(doc, r.levelId) && canBeTerrace(doc, r) && pointInPolygon(p, r.footprint));
    return all.toSorted((a, b) => Number(isFlatRoof(b)) - Number(isFlatRoof(a)) || high(a) - high(b))[0] ?? null;
}

export class TerraceTool extends OutlineTool {
    readonly id = 'terrace';
    readonly builds = true;
    readonly shows = 'house';
    protected readonly prefix = 'room';
    #roof: Roof | null = null;
    /** the document without what is being shown */
    #base: HomeDoc | null = null;
    #pressed: PlanPointer | null = null;
    #pulling = false;

    protected override reset(): void {
        super.reset();
        this.#roof = null;
        this.#base = null;
        this.#pressed = null;
        this.#pulling = false;
    }
    get #guard(): {guard?: Guard} {
        const kind = (this.options as {guard?: Guard['kind']} | undefined)?.guard;
        return kind ? {guard: {kind}} : {};
    }
    protected recipe(points: Pt[]): Recipe {
        const roof = this.#roof, id = this.newId;
        return d => { if (roof) makeTerrace(d, roof.id, {id, polygon: points, ...this.#guard}); };
    }
    /** in 3D one points at the roof, not at the lawn behind it */
    #at(e: PlanPointer): PlanPointer {
        const doc = this.#base ?? this.editor.store.doc;
        if (e.view !== '3d') return e;
        const roof = this.#roof, level = roof && levelOf(doc, roof.levelId);
        if (roof && level) return {...e, p: atHeight(e, roofTop(roof, level))};
        return e.world ? {...e, p: {x: e.world[0], y: e.world[2]}} : e;
    }

    protected override update(): void {
        const e = this.last;
        if (!e) return;
        if (this.#pulling || this.points.length) {
            this.scene ??= buildScene(this.#base ?? this.editor.store.doc, this.levelId, {walls: 'faces', fronts: true});
            super.update();
            return;
        }
        if (!this.live.on || !this.#base) {
            this.#base = this.editor.store.doc;
            this.newId = newId('room');
        }
        this.#roof = null;
        const roof = this.#roof = roofForTerrace(this.#base, this.#at(e).p);
        if (!roof) { this.live.cancel(); return; }
        if (!this.live.on) this.live.begin(t('tool.terrace.step'));
        const id = this.newId;
        this.live.preview(d => void makeTerrace(d, roof.id, {id, ...this.#guard}));
    }

    override move(e: PlanPointer): void {
        const from = this.#pressed;
        if (from && !this.#pulling && movedPx(from, e) > TUNE.drag) {
            const roof = this.#roof, base = this.#base;
            this.live.cancel();
            this.reset();
            this.#roof = roof;
            this.#base = base;
            this.#pulling = true;
            super.down(this.#at(from));
        }
        super.move(this.#pulling ? this.#at(e) : e);
        if (this.#pulling && !this.points.length) this.#pulling = false;
    }
    override down(e: PlanPointer): void {
        if (e.button !== 0) return;
        if (this.points.length) super.down(this.#at(e));
        else if (this.#roof) this.#pressed = e;
    }
    override up(e: PlanPointer): void {
        this.#pressed = null;
        if (this.points.length) super.up(this.#at(e));
        else if (e.button === 0 && this.#roof) this.#accept();
    }
    #accept(): void {
        const id = this.newId;
        this.live.commit();
        this.reset();
        this.done(id);
    }
    protected override done(id: Id): void {
        const {store} = this.editor, room = store.doc.rooms[id];
        this.editor.setTool('select');
        if (!room) return;
        // it belongs to the storey one steps out of
        if (room.levelId !== store.levelId) store.setLevel(room.levelId);
        store.select([{kind: 'room', id}]);
    }
    override hud() {
        const h = super.hud();
        if (this.points.length) return h;
        return this.last ? {fields: [], set: () => {}, note: this.#roof ? '' : t('tool.terrace.none'), ...(this.#roof ? {done: () => this.#accept()} : {})} : null;
    }
    override overlay(): OverlayShape[] {
        if (this.points.length) return super.overlay();
        return this.#roof ? [{type: 'line', points: this.#roof.footprint, closed: true, style: 'accent', width: 1.5}] : [];
    }
    override hint(): string {
        return this.points.length ? super.hint() : t('tool.terrace.hint');
    }
}
