// The text of a package → a package the rest can rely on, or what is wrong with it: where, what, and what would be right, in words somebody
// who has only the instructions can act on. Everything is looked at before anything is said, so one round of repairs is enough. Unknown fields are
// left out and said. What comes back is a copy with known fields only.
import {compile, FormulaError, TAKEN, type Scope} from './formula.ts';
import {
    AXES, CATEGORIES, FIELDS, FORMAT, LIMITS, MATERIALS, PLACES, SHAPES,
    type Axis, type Light, type ModelDef, type Name, type Num, type Opens, type Outline, type PackageDef, type Parameter, type PlanShape, type Shape, type Size, type Surface, type Vec,
} from './format.ts';

export interface Problem {
    /** models[0].shapes[3].size[1] */
    path: string;
    wrong: string;
    right: string;
    /** false: it can be used all the same */
    grave: boolean;
}
type Obj = Record<string, unknown>;
const ENOUGH = 60;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const said = (v: unknown): string => {
    const s = v === undefined ? 'nothing' : JSON.stringify(v) ?? String(v);
    return s.length > 60 ? `${s.slice(0, 57)}…` : s;
};
/** How many letters two words differ in. */
function distance(a: string, b: string): number {
    let row = Array.from({length: b.length + 1}, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
        row = next;
    }
    return row[b.length]!;
}
const nearest = (word: string, all: readonly string[]): string | undefined => {
    const [best] = all.map(w => [w, distance(word.toLowerCase().slice(0, 40), w.toLowerCase())] as const).toSorted((a, b) => a[1] - b[1]);
    return best && best[1] <= Math.max(1, Math.floor(word.length / 3)) ? best[0] : undefined;
};
// a text is shown as it is: without what would turn its direction or hide something in it
const clean = (s: string): string => s.replace(/[\p{Cc}\p{Cf}\p{Co}]+/gu, ' ').replace(/\s+/g, ' ').trim();

export class Checker {
    readonly problems: Problem[] = [];

    say(path: string, wrong: string, right: string, grave = true): void {
        if (this.problems.length < ENOUGH) this.problems.push({path, wrong, right, grave});
    }
    get failed(): boolean {
        return this.problems.some(p => p.grave);
    }
    object(v: unknown, path: string, fields: readonly string[], what: string): Obj | null {
        if (!isObj(v)) {
            this.say(path, `${said(v)} is not an object`, what);
            return null;
        }
        const out: Obj = {};
        for (const [k, x] of Object.entries(v)) {
            if (fields.includes(k)) out[k] = x;
            else {
                const near = nearest(k, fields);
                this.say(path ? `${path}.${k.slice(0, 40)}` : k.slice(0, 40), `there is no field "${k.slice(0, 40)}" here, it is ignored`, `${near ? `did you mean "${near}"? ` : ''}The fields are ${fields.join(', ')}`, false);
            }
        }
        return out;
    }
    list(v: unknown, path: string, least: number, most: number, what: string): unknown[] {
        if (!Array.isArray(v)) {
            this.say(path, `${said(v)} is not a list`, what);
            return [];
        }
        if (v.length < least || v.length > most) this.say(path, `there are ${v.length} entries`, `${least} to ${most} are possible: ${what}`);
        return v.slice(0, most);
    }
    text(v: unknown, path: string, most: number, what: string): string {
        const s = typeof v === 'string' ? clean(v) : '';
        if (!s) this.say(path, typeof v === 'string' ? 'it is empty' : `${said(v)} is not a text`, what);
        else if (s.length > most) this.say(path, `it has ${s.length} characters`, `at most ${most}`);
        return s.slice(0, most);
    }
    name(v: unknown, path: string): Name {
        const what = 'a text, or one for each language: {"en": "Side table", "de": "Beistelltisch"}';
        if (!isObj(v)) return this.text(v, path, 80, what);
        const o = this.object(v, path, ['en', 'de'], what)!;
        return {de: this.text(o['de'], `${path}.de`, 80, what), en: this.text(o['en'], `${path}.en`, 80, what)};
    }
    id(v: unknown, path: string): string {
        if (typeof v === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v) && v.length <= 60 && !(v in {})) return v;
        this.say(path, `${said(v)} is no id`, 'small letters, digits and single hyphens, at most 60, like "side-table"');
        return '';
    }
    /** what formulas call it */
    variable(v: unknown, path: string, scope: Scope): string {
        if (typeof v !== 'string' || !/^[a-z][a-z0-9_]{0,29}$/.test(v) || v in {}) this.say(path, `${said(v)} is no name for a formula`, 'small letters, digits and _, starting with a letter, like "shelf_count"');
        else if (TAKEN.has(v) || scope.has(v)) this.say(path, `"${v}" is taken`, 'another name; width, depth, height, the functions, and names used before cannot be used again');
        else return v;
        return '';
    }
    one<T extends string>(v: unknown, path: string, all: readonly T[]): T {
        if (all.includes(v as T)) return v as T;
        const near = typeof v === 'string' ? nearest(v, all) : undefined;
        this.say(path, `${said(v)} is not possible here`, `${near ? `did you mean "${near}"? ` : ''}One of ${all.map(x => `"${x}"`).join(', ')}`);
        return all[0]!;
    }
    number(v: unknown, path: string, least: number, most: number, what = 'a number'): number {
        if (typeof v === 'number' && v >= least && v <= most) return v;
        this.say(path, typeof v === 'number' ? `${v} is ${v < least ? 'too small' : 'too large'}` : `${said(v)} is not a number`, `${what} from ${least} to ${most}`);
        return least;
    }
    yes(v: unknown, path: string): boolean {
        if (typeof v !== 'boolean') this.say(path, `${said(v)} is neither true nor false`, 'true or false, without quotes');
        return v === true;
    }
    color(v: unknown, path: string): string {
        if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
        this.say(path, `${said(v)} is no colour`, '# and six digits, like "#c8b496"');
        return '#808080';
    }
    /** a number or a formula */
    num(v: unknown, path: string, scope: Scope, what = 'a number or a formula in quotes'): Num {
        if (typeof v === 'number') {
            if (Math.abs(v) <= LIMITS.far) return v;
            this.say(path, `${v} is too large`, `at most ${LIMITS.far}`);
            return 0;
        }
        if (typeof v !== 'string') this.say(path, `${said(v)} is not a number`, what);
        else {
            try {
                compile(v, scope);
                return v;
            } catch (e) {
                if (!(e instanceof FormulaError)) throw e;
                this.say(path, `the formula ${said(v)}: ${e.message}`, 'a formula like "width / 2 - 20"');
            }
        }
        return 0;
    }
    nums(v: unknown, path: string, n: number, scope: Scope, what: string): Num[] {
        if (!Array.isArray(v) || v.length !== n) {
            this.say(path, `${said(v)} does not fit`, what);
            return Array.from({length: n}, () => 0);
        }
        return v.map((x, i) => this.num(x, `${path}[${i}]`, scope));
    }
}

const POINT = 'a place [x, y, z] in mm: x to the right, y up, z to the front';
const BOX = 'three lengths in mm: [width, height, depth]';

class ModelReader {
    readonly c: Checker;
    #shapes = 0;
    #surfaces: string[] = [];
    constructor(c: Checker) {
        this.c = c;
    }

    read(v: unknown, path: string): ModelDef | null {
        const {c} = this, x = c.object(v, path, FIELDS.model, 'a model: {"id": …, "name": …, "category": …, "size": …, "surfaces": […], "shapes": […]}');
        if (!x) return null;
        const at = (k: string) => `${path}.${k}`, has = (k: string) => x[k] !== undefined;
        const recipe = has('shapes');
        if (recipe === has('glb')) c.say(path, recipe ? 'it has both "shapes" and "glb"' : 'it has neither "shapes" nor "glb"', 'a recipe has "shapes"; a model from a 3D program has "glb": "file.glb" instead');
        const size = this.#size(x['size'], at('size'));
        const resize = has('resize') ? c.list(x['resize'], at('resize'), 0, 3, 'the measures a person may change, like ["width", "depth"]').map((a, i) => c.one(a, `${at('resize')}[${i}]`, AXES)) : recipe ? [...AXES] : [];
        const min = this.#part(x['min'], at('min')), max = this.#part(x['max'], at('max'));
        for (const a of AXES) {
            if (min[a] !== undefined && min[a] > size[a]) c.say(`${at('min')}.${a}`, `${min[a]} is more than the size ${size[a]}`, 'the smallest one that makes sense');
            if (max[a] !== undefined && max[a] < size[a]) c.say(`${at('max')}.${a}`, `${max[a]} is less than the size ${size[a]}`, 'the largest one that makes sense');
        }
        const scope = new Map<string, readonly string[] | null>(AXES.map(a => [a, null]));
        const parameters = has('parameters') ? c.list(x['parameters'], at('parameters'), 0, LIMITS.parameters, 'parameters').flatMap((p, i) => this.#parameter(p, `${at('parameters')}[${i}]`, scope) ?? []) : [];
        if (!recipe && parameters.length) c.say(at('parameters'), 'a GLB cannot follow parameters', 'leave them out, or write the piece as a recipe with "shapes"');
        if (recipe && has('keep')) c.say(at('keep'), 'only a GLB needs it', 'leave it out: in a recipe the formulas say what grows', false);
        const keep = has('glb') && has('keep') ? this.#keep(x['keep'], at('keep'), size) : {};
        const surfaces = has('surfaces') || recipe ? c.list(x['surfaces'], at('surfaces'), recipe ? 1 : 0, LIMITS.surfaces, 'the surfaces somebody can give another material: [{"id": "top", "name": "Top", "material": "wood"}]')
            .flatMap((s, i) => this.#surface(s, `${at('surfaces')}[${i}]`, recipe) ?? []) : [];
        this.#surfaces = surfaces.map(s => s.id);
        this.#surfaces.forEach((s, i) => { if (s && this.#surfaces.indexOf(s) < i) c.say(`${at('surfaces')}[${i}].id`, `"${s}" is there twice`, 'an id of its own for each'); });
        const values = has('values') ? c.object(x['values'], at('values'), isObj(x['values']) ? Object.keys(x['values']).slice(0, LIMITS.values) : [], 'names and formulas: {"leg": "max(30, width / 20)"}') ?? {} : {};
        const made: Record<string, Num> = {};
        for (const [k, f] of Object.entries(values)) {
            const name = c.variable(k, `${at('values')}.${k.slice(0, 40)}`, scope), n = c.num(f, `${at('values')}.${k.slice(0, 40)}`, scope);
            if (!name) continue;
            made[name] = n;
            scope.set(name, null);
        }
        const sizes = has('sizes') ? c.list(x['sizes'], at('sizes'), 0, LIMITS.sizes, 'ready-made sizes: [{"name": "120 cm", "size": {"width": 1200}}]').flatMap((s, i) => this.#preset(s, `${at('sizes')}[${i}]`, parameters) ?? []) : [];
        const lights = has('lights') ? c.list(x['lights'], at('lights'), 0, LIMITS.lights, 'where light comes from: [{"at": [0, 300, 0]}]').flatMap((l, i): Light[] => {
            const p = `${at('lights')}[${i}]`, o = c.object(l, p, FIELDS.light, '{"at": [0, 300, 0], "kind": "around"}');
            return o ? [{
                at: c.nums(o['at'], `${p}.at`, 3, scope, POINT) as Vec, ...(o['kind'] === undefined ? {} : {kind: c.one(o['kind'], `${p}.kind`, ['around', 'spot'])}),
                ...(o['color'] === undefined ? {} : {color: c.color(o['color'], `${p}.color`)}), ...(o['power'] === undefined ? {} : {power: c.number(o['power'], `${p}.power`, 0.05, 3, '1 = an ordinary room lamp; a number')}),
            }] : [];
        }) : [];
        if (surfaces.some(s => s.glows) && !lights.length) c.say(at('lights'), 'a surface glows, but there is no light', 'where the light comes from: "lights": [{"at": [0, 300, 0]}]', false);
        const place = has('place') ? c.one(x['place'], at('place'), PLACES) : 'floor';
        return {
            id: c.id(x['id'], at('id')), name: c.name(x['name'], at('name')), category: c.one(x['category'], at('category'), CATEGORIES),
            ...(has('keywords') ? {keywords: c.list(x['keywords'], at('keywords'), 0, 20, 'words to search for, in all languages').map((w, i) => c.text(w, `${at('keywords')}[${i}]`, 40, 'a word').toLowerCase())} : {}),
            ...(has('note') ? {note: c.text(x['note'], at('note'), 500, 'a text')} : {}),
            size, resize, min, max, ...(sizes.length ? {sizes} : {}), place,
            ...(has('elevation') ? {elevation: c.number(x['elevation'], at('elevation'), 0, 10_000, 'the height of its underside above the floor in mm')} : {}),
            ...(has('backToWall') ? {backToWall: c.yes(x['backToWall'], at('backToWall'))} : {}),
            ...(has('standOn') ? {standOn: c.number(x['standOn'], at('standOn'), 0, size.height, 'the height of the top things may stand on, in mm')} : {}),
            ...(parameters.length ? {parameters} : {}), surfaces, ...(Object.keys(made).length ? {values: made} : {}), ...(lights.length ? {lights} : {}),
            ...(has('plan') ? {plan: c.list(x['plan'], at('plan'), 1, LIMITS.plan, 'the symbol on the plan').flatMap((p, i) => this.#plan(p, `${at('plan')}[${i}]`, scope) ?? [])} : {}),
            ...(recipe ? {shapes: this.#list(x['shapes'], at('shapes'), scope, 0, false)} : {}), ...(has('glb') ? {glb: this.#file(x['glb'], at('glb'))} : {}), ...(Object.keys(keep).length ? {keep} : {}),
        };
    }
    #size(v: unknown, path: string): Size {
        const what = 'the outside measures in mm: {"width": 500, "depth": 500, "height": 450}', x = this.c.object(v, path, FIELDS.size, what) ?? {};
        const out = Object.fromEntries(AXES.map(a => [a, this.#length(x[a], `${path}.${a}`)])) as unknown as Size;
        if (AXES.every(a => typeof x[a] === 'number' && x[a] > 0 && x[a] <= 12)) this.c.say(path, 'this looks like metres', 'all lengths are millimetres: half a metre is 500');
        return out;
    }
    #length(v: unknown, path: string): number {
        return this.c.number(v, path, LIMITS.smallest, LIMITS.largest, 'a length in mm');
    }
    #part(v: unknown, path: string): Partial<Size> {
        if (v === undefined) return {};
        const x = this.c.object(v, path, FIELDS.size, 'some of width, depth and height in mm') ?? {}, out: Partial<Size> = {};
        for (const a of AXES) if (x[a] !== undefined) out[a as Axis] = this.#length(x[a], `${path}.${a}`);
        return out;
    }
    #keep(v: unknown, path: string, size: Size): NonNullable<ModelDef['keep']> {
        const x = this.c.object(v, path, FIELDS.size, 'the ends that keep their shape, in mm: {"width": [60, 60]}') ?? {}, out: NonNullable<ModelDef['keep']> = {};
        for (const a of AXES) {
            if (x[a] === undefined) continue;
            const ends = this.c.list(x[a], `${path}.${a}`, 2, 2, 'two numbers in mm: width [left, right], depth [back, front], height [below, above]').map((n, i) => this.c.number(n, `${path}.${a}[${i}]`, 0, LIMITS.largest, 'mm'));
            if (ends.length !== 2) continue;
            if (ends[0]! + ends[1]! >= size[a]) this.c.say(`${path}.${a}`, `both ends together are not less than the ${a} ${size[a]}`, 'something has to be left in the middle that stretches');
            else out[a] = [ends[0]!, ends[1]!];
        }
        return out;
    }
    #file(v: unknown, path: string): string {
        if (typeof v === 'string' && /^[\w][\w .-]*(\/[\w][\w .-]*)*\.glb$/i.test(v) && v.length < 200) return v;
        this.c.say(path, `${said(v)} is no file name`, 'the GLB file in the ZIP beside models.json, like "chair.glb"; letters, digits, - _ . and folders with /');
        return '';
    }
    #parameter(v: unknown, path: string, scope: Map<string, readonly string[] | null>): Parameter | null {
        const {c} = this, what = 'a parameter: {"id": "shelves", "name": "Shelves", "type": "number", "default": 3, "min": 1, "max": 8}';
        if (!isObj(v)) {
            c.object(v, path, [], what);
            return null;
        }
        const type = c.one(v['type'], `${path}.type`, ['number', 'switch', 'choice']), x = c.object(v, path, FIELDS[type], what)!;
        const id = c.variable(x['id'], `${path}.id`, scope), name = c.name(x['name'], `${path}.name`);
        let options: {id: string; name: Name}[] = [], out: Parameter;
        if (type === 'number') {
            const min = c.number(x['min'], `${path}.min`, -LIMITS.far, LIMITS.far), max = c.number(x['max'], `${path}.max`, min, LIMITS.far), step = x['step'] === undefined ? undefined : c.number(x['step'], `${path}.step`, 0.001, LIMITS.far);
            const unit = x['unit'] === undefined ? undefined : c.one(x['unit'], `${path}.unit`, ['mm', 'degrees', 'none']);
            out = {id, name, type, default: c.number(x['default'], `${path}.default`, min, max), min, max, ...(step === undefined ? {} : {step}), ...(unit ? {unit} : {})};
        } else if (type === 'switch') out = {id, name, type, default: c.yes(x['default'], `${path}.default`)};
        else {
            options = c.list(x['options'], `${path}.options`, 2, LIMITS.options, '[{"id": "round", "name": "Round"}, …]').flatMap((o, i) => {
                const p = `${path}.options[${i}]`, y = c.object(o, p, ['id', 'name'], '{"id": "round", "name": "Round"}');
                return y ? [{id: c.id(y['id'], `${p}.id`), name: c.name(y['name'], `${p}.name`)}] : [];
            });
            out = {id, name, type, default: c.one(x['default'], `${path}.default`, options.length ? options.map(o => o.id) : ['']), options};
        }
        if (!id) return null;
        scope.set(id, options.length ? options.map(o => o.id) : null);
        return out;
    }
    #preset(v: unknown, path: string, parameters: readonly Parameter[]): NonNullable<ModelDef['sizes']>[number] | null {
        const {c} = this, x = c.object(v, path, FIELDS.preset, '{"name": "120 cm", "size": {"width": 1200}, "parameters": {"shelves": 4}}');
        if (!x) return null;
        const given = x['parameters'] === undefined ? {} : c.object(x['parameters'], `${path}.parameters`, parameters.map(p => p.id), 'values for the parameters above') ?? {}, out: Record<string, number | boolean | string> = {};
        for (const p of parameters) {
            if (given[p.id] === undefined) continue;
            const w = `${path}.parameters.${p.id}`;
            out[p.id] = p.type === 'number' ? c.number(given[p.id], w, p.min, p.max) : p.type === 'switch' ? c.yes(given[p.id], w) : c.one(given[p.id], w, p.options.map(o => o.id));
        }
        return {name: c.name(x['name'], `${path}.name`), size: this.#part(x['size'], `${path}.size`), ...(Object.keys(out).length ? {parameters: out} : {})};
    }
    #surface(v: unknown, path: string, recipe: boolean): Surface | null {
        const {c} = this, x = c.object(v, path, FIELDS.surface, '{"id": "top", "name": "Top", "material": "wood"}');
        if (!x) return null;
        const id = recipe ? c.id(x['id'], `${path}.id`) : c.text(x['id'], `${path}.id`, 80, 'the name of the material in the GLB'), material = x['material'] === undefined ? undefined : c.one(x['material'], `${path}.material`, Object.keys(MATERIALS));
        if (recipe && !material) c.say(`${path}.material`, 'the material is missing', `one of ${Object.keys(MATERIALS).join(', ')}`);
        const def = MATERIALS[material ?? 'paint']!, out: Surface = {id, ...(x['name'] === undefined ? {} : {name: c.name(x['name'], `${path}.name`)}), ...(material ? {material} : {})};
        if (recipe && !out.name) c.say(`${path}.name`, 'the name is missing', 'what somebody calls it who wants another colour for it, like "Legs"');
        if (x['color'] !== undefined) {
            if (def.color === null) c.say(`${path}.color`, `${material} has no colour of its own`, 'leave "color" out', false);
            else out.color = c.color(x['color'], `${path}.color`);
        }
        if (x['settings'] !== undefined) {
            const all = def.settings ?? {}, s = c.object(x['settings'], `${path}.settings`, Object.keys(all), `settings of ${material}: ${Object.entries(all).map(([k, o]) => `${k} (${o.join(', ')})`).join('; ') || 'there are none, leave them out'}`) ?? {};
            out.settings = Object.fromEntries(Object.entries(s).map(([k, w]) => [k, c.one(w, `${path}.settings.${k}`, all[k]!)]));
        }
        if (x['turnGrain'] !== undefined) out.turnGrain = c.yes(x['turnGrain'], `${path}.turnGrain`);
        if (x['glows'] !== undefined) out.glows = c.yes(x['glows'], `${path}.glows`);
        return out;
    }

    /** `turned`: inside a group that is turned, where nothing can open */
    #list(v: unknown, path: string, scope: Scope, depth: number, turned: boolean, opening = false): Shape[] {
        if (depth > LIMITS.depth) {
            this.c.say(path, `groups are nested deeper than ${LIMITS.depth}`, 'fewer groups in groups');
            return [];
        }
        return this.c.list(v, path, 1, LIMITS.shapes, 'shapes: [{"shape": "box", "surface": "top", "at": [0, 0, 0], "size": [500, 20, 500]}]').flatMap((s, i) => this.#shape(s, `${path}[${i}]`, scope, depth, turned, opening) ?? []);
    }
    #shape(v: unknown, path: string, scope: Scope, depth: number, turned: boolean, opening: boolean): Shape | null {
        const {c} = this;
        if (!isObj(v)) {
            c.object(v, path, [], 'a shape: {"shape": "box", …}');
            return null;
        }
        if (++this.#shapes === LIMITS.shapes + 1) c.say(path, `there are more than ${LIMITS.shapes} shapes`, 'use "repeat" and "mirror", or fewer details');
        if (this.#shapes > LIMITS.shapes) return null;
        if (!(SHAPES as readonly unknown[]).includes(v['shape'])) {
            c.one(v['shape'], `${path}.shape`, SHAPES);
            return null;
        }
        const kind = v['shape'] as Shape['shape'], x = c.object(v, path, FIELDS[kind], '')!, at = (k: string) => `${path}.${k}`, has = (k: string) => x[k] !== undefined;
        const num = (k: string) => c.num(x[k], at(k), scope, 'a length in mm: a number or a formula in quotes'), may = <K extends string>(k: K) => (has(k) ? {[k]: num(k)} as Record<K, Num> : {});
        const when = {...may('if'), ...(has('note') ? {note: c.text(x['note'], at('note'), 200, 'a text')} : {})};
        const placed = {...(has('at') ? {at: c.nums(x['at'], at('at'), 3, scope, POINT) as Vec} : {}), ...may('turn'), ...may('tilt'), ...may('roll')};
        const surface = (): string => {
            const s = x['surface'];
            if (typeof s === 'string' && this.#surfaces.includes(s)) return s;
            c.say(at('surface'), s === undefined ? 'the surface is missing' : `there is no surface ${said(s)}`, `one of the ids in "surfaces": ${this.#surfaces.join(', ') || 'none yet'}`);
            return this.#surfaces[0] ?? '';
        };
        const size = () => c.nums(x['size'], at('size'), 3, scope, BOX) as Vec;
        const path3 = (k: string) => c.list(x[k], at(k), 2, LIMITS.points, 'points [x, y, z]').map((p, i) => c.nums(p, `${at(k)}[${i}]`, 3, scope, POINT) as Vec);
        if (kind === 'box') return {shape: kind, surface: surface(), ...when, ...placed, size: size(), ...may('round')};
        if (kind === 'cushion') return {shape: kind, surface: surface(), ...when, ...placed, size: size(), ...may('round'), ...may('crown')};
        if (kind === 'ball') return {shape: kind, surface: surface(), ...when, ...placed, size: size()};
        if (kind === 'cylinder') return {shape: kind, surface: surface(), ...when, ...placed, radius: num('radius'), ...may('topRadius'), height: num('height'), ...may('round'), ...may('oval')};
        if (kind === 'turned') {
            return {shape: kind, surface: surface(), ...when, ...placed, ...may('oval'), ...(has('smooth') ? {smooth: c.yes(x['smooth'], at('smooth'))} : {}),
                profile: c.list(x['profile'], at('profile'), 2, LIMITS.points, 'points [radius, height] from below upwards').map((p, i) => c.nums(p, `${at('profile')}[${i}]`, 2, scope, '[radius, height] in mm') as [Num, Num])};
        }
        if (kind === 'extruded') {
            return {
                shape: kind, surface: surface(), ...when, ...placed, outline: this.#outline(x['outline'], at('outline'), scope), thickness: num('thickness'),
                ...(has('faces') ? {faces: c.one(x['faces'], at('faces'), ['up', 'front', 'side'])} : {}), ...may('round'),
                ...(has('holes') ? {holes: c.list(x['holes'], at('holes'), 0, 20, 'outlines').map((h, i) => this.#outline(h, `${at('holes')}[${i}]`, scope))} : {}),
            };
        }
        if (kind === 'tube') {
            if (has('radius') === has('bar')) c.say(path, has('bar') ? 'it has both "radius" and "bar"' : 'it has neither "radius" nor "bar"', '"radius" for a round tube, "bar": [width, height] for an edged one');
            return {shape: kind, surface: surface(), ...when, path: path3('path'), ...may('radius'), ...(has('bar') ? {bar: c.nums(x['bar'], at('bar'), 2, scope, '[width, height] of its section in mm') as [Num, Num]} : {}),
                ...may('bend'), ...(has('closed') ? {closed: c.yes(x['closed'], at('closed'))} : {})};
        }
        if (kind === 'leg') {
            return {shape: kind, surface: surface(), ...when, from: c.nums(x['from'], at('from'), 3, scope, POINT) as Vec, to: c.nums(x['to'], at('to'), 3, scope, POINT) as Vec, radius: num('radius'), ...may('endRadius'),
                ...(has('square') ? {square: c.yes(x['square'], at('square'))} : {})};
        }
        if (kind === 'group') {
            const opens = has('opens') ? this.#opens(x['opens'], at('opens'), scope) : null;
            if (opens && opening) c.say(at('opens'), 'it is inside another group that opens', 'only one of them can open', true);
            else if (opens && (turned || has('turn') || has('tilt') || has('roll'))) c.say(at('opens'), 'a group that is turned cannot open', 'put "opens" on a group without turn, tilt and roll, outside of turned groups; turn the shapes inside it');
            return {shape: kind, ...when, ...placed, ...(opens ? {opens} : {}), shapes: this.#list(x['shapes'], at('shapes'), scope, depth + 1, turned || has('turn') || has('tilt') || has('roll'), opening || Boolean(opens))};
        }
        if (kind === 'mirror') return {shape: kind, ...when, across: c.one(x['across'], at('across'), ['x', 'z', 'xz']), shapes: this.#list(x['shapes'], at('shapes'), scope, depth + 1, turned, opening)};
        const index = has('index') ? c.variable(x['index'], at('index'), scope) : 'i', inner = new Map(scope);
        if (!has('index') && scope.has('i')) c.say(path, 'a repeat in a repeat (or a value) already uses the name "i"', 'give this one a name of its own: "index": "j"');
        inner.set(index || 'i', null);
        return {
            shape: 'repeat', ...when, count: num('count'), ...(has('step') ? {step: c.nums(x['step'], at('step'), 3, scope, 'how far each one is from the one before: [x, y, z] in mm') as Vec} : {}), ...may('turn'),
            ...(index && index !== 'i' ? {index} : {}), shapes: this.#list(x['shapes'], at('shapes'), inner, depth + 1, turned || has('turn'), opening),
        };
    }
    #opens(v: unknown, path: string, scope: Scope): Opens | null {
        const {c} = this, x = c.object(v, path, FIELDS.opens, '{"how": "turns", "at": [-290, 0, 280], "angle": 100, "share": "open / 100"}');
        if (!x) return null;
        const how = c.one(x['how'], `${path}.how`, ['turns', 'tips', 'slides']), share = c.num(x['share'], `${path}.share`, scope, 'how far it is open, 0 to 1: a parameter, like "open / 100"');
        if (how === 'slides') return {how, by: c.nums(x['by'], `${path}.by`, 3, scope, 'how far it moves when it is open: [x, y, z] in mm') as Vec, share};
        return {how, at: c.nums(x['at'], `${path}.at`, 3, scope, `the place it turns about: ${POINT}`) as Vec, angle: c.num(x['angle'], `${path}.angle`, scope, 'degrees when it is open'), share};
    }
    #outline(v: unknown, path: string, scope: Scope): Outline {
        const {c} = this;
        if (isObj(v)) {
            const x = c.object(v, path, ['rectangle', 'round', 'ellipse'], '')!;
            if (x['ellipse'] !== undefined) return {ellipse: c.nums(x['ellipse'], `${path}.ellipse`, 2, scope, '[width, height] in mm') as [Num, Num]};
            if (x['rectangle'] !== undefined) return {rectangle: c.nums(x['rectangle'], `${path}.rectangle`, 2, scope, '[width, height] in mm') as [Num, Num], ...(x['round'] === undefined ? {} : {round: c.num(x['round'], `${path}.round`, scope)})};
        }
        return c.list(v, path, 3, LIMITS.points, 'points [a, b] or [a, b, radius of this corner], or {"rectangle": [w, h], "round": r}, or {"ellipse": [w, h]}').map((p, i) =>
            c.nums(p, `${path}[${i}]`, Array.isArray(p) && p.length === 3 ? 3 : 2, scope, '[a, b] or [a, b, radius of this corner]') as [Num, Num, Num?]);
    }
    #plan(v: unknown, path: string, scope: Scope): PlanShape | null {
        const {c} = this;
        if (!isObj(v)) {
            c.object(v, path, [], '{"draw": "rectangle", "size": ["width", "depth"]}');
            return null;
        }
        const draw = c.one(v['draw'], `${path}.draw`, ['rectangle', 'ellipse', 'line']), x = c.object(v, path, FIELDS[draw], '')!;
        const out = {...(x['style'] === undefined ? {} : {style: c.one(x['style'], `${path}.style`, ['outline', 'soft', 'line', 'hidden'])}), ...(x['if'] === undefined ? {} : {if: c.num(x['if'], `${path}.if`, scope)})};
        if (draw === 'line') {
            return {draw, ...out, points: c.list(x['points'], `${path}.points`, 2, LIMITS.points, 'points [x, z]').map((p, i) => c.nums(p, `${path}.points[${i}]`, 2, scope, '[x, z] in mm') as [Num, Num]),
                ...(x['closed'] === undefined ? {} : {closed: c.yes(x['closed'], `${path}.closed`)})};
        }
        const place = {...(x['at'] === undefined ? {} : {at: c.nums(x['at'], `${path}.at`, 2, scope, 'its middle [x, z] in mm') as [Num, Num]}), size: c.nums(x['size'], `${path}.size`, 2, scope, '[width, depth] in mm') as [Num, Num]};
        return draw === 'ellipse' ? {draw, ...out, ...place} : {draw, ...out, ...place, ...(x['round'] === undefined ? {} : {round: c.num(x['round'], `${path}.round`, scope)})};
    }
}

export interface ReadPackage { pack: PackageDef | null; problems: Problem[] }
/** `pack` is null when something grave is wrong. */
export function readPackage(v: unknown): ReadPackage {
    const c = new Checker(), done = (pack: PackageDef | null) => ({pack: c.failed ? null : pack, problems: c.problems});
    if (!isObj(v)) {
        c.say('', `${said(v)} is no package`, `{"format": "${FORMAT}", "id": …, "author": …, "license": …, "models": […]}`);
        return done(null);
    }
    if (v['format'] !== FORMAT) {
        const newer = typeof v['format'] === 'string' && /^sourhouse-models\/\d+$/.test(v['format']);
        c.say('format', newer ? `${said(v['format'])} is a version this program does not know` : `${said(v['format'])} is not the format`, newer ? 'a newer SourHouse3D reads it' : `"format": "${FORMAT}"`);
        return done(null);
    }
    const x = c.object(v, '', FIELDS.package, '')!, may = (k: string, most: number, what: string) => (x[k] === undefined ? {} : {[k]: c.text(x[k], k, most, what)});
    if (x['version'] !== undefined && !(typeof x['version'] === 'string' && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(x['version']))) c.say('version', `${said(x['version'])} is no version`, 'three numbers in quotes, like "1.0.0"');
    const models = c.list(x['models'], 'models', 1, LIMITS.models, 'the pieces: [{"id": …, …}]').flatMap((m, i) => new ModelReader(c).read(m, `models[${i}]`) ?? []);
    models.forEach((m, i) => { if (m.id && models.findIndex(n => n.id === m.id) < i) c.say(`models[${i}].id`, `"${m.id}" is there twice`, 'an id of its own for each model'); });
    return done({
        format: FORMAT, id: c.id(x['id'], 'id'), ...(typeof x['version'] === 'string' ? {version: x['version']} : {}), ...(x['name'] === undefined ? {} : {name: c.name(x['name'], 'name')}),
        author: c.text(x['author'], 'author', 80, 'who made it: a name or a nickname'), license: c.text(x['license'], 'license', 60, 'what others may do with it, best a short name like "CC0-1.0", "CC-BY-4.0" or "CC-BY-SA-4.0"'),
        ...may('source', 200, 'where it comes from'), ...may('note', 1000, 'a text'), models,
    });
}

/** The JSON in what somebody pasted: an answer of an AI has words and a fence around it. */
export function findJson(text: string): string {
    const fenced = [...text.matchAll(/```[a-z]*\s*\n([\s\S]*?)```/gi)].map(m => m[1]!).find(s => s.includes('sourhouse-models/'));
    if (fenced) return fenced.trim();
    const from = text.indexOf('{'), to = text.lastIndexOf('}');
    return from >= 0 && to > from ? text.slice(from, to + 1) : text.trim();
}
