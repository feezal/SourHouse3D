// The house as a model in layers, for the storeys lifted apart: what reaches through several storeys is cut level at their floors, and every
// piece is a part of its storey. Only the 3D view asks for it, and only for as long as the storeys are apart: nothing of it is kept in the
// house model, and the exports do not know it. Put together again the pieces are exactly the house. Walls and dormers are cut in the same way
// when a storey is looked at without the one above it, and with the roof shown its own piece of that. Pure.
import {itemType} from '../catalog/index.ts';
import {cutDormer, frontLine} from '../geom/dormer-place.ts';
import {windowPart} from '../geom/dormer-windows.ts';
import {splitConvex} from '../geom/clip.ts';
import {bottomOf, capOf, clipAbove, clipBelow, sortByHeight, topOf, turned, type Segment} from '../geom/level-cut.ts';
import {MeshBuilder, type MeshData} from '../geom/mesh.ts';
import {region} from '../geom/region.ts';
import {type Plane, planeAt, roofBodies, type RoofBody, type RoofSurfaces, roofSurfaces, solveRoof} from '../geom/roof.ts';
import {type Cut, roofCuts, roofUnder, storeyAt} from '../geom/roof-storeys.ts';
import {boundsOf, lerp, nearestOnSegment, pointInPolygon} from '../geom/vec.ts';
import {DEFAULTS} from '../model/doc.ts';
import type {EntityRef, HomeDoc, Id, Item, Pt, Wall} from '../model/types.ts';
import {poseOf} from './motion.ts';
import {cutEdges} from './roof-edges.ts';
import type {Part} from './types.ts';

const NONE: readonly Cut[] = [];
/** so far over the next floor a wall has to go to be cut there when the storeys are lifted: one that only ends in the slab stays whole, or a strip of it would hang under the storey above */
const PAST = 0.05;

/** The wall something hangs on; what stands on the floor beside one does not. */
export function hungOn(doc: HomeDoc, it: Item | undefined): Id | null {
    if (!it || it.elevation < 0.25 || itemType(it.type)?.mount !== 'wall') return null;
    let best: Id | null = null, near = 0.08;
    for (const w of Object.values(doc.walls)) {
        if (w.levelId !== it.levelId) continue;
        const d = nearestOnSegment({x: it.x, y: it.y}, w.a, w.b).d - w.thickness / 2 - Math.min(it.d, it.w) / 2;
        if (d < near) [near, best] = [d, w.id];
    }
    return best;
}

/** The cut faces of the roofs belong to them like their boards, but they are no surface of the house. */
export const isCutFace = (p: Pick<Part, 'key'>): boolean => p.key.includes(':r-cut');

export class Layers {
    /** what the 3D view shows: parts that are not cut are the same objects as in the model */
    parts: readonly Part[] = [];
    #doc: HomeDoc | null = null;
    #model: readonly Part[] = [];
    #busy = false;
    #above: string | null = null;
    #edges = false;
    /** the roofs are cut, not only walls and dormers */
    #roofs = true;
    #cuts: ReadonlyMap<Id, readonly Cut[]> = new Map();
    /** the storey of what is not cut, by thing: a window, a chimney, a lamp on a gable */
    #whole = new Map<string, Id>();
    /** both as they were before the gesture that is going on */
    #calm: {doc: HomeDoc; above: string | null; cuts: ReadonlyMap<Id, readonly Cut[]>; whole: ReadonlyMap<string, Id>} | null = null;
    #known = new Map<Part, Pieces>();
    /** the faces that close the walls, by wall and cut */
    #closed = new Map<string, {of: readonly Segment[][]; parts: Part[]}>();
    #faces: {of: RoofSurfaces; cuts: string; parts: Part[]} | null = null;

    /** Brings it up to date; false: it was. `above`: walls and dormers are cut, not the roofs, at the first of these storeys, which are not shown; with `roofs` the roofs too, as when they are lifted; with `edges`, for a roof that is see-through, every cut has an edge instead of a face. */
    make(doc: HomeDoc, model: readonly Part[], busy: boolean, above: readonly Id[] | null = null, edges = false, roofs = edges): boolean {
        const hidden = above && [roofs, edges, ...above].join();
        if (doc === this.#doc && model === this.#model && busy === this.#busy && hidden === this.#above && edges === this.#edges) return false;
        const calm = busy && this.#calm?.above === hidden ? this.#calm : null, found = roofCuts(doc), cuts = new Map<Id, readonly Cut[]>();
        [this.#doc, this.#model, this.#busy, this.#above, this.#edges] = [doc, model, busy, hidden, edges];
        // in the middle of a gesture nothing changes its storey, or it would jump out of the hand; only what is new finds its own
        for (const id in doc.roofs) {
            const c = calm?.doc.roofs[id] ? calm.cuts.get(id)?.flatMap(({levelId}): Cut[] => { const l = doc.levels.find(x => x.id === levelId); return l ? [{levelId, y: l.elevation - l.slab}] : []; }) : found.get(id);
            const at = above ? c?.filter(x => above.includes(x.levelId)).slice(0, 1) : c;
            if (at?.length) cuts.set(id, at);
        }
        this.#cuts = cuts;
        this.#roofs = !above || roofs;
        this.#ofWall.clear();
        this.#tall.clear();
        this.#whole = this.#seats(doc, model, calm?.whole);
        const known = this.#known;
        this.#known = new Map();
        const parts = cuts.size ? model.flatMap(p => this.#pieces(doc, p, known)) : model;
        this.parts = !cuts.size ? parts : [...parts, ...this.#wallFaces(doc, model), ...(edges ? cutEdges(doc, cuts) : above && !roofs ? [] : this.#roofFaces(doc))];
        if (!busy) this.#calm = {doc, above: hidden, cuts, whole: this.#whole};
        return true;
    }

    /** The storey a thing is lifted with: at a height of the house, for what is cut; without one a roof counts at its eaves, a dormer at the foot of its front. Undefined: with its own. */
    storeyOf(ref: EntityRef, y?: number): Id | undefined {
        const doc = this.#doc, whole = this.#whole.get(nameOf(ref));
        if (!doc || whole) return whole;
        const cuts = this.cutsOf(ref), roof = doc.roofs[roofOf(doc, ref) ?? ''], own = roof?.levelId ?? (ref.kind === 'wall' ? doc.walls[ref.id]?.levelId : undefined);
        if (!own || !cuts.length || (ref.kind === 'wall' && y === undefined)) return own;
        // a dormer counts at the foot of its front
        const front = y === undefined && ref.kind === 'dormer' ? roofBodies(doc).find(b => b.dormer?.id === ref.id)?.frame : undefined;
        return storeyAt(own, cuts, y ?? (front ? planeAt(front.plane, front.f0) : (doc.levels.find(l => l.id === own)?.elevation ?? 0) + (roof?.eave ?? 0)));
    }
    /** Where a roof, a dormer or a wall is cut; nothing for what goes whole. */
    cutsOf(ref: EntityRef): readonly Cut[] {
        const doc = this.#doc;
        if (!doc || !this.#cuts.size || (this.#above !== null && !this.#cutsHere(ref.kind))) return NONE;
        if (ref.kind === 'wall') return this.#tall.has(ref.id) ? this.#wallCuts(doc, ref.id) : NONE;
        return (ref.kind === 'roof' || ref.kind === 'dormer') && this.#cuts.get(roofOf(doc, ref) ?? '') || NONE;
    }

    /** the walls that go up past the next floor */
    #tall = new Set<Id>();
    #ofWall = new Map<Id, readonly Cut[]>();
    /** The cuts of the roof over a wall, those above its own storey. */
    #wallCuts(doc: HomeDoc, id: Id): readonly Cut[] {
        let cuts = this.#ofWall.get(id);
        if (!cuts) {
            const w = doc.walls[id];
            this.#ofWall.set(id, cuts = w ? this.#cutsOver(doc, w.levelId, lerp(w.a, w.b, 0.5), w) : NONE);
        }
        return cuts;
    }
    #cutsOver(doc: HomeDoc, levelId: Id, p: Pt, w?: Wall): readonly Cut[] {
        const own = doc.levels.findIndex(l => l.id === levelId);
        const roof = [...this.#cuts.keys()].find(id => { const f = doc.roofs[id]!.footprint; return pointInPolygon(p, f) || (w && f.some((a, i) => nearestOnSegment(p, a, f[(i + 1) % f.length]!).d < w.thickness)); });
        return (roof && this.#cuts.get(roof)?.filter(c => doc.levels.findIndex(l => l.id === c.levelId) > own)) || NONE;
    }
    #cutsHere(kind: EntityRef['kind']): boolean {
        return (kind !== 'roof' && kind !== 'roofWindow') || this.#roofs;
    }
    /** Of a part that may be cut: its own storey and the cuts. */
    #ofPart(doc: HomeDoc, p: Part): readonly Cut[] {
        const {kind, id} = p.ref;
        if (this.#above !== null && !this.#cutsHere(kind)) return NONE;
        if (kind === 'wall') return this.#wallCuts(doc, id);
        if (kind === 'opening') return this.#wallCuts(doc, doc.openings[id]?.wallId ?? '');
        if (kind === 'room') return p.role === 'ceiling' ? this.#roomCuts(doc, id) : NONE;
        return kind === 'roofWindow' ? this.#cuts.get(roofOf(doc, p.ref) ?? '') ?? NONE : this.cutsOf(p.ref);
    }
    /** A room that is open to the roof goes up past the next floor. */
    #roomCuts(doc: HomeDoc, id: Id): readonly Cut[] {
        const r = doc.rooms[id], b = r?.openCeiling && boundsOf(r.polygon);
        return b ? this.#cutsOver(doc, r.levelId, {x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2}) : NONE;
    }

    /** Which storey the things go with that are not cut: the one in which their middle lies, or the place on the roof where they stand. */
    #seats(doc: HomeDoc, model: readonly Part[], calm?: ReadonlyMap<string, Id>): Map<string, Id> {
        const out = new Map<string, Id>(), spans = new Map<string, {p: Part; cuts: readonly Cut[]; low: number; high: number}>();
        if (!this.#cuts.size) return out;
        for (const p of model) {
            if (p.ref.kind === 'item') {
                if (out.has(nameOf(p.ref))) continue;
                const item = doc.items[p.ref.id], on = item && p.role.startsWith('roof') && p.ref.part !== 'flashing' ? roofUnder(doc, item) : null, name = nameOf(p.ref);
                // without the roof nothing stands on it
                if (on && !this.#roofs) continue;
                const wall = on ? null : hungOn(doc, item), cuts = on ? this.#cuts.get(on.id) : wall ? this.#wallCuts(doc, wall) : undefined;
                if (!cuts?.length) continue;
                const own = on ? doc.roofs[on.id]!.levelId : item!.levelId, base = doc.levels.find(l => l.id === item!.levelId)?.elevation ?? 0;
                out.set(name, calm?.get(name) ?? storeyAt(own, cuts, on ? on.z : base + item!.elevation + item!.h / 2));
                continue;
            }
            if (!isWhole(p)) continue;
            const cuts = this.#ofPart(doc, p), name = nameOf(p.ref);
            if (!cuts.length || out.has(name)) continue;
            const before = calm?.get(name);
            if (before) {
                out.set(name, before);
                continue;
            }
            const {position, mesh} = poseOf(p, 0), s = spans.get(name), low = bottomOf(mesh) + position[1], high = topOf(mesh) + position[1];
            if (s) Object.assign(s, {low: Math.min(s.low, low), high: Math.max(s.high, high)});
            else spans.set(name, {p, cuts, low, high});
        }
        for (const [name, {p, cuts, low, high}] of spans) out.set(name, storeyAt(p.levelId, cuts, (low + high) / 2));
        return out;
    }

    #pieces(doc: HomeDoc, p: Part, known: ReadonlyMap<Part, Pieces>): Part[] {
        let whole = this.#whole.get(nameOf(p.ref)), cuts = whole ? NONE : this.#ofPart(doc, p);
        // the sheet metal around a chimney that comes up through the house is the roof's, the chimney is not
        if (p.ref.kind === 'item' && p.ref.part === 'flashing' && !whole && this.#roofs) {
            const on = roofUnder(doc, doc.items[p.ref.id]!), over = on && this.#cuts.get(on.id);
            if (over) whole = storeyAt(doc.roofs[on.id]!.levelId, over, on.z);
        }
        if (whole ? whole === p.levelId : !cuts.length) return [p];
        const level = this.#above !== null, key = whole ?? [level, ...cuts.map(c => `${c.levelId}:${c.y}`)].join(), old = known.get(p), sections: Segment[][] = [];
        const pieces = old?.cuts === key ? old.pieces : whole ? [{...p, levelId: whole}] : cutPart(doc, p, cuts, sections, level);
        this.#known.set(p, {cuts: key, pieces, sections: old?.cuts === key ? old.sections : sections});
        if (p.ref.kind === 'wall' && pieces.some(x => x.levelId !== p.levelId)) this.#tall.add(p.ref.id);
        return pieces;
    }

    /** The faces where walls are cut. The sides, ends and top of a wall are parts of their own: only together they are the outline of its section. */
    #wallFaces(doc: HomeDoc, model: readonly Part[]): Part[] {
        const outlines = new Map<string, {id: Id; i: number; of: Segment[][]}>(), before = this.#closed, out: Part[] = [];
        if (this.#tall.size) for (const p of model) {
            if (p.ref.kind !== 'wall' || !this.#tall.has(p.ref.id)) continue;
            this.#known.get(p)?.sections.forEach((edges, i) => {
                const key = `wall:${p.ref.id}:cut:${i}`, o = outlines.get(key);
                if (o) o.of.push(edges);
                else outlines.set(key, {id: p.ref.id, i, of: [edges]});
            });
        }
        this.#closed = new Map();
        for (const [key, {id, i, of}] of outlines) {
            const old = before.get(key), cuts = this.#wallCuts(doc, id), at = cuts[i];
            if (!at) continue;
            let parts = old && old.of.length === of.length && old.of.every((x, k) => x === of[k]) ? old.parts : null;
            if (!parts) {
                const cap = capOf(of.flat(), at.y);
                parts = cap ? faces({key, ref: {kind: 'wall', id, part: 'top'}, role: 'wall-top'}, cap, cuts[i - 1]?.levelId ?? doc.walls[id]!.levelId, at.levelId) : [];
            }
            this.#closed.set(key, {of, parts});
            out.push(...parts);
        }
        return out;
    }

    /** The faces where the roofs are cut, on both sides of each cut. */
    #roofFaces(doc: HomeDoc): Part[] {
        const of = roofSurfaces(doc), cuts = JSON.stringify([...this.#cuts]);
        if (this.#faces?.of === of && this.#faces.cuts === cuts) return this.#faces.parts;
        const parts: Part[] = [];
        for (const body of of.bodies) {
            const own = this.#cuts.get(body.owner.id);
            if (!own || body.owner.hidden || body.dormer?.hidden) continue;
            const ref: EntityRef = body.dormer ? {kind: 'dormer', id: body.dormer.id, part: 'trim'} : {kind: 'roof', id: body.owner.id, part: 'trim'};
            const key = `${ref.kind}:${ref.id}:r-cut${body.cross ? `:x${body.cross.edge}` : ''}`;
            own.forEach((c, i) => {
                const mesh = roofSection(of, body, c.y);
                if (mesh) parts.push(...faces({key: `${key}:${i}`, ref, role: 'roof-trim'}, mesh, own[i - 1]?.levelId ?? body.level.id, c.levelId));
            });
        }
        this.#faces = {of, cuts, parts};
        return parts;
    }
}

/** A part in pieces; of a wall also the edges it has in each cut. */
interface Pieces { cuts: string; pieces: Part[]; sections: readonly Segment[][] }

/** What is taken as one thing: a window with all its parts, a lamp, a roof window. */
function nameOf({kind, id, part}: EntityRef): string {
    if (kind === 'dormer') { const w = part ? windowPart(part).id : undefined; return part && !WALLS.has(part) ? `dormerWindow:${id}:${w ?? 'w1'}` : `dormer:${id}`; }
    return `${kind}:${id}`;
}
/** the parts of a dormer that are none of a window */
const WALLS = new Set(['cheeks', 'inside', 'roof', 'lining', 'trim', 'gutter', 'ridge', 'valley']);
const isWhole = ({ref}: Part): boolean => ref.kind === 'opening' || ref.kind === 'roofWindow' || (ref.kind === 'dormer' && !WALLS.has(ref.part ?? ''));
const roofOf = (doc: HomeDoc, {kind, id}: EntityRef): Id | undefined =>
    (kind === 'roof' ? id : kind === 'dormer' ? doc.dormers[id]?.roofId : kind === 'dormerWindow' ? doc.dormers[id.slice(0, id.lastIndexOf(':'))]?.roofId : kind === 'roofWindow' ? doc.roofWindows[id]?.roofId : undefined);

const faces = (p: Pick<Part, 'key' | 'ref' | 'role'>, mesh: MeshData, below: Id, above: Id): Part[] => [
    {...p, key: `${p.key}:top`, levelId: below, mesh, finish: DEFAULTS.wallTop}, {...p, key: `${p.key}:under`, levelId: above, mesh: turned(mesh), finish: DEFAULTS.wallTop},
];

function cutPart(doc: HomeDoc, p: Part, cuts: readonly Cut[], sections: Segment[][], level: boolean): Part[] {
    const {ref, key} = p, high = topOf(p.mesh), wall = ref.kind === 'wall';
    const storeys = [p.levelId, ...cuts.map(c => c.levelId)];
    if (high <= cuts[0]!.y + 1e-4) return [p];
    const out: Part[] = [], put = (mesh: MeshData, i: number): void => {
        if (mesh.indices.length) out.push(mesh === p.mesh ? {...p, levelId: storeys[i]!} : {...p, key: i ? `${key}@${storeys[i]}` : key, levelId: storeys[i]!, mesh});
    };
    if (ref.part === 'gutter') {
        // gutters, snow guards and pipes are things, no surfaces; a pipe goes with the gutter it hangs on
        if (key.endsWith('downpipes')) put(p.mesh, cuts.filter(c => high > c.y).length);
        else sortByHeight(p.mesh, cuts.map(c => c.y)).forEach(put);
        return out;
    }
    let rest = p.mesh;
    for (const [i, c] of cuts.entries()) {
        // where the storey above is not shown, nothing covers what ends in its slab
        const floor = wall && !level ? doc.levels.find(l => l.id === c.levelId)!.elevation + PAST : c.y + 1e-4;
        if (high <= floor) { put(rest, i); return out; }
        const edges: Segment[] = [];
        const above = bottomOf(rest) >= c.y - 1e-5;
        put(above ? {...rest, indices: new Uint32Array()} : clipBelow(rest, c.y, edges), i);
        if (wall) sections[i] = edges;
        // also where nothing crosses the cut: a part may have pieces under and over it, like the boards of a roof that is a triangle
        if (!above) rest = clipAbove(rest, c.y, []);
        const cap = !edges.length ? null : ref.part === 'ridge' ? capOf(edges, c.y) : ref.part === 'cheeks' ? dormerSection(doc, ref.id, edges, c.y) : null;
        if (cap) out.push(...faces({key: `${key}:cut:${i}`, ref, role: ref.part === 'ridge' ? 'roof' : 'wall-top'}, cap, storeys[i]!, c.levelId).map(f => (ref.part === 'ridge' ? {...f, finish: p.finish} : f)));
    }
    put(rest, cuts.length);
    return out;
}

function dormerSection(doc: HomeDoc, id: Id, edges: readonly Segment[], y: number): MeshData | null {
    const frame = roofSurfaces(doc).bodies.find(b => b.dormer?.id === id)?.frame;
    return frame ? capOf([], y, cutDormer(frontLine(frame), edges)) : null;
}

/** What of a convex piece under a plane lies higher than `y`. */
const higher = (poly: readonly Pt[], q: Plane, y: number): Pt[] | null => (Math.hypot(q.a, q.b) < 1e-9 ? (q.c > y ? [...poly] : null) : splitConvex(poly, q.a, q.b, y - q.c)[0]);

/**
 * The section through a roof at a height: where its upper surface is higher and no underside is, neither its own nor, over the rooms, the one
 * of another roof or dormer that is open there.
 */
function roofSection(s: RoofSurfaces, body: RoofBody, y: number): MeshData | null {
    const solid: Pt[][] = [];
    for (const f of s.top) if (f.body === body) for (const piece of f.face.pieces) { const x = higher(piece, f.face.plane, y); if (x) solid.push(x); }
    if (!solid.length) return null;
    const seen = s.top.filter(f => f.body === body).map(f => f.regions.flatMap(r => [r.outer, ...r.holes]));
    const own = solveRoof(body.roof, body.level.elevation, 'under').faces.flatMap(f => f.pieces.flatMap(q => { const x = higher(q, f.plane, y); return x ? [x] : []; }));
    const box = boundsOf(solid.flat())!;
    const open = s.bodies.filter(b => b !== body && b.ground === body.ground && !b.owner.hidden && !b.dormer?.hidden).map(b => solveRoof(b.roof, b.level.elevation).faces.flatMap(f => f.pieces.flatMap(q => {
        const x = higher(q, f.plane, y), at = x && boundsOf(x);
        return x && at && at.maxX > box.minX && at.minX < box.maxX && at.maxY > box.minY && at.minY < box.maxY ? [x] : [];
    }))).filter(g => g.length);
    // one group for each face: they share edges, and a point counts when it is in one of them
    const t = region([solid, own, ...open, ...seen], i => i[0]! && !i.slice(1, 2 + open.length).some(Boolean) && i.slice(2 + open.length).some(Boolean));
    if (!t.tris.length) return null;
    const mb = new MeshBuilder(), at = t.points.map(p => mb.vertex([p.x, y, p.y], [0, 1, 0], p.x, p.y));
    for (let i = 0; i < t.tris.length; i += 3) mb.triangle(at[t.tris[i]!]!, at[t.tris[i + 2]!]!, at[t.tris[i + 1]!]!);
    return mb.build();
}
