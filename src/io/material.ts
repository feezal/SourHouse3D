// The material list as a table for a spreadsheet: a line for every sort of pipe and cable and for every type of thing.
import {itemType} from '../catalog/index.ts';
import {CATEGORIES, lineSpec} from '../catalog/tech.ts';
import {materialOf} from '../geom/material.ts';
import {language, t, tx} from '../i18n/index.ts';
import type {HomeDoc} from '../model/types.ts';
import './strings.ts';

export function hasMaterial(doc: HomeDoc): boolean {
    const {lines, things} = materialOf(doc);
    return lines.length > 0 || things.length > 0;
}

/**
 * A German spreadsheet takes the comma for the decimal sign and so the semicolon between the cells, an English one the point and the comma.
 * The mark at the start tells it that the letters are UTF-8; without it an umlaut comes out as two signs.
 */
export function materialCsv(doc: HomeDoc): string {
    const german = language() === 'de', {lines, things} = materialOf(doc);
    const between = german ? ';' : ',', cell = (s: string): string => (s.includes(between) || /["\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);
    const number = (n: number, digits?: number): string => { const s = digits === undefined ? String(Math.round(n * 100) / 100) : n.toFixed(digits); return german ? s.replace('.', ',') : s; };
    const rows: string[][] = [];
    const sections = [...CATEGORIES.map(c => ({id: c.id as string | null, name: tx(c.name)})), {id: null, name: t('material.other')}];
    for (const {id, name} of sections) {
        for (const l of lines.filter(x => x.category === id)) {
            const what = tx(lineSpec(l).name);
            rows.push([name, l.spacing ? t('material.drip', {name: what, cm: number(l.spacing * 100)}) : what, number(l.diameter * 1000), String(l.pieces), number(l.metres, 1)]);
        }
        const own = things.filter(x => x.category === id).map(x => ({name: tx(itemType(x.type)!.name), count: x.count}));
        for (const x of own.toSorted((a, b) => a.name.localeCompare(b.name, language()))) rows.push([name, x.name, '', String(x.count), '']);
    }
    const head = ['category', 'what', 'diameter', 'count', 'length'].map(k => t(`material.${k}`));
    return `\uFEFF${[head, ...rows].map(r => r.map(cell).join(between)).join('\r\n')}\r\n`;
}
