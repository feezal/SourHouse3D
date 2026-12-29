// A foreign model as a type of the catalogue: 'asset:<id>'.
import type {CatalogCategory, ItemPart, ItemSize, ItemType, PlanPath} from '../../catalog/types.ts';
import type {MeshData, V3} from '../../geom/mesh.ts';
import type {Asset, Id} from '../../model/types.ts';
import type {ModelData, ModelMeta, ModelPart, ModelSlot} from './model.ts';

export const typeId = (asset: Id): string => `asset:${asset}`;

/** Slots with names like "2_3" or "material001" say nothing; numbered ones do. */
const slotLabel = (s: ModelSlot, i: number): string => {
    const n = s.name.replace(/[_-]+/g, ' ').trim();
    return /\p{L}{3}/u.test(n) && !/^(material|mat|default|group|mesh|colou?r|rectangle|box|line|object|plane|cylinder)[\s\d]*$/i.test(n) ? n.slice(0, 40) : `Material ${i + 1}`;
};

/** The unit box stretched to a size, with texture coordinates in metres laid from the side a face looks to. */
function stretch(p: ModelPart, {w, d, h}: ItemSize): MeshData {
    const n = p.positions.length / 3, positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), uvs = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
        const k = i * 3, x = p.positions[k]! * w, y = p.positions[k + 1]! * h, z = p.positions[k + 2]! * d;
        const nx = p.normals[k]! / w, ny = p.normals[k + 1]! / h, nz = p.normals[k + 2]! / d, l = Math.hypot(nx, ny, nz) || 1;
        positions[k] = x; positions[k + 1] = y; positions[k + 2] = z;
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
        build(size) {
            if (!data) return [];
            const key = `${size.w}|${size.d}|${size.h}`, known = built.get(key);
            if (known) return known;
            const parts = data.parts.map((p): ItemPart => {
                const s = data.slots[p.slot]!, mesh = stretch(p, size);
                return {
                    slot: s.id, mesh, ...(s.glass ? {glass: true} : {}), ...(s.glow ? {glow: true} : {}), ...(s.doubleSided ? {doubleSided: true} : {}),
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
        const all = lights.length <= 3 ? lights : [{...mid, color: lights[0]!.color}];
        type.light = size => all.map(l => ({
            position: [(l.x - 0.5) * size.w, l.z * size.h, (l.y - 0.5) * size.d] as V3, kind: 'point' as const, power: 1 / all.length, color: warm(l.color),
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
