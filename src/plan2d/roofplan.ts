// The roof on the plan: eaves and verges, ridges, hips and valleys, where the water runs and how steep it is.
import {groundRoofs} from '../geom/ground-roofs.ts';
import {dormerFrame, faceLines, roofSurfaces, roofWindowFrame, type RoofLineKind, type SurfaceFace} from '../geom/roof.ts';
import {windowStorey} from '../geom/roof-storeys.ts';
import {riseOf, slopeEnds, slopeFrame} from '../geom/slope.ts';
import {add, area, boundsOf, deg, dist, dot, leftOf, lerp, mul, norm, pointInPolygon, sub} from '../geom/vec.ts';
import {language} from '../i18n/index.ts';
import {dormerFace, windowBox} from '../geom/dormer-windows.ts';
import {levelOf, onLevel, windowInDormer} from '../model/doc.ts';
import type {Dormer, Finish, HomeDoc, Id, Pt, RoofWindow, Zone, ZoneSlope} from '../model/types.ts';
import {path, seg} from './svg.ts';

const CLASS: Record<RoofLineKind, string> = {eave: 'roof-edge', verge: 'roof-edge', ridge: 'roof-ridge', hip: 'roof-line', valley: 'roof-valley', break: 'roof-line', step: 'roof-line'};

const elevationOf = (doc: HomeDoc, roofId: Id): number => levelOf(doc, doc.roofs[roofId]?.levelId ?? '')?.elevation ?? 0;

export function dormerRect(doc: HomeDoc, x: Dormer): Pt[] | null {
    const owner = doc.roofs[x.roofId];
    return (owner && dormerFrame(x, owner, elevationOf(doc, x.roofId))?.roof.footprint) ?? null;
}
/** A window of a dormer, in its front. */
export function windowRect(doc: HomeDoc, id: Id, levelId: Id): Pt[] | null {
    const x = windowInDormer(doc, id), f = x && dormerFace(doc, x.dormer.id), b = f?.places[x!.index]?.built;
    return f && b && f.levelId === levelId ? windowBox(f, b) : null;
}
/** With `levelId` only on the plans it belongs to: that of its roof, and that of the storey it lights when the roof goes on over the attic. */
export function roofWindowRect(doc: HomeDoc, x: RoofWindow, levelId?: Id): Pt[] | null {
    const owner = doc.roofs[x.roofId];
    if (levelId !== undefined && (x.hidden || (owner?.levelId !== levelId && windowStorey(doc, x)?.level.id !== levelId))) return null;
    return (owner && roofWindowFrame(x, owner, elevationOf(doc, x.roofId))?.rect) ?? null;
}

const facesOf = (doc: HomeDoc, levelId: Id, ground = false): SurfaceFace[] => roofSurfaces(doc).top.filter(f => f.body.level.id === levelId && f.body.ground === ground && !f.body.owner.hidden);

/**
 * The roofs that stand back on their storey: one works on the door and the room of a porch there, not on its ridge. Small ones that
 * stand for themselves; what is joined to a larger roof belongs to its picture.
 */
export function quietRoofs(doc: HomeDoc, levelId: Id, inHand: 'all' | ReadonlySet<Id> = NONE): ReadonlySet<Id> {
    if (inHand === 'all') return NONE;
    const ground = groundRoofs(doc), roofs = onLevel(doc.roofs, levelId).filter(r => !r.hidden && !ground.has(r.id));
    const house = onLevel(doc.rooms, levelId).reduce((sum, r) => sum + (r.auto ? area(r.polygon) : 0), 0);
    const boxes = new Map(roofs.map(r => [r.id, boundsOf(r.footprint)]));
    return new Set(roofs.filter(r => {
        const b = boxes.get(r.id);
        return b && !inHand.has(r.id) && area(r.footprint) < house * 0.4 && !roofs.some(q => {
            const c = boxes.get(q.id);
            // roofs side by side may meet at their overhangs
            return q !== r && c && Math.min(b.maxX, c.maxX) - Math.max(b.minX, c.minX) > 0.6 && Math.min(b.maxY, c.maxY) - Math.max(b.minY, c.minY) > 0.6;
        });
    }).map(r => r.id));
}
const NONE: ReadonlySet<Id> = new Set();

export interface RoofDrawing { svg: string; /** ridges, hips and valleys */ lines: [Pt, Pt][]; pitches: {key: string; p: Pt; text: string}[] }

/** The roofs of a level as they are seen from above, cut against each other and against their dormers. */
export function roofPlan(doc: HomeDoc, levelId: Id, quiet: ReadonlySet<Id> = NONE): RoofDrawing | null {
    const faces = facesOf(doc, levelId);
    if (!faces.length) return null;
    const by = new Map<string, string>();
    const linesOf = (list: readonly SurfaceFace[]) => faceLines(list.map(f => ({plane: f.face.plane, regions: f.regions, edge: f.face.edge, part: f.face.part})));
    const back = (f: SurfaceFace): boolean => quiet.has(f.body.owner.id);
    const all = [...linesOf(faces.filter(f => !back(f))), ...linesOf(faces.filter(back)).filter(l => l.kind === 'eave' || l.kind === 'verge')];
    for (const l of all) by.set(CLASS[l.kind], (by.get(CLASS[l.kind]) ?? '') + seg(l.a, l.b));
    let svg = [...by].map(([c, d]) => `<path class="${c}" d="${d}"/>`).join('');
    const pitches: RoofDrawing['pitches'] = [];
    faces.forEach((f, i) => {
        const at = back(f) ? null : slopeOn(f);
        if (!at) return;
        svg += `<path class="roof-line" d="${at.arrow}"/>`;
        pitches.push({key: `slope:${f.body.owner.id}:${i}`, ...at.pitch});
    });
    return {svg, pitches, lines: all.filter(l => l.kind !== 'eave' && l.kind !== 'verge').map(l => [l.a, l.b])};
}

/** Where the water runs on a face, and how steep it is; null where it is level or too small to say so. */
function slopeOn(f: SurfaceFace): {arrow: string; pitch: {p: Pt; text: string}} | null {
    const region = f.regions.reduce<{outer: Pt[]; holes: Pt[][]} | null>((a, r) => (!a || area(r.outer) > area(a.outer) ? r : a), null);
    const g = Math.hypot(f.face.plane.a, f.face.plane.b);
    if (!region || g < 0.01 || area(region.outer) < (f.body.dormer ? 2.5 : 5)) return null;
    const down = {x: -f.face.plane.a / g, y: -f.face.plane.b / g}, side = leftOf(down);
    const inside = (q: Pt): boolean => pointInPolygon(q, region.outer) && !region.holes.some(h => pointInPolygon(q, h));
    // beside the middle, where names, stairs and partitions like to be; towards the corner of its eave
    const along = region.outer.map(q => dot(q, side)), across = region.outer.map(q => dot(q, down));
    const s0 = Math.min(...along), s1 = Math.max(...along), d0 = Math.min(...across), d1 = Math.max(...across);
    const at = (s: number, d: number): Pt => add(mul(side, s0 + (s1 - s0) * s), mul(down, d0 + (d1 - d0) * d));
    const c = [at(0.18, 0.5), at(0.82, 0.5), at(0.3, 0.6), at(0.5, 0.5), at(0.5, 0.7)].find(q => inside(q) && inside(add(q, mul(down, 0.5))) && inside(add(q, mul(down, -0.5))));
    if (!c) return null;
    const a = add(c, mul(down, -0.4)), b = add(c, mul(down, 0.4)), k = mul(side, 0.08), h = add(b, mul(down, -0.16));
    return {arrow: seg(a, b) + path([add(h, k), b, sub(h, k)], false), pitch: {p: add(a, mul(down, -0.18)), text: `${Math.round(deg(Math.atan(g)) * 10) / 10}°`}};
}

/** A ramp: the arrow points UP it, as on every plan of a building, and says the rise. */
export function rampOn(z: Zone & {slope: ZoneSlope}): {arrow: string; p: Pt; text: string} | null {
    const f = slopeFrame(z), {percent} = riseOf(z), {low, high} = slopeEnds(z), way = dist(low, high);
    if (f.length < 0.8 || Math.abs(percent) < 0.05) return null;
    const u = norm(sub(high, low)), l = Math.min(3, way * 0.45), a = add(lerp(low, high, 0.5), mul(u, -l / 2)), b = add(a, mul(u, l)), k = Math.min(0.16, l * 0.2), h = add(b, mul(u, -k)), side = mul(leftOf(u), k * 0.6);
    return {arrow: seg(a, b) + path([add(h, side), b, sub(h, side)], false), p: add(a, mul(u, -0.22)), text: `${(Math.round(percent * 10) / 10).toLocaleString(language())} %`};
}

export interface GroundDrawing { id: Id; d: string; finish: Finish; arrows: string; pitches: {p: Pt; text: string}[] }

/** Drives and ramps that are drawn as roofs: surfaces of the garden with an arrow down the slope. */
export function groundPlan(doc: HomeDoc, levelId: Id): GroundDrawing[] {
    const by = new Map<Id, SurfaceFace[]>();
    for (const f of facesOf(doc, levelId, true)) by.set(f.body.owner.id, [...(by.get(f.body.owner.id) ?? []), f]);
    return [...by].map(([id, faces]) => {
        const slopes = faces.map(slopeOn).filter(s => s !== null);
        return {id, d: faces.flatMap(f => f.regions.flatMap(r => [r.outer, ...r.holes])).map(r => path(r)).join(''), finish: doc.roofs[id]!.covering, arrows: slopes.map(s => s.arrow).join(''), pitches: slopes.map(s => s.pitch)};
    });
}

/** Only the outer edge, for the storey above: a porch roof seen from the window over it. */
export function roofOutline(doc: HomeDoc, levelId: Id): string {
    return faceLines(facesOf(doc, levelId).map(f => ({plane: f.face.plane, regions: f.regions, edge: f.face.edge, part: f.face.part})))
        .filter(l => l.kind === 'eave' || l.kind === 'verge').map(l => seg(l.a, l.b)).join('');
}
