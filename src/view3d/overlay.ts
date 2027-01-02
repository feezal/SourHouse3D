// The tools' overlay over the 3D picture: SVG in screen size, so lines, handles and numbers are as crisp as on the plan.
import {svg, type SVGTemplateResult, nothing} from 'lit';
import {Vector3, type PerspectiveCamera} from 'three';
import {fmtLength} from '../i18n/index.ts';
import {add, centroid, dist, leftOf, lerp, mul, norm, pointInPolygon, rotate, sub} from '../geom/vec.ts';
import type {Pt} from '../model/types.ts';
import {boxAround, hull, isSmall, meansMiddle, placeChips, standHandles, type Chip, type PlacedChip} from '../tools/chips.ts';
import type {OverlayShape} from '../tools/types.ts';

interface S { x: number; y: number }
export interface Target { id: string; x: number; y: number; /** half size to hit */ rx: number; ry: number; button: boolean; /** the middle of the narrow thing it stands beside */ middle?: S; /** how much higher than it is it is drawn */ lift?: number }

export class Projector {
    readonly camera: PerspectiveCamera;
    readonly width: number;
    readonly height: number;
    /** absolute elevation of the current level's floor as shown */
    readonly base: number;
    /** for a thing that is cut while the storeys are lifted apart: how much higher than `base` says what is drawn at an elevation */
    readonly raise: ((elevation: number) => number) | null;
    #near: number;
    constructor(camera: PerspectiveCamera, width: number, height: number, base: number, raise: ((elevation: number) => number) | null = null) {
        this.camera = camera;
        this.width = width;
        this.height = height;
        this.base = base;
        this.raise = raise;
        this.#near = Math.max(0.05, camera.near);
    }
    view(p: Pt, elevation: number): Vector3 {
        return new Vector3(p.x, this.base + elevation + (this.raise?.(elevation) ?? 0), p.y).applyMatrix4(this.camera.matrixWorldInverse);
    }
    screen(v: Vector3): S {
        const q = v.clone().applyMatrix4(this.camera.projectionMatrix);
        return {x: ((q.x + 1) / 2) * this.width, y: ((1 - q.y) / 2) * this.height};
    }
    point(p: Pt, elevation = 0): S | null {
        const v = this.view(p, elevation);
        return v.z > -this.#near ? null : this.screen(v);
    }
    /** A line, cut where it runs behind the eye. */
    line(points: readonly Pt[], elevation = 0, closed = false, heights?: readonly number[]): S[][] {
        const vs = points.map((p, i) => this.view(p, elevation + (heights?.[i] ?? 0)));
        if (closed && vs.length) vs.push(vs[0]!);
        return this.#lines(vs);
    }
    line3(points: readonly {p: Pt; elevation: number}[]): S[][] {
        return this.#lines(points.map(q => this.view(q.p, q.elevation)));
    }
    #lines(vs: Vector3[]): S[][] {
        const out: S[][] = [];
        let run: S[] = [];
        const z = -this.#near;
        for (let i = 0; i + 1 < vs.length; i++) {
            const a = vs[i]!, b = vs[i + 1]!;
            const ina = a.z <= z, inb = b.z <= z;
            if (!ina && !inb) continue;
            const cut = () => a.clone().lerp(b, (z - a.z) / (b.z - a.z));
            if (!run.length) run.push(this.screen(ina ? a : cut()));
            run.push(this.screen(inb ? b : cut()));
            if (!inb) {
                out.push(run);
                run = [];
            }
        }
        if (run.length) out.push(run);
        return out;
    }
    area(points: readonly Pt[], elevation = 0, heights?: readonly number[]): S[] {
        const vs = points.map((p, i) => this.view(p, elevation + (heights?.[i] ?? 0))), z = -this.#near;
        const out: Vector3[] = [];
        vs.forEach((a, i) => {
            const b = vs[(i + 1) % vs.length]!;
            if (a.z <= z) out.push(a);
            if (a.z <= z !== b.z <= z) out.push(a.clone().lerp(b, (z - a.z) / (b.z - a.z)));
        });
        return out.map(v => this.screen(v));
    }
}

const n1 = (v: number): string => Math.max(-9999, Math.min(9999, v)).toFixed(1);
const path = (runs: readonly S[][], close = false): string =>
    runs.map(r => r.map((p, i) => `${i ? 'L' : 'M'}${n1(p.x)} ${n1(p.y)}`).join('') + (close ? 'Z' : '')).join('');

const LABEL_H = 22;
const labelWidth = (text: string): number => Math.max(28, text.length * 6.9 + 14);

export interface OverlayView {
    pointer?: S | null;
    /** what the numbers belong to, heights above the level's floor */
    subject?: {outline: readonly Pt[]; elevation: number; height: number; /** of each point above `elevation` */ heights?: readonly number[]} | null;
    /** the numbers as they stood in the picture before */
    before?: readonly PlacedChip[];
}
/** Everything to draw, and what can be grabbed. */
export function drawOverlay(shapes: readonly OverlayShape[], pr: Projector, hot: string | null, touch: boolean, view: OverlayView = {}):
    {content: SVGTemplateResult[]; targets: Target[]; chips: PlacedChip[]} {
    const chips: Chip[] = [], drawn = new Map<string, {lines: SVGTemplateResult; text: string; style: string}>(), pairs = new Map<string, string>();
    const thing = view.subject;
    const body = thing ? hull([thing.elevation, thing.elevation + thing.height].flatMap(e => thing.outline.flatMap((p, i) => pr.point(p, e + (thing.heights?.[i] ?? 0)) ?? []))) : null;
    const depth = thing ? -pr.view(centroid(thing.outline), thing.elevation + thing.height / 2).z : 0;
    const content: SVGTemplateResult[] = [], late: SVGTemplateResult[] = [], targets: Target[] = [];
    const reach = touch ? 22 : 14;

    const labels: {at: S; text: string; style: string}[] = [];
    const label = (at: S, text: string, style: string) => labels.push({at, text, style});

    // handles in full size would be all one sees of a small thing: smaller ones, beside it, and none on another
    const small = !touch && isSmall(body);
    const stood = new Map(standHandles(shapes.flatMap(s => {
        const p = s.type === 'handle' ? pr.point(s.p, s.elevation ?? 0) : null;
        return s.type === 'handle' && p ? [{id: s.id, p, shape: s.shape}] : [];
    }), body).map(x => [x.of.id, x]));

    for (const s of shapes) {
        const e = s.elevation ?? 0;
        switch (s.type) {
            case 'line': {
                content.push(svg`<path class="line ${s.style} ${s.dash ? 'dash' : ''}" style=${s.width ? `stroke-width:${s.width}px` : nothing} d=${path(pr.line(s.points, e, s.closed, s.heights))}/>`);
                break;
            }
            case 'area': {
                const rings = [s.points, ...(s.holes ?? [])].map((r, i) => pr.area(r, e, i ? undefined : s.heights)).filter(r => r.length > 2);
                content.push(svg`<path class="area ${s.style}" d=${path(rings, true)}/>`);
                break;
            }
            case 'point': {
                const p = pr.point(s.p, e);
                if (!p) break;
                const {x, y} = p;
                late.push(s.mark === 'ring' ? svg`<circle class="mark ring ${s.style}" cx=${n1(x)} cy=${n1(y)} r="6"/>` : s.mark === 'cross' ? svg`<path class="mark open ${s.style}" d="M${n1(x - 5)} ${n1(y - 5)}l10 10m0 -10l-10 10"/>`
                    : s.mark === 'square' ? svg`<rect class="mark ${s.style}" x=${n1(x - 4.5)} y=${n1(y - 4.5)} width="9" height="9"/>`
                        : s.mark === 'triangle' ? svg`<path class="mark ${s.style}" d="M${n1(x)} ${n1(y - 6)}l6 10h-12z"/>`
                            : svg`<circle class="mark ${s.style}" cx=${n1(x)} cy=${n1(y)} r="4.5"/>`);
                break;
            }
            case 'label': {
                const p = pr.point(s.p, e);
                if (p) label(p, s.text, s.style);
                break;
            }
            case 'dimension': {
                const eb = s.elevationB ?? e;
                const flat = dist(s.a, s.b);
                const n = flat > 1e-6 ? leftOf(norm(sub(s.b, s.a))) : {x: 1, y: 0};
                let from = s.a, to = s.b, o = mul(n, s.offset ?? 0);
                if (s.other) {
                    const p = mul(n, s.other.offset), far = (x: Pt, y: Pt, by: Pt) => -pr.view(add(lerp(x, y, 0.5), by), e).z;
                    if (far(s.other.a, s.other.b, p) < far(from, to, o)) [from, to, o] = [s.other.a, s.other.b, p];
                }
                const a = add(from, o), b = add(to, o);
                const runs = pr.line3([{p: a, elevation: e}, {p: b, elevation: eb}]);
                const help = s.offset ? [...pr.line3([{p: from, elevation: e}, {p: a, elevation: e}]), ...pr.line3([{p: to, elevation: eb}, {p: b, elevation: eb}])] : [];
                const r = runs[0];
                if (!r) break;
                const p = r[0]!, q = r.at(-1)!;
                const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
                // ticks as on a building plan, 45° across the line, in screen size
                const dx = ((q.x - p.x) / l) * 5, dy = ((q.y - p.y) / l) * 5;
                const tick = (c: S) => `M${n1(c.x - dx + dy)} ${n1(c.y - dy - dx)}L${n1(c.x + dx - dy)} ${n1(c.y + dy + dx)}`;
                const lines = svg`<path class="dim ${s.style}" d=${path(runs)}/><path class="dim help ${s.style}" d=${path(help)}/><path class="dim tick ${s.style}" d=${tick(p) + tick(q)}/>`;
                const text = s.text ?? fmtLength(Math.hypot(flat, eb - e));
                const mid = pr.point(lerp(a, b, 0.5), (e + eb) / 2);
                if (s.editable && s.id) {
                    if (!mid) break;
                    drawn.set(s.id, {lines, text, style: s.style});
                    if (s.pair) pairs.set(s.pair.id, s.pair.text);
                    chips.push({
                        id: s.id, a: p, b: q, at: mid, angle: 0, w: labelWidth(text), h: LABEL_H, rank: s.lit ? 0 : s.rank ?? 0,
                        ...(s.elevationB !== undefined ? {upright: true} : {}), ...(s.pair ? {pair: s.pair.id} : {}),
                        behind: !s.lit && !!body && body.length > 2 && pointInPolygon(mid, body) && -pr.view(lerp(a, b, 0.5), (e + eb) / 2).z > depth + 0.02,
                    });
                    break;
                }
                content.push(lines);
                if (mid && l > labelWidth(text) * 0.6) label(mid, text, s.style);
                break;
            }
            case 'handle': {
                const at = stood.get(s.id);
                if (!at) break;
                const {p} = at;
                targets.push({id: s.id, x: p.x, y: p.y, rx: small ? 10 : reach, ry: small ? 10 : reach, button: false, ...(pr.raise ? {lift: pr.raise(e)} : {}), ...(at.middle ? {middle: at.middle} : {})});
                late.push(handle(s, p, pr, e, s.id === hot, small ? 0.72 : 1));
                break;
            }
        }
    }
    const lit = new Set(shapes.flatMap(s => s.type === 'dimension' && s.lit && s.id ? [s.id] : []));
    const {placed} = placeChips(chips, {
        body, taken: targets.map(t => boxAround(t, 0, 20, 20)), pointer: view.pointer ?? null, before: view.before ?? [],
        pairs: new Map([...pairs].map(([k, x]) => [k, labelWidth(x)])), size: {w: pr.width, h: pr.height},
    });
    const chip = (p: S, w: number, text: string, cls: string) => {
        const x = Math.round(p.x - w / 2), y = Math.round(p.y - LABEL_H / 2);
        late.push(svg`<g class="label ${cls}"><rect x=${x} y=${y} width=${w} height=${LABEL_H} rx="4"/><text x=${x + w / 2} y=${y + LABEL_H / 2 + 0.5}>${text}</text></g>`);
    };
    const taken = [...targets.map(t => ({x: t.x, y: t.y, w: 12, h: 12})), ...placed.map(c => ({x: c.p.x, y: c.p.y, w: c.w, h: c.h}))];
    for (const c of placed) {
        const one = drawn.get(c.of[0]!)!;
        if (!c.pair) content.push(one.lines);
        chip(c.p, c.w, c.pair ? pairs.get(c.pair)! : one.text, `${one.style} button ${c.id === hot || c.of.some(k => lit.has(k)) ? 'hot' : ''}`);
        targets.push({id: c.id, x: c.p.x, y: c.p.y, rx: c.w / 2 + 2, ry: Math.max(LABEL_H / 2 + 1, reach), button: true});
    }
    // what is only read makes room for the rest, or is left out
    for (const {at, text, style} of labels) {
        const w = labelWidth(text), h = LABEL_H;
        const free = (x: number, y: number) => taken.every(r => Math.abs(r.x - x) >= (r.w + w) / 2 + 2 || Math.abs(r.y - y) >= (r.h + h) / 2 + 2);
        let place: S | null = null;
        for (let ring = 0; ring < 5 && !place; ring++) {
            for (const [dx, dy] of ring ? [[0, -1], [0, 1], [1, 0], [-1, 0], [1, -1], [-1, 1], [1, 1], [-1, -1]] as const : [[0, 0]] as const) {
                const x = at.x + dx * ring * (w * 0.55), y = at.y + dy * ring * (h * 0.65);
                if (free(x, y)) {
                    place = {x, y};
                    break;
                }
            }
        }
        if (!place) continue;
        taken.push({...place, w, h});
        chip(place, w, text, style);
    }
    return {content: [...content, ...late], targets, chips: placed};
}

function handle(s: Extract<OverlayShape, {type: 'handle'}>, p: S, pr: Projector, e: number, hot: boolean, k: number): SVGTemplateResult {
    const cls = `handle ${s.shape} ${s.style} ${hot ? 'hot' : ''}`;
    const title = s.title ? svg`<title>${s.title}</title>` : nothing;
    // which way it goes on the screen
    let turn = 0;
    if (s.shape === 'height') turn = 90;
    else if (s.angle !== undefined) {
        const d = rotate({x: 0.05, y: 0}, s.angle);
        const q = pr.point(add(s.p, d), e);
        if (q) turn = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
    }
    const at = `translate(${n1(p.x)} ${n1(p.y)})${k === 1 ? '' : ` scale(${k})`}`;
    switch (s.shape) {
        case 'corner':
            return svg`<g class=${cls} transform=${at}>${title}<rect x="-6" y="-6" width="12" height="12" rx="2.5"/></g>`;
        case 'rotate':
            return svg`<g class=${cls} transform=${at}>${title}<circle r="9"/><path class="ink" d="M-3.6 -2.6A4.6 4.6 0 1 0 0.6 -4.5M-3.9 -5.4v3h3"/></g>`;
        case 'move':
            return svg`<g class=${cls} transform=${at}>${title}<circle r="10"/><path class="ink" d="M-6 0H6M0 -6V6M-4 -2L-6 0L-4 2M4 -2L6 0L4 2M-2 -4L0 -6L2 -4M-2 4L0 6L2 4"/></g>`;
        case 'gate':
            return svg`<g class="${cls} ${s.on ? 'open' : ''}" transform=${at}>${title}<circle r="12"/><path class="ink" d="M-3.4 -4A5.4 5.4 0 1 0 3.4 -4M0 -6.6V-0.6"/></g>`;
        case 'plug':
            return svg`<g class=${cls} transform=${at}>${title}<circle r="11"/><path class="ink" d="M-3.2 0h-2.3M0.8 -3.2h-2.2a1.8 1.8 0 0 0 -1.8 1.8v2.8a1.8 1.8 0 0 0 1.8 1.8h2.2zM0.8 -1.6h3.2M0.8 1.6h3.2"/></g>`;
        default:
            return svg`<g class=${cls} transform="${at} rotate(${n1(turn)})">${title}<rect x="-11" y="-7" width="22" height="14" rx="7"/><path class="ink" d="M-4.5 -3L-7.5 0L-4.5 3M4.5 -3L7.5 0L4.5 3"/></g>`;
    }
}

/** The handle or number under a screen point; numbers win, then the nearest. */
export function targetAt(targets: readonly Target[], x: number, y: number): Target | null {
    let best: Target | null = null, score = Infinity;
    for (const t of targets) {
        const dx = Math.abs(x - t.x) / t.rx, dy = Math.abs(y - t.y) / t.ry;
        if (dx > 1 || dy > 1 || meansMiddle({x, y}, t, t.middle)) continue;
        const q = (t.button ? 0 : 2) + Math.hypot(dx, dy);
        if (q < score) {
            score = q;
            best = t;
        }
    }
    return best;
}
