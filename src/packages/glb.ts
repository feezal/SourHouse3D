// The GLB in a package → the raw parts every imported model is made from. Read by hand, so that the checker on the command line, the server and
// the page see the same thing, and so that nothing in the file is believed: every offset and count is checked before anything is read, and
// what needs an extension (compression, pictures elsewhere) is refused with the setting to change. Pure.
import {strFromU8} from 'fflate';
import type {MtlMaterial} from '../io/sh3d-import/obj.ts';
import type {Raw, RawMove} from '../io/sh3d-import/model.ts';
import {pictureSize} from '../io/sh3d-import/finishes.ts';
import {LIMITS} from './format.ts';

/** For the page, which says it in the person's language: compressed, too much of something, pictures beside the file, or simply not to be read. */
export type GlbWhy = 'compressed' | 'heavy' | 'outside' | 'empty' | 'large' | 'small' | 'damaged';
/** why it is refused, and what to do about it */
export class GlbError extends Error {
    readonly right: string;
    readonly why: GlbWhy;
    constructor(wrong: string, right: string, why: GlbWhy) {
        super(wrong);
        this.right = right;
        this.why = why;
    }
}
const no = (wrong: string, right = 'export the model again as glTF 2.0 binary (.glb), triangles, everything in one file', why: GlbWhy = 'damaged'): never => {
    throw new GlbError(wrong, right, why);
};
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Obj : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const whole = (v: unknown, what: string): number => (Number.isSafeInteger(v) && (v as number) >= 0 ? v as number : no(`${what} is damaged`));
const num = (v: unknown, or: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : or);
const nums = (v: unknown, or: readonly number[]): number[] => or.map((o, i) => num(arr(v)[i], o));

type M4 = number[];
const ID: M4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const mul = (a: M4, b: M4): M4 => ID.map((_, k) => {
    const r = k % 4, c = k - r;
    return a[r]! * b[c]! + a[4 + r]! * b[c + 1]! + a[8 + r]! * b[c + 2]! + a[12 + r]! * b[c + 3]!;
});
function matrixOf(n: Obj): M4 {
    if (n['matrix'] !== undefined) return nums(n['matrix'], ID);
    const [x, y, z, w] = nums(n['rotation'], [0, 0, 0, 1]) as [number, number, number, number], s = nums(n['scale'], [1, 1, 1]), t = nums(n['translation'], [0, 0, 0]);
    return [
        (1 - 2 * (y * y + z * z)) * s[0]!, 2 * (x * y + z * w) * s[0]!, 2 * (x * z - y * w) * s[0]!, 0,
        2 * (x * y - z * w) * s[1]!, (1 - 2 * (x * x + z * z)) * s[1]!, 2 * (y * z + x * w) * s[1]!, 0,
        2 * (x * z + y * w) * s[2]!, 2 * (y * z - x * w) * s[2]!, (1 - 2 * (x * x + y * y)) * s[2]!, 0,
        ...t, 1,
    ];
}
const KINDS: Record<number, [bytes: number, read: (v: DataView, at: number) => number, most: number]> = {
    5120: [1, (v, i) => v.getInt8(i), 127], 5121: [1, (v, i) => v.getUint8(i), 255], 5122: [2, (v, i) => v.getInt16(i, true), 32767], 5123: [2, (v, i) => v.getUint16(i, true), 65535],
    5125: [4, (v, i) => v.getUint32(i, true), 4294967295], 5126: [4, (v, i) => v.getFloat32(i, true), 1],
};
const WIDTH: Record<string, number> = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4};
/** `turns 100 door`, `slides_350`, `slides_x_-600`, also with what a 3D program adds behind it (`tips_80.001`) */
const MOVES = /^(turns|tips|slides)(?:[ _]([xyz]))?[ _](-?\d+(?:\.\d+)?)(?![\d])/i;
/** How a node says that it moves: by its name, or by properties of its own that carry the same words. Null: it does not. */
function moveOf(n: Obj, name: string, note: (s: string) => void): {how: 'turns' | 'tips' | 'slides'; by: number; along: 0 | 1 | 2} | null {
    const extra = obj(n['extras']), told = (['turns', 'tips', 'slides'] as const).find(k => extra[k] !== undefined), m = MOVES.exec(name);
    let how = told, by = told && Number(extra[told]), along = 'z';
    if (!told && m) [how, along, by] = [m[1]!.toLowerCase() as 'turns', (m[2] ?? 'z').toLowerCase(), Number(m[3])];
    if (told && typeof extra['along'] === 'string') along = extra['along'].toLowerCase();
    if (!how) {
        if (/^(turns|tips|slides)([ _.-]|$)/i.test(name)) note(`the object "${name.slice(0, 40)}" does not say how far: like "turns_100_door" (degrees), "tips_80_flap" (degrees) or "slides_350_drawer" (mm)`);
        return null;
    }
    const most = how === 'slides' ? LIMITS.largest : 180;
    if (by === undefined || !Number.isFinite(by) || by === 0 || Math.abs(by) > most || !'xyz'.includes(along) || along.length !== 1) {
        note(`the object "${name.slice(0, 40)}" cannot move by that: ${how === 'slides' ? 'millimetres' : 'degrees'}, up to ${most}`);
        return null;
    }
    return {how, by, along: 'xyz'.indexOf(along) as 0 | 1 | 2};
}
const KNOWN_EXTRAS = new Set(['turns', 'tips', 'slides', 'along', 'targetNames']);
const srgb = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
/** extensions that change nothing we could not do without */
const HARMLESS = new Set(['KHR_mesh_quantization', 'KHR_materials_unlit', 'KHR_materials_specular', 'KHR_materials_ior', 'KHR_materials_clearcoat', 'KHR_materials_sheen', 'KHR_materials_transmission', 'KHR_materials_volume',
    'KHR_materials_emissive_strength', 'KHR_materials_iridescence', 'KHR_materials_anisotropy', 'KHR_lights_punctual', 'KHR_materials_variants']);

export interface ReadGlb { raw: Raw; copyright?: string; files: Map<string, Uint8Array>; notes: string[]; pictures: {name: string; width: number; height: number}[] }

export function readPlainGlb(bytes: Uint8Array): ReadGlb {
    if (bytes.length > LIMITS.glb) no(`it has ${Math.round(bytes.length / 2 ** 20)} MB`, `at most ${LIMITS.glb / 2 ** 20} MB: fewer triangles, smaller pictures`, 'heavy');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < 20 || view.getUint32(0, true) !== 0x46546c67) no('it is no GLB file');
    if (view.getUint32(4, true) !== 2) no('it is not glTF 2.0');
    let json: Obj = {}, bin: [from: number, to: number] = [0, 0];
    for (let at = 12, n = 0; at + 8 <= bytes.length && n < 8; n++) {
        const length = view.getUint32(at, true), kind = view.getUint32(at + 4, true), from = at + 8;
        if (from + length > bytes.length) no('it ends too early');
        if (kind === 0x4e4f534a && n === 0) {
            if (length > 8 * 2 ** 20) no('its description is too large');
            try {
                json = obj(JSON.parse(strFromU8(bytes.subarray(from, from + length))));
            } catch {
                no('its description is damaged');
            }
        } else if (kind === 0x004e4942 && !bin[1]) bin = [from, from + length];
        at = from + length;
    }
    for (const e of arr(json['extensionsRequired'])) {
        if (HARMLESS.has(String(e))) continue;
        no(`it needs the extension ${String(e).slice(0, 60)}`, /draco|meshopt/i.test(String(e)) ? 'export it without compression' : /texture|webp|basisu/i.test(String(e)) ? 'export it with PNG or JPEG pictures and without texture transforms' : 'export it without this extension', /draco|meshopt/i.test(String(e)) ? 'compressed' : 'damaged');
    }
    const notes: string[] = [], views = arr(json['bufferViews']), accessors = arr(json['accessors']);
    const slice = (i: unknown): {from: number; length: number; stride: number} => {
        const v = obj(views[whole(i, 'a buffer view')]), offset = whole(v['byteOffset'] ?? 0, 'a buffer view'), length = whole(v['byteLength'], 'a buffer view');
        if (whole(v['buffer'] ?? 0, 'a buffer') !== 0 || bin[0] + offset + length > bin[1]) no('it points to data that is not in the file');
        return {from: bin[0] + offset, length, stride: whole(v['byteStride'] ?? 0, 'a buffer view')};
    };
    const accessor = (i: unknown, wide: number, what: string): Float64Array => {
        const a = obj(accessors[whole(i, what)]), count = whole(a['count'], what), kind = KINDS[a['componentType'] as number] ?? no(`${what} have an unknown kind of number`);
        if (a['sparse'] !== undefined) no(`${what} are stored sparse`, 'export it without shape keys');
        if (WIDTH[String(a['type'])] !== wide && !(wide === 3 && a['type'] === 'VEC4')) no(`${what} do not have ${wide} numbers each`);
        if (count > LIMITS.triangles.glb * 3) no(`it has more than ${LIMITS.triangles.glb * 3} ${what}`, `at most ${LIMITS.triangles.glb} triangles`, 'heavy');
        const out = new Float64Array(count * wide);
        if (a['bufferView'] === undefined) return out;
        const [size, read, most] = kind, s = slice(a['bufferView']), stride = s.stride || size * WIDTH[String(a['type'])]!, offset = whole(a['byteOffset'] ?? 0, what);
        if (count && offset + stride * (count - 1) + size * wide > s.length) no(`${what} reach beyond the end of their data`);
        const scale = a['normalized'] === true ? 1 / most : 1;
        for (let k = 0; k < count; k++) for (let c = 0; c < wide; c++) out[k * wide + c] = read(view, s.from + offset + k * stride + c * size) * scale;
        if (!out.every(Number.isFinite)) no(`some ${what} are no numbers`);
        return out;
    };

    const files = new Map<string, Uint8Array>(), pictures: ReadGlb['pictures'] = [], images = arr(json['images']);
    const pictureOf = (texture: unknown): string | undefined => {
        const t = obj(texture)['index'];
        if (t === undefined) return undefined;
        const source = obj(arr(json['textures'])[whole(t, 'a texture')])['source'];
        if (source === undefined) {
            notes.push('a picture is in a format that cannot be read, its colour is used: export with PNG or JPEG');
            return undefined;
        }
        const name = `image-${whole(source, 'a picture')}`, img = obj(images[source as number]);
        if (files.has(name)) return name;
        if (img['bufferView'] === undefined) no('a picture is not in the file', 'export everything into one .glb file, with the pictures in it', 'outside');
        const s = slice(img['bufferView']), data = bytes.slice(s.from, s.from + s.length), size = pictureSize(data);
        if (!size) {
            notes.push('a picture is neither PNG nor JPEG and is left out');
            return undefined;
        }
        // asked before anybody unpacks it
        if (Math.max(size.width, size.height) > LIMITS.picture) no(`a picture has ${size.width} × ${size.height} pixels`, `at most ${LIMITS.picture}; more than ${LIMITS.useful} are not shown anyway`, 'heavy');
        files.set(name, data);
        pictures.push({name, width: size.width, height: size.height});
        return name;
    };
    const materials = new Map<string, MtlMaterial>(), names = new Map<number, string>(), glow: string[] = [], note = (s: string): void => { if (notes.length < 40 && !notes.includes(s)) notes.push(s); };
    const material = (i: unknown): string => {
        const index = i === undefined ? -1 : whole(i, 'a material'), known = names.get(index);
        if (known !== undefined) return known;
        const m = obj(arr(json['materials'])[index]), pbr = obj(m['pbrMetallicRoughness']);
        let name = (typeof m['name'] === 'string' ? m['name'].replace(/[\p{Cc}\p{Cf}]+/gu, ' ').trim().slice(0, 80) : '') || `material ${names.size + 1}`;
        for (let k = 2; materials.has(name) || name in {}; k++) name = `${name.replace(/ \d+$/, '')} ${k}`;
        names.set(index, name);
        const color = nums(pbr['baseColorFactor'], [1, 1, 1, 1]), rough = num(pbr['roughnessFactor'], 1), metal = num(pbr['metallicFactor'], index < 0 ? 0 : 1), map = pictureOf(pbr['baseColorTexture']);
        const e = obj(m['extensions']), through = num(obj(e['KHR_materials_transmission'])['transmissionFactor'], 0);
        if (Math.max(...nums(m['emissiveFactor'], [0, 0, 0])) > 0.01) glow.push(name);
        if (m['normalTexture'] ?? m['occlusionTexture'] ?? m['emissiveTexture'] ?? pbr['metallicRoughnessTexture']) note('only the picture of the colour is used; those for bumps, roughness, metal, shadows and glow are left out');
        if (obj(obj(pbr['baseColorTexture'])['extensions'])['KHR_texture_transform'] !== undefined) note('a picture is moved, turned or scaled by the material, which is left out: scale the UV map instead');
        materials.set(name, {
            color: color.slice(0, 3).map(v => srgb(Math.min(1, Math.max(0, v)))) as [number, number, number], opacity: through > 0.3 ? 0.25 : m['alphaMode'] === 'BLEND' ? Math.min(1, Math.max(0, color[3]!)) : 1,
            specular: metal > 0.5 ? 0 : 1 - rough, shininess: 100 * (1 - rough), ...(map ? {map} : {}),
        });
        return name;
    };

    const parts: Raw['parts'] = [], nodes = arr(json['nodes']), meshes = arr(json['meshes']);
    const flat: {positions: Float32Array; indices: Uint32Array}[] = [];
    let triangles = 0, visits = 0, corners = 0;
    const lights: NonNullable<Raw['lights']> = [], strange = new Set<string>();
    const visit = (i: unknown, before: M4, depth: number, moving: RawMove | undefined, plan: boolean): void => {
        if (depth > 60 || ++visits > 5000) no('its nodes are nested too deeply or run in a circle');
        const n = obj(nodes[whole(i, 'a node')]), m = mul(before, matrixOf(n));
        if (n['skin'] !== undefined && !notes.some(x => x.startsWith('it has bones'))) notes.push('it has bones: it is shown as it was modelled, not in a pose; apply the armature modifier to keep the pose');
        const name = typeof n['name'] === 'string' ? n['name'].replace(/[\p{Cc}\p{Cf}]+/gu, ' ').trim() : '', own = moveOf(n, name, note);
        for (const k of Object.keys(obj(n['extras']))) if (!KNOWN_EXTRAS.has(k)) strange.add(k);
        if (own && moving) note(`"${name.slice(0, 40)}" lies in something that moves already, and moves with it only`);
        if (own && !moving) moving = {how: own.how, by: own.by, along: own.along, at: [m[12]!, m[13]!, m[14]!]};
        // the outline on the plan, not something to be seen
        plan ||= /^plan([ ._-]|$)/i.test(name);
        const lamp = obj(obj(n['extensions'])['KHR_lights_punctual'])['light'];
        if (lamp !== undefined && lights.length < LIMITS.lights) {
            const l = obj(arr(obj(obj(json['extensions'])['KHR_lights_punctual'])['lights'])[whole(lamp, 'a light')]);
            if (l['type'] === 'directional') note('a sun lamp in it is left out: only point and spot lamps belong to a piece');
            else lights.push({at: [m[12]!, m[13]!, m[14]!], spot: l['type'] === 'spot', color: `#${nums(l['color'], [1, 1, 1]).map(v => Math.round(255 * srgb(Math.min(1, Math.max(0, v)))).toString(16).padStart(2, '0')).join('')}`});
        }
        if (n['mesh'] !== undefined) for (const q of arr(obj(meshes[whole(n['mesh'], 'a mesh')])['primitives'])) primitive(obj(q), m, moving, plan);
        for (const c of arr(n['children'])) visit(c, m, depth + 1, moving, plan);
    };
    const primitive = (q: Obj, m: M4, moving: RawMove | undefined, plan: boolean): void => {
        const mode = q['mode'] ?? 4, attributes = obj(q['attributes']);
        if (mode !== 4) {
            if (mode === 5 || mode === 6) no('it is made of triangle strips');
            if (!notes.some(x => x.startsWith('lines'))) notes.push('lines and points in it are left out');
            return;
        }
        if (attributes['POSITION'] === undefined) return;
        if (attributes['COLOR_0'] !== undefined) note('colours painted onto corners are left out: use materials');
        const p = accessor(attributes['POSITION'], 3, 'corners'), count = p.length / 3, nrm = attributes['NORMAL'] === undefined ? null : accessor(attributes['NORMAL'], 3, 'normals');
        const uv = attributes['TEXCOORD_0'] === undefined ? null : accessor(attributes['TEXCOORD_0'], 2, 'texture coordinates');
        // the same mesh may be used by thousands of nodes
        if ((corners += count) > LIMITS.triangles.glb * 3) no(`it has more than ${LIMITS.triangles.glb * 3} corners`, 'fewer triangles, and no corners that belong to none', 'heavy');
        if ((nrm && nrm.length !== p.length) || (uv && uv.length !== count * 2)) no('its corners, normals and texture coordinates do not belong together');
        const list = q['indices'] === undefined ? Float64Array.from({length: count}, (_, k) => k) : accessor(q['indices'], 1, 'indices'), n = list.length - (list.length % 3);
        if ((triangles += n / 3) > LIMITS.triangles.glb) no(`it has more than ${LIMITS.triangles.glb} triangles`, `fewer: ${LIMITS.enough.glb} are plenty for a piece of furniture`, 'heavy');
        const indices = new Uint32Array(n), positions = new Float32Array(count * 3), normals = nrm ? new Float32Array(count * 3) : null;
        for (let k = 0; k < n; k++) indices[k] = list[k]! < count ? list[k]! : no('a triangle uses a corner that is not there');
        const [a, b, c, d, e, f, g, h, l] = [m[0]!, m[4]!, m[8]!, m[1]!, m[5]!, m[9]!, m[2]!, m[6]!, m[10]!];
        const cof = [e * l - f * h, f * g - d * l, d * h - e * g, c * h - b * l, a * l - c * g, b * g - a * h, b * f - c * e, c * d - a * f, a * e - b * d], flip = a * cof[0]! + b * cof[1]! + c * cof[2]! < 0;
        for (let k = 0; k < count; k++) {
            const [x, y, z] = [p[k * 3]!, p[k * 3 + 1]!, p[k * 3 + 2]!];
            positions.set([a * x + b * y + c * z + m[12]!, d * x + e * y + f * z + m[13]!, g * x + h * y + l * z + m[14]!], k * 3);
            if (!normals) continue;
            const [r, s, t] = [nrm![k * 3]!, nrm![k * 3 + 1]!, nrm![k * 3 + 2]!], q1 = [0, 3, 6].map(o => cof[o]! * r + cof[o + 1]! * s + cof[o + 2]! * t), len = (Math.hypot(...q1) || 1) * (flip ? -1 : 1);
            normals.set(q1.map(v => v / len), k * 3);
        }
        if (flip) for (let k = 0; k < n; k += 3) [indices[k + 1], indices[k + 2]] = [indices[k + 2]!, indices[k + 1]!];
        if (plan) return void flat.push({positions, indices});
        // glTF counts v downwards
        const uvs = uv ? Float32Array.from(uv, (v, k) => (k % 2 ? 1 - v : v)) : null;
        parts.push({material: material(q['material']), positions, normals, uvs, indices, ...(moving ? {move: moving} : {})});
    };
    const scene = obj(arr(json['scenes'])[whole(json['scene'] ?? 0, 'the scene')]);
    for (const r of arr(scene['nodes'])) visit(r, ID, 0, undefined, false);
    if (!triangles) no('there are no triangles in it', 'a mesh, made visible, in the scene that is exported', 'empty');
    if (!parts.length) no('there is only a "plan" in it', 'the piece itself too', 'empty');
    if (arr(json['scenes']).length > 1) note(`only the scene ${typeof scene['name'] === 'string' ? `"${scene['name'].slice(0, 40)}" ` : ''}is used, there are ${arr(json['scenes']).length}`);
    if (strange.size) note(`these properties of objects say nothing here: ${[...strange].slice(0, 6).map(k => `"${k.slice(0, 30)}"`).join(', ')}`);
    if (arr(json['animations']).length) notes.push('its animations are left out');
    const by = obj(json['asset'])['copyright'];
    return {raw: {parts, materials, ...(glow.length ? {glow} : {}), ...(lights.length ? {lights} : {}), ...(flat.length ? {plan: flat} : {})}, ...(typeof by === 'string' && by.trim() ? {copyright: by.replace(/[\p{Cc}\p{Cf}]+/gu, ' ').trim().slice(0, 80)} : {}), files, notes, pictures};
}
