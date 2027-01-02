// The list of quantities as rows of text: the panel, the table, the printed page and the assistant all show these same ones.
import {DOUBT, SOILS, soilOf, TOPSOIL_LOOSE, type EarthResult} from '../geom/earthwork.ts';
import {quantities, STATE_NAMES, QUANTITY_GROUPS, sumsOf, type Quantity, type Quantities, type Unit} from '../geom/quantities.ts';
import {groundLevel} from '../geom/outside.ts';
import {language, t, tx} from '../i18n/index.ts';
import type {HomeDoc, Id} from '../model/types.ts';
import './strings.ts';

/** Pieces are whole, everything else has two places: a hundredth of a cubic metre is a bucket. */
export const fmtAmount = (v: number, unit: Unit): string => v.toLocaleString(language(), unit === 'pcs' ? {maximumFractionDigits: 0} : {minimumFractionDigits: 2, maximumFractionDigits: 2});
export const unitName = (u: Unit): string => (u === 'pcs' ? t('quantities.pcs') : u === 'm³ loose' ? t('quantities.loose.unit') : u);
export const fmtQuantity = (v: number, unit: Unit): string => `${fmtAmount(v, unit)} ${unitName(unit)}`;

export interface QuantitySection { id: Quantity['group']; name: string; rows: Quantity[]; sums: ReturnType<typeof sumsOf> }
export const sectionsOf = (q: Quantities): QuantitySection[] => QUANTITY_GROUPS.flatMap(g => {
    const rows = q.rows.filter(r => r.group === g.id);
    return rows.length ? [{id: g.id, name: tx(g.name), rows, sums: sumsOf(rows)}] : [];
});
/** Anything at all outside that could be counted: cheap, for a menu. */
export function hasQuantities(doc: HomeDoc): boolean {
    const id = groundLevel(doc)?.id, here = (v: {levelId: Id; hidden?: boolean}): boolean => v.levelId === id && !v.hidden;
    return Object.values(doc.zones).some(here) || Object.values(doc.barriers).some(here) || Object.values(doc.stairs).some(s => s.garden && here(s)) || Object.values(doc.items).some(i => i.type.startsWith('garden-') && here(i)) || Object.keys(doc.lines).length > 0;
}

/** What is said of a row besides its size: how much there is today, and how it is meant. */
export const noteOf = (r: Quantity): string => [r.was !== undefined && t('quantities.was', {amount: fmtQuantity(r.was, r.unit)}), r.note && tx(r.note)].filter(Boolean).join(', ');
/** What the earth rests on: soil, topsoil, how much more room it takes, and how far heights are trusted. */
export function soilLines(doc: HomeDoc): [string, string, string][] {
    const s = soilOf(doc), f = (v: number): string => v.toLocaleString(language(), {maximumFractionDigits: 2, useGrouping: false}), {name, loose} = SOILS[s.kind];
    return [[t('quantities.topsoil'), f(s.topsoil * 100), 'cm'], [`${tx(name)}: ${t('quantities.factor')}`, f(loose), ''], [`${t('quantities.top')}: ${t('quantities.factor')}`, f(TOPSOIL_LOOSE), ''],
        ...(['measured', 'scan', 'estimated'] as const).map((k): [string, string, string] => [t(`quantities.trust.${k}`), `± ${f(DOUBT[k] * 100)}`, 'cm'])];
}
/** For a spreadsheet, which takes its signs from the language: see material.ts. */
export function quantitiesCsv(doc: HomeDoc, earth: EarthResult | null = null): string {
    const german = language() === 'de', between = german ? ';' : ',', q = quantities(doc, {earth}), both = doc.asIs !== undefined;
    const cell = (s: string): string => (s.includes(between) || /["\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);
    const number = (v: number | undefined, unit: Unit): string => { if (v === undefined) return ''; const s = unit === 'pcs' ? String(Math.round(v)) : v.toFixed(2); return german ? s.replace('.', ',') : s; };
    const rows = [['group', 'what', 'size', 'amount', 'unit', 'amount2', 'unit2', 'order', 'note', ...(both ? ['state', 'doubt'] : [])].map(k => t(`quantities.${k}`))];
    for (const s of sectionsOf(q)) for (const r of s.rows) rows.push([s.name, tx(r.what), r.size ? tx(r.size) : '', number(r.amount, r.unit), unitName(r.unit), number(r.also?.amount, r.also?.unit ?? 'm'), r.also ? unitName(r.also.unit) : '', number(r.order, r.unit), noteOf(r), ...(both ? [r.state ? tx(STATE_NAMES[r.state]) : '', number(r.doubt?.plus, 'm³')] : [])]);
    if (earth) rows.push(...soilLines(doc).map(([what, value, unit]) => [t('quantities.assumed'), what, '', value, unit, '', '', '', '', '', '']));
    for (const a of q.assumed) rows.push([t('quantities.assumed'), tx(a.name), '', german ? String(a.value).replace('.', ',') : String(a.value), a.unit, '', '', '', '', ...(both ? ['', ''] : [])]);
    return `\uFEFF${rows.map(r => r.map(cell).join(between)).join('\r\n')}\r\n`;
}
