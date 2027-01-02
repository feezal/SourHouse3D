// The plan as a file: a sheet of a real paper size at a real scale, with a title block, fixed inks, and nothing that needs the app
// around it. Or, with `margin`, only a picture of the house.
import type {TechCategory} from '../catalog/tech.ts';
import {language, t} from '../i18n/index.ts';
import {levelOf} from '../model/doc.ts';
import type {HomeDoc, Id} from '../model/types.ts';
import {PAPER, planCss, washPaper} from './palette.ts';
import {contentBounds, contentSeen} from './plan-bounds.ts';
import {outlinesOf} from './geometry.ts';
import {layingDefs} from './patterns.ts';
import type {CompareOptions} from './compare.ts';
import {OVER, UNDER, planScene, type Layer} from './scene.ts';
import './strings.ts';
import {esc, n, n2} from './svg.ts';
import {dimensionsSvg, guess, textsSvg} from './text.ts';
import {extent, niceStep} from './viewport.ts';

export interface PlanSvgOptions {
    /** 100 = 1 : 100; without it the largest usual scale that fits on paper */
    scale?: number;
    furniture?: boolean;
    plantNames?: boolean;
    /** metres between contour lines; without it the plan says nothing of the ground */
    terrain?: number | undefined;
    compare?: CompareOptions | null;
    /** the categories of building services whose devices, and whose pipes and cables, are left out */
    hiddenTech?: readonly TechCategory[];
    hiddenLines?: readonly TechCategory[];
    roof?: boolean;
    dimensions?: boolean;
    /** floors with their colour and joints */
    floors?: boolean;
    /** a picture of the house alone, with this many millimetres around it, instead of a sheet */
    margin?: number;
    /** the sheet takes the whole plot (default); false: it is cut to the house and what stands at it. A picture with `margin` shows the plot only when this is true */
    garden?: boolean;
    /** what the title block says, today without it */
    date?: Date;
}

/** The drawing's pixels per millimetre of paper: finer than a screen's, so that a room's name is 2.5 mm high. */
const PX = 5.2;
/** DIN A4 to A0, millimetres */
const SHEETS = [4, 3, 2, 1, 0].map((name, i) => ({name: `DIN A${name}`, a: [210, 297, 420, 594, 841][i]!, b: [297, 420, 594, 841, 1189][i]!}));
/** the empty edge of the sheet (printers cannot reach it), and the title block with the gap above it: millimetres */
const EDGE = 10, BLOCK = {w: 150, h: 20, gap: 4};

interface Sheet { name: string; w: number; h: number; scale: number }
/** The smallest paper that takes a drawing; 1 : 100 on a large sheet rather than 1 : 200 on a small one. */
function sheetFor(sizeAt: (scale: number) => {w: number; h: number}, wanted?: number): Sheet {
    const scales = wanted ? [wanted] : [100, 200, 500];
    for (const scale of scales) {
        const {w, h} = sizeAt(scale), W = Math.max(w, BLOCK.w) + 2 * EDGE, H = h + 2 * EDGE + BLOCK.h + BLOCK.gap;
        for (const s of SHEETS) for (const [x, y] of W > H ? [[s.b, s.a], [s.a, s.b]] as const : [[s.a, s.b], [s.b, s.a]] as const) if (W <= x && H <= y) return {name: s.name, w: x, h: y, scale};
    }
    const scale = scales.at(-1)!, {w, h} = sizeAt(scale);
    return {name: '', w: Math.max(w, BLOCK.w) + 2 * EDGE, h: h + 2 * EDGE + BLOCK.h + BLOCK.gap, scale};
}

/** North, whose house and which storey, scale and date: bottom right, as on every drawing. */
function titleBlock(doc: HomeDoc, levelId: Id, sheet: Sheet, date: Date): string {
    const mm = (v: number): string => n2(v * PX), w = BLOCK.w, x1 = 20, x2 = 92, pxPerM = (1000 / sheet.scale) * PX;
    const write = (x: number, y: number, size: number, s: string, cls = '', room = Infinity, anchor = 'start'): string => {
        const k = Math.max(0.7, Math.min(1, (room * PX) / (guess(s, cls === 'name') * size)));
        let shown = s;
        while (shown.length > 6 && guess(shown, cls === 'name') * size * k > room * PX) shown = `${shown.slice(0, -2).trimEnd()}…`;
        return `<text class="${cls}" style="text-anchor:${anchor}" x="${mm(x)}" y="${mm(y)}" font-size="${n2(size * k)}">${esc(shown)}</text>`;
    };
    const step = niceStep(pxPerM, 21 * PX), bar = (step * pxPerM) / PX, half = bar / 2;
    const metres = (v: number): string => v.toLocaleString(language(), {maximumFractionDigits: 2});
    return `<g id="title" class="t" transform="translate(${mm(sheet.w - EDGE - w)} ${mm(sheet.h - EDGE - BLOCK.h)})">
<path d="M0 0H${mm(w)}V${mm(BLOCK.h)}H0ZM${mm(x1)} 0V${mm(BLOCK.h)}M${mm(x2)} 0V${mm(BLOCK.h)}" fill="${PAPER.paper}" stroke="${PAPER.ink}" stroke-width="1.3"/>
<g transform="translate(${mm(x1 / 2)} ${mm(BLOCK.h / 2)}) rotate(${n(doc.site.north)}) scale(${n(0.42 * PX)})"><circle r="9" fill="none" stroke="${PAPER.soft}" stroke-width=".8"/><path d="M0 -9L4 6L0 3L-4 6Z" fill="${PAPER.ink}"/><text y="-11" font-size="7" stroke="none">${t('plan.north')}</text></g>
${write(x1 + 4, 7, 17, doc.name, 'name', x2 - x1 - 8)}${write(x1 + 4, 12.2, 13, `${t('plan.label')} ${levelOf(doc, levelId)?.name ?? ''}`, '', x2 - x1 - 8)}${write(x1 + 4, 17, 11.5, date.toLocaleDateString(language(), {day: '2-digit', month: '2-digit', year: 'numeric'}), 'sub')}
${write(x2 + 4, 7, 17, t('plan.scale', {n: sheet.scale}), 'name')}${sheet.name ? write(w - 4, 7, 11.5, sheet.name, 'sub', Infinity, 'end') : ''}
<path d="M${mm(x2 + 4)} ${mm(11)}h${mm(half)}v${mm(1.4)}h${mm(-half)}Z" fill="${PAPER.ink}"/><path d="M${mm(x2 + 4)} ${mm(11)}h${mm(bar)}v${mm(1.4)}h${mm(-bar)}Z" fill="none" stroke="${PAPER.ink}" stroke-width="1"/>
${write(x2 + 4, 16.4, 11.5, '0', 'sub')}${write(x2 + 4 + bar, 16.4, 11.5, `${metres(step)} m`, 'sub', Infinity, 'end')}
</g>`;
}

export function planSvg(doc: HomeDoc, levelId: Id, o: PlanSvgOptions = {}): string {
    const dims = o.dimensions ?? true, roof = o.roof ?? true, furniture = o.furniture ?? true;
    const pxPerM = (scale: number): number => (1000 / scale) * PX;
    // a balcony is a part of the house
    const garden = (o.garden ?? true) || (levelOf(doc, levelId)?.elevation ?? 0) > 1 || !outlinesOf(doc, levelId).size;
    const none = {minX: 0, minY: 0, maxX: 1, maxY: 1};
    let w: number, h: number, scale: number, x: number, y: number, title = '';
    if (o.margin === undefined) {
        const content = contentSeen(doc, levelId, dims, roof, furniture, false, o);
        const seen = (garden ? content?.plot : content?.all) ?? [{p: {x: 0, y: 0}}, {p: {x: 1, y: 1}}];
        const sheet = sheetFor(q => { const b = extent(seen, pxPerM(q)); return {w: (b.maxX - b.minX) / PX, h: (b.maxY - b.minY) / PX}; }, o.scale);
        scale = pxPerM(sheet.scale);
        w = sheet.w * PX;
        h = sheet.h * PX;
        const b = extent(seen, scale);
        x = ((b.minX + b.maxX) / 2 - w / 2) / scale;
        y = ((b.minY + b.maxY) / 2 - (h - (BLOCK.h + BLOCK.gap) * PX) / 2) / scale;
        title = titleBlock(doc, levelId, sheet, o.date ?? new Date());
    } else if (o.garden) {
        // the whole plot, in a scale in which its words can still be read once it is as wide as the page
        const seen = [doc, ...(o.compare ? [o.compare.today] : [])].flatMap(q => contentSeen(q, levelId, dims, roof, furniture, false, o)?.plot ?? []), all = seen.length ? seen : [{p: {x: 0, y: 0}}, {p: {x: 1, y: 1}}];
        scale = pxPerM(o.scale ?? [100, 200, 500].find(q => { const b = extent(all, pxPerM(q)); return Math.max(b.maxX - b.minX, (b.maxY - b.minY) * 1.5) / PX <= 320; }) ?? 1000);
        const b = extent(all, scale), m = o.margin * PX;
        x = (b.minX - m) / scale;
        y = (b.minY - m) / scale;
        w = b.maxX - b.minX + 2 * m;
        h = b.maxY - b.minY + 2 * m;
    } else {
        scale = pxPerM(o.scale ?? 100);
        const b = contentBounds(doc, levelId) ?? none, m = (o.margin * PX) / scale;
        x = b.minX - m;
        y = b.minY - m;
        w = (b.maxX - b.minX + 2 * m) * scale;
        h = (b.maxY - b.minY + 2 * m) * scale;
    }
    const v = {x, y, scale};
    const {nodes, texts, dimensions, layings} = planScene(doc, levelId, {furniture, ...(o.plantNames ? {plantNames: true} : {}), ...(o.terrain ? {terrain: o.terrain} : {}), ...(o.compare ? {compare: o.compare} : {}), ...(o.hiddenTech ? {hiddenTech: o.hiddenTech} : {}), ...(o.hiddenLines ? {hiddenLines: o.hiddenLines} : {}), roof, below: false, floors: o.floors ?? true, dimensions: dims, garden, wash: washPaper});
    const layer = (l: Layer): string => {
        const s = nodes.filter(q => q.layer === l).map(q => q.svg).join('');
        return s && `<g id="${l}">${s}</g>`;
    };
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${n2(w / PX)}mm" height="${n2(h / PX)}mm" viewBox="0 0 ${n2(w)} ${n2(h)}">
<title>${esc(`${doc.name} – ${levelOf(doc, levelId)?.name ?? ''}`)}</title>
<style>${planCss(PAPER, 0.8 / scale, false)}</style>
<defs>${layingDefs(layings, scale, 0.5 / scale, PAPER)}</defs>
<rect width="100%" height="100%" fill="${PAPER.paper}"/>
<g class="p" transform="translate(${n(-v.x * scale)} ${n(-v.y * scale)}) scale(${n(scale)})">${[...UNDER, ...OVER].map(layer).join('')}</g>
<g class="t">${dimensionsSvg(dimensions, v).svg}${textsSvg(texts, v)}</g>
${title}
</svg>`;
}
