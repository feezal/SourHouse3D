// Doors and windows ride along the walls: the real one is shown while it is being placed, with its distances to both sides.
import {openingDefaults, openingSpecs} from '../geom/openings.ts';
import {roofCover} from '../geom/roof.ts';
import {isCellar, levelOf, newId, onLevel, windowInDormer} from '../model/doc.ts';
import type {DormerWindow, EntityRef, HomeDoc, Id, Opening, OpeningType, Pt, Wall} from '../model/types.ts';
import {add, cross, dist, dot, leftOf, len, lerp, mul, nearestOnSegment, norm, pointInPolygon, r4, sub} from '../geom/vec.ts';
import {t, tx} from '../i18n/index.ts';
import {BaseTool, aim, endNames, notes, say} from './base.ts';
import {groundLevel} from '../geom/outside.ts';
import {outerSide, plainWalls} from './commands.ts';
import {addWindow, movesUp} from '../model/commands/index.ts';
import {type DormerFace, type Spot, MOST_WINDOWS, dormerFace, dormerWindows, spotFor} from '../geom/dormer-windows.ts';
import {frontFields, frontMarks, frontUnder, frontWays, frontWindows} from './front.ts';
import {buildScene, snapValue, type Mark, type SnapScene, type Word} from './snap.ts';
import {TUNE} from './tuning.ts';
import type {Hud, OverlayShape, PlanPointer} from './types.ts';

type Size = Omit<Opening, 'id' | 'wallId' | 'pos' | 'type'>;

/** The part of a wall's axis between the faces of what it ends at: from there one measures. */
export function clearSpan(scene: SnapScene, w: Wall): [number, number] {
    const o = scene.outlines.get(w.id), l = dist(w.a, w.b);
    if (!o || w.sagitta) return [0, o?.length ?? l];
    const d = norm(sub(w.b, w.a));
    const at = (p: Pt | undefined, otherwise: number) => p ? dot(sub(p, w.a), d) : otherwise;
    let s0 = Math.max(0, at(o.left[0], 0), at(o.right[0], 0)), s1 = Math.min(l, at(o.left.at(-1), l), at(o.right.at(-1), l));
    // T: a wall that ends in this one's end, or a through wall there
    for (const q of scene.outlines.values()) {
        if (q === o || q.wall.sagitta || Math.abs(cross(norm(sub(q.wall.b, q.wall.a)), d)) < 0.1) continue;
        const cut = q.wall.thickness / 2 / Math.abs(cross(norm(sub(q.wall.b, q.wall.a)), d));
        for (const [end, near] of [[w.a, 0], [w.b, l]] as const) {
            if (nearestOnSegment(end, q.wall.a, q.wall.b).d > 0.003) continue;
            if (near === 0) s0 = Math.max(s0, cut);
            else s1 = Math.min(s1, l - cut);
        }
    }
    return s1 > s0 ? [s0, s1] : [0, l];
}

/** The wall nearest to p within `reach` metres, and where along its axis. */
export function wallAt(scene: SnapScene, p: Pt, reach: number, only?: Id): {wall: Wall; pos: number; d: Pt; side: number} | null {
    let best: {wall: Wall; pos: number; d: Pt; side: number} | null = null, bestD = Infinity;
    for (const o of scene.outlines.values()) {
        if (only && o.wall.id !== only) continue;
        let pos = 0;
        for (let i = 0; i + 1 < o.axis.length; i++) {
            const a = o.axis[i]!, b = o.axis[i + 1]!, n = nearestOnSegment(p, a, b);
            const away = Math.max(0, n.d - o.wall.thickness / 2);
            if (away <= reach && n.d < bestD) {
                const d = norm(sub(b, a));
                bestD = n.d;
                best = {wall: o.wall, pos: pos + n.t * dist(a, b), d, side: dot(sub(p, n.p), leftOf(d)) >= 0 ? 1 : -1};
            }
            pos += dist(a, b);
        }
    }
    return best;
}

export function pointOn(scene: SnapScene, w: Wall, pos: number): {p: Pt; d: Pt} {
    const axis = scene.outlines.get(w.id)?.axis ?? [w.a, w.b];
    let left = pos;
    for (let i = 0; i + 1 < axis.length; i++) {
        const a = axis[i]!, b = axis[i + 1]!, l = dist(a, b);
        if (left <= l || i + 2 === axis.length) return {p: lerp(a, b, l > 0 ? left / l : 0), d: norm(sub(b, a))};
        left -= l;
    }
    return {p: w.a, d: {x: 1, y: 0}};
}

/** Where an opening likes to sit in its wall: the middle, equal gaps, over the ones below, round distances from the corner. */
export function openingMarks(scene: SnapScene, wall: Wall, width: number, others: readonly Opening[], below: readonly Pt[]): Mark[] {
    const marks = rowMarks(clearSpan(scene, wall), width, others.map(o => [o.pos - o.width / 2, o.pos + o.width / 2])), h = width / 2;
    const d = norm(sub(wall.b, wall.a));
    if (!wall.sagitta) {
        for (const q of below) {
            const v = sub(q, wall.a);
            if (Math.abs(cross(d, v)) < 0.6) marks.push({at: dot(v, d), word: 'window', rank: 1, from: q});
        }
    }
    return marks.filter(m => m.at >= h - 1e-6 && m.at <= len(sub(wall.b, wall.a)) - h + 1e-6 || wall.sagitta);
}
/** The same between two corners, with what is taken there already: also for the front of a dormer. */
export function rowMarks([s0, s1]: readonly [number, number], width: number, others: readonly (readonly [number, number])[]): Mark[] {
    const h = width / 2, marks: Mark[] = [{at: (s0 + s1) / 2, word: 'middle', rank: 1}, {at: s0 + h, word: 'corner'}, {at: s1 - h, word: 'corner'}];
    const taken = others.toSorted((a, b) => a[0] - b[0]);
    const edges = [s0, ...taken.flat(), s1];
    for (let i = 0; i + 1 < edges.length; i += 2) {
        const a = edges[i]!, b = edges[i + 1]!;
        if (taken.length && b - a > width) marks.push({at: (a + b) / 2, word: 'centred', rank: 1});
        // the same pier as the neighbouring one
        if (i >= 2) marks.push({at: a + (edges[i - 1]! - edges[i - 2]!) + h, word: 'gap', rank: 1});
        if (i + 3 < edges.length) marks.push({at: b - (edges[i + 3]! - edges[i + 2]!) - h, word: 'gap', rank: 1});
    }
    // as far from this corner as the other one from the other corner
    if (taken.length) {
        marks.push({at: s0 + (s1 - taken.at(-1)![1]) + h, word: 'gap', rank: 1}, {at: s1 - (taken[0]![0] - s0) - h, word: 'gap', rank: 1});
    }
    return marks;
}

/** Under a slope: the outermost places where an opening still has its full height. */
export function headroomMarks(doc: HomeDoc, wall: Wall, size: {width: number; height: number; sill: number}): Mark[] {
    const level = levelOf(doc, wall.levelId), cover = roofCover(doc, wall.levelId), l = dist(wall.a, wall.b);
    if (!level || wall.sagitta || wall.toRoof === false || !cover.cells.length || l < size.width) return [];
    const need = level.elevation + size.sill + size.height, d = norm(sub(wall.b, wall.a)), n = mul(leftOf(d), wall.thickness / 2 - 1e-3);
    const faces = [n, mul(n, -1)].map(s => cover.profile(add(wall.a, s), add(wall.b, s)));
    // a hair inside, so that rounding does not cut it
    const HAIR = 1e-3, h = size.width / 2;
    const clear = (pos: number): boolean => faces.every(spans => spans.every(s => {
        const u0 = Math.max(s.t0 * l, pos - h), u1 = Math.min(s.t1 * l, pos + h);
        if (u1 - u0 < 1e-6) return true;
        const z = (u: number) => s.z0 + (s.z1 - s.z0) * (u / l - s.t0) / (s.t1 - s.t0);
        return Math.min(z(u0), z(u1)) >= need;
    }));
    return faces.flat().flatMap(s => {
        if ((s.z0 < need) === (s.z1 < need)) return [];
        const u = l * (s.t0 + (s.t1 - s.t0) * (need - s.z0) / (s.z1 - s.z0));
        const at = s.z1 > s.z0 ? u + h + HAIR : u - h - HAIR;
        return at >= h && at <= l - h && clear(at) ? [{at, word: 'headroom' as const, rank: 0}] : [];
    });
}

/** The openings of the storey below and above, as points on the plan. */
export function otherStoreysOpenings(tool: {editor: BaseTool['editor']}, levelId: Id): Pt[] {
    const doc = tool.editor.store.doc, i = doc.levels.findIndex(l => l.id === levelId);
    const near = new Set([doc.levels[i - 1]?.id, doc.levels[i + 1]?.id]);
    return Object.values(doc.openings).flatMap(o => {
        const w = doc.walls[o.wallId];
        return w && near.has(w.levelId) && !w.sagitta ? [add(w.a, mul(norm(sub(w.b, w.a)), o.pos))] : [];
    });
}

/** An outer wall's openings open into the house; between two rooms it is as wished. True: to the wall's right side. */
export function inwards(doc: HomeDoc, wall: Wall, wish: boolean): boolean {
    const outer = outerSide(plainWalls(doc, wall.levelId), wall);
    return outer === null ? wish : outer === 'left';
}

/** Round distances count from the nearer corner. */
export const roundFrom = (pos: number, s0: number, s1: number, width: number): number => pos - s0 <= s1 - pos ? s0 + width / 2 : s1 - width / 2;

/** Keeps `pos` inside the wall and out of the others. Null when it does not fit there. */
export function fitPos(pos: number, width: number, length: number, others: readonly Opening[]): number | null {
    if (width > length) return null;
    const p = Math.min(length - width / 2, Math.max(width / 2, pos));
    return others.some(o => Math.abs(o.pos - p) < (o.width + width) / 2 - 1e-4) ? null : p;
}

/** The kinds one runs through with D. */
const KINDS: readonly OpeningType[] = ['door', 'door-front', 'window', 'terrace', 'passage', 'door-double', 'door-sliding', 'door-glass', 'terrace-sliding', 'window-fixed', 'window-round', 'window-blocks', 'door-garage'];
/** What the front of a dormer takes. */
const inDormers = (type: OpeningType): boolean => openingSpecs[type].kind === 'window' && type !== 'window-round' && type !== 'window-blocks';

/** What one most likely wants in this wall: a door between rooms; outside the front door first, then windows. */
export function likelyKind(doc: HomeDoc, wall: Wall, at?: {pos: number; d: Pt}): OpeningType {
    // an outer wall has a room on both sides where a porch stands against it
    if (at && !wall.sagitta) {
        const p = add(wall.a, mul(at.d, at.pos)), n = mul(leftOf(at.d), wall.thickness / 2 + 0.05), rooms = onLevel(doc.rooms, wall.levelId).filter(r => r.auto);
        if ([add(p, n), sub(p, n)].every(q => rooms.some(r => pointInPolygon(q, r.polygon)))) return 'door';
    }
    if (outerSide(plainWalls(doc, wall.levelId), wall) === null) return 'door';
    return groundLevel(doc)?.id === wall.levelId && !Object.values(doc.openings).some(o => o.type === 'door-front') ? 'door-front' : 'window';
}

/** the type, and whatever else the new one shall have */
export type OpeningOptions = Partial<Omit<Opening, 'id' | 'wallId' | 'pos'>>;

export class OpeningTool extends BaseTool {
    readonly id = 'opening';
    readonly onRoofs = true;
    readonly builds = true;
    readonly shows = 'storey';
    #newId: Id = '';
    #scene: SnapScene | null = null;
    #below: Pt[] = [];
    #at: {wall: Wall; pos: number; d: Pt; side: number} | null = null;
    /** instead of a wall: the front of a dormer. `spot`: null where nothing has room; `share`: all its windows move together for this one */
    #front: {face: DormerFace; at: number; spot: Spot | null; share: boolean} | null = null;
    #made: EntityRef | null = null;
    /** the house without the one that hangs on the pointer */
    #base: HomeDoc | null = null;
    #held: string | null = null;
    #word: Word | null = null;
    #from: Pt | null = null;
    #width: number | undefined;
    #typed: {left?: number; right?: number} = {};
    /** F and Shift+F against what the pointer suggests */
    #flip = {hinge: false, side: false};
    /** as long as no kind was chosen, the wall says which */
    #likely: OpeningType = 'door';

    get #type(): OpeningType {
        const type = (this.options as OpeningOptions | undefined)?.type;
        return type && type in openingSpecs ? type : this.#likely;
    }
    /** nothing before it has met a wall: until then no kind is decided */
    get now(): OpeningOptions | undefined {
        return this.options !== undefined ? this.options as OpeningOptions : this.#at || this.#front ? {type: this.#type} : undefined;
    }
    get #size(): Size {
        const {type: _type, ...size} = {...openingDefaults(this.#type), ...this.#cellar(), ...(this.options as OpeningOptions | undefined)};
        return {...size, width: this.#width ?? size.width};
    }

    /** Down in the ground a window is low and sits right under the ceiling, or its light shaft would be a pit. */
    #cellar(): Partial<Size> {
        const {doc, levelId} = this.editor.store, level = doc.levels.find(l => l.id === levelId), blocks = this.#type === 'window-blocks';
        if (!level || !(blocks || this.#type === 'window') || !isCellar(doc, level)) return {};
        return blocks ? {sill: Math.max(0.9, Math.round((level.height - 0.2 - openingSpecs['window-blocks'].height) * 100) / 100)} : {width: 1, height: 0.6, sill: Math.max(0.9, Math.round((level.height - 0.8) * 100) / 100)};
    }

    protected override start(): void {
        this.#flip = {hinge: false, side: false};
        this.#width = undefined;
        this.#begin();
    }
    protected override reset(): void {
        this.#scene = null;
        this.#at = null;
        this.#front = null;
        this.#made = null;
        this.#held = null;
        this.#word = null;
        this.#typed = {};
    }
    #begin(): void {
        this.reset();
        this.#newId = newId('opening');
        this.#below = otherStoreysOpenings({editor: this.editor}, this.levelId);
    }

    move(e: PlanPointer): void {
        const was = this.now?.type;
        this.last = e;
        this.#update();
        if (this.now?.type !== was) this.editor.emit('tool');
    }

    #others(wallId: Id): Opening[] {
        return Object.values(this.editor.store.doc.openings).filter(o => o.wallId === wallId && o.id !== this.#newId);
    }

    #update(): void {
        const e = this.last;
        if (!e) return;
        if (!this.#scene || !this.live.on) this.#scene = buildScene(this.editor.store.doc, this.levelId, {walls: 'faces', below: false});
        const hit = e.hit?.kind === 'wall' && e.view === '3d' ? e.hit.id : undefined;
        const p = aim(e);
        const typed = this.#typed.left !== undefined || this.#typed.right !== undefined, reach = TUNE.openingCatch / e.pxPerM;
        if (!this.live.on) this.#base = this.editor.store.doc;
        const base = this.#base ?? this.editor.store.doc, near = typed && !this.#front ? null : wallAt(this.#scene, p, reach);
        const front = typed ? this.#front && {face: this.#front.face, at: this.#front.at} : frontUnder(base, this.levelId, e, this.editor.settings.showRoof ? reach : 0, near ? dist(pointOn(this.#scene, near.wall, near.pos).p, p) : Infinity);
        if (front) return this.#inFront(front.face, front.at, base, e, typed);
        this.#front = null;
        const at = wallAt(this.#scene, p, reach, typed ? this.#at?.wall.id : hit) ?? (typed ? this.#at : null);
        // the one that hangs on the pointer does not count
        if (at && !typed) this.#likely = likelyKind({...this.editor.store.doc, openings: Object.fromEntries(Object.entries(this.editor.store.doc.openings).filter(([id]) => id !== this.#newId))}, at.wall, at);
        const size = this.#size;
        if (!at) {
            this.live.cancel();
            this.#at = null;
            this.#word = null;
            return;
        }
        const others = this.#others(at.wall.id);
        const length = this.#scene.outlines.get(at.wall.id)?.length ?? dist(at.wall.a, at.wall.b);
        const [s0, s1] = clearSpan(this.#scene, at.wall);
        let pos: number;
        this.#from = null;
        if (this.#typed.left !== undefined) pos = s0 + this.#typed.left + size.width / 2;
        else if (this.#typed.right !== undefined) pos = s1 - this.#typed.right - size.width / 2;
        else {
            const marks = [...openingMarks(this.#scene, at.wall, size.width, others, this.#below), ...headroomMarks(this.editor.store.doc, at.wall, size)];
            const s = snapValue(at.pos, marks, {pxPerM: e.pxPerM, grid: this.grid, off: this.free(e), held: this.#held, origin: roundFrom(at.pos, s0, s1, size.width)});
            pos = s.v;
            this.#held = s.key;
            this.#word = s.word;
            this.#from = s.mark?.from ?? null;
        }
        const fit = fitPos(pos, size.width, length, others);
        if (fit === null) {
            this.live.cancel();
            this.#at = {...at, pos};
            this.#word = null;
            return;
        }
        this.#at = {...at, pos: fit};
        // the hinge is at the nearer corner; the leaf opens to the side the pointer is on
        const nearA = fit - s0 <= s1 - fit;
        const flipSide = inwards(this.editor.store.doc, at.wall, at.side < 0) !== this.#flip.side;
        const slides = this.#type === 'door-sliding';
        // a leaf that slides wants the longer piece of free wall
        const taken = others.map(o => [o.pos - o.width / 2, o.pos + o.width / 2] as const), left = fit - Math.max(s0, ...taken.filter(x => x[1] <= fit).map(x => x[1])), right = Math.min(s1, ...taken.filter(x => x[0] >= fit).map(x => x[0])) - fit;
        const flipHinge = (slides ? left > right + 1e-6 : nearA) !== this.#flip.hinge;
        const id = this.#newId;
        if (!this.live.on) this.live.begin(t('tool.opening.step'));
        this.live.preview(d => {
            d.openings[id] = {
                ...size, id, wallId: at.wall.id, type: this.#type, pos: Math.round(fit * 1e4) / 1e4,
                ...(flipHinge ? {flipHinge} : {}), ...(flipSide ? {flipSide} : {}),
            };
        });
    }

    /** The front of a dormer takes windows as a wall does: what is there stays, and where it is full of evenly spread ones they make room. */
    #inFront(face: DormerFace, pointer: number, base: HomeDoc, e: PlanPointer, typed: boolean): void {
        this.#at = null;
        if (!typed) this.#likely = 'window';
        const size = this.#size, h = face.dormer.width / 2, full = face.places.length >= MOST_WINDOWS || !inDormers(this.#type);
        // like the ones beside it, but for what was chosen or typed
        const chosen = this.options as OpeningOptions | undefined, last = dormerWindows(base.dormers[face.dormer.id]!).findLast(w => w.sill === undefined || w.sill + w.height <= face.under + 1e-6);
        const want = {width: this.#width ?? chosen?.width ?? last?.width ?? size.width, height: chosen?.height ?? last?.height ?? size.height, typed: this.#width !== undefined};
        // first how large it is here, then where it likes to be
        const probe = full ? null : spotFor(face, want, pointer), width = probe?.width ?? want.width;
        let at = pointer;
        if (this.#typed.left !== undefined) at = this.#typed.left - h + width / 2;
        else if (this.#typed.right !== undefined) at = h - this.#typed.right - width / 2;
        else if (probe) {
            const s = snapValue(pointer, frontMarks(face, width, probe.sill, probe.height, this.#below), {pxPerM: e.pxPerM, grid: this.grid, off: this.free(e), held: this.#held, origin: pointer < 0 ? width / 2 - h : h - width / 2});
            at = s.v;
            this.#held = s.key;
            this.#word = s.word;
            this.#from = s.mark?.from ?? null;
        }
        const spot = full ? null : spotFor(face, want, at) ?? probe, share = !spot && !full && !typed && movesUp(face.dormer);
        this.#front = {face, at: spot?.at ?? pointer, spot, share};
        if (!spot) this.#word = null;
        if (!spot && !share) return this.live.cancel();
        const {panes, frameColor, shutter} = chosen ?? {}, like = last ? {sashes: last.sashes, ...(last.panes ? {panes: last.panes} : {}), ...(last.frameColor ? {frameColor: last.frameColor} : {})} : {sashes: size.sashes ?? 1};
        const w = spot?.width ?? want.width, sashes = chosen?.sashes ?? Math.min(like.sashes, Math.max(1, Math.round(w / 0.5)));
        const made: Omit<DormerWindow, 'id' | 'at'> = {
            width: r4(share && last ? last.width : w), height: r4(share && last ? last.height : spot?.height ?? want.height), ...(last?.sill !== undefined && !chosen?.height ? {sill: last.sill} : {}), ...like, sashes, ...(panes ? {panes: [...panes]} : {}), ...(frameColor ? {frameColor} : {}), ...(shutter ? {shutter: {...shutter}} : {}),
        };
        if (!this.live.on) this.live.begin(t('tool.opening.step'));
        this.live.preview(d => { this.#made = addWindow(d.dormers[face.dormer.id]!, structuredClone(made), spot?.at); });
    }

    down(e: PlanPointer): void {
        if (e.button !== 0) return;
        this.last = e;
        this.#update();
    }
    up(e: PlanPointer): void {
        if (e.button === 0) this.#place(e.shift);
    }

    #place(more: boolean): void {
        if (!this.live.on) return;
        const ref: EntityRef = (this.#front && this.#made) || {kind: 'opening', id: this.#newId};
        this.live.commit();
        this.#begin();
        if (more) return;
        // set down like everything else: selected, its measures at hand
        this.editor.setTool('select');
        this.editor.store.select([ref]);
    }

    override cancel(): boolean {
        if (this.#typed.left === undefined && this.#typed.right === undefined) return false;
        this.#typed = {};
        this.#update();
        return true;
    }

    key(e: KeyboardEvent): boolean {
        if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey) {
            if (e.shiftKey) this.#flip.side = !this.#flip.side;
            else this.#flip.hinge = !this.#flip.hinge;
            this.#update();
            return true;
        }
        if (e.key.toLowerCase() === 'd' && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const i = KINDS.indexOf(this.#type);
            this.options = {type: KINDS[(i + (e.shiftKey ? KINDS.length - 1 : 1)) % KINDS.length]!} satisfies OpeningOptions;
            this.#width = undefined;
            this.#update();
            this.editor.emit('tool');
            return true;
        }
        return false;
    }

    override hud(): Hud | null {
        const at = this.#at, f = this.#front;
        if (f) {
            const made = this.live.on && this.#made ? windowInDormer(this.editor.store.doc, this.#made.id)?.window : undefined, wide = made?.width ?? f.spot?.width ?? this.#size.width;
            return {
                fields: [...(f.spot ? frontFields(f.face, f.at, wide, this.last, this.#typed) : []), {id: 'width', label: t('hud.width'), value: wide, unit: 'm', fixed: this.#width !== undefined}],
                note: notes(tx(openingSpecs[this.#type].name), f.share ? t('tool.opening.share') : f.spot ? say(this.#word) : t(inDormers(this.#type) ? 'tool.opening.full' : 'tool.opening.dormer')),
                set: this.#set, done: () => this.#place(false),
            };
        }
        if (!at || !this.#scene) return null;
        const [s0, s1] = clearSpan(this.#scene, at.wall), w = this.#size.width;
        const left = at.pos - w / 2 - s0, right = s1 - at.pos - w / 2;
        const names = endNames(at.d, this.last), one = {id: 'left', label: t('hud.inside', {end: names.start}), value: left}, two = {id: 'right', label: t('hud.inside', {end: names.end}), value: right};
        const fields = [
            ...(names.first ? [one, two] : [two, one]),
            {id: 'width', label: t('hud.width'), value: w},
        ].map(f => ({...f, unit: 'm' as const, fixed: f.id === 'width' ? this.#width !== undefined : this.#typed[f.id as 'left' | 'right'] !== undefined}));
        return {
            fields, note: notes(tx(openingSpecs[this.#type].name), this.live.on ? say(this.#word) : t('tool.opening.full')),
            set: this.#set, done: () => this.#place(false),
        };
    }
    #set = (id: string, v: number): void => {
        if (id === 'width') this.#width = Math.max(0.1, v);
        else this.#typed = {[id]: v};
        this.#update();
    };

    override overlay(): OverlayShape[] {
        const at = this.#at, f = this.#front;
        if (f) {
            // as it is now, with the new one in it; heights count from the storey that is shown
            const {doc} = this.editor.store, face = dormerFace(doc, f.face.dormer.id) ?? f.face, up = face.floor - (levelOf(doc, this.levelId)?.elevation ?? 0);
            const h = this.#size.width / 2, on = (u: number, v: number) => add(add(face.mid, mul(face.right, Math.max(-face.half, Math.min(face.half, u)))), mul(face.out, v));
            if (!this.live.on) return [...frontWindows(face, up), {type: 'area', points: [on(f.at - h, 0), on(f.at + h, 0), on(f.at + h, -0.14), on(f.at - h, -0.14)], style: 'danger', elevation: up + face.under}];
            return [...frontWindows(face, up), ...(f.spot ? frontWays(face, f.at, f.spot.width, up + f.spot.sill) : [])];
        }
        if (!at || !this.#scene) return [];
        const [s0, s1] = clearSpan(this.#scene, at.wall), h = this.#size.width / 2;
        const side = mul(leftOf(at.d), at.side * at.wall.thickness / 2);
        const on = (pos: number) => add(pointOn(this.#scene!, at.wall, pos).p, side);
        const out: OverlayShape[] = [];
        if (!this.live.on) {
            const n = mul(leftOf(at.d), at.wall.thickness / 2), a = pointOn(this.#scene, at.wall, at.pos - h).p, b = pointOn(this.#scene, at.wall, at.pos + h).p;
            return [{type: 'area', points: [add(a, n), add(b, n), sub(b, n), sub(a, n)], style: 'danger'}];
        }
        for (const [a, b] of [[s0, at.pos - h], [at.pos + h, s1]] as const) {
            if (b - a > 0.02) out.push({type: 'dimension', a: on(a), b: on(b), offset: at.side * 0.35, style: 'measure'});
        }
        if (this.#from) out.push({type: 'line', points: [this.#from, on(at.pos)], dash: true, style: 'guide'}, {type: 'point', p: this.#from, mark: 'cross', style: 'guide'});
        return out;
    }

    override hint(): string {
        return notes(t('tool.opening.hint'));
    }
}
