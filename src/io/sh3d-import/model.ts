// A foreign model → what a catalogue type needs: triangles per material in a unit box (x and z −½…½, y 0…1), finishes, lamps and
// the plan symbol. Pure except for the pictures, whose decoder is handed in: Node has none.
import {strFromU8} from 'fflate';
import type {Finish, Pt} from '../../model/types.ts';
import type {CatalogCategory, Picture} from '../../catalog/types.ts';
import {contours, type Contour} from './outline.ts';
import {guessMaterial, parseMtl, parseObj, type MtlMaterial, type ObjPart} from './obj.ts';

/** What the importer knows about a model beyond its file. Kept beside it in the asset (`sourhouse.json`). */
export interface ModelMeta {
    /** 9 numbers, row by row: applied before the model is fitted into its box */
    rotation?: number[];
    /** radians and the untilted size in metres: Sweet Home 3D tilts the finished piece */
    tilt?: {pitch: number; roll: number; size: [number, number, number]; mirrored?: boolean};
    /** materials that are not shown */
    hide?: string[];
    /** pictures put on materials ('*': all): entry in the asset and the metres one repeat covers; without: as the model lays it */
    pictures?: Record<string, {file: string; metres?: [number, number]; angle?: number}>;
    backFace?: boolean;
    /** a lamp: fractions of the box (width, depth from the back, height), and materials that glow */
    lights?: {x: number; y: number; z: number; color?: string}[];
    glow?: string[];
    /** the hole it needs in the floor above, unit square from the back left corner */
    hole?: Pt[][];
    roof?: boolean;
    category?: CatalogCategory;
    mount?: 'floor' | 'wall' | 'ceiling';
    elevation?: number;
    /** metres at both ends of a side (left/right, underside/top, back/front) that keep their shape when the piece grows; only what is between stretches */
    keep?: {w?: [number, number]; h?: [number, number]; d?: [number, number]};
}

export interface ModelSlot {
    id: string;
    /** the material's name in the file */
    name: string;
    finish: Finish;
    glass?: boolean;
    glow?: boolean;
    doubleSided?: boolean;
    picture?: Picture;
    /** metres one repeat covers; undefined: the model's own coordinates count repeats */
    metres?: [number, number];
    angle?: number;
}
/** A part that moves, as in the kit (Motion): its point in the unit box; how far, in radians or metres; `along`: x, y or z */
export interface ModelMove { how: 'turns' | 'tips' | 'slides'; at: [number, number, number]; by: number; along: 0 | 1 | 2 }
export interface ModelPart { move?: ModelMove; slot: number; positions: Float32Array; normals: Float32Array; uvs: Float32Array | null; indices: Uint32Array }
export interface ModelData {
    /** natural size in metres */
    size: [number, number, number];
    slots: ModelSlot[];
    parts: ModelPart[];
    symbol: Contour[];
    lights: {x: number; y: number; z: number; color?: string; spot?: boolean}[];
    triangles: number;
    /** triangles of the file when foliage was thinned out */
    from?: number;
}

export type DecodePicture = (bytes: Uint8Array, id: string) => Promise<{picture: Picture; average: string} | null>;

export const hex = (c: readonly number[]): string => `#${c.slice(0, 3).map(v => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`;

const slotId = (name: string): string => name.trim().replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 60) || 'material';

const METAL = /chrom|steel|stahl|alumin|metal|inox|brass|messing/i;
/** The finish that comes nearest to an MTL material. */
export function finishOf(name: string, m: MtlMaterial, color = hex(m.color)): Finish {
    if (m.opacity < 0.99) return {material: 'glass', color, params: {opacity: Math.round(Math.min(0.95, Math.max(0.12, m.opacity)) * 100) / 100}};
    if (METAL.test(name) && !m.map) return {material: 'metal', color};
    return m.specular > 0.25 && m.shininess > 20 ? {material: 'lacquer', color} : {material: 'paint', color};
}

// --- normals ---------------------------------------------------------------------------------------------------------
const CREASE = Math.cos((40 * Math.PI) / 180);
/** Normals for a part without: smooth across edges below 40°, sharp above. Corners that need it get vertices of their own. */
export function makeNormals(part: {positions: Float32Array; uvs: Float32Array | null; indices: Uint32Array}): Omit<ModelPart, 'slot'> {
    const {positions: p, uvs, indices: t} = part, faces = t.length / 3;
    const fn = new Float32Array(faces * 3), size = new Float32Array(faces);
    const at = new Map<string, number[]>(), keys: string[] = [];
    for (let v = 0; v < p.length / 3; v++) keys.push(`${p[v * 3]},${p[v * 3 + 1]},${p[v * 3 + 2]}`);
    for (let f = 0; f < faces; f++) {
        const a = t[f * 3]! * 3, b = t[f * 3 + 1]! * 3, c = t[f * 3 + 2]! * 3;
        const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
        // not normalised: the length weighs the face by its area
        const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
        fn.set([x, y, z], f * 3);
        size[f] = Math.hypot(x, y, z) || 1;
        for (let k = 0; k < 3; k++) {
            const key = keys[t[f * 3 + k]!]!, l = at.get(key);
            if (l) l.push(f);
            else at.set(key, [f]);
        }
    }
    const pos: number[] = [], nrm: number[] = [], tex: number[] = [], idx = new Uint32Array(t.length), made = new Map<string, number>();
    for (let k = 0; k < t.length; k++) {
        const f = Math.floor(k / 3), v = t[k]!, fx = fn[f * 3]!, fy = fn[f * 3 + 1]!, fz = fn[f * 3 + 2]!;
        let x = 0, y = 0, z = 0;
        for (const g of at.get(keys[v]!)!) {
            const gx = fn[g * 3]!, gy = fn[g * 3 + 1]!, gz = fn[g * 3 + 2]!;
            if (g !== f && fx * gx + fy * gy + fz * gz < CREASE * size[f]! * size[g]!) continue;
            x += gx; y += gy; z += gz;
        }
        const l = Math.hypot(x, y, z) || 1;
        const key = `${v}|${Math.round((x / l) * 200)},${Math.round((y / l) * 200)},${Math.round((z / l) * 200)}`;
        let i = made.get(key);
        if (i === undefined) {
            i = pos.length / 3;
            pos.push(p[v * 3]!, p[v * 3 + 1]!, p[v * 3 + 2]!);
            nrm.push(x / l, y / l, z / l);
            if (uvs) tex.push(uvs[v * 2]!, uvs[v * 2 + 1]!);
            made.set(key, i);
        }
        idx[k] = i;
    }
    return {positions: new Float32Array(pos), normals: new Float32Array(nrm), uvs: uvs ? new Float32Array(tex) : null, indices: idx};
}

// --- foliage ---------------------------------------------------------------------------------------------------------
const PLANT_FROM = 14_000, PLANT_TO = 9_000, LEAF = 200;

/** The loose pieces of a part (leaves, twigs): per triangle the number of its piece. */
function pieces(p: Float32Array, t: Uint32Array): {of: Int32Array; count: number} {
    const weld = new Map<string, number>(), id = new Int32Array(p.length / 3);
    for (let v = 0; v < id.length; v++) {
        const k = `${p[v * 3]},${p[v * 3 + 1]},${p[v * 3 + 2]}`;
        let w = weld.get(k);
        if (w === undefined) weld.set(k, (w = weld.size));
        id[v] = w;
    }
    const up = Int32Array.from({length: weld.size}, (_, i) => i);
    const find = (x: number): number => {
        while (up[x] !== x) x = up[x] = up[up[x]!]!;
        return x;
    };
    for (let k = 0; k < t.length; k += 3) {
        const a = find(id[t[k]!]!);
        up[find(id[t[k + 1]!]!)] = a;
        up[find(id[t[k + 2]!]!)] = a;
    }
    const names = new Map<number, number>(), of = new Int32Array(t.length / 3);
    for (let f = 0; f < of.length; f++) {
        const r = find(id[t[f * 3]!]!);
        let n = names.get(r);
        if (n === undefined) names.set(r, (n = names.size));
        of[f] = n;
    }
    return {of, count: names.size};
}

/**
 * A tree of 60 000 triangles is thousands of loose leaves. Some of them, each a little bigger, look the same from where one looks at
 * a house. Whatever is not loose (a trunk, a pot, a sofa) is left alone.
 */
export function thinFoliage(parts: ModelPart[]): {parts: ModelPart[]; from?: number} {
    const total = parts.reduce((s, p) => s + p.indices.length / 3, 0);
    if (total <= PLANT_FROM) return {parts};
    const split = parts.map(p => pieces(p.positions, p.indices));
    if (split.reduce((s, x) => s + x.count, 0) < Math.max(300, total / 60)) return {parts};
    const sizes = split.map(({of, count}) => {
        const n = new Int32Array(count);
        for (const k of of) n[k]!++;
        return n;
    });
    const loose = sizes.reduce((s, n) => s + n.reduce((q, c) => q + (c <= LEAF ? c : 0), 0), 0);
    if (loose < total / 3) return {parts};
    const share = Math.max(0.04, Math.min(1, (PLANT_TO - (total - loose)) / loose));
    if (share >= 0.9) return {parts};
    const grow = Math.min(2.6, Math.sqrt(1 / share));
    const out = parts.map((p, i): ModelPart => {
        const {of} = split[i]!, n = sizes[i]!;
        // golden-ratio steps pick evenly and always the same ones
        const keep = Uint8Array.from(n, (c, k) => (c > LEAF || (k * 0.6180339887) % 1 < share ? 1 : 0));
        const mid = new Float64Array(n.length * 3), idx: number[] = [], owner = new Int32Array(p.positions.length / 3).fill(-1);
        for (let f = 0; f < of.length; f++) {
            const k = of[f]!;
            if (!keep[k]) continue;
            for (let c = 0; c < 3; c++) {
                const v = p.indices[f * 3 + c]!;
                idx.push(v);
                owner[v] = k;
                for (let a = 0; a < 3; a++) mid[k * 3 + a]! += p.positions[v * 3 + a]! / (n[k]! * 3);
            }
        }
        const positions = p.positions.slice();
        for (let v = 0; v < owner.length; v++) {
            const k = owner[v]!;
            if (k < 0 || n[k]! > LEAF) continue;
            for (let a = 0; a < 3; a++) positions[v * 3 + a] = mid[k * 3 + a]! + (positions[v * 3 + a]! - mid[k * 3 + a]!) * grow;
        }
        return compact({...p, positions, indices: new Uint32Array(idx)});
    }).filter(p => p.indices.length > 0);
    return {parts: out, from: total};
}

/** Only the vertices the triangles use. */
function compact(p: ModelPart): ModelPart {
    const to = new Int32Array(p.positions.length / 3).fill(-1), from: number[] = [];
    const indices = p.indices.map(v => (to[v]! < 0 ? (to[v] = from.push(v) - 1) : to[v]!));
    const pick = (a: Float32Array, n: number) => {
        const out = new Float32Array(from.length * n);
        from.forEach((v, i) => out.set(a.subarray(v * n, v * n + n), i * n));
        return out;
    };
    return {slot: p.slot, indices, positions: pick(p.positions, 3), normals: pick(p.normals, 3), uvs: p.uvs && pick(p.uvs, 2)};
}

// --- putting it together ---------------------------------------------------------------------------------------------
type M3 = [number, number, number, number, number, number, number, number, number];
const mul3 = (a: M3, b: M3): M3 => {
    const o: M3 = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) o[r * 3 + c]! += a[r * 3 + k]! * b[k * 3 + c]!;
    return o;
};
/** Points by M, normals by its cofactors (right for uneven scaling too); a mirroring matrix turns the triangles round. */
function transform(parts: readonly ModelPart[], m: M3): void {
    const [a, b, c, d, e, f, g, h, i] = m;
    const n: M3 = [e * i - f * h, f * g - d * i, d * h - e * g, c * h - b * i, a * i - c * g, b * g - a * h, b * f - c * e, c * d - a * f, a * e - b * d];
    const mirror = a * n[0] + b * n[1] + c * n[2] < 0, s = mirror ? -1 : 1;
    for (const p of parts) {
        for (const [v, q, unit] of [[p.positions, m, false], [p.normals, n, true]] as const) {
            for (let k = 0; k < v.length; k += 3) {
                const x = v[k]!, y = v[k + 1]!, z = v[k + 2]!;
                const X = q[0] * x + q[1] * y + q[2] * z, Y = q[3] * x + q[4] * y + q[5] * z, Z = q[6] * x + q[7] * y + q[8] * z;
                const l = unit ? (Math.hypot(X, Y, Z) || 1) * s : 1;
                v[k] = X / l; v[k + 1] = Y / l; v[k + 2] = Z / l;
            }
        }
        if (mirror) for (let k = 0; k < p.indices.length; k += 3) [p.indices[k + 1], p.indices[k + 2]] = [p.indices[k + 2]!, p.indices[k + 1]!];
    }
}
type V = [number, number, number];
function box(parts: readonly ModelPart[]): {min: V; size: V} {
    const min: V = [Infinity, Infinity, Infinity], max: V = [-Infinity, -Infinity, -Infinity];
    for (const {positions: p} of parts) for (let k = 0; k < p.length; k++) {
        const v = p[k]!, a = k % 3;
        if (v < min[a]!) min[a] = v;
        if (v > max[a]!) max[a] = v;
    }
    return {min, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]]};
}
/** Into the unit box. A flat model (a rug, a picture) stays flat. */
function fit(parts: readonly ModelPart[]): V {
    const {min, size} = box(parts);
    transform(parts, [1 / (size[0] || 1), 0, 0, 0, 1 / (size[1] || 1), 0, 0, 0, 1 / (size[2] || 1)]);
    const off = [0, 1, 2].map(a => -min[a]! / (size[a]! || 1) - (a === 1 || size[a] === 0 ? 0 : 0.5));
    for (const {positions: p} of parts) for (let k = 0; k < p.length; k++) p[k]! += off[k % 3]!;
    return size;
}

const placed = (p: Float32Array, to: (v: readonly number[]) => V): Float32Array => {
    const out = new Float32Array(p.length);
    for (let k = 0; k + 2 < p.length; k += 3) out.set(to([p[k]!, p[k + 1]!, p[k + 2]!]), k);
    return out;
};
export function fileOf(files: ReadonlyMap<string, Uint8Array>, name: string): Uint8Array | undefined {
    const plain = name.replaceAll('\\', '/').replace(/^.*\//, '').toLowerCase();
    for (const [k, v] of files) if (k.toLowerCase() === plain) return v;
    return undefined;
}
/** degrees or millimetres, about or from a point in the file's own space */
export interface RawMove { how: 'turns' | 'tips' | 'slides'; at: [number, number, number]; by: number; along: 0 | 1 | 2 }
export interface Raw {
    parts: (Omit<ObjPart, 'group'> & {group?: string; move?: RawMove})[];
    materials: Map<string, MtlMaterial>;
    /** only a GLB says these: materials that glow, lamps, and what is drawn on the plan instead of the piece */
    glow?: string[];
    lights?: {at: [number, number, number]; spot: boolean; color: string}[];
    plan?: {positions: Float32Array; indices: Uint32Array}[];
}
/** The raw parts and materials of an OBJ, still by group: doors look into these. */
export function readObj(obj: string, files: ReadonlyMap<string, Uint8Array>): Raw | null {
    const bytes = files.get(obj);
    if (!bytes) return null;
    // the names of materials may be in any encoding, as long as OBJ and MTL are read alike
    const {parts, mtllibs} = parseObj(strFromU8(bytes, true));
    if (parts.length === 0) return null;
    const known = new Map<string, MtlMaterial>();
    for (const lib of mtllibs) {
        const m = fileOf(files, lib);
        if (m) for (const [k, v] of parseMtl(strFromU8(m, true))) known.set(k, v);
    }
    const materials = new Map<string, MtlMaterial>();
    for (const p of parts) if (!materials.has(p.material)) materials.set(p.material, known.get(p.material) ?? guessMaterial(p.material));
    return {parts, materials};
}

function join(list: Omit<ModelPart, 'slot'>[], slot: number): ModelPart {
    const nv = list.reduce((s, p) => s + p.positions.length, 0), ni = list.reduce((s, p) => s + p.indices.length, 0);
    const uv = list.every(p => p.uvs);
    const out: ModelPart = {slot, positions: new Float32Array(nv), normals: new Float32Array(nv), uvs: uv ? new Float32Array((nv / 3) * 2) : null, indices: new Uint32Array(ni)};
    let v = 0, i = 0;
    for (const p of list) {
        out.positions.set(p.positions, v * 3);
        out.normals.set(p.normals, v * 3);
        if (uv) out.uvs!.set(p.uvs!, v * 2);
        for (let k = 0; k < p.indices.length; k++) out.indices[i + k] = p.indices[k]! + v;
        v += p.positions.length / 3;
        i += p.indices.length;
    }
    return out;
}

/** `prefix` makes the ids of the pictures unique among all models. */
export async function buildModel(raw: Raw, meta: ModelMeta, files: ReadonlyMap<string, Uint8Array>, decode?: DecodePicture, prefix = ''): Promise<ModelData | null> {
    const hidden = new Set(meta.hide ?? []);
    const byMaterial = new Map<string, Raw['parts']>();
    for (const p of raw.parts) {
        const l = byMaterial.get(p.material);
        if (l) l.push(p);
        else byMaterial.set(p.material, [p]);
    }
    const slots: ModelSlot[] = [], ids = new Set<string>();
    let parts: ModelPart[] = [];
    const moving = new Map<ModelPart, RawMove>();
    for (const [name, list] of byMaterial) {
        const m = raw.materials.get(name) ?? guessMaterial(name);
        let id = slotId(name);
        for (let k = 2; ids.has(id); k++) id = `${slotId(name)}_${k}`;
        ids.add(id);
        const over = meta.pictures?.[name] ?? meta.pictures?.['*'];
        const file = over?.file ?? m.map, bytes = file && !hidden.has(name) ? fileOf(files, file) : undefined;
        const got = bytes && decode ? await decode(bytes, `${prefix}/${file}`).catch(() => null) : null;
        slots.push({
            id, name, finish: finishOf(name, m, got?.average), ...(m.opacity < 0.99 ? {glass: true} : {}),
            ...(meta.glow?.includes(name) ? {glow: true} : {}), ...(meta.backFace || got?.picture.cutout ? {doubleSided: true} : {}),
            ...(got ? {picture: got.picture} : {}), ...(over?.metres ? {metres: over.metres} : {}), ...(over?.angle ? {angle: over.angle} : {}),
        });
        const whole = list.map(p => ({part: p.normals ? {...p, normals: p.normals} : makeNormals(p), move: p.move})), moves = new Set(whole.map(p => p.move));
        for (const move of moves) {
            parts.push(join(whole.filter(p => p.move === move).map(p => p.part), slots.length - 1));
            if (move) moving.set(parts.at(-1)!, move);
        }
    }
    if (parts.length === 0) return null;
    // Sweet Home 3D fits the whole model, hidden materials included
    if (meta.rotation) transform(parts, meta.rotation as M3);
    const frame = box(parts);
    let size = fit(parts);
    const unit = ([x, y, z]: readonly number[]): V => [(x! - frame.min[0]) / (size[0] || 1) - 0.5, (y! - frame.min[1]) / (size[1] || 1), (z! - frame.min[2]) / (size[2] || 1) - 0.5];
    for (const [p, m] of moving) p.move = {...m, at: unit(m.at), by: m.how === 'slides' ? m.by / 1000 : (m.by * Math.PI) / 180};
    if (meta.tilt) {
        const {pitch, roll, size: s, mirrored} = meta.tilt;
        const cp = Math.cos(-pitch), sp = Math.sin(-pitch), cr = Math.cos(-roll), sr = Math.sin(-roll);
        const stretch: M3 = [mirrored ? -s[0] : s[0], 0, 0, 0, s[1], 0, 0, 0, s[2]];
        transform(parts, mul3([cr, -sr, 0, sr, cr, 0, 0, 0, 1], mul3([1, 0, 0, 0, cp, -sp, 0, sp, cp], stretch)));
        size = fit(parts);
    }
    parts = parts.filter(p => !hidden.has(slots[p.slot]!.name));
    if (parts.length === 0) return null;
    const {parts: light, from} = thinFoliage(parts);
    const lights: ModelData['lights'] = [...(meta.lights ?? []), ...(raw.lights ?? []).map(l => {
        const [x, y, z] = unit(l.at);
        return {x: x + 0.5, y: z + 0.5, z: y, color: l.color, ...(l.spot ? {spot: true} : {})};
    })];
    if (lights.length === 0) {
        const glowing = light.filter(p => slots[p.slot]!.glow);
        if (glowing.length > 0) {
            const b = box(glowing);
            lights.push({x: b.min[0] + b.size[0] / 2 + 0.5, y: b.min[2] + b.size[2] / 2 + 0.5, z: b.min[1] + b.size[1] / 2});
        }
    }
    return {
        size, slots, parts: light, symbol: contours(raw.plan?.map(p => ({indices: p.indices, positions: placed(p.positions, unit)})) ?? light, size[0] || 0.01, size[2] || 0.01), lights,
        triangles: light.reduce((s, p) => s + p.indices.length / 3, 0), ...(from ? {from} : {}),
    };
}
