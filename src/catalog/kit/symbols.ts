// Plan symbols (see index.ts): SVG path data in metres, x −w/2…w/2, y −d/2 (back) … +d/2 (front).
import type {PlanPath} from '../types.ts';
import type {P2} from './shapes.ts';

const n = (v: number): string => String(Math.round(v * 1e4) / 1e4);

/** `x`, `y` is the middle. */
export function rectPath(x: number, y: number, w: number, d: number, r = 0): string {
    const q = Math.min(r, w / 2, d / 2), [l, t] = [x - w / 2, y - d / 2];
    if (q <= 0) return `M${n(l)} ${n(t)}h${n(w)}v${n(d)}h${n(-w)}z`;
    const a = (dx: number, dy: number) => `a${n(q)} ${n(q)} 0 0 1 ${n(dx)} ${n(dy)}`;
    return `M${n(l + q)} ${n(t)}h${n(w - 2 * q)}${a(q, q)}v${n(d - 2 * q)}${a(-q, q)}h${n(2 * q - w)}${a(-q, -q)}v${n(2 * q - d)}${a(q, -q)}z`;
}
export function ellipsePath(x: number, y: number, rx: number, ry = rx): string {
    return `M${n(x - rx)} ${n(y)}a${n(rx)} ${n(ry)} 0 1 0 ${n(2 * rx)} 0a${n(rx)} ${n(ry)} 0 1 0 ${n(-2 * rx)} 0z`;
}
export const linePath = (...pts: P2[]): string => pts.map((p, i) => `${i ? 'L' : 'M'}${n(p[0])} ${n(p[1])}`).join('');
export const polyPath = (pts: readonly P2[]): string => `${linePath(...pts)}z`;
export function arcPath(x: number, y: number, r: number, from: number, to: number): string {
    const p = (a: number) => `${n(x + r * Math.cos(a * Math.PI / 180))} ${n(y + r * Math.sin(a * Math.PI / 180))}`;
    return `M${p(from)}A${n(r)} ${n(r)} 0 ${Math.abs(to - from) > 180 ? 1 : 0} ${to > from ? 1 : 0} ${p(to)}`;
}

/** Collects the paths of a symbol: `new Plan().body(rectPath(…)).soft(…).line(…).paths` */
export class Plan {
    readonly paths: PlanPath[] = [];
    private add(style: PlanPath['style'], ds: string[]): this {
        for (const d of ds) this.paths.push({d, style});
        return this;
    }
    body(...d: string[]): this { return this.add('body', d); }
    soft(...d: string[]): this { return this.add('soft', d); }
    line(...d: string[]): this { return this.add('line', d); }
    dash(...d: string[]): this { return this.add('dash', d); }
    wet(...d: string[]): this { return this.add('wet', d); }
}
