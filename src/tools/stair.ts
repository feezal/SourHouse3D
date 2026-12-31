// Stairs: the whole one hangs on the pointer. A click sets it down; pulling before letting go says where it goes up.
import {rotate, sub, boundsOf, dist, add, pointInPolygon, type Bounds} from '../geom/vec.ts';
import {angleOfReach, clearOf, fitReach, FOLDING, isFolding, newFolding, reachFor, resizeHatch, type HatchPlace} from '../geom/folding-stair.ts';
import {betterStepsFor, mirrorSegments, resizeStrip, STAIR, stairHeadroom, stairLayoutOf, stairPreset, stairRises, stairStrip, stripStair} from '../geom/stairs.ts';
import {roofCover} from '../geom/roof.ts';
import {language, t, tx} from '../i18n/index.ts';
import {floorToFloor, levelAbove, levelOf, newId, onLevel} from '../model/doc.ts';
import type {Id, Pt, Stair, StairPreset} from '../model/types.ts';
import {BaseTool, atHeight, movedPx, notes, say} from './base.ts';
import {freeSpace} from './item.ts';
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
    /** a folding one, by its hatch: that is what hangs on the pointer */
    #hatch: HatchPlace | null = null;
    /** typed */
    #reach: number | undefined;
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
        this.#reach = undefined;
        this.#turned = false;
        this.#shape = null;
    }
    protected override reset(): void {
        this.#at = null;
        this.#hatch = null;
        this.#down = null;
        this.#scene = null;
        this.#held = undefined;
        this.#guides = [];
        this.#words = [];
    }

    get now(): {preset: StairPreset} {
        return {preset: (this.options as {preset?: StairPreset} | undefined)?.preset ?? this.#shape ?? 'straight'};
    }

    get #folds(): boolean {
        return isFolding(this.now);
    }
    #make(p: Pt): Stair {
        if (this.#folds && this.#hatch) return newFolding(this.#newId, this.levelId, this.#hatch);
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
        if (this.#folds) this.#hang(e);
        else if (this.#down && this.#at) {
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

    /** The hatch hangs on the pointer, at the ceiling: in the middle between two near walls, along the way through the room, with its foot where there is floor. */
    #hang(e: PlanPointer): void {
        const {doc} = this.editor.store, clear = clearOf(doc, this.levelId), scene = this.#scene!, free = this.free(e);
        const p = atHeight(e, (levelOf(doc, this.levelId)?.elevation ?? 0) + clear);
        const base: HatchPlace = {
            c: p, rotation: this.#rotation, length: this.#length ?? FOLDING.length, width: this.#width ?? FOLDING.width, reach: this.#reach === undefined ? reachFor(FOLDING.angle, clear) : fitReach(this.#reach, clear),
        };
        if (this.#down && this.#hatch) {
            // pulled: the ladder comes down where the pointer goes
            if (movedPx(this.#down, e) > TUNE.drag * 3) {
                const a = angleOf(sub(p, this.#hatch.c)) - 90, step = free ? 1 : 45;
                this.#rotation = ((Math.round(a / step) * step) % 360 + 360) % 360;
                this.#turned = true;
            }
            this.#hatch = {...this.#hatch, rotation: this.#rotation};
            return;
        }
        const room = onLevel(doc.rooms, this.levelId).find(r => pointInPolygon(p, r.polygon));
        const place = (rotation: number): {q: HatchPlace; held: Held; words: Word[]; guides: OverlayShape[]} => {
            const q = {...base, rotation}, snap = snapBox(scene, {id: '', p, w: q.width, d: q.length, rotation}, {pxPerM: e.pxPerM, grid: this.grid, off: free, held: this.#held}), words = [...snap.words];
            const out = {q: {...q, c: snap.p}, held: snap.held, words, guides: [...snap.guides]};
            if (free) return out;
            // a hallway: between its two walls there is a middle, and that is where a hatch belongs
            const sides = freeSpace(scene, {w: 0, d: 0, rotation}, snap.p, 1.6);
            for (const axis of [0, 1]) {
                const d = rotate(axis ? {x: 0, y: 1} : {x: 1, y: 0}, rotation), away = (s: number) => sides.find(f => (f.b.x - f.a.x) * d.x * s + (f.b.y - f.a.y) * d.y * s > 0.99 * dist(f.a, f.b));
                const a = away(1), b = away(-1);
                if (!a || !b || dist(a.b, b.b) < (axis ? q.length : q.width)) continue;
                const mid = {x: (a.b.x + b.b.x) / 2, y: (a.b.y + b.b.y) / 2};
                if (dist(mid, snap.p) * e.pxPerM > TUNE.guide * 2) continue;
                const by = (mid.x - out.q.c.x) * d.x + (mid.y - out.q.c.y) * d.y;
                out.q.c = add(out.q.c, {x: d.x * by, y: d.y * by});
                if (!words.includes('centred')) words.push('centred');
                out.guides.push({type: 'line', points: [a.b, b.b], dash: true, style: 'guide'});
            }
            return out;
        };
        // how well it hangs there: ladder and exit in the room, height to stand up in above, along the room rather than across
        const above = levelAbove(doc, this.levelId), cover = above && roofCover(doc, above.id);
        const score = (q: HatchPlace): number => {
            const up = rotate({x: 0, y: -1}, q.rotation), side = rotate({x: 1, y: 0}, q.rotation), at = (d: number, s: number): Pt => add(q.c, {x: up.x * d + side.x * s, y: up.y * d + side.y * s});
            const foot = q.length / 2 - q.reach, inside = (d: number): number => (!room || [-0.24, 0.24].every(s => pointInPolygon(at(d, s), room.polygon)) ? 1 : 0);
            const top = cover?.at(at(q.length / 2 + 0.2, 0)) ?? null, high = top === null || !above ? 1 : Math.min(1, Math.max(0, (top - above.elevation) / FOLDING.headroom));
            const hatch = [-1, 1].every(k => [-1, 1].every(s => !room || pointInPolygon(at(k * (q.length / 2 - 0.02), s * (q.width / 2 - 0.02)), room.polygon))) ? 1 : 0;
            return 4 * hatch + 3 * inside(foot) + inside(foot - 0.5) + 3 * high;
        };
        let best = place(this.#rotation);
        if (!this.#turned) {
            const most = score(best.q), others = [0, 90, 180, 270].map(k => (scene.frame + k) % 360).filter(r => Math.abs(r - this.#rotation) > 0.01).map(place);
            const win = others.toSorted((a, b) => score(b.q) - score(a.q))[0];
            if (win && score(win.q) > most + 0.3) best = win;
        }
        this.#hatch = best.q;
        this.#rotation = best.q.rotation;
        this.#held = best.held;
        this.#words = best.words;
        this.#guides = best.guides;
        this.#at = best.q.c;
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
        // the ladder of a folding one comes down from the other end
        else if (k === 'f' && this.#folds) this.#rotation = (this.#rotation + 180) % 360;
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
        if (this.#hatch) {
            const q = this.#hatch, clear = clearOf(this.editor.store.doc, this.levelId), angle = Math.round(angleOfReach(q.reach, clear));
            return {
                fields: [
                    {id: 'length', label: t('hud.length'), value: q.length, unit: 'm', fixed: this.#length !== undefined},
                    {id: 'width', label: t('hud.width'), value: q.width, unit: 'm', fixed: this.#width !== undefined},
                    {id: 'rotation', label: t('hud.rotation'), value: this.#rotation, unit: '°'},
                ],
                note: notes(tx(stairPreset('folding')!.name), t('tool.stair.ladder', {angle}), ...this.#words.map(say)),
                set: (id, v) => {
                    if (id === 'rotation') {
                        this.#rotation = ((v % 360) + 360) % 360;
                        this.#turned = true;
                    } else if (id === 'length') this.#length = resizeHatch(q, 'length', v, 0).length;
                    else this.#width = resizeHatch(q, 'width', v, 0).width;
                    this.#update();
                },
            };
        }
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
        if (!this.#down || !this.#at || !this.last || this.#hatch) return this.#guides;
        return dist(this.#at, this.last.p) > 0.1 ? [{type: 'line', points: [this.#at, this.last.p], dash: true, style: 'accent'}] : [];
    }
}
