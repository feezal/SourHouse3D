// The page for an AI is a promise: what it says is held to the code here.
import {readFileSync} from 'node:fs';
import {strToU8} from 'fflate';
import {expect, test} from 'vitest';
import {allMaterials, finishLook, materialDef} from '../src/materials/index.ts';
import {checkPieces} from '../src/packages/check.ts';
import {openPackage} from '../src/packages/file.ts';
import {CATEGORIES, FIELDS, LIMITS, MATERIALS, SHAPES} from '../src/packages/format.ts';
import {FUNCTION_NAMES} from '../src/packages/formula.ts';
import {testGlb} from './packages-kit.ts';

const read = (f: string): string => readFileSync(new URL(`../docs/models/${f}`, import.meta.url), 'utf8');
const page = read('for-ai.md'), blocks = new Map([...page.matchAll(/^```json (\w+)\n([\s\S]*?)^```/gm)].map(m => [m[1]!, m[2]!]));

test('every example of the page is without a fault, at every size and with every parameter', async () => {
    expect([...blocks.keys()]).toEqual(['table', 'drawers', 'shelf', 'cabinet', 'glb', 'schema']);
    for (const name of ['table', 'shelf', 'cabinet']) {
        const {pack, files, problems} = openPackage(strToU8(blocks.get(name)!));
        expect(problems, name).toEqual([]);
        expect((await checkPieces(pack!, files, {full: true})).problems, name).toEqual([]);
    }
});
test('the drawers in the text fit a chest at every size and number', async () => {
    const number = (id: string, def: number, min: number, max: number) => ({id, name: id, type: 'number', default: def, min, max});
    const chest = {
        id: 'chest', name: 'Chest', category: 'storage', size: {width: 800, depth: 450, height: 900}, min: {width: 350, depth: 300, height: 500}, parameters: [number('drawers', 4, 2, 8), number('open', 0, 0, 100)],
        surfaces: ['body', 'fronts', 'inside', 'handles'].map(id => ({id, name: id, material: 'lacquer'})),
        shapes: [
            {shape: 'mirror', across: 'x', shapes: [{shape: 'box', surface: 'body', at: ['width / 2 - 9', 0, -22], size: [18, 'height - 18', 'depth - 44']}]}, {shape: 'box', surface: 'body', at: [0, 'height - 18', -12.5], size: ['width', 18, 'depth - 25']},
            ...JSON.parse(blocks.get('drawers')!) as object[], {shape: 'box', surface: 'body', at: [0, 0, 'depth / 2 - 5'], size: [100, 5, 10], note: 'a foot out to the front, for the depth'},
        ],
    };
    const {pack, files, problems} = openPackage(strToU8(JSON.stringify({format: 'sourhouse-models/1', id: 'chest', author: 'a', license: 'CC0-1.0', models: [chest]})));
    expect(problems).toEqual([]);
    expect((await checkPieces(pack!, files, {full: true})).problems).toEqual([]);
});
test('the example with a GLB fits a GLB as it is described', async () => {
    const {pack, problems} = openPackage(strToU8(blocks.get('glb')!));
    expect(problems).toEqual([]);
    const glb = testGlb([{name: 'Seat', at: [0, 0.41, 0], size: [0.38, 0.04, 0.38]}, {name: 'Legs', at: [0, 0, 0], size: [0.2, 0.41, 0.2]}]);
    expect((await checkPieces(pack!, new Map([['stool.glb', glb]]), {full: true})).problems).toEqual([]);
});
test('the short example lines in the text are right too', () => {
    // JSON in the running text: each has to be readable at least
    for (const m of page.replace(/^```[\s\S]*?^```/gm, '').matchAll(/`(\{"[^`]*\}|\[\{"[^`]*\])`/g)) if (!m[1]!.includes('…') && !/\[x, 0, z\]|: r\}|\[w, h\]/.test(m[1]!)) expect(() => JSON.parse(m[1]!), m[1]).not.toThrow();
});
test('the schema in the page is the file, and has the fields the program knows', () => {
    const file = read('sourhouse-models.schema.json');
    expect(blocks.get('schema'), 'copy docs/models/sourhouse-models.schema.json into the page').toBe(file);
    interface Part { properties?: Record<string, Part>; const?: string; oneOf?: Part[]; enum?: string[]; items?: Part; $ref?: string }
    const s = JSON.parse(file) as Part & {$defs: Record<string, Part>}, keys = (p: Part) => Object.keys(p.properties!).sort(), want = (k: keyof typeof FIELDS) => [...FIELDS[k]].sort();
    expect(keys(s)).toEqual(want('package'));
    expect(keys(s.$defs['model']!)).toEqual(want('model'));
    expect(keys(s.$defs['surface']!)).toEqual(want('surface'));
    expect(keys(s.$defs['model']!.properties!['lights']!.items!)).toEqual(want('light'));
    expect(keys(s.$defs['model']!.properties!['sizes']!.items!)).toEqual(want('preset'));
    const shapes = s.$defs['shape']!.oneOf!;
    expect(shapes.map(x => x.properties!['shape']!.const)).toEqual([...SHAPES]);
    for (const x of shapes) expect(keys(x)).toEqual(want(x.properties!['shape']!.const as 'box'));
    for (const x of s.$defs['plan']!.oneOf!) expect(keys(x)).toEqual(want(x.properties!['draw']!.const as 'line'));
    for (const x of s.$defs['parameter']!.oneOf!) expect(keys(x)).toEqual(want(x.properties!['type']!.const as 'number'));
    expect([...new Set(s.$defs['opens']!.oneOf!.flatMap(keys))].sort()).toEqual(want('opens'));
    expect(s.$defs['model']!.properties!['category']!.enum).toEqual(CATEGORIES);
    expect(s.$defs['surface']!.properties!['material']!.enum).toEqual(Object.keys(MATERIALS));
});
test('the page names every category, material, setting, shape, field and function', () => {
    const text = page.slice(0, page.indexOf('## Schema'));
    const all = [...CATEGORIES, ...SHAPES, ...Object.keys(MATERIALS), ...FIELDS.model, ...FIELDS.package, ...FIELDS.surface, ...FIELDS.opens];
    for (const w of all) expect(text, w).toMatch(new RegExp(`[\`"]${w}[\`"]`));
    for (const w of [...Object.values(MATERIALS).flatMap(m => Object.values(m.settings ?? {}).flat()), ...FUNCTION_NAMES]) expect(text, w).toContain(w);
    expect(text).toContain(`${LIMITS.triangles.recipe / 1000} 000`);
    expect(text).toContain(`${LIMITS.triangles.glb / 1000} 000`);
});
test('the Blender script in the page is the file', () => {
    expect(/^```python\n([\s\S]*?)^```/m.exec(page)![1], 'copy docs/models/blender-export.py into the page').toBe(read('blender-export.py'));
});
test('what is said about a material is what the library has', () => {
    for (const [id, m] of Object.entries(MATERIALS)) {
        const def = materialDef(id);
        expect(allMaterials().some(x => x.id === id), id).toBe(true);
        if (m.color) expect(def.color.toLowerCase(), id).toBe(m.color);
        for (const [k, values] of Object.entries(m.settings ?? {})) {
            const p = def.params?.find(q => q.id === k);
            expect(p?.type, `${id}.${k}`).toBe('select');
            if (p?.type !== 'select') continue;
            expect(p.default).toBe(values[0]);
            for (const v of values) expect(p.options.map(o => o.value), `${id}.${k}`).toContain(v);
        }
        expect(finishLook({material: id}).color).toMatch(/^#/);
    }
});
