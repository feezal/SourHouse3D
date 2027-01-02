// What stands in a hedge and in a planted bed, and where. Derived from the line or the outline each time and never stored: a place belongs to the
// ground, not to the bed, so a corner that is moved leaves the plants elsewhere where they are.
import {MIXES, type Share} from '../catalog/plants/low.ts';
import {SPECIES, speciesById, type Species} from '../catalog/plants/species.ts';
import type {Barrier, HomeDoc, Id, Pt} from '../model/types.ts';
import {nearestOnSegment} from './vec.ts';
import {outlineEdges, runsOf, zoneSettings, zoneShape, type ZoneShape} from './outside.ts';
import type {Triangles} from './region.ts';

/** A hedge of flowering shrubs, one of each in turn. */
export const MIXED_HEDGE = 'mixed';
const MIXED = ['forsythia', 'weigela', 'lilac', 'spirea', 'dogwood-red', 'hydrangea-panicle', 'rose-shrub', 'privet'].map(id => speciesById(id)!);
/** What a new hedge is made of. */
export const NEW_HEDGE = 'hornbeam';
/** What a hedge can be made of. */
export const HEDGE_SPECIES: readonly Species[] = SPECIES.filter(s => s.perMetre);
/** The species of a hedge, several for a mixed one; empty for a hedge that is only green, and for one of a newer version. */
export function hedgeSpecies(b: Pick<Barrier, 'kind' | 'species'>): readonly Species[] {
    if (b.kind !== 'hedge' || !b.species) return [];
    if (b.species === MIXED_HEDGE) return MIXED;
    const s = speciesById(b.species);
    return s ? [s] : [];
}
/** A mixed hedge is never cut. */
export const hedgeCut = (b: Pick<Barrier, 'species' | 'cut'>): NonNullable<Barrier['cut']> => (b.species === MIXED_HEDGE ? 'loose' : b.cut ?? 'box');
const cm = (v: number): number => Math.round(v * 20) / 20;
/** How thick it is when nobody has said so: what is higher needs more room. */
export const hedgeThickness = (b: Pick<Barrier, 'species' | 'cut' | 'height' | 'thickness'>): number => b.thickness ?? (hedgeCut(b) === 'loose' ? cm(Math.max(0.5, b.height * 0.7)) : cm(Math.min(0.6, 0.2 + b.height * 0.22)));
export const hedgeLength = (b: Pick<Barrier, 'points' | 'closed'>): number => runsOf(b).reduce((s, r) => s + r.length, 0);
/** Plants a metre: what was typed, or the most that is usual, for a hedge that is soon closed. */
export const hedgePerMetre = (b: Pick<Barrier, 'kind' | 'species' | 'perMetre'>): number => b.perMetre ?? (b.species === MIXED_HEDGE ? 1.5 : hedgeSpecies(b)[0]?.perMetre?.[1] ?? 3);
/** So many plants one buys for it. */
export const hedgePlants = (b: Barrier): number => (hedgeSpecies(b).length ? Math.max(1, Math.round(hedgeLength(b) * hedgePerMetre(b) + 1e-6)) : 0);

export interface Place extends Pt { /** as large as usual: 1 */ size: number; /** degrees */ turn: number; variant: number }
export interface BedGroup { species: Species; count: number; places: Place[] }
/** More plants than that are not drawn in one bed; they are counted all the same. */
export const MOST_DRAWN = 1500;

/** A number 0…1 that belongs to a place and a question. */
function dice(i: number, j: number, k: number): number {
    let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2147483647 ^ 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const fraction = (v: number): number => v - Math.floor(v);
const areaOf = (t: Triangles): number => {
    let sum = 0;
    for (let i = 0; i < t.tris.length; i += 3) { const [a, b, c] = [t.points[t.tris[i]!]!, t.points[t.tris[i + 1]!]!, t.points[t.tris[i + 2]!]!]; sum += Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2; }
    return sum;
};

/** The species of a planting that there are, with shares that make 1 together. */
export function sharesOf(planting: readonly Share[] | undefined): (Share & {kind: Species})[] {
    const all = (planting ?? []).flatMap(p => { const kind = speciesById(p.species); return kind && p.share > 0 ? [{...p, kind}] : []; }), sum = all.reduce((s, p) => s + p.share, 0);
    return all.map(p => ({...p, share: p.share / sum}));
}
export const perM2Of = (p: Share): number => p.perM2 ?? speciesById(p.species)?.perM2 ?? (1 / Math.max(0.25, speciesById(p.species)?.grown[1] ?? 1)) ** 2;
/** How much wider than its species a plant of a bed is drawn: only its longest shoots are as wide as a plant is said to be, and in a bed they reach into each other. Where more stand than usual they are smaller. */
export const IN_BED = (usual: number | undefined, perM2: number): number => 1.35 * (usual ? Math.min(1.2, Math.max(0.6, Math.sqrt(usual / perM2))) : 1);
/** The mix a planting is, if it is one as it is offered. */
export const mixOfPlanting = (planting: readonly Share[] | undefined): string | undefined => MIXES.find(m => m.planting.length === planting?.length && m.planting.every((p, i) => p.species === planting[i]!.species && p.share === planting[i]!.share && planting[i]!.perM2 === undefined))?.id;

/**
 * The plants of a bed. The ground is parted into patches of half a metre to a metre; each has one species, by shares, so plants stand in groups.
 * Of four patches next to each other the one furthest from the edge has the tallest. Within its patch each species stands at its own distance.
 */
export function bedPlants(s: ZoneShape): BedGroup[] {
    const shares = sharesOf(s.zone.planting);
    if (!shares.length || !s.surface.tris.length) return [];
    const edges = outlineEdges(s.surface), size = areaOf(s.surface), rows = shares.every(p => p.kind.rows);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [a] of edges) { x0 = Math.min(x0, a.x); y0 = Math.min(y0, a.y); x1 = Math.max(x1, a.x); y1 = Math.max(y1, a.y); }
    /** how far from the edge; below 0 outside */
    const depth = (p: Pt): number => {
        let inside = false, d = Infinity;
        for (const [a, b] of edges) {
            if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
            d = Math.min(d, nearestOnSegment(p, a, b).d);
        }
        return inside ? d : -d;
    };
    // a small bed has small groups, or half of the species would find no room; in steps, so that it seldom changes
    const wish = Math.sqrt(size / (shares.length * 3)), strips = shares.length * Math.max(1, Math.round((y1 - y0) / 0.6 / shares.length)), patch = rows ? (y1 - y0) / strips : wish < 0.5 ? 0.4 : wish < 0.8 ? 0.6 : 0.9;
    const site = (i: number, j: number): Pt => ({x: (i + 0.2 + 0.6 * dice(i, j, 1)) * patch, y: (j + 0.2 + 0.6 * dice(i, j, 2)) * patch}), blocks = new Map<string, number[]>();
    const pick = (i: number, j: number): number => {
        let u = fraction(0.5 + i * 0.7548777 + j * 0.5698403);
        for (let k = 0; k < shares.length; k++) if ((u -= shares[k]!.share) < 0) return k;
        return shares.length - 1;
    };
    /** four patches: the tall ones to where it is deepest */
    const blockAt = (bi: number, bj: number): number[] => {
        const key = `${bi},${bj}`, known = blocks.get(key);
        if (known) return known;
        const four = [0, 1, 2, 3].map(k => ({k, i: bi * 2 + (k & 1), j: bj * 2 + (k >> 1)})), kinds = four.map(q => pick(q.i, q.j)).toSorted((a, b) => shares[a]!.kind.grown[0] - shares[b]!.kind.grown[0] || a - b), out = [0, 0, 0, 0];
        four.map(q => ({k: q.k, d: Math.round(depth(site(q.i, q.j)) * 1e3)})).toSorted((a, b) => a.d - b.d || a.k - b.k).forEach((q, n) => { out[q.k] = kinds[n]!; });
        blocks.set(key, out);
        return out;
    };
    /** the patch a point belongs to */
    const patchAt = (p: Pt): [number, number] => {
        // vegetables stand in strips from one end to the other
        if (rows) return [0, Math.min(strips - 1, Math.max(0, Math.floor((p.y - y0) / patch)))];
        const i = Math.floor(p.x / patch), j = Math.floor(p.y / patch);
        let best = Infinity, at: [number, number] = [i, j];
        for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) { const q = site(a, b), d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2; if (d < best) { best = d; at = [a, b]; } }
        return at;
    };
    const planned = ([i, j]: [number, number]): number => (rows ? j % shares.length : blockAt(Math.floor(i / 2), Math.floor(j / 2))[(i & 1) + 2 * (j & 1)]!);
    // somebody reads a share and counts the plants: where the patches do not come out at it, some of them change their species
    const found = new Map<string, {k: number; area: number; order: number}>(), step = Math.max(patch / 4, Math.sqrt(((x1 - x0) * (y1 - y0)) / 6000)), is = shares.map(() => 0);
    let total = 0;
    for (let y = (Math.floor(y0 / step) + 0.5) * step; y < y1; y += step) for (let x = (Math.floor(x0 / step) + 0.5) * step; x < x1; x += step) {
        if (depth({x, y}) < 0) continue;
        const at = patchAt({x, y}), key = at.join();
        let f = found.get(key);
        if (!f) found.set(key, f = {k: planned(at), area: 0, order: dice(at[0], at[1], 5)});
        f.area++;
        is[f.k]!++;
        total++;
    }
    const all = [...found.values()].toSorted((a, b) => a.order - b.order);
    for (let n = 0; n < all.length; n++) {
        const over = shares.map((q, k) => is[k]! - q.share * total), most = over.indexOf(Math.max(...over)), least = over.indexOf(Math.min(...over)), want = Math.min(over[most]!, -over[least]!);
        let best: (typeof all)[number] | undefined, gain = total * 0.012;
        for (const f of all) if (f.k === most) { const g = want - Math.abs(f.area - want); if (g > gain) { gain = g; best = f; } }
        if (!best) break;
        is[most]! -= best.area;
        is[least]! += best.area;
        best.k = least;
    }
    const speciesAt = (p: Pt): number => { const at = patchAt(p); return found.get(at.join())?.k ?? planned(at); };
    const groups = shares.map((share, k): BedGroup => {
        const gap = Math.sqrt((rows ? 1 : 1.1547) / perM2Of(share)), high = gap * 0.866, wild = rows ? 0.04 : 0.17, rim = Math.min(0.12, gap * 0.3), places: Place[] = [];
        // each strip has its own rows, as many as find room
        const lines = Math.max(1, Math.round(patch / gap));
        if (rows) for (let j = 0; j < strips * lines; j++) for (let i = 0; i < Math.floor((x1 - x0) / gap); i++) {
            const p = {x: x0 + (i + 0.5 + (dice(i, j, 3 + k) - 0.5) * 2 * wild) * gap, y: y0 + ((j + 0.5) / lines) * patch};
            if (speciesAt(p) !== k || depth(p) < Math.min(rim, 0.06)) continue;
            places.push({...p, size: 0.84 + 0.28 * dice(i, j, 43 + k), turn: Math.round(dice(i, j, 63 + k) * 360), variant: Math.floor(dice(i, j, 83 + k) * 4)});
        } else for (let j = Math.floor(y0 / high); j * high <= y1 + high; j++) for (let i = Math.floor(x0 / gap) - 1; i * gap <= x1 + gap; i++) {
            const p = {x: (i + (j & 1) / 2 + (dice(i, j, 3 + k) - 0.5) * 2 * wild) * gap, y: (j + (dice(i, j, 23 + k) - 0.5) * 2 * wild) * high};
            if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1 || speciesAt(p) !== k || depth(p) < rim) continue;
            places.push({...p, size: 0.84 + 0.28 * dice(i, j, 43 + k), turn: Math.round(dice(i, j, 63 + k) * 360), variant: Math.floor(dice(i, j, 83 + k) * 4)});
        }
        return {species: share.kind, count: places.length, places};
    });
    const many = groups.reduce((n, g) => n + g.count, 0);
    if (many > MOST_DRAWN) for (const g of groups) g.places = g.places.filter((_, i) => Math.floor((i * MOST_DRAWN) / many) !== Math.floor(((i - 1) * MOST_DRAWN) / many));
    return groups;
}
/** The shape of a zone as it is built, for whoever counts. */
export function bedPlantsOf(doc: HomeDoc, id: Id): BedGroup[] {
    const z = doc.zones[id], s = z?.planting && zoneSettings(doc, z.levelId).get(id);
    return z && s ? bedPlants(zoneShape(z, s)) : [];
}
