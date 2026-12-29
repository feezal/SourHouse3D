// What people type into a measure: "4,2", "4.2", "420cm", "4200 mm", "4m20", "3,8+0,365", "2*1,2". Pure.

export type Unit = 'm' | 'cm' | 'mm' | '°' | '%' | '';
export type LengthUnit = 'm' | 'cm' | 'mm';

/** No measure of a house is longer than a kilometre: a slip of the finger, and what is that big does not survive being stored (io/validate.ts). */
export const FARTHEST = 1000;
const FACTOR: Record<LengthUnit, number> = {m: 1, cm: 0.01, mm: 0.001};

/** One operand in metres, or NaN. `bare` says how a number without a unit is read. */
function operand(raw: string, bare: LengthUnit): {value: number; hadUnit: boolean} {
    const s = raw.trim().toLowerCase().replace(/\s+/g, '');
    // 4m20 = 4.20 m, as it is said aloud
    const spoken = /^(\d+)m(\d{1,2})$/.exec(s);
    if (spoken) return {value: Number(spoken[1]) + Number(spoken[2]!.padEnd(2, '0')) / 100, hadUnit: true};
    const m = /^(\d*[.,]?\d+|\d+[.,]?)(mm|cm|m)?$/.exec(s);
    if (!m) return {value: Number.NaN, hadUnit: false};
    const n = Number(m[1]!.replace(',', '.'));
    const unit = m[2] as LengthUnit | undefined;
    return {value: n * FACTOR[unit ?? bare], hadUnit: unit !== undefined};
}

/** Splits "a+b-c*d/e" into operands and operators; a leading sign belongs to the first operand. */
function tokens(text: string): {ops: string[]; parts: string[]} | null {
    const ops: string[] = [], parts: string[] = [];
    let cur = '';
    for (const ch of text) {
        if ('+-*/×÷'.includes(ch) && cur.trim() !== '') {
            parts.push(cur);
            ops.push(ch === '×' ? '*' : ch === '÷' ? '/' : ch);
            cur = '';
        } else cur += ch;
    }
    if (cur.trim() === '') return null;
    parts.push(cur);
    return {ops, parts};
}

function evaluate(text: string, read: (s: string, first: boolean) => number): number {
    const tk = tokens(text);
    if (!tk) return Number.NaN;
    // factors of * and / are plain numbers: "2*1,2" is 2.4 m, not 2.4 m²
    const values = tk.parts.map((p, i) => {
        const sign = p.trim().startsWith('-') ? -1 : 1;
        const body = p.trim().replace(/^[+-]/, '');
        const factor = i > 0 && (tk.ops[i - 1] === '*' || tk.ops[i - 1] === '/');
        return sign * (factor ? Number(body.replace(',', '.')) : read(body, i === 0));
    });
    // first * and /, then + and -
    const v = [values[0]!], o: string[] = [];
    for (let i = 0; i < tk.ops.length; i++) {
        const op = tk.ops[i]!, b = values[i + 1]!;
        if (op === '*') v[v.length - 1] = v.at(-1)! * b;
        else if (op === '/') v[v.length - 1] = v.at(-1)! / b;
        else {
            v.push(b);
            o.push(op);
        }
    }
    return v.reduce((acc, x, i) => (i === 0 ? x : o[i - 1] === '+' ? acc + x : acc - x));
}

/**
 * A length in metres, or null. Without a unit the number is read in `display` — except that with metres shown, a
 * single bare number of 30 or more is centimetres: nobody means a 420 m wall.
 */
export function parseLength(text: string, display: LengthUnit = 'm'): number | null {
    const single = !/[+\-*/×÷]/.test(text.trim().replace(/^[+-]/, ''));
    const v = evaluate(text, s => {
        const r = operand(s, display);
        if (Number.isNaN(r.value)) return Number.NaN;
        if (!r.hadUnit && display === 'm' && single && r.value >= 30) return r.value * 0.01;
        return r.value;
    });
    return Math.abs(v) <= FARTHEST ? Math.round(v * 1e4) / 1e4 + 0 : null;
}

/** A plain number (angle, percent, count, millimetres of a joint) with the same arithmetic. */
export function parseNumber(text: string): number | null {
    const v = evaluate(text.replace(/[°%]|mm/g, ''), s => (/^(\d*[.,]?\d+|\d+[.,]?)$/.test(s.trim()) ? Number(s.trim().replace(',', '.')) : Number.NaN));
    return Math.abs(v) < 1e5 ? Math.round(v * 1e4) / 1e4 + 0 : null;
}

/** The number as the field shows it, without the unit. */
export function formatValue(value: number, unit: Unit, display: LengthUnit, lang: string, decimals?: number): string {
    if (unit === 'm') {
        const [v, digits] = display === 'm' ? [value, 3] : display === 'cm' ? [value * 100, 1] : [value * 1000, 0];
        // at least two decimals in metres (4,20), a third only when there is one (0,365)
        const min = display === 'm' ? Math.min(3, Math.max(2, decimals ?? 2)) : 0;
        return v.toLocaleString(lang, {minimumFractionDigits: min, maximumFractionDigits: digits, useGrouping: false});
    }
    return value.toLocaleString(lang, {maximumFractionDigits: unit === '' ? 3 : 1, useGrouping: false});
}

export const unitLabel = (unit: Unit, display: LengthUnit): string => (unit === 'm' ? display : unit);
