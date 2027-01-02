// The flow view on the plan: what runs through the lines, and what the sprinklers wet. The marks are dashes; the view moves them all at once by
// one number (`--run`, pixels), and who wants nothing to move gets arrows instead.
import {pathOf, type Flow} from '../geom/flow.ts';
import type {Wet} from '../geom/wet.ts';
import type {Line, Pt} from '../model/types.ts';
import {n, n2, path} from './svg.ts';
import {bow, bowPoints} from './symbols.ts';
import type {Viewport} from './viewport.ts';

/** After this many pixels the marks look as before: whoever moves them starts again there. */
export const PERIOD = 26;
/** Pixels a second: water is slower than what one cannot see. */
export const paceOf = (medium: Line['medium']): number => (medium === 'power' || medium === 'data' ? 78 : 42);
/** Light in the middle of the line, each mark with a tail: it says where to even in a still picture. */
const marks = (d: string, kind: string): string => ['tail', 'body', 'head'].map(c => `<path class="run ${c} ${kind}" d="${d}"/>`).join('');

/** The middle lines of what runs in a line, in its direction. */
export function runsOfLine(l: Line, flow: Flow): Pt[][] {
    const runs = flow.lines.get(l.id) ?? [], a = l.points[0]!, b = l.points.at(-1)!;
    return l.kind === 'radio' ? runs.slice(0, 1).map(s => (s.from < s.till ? bowPoints(a, b, false) : bowPoints(b, a, true))) : runs.map(s => pathOf(l, s));
}
export function runSvg(l: Line, flow: Flow): string {
    const runs = flow.lines.get(l.id) ?? [], fast = l.medium === 'power' || l.medium === 'data' ? 'fast' : '';
    if (l.kind === 'radio') {
        const a = l.points[0]!, b = l.points.at(-1)!;
        return runs.slice(0, 1).map(s => marks(s.from < s.till ? bow(a, b) : bow(b, a, true), `radio ${fast}`)).join('');
    }
    return runs.map(s => {
        const d = path(pathOf(l, s), false);
        // the ground along a drip line gets dark, a hand's breadth to each side
        return (l.kind === 'drip' ? `<path class="soaked" d="${d}"/>` : '') + `<path class="run-bed m-${l.medium}" d="${d}"/>` + marks(d, fast);
    }).join('');
}

/** What a sprinkler wets; `on`: it is raining there, in rows of drops from the nozzle outwards. */
export function wetSvg(w: Wet, on: boolean): string {
    const edge = path(w.ring);
    if (!on) return `<path class="wet" d="${edge}"/>`;
    const rays: string[] = [], n0 = Math.max(6, Math.round(w.rays.length / 4));
    for (let k = 0; k < n0; k++) {
        const r = w.rays[Math.round(((k + 0.5) / n0) * (w.rays.length - 1))]!;
        if (r.reach > 0.4) rays.push(`<path class="rain r${(k * 5) % 7}" d="M${n(w.at.x + r.u.x * 0.25)} ${n(w.at.y + r.u.y * 0.25)}L${n(w.at.x + r.u.x * (r.reach - 0.12))} ${n(w.at.y + r.u.y * (r.reach - 0.12))}"/>`);
    }
    return `<path class="wet on" d="${edge}"/>${rays.join('')}`;
}

/** Arrows along what runs, for whoever wants nothing to move: written in pixels, so they are as large at every scale. */
export function arrowsSvg(runs: readonly (readonly Pt[])[], v: Viewport): string {
    const GAP = 64, out: string[] = [];
    for (const run of runs) {
        const pts = run.map(p => ({x: (p.x - v.x) * v.scale, y: (p.y - v.y) * v.scale})), lengths = pts.slice(1).map((b, i) => Math.hypot(b.x - pts[i]!.x, b.y - pts[i]!.y)), all = lengths.reduce((s, x) => s + x, 0);
        const count = all < 18 ? 0 : Math.max(1, Math.round(all / GAP));
        let i = 0, from = 0;
        for (let k = 0; k < count; k++) {
            const at = ((k + 0.5) * all) / count;
            while (i < lengths.length - 1 && from + lengths[i]! < at) from += lengths[i++]!;
            const a = pts[i]!, b = pts[i + 1]!, t = (at - from) / (lengths[i]! || 1);
            out.push(`<path transform="translate(${n2(a.x + (b.x - a.x) * t)} ${n2(a.y + (b.y - a.y) * t)}) rotate(${n2((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI)})" d="M-4 -5.5L6 0L-4 5.5L-1.5 0z"/>`);
        }
    }
    return out.join('');
}
