// How doors, windows, stairs, furniture and what lies in a roof look on the plan: SVG in plan metres.
import {itemType, resolveParams} from '../catalog/index.ts';
import type {PlanPath} from '../catalog/types.ts';
import {openingSymbol, type OpeningLineStyle} from '../geom/openings.ts';
import {stairSymbol, type StairLayout} from '../geom/stairs.ts';
import {hedgeThickness} from '../geom/planting.ts';
import {besideLine, wallThickness} from '../geom/garden-walls.ts';
import {add, dist, leftOf, mul, norm, sub} from '../geom/vec.ts';
import {centreOf, uprights} from '../geom/lines.ts';
import type {Barrier, Item, Line, Opening, Pt, Wall} from '../model/types.ts';
import {n, path, seg} from './svg.ts';

const p = (cls: string, d: string): string => `<path class="${cls}" d="${d}"/>`;

// ---- openings -----------------------------------------------------------------------------------------------------

const LINE: Record<OpeningLineStyle, string> = {hole: 'void', edge: 'thin', frame: 'frame', glass: 'glass', leaf: 'leaf', swing: 'swing', dash: 'overhead'};

export function openingSvg(wall: Wall, x: Opening): string {
    const lines = openingSymbol(x, wall);
    let s = '';
    for (const l of lines) {
        const from = l.points[0]!, to = l.points.at(-1)!;
        const d = l.arc ? `M${n(from.x)} ${n(from.y)}A${n(l.arc.r)} ${n(l.arc.r)} 0 0 ${l.arc.sweep} ${n(to.x)} ${n(to.y)}` : path(l.points, l.closed ?? false);
        s += p(LINE[l.style] + (l.style === 'glass' && l.closed ? ' pane' : ''), d);
    }
    // the wall ends here: its cut faces, over everything
    const hole = lines.find(l => l.style === 'hole')?.points;
    if (hole) { const k = hole.length / 2; s += p('cut', seg(hole[0]!, hole.at(-1)!) + seg(hole[k - 1]!, hole[k]!)); }
    return s;
}

// ---- furniture ----------------------------------------------------------------------------------------------------

function plainBox(i: Item): PlanPath[] {
    const w = i.w / 2, d = i.d / 2, m = Math.min(w, d) * 0.35;
    return [
        {style: 'body', d: `M${n(-w)} ${n(-d)}H${n(w)}V${n(d)}H${n(-w)}Z`},
        // the front
        {style: 'line', d: `M${n(-m)} ${n(d - m * 0.5)}L0 ${n(d - m * 0.15)}L${n(m)} ${n(d - m * 0.5)}`},
    ];
}
/** Above the plan's cut: drawn dashed, over the rest. What lies on the roof begins low at the eaves of an attic. */
export const isOverhead = (i: Item): boolean => i.elevation >= (itemType(i.type)?.onRoof ? 0.5 : 1.5) || itemType(i.type)?.mount === 'ceiling';

const items = new WeakMap<Item, {type: unknown; svg: string}>();
export function itemSvg(i: Item): string {
    const type = itemType(i.type);
    const known = items.get(i);
    if (known && known.type === type) return known.svg;
    let paths: PlanPath[] | undefined;
    try {
        paths = type?.symbol?.({w: i.w, d: i.d, h: i.h}, resolveParams(type, i.params));
    } catch (e) {
        console.error(`plan symbol of ${i.type}`, e);
    }
    const svg = `<g class="item${isOverhead(i) ? ' over' : ''}" transform="translate(${n(i.x)} ${n(i.y)}) rotate(${n(i.rotation)})${i.mirrored ? ' scale(-1 1)' : ''}">${
        (paths?.length ? paths : plainBox(i)).map(x => p(x.style, x.d)).join('')}</g>`;
    items.set(i, {type, svg});
    return svg;
}

// ---- stairs --------------------------------------------------------------------------------------------------------

/** `cut`: the height of the plan's cut; null: seen from the floor it arrives at. */
export function stairSvg(layout: StairLayout, cut: number | null): string {
    let s = '';
    for (const l of stairSymbol(layout, cut)) s += p(l.style + (l.above ? ' above' : ''), path(l.points, l.closed ?? false));
    const start = layout.walkingLine[0];
    if (start && layout.steps.length && !(layout.hatch && cut === null)) s += `<circle class="start" cx="${n(start.x)}" cy="${n(start.y)}" r="0.045"/>`;
    return `<g class="stair">${s}</g>`;
}

// ---- barriers ------------------------------------------------------------------------------------------------------

/** Points every `step` metres along a line, its ends included, with the direction there. */
function beads(points: readonly Pt[], step: number): {p: Pt; u: Pt}[] {
    const out: {p: Pt; u: Pt}[] = [];
    for (let i = 0; i + 1 < points.length; i++) {
        const a = points[i]!, b = points[i + 1]!, l = dist(a, b), k = Math.max(1, Math.round(l / step)), u = norm(sub(b, a));
        for (let j = i ? 1 : 0; j <= k; j++) out.push({p: add(a, mul(u, (l * j) / k)), u});
    }
    return out;
}
export function barrierSvg(b: Barrier): string {
    const pts = b.closed && b.points.length ? [...b.points, b.points[0]!] : b.points, d = path(pts, false);
    switch (b.kind) {
        case 'hedge': {
            // a row of bushes seen from above
            const r = b.species ? hedgeThickness(b) / 2 : 0.3, row = beads(pts, r * 1.4).map(({p: q}) => `M${n(q.x - r)} ${n(q.y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`).join('');
            return p('hedge', row) + `<path class="hedge-core"${b.species ? ` style="stroke-width:${n(r * 1.4)}"` : ''} d="${d}"/>`;
        }
        // slanted strokes across the line: little squares would look like handles
        case 'fence': return p('barrier', d) + p('barrier', beads(pts, 0.9).map(({p: q, u}) => {
            const k = mul(add(u, mul(leftOf(u), 1.6)), 0.07);
            return seg(add(q, k), sub(q, k));
        }).join(''));
        case 'railing': return p('barrier', d) + p('barrier', beads(pts, 1).map(({p: q, u}) => seg(add(q, mul(leftOf(u), 0.05)), add(q, mul(leftOf(u), -0.05)))).join(''));
        case 'glass': return p('glass', d);
        case 'wall': {
            const closed = b.closed === true && b.points.length > 2, h = wallThickness(b) / 2, l = besideLine(b.points, closed, h), r = besideLine(b.points, closed, -h);
            return `<path class="garden-wall" fill-rule="evenodd" d="${closed ? path(l, true) + path(r, true) : path([...l, ...r.toReversed()], true)}"/>`;
        }
    }
}

// ---- pipes, hoses, cables ------------------------------------------------------------------------------------------

/** How a hop through the air goes on the plan: a bow beside the straight way, so that it is not taken for a cable. */
/** `back`: the same arc from its other end. */
const bowed = (a: Pt, b: Pt, back: boolean): Pt => add(mul(add(a, b), 0.5), mul(leftOf(sub(b, a)), back ? -0.2 : 0.2));
export function bow(a: Pt, b: Pt, back = false): string {
    const m = bowed(a, b, back);
    return `M${n(a.x)} ${n(a.y)}Q${n(m.x)} ${n(m.y)} ${n(b.x)} ${n(b.y)}`;
}
export function bowPoints(a: Pt, b: Pt, back: boolean): Pt[] {
    const m = bowed(a, b, back);
    return Array.from({length: 13}, (_, k) => { const t = k / 12, s = 1 - t; return add(add(mul(a, s * s), mul(m, 2 * s * t)), mul(b, t * t)); });
}
export const linePath = (l: Line): string => (l.kind === 'radio' ? bow(l.points[0]!, l.points.at(-1)!) : path(centreOf(l), false));
/** As wide as it is, and wide enough to be seen: a stroke in metres over one in pixels. */
export function lineSvg(l: Line): string {
    const d = linePath(l), look = `m-${l.medium.replace(/\W/g, '')}${l.kind === 'drip' || l.kind === 'radio' ? ` ${l.kind}` : ''}`;
    // a rim of paper keeps it readable on the cut of a wall
    return p('line-rim', d) + p(`line ${look}`, d) + (l.diameter > 0 && l.kind !== 'radio' ? `<path class="line-body ${look}" style="stroke-width:${n(l.diameter)}px" d="${d}"/>` : '')
        + uprights(l).map(u => `<circle class="line-up ${look}" cx="${n(u.p.x)}" cy="${n(u.p.y)}" r="${n(Math.max(0.045, l.diameter / 2 + 0.02))}"/>`).join('');
}
