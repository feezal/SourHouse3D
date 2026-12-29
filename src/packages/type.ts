// One piece of a package as a type of the catalogue.
import {contours} from '../io/sh3d-import/outline.ts';
import {itemTypeOf, typeId} from '../io/sh3d-import/item-type.ts';
import type {ModelData, ModelMeta} from '../io/sh3d-import/model.ts';
import type {ItemPart, ItemSize, ItemType, Params, ParamSpec, PlanPath, SlotSpec} from '../catalog/types.ts';
import type {V3} from '../geom/mesh.ts';
import type {Asset, Finish} from '../model/types.ts';
import {contentId} from '../io/content-id.ts';
import {ASSET, UNKNOWN, AXES, LIMITS, both, type ModelDef, type PackageDef, type Surface} from './format.ts';
import {writePiece} from './file.ts';
import {Values, buildRecipe, planOf, toM} from './recipe.ts';

/** A piece, checked. */
export interface Piece { asset: Asset; pack: PackageDef; model: ModelDef }
/** which piece of which package it is, in whatever version */
export const originOf = (pack: PackageDef, m: ModelDef): string => `${pack.id}/${m.id}`;

export function pieceOf(pack: PackageDef, m: ModelDef, files: ReadonlyMap<string, Uint8Array>, lang: 'de' | 'en' = 'en'): Piece & {bytes: Uint8Array<ArrayBuffer>} {
    const bytes = writePiece(pack, m, m.glb ? files.get(m.glb) : undefined);
    return {pack, model: m, bytes, asset: {
        id: contentId(bytes), name: both(m.name)[lang], kind: 'model', format: ASSET, size: [toM(m.size.width), toM(m.size.depth), toM(m.size.height)], ...(pack.author === UNKNOWN ? {} : {creator: pack.author}), ...(pack.license === UNKNOWN ? {} : {license: pack.license}), origin: originOf(pack, m),
    }};
}

const finishOf = (s: Surface): Finish => ({
    material: s.material ?? 'paint', ...(s.color ? {color: s.color} : {}), ...(s.settings && Object.keys(s.settings).length ? {params: s.settings} : {}), ...(s.turnGrain ? {rotation: 90} : {}),
});
export const slotOf = (s: Surface): SlotSpec => ({id: s.id, label: both(s.name ?? s.id), finish: finishOf(s)});

export const paramSpecs = (p: NonNullable<ModelDef['parameters']>[number]): ParamSpec => {
    const label = both(p.name), {id} = p;
    if (p.type === 'switch') return {id, label, type: 'boolean', default: p.default};
    if (p.type === 'choice') return {id, label, type: 'select', default: p.default, options: p.options.map(o => ({value: o.id, label: both(o.name)}))};
    const k = p.unit === 'mm' ? 0.001 : 1, n = (v: number) => Math.round(v * k * 1e6) / 1e6, step = p.step ?? (p.unit === 'mm' ? 10 : 1);
    return {id, label, type: 'number', default: n(p.default), min: n(p.min), max: n(p.max), step: n(step), unit: p.unit === 'mm' ? 'm' : p.unit === 'degrees' ? '°' : ''};
};
export const paramsFrom = (m: ModelDef, given: Record<string, number | boolean | string> = {}): Params =>
    Object.fromEntries((m.parameters ?? []).filter(p => given[p.id] !== undefined).map(p => [p.id, p.type === 'number' && p.unit === 'mm' ? toM(given[p.id] as number) : given[p.id]!]));
export const sizeOf = (m: ModelDef, part: Partial<ModelDef['size']> = {}): ItemSize => ({w: toM(part.width ?? m.size.width), d: toM(part.depth ?? m.size.depth), h: toM(part.height ?? m.size.height)});
/** the smallest and the largest a person may make it; half and double where nothing is said */
export function rangeOf(m: ModelDef): {min: ModelDef['size']; max: ModelDef['size']} {
    const side = (a: (typeof AXES)[number], k: number, given: Partial<ModelDef['size']> | undefined) =>
        (!m.resize?.includes(a) ? m.size[a] : given?.[a] ?? Math.min(LIMITS.largest, Math.max(LIMITS.smallest, Math.round(m.size[a] * k))));
    const all = (k: number, given: Partial<ModelDef['size']> | undefined) => Object.fromEntries(AXES.map(a => [a, side(a, k, given)])) as unknown as ModelDef['size'];
    return {min: all(0.5, m.min), max: all(2, m.max)};
}

/** `data` only for a GLB: what was read of it */
export const typeOf = (piece: Piece, data: ModelData | null): ItemType => (piece.model.glb ? glbType(piece, data) : recipeType(piece));

/** What is the same for a recipe and for a GLB. */
function shared(piece: Piece): Omit<ItemType, 'slots' | 'build'> {
    const {asset, model: m, pack} = piece, name = both(m.name), {min, max} = rangeOf(m);
    return {
        id: typeId(asset.id), name, category: m.category, size: sizeOf(m), mount: m.place ?? 'floor',
        keywords: [...new Set([...(m.keywords ?? []), ...`${name.de} ${name.en} ${pack.id} ${pack.author} import`.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(x => x.length > 1)])],
        resize: {w: m.resize?.includes('width') ?? false, d: m.resize?.includes('depth') ?? false, h: m.resize?.includes('height') ?? false}, min: sizeOf({...m, size: min}), max: sizeOf({...m, size: max}),
        ...(m.sizes?.length ? {sizes: m.sizes.map(s => ({label: both(s.name), size: sizeOf(m, s.size), params: paramsFrom(m, s.parameters)}))} : {}),
        ...(m.elevation ? {elevation: toM(m.elevation)} : {}), ...(m.backToWall ?? m.place === 'wall' ? {snapBack: true} : {}), ...(m.standOn ? {surface: m.standOn / m.size.height} : {}),
        ...(m.place === 'ceiling' ? {hangs: true} : {}),
    };
}
const WARM = '#ffe2bd';
function lightsOf(m: ModelDef, values: Values): Pick<ItemType, 'light'> {
    const {lights} = m;
    if (!lights?.length) return {};
    return {light: size => {
        const env = values.env(size, {});
        return lights.map(l => ({position: l.at.map(n => (values.of(n, env) || 0) / 1000) as V3, kind: l.kind === 'spot' ? 'spot' as const : 'point' as const, power: (l.power ?? 1) / (l.power === undefined ? lights.length : 1), color: l.color ?? WARM}));
    }};
}

/** How many sizes of one piece are kept. */
const KEPT = 12;
export function recipeType(piece: Piece): ItemType {
    const {model: m} = piece, values = new Values(m), built = new Map<string, ItemPart[]>(), drawn = new Map<string, PlanPath[]>();
    const kept = <T>(map: Map<string, T>, size: ItemSize, params: Params, make: () => T): T => {
        const key = JSON.stringify([size.w, size.d, size.h, params]);
        let x = map.get(key);
        if (x === undefined) {
            if (map.size >= KEPT) map.delete(map.keys().next().value!);
            map.set(key, x = make());
        }
        return x;
    };
    const build = (size: ItemSize, params: Params): ItemPart[] => kept(built, size, params, () => {
        try {
            return buildRecipe(m, values, size, params);
        } catch (e) {
            // too much of something at this size: better a plain box than a house that does not open
            console.warn(`${m.id}:`, e instanceof Error ? e.message : e);
            const box: ModelDef = {...m, values: {}, shapes: [{shape: 'box', surface: m.surfaces![0]!.id, size: ['width', 'height', 'depth']}]};
            return buildRecipe(box, new Values(box), size, params);
        }
    });
    return {
        ...shared(piece), slots: (m.surfaces ?? []).map(slotOf), ...(m.parameters?.length ? {params: m.parameters.map(paramSpecs)} : {}), ...lightsOf(m, values), build,
        symbol: (size, params) => kept(drawn, size, params, () => planOf(m, values, size, params) ?? seenFromAbove(build(size, params), size)),
    };
}
/** What one sees of closed parts from above, for a piece that brings no symbol. */
export function seenFromAbove(parts: readonly ItemPart[], {w, d, h}: ItemSize): PlanPath[] {
    const solids = parts.map(p => {
        const [x, y, z] = p.pivot ?? [0, 0, 0];
        return {indices: p.mesh.indices, positions: p.mesh.positions.map((v, i) => (i % 3 === 0 ? (v + x) / w : i % 3 === 1 ? (v + y) / h : (v + z) / d))};
    });
    const r = (v: number) => Math.round(v * 1000) / 1000, by = new Map<PlanPath['style'], string>();
    for (const c of contours(solids, w, d)) by.set(c.style, `${by.get(c.style) ?? ''}M${c.points.map(p => `${r(p.x * w)} ${r(p.y * d)}`).join('L')}z`);
    return [...by].map(([style, d]) => ({style, d}));
}

const endsOf = (k: NonNullable<ModelDef['keep']>): NonNullable<ModelMeta['keep']> => {
    const m = (e?: [number, number]): [number, number] | undefined => e && [toM(e[0]), toM(e[1])], w = m(k.width), d = m(k.depth), h = m(k.height);
    return {...(w ? {w} : {}), ...(d ? {d} : {}), ...(h ? {h} : {})};
};
/** `data` null: not read yet, an empty place of the right size */
export function glbType(piece: Piece, data: ModelData | null): ItemType {
    const {model: m} = piece, values = new Values(m), meta: ModelMeta = {category: m.category, mount: m.place ?? 'floor', ...(m.keep ? {keep: endsOf(m.keep)} : {})}, base = itemTypeOf(piece.asset, data, meta);
    const said = new Map((m.surfaces ?? []).map(s => [s.id, s])), slots = (data?.slots ?? []).map((s, i): SlotSpec => {
        const own = said.get(s.name), usual = base.slots[i]!;
        return own ? {id: s.id, label: own.name ? both(own.name) : usual.label, finish: own.material || own.color ? {...(own.material ? finishOf(own) : usual.finish), ...(own.color ? {color: own.color} : {})} : usual.finish} : usual;
    });
    // a material that was named takes the place of the picture in the file
    const plain = new Set((data?.slots ?? []).filter(s => said.get(s.name)?.material).map(s => s.id));
    return {
        ...base, ...shared(piece), slots, ...lightsOf(m, values), ...(data ? {} : {pending: true}),
        build: (size, params) => (plain.size ? base.build(size, params).map(p => (plain.has(p.slot) ? {...p, picture: undefined} : p)) : base.build(size, params)),
        symbol: (size, params) => planOf(m, values, size, params) ?? base.symbol!(size, params),
    };
}
