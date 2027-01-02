import {isLineShown, isShown} from '../catalog/fixed.ts';
import type {TechCategory} from '../catalog/tech.ts';
import {groundRoofs} from '../geom/ground-roofs.ts';
import {hedgeThickness} from '../geom/planting.ts';
import {boundsOf, type Bounds} from '../geom/vec.ts';
import {pictureCorners} from '../model/commands/index.ts';
import {levelOf, onLevel} from '../model/doc.ts';
import type {HomeDoc, Id} from '../model/types.ts';
import {drawnChains} from './dimensions.ts';
import {itemRect, outlinesOf} from './geometry.ts';
import {rowOffset} from './text.ts';
import type {Seen} from './viewport.ts';

/** What a level shows; the garden only when there is no house. */
export function contentBounds(doc: HomeDoc, levelId: Id): Bounds | null {
    if (!levelOf(doc, levelId)) return null;
    const house = [...outlinesOf(doc, levelId).values()].flatMap(w => w.polygon);
    const ground = groundRoofs(doc);
    house.push(...onLevel(doc.roofs, levelId).filter(r => !ground.has(r.id)).flatMap(r => r.footprint));
    if (house.length) return boundsOf(house);
    const rest = boundsOf([
        ...onLevel(doc.rooms, levelId).flatMap(r => r.polygon), ...onLevel(doc.zones, levelId).flatMap(z => z.polygon), ...onLevel(doc.roofs, levelId).flatMap(r => r.footprint),
        ...onLevel(doc.items, levelId).flatMap(i => itemRect(i)), ...onLevel(doc.lines, levelId).flatMap(l => l.points),
    ]);
    // a plan that waits to be traced
    return rest ?? boundsOf(onLevel(doc.underlays, levelId).filter(u => !u.hidden).flatMap(u => pictureCorners(u)));
}

/** The same as points the view can be fitted to: the house alone, and with its chains, whose rows stand off in pixels. */
export function contentSeen(doc: HomeDoc, levelId: Id, dimensions: boolean, roof: boolean, furniture = true, /** also what is deactivated */ off = false, {hiddenTech, hiddenLines}: {hiddenTech?: readonly TechCategory[]; hiddenLines?: readonly TechCategory[]} = {}): {house: Seen[]; all: Seen[]; /** with the garden */ plot: Seen[]} | null {
    const b = contentBounds(doc, levelId);
    if (!b) return null;
    const corners = (q: Bounds) => [{x: q.minX, y: q.minY}, {x: q.maxX, y: q.minY}, {x: q.maxX, y: q.maxY}, {x: q.minX, y: q.maxY}].map(p => ({p}));
    const house = corners(b);
    const rows = dimensions ? drawnChains(doc, levelId, roof) : [];
    // the line, and the number that stands on it; a house without windows gets a second row with its first one
    // a side without a chain has the handles and measures of what is selected
    const c = {x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2};
    const around = house.flatMap(({p}) => [{x: Math.sign(p.x - c.x), y: 0}, {x: 0, y: Math.sign(p.y - c.y)}].map(out => ({p, out, px: 28})));
    const all = [...around, ...rows.flatMap(x => [x.a, x.b].map(p => ({p, out: x.out, clear: x.clear ?? 0, px: rowOffset(Math.max(2, x.row)) + 16})))];
    const ground = groundRoofs(doc), garden = boundsOf([
        ...onLevel(doc.zones, levelId).filter(z => off || !z.hidden).flatMap(z => z.polygon),
        ...onLevel(doc.roofs, levelId).filter(r => ground.has(r.id) && !r.hidden).flatMap(r => r.footprint),
        // a hedge is wider than its line
        ...onLevel(doc.barriers, levelId).filter(x => off || !x.hidden).flatMap(x => { const r = x.kind === 'hedge' && x.species ? hedgeThickness(x) / 2 : 0.3; return x.points.flatMap(p => [{x: p.x - r, y: p.y - r}, {x: p.x + r, y: p.y + r}]); }),
        ...onLevel(doc.lines, levelId).filter(l => (off || !l.hidden) && isLineShown(l, hiddenLines)).flatMap(l => l.points),
        ...onLevel(doc.items, levelId).filter(i => (off || !i.hidden) && isShown(i, furniture, undefined, hiddenTech)).flatMap(i => itemRect(i)),
    ]);
    return {house, all, plot: garden ? [...all, ...corners(garden)] : all};
}
