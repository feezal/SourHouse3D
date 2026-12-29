// What the command `sourhouse3d --check-model` and the optional server need of the packages, bundled for them by scripts/server-bundle.mjs.
import {png} from '../io/png.ts';
import type {ItemSize, ParamSpec, Params} from '../catalog/types.ts';
import {checkPieces, sizeText} from './check.ts';
import {openPackage, packageName, versionOf} from './file.ts';
import {AXES, EXTENSION, LIMITS, type ModelDef, type PackageDef} from './format.ts';
import {GlbError} from './glb.ts';
import {isGlb, packLone} from './lone.ts';
import {drawSheet} from './picture.ts';
import type {Problem} from './read.ts';
import {paramSpecs, rangeOf, sizeOf, typeOf} from './type.ts';

export {EXTENSION, LIMITS, openPackage, packageName, versionOf};

export interface Report {
    problems: Problem[];
    models: {id: string; name: string; size: string; triangles: number; surfaces: number; parameters: string[]; lamps: number}[];
    /** what was wrong with `set` */
    asked: string[];
    /** by the id of the model */
    pictures: Map<string, {png: Uint8Array; grid: number; drawn: string}>;
}
/** `set`: size and parameters the picture is made with, like {width: 900, open: 100} */
export async function report(bytes: Uint8Array, set: Record<string, string> = {}, name = 'model'): Promise<Report> {
    const out: Report = {problems: [], models: [], asked: [], pictures: new Map()};
    let pack: PackageDef | null, files: ReadonlyMap<string, Uint8Array>;
    if (isGlb(bytes)) {
        try {
            ({pack, files} = packLone(bytes, name));
        } catch (e) {
            if (!(e instanceof GlbError)) throw e;
            out.problems.push({path: '', wrong: e.message, right: e.right, grave: true});
            return out;
        }
    } else {
        const read = openPackage(bytes);
        ({pack, files} = read);
        out.problems.push(...read.problems);
    }
    if (!pack) return out;
    const {pieces, problems: more} = await checkPieces(pack, files, {full: true, also: m => (Object.keys(set).length ? asSet(m, (m.parameters ?? []).map(paramSpecs), set) : null)});
    out.problems.push(...more);
    // a package of several models: what one of them cannot be is no fault as long as another can
    const refused = new Map<string, string[]>(), taken = new Set<string>();
    for (const c of pieces) {
        const m = c.piece.model, type = m.glb && !c.data ? null : typeOf(c.piece, c.data ?? null);
        const params = (type?.params ?? []).flatMap(p => (p.type === 'grid' ? [] : [p]));
        out.models.push({id: m.id, name: typeof m.name === 'string' ? m.name : m.name.en, size: sizeText(m), triangles: Math.round(c.triangles), surfaces: type?.slots.length ?? 0, parameters: params.map(p => p.id), lamps: type?.light?.(type.size).length ?? 0});
        if (!type || !c.parts?.length) continue;
        const {size, params: chosen, wrong} = asSet(m, params, set);
        for (const k of [...AXES, ...params.map(p => p.id)]) if (set[k] !== undefined && !wrong.has(k)) taken.add(k);
        for (const [k, why] of wrong) refused.set(k, [...refused.get(k) ?? [], `${m.id}: ${k}=${set[k]} is not possible; ${why}`]);
        const built = type.build(size, resolved(params, chosen)), sheet = drawSheet(built, type.slots), values = resolved(params, chosen);
        out.pictures.set(m.id, {png: png(sheet), grid: sheet.grid, drawn: [`${mm(size.w * 1000)} × ${mm(size.d * 1000)} × ${mm(size.h * 1000)} mm`, ...params.map(p => `${p.id} = ${p.type === 'number' && p.unit === 'm' ? mm(Number(values[p.id]) * 1000) : values[p.id]}`), `${Math.round(built.reduce((s, p) => s + p.mesh.indices.length / 3, 0))} triangles`].join(', ')});
    }
    for (const [k, why] of refused) if (!taken.has(k)) out.asked.push(...why);
    return out;
}
const resolved = (params: readonly ParamSpec[], given: Params): Params => Object.fromEntries(params.map(p => [p.id, given[p.id] ?? p.default]));
const mm = (v: number): number => Math.round(v * 10) / 10;
/** `set` as a house keeps it, lengths in metres, and what of it is not possible. */
function asSet(m: ModelDef, params: readonly ParamSpec[], set: Record<string, string>): {size: ItemSize; params: Params; wrong: Map<string, string>} {
    const wrong = new Map<string, string>(), {min, max} = rangeOf(m), side: Partial<ModelDef['size']> = {}, chosen: Params = {};
    const number = (k: string, from: number, to: number): number | null => {
        const v = set[k]!.trim() === '' ? NaN : Number(set[k]);
        if (v >= from && v <= to) return v;
        wrong.set(k, from === to ? `it is always ${from}` : `it goes from ${from} to ${to}`);
        return null;
    };
    for (const a of AXES) if (set[a] !== undefined) side[a] = number(a, min[a], max[a]) ?? m.size[a];
    for (const p of params) {
        const v = set[p.id];
        if (v === undefined) continue;
        if (p.type === 'number') {
            const k = p.unit === 'm' ? 1000 : 1, n = number(p.id, mm(p.min * k), mm(p.max * k));
            if (n !== null) chosen[p.id] = n / k;
        } else if (p.type === 'boolean') {
            if (/^(true|false)$/.test(v)) chosen[p.id] = v === 'true';
            else wrong.set(p.id, 'it is true or false');
        } else if (p.options.some(o => o.value === v)) chosen[p.id] = v;
        else wrong.set(p.id, `it is one of ${p.options.map(o => o.value).join(', ')}`);
    }
    return {size: sizeOf(m, side), params: chosen, wrong};
}
