// The quantities as a page for paper: the plan, the lists, and what they rest on. The browser's own print dialogue also makes the PDF.
import type {EarthResult} from '../geom/earthwork.ts';
import {quantities, STATE_NAMES} from '../geom/quantities.ts';
import {language, t, tx} from '../i18n/index.ts';
import type {HomeDoc} from '../model/types.ts';
import {esc} from '../plan2d/svg.ts';
import {fmtQuantity, noteOf, sectionsOf, soilLines} from './quantities.ts';
import './strings.ts';

/** black on white whatever the app wears, and no row is torn apart between two pages */
const CSS = `
@page { size: A4; margin: 14mm 14mm 16mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 9.5pt/1.35 system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; color: #1c1d1f; background: #fff; }
header { display: flex; justify-content: space-between; align-items: baseline; gap: 8mm; border-bottom: 1.5pt solid #1c1d1f; padding-bottom: 2mm; }
h1 { font-size: 15pt; margin: 0; } header span { color: #55585c; white-space: nowrap; }
img { display: block; width: 100%; max-height: 118mm; object-fit: contain; margin: 4mm 0 1mm; }
h2 { font-size: 11pt; margin: 5mm 0 1mm; break-after: avoid; }
table { width: 100%; border-collapse: collapse; }
thead th { text-align: left; font-size: 7.5pt; font-weight: 500; color: #55585c; padding: 0 2mm 0.6mm 0; border-bottom: 0.5pt solid #8b8f94; }
td { padding: 1mm 2mm 1mm 0; border-bottom: 0.3pt solid #d5d7da; vertical-align: top; }
tr { break-inside: avoid; }
.n { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; } th.n { text-align: right; } td.n:last-child, th.n:last-child { padding-right: 0; }
small { display: block; color: #55585c; font-size: 8pt; }
.sum td { font-weight: 600; border-bottom: 0; }
.w1 { width: 46%; } .w2 { width: 18%; } .w3 { width: 18%; }
.key { margin: 0 0 2mm; color: #55585c; font-size: 8pt; }
.foot { margin-top: 4mm; color: #55585c; font-size: 8pt; }
`;

export function quantitiesPage(doc: HomeDoc, plan: string, date = new Date(), earth: EarthResult | null = null): string {
    const q = quantities(doc, {earth}), head = (waste: boolean): string => `<thead><tr><th class="w1">${esc(t('quantities.what'))}</th><th class="n w2">${esc(t('quantities.amount'))}</th><th class="n w3"></th><th class="n">${waste ? esc(t('quantities.order')) : ''}</th></tr></thead>`;
    const lists = sectionsOf(q).map(s => `<h2>${esc(s.name)}</h2><table data-group="${s.id}">${head(s.rows.some(r => r.order !== undefined))}<tbody>${s.rows.map(r => {
        const more = [r.state && r.group !== 'demolition' && tx(STATE_NAMES[r.state]), r.size && tx(r.size), noteOf(r)].filter(Boolean).join(' · ');
        return `<tr><td>${esc(tx(r.what))}${more ? `<small>${esc(more)}</small>` : ''}</td><td class="n">${esc(fmtQuantity(r.amount, r.unit))}</td><td class="n">${r.also ? esc(fmtQuantity(r.also.amount, r.also.unit)) : ''}</td><td class="n">${r.order === undefined ? '' : esc(fmtQuantity(r.order, r.unit))}</td></tr>`;
    }).join('')}${s.sums.map(x => `<tr class="sum"><td>${esc(t('quantities.sum'))}</td><td class="n">${esc(fmtQuantity(x.amount, x.unit))}</td><td></td><td class="n">${x.order === undefined ? '' : esc(fmtQuantity(x.order, x.unit))}</td></tr>`).join('')}</tbody></table>`).join('');
    const said = [...(earth ? soilLines(doc) : []).map(([what, value, unit]) => [what, `${value} ${unit}`]), ...q.assumed.map(a => [tx(a.name), `${a.value.toLocaleString(language(), {maximumFractionDigits: 3})} ${a.unit}`])] as [string, string][];
    const rest = said.length ? `<h2>${esc(t('quantities.assumed'))}</h2><table data-group="assumed"><tbody>${said.map(([what, value]) => `<tr><td>${esc(what)}</td><td class="n">${esc(value)}</td></tr>`).join('')}</tbody></table>` : '';
    return `<!doctype html><html lang="${language()}"><head><meta charset="utf-8"><title>${esc(`${doc.name} – ${t('quantities.title')}`)}</title><style>${CSS}</style></head><body>
<header><h1>${esc(doc.name)} – ${esc(t('quantities.title'))}</h1><span>${esc(date.toLocaleDateString(language(), {day: 'numeric', month: 'long', year: 'numeric'}))}</span></header>
${plan ? `<img alt="" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(plan)}">${earth ? `<p class="key">${esc(t('quantities.key'))}</p>` : ''}` : ''}${lists}${rest}<p class="foot">${esc(t('quantities.foot'))}</p></body></html>`;
}

/** In a page of its own inside this one, so that nothing of the app is printed with it. */
export async function printPage(html: string): Promise<void> {
    document.querySelector('iframe[data-print]')?.remove();
    const frame = Object.assign(document.createElement('iframe'), {title: t('quantities.title')});
    frame.dataset['print'] = '';
    frame.style.cssText = 'position: fixed; width: 210mm; height: 297mm; left: -400mm; top: 0; border: 0; visibility: hidden;';
    const ready = new Promise(done => frame.addEventListener('load', done, {once: true}));
    frame.srcdoc = html;
    document.body.append(frame);
    await ready;
    await Promise.all([...frame.contentDocument!.images].map(i => i.decode().catch(() => undefined)));
    // it stays until the next one: some browsers go on reading it while their dialogue is open
    frame.contentWindow!.focus();
    frame.contentWindow!.print();
}
