// Stairs: the whole one hangs on the pointer. A click sets it down; pulling before letting go says where it goes up.
import {rotate, sub, boundsOf, dist, add, pointInPolygon, type Bounds} from '../geom/vec.ts';
import {betterStepsFor, mirrorSegments, resizeStrip, STAIR, stairHeadroom, stairLayoutOf, stairPreset, stairRises, stairStrip, stripStair} from '../geom/stairs.ts';
import {language, t, tx} from '../i18n/index.ts';
import {floorToFloor, newId, onLevel} from '../model/doc.ts';
import type {Id, Pt, Stair, StairPreset} from '../model/types.ts';
import {BaseTool, movedPx, notes, say} from './base.ts';
import {angleOf, buildScene, snapBox, type Held, type SnapScene, type Word} from './snap.ts';
import {TUNE} from './tuning.ts';
import type {Hud, OverlayShape, PlanPointer} from './types.ts';

export class StairTool extends BaseTool {
    readonly id = 'stair';
    readonly builds = true;
    readonly shows = 'storey';
    #newId: Id = '';
    #at: Pt | null = null;
    #rotation = 0;
    #mirrored = false;
    #width: number | undefined;
    /** typed, of a stair that is one rectangle */
    #length: number | undefined;
    /** turned by hand: then it stays as it is, whatever is above it */
    #turned = false;
    /** the shape that has headroom where the straight one has none; only as long as no shape was chosen */
    #shape: StairPreset | null = null;
    #down: PlanPointer | null = null;
    #scene: SnapScene | null = null;
    #held: Held | undefined;
    #words: Word[] = [];
    #guides: OverlayShape[] = [];

    protected override start(): void {
        this.#rotation = 0;
        this.#mirrored = false;
        this.#width = undefined;
        this.#length = undefined;
        this.#turned = false;
        this.#shape = null;
    }
    protected override reset(): void {
        this.#at = null;
        this.#down = null;
        this.#scene = null;
        this.#held = undefined;
        this.#guides = [];
        this.#words = [];
    }

    get now(): {preset: StairPreset} {
        return {preset: (this.options as {preset?: StairPreset} | undefined)?.preset ?? this.#shape ?? 'straight'};
    }

    #make(p: Pt): Stair {
        const preset = stairPreset(this.now.preset) ?? stairPreset('straight')!;
        const rise = floorToFloor(this.editor.store.doc, this.levelId), width = this.#width ?? preset.width;
        const plain = (segments: Stair['segments'], steps?: number): Stair => ({
            id: this.#newId, levelId: this.levelId, x: p.x, y: p.y, rotation: this.#rotation, preset: preset.id, width, style: 'closed',
            segments: this.#mirrored ? mirrorSegments(segments) : segments, railing: 'both', treads: {material: 'parquet'}, ...(steps ? {steps} : {}),
        });
        const stair = (segments: Stair['segments'], steps?: number): Stair => {
            const s = plain(segments, steps), strip = this.#length !== undefined && s.preset === 'winder-ends' ? stairStrip(s) : null;
            return strip ? {...s, ...stripStair(resizeStrip(strip, 'length', this.#length!, -1)), x: p.x, y: p.y} : s;
        };
        // a form whose usual step count is not its best here (a spiral) starts with the better one, not with a hint to change it
        const first = stair(preset.segments(rise, width)), better = betterStepsFor(first, rise);
        return better === null ? first : stair(preset.segments(rise, width, better), better);
    }

    move(e: PlanPointer): void {
        this.last = e;
        this.#update();
    }

    #update(): void {
        const e = this.last;
        if (!e) return;
        if (!this.live.on) {
            this.reset();
            this.#newId = newId('stair');
            this.#scene = buildScene(this.editor.store.doc, this.levelId, {walls: 'faces', boxes: true});
            this.live.begin(t('tool.stair.step'));
        }
        if (this.#down && this.#at) {
            // pulled: up is where the pointer goes
            if (movedPx(this.#down, e) > TUNE.drag * 3) {
                const a = angleOf(sub(e.p, this.#at)) + 90, step = this.free(e) ? 1 : 45;
                this.#rotation = ((Math.round(a / step) * step) % 360 + 360) % 360;
                this.#turned = true;
            }
        } else {
            this.#settle(e);
            const was = this.#shape;
            if (!this.#turned && !this.#stands()) this.#seekPlace(e);
            if (this.#shape !== was) this.editor.emit('tool');
        }
        if (!this.#at) return;
        const stair = this.#make(this.#at!);
        this.live.preview(d => {
            d.stairs[stair.id] = {...stair, x: Math.round(stair.x * 1e4) / 1e4, y: Math.round(stair.y * 1e4) / 1e4};
        });
    }

    #settle(e: PlanPointer): void {
        const s = this.#make({x: 0, y: 0}), box = boundsOf(stairLayoutOf(this.editor.store.doc, s).outline.map(p => rotate(p, -this.#rotation)));
        if (!box) return;
        // it hangs on the pointer by its first step; its sides look for walls
        const m = rotate({x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2}, this.#rotation);
        const snap = snapBox(this.#scene!, {id: '', p: add(e.p, m), w: box.maxX - box.minX, d: box.maxY - box.minY, rotation: this.#rotation},
            {pxPerM: e.pxPerM, grid: this.grid, off: this.free(e), held: this.#held});
        this.#held = snap.held;
        this.#words = snap.words;
        this.#guides = snap.guides;
        this.#at = sub(this.#inRoom(e.p, snap.p, box), m);
    }
    #stands(): boolean {
        return this.#entryFree() && this.#hasHeadroom();
    }
    /** One gets on at the long side: that must not be the one at the wall. */
    #entryFree(): boolean {
        const s = this.#at && this.now.preset === 'winder-ends' ? this.#make(this.#at) : null, strip = s && stairStrip(s);
        if (!s || !strip) return true;
        const doc = this.editor.store.doc, middle = add(strip.start, rotate({x: 0, y: -strip.length / 2}, strip.rotation));
        const room = onLevel(doc.rooms, this.levelId).find(r => pointInPolygon(middle, r.polygon));
        return !room || pointInPolygon(add(s, rotate({x: 0, y: 0.4}, s.rotation)), room.polygon);
    }
    #hasHeadroom(): boolean {
        const height = this.#at && stairHeadroom(this.editor.store.doc, this.#make(this.#at))?.height;
        return typeof height !== 'number' || height >= STAIR.headroom - 5e-3;
    }
    /** Under a slope, or with its foot at a wall, it turns so that one can walk up it: another way up first, then round a corner. Nothing helps: as it was. */
    #seekPlace(e: PlanPointer): void {
        const was = {rotation: this.#rotation, mirrored: this.#mirrored, shape: this.#shape};
        const chosen = (this.options as {preset?: StairPreset} | undefined)?.preset !== undefined;
        const shapes: [StairPreset | null, boolean][] = chosen ? [[null, was.mirrored]] : [[null, was.mirrored], ['quarter-winder', false], ['quarter-winder', true]];
        for (const [shape, mirrored] of shapes) for (const by of [0, 90, 270, 180]) {
            this.#shape = shape;
            this.#mirrored = mirrored;
            this.#rotation = (was.rotation + by) % 360;
            this.#held = undefined;
            this.#settle(e);
            if (this.#stands()) return;
        }
        this.#rotation = was.rotation;
        this.#mirrored = was.mirrored;
        this.#shape = was.shape;
        this.#held = undefined;
        this.#settle(e);
    }

    /** Pointed at a room it stays in that room, if it fits at all: nobody wants a stair through a wall. */
    #inRoom(p: Pt, c: Pt, box: Bounds): Pt {
        if (this.last && this.free(this.last)) return c;
        const room = onLevel(this.editor.store.doc.rooms, this.levelId).find(r => pointInPolygon(p, r.polygon)), b = room && boundsOf(room.polygon);
        if (!b || this.#rotation % 90) return c;
        const lying = this.#rotation % 180 !== 0, w = (lying ? box.maxY - box.minY : box.maxX - box.minX) / 2, d = (lying ? box.maxX - box.minX : box.maxY - box.minY) / 2;
        const keep = (v: number, lo: number, hi: number, half: number) => hi - lo < 2 * half ? v : Math.min(hi - half, Math.max(lo + half, v));
        return {x: keep(c.x, b.minX, b.maxX, w), y: keep(c.y, b.minY, b.maxY, d)};
    }

    down(e: PlanPointer): void {
        if (e.button !== 0) return;
        this.last = e;
        this.#update();
        this.#down = e;
    }
    up(e: PlanPointer): void {
        if (!this.#down) return;
        this.last = e;
        this.#update();
        this.#place();
    }
    #place(): void {
        if (!this.live.on) return;
        const id = this.#newId;
        this.live.commit();
        this.reset();
        this.editor.setTool('select');
        this.editor.store.select([{kind: 'stair', id}]);
    }

    key(e: KeyboardEvent): boolean {
        if (e.ctrlKey || e.metaKey) return false;
        const k = e.key.toLowerCase();
        if (k === 'r' || k === 'f') this.#turned = true;
        if (k === 'r') this.#rotation = ((this.#rotation + (e.shiftKey ? -90 : 90)) % 360 + 360) % 360;
        else if (k === 'f') this.#mirrored = !this.#mirrored;
        else if (k === 'enter') {
            this.#place();
            return true;
        } else return false;
        this.#held = undefined;
        this.#update();
        return true;
    }

    override hud(): Hud | null {
        if (!this.#at) return null;
        const s = this.#make(this.#at), rise = floorToFloor(this.editor.store.doc, this.levelId), n = stairRises(rise);
        const cm = (rise / n * 100).toLocaleString(language(), {maximumFractionDigits: 1});
        return {
            fields: [
                ...(s.preset === 'winder-ends' ? [{id: 'length', label: t('hud.length'), value: stairStrip(s)?.length ?? 0, unit: 'm' as const, fixed: this.#length !== undefined}] : []),
                {id: 'width', label: t('hud.width'), value: s.width, unit: 'm', fixed: this.#width !== undefined},
                {id: 'rotation', label: t('hud.rotation'), value: this.#rotation, unit: '°'},
            ],
            note: notes(tx(stairPreset(s.preset)!.name), t('tool.stair.steps', {n, cm}), ...this.#words.map(say)),
            set: (id, v) => {
                if (id === 'width') this.#width = Math.min(3, Math.max(0.4, v));
                else if (id === 'length') this.#length = v;
                else {
                    this.#rotation = ((v % 360) + 360) % 360;
                    this.#turned = true;
                }
                this.#update();
            },
        };
    }
    override overlay(): OverlayShape[] {
        if (!this.#down || !this.#at || !this.last) return this.#guides;
        return dist(this.#at, this.last.p) > 0.1 ? [{type: 'line', points: [this.#at, this.last.p], dash: true, style: 'accent'}] : [];
    }
}
