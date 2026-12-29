import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {afterEach, describe, expect, it} from 'vitest';
import {adoptLooks, allItemTypes, builtInTypes, freshOf, itemType, lacksLook, reshaped, resolveParams, sizesFor} from '../src/catalog/index.ts';
import {addLine, dropLines, gridOf, gridSteps, readGrid, setCells, trimmed, withSize, writeGrid, type Shaped} from '../src/catalog/grid.ts';
import {BadSet, readSet, type Look} from '../src/catalog/looks.ts';
import {metalTypes, OWN} from '../src/catalog/sets/metal.ts';
import {catalogueText} from '../src/assistant/knowledge.ts';
import {describe as described} from '../src/assistant/describe.ts';
import {Refs} from '../src/assistant/refs.ts';
import {emptyHome} from '../src/model/doc.ts';
import {measuresOf, regridItem, sizeItemTo} from '../src/model/commands/index.ts';
import type {Item} from '../src/model/types.ts';
import {bounds, checkSet} from './catalog-kit.ts';

/** the example of docs/addon-sets.md is a set that works */
const EXAMPLE = JSON.parse(/```json\n([\s\S]*?)```/.exec(readFileSync(join(import.meta.dirname, '../docs/addon-sets.md'), 'utf8'))![1]!) as Record<string, unknown>;
const change = (f: (x: any) => void): unknown => { // eslint-disable-line
    const x = structuredClone(EXAMPLE);
    f(x);
    return x;
};
const looks = (): Look[] => readSet(EXAMPLE, OWN).looks;
const metal = () => itemType('metal-modular')!;
const piece = (params: Record<string, string> = {}): Shaped & {type: ReturnType<typeof metal>} => ({type: metal(), ...reshaped(metal(), metal().size, resolveParams(metal()), {...resolveParams(metal()), ...params})});
afterEach(() => adoptLooks([]));

checkSet('metal', metalTypes(), {maxTriangles: 12_000});
checkSet('metal with a set', metalTypes(looks()), {maxTriangles: 12_000});

describe('the structure as a text', () => {
    it('is read and written the same', () => {
        const text = '400 800 / 200 drawer#93a08c - / 402.5 back flap', g = readGrid(text)!;
        expect(writeGrid(g)).toBe(text);
        expect(g.cells[0]).toEqual([{is: 'drawer', color: '#93a08c'}, {is: '-'}]);
    });
    it.each(['', '400', '400 / 200', '400 / 200 back back', '400 / x back', '20 / 200 back', '400 / 200 -', '400 / 200 back#12', '400 400 / 200 back', '400 / 200 constructor', 7])('refuses %j', text => {
        expect(readGrid(text, metal().grid!.contents)).toBeNull();
    });
    it('a damaged one is shown as the usual piece', () => {
        expect(metal().build(metal().size, {...resolveParams(metal()), grid: 'broken'}).length).toBeGreaterThan(0);
    });
    it('lines come and go, and empty ones at the rim are not there', () => {
        const g = readGrid('400 600 / 200 back flap / 300 back drawer')!;
        expect(writeGrid(addLine(g, 'cols', 1, true))).toBe('400 600 600 / 200 back flap flap / 300 back drawer drawer');
        expect(writeGrid(addLine(g, 'rows', 0, false))).toBe('400 600 / 200 back flap / 200 back flap / 300 back drawer');
        expect(dropLines(g, 'cols', [0, 1])).toBe(g);
        expect(writeGrid(trimmed(readGrid('400 600 / 200 - - / 300 back -')!))).toBe('400 / 300 back');
        const steps = setCells(g, [[0, 1]], () => ({is: '-'}))!;
        expect(writeGrid(steps)).toBe('400 600 / 200 back - / 300 back drawer');
        expect(setCells(g, [[0, 0], [0, 1], [1, 0], [1, 1]], () => ({is: '-'}))).toBeNull();
    });
});

describe('measures', () => {
    it('follow from the columns and rows, to the tenth of a millimetre', () => {
        const x = piece({grid: '402.5 800 / 300 back back / 200 back back', base: 'feet'});
        expect(x.size).toEqual({w: 1.2025, d: 0.4, h: 0.52});
        const b = bounds(x.type.build(x.size, x.params).map(p => p.mesh));
        expect(b.max[0]! - b.min[0]!).toBeCloseTo(1.2025, 5);
        expect(b.max[1]!).toBeCloseTo(0.52, 5);
    });
    it('typed ones are exactly what was typed where any size can be had', () => {
        for (const [axis, v] of [['w', 1.777], ['h', 0.9001], ['d', 0.433]] as const) {
            const x = piece(), now = withSize(x.type, x.size, x.params, axis, v) as Shaped;
            expect(now.size[axis]).toBe(v);
            if (axis === 'w') expect(gridOf(x.type, now.params).cols.reduce((a, b) => a + b, 0)).toBeCloseTo(1777, 5);
        }
    });
    it('a system with fixed sizes changes nothing and names its neighbours', () => {
        adoptLooks(looks());
        const x = {type: metal(), ...freshOf(metal())} as Shaped & {type: ReturnType<typeof metal>};
        // 900 + 450 + 40; 450 + 40 + 30
        expect(x.size).toEqual({w: 1.39, d: 0.64, h: 0.52});
        expect(withSize(x.type, x.size, x.params, 'w', 1.5)).toEqual({near: [1.39, 1.84]});
        expect(withSize(x.type, x.size, x.params, 'd', 0.5)).toEqual({near: [0.49, 0.64]});
        const wide = withSize(x.type, x.size, x.params, 'w', 1.84) as Shaped;
        expect(gridOf(x.type, wide.params).cols.every(v => [450, 900].includes(v))).toBe(true);
        expect(wide.size.w).toBe(1.84);
    });
    it('are offered at the piece, and typed there', () => {
        adoptLooks(looks());
        const doc = emptyHome('x'), f = freshOf(metal()), it: Item = {id: 'a', levelId: doc.levels[0]!.id, type: 'metal-modular', x: 0, y: 0, elevation: 0, rotation: 90, ...f.size, params: f.params!};
        doc.items['a'] = it;
        const w = measuresOf(doc, {kind: 'item', id: 'a'}).find(m => m.id === 'width')!;
        expect(w.near!(1.5)).toEqual([1.39, 1.84]);
        expect(w.near!(1.84)).toBeNull();
        expect(it.w).toBe(1.39);
        w.set(doc, 1.5);
        expect(it.w).toBe(1.39);
        w.set(doc, 1.84);
        expect(it.w).toBe(1.84);
        expect(sizeItemTo({...it, type: 'sofa'}, 'w', 1.234)).toBeNull();
    });
    it('a column more grows to the right, the left end and the back stay', () => {
        const x = piece(), it: Item = {id: 'a', levelId: 'l', type: 'metal-modular', x: 2, y: 1, elevation: 0, rotation: 90, ...x.size, params: x.params};
        regridItem(it, addLine(gridOf(x.type, x.params), 'cols', 2, true));
        expect(it.w).toBeCloseTo(x.size.w + 0.4, 6);
        // turned by 90° its width runs down the plan
        expect([it.x, it.y]).toEqual([2, 1.2]);
    });
    it('pulling at a side offers whole columns', () => {
        const x = piece(), wide = gridSteps(x.type, x.size, x.params, 'w', true).map(s => s.size.w).sort((a, b) => a - b);
        expect(wide.slice(0, 5)).toEqual([0.4, 1.2, 1.6, 2, 2.4]);
        expect(gridSteps(x.type, x.size, x.params, 'w', false)[1]!.params['grid']).toMatch(/^800 400 \//);
    });
});

describe('add-on sets', () => {
    it('refuse what does not fit, with its place', () => {
        const bad: [(x: any) => void, RegExp][] = [ // eslint-disable-line
            [x => { x.version = 2; }, /version/], [x => { x.script = 'x'; }, /"script" is unknown/], [x => { x.looks[0].frame.outline[2] = [1, 'a']; }, /frame\.outline\[2\]/],
            [x => { x.looks[0].colors[0].color = 'url(x)'; }, /colors\[0\]\.color/], [x => { x.looks[0].panel.finish.material = 'gold'; }, /no material/], [x => { x.looks[0].pieces[0].grid = '900 / 450 bed'; }, /pieces\[0\]\.grid/],
            [x => { x.looks[0].sizes.w = [Infinity]; }, /sizes\.w/], [x => { x.looks[0].id = ''; }, /looks\[0\]\.id/], [x => { x.looks.push(x.looks[0]); }, /twice/], [x => { x.looks[0].name.de = 'x'.repeat(81); }, /name/],
        ];
        for (const [f, says] of bad) expect(() => readSet(change(f), OWN)).toThrow(says);
        expect(() => readSet(null, OWN)).toThrow(BadSet);
    });
    it('add a look, their pieces come first, and everything is ours again without them', () => {
        const before = metal(), n = allItemTypes().length;
        adoptLooks(looks());
        expect(allItemTypes()).toHaveLength(n);
        expect(metal()).not.toBe(before);
        expect(sizesFor(metal()).map(s => s.params!['look'])).toEqual(['workshop-angle']);
        expect(sizesFor(metal(), resolveParams(metal()))).toHaveLength(OWN.pieces.length);
        adoptLooks([]);
        expect(freshOf(metal()).size).toEqual(before.size);
    });
    it('a house keeps the look it names and its size without the set', () => {
        adoptLooks(looks());
        const f = freshOf(metal()), stored = structuredClone(f);
        const withIt = metal().build(f.size, resolveParams(metal(), f.params)).length;
        adoptLooks([]);
        const type = metal(), p = resolveParams(type, stored.params);
        expect(withIt).toBeGreaterThan(0);
        expect(p['look']).toBe('workshop-angle');
        expect(lacksLook(type, p)).toBe(true);
        const b = bounds(type.build(stored.size, p).map(q => q.mesh));
        expect(b.max.map((v, i) => Math.round((v - b.min[i]!) * 1e4) / 1e4)).toEqual([stored.size.w, stored.size.h, stored.size.d]);
        // one column more is as much wider as the column, and the look is still named
        const more = reshaped(type, stored.size, p, {...p, grid: writeGrid(addLine(gridOf(type, p), 'cols', 1, true))});
        expect(more.size.w).toBeCloseTo(stored.size.w + 0.45, 6);
        expect(more.params['look']).toBe('workshop-angle');
    });
    it('another look brings its nearest sizes', () => {
        adoptLooks(looks());
        const x = piece(), now = reshaped(x.type, x.size, x.params, {...x.params, look: 'workshop-angle'});
        expect(gridOf(x.type, now.params).cols).toEqual([450, 900, 450]);
        expect(now.size.w).toBe(1.84);
        expect(now.size.d).toBe(0.49);
    });
    it('the assistant hears of them with the house, never in its instructions', () => {
        const text = catalogueText();
        adoptLooks(looks());
        expect(catalogueText()).toBe(text);
        expect(text).toContain('metal-modular');
        const doc = emptyHome('x');
        const f = freshOf(metal());
        doc.items['a'] = {id: 'a', levelId: doc.levels[0]!.id, type: 'metal-modular', x: 0, y: 0, elevation: 0, rotation: 0, ...f.size, params: f.params!};
        expect(described(doc, new Refs(), doc.levels[0]!.id)).toContain('grid="900 450 / 450 shelf drawers-3"');
        expect(described(doc, new Refs(), doc.levels[0]!.id)).toMatch(/workshop-angle[\s\S]*columns only 450, 900/);
        expect(builtInTypes().some(t => t.fresh)).toBe(false);
    });
});

it('a large piece stays small enough', () => {
    const row = 'back door-left drawers-3 shelf glass flap', grid = `${Array(6).fill(400).join(' ')} / ${Array(5).fill(`400 ${row}`).join(' / ')}`;
    const x = piece({grid}), parts = x.type.build(x.size, x.params);
    expect(parts.reduce((n, p) => n + p.mesh.indices.length / 3, 0)).toBeLessThan(25_000);
    expect(parts.length).toBeLessThan(10);
});
