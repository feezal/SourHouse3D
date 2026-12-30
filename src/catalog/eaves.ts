// A new awning under a low eave: it begins below the eave and falls less, instead of cutting through the roof. Pure.
import {roofSurfaces, planeAt} from '../geom/roof.ts';
import {add, pointInPolygon, rotate} from '../geom/vec.ts';
import type {HomeDoc, Item, Pt} from '../model/types.ts';
import {itemType, resolveParams} from './index.ts';

/** between the awning and what hangs over it; a gutter hangs so far below the upper side of the roof's edge, and so far out from it */
const GAP = 0.03, GUTTER = {down: 0.12, out: 0.14};
/** nobody wants the front bar lower than this; a roof that ends below it is not over the awning but under it */
const LOWEST = 1.8;
const STEP = 0.01, FINE = 0.05;

/** Height and place of an awning that has the roof over it, as near as possible to what it would have in the open. Null: nothing is in its way. */
export function underEave(doc: HomeDoc, i: Item): Pick<Item, 'elevation' | 'h'> | null {
    const type = itemType(i.type), upTo = type?.awning?.(i, resolveParams(type, i.params)).top, floor = doc.levels.find(l => l.id === i.levelId)?.elevation;
    if (!type || !upTo || floor === undefined) return null;
    const {top, under} = roofSurfaces(doc), over: {z: number; y: number}[] = [];
    for (let z = -i.d / 2; z <= i.d / 2; z += FINE) for (let k = 0; k <= 8; k++) {
        const at = (v: number): Pt => add(i, rotate({x: (k / 8 - 0.5) * i.w, y: v}, i.rotation));
        let y = Infinity;
        // between two places lies the very edge of the roof: what is a little further in goes on to here
        for (const [faces, less, p] of [[under, 0, at(z)], [under, 0, at(z - FINE)], [top, GUTTER.down, at(z)], [top, GUTTER.down, at(z - GUTTER.out)]] as const) for (const f of faces) {
            if (f.body.ground || f.body.owner.hidden || f.body.dormer?.hidden) continue;
            if (!f.regions.some(r => pointInPolygon(p, r.outer) && !r.holes.some(h => pointInPolygon(p, h)))) continue;
            const low = planeAt(f.face.plane, faces === under ? at(z) : p) - less - floor;
            if (low > LOWEST) y = Math.min(y, low);
        }
        if (y < Infinity) over.push({z, y: y - GAP});
    }
    const params = resolveParams(type, i.params);
    const free = (elevation: number, h: number): boolean => {
        const at = type.awning!({w: i.w, d: i.d, h}, params).top;
        return over.every(o => elevation + at(o.z) <= o.y);
    };
    if (free(i.elevation, i.h)) return null;
    let {elevation, h} = i;
    const least = type.min?.h ?? h;
    while (h - STEP >= least - 1e-9 && !free(elevation, h)) h -= STEP;
    while (elevation - STEP >= LOWEST && !free(elevation, h)) elevation -= STEP;
    const cm = (v: number): number => Math.round(v * 100) / 100;
    return {elevation: cm(elevation), h: cm(h)};
}
