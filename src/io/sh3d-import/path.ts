// SVG path data → polygons. Sweet Home 3D describes stair holes and rounded doors that way, in a unit square with y down.
import type {Pt} from '../../model/types.ts';

const STEPS = 12;

function arc(from: Pt, rx: number, ry: number, turn: number, large: boolean, sweep: boolean, to: Pt): Pt[] {
    if (rx === 0 || ry === 0 || (from.x === to.x && from.y === to.y)) return [to];
    const phi = (turn * Math.PI) / 180, cos = Math.cos(phi), sin = Math.sin(phi);
    const dx = (from.x - to.x) / 2, dy = (from.y - to.y) / 2, x = cos * dx + sin * dy, y = cos * dy - sin * dx;
    let a = Math.abs(rx), b = Math.abs(ry);
    const grow = Math.sqrt((x * x) / (a * a) + (y * y) / (b * b));
    if (grow > 1) { a *= grow; b *= grow; }
    const q = a * a * y * y + b * b * x * x;
    const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (a * a * b * b - q) / q));
    const cx = (k * a * y) / b, cy = (-k * b * x) / a;
    const mx = (from.x + to.x) / 2, my = (from.y + to.y) / 2;
    const start = Math.atan2((y - cy) / b, (x - cx) / a), end = Math.atan2((-y - cy) / b, (-x - cx) / a);
    let by = end - start;
    if (sweep && by < 0) by += 2 * Math.PI;
    if (!sweep && by > 0) by -= 2 * Math.PI;
    return Array.from({length: STEPS}, (_, i) => {
        if (i === STEPS - 1) return to;
        const w = start + (by * (i + 1)) / STEPS, u = a * Math.cos(w), v = b * Math.sin(w);
        return {x: mx + cos * (cx + u) - sin * (cy + v), y: my + sin * (cx + u) + cos * (cy + v)};
    });
}

/** Every closed outline of the path; curves in short steps. What it does not understand ends the path there. */
export function pathPolygons(d: string): Pt[][] {
    const out: Pt[][] = [];
    const tokens = d.match(/[a-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [];
    let i = 0, ring: Pt[] = [], at: Pt = {x: 0, y: 0}, first = at, cmd = '';
    const n = (): number => Number(tokens[i++]);
    const more = (): boolean => i < tokens.length && !/^[a-z]$/i.test(tokens[i]!);
    const done = () => {
        if (ring.length >= 3) out.push(ring);
        ring = [];
    };
    while (i < tokens.length) {
        if (!more()) cmd = tokens[i++]!;
        const rel = cmd === cmd.toLowerCase(), o = rel ? at : {x: 0, y: 0}, up = cmd.toUpperCase();
        const p = (): Pt => ({x: o.x + n(), y: o.y + n()});
        if (up === 'Z') {
            done();
            at = first;
            // numbers right after a Z belong to nothing
            while (more()) i++;
            continue;
        }
        if (!more()) break;
        const from = at;
        if (up === 'M') {
            done();
            at = first = p();
            ring = [at];
            cmd = rel ? 'l' : 'L';
            continue;
        }
        if (ring.length === 0) ring = [at];
        if (up === 'L') ring.push((at = p()));
        else if (up === 'H') ring.push((at = {x: o.x + n(), y: at.y}));
        else if (up === 'V') ring.push((at = {x: at.x, y: o.y + n()}));
        else if (up === 'C' || up === 'Q') {
            const c1 = p(), c2 = up === 'C' ? p() : c1, to = p();
            const f = (a: number, b: number, c: number, e: number, t: number, s: number) =>
                (up === 'Q' ? s * s * a + 2 * s * t * b + t * t * e : s * s * s * a + 3 * s * s * t * b + 3 * s * t * t * c + t * t * t * e);
            for (let k = 1; k <= STEPS; k++) {
                const t = k / STEPS;
                ring.push({x: f(from.x, c1.x, c2.x, to.x, t, 1 - t), y: f(from.y, c1.y, c2.y, to.y, t, 1 - t)});
            }
            at = to;
        } else if (up === 'A') {
            const rx = n(), ry = n(), turn = n(), large = n() !== 0, sweep = n() !== 0, to = p();
            ring.push(...arc(from, rx, ry, turn, large, sweep, to));
            at = to;
        } else break;
        if (!Number.isFinite(at.x + at.y)) return out;
    }
    done();
    return out;
}
