// Today's garden and the plan on one drawing: what goes is dashed in red, what is new has strong lines, and the ground is coloured by how much is
// dug off or filled up. The hatching says the same again, for a page printed in grey.
import type {EarthResult} from '../geom/earthwork.ts';
import type {Compared} from '../geom/compare.ts';
import {stepsOutline} from '../geom/outside.ts';
import {centroid, pointInPolygon} from '../geom/vec.ts';
import {language, t} from '../i18n/index.ts';
import type {HomeDoc, Id, Pt} from '../model/types.ts';
import {n2, path} from './svg.ts';
import './strings.ts';

export interface CompareOptions { today: HomeDoc; states: ReadonlyMap<Id, Compared>; earth: EarthResult | null }

const ring = (c: Pt, r: number): string => `M${n2(c.x - r)} ${n2(c.y)}a${n2(r)} ${n2(r)} 0 1 0 ${n2(2 * r)} 0a${n2(r)} ${n2(r)} 0 1 0 ${n2(-2 * r)} 0Z`;
/** The outline of a thing outside, whatever it is. */
function outline(doc: HomeDoc, {kind, id}: Compared): string {
    switch (kind) {
        case 'zone': return path(doc.zones[id]!.polygon);
        case 'barrier': { const b = doc.barriers[id]!; return path(b.points, b.closed === true); }
        case 'stair': return path(stepsOutline(doc.stairs[id]!));
        case 'item': { const i = doc.items[id]!; return ring(i, Math.max(0.12, Math.min(i.w, i.d) / 2)); }
        case 'line': return path(doc.lines[id]!.points, false);
        default: return '';
    }
}
const HATCH = `<defs><pattern id="sh-cut" patternUnits="userSpaceOnUse" width=".5" height=".5" patternTransform="rotate(45)"><rect width=".05" height=".5" class="cut-ink"/></pattern>`
    + `<pattern id="sh-fill" patternUnits="userSpaceOnUse" width=".5" height=".5"><circle cx=".25" cy=".25" r=".055" class="fill-ink"/></pattern></defs>`;
export const cubic = (v: number): string => `${v.toLocaleString(language(), {minimumFractionDigits: 1, maximumFractionDigits: 1})} m³`;

export function compareSvg(doc: HomeDoc, {today, states, earth}: CompareOptions): {ground: string; lines: string; texts: {id: Id; p: Pt; lines: string[]}[]} {
    const d = (corners: readonly number[], counts: readonly number[]): string => {
        let out = '', i = 0;
        for (const n of counts) { for (let k = 0; k < n; k++, i += 3) out += `${k ? 'L' : 'M'}${n2(corners[i]!)} ${n2(corners[i + 1]!)}`; out += 'Z'; }
        return out;
    };
    const paths = (earth?.bands ?? []).map(b => ({...b, d: d(b.corners, b.counts)})), all = (sign: 1 | -1): string => paths.filter(p => p.band * sign > 0).map(p => p.d).join('');
    const ground = paths.length ? `${HATCH}${paths.map(p => `<path class="earth ${p.band < 0 ? 'cut' : 'fill'} e${Math.abs(p.band)}" d="${p.d}"/>`).join('')}<path class="earth hatch" style="fill:url(#sh-cut)" d="${all(-1)}"/><path class="earth hatch" style="fill:url(#sh-fill)" d="${all(1)}"/>` : '';
    const of = (change: Compared['change'], from: HomeDoc): string => [...states.values()].filter(c => c.change === change).map(c => outline(from, c)).join('');
    const texts = (earth?.parts ?? []).flatMap(p => {
        const z = p.id ? doc.zones[p.id] ?? today.zones[p.id] : undefined, cut = p.cut + p.topsoilCut, fill = p.fill + p.topsoilFill;
        if (!z || cut + fill < 0.05) return [];
        const c = centroid(z.polygon), at = pointInPolygon(c, z.polygon) ? c : z.polygon[0]!;
        return [{id: z.id, p: at, lines: [...(cut >= 0.05 ? [t('plan.cut', {amount: cubic(cut)})] : []), ...(fill >= 0.05 ? [t('plan.fill', {amount: cubic(fill)})] : [])]}];
    });
    return {ground, lines: `<path class="goes" d="${of('goes', today)}"/><path class="was" d="${of('changed', today)}"/><path class="is-new" d="${of('new', doc)}${of('changed', doc)}"/>`, texts};
}
