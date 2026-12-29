// Small helpers to describe and to read a material's parameters.
import type {Finish} from '../model/types.ts';
import type {ParamSpec, Text} from '../catalog/types.ts';
import type {MaterialDef} from './types.ts';

export type Params = Record<string, number | string | boolean>;

export const t = (de: string, en: string): Text => ({de, en});
export const num = (id: string, label: Text, def: number, min: number, max: number, step: number, unit: 'm' | '°' | '' = 'm'): ParamSpec =>
    ({id, label, type: 'number', default: def, min, max, step, unit});
export const bool = (id: string, label: Text, def: boolean): ParamSpec => ({id, label, type: 'boolean', default: def});
export const select = (id: string, label: Text, def: string, options: [string, string, string][]): ParamSpec =>
    ({id, label, type: 'select', default: def, options: options.map(([value, de, en]) => ({value, label: {de, en}}))});
export const swatch = (de: string, en: string, color: string): {name: Text; color: string} => ({name: {de, en}, color});

/** Colours of joints. The value is the colour itself, so a picker may also store any other '#rrggbb'. */
export const jointColors: [string, string, string][] = [
    ['#efece6', 'Weiß', 'White'], ['#d6d0c4', 'Hellbeige', 'Light beige'], ['#c3c1bc', 'Hellgrau', 'Light grey'],
    ['#96948f', 'Zementgrau', 'Cement grey'], ['#66645f', 'Dunkelgrau', 'Dark grey'], ['#3a3938', 'Anthrazit', 'Anthracite'],
    ['#8a6f55', 'Braun', 'Brown'],
];
export const joint = (def: number, max = 0.02): ParamSpec => num('joint', t('Fugenbreite', 'Joint width'), def, 0, max, 0.0005);
export const jointColor = (def: string): ParamSpec => select('jointColor', t('Fugenfarbe', 'Joint colour'), def, jointColors);
/** 0 = every piece alike … 1 = lively */
export const variation = (def: number): ParamSpec => num('variation', t('Farbspiel', 'Variation'), def, 0, 1, 0.05, '');

/** All parameters of a finish: what is given, else what the material says (which may depend on the others). */
export function paramsOf(def: MaterialDef, finish: Finish): Params {
    const out: Params = {};
    for (const p of def.params ?? []) out[p.id] = p.default;
    const given = finish.params ?? {};
    if (def.defaults) Object.assign(out, def.defaults({...out, ...given}));
    for (const [k, v] of Object.entries(given)) {
        const spec = def.params?.find(p => p.id === k);
        if (!spec) continue;
        if (spec.type === 'number') {
            const n = Number(v);
            if (Number.isFinite(n)) out[k] = Math.min(spec.max, Math.max(spec.min, n));
        } else if (typeof v === (spec.type === 'boolean' ? 'boolean' : 'string')) out[k] = v;
    }
    return out;
}
