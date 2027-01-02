// Steps in the garden: one click where they begin, one where they end. How high they climb follows from the ground at both ends, and how many there are
// from that.
import {surfaceAt} from '../geom/garden-steps.ts';
import {stairLayoutOf} from '../geom/stairs.ts';
import {groundAt, groundLevel} from '../geom/terrain.ts';
import {STEP_FINISH} from '../geom/garden-looks.ts';
import {add, dist, mul, norm, r4, sub} from '../geom/vec.ts';
import {language, t} from '../i18n/index.ts';
import {newId} from '../model/doc.ts';
import type {HomeDoc, Id, Pt, Stair} from '../model/types.ts';
import {aim, BaseTool, movedPx, notes, say} from './base.ts';
import {gardenSteps} from './commands.ts';
import {buildScene, snapPoint, type Snap, type SnapScene} from './snap.ts';
import {TUNE} from './tuning.ts';
import type {Hud, OverlayShape, PlanPointer} from './types.ts';

/** shorter is no way up */
const LEAST = 0.25;

export class GardenStepsTool extends BaseTool {
    readonly id = 'steps';
    readonly builds = true;
    readonly shows = 'house';
    #scene: SnapScene | null = null;
    #snap: Snap | null = null;
    #from: Pt | null = null;
    #down: PlanPointer | null = null;
    #id: Id = '';
    #width = 1.2;
    #steps: number | undefined;
    #length: number | undefined;

    get #kind(): NonNullable<Stair['garden']> {
        return (this.options as {garden?: Stair['garden']} | undefined)?.garden ?? 'block';
    }
    get #doc(): HomeDoc { return this.editor.store.doc; }
    protected override start(): void {
        const level = groundLevel(this.#doc);
        if (level && level.id !== this.levelId) this.editor.store.setLevel(level.id);
    }
    protected override reset(): void {
        this.#scene = this.#snap = this.#from = this.#down = null;
        this.#steps = this.#length = undefined;
    }
    /** where they end as it is now */
    get #to(): Pt | null {
        const from = this.#from, p = this.#snap?.p;
        if (!from || !p || dist(from, p) < 1e-3) return null;
        return this.#length === undefined ? p : add(from, mul(norm(sub(p, from)), this.#length));
    }
    #preview(): void {
        const from = this.#from, to = this.#to, {levelId} = this;
        if (!from || !to || dist(from, to) < LEAST) { if (this.live.on) this.live.cancel(); return; }
        if (!this.live.on) this.live.begin(t('tool.steps.step'));
        const made = gardenSteps(this.#plain, levelId, this.#id, from, to, {garden: this.#kind, width: this.#width, treads: STEP_FINISH[this.#kind].treads, ...(this.#steps ? {steps: this.#steps} : {})});
        this.live.preview(d => { d.stairs[made.id] = structuredClone(made); });
    }
    /** the garden without the steps that are being drawn */
    #plain!: HomeDoc;

    move(e: PlanPointer): void {
        this.last = e;
        this.#scene ??= buildScene(this.#doc, this.levelId, {walls: 'faces', boxes: false});
        this.#snap = snapPoint(this.#scene, aim(e), {pxPerM: e.pxPerM, grid: this.grid, off: this.free(e), held: this.#snap?.held, ...(this.#from ? {from: this.#from} : {})});
        if (this.#from) this.#preview();
    }
    down(e: PlanPointer): void {
        if (e.button !== 0) return;
        this.move(e);
        this.#down = e;
        if (this.#from) return this.#finish();
        this.#plain = this.#doc;
        this.#id = newId('stair');
        this.#from = this.#snap!.p;
    }
    up(e: PlanPointer): void {
        const start = this.#down;
        this.#down = null;
        // pulled from one end to the other is as good as two clicks
        if (start && this.#from && movedPx(start, e) >= TUNE.drag) { this.move(e); this.#finish(); }
    }
    #finish(): void {
        if (!this.live.on) return;
        const id = this.#id;
        this.live.commit();
        this.reset();
        this.editor.setTool('select');
        this.editor.store.select([{kind: 'stair', id}]);
    }
    key(e: KeyboardEvent): boolean {
        if (e.key === 'Enter' && this.live.on) { this.#finish(); return true; }
        return false;
    }
    override cancel(): boolean {
        if (!this.#from) return false;
        if (this.live.on) this.live.cancel();
        this.reset();
        return true;
    }
    override hud(): Hud | null {
        const s = this.#doc.stairs[this.#id], l = this.#from && s ? stairLayoutOf(this.#doc, s) : null, cm = (v: number): string => (v * 100).toLocaleString(language(), {maximumFractionDigits: 1});
        const to = this.#to;
        if (!this.#from || !to) return {fields: [{id: 'width', label: t('hud.width'), value: this.#width, unit: 'm'}], set: (_, v) => { this.#width = Math.max(0.3, v); }, note: say(this.#snap?.word)};
        return {
            fields: [{id: 'length', label: t('hud.length'), value: dist(this.#from, to), unit: 'm', fixed: this.#length !== undefined}, {id: 'width', label: t('hud.width'), value: this.#width, unit: 'm'}, {id: 'steps', label: t('tool.steps.count'), value: l?.facts.steps ?? 1, unit: '', fixed: this.#steps !== undefined}],
            set: (id, v) => {
                if (id === 'length') this.#length = Math.max(LEAST, v);
                else if (id === 'width') this.#width = Math.max(0.3, v);
                else this.#steps = Math.max(1, Math.round(v));
                this.#preview();
            },
            note: notes(l ? t('tool.steps.note', {h: cm(l.rise), rise: cm(l.facts.rise), going: cm(l.facts.going)}) : '', say(this.#snap?.word)),
        };
    }
    override overlay(): OverlayShape[] {
        const s = this.#snap, doc = this.#doc, floor = doc.levels.find(l => l.id === this.levelId)?.elevation ?? 0, g = groundAt(doc);
        const up = (p: Pt): number => r4(surfaceAt(doc, this.levelId, p, g ? q => g.undug(q) : null) - floor);
        if (!s) return [];
        return [...s.guides, {type: 'point', p: s.p, mark: 'cross', style: 'accent', elevation: up(s.p)} as OverlayShape, ...(this.#from ? [{type: 'point', p: this.#from, mark: 'dot', style: 'accent', elevation: up(this.#from)} as OverlayShape] : [])];
    }
}
