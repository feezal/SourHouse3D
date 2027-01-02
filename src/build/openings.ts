// Frames, leaves, glass, handles, boards and shutters of doors and windows.
//
// Everything is modelled in the opening's own frame: x along the wall, y up from the opening's lower edge, z square to the
// wall with the INNER side (the one it opens to) in front (+z), so flipping needs no mirroring. Leaves are modelled closed,
// their node stands on the hinge.
import type {Finish, Id, Level, Opening, Pt, Shutter, Wall} from '../model/types.ts';
import type {BuildContext} from './house.ts';
import type {Behind, BlockFace, Motion, Part, PartRole} from './types.ts';
import type {MeshData, V3} from '../geom/mesh.ts';
import {MeshBuilder} from '../geom/mesh.ts';
import {BLOCK_SIZES, JOINT, blockGrid, blockSizeOf, blockSpans} from '../geom/glass-blocks.ts';
import type {Leaf} from '../geom/openings.ts';
import {levelRooms} from '../geom/rooms.ts';
import {type SlidingLeaf, awningSize, openingDepths, openingLeaves, openingPlace, openingSpecs, slidePanes, slideWays, slidingLeaves, wallArc} from '../geom/openings.ts';
import {LINING, SLIDE_SIZE, pocketDepth, slideOf, slideTracks} from '../geom/sliding.ts';
import {Model, ellipseOutline, rectOutline, roundedBox} from '../catalog/kit/index.ts';
import {alongGrain} from '../catalog/kit/shapes.ts';
import type {P2, Shaper} from '../catalog/kit/index.ts';
import {hingedShutters} from '../geom/shutters.ts';
import {blockCoats, coatColor, openingCoats, shutterCoat, shutterColor} from '../model/coats.ts';
import {levelOf} from '../model/doc.ts';
import {IRON, type LeafSeat, shutterFittings, shutterLeaf, shutterStraps} from './shutter-leaf.ts';
import {type LeafBox, gripAt, leafPane, slidingLeaf} from './sliding-leaf.ts';
import {materialDef} from '../materials/index.ts';

export function buildOpenings({doc, cache, parts, fitted}: BuildContext): void {
    for (const o of Object.values(doc.openings)) {
        const wall = doc.walls[o.wallId], level = wall && levelOf(doc, wall.levelId);
        if (!wall || !level || o.hidden) continue;
        const fit = fitted.get(o.id);
        if (o.type === 'window-blocks') {
            const at = levelRooms(doc, level.id).sides.get(wall.id), left = (at?.left ?? -1) >= 0, right = (at?.right ?? -1) >= 0;
            if (fit !== null) parts.push(...cache.get(`opening:${o.id}`, [o, wall, level, fit?.height, left, right], () => openingParts(fit ?? o, wall, level, undefined, {left, right})));
            continue;
        }
        if (fit !== null) parts.push(...cache.get(`opening:${o.id}`, [o, wall, level, fit?.height], () => openingParts(fit ?? o, wall, level)));
    }
}

const ALU = '#a9adb1', DARK = '#3a3d40';
const paint = (color: string): Finish => ({material: 'lacquer', color});
const coated = (color: string): Finish => ({material: 'metal-painted', color});
const GLASS: Finish = {material: 'glass'};
const FRAME = 0.06, SASH = 0.075;

const models = new Map<string, MeshData | undefined>(), MODELS = 1500;
/** A model that was made before, or a new one; the ones not asked for the longest go first. */
function modelled(key: string, make: () => MeshData | undefined): MeshData | undefined {
    const known = models.has(key), mesh = known ? models.get(key) : make();
    if (known) models.delete(key);
    models.set(key, mesh);
    if (models.size > MODELS) models.delete(models.keys().next().value!);
    return mesh;
}

interface Node { at: V3; motion?: Motion; state?: number }

/** On which sides of the wall there is a room; only glass blocks look different for it. */
interface Rooms { left: boolean; right: boolean }

/** The parts of one opening. Also for the windows of dormers: give a wall that stands where their front is. */
export function openingParts(o: Opening, wall: Wall, level: Pick<Level, 'id' | 'elevation'>, ref: Part['ref'] = {kind: 'opening', id: o.id}, rooms?: Rooms): Part[] {
    return new OpeningModel(o, wall, level, ref, rooms).parts;
}

class OpeningModel {
    readonly parts: Part[] = [];
    readonly o: Opening;
    readonly ref: Part['ref'];
    readonly levelId: Id;
    readonly w: number;
    readonly h: number;
    /** half the wall's thickness: the inner face is at +t, the outer one at −t */
    readonly t: number;
    /** middle and half depth of the frame */
    readonly fz: number;
    readonly fd: number;
    readonly frameFinish: Finish;
    readonly leafFinish: Finish;
    readonly handleFinish: Finish;
    #world: (p: V3) => V3;
    #bent: (p: V3) => V3;
    #turn: (n: V3) => V3;
    #rotationY: number;
    #curved: boolean;
    readonly #wall: Wall;
    /** x of the model against u of the wall */
    #flip: number;
    /** everything the models depend on: not where the opening is, so that a wall being dragged takes it along ready made */
    #shape: string;

    constructor(o: Opening, wall: Wall, level: Pick<Level, 'id' | 'elevation'>, ref: Part['ref'], rooms: Rooms = {left: true, right: false}) {
        const pl = openingPlace(o, wall), d = openingDepths(o, wall.thickness), s = pl.inner, spec = openingSpecs[o.type];
        this.o = o;
        this.#wall = wall;
        this.ref = ref;
        this.levelId = level.id;
        this.w = pl.width;
        this.h = o.height;
        this.t = wall.thickness / 2;
        this.fz = d.frame * s;
        this.fd = d.frameDepth / 2;
        const {frame, leaf, handle} = openingCoats(o);
        this.frameFinish = frame;
        this.leafFinish = leaf;
        this.handleFinish = handle;
        this.#flip = -s;
        const base = level.elevation + o.sill, dx: Pt = {x: -s * pl.dir.x, y: -s * pl.dir.y};
        const put = (q: Pt, y: number): V3 => [q.x, base + y, q.y];
        this.#world = p => put(pl.at(-s * p[0], s * p[2]), p[1]);
        this.#bent = p => put(pl.bend((-s * p[0] * o.width) / pl.width, s * p[2]), p[1]);
        this.#turn = n => [n[0] * dx.x - n[2] * dx.y, n[1], n[0] * dx.y + n[2] * dx.x];
        this.#rotationY = -Math.atan2(dx.y, dx.x);
        const curve = wallArc(wall);
        this.#curved = curve !== null;
        // nor how far something is open: that only turns or pulls it
        const {id: _, wallId: __, pos: ___, name: ____, open: _____, shutter, ...looks} = o;
        this.#shape = JSON.stringify([looks, shutter && {...shutter, closed: 0, color: ''}, this.w, wall.thickness, curve && [curve.r, curve.sense]]);

        if (o.type === 'passage') return;
        if (o.type === 'door-garage') this.garage();
        else if (o.type === 'window-blocks') this.blocks(s > 0 ? rooms.left : rooms.right, s > 0 ? rooms.right : rooms.left);
        else if (o.type === 'door-sliding') this.sliding();
        else if (o.type === 'door' || o.type === 'door-double' || o.type === 'door-glass') this.innerDoor();
        else this.outer();
        if (o.shutter && spec.shutter) this.shutter(o.shutter);
    }

    /** One part from what `make` models. `node`: it moves; `bend`: it follows a curved wall. */
    part(name: string, role: PartRole, finish: Finish, make: (s: Shaper) => void, more: {node?: Node; bend?: boolean; part?: string; blocks?: BlockFace} = {}): void {
        const {node} = more, mesh = modelled(`${name}|${this.#shape}`, () => {
            const m = new Model();
            make(m.slot('x'));
            const made = m.parts()[0]?.mesh;
            return made && node ? moved(made, p => [p[0] - node.at[0], p[1] - node.at[1], p[2] - node.at[2]]) : made;
        });
        if (!mesh) return;
        const out: Part = {
            key: `${this.ref.kind}:${this.ref.id}:${name}`, ref: {...this.ref, part: more.part ?? role}, levelId: this.levelId, role, finish,
            mesh: node ? mesh
                : moved(mesh, more.bend && this.#curved ? this.#bent : this.#world, this.#turn),
        };
        if (more.blocks) out.blocks = more.blocks;
        if (node) {
            out.node = {position: this.#world(node.at), rotationY: this.#rotationY};
            if (node.motion) out.motion = node.motion;
            out.state = Math.min(1, Math.max(0, node.state ?? this.o.open ?? 0));
        }
        this.parts.push(out);
    }
    /** The leaves in x of the model, left to right, and how each moves; `z` = the plane its hinges lie in. */
    leaves(frame: number, z: number): {l: Leaf; x0: number; x1: number; left: boolean; node?: Node}[] {
        return openingLeaves(this.o, frame, this.w).map(l => {
            const xs = [l.u0 * this.#flip, l.u1 * this.#flip].toSorted((a, b) => a - b) as [number, number];
            const hx = l.hinge * this.#flip, left = hx < (xs[0] + xs[1]) / 2;
            const node: Node | undefined = l.move === 'hinge' ? {at: [hx, 0, z], motion: {type: 'hinge', turn: left ? -Math.PI / 2 : Math.PI / 2}}
                : l.move === 'slide' ? {at: [(xs[0] + xs[1]) / 2, 0, z], motion: {type: 'slide', by: [l.by * this.#flip, 0, 0]}} : undefined;
            return {l, x0: xs[0], x1: xs[1], left, ...(node ? {node} : {})};
        }).toSorted((a, b) => a.x0 - b.x0);
    }

    /** Lining and architraves around a door in a partition. */
    casing(fr: number, inner = true): void {
        const {w, h, t} = this, lap = 0.045, thick = 0.014, n = this.#curved ? 10 : 1;
        this.part('frame', 'frame', this.frameFinish, s => {
            const head = (x: number, z0: number, z1: number, y0: number, y1: number, r: number) => {
                const xs = Array.from({length: n + 1}, (_, i) => -x + (2 * x * i) / n);
                s.extrude([0, y0, 0], [...xs.map((q): P2 => [q, z0]), ...xs.toReversed().map((q): P2 => [q, z1])], y1 - y0, {r, seg: 1});
            };
            for (const e of [-1, 1]) s.box([e * (w / 2 - fr / 2), 0, 0], [fr, h, 2 * t], {r: 0});
            head(w / 2 - fr, -t, t, h - fr, h, 0);
            // the stop the leaf closes against
            for (const e of [-1, 1]) s.box([e * (w / 2 - fr - 0.006), 0, -0.02 - Math.min(0.02, t / 3)], [0.012, h - fr, Math.max(0.01, 2 * t - 0.05)], {r: 0});
            for (const f of inner ? [-1, 1] : [-1]) {
                const z0 = f * t, z1 = f * (t + thick);
                for (const e of [-1, 1]) s.box([e * (w / 2 + (lap - fr) / 2), 0, (z0 + z1) / 2], [lap + fr, h - fr, thick], {r: 0.003, seg: 1});
                head(w / 2 + lap, Math.min(z0, z1), Math.max(z0, z1), h - fr, h + lap, 0.003);
            }
        }, {bend: true});
    }

    innerDoor(): void {
        const {o, h, t} = this, fr = Math.min(0.028, this.w / 8), thick = o.type === 'door-glass' ? 0.01 : 0.04;
        this.casing(fr);
        const z = t + 0.014, gap = 0.003, y0 = 0.006, top = h - fr - gap;
        for (const {l, x0, x1, left, node} of this.leaves(fr, z)) {
            const a = x0 + gap / 2, b = x1 - gap / 2, w = b - a, x = (a + b) / 2, n = node!;
            const name = `leaf${l.index}`;
            if (o.type === 'door-glass') {
                this.part(name, 'glass', GLASS, s => s.box([x, y0, z - 0.02], [w, top - y0, thick], {r: 0.002, seg: 1}), {node: n, part: 'leaf'});
                this.part(`${name}-fittings`, 'leaf', this.handleFinish, s => {
                    for (const y of [0.22, top - 0.3]) s.box([left ? a + 0.035 : b - 0.035, y, z - 0.02], [0.08, 0.07, 0.026], {r: 0.003, seg: 1});
                    this.lever(s, left ? b - 0.05 : a + 0.05, z - 0.02, 0.013, left ? -1 : 1, true);
                }, {node: n, part: 'handle'});
                continue;
            }
            this.part(name, 'leaf', this.leafFinish, s => s.box([x, y0, z - thick / 2], [w, top - y0, thick], {r: 0.003, seg: 1}), {node: n});
            this.part(`${name}-handle`, 'leaf', this.handleFinish, s => {
                if (l.index === 1) this.lever(s, left ? b - 0.06 : a + 0.06, z - thick / 2, thick / 2, left ? -1 : 1);
                for (const y of [0.2, top - 0.28]) s.cylinder([left ? x0 : x1, y, z + 0.004], 0.0075, 0.09, {seg: 10});
            }, {node: n, part: 'handle'});
        }
    }
    /** A lever on both faces; `dir` = where it points. The opening's sill counts, so a handle is always 1.05 m above the floor. */
    lever(s: Shaper, x: number, z: number, half: number, dir: number, patch = false): void {
        const y = Math.min(this.h * 0.75, Math.max(0.3, 1.05 - this.o.sill));
        for (const f of [-1, 1]) {
            const zf = z + f * half;
            if (patch) s.box([x + dir * 0.01, y - 0.08, zf + f * 0.004], [0.06, 0.16, 0.008], {r: 0.002, seg: 1});
            else {
                s.cylinder([x, y, zf], 0.026, 0.008, {tilt: -f * 90, seg: 24, edge: 0.002});
                // the lock's rose
                s.cylinder([x, y - 0.08, zf], 0.026, 0.008, {tilt: -f * 90, seg: 24, edge: 0.002});
            }
            s.tube([[x, y, zf], [x, y, zf + f * 0.05]], 0.0095, {sides: 12});
            s.tube([[x - dir * 0.006, y, zf + f * 0.05], [x + dir * 0.12, y, zf + f * 0.05]], 0.0095, {sides: 12});
        }
    }

    sliding(): void {
        const {o, h, t} = this, {run, leaf: style} = slideOf(o);
        // as it has been from the start
        if (run === 'rail' && style === 'plain') return this.slidingDoor();
        const leaves = slidingLeaves(o, this.w, 2 * t), tracks = slideTracks(o, leaves.length), {thick} = SLIDE_SIZE[run];
        const head = {rail: h + 0.03, barn: h + 0.05, covered: h + 0.045, pocket: h - 0.008, niche: h - LINING - 0.012}[run], y: [number, number] = [run === 'niche' ? 0.016 : 0.008, head];
        if (run === 'pocket') this.pocket(tracks);
        else if (run === 'niche') this.niche(tracks);
        else {
            this.casing(Math.min(0.02, this.w / 8), false);
            const ways = slideWays(o, this.w, 2 * t).map(w => ({...w, side: w.side * this.#flip})), edge = this.w / 2;
            const end = (side: number): number => side * (edge + (ways.find(w => w.side === side)?.need ?? 0.04));
            if (run === 'covered') this.pelmet(end(-1), end(1), ways[0]!.out[1]);
            else this.rail(run, end(-1), end(1), y[1]);
        }
        for (const l of leaves) this.slidingLeaf(l, {x: [l.a * this.#flip, l.b * this.#flip].toSorted((a, b) => a - b) as [number, number], y, z: [l.out - thick / 2, l.out + thick / 2]});
    }
    /** A leaf with its grips, its glass and what it hangs on. */
    slidingLeaf(l: SlidingLeaf, b: LeafBox): void {
        const {run, leaf: style} = slideOf(this.o), {x, y, z} = b, by = l.by * this.#flip, name = `leaf${l.index}`, w = x[1] - x[0], flat = run === 'pocket' || run === 'niche';
        const node: Node | undefined = by ? {at: [(x[0] + x[1]) / 2, 0, l.out], motion: {type: 'slide', by: [by, 0, 0]}} : undefined, opts = node ? {node} : {};
        this.part(name, 'leaf', this.leafFinish, s => slidingLeaf(s, style, b, {panes: slidePanes(this.o), flat, seed: l.index * 40, lean: by > 0 ? -1 : 1}), opts);
        const pane = leafPane(b, style);
        if (pane) this.part(`${name}-glass`, 'glass', GLASS, s => s.box([(x[0] + x[1]) / 2, pane.y[0] - 0.008, l.out], [pane.x[1] - pane.x[0] + 0.016, pane.y[1] - pane.y[0] + 0.016, 0.008], {r: 0}), {...opts, part: 'glass'});
        // with several behind each other one takes the one in front; the others come along
        const grips = run === 'niche' || l.track === 0;
        if (!grips && run !== 'rail' && run !== 'barn') return;
        this.part(`${name}-handle`, 'leaf', this.handleFinish, s => {
            if (run === 'niche') {
                // a grip runs up both edges
                for (const e of x) s.box([e === x[0] ? e + 0.011 : e - 0.011, y[0], l.out + 0.0015], [0.022, y[1] - y[0], z[1] - z[0] + 0.005], {r: 0.002, seg: 1});
                return;
            }
            const closing = by > 0 ? x[0] : x[1], g = gripAt(style, w), hx = closing + Math.sign(by) * g, at = Math.min(1.04, y[0] + (y[1] - y[0]) / 2), plate = Math.min(0.045, g * 1.3);
            const low = at - 0.14, bar = !flat && (run === 'barn' || style === 'loft');
            for (const f of bar ? [-1] : [1, -1]) {
                const face = f > 0 ? z[1] : z[0];
                s.box([hx, low, face], [plate, 0.28, 0.003], {r: 0.001, seg: 1});
                s.box([hx, low + 0.03, face + f * 0.0016], [plate * 0.55, 0.22, 0.0012], {r: 0});
            }
            if (bar) s.handle([hx, at, z[1]], 'bar', run === 'barn' ? 0.34 : 0.4, {vertical: true, out: 0.042, r: run === 'barn' ? 0.0105 : 0.007});
            const hang = [x[0] + Math.min(0.14, w / 5), x[1] - Math.min(0.14, w / 5)];
            if (run === 'rail') for (const q of hang) {
                s.box([q, y[1] - 0.09, z[1] + 0.003], [0.03, 0.16, 0.006], {r: 0.001, seg: 1});
                s.cylinder([q, y[1] + 0.068, this.t + 0.006], 0.03, 0.022, {tilt: -90, seg: 20});
            }
            if (run === 'barn') for (const q of hang) {
                const axle = y[1] + 0.065 + WHEEL;
                // flat iron from the leaf up to the axle
                s.extrude([q, 0, z[1] + 0.003], [[-0.021, y[1] - 0.24], [0.021, y[1] - 0.24], [0.021, axle], [0.015, axle + 0.015], [0, axle + 0.021], [-0.015, axle + 0.015], [-0.021, axle]], 0.006, {axis: 'z', r: 0.001, seg: 1});
                for (const v of [y[1] - 0.2, y[1] - 0.1]) s.cylinder([q, v, z[1] + 0.005], 0.0095, 0.007, {tilt: -90, seg: 6, edge: 0.001});
                wheel(s, [q, axle, l.out]);
                s.cylinder([q, axle, z[1] + 0.005], 0.013, 0.01, {tilt: -90, seg: 12, edge: 0.001});
                s.cylinder([q, axle, l.out], 0.008, z[1] - l.out + 0.004, {tilt: -90, seg: 10});
            }
        }, {...opts, part: 'handle'});
    }
    /** An open rail on distance pieces: a flat bar, or the flat iron of a barn door with its stops. */
    rail(run: 'rail' | 'barn', r0: number, r1: number, top: number): void {
        const {t} = this, barn = run === 'barn', z = barn ? t + SLIDE_SIZE.barn.gap + SLIDE_SIZE.barn.thick / 2 : t + 0.012;
        this.part('rail', 'frame', this.handleFinish, s => {
            if (!barn) {
                s.box([(r0 + r1) / 2, top + 0.025, z], [r1 - r0, 0.04, 0.008], {r: 0.001, seg: 1});
                for (const x of [r0 + 0.15, (r0 + r1) / 2, r1 - 0.15]) s.cylinder([x, top + 0.045, t], 0.011, 0.012, {tilt: -90, seg: 12});
                return;
            }
            s.box([(r0 + r1) / 2, top + 0.015, z], [r1 - r0, 0.05, 0.008], {r: 0.0015, seg: 1});
            const n = Math.max(2, Math.ceil((r1 - r0 - 0.16) / 0.45) + 1);
            for (let i = 0; i < n; i++) {
                const x = r0 + 0.08 + ((r1 - r0 - 0.16) * i) / (n - 1);
                s.cylinder([x, top + 0.04, t], 0.0125, z - t, {tilt: -90, seg: 10, edge: 0});
                s.cylinder([x, top + 0.04, z + 0.004], 0.011, 0.007, {tilt: -90, seg: 6, edge: 0.001});
            }
            // the wheels end at these
            for (const [x, e] of [[r0, 1], [r1, -1]] as const) {
                s.box([x + e * 0.02, top + 0.01, z + 0.002], [0.032, 0.125, 0.022], {r: 0.002, seg: 1});
                s.cylinder([x + e * 0.036, top + 0.115, z], 0.011, 0.014, {roll: e * 90, seg: 14, edge: 0.003});
            }
        }, {part: 'frame'});
    }
    /** The box over a covered rail: one sees its front and, from below, the track in it. */
    pelmet(r0: number, r1: number, out: number): void {
        const {h, t} = this, x = (r0 + r1) / 2, w = r1 - r0, front = out + 0.012, y0 = h + 0.008, tall = SLIDE_SIZE.covered.over - 0.01;
        this.part('rail', 'frame', this.frameFinish, s => {
            s.box([x, y0, front + 0.008], [w, tall, 0.016], {r: 0.002, seg: 1});
            s.box([x, y0 + tall - 0.014, (t + front) / 2], [w, 0.014, front - t], {r: 0});
            for (const [e, f] of [[r0, 1], [r1, -1]] as const) s.box([e + f * 0.007, y0, (t + front) / 2], [0.014, tall - 0.014, front - t], {r: 0});
        }, {part: 'frame'});
        this.part('track', 'frame', coated(ALU), s => s.box([x, h + 0.052, (t + front) / 2], [w - 0.03, tall - 0.06, front - t - 0.006], {r: 0}), {part: 'frame'});
    }
    /** The lining of a pocket: it is open where the leaves go in, and above them; architraves on both sides of the wall. */
    pocket(tracks: number): void {
        const {w, h, t} = this, fr = Math.min(LINING, w / 8), slot = pocketDepth(tracks) / 2, cheek = Math.max(0.004, t - slot), lap = 0.045, thick = 0.014;
        const sides = slideWays(this.o, w, 2 * t).map(x => x.side * this.#flip);
        this.part('frame', 'frame', this.frameFinish, s => {
            for (const e of [-1, 1]) {
                const x = e * (w / 2 - fr / 2);
                if (sides.includes(e)) for (const f of [-1, 1]) s.box([x, 0, f * (slot + cheek / 2)], [fr, h, cheek], {r: 0.0015, seg: 1});
                else s.box([x, 0, 0], [fr, h, 2 * t], {r: 0});
            }
            for (const f of [-1, 1]) {
                s.box([0, h - fr, f * (slot + cheek / 2)], [w - 2 * fr, fr, cheek], {r: 0.0015, seg: 1});
                const z = f * (t + thick / 2);
                for (const e of [-1, 1]) s.box([e * (w / 2 + (lap - fr) / 2), 0, z], [lap + fr, h - fr, thick], {r: 0.003, seg: 1});
                s.box([0, h - fr, z], [w + 2 * lap, fr + lap, thick], {r: 0.003, seg: 1});
            }
        });
        // one looks into the dark there
        this.part('slot', 'frame', coated('#232426'), s => {
            for (const e of sides) s.box([e * (w / 2 - 0.001), 0, 0], [0.002, h - 0.002, 2 * slot], {r: 0});
            s.box([0, h - 0.002, 0], [w - 2 * fr, 0.002, 2 * slot], {r: 0});
        }, {part: 'frame'});
    }
    /** A front in an opening: lined all round, a track above behind a narrow board and one on the floor. Where the wall is too thin the tracks reach back into the niche. */
    niche(tracks: number): void {
        const {w, h, t} = this, fr = Math.min(LINING, w / 8), {gap, thick, pitch} = SLIDE_SIZE.niche, back = Math.min(-t, t - 2 * gap - thick - (tracks - 1) * pitch), deep = t - back, z = (t + back) / 2;
        const inner = gap + thick + (tracks - 1) * pitch + 0.006;
        this.part('frame', 'frame', this.frameFinish, s => {
            for (const e of [-1, 1]) s.box([e * (w / 2 - fr / 2), 0, z], [fr, h, deep], {r: 0.001, seg: 1});
            s.box([0, h - fr, z], [w - 2 * fr, fr, deep], {r: 0.001, seg: 1});
            s.box([0, h - fr - 0.04, t - 0.005], [w - 2 * fr, 0.04, 0.01], {r: 0.001, seg: 1});
        });
        this.part('track', 'frame', coated(ALU), s => {
            s.box([0, 0, t - inner / 2], [w - 2 * fr, 0.006, inner], {r: 0.001, seg: 1});
            for (let i = 0; i < tracks; i++) s.box([0, 0.006, t - gap - thick / 2 - i * pitch], [w - 2 * fr, 0.006, 0.004], {r: 0});
        }, {part: 'frame'});
    }

    slidingDoor(): void {
        const {h, t} = this, fr = Math.min(0.02, this.w / 8), z = t + 0.035, thick = 0.04;
        this.casing(fr, false);
        const leaves = this.leaves(0, z);
        const reach = leaves.flatMap(q => [q.x0, q.x1, q.x0 + q.l.by * this.#flip, q.x1 + q.l.by * this.#flip]);
        const r0 = Math.min(...reach) - 0.04, r1 = Math.max(...reach) + 0.04, y1 = h + 0.03;
        this.part('rail', 'frame', this.handleFinish, s => {
            s.box([(r0 + r1) / 2, y1 + 0.025, t + 0.012], [r1 - r0, 0.04, 0.008], {r: 0.001, seg: 1});
            for (const x of [r0 + 0.15, (r0 + r1) / 2, r1 - 0.15]) s.cylinder([x, y1 + 0.045, t], 0.011, 0.012, {tilt: 90, seg: 12});
        }, {part: 'frame'});
        for (const {l, x0, x1, node} of leaves) {
            const lap = leaves.length > 1 ? 0 : 0.03, a = x0 - (x0 < 0 ? 0.03 : lap), b = x1 + (x1 > 0 ? 0.03 : lap), x = (a + b) / 2;
            this.part(`leaf${l.index}`, 'leaf', this.leafFinish, s => s.box([x, 0.008, z], [b - a - 0.004, y1 - 0.008, thick], {r: 0.003, seg: 1}), {node: node!});
            this.part(`leaf${l.index}-handle`, 'leaf', this.handleFinish, s => {
                const hx = l.by * this.#flip > 0 ? a + 0.08 : b - 0.08;
                s.box([hx, 0.9, z + thick / 2], [0.045, 0.28, 0.006], {r: 0.003, seg: 1});
                s.box([hx, 0.93, z + thick / 2 + 0.0035], [0.024, 0.22, 0.002], {r: 0});
                for (const q of [a + 0.14, b - 0.14]) {
                    s.box([q, y1 - 0.09, z + thick / 2 + 0.003], [0.03, 0.16, 0.006], {r: 0.001, seg: 1});
                    s.cylinder([q, y1 + 0.068, t + 0.006], 0.03, 0.022, {tilt: -90, seg: 20});
                }
            }, {node: node!, part: 'handle'});
        }
    }

    garage(): void {
        const {w, h} = this, z = this.fz, fr = 0.05, top = h - 0.02;
        this.part('frame', 'frame', this.frameFinish, s => {
            for (const e of [-1, 1]) s.box([e * (w / 2 - fr / 2), 0, z], [fr, h, 0.06], {r: 0.002, seg: 1});
            s.box([0, h - fr, z], [w - 2 * fr, fr, 0.06], {r: 0.002, seg: 1});
        });
        // up and over: it swings about its upper edge and lies under the ceiling
        const node: Node = {at: [0, top, z], motion: {type: 'tilt', turn: -Math.PI / 2}};
        const n = Math.max(3, Math.round(h / 0.5)), each = (top - 0.01) / n;
        this.part('leaf1', 'leaf', this.leafFinish, s => {
            for (let i = 0; i < n; i++) s.add(board([w - 2 * fr + 0.02, each - 0.004, 0.042], 0.006, 2, i), [0, 0.01 + i * each + 0.002, z - 0.01]);
            s.box([0, 0.012, z - 0.008], [w - 2 * fr, top - 0.02, 0.03], {r: 0});
        }, {node});
        this.part('leaf1-handle', 'leaf', this.handleFinish, s => {
            for (const f of [-1, 1]) s.box([0, 0.86, z - 0.01 + f * 0.027], [0.16, 0.035, 0.014], {r: 0.004, seg: 2});
        }, {node, part: 'handle'});
    }

    /** Windows, terrace doors and the front door: a frame in the reveal, leaves with glass. */
    outer(): void {
        const {o, w, h, fz, fd} = this, round = o.type === 'window-round', slides = o.type === 'terrace-sliding';
        const fr = Math.min(FRAME, w / 6, h / 6), threshold = o.kind === 'door' || o.type === 'terrace' || slides;
        const leaves = this.leaves(fr, fz + fd + 0.012);
        const fixed = o.type === 'window-fixed' || round;
        this.part('frame', 'frame', this.frameFinish, s => {
            if (round) s.add(ring(ellipseOutline(w / 2, h / 2, 48), ellipseOutline(w / 2 - fr, h / 2 - fr, 48), 2 * fd, 0.004), [0, h / 2, fz]);
            else {
                // a door has a flat threshold to walk over
                const low = threshold ? 0.02 : fr;
                s.add((grained(this.frameFinish) ? joined : ring)(rect(-w / 2, 0, w / 2, h), rect(-w / 2 + fr, low, w / 2 - fr, h - fr), 2 * fd, 0.003), [0, 0, fz]);
            }
            if (fixed) for (const q of leaves.slice(0, -1)) s.box([q.x1, fr, fz], [FRAME, h - 2 * fr, 2 * fd], {r: 0.003, seg: 1});
        });
        const y0 = (threshold ? 0.02 : fr) - 0.012, y1 = h - fr + 0.012;
        for (const q of leaves) {
            const name = `leaf${q.l.index}`;
            if (round) {
                this.part('glass', 'glass', GLASS, s => s.extrude([0, h / 2, fz], ellipseOutline(w / 2 - fr + 0.01, h / 2 - fr + 0.01, 48), 0.024, {axis: 'z'}));
                this.bars(q.x0, q.x1, fr, h - fr, fz, name);
                continue;
            }
            if (fixed) {
                this.part(`${name}-glass`, 'glass', GLASS, s => s.box([(q.x0 + q.x1) / 2, fr - 0.01, fz], [q.x1 - q.x0 + 0.02, h - 2 * fr + 0.02, 0.024], {r: 0}));
                this.bars(q.x0, q.x1, fr, h - fr, fz, name);
                continue;
            }
            // leaves overlap the frame, and leave a hair between each other
            const first = q === leaves[0], last = q === leaves.at(-1), lap = 0.012;
            const a = q.x0 + (first ? -lap : slides ? -0.035 : 0.001), b = q.x1 + (last ? lap : slides ? 0.035 : -0.001);
            const z = slides ? fz + (q.l.track === 0 ? 0.038 : -0.038) : fz + fd + 0.012 - 0.035, thick = slides ? 0.06 : 0.07;
            const node = q.node;
            if (o.type === 'door-front') {
                this.frontLeaf(name, a, b, y0, y1, z, thick, q.left, q.l.index === 1, node!);
                continue;
            }
            const sash = Math.min(slides ? 0.085 : SASH, (b - a) / 4);
            const opts = node ? {node} : {};
            this.part(name, 'leaf', this.leafFinish, s => s.add((grained(this.leafFinish) ? joined : ring)(rect(a, y0, b, y1), rect(a + sash, y0 + sash, b - sash, y1 - sash), thick, 0.004, q.l.index), [0, 0, z]), opts);
            this.part(`${name}-glass`, 'glass', GLASS, s => s.box([(a + b) / 2, y0 + sash - 0.01, z], [b - a - 2 * sash + 0.02, y1 - y0 - 2 * sash + 0.02, 0.024], {r: 0}), {...opts, part: 'glass'});
            this.bars(a + sash, b - sash, y0 + sash, y1 - sash, z, name, node);
            if (q.l.index !== 1 || !node) continue;
            this.part(`${name}-handle`, 'leaf', this.handleFinish, s => {
                const y = threshold ? 1.05 : Math.min(h * 0.5, Math.max(0.2, 1.6 - o.sill)), zf = z + thick / 2;
                if (slides) {
                    const x = q.l.by * this.#flip > 0 ? a + sash / 2 : b - sash / 2;
                    s.box([x, y - 0.12, zf + 0.003], [0.034, 0.24, 0.006], {r: 0.002, seg: 1});
                    s.handle([x, y, zf + 0.005], 'bar', 0.22, {vertical: true, out: 0.04, r: 0.008});
                    return;
                }
                // closed: the olive points down
                const x = q.left ? b - sash / 2 : a + sash / 2;
                s.box([x, y - 0.035, zf + 0.004], [0.03, 0.07, 0.008], {r: 0.003, seg: 1});
                s.tube([[x, y, zf], [x, y, zf + 0.042]], 0.007, {sides: 10});
                s.box([x, y - 0.115, zf + 0.046], [0.02, 0.125, 0.012], {r: 0.005, seg: 2});
            }, {node, part: 'handle'});
        }
        if (o.boards && !round && !threshold) this.boards();
    }

    /** Glass blocks: bars of mortar through the whole depth, and the two faces of each block. `inside`, `outside`: is there a room on that side? */
    blocks(inside: boolean, outside: boolean): void {
        const {o, w, h, fz, fd} = this, {across, up} = blockGrid(o, w), {glass, joints} = blockCoats(o), look = o.blocks?.pattern ?? 'wavy';
        const xs = blockSpans(across).map(([a, b]): [number, number] => [a - w / 2, b - w / 2]), ys = blockSpans(up);
        // struck a little below the glass
        const deep = 2 * Math.max(0.002, fd - 0.003);
        this.part('joints', 'frame', joints, s => {
            const between = (spans: [number, number][], from: number, to: number): [number, number][] => [from, ...spans.map(x => x[1])].map((a, i) => [a, spans[i]?.[0] ?? to]);
            for (const [a, b] of between(ys, 0, h)) {
                // in pieces, so that they follow a curved wall
                const cuts = this.#curved ? [-w / 2, ...xs.flat(), w / 2] : [-w / 2, w / 2];
                s.extrude([0, a, fz], [...cuts.map((x): P2 => [x, -deep / 2]), ...cuts.toReversed().map((x): P2 => [x, deep / 2])], b - a, {r: 0});
            }
            for (const [a, b] of between(xs, -w / 2, w / 2)) for (const [c, d] of ys) s.box([(a + b) / 2, c, fz], [b - a, d - c, deep], {r: 0});
        }, {bend: true});
        const [bw, bh] = BLOCK_SIZES[blockSizeOf(o)], size = [across.fit === 'small' ? across.size : bw, up.fit === 'small' ? up.size : bh] as const;
        // the rounded rim is not worth its triangles where there are hundreds of them
        const rim = xs.length * ys.length <= 240 ? Math.min(0.005, JOINT / 2) : 0;
        for (const [name, f, here, there] of [['blocks-in', 1, inside, outside], ['blocks-out', -1, outside, inside]] as const) {
            const behind: Behind = !there ? 'sky' : here ? 'next' : 'room';
            this.part(name, 'glass', glass, s => s.add(blockFaces(xs, ys, fz + f * fd, f, rim)), {bend: true, blocks: {pattern: look, size, behind}});
        }
        if (o.boards) this.boards();
    }

    /** Glazing bars on both faces of the glass. */
    bars(x0: number, x1: number, y0: number, y1: number, z: number, name: string, node?: Node): void {
        const [nx, ny] = this.o.panes ?? [1, 1];
        if (!(nx > 1 || ny > 1)) return;
        const cx = (x0 + x1) / 2, rx = (x1 - x0) / 2, cy = (y0 + y1) / 2, ry = (y1 - y0) / 2, round = this.o.type === 'window-round';
        this.part(`${name}-bars`, node ? 'leaf' : 'frame', node ? this.leafFinish : this.frameFinish, s => {
            for (let i = 1; i < Math.min(12, nx); i++) {
                const x = x0 + ((x1 - x0) * i) / nx, half = round ? ry * Math.sqrt(1 - ((x - cx) / rx) ** 2) : ry;
                s.box([x, cy - half, z], [0.024, 2 * half, 0.04], {r: 0.003, seg: 1});
            }
            for (let i = 1; i < Math.min(12, ny); i++) {
                const y = y0 + ((y1 - y0) * i) / ny, half = round ? rx * Math.sqrt(1 - ((y - cy) / ry) ** 2) : rx;
                s.box([cx, y - 0.012, z], [2 * half, 0.024, 0.038], {r: 0.003, seg: 1});
            }
        }, node ? {node} : {});
    }

    frontLeaf(name: string, a: number, b: number, y0: number, y1: number, z: number, thick: number, left: boolean, active: boolean, node: Node): void {
        const w = b - a, gw = Math.min(0.16, w * 0.2), out = left ? 1 : -1;
        // the light sits towards the hinge, the bar handle at the lock
        const gx = (a + b) / 2 - out * w * 0.18, g0 = y0 + 0.3, g1 = y1 - 0.25;
        const light = w > 0.6 && g1 - g0 > 0.6;
        this.part(name, 'leaf', this.leafFinish, s => {
            const hole = rect(gx - gw / 2, g0, gx + gw / 2, g1);
            s.add(upright(ring(rect(a, y0, b, y1), light ? hole : null, thick, 0.004)), [0, 0, z]);
        }, {node});
        if (light) this.part(`${name}-glass`, 'glass', {material: 'glass-frosted'}, s => s.box([gx, g0 - 0.005, z], [gw + 0.01, g1 - g0 + 0.01, 0.03], {r: 0}), {node, part: 'glass'});
        if (!active) return;
        this.part(`${name}-handle`, 'leaf', this.handleFinish, s => {
            const x = left ? b - 0.09 : a + 0.09, zi = z + thick / 2, zo = z - thick / 2;
            // outside a long bar, inside a lever
            s.tube([[x, 0.45, zo - 0.055], [x, Math.min(y1 - 0.25, 1.75), zo - 0.055]], 0.016, {sides: 16});
            for (const y of [0.6, Math.min(y1 - 0.4, 1.6)]) s.tube([[x, y, zo], [x, y, zo - 0.055]], 0.009, {sides: 10});
            s.cylinder([x + out * 0.03, 1.02, zo], 0.026, 0.008, {tilt: 90, seg: 24, edge: 0.002});
            s.box([x + out * 0.03, 0.93, zi + 0.004], [0.045, 0.24, 0.008], {r: 0.003, seg: 1});
            s.tube([[x + out * 0.03, 1.08, zi], [x + out * 0.03, 1.08, zi + 0.05]], 0.0095, {sides: 12});
            s.tube([[x + out * 0.036, 1.08, zi + 0.05], [x - out * 0.09, 1.08, zi + 0.05]], 0.0095, {sides: 12});
        }, {node, part: 'handle'});
    }

    boards(): void {
        const {w, t, fz, fd} = this, zi = fz + fd - 0.004, zo = fz - fd + 0.004, over = 0.03, lip = 0.035, n = this.#curved ? 10 : 1;
        const across = (x0: number, x1: number, z: number): P2[] => Array.from({length: n + 1}, (_, i) => [x0 + ((x1 - x0) * i) / n, z]);
        if (t - zi > 0.02) {
            // the part before the wall is wider than the reveal
            this.part('board', 'board', paint('#f6f5f1'), s => s.extrude([0, 0, 0], [
                ...across(-w / 2, w / 2, zi), [w / 2, t], ...across(w / 2 + over, -w / 2 - over, t + lip), [-w / 2, t],
            ].flatMap((p, i, all): P2[] => (i === all.length - 1 ? [[-w / 2 - over, t], p as P2] : i === n + 1 ? [p as P2, [w / 2 + over, t]] : [p as P2])), 0.024, {r: 0.004, seg: 2}), {bend: true});
        }
        if (zo + t > 0.02) {
            this.part('sill', 'board', coated(ALU), s => {
                const m = 2 * n, out = -t - 0.035;
                // a folded sheet, falling outwards, with a drip edge
                const y = (z: number) => 0.024 + ((z - zo) / (zo - out || 1)) * 0.016;
                s.surface(m, 1, (u, v) => [w / 2 - u * w, y(zo + (out - zo) * v), zo + (out - zo) * v], {thickness: 0.003});
                s.surface(m, 1, (u, v) => [w / 2 - u * w, y(out) - v * 0.045, out], {thickness: 0.003});
                for (const e of [-1, 1]) s.box([e * (w / 2 - 0.004), 0.006, (zo - t) / 2], [0.008, 0.03, zo + t], {r: 0.001, seg: 1});
            }, {bend: true});
        }
    }

    shutter(sh: Shutter): void {
        const {w, h, t, fz, fd} = this, closed = Math.min(1, Math.max(0, sh.closed ?? 0)), state = 1 - closed;
        const front = fz - fd, room = front + t; // of the reveal in front of the frame
        if (sh.kind === 'hinged') return this.hinged(sh, state);
        if (sh.kind === 'awning') return this.awning(sh, state);
        const inside = room >= 0.07;
        // in the reveal, or, in a thin wall, on the facade and over the opening
        const z = inside ? front - Math.min(room / 2, 0.06) : -t - 0.05, wide = inside ? w : w + 0.1;
        const box = Math.min(0.15, h * 0.2), y1 = inside ? h - box : h, depth = inside ? Math.max(0.09, room - 0.002) : 0.11;
        const zb = inside ? front - 0.001 - depth / 2 : -t - depth / 2, color = shutterColor(sh);
        this.part('shutter-box', 'frame', coated(this.o.frameColor ? coatColor(this.o.frameColor) : sh.color ? color : '#d9dad8'), s => {
            s.box([0, y1, zb], [wide, box, depth], {r: 0.006, seg: 2});
            for (const e of [-1, 1]) {
                const x = e * (wide / 2 - 0.0175);
                if (sh.kind === 'roller') {
                    for (const f of [-1, 1]) s.box([x, 0, z + f * 0.013], [0.035, y1, 0.006], {r: 0.001, seg: 1});
                    s.box([e * (wide / 2 - 0.003), 0, z], [0.006, y1, 0.02], {r: 0});
                } else s.box([e * (wide / 2 - 0.009), 0, z], [0.018, y1, 0.02], {r: 0.002, seg: 1});
            }
        }, {part: 'shutter'});
        const top = y1 + 0.02, foot = 0.035;
        const node: Node = {at: [0, top, z], motion: {type: 'roll', by: [0, y1 - foot, 0]}, state};
        this.part('shutter', 'shutter', coated(color), s => {
            const half = wide - 0.045;
            if (sh.kind === 'roller') {
                const n = Math.max(2, Math.round((top - foot) / 0.05)), e = (top - foot) / n, out: P2[] = [], back: P2[] = [];
                for (let i = 0; i < n; i++) {
                    const y = foot + i * e;
                    out.push([0.003, y], [0.003, y + 0.005], [0.0075, y + 0.012], [0.0085, y + e / 2], [0.0075, y + e - 0.004]);
                    back.push([-0.003, y], [-0.003, y + 0.005], [-0.006, y + 0.012], [-0.006, y + e - 0.004]);
                }
                s.extrude([0, 0, z], [...out.map(([a, y]): P2 => [-a, y]), ...back.toReversed().map(([a, y]): P2 => [-a, y])], half, {axis: 'x', crease: 24});
                s.box([0, 0.002, z], [half, foot, 0.018], {r: 0.003, seg: 1});
            } else {
                const n = Math.max(2, Math.round((top - foot) / 0.07)), e = (top - foot) / n;
                for (let i = 0; i < n; i++) s.box([0, foot + (i + 0.5) * e - 0.001, z], [half, 0.003, 0.076], {r: 0, tilt: 38});
                s.box([0, 0.004, z], [half, 0.022, 0.076], {r: 0.004, seg: 1});
                for (const x of w > 1.4 ? [-0.36, 0, 0.36] : [-0.32, 0.32]) s.box([x * wide, foot, z], [0.012, top - foot, 0.0015], {r: 0});
            }
        }, {node});
    }

    /** Leaves that turn about the sides of the window. In the model they are closed, like everything that moves. */
    hinged(sh: Shutter, state: number): void {
        const h = hingedShutters(this.o, this.#wall)!, finish = shutterCoat(sh), f = this.#flip;
        for (const l of h.leaves) {
            const side = l.side * f, at: V3 = [l.hinge.u * f, 0, -l.hinge.out], node: Node = {at, motion: {type: 'hinge', turn: side < 0 ? l.turn : -l.turn}, state};
            const seat: LeafSeat = {x: at[0], z: at[2], to: side < 0 ? 1 : -1};
            this.part(`shutter${l.index}`, 'shutter', finish, s => shutterLeaf(s, h, l, seat, sh.heart), {node, part: 'shutter'});
            this.part(`shutter${l.index}-hinges`, 'shutter', IRON, s => shutterStraps(s, h, l, seat), {node, part: 'shutter'});
        }
        this.part('shutter-fittings', 'frame', IRON, s => {
            for (const l of h.leaves) shutterFittings(s, h, l, f);
        }, {part: 'shutter'});
    }

    awning(sh: Shutter, state: number): void {
        const {w, h, t} = this, terrace = this.o.type.startsWith('terrace');
        const {over, reach, fall} = awningSize(this.o), wide = w + 2 * over, y = h + 0.1;
        const z = -t - 0.07, len = Math.hypot(1, fall) * reach, color = shutterColor(sh);
        this.part('shutter-box', 'frame', coated(this.o.frameColor ? coatColor(this.o.frameColor) : '#e4e4e1'), s => {
            s.box([0, y, z], [wide + 0.08, 0.12, 0.13], {r: 0.03, seg: 4});
        }, {part: 'shutter'});
        // out along the fall; wound up it comes back the same way
        const d: V3 = [0, -fall * (reach / len), -reach / len];
        const node: Node = {at: [0, y + 0.05, z - 0.05], motion: {type: 'roll', by: [0, -d[1] * (len - 0.05), -d[2] * (len - 0.05)]}, state};
        const at = (q: number, up = 0): [number, number] => [node.at[1] + d[1] * q + up, node.at[2] + d[2] * q];
        this.part('shutter', 'shutter', {material: 'fabric', color}, s => {
            s.surface(1, 8, (u, v) => {
                const [yy, zz] = at(v * len, 0.02 - Math.sin(v * Math.PI) * 0.015);
                return [wide / 2 - u * wide, yy, zz];
            }, {thickness: 0.004});
            const [ey, ez] = at(len);
            s.box([0, ey - 0.02, ez], [wide, 0.05, 0.05], {r: 0.012, seg: 3});
            if (terrace) s.surface(1, 1, (u, v) => [wide / 2 - u * wide, ey - 0.01 - v * 0.17, ez - 0.02], {thickness: 0.004});
        }, {node});
        this.part('shutter-arms', 'shutter', coated(DARK), s => {
            for (const e of [-1, 1]) {
                const x = e * (wide / 2 - 0.08), [ey, ez] = at(len);
                s.bar([[x, node.at[1] - 0.04, node.at[2] + 0.04], [x, ey, ez]], 0.03, 0.03);
            }
        }, {node, part: 'shutter'});
    }
}
/** of a barn door, radius */
const WHEEL = 0.052;
/** It runs on the rail in a groove, and has five holes, which is what such wheels are known by. */
function wheel(s: Shaper, [x, y, z]: V3): void {
    const round = (r: number, at: P2 = [0, 0], n = 28): P2[] => ellipseOutline(r, r, n).map(([a, b]): P2 => [a + at[0], b + at[1]]);
    const holes = Array.from({length: 5}, (_, i) => round(0.0095, [0.029 * Math.sin((i * 2 * Math.PI) / 5), 0.029 * Math.cos((i * 2 * Math.PI) / 5)], 8));
    for (const f of [-1, 1]) s.extrude([x, y, z + f * 0.0085], round(WHEEL + 0.006), 0.006, {axis: 'z', holes});
    s.extrude([x, y, z], round(WHEEL), 0.012, {axis: 'z', holes});
}
const rect = (x0: number, y0: number, x1: number, y1: number): P2[] => {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    return rectOutline(x1 - x0, y1 - y0, 0).map(([x, y]) => [x + cx, y + cy]);
};
/** The faces of glass blocks at z, looking to ±z. U counts the blocks to the right as one looks at them, v upwards. */
function blockFaces(xs: readonly [number, number][], ys: readonly [number, number][], z: number, f: 1 | -1, rim: number): MeshData {
    const b = new MeshBuilder(), k = Math.SQRT1_2;
    const face = (p: number[], out: boolean): void => {
        const [i, j, m, n] = p as [number, number, number, number];
        // counter-clockwise from outside
        if (out) { b.triangle(i, j, m); b.triangle(i, m, n); } else { b.triangle(i, m, j); b.triangle(i, n, m); }
    };
    xs.forEach(([x0, x1], i) => ys.forEach(([y0, y1], j) => {
        const at = (x: number, y: number, back: number, n: V3): number => {
            const u = (x - x0) / (x1 - x0);
            return b.vertex([x, y, z - f * back], n, f > 0 ? i + u : xs.length - i - u, j + (y - y0) / (y1 - y0));
        };
        const flat: V3 = [0, 0, f], ring = (r: number): [number, number, number, number][] => [[x0 + r, y0 + r, -1, -1], [x1 - r, y0 + r, 1, -1], [x1 - r, y1 - r, 1, 1], [x0 + r, y1 - r, -1, 1]];
        const inner = ring(rim).map(([x, y]) => at(x, y, 0, flat));
        face(inner, f > 0);
        if (!rim) return;
        const outer = ring(0).map(([x, y, sx, sy]) => at(x, y, 0.0035, [sx * 0.5, sy * 0.5, f * k]));
        for (let q = 0; q < 4; q++) face([outer[q]!, outer[(q + 1) % 4]!, inner[(q + 1) % 4]!, inner[q]!], f > 0);
    }));
    return b.build();
}
/** A flat frame facing ±z with softened edges. */
function ring(outer: P2[], inner: P2[] | null, depth: number, r: number): MeshData {
    return new Model().slot('x').extrude([0, 0, 0], outer, depth, {axis: 'z', r, seg: 1, ...(inner ? {holes: [inner]} : {})}).mesh.build();
}
/** Does one see how the pieces are put together? */
const grained = (f: Finish): boolean => materialDef(f.material).category === 'wood';
/** A board with the grain along it. `n`: which one of several; each is cut from another place of the wood. */
function board(size: V3, r: number, seg: number, n: number): MeshData {
    const m = alongGrain(roundedBox(size, r, seg), ...size);
    return {...m, uvs: m.uvs.map((x, i) => x + n * (i % 2 ? 0.385 : 0.61))};
}
/** The same frame of four boards: the stiles run through, the rails stand between them. */
function joined(outer: P2[], inner: P2[] | null, depth: number, r: number, n = 0): MeshData {
    const s = new Model().slot('x'), box = (p: P2[]) => [Math.min(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[0])), Math.max(...p.map(q => q[1]))] as const;
    const [x0, y0, x1, y1] = box(outer), [a, b, c, d] = box(inner!);
    [[x0, y0, a, y1], [c, y0, x1, y1], [a, y0, c, b], [a, d, c, y1]].forEach(([l, u, e, o], i) => s.add(board([e! - l!, o! - u!, depth], r, 1, n * 4 + i), [(l! + e!) / 2, u!, 0]));
    return s.mesh.build();
}
/** A sheet whose grain runs up. */
function upright(m: MeshData): MeshData {
    const uvs = m.uvs.slice();
    for (let i = 0; i < uvs.length; i += 2) if (Math.abs(m.normals[(i / 2) * 3 + 2]!) > 0.7) [uvs[i], uvs[i + 1]] = [m.uvs[i + 1]!, -m.uvs[i]!];
    return {...m, uvs};
}
function moved(m: MeshData, point: (p: V3) => V3, normal?: (n: V3) => V3): MeshData {
    const b = new MeshBuilder();
    b.append(m, point, normal);
    return b.build();
}
