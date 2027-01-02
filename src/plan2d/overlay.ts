// The tools' overlay and everything else that keeps its size on the screen: SVG in the view's pixels.
import {add, dist, lerp, leftOf, mul, norm, sub} from '../geom/vec.ts';
import {fmtLength} from '../i18n/index.ts';
import {boxAround, meansMiddle, meet, placeChips, standHandles, type Box, type Chip, type PlacedChip} from '../tools/chips.ts';
import type {OverlayShape} from '../tools/types.ts';
import type {Pt} from '../model/types.ts';
import {esc, n2, path, seg} from './svg.ts';
import {toScreen, type Viewport} from './viewport.ts';

/** Something of the overlay that can be pressed. */
export interface Target { id: string; p: Pt; cursor: string; /** half width and height; round when equal */ rx: number; ry: number; angle: number; title?: string; /** the middle of a dimension's line */ line?: Pt; /** the middle of the narrow thing it stands beside: nearer to that the thing is meant */ middle?: Pt }

const textWidth = (s: string, px: number): number => s.length * px * 0.56;

/** Degrees of a text along a→b that is never upside down (reads from below or from the right). */
export function readable(a: Pt, b: Pt): number {
    let w = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    if (w > 90 - 1e-6) w -= 180;
    if (w <= -90 - 1e-6) w += 180;
    return w > 89.9 ? -90 : w;
}

/** A dimension between two screen points: line, extension lines, an architect's slashes, the number above it. */
export function dimensionSvg(a: Pt, b: Pt, offsetPx: number, text: string, cls = '', inside = false): {svg: string; at: Pt; angle: number; width: number} {
    const u = norm(sub(b, a)), k = mul(leftOf(u), offsetPx), p = add(a, k), q = add(b, k), l = dist(p, q);
    const angle = readable(p, q), w = textWidth(text, 12);
    const s = Math.sign(offsetPx) || 1, over = mul(leftOf(u), 4 * s), gap = mul(leftOf(u), Math.min(5, Math.abs(offsetPx)) * s);
    const tick = (c: Pt): string => { const d = mul(add(u, leftOf(u)), 4); return seg(sub(c, d), add(c, d)); };
    let d = seg(sub(p, mul(u, 5)), add(q, mul(u, 5)));
    if (Math.abs(offsetPx) > 8) d += seg(add(a, gap), add(p, over)) + seg(add(b, gap), add(q, over));
    const up = {x: Math.sin((angle * Math.PI) / 180), y: -Math.cos((angle * Math.PI) / 180)};
    // too short for its number: that stands beside the end
    const fits = inside || l > w + 10, mid = fits ? lerp(p, q, 0.5) : add(q, mul(u, w / 2 + 10));
    const at = add(mid, mul(up, 9));
    return {
        svg: `<path class="dim-line ${cls}" d="${d}"/><path class="dim-tick ${cls}" d="${tick(p) + tick(q)}"/>`,
        at, angle, width: w,
    };
}
export const dimensionText = (at: Pt, angle: number, text: string, cls = '', size = 12): string =>
    `<text class="dim-text ${cls}" transform="translate(${n2(at.x)} ${n2(at.y)}) rotate(${n2(angle)})" y="4" font-size="${n2(size)}" stroke-width="3">${esc(text)}</text>`;

const RESIZE = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];
/** The resize cursor that lies along a direction in degrees. */
export const resizeCursor = (angle: number): string => RESIZE[((Math.round(angle / 45) % 4) + 4) % 4]!;

export interface OverlayView {
    size: {w: number; h: number};
    /** on the screen, null: elsewhere */
    pointer?: Pt | null;
    /** the outline of what the numbers belong to, plan metres */
    subject?: readonly Pt[] | null;
    /** the numbers as they stood in the picture before */
    before?: readonly PlacedChip[];
}
export function overlaySvg(shapes: readonly OverlayShape[], v: Viewport, hot: string | null, view: OverlayView = {size: {w: Infinity, h: Infinity}}):
    {svg: string; targets: Target[]; chips: PlacedChip[]; /** some numbers wait for the pointer */ waiting: boolean} {
    const chips: Chip[] = [], drawn = new Map<string, {svg: string; text: string; cls: string}>(), pairs = new Map<string, {text: string; w: number}>();
    const targets: Target[] = [];
    const taken: Box[] = [];
    const body = view.subject?.map(p => toScreen(v, p)) ?? null;
    const stood = new Map(standHandles(shapes.flatMap(s => s.type === 'handle' && s.view !== '3d' ? [{id: s.id, p: toScreen(v, s.p), shape: s.shape}] : []), body).map(x => [x.of.id, x]));
    for (const {p} of stood.values()) taken.push(boxAround(p, 0, 16, 16));
    let below = '', above = '';
    for (const s of shapes) {
        if (s.view === '3d') continue;
        const cls = `o-${s.style}`;
        switch (s.type) {
            case 'line':
                below += `<path class="o-line ${cls}${s.dash ? ' dashed' : ''}" ${s.width ? `style="stroke-width:${s.width}px" ` : ''}d="${path(s.points.map(p => toScreen(v, p)), s.closed ?? false)}"/>`;
                break;
            case 'area':
                below += `<path class="o-area ${cls}" fill-rule="evenodd" d="${[s.points, ...(s.holes ?? [])].map(r => path(r.map(p => toScreen(v, p)))).join('')}"/>`;
                break;
            case 'point': {
                const {x, y} = toScreen(v, s.p), k = 5;
                const d = s.mark === 'cross' ? `M${n2(x - k)} ${n2(y - k)}L${n2(x + k)} ${n2(y + k)}M${n2(x - k)} ${n2(y + k)}L${n2(x + k)} ${n2(y - k)}`
                    : s.mark === 'square' ? `M${n2(x - k)} ${n2(y - k)}h${2 * k}v${2 * k}h${-2 * k}Z`
                    : s.mark === 'triangle' ? `M${n2(x)} ${n2(y - k - 1)}l${k + 1} ${2 * k}h${-2 * k - 2}Z` : '';
                above += s.mark === 'ring' ? `<circle class="o-ring ${cls}" cx="${n2(x)}" cy="${n2(y)}" r="6"/>` : d ? `<path class="o-mark ${cls}" d="${d}"/>` : `<circle class="o-dot ${cls}" cx="${n2(x)}" cy="${n2(y)}" r="4"/>`;
                break;
            }
            case 'label': {
                const {x, y} = toScreen(v, s.p), w = textWidth(s.text, 12) + 14;
                above += `<g class="o-label ${cls}" transform="translate(${n2(x)} ${n2(y)})"><rect x="${n2(-w / 2)}" y="-10" width="${n2(w)}" height="20" rx="4"/><text y="4" font-size="12">${esc(s.text)}</text></g>`;
                break;
            }
            case 'dimension': {
                const a = toScreen(v, s.a), b = toScreen(v, s.b), length = dist(s.a, s.b);
                // a measure that stands upright has no length on the plan: its number alone
                const upright = dist(a, b) < 1;
                const words = s.text ?? fmtLength(upright && s.elevationB !== undefined ? Math.abs(s.elevationB - (s.elevation ?? 0)) : length);
                const text = upright && s.elevationB !== undefined ? `↕ ${words}` : words;
                const r = upright ? {svg: '', at: a, angle: 0, width: textWidth(text, 12)} : dimensionSvg(a, b, (s.offset ?? 0) * v.scale, text, cls);
                if (s.editable && s.id) {
                    const k = upright ? {x: 0, y: 0} : mul(leftOf(norm(sub(b, a))), (s.offset ?? 0) * v.scale);
                    drawn.set(s.id, {svg: r.svg, text, cls});
                    if (s.pair) pairs.set(s.pair.id, {text: s.pair.text, w: textWidth(s.pair.text, 12) + 14});
                    chips.push({
                        id: s.id, a: add(a, k), b: add(b, k), at: r.at, angle: r.angle, w: r.width + 14, h: 21, rank: s.lit ? 0 : s.rank ?? 0,
                        ...(s.elevationB !== undefined ? {upright: true} : {}), ...(s.pair ? {pair: s.pair.id} : {}),
                    });
                } else {
                    below += r.svg;
                    above += dimensionText(r.at, r.angle, text, cls);
                }
                break;
            }
            case 'handle': {
                const at = stood.get(s.id);
                if (!at) break;
                const {x, y} = at.p, a = s.angle ?? 0, on = hot === s.id ? ' hot' : '';
                const inner = s.shape === 'corner' ? '<rect x="-5" y="-5" width="10" height="10" rx="2"/>'
                    : s.shape === 'edge' ? '<rect x="-9" y="-3.5" width="18" height="7" rx="3.5"/>'
                    : s.shape === 'rotate' ? '<circle r="7"/><path class="glyph" d="M3.2 -1.4A3.5 3.5 0 1 0 3.4 1M3.6 -3.8V-1.2H1"/>'
                    : s.shape === 'height' ? '<circle r="7"/><path class="glyph" d="M0 -4V4M-2.2 -1.8L0 -4L2.2 -1.8M-2.2 1.8L0 4L2.2 1.8"/>'
                    : s.shape === 'plug' ? '<circle r="9"/><path class="glyph" d="M-3.2 0h-2.3M0.8 -3.2h-2.2a1.8 1.8 0 0 0 -1.8 1.8v2.8a1.8 1.8 0 0 0 1.8 1.8h2.2zM0.8 -1.6h3.2M0.8 1.6h3.2"/>'
                    : s.shape === 'gate' ? '<circle r="10"/><path class="glyph" d="M-3 -3.8A5 5 0 1 0 3 -3.8M0 -6V-0.5"/>'
                    : '<circle r="8"/><path class="glyph" d="M-4.5 0H4.5M0 -4.5V4.5"/>';
                above += `<g class="o-handle ${cls}${on}${s.shape === 'gate' && s.on ? ' open' : ''}" data-handle="${esc(s.id)}" transform="translate(${n2(x)} ${n2(y)}) rotate(${n2(a)})">${inner}</g>`;
                targets.push({
                    id: s.id, p: {x, y}, rx: 11, ry: 11, angle: 0, ...(at.middle ? {middle: at.middle} : {}), ...(s.title ? {title: s.title} : {}),
                    // an edge handle lies along its edge and is pulled square to it
                    cursor: s.shape === 'edge' ? resizeCursor(a + 90) : s.shape === 'rotate' ? 'grab' : s.shape === 'height' ? 'ns-resize' : s.shape === 'plug' || s.shape === 'gate' ? 'pointer' : 'move',
                });
            }
        }
    }
    const lit = new Set(shapes.flatMap(s => s.type === 'dimension' && s.lit && s.id ? [s.id] : []));
    const {placed, waiting} = placeChips(chips, {
        body, taken, pointer: view.pointer ?? null, before: view.before ?? [],
        pairs: new Map([...pairs].map(([k, x]) => [k, x.w])), size: view.size,
    });
    for (const c of placed) {
        const {cls, text} = drawn.get(c.of[0]!)!, words = c.pair ? pairs.get(c.pair)!.text : text, on = hot === c.id || c.of.some(k => lit.has(k)) ? ' hot' : '';
        if (!c.pair) below += drawn.get(c.id)!.svg;
        above += `<g class="o-button ${cls}${on}" data-handle="${esc(c.id)}" transform="translate(${n2(c.p.x)} ${n2(c.p.y)}) rotate(${n2(c.angle)})"><rect x="${n2(-c.w / 2)}" y="-10" width="${n2(c.w)}" height="20" rx="4"/><text y="4" font-size="12">${esc(words)}</text></g>`;
        targets.push({id: c.id, p: c.p, cursor: 'pointer', rx: c.w / 2, ry: 12, angle: c.angle});
    }
    return {svg: below + above, targets, chips: placed, waiting};
}

/** The nearest target under a screen point; `extra` widens them for fingers. */
export function targetAt(targets: readonly Target[], p: Pt, extra = 0): Target | null {
    let best: Target | null = null, bestD = Infinity;
    for (const t of targets) {
        const w = (-t.angle * Math.PI) / 180, dx = p.x - t.p.x, dy = p.y - t.p.y;
        const x = Math.abs(dx * Math.cos(w) - dy * Math.sin(w)), y = Math.abs(dx * Math.sin(w) + dy * Math.cos(w));
        if (x > t.rx + extra || y > t.ry + extra || meansMiddle(p, t.p, t.middle)) continue;
        const d = Math.hypot(dx, dy);
        if (d < bestD) { best = t; bestD = d; }
    }
    return best;
}

/** Does something to press cover this point's surroundings (half width and height)? */
export const covered = (targets: readonly Target[], p: Pt, w: number, h: number): boolean =>
    targets.some(t => meet(boxAround(t.p, t.angle, 2 * t.rx, 2 * t.ry), {x0: p.x - w, y0: p.y - h, x1: p.x + w, y1: p.y + h}));
