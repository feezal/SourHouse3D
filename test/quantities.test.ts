// The list of quantities against a garden that was worked out on paper.
import {describe, expect, it} from 'vitest';
import {quantities, sumsOf, type Quantity} from '../src/geom/quantities.ts';
import {earthwork} from '../src/geom/earthwork.ts';
import {addRectangle, addSpot, gardenSteps, recordAsIs, slopedPlot} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import {groundAt} from '../src/geom/terrain.ts';
import {tx} from '../src/i18n/index.ts';
import {quantitiesPage} from '../src/io/print.ts';
import {fmtQuantity, quantitiesCsv} from '../src/io/quantities.ts';
import {esc} from '../src/plan2d/svg.ts';
import {readHome} from '../src/io/validate.ts';
import type {Barrier, HomeDoc, Pt, Zone} from '../src/model/types.ts';

const rect = (x: number, y: number, w: number, h: number): Pt[] => [{x, y}, {x: x + w, y}, {x: x + w, y: y + h}, {x, y: y + h}];
const home = (): HomeDoc => { const d = structuredClone(emptyHome()); addRectangle(d, d.levels[0]!.id, {x: 0, y: 0, w: 8, h: 8}); return d; };
const zone = (d: HomeDoc, id: string, kind: Zone['kind'], polygon: Pt[], o: Partial<Zone> = {}): Zone =>
    (d.zones[id] = {id, levelId: d.levels[0]!.id, kind, polygon, height: 0.02, finish: {material: kind === 'paving' ? 'paving-slabs' : kind === 'gravel' ? 'gravel' : 'soil'}, ...o});
const wall = (d: HomeDoc, id: string, points: Pt[], o: Partial<Barrier> = {}): Barrier =>
    (d.barriers[id] = {id, levelId: d.levels[0]!.id, kind: 'wall', points, height: 1, elevation: 0, ...o});
const of = (d: HomeDoc, group: string, what: string): Quantity => {
    const rows = quantities(d).rows.filter(r => r.group === group && r.what.de.includes(what));
    expect(rows.map(r => r.what.de), `${group}: ${what}`).toHaveLength(1);
    return rows[0]!;
};
const KERB = {edging: 'kerb', border: {width: 0.06, height: 0.02, finish: {material: 'concrete'}}} as const;

describe('quantities', () => {
    it('measure a terrace, what lies under it, and what is cut out of it', () => {
        const d = home();
        zone(d, 't', 'paving', rect(0, 12, 4, 5));
        expect(of(d, 'paving', 'platten')).toMatchObject({unit: 'm²', ids: ['t'], what: {de: 'Betonplatten 60 × 40'}});
        expect(of(d, 'paving', 'platten').amount).toBeCloseTo(20, 6);
        expect(of(d, 'paving', 'platten').order).toBeCloseTo(21, 6);
        expect(of(d, 'base', 'Splittbett').amount).toBeCloseTo(0.8, 6);
        expect(of(d, 'base', 'Schotter').amount).toBeCloseTo(4, 6);
        expect(of(d, 'base', 'Schotter').also).toEqual({amount: expect.closeTo(8, 6), unit: 't'});
        expect(of(d, 'base', 'Schotter').note!.de).toMatch(/verdichtet/);
        // a bed in it takes its own size and that of its kerb away
        zone(d, 'b', 'soil', rect(1, 13, 1, 1), KERB);
        expect(of(d, 'paving', 'platten').amount).toBeCloseTo(20 - 1.06 ** 2, 6);
        expect(of(d, 'plants', 'Beetfläche').amount).toBeCloseTo(0.94 ** 2, 6);
        expect(of(d, 'edging', 'Kantensteine').amount).toBeCloseTo(4, 6);
        expect(of(d, 'base', 'Beton für Einfassungen').amount).toBeCloseTo(4 * 0.04, 6);
        // where cars drive there is more under it
        d.zones['t']!.use = 'drive';
        expect(of(d, 'base', 'Schotter').amount).toBeCloseTo((20 - 1.06 ** 2) * 0.3, 6);
        d.zones['t']!.layers = [{what: 'grit', thickness: 0.05}];
        expect(quantities(d).rows.some(r => r.what.de === 'Schotter')).toBe(false);
        expect(of(d, 'base', 'Splittbett').amount).toBeCloseTo((20 - 1.06 ** 2) * 0.05, 6);
    });
    it('measure along a slope', () => {
        const d = home();
        // it rises 1.5 m on 5 m
        zone(d, 't', 'paving', rect(10, 0, 4, 5), {height: 0, slope: {rotation: 0, high: 1.5}});
        const k = Math.hypot(1, 0.3);
        expect(of(d, 'paving', 'platten').amount).toBeCloseTo(20 * k, 4);
        expect(of(d, 'base', 'Schotter').amount).toBeCloseTo(4 * k, 4);
        // and one that follows a falling ground, whose fall is 1 : 5
        const g = home();
        for (const s of slopedPlot(g, {x: 4, y: 10}, {x: 4, y: 30}, 4)) addSpot(g, s.at, s.z);
        zone(g, 'l', 'lawn', rect(2, 15, 4, 5), {height: 0});
        const p = groundAt(g)!.normal({x: 4, y: 17.5});
        expect(of(g, 'plants', 'Rasen').amount).toBeCloseTo(20 / p.z, 3);
        expect(1 / p.z).toBeCloseTo(Math.hypot(1, 0.2), 2);
    });
    it('count an edging once where two areas touch, and not along the house', () => {
        const d = home();
        zone(d, 'a', 'gravel', rect(10, 0, 3, 2), KERB);
        zone(d, 'b', 'gravel', rect(13, 0, 3, 2), KERB);
        // 10 m each, 2 m of it together; the lower one also ends at the outside of the upper one's kerb
        expect(of(d, 'edging', 'Kantensteine').amount).toBeCloseTo(18 - 2 * 0.02, 2);
        const outer = Math.max(...Object.values(d.walls).flatMap(w => [w.a.y, w.b.y]));
        zone(d, 'c', 'gravel', rect(2, outer, 3, 2), KERB);
        delete d.zones['a']; delete d.zones['b'];
        const free = of(d, 'edging', 'Kantensteine').amount;
        expect(free).toBeLessThan(7.001);
        expect(free).toBeGreaterThan(6.2);
    });
    it('measure a bent wall on its middle line, thinner upwards, with its cap and what it stands on', () => {
        const d = home();
        wall(d, 'w', [{x: 12, y: 0}, {x: 15, y: 0}, {x: 15, y: 4}], {style: 'dry'});
        const w = of(d, 'walls', 'Trockenmauer');
        // 7 m long, 1 m high, 40 cm at its foot and 30 at its top
        expect(w.amount).toBeCloseTo(7, 4);
        expect(w.also!.amount).toBeCloseTo(7 * 0.35 * 2.2, 3);
        expect(of(d, 'walls', 'Decksteine').amount).toBeCloseTo(7, 4);
        expect(of(d, 'base', 'Schotter unter Mauern').amount).toBeCloseTo(7 * 0.6 * 0.3, 4);
        wall(d, 'p', [{x: 12, y: 10}, {x: 16, y: 10}], {style: 'clinker', height: 0.5});
        expect(of(d, 'walls', 'Klinker').also!.amount).toBeCloseTo(4 * 0.5 * 0.24, 4);
        expect(of(d, 'base', 'Mauerfundamente').amount).toBeCloseTo(4 * 0.34 * 0.8, 4);
    });
    it('count steps, hedges, stepping stones and plants', () => {
        const d = home(), levelId = d.levels[0]!.id;
        addSpot(d, {x: 20, y: 0}, 0); addSpot(d, {x: 30, y: 0}, 0);
        d.stairs['s'] = gardenSteps(d, levelId, 's', {x: 24, y: 10}, {x: 24, y: 8}, {garden: 'block', width: 1.2, treads: {material: 'granite'}});
        expect(of(d, 'walls', 'Blockstufen').unit).toBe('pcs');
        expect(of(d, 'base', 'unter Gartenstufen').amount).toBeCloseTo(1.2 * 2 * 0.2, 3);
        d.barriers['h'] = {id: 'h', levelId, kind: 'hedge', points: [{x: 10, y: 0}, {x: 20, y: 0}], height: 1.5, elevation: 0, species: 'hornbeam', perMetre: 3};
        expect(of(d, 'plants', 'Hecke')).toMatchObject({amount: 30, unit: 'pcs'});
        for (const [i, h] of [1.5, 1.5, 2].entries()) d.items[`i${i}`] = {id: `i${i}`, levelId, type: 'garden-shrub', x: 12 + i, y: 5, elevation: 0, rotation: 0, w: 1, d: 1, h, params: {species: 'lilac'}};
        // inside it is a pot plant, not one for the garden
        d.items['in'] = {...d.items['i0']!, id: 'in', x: 4, y: 4};
        const lilac = quantities(d).rows.filter(r => r.what.en === 'Lilac');
        expect(lilac.map(r => r.amount)).toEqual([2, 1]);
        expect(lilac[0]!.note!.de).toBe('Syringa vulgaris');
    });
    it('reckon water with a depth that is called assumed', () => {
        const d = home();
        zone(d, 'p', 'water', rect(10, 10, 3, 2), {height: -0.06, name: 'Seerosenteich'});
        const inner = (3 - 0.14) * (2 - 0.14);
        expect(of(d, 'water', 'Wasserfläche').amount).toBeCloseTo(inner, 4);
        const volume = quantities(d).rows.find(r => r.group === 'water' && r.unit === 'm³')!;
        expect(volume.amount).toBeCloseTo(inner * 0.6, 4);
        expect(volume.note!.de).toMatch(/angenommen/);
        expect(of(d, 'water', 'Folie').amount).toBeCloseTo((2.86 + 1.2 + 1) * (1.86 + 1.2 + 1), 3);
        d.site.assume = {pondDepth: 1};
        const {rows, assumed} = quantities(d);
        expect(rows.find(r => r.unit === 'm³')!.amount).toBeCloseTo(inner, 4);
        expect(assumed.find(a => a.key === 'pondDepth')).toMatchObject({value: 1, own: true});
    });
    it('leave out what was deactivated, and take only what was asked for', () => {
        const d = home();
        zone(d, 'a', 'paving', rect(10, 0, 2, 2)); zone(d, 'b', 'paving', rect(20, 0, 3, 3));
        expect(of(d, 'paving', 'platten').amount).toBeCloseTo(13, 6);
        expect(quantities(d, {only: new Set(['b'])}).rows.find(r => r.group === 'paving')!.amount).toBeCloseTo(9, 6);
        d.zones['a']!.hidden = true;
        expect(of(d, 'paving', 'platten').amount).toBeCloseTo(9, 6);
        zone(d, 'c', 'paving', rect(30, 0, 1, 1), {finish: {material: 'clinker'}});
        const paving = quantities(d).rows.filter(r => r.group === 'paving');
        expect(sumsOf(paving)).toEqual([{unit: 'm²', amount: expect.closeTo(10, 6), order: expect.closeTo(10.5, 6)}]);
        expect(quantities(home()).rows).toEqual([]);
    });
    it('keep layers and assumptions in the file, and drop broken ones', () => {
        const d = home();
        zone(d, 'a', 'paving', rect(10, 0, 2, 2), {use: 'drive', layers: [{what: 'ballast', thickness: 0.4}]});
        d.site.assume = {waste: 8};
        const back = readHome(structuredClone(d)).doc;
        expect(back.zones['a']).toMatchObject({use: 'drive', layers: [{what: 'ballast', thickness: 0.4}]});
        expect(back.site.assume).toEqual({waste: 8});
        expect(readHome({...structuredClone(d), site: {...d.site, assume: {waste: 'much'}}}).doc.site.assume).toBeUndefined();
    });
});

describe('the list on its way out', () => {
    it('is the same in the table, on paper and for the assistant', () => {
        const d = home();
        zone(d, 't', 'paving', rect(0, 12, 4, 5), KERB);
        zone(d, 'b', 'flowerbed', rect(10, 12, 2, 2), {finish: {material: 'flower-bed'}, planting: [{species: 'lavender', share: 1}]});
        const {rows} = quantities(d), csv = quantitiesCsv(d).split('\r\n'), page = quantitiesPage(d, '', new Date(2027, 0, 2));
        expect(rows.length).toBeGreaterThan(6);
        for (const [i, r] of rows.entries()) {
            expect(csv[i + 1]).toContain(tx(r.what));
            expect(page).toContain(esc(tx(r.what)));
            expect(page).toContain(`<td class="n">${fmtQuantity(r.amount, r.unit)}</td>`);
        }
        d.name = '<b>&';
        expect(quantitiesPage(d, '')).toContain('<h1>&lt;b&gt;&amp;');
    });
});

describe('quantities with a recorded garden', () => {
    const both = (): HomeDoc => {
        const d = home();
        zone(d, 'old', 'paving', rect(0, 12, 4, 5));
        zone(d, 'gone', 'gravel', rect(20, 12, 2, 2));
        zone(d, 'stay', 'flowerbed', rect(30, 12, 2, 2), {planting: [{species: 'lavender', share: 1}]});
        recordAsIs(d, structuredClone(d), 1000);
        delete d.zones['gone'];
        d.zones['old']!.polygon = rect(0, 12, 5, 5);
        zone(d, 'new', 'paving', rect(10, 12, 3, 3));
        return d;
    };
    it('order what is new or changed, name what goes, and leave out what stays', () => {
        const d = both(), {rows} = quantities(d, {earth: earthwork(d)});
        const slabs = rows.filter(r => r.group === 'paving');
        expect(slabs.map(r => [r.state, Math.round(r.amount * 100) / 100]).toSorted()).toEqual([['changed', 25], ['new', 9]]);
        expect(slabs.find(r => r.state === 'changed')!.was).toBeCloseTo(20, 6);
        expect(rows.filter(r => r.group === 'demolition').some(r => r.ids.includes('gone'))).toBe(true);
        for (const r of rows.filter(x => x.state === 'stays')) expect(r.order).toBeUndefined();
        expect(rows.filter(r => r.group === 'earth').length).toBeGreaterThan(2);
        for (const r of rows.filter(x => x.group === 'earth' && x.also)) { expect(r.also!.unit).toBe('m³ loose'); expect(r.also!.amount).toBeGreaterThan(r.amount); }
    });
    it('say the same in the table and on the page, firm and loose and how sure', () => {
        const d = both(), earth = earthwork(d), csv = quantitiesCsv(d, earth).split('\r\n'), head = csv[0]!.replace('\uFEFF', '').split(','), page = quantitiesPage(d, '<svg></svg>', new Date(0), earth);
        expect(head.slice(-2)).toEqual(['State', 'uncertain ± m³']);
        for (const l of csv.filter(Boolean)) expect(l.replaceAll(/"(?:[^"]|"")*"/g, 'x').split(','), l).toHaveLength(head.length);
        expect(csv.some(l => l.startsWith('Earthworks,') && l.includes('m³ loose'))).toBe(true);
        expect(csv.some(l => l.includes('Bulking factor'))).toBe(true);
        for (const r of quantities(d, {earth}).rows) expect(page).toContain(esc(fmtQuantity(r.amount, r.unit)));
        expect(page).toContain('m³ loose');
        expect(page).toContain('Bulking factor');
        // without a recorded garden nothing of it
        expect(quantitiesCsv(home())).not.toContain('State');
    });
    it('keep the soil somebody set, and drop one that makes no sense', () => {
        const d = both();
        d.site.soil = {kind: 'sand', topsoil: 0.3};
        expect(readHome(JSON.parse(JSON.stringify(d))).doc.site.soil).toEqual({kind: 'sand', topsoil: 0.3});
        d.site.soil = {kind: 'cheese' as 'sand', topsoil: 0.3};
        expect(readHome(JSON.parse(JSON.stringify(d))).doc.site.soil).toBeUndefined();
    });
});
