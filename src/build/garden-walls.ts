// Garden walls as bodies. Stones are laid course by course by this code: each is a face of its own that stands out of the wall a little, with its
// edges drawn in, so that light and shadow make the joints. Only what is out of the ground is built. About 120 to 260 triangles a square metre.
import type {Barrier, Finish} from '../model/types.ts';
import {MeshBuilder, norm3, type V3} from '../geom/mesh.ts';
import {wallBatter, wallCap, wallStyle, wallThickness, type WallStyle} from '../geom/garden-walls.ts';
import {stationAt, type WallRun} from '../geom/wall-profile.ts';
import {leftOf} from '../geom/vec.ts';
import {capFinishOf, WALL_FINISH} from '../geom/garden-looks.ts';
import {random} from '../catalog/kit/plants.ts';
import type {Part} from './types.ts';

interface Laying {
    /** least and most height of a course and length of a stone; equal: cut stones */
    course: [number, number]; long: [number, number];
    joint: number;
    /** how far a stone stands out of its edges, and by how much its corners are off */
    out: number; wild: number;
    /** how deep the joint is */
    deep: number;
}
const LAYING: Partial<Record<WallStyle, Laying>> = {
    dry: {course: [0.09, 0.19], long: [0.16, 0.48], joint: 0.008, out: 0.022, wild: 0.012, deep: 0.035},
    natural: {course: [0.13, 0.24], long: [0.18, 0.5], joint: 0.016, out: 0.014, wild: 0.008, deep: 0.008},
    blocks: {course: [0.2, 0.2], long: [0.4, 0.4], joint: 0.004, out: 0.004, wild: 0, deep: 0.006},
    gabion: {course: [0.1, 0.17], long: [0.11, 0.26], joint: 0.004, out: 0.03, wild: 0.022, deep: 0.05},
    sleepers: {course: [0.2, 0.2], long: [2.4, 2.4], joint: 0.004, out: 0.006, wild: 0, deep: 0.008},
    panels: {course: [9, 9], long: [1, 1], joint: 0.006, out: 0.004, wild: 0, deep: 0.01},
};
const CAPS = {none: 0, rough: 0.08, stone: 0.05, brick: 0.115, wood: 0.045} as const, OVER = {none: 0, rough: 0.005, stone: 0.03, brick: 0.015, wood: 0.02} as const;
/** of the wall under the ground, so that no gap is seen */
const SUNK = 0.25;
const TONES = [1, 0.88, 1.1];

const STEEL: Finish = {material: 'metal-painted', color: '#8b8f90'};
const toned = (f: Finish, k: number): Finish => {
    if (!f.color || k === 1) return f;
    const v = parseInt(f.color.slice(1), 16);
    return {...f, color: `#${[16, 8, 0].map(s => Math.min(255, Math.round(((v >> s) & 255) * k)).toString(16).padStart(2, '0')).join('')}`};
};
/** A stone is no piece of masonry: it has the colour of that wall, and no joints. */
const stoneOf = (f: Finish): Finish => (f.material === 'stone-wall' ? {material: 'plaster', color: f.color ?? '#a49a88', params: {structure: 'rough', grain: 0.006}} : f);

/** A face of the wall: x along it, y up; where that is in space, and which way it looks. */
interface Face { at(x: number, y: number, out: number): V3; normal: V3; from(y: number): number; to(y: number): number; top(x: number): number; ground(x: number): number; /** x grows to the right as one looks at it */ right: boolean }

export function gardenWallParts(b: Barrier, runs: readonly WallRun[]): Part[] {
    const style = wallStyle(b), half = wallThickness(b) / 2, batter = wallBatter(b), kind = wallCap(b), cap = CAPS[kind], laying = LAYING[style], own = b.finish ?? WALL_FINISH[style];
    const slots = new Map<string, MeshBuilder>(), slot = (id: string): MeshBuilder => { let m = slots.get(id); if (!m) slots.set(id, m = new MeshBuilder()); return m; };
    const area = runs.reduce((s, r) => s + r.length * b.height, 0), coarse = Math.max(1, Math.sqrt(area / 90)), r = random(17 + runs.length * 5);
    const quad = (m: MeshBuilder, p: readonly V3[], normal: V3, uvOrigin: V3): void => m.polygon(p, {normal, uvOrigin});

    /** one stone: its edges lie back in the joint, its face stands out */
    const stone = (m: MeshBuilder, f: Face, c: readonly [number, number][], l: Laying, flat = false): void => {
        const by = l.wild ? 0.6 + 0.8 * r() : 1, w = Math.min(Math.abs(c[1]![0] - c[0]![0]), Math.abs(c[2]![0] - c[3]![0])), h = Math.min(Math.abs(c[2]![1] - c[1]![1]), Math.abs(c[3]![1] - c[0]![1]));
        const inset = Math.min(0.25 * Math.min(w, h), l.wild ? 0.018 + 0.5 * l.out : l.out * 1.4), out = flat ? l.out * 0.3 : l.out * by;
        const order = f.right ? [0, 1, 2, 3] : [3, 2, 1, 0], n = f.normal, axis: V3 = norm3([f.at(1, 0, 0)[0] - f.at(0, 0, 0)[0], 0, f.at(1, 0, 0)[2] - f.at(0, 0, 0)[2]]), up: V3 = Math.abs(n[1]) > 0.7 ? norm3([f.at(0, 1, 0)[0] - f.at(0, 0, 0)[0], 0, f.at(0, 1, 0)[2] - f.at(0, 0, 0)[2]]) : [0, 1, 0];
        const ring = (k: number, d: number, lean: number): number[] => order.map(i => {
            const [x, y] = c[i]!, sx = i === 1 || i === 2 ? 1 : -1, sy = i > 1 ? 1 : -1, X = x - sx * k, Y = y - sy * k;
            return m.vertex(f.at(X, Y, d), norm3([n[0] + (axis[0] * sx + up[0] * sy) * lean, n[1] + up[1] * sy * lean, n[2] + (axis[2] * sx + up[2] * sy) * lean]), w >= h ? X : Y, w >= h ? Y : X);
        });
        const a = ring(0, -l.deep, 1.1), e = ring(inset * 0.25, out * 0.35, 0.75), t = ring(inset, out, 0.12);
        for (const [p, q] of [[a, e], [e, t]] as const) for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; m.triangle(p[i]!, p[j]!, q[j]!); m.triangle(p[i]!, q[j]!, q[i]!); }
        if (l.wild) {
            const p = 0.3 + 0.4 * r(), q = 0.3 + 0.4 * r(), between = (i: 0 | 1): number => (c[0]![i] * (1 - p) + c[1]![i] * p) * (1 - q) + (c[3]![i] * (1 - p) + c[2]![i] * p) * q, x = between(0), y = between(1), k = m.vertex(f.at(x, y, out * 1.25), n, w >= h ? x : y, w >= h ? y : x);
            for (let i = 0; i < 4; i++) m.triangle(t[i]!, t[(i + 1) % 4]!, k);
        } else { m.triangle(t[0]!, t[1]!, t[2]!); m.triangle(t[0]!, t[2]!, t[3]!); }
    };
    // all faces of a wall have the same courses, or they would not meet at its corners
    const courses: number[] = [0];
    if (laying) for (const q = random(41); courses.at(-1)! < 12;) courses.push(courses.at(-1)! + (laying.course[0] + (laying.course[1] - laying.course[0]) * q()) * (laying.wild ? coarse : 1));
    // and they lie level, also where the top goes down with the slope
    const from = Math.max(...runs.flatMap(r => r.stations.map(s => s.top))) - cap;
    const lay = (f: Face, l: Laying, tones: number, low: number, high: number): void => {
        const steel = style === 'gabion';
        for (let j = 0; j + 1 < courses.length; j++) {
            const v0 = courses[j]!, v1 = courses[j + 1]!, [x0, x1] = [f.from(from - v1), f.to(from - v1)];
            if (from - v0 < low - 0.02) break;
            if (from - v1 > high) continue;
            // no upright joint over another: each course begins with a piece of another length
            const cut = l.long[0] === l.long[1];
            for (let x = x0, k = 0; x < x1 - 1e-3; k++) {
                let w = cut ? l.long[0] * (k || j % 2 === 0 || style === 'panels' ? 1 : 0.5) : (l.long[0] + (l.long[1] - l.long[0]) * r()) * coarse;
                if (x1 - x - w < (cut ? 0.06 : l.long[0] * 0.7)) w = x1 - x;
                const a = x, e = x + w, g = l.joint / 2, whole = f.top(a) >= from - v0 && f.top(e) >= from - v0, off = (): number => (l.wild && whole ? (r() - 0.5) * l.wild : 0);
                x = e;
                const y = (at: number, v: number): number => Math.min(f.top(at), from - v);
                if (y(a, v0) < f.ground(a) - 0.02 && y(e, v0) < f.ground(e) - 0.02) continue;
                // the top cuts it off
                if (Math.max(y(a, v0) - y(a, v1), y(e, v0) - y(e, v1)) < 0.012) continue;
                const lo = (at: number): number => y(at, v1) + Math.min(g, (y(at, v0) - y(at, v1)) * 0.2), hi = (at: number): number => Math.max(lo(at) + 0.002, y(at, v0) - g);
                const left = a === x0 ? [f.from(lo(a)), f.from(hi(a))] : [a + g + off(), a + g + off()], right = e >= x1 - 1e-6 ? [f.to(lo(e)), f.to(hi(e))] : [e - g + off(), e - g + off()];
                stone(slot(tones > 1 ? `stone${Math.floor(r() * tones)}` : 'stone0'), f, [[left[0]!, lo(a) + off()], [right[0]!, lo(e) + off()], [right[1]!, hi(e) + off()], [left[1]!, hi(a) + off()]], l);
            }
        }
        if (steel) cage(f);
    };
    /** the basket of a gabion: wires a hand apart */
    const cage = (f: Face): void => {
        const m = slot('steel'), x0 = f.from(0), x1 = f.to(0), n = Math.max(1, Math.round((x1 - x0) / 0.1)), t = 0.0025, o = 0.034;
        const wire = (a: V3, c: V3, side: V3): void => {
            const at = (p: V3, k: number, d: number): V3 => [p[0] + side[0] * k + f.normal[0] * d, p[1] + side[1] * k + f.normal[1] * d, p[2] + side[2] * k + f.normal[2] * d];
            quad(m, [at(a, -t, -t), at(c, -t, -t), at(c, 0, t), at(a, 0, t)], norm3([f.normal[0] - side[0], f.normal[1] - side[1], f.normal[2] - side[2]]), a);
            quad(m, [at(a, t, -t), at(c, t, -t), at(c, 0, t), at(a, 0, t)], norm3([f.normal[0] + side[0], f.normal[1] + side[1], f.normal[2] + side[2]]), a);
        };
        const along: V3 = norm3([f.at(1, 0, 0)[0] - f.at(0, 0, 0)[0], 0, f.at(1, 0, 0)[2] - f.at(0, 0, 0)[2]]);
        for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n; wire(f.at(x, f.ground(x) - 0.05, o), f.at(x, f.top(x), o), along); }
        for (let v = 0; v < 6; v += 0.1) {
            let any = false;
            const k = Math.max(1, Math.ceil((x1 - x0) / 1));
            for (let i = 0; i < k; i++) { const a = x0 + ((x1 - x0) * i) / k, c = x0 + ((x1 - x0) * (i + 1)) / k; if (f.top(a) - v < f.ground(a) && f.top(c) - v < f.ground(c)) continue; any = true; wire(f.at(a, f.top(a) - v, o), f.at(c, f.top(c) - v, o), [0, 1, 0]); }
            if (!any) break;
        }
    };

    for (const run of runs) {
        const {a, u} = run, v = leftOf(u), s0 = run.stations[0]!.s, s1 = run.stations.at(-1)!.s, mean = (k: 'left' | 'right'): number => run.stations.reduce((m, s) => m + s[k], 0) / run.stations.length;
        const foot = {left: Math.min(...run.stations.map(s => s.left)), right: Math.min(...run.stations.map(s => s.right))}, higher = mean('left') - mean('right');
        // it leans against the earth; free on both sides it gets thinner from both
        const lean = {left: higher > 0.2 ? 0 : batter, right: higher < -0.2 ? 0 : batter};
        const reach = (side: 1 | -1, y: number): number => { const k = side > 0 ? 'left' : 'right'; return side * Math.max(half * 0.35, half - lean[k] * Math.max(0, y - foot[k])); };
        const P = (s: number, o: number, y: number): V3 => [a.x + u.x * s + v.x * o, y, a.y + u.y * s + v.y * o];
        const S0 = (o: number): number => s0 + run.start * o, S1 = (o: number): number => s1 + run.end * o, top = (s: number): number => stationAt(run, s).top - cap;
        const body = slot(laying ? 'body' : 'stone0'), back = laying?.deep ?? 0, origin = P(0, 0, 0), ss = run.stations.map(s => s.s);
        if (style === 'palisade') {
            const n = Math.max(1, Math.round((s1 - s0) / (2 * half + 0.004))), N = 10;
            for (let i = 0; i < n; i++) {
                const s = s0 + ((i + 0.5) * (s1 - s0)) / n, st = stationAt(run, s), y1 = st.top - 0.015 * r(), y0 = Math.min(st.left, st.right) - SUNK, m = slot(`stone${i % 3}`), q = (s1 - s0) / n / 2 - 0.002;
                const ring = (rad: number, y: number, up: number): number[] => Array.from({length: N + 1}, (_, k) => { const w = (2 * Math.PI * k) / N, x = Math.cos(w), z = Math.sin(w); return m.vertex([P(s, 0, 0)[0] + x * rad, y, P(s, 0, 0)[2] + z * rad], norm3([x * (1 - up), up, z * (1 - up)]), (w * q), y); });
                const rings = [ring(q, y0, 0), ring(q, y1 - 0.012, 0), ring(q - 0.01, y1, 0.8)], c = m.vertex([P(s, 0, 0)[0], y1 + 0.002, P(s, 0, 0)[2]], [0, 1, 0], 0, 0);
                for (let j = 0; j < 2; j++) for (let k = 0; k < N; k++) { const [p, e] = [rings[j]!, rings[j + 1]!]; m.triangle(p[k]!, e[k]!, e[k + 1]!); m.triangle(p[k]!, e[k + 1]!, p[k + 1]!); }
                for (let k = 0; k < N; k++) m.triangle(rings[2]![k]!, c, rings[2]![k + 1]!);
            }
            continue;
        }
        // the body: what one sees of a smooth wall, and in the joints of the others
        for (const side of [1, -1] as const) {
            const k = side > 0 ? 'left' : 'right', n: V3 = norm3([v.x * side, lean[k], v.y * side]);
            for (let i = 0; i + 1 < ss.length; i++) {
                const o0 = reach(side, foot[k]) - side * back, edge = (s: number, last: boolean, o: number): number => (i === 0 && !last ? S0(o) : last && i + 2 === ss.length ? S1(o) : s);
                const low = [stationAt(run, ss[i]!)[k] - SUNK, stationAt(run, ss[i + 1]!)[k] - SUNK], high = [top(ss[i]!), top(ss[i + 1]!)], o1 = [reach(side, high[0]!) - side * back, reach(side, high[1]!) - side * back];
                if (high[0]! - low[0]! < 0.01 && high[1]! - low[1]! < 0.01) continue;
                quad(body, [P(edge(ss[i]!, false, o0), o0, low[0]!), P(edge(ss[i + 1]!, true, o0), o0, low[1]!), P(edge(ss[i + 1]!, true, o1[1]!), o1[1]!, high[1]!), P(edge(ss[i]!, false, o1[0]!), o1[0]!, high[0]!)], n, origin);
            }
            const face: Face = {
                right: side < 0, normal: n, at: (x, y, out) => { const o = reach(side, y); return P(x, o + side * out, y); }, top, ground: s => stationAt(run, s)[k],
                from: y => S0(reach(side, y)), to: y => S1(reach(side, y)),
            };
            if (laying) lay(face, laying, laying.wild ? 3 : style === 'panels' ? 1 : 2, foot[k], Math.max(...ss.map(top)));
        }
        // its ends, where nothing goes on
        for (const end of [0, 1] as const) if (run.free[end]) {
            const s = end ? s1 : s0, dir = end ? 1 : -1, st = run.stations.at(end ? -1 : 0)!, low = Math.min(st.left, st.right), n: V3 = [u.x * dir, 0, u.y * dir], t = top(s), y0 = low - SUNK;
            quad(body, [P(s - dir * back, reach(1, y0), y0), P(s - dir * back, reach(-1, y0), y0), P(s - dir * back, reach(-1, t), t), P(s - dir * back, reach(1, t), t)], n, origin);
            if (laying) lay({right: end === 1, normal: n, at: (x, y, out) => P(s + dir * out, x, y), top: () => t, ground: () => low, from: y => reach(-1, y), to: y => reach(1, y)}, laying, laying.wild ? 3 : 2, low, t);
        }
        // the top: closed, and what lies on it
        const marks = (every: number, wild: number): number[] => { const n = Math.max(1, Math.round((s1 - s0) / every)), out = [0]; for (let i = 1; i < n; i++) out.push((i + (r() - 0.5) * wild) / n); return [...out, 1]; };
        for (let i = 0; i + 1 < ss.length; i++) {
            const c = ([[i, 1], [i + 1, 1], [i + 1, -1], [i, -1]] as const).map(([j, side]): V3 => { const y = top(ss[j]!), o = reach(side, y) - side * (cap ? 0 : back * 0.5); return P(j === 0 ? S0(o) : j === ss.length - 1 ? S1(o) : ss[j]!, o, y - (laying?.wild && !cap ? 0.02 : 0)); });
            quad(body, c, norm3([0, 1, 0]), origin);
        }
        if (!cap && laying && (laying.wild || style === 'blocks' || style === 'sleepers')) {
            const one = style === 'sleepers' || style === 'blocks', l = {...laying, deep: 0.02};
            const ts = marks(one ? laying.long[0] : 0.16 * coarse, one ? 0 : 0.5), rows = one ? 1 : Math.max(1, Math.round((2 * half) / 0.15));
            for (let i = 0; i + 1 < ts.length; i++) for (let j = 0; j < rows; j++) {
                const at = (t: number, k: number): [number, number] => { const o = reach(-1, top(s0)) + (reach(1, top(s0)) - reach(-1, top(s0))) * k; return [t <= 0 ? S0(o) : t >= 1 ? S1(o) : Math.min(S1(o), Math.max(S0(o), s0 + (s1 - s0) * t)), o]; };
                const c = [at(ts[i]!, j / rows), at(ts[i + 1]!, j / rows), at(ts[i + 1]!, (j + 1) / rows), at(ts[i]!, (j + 1) / rows)] as [number, number][];
                // in a corner, where a stone would come to a point
                if (Math.min(c[1]![0] - c[0]![0], c[2]![0] - c[3]![0]) < 0.08) { if (Math.max(c[1]![0] - c[0]![0], c[2]![0] - c[3]![0]) > 0.02) quad(slot(`stone${i % 3}`), c.map(([x, o]) => P(x, o, top(x) + 0.004)), [0, 1, 0], origin); continue; }
                stone(slot(`stone${Math.floor(r() * 3)}`), {right: true, normal: [0, 1, 0], at: (x, o, out) => P(x, o, top(x) + out), top: () => 0, ground: () => 0, from: () => 0, to: () => 0}, c, l, true);
            }
            if (style === 'gabion') cage({right: true, normal: [0, 1, 0], at: (x, y, out) => P(x, y - 50, top(x) + out * 0.9), top: () => 50 + half, ground: () => 50 - half, from: () => s0, to: () => s1});
        }
        if (cap) {
            const over = OVER[kind], every = {rough: 0.42, stone: 1, brick: 0.083, wood: 3}[kind as 'rough'], strips = kind === 'wood' ? Math.max(1, Math.round((2 * half) / 0.13)) : 1, ts = marks(every * (kind === 'rough' ? coarse : 1), kind === 'rough' ? 0.7 : 0);
            for (let i = 0; i + 1 < ts.length; i++) for (let j = 0; j < strips; j++) {
                const wide = [reach(-1, top(s0)) - over, reach(1, top(s0)) + over] as const, o = [wide[0] + ((wide[1] - wide[0]) * j) / strips + (j ? 0.003 : 0), wide[0] + ((wide[1] - wide[0]) * (j + 1)) / strips - (j + 1 < strips ? 0.003 : 0)] as const;
                const g = kind === 'rough' ? 0.005 : kind === 'brick' ? 0.005 : 0.002, e0 = run.free[0] ? over : 0, e1 = run.free[1] ? over : 0;
                // cut straight, but for the two at a corner
                const s = (t: number, off: number): number => { const p = S0(off) - e0, q = S1(off) + e1; return t <= 0 ? p : t >= 1 ? q : Math.min(q, Math.max(p, s0 + (s1 - s0) * t)); };
                const x = [[s(ts[i]!, o[0]) + (i ? g : 0), o[0]], [s(ts[i + 1]!, o[0]) - (i + 2 < ts.length ? g : 0), o[0]], [s(ts[i + 1]!, o[1]) - (i + 2 < ts.length ? g : 0), o[1]], [s(ts[i]!, o[1]) + (i ? g : 0), o[1]]] as [number, number][];
                if (x[1]![0] - x[0]![0] < 0.01 && x[2]![0] - x[3]![0] < 0.01) continue;
                // at a corner one side may come to nothing
                x[1]![0] = Math.max(x[1]![0], x[0]![0]); x[2]![0] = Math.max(x[2]![0], x[3]![0]);
                const uneven = kind === 'rough' ? x.map(() => (r() - 0.5) * 0.018) : [0, 0, 0, 0], bevel = kind === 'rough' ? 0.014 : kind === 'stone' ? 0.006 : 0.003;
                slab(slot(kind === 'rough' ? `stone${Math.floor(r() * 3)}` : kind === 'brick' ? `cap${i % 2}` : 'cap'), x.map(([a, b], k) => { const y = top(Math.min(s1, Math.max(s0, a))); return {low: P(a, b, y), high: P(a, b, y + cap + uneven[k]!)}; }), bevel);
            }
        }
    }
    const finish = (id: string): Finish => {
        const tone = Number(/\d$/.exec(id)?.[0] ?? 0);
        if (id === 'steel') return STEEL;
        if (id.startsWith('cap')) return toned(b.capFinish ?? (kind === 'brick' ? {material: 'plaster', color: own.color ?? '#8a5a45', params: {structure: 'fine', grain: 0.0015}} : capFinishOf(b)), tone ? 0.88 : 1);
        if (id === 'body') return style === 'dry' || style === 'gabion' ? toned(stoneOf(own), 0.62) : style === 'natural' ? {material: 'plaster', color: '#b9b2a4'} : toned(stoneOf(own), 0.7);
        return laying || style === 'palisade' ? toned(stoneOf(own), TONES[tone]!) : own;
    };
    return [...slots].filter(([, m]) => !m.empty).map(([id, m]): Part => ({key: `barrier:${b.id}:${id}`, ref: {kind: 'barrier', id: b.id, part: id}, levelId: b.levelId, role: 'barrier', mesh: m.build(), finish: finish(id)}));
}

/** A slab with four corners seen from above, its upper edges broken. */
export function slab(m: MeshBuilder, c: readonly {low: V3; high: V3}[], bevel: number): void {
    const mid: V3 = [0, 1, 2].map(k => c.reduce((s, p) => s + p.high[k]! / 4, 0)) as unknown as V3, N = c.length;
    const turned = c.reduce((s, p, i) => { const q = c[(i + 1) % N]!; return s + p.high[0] * q.high[2] - q.high[0] * p.high[2]; }, 0) > 0, ring = turned ? c.toReversed() : c;
    const inner = ring.map(({high: h}): V3 => { const d: V3 = [mid[0] - h[0], 0, mid[2] - h[2]], l = Math.hypot(d[0], d[2]) || 1; return [h[0] + (d[0] / l) * bevel * 1.4, h[1], h[2] + (d[2] / l) * bevel * 1.4]; });
    const rim = ring.map(({high: h}): V3 => [h[0], h[1] - bevel, h[2]]);
    m.polygon(inner, {normal: [0, 1, 0], uvOrigin: ring[0]!.low});
    for (let i = 0; i < N; i++) {
        const j = (i + 1) % N, a = ring[i]!, b = ring[j]!, ex = b.low[0] - a.low[0], ez = b.low[2] - a.low[2], n = norm3([-ez, 0, ex]);
        m.polygon([a.low, b.low, rim[j]!, rim[i]!], {normal: n, uvOrigin: ring[0]!.low});
        m.polygon([rim[i]!, rim[j]!, inner[j]!, inner[i]!], {normal: norm3([n[0], 1, n[2]]), uvOrigin: ring[0]!.low});
    }
    m.polygon(ring.map(p => p.low), {normal: [0, -1, 0], uvOrigin: ring[0]!.low});
}
