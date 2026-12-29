// A foreign model as a type of the catalogue: 'asset:<id>'.
import type {CatalogCategory, ItemPart, ItemSize, ItemType, ParamSpec, PlanPath} from '../../catalog/types.ts';
import type {MeshData, V3} from '../../geom/mesh.ts';
import type {Asset, Id} from '../../model/types.ts';
import type {ModelData, ModelMeta, ModelPart, ModelSlot} from './model.ts';

export const typeId = (asset: Id): string => `asset:${asset}`;

/** Slots with names like "2_3" or "material001" say nothing; numbered ones do. */
const slotLabel = (s: ModelSlot, i: number): string => {
    const n = s.name.replace(/[_-]+/g, ' ').trim();
    return /\p{L}{3}/u.test(n) && !/^(material|mat|default|group|mesh|colou?r|rectangle|box|line|object|plane|cylinder)[\s\d]*$/i.test(n) ? n.slice(0, 40) : `Material ${i + 1}`;
};

/**
 * One side of the unit box to its length. With ends that keep their shape only the middle stretches, as with a picture frame; where there is no
 * room for both ends they shrink. Gives the place, and how much it is stretched there.
 */
type Side = (u: number) => [at: number, stretch: number];
function sideOf(natural: number, long: number, ends?: [number, number]): Side {
    if (!ends || natural <= ends[0] + ends[1]) return u => [u * long, long];
    const [a, b] = ends, shrink = Math.min(1, long / (a + b)), middle = (long - (a + b) * shrink) / (natural - a - b);
    return u => {
        const p = u * natural;
        if (p <= a) return [p * shrink, natural * shrink];
        if (p >= natural - b) return [long - (natural - p) * shrink, natural * shrink];
        return [a * shrink + (p - a) * middle, natural * Math.max(middle, 1e-6)];
    };
}
type Sides = [x: Side, y: Side, z: Side];
/** x and z are counted from the middle */
const point = ([x, y, z]: Sides, {w, d}: ItemSize, u: readonly number[]): V3 => [x(u[0]! + 0.5)[0] - w / 2, y(u[1]!)[0], z(u[2]! + 0.5)[0] - d / 2];

/** The unit box stretched to a size, with texture coordinates in metres laid from the side a face looks to. */
function stretch(p: ModelPart, {w, d}: ItemSize, [sx, sy, sz]: Sides, [ox, oy, oz]: V3): MeshData {
    const n = p.positions.length / 3, positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), uvs = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
        const k = i * 3, [ax0, ex] = sx(p.positions[k]! + 0.5), [y, ey] = sy(p.positions[k + 1]!), [az0, ez] = sz(p.positions[k + 2]! + 0.5), x = ax0 - w / 2, z = az0 - d / 2;
        const nx = p.normals[k]! / ex, ny = p.normals[k + 1]! / ey, nz = p.normals[k + 2]! / ez, l = Math.hypot(nx, ny, nz) || 1;
        positions[k] = x - ox; positions[k + 1] = y - oy; positions[k + 2] = z - oz;
        normals[k] = nx / l; normals[k + 1] = ny / l; normals[k + 2] = nz / l;
        const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
        const flat = ay >= ax && ay >= az;
        uvs[i * 2] = flat || az >= ax ? x : z;
        uvs[i * 2 + 1] = flat ? -z : y;
    }
    return {positions, normals, uvs, indices: p.indices};
}
function pictured(m: MeshData, p: ModelPart, s: ModelSlot): MeshData {
    if (!s.metres && p.uvs) return {...m, uvs: p.uvs};
    const [mw, mh] = s.metres ?? [1, 1], c = Math.cos(s.angle ?? 0), q = Math.sin(s.angle ?? 0), uvs = new Float32Array(m.uvs.length);
    for (let i = 0; i < uvs.length; i += 2) {
        const u = m.uvs[i]!, v = m.uvs[i + 1]!;
        uvs[i] = (c * u + q * v) / mw;
        uvs[i + 1] = (c * v - q * u) / mh;
    }
    return {...m, uvs};
}

/** Its own point and movement; what slides goes as far as it was told, however large the piece is. */
function moveOf(p: ModelPart, sides: Sides, size: ItemSize, state: number): Pick<ItemPart, 'motion' | 'pivot' | 'state'> {
    const {how, at, by, along} = p.move!;
    if (how === 'slides') return {motion: {type: 'slide', by: [0, 1, 2].map(k => (k === along ? by : 0)) as V3}, pivot: [0, 0, 0], state};
    return {motion: how === 'turns' ? {type: 'hinge', turn: -by} : {type: 'tilt', turn: -by}, pivot: point(sides, size, at), state};
}
/** How far everything that moves is open, in percent: a model that has such parts gets this by itself. */
export const OPEN: ParamSpec = {id: 'open', label: {de: 'Geöffnet', en: 'Open'}, type: 'number', default: 0, min: 0, max: 100, step: 10, unit: '%'};

/** How many sizes of one model are kept: equal pieces share their meshes. */
const KEPT = 16;

export function itemTypeOf(asset: Asset, data: ModelData | null, meta: ModelMeta): ItemType {
    const [w, d, h] = asset.size ?? (data ? [data.size[0], data.size[2], data.size[1]] : [1, 1, 1]);
    const built = new Map<string, ItemPart[]>();
    const category: CatalogCategory = meta.category ?? 'decor';
    const lights = data?.lights ?? [];
    const type: ItemType = {
        id: typeId(asset.id), name: {de: asset.name, en: asset.name}, category,
        keywords: [...new Set(`${asset.name} ${asset.creator ?? ''} import`.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(x => x.length > 1))],
        size: {w: w!, d: d!, h: h!}, mount: meta.mount ?? 'floor', slots: (data?.slots ?? []).filter(s => !meta.hide?.includes(s.name))
            .map((s, i) => ({id: s.id, label: {de: slotLabel(s, i), en: slotLabel(s, i)}, finish: s.finish})),
        ...(meta.mount === 'wall' ? {snapBack: true} : {}), ...(meta.elevation ? {elevation: meta.elevation} : {}),
        ...(meta.roof ? {roof: true} : {}), ...(meta.hole?.length ? {hole: meta.hole} : {}),
        ...(data?.parts.some(p => p.move) ? {params: [OPEN]} : {}),
        build(size, params) {
            if (!data) return [];
            const state = Math.min(1, Math.max(0, Number(params['open'] ?? 0) / 100)) || 0, key = `${size.w}|${size.d}|${size.h}|${state}`, known = built.get(key);
            if (known) return known;
            const sides: Sides = [sideOf(w!, size.w, meta.keep?.w), sideOf(h!, size.h, meta.keep?.h), sideOf(d!, size.d, meta.keep?.d)];
            const parts = data.parts.map((p): ItemPart => {
                const s = data.slots[p.slot]!, move = p.move ? moveOf(p, sides, size, state) : {}, mesh = stretch(p, size, sides, move.pivot ?? [0, 0, 0]);
                return {
                    slot: s.id, mesh, ...move, ...(s.glass ? {glass: true} : {}), ...(s.glow ? {glow: true} : {}), ...(s.doubleSided ? {doubleSided: true} : {}),
                    ...(s.picture ? {picture: {image: s.picture, mesh: pictured(mesh, p, s)}} : {}),
                };
            });
            if (built.size >= KEPT) built.delete(built.keys().next().value!);
            built.set(key, parts);
            return parts;
        },
        symbol: size => symbolOf(data, size, meta.roof === true),
    };
    if (lights.length > 0) {
        // a chandelier with twelve bulbs is one light for the renderer
        const mid = lights.reduce((s, l) => ({x: s.x + l.x / lights.length, y: s.y + l.y / lights.length, z: s.z + l.z / lights.length}), {x: 0, y: 0, z: 0});
        const all = lights.length <= 3 ? lights : [{...mid, color: lights[0]!.color, spot: lights.every(l => l.spot)}];
        type.light = size => all.map(l => ({
            position: [(l.x - 0.5) * size.w, l.z * size.h, (l.y - 0.5) * size.d] as V3, kind: l.spot ? 'spot' as const : 'point' as const, power: 1 / all.length, color: warm(l.color),
        }));
    }
    return type;
}
/** Sweet Home 3D's sources are grey: their brightness is in the colour, ours in the power. */
function warm(color: string | undefined): string {
    if (!color) return '#ffe2bd';
    const c = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)), max = Math.max(...c), min = Math.min(...c);
    if (max - min < 12) return '#ffe2bd';
    return `#${c.map(v => Math.round((v / max) * 255).toString(16).padStart(2, '0')).join('')}`;
}

function symbolOf(data: ModelData | null, size: ItemSize, roof: boolean): PlanPath[] {
    const r = (v: number) => Math.round(v * 1000) / 1000;
    // a roof must not cover the rooms under it: its edge is enough
    if (!data || roof) return [{style: 'dash', d: `M${r(-size.w / 2)} ${r(-size.d / 2)}h${r(size.w)}v${r(size.d)}h${r(-size.w)}z`}];
    const by = new Map<PlanPath['style'], string>();
    // one path per style: the holes of an outline stay holes
    data.symbol.forEach(c => {
        const d = `M${c.points.map(p => `${r(p.x * size.w)} ${r(p.y * size.d)}`).join('L')}z`;
        by.set(c.style, (by.get(c.style) ?? '') + d);
    });
    return [...by].map(([style, d]) => ({style, d}));
}
