// Today's garden next to the planned one. The document holds both: one as its zones, fences, plants and heights, the other in `asIs`. To look at
// today's garden they change places, so that every view and tool works on it. What is corrected there goes into the plan as well, as far as the
// plan had not changed it.
import {groundLevel} from '../../geom/terrain.ts';
import {levelRooms} from '../../geom/rooms.ts';
import {inHouse, mostlyInside} from '../../geom/zone-rings.ts';
import type {AsIs, EntityRef, HomeDoc, Id, Pt} from '../types.ts';

export const OUTSIDE_KINDS = [['zone', 'zones'], ['barrier', 'barriers'], ['stair', 'stairs'], ['item', 'items'], ['line', 'lines'], ['spot', 'spots'], ['landline', 'landlines']] as const;
export type OutsideKey = (typeof OUTSIDE_KINDS)[number][1];
type Outside = Pick<AsIs, OutsideKey>;
type Entity = {id: Id; name?: string; locked?: boolean; hidden?: boolean};
const KEYS = OUTSIDE_KINDS.map(k => k[1]);

/** What of a document lies outside on the ground: everything that is recorded, and nothing of the house. */
export function gardenOf(doc: HomeDoc): {out: Outside; rest: Outside} {
    const level = groundLevel(doc), rings = level ? levelRooms(doc, level.id).exteriors : [], off = (p: Pt): boolean => !inHouse(p, rings);
    const split = <T extends {id: Id}>(all: Record<Id, T>, ok: (e: T) => boolean): [Record<Id, T>, Record<Id, T>] => {
        const a: Record<Id, T> = {}, b: Record<Id, T> = {};
        for (const [id, e] of Object.entries(all)) (ok(e) ? a : b)[id] = e;
        return [a, b];
    };
    const here = (e: {levelId: Id}): boolean => e.levelId === level?.id;
    const zones = split(doc.zones, z => here(z) && !mostlyInside(z.polygon, rings)), barriers = split(doc.barriers, b => here(b) && b.points.some(off)), stairs = split(doc.stairs, s => here(s) && s.garden !== undefined);
    const items = split(doc.items, i => here(i) && off(i)), lines = split(doc.lines, l => here(l) && l.points.some(off));
    const pick = (i: 0 | 1): Outside => ({zones: zones[i], barriers: barriers[i], stairs: stairs[i], items: items[i], lines: lines[i], spots: i ? {} : {...doc.spots}, landlines: i ? {} : {...doc.landlines}});
    return {out: pick(0), rest: pick(1)};
}

/** Both states change places; the document keeps everything of the house. */
function swapped(doc: HomeDoc): HomeDoc {
    const {asIs} = doc;
    if (!asIs) return doc;
    const {out, rest} = gardenOf(doc), {taken, shows, groundElevation, ...there} = asIs, next = {...doc, site: {...doc.site, groundElevation}};
    for (const k of KEYS) Object.assign(next, {[k]: {...rest[k], ...there[k]}});
    next.asIs = {taken, ...(shows ? {} : {shows: true as const}), groundElevation: doc.site.groundElevation, ...out};
    return next;
}
const views = new WeakMap<HomeDoc, HomeDoc>();
function other(doc: HomeDoc): HomeDoc {
    if (!Object.isFrozen(doc)) return swapped(doc);
    let v = views.get(doc);
    if (!v) views.set(doc, v = swapped(doc));
    return v;
}
/** The document with the planned garden, whatever is on the screen: what is exported, counted and read to others. */
export const planOf = (doc: HomeDoc): HomeDoc => (doc.asIs?.shows ? other(doc) : doc);
/** The document with today's garden; null when none was recorded. */
export const asIsOf = (doc: HomeDoc): HomeDoc | null => (!doc.asIs ? null : doc.asIs.shows ? doc : other(doc));

const put = (d: HomeDoc, from: HomeDoc): void => {
    for (const k of KEYS) Object.assign(d, {[k]: from[k]});
    d.site.groundElevation = from.site.groundElevation;
    if (from.asIs) d.asIs = from.asIs; else delete d.asIs;
};
/** Today's garden is what is drawn now. One that was recorded before is replaced. `doc`: the document before the change, not a draft. */
export function recordAsIs(d: HomeDoc, doc: HomeDoc, taken = Date.now()): void {
    d.asIs = {taken, groundElevation: doc.site.groundElevation, ...gardenOf(doc).out};
}
export function dropAsIs(d: HomeDoc, doc: HomeDoc): void {
    put(d, planOf(doc));
    delete d.asIs;
}
export function showAsIs(d: HomeDoc, doc: HomeDoc, on: boolean): void {
    if (doc.asIs && on !== (doc.asIs.shows === true)) put(d, other(doc));
}
/** The step from one state to the other is no change of the garden: nothing goes along with it (app/boot.ts). */
export const changesPlaces = (draft: HomeDoc, before: HomeDoc): boolean => (draft.asIs?.shows === true) !== (before.asIs?.shows === true);

/** Equal in everything that is built: what it is called and whether it is locked does not count. */
export function alike(a: unknown, b: unknown, skip: ReadonlySet<string> = NAMES): boolean {
    if (a === b) return true;
    if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
    const [p, q] = [a, b] as [Record<string, unknown>, Record<string, unknown>], keys = new Set([...Object.keys(p), ...Object.keys(q)]);
    for (const k of keys) if (!skip.has(k) && !alike(p[k], q[k], NOTHING)) return false;
    return true;
}
const NOTHING: ReadonlySet<string> = new Set(), NAMES: ReadonlySet<string> = new Set(['name', 'locked', 'props']);

/** While today's garden is corrected: what the plan still has as it was takes the correction along. What the plan has changed stays as planned. */
export function carryCorrections(draft: HomeDoc, before: HomeDoc): void {
    const plan = draft.asIs;
    if (!plan?.shows || !before.asIs?.shows) return;
    for (const k of KEYS) {
        const now = draft[k] as Record<Id, Entity>, was = before[k] as Record<Id, Entity>, there = plan[k] as Record<Id, Entity>, old = before.asIs[k] as Record<Id, Entity>;
        if (now === was) continue;
        for (const id of new Set([...Object.keys(now), ...Object.keys(was)])) {
            if (now[id] === was[id]) continue;
            // new in today's garden: the plan keeps it, as it keeps everything nobody has touched
            if (!was[id]) { if (!old[id]) there[id] = structuredCloneOf(now[id]!); } else if (old[id] && alike(old[id], was[id])) { if (now[id]) there[id] = structuredCloneOf(now[id]); else delete there[id]; }
        }
    }
    if (draft.site.groundElevation !== before.site.groundElevation && before.asIs.groundElevation === before.site.groundElevation) plan.groundElevation = draft.site.groundElevation;
}
const structuredCloneOf = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
/** What was corrected between two documents and stays as planned all the same, because the plan had changed it. */
export function notCarried(now: HomeDoc, before: HomeDoc): EntityRef[] {
    if (!now.asIs?.shows || !before.asIs?.shows) return [];
    const out: EntityRef[] = [];
    for (const [kind, k] of OUTSIDE_KINDS) {
        const a = now[k] as Record<Id, Entity>, b = before[k] as Record<Id, Entity>, plan = before.asIs[k] as Record<Id, Entity>;
        if (a === b) continue;
        for (const id of Object.keys(b)) if (a[id] !== b[id] && !alike(a[id], b[id]) && plan[id] && !alike(plan[id], b[id])) out.push({kind, id});
    }
    return out;
}
