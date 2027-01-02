// The surfaces of the house as things that can be painted: what each one wears, and which ones are meant when several things are selected.
import {CHEEK_FINISH, STEP_FINISH, WALL_FINISH, capFinishOf} from '../../geom/garden-looks.ts';
import {wallCap, wallStyle} from '../../geom/garden-walls.ts';
import {BARRIER_DEFAULTS, RAMP_SIDES} from '../../geom/outside.ts';
import {itemType, slotsOf} from '../../catalog/index.ts';
import {builtAs, windowPart} from '../../geom/dormer-windows.ts';
import {HATCH_WHITE, hatchOf, isFolding} from '../../geom/folding-stair.ts';
import {levelRooms, roomsOfGraph} from '../../geom/rooms.ts';
import type {LevelRooms} from '../../geom/rooms.ts';
import {add, leftOf, mul, pointInPolygon} from '../../geom/vec.ts';
import {hangs} from '../../geom/hanging.ts';
import {overRoof} from '../../geom/roofline.ts';
import {levelGraph} from '../../geom/walls.ts';
import {finishLook, finishParams, materialDef} from '../../materials/index.ts';
import type {MaterialUse} from '../../materials/types.ts';
import {blockCoats, coatOf, dormerFrameCoat, fasciaCoat, openingCoats, openingSet, paintShutter, railingCoat, roofWindowCoat, shutterCoat} from '../coats.ts';
import {DEFAULTS, onLevel} from '../doc.ts';
import type {Barrier, Dormer, DormerWindow, EntityKind, EntityRef, Finish, Guard, HomeDoc, Id, Room, Wall} from '../types.ts';
import {axisAt, axisLength, axisSegments, outerSide, plainWalls} from './lines.ts';

/** What a railing at a terrace wears. */
export const guardFinish = (g: Guard | undefined): Finish => g?.finish ?? (g?.kind === 'parapet' ? DEFAULTS.wallOutside : BARRIER_DEFAULTS[g?.kind === 'glass' ? 'glass' : 'railing'].finish);

/** The slabs or the wood on a garden wall are a surface of their own; its cap stones are of the wall's stone. */
const onCap = (b: Barrier, part: string | undefined): boolean => b.kind === 'wall' && !!part?.startsWith('cap') && (wallCap(b) === 'stone' || wallCap(b) === 'wood');

type Side = 'left' | 'right';
const SIDES = ['left', 'right'] as const;

const outsides = new WeakMap<LevelRooms, Map<Id, Side | null>>();
/** Which side of a wall is outdoors, looked up: it is asked for every wall with every colour that is tried. */
export function outsideOf(doc: HomeDoc, w: Wall): Side | null {
    const key = levelRooms(doc, w.levelId);
    let all = outsides.get(key);
    if (!all) {
        const walls = plainWalls(doc, w.levelId), segments = axisSegments(walls);
        outsides.set(key, (all = new Map(walls.map(x => [x.id, outerSide(walls, x, segments)]))));
    }
    return all.get(w.id) ?? null;
}

/** what is painted of a dormer's window is all of it */
const WINDOW_PARTS = ['frame', 'leaf', 'glass', 'handle', 'shutter'];
/** the boards at the eaves and verges of a dormer */
const EDGES = ['trim', 'fascia'];
/** The windows of a dormer a part means: `frame` the one that goes by the dormer's id, `frame:w2` the one of that id, `frame:*` all of them. */
function windowsMeant(x: Dormer, part: string): DormerWindow[] {
    const {id} = windowPart(part), all = [...(x.window ? [x.window] : []), ...(x.moreWindows ?? [])];
    if (id === '*') return all;
    const one = all.find(w => w.id === id);
    return one ? [one] : id === undefined ? all.slice(0, 1) : [];
}

/** What a surface wears now, for the eyedropper. */
export function finishAt(doc: HomeDoc, ref: EntityRef): Finish | null {
    const r = builtAs(ref), part = r.part ?? '';
    switch (r.kind) {
        case 'wall': {
            const w = doc.walls[r.id], own = part === 'left' ? w?.finishLeft : part === 'right' ? w?.finishRight : w?.finishTop;
            // unpainted it looks as it is built: plaster where no room is
            const room = w && (part === 'left' || part === 'right') ? (hangs(w) && overRoof(doc, w, part) ? -1 : levelRooms(doc, w.levelId).sides.get(r.id)?.[part]) : 0;
            return own ?? {...((room ?? 0) < 0 ? DEFAULTS.wallOutside : DEFAULTS.wallInside)};
        }
        case 'room': if (part === 'guard' && doc.rooms[r.id]?.terrace) return guardFinish(doc.rooms[r.id]!.terrace!.guard);
            return (part === 'ceiling' ? doc.rooms[r.id]?.ceiling : doc.rooms[r.id]?.floor) ?? null;
        case 'roof': if (part === 'fascia' && doc.roofs[r.id]) return fasciaCoat(doc.roofs[r.id]!);
            return (part === 'lining' ? doc.roofs[r.id]?.lining : doc.roofs[r.id]?.covering) ?? null;
        case 'zone': return (part === 'border' && doc.zones[r.id]?.border ? doc.zones[r.id]!.border!.finish : part === 'basin' && doc.zones[r.id]?.basin ? doc.zones[r.id]!.basin!.lining ?? (doc.zones[r.id]!.kind === 'pool' ? {material: 'tiles-mosaic', color: '#5fa3b5'} : {material: 'soil', color: '#4a4437'}) : part === 'sides' && doc.zones[r.id]?.slope ? doc.zones[r.id]!.slope!.sides ?? RAMP_SIDES : doc.zones[r.id]?.finish) ?? null;
        case 'barrier': { const b = doc.barriers[r.id]; return b?.kind === 'wall' ? (onCap(b, part) ? capFinishOf(b) : b.finish ?? WALL_FINISH[wallStyle(b)]) : b?.finish ?? null; }
        case 'item': {
            const i = doc.items[r.id], type = i && itemType(i.type), slots = type && slotsOf(type, i.params), slot = slots?.find(s => s.id === part) ?? slots?.[0];
            return (slot && i?.finishes?.[slot.id]) ?? slot?.finish ?? null;
        }
        case 'stair': {
            const s = doc.stairs[r.id];
            if (s && part === 'railing') return railingCoat(s);
            if (s && isFolding(s)) {
                if (part === 'lid' || part === 'frame') return s.hatch?.[part] ?? {...HATCH_WHITE};
                if (part === 'fittings') return null;
                if (part === 'guard' || part === 'handrail') return s.railingColor ? railingCoat(s) : null;
            }
            if (s?.garden) return part === 'risers' ? s.risers ?? STEP_FINISH[s.garden].risers : part === 'structure' ? s.structure ?? CHEEK_FINISH : s.treads;
            return (part === 'risers' ? s?.risers : part === 'structure' ? s?.structure : undefined) ?? s?.treads ?? null;
        }
        case 'dormer': {
            const x = doc.dormers[r.id], win = x && windowsMeant(x, part)[0], what = windowPart(part).part;
            if (win && what === 'shutter') return win.shutter ? shutterCoat(win.shutter) : null;
            if (win && WINDOW_PARTS.includes(what)) return dormerFrameCoat(win);
            if (x && EDGES.includes(part)) return fasciaCoat({...doc.roofs[x.roofId], ...(x.fasciaColor ? {fasciaColor: x.fasciaColor} : {})});
            return (part === 'cheeks' ? doc.dormers[r.id]?.cheeks : doc.dormers[r.id]?.covering) ?? null;
        }
        case 'opening': {
            const o = doc.openings[r.id];
            if (!o || o.type === 'passage') return null;
            if (o.type === 'window-blocks') return part === 'frame' ? blockCoats(o).joints : part === 'glass' || part === '' ? blockCoats(o).glass : null;
            if (part === 'shutter') return o.shutter ? shutterCoat(o.shutter) : null;
            const {frame, leaf, handle} = openingCoats(o);
            return part === 'handle' ? handle : part === 'leaf' || (part === '' && o.kind === 'door') ? leaf : frame;
        }
        case 'roofWindow': return doc.roofWindows[r.id] ? roofWindowCoat(doc.roofWindows[r.id]!) : null;
        default: return null;
    }
}

/** Puts a finish on one surface. false: there is nothing to paint. */
export function paintSurface(d: HomeDoc, ref: EntityRef, f: Finish): boolean {
    const r = builtAs(ref), part = r.part ?? '', own = (): Finish => structuredClone(f);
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
            if (part === 'guard' && x.terrace) {
                x.terrace.guard = {kind: 'railing', ...x.terrace.guard, finish: own()};
                return true;
            }
            if (part === 'slab') return false;
            x[part === 'ceiling' ? 'ceiling' : 'floor'] = own();
            return true;
        }
        case 'roof': {
            const x = d.roofs[r.id];
            if (!x) return false;
            if (part === 'fascia' || part === 'gutter') x.fasciaColor = coatOf(f, 'fascia');
            else x[part === 'lining' ? 'lining' : 'covering'] = own();
            return true;
        }
        case 'zone': case 'barrier': {
            const x = r.kind === 'zone' ? d.zones[r.id] : d.barriers[r.id];
            if (x && part === 'border' && 'border' in x && x.border) x.border.finish = own();
            else if (x && part === 'basin' && 'basin' in x && x.basin) x.basin.lining = own();
            else if (x && part === 'sides' && 'slope' in x && x.slope) x.slope.sides = own();
            else if (x && 'points' in x && onCap(x, part)) x.capFinish = own();
            else if (x) x.finish = own();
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
            if (isFolding(s)) {
                if (part === 'fittings') return false;
                if (part === 'lid' || part === 'frame') {
                    s.hatch = {...hatchOf(s), [part]: own()};
                    return true;
                }
            }
            if (part === 'railing' || (isFolding(s) && (part === 'guard' || part === 'handrail'))) s.railingColor = coatOf(f, 'railing');
            else s[part === 'risers' ? 'risers' : part === 'structure' ? 'structure' : 'treads'] = own();
            return true;
        }
        case 'dormer': {
            const x = d.dormers[r.id];
            if (!x) return false;
            const wins = windowsMeant(x, part), what = windowPart(part).part;
            if (what === 'shutter') {
                const all = wins.flatMap(w => w.shutter ?? []);
                for (const s of all) paintShutter(s, f);
                return all.length > 0;
            }
            if (WINDOW_PARTS.includes(what)) {
                for (const w of wins) w.frameColor = coatOf(f, 'window');
                return wins.length > 0;
            }
            if (EDGES.includes(part)) x.fasciaColor = coatOf(f, 'fascia');
            else if (part === 'inside') {
                // the inside of a dormer is the roof's lining
                const roof = d.roofs[x.roofId];
                if (!roof) return false;
                roof.lining = own();
            } else x[part === 'cheeks' || part === 'front' ? 'cheeks' : 'covering'] = own();
            return true;
        }
        case 'opening': {
            const o = d.openings[r.id];
            if (!o) return false;
            if (o.type === 'window-blocks') {
                // mortar and glass have a colour and nothing else
                if (part !== 'frame' && part !== 'glass' && part !== '') return false;
                o.blocks = {...o.blocks, [part === 'frame' ? 'joints' : 'color']: finishLook(f).color};
                return true;
            }
            const set = openingSet(o.type);
            if (part === 'handle') o.handleColor = coatOf(f, 'handle');
            else if (part === 'shutter') {
                if (!o.shutter) return false;
                paintShutter(o.shutter, f);
            } else if (part === 'leaf' || (part === '' && o.kind === 'door')) o.leafColor = coatOf(f, set);
            else {
                // sashes that look like their frame go on doing so: a window that was brought along has a colour for each
                const now = openingCoats(o);
                if (o.kind === 'window' && JSON.stringify(now.leaf) === JSON.stringify(now.frame)) delete o.leafColor;
                o.frameColor = coatOf(f, set);
            }
            return true;
        }
        case 'roofWindow': {
            const x = d.roofWindows[r.id];
            if (!x) return false;
            x.frameColor = coatOf(f, 'roof-window');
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

/** Where along a wall one looks at what lies in front of it. An odd number, off the middle, where partitions like to stand. */
const PLACES = Array.from({length: 9}, (_, i) => (i + 0.55) / 9.1);
/**
 * The wall faces that look into these rooms. A long wall has one finish however many rooms it passes: it goes with the one it
 * passes for longest, and with several rooms that are meant together as soon as no other room has more of it.
 */
export function facesOfRooms(doc: HomeDoc, rooms: readonly Room[]): EntityRef[] {
    const mine = new Set(rooms.map(r => r.id)), out: EntityRef[] = [];
    for (const levelId of new Set(rooms.map(r => r.levelId))) {
        const all = onLevel(doc.rooms, levelId);
        for (const w of onLevel(doc.walls, levelId)) {
            const length = axisLength(w), at = PLACES.map(k => axisAt(w, length * k));
            for (const part of SIDES) {
                if (hangs(w) && overRoof(doc, w, part)) continue;
                const s = (part === 'left' ? 1 : -1) * (w.thickness / 2 + 0.08);
                let own = 0;
                const others = new Map<Id, number>();
                for (const {p, d} of at) {
                    const q = add(p, mul(leftOf(d), s)), here = all.filter(r => pointInPolygon(q, r.polygon));
                    if (here.some(r => mine.has(r.id))) own++;
                    else for (const r of here) others.set(r.id, (others.get(r.id) ?? 0) + 1);
                }
                if (own > 0 && own >= Math.max(0, ...others.values())) out.push({kind: 'wall', id: w.id, part});
            }
        }
    }
    return out;
}

/** One row of finishes for what is selected: the surfaces that take what is chosen there. */
export interface Surface {
    id: 'chosen' | 'both' | 'inside' | 'outside' | 'walls' | 'floor' | 'ceiling';
    use: MaterialUse;
    /** each one once, `part` says which side */
    refs: EntityRef[];
    /** things these belong to, of the `total` selected ones of that kind */
    kind: EntityKind;
    count: number;
    total: number;
}

const faceKey = (r: EntityRef): string => `${r.id} ${r.part}`;
const once = (refs: readonly EntityRef[]): EntityRef[] => [...new Map(refs.map(r => [faceKey(r), r])).values()];

/**
 * The surfaces of the walls and rooms that are selected, the most likely one first. Walls: the faces that were clicked in 3D (`from`), else
 * both sides, so that no wall stays as it was; then one side at a time. With rooms among them it is the walls around these rooms, on
 * the side that looks into them, and both sides of the walls that stand elsewhere.
 */
export function surfacesOf(doc: HomeDoc, sel: readonly EntityRef[]): Surface[] {
    const wallRefs = sel.filter(r => r.kind === 'wall' && doc.walls[r.id]), rooms = sel.flatMap(r => (r.kind === 'room' && doc.rooms[r.id]) || []);
    const out: Surface[] = [];
    const add = (id: Surface['id'], use: MaterialUse, refs: readonly EntityRef[], kind: EntityKind, total: number): void => {
        const all = once(refs);
        if (all.length) out.push({id, use, refs: all, kind, count: new Set(all.map(r => r.id)).size, total});
    };
    const sides = (r: EntityRef): EntityRef[] => SIDES.map(part => ({kind: 'wall', id: r.id, part}));
    const both = wallRefs.flatMap(sides), out3d = both.filter(r => outsideOf(doc, doc.walls[r.id]!) === r.part), n = wallRefs.length;
    const chosen = wallRefs.flatMap((r): EntityRef[] => (r.from ? [{kind: 'wall', id: r.id, part: r.from}] : sides(r)));
    if (rooms.length) {
        const around = facesOfRooms(doc, rooms), there = new Set(around.map(r => r.id)), walls = [...around, ...chosen.filter(r => !there.has(r.id))];
        add('walls', 'wall', walls, 'wall', new Set(walls.map(r => r.id)).size);
        add('floor', 'floor', rooms.map(r => ({kind: 'room', id: r.id, part: 'floor'})), 'room', rooms.length);
        add('ceiling', 'ceiling', rooms.map(r => ({kind: 'room', id: r.id, part: 'ceiling'})), 'room', rooms.length);
    } else if (wallRefs.some(r => r.from)) add('chosen', 'wall', chosen, 'wall', n);
    add('both', 'wall', both, 'wall', n);
    if (out3d.length) {
        if (!rooms.length) add('inside', 'wall', both.filter(r => !out3d.includes(r)), 'wall', n);
        add('outside', 'facade', out3d, 'wall', n);
    }
    return out;
}

/** What was changed of a finish while the rest of it stayed; a member that is there but undefined was taken away. */
export type FinishPatch = {[K in keyof Finish]?: Finish[K] | undefined};

export function patchFinish(f: Finish, patch: FinishPatch): Finish {
    const next = {...f, ...patch, ...(patch.params ? {params: {...f.params, ...patch.params}} : {})} as Finish;
    for (const k of Object.keys(next) as (keyof Finish)[]) if (next[k] === undefined) delete next[k];
    return next;
}

export interface SharedFinish {
    /** what they agree on; undefined when not even the material is the same */
    finish: Finish | undefined;
    /** what differs: 'material', 'color', 'rotation', the ids of parameters; empty: all look alike */
    differs: ReadonlySet<string>;
}
/** What several surfaces wear, as far as it is the same. */
export function sharedFinish(list: readonly Finish[]): SharedFinish {
    const first = list[0];
    if (!first || list.some(f => f.material !== first.material)) return {finish: undefined, differs: new Set(first ? ['material'] : [])};
    const differs = new Set<string>(), finish: Finish = {material: first.material}, def = materialDef(first.material);
    const color = (f: Finish) => (f.color ?? def.color).toLowerCase();
    if (list.some(f => color(f) !== color(first))) differs.add('color');
    else if (first.color !== undefined) finish.color = first.color;
    if (list.some(f => (f.rotation ?? 0) !== (first.rotation ?? 0))) differs.add('rotation');
    else if (first.rotation !== undefined) finish.rotation = first.rotation;
    const params = list.map(f => finishParams(f));
    for (const k of Object.keys(params[0]!)) if (params.some(p => p[k] !== params[0]![k])) differs.add(k);
    const same = Object.entries(first.params ?? {}).filter(([k]) => !differs.has(k));
    if (same.length) finish.params = Object.fromEntries(same);
    return {finish, differs};
}
export const wearing = (doc: HomeDoc, refs: readonly EntityRef[]): Finish[] => refs.map(r => finishAt(doc, r)).filter(f => f !== null);

/**
 * Paints surfaces of a draft. With a `patch` only that is changed where the material is `f`'s already, so that what they differ in stays
 * different until somebody changes it; `before` is the document the draft was made from.
 */
export function paintAll(draft: HomeDoc, before: HomeDoc, refs: readonly EntityRef[], f: Finish, patch?: FinishPatch): void {
    for (const r of refs) {
        const own = patch && finishAt(before, r);
        paintSurface(draft, r, own && own.material === f.material ? patchFinish(own, patch) : f);
    }
}
