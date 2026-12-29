// Formulas in recipes: 'width / 2 - 20', 'if(doors == 2, width / 2, width)'. Read by hand and turned into small functions; there is no way from
// here to anything but numbers. Angles are in degrees.
import {LIMITS} from './format.ts';

export type Env = Record<string, number>;
export type Run = (env: Env) => number;
/** The names a formula may use; a choice has the names of its options, which count 0, 1, 2… */
export type Scope = ReadonlyMap<string, readonly string[] | null>;
export class FormulaError extends Error {}

const RAD = Math.PI / 180;
const FUNCTIONS: Record<string, [least: number, most: number, fn: (...a: number[]) => number]> = {
    min: [2, 12, Math.min], max: [2, 12, Math.max], abs: [1, 1, Math.abs], round: [1, 1, Math.round], floor: [1, 1, x => Math.floor(x + 1e-9)], ceil: [1, 1, x => Math.ceil(x - 1e-9)],
    sqrt: [1, 1, Math.sqrt], sin: [1, 1, a => Math.sin(a * RAD)], cos: [1, 1, a => Math.cos(a * RAD)], tan: [1, 1, a => Math.tan(a * RAD)], atan: [2, 2, (y, x) => Math.atan2(y, x) / RAD],
    if: [3, 3, (c, a, b) => (c ? a : b)],
};
export const FUNCTION_NAMES = Object.keys(FUNCTIONS);
const known = (o: object, k: string): boolean => Object.hasOwn(o, k);

type Token = {k: 'number'; v: number} | {k: 'name' | 'text' | 'sign'; v: string};
function tokens(s: string): Token[] {
    const out: Token[] = [], re = /\s*(?:(\d+(?:\.\d+)?|\.\d+)|([a-z][a-z0-9_]*)|'([^']*)'|(<=|>=|==|!=|&&|\|\||[-+*/%<>(),]))/iy;
    let at = 0;
    while (s.slice(at).trim()) {
        re.lastIndex = at;
        const m = re.exec(s);
        if (!m) throw new FormulaError(`"${s.slice(at).trim().slice(0, 12)}" cannot be read; there are numbers, names, + - * / % ( ) < <= > >= == != and, or, not`);
        if (m[1] !== undefined) out.push({k: 'number', v: Number(m[1])});
        else if (m[2] !== undefined) out.push({k: 'name', v: m[2]});
        else if (m[3] !== undefined) out.push({k: 'text', v: m[3]});
        else out.push({k: 'sign', v: m[4]!});
        at = re.lastIndex;
    }
    return out;
}

/** a part of a formula: a number, a word in quotes, or the name of a choice */
interface Piece { run: Run; text?: string; options?: readonly string[]; name?: string }

export function compile(source: string, scope: Scope): Run {
    if (source.length > LIMITS.formula) throw new FormulaError(`the formula has ${source.length} characters, ${LIMITS.formula} are allowed; use "values"`);
    const list = tokens(source);
    let i = 0, deep = 0;
    const is = (...signs: string[]): string | null => {
        const t = list[i];
        if (!t || !((t.k === 'sign' || t.k === 'name') && signs.includes(t.v))) return null;
        i++;
        return t.v;
    };
    const num = (p: Piece): Run => {
        if (p.text !== undefined) throw new FormulaError(`'${p.text}' is a word: words can only be compared, like style == 'round'`);
        if (p.options) throw new FormulaError(`${p.name} is a choice: compare it, like ${p.name} == '${p.options[0]}'`);
        return p.run;
    };
    const binary = (next: () => Piece, ops: Record<string, (a: number, b: number) => number>): Piece => {
        let left = next();
        for (let s = is(...Object.keys(ops)); s; s = is(...Object.keys(ops))) {
            const a = num(left), b = num(next()), fn = ops[s]!;
            left = {run: e => fn(a(e), b(e))};
        }
        return left;
    };
    const any = (): Piece => {
        if (++deep > LIMITS.nesting) throw new FormulaError(`the formula is nested deeper than ${LIMITS.nesting}`);
        const p = binary(all, {or: (a, b) => (a || b ? 1 : 0), '||': (a, b) => (a || b ? 1 : 0)});
        deep--;
        return p;
    };
    const all = (): Piece => binary(compared, {and: (a, b) => (a && b ? 1 : 0), '&&': (a, b) => (a && b ? 1 : 0)});
    const compared = (): Piece => {
        const a = sum(), s = is('==', '!=', '<=', '>=', '<', '>');
        if (!s) return a;
        const b = sum();
        if (a.options || b.options || a.text !== undefined || b.text !== undefined) {
            const [c, w] = a.options ? [a, b] : [b, a];
            if (!c.options || w.text === undefined || (s !== '==' && s !== '!=')) throw new FormulaError('a choice is compared with one of its words, like style == \'round\'');
            const at = c.options.indexOf(w.text), same = s === '==';
            if (at < 0) throw new FormulaError(`${c.name} has no option '${w.text}'; there are ${c.options.join(', ')}`);
            return {run: e => ((c.run(e) === at) === same ? 1 : 0)};
        }
        const near = (x: number, y: number) => Math.abs(x - y) < 1e-6, test: Record<string, (x: number, y: number) => boolean> = {
            '==': near, '!=': (x, y) => !near(x, y), '<=': (x, y) => x <= y + 1e-6, '>=': (x, y) => x >= y - 1e-6, '<': (x, y) => x < y - 1e-6, '>': (x, y) => x > y + 1e-6,
        };
        const fn = test[s]!;
        return {run: e => (fn(a.run(e), b.run(e)) ? 1 : 0)};
    };
    const sum = (): Piece => binary(product, {'+': (a, b) => a + b, '-': (a, b) => a - b});
    const product = (): Piece => binary(signed, {'*': (a, b) => a * b, '/': (a, b) => a / b, '%': (a, b) => a - b * Math.floor(a / b)});
    const signed = (): Piece => {
        const s = is('-', '+', 'not');
        if (!s) return atom();
        if (++deep > LIMITS.nesting) throw new FormulaError(`the formula is nested deeper than ${LIMITS.nesting}`);
        const a = num(signed());
        deep--;
        return {run: s === '-' ? e => -a(e) : s === 'not' ? e => (a(e) ? 0 : 1) : a};
    };
    const atom = (): Piece => {
        const t = list[i++];
        if (!t) throw new FormulaError('the formula ends too early');
        if (t.k === 'number') {
            const {v} = t;
            return {run: () => v};
        }
        if (t.k === 'text') return {run: () => 0, text: t.v};
        if (t.k === 'sign') {
            if (t.v !== '(') throw new FormulaError(`"${t.v}" is not expected there`);
            const p = any();
            if (!is(')')) throw new FormulaError('a ")" is missing');
            return p;
        }
        const {v: name} = t;
        if (known(FUNCTIONS, name) && is('(')) {
            const [least, most, fn] = FUNCTIONS[name]!, args = [num(any())];
            while (is(',')) args.push(num(any()));
            if (!is(')')) throw new FormulaError(`a ")" is missing after ${name}(`);
            if (args.length < least || args.length > most) throw new FormulaError(`${name}() takes ${least === most ? least : `${least} to ${most}`} numbers, there are ${args.length}`);
            // only the branch that is meant is looked at: the other may divide by zero
            if (name === 'if') return {run: e => (args[0]!(e) ? args[1]!(e) : args[2]!(e))};
            return {run: e => fn(...args.map(a => a(e)))};
        }
        const options = scope.get(name);
        if (options === undefined) {
            throw new FormulaError(known(FUNCTIONS, name) ? `${name} needs brackets: ${name}(…)`
                : `there is no "${name}" here; there are ${[...scope.keys()].join(', ')}, and the functions ${FUNCTION_NAMES.join(', ')}`);
        }
        return {run: e => e[name]!, ...(options ? {options, name} : {})};
    };
    const whole = num(any());
    if (i < list.length) throw new FormulaError(`"${list[i]!.v}" is not expected there`);
    return whole;
}
/** Names that cannot be given to parameters and values. */
export const TAKEN = new Set([...FUNCTION_NAMES, 'and', 'or', 'not', 'width', 'depth', 'height']);
