// Builds every piece of a package and looks at the result: does it have the size it says, at every size and with every parameter it allows, and is
// it light enough? For the checker on the command line in full, for the page before something is taken in short.
import type {ItemPart, ItemSize, Params} from '../catalog/types.ts';
import type {V3} from '../geom/mesh.ts';
import type {DecodePicture, ModelData} from '../io/sh3d-import/model.ts';
import {AXES, LIMITS, type ModelDef, type PackageDef, type Shape} from './format.ts';
import {GlbError} from './glb.ts';
import type {Problem} from './read.ts';
import {TooMuch, Values, buildRecipe} from './recipe.ts';
import {readModel} from './read-model.ts';
import {glbType, paramsFrom, pieceOf, rangeOf, sizeOf, type Piece} from './type.ts';

export interface Checked {
    piece: Piece;
    /** as a house keeps it */
    bytes: Uint8Array<ArrayBuffer>;
    triangles: number;
    /** null: something grave is wrong */
    parts: ItemPart[] | null;
    data?: ModelData;
}
const mm = (m: number): number => Math.round(m * 10_000) / 10;
/** what may be missing or too much on a side, and from where on it is grave (metres) */
const LOOSE = 0.0021, GRAVE = 0.03;
/** how far shapes may be apart and still count as touching: a door has a gap of 3 mm */
const APART = 0.004;

export async function checkPieces(pack: PackageDef, files: ReadonlyMap<string, Uint8Array>, o: {full?: boolean; /** one more size to look at, by the size and parameters it is wanted with */ also?: (m: ModelDef) => {size: ItemSize; params: Params} | null; decode?: DecodePicture; lang?: 'de' | 'en'; tell?(done: number, total: number): void} = {}): Promise<{pieces: Checked[]; problems: Problem[]}> {
    const pieces: Checked[] = [], problems: Problem[] = [];
    for (const [i, m] of pack.models.entries()) {
        o.tell?.(i, pack.models.length);
        const {bytes, ...piece} = pieceOf(pack, m, files, o.lang), path = `models[${i}]`, say = (p: string, wrong: string, right: string, grave: boolean) => problems.push({path: p ? `${path}.${p}` : path, wrong, right, grave});
        pieces.push({bytes, ...(m.glb ? await glb(piece, files.get(m.glb)!, say, o.decode) : recipe(piece, say, o.full ?? false, o.also?.(m)))});
    }
    return {pieces, problems};
}
type Say = (path: string, wrong: string, right: string, grave: boolean) => void;

type Seen = Omit<Checked, 'bytes'>;
async function glb(piece: Piece, bytes: Uint8Array, say: Say, decode?: DecodePicture): Promise<Seen> {
    const {model: m} = piece;
    try {
        const {data, read} = await readModel(piece, bytes, decode);
        for (const n of read.notes) say('glb', n, 'if that matters, change it in the 3D program', false);
        const is = [data.size[0], data.size[2], data.size[1]], off = AXES.map((a, k) => Math.abs(is[k]! - m.size[a] / 1000)), most = Math.max(...is, 0.001);
        if (off.some((d, k) => d > Math.max(0.002, is[k]! * 0.005))) {
            const unit = is.some((v, k) => v > m.size[AXES[k]!] / 1000 * 50) ? '; a GLB counts in metres' : '';
            say('size', `the model in the GLB measures ${is.map(mm).join(' × ')} mm (width × depth × height)`, `that in "size", or a model scaled to ${AXES.map(a => m.size[a]).join(' × ')}; width runs along x, height along y, depth along z${unit}`, off.some(d => d > most * 0.03));
        }
        const names = data.slots.map(s => s.name);
        for (const [i, s] of (m.surfaces ?? []).entries()) if (!names.includes(s.id)) say(`surfaces[${i}].id`, `the GLB has no material "${s.id}"`, `one of its materials: ${names.map(n => `"${n}"`).join(', ')}`, false);
        for (const p of read.pictures) if (Math.max(p.width, p.height) > 2 * LIMITS.useful) say('glb', `a picture has ${p.width} × ${p.height} pixels`, `${LIMITS.useful} on the longer side are all that is shown`, false);
        heavy(data.triangles, LIMITS.enough.glb, 'glb', say);
        return {piece, triangles: data.triangles, parts: glbType(piece, data).build(sizeOf(m), {}), data};
    } catch (e) {
        if (!(e instanceof GlbError)) throw e;
        say('glb', e.message, e.right, true);
        return {piece, triangles: 0, parts: null};
    }
}
function heavy(n: number, enough: number, path: string, say: Say): void {
    if (n > enough) say(path, `it has ${Math.round(n)} triangles`, `up to ${enough} are plenty; a house has hundreds of pieces`, false);
}

interface Case { when: string; size: ItemSize; params: Params; usual?: boolean }
function cases(m: ModelDef, full: boolean, also?: {size: ItemSize; params: Params} | null): Case[] {
    const {min, max} = rangeOf(m), usual = sizeOf(m), out: Case[] = [{when: '', size: usual, params: {}, usual: true}];
    const add = (when: string, size: ItemSize, params: Params = {}): void => {
        if (JSON.stringify([size, params]) !== JSON.stringify([usual, {}])) out.push({when, size, params});
    };
    if (also) add('as set', also.size, also.params);
    if (full) for (const a of AXES) for (const s of [min, max]) add(`with ${a} = ${s[a]}`, sizeOf(m, {[a]: s[a]}));
    add('at its smallest', sizeOf(m, min));
    add('at its largest', sizeOf(m, max));
    if (!full) return out;
    for (const p of m.parameters ?? []) {
        const values = p.type === 'number' ? [p.min, p.max] : p.type === 'switch' ? [!p.default] : p.options.map(o => o.id).filter(o => o !== p.default);
        for (const v of values) add(`with ${p.id} = ${v}`, usual, paramsFrom(m, {[p.id]: v}));
    }
    // what goes well one at a time may not go together: eight drawers in the lowest chest
    const numbers = (m.parameters ?? []).flatMap(p => (p.type === 'number' ? [p] : []));
    if (numbers.length) for (const [name, size] of [['smallest', min], ['largest', max]] as const) for (const end of ['max', 'min'] as const) {
        const set = Object.fromEntries(numbers.map(p => [p.id, p[end]]));
        add(`at its ${name} with ${Object.entries(set).map(([k, v]) => `${k} = ${v}`).join(', ')}`, sizeOf(m, size), paramsFrom(m, set));
    }
    for (const s of m.sizes ?? []) add(`with the ready-made size "${typeof s.name === 'string' ? s.name : s.name.en}"`, sizeOf(m, s.size), paramsFrom(m, s.parameters));
    return out.slice(0, 80);
}

/** The shape at a path like shapes[2].shapes[0].at[1], in the words of who made it. */
function called(m: ModelDef, path: string): string {
    let list: readonly Shape[] = m.shapes ?? [], s: Shape | undefined;
    for (const [, i] of path.matchAll(/shapes\[(\d+)\]/g)) {
        s = list[Number(i)];
        list = s && 'shapes' in s ? s.shapes : [];
    }
    return !s ? path : `${s.shape}${'surface' in s ? ` "${s.surface}"` : ''}${s.note ? `, "${s.note}"` : ''}, ${/^.*shapes\[\d+\]/.exec(path)![0]}`;
}
function recipe(piece: Piece, say: Say, full: boolean, also?: {size: ItemSize; params: Params} | null): Seen {
    const {model: m} = piece, values = new Values(m), used = new Set<string>(), odd = new Set<string>();
    let parts: ItemPart[] | null = null, triangles = 0, crooked = 0, loose = false;
    for (const c of cases(m, full, also)) {
        const boxes: Box[] = [], comma = c.when ? `${c.when} ` : '';
        try {
            const made = buildRecipe(m, values, c.size, c.params, {
                odd(path, wrong, right) {
                    // the same shape at five sizes is one mistake
                    const key = path.replace(/\.(size|at)\[\d\]$/, '');
                    if (odd.has(key)) return;
                    odd.add(key);
                    say(path, `${comma}${wrong}; the shape is left out (${called(m, path)})`, right, c.usual === true);
                },
                box: (path, min, max) => void boxes.push({path, min, max}),
            }), count = made.reduce((s, p) => s + p.mesh.indices.length / 3, 0);
            for (const p of made) used.add(p.slot);
            if (c.usual) [parts, triangles] = [made, count];
            if (count > LIMITS.enough.recipe && (c.usual || triangles <= LIMITS.enough.recipe)) heavy(count, LIMITS.enough.recipe, 'shapes', say);
            if (!made.length) {
                say('shapes', `${comma}nothing is left of it`, 'at least one shape for every size and parameter', c.usual === true);
                continue;
            }
        } catch (e) {
            if (!(e instanceof TooMuch)) throw e;
            say('shapes', `${comma}it is made of ${e.message}`, 'fewer repeats, or a smaller "max"', c.usual === true);
            continue;
        }
        const lost = full && !loose ? floating(boxes, c.size, m.place ?? 'floor') : null;
        if (lost) {
            loose = true;
            say(lost.path, `${comma}it touches nothing (${called(m, lost.path)}): it lies between y = ${mm(lost.min[1])} and ${mm(lost.max[1])}`, 'let it end at, or a few millimetres inside, the part that carries it', false);
        }
        const wrong = sides(boxes, c.size, p => called(m, p));
        // what is wrong at the usual size is wrong at the others for the same reason; otherwise twice is enough to see what it is
        if (wrong && (c.usual ? (crooked = 2) : ++crooked <= 2)) say('', `${comma}${wrong.text}`, `together the shapes have to fill the size exactly: x from -width / 2 to width / 2, y from 0 to height, z from -depth / 2 to depth / 2${c.usual ? '' : '; use width, depth and height in the formulas, or take the measure out of "resize"'}`, c.usual === true && wrong.by > GRAVE);
    }
    for (const [i, s] of (m.surfaces ?? []).entries()) if (!used.has(s.id)) say(`surfaces[${i}]`, `nothing has the surface "${s.id}"`, 'leave it out, or give it to a shape', false);
    return {piece, triangles, parts};
}
interface Box { path: string; min: V3; max: V3 }
/** A shape that hangs in the air, alone or with others. Only by the boxes around them, so a slanting shape hides some: what it finds is true, not everything is found. */
function floating(boxes: readonly Box[], size: ItemSize, place: 'floor' | 'wall' | 'ceiling'): Box | null {
    const held = (b: Box): boolean => (place === 'wall' ? b.min[2] <= -size.d / 2 + APART : place === 'ceiling' ? b.max[1] >= size.h - APART : b.min[1] <= APART);
    const next = boxes.filter(held), rest = new Set(boxes.filter(b => !held(b)));
    for (let a = next.pop(); a; a = next.pop()) for (const b of rest) if ([0, 1, 2].every(k => a!.min[k]! - b.max[k]! <= APART && b.min[k]! - a!.max[k]! <= APART)) {
        rest.delete(b);
        next.push(b);
    }
    return rest.values().next().value ?? null;
}
/** Which sides of the piece are not where its size says, with the shape that reaches furthest there. */
function sides(boxes: readonly Box[], size: ItemSize, call: (path: string) => string): {text: string; by: number} | null {
    const want: [name: string, axis: 0 | 1 | 2, end: 'min' | 'max', at: number][] = [
        ['left side', 0, 'min', -size.w / 2], ['right side', 0, 'max', size.w / 2], ['underside', 1, 'min', 0], ['top', 1, 'max', size.h], ['back', 2, 'min', -size.d / 2], ['front', 2, 'max', size.d / 2],
    ];
    let by = 0;
    const bad = want.flatMap(([name, k, end, at]) => {
        const far = boxes.reduce((a, b) => ((end === 'min' ? b.min[k] < a.min[k] : b.max[k] > a.max[k]) ? b : a)), is = far[end][k], off = Math.abs(is - at);
        if (off <= LOOSE) return [];
        by = Math.max(by, off);
        return [`the ${name} is at ${'xyz'[k]} = ${mm(is)} instead of ${mm(at)} (what reaches furthest there: ${call(far.path)})`];
    });
    return bad.length ? {text: bad.join(', '), by} : null;
}
export const sizeText = (m: ModelDef): string => AXES.map(a => m.size[a]).join(' × ');
