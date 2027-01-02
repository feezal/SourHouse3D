// The document's current level as a list of drawn things, one per entity and layer. Strings, so that the view can tell
// what changed by comparing and the export can write them out as they are.
import {hangs} from '../geom/hanging.ts';
import {basinLines} from '../geom/basin.ts';
import {outlineEdges, ZONE_DEFAULTS} from '../geom/outside.ts';
import {lightShafts} from '../geom/shafts.ts';
import {isSloped} from '../geom/slope.ts';
import {stairLayoutOf, stairStrip} from '../geom/stairs.ts';
import {groundAt, groundLevel} from '../geom/terrain.ts';
import {countsAsLiving, roomFacts} from '../geom/rooms.ts';
import {pathLine, slabsOf, stepsAlong} from '../geom/shape.ts';
import {add, area as polyArea, cross, dist, leftOf, lerp, mul, nearestOnSegment, pointInPolygon, rotate, sub} from '../geom/vec.ts';
import {finishLook} from '../materials/index.ts';
import {fmtArea, language, t, tx} from '../i18n/index.ts';
import {isContour, pictureCorners} from '../model/commands/index.ts';
import {levelBelow, levelOf, onLevel} from '../model/doc.ts';
import type {EntityRef, Finish, HomeDoc, Id, Item, Pt, Room, RoofWindow, Zone} from '../model/types.ts';
import {facesOf, hangingPlan, itemRect, openingRect, outlinesOf} from './geometry.ts';
import {speciesById, type Species} from '../catalog/plants/species.ts';
import {bedPlantsOf, hedgePlants, hedgeThickness, MIXED_HEDGE} from '../geom/planting.ts';
import {speciesOf} from '../catalog/sets/garden-plants.ts';
import {plugsOf} from '../catalog/charging.ts';
import {inFlow, isLineShown, isShown} from '../catalog/fixed.ts';
import {categoryOf, reachOf, signOf, type TechCategory} from '../catalog/tech.ts';
import {n, path, seg} from './svg.ts';
import {dimensionLine, drawnChains, type PlanDimension} from './dimensions.ts';
import {placeLabels} from './labels.ts';
import {GROUND} from './palette.ts';
import {contentBounds} from './plan-bounds.ts';
import {layingOf, type Laying} from './patterns.ts';
import {dormerRect, groundPlan, quietRoofs, rampOn, roofOutline, roofPlan, roofWindowRect, windowRect} from './roofplan.ts';
import {flowOf, neighboursOf} from '../geom/flow.ts';
import {crowded, uprights} from '../geom/lines.ts';
import {wetOf} from '../geom/wet.ts';
import {runSvg, runsOfLine, wetSvg} from './runs.ts';
import {compareSvg, type CompareOptions} from './compare.ts';
import {arrow, contoursOf, fallsOf, hatching} from './terrain.ts';
import {guardSvg, waysOut} from './way-out.ts';
import {barrierSvg, isOverhead, itemSvg, linePath, lineSvg, openingSvg, stairSvg} from './symbols.ts';

/** Bottom to top. The grid lies between UNDER and OVER: on the ground, not on the floors. Lines lie over the walls: most of them run in one. */
export const UNDER = ['zone', 'below'] as const;
export const OVER = ['floor', 'underlay', 'heights', 'barrier', 'stair', 'item', 'wall-line', 'wall-fill', 'opening', 'line', 'overhead', 'roof', 'change', 'flow'] as const;
export type Layer = (typeof UNDER)[number] | (typeof OVER)[number];

export interface PlanNode { key: string; layer: Layer; svg: string }
/** Written at a constant size on the screen. */
export interface PlanText { key: string; p: Pt; lines: {cls: 'name' | 'sub' | 'note' | 'slope'; text: string}[]; /** the free width around p, metres */ space: number; /** a room's label: what is free at p, metres */ free?: {w: number; h: number}; /** the middle of the room, for when there is no room for the name beside the furniture */ middle?: {p: Pt; free: {w: number; h: number}}; /** what is around the letters, when it is not the paper */ halo?: string }
export interface Scene { /** the flow view: the middle lines of what runs, in its direction */ runs?: Pt[][]; nodes: PlanNode[]; texts: PlanText[]; dimensions: PlanDimension[]; /** the floor patterns the nodes refer to */ layings: Laying[] }

/** the height above the floor at which the plan cuts through the house */
const CUT = 1.1;

export interface SceneOptions {
    furniture: boolean;
    /** the plants of the garden with their names */
    plantNames?: boolean;
    /** typed heights, and lines of the same height every so many metres */
    terrain?: number | null;
    /** today's garden over the planned one */
    compare?: CompareOptions | null;
    /** the categories of building services whose devices, and whose pipes and cables, are left out */
    hiddenTech?: readonly TechCategory[];
    hiddenLines?: readonly TechCategory[];
    /** what is selected: of a thing that sends, the plan shows how far that reaches */
    selected?: ReadonlySet<Id>;
    /** the flow view: what belongs to this category lies on top of everything, in a layer of its own that does not pale */
    flow?: TechCategory | null;
    /** the flow view: the thing whose neighbours on the lines are marked */
    asked?: Id | null;
    /** pieces and lines that are drawn although they are switched off */
    held?: ReadonlySet<Id>;
    roof: boolean;
    /** the roofs that are drawn in full although they stand back otherwise */
    roofsInHand?: 'all' | ReadonlySet<Id>;
    below: boolean;
    /** floors washed with their colour and hatched with their joints */
    floors: boolean;
    dimensions: boolean;
    /** deactivated things are drawn, in their own look; without this (in files) they are left out like everywhere else outside the plan */
    off?: boolean;
    /** false: the house alone, without what lies or stands around it */
    garden?: boolean;
    /** the plan pictures: where an asset's picture is, null while it is not there; without this (in files) they are left out */
    picture?(assetId: Id): string | null;
    /** a share of a colour laid on the paper (rooms) or the ground (outside) */
    wash(color: string, share: number, on: 'paper' | 'ground'): string;
    /** the label places of the picture before: kept while something is dragged */
    keep?: ReadonlyMap<string, Pt>;
}

/** a height as it is written at a pipe: 2,60 */
const height = (m: number): string => m.toLocaleString(language(), {minimumFractionDigits: 2, maximumFractionDigits: 3}).replace('-', '−');
/** 0.183 → 18,3 */
const cm = (m: number): string => (Math.round(m * 1000) / 10).toLocaleString(language());
const p = (cls: string, d: string): string => `<path class="${cls}" d="${d}"/>`;
export const roomPath = (r: Pick<Room, 'polygon' | 'holes'>): string => path(r.polygon) + (r.holes ?? []).map(h => path(h)).join('');
export const roomArea = (r: Room): number => polyArea(r.polygon) - (r.holes ?? []).reduce((a, h) => a + polyArea(h), 0);

const centres = new WeakMap<readonly Pt[], {p: Pt; r: number}>();
/** The middle of the largest circle that fits in, roughly: where a name can stand also in an L-shaped room. */
export function visualCentre(r: Pick<Room, 'polygon' | 'holes'>): {p: Pt; r: number} {
    const known = centres.get(r.polygon);
    if (known) return known;
    const rings = [r.polygon, ...(r.holes ?? [])];
    const clear = (q: Pt): number => {
        let d = Infinity;
        for (const ring of rings) for (let i = 0; i < ring.length; i++) d = Math.min(d, nearestOnSegment(q, ring[i]!, ring[(i + 1) % ring.length]!).d);
        return pointInPolygon(q, r.polygon) && !(r.holes ?? []).some(h => pointInPolygon(q, h)) ? d : -d;
    };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of r.polygon) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
    const mid = {x: (x0 + x1) / 2, y: (y0 + y1) / 2};
    let best = {p: mid, r: clear(mid)};
    for (let pass = 0, w = x1 - x0, h = y1 - y0; pass < 4; pass++, w /= 4, h /= 4) {
        const c = best.p;
        for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
            const q = {x: c.x + (w * i) / 8, y: c.y + (h * j) / 8}, d = clear(q);
            // clearly better only: in a long room the middle stays the middle
            if (d > best.r + 0.01) best = {p: q, r: d};
        }
    }
    centres.set(r.polygon, best);
    return best;
}

export function planScene(doc: HomeDoc, levelId: Id, o: SceneOptions): Scene {
    const nodes: PlanNode[] = [], texts: PlanText[] = [], dimensions: PlanDimension[] = [], layings = new Map<string, Laying>();
    const put = (layer: Layer, key: string, svg: string): void => { if (svg) nodes.push({layer, key, svg}); };
    const level = levelOf(doc, levelId);
    if (!level) return {nodes, texts, dimensions, layings: []};
    const outlines = outlinesOf(doc, levelId);

    /** the wash and the joints of a surface */
    const surface = (cls: string, d: string, f: Finish, share: number, on: 'paper' | 'ground', color = finishLook(f).color, laid = true): string => {
        const fill = `<path class="${cls}" fill-rule="evenodd" style="fill:${o.wash(color, share, on)}" d="${d}"/>`;
        const flat = laid ? layingOf(f) : null, l = flat && on === 'ground' ? {...flat, id: `${flat.id}-out`, outside: true as const} : flat;
        if (!l) return fill;
        layings.set(l.id, l);
        return `${fill}<path class="laying" fill-rule="evenodd" style="fill:url(#${l.id})" d="${d}"/>`;
    };

    // a balcony is a part of the house, only what lies on the ground is garden
    const rooms = onLevel(doc.rooms, levelId), garden = (o.garden ?? true) || level.elevation > 1 || !outlines.size;
    // what is fixed to a wall or runs along a stairwell counts as indoors
    const indoors = (q: Pt): boolean => rooms.some(r => pointInPolygon(q, r.polygon) || r.polygon.some((a, i) => nearestOnSegment(q, a, r.polygon[(i + 1) % r.polygon.length]!).d < 0.1));
    const middleOf = (l: readonly Pt[]): Pt => (l[1] ? lerp(l[0]!, l[1], 0.5) : l[0]!);

    // the edge is what one looks for: dashed, so that it is told apart without its colour too
    const ghost = (inner: string, edge: string, more = ''): string => (o.off ? `<g class="off">${inner}${p('off-edge', edge)}${more}</g>` : '');

    if (garden) for (const z of onLevel(doc.zones, levelId)) {
        if (z.hidden) {
            put('zone', `zone:${z.id}`, ghost(p('off-area', path(z.polygon)), path(z.polygon)));
            continue;
        }
        if (z.stepping) {
            // the lawn goes on between them; only the slabs are drawn, and the strip they lie in can be pointed at
            const h = z.stepping.size / 2, slabs = slabsOf(z).map(({p: c, u}) => {
                const v = leftOf(u), at = (x: number, y: number): Pt => add(c, add(mul(u, x), mul(v, y)));
                return path(z.stepping!.round ? Array.from({length: 20}, (_, i) => at(h * Math.cos(i * Math.PI / 10), h * Math.sin(i * Math.PI / 10))) : [at(h, h), at(h, -h), at(-h, -h), at(-h, h)]);
            }).join('');
            put('zone', `zone:${z.id}`, `<path class="zone-hit" d="${path(z.polygon)}"/>${surface('zone paving', slabs, z.finish, GROUND.paving.share, 'ground')}`);
            continue;
        }
        const border = z.border ? `<path class="zone-border" style="stroke-width:${z.border.width}px" d="${path(z.polygon)}"/>` : '';
        // as long as it is made of what its kind is made of; a bed under bark or a path of clinker looks like that
        // laid along the path, so its joints go across it wherever it turns
        const along = z.shape?.kind === 'path' && layingOf(z.finish) ? stepsAlong(pathLine(z.shape), Math.max(0.3, layingOf(z.finish)!.h)).map(({p: c, u}) => { const o = mul(leftOf(u), (z.shape as {width: number}).width / 2); return path([add(c, o), sub(c, o)], false); }).join('') : '';
        const ramp = isSloped(z) ? rampOn(z) : null, look = GROUND[z.kind], own = z.finish.material !== ZONE_DEFAULTS[z.kind].finish.material;
        const plants = z.planting ? plantsIn(doc, z).map(g => `<path class="bed-plant" style="fill:${o.wash(g.species.bloom?.color ?? g.species.leaf, 45, 'ground')}" d="${g.d}"/>`).join('') : '';
        put('zone', `zone:${z.id}`, surface(`zone ${z.kind}`, path(z.polygon), z.finish, look.share, 'ground', own || !look.color ? undefined : look.color, !along) + (along ? p('thin', along) : '') + (z.basin ? p('thin', basinLines(z).map(l => path(l, false)).join('')) : '') + plants + border + (ramp ? p('thin', ramp.arrow) : ''));
        if (ramp) texts.push({key: `ramp:${z.id}`, p: ramp.p, space: 1.4, lines: [{cls: 'note', text: ramp.text}]});
    }

    if (garden) for (const r of groundPlan(doc, levelId)) {
        put('zone', `roof:${r.id}`, surface('zone ramp', r.d, r.finish, GROUND.paving.share, 'ground') + (r.arrows ? p('thin', r.arrows) : ''));
        for (const [i, x] of r.pitches.entries()) texts.push({key: `ramp:${r.id}:${i}`, p: x.p, space: 1.4, lines: [{cls: 'note', text: x.text}]});
    }

    const down = o.below ? levelBelow(doc, levelId) : undefined;
    if (down) put('below', 'below', p('below', [...outlinesOf(doc, down.id).values()].map(w => path(w.polygon)).join('')));
    if (down) { const d = roofOutline(doc, down.id); if (d) put('below', 'roof-below', p('below-line', d)); }

    for (const r of onLevel(doc.rooms, levelId)) {
        if (r.hidden) continue;
        const d = roomPath(r);
        put('floor', `room:${r.id}`, o.floors ? surface('floor', d, r.floor, 15, 'paper') : `<path class="floor" fill-rule="evenodd" d="${d}"/>`);
        if (r.terrace) put('barrier', `guard:${r.id}`, guardSvg(doc, r));
        const c = visualCentre(r), f = roomFacts(doc, r.id);
        for (const [lines, name] of f ? [[f.line1, '1 m'], [f.line2, '2 m']] as const : []) if (lines.length) {
            put('heights', `height:${r.id}:${name}`, p('height-line', lines.map(l => path(l, false)).join('')));
            for (const [i, l] of lines.entries()) {
                const a = l[0]!, b = l.at(-1)!;
                // not under the cross of a roof window
                const taken = Object.values(doc.roofWindows).map(x => (o.roof ? roofWindowRect(doc, x, levelId) : null)).filter(q => q !== null);
                const k = [0.08, 0.92, 0.2, 0.8, 0.35, 0.65].find(at => !taken.some(q => pointInPolygon(lerp(a, b, at), q))) ?? 0.08;
                if (l.length > 1 && dist(a, b) > 1) texts.push({key: `height:${r.id}:${name}:${i}`, p: lerp(a, b, k), space: 1, lines: [{cls: 'note', text: name}]});
            }
        }
        texts.push({key: `room:${r.id}`, p: c.p, space: c.r * 2, ...(o.floors ? {halo: o.wash(finishLook(r.floor).color, 15, 'paper')} : {}), lines: [
            ...(r.name ? [{cls: 'name' as const, text: r.name}] : []), {cls: 'sub', text: fmtArea(f?.area ?? roomArea(r))},
            ...(f && countsAsLiving(doc, r) && f.area - f.livingArea > 0.05 ? [{cls: 'note' as const, text: t('plan.living', {a: fmtArea(f.livingArea)})}] : []),
        ]});
    }

    if (o.picture) for (const u of onLevel(doc.underlays, levelId)) if (!u.hidden) {
        const href = o.picture(u.assetId), at = `x="${n(u.x - u.width / 2)}" y="${n(u.y - u.height / 2)}" width="${n(u.width)}" height="${n(u.height)}"`;
        const image = href ? `<image class="plan-picture" href="${href}" preserveAspectRatio="none" ${at} transform="rotate(${n(u.rotation)} ${n(u.x)} ${n(u.y)})" opacity="${n(u.opacity)}"/>` : '';
        // its edge is of interest only while it can be moved
        put('underlay', `underlay:${u.id}`, image + (u.locked && href ? '' : p('underlay', path(pictureCorners(u)))));
    }

    const b = garden ? null : contentBounds(doc, levelId);
    const inHouse = (q: Pt): boolean => !b || (q.x >= b.minX - 0.5 && q.x <= b.maxX + 0.5 && q.y >= b.minY - 0.5 && q.y <= b.maxY + 0.5);
    if (o.dimensions) {
        dimensions.push(...drawnChains(doc, levelId, o.roof));
        for (const x of onLevel(doc.dimensions, levelId)) if (!x.hidden && (garden || inHouse(lerp(x.a, x.b, 0.5)))) dimensions.push(dimensionLine(x));
    }
    // The chains stand in the garden: as long as they do, all of it is drawn lightly, whole things and not only the strip under the numbers, which would cut trees in half.
    const measured = dimensions.some(x => x.row);
    const outside = (q: Pt, svg: string): string => (indoors(q) ? svg : !garden ? '' : measured ? `<g class="pale">${svg}</g>` : svg);

    for (const b of onLevel(doc.barriers, levelId)) if (b.points.length) {
        put('barrier', `barrier:${b.id}`, b.hidden ? ghost(barrierSvg(b), path(b.points, b.closed ?? false)) : outside(middleOf(b.points), barrierSvg(b)));
    }

    for (const s of onLevel(doc.stairs, levelId)) {
        if (s.hidden) continue;
        const l = stairLayoutOf(doc, s);
        put('stair', `stair:${s.id}`, stairSvg(l, CUT));
        const first = l.steps[0], second = l.steps[2] ?? first, a = first?.front, b = second?.back;
        // where one gets on over the long side the first steps are a fan with the way in across it: the words go to the straight part
        const strip = stairStrip(s), free = strip && strip.bottom !== 'straight' ? add(strip.start, rotate({x: 0, y: -0.62 * strip.length}, strip.rotation)) : null;
        if (a && b) texts.push({
            key: `stair:${s.id}`, p: free ?? {x: (a[0].x + a[1].x + b[0].x + b[1].x) / 4, y: (a[0].y + a[1].y + b[0].y + b[1].y) / 4}, space: s.width * 0.95,
            lines: [{cls: 'note', text: t('plan.steps', {n: l.facts.steps})}, {cls: 'note', text: `${cm(l.facts.rise)}/${cm(l.facts.going)}`}],
        });
    }
    // what comes up from below is seen whole, with its last step at this floor
    if (down) for (const s of onLevel(doc.stairs, down.id)) if (!s.hidden && s.cutsFloor !== false) put('stair', `stair-below:${s.id}`, stairSvg(stairLayoutOf(doc, s), null));

    // what hangs on the thing in hand is marked, with the lines between them
    const flow = o.flow ? flowOf(doc) : null, runs: Pt[][] = [];
    const near = o.flow && o.asked ? neighboursOf(doc, o.asked).filter(x => categoryOf(x.medium) === o.flow) : [], nearThings = new Set(near.map(x => x.thing)), nearLines = new Set(near.flatMap(x => x.lines));
    /** A sprinkler's symbol, with what it wets in this garden instead of all its type could. */
    const watering = (i: Item, svg: string): string => {
        const wet = i.hidden ? null : wetOf(doc, i.id), rains = !!flow && o.flow === 'garden' && flow.takes.has(i.id);
        return wet && (wet.cut || rains) ? `${svg.replace(/<path class="wet"[^>]*>/, '')}<g class="item">${wetSvg(wet, rains)}</g>` : svg;
    };
    const there = (i: Item): boolean => isShown(i, o.furniture, o.held, o.hiddenTech), flowing = o.flow ? inFlow(doc, o.flow) : null;
    // what is really there lies over what is not
    for (const i of onLevel(doc.items, levelId).filter(there).toSorted((a, b) => Number(b.hidden ?? false) - Number(a.hidden ?? false) || a.elevation + a.h - b.elevation - b.h)) {
        const reach = !i.hidden && (o.flow === 'data' || o.selected?.has(i.id)) ? reachOf(i) : null;
        if (reach) put('flow', `reach:${i.id}`, `<circle class="sends m-data" cx="${n(i.x)}" cy="${n(i.y)}" r="${n(reach)}"/>`);
        if (flowing?.has(i.id) && !i.hidden) {
            put('flow', `item:${i.id}`, watering(i, itemSvg(i)) + p(`flow-edge m-${signOf(o.flow!)}${nearThings.has(i.id) ? ' near' : ''}`, path(itemRect(i))));
            continue;
        }
        const q = i.hidden ? itemRect(i) : [];
        put(isOverhead(i) ? 'overhead' : 'item', `item:${i.id}`, i.hidden ? ghost(itemSvg(i), path(q), p('off-cross', seg(q[0]!, q[2]!))) : outside(i, watering(i, itemSvg(i))));
    }

    for (const [id, plugs] of plugsOf(doc)) {
        const lines = doc.items[id]!.levelId === levelId && there(doc.items[id]!) ? plugs.filter(x => !x.trouble && x.line).map(x => path(x.line!.map(q => ({x: q[0], y: q[2]})), false)) : [];
        if (lines.length) put('item', `cable:${id}`, p('cable', lines.join('')));
    }

    for (const [id, w] of outlines) {
        const d = path(w.polygon);
        if (hangs(w.wall)) {
            // what hangs over the plan's cut is dashed, like everything overhead; where a sloping edge comes down below it, the wall is cut
            const {cut, over} = hangingPlan(w, CUT);
            put('wall-line', `wall:${id}`, p('wall-over', over.map(r => path(r)).join('')) + p('wall-line', cut.map(r => path(r)).join('')));
            if (cut.length) put('wall-fill', `wall:${id}`, p('wall-fill', cut.map(r => path(r)).join('')));
            continue;
        }
        put('wall-line', `wall:${id}`, p('wall-line', facesOf(w).map(l => path(l, false)).join('')));
        // lower than the plan's cut: seen from above, not cut
        put('wall-fill', `wall:${id}`, p(w.wall.height !== undefined && w.wall.height < CUT ? 'wall-low' : 'wall-fill', d));
    }
    for (const x of Object.values(doc.openings)) {
        const w = outlines.get(x.wallId);
        if (w && !x.hidden) put('opening', `opening:${x.id}`, openingSvg(w.wall, x));
    }
    for (const w of waysOut(doc, levelId)) {
        const on = (q: readonly Pt[] | undefined, f: Finish | undefined): string => (!q ? '' : p('void', path(q)) + (f && o.floors ? surface('floor', path(q), f, 15, 'paper') : ''));
        put('opening', `dormer:${w.id}`, on(w.inner, rooms.find(x => x.auto && !x.hidden && pointInPolygon(w.mid, x.polygon))?.floor) + on(w.outer, w.floor) + w.svg);
    }
    for (const s of lightShafts(doc)) if (s.levelId === levelId) put('opening', `shaft:${s.openings[0]!}`, p('thin', outlineEdges(s.inside).map(([a, b]) => seg(a, b)).join('')));

    const many = crowded(onLevel(doc.lines, levelId).filter(l => !l.hidden && isLineShown(l, o.hiddenLines, o.held) && (!o.flow || categoryOf(l.medium) === o.flow)));
    for (const l of onLevel(doc.lines, levelId)) if (l.points.length > 1 && isLineShown(l, o.hiddenLines, o.held)) {
        // not paled beside the chains like the rest of the garden: so thin a line would be gone
        const svg = l.hidden ? ghost(lineSvg(l), linePath(l)) : garden || indoors(middleOf(l.points)) ? lineSvg(l) : '';
        const flows = !!o.flow && !l.hidden && categoryOf(l.medium) === o.flow;
        const runsHere = flows && svg !== '' && flow!.lines.has(l.id);
        if (runsHere) runs.push(...runsOfLine(l, flow!));
        put(flows ? 'flow' : 'line', `line:${l.id}`, (flows && svg && nearLines.has(l.id) ? p('line-near', linePath(l)) : '') + svg + (runsHere ? runSvg(l, flow!) : ''));
        // where it goes up or down, from which height to which; in a flow view the pale ones are not talked about. Where many stand side by side only their circles, and the heights under the pointer
        if (svg && !l.hidden && (flows || !o.flow)) for (const [i, u] of uprights(l).entries()) {
            if (many.has(`${l.id}:${i}`)) continue;
            texts.push({key: `line:${l.id}:${i}`, p: add(u.p, {x: 0, y: 0.2}), space: 1, lines: [{cls: 'note', text: `${height(u.from)} → ${height(u.to)}`}]});
        }
    }

    const r = o.roof ? roofPlan(doc, levelId, quietRoofs(doc, levelId, o.roofsInHand)) : null;
    if (o.roof) {
        if (r) {
            put('roof', 'roof', r.svg);
            for (const x of r.pitches) texts.push({key: x.key, p: x.p, space: 1.4, lines: [{cls: 'slope', text: x.text}]});
        }
        for (const x of Object.values(doc.roofWindows)) {
            const q = roofWindowRect(doc, x, levelId);
            if (q) put('roof', `roofWindow:${x.id}`, p('roof-line', path(q) + (x.type === 'hatch' ? hingeMark(q, x.hinge) : seg(q[0]!, q[2]!) + seg(q[1]!, q[3]!))));
        }
    }

    const ground = garden && o.terrain && groundLevel(doc)?.id === levelId ? groundAt(doc) : null;
    if (ground) {
        const zero = level.elevation, all = contoursOf(ground, o.terrain!), few = all.length <= 8;
        put('below', 'banks', p('bank', hatching(ground)));
        put('below', 'contours', p('contour', all.filter(c => !c.main).flatMap(c => c.lines.map(l => seg(...l))).join('')) + p('contour main', all.filter(c => c.main).flatMap(c => c.lines.map(l => seg(...l))).join('')));
        for (const c of all) {
            const l = c.main || few ? c.lines.reduce((a, b) => (dist(...b) > dist(...a) ? b : a)) : null;
            if (l && dist(...l) > 1.5) texts.push({key: `contour:${c.z.toFixed(3)}`, p: lerp(...l, 0.5), space: 1.2, lines: [{cls: 'note', text: height(c.z - zero)}]});
        }
        const falls = fallsOf(ground);
        put('below', 'falls', p('fall', falls.map(arrow).join('')));
        falls.forEach((f, i) => texts.push({key: `fall:${i}`, p: {x: f.p.x - f.dir.y * 0.35, y: f.p.y + f.dir.x * 0.35}, space: 1.2, lines: [{cls: 'slope', text: `${(Math.round(f.share * 1000) / 10).toLocaleString(language())} %`}]}));
    }
    if (garden && o.compare && groundLevel(doc)?.id === levelId) {
        const c = compareSvg(doc, o.compare);
        if (c.ground) put('below', 'earth', c.ground);
        put('change', 'change', c.lines);
        for (const x of c.texts) texts.push({key: `earth:${x.id}`, p: x.p, space: 3, lines: x.lines.map(text => ({cls: 'sub', text}))});
    }
    // what somebody typed is there also where the lines between are switched off
    if (garden && o.terrain !== undefined && groundLevel(doc)?.id === levelId) {
        const mark = (key: string, at: Pt, z: number, off: boolean | undefined): void => void texts.push({key, p: at, space: 2, lines: [{cls: 'note', text: `${off ? '▽' : '▼'} ${height(z - level.elevation)}`}]});
        for (const s of Object.values(doc.spots)) {
            put('heights', `spot:${s.id}`, p(`landspot${s.hidden ? ' off' : ''}`, seg(add(s.at, {x: -0.08, y: -0.08}), add(s.at, {x: 0.08, y: 0.08})) + seg(add(s.at, {x: -0.08, y: 0.08}), add(s.at, {x: 0.08, y: -0.08}))));
            mark(`spot:${s.id}`, add(s.at, {x: 0, y: -0.25}), s.z, s.hidden);
        }
        for (const l of Object.values(doc.landlines)) {
            put('heights', `landline:${l.id}`, p(`landline${l.hidden ? ' off' : ''}`, path(l.points, l.closed ?? false)));
            if (isContour(l)) mark(`landline:${l.id}`, lerp(l.points[0]!, l.points[1]!, 0.5), l.points[0]!.z, l.hidden);
            else l.points.forEach((q, i) => mark(`landline:${l.id}:${i}`, q, q.z, l.hidden));
        }
    }

    placeLabels(texts, doc, levelId, there, o.off ?? false, r?.lines ?? [], o.keep);
    if (o.plantNames && o.furniture && garden) for (const i of onLevel(doc.items, levelId)) {
        const s = i.hidden ? undefined : speciesOf(i);
        if (s) texts.push({key: `plant:${i.id}`, p: {x: i.x, y: i.y}, space: Math.max(i.w, 0.9), lines: [{cls: 'note', text: i.name ?? tx(s.name)}]});
    }
    if (o.plantNames && garden) for (const b of onLevel(doc.barriers, levelId)) {
        const name = b.hidden || b.kind !== 'hedge' || !b.species ? '' : b.species === MIXED_HEDGE ? t('species.mixed') : tx(speciesById(b.species)?.name ?? ''), i = Math.floor((b.points.length - 1) / 2);
        if (name) texts.push({key: `hedge:${b.id}`, p: lerp(b.points[i]!, b.points[i + 1] ?? b.points[i]!, 0.5), space: Math.max(hedgeThickness(b), 2.5), lines: [{cls: 'note', text: `${name}, ${hedgePlants(b)}`}]});
    }
    return {nodes, texts, dimensions, layings: [...layings.values()], ...(runs.length ? {runs} : {})};
}

/** The plants of a bed as circles, by species; kept as long as the bed is the same, for the plan is drawn with every step of a drag. */
const beds = new WeakMap<Zone, {species: Species; d: string}[]>();
function plantsIn(doc: HomeDoc, z: Zone): {species: Species; d: string}[] {
    let out = beds.get(z);
    if (!out) {
        beds.set(z, out = bedPlantsOf(doc, z.id).map(({species, places}) => ({species, d: places.map(p => {
            const r = Math.round((p.size * species.grown[1] * 1000) / 2) / 1000;
            return `M${Math.round((p.x - r) * 1000) / 1000} ${Math.round(p.y * 1000) / 1000}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
        }).join('')})));
    }
    return out;
}

/** A hatch in the roof: two lines from the ends of its hinge to the middle of the side that opens. */
function hingeMark([a, b, c, d]: readonly Pt[], hinge: RoofWindow['hinge']): string {
    if (!a || !b || !c || !d) return '';
    // the corners go round from the lower left as seen from outside, or the other way with the outline; the hinge is told from inside
    const flip = cross(sub(b, a), sub(d, a)) > 0, left = flip ? [a, d, b, c] as const : [b, c, a, d] as const;
    const [p, q, r, s] = hinge === 'left' ? left : hinge === 'right' ? [left[2], left[3], left[0], left[1]] as const : [d, c, a, b] as const, m = lerp(r, s, 0.5);
    return seg(p, m) + seg(q, m);
}

/** The outline of a thing, for its hover and selection look. */
export function shapeOf(doc: HomeDoc, levelId: Id, ref: EntityRef): {d: string; open?: boolean} | null {
    const get = <T extends {levelId?: Id}>(rec: Record<Id, T>): T | undefined => {
        const e = rec[ref.id];
        return e && (e.levelId === undefined || e.levelId === levelId) ? e : undefined;
    };
    switch (ref.kind) {
        case 'wall': { const w = outlinesOf(doc, levelId).get(ref.id); return w ? {d: path(w.polygon)} : null; }
        case 'opening': {
            const x = doc.openings[ref.id], w = x && outlinesOf(doc, levelId).get(x.wallId);
            return x && w ? {d: path(openingRect(w.wall, x, 0.02))} : null;
        }
        case 'item': { const i = get(doc.items); return i ? {d: path(itemRect(i))} : null; }
        case 'room': { const r = get(doc.rooms); return r ? {d: roomPath(r)} : null; }
        case 'zone': { const z = get(doc.zones); return z ? {d: path(z.polygon)} : null; }
        case 'stair': { const s = get(doc.stairs); return s ? {d: path(stairLayoutOf(doc, s).outline)} : null; }
        case 'barrier': { const b = get(doc.barriers); return b ? {d: path(b.points, b.closed ?? false), open: true} : null; }
        case 'line': { const l = get(doc.lines); return l ? {d: linePath(l), open: true} : null; }
        case 'roof': { const r = get(doc.roofs); return r ? {d: path(r.footprint)} : null; }
        case 'dormer': { const x = doc.dormers[ref.id], q = x && doc.roofs[x.roofId]?.levelId === levelId ? dormerRect(doc, x) : null; return q ? {d: path(q)} : null; }
        case 'dormerWindow': { const q = windowRect(doc, ref.id, levelId); return q ? {d: path(q)} : null; }
        case 'roofWindow': { const x = doc.roofWindows[ref.id], q = x && roofWindowRect(doc, {...x, hidden: false}, levelId); return q ? {d: path(q)} : null; }
        case 'underlay': { const u = get(doc.underlays); return u && !u.hidden ? {d: path(pictureCorners(u)), open: true} : null; }
        // a place has no size: a ring around it, in metres, is what is marked
        case 'spot': { const s = groundLevel(doc)?.id === levelId ? doc.spots[ref.id] : undefined; return s ? {d: `M${n(s.at.x - 0.16)} ${n(s.at.y)}a.16 .16 0 1 0 .32 0a.16 .16 0 1 0 -.32 0`} : null; }
        case 'landline': { const l = groundLevel(doc)?.id === levelId ? doc.landlines[ref.id] : undefined; return l ? {d: path(l.points, l.closed ?? false), open: true} : null; }
        case 'dimension': { const x = get(doc.dimensions); return x ? {d: (l => seg(l.a, l.b))(dimensionLine(x)), open: true} : null; }
    }
}
