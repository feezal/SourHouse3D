// What people type: 4,2 · 4.2 · 420 · 420cm · 4200 mm · 4m20 · 3,8+0,365 · 2*(1,2+0,1)

type Kind = 'length' | 'number';
/** In a length, a bare number from here on cannot be meant in metres. */
const BARE_CM = 30;
const UNIT: Record<string, number> = {m: 1, cm: 0.01, mm: 0.001};

interface Value { v: number; bare: boolean }

/** Metres (or a plain number for `kind` 'number'); null when it is not (yet) a number. */
export function parseMeasure(text: string, kind: Kind = 'length'): number | null {
    const s = text.trim().toLowerCase().replaceAll(',', '.').replaceAll('−', '-').replace(/[°%]\s*$/, '');
    let i = 0;
    const skip = () => { while (s[i] === ' ') i++; };
    const number = (): number | null => {
        const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
        if (!m) return null;
        i += m[0].length;
        return Number(m[0]);
    };
    const factor = (): Value | null => {
        skip();
        if (s[i] === '-' || s[i] === '+') {
            const sign = s[i++] === '-' ? -1 : 1;
            const f = factor();
            return f && {v: sign * f.v, bare: f.bare};
        }
        if (s[i] === '(') {
            i++;
            const v = sum();
            skip();
            if (v === null || s[i] !== ')') return null;
            i++;
            return {v, bare: false};
        }
        const n = number();
        if (n === null) return null;
        if (kind === 'number') return {v: n, bare: false};
        skip();
        const u = /^(mm|cm|m)/.exec(s.slice(i));
        if (!u) return {v: n, bare: true};
        i += u[0].length;
        if (u[0] !== 'm') return {v: n * UNIT[u[0]]!, bare: false};
        // 4m20: the rest are centimetres
        const rest = number();
        return {v: n + (rest ?? 0) / 100, bare: false};
    };
    const term = (): Value | null => {
        const first = factor();
        if (!first) return null;
        let v = first.v, bare = first.bare;
        for (;;) {
            skip();
            const op = s[i];
            if (op !== '*' && op !== '/') break;
            i++;
            const f = factor();
            if (!f || (op === '/' && f.v === 0)) return null;
            v = op === '*' ? v * f.v : v / f.v;
            bare = false;
        }
        return {v, bare};
    };
    function sum(): number | null {
        const terms: Value[] = [];
        for (let sign = 1; ;) {
            const t = term();
            if (!t) return null;
            terms.push({v: sign * t.v, bare: t.bare});
            skip();
            const op = s[i];
            if (op !== '+' && op !== '-') break;
            sign = op === '+' ? 1 : -1;
            i++;
        }
        // 420+20: who writes one number in centimetres writes the others so too, except what is clearly a fraction of a metre
        const cm = terms.some(t => t.bare && Math.abs(t.v) >= BARE_CM);
        return terms.reduce((n, t) => n + (t.bare && cm && Math.abs(t.v) >= 1 ? t.v / 100 : t.v), 0);
    }
    const v = sum();
    skip();
    if (v === null || i !== s.length || !(Math.abs(v) <= (kind === 'length' ? 1000 : 1e5))) return null;
    // beyond a kilometre it was a slip, as in ui/parse.ts
    return Math.round(v * 1e4) / 1e4;
}

/** Two decimals, more only where the value has them. `exact`: for an input, down to the 0.1 mm the document keeps. */
export function showMeasure(v: number, unit: 'm' | '°' | '%' | '', lang: string, exact = false): string {
    const digits = unit === 'm' ? 2 : 0;
    return v.toLocaleString(lang, {minimumFractionDigits: digits, maximumFractionDigits: unit === 'm' ? (exact ? 4 : 3) : 1, useGrouping: false});
}
