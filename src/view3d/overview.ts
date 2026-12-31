// From where one sees most of a room: obliquely from above, all of it in the free part of the picture, its floor and its furniture not
// hidden behind walls, cupboards, dormers or trees. Directions and slopes are tried one after the other and the best is taken.
// Pure: the scene says what stands around the room, the view how much of its picture is free. No three.js in here.
import {freeOf, type Edges} from '../geom/free.ts';
import {boundsOf, centroid, leftOf, lerp, nearestOnSegment, norm, pointInPolygon, sub} from '../geom/vec.ts';
import type {Pt} from '../model/types.ts';

/** what is left of a wall that is out of the way; where all are cut, and what is left when they give way only half */
export const LOW = 0.2, CUT = 1.2;
/** How much of a wall of the storey is left, over its floor: of one that hides a room from the camera (`away`), and of the others. */
export function remains(view: 'full' | 'half' | 'auto' | 'cut', away: boolean): number {
    if (view === 'cut') return CUT;
    return !away || view === 'full' ? Infinity : view === 'half' ? CUT : LOW;
}

export interface Eye { x: number; y: number; z: number }
interface Line { a: Pt; b: Pt; thickness: number }

/** On which sides of a wall there are rooms: left and right of the way from a to b. A room behind a short piece of it (a porch at the long side) is no reason to take the whole wall away. */
export function roomsBeside({a, b, thickness}: Line, rooms: readonly (readonly Pt[])[]): {left: boolean; right: boolean} {
    const n = leftOf(norm(sub(b, a))), d = thickness / 2 + 0.12;
    const on = (side: number): boolean => [0.1, 0.3, 0.5, 0.7, 0.9].filter(t => {
        const q = lerp(a, b, t), p = {x: q.x + n.x * d * side, y: q.y + n.y * d * side};
        return rooms.some(r => pointInPolygon(p, r));
    }).length >= 3;
    return {left: on(1), right: on(-1)};
}
/** Does a wall hide a room from somebody who looks down over it? `top`: its height where it is drawn, `away`: it has given way already. */
export function hides({a, b}: Line, beside: () => {left: boolean; right: boolean}, top: number, eye: Eye, away: boolean): boolean {
    // at eye level one looks at the walls, not over them
    if (eye.y < top + (away ? 0.1 : 0.5)) return false;
    const n = leftOf(norm(sub(b, a))), mid = lerp(a, b, 0.5), x = eye.x - mid.x, y = eye.z - mid.y;
    const side = (x * n.x + y * n.y) / (Math.hypot(x, y) || 1);
    // nearly edge on: stay as it is instead of flickering
    if (Math.abs(side) < 0.1) return away;
    return side > 0 ? beside().right : beside().left;
}

/** A box that stands upright: middle, half its breadth and depth, degrees clockwise on the plan, from `z0` to `z1`. */
export interface Block { x: number; y: number; hw: number; hd: number; rotation: number; z0: number; z1: number }
export interface Fence extends Line { z0: number; top: number; /** how high it stands while it does not give way (cut walls: lower than `top`), and when it does */ stands: number; low: number; /** null: it never gives way */ beside: {left: boolean; right: boolean} | null }
export interface Sight {
    outline: readonly Pt[];
    /** parts of it that are no floor: the house in its garden */
    without?: readonly (readonly Pt[])[];
    floor: number;
    /** the eye stays above this: under the ceiling the house closes around it */
    above: number;
    /** of the walls around it so much is to be seen, above the floor */
    height: number;
    walls: readonly Fence[];
    blocks: readonly Block[];
    /** what stands in the room */
    pieces: readonly Block[];
    /** the lawn around a cellar, and where it is dug away */
    ground?: {y: number; open(p: Pt): boolean} | undefined;
}
/** `tan`: of half the angle seen upwards. `free`: what of the picture nothing lies over, −1…1, y upwards. */
export interface Lens { tan: number; aspect: number; free: {left: number; right: number; bottom: number; top: number} }
export interface Overview { eye: Eye; yaw: number; pitch: number; /** how far it is to the middle of the room */ focus: number; /** the middle, on the floor */ target: Eye; /** the shares of floor and furniture that are seen */ seen: number }

const DEG = Math.PI / 180;
const WAYS = 24, SLOPES = [36, 42, 48, 54, 60, 66, 72], EDGE = 0.86;
/** nobody looks at a small room from nearer than this: one also wants to see where it is */
const NEAREST = 5.5;

interface Solid extends Block { cos: number; sin: number }
const solid = (b: Block): Solid => ({...b, cos: Math.cos(b.rotation * DEG), sin: Math.sin(b.rotation * DEG)});
/** Does the way from the eye to a point go through it? Its own skin does not count. */
function between(e: Eye, p: Eye, b: Solid): boolean {
    const ex = e.x - b.x, ez = e.z - b.y, px = p.x - b.x, pz = p.z - b.y;
    let t0 = 0, t1 = 0.998;
    const slab = (from: number, to: number, lo: number, hi: number): boolean => {
        const d = to - from;
        if (Math.abs(d) < 1e-9) return from > lo && from < hi;
        const a = (lo - from) / d, c = (hi - from) / d;
        t0 = Math.max(t0, Math.min(a, c));
        t1 = Math.min(t1, Math.max(a, c));
        return t0 < t1;
    };
    return slab(e.y, p.y, b.z0, b.z1)
        && slab(ex * b.cos + ez * b.sin, px * b.cos + pz * b.sin, -b.hw, b.hw)
        && slab(ez * b.cos - ex * b.sin, pz * b.cos - px * b.sin, -b.hd, b.hd);
}
const wallBlock = (w: Fence, top: number): Solid => solid({
    x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2, hw: Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) / 2, hd: w.thickness / 2,
    rotation: Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x) / DEG, z0: w.z0, z1: top,
});
const forward = (yaw: number, pitch: number): Eye => ({x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch)});
const back = (e: Eye, f: Eye, d: number): Eye => ({x: e.x - f.x * d, y: e.y - f.y * d, z: e.z - f.z * d});

/** The nearest eye that has all points in the free part of its picture. */
export function fit(points: readonly Eye[], yaw: number, pitch: number, lens: Lens): Eye {
    const f = forward(yaw, pitch), cos = Math.cos(yaw), sin = Math.sin(yaw);
    const up = {x: -Math.sin(yaw) * Math.sin(pitch), y: Math.cos(pitch), z: Math.cos(yaw) * Math.sin(pitch)};
    const {free, tan, aspect} = lens;
    const range = (lo: number, hi: number, k: number): [number, number] => {
        const m = (lo + hi) / 2, h = Math.max(0.05, (hi - lo) / 2) * EDGE;
        return [(m - h) * k, (m + h) * k];
    };
    const [l, r] = range(free.left, free.right, tan * aspect), [b, t] = range(free.bottom, free.top, tan);
    // every point lies between four planes through the eye: the tightest say where it is
    let x0 = -Infinity, x1 = Infinity, y0 = -Infinity, y1 = Infinity, near = Infinity;
    for (const p of points) {
        const x = p.x * cos + p.z * sin, y = p.x * up.x + p.y * up.y + p.z * up.z, z = p.x * f.x + p.y * f.y + p.z * f.z;
        x0 = Math.max(x0, x - r * z);
        x1 = Math.min(x1, x - l * z);
        y0 = Math.max(y0, y - t * z);
        y1 = Math.min(y1, y - b * z);
        near = Math.min(near, z);
    }
    const z = Math.min((x1 - x0) / (r - l), (y1 - y0) / (t - b), near - 1);
    const x = (x0 + r * z + x1 + l * z) / 2, y = (y0 + t * z + y1 + b * z) / 2;
    return {x: x * cos + y * up.x + z * f.x, y: y * up.y + z * f.y, z: x * sin + y * up.z + z * f.z};
}

/** Points all over the floor, about sixty of them, where nothing stands. */
function floorOf(s: Sight): Eye[] {
    const b = boundsOf(s.outline);
    if (!b) return [];
    const on = (p: Pt) => pointInPolygon(p, s.outline) && !s.without?.some(r => pointInPolygon(p, r));
    const covered = s.pieces.filter(p => p.z0 < s.floor + 0.6 && p.z1 > s.floor + 0.1).map(solid);
    const w = b.maxX - b.minX, h = b.maxY - b.minY, step = Math.sqrt((w * h) / 80) || 1;
    const all: Pt[] = [];
    const nx = Math.max(2, Math.round(w / step)), ny = Math.max(2, Math.round(h / step));
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const p = {x: b.minX + ((i + 0.5) / nx) * w, y: b.minY + ((j + 0.5) / ny) * h};
        if (on(p)) all.push(p);
    }
    const clear = all.filter(p => !covered.some(c => {
        const x = p.x - c.x, y = p.y - c.y;
        return Math.abs(x * c.cos + y * c.sin) < c.hw && Math.abs(y * c.cos - x * c.sin) < c.hd;
    }));
    const some = clear.length >= 4 ? clear : all.length ? all : [centroid(s.outline)];
    return some.map(p => ({x: p.x, y: s.floor + 0.02, z: p.y}));
}

/** `yaw`: where the camera looks now. Of views that are nearly the same the one that turns least is taken. */
export function overviewOf(s: Sight, lens: Lens, yaw: number): Overview {
    const c = centroid(s.outline), inside = pointInPolygon(c, s.outline) ? c : nearest(c, s.outline);
    const target = {x: inside.x, y: s.floor, z: inside.y};
    const reach = Math.max(...s.outline.map(p => Math.hypot(p.x - target.x, p.y - target.z)));
    const floor = floorOf(s), blocks = s.blocks.map(solid), pieces = s.pieces.map(solid);
    const tops = pieces.map(b => [[0, 0], [0.8, 0.8], [0.8, -0.8], [-0.8, 0.8], [-0.8, -0.8]].map(([u, v]): Eye => {
        const x = u! * b.hw, y = v! * b.hd;
        return {x: b.x + x * b.cos - y * b.sin, y: b.z1 + 0.01, z: b.y + x * b.sin + y * b.cos};
    }));
    // a big piece counts for more, but a wardrobe is not ten chairs
    const weight = pieces.map(b => Math.min(1.2, 0.15 + 4 * b.hw * b.hd)), all = weight.reduce((a, w) => a + w, 0);
    const edge = s.outline.map((p): {p: Pt; walls: Fence[]} => ({p, walls: s.walls.filter(w => nearestOnSegment(p, w.a, w.b).d < w.thickness / 2 + 0.06)}));
    const standing = (w: Fence, eye: Eye): number => (w.beside && hides(w, () => w.beside!, w.top, eye, false) ? w.low : w.stands);
    const best: {score: number; view: Overview | null} = {score: -Infinity, view: null};

    const judge = (eye: Eye, way: number, pitch: number): void => {
        const f = forward(way, pitch), sx = Math.sin(way), sz = -Math.cos(way), rise = Math.tan(Math.max(8 * DEG, -pitch - Math.atan(lens.tan)));
        // most of the house and of the garden is nowhere near the way to the room
        const near = [...s.walls.map(w => wallBlock(w, standing(w, eye))), ...blocks].filter(b => {
            const x = b.x - target.x, z = b.y - target.z, r = reach + Math.hypot(b.hw, b.hd), before = -(x * sx + z * sz);
            return b.z1 > s.floor + 0.05 && before > -r && Math.abs(z * sx - x * sz) < r && b.z1 - s.floor > (before - r) * rise;
        });
        const free = (p: Eye, own?: Solid): boolean => {
            if (s.ground && p.y < s.ground.y && eye.y > s.ground.y) {
                const k = (eye.y - s.ground.y) / (eye.y - p.y);
                if (!s.ground.open({x: eye.x + (p.x - eye.x) * k, y: eye.z + (p.z - eye.z) * k})) return false;
            }
            return !near.some(b => between(eye, p, b)) && !pieces.some(b => b !== own && between(eye, p, b));
        };
        const ground = floor.filter(p => free(p)).length / floor.length;
        const things = all ? tops.reduce((a, t, i) => a + weight[i]! * (t.filter(p => free(p, pieces[i])).length / t.length), 0) / all : ground;
        const seen = 0.6 * ground + 0.4 * things;
        const steep = Math.max(0, -pitch / DEG - 46) / 26, flat = Math.max(0, 40 + pitch / DEG) / 10;
        const score = seen + 0.22 * Math.min(1, share(s.outline, s.floor, eye, way, pitch, lens) / 0.5) - 0.2 * steep - 0.03 * flat - 0.055 * (1 - Math.cos(way - yaw));
        if (score <= best.score) return;
        best.score = score;
        best.view = {eye, yaw: Math.atan2(Math.sin(way), Math.cos(way)), pitch, focus: Math.max(1, (target.x - eye.x) * f.x + (target.y - eye.y) * f.y + (target.z - eye.z) * f.z), target, seen};
    };
    for (let i = -1; i < WAYS; i++) for (const slope of SLOPES) {
        const way = i < 0 ? yaw : (i * 2 * Math.PI) / WAYS, pitch = -slope * DEG, f = forward(way, pitch);
        const far = back(target, f, 40);
        const points = edge.flatMap(({p, walls}): Eye[] => {
            const top = Math.min(s.height, Math.max(0, ...walls.map(w => standing(w, far) - s.floor)));
            return [{x: p.x, y: s.floor, z: p.y}, ...(top > 0.3 ? [{x: p.x, y: s.floor + top, z: p.y}] : [])];
        });
        let eye = fit(points, way, pitch, lens);
        const d = (target.x - eye.x) * f.x + (target.y - eye.y) * f.y + (target.z - eye.z) * f.z;
        if (d < NEAREST) eye = back(eye, f, NEAREST - d);
        const lift = (y: number) => (eye.y < y ? back(eye, f, (y - eye.y) / -f.y) : eye);
        eye = lift(s.above);
        judge(eye, way, pitch);
        // from a little further up a gable gives way as well
        const over = Math.max(0, ...s.walls.filter(w => w.beside && eye.y < w.top + 0.5 && hides(w, () => w.beside!, -Infinity, eye, false)).map(w => w.top + 0.55));
        if (over > eye.y) judge(lift(over), way, pitch);
    }
    return best.view!;
}
function nearest(p: Pt, ring: readonly Pt[]): Pt {
    // the middle of an L lies beside it: a place in its thick part instead
    const b = boundsOf(ring)!;
    let at = p, d = -Infinity;
    for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
        const q = {x: b.minX + ((b.maxX - b.minX) * i) / 12, y: b.minY + ((b.maxY - b.minY) * j) / 12};
        if (!pointInPolygon(q, ring)) continue;
        const room = Math.min(1, ...ring.map((a, k) => nearestOnSegment(q, a, ring[(k + 1) % ring.length]!).d)), v = room - 0.3 * Math.hypot(q.x - p.x, q.y - p.y);
        if (v > d) [at, d] = [q, v];
    }
    return at;
}
/** How much of the free picture the floor takes. */
function share(outline: readonly Pt[], floor: number, eye: Eye, yaw: number, pitch: number, {tan, aspect, free}: Lens): number {
    const q = outline.map(p => project({x: p.x, y: floor, z: p.y}, eye, yaw, pitch, tan, aspect));
    const twice = q.reduce((a, p, i) => { const n = q[(i + 1) % q.length]!; return a + p.x * n.y - n.x * p.y; }, 0);
    return Math.abs(twice) / 2 / ((free.right - free.left) * (free.top - free.bottom));
}
/** Where a point is in the picture: −1…1, y upwards. */
export function project(p: Eye, eye: Eye, yaw: number, pitch: number, tan: number, aspect: number): Pt {
    const f = forward(yaw, pitch), x = p.x - eye.x, y = p.y - eye.y, z = p.z - eye.z, depth = Math.max(1e-6, x * f.x + y * f.y + z * f.z);
    const up = -x * Math.sin(yaw) * Math.sin(pitch) + y * Math.cos(pitch) + z * Math.cos(yaw) * Math.sin(pitch);
    return {x: (x * Math.cos(yaw) + z * Math.sin(yaw)) / depth / tan / aspect, y: up / depth / tan};
}

/** The part of a view that nothing lies over, in −1…1, y upwards. */
export function freePart(view: Edges, over: readonly Edges[]): Lens['free'] {
    const r = freeOf(view, over), w = view.right - view.left, h = view.bottom - view.top;
    return {left: ((r.left - view.left) / w) * 2 - 1, right: ((r.right - view.left) / w) * 2 - 1, top: 1 - ((r.top - view.top) / h) * 2, bottom: 1 - ((r.bottom - view.top) / h) * 2};
}
