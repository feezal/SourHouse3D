// Stairs that came from outside as a model, a piece of furniture, and what makes a stair of ours of them. geom/stair-model.ts reads the mesh.
// Nothing is changed unasked: whoever converts gets told what became different.
import {itemType} from '../../catalog/index.ts';
import {readStair, type NoStair, type ReadStair} from '../../geom/stair-model.ts';
import {STAIR, stairLayoutOf} from '../../geom/stairs.ts';
import {add, boundsOf, r4, rotate} from '../../geom/vec.ts';
import {coatOf} from '../coats.ts';
import {floorToFloor, levelAbove, newId} from '../doc.ts';
import type {EntityRef, Finish, HomeDoc, Id, Item, Stair} from '../types.ts';

/** An imported stair, known by the hole it cuts, or by its name. */
export function isModelStair(item: Item | undefined): boolean {
    const type = item && itemType(item.type);
    if (!type || (!type.hole && !item.type.startsWith('asset:'))) return false;
    // a stair lift, a stair gate and the light of a staircase are no stairs
    return !!type.hole || (item.h > 0.3 && item.w > 0.4 && item.d > 0.4 && /^(?:\S+ )?(?:\S*treppe|stairs?|staircase|stairway|steps)\b/i.test(type.name.de));
}

/** A copy, also of what lies in a draft. */
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** What became different, in metres. */
export type Told =
    /** it reaches the floor above now, exactly */
    | {what: 'floor'; from: number; to: number}
    /** it ends lower or higher than the floor above and keeps its height */
    | {what: 'short'; rise: number; floor: number}
    /** its outline is not as large as the model's */
    | {what: 'size'; from: [number, number]; to: [number, number]}
    /** the steps in the bends lie a little differently */
    | {what: 'steps'};
export type Why = NoStair
    /** its model has not been read yet, or is missing */
    | 'model'
    /** it does not stand on the floor of its storey: a stair of ours does */
    | 'raised'
    | 'locked';
export interface ModelStair {
    item: Id;
    /** what it becomes, in its own look */
    stair: Stair;
    told: Told[];
    /** recognised so well that it may be converted together with others */
    sure: boolean;
}

/** Surfaces nobody sees: Sweet Home 3D hides parts of a model by making them all but transparent. */
const unseen = (f: Finish | undefined): boolean => f?.material === 'glass' && Number(f.params?.['opacity'] ?? 1) <= 0.06;
const shapes = new WeakMap<Item, {type: unknown; floor: number | undefined; shape: ReadStair | NoStair | 'model'}>();
function shapeOf(item: Item, floor: number | undefined): ReadStair | NoStair | 'model' {
    const type = itemType(item.type), known = shapes.get(item);
    if (known && known.type === type && known.floor === floor) return known.shape;
    const parts = type?.build({w: item.w, d: item.d, h: item.h}, item.params ?? {}).filter(p => !unseen(item.finishes?.[p.slot])) ?? [];
    const shape = parts.length ? readStair(parts, {mirrored: item.mirrored === true, floor}) : 'model';
    if (Object.isFrozen(item)) shapes.set(item, {type, floor, shape});
    return shape;
}

/** The stair an imported model stands for, or why there is none. */
export function modelStair(doc: HomeDoc, id: Id): ModelStair | Why {
    const item = doc.items[id];
    if (!item || !isModelStair(item)) return 'treads';
    if (item.locked) return 'locked';
    if (Math.abs(item.elevation) > 0.05) return 'raised';
    const floor = levelAbove(doc, item.levelId) ? r4(floorToFloor(doc, item.levelId)) : undefined, m = shapeOf(item, floor);
    if (typeof m === 'string') return m;
    const p = add(rotate(m, item.rotation), item), fine = (v: number) => Math.round(v * 1e5) / 1e5;
    // with as many steps as it has it reaches the floor above, each a little higher or lower: then that is what it was meant for
    const arrives = floor !== undefined && Math.abs(m.rise - floor) <= 0.2 * floor && floor / m.steps < STAIR.riseMax + 0.02 && floor / m.steps > 0.1;
    const look = (slot: string | undefined): Finish | undefined => {
        const f = slot === undefined ? undefined : item.finishes?.[slot] ?? itemType(item.type)?.slots.find(s => s.id === slot)?.finish;
        return f && plain(f);
    };
    const treads = look(m.slots.treads) ?? {material: 'paint'}, structure = look(m.slots.structure), risers = look(m.slots.risers), rail = look(m.slots.railing);
    const stair: Stair = {
        id: item.id, levelId: item.levelId, x: fine(p.x), y: fine(p.y), rotation: r4((((m.rotation + item.rotation) % 360) + 360) % 360), preset: m.preset, segments: m.segments, width: m.width,
        steps: m.steps, ...(arrives ? {} : {rise: m.rise}), style: m.style, railing: m.railing, treads,
        ...(risers && m.style !== 'open' && !(m.style === 'solid' && m.slots.risers === m.slots.structure) ? {risers} : {}), ...(structure ? {structure} : {}),
        ...(rail && m.railing !== 'none' ? {railingColor: coatOf(rail, 'railing')} : {}), ...(m.handrail ? {handrail: true} : {}), ...(m.barGap ? {barGap: m.barGap} : {}),
        ...(item.name ? {name: item.name} : {}), ...(item.hidden ? {hidden: true} : {}), ...(item.props ? {props: plain(item.props)} : {}),
    };
    const told: Told[] = [];
    if (arrives && Math.abs(m.rise - floor) > 0.01) told.push({what: 'floor', from: m.rise, to: floor});
    if (!arrives && floor !== undefined) told.push({what: 'short', rise: m.rise, floor});
    const own = boundsOf(stairLayoutOf(doc, {...stair, x: m.x, y: m.y, rotation: m.rotation}).outline)!, size = (b: typeof own): [number, number] => [r4(b.maxX - b.minX), r4(b.maxY - b.minY)];
    const [a, b] = [size(m.body), size(own)];
    if (Math.abs(a[0] - b[0]) > 0.02 || Math.abs(a[1] - b[1]) > 0.02) told.push({what: 'size', from: a, to: b});
    if (m.off > 0.1) told.push({what: 'steps'});
    return {item: id, stair, told, sure: m.sure};
}

/** Named after a stair, but the cupboard under it or its lift: nothing to climb, and too low to lead up a storey. */
export const besideStair = (doc: HomeDoc, item: Item): boolean => item.h < 1.8 && isModelStair(item) && ['treads', 'raised'].includes(modelStair(doc, item.id) as string);

/** All imported stairs that can be converted with confidence. */
export const modelStairs = (doc: HomeDoc): ModelStair[] => Object.values(doc.items).flatMap(i => {
    if (!isModelStair(i)) return [];
    const m = modelStair(doc, i.id);
    return typeof m === 'string' || !m.sure ? [] : [m];
});

// ---- the look of one stair for another --------------------------------------------------------------------------------

type Look = Pick<Stair, 'style' | 'railing' | 'treads' | 'risers' | 'structure' | 'railingColor' | 'handrail' | 'barGap'>;
const inner = (s: Stair): 'left' | 'right' | null => {
    const t = s.segments.find(q => q.type === 'turn');
    return t?.type === 'turn' ? (t.angle < 0 ? 'left' : 'right') : null;
};
/** On which side the railing goes: where it is, that is a matter of the place and not of the look; else on the same side of the bend. */
function railingLike(from: Stair, own: Stair): Stair['railing'] {
    if (from.railing === 'none' || from.railing === 'both') return from.railing;
    if (own.railing === 'left' || own.railing === 'right') return own.railing;
    const [a, b] = [inner(from), inner(own)];
    return a && b ? (from.railing === a ? b : b === 'left' ? 'right' : 'left') : from.railing;
}
/** How it is built, its finishes and its railing; not its form, size or place. */
export function wear(own: Stair, from: Stair): void {
    const {style, treads, risers, structure, railingColor, handrail, barGap} = plain(from);
    const look: Partial<Look> = {railing: railingLike(from, own), style, treads};
    for (const k of ['risers', 'structure', 'railingColor', 'handrail', 'barGap'] as const) delete own[k];
    Object.assign(own, look, risers ? {risers} : {}, structure ? {structure} : {}, railingColor ? {railingColor} : {}, handrail ? {handrail} : {}, barGap ? {barGap} : {});
}
/** The stair whose look is asked for: one of ours, or what an imported one would become. */
export function stairBehind(doc: HomeDoc, ref: Pick<EntityRef, 'kind' | 'id'>): Stair | null {
    if (ref.kind === 'stair') return doc.stairs[ref.id] ?? null;
    const m = ref.kind === 'item' ? modelStair(doc, ref.id) : 'treads';
    return typeof m === 'string' ? null : m.stair;
}
/** Whose look another stair can take: all others, ours first. */
export const stairLooks = (doc: HomeDoc, but?: Id): EntityRef[] => [
    ...Object.values(doc.stairs).filter(s => s.id !== but).map((s): EntityRef => ({kind: 'stair', id: s.id})),
    ...Object.values(doc.items).filter(i => i.id !== but && isModelStair(i) && stairBehind(doc, {kind: 'item', id: i.id})).map((i): EntityRef => ({kind: 'item', id: i.id})),
];
/** With exactly one stair of ours in the house the others are likely meant to look like it. */
export function usualLook(doc: HomeDoc): EntityRef | null {
    const own = Object.keys(doc.stairs);
    return own.length === 1 ? {kind: 'stair', id: own[0]!} : null;
}
export function takeStairLook(draft: HomeDoc, id: Id, from: Pick<EntityRef, 'kind' | 'id'>): void {
    const own = draft.stairs[id], other = stairBehind(draft, from);
    if (own && other && !own.locked) wear(own, other);
}

// ---- converting -------------------------------------------------------------------------------------------------------

export interface StairChoice { item: Id; /** whose look it gets; without: its own */ like?: Pick<EntityRef, 'kind' | 'id'> | null | undefined }
export interface Converted { from: Item; to: EntityRef; told: Told[] }
/** Puts stairs of ours where the models were. Its hole follows from the stair, the one of the model goes with it. */
export function stairsFromModels(draft: HomeDoc, list: readonly StairChoice[]): Converted[] {
    // looks are read first: one stair may be the pattern of another and be converted itself
    const ready = list.flatMap(({item, like}) => {
        const m = modelStair(draft, item), pattern = like && like.id !== item ? stairBehind(draft, like) : null;
        if (typeof m === 'string') return [];
        const stair = {...m.stair, id: newId('stair')};
        if (pattern) wear(stair, pattern);
        return [{from: plain(draft.items[item]!), stair, told: m.told}];
    });
    return ready.map(({from, stair, told}) => {
        delete draft.items[from.id];
        draft.stairs[stair.id] = stair;
        return {from, to: {kind: 'stair', id: stair.id}, told};
    });
}
/** The models back as they were, where nobody has removed the stairs since. */
export function modelsBack(draft: HomeDoc, list: readonly Converted[]): void {
    for (const {from, to} of list) {
        if (!draft.stairs[to.id] || draft.items[from.id] || !draft.levels.some(l => l.id === from.levelId)) continue;
        delete draft.stairs[to.id];
        draft.items[from.id] = plain(from);
    }
}
