// The material list: metres of every sort of pipe and cable and the number of things, and the table a spreadsheet opens right.
import {afterEach, expect, test} from 'vitest';
import {itemType} from '../src/catalog/index.ts';
import {lineKindName} from '../src/catalog/tech.ts';
import {materialOf} from '../src/geom/material.ts';
import {setLanguage, tx} from '../src/i18n/index.ts';
import {hasMaterial, materialCsv} from '../src/io/material.ts';
import {demoHome} from '../src/model/demo.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {HomeDoc, Item, Line} from '../src/model/types.ts';
import {amounts} from '../src/ui/tech-view.ts';

afterEach(() => setLanguage('de'));
/** the cells of a table without quoted ones in it */
const cells = (csv: string, between: string): string[][] => csv.replace(/^\uFEFF/, '').trimEnd().split('\r\n').map(r => r.split(between));
const line = (id: string, more: Partial<Line>, ...xs: number[]): Line => ({id, levelId: 'l', medium: 'water', kind: 'pipe', diameter: 0.018, points: xs.map(x => ({x, y: 0, z: 0})), ...more});
function house(lines: Line[], things: string[] = []): HomeDoc {
    const doc = emptyHome();
    for (const l of lines) doc.lines[l.id] = {...l, levelId: doc.levels[0]!.id};
    things.forEach((type, i) => { doc.items[`i${i}`] = {id: `i${i}`, levelId: doc.levels[0]!.id, type, x: i, y: 0, rotation: 0, elevation: 0, ...itemType(type)!.size} as Item; });
    return doc;
}

test('lines of one sort are one position, rounded up to 0.1 m once and not piece by piece', () => {
    const {lines} = materialOf(house([line('a', {}, 0, 1.02), line('b', {}, 0, 1.02), line('c', {diameter: 0.022}, 0, 1, 2.3), line('d', {medium: 'heat', role: 'flow'}, 0, 3), line('e', {medium: 'heat', role: 'return'}, 0, 3)]));
    expect(lines.map(l => [l.medium, l.diameter, l.pieces, l.metres])).toEqual([['heat', 0.018, 2, 6], ['water', 0.018, 2, 2.1], ['water', 0.022, 1, 2.3]]);
});

test('what is deactivated and what goes through the air is not bought', () => {
    const doc = house([line('a', {hidden: true}, 0, 1), line('b', {medium: 'data', kind: 'radio', diameter: 0}, 0, 5)], ['valve', 'valve', 'bed-single', 'computer']);
    doc.items['i1']!.hidden = true;
    expect(materialOf(doc)).toEqual({lines: [], things: [{category: 'water', type: 'valve', count: 1}]});
    expect(hasMaterial(doc)).toBe(true);
    expect(hasMaterial(house([], ['bed-single']))).toBe(false);
});

test('a German table has semicolons and commas, an English one commas and points', () => {
    const doc = house([line('a', {}, 0, 12.34), line('b', {medium: 'garden', kind: 'drip', diameter: 0.016, spacing: 0.4}, 0, 2)], ['valve']);
    doc.lines['c'] = line('c', {diameter: 0.0075, medium: 'data', kind: 'cable'}, 0, 1);
    setLanguage('de');
    expect(materialCsv(doc)).toBe('\uFEFFBereich;Bezeichnung;Außendurchmesser (mm);Anzahl;Gesamtlänge (m)\r\nWasser;Wasserrohr;18;1;12,4\r\nWasser;Absperrventil;;1;\r\nNetzwerk;Netzwerkkabel;7,5;1;1,0\r\n'
        + 'Bewässerung & Pool;Tropfschlauch, Tropfer alle 40 cm;16;1;2,0\r\n');
    setLanguage('en');
    expect(materialCsv(doc)).toBe('\uFEFFCategory,Item,Outside diameter (mm),Count,Total length (m)\r\nWater,Water pipe,18,1,12.4\r\nWater,Shut-off valve,,1,\r\nNetwork,Network cable,7.5,1,1.0\r\n'
        + 'Watering & pool,"Drip line, emitters every 40 cm",16,1,2.0\r\n');
});

test('the example house: the metres in the table are those of its lines', () => {
    setLanguage('de');
    const doc = demoHome(), rows = cells(materialCsv(doc), ';').slice(1), measured = new Map<string, number>();
    // measured here anew, point by point
    for (const l of Object.values(doc.lines)) {
        if (l.kind === 'radio') continue;
        const long = l.points.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - l.points[i]!.x, p.y - l.points[i]!.y, p.z - l.points[i]!.z), 0);
        const key = `${tx(lineKindName({medium: l.medium, kind: l.kind}))} ${Math.round(l.diameter * 1e4) / 10}`;
        measured.set(key, (measured.get(key) ?? 0) + long);
    }
    const listed = rows.filter(r => r[4]).map(r => ({key: `${r[1]!.split(',')[0]} ${r[2]!.replace(',', '.')}`, metres: Number(r[4]!.replace(',', '.'))}));
    expect(listed.map(l => l.key).sort()).toEqual([...measured.keys()].sort());
    for (const {key, metres} of listed) {
        expect(metres, key).toBeGreaterThanOrEqual(measured.get(key)! - 1e-6);
        expect(metres, key).toBeLessThan(measured.get(key)! + 0.1);
    }
    // the storey bar counts the same
    const bar = [...amounts(doc).values()].reduce((s, a) => s + a.metres, 0);
    expect(materialOf(doc).lines.reduce((s, l) => s + l.length, 0)).toBeCloseTo(bar, 6);
    expect(rows.find(r => r[1] === 'Versenkregner')).toEqual(['Bewässerung & Pool', 'Versenkregner', '', '3', '']);
});
