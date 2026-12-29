// Colour and material: the thing under the pointer wears the finish before one clicks. Shift: the whole room. I: take one up.
import {itemType} from '../catalog/index.ts';
import {roomsOfGraph} from '../geom/rooms.ts';
import {area, pointInPolygon} from '../geom/vec.ts';
import {levelGraph} from '../geom/walls.ts';
import {t} from '../i18n/index.ts';
import {materialDef} from '../materials/index.ts';
import {DEFAULTS, onLevel} from '../model/doc.ts';
import type {EntityRef, Finish, HomeDoc, Id} from '../model/types.ts';
import {BaseTool, notes} from './base.ts';
import type {Hud, PlanPointer} from './types.ts';

const same = (a: EntityRef | null, b: EntityRef | null): boolean => a?.kind === b?.kind && a?.id === b?.id && a?.part === b?.part;

/** What a surface wears now, for the eyedropper. */
export function finishAt(doc: HomeDoc, r: EntityRef): Finish | null {
    const part = r.part ?? '';
    switch (r.kind) {
        case 'wall': {
            const w = doc.walls[r.id];
            return (part === 'left' ? w?.finishLeft : part === 'right' ? w?.finishRight : w?.finishTop) ?? {...DEFAULTS.wallInside};
        }
        case 'room': return (part === 'ceiling' ? doc.rooms[r.id]?.ceiling : doc.rooms[r.id]?.floor) ?? null;
        case 'roof': return (part === 'lining' ? doc.roofs[r.id]?.lining : doc.roofs[r.id]?.covering) ?? null;
        case 'zone': return doc.zones[r.id]?.finish ?? null;
        case 'barrier': return doc.barriers[r.id]?.finish ?? null;
        case 'item': {
            const i = doc.items[r.id], slots = i && itemType(i.type)?.slots, slot = slots?.find(s => s.id === part) ?? slots?.[0];
            return (slot && i?.finishes?.[slot.id]) ?? slot?.finish ?? null;
        }
        case 'stair': {
            const s = doc.stairs[r.id];
            return (part === 'risers' ? s?.risers : part === 'structure' ? s?.structure : undefined) ?? s?.treads ?? null;
        }
        case 'dormer': return (part === 'cheeks' ? doc.dormers[r.id]?.cheeks : doc.dormers[r.id]?.covering) ?? null;
        case 'opening': {
            const o = doc.openings[r.id], color = part === 'handle' ? o?.handleColor : part === 'leaf' ? o?.leafColor : o?.frameColor;
            return color ? {material: 'paint', color} : null;
        }
        default: return null;
    }
}

/** Puts a finish on one surface. false: there is nothing to paint. */
export function paintSurface(d: HomeDoc, r: EntityRef, f: Finish): boolean {
    const part = r.part ?? '', own = (): Finish => structuredClone(f);
    switch (r.kind) {
        case 'wall': {
            const w = d.walls[r.id];
            if (!w) return false;
            w[part === 'left' ? 'finishLeft' : part === 'right' ? 'finishRight' : 'finishTop'] = own();
            return true;
        }
        case 'room': {
            const x = d.rooms[r.id];
            if (!x) return false;
            x[part === 'ceiling' ? 'ceiling' : 'floor'] = own();
            return true;
        }
        case 'roof': {
            const x = d.roofs[r.id];
            if (!x) return false;
            if (part === 'fascia' || part === 'gutter') {
                if (!f.color) return false;
                x.fasciaColor = f.color;
            } else x[part === 'lining' ? 'lining' : 'covering'] = own();
            return true;
        }
        case 'zone': case 'barrier': {
            const x = r.kind === 'zone' ? d.zones[r.id] : d.barriers[r.id];
            if (x) x.finish = own();
            return x !== undefined;
        }
        case 'item': {
            const i = d.items[r.id], slots = i && itemType(i.type)?.slots, slot = slots?.find(s => s.id === part) ?? slots?.[0];
            if (!i || !slot) return false;
            i.finishes = {...i.finishes, [slot.id]: own()};
            return true;
        }
        case 'stair': {
            const s = d.stairs[r.id];
            if (!s) return false;
            if (part === 'railing') {
                if (!f.color) return false;
                s.railingColor = f.color;
            } else s[part === 'risers' ? 'risers' : part === 'structure' ? 'structure' : 'treads'] = own();
            return true;
        }
        case 'dormer': {
            const x = d.dormers[r.id];
            if (!x) return false;
            if (['frame', 'leaf', 'glass', 'handle', 'shutter'].includes(part)) {
                // its window knows a colour only, like every window
                if (!x.window || !f.color) return false;
                x.window.frameColor = f.color;
            } else if (part === 'inside') {
                // the inside of a dormer is the roof's lining
                const roof = d.roofs[x.roofId];
                if (!roof) return false;
                roof.lining = own();
            } else x[part === 'cheeks' || part === 'front' ? 'cheeks' : 'covering'] = own();
            return true;
        }
        case 'opening': {
            // doors and windows know colours only
            const o = d.openings[r.id];
            if (!o || !f.color) return false;
            if (part === 'handle') o.handleColor = f.color;
            else if (part === 'shutter') {
                if (!o.shutter) return false;
                o.shutter.color = f.color;
            } else if (part === 'leaf' || (part === '' && o.kind === 'door')) o.leafColor = f.color;
            else o.frameColor = f.color;
            return true;
        }
        case 'roofWindow': {
            const x = d.roofWindows[r.id];
            if (!x || !f.color) return false;
            x.frameColor = f.color;
            return true;
        }
        default: return false;
    }
}

/** Shift: all walls that look into the same room, the whole facade for an outer face, the floors of the storey for a floor. */
export function wholeRoom(doc: HomeDoc, levelId: Id, r: EntityRef): EntityRef[] {
    if (r.kind === 'room') return onLevel(doc.rooms, doc.rooms[r.id]?.levelId ?? levelId).filter(x => x.auto).map(x => ({...r, id: x.id}));
    if (r.kind !== 'wall' || (r.part !== 'left' && r.part !== 'right')) return [r];
    const {sides} = roomsOfGraph(levelGraph(doc, doc.walls[r.id]?.levelId ?? levelId)), room = sides.get(r.id)?.[r.part];
    if (room === undefined) return [r];
    const out: EntityRef[] = [];
    for (const [id, s] of sides) {
        // walls that stand free in the garden belong to no facade
        if (room < 0 && s.left < 0 && s.right < 0) continue;
        for (const part of ['left', 'right'] as const) if (s[part] === room) out.push({kind: 'wall', id, part});
    }
    return out.some(x => x.id === r.id) ? out : [r];
}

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
        if (e.button === 0) this.move(e);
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
