// The house as three.js objects. Kept in step with the model part by part: an unchanged part is not touched.
import {
    Box3, Euler, Group, Matrix4, Mesh, Raycaster, Vector3, type Material, type Object3D, type Ray,
} from 'three';
import {hangs} from '../geom/hanging.ts';
import type {Editor} from '../app/editor.ts';
import {poseOf} from '../build/motion.ts';
import {isGround, type HouseModel, type Part} from '../build/types.ts';
import {isShown} from '../catalog/fixed.ts';
import {itemType, lightsOf} from '../catalog/index.ts';
import {beamOf} from '../catalog/projection.ts';
import {dormerWindows, pointedAt, windowPart} from '../geom/dormer-windows.ts';
import {groundRoofs} from '../geom/ground-roofs.ts';
import type {MeshData} from '../geom/mesh.ts';
import {openingPlace} from '../geom/openings.ts';
import {isIndoors, levelRooms} from '../geom/rooms.ts';
import {stairLayoutOf} from '../geom/stairs.ts';
import {boundsOf, lerp, nearestOnSegment, pointInPolygon} from '../geom/vec.ts';
import {DEFAULTS} from '../model/doc.ts';
import type {EntityRef, HomeDoc, Id, Level, Wall} from '../model/types.ts';
import type {Pane} from './daylight.ts';
import {isDoor} from './arrive.ts';
import {cornersOf} from './camera.ts';
import type {Standing} from './contact.ts';
import {Ground} from './ground.ts';
import {BODY, covers, footprint, type Print} from './nav.ts';
import {Crowd, Geometries, geometryOf, refill} from './crowd.ts';
import {capOf, clipBelow, topOf, type Segment} from './cut.ts';
import type {Look, MaterialLibrary} from './materials.ts';
import {CUT, hides, LOW, roomsBeside, type Block, type Fence, type Sight} from './overview.ts';

const LIFT = 3.6;

interface Entry {
    part: Part;
    mesh: Mesh;
    /** the whole form, in the state it is in, before any cut */
    shape: MeshData;
    box: Box3 | null;
    /** faded: the pointer goes through it */
    veiled: boolean;
    /** highest point, in the mesh's own coordinates */
    top: number;
    cutAt: number;
    /** the form whose geometry it shares; null when it has one of its own */
    shared: MeshData | null;
    rev: number;
    /** the wall whose cut it takes part in */
    wallId: Id | null;
    /** a door that opens for whoever walks: how far, instead of what the document says */
    ajar?: number;
}
interface WallState { wall: Wall; level: Level; top: number; now: number; goal: number; away: boolean; cap: Mesh | null; parts: Entry[]; /** what the cut was made of */ cut: string }

export interface Hit { ref: EntityRef; point: Vector3; /** of the surface, in the world */ normal: Vector3; part: Part }
/** The building itself, without furniture and garden. */
export const isHouse = (p: Part): boolean => !['item', 'barrier'].includes(p.ref.kind) && !isGround(p);

export interface Obstacle { kind: 'item' | 'stair' | 'house'; id: Id; /** with a body's width around it */ box: Box3; /** is there no room for a body at this place? */ hit(x: number, z: number): boolean }
/** worked out when somebody comes near, and kept with the form */
const prints = new WeakMap<MeshData, Map<string, Print | null>>();
const ids = new WeakMap<MeshData, number>();
let lastId = 0;
const idOf = (m: MeshData): number => {
    if (!ids.has(m)) ids.set(m, ++lastId);
    return ids.get(m)!;
};

/** By the light of a day a ceiling is a little lighter than the walls, a slope a little darker. */
const isRoof = ({role, ref}: Part): boolean => role === 'roof' || role === 'roof-trim' || role === 'roof-lining' || ref.kind === 'roofWindow' || ref.kind === 'dormer';
const TONE: Partial<Record<Part['role'], number>> = {ceiling: 1.05, 'roof-lining': 0.96};

export class HouseScene {
    readonly root = new Group();
    /** something visible has changed: shadows and pictures are out of date */
    changed = true;
    #entries = new Map<string, Entry>();
    #levels = new Map<Id, {group: Group; crowd: Crowd; lift: number; goal: number}>();
    #walls = new Map<Id, WallState>();
    #model: HouseModel | null = null;
    /** the furniture before the gesture that is going on */
    #placed: HomeDoc['items'] = {};
    #doc: HomeDoc | null = null;
    #roof = {now: 1, goal: 1};
    #veils = new Map<Material, Material>();
    #editor: Editor;
    #materials: MaterialLibrary;
    #lampsOn: (ref: EntityRef) => {color: string; power: number} | null = () => null;
    #raycaster = new Raycaster();
    #within = false;
    /** the pieces that are switched off with the furniture: not seen, and nobody bumps into them */
    #gone: ReadonlySet<Id> = new Set();
    /** the house as it is, for a picture: every storey, the roof on, no wall out of the way */
    whole = false;
    #geometries = new Geometries();
    #rev = 0;
    /** doors that stand open for whoever walks */
    #ajar = new Set<Id>();

    constructor(editor: Editor, materials: MaterialLibrary) {
        this.#editor = editor;
        this.#materials = materials;
        this.#raycaster.layers.enableAll();
    }

    set lamps(fn: (ref: EntityRef) => {color: string; power: number} | null) {
        this.#lampsOn = fn;
    }

    get model(): HouseModel | null {
        return this.#model;
    }

    // --- keeping step --------------------------------------------------------------------------------------------
    sync(force = false, model = this.#editor.model, doc = this.#editor.store.doc): void {
        if (model === this.#model && !force) return;
        const docChanged = this.#doc !== doc;
        this.#model = model;
        this.#doc = doc;
        this.#syncLevels(doc);
        this.#materials.begin();
        const seen = new Set<string>();
        for (const part of model.parts) {
            seen.add(part.key);
            const e = this.#entries.get(part.key);
            if (e && e.part === part && !force) {
                this.#materials.get(part.finish, this.#look(part));
                continue;
            }
            if (e) this.#update(e, part);
            else this.#add(part);
        }
        for (const [key, e] of this.#entries) if (!seen.has(key)) this.#remove(key, e);
        if (docChanged || force) this.#syncWalls(doc);
        this.#materials.end();
        this.applyVisibility();
        this.changed = true;
    }

    #look(part: Part): Look {
        const glow = part.glow || (part.role === 'glass' && part.ref.kind !== 'item') || part.gleam ? this.#lampsOn(part.ref) : null;
        const tone = TONE[part.role];
        return {...(tone ? {tone} : {}), ...(part.role === 'glass' ? {glass: true} : {}), ...(part.doubleSided ? {doubleSided: true} : {}), ...(glow && part.gleam ? {gleam: {...part.gleam, ...glow}} : {}), ...(glow && (part.glow || part.role === 'glass') ? {glow, ...(part.bulbs ? {bulbs: part.bulbs} : {})} : {}), ...(part.picture ? {picture: part.picture} : {})};
    }
    #add(part: Part): void {
        const mesh = new Mesh(this.#geometries.take(part.mesh), this.#materials.get(part.finish, this.#look(part)));
        const e: Entry = {part, mesh, shape: part.mesh, box: null, veiled: false, top: topOf(part.mesh), cutAt: Infinity, shared: part.mesh, rev: 0, wallId: null};
        mesh.matrixAutoUpdate = false;
        mesh.userData.entry = e;
        mesh.name = part.key;
        this.#entries.set(part.key, e);
        this.#dress(e);
    }
    #update(e: Entry, part: Part): void {
        const old = e.part;
        e.part = part;
        if (old.mesh !== part.mesh || old.state !== part.state) this.#reshape(e, poseOf(part).mesh);
        this.#dress(e);
    }
    #dress(e: Entry): void {
        const {part, mesh} = e;
        e.rev = ++this.#rev;
        mesh.material = this.#materials.get(part.finish, this.#look(part));
        const see = (mesh.material as Material).transparent;
        mesh.castShadow = !see && !this.#inOwnLight(part);
        mesh.receiveShadow = !see;
        const group = this.#levels.get(part.levelId)?.group ?? this.root;
        if (mesh.parent !== group) group.add(mesh);
        this.#pose(e);
    }
    /** A lamp must not stand in its own light; a tree with candles only while they burn. */
    #inOwnLight({ref}: Part): boolean {
        const item = ref.kind === 'item' ? this.#editor.store.doc.items[ref.id] : undefined, type = itemType(item?.type ?? '');
        return !!item && lightsOf(type, item, item.params).length > 0 && (!type!.lamp || this.#lampsOn(ref) !== null);
    }
    /** Place it; a leaf or shutter as far open as it is. */
    #pose(e: Entry): void {
        const {part, mesh} = e;
        if (!part.node) return;
        const pose = poseOf(part, e.ajar ?? part.state);
        mesh.matrix.makeRotationFromEuler(new Euler(pose.rotationX, pose.rotationY, 0, 'YXZ')).setPosition(...pose.position);
        if (part.node.mirrored) mesh.matrix.multiply(new Matrix4().makeScale(-1, 1, 1));
        mesh.matrixWorldNeedsUpdate = true;
        if (pose.mesh !== e.shape) this.#reshape(e, pose.mesh);
    }
    #reshape(e: Entry, shape: MeshData): void {
        e.shape = shape;
        e.box = null;
        e.top = topOf(shape);
        // of a wall that is cut the whole is not needed: `#syncWalls` cuts the new one
        if (e.cutAt !== Infinity) {
            e.cutAt = NaN;
            return;
        }
        this.#form(e, shape, true);
    }
    #form(e: Entry, m: MeshData | null, shared: boolean): void {
        const {shared: old, mesh} = e, own = mesh.geometry;
        e.shared = m && shared ? m : null;
        if (m && shared && old) {
            mesh.geometry = this.#geometries.exchange(old, m);
            return;
        }
        if (m && !shared && !old && refill(own, m)) return;
        // the new one first: the old may be the same
        if (m) mesh.geometry = shared ? this.#geometries.take(m) : geometryOf(m);
        if (old) this.#geometries.drop(old);
        else own.dispose();
    }
    #remove(key: string, e: Entry): void {
        e.mesh.removeFromParent();
        this.#form(e, null, false);
        this.#entries.delete(key);
    }

    #syncLevels(doc: HomeDoc): void {
        const ids = new Set(doc.levels.map(l => l.id));
        for (const l of doc.levels) {
            if (this.#levels.has(l.id)) continue;
            const group = new Group();
            group.name = l.id;
            this.root.add(group);
            const crowd = new Crowd();
            group.add(crowd.group);
            this.#levels.set(l.id, {group, crowd, lift: 0, goal: 0});
        }
        for (const [id, l] of this.#levels) {
            if (ids.has(id)) continue;
            l.group.removeFromParent();
            l.crowd.dispose();
            this.#levels.delete(id);
        }
    }

    /** Lamps have gone on or off. */
    relight(): void {
        for (const e of this.#entries.values()) {
            if (e.part.glow || e.part.gleam || e.part.role === 'glass') e.mesh.material = this.#materials.get(e.part.finish, this.#look(e.part));
            if (e.part.ref.kind === 'item' && itemType(this.#editor.store.doc.items[e.part.ref.id]?.type ?? '')?.lamp) e.mesh.castShadow = !(e.mesh.material as Material).transparent && !this.#inOwnLight(e.part);
        }
        this.changed = true;
    }

    // --- walls that give way -------------------------------------------------------------------------------------
    #syncWalls(doc: HomeDoc): void {
        const before = this.#walls;
        this.#walls = new Map();
        for (const wall of Object.values(doc.walls)) {
            const level = doc.levels.find(l => l.id === wall.levelId);
            if (!level) continue;
            const old = before.get(wall.id);
            before.delete(wall.id);
            this.#walls.set(wall.id, {
                wall, level, top: 0, now: old && old.now < old.top - 1e-3 ? old.now : Infinity, goal: old?.goal ?? Infinity, away: old?.away ?? false, cap: old?.cap ?? null, parts: [], cut: old?.cut ?? '',
            });
        }
        for (const w of before.values()) this.#dropCap(w);
        for (const e of this.#entries.values()) {
            const id = this.#wallOf(doc, e.part);
            e.wallId = id;
            const w = id ? this.#walls.get(id) : undefined;
            if (!w) {
                if (e.cutAt !== Infinity) this.#cutEntry(e, Infinity, []);
                continue;
            }
            w.parts.push(e);
            if (e.part.ref.kind === 'wall') w.top = Math.max(w.top, e.top);
        }
        for (const w of this.#walls.values()) this.#cutWall(w);
    }
    #wallOf(doc: HomeDoc, part: Part): Id | null {
        const {kind, id} = part.ref;
        if (kind === 'wall') return id;
        if (kind === 'opening') return doc.openings[id]?.wallId ?? null;
        if (kind !== 'item') return null;
        // what hangs on a wall goes with it
        const it = doc.items[id];
        if (!it || it.elevation < 0.25 || itemType(it.type)?.mount !== 'wall') return null;
        let best: Id | null = null, near = 0.08;
        for (const w of Object.values(doc.walls)) {
            if (w.levelId !== it.levelId) continue;
            const d = nearestOnSegment({x: it.x, y: it.y}, w.a, w.b).d - w.thickness / 2 - Math.min(it.d, it.w) / 2;
            if (d < near) {
                near = d;
                best = w.id;
            }
        }
        return best;
    }
    #dropCap(w: WallState): void {
        w.cap?.removeFromParent();
        w.cap?.geometry.dispose();
        w.cap = null;
    }
    #cutEntry(e: Entry, height: number, edges: Segment[]): void {
        const local = height - (e.part.node ? poseOf(e.part).position[1] : 0);
        const at = local >= e.top - 1e-4 ? Infinity : local;
        // edges are needed again for the wall's cap even when this part is already cut there
        if (at === Infinity && e.cutAt === Infinity) return;
        e.cutAt = at;
        if (at === Infinity) this.#form(e, e.shape, true);
        else this.#form(e, clipBelow(e.shape, at, edges), false);
    }
    #cutWall(w: WallState): void {
        const whole = w.now >= w.top - 1e-3;
        const height = whole ? Infinity : w.now;
        // dragging one wall leaves the cuts of the others as they are
        const cut = `${height}|${w.parts.length}|${w.parts.reduce((n, e) => Math.max(n, e.rev), 0)}`;
        if (cut === w.cut) return;
        w.cut = cut;
        const edges: Segment[] = [];
        for (const e of w.parts) {
            if (e.part.ref.kind === 'item') continue;
            const own: Segment[] = [];
            this.#cutEntry(e, height, own);
            if (e.part.ref.kind === 'wall') edges.push(...own);
        }
        this.#dropCap(w);
        if (whole) return;
        const cap = capOf(edges, height);
        if (!cap) return;
        const mesh = new Mesh(geometryOf(cap), this.#materials.get(DEFAULTS.wallTop));
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.userData.wallId = w.wall.id;
        this.#levels.get(w.level.id)?.group.add(mesh);
        w.cap = mesh;
    }

    /** Decides which walls give way for a camera; true when something has begun to move. */
    aimWalls(camera: Vector3): boolean {
        const s = this.#editor.settings, doc = this.#editor.store.doc;
        let moving = false;
        const inside = !this.whole && s.camera === 'orbit' && s.levels !== 'all';
        for (const w of this.#walls.values()) {
            let goal = Infinity;
            const lift = this.#levels.get(w.level.id)?.lift ?? 0;
            const shown = inside && (s.levels === 'exploded' || w.level.id === this.#editor.store.levelId) && !this.#covered(w);
            if (shown && s.wallView === 'cut') goal = w.level.elevation + CUT;
            else if (shown && s.wallView === 'auto') {
                w.away = this.#inTheWay(doc, w, camera, lift);
                // of one that hangs nothing is left at that height, not even something to pull at: while it is selected it stays
                if (w.away && !(hangs(w.wall) && this.#editor.store.isSelected('wall', w.wall.id))) goal = w.level.elevation + LOW;
            }
            const g = Math.min(goal, w.top);
            if (w.now === Infinity || w.now > w.top) w.now = w.top;
            if (Math.abs(g - w.goal) > 1e-6) w.goal = g;
            if (Math.abs(w.now - w.goal) > 1e-4) moving = true;
        }
        return moving;
    }
    /** A solid roof lies over it: one looks at the house from outside. */
    #covered({wall, level}: WallState): boolean {
        const mid = lerp(wall.a, wall.b, 0.5), ground = groundRoofs(this.#editor.store.doc);
        return this.#roof.goal > 0.5 && Object.values(this.#editor.store.doc.roofs).some(r => r.levelId === level.id && !r.hidden && !ground.has(r.id) && (
            pointInPolygon(mid, r.footprint) || r.footprint.some((p, i) => nearestOnSegment(mid, p, r.footprint[(i + 1) % r.footprint.length]!).d < wall.thickness)));
    }
    #inTheWay(doc: HomeDoc, w: WallState, camera: Vector3, lift: number): boolean {
        return hides(w.wall, () => roomsBeside(w.wall, Object.values(doc.rooms).filter(r => r.levelId === w.level.id && r.auto).map(r => r.polygon)), w.top + lift, camera, w.away);
    }
    /** What one needs to know to look for the best view of a room or a part of the garden: the walls and the things around it, as they are when its storey is cut open. */
    sight(id: Id): Sight | null {
        const doc = this.#editor.store.doc, s = this.#editor.settings, place = doc.rooms[id] ?? doc.zones[id], level = doc.levels.find(l => l.id === place?.levelId);
        if (!place || !level) return null;
        const room = doc.rooms[id], indoors = !!room && isIndoors(doc, room), floor = level.elevation;
        const auto = Object.values(doc.rooms).filter(r => r.levelId === level.id && r.auto).map(r => r.polygon);
        const walls: Fence[] = [...this.#walls.values()].filter(w => w.level === level && !w.wall.hidden).map(w => {
            const open = !this.#covered(w);
            return {
                a: w.wall.a, b: w.wall.b, thickness: w.wall.thickness, z0: floor + Math.min(w.wall.base ?? 0, w.wall.baseB ?? w.wall.base ?? 0), top: w.top, stands: open && s.wallView === 'cut' ? Math.min(w.top, floor + CUT) : w.top,
                beside: open && s.wallView === 'auto' ? roomsBeside(w.wall, auto) : null,
            };
        });
        const without = indoors ? [] : levelRooms(doc, level.id).exteriors, blocks: Block[] = [], pieces: Block[] = [];
        for (const i of Object.values(doc.items)) {
            if (this.#gone.has(i.id)) continue;
            const type = itemType(i.type), z0 = (doc.levels.find(l => l.id === i.levelId)?.elevation ?? floor) + i.elevation;
            // a tree reaches past the storey it stands on; what hangs on a wall goes with it
            if ((i.levelId !== level.id && (z0 > floor || z0 + i.h < floor + 0.3)) || i.hidden || (type?.mount === 'wall' && i.elevation > 0.9) || i.h < 0.06) continue;
            const here = i.levelId === level.id && type?.mount !== 'ceiling' && pointInPolygon(i, place.polygon) && !without.some(r => pointInPolygon(i, r));
            // under a crown and under a sunshade one sees through
            const from = /^tree-/.test(i.type) ? 0.25 : /^parasol/.test(i.type) ? 0.75 : /^(pergola|carport)/.test(i.type) ? 0.9 : 0, k = /^tree-/.test(i.type) ? 0.75 : 1;
            (here ? pieces : blocks).push({x: i.x, y: i.y, hw: (i.w / 2) * k, hd: (i.d / 2) * k, rotation: i.rotation, z0: z0 + from * i.h, z1: z0 + i.h});
        }
        for (const x of Object.values(doc.stairs)) if (x.levelId === level.id && !x.hidden) for (const step of stairLayoutOf(doc, x).steps) {
            const b = boundsOf(step.polygon);
            if (b) blocks.push({x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2, hw: (b.maxX - b.minX) / 2, hd: (b.maxY - b.minY) / 2, rotation: 0, z0: step.z - 0.3, z1: step.z});
        }
        for (const b of Object.values(doc.barriers)) {
            if (b.levelId !== level.id || b.hidden || (b.kind !== 'hedge' && b.kind !== 'fence')) continue;
            b.points.forEach((p, i) => {
                const q = b.points[i + 1] ?? (b.closed ? b.points[0] : undefined);
                if (q) walls.push({a: p, b: q, thickness: b.kind === 'hedge' ? 0.5 : 0.1, z0: floor + b.elevation, top: floor + b.elevation + b.height, stands: floor + b.elevation + b.height, beside: null});
            });
        }
        // the roof is only a hint there, the windows in it are not
        for (const [kind, all] of [['dormer', doc.dormers], ['roofWindow', doc.roofWindows]] as const) for (const x of Object.values(all)) {
            const box = this.bounds([{kind, id: x.id}]);
            if (box.isEmpty()) continue;
            const c = box.getCenter(new Vector3()), h = box.getSize(new Vector3()).multiplyScalar(0.5);
            blocks.push({x: c.x, y: c.z, hw: h.x, hd: h.z, rotation: 0, z0: box.min.y, z1: box.max.y});
        }
        const {groundElevation: y} = doc.site, deep = new Set(doc.levels.filter(l => l.elevation < y - 0.5).map(l => l.id));
        const rooms = Object.values(doc.rooms).filter(r => deep.has(r.levelId)), around = Object.values(doc.walls).filter(w => deep.has(w.levelId));
        return {
            outline: place.polygon, without, floor, above: floor + (indoors ? level.height + 0.5 : 2.5), height: indoors ? Math.min(1.8, level.height) : 0, walls, blocks, pieces,
            ...(deep.has(level.id) ? {ground: {y, open: p => rooms.some(r => pointInPolygon(p, r.polygon)) || around.some(w => nearestOnSegment(p, w.a, w.b).d < w.thickness / 2)}} : {}),
        };
    }

    /** The camera is in a room, under its ceiling: then there is something over it, whatever is chosen for the view from above. */
    enter(eye: Vector3): void {
        const {settings: s, store} = this.#editor, l = store.doc.levels.find(x => x.id === store.levelId);
        // a little leeway, or it flickers at the ceiling
        const y = l ? eye.y - l.elevation : 0;
        const on = !!l && s.camera === 'orbit' && s.levels === 'current' && s.wallView !== 'cut' && y > 0 && y < l.height - (this.#within ? 0.02 : 0.15)
            && Object.values(store.doc.rooms).some(r => r.levelId === l.id && pointInPolygon({x: eye.x, y: eye.z}, r.polygon));
        if (on === this.#within) return;
        this.#within = on;
        this.applyVisibility();
        this.changed = true;
    }

    // --- what is shown -------------------------------------------------------------------------------------------
    applyVisibility(): void {
        const e = this.#editor, s = e.settings, doc = e.store.doc;
        const current = doc.levels.find(l => l.id === e.store.levelId);
        const walk = s.camera === 'walk' || this.#within || this.whole, held = this.#held();
        this.#switch(doc, held);
        doc.levels.forEach((l, i) => {
            const g = this.#levels.get(l.id);
            if (!g) return;
            g.group.visible = !l.hidden && (walk || s.levels !== 'current' || !current || l.elevation <= current.elevation + 1e-6);
            g.goal = s.levels === 'exploded' && !walk ? i * LIFT : 0;
        });
        // a hint of the roof stays over the storey under it
        this.#roof.goal = walk ? 1 : !s.showRoof ? 0 : this.#insideWork() ? 0.06 : 1;
        for (const x of this.#entries.values()) {
            const {role, ref} = x.part;
            let on = true;
            if (isRoof(x.part)) {
                on = this.#roof.now > 0.02 && !(role === 'roof-lining' && this.#roof.now < 0.98);
                // a dormer and a roof window are the attic's windows: they stay, to be seen and taken, when the roof is out of the way
                this.#veil(x, s.showRoof && (ref.kind === 'roofWindow' || ref.kind === 'dormer') ? 1 : this.#roof.now);
            }
            else if (role === 'ceiling') on = s.showCeilings || walk;
            else if (ref.kind === 'item') {
                on = this.whole || !this.#gone.has(ref.id);
                const w = x.wallId ? this.#walls.get(x.wallId) : undefined;
                if (on && w && w.now < Math.min(w.top - 0.02, w.level.elevation + (doc.items[ref.id]?.elevation ?? 0) + 0.1)) on = held.has(ref.id);
            }
            if (x.mesh.visible !== on) {
                x.mesh.visible = on;
                this.changed = true;
            }
        }
    }

    #switch(doc: HomeDoc, held: ReadonlySet<Id>): void {
        const gone = new Set(this.#editor.settings.showFurniture ? [] : Object.values(doc.items).filter(i => !isShown(i, false, held)).map(i => i.id));
        if (gone.size === this.#gone.size && [...gone].every(id => this.#gone.has(id))) return;
        this.#gone = gone;
        // what stands in the way is another matter now
        this.#room = {model: null, lists: new Map()};
        this.relight();
    }
    /** Is a piece there, as far as the switch for the furniture goes? */
    there(id: Id): boolean {
        return this.whole || !this.#gone.has(id);
    }

    /** What one works on is seen whatever its wall does: what is selected, the piece in the hand, the screen a projector looks at. */
    #held(): ReadonlySet<Id> {
        const {store} = this.#editor, items = store.doc.items;
        if (!store.busy) this.#placed = items;
        const ids = new Set(store.selection.filter(r => r.kind === 'item').map(r => r.id));
        if (this.#placed !== items) for (const id in items) if (!(id in this.#placed)) ids.add(id);
        for (const id of [...ids]) {
            const screen = items[id] && beamOf(store.doc, items[id])?.screen;
            if (screen) ids.add(screen.id);
        }
        return ids;
    }
    /** The storey under the roof is in hand, not the whole house: the roof is in the way, unless it is what one works on. */
    #insideWork(): boolean {
        const e = this.#editor;
        if (e.settings.levels !== 'current' || /roof|dormer/.test(e.tool?.id ?? '')) return false;
        const ground = groundRoofs(e.store.doc);
        return !e.store.selection.some(r => (r.kind === 'roof' && !ground.has(r.id)) || r.kind === 'dormer' || r.kind === 'dormerWindow' || r.kind === 'roofWindow');
    }
    /** A roof on its way in or out is see-through and lets the sun in. */
    #veil(x: Entry, now: number): void {
        const whole = this.#materials.get(x.part.finish, this.#look(x.part));
        x.veiled = now < 0.5;
        if (now >= 0.98) {
            x.mesh.material = whole;
            x.mesh.castShadow = !whole.transparent;
            return;
        }
        let thin = this.#veils.get(whole);
        if (!thin) {
            thin = whole.clone();
            thin.transparent = true;
            thin.depthWrite = false;
            this.#veils.set(whole, thin);
        }
        thin.opacity = whole.opacity * now;
        x.mesh.material = thin;
        x.mesh.castShadow = false;
    }

    /** One step of everything that moves by itself; true while something still does. */
    animate(dt: number, still: boolean): boolean {
        let busy = false;
        const k = still ? 1 : 1 - Math.exp(-dt / 0.07);
        for (const l of this.#levels.values()) {
            if (l.lift === l.goal) continue;
            l.lift += (l.goal - l.lift) * k;
            if (Math.abs(l.goal - l.lift) < 0.002) l.lift = l.goal;
            l.group.position.y = l.lift;
            busy = true;
        }
        for (const w of this.#walls.values()) {
            if (Math.abs(w.now - w.goal) <= 1e-4) continue;
            w.now += (w.goal - w.now) * k;
            if (Math.abs(w.now - w.goal) < 0.004) w.now = w.goal;
            this.#cutWall(w);
            busy = true;
        }
        const r = this.#roof;
        if (r.now === 1) {
            for (const m of this.#veils.values()) m.dispose();
            this.#veils.clear();
        }
        if (r.now !== r.goal) {
            r.now += (r.goal - r.now) * k;
            if (Math.abs(r.now - r.goal) < 0.02) r.now = r.goal;
            busy = true;
        }
        if (busy) {
            this.applyVisibility();
            this.changed = true;
        }
        return busy;
    }

    /** Doors open for whoever walks up to them and close behind; `feet` null: everything as it was. True while one moves. */
    openDoors(feet: Vector3 | null, going: Vector3, dt: number, still: boolean): boolean {
        const doc = this.#editor.store.doc, near = new Map<Id, boolean>();
        const isNear = (id: Id): boolean => {
            let n = near.get(id);
            if (n === undefined) {
                const o = doc.openings[id], w = o && doc.walls[o.wallId], base = doc.levels.find(l => l.id === w?.levelId)?.elevation ?? 0;
                n = false;
                if (feet && w && isDoor(o) && Math.abs(feet.y - base) < 1) {
                    const {p} = openingPlace(o, w);
                    const x = p.x - feet.x, z = p.y - feet.z, d = Math.hypot(x, z);
                    // who only stands there and looks around keeps the door shut; who is in it, or on the way back, does not get it in the face
                    n = d < 0.9 + o.width / 2 && (this.#ajar.has(id) || x * going.x + z * going.z > 0.3 * d);
                    if (n) this.#ajar.add(id);
                }
                if (!n) {
                    this.#ajar.delete(id);
                }
                near.set(id, n);
            }
            return n;
        };
        let busy = false;
        for (const e of this.#entries.values()) {
            const {part} = e;
            if (part.ref.kind !== 'opening' || !part.node || !part.motion || part.motion.type === 'roll' || part.motion.type === 'gather') continue;
            const own = part.state ?? 0, goal = isNear(part.ref.id) ? Math.max(own, 0.92) : own, now = e.ajar ?? own;
            if (now === goal) {
                if (goal === own) delete e.ajar;
                continue;
            }
            const next = now + (goal - now) * (still ? 1 : 1 - Math.exp(-dt / 0.16));
            e.ajar = Math.abs(next - goal) < 0.01 ? goal : next;
            e.rev = ++this.#rev;
            this.#pose(e);
            busy = true;
        }
        if (busy) this.changed = true;
        return busy;
    }

    /** To be called when something has changed, before a picture is drawn. */
    arrange(): void {
        const by = new Map<Id, Entry[]>();
        for (const e of this.#entries.values()) {
            const list = by.get(e.part.levelId);
            if (list) list.push(e);
            else by.set(e.part.levelId, [e]);
        }
        for (const [id, l] of this.#levels) l.crowd.arrange(by.get(id) ?? []);
    }

    /** Everything on levels whose floor lies below an elevation: there the ground is dug away. */
    below(elevation: number): Mesh[] {
        const deep = new Set(this.#editor.store.doc.levels.filter(l => l.elevation < elevation).map(l => l.id));
        return [...this.#entries.values()].filter(e => deep.has(e.part.levelId) && ['wall', 'wall-top', 'floor', 'slab'].includes(e.part.role)).map(e => e.mesh);
    }
    /** The furniture of a storey, and a key that is another one whenever something of it has moved. */
    standing(levelId: Id): Standing {
        const list = [...this.#entries.values()].filter(e => e.part.levelId === levelId && e.part.ref.kind === 'item' && e.part.role !== 'glass' && e.mesh.visible && e.mesh.parent?.visible);
        const l = this.#levels.get(levelId), floor = (this.#editor.store.doc.levels.find(x => x.id === levelId)?.elevation ?? 0) + (l?.lift ?? 0);
        return {meshes: list.map(e => e.mesh), key: [levelId, floor.toFixed(3), list.length, ...list.map(e => `${e.mesh.id}.${e.rev}`)].join(), floor};
    }
    /** The glass in the outside of the house, one entry for each window. */
    panes(): Pane[] {
        const doc = this.#editor.store.doc, found = new Map<Id, {e: Entry; box: Box3}>();
        this.root.updateMatrixWorld();
        for (const e of this.#entries.values()) {
            const {role, ref} = e.part;
            if (role !== 'glass' || !(ref.kind === 'opening' || ref.kind === 'roofWindow' || ref.kind === 'dormer')) continue;
            e.box ??= new Box3().setFromArray(e.shape.positions);
            // each window of a dormer lets in light of its own
            const key = ref.kind === 'dormer' && windowPart(ref.part ?? '').id ? `${ref.id}:${windowPart(ref.part!).id}` : ref.id;
            const box = e.box.clone().applyMatrix4(e.mesh.matrixWorld), f = found.get(key);
            if (f) f.box.union(box);
            else found.set(key, {e, box});
        }
        return [...found].flatMap(([id, {e, box}]): Pane[] => {
            const o = doc.openings[id], wall = o ? doc.walls[o.wallId] : undefined, size = box.getSize(new Vector3());
            const n = e.shape.normals;
            const normal = wall ? new Vector3(wall.a.y - wall.b.y, 0, wall.b.x - wall.a.x) : new Vector3(n[0], n[1], n[2]).transformDirection(e.mesh.matrixWorld);
            if (normal.lengthSq() < 1e-9) return [];
            normal.normalize();
            const across = Math.abs(normal.x) > Math.abs(normal.z) ? [size.z, size.x] : [size.x, size.z];
            const {ref} = e.part, dormer = ref.kind === 'dormer' ? doc.dormers[ref.id] : undefined, own = windowPart(ref.part ?? '').id;
            const shutter = dormer ? dormerWindows(dormer).find(w => w.id === own)?.shutter : (o ?? doc.roofWindows[id])?.shutter;
            return [{
                id, levelId: e.part.levelId, centre: box.getCenter(new Vector3()), normal, open: 1 - (shutter?.closed ?? 0),
                // an open leaf reaches into the room: the hole in the wall counts
                width: o?.width ?? across[0]!, height: o?.height ?? Math.hypot(size.y, across[1]!),
            }];
        });
    }
    mirrors(): Mesh[] {
        return [...this.#entries.values()].filter(e => e.part.finish.material === 'mirror' && e.cutAt === Infinity && e.mesh.visible && e.mesh.parent?.visible).map(e => e.mesh);
    }
    shows(levelId: Id): boolean {
        return this.#levels.get(levelId)?.group.visible ?? false;
    }
    /** in a room with everything over it */
    get within(): boolean {
        return this.#within;
    }
    lift(levelId: Id): number {
        return this.#levels.get(levelId)?.lift ?? 0;
    }

    // --- asking --------------------------------------------------------------------------------------------------
    pick(ray: Ray, far = 1000, only?: (part: Part) => boolean): Hit | null {
        return this.#hits(ray, far, only).next().value ?? null;
    }
    /** Everything along the ray, the nearest first. */
    pickAll(ray: Ray): EntityRef[] {
        const seen = new Set<Id>();
        return [...this.#hits(ray, 1000)].map(h => h.ref).filter(r => !seen.has(r.id) && seen.add(r.id));
    }
    *#hits(ray: Ray, far: number, only?: (part: Part) => boolean): Generator<Hit, undefined> {
        this.#raycaster.ray.copy(ray);
        this.#raycaster.near = 0.01;
        this.#raycaster.far = far;
        const list: Object3D[] = [];
        for (const g of this.#levels.values()) if (g.group.visible) {
            for (const c of g.group.children) if (c.visible && !(c.userData.entry as Entry | undefined)?.veiled && (!only || (c.userData.entry && only((c.userData.entry as Entry).part)))) list.push(c);
        }
        this.root.updateMatrixWorld();
        for (const h of this.#raycaster.intersectObjects(list, false)) {
            const e = h.object.userData.entry as Entry | undefined;
            const normal = h.normal?.clone().transformDirection(h.object.matrixWorld) ?? new Vector3(0, 1, 0);
            if (e) {
                yield {ref: pointedAt(e.part.ref), point: h.point, normal, part: e.part};
                continue;
            }
            const wallId = h.object.userData.wallId as Id | undefined;
            const w = wallId ? this.#walls.get(wallId) : undefined;
            const part = w?.parts[0]?.part;
            if (w && part) yield {ref: {kind: 'wall', id: w.wall.id, part: 'top'}, point: h.point, normal, part};
        }
        return undefined;
    }
    #room: {model: HouseModel | null; lists: Map<number, Obstacle[]>; ground?: Ground} = {model: null, lists: new Map()};
    /** What stands in the way of somebody whose feet are at a height: walls, panes, railings, furniture. Doors that open do not. */
    obstacles(floor: number): readonly Obstacle[] {
        if (this.#room.model !== this.#model) this.#room = {model: this.#model, lists: new Map()};
        const at = Math.round(floor * 1000), known = this.#room.lists.get(at);
        if (known) return known;
        const {doc} = this.#editor.store, list: Obstacle[] = [];
        this.root.updateMatrixWorld();
        // a wardrobe is closed only with its doors: the parts of a thing count together
        const things = new Map<string, Entry[]>();
        for (const e of this.#entries.values()) {
            const {role, ref} = e.part, item = ref.kind === 'item';
            if (item && this.#gone.has(ref.id)) continue;
            if (!item && !['stair', 'wall', 'glass', 'frame', 'railing', 'barrier', 'roof-lining'].includes(role)) continue;
            // its sides are closed anyway (Walker), and its posts stand beside the way onto it
            if (role === 'railing' && ref.kind === 'stair') continue;
            if (e.part.node && ref.kind === 'opening' && isDoor(doc.openings[ref.id])) continue;
            // one brushes it aside, and it hangs before the way to the terrace
            if (item && doc.items[ref.id]?.type === 'curtain') continue;
            // one steps over the cable of a wall box
            if (e.part.cable !== undefined && e.part.key.includes(':plug')) continue;
            // what lies on a roof is tilted, and nobody walks there
            if (Math.abs(e.mesh.matrixWorld.elements[5]! - 1) > 1e-3) continue;
            const key = item ? ref.id : e.part.key, all = things.get(key);
            if (all) all.push(e);
            else things.set(key, [e]);
        }
        // under a slope one ducks; a wall that ends in mid-air has an edge for the head
        const hanging = (ref: EntityRef): boolean => ref.kind === 'wall' && !!doc.walls[ref.id] && hangs(doc.walls[ref.id]!);
        for (const all of things.values()) {
            const {role, ref} = all[0]!.part, item = ref.kind === 'item', from = floor + (item ? 0.25 : 0.45), to = floor + (item || role === 'stair' || hanging(ref) ? 1.75 : 1.35);
            const boxes = all.map(e => new Box3().setFromArray(e.part.mesh.positions).applyMatrix4(e.mesh.matrixWorld)), box = new Box3();
            const near = all.filter((_, i) => !boxes[i]!.isEmpty() && boxes[i]!.max.y >= from && boxes[i]!.min.y <= to);
            for (const [i, e] of all.entries()) if (near.includes(e)) box.union(boxes[i]!);
            if (box.isEmpty()) continue;
            box.expandByScalar(1.5 * BODY);
            const first = near[0]!.mesh.matrixWorld, m = first.elements, y = m[13]!, back = first.clone().invert();
            let p: Print | null | undefined;
            const hit = (x: number, z: number): boolean => {
                if (p === undefined) {
                    const pieces = near.map(e => ({mesh: e.part.mesh, matrix: back.clone().multiply(e.mesh.matrixWorld).elements}));
                    const key = [(from - y).toFixed(2), item, ...pieces.map(q => `${idOf(q.mesh)}:${q.matrix.map(v => v.toFixed(3)).join()}`)].join('|');
                    let known = prints.get(pieces[0]!.mesh);
                    if (!known) prints.set(pieces[0]!.mesh, known = new Map());
                    p = known.get(key);
                    if (p === undefined) known.set(key, p = footprint(pieces, from - y, to - y, item));
                }
                const dx = x - m[12]!, dz = z - m[14]!;
                return !!p && covers(p, dx * m[0]! + dz * m[2]!, dx * m[8]! + dz * m[10]!);
            };
            list.push({kind: item ? 'item' : role === 'stair' ? 'stair' : 'house', id: ref.id, box, hit});
        }
        this.#room.lists.set(at, list);
        return list;
    }
    /** What one can stand on. */
    ground(): Ground {
        if (this.#room.model !== this.#model) this.#room = {model: this.#model, lists: new Map()};
        return this.#room.ground ??= new Ground(this.#editor.store.doc, (this.#model?.parts ?? []).filter(p => p.ref.kind !== 'item' || !this.#gone.has(p.ref.id)));
    }
    /** All visible meshes of an entity (and the caps of a cut wall). */
    meshesOf(ref: EntityRef): Mesh[] {
        const out: Mesh[] = [];
        for (const e of this.#entries.values()) if ((e.part.ref.kind === ref.kind && e.part.ref.id === ref.id || ref.kind === 'dormerWindow' && pointedAt(e.part.ref).id === ref.id) && e.mesh.visible && e.mesh.parent?.visible) out.push(e.mesh);
        const cap = ref.kind === 'wall' ? this.#walls.get(ref.id)?.cap : null;
        if (cap) out.push(cap);
        return out;
    }
    bounds(refs?: readonly EntityRef[], levelId?: Id, only?: (part: Part) => boolean): Box3 {
        const box = new Box3(), one = new Box3();
        this.root.updateMatrixWorld(true);
        const add = (m: Mesh) => {
            // whole walls, also while they are low: what follows from the size must not move with them
            const e = m.userData.entry as Entry | undefined;
            if (!e) return;
            e.box ??= new Box3().setFromArray(e.shape.positions);
            if (!e.box.isEmpty()) box.union(one.copy(e.box).applyMatrix4(m.matrixWorld));
        };
        if (refs) for (const r of refs) this.meshesOf(r).forEach(add);
        else {
            for (const e of this.#entries.values()) {
                if (!e.mesh.visible || !e.mesh.parent?.visible || (levelId && e.part.levelId !== levelId)) continue;
                if (isGround(e.part) || e.part.ref.kind === 'barrier' || (only && !only(e.part))) continue;
                add(e.mesh);
            }
        }
        return box;
    }
    /** The building as it is seen now, without furniture and garden. */
    core(): Box3 {
        return this.bounds(undefined, undefined, isHouse);
    }
    /** What the picture has to hold: the outline of the house as it is, not of a box around it; storeys where they will come to rest. `plot`: with its garden. */
    outline(plot = false): Vector3[] {
        const out: Vector3[] = [];
        const lifts = new Map([...this.#levels.values()].map(l => [l.group as Object3D, l.goal - l.lift]));
        // trees and garden chairs do not count: the house is what one wants to see
        const built = [...this.#entries.values()].some(e => e.part.ref.kind === 'wall' && e.mesh.visible && e.mesh.parent?.visible);
        this.root.updateMatrixWorld(true);
        for (const e of this.#entries.values()) {
            const {role, ref, mesh} = e.part;
            // a roof on its way in belongs to the picture already, one on its way out no longer
            const seen = isRoof(e.part) ? this.#roof.goal > 0.02 : e.mesh.visible;
            if (!seen || !e.mesh.parent?.visible || role === 'ceiling' || (!plot && (isGround(e.part) || ref.kind === 'barrier' || (built && ref.kind === 'item')))) continue;
            const p = e.shape.positions, still = lifts.get(e.mesh.parent) ?? 0, from = out.length;
            if (p.length < 1200 && ref.kind !== 'item') {
                for (let i = 0; i < p.length; i += 3) out.push(new Vector3(p[i], p[i + 1], p[i + 2]).applyMatrix4(e.mesh.matrixWorld));
            } else {
                e.box ??= new Box3().setFromArray(p);
                if (mesh.positions.length) out.push(...cornersOf(e.box).map(c => c.applyMatrix4(e.mesh.matrixWorld)));
            }
            if (still) for (let i = from; i < out.length; i++) out[i]!.y += still;
        }
        return out;
    }
    dispose(): void {
        for (const [k, e] of this.#entries) this.#remove(k, e);
        for (const w of this.#walls.values()) this.#dropCap(w);
        for (const l of this.#levels.values()) l.crowd.dispose();
    }
}

