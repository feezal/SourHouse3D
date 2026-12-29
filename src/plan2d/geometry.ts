// What the drawing, the picking and the highlights share: a level's outlines, kept until the walls change.
import {openingPlace} from '../geom/openings.ts';
import {add, rotate} from '../geom/vec.ts';
import {levelGraph, type WallGraph, type WallOutline} from '../geom/walls.ts';
import type {HomeDoc, Id, Item, Opening, Pt, Wall} from '../model/types.ts';

export function openingRect(wall: Wall, x: Opening, grow = 0): Pt[] {
    const f = openingPlace(x, wall), w = f.width / 2, t = wall.thickness / 2 + grow;
    return [f.at(-w, t), f.at(w, t), f.at(w, -t), f.at(-w, -t)];
}
export function itemRect(i: Pick<Item, 'x' | 'y' | 'rotation' | 'w' | 'd'>): Pt[] {
    const w = i.w / 2, d = i.d / 2;
    return [{x: -w, y: -d}, {x: w, y: -d}, {x: w, y: d}, {x: -w, y: d}].map(p => add(rotate(p, i.rotation), i));
}

const shown = new WeakMap<WallGraph, Map<Id, WallOutline>>();
/** The outlines of a level's visible walls. */
export function outlinesOf(doc: HomeDoc, levelId: Id): Map<Id, WallOutline> {
    const graph = levelGraph(doc, levelId);
    let out = shown.get(graph);
    if (!out) shown.set(graph, (out = new Map([...graph.outlines].filter(([, o]) => !o.wall.hidden))));
    return out;
}
/** The faces and ends of a wall as open lines: nothing is drawn where it runs into another one. */
export function facesOf(o: WallOutline): Pt[][] {
    const n = o.polygon.length, first = o.edges.findIndex((e, i) => e === 'joint' && o.edges[(i + 1) % n] !== 'joint');
    if (first < 0) return o.edges.includes('joint') ? [] : [[...o.polygon, o.polygon[0]!]];
    const out: Pt[][] = [];
    let line: Pt[] | null = null;
    for (let k = 1; k <= n; k++) {
        const i = (first + k) % n;
        if (o.edges[i] === 'joint') { line = null; continue; }
        if (!line) out.push((line = [o.polygon[i]!]));
        line.push(o.polygon[(i + 1) % n]!);
    }
    return out;
}
