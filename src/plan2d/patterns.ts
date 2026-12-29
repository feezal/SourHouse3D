// The joints of a floor as a faint hatching at real scale: planks, herringbone, tiles, pavers.
import {finishParams} from '../materials/index.ts';
import type {Finish} from '../model/types.ts';
import {n} from './svg.ts';

export interface Laying {
    id: string;
    /** one repeat, metres */
    w: number;
    h: number;
    rotation: number;
    d: string;
    /** the narrowest distance of its lines: too fine at a small scale, it is left out */
    pitch: number; /** in the garden: not a floor's joints */ outside?: true; /** a sign for what grows or flows there, no joints */ sign?: true }

const known = new WeakMap<Finish, Laying | null>();
export function layingOf(f: Finish): Laying | null {
    let l = known.get(f);
    if (l === undefined) known.set(f, (l = build(f)));
    return l;
}

const num = (v: unknown, or: number): number => (typeof v === 'number' && v > 0 ? v : or);

function build(f: Finish): Laying | null {
    const p = finishParams(f), rotation = f.rotation ?? 0;
    const sign = (w: number, h: number, d: string, pitch: number): Laying => ({...make(w, h, d, pitch), sign: true});
    const make = (w: number, h: number, d: string, pitch: number, turn = 0): Laying => {
        const key = [f.material, w, h, d.length, rotation + turn, String(p.pattern ?? p.bond ?? '')].join('_');
        return {id: `lay-${key.replace(/[^\w-]/g, '-')}`, w, h, rotation: rotation + turn, d, pitch};
    };
    /** rows of pieces a × b, each row shifted by a share of a */
    const rows = (a: number, b: number, shifts: number[], turn = 0): Laying => {
        const h = b * shifts.length;
        let d = '';
        shifts.forEach((s, i) => { d += `M0 ${n(i * b)}H${n(a)}M${n(s * a)} ${n(i * b)}V${n((i + 1) * b)}`; });
        return make(a, h, d, Math.min(a, b), turn);
    };
    /** blocks a long, b wide, laid at right angles: drawn on a square that repeats, seen at 45° */
    const herringbone = (a: number, b: number): Laying => {
        const k = Math.max(2, Math.round(a / b)), l = k * b, W = 2 * l;
        let d = '';
        // in cells of b × b the row decides where a lying block starts, the column where a standing one does
        for (let i = -k; i < 3 * k; i++) for (const j of [-W, 0, W]) {
            const x = i * b + j, y = i * b;
            d += `M${n(x)} ${n(y)}h${n(l)}v${n(b)}h${n(-l)}ZM${n(x + l)} ${n(y + b - l)}h${n(b)}v${n(l)}h${n(-b)}Z`;
        }
        return make(W, W, d, b, 45);
    };
    const pattern = String(p.pattern ?? '');
    switch (f.material) {
        case 'parquet': case 'laminate': case 'vinyl': case 'decking': case 'tiles-wood': {
            const b = num(p.width, 0.18), a = num(p.length ?? p.height, 1.2);
            const long = Math.max(a, b), narrow = Math.min(a, b);
            if (pattern === 'herringbone' || pattern === 'chevron' || p.format === 'herringbone') return herringbone(long, narrow);
            if (pattern === 'mosaic' || pattern === 'basket') return rows(long, long, [0]);
            if (pattern === 'english') return rows(long, narrow, [0, 0.5]);
            return rows(long, narrow, [0, 0.38, 0.76, 0.21, 0.59]);
        }
    }
    if (f.material.startsWith('tiles-') || f.material.startsWith('paving-') || ['terracotta', 'flagstones', 'cobbles'].includes(f.material)) {
        const a = num(p.width ?? p.size ?? p.length, 0.6), b = num(p.height ?? p.length ?? p.width ?? p.size, 0.4);
        if (p.format === 'herringbone' || pattern === 'herringbone') return herringbone(Math.max(a, b), Math.min(a, b));
        if (p.bond === 'diagonal') return rows(a, b, [0], 45);
        if (p.bond === 'third') return rows(a, b, [0, 1 / 3, 2 / 3]);
        if (p.bond === 'half' || p.bond === 'wild' || pattern === 'half' || f.material === 'cobbles' || f.material === 'paving-clinker') return rows(a, b, [0, 0.5]);
        return rows(a, b, [0]);
    }
    const tuft = (x: number, y: number, k: number): string => `M${n(x)} ${n(y)}v${n(-k)}M${n(x - 0.35 * k)} ${n(y)}l${n(-0.3 * k)} ${n(-0.7 * k)}M${n(x + 0.35 * k)} ${n(y)}l${n(0.3 * k)} ${n(-0.7 * k)}`;
    const ring = (x: number, y: number, r: number): string => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0`;
    // a lawn is mown: few and small; a meadow stands high and flowers
    if (f.material === 'grass') return sign(1.8, 1.8, tuft(0.4, 0.5, 0.14) + tuft(1.3, 1.4, 0.14), 0.32);
    if (f.material === 'meadow') return sign(1.4, 1.4, tuft(0.3, 0.5, 0.26) + tuft(1, 1.2, 0.26) + ring(0.95, 0.42, 0.06) + ring(0.32, 1.05, 0.06), 0.32);
    if (f.material === 'soil' || f.material === 'bark-mulch') return sign(0.9, 0.9, 'M.1 .2h.14M.55 .1h.1M.35 .45h.14M.75 .5h.1M.12 .75h.1M.55 .8h.14', 0.3);
    if (f.material === 'water') return sign(1.4, 0.9, 'M.1 .3q.15 -.14 .3 0t.3 0M.8 .75q.15 -.14 .3 0t.3 0M-.6 .75q.15 -.14 .3 0t.3 0', 0.32);
    if (f.material === 'flower-bed' || f.material === 'foliage') {
        // blossoms and bushes from above
        const at = [[0.2, 0.22, 0.13], [0.62, 0.15, 0.08], [0.95, 0.35, 0.15], [0.48, 0.55, 0.11], [0.15, 0.8, 0.09], [0.78, 0.85, 0.14], [0.42, 1, 0.07], [1.02, 1.02, 0.06]];
        return sign(1.15, 1.15, at.map(([x, y, r]) => `M${n(x! - r!)} ${n(y!)}a${r} ${r} 0 1 0 ${n(2 * r!)} 0a${r} ${r} 0 1 0 ${n(-2 * r!)} 0`).join(''), 0.15);
    }
    if (f.material === 'gravel') return sign(0.5, 0.5, 'M.05 .08h.02M.21 .04h.02M.38 .11h.02M.12 .22h.02M.3 .27h.02M.45 .3h.02M.04 .39h.02M.2 .44h.02M.36 .42h.02', 0.15);
    return null;
}

/** below this many pixels between its lines the garden's sign is drawn larger instead of left out */
const READABLE = 6;
/** The pattern elements for a drawing at `scale` pixels per metre; `hair` = the line width in metres, `strength` that of the joints indoors. */
export function layingDefs(list: readonly Laying[], scale: number, hair: number, ink: {joint: string; slab: string; symbol: string}, strength = 1): string {
    return list.map(l => {
        const px = l.pitch * scale;
        // in steps of two, so that zooming does not make it crawl
        const k = l.outside && px < READABLE ? 2 ** Math.ceil(Math.log2(READABLE / px)) : 1;
        const seen = l.outside ? 1 : Math.min(1, Math.max(0, (px - 4) / 6)) * strength;
        return `<pattern id="${l.id}" patternUnits="userSpaceOnUse" width="${n(l.w)}" height="${n(l.h)}" patternTransform="rotate(${n(l.rotation)})${k > 1 ? ` scale(${k})` : ''}">${
            seen > 0 ? `<path style="vector-effect:none;fill:none;stroke-linecap:round;stroke:${l.sign ? ink.symbol : l.outside ? ink.slab : ink.joint};stroke-width:${(hair / k * (l.outside ? 1.3 : 1)).toFixed(5)};stroke-opacity:${seen.toFixed(2)}" d="${l.d}"/>` : ''}</pattern>`;
    }).join('');
}
