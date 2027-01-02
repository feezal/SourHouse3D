import {describe, expect, it} from 'vitest';
import {allItemTypes, itemType, reshaped, resolveParams, slotsOf} from '../src/catalog/index.ts';
import {offeredTypes} from '../src/catalog/installed.ts';
import {CELLS, FILL, ROW, paintSheet} from '../src/catalog/plants/atlas.ts';
import {choiceOf, mostOf, plantForm, sized, type Detail} from '../src/catalog/plants/form.ts';
import {SPECIES, speciesById, type Species} from '../src/catalog/plants/species.ts';
import {findItems} from '../src/catalog/search.ts';
import {speciesOf} from '../src/catalog/sets/garden-plants.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {HomeDoc, Item} from '../src/model/types.ts';
import {language} from '../src/i18n/index.ts';
import {planScene} from '../src/plan2d/scene.ts';

const buildHouse = (d: HomeDoc) => new HouseBuilder().build(d);
const DETAILS: Detail[] = ['near', 'middle', 'far', 'file'];
const shapesOf = (s: Species): string[] => { const p = itemType(s.type)!.params!.find(x => x.id === 'shape'); return p?.type === 'select' ? p.options.map(o => o.value) : ['usual']; };
/** what is cut or climbs is grown at its size */
const box = (s: Species) => ({w: Math.min(3, s.grown[1]), d: s.type === 'garden-climber' ? 0.35 : Math.min(3, s.grown[1]), h: Math.min(3, s.grown[0])});
const plant = (id: string, species: string, more: Partial<Item> = {}): Item => { const s = speciesById(species)!, [h, w] = s.grown; return {id, levelId: '', type: s.type, x: 0, y: 0, elevation: 0, rotation: 0, w, d: w, h, params: {species}, ...more}; };
function home(...items: Item[]): HomeDoc {
    const d = structuredClone(emptyHome('Test')) as HomeDoc;
    for (const i of items) d.items[i.id] = {...i, levelId: d.levels[0]!.id};
    return d;
}

describe('plants by species', () => {
    it('grow in every form, in all details, within their box and their number of triangles', () => {
        for (const s of SPECIES) for (const shape of shapesOf(s)) for (const detail of DETAILS) {
            const parts = plantForm(choiceOf(s, s.grown[0], {shape, seed: 2, bloom: true}, box(s)), detail), name = `${s.id} ${shape} ${detail}`;
            expect(parts.some(p => p.slot === 'leaves' || p.slot === 'blossom'), name).toBe(true);
            expect(parts.reduce((n, p) => n + p.mesh.indices.length / 3, 0), name).toBeLessThanOrEqual(mostOf(s, detail));
            let top = 0;
            for (const {mesh: m} of parts) {
                let worst = 0, odd = 0;
                for (let i = 0; i < m.positions.length; i += 3) { worst = Math.max(worst, Math.abs(m.positions[i]!), Math.abs(m.positions[i + 2]!)); top = Math.max(top, m.positions[i + 1]!); if (!Number.isFinite(m.normals[i]! + m.positions[i]! + m.positions[i + 1]!)) odd++; }
                expect(worst, name).toBeLessThan(0.5001);
                expect(odd, name).toBe(0);
                expect(m.uvs.length * 3, name).toBe(m.positions.length * 2);
            }
            expect(top, name).toBeCloseTo(1, 4);
        }
    }, 60_000);
    it('have trunks with their faces outside', () => {
        for (const s of SPECIES) for (const shape of shapesOf(s)) for (const p of plantForm(choiceOf(s, s.grown[0], {shape, seed: 1}, box(s)), 'near')) {
            if (p.slot !== 'trunk') continue;
            const [h, w] = s.grown, {positions: q, normals: n, indices: x} = sized(p.mesh, {w, d: w, h});
            let inside = 0;
            for (let i = 0; i < x.length; i += 3) {
                const at = (k: number, v: Float32Array) => [v[x[i + k]! * 3]!, v[x[i + k]! * 3 + 1]!, v[x[i + k]! * 3 + 2]!], a = at(0, q), b = at(1, q), c = at(2, q), u = b.map((v, k) => v - a[k]!), t = c.map((v, k) => v - a[k]!);
                const f = [u[1]! * t[2]! - u[2]! * t[1]!, u[2]! * t[0]! - u[0]! * t[2]!, u[0]! * t[1]! - u[1]! * t[0]!], l = Math.hypot(...f), m = at(0, n).map((v, k) => v + at(1, n)[k]! + at(2, n)[k]!);
                if (l > 1e-9 && f.reduce((z, v, k) => z + v * m[k]!, 0) / l < -0.2) inside++;
            }
            expect(inside / (x.length / 3), `${s.id} ${shape}`).toBeLessThan(0.02);
        }
    }, 60_000);
    it('are sized within reason: planted smaller than grown', () => {
        expect(new Set(SPECIES.map(s => s.id)).size).toBe(SPECIES.length);
        for (const s of SPECIES) expect(s.planted[0] < s.grown[0] && s.planted[1] < s.grown[1], s.id).toBe(true);
    });
    it('stand in the house at their size, each in a way of its own, and always in the same', () => {
        const d = home(...Array.from({length: 12}, (_, i) => plant(`t${i}`, 'birch', {x: i * 9}))), parts = buildHouse(d).parts.filter(p => p.plant);
        expect(new Set(parts.map(p => p.plant!.choice.variant)).size).toBeGreaterThan(2);
        expect(new Set(parts.filter(p => p.ref.part === 'leaves').map(p => p.node!.rotationY)).size).toBeGreaterThan(8);
        const again = buildHouse(structuredClone(d)).parts.filter(p => p.plant);
        expect(again.map(p => [p.plant!.choice.variant, p.node])).toEqual(parts.map(p => [p.plant!.choice.variant, p.node]));
        // same size, same way: one mesh for all
        expect(new Set(parts.map(p => p.mesh)).size).toBeLessThanOrEqual(8);
    });
    it('take the size of another species only when theirs was never typed', () => {
        const type = itemType('garden-tree')!, from = resolveParams(type, {species: 'birch'}), to = {...from, species: 'apple'};
        expect(reshaped(type, {w: 1.2, d: 1.2, h: 3}, from, to).size).toEqual({w: 1, d: 1, h: 2});
        expect(reshaped(type, {w: 8, d: 8, h: 18}, from, to).size).toEqual({w: 5, d: 5, h: 5});
        expect(reshaped(type, {w: 3, d: 3, h: 7}, from, to).size).toEqual({w: 3, d: 3, h: 7});
        expect(reshaped(type, {w: 3, d: 3, h: 3}, to, {...to, shape: 'espalier'}).size.d).toBeLessThan(0.5);
    });
    it('wear the colours of their species', () => {
        const type = itemType('garden-tree')!, leaves = (species: string) => slotsOf(type, {species}).find(s => s.id === 'leaves')!.finish.color;
        expect(leaves('birch')).not.toBe(leaves('maple-japanese'));
    });
    it('are found by German, English and botanical names, each by itself', () => {
        const first = (text: string) => { const h = findItems(offeredTypes(emptyHome('x')), {text})[0]; return h?.type.kind; };
        expect(first('felsenb')).toBe('amelanchier');
        expect(first('juneberry')).toBe('amelanchier');
        expect(first('amelanchier lam')).toBe('amelanchier');
        expect(first('Taxus baccata')).toMatch(/^yew/);
        const trees = findItems(offeredTypes(emptyHome('x')), {text: 'baum'}).filter(h => h.type.id === 'garden-tree');
        expect(trees.length).toBeGreaterThan(15);
    });
    it('took the place of the older trees, which houses keep', () => {
        const offered = new Set(offeredTypes(emptyHome('x')).map(t => t.id));
        for (const id of ['tree-birch', 'tree-spruce', 'shrub', 'shrub-hydrangea']) {
            expect(offered.has(id), id).toBe(false);
            expect(itemType(id)!.build(itemType(id)!.size, resolveParams(itemType(id)!)).length, id).toBeGreaterThan(0);
        }
        expect(allItemTypes().filter(t => t.spread).every(t => offered.has(t.id))).toBe(true);
    });
    it('have their names on the plan when one asks for them', () => {
        const d = home(plant('t', 'birch')), o = {furniture: true, roof: false, below: false, floors: false, dimensions: false, wash: (c: string) => c};
        expect(planScene(d, d.levels[0]!.id, o).texts).toEqual([]);
        expect(planScene(d, d.levels[0]!.id, {...o, plantNames: true}).texts.map(t => t.lines[0]!.text)).toEqual([language() === 'de' ? 'Hänge-Birke' : 'Silver birch']);
        expect(speciesOf(d.items.t!)!.id).toBe('birch');
    });
});
describe('the sheet of leaves', () => {
    it('covers as much of each square as its table says, also in its smaller copies', () => {
        const {levels} = paintSheet(512), share = (level: number, k: number): number => {
            const side = 512 >> level, n = side / ROW, d = levels[level]!;
            let on = 0;
            for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (d[((Math.floor(k / ROW) * n + y) * side + (k % ROW) * n + x) * 4 + 3]! > 127) on++;
            return on / n / n;
        };
        for (const [cell, fill] of Object.entries(FILL)) {
            const k = CELLS.indexOf(cell as (typeof CELLS)[number]);
            expect(Math.abs(share(0, k) - fill), cell).toBeLessThan(0.04);
            expect(Math.abs(share(3, k) - share(0, k)), `${cell} from afar`).toBeLessThan(0.14);
        }
    });
});
