// How a picture of the person's own hangs in a frame: which part of it is seen, how large, and the sheet it is printed on. Pure.
import type {MeshData, V3} from '../geom/mesh.ts';
import {r4, rotate} from '../geom/vec.ts';
import type {HomeDoc, Id, Item, Pt} from '../model/types.ts';
import {BUILT_IN, BUILT_IN_SIZE} from './screen-picture.ts';
import type {Frame, Hung, ItemPart, ItemSize, ItemType, OwnPicture} from './types.ts';

type Params = Record<string, number | string | boolean>;
const share = (v: number | undefined): number => Math.min(1, Math.max(0, v ?? 0.5));

export interface Crop {
    /** left, right, top and bottom of what is seen, as shares of the picture */
    u0: number; u1: number; v0: number; v1: number;
    /** metres */
    w: number; h: number;
}
/** The part of a picture that is seen in a field, and its size there. Its proportions are always the picture's own. */
export function cropOf(p: Pick<Hung, 'width' | 'height' | 'whole' | 'x' | 'y' | 'zoom'>, field: {w: number; h: number}): Crop {
    const own = p.width / p.height, its = field.w / field.h;
    if (p.whole) return {u0: 0, u1: 1, v0: 0, v1: 1, w: own > its ? field.w : field.h * own, h: own > its ? field.w / own : field.h};
    const zoom = Math.max(1, p.zoom ?? 1), u = Math.min(1, its / own) / zoom, v = Math.min(1, own / its) / zoom;
    const u0 = share(p.x) * (1 - u), v0 = share(p.y) * (1 - v);
    return {u0, u1: u0 + u, v0, v1: v0 + v, w: field.w, h: field.h};
}

/** The printed sheet, looking to the front; `at` = the middle of the field's lower edge. */
export function printed(slot: string, at: V3, field: {w: number; h: number}, p: Hung): ItemPart {
    const c = cropOf(p, field), [x0, x1] = [at[0] - c.w / 2, at[0] + c.w / 2], y0 = at[1] + (field.h - c.h) / 2, y1 = y0 + c.h, [l, r] = p.flipped ? [c.u1, c.u0] : [c.u0, c.u1];
    const mesh: MeshData = {
        positions: Float32Array.from([x0, y0, at[2], x1, y0, at[2], x1, y1, at[2], x0, y1, at[2]]), normals: Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
        uvs: Float32Array.from([l, 1 - c.v1, r, 1 - c.v1, r, 1 - c.v0, l, 1 - c.v0]), indices: Uint32Array.from([0, 1, 2, 0, 2, 3]),
    };
    return {slot, mesh, picture: {mesh, image: {id: p.id, own: true, width: p.width, height: p.height, under: '#ffffff', ...(p.moves ? {moves: true} : {})}}};
}
export function shifted(p: ItemPart, by: V3): ItemPart {
    const mesh = {...p.mesh, positions: p.mesh.positions.map((v, i) => v + by[i % 3]!)};
    return {...p, mesh, ...(p.picture ? {picture: {...p.picture, mesh}} : {})};
}
/** The same for one that leans: its top goes back by so many degrees about its lower edge, then it is moved. */
export function leant(p: ItemPart, by: V3, degrees: number): ItemPart {
    const c = Math.cos(degrees * Math.PI / 180), s = Math.sin(degrees * Math.PI / 180);
    const turned = (list: Float32Array): Float32Array => list.map((v, i) => (i % 3 === 1 ? v * c + list[i + 1]! * s : i % 3 === 2 ? v * c - list[i - 1]! * s : v));
    const mesh = {...p.mesh, positions: turned(p.mesh.positions), normals: turned(p.mesh.normals)};
    return shifted({...p, mesh, ...(p.picture ? {picture: {...p.picture, mesh}} : {})}, by);
}

/** The same on a screen that is on: what is see-through in it is black there, and so is what it leaves free. */
export function shining(slot: string, at: V3, field: {w: number; h: number}, p: Hung): ItemPart {
    const s = printed(slot, at, field, p), own = s.picture!;
    return {...s, screen: true, finish: {material: 'screen', color: '#000000'}, picture: {...own, image: {...own.image as OwnPicture, under: '#000000'}}};
}
const builtIn = (flipped: boolean): Hung => ({id: BUILT_IN, ...BUILT_IN_SIZE, ...(flipped ? {flipped: true} : {})});

/** What hangs in a piece, by frame. Undefined when it is nothing: such a piece is built as if there were no own pictures. */
export function hungIn(doc: Pick<HomeDoc, 'assets'>, type: ItemType, item: Item, params: Params): (Hung | undefined)[] | undefined {
    if (!type.frames || (type.display ? !item.light?.on : !item.pictures)) return undefined;
    const list = type.frames(item, params).map((_, i): Hung | undefined => {
        const p = item.pictures?.[i], of = p && doc.assets[p.asset], size = of?.pixels;
        if (!p || !size) return type.display ? builtIn(item.mirrored === true) : undefined;
        const {asset, ...how} = p;
        return {...how, id: asset, width: size[0], height: size[1], ...(item.mirrored ? {flipped: true} : {}), ...(type.display && of.format === 'gif' ? {moves: true} : {})};
    });
    return list.some(Boolean) ? list : undefined;
}

/** The size of a piece with one frame at which the picture is seen whole and fills it: the width stays, or the height. Null: outside of what the piece can be. */
export function fittedSize(type: ItemType, size: ItemSize, params: Params, ratio: number, keep: 'w' | 'h'): ItemSize | null {
    const vary = keep === 'w' ? 'h' : 'w', of = (v: number): ItemSize => ({...size, [vary]: v});
    // grows with what is varied, and is 0 where the field has the picture's proportions
    const off = (v: number): number => {
        const {field} = type.frames!(of(v), params)[0]!, r = field.w / field.h / ratio;
        return field.w <= 0 || field.h <= 0 ? -1 : vary === 'h' ? 1 / r - 1 : r - 1;
    };
    let lo = type.min?.[vary] ?? 0.05, hi = type.max?.[vary] ?? 10;
    if (off(lo) > 0 || off(hi) < 0) return null;
    for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (off(mid) < 0) lo = mid;
        else hi = mid;
    }
    return of(r4((lo + hi) / 2));
}

/** The frame a point of the world is in, or the nearest one. `floor` = the level's elevation. */
export function frameAt(type: ItemType, item: Item, params: Params, floor: number, [x, y, z]: V3): number {
    const q: Pt = rotate({x: x - item.x, y: z - item.y}, -item.rotation), lx = item.mirrored ? -q.x : q.x, ly = y - floor - item.elevation;
    const away = (f: Frame): number => Math.hypot(Math.max(0, Math.abs(lx - f.x) - f.w / 2), Math.max(0, f.y - ly, ly - f.y - f.h));
    const all = (type.frames?.(item, params) ?? []).map(away);
    return Math.max(0, all.indexOf(Math.min(...all)));
}

/** The pictures (not the models) that something in the house shows. */
export function shownPictures(doc: Pick<HomeDoc, 'items' | 'underlays'>): Set<Id> {
    const used = new Set(Object.values(doc.underlays).map(u => u.assetId));
    for (const i of Object.values(doc.items)) for (const p of Object.values(i.pictures ?? {})) used.add(p.asset);
    return used;
}
export const hasOwnPictures = (doc: Pick<HomeDoc, 'items'>): boolean => Object.values(doc.items).some(i => i.pictures && Object.keys(i.pictures).length > 0);
