// What the exports need to know about the things of the house besides their meshes: names, kinds, rooms.
import {calledAs, itemType, lightsOf, resolveParams} from '../catalog/index.ts';
import {lineKindName} from '../catalog/tech.ts';
import {tx} from '../i18n/index.ts';
import type {Text} from '../catalog/types.ts';
import type {Part} from '../build/types.ts';
import {finishLook, finishParams, materialDef} from '../materials/index.ts';
import {openingSpecs} from '../geom/openings.ts';
import {pointInPolygon} from '../geom/vec.ts';
import type {EntityKind, Finish, HomeDoc, Id, Item, Line, Opening, Pt, Room} from '../model/types.ts';
import {t} from '../i18n/index.ts';
import './strings.ts';

export const openingName = (o: Opening): string => o.name || tx(openingSpecs[o.type].name);
const typeText = (i: Item): Text | undefined => { const x = itemType(i.type); return x && calledAs(x, i.params); };
export const itemName = (i: Item): string => i.name || tx(typeText(i) ?? {de: i.type, en: i.type});
/** A hose is a hose, and not only "a line". */
export const lineName = (l: Line): string => l.name || tx(lineKindName(l));
export const nameOf = (kind: EntityKind, e: {name?: string}): string => e.name || t(`io.kind.${kind}`);
/** What the program itself writes into a drawing as a name: an area chosen as a terrace. */
const GIVEN: readonly Text[] = [{de: 'Terrasse', en: 'Terrace'}];
/**
 * `named`: the name is the person's own, not one the program made. `says`: what the program calls such a thing. Imported and copied things may
 * have that as their name, in either language, and nobody has typed it then.
 */
export function ownName(name: string | undefined, ...says: readonly (Text | string)[]): {named?: true} {
    const made = [...says, ...GIVEN].flatMap(x => (typeof x === 'string' ? [x] : [x.de, x.en]));
    return name && !made.includes(name) ? {named: true} : {};
}
export const itemNamed = (i: Item): {named?: true} => ownName(i.name, typeText(i) ?? i.type);
export const kindNamed = (kind: EntityKind, e: {name?: string}): {named?: true} => ownName(e.name, t(`io.kind.${kind}`));
export const openingNamed = (o: Opening): {named?: true} => ownName(o.name, openingSpecs[o.type].name);

/** The room a place is in, terraces included. `inner`: the rooms in the house; where a garden is drawn through under them, they come first. */
export function roomAt(doc: HomeDoc, levelId: Id, p: Pt, inner?: ReadonlySet<Id>): Room | null {
    const all = Object.values(doc.rooms).filter(r => r.levelId === levelId && pointInPolygon(p, r.polygon) && !(r.holes ?? []).some(h => pointInPolygon(p, h)));
    // a loggia is cut out of the room around it
    return all.find(r => r.terrace?.dormerId) ?? all.find(r => r.auto) ?? all.find(r => inner?.has(r.id)) ?? all[0] ?? null;
}
/** A point inside the room, far from its walls: the middle where that is inside, else the best of a grid. */
export function innerPoint(r: {polygon: readonly Pt[]; holes?: readonly (readonly Pt[])[] | undefined}): Pt {
    const rings = [r.polygon, ...(r.holes ?? [])], xs = r.polygon.map(p => p.x), ys = r.polygon.map(p => p.y);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, N = 16;
    let best: Pt = r.polygon[0]!, far = -Infinity;
    const clear = (p: Pt): number => Math.min(...rings.flatMap(ring => ring.map((a, i) => {
        const b = ring[(i + 1) % ring.length]!, vx = b.x - a.x, vy = b.y - a.y;
        const k = Math.min(1, Math.max(0, ((p.x - a.x) * vx + (p.y - a.y) * vy) / (vx * vx + vy * vy || 1)));
        return Math.hypot(p.x - a.x - vx * k, p.y - a.y - vy * k);
    })));
    for (let i = 0; i < N * N; i++) {
        const p = {x: x0 + (w * ((i % N) + 0.5)) / N, y: y0 + (h * (Math.floor(i / N) + 0.5)) / N};
        if (!pointInPolygon(p, r.polygon) || (r.holes ?? []).some(q => pointInPolygon(p, q))) continue;
        // a little drawn to the middle, so that a rectangle's point is its centre
        const d = clear(p) - 0.02 * Math.hypot(p.x - x0 - w / 2, p.y - y0 - h / 2);
        if (d > far) [best, far] = [p, d];
    }
    return best;
}

export type FloorKind = 'wood' | 'planks' | 'tile' | 'stone' | 'concrete' | 'paving' | 'grass' | 'carpet' | 'gravel' | 'soil' | 'water' | 'plain';
/** What a floor is made of, in words other programs understand. */
export function floorKind(f: Finish): FloorKind {
    const def = materialDef(f.material), id = def.id;
    if (/grass|lawn|meadow/.test(id)) return 'grass';
    if (/gravel|pebbles|chippings|sand$/.test(id)) return 'gravel';
    if (/soil|bark|flower/.test(id)) return 'soil';
    if (id === 'water') return 'water';
    if (/paving|asphalt|brick|clinker|cobble/.test(id)) return 'paving';
    if (/concrete|screed/.test(id) && !id.startsWith('tiles')) return 'concrete';
    if (def.category === 'tiles') return 'tile';
    if (def.category === 'stone') return 'stone';
    if (def.category === 'carpet' || def.category === 'fabric') return 'carpet';
    if (def.category === 'wood') return ['cork', 'linoleum'].includes(id) ? 'plain' : Number(finishParams(f)['width'] ?? 0) >= 0.16 ? 'planks' : 'wood';
    return 'plain';
}
// one word for one thing: a bricklayer's and a paver's names for the ways tiles are laid, too
const SAME: Record<string, string> = {stretcher: 'half', stack: 'straight', rows: 'wild'};
/** How long and how high a brick is (materials/paint/stone.ts). */
const BRICKS: Record<string, [number, number]> = {df: [0.24, 0.052], nf: [0.24, 0.071], '2df': [0.24, 0.113], long: [0.49, 0.04]};
/** Length and width of one piece of a floor in metres, and how the pieces are laid, as the material is painted. */
export function floorLaid(f: Finish): {size?: [number, number]; pattern?: string} {
    const p = finishParams(f), id = materialDef(f.material).id, n = (k: string): number => (typeof p[k] === 'number' ? p[k] : 0);
    const shape = typeof p['format'] === 'string' && !BRICKS[p['format']] && p['format'] !== 'rect' ? p['format'] : undefined;
    const laid = shape ?? p['pattern'] ?? p['bond'], pattern = typeof laid === 'string' ? (SAME[laid] ?? laid) : undefined;
    let size: [number, number] = [n('length') || n('width') || n('size'), n('length') ? n('width') : n('height') || n('width') || n('size')];
    if (id === 'paving-clinker') size = [0.2, 0.1];
    // half as wide as long
    else if (id === 'paving-concrete') size = [n('width'), n('width') / 2];
    else if (BRICKS[String(p['format'])]) size = BRICKS[String(p['format'])]!;
    else if (shape === 'herringbone' || shape === 'basket') size = [Math.max(...size, 2 * Math.min(...size)), Math.min(...size)];
    // round ones, those with many corners and squares on their corner have one measure
    else if (shape || pattern === 'diagonal') size = [size[0], size[0]];
    return {...(size[0] > 0 && size[1] > 0 ? {size} : {}), ...(pattern ? {pattern} : {})};
}
/** The name of a texture, in a word Sweet Home 3D users and feezal's importer know. */
export const floorTexture: Record<FloorKind, string | undefined> = {
    wood: 'Parquet', planks: 'Parquet planks', tile: 'Tiles', stone: 'Stone tiles', concrete: 'Concrete', paving: 'Paving', gravel: 'Gravel', grass: 'Grass',
    soil: undefined, water: undefined, carpet: undefined, plain: undefined,
};
/** The colours of leaves at every corner: light and young outside, dark within. A file has no pictures to show that. */
export function leafColors({finish, mesh, plant}: Pick<Part, 'finish' | 'mesh' | 'plant'>): number[] | null {
    const {tint} = mesh;
    if (!plant || !tint || tint.length * 3 !== mesh.positions.length * 2) return null;
    const c = [1, 3, 5].map(i => Number.parseInt(colorOf(finish).slice(i, i + 2), 16)), out: number[] = [];
    for (let i = 0; i < tint.length; i += 2) {
        const hue = tint[i + 1]!, k = Math.sqrt(tint[i]!), by = hue > 0 ? [0.16, 0.08, -0.14] : [0.14, 0.07, -0.01];
        c.forEach((v, j) => out.push(Math.max(0, Math.min(255, Math.round(v * k * (1 + by[j]! * hue))))));
    }
    return out;
}
export const colorOf = (f: Finish): string => finishLook(f).color;

/** Where a lamp's light comes from inside the piece, for formats that want it relative. */
export const lampsOf = (i: Item) => lightsOf(itemType(i.type), i, i.params);
/** What the lamp on a thing is called when it is a piece of its own for others: the candles of a tree. */
export const lightName = (i: Item): string => i.lightName || t('io.lightOf', {name: itemName(i)});
/** Its id then; the tree keeps its own. */
export const lampId = (i: Item): string => `${i.id}~${itemType(i.type)?.lamp?.id ?? 'lamp'}`;
/** Is this part of a thing the lamp on it? */
export const isLampPart = (i: Item, part: string | undefined): boolean => itemType(i.type)?.lamp?.slots.includes(part ?? '') ?? false;
export const itemParams = (i: Item) => {
    const type = itemType(i.type);
    return type ? resolveParams(type, i.params) : {};
};
