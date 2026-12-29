// The little of JSON Schema the assistant's tools need, with the check of what a model hands in. The input is streamed, so nobody
// has checked it before; what is wrong is said in words the model can act on.
export interface Schema {
    type: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean';
    description?: string;
    properties?: Record<string, Schema>;
    required?: string[];
    additionalProperties?: boolean | Schema;
    items?: Schema;
    minItems?: number;
    maxItems?: number;
    enum?: readonly string[];
    minimum?: number;
    maximum?: number;
}

export const str = (description?: string): Schema => ({type: 'string', ...(description ? {description} : {})});
export const num = (description?: string, minimum?: number, maximum?: number): Schema =>
    ({type: 'number', ...(description ? {description} : {}), ...(minimum === undefined ? {} : {minimum}), ...(maximum === undefined ? {} : {maximum})});
export const int = (description?: string, minimum?: number, maximum?: number): Schema => ({...num(description, minimum, maximum), type: 'integer'});
export const bool = (description?: string): Schema => ({type: 'boolean', ...(description ? {description} : {})});
export const oneOf = (values: readonly string[], description?: string): Schema => ({type: 'string', enum: values, ...(description ? {description} : {})});
export const list = (items: Schema, description?: string, minItems = 0, maxItems?: number): Schema =>
    ({type: 'array', items, ...(description ? {description} : {}), ...(minItems ? {minItems} : {}), ...(maxItems === undefined ? {} : {maxItems})});
export const obj = (properties: Record<string, Schema>, required: string[] = [], description?: string): Schema =>
    ({type: 'object', properties, required, additionalProperties: false, ...(description ? {description} : {})});

const show = (v: unknown): string => (JSON.stringify(v) ?? 'nothing').slice(0, 80);

/** The first thing that is wrong, or null. */
export function fault(v: unknown, s: Schema, at = ''): string | null {
    const here = at || 'input', bad = (what: string) => `${here}: ${what}, got ${show(v)}`;
    switch (s.type) {
        case 'string':
            if (typeof v !== 'string') return bad('expected a text');
            return s.enum && !s.enum.includes(v) ? bad(`expected one of ${s.enum.join(', ')}`) : null;
        case 'boolean': return typeof v === 'boolean' ? null : bad('expected true or false');
        case 'number': case 'integer':
            if (typeof v !== 'number' || !Number.isFinite(v)) return bad('expected a number');
            if (s.type === 'integer' && !Number.isInteger(v)) return bad('expected a whole number');
            if (s.minimum !== undefined && v < s.minimum) return bad(`must be at least ${s.minimum}`);
            return s.maximum !== undefined && v > s.maximum ? bad(`must be at most ${s.maximum}`) : null;
        case 'array': {
            if (!Array.isArray(v)) return bad('expected a list');
            if (v.length < (s.minItems ?? 0)) return bad(`expected at least ${s.minItems} entries`);
            if (s.maxItems !== undefined && v.length > s.maxItems) return bad(`expected at most ${s.maxItems} entries`);
            for (const [i, x] of v.entries()) {
                const f = s.items && fault(x, s.items, `${at}[${i}]`);
                if (f) return f;
            }
            return null;
        }
        case 'object': {
            if (typeof v !== 'object' || v === null || Array.isArray(v)) return bad('expected an object');
            const o = v as Record<string, unknown>, dot = at ? `${at}.` : '';
            for (const k of s.required ?? []) if (o[k] === undefined) return `${dot}${k}: is missing`;
            for (const [k, x] of Object.entries(o)) {
                const known = s.properties && Object.hasOwn(s.properties, k) ? s.properties[k] : undefined;
                const rest = typeof s.additionalProperties === 'object' ? s.additionalProperties : undefined;
                if (!known && s.additionalProperties === false) return `${dot}${k}: is not known here; known are ${Object.keys(s.properties ?? {}).join(', ')}`;
                const f = known ? fault(x, known, dot + k) : rest ? fault(x, rest, dot + k) : null;
                if (f) return f;
            }
            return null;
        }
    }
}
