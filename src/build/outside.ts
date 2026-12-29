// zones and barriers
import type {Finish, Pt, Zone} from '../model/types.ts';
import {MeshBuilder, type V3} from '../geom/mesh.ts';
import {outlineEdges, rimOf, zoneSettings, zoneShape, type ZoneShape} from '../geom/outside.ts';
import type {Triangles} from '../geom/region.ts';
import {area, boundsOf, nearestOnSegment, pointInPolygon} from '../geom/vec.ts';
import {blade, bloom, perennial, random, scatter, spread, stalk, type FlowerKind} from '../catalog/kit/plants.ts';
import {barrierParts} from './barriers.ts';
import type {BuildContext} from './house.ts';
import type {Part} from './types.ts';

/** How deep water is where nothing else is said; the walls end a little above the bottom's level elsewhere. */
const DEPTH = {water: 0.55, pool: 1.4};
const GREEN = '#5f7c3f';

/** Triangles of the plan at a height, looking up. The texture lies as on the plan, wherever the zone is cut. */
function lay(b: MeshBuilder, t: Triangles, y: number): void {
    const base = b.vertexCount;
    for (const p of t.points) b.vertex([p.x, y, p.y], [0, 1, 0], p.x, p.y);
    for (let i = 0; i < t.tris.length; i += 3) b.triangle(base + t.tris[i]!, base + t.tris[i + 2]!, base + t.tris[i + 1]!);
}
/** Upright faces along the edge of an area from y0 to y1, looking away from it (or into it). */
function hem(b: MeshBuilder, t: Triangles, y0: number, y1: number, inwards = false): void {
    if (y1 - y0 < 1e-4) return;
    for (const [p, q] of outlineEdges(t)) {
        const l = Math.hypot(q.x - p.x, q.y - p.y);
        if (l < 1e-6) continue;
        const k = inwards ? -1 : 1, n: V3 = [((q.y - p.y) / l) * k, 0, (-(q.x - p.x) / l) * k];
        // one texture along the whole wall: measured along the direction of the edge, not from its start
        const along = (r: Pt): number => (r.x * (q.x - p.x) + r.y * (q.y - p.y)) / l;
        const i = [b.vertex([p.x, y0, p.y], n, along(p), y0), b.vertex([q.x, y0, q.y], n, along(q), y0), b.vertex([q.x, y1, q.y], n, along(q), y1), b.vertex([p.x, y1, p.y], n, along(p), y1)] as const;
        if (inwards) { b.triangle(i[0], i[1], i[2]); b.triangle(i[0], i[2], i[3]); }
        else { b.triangle(i[0], i[2], i[1]); b.triangle(i[0], i[3], i[2]); }
    }
}

const number = (f: Finish, id: string, or: number): number => (typeof f.params?.[id] === 'number' ? f.params[id] : or);
const seedOf = (id: string): number => [...id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 100003, 7);

/** Blossom colours of the materials' mixes. */
const MIXES: Record<string, string[]> = {
    mixed: ['#d9b13a', '#a65a9a', '#e8e3da', '#c1483f'], cool: ['#7b6bb0', '#e9e6ee', '#9a87c4'], warm: ['#dda636', '#c24e33', '#e2c65a'],
    pink: ['#cf7a9c', '#e6b8c8', '#a84f7a'], white: ['#efece2', '#f4f1ea'], yellow: ['#e0b93c', '#e8d06a'], none: [],
};

interface Bouquet { leaves: MeshBuilder; grass: MeshBuilder; eye: MeshBuilder; petals: MeshBuilder[] }
const bouquet = (colours: number): Bouquet => ({leaves: new MeshBuilder(), grass: new MeshBuilder(), eye: new MeshBuilder(), petals: Array.from({length: colours}, () => new MeshBuilder())});

/** How far a point is from the edge of a polygon. */
const inset = (p: Pt, poly: readonly Pt[]): number => {
    let d = Infinity;
    for (let i = 0; i < poly.length; i++) d = Math.min(d, nearestOnSegment(p, poly[i]!, poly[(i + 1) % poly.length]!).d);
    return d;
};
/** Is a point on what is left of the zone? */
function covered(t: Triangles): (p: Pt) => boolean {
    const rings = outlineEdges(t);
    return p => {
        let inside = false;
        for (const [a, b] of rings) if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
        return inside;
    };
}

/** Perennials in drifts: the same kind stands together, low ones in front, the tall ones away from the edge. */
function plantBed(z: Zone, s: ZoneShape, colours: number): Bouquet {
    const o = bouquet(colours), r = random(seedOf(z.id)), density = number(z.finish, 'density', 0.7), bloomy = number(z.finish, 'bloom', 0.5), size = area(z.polygon);
    // a bed as big as a field gets bigger plants instead of more of them
    const gap = Math.max(0.45 - 0.2 * density, Math.sqrt(size / 620)), big = Math.min(2.2, Math.max(1, gap / 0.31)), on = covered(s.surface), phase = r() * 9;
    const only = z.finish.params?.mix === 'cool';
    for (const p of scatter(boundsOf(z.polygon)!, gap, r)) {
        const kindAt = Math.sin(p.x * 2.1 + phase) + Math.sin(p.y * 2.6 - phase * 0.7) + Math.sin((p.x + p.y) * 1.3 + phase * 2) + (r() - 0.5) * 0.5, k = Math.floor((kindAt + 3) * 1.55);
        const edge = pointInPolygon(p, z.polygon) ? inset(p, z.polygon) : 0;
        if (edge < 0.07 || !on(p)) continue;
        const tall = Math.min(1, edge / 0.8), at: V3 = [p.x, s.top - 0.01, p.y];
        const kind: FlowerKind = !colours || r() > 0.35 + bloomy ? 'none' : only ? (k % 3 ? 'spike' : 'daisy') : (['daisy', 'spike', 'ball', 'daisy', 'none', 'spike', 'daisy'] as const)[((k % 7) + 7) % 7]!;
        const petals = o.petals[(((k * 5) % colours) + colours) % colours] ?? o.leaves;
        const h = spread(r, kind === 'none' ? 0.2 + 0.2 * tall : 0.24 + 0.4 * tall, 0.18) * big, w = spread(r, 0.38, 0.2) * big;
        perennial({leaves: kind === 'none' && k % 2 ? o.grass : o.leaves, petals, eye: o.eye}, r, at, kind, {
            height: h, spread: w, leaves: kind === 'none' ? 13 : 9, width: (kind === 'none' && k % 2 ? 0.014 : kind === 'spike' ? 0.024 : 0.045) * big,
            heads: Math.round((kind === 'spike' ? 8 : kind === 'ball' ? 4 : 6) * (0.5 + bloomy)), head: (kind === 'ball' ? 0.042 : kind === 'spike' ? 0.024 : 0.042) * big,
        });
    }
    return o;
}
/** Tall grass and wild flowers over the painted meadow. */
function growMeadow(z: Zone, s: ZoneShape, colours: number): Bouquet {
    const o = bouquet(colours), r = random(seedOf(z.id)), gap = Math.max(0.2, Math.sqrt(area(z.polygon) / 2600)), big = Math.min(1.8, Math.max(1, gap / 0.26)), on = covered(s.surface), bloomy = number(z.finish, 'bloom', 0.5);
    for (const p of scatter(boundsOf(z.polygon)!, gap, r)) {
        if (!on(p)) continue;
        const patch = 0.75 + 0.25 * Math.sin(p.x * 0.8 + Math.sin(p.y * 0.6) * 2), at: V3 = [p.x, s.top - 0.01, p.y];
        for (let i = 0; i < 4; i++) blade(r() > 0.5 ? o.grass : o.leaves, [p.x + (r() - 0.5) * gap, at[1], p.y + (r() - 0.5) * gap], r() * 6.3, 4 + r() * 16, spread(r, 0.3 * patch, 0.35) * big, 0.012 * big, 45, 2);
        if (colours && r() < bloomy * 0.8) {
            const h = spread(r, 0.33 * patch, 0.25) * big, top: V3 = [p.x + (r() - 0.5) * 0.1, at[1] + h, p.y + (r() - 0.5) * 0.1];
            stalk(o.leaves, at, top, 0.008);
            bloom(o.petals[Math.floor(r() * colours)]!, r, top, [(r() - 0.5) * 0.5, 1, (r() - 0.5) * 0.5], spread(r, 0.026, 0.3) * big, 5, 0.3, r() > 0.5 ? o.eye : undefined);
        }
    }
    return o;
}

export function zoneParts(s: ZoneShape, rimFinish: Finish | undefined, rimHeight: number): Part[] {
    const z = s.zone, parts: Part[] = [];
    const part = (name: string, b: MeshBuilder, finish: Finish, more: Partial<Part> = {}): void => {
        if (!b.empty) parts.push({key: `zone:${z.id}:${name}`, ref: {kind: 'zone', id: z.id, part: name}, levelId: z.levelId, role: 'zone', mesh: b.build(), finish, ...more});
    };
    const top = new MeshBuilder(), wet = z.kind === 'water' || z.kind === 'pool';
    lay(top, s.surface, s.top);
    // down into the earth a little: the ground is not as flat everywhere as the plan
    const foot = s.ground ? s.base - 0.06 : s.base;
    if (!wet) {
        if (s.top > s.base) hem(top, s.surface, foot, s.top);
        else hem(top, s.surface, s.top, s.base, true);
    }
    part('surface', top, z.finish);
    const edge = Math.max(s.base, wet ? s.base : s.top) + rimHeight;
    if (wet) {
        const bed = new MeshBuilder(), bottom = s.ground ? s.top - DEPTH[z.kind as 'water' | 'pool'] : s.base + 0.01;
        lay(bed, s.surface, Math.min(bottom, s.top - 0.01));
        hem(bed, s.surface, Math.min(bottom, s.top - 0.01), Math.max(s.base, edge), true);
        part('basin', bed, z.kind === 'pool' ? {material: 'tiles-mosaic', color: '#5fa3b5'} : {material: 'soil', color: '#4a4437'});
    }
    if (s.rim && rimFinish) {
        const rim = new MeshBuilder(), rimTop = wet ? Math.max(edge, s.ground ? edge : s.top + 0.03) : edge;
        lay(rim, s.rim, rimTop);
        hem(rim, s.rim, foot, rimTop);
        part('border', rim, rimFinish);
    }
    const grown = z.kind === 'flowerbed' || (z.kind === 'soil' && z.finish.material === 'flower-bed') ? plantBed : z.kind === 'meadow' ? growMeadow : null;
    if (grown) {
        const colours = MIXES[String(z.finish.params?.mix ?? 'mixed')] ?? MIXES.mixed!, o = grown(z, s, colours.length);
        const both = {doubleSided: true};
        part('leaves', o.leaves, {material: 'paint', color: GREEN}, both);
        part('grass', o.grass, {material: 'paint', color: '#8a9a58'}, both);
        part('eye', o.eye, {material: 'paint', color: '#c99a2e'}, both);
        o.petals.forEach((b, i) => part(`bloom${i}`, b, {material: 'paint', color: colours[i]!}, both));
    }
    return parts;
}

export function buildOutside(ctx: BuildContext): void {
    const {doc, cache} = ctx;
    for (const level of doc.levels) {
        for (const [id, s] of zoneSettings(doc, level.id)) {
            const z = doc.zones[id]!;
            // by what is left of it, not by the house: a wall being dragged must not make every bed grow anew
            const shape = zoneShape(z, s);
            ctx.parts.push(...cache.get(`zone:${id}`, [z, shape.base, shape.ground, JSON.stringify([shape.surface, shape.rim])], () => {
                const rim = rimOf(z);
                return zoneParts(shape, rim?.finish, rim?.height ?? 0);
            }));
        }
    }
    for (const b of Object.values(doc.barriers)) {
        const level = doc.levels.find(l => l.id === b.levelId);
        if (level && !b.hidden && b.points.length > 1) ctx.parts.push(...cache.get(`barrier:${b.id}`, [b, level.elevation], () => barrierParts(b, level.elevation)));
    }
}
