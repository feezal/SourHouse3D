// Ponds and pools as they are set up, and the deck round a pool, which goes along with it.
import {POOL_DEPTH, SHELVES} from '../../geom/basin.ts';
import {ZONE_DEFAULTS, zoneHeight, zoneSettings} from '../../geom/outside.ts';
import {add, area, cross, dist, dot, leftOf, mul, norm, r4, signedArea, sub} from '../../geom/vec.ts';
import {isWater, offsetRing, rimOf} from '../../geom/zone-rings.ts';
import type {Basin, HomeDoc, Id, Pt, Zone} from '../types.ts';
import {newId} from '../doc.ts';
import {plain} from './terrain.ts';

/** How wide a deck is made, and for how many sides each has a width of its own. */
export const DECK = {width: 1.5, sides: 8} as const;

/** With a basin that fits its kind, or with the flat floor again. */
export function setBasin(z: Zone, on: boolean): void {
    if (!on || !isWater(z)) delete z.basin;
    else if (!z.basin) z.basin = z.kind === 'pool' ? {depth: POOL_DEPTH} : {shelves: SHELVES.map(s => ({...s}))};
}
export function setBasinPart<K extends keyof Basin>(z: Zone, k: K, v: Basin[K] | undefined): void {
    setBasin(z, true);
    const b = z.basin!;
    if (v === undefined) delete b[k]; else b[k] = v;
    // another way in begins where that fits best
    if (k === 'entry') delete b.at;
}

const sharp = (pool: Zone): boolean => pool.polygon.length <= DECK.sides;
/** The outside of a deck: each side so far out from the border of the pool. */
function deckRing(pool: Zone, widths: readonly number[]): Pt[] {
    const ring = pool.polygon, n = ring.length, rim = (rimOf(pool)?.width ?? 0) / 2, side = signedArea(ring) > 0 ? 1 : -1;
    if (!sharp(pool) || widths.length !== n) return offsetRing(ring, rim + Math.max(0, widths[0] ?? DECK.width)).map(p => ({x: r4(p.x), y: r4(p.y)}));
    const edge = ring.map((p, i) => { const u = norm(sub(ring[(i + 1) % n]!, p)); return {u, p: add(p, mul(leftOf(u), side * (rim + Math.max(0, widths[i]!))))}; });
    return ring.map((_, i) => {
        const a = edge[(i + n - 1) % n]!, b = edge[i]!, den = cross(a.u, b.u), p = Math.abs(den) < 1e-6 ? b.p : add(a.p, mul(a.u, cross(sub(b.p, a.p), b.u) / den));
        return {x: r4(p.x), y: r4(p.y)};
    });
}
/** The widths that an outline has which somebody pulled at; null: it is another shape now. */
function widthsOf(pool: Zone, ring: readonly Pt[]): number[] | null {
    const p = pool.polygon, n = p.length, rim = (rimOf(pool)?.width ?? 0) / 2, side = signedArea(p) > 0 ? 1 : -1;
    if (!sharp(pool) || ring.length !== n) return null;
    const widths = p.map((a, i) => { const out = mul(leftOf(norm(sub(p[(i + 1) % n]!, a))), side); return r4(dot(sub(ring[i]!, a), out) - rim); });
    return widths.every(w => w > -1e-3) && deckRing(pool, widths).every((q, i) => dist(q, ring[i]!) < 2e-3) ? widths.map(w => Math.max(0, w)) : null;
}
/** As high as the border of the pool, over the ground at the house. */
function deckHeight(doc: HomeDoc, pool: Zone): number {
    const set = zoneSettings(doc, pool.levelId).get(pool.id);
    return r4((set ? zoneHeight(pool, set).base - (set.ground ?? set.levelElevation) : 0) + (rimOf(pool)?.height ?? 0));
}
export const deckOfPool = (doc: Pick<HomeDoc, 'zones'>, id: Id): Zone | undefined => Object.values(doc.zones).find(z => z.around?.pool === id);

/** Boards or slabs round a pool, as wide as said at each side (one number: everywhere); null takes them away. */
export function surroundPool(d: HomeDoc, id: Id, kind: 'deck' | 'paving' | null, widths: number[] = [DECK.width]): Id | null {
    const pool = d.zones[id], doc = plain(d), old = deckOfPool(doc, id);
    if (!pool || !isWater(pool)) return null;
    if (!kind) { if (old) delete d.zones[old.id]; return null; }
    if (old) {
        const z = d.zones[old.id]!;
        if (z.kind !== kind) { z.kind = kind; z.finish = structuredClone(ZONE_DEFAULTS[kind].finish); delete z.layers; }
        return old.id;
    }
    const at = newId('zone'), n = pool.polygon.length, each = sharp(doc.zones[id]!) && widths.length === 1 ? Array.from({length: n}, () => widths[0]!) : widths;
    const deck: Zone = {id: at, levelId: pool.levelId, kind, polygon: deckRing(doc.zones[id]!, each), finish: structuredClone(ZONE_DEFAULTS[kind].finish), height: deckHeight(doc, doc.zones[id]!), around: {pool: id, widths: each}};
    // what comes later lies on top: the water has to stay open
    const zones = Object.entries(doc.zones);
    d.zones = Object.fromEntries(zones.flatMap(([k, z]) => (k === id ? [[at, deck], [k, z]] : [[k, z]])));
    return at;
}
export function setDeckWidth(d: HomeDoc, id: Id, side: number | null, width: number): void {
    const z = d.zones[id], pool = z?.around && d.zones[z.around.pool];
    if (!z?.around || !pool) return;
    z.around.widths = side === null ? z.around.widths.map(() => width) : z.around.widths.map((w, i) => (i === side ? width : w));
    z.polygon = deckRing(plain(d).zones[pool.id]!, z.around.widths);
    delete z.shape;
}

/** Another pool, and the deck round it is another as well; a deck pulled at itself gets other widths, or goes its own way. */
export function followPools(draft: HomeDoc, before: HomeDoc): void {
    const zones = plain(draft.zones);
    if (zones === before.zones || !Object.values(zones).some(z => z.around)) return;
    const doc = plain(draft);
    for (const z of Object.values(zones)) {
        if (!z.around) continue;
        const pool = zones[z.around.pool], was = before.zones[z.around.pool], old = before.zones[z.id];
        if (!pool || !isWater(pool)) { delete draft.zones[z.id]!.around; continue; }
        const same = was && was.polygon === pool.polygon && was.border === pool.border, d = draft.zones[z.id]!;
        if (old && old.polygon !== z.polygon && old.around === z.around && same) {
            const widths = widthsOf(pool, z.polygon);
            if (widths) d.around!.widths = widths; else delete d.around;
            continue;
        }
        if (old && !(same && was.height === pool.height)) {
            const n = pool.polygon.length, widths = z.around.widths.length === n || !sharp(pool) ? z.around.widths : Array.from({length: n}, () => z.around!.widths[0] ?? DECK.width);
            if (widths !== z.around.widths) d.around!.widths = widths;
            d.polygon = deckRing(pool, widths);
            d.height = deckHeight(doc, pool);
            delete d.shape;
        }
    }
}
/** Room for two shelves: a new pond gets them, a puddle does not. */
export const takesShelves = (ring: readonly Pt[]): boolean => area(ring) > 3;
