// The house as three.js objects. Kept in step with the model part by part: an unchanged part is not touched.
import {
    Box3, DoubleSide, Euler, Group, Matrix4, Mesh, Raycaster, Ray, Vector3, type Material, type Object3D,
    type PerspectiveCamera,
} from 'three';
import {hangs} from '../geom/hanging.ts';
import type {Editor} from '../app/editor.ts';
import {hangingOf, staysUp} from '../build/hung.ts';
import {Layers} from '../build/layers.ts';
import {poseOf, type PartPose} from '../build/motion.ts';
import {isEdge, roofEdges} from '../build/roof-edges.ts';
import {isGround, type HouseModel, type Part} from '../build/types.ts';
import {inFlow, isLineShown, isShown} from '../catalog/fixed.ts';
import {techCategory} from '../catalog/groups.ts';
import {itemType, lightsOf} from '../catalog/index.ts';
import type {TechCategory} from '../catalog/tech.ts';
import {isOwn} from '../catalog/types.ts';
import {beamOf} from '../catalog/projection.ts';
import {cutDormer, dormerPlace, type DormerPlace} from '../geom/dormer-place.ts';
import {dormerWindows, pointedAt, windowPart} from '../geom/dormer-windows.ts';
import {groundRoofs} from '../geom/ground-roofs.ts';
import {capOf, clipBelow, topOf, type Segment} from '../geom/level-cut.ts';
import type {MeshData} from '../geom/mesh.ts';
import {openingPlace} from '../geom/openings.ts';
import {roofCover, DORMER_WALL} from '../geom/roof.ts';
import {roofCuts} from '../geom/roof-storeys.ts';
import {isIndoors, isInHouse, levelRooms} from '../geom/rooms.ts';
import {stairLayoutOf} from '../geom/stairs.ts';
import {boundsOf, lerp, nearestOnSegment, pointInPolygon} from '../geom/vec.ts';
import {levelIdOf} from '../model/commands/index.ts';
import {DEFAULTS} from '../model/doc.ts';
import type {EntityRef, HomeDoc, Id, Level, Pt, Wall} from '../model/types.ts';
import type {Pane} from './daylight.ts';
import {doorIn} from './arrive.ts';
import {cornersOf} from './camera.ts';
import type {Standing} from './contact.ts';
import {Ground} from './ground.ts';
import {BODY, covers, footprint, type Print} from './nav.ts';
import {Ages} from '../build/ages.ts';
import type {PlantAge} from '../catalog/plants/ages.ts';
import {hedgeThickness} from '../geom/planting.ts';
import {slotOf, Crowd, Geometries, geometryOf, refill} from './crowd.ts';
import type {Look, MaterialLibrary} from './materials.ts';
import {hides, remains, roomsBeside, type Block, type Fence, type Sight} from './overview.ts';

interface Entry {
    part: Part;
    /** the storey it belongs to: lifted apart, a piece of it may go with a higher one */
    home: Id;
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
/** What hangs together and is drawn in one go. */
interface Seat { group: Group; crowd: Crowd }
/** `loft`: what is not its own but goes with it while the storeys are apart, the upper pieces of roofs and gables; it is seen as long as the storey that is from is. */
interface Storey extends Seat { loft: Seat; lift: number; goal: number }
interface WallState { wall: Wall; level: Level; top: number; now: number; goal: number; away: boolean; cap: Mesh | null; parts: Entry[]; /** what the cut was made of */ cut: string }

export interface Hit { ref: EntityRef; point: Vector3; /** of the surface, in the world */ normal: Vector3; part: Part; /** how much higher than it is it is drawn */ lift: number }
/** what is cut from the sheet of leaves is white here: every plant brings its own colour */
const LEAVES = {material: 'foliage', color: '#ffffff'};
/** seconds an attic stair takes from the ceiling to the floor */
const FOLD_TIME = 2.2;
/** How a part stands where it is, without its scale. */
const poseMatrix = (part: Part, pose: PartPose = poseOf(part), out = new Matrix4()): Matrix4 =>
    out.makeRotationFromEuler(new Euler(pose.rotationX, pose.rotationY, 0, 'YXZ')).setPosition(...pose.position);

/** What runs through the garden, or in the walls: it does not say how big a house is. */
const isRunning = (p: Part): boolean => p.ref.kind === 'barrier' || p.ref.kind === 'line';
/** The building itself, without furniture, lines and garden. */
export const isHouse = (p: Part): boolean => !['item', 'barrier', 'line'].includes(p.ref.kind) && !isGround(p);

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
const isRoof = ({role, ref}: Part): boolean => role === 'roof' || role === 'roof-trim' || role === 'roof-lining' || ref.kind === 'roofWindow' || ref.kind === 'dormer' || (ref.kind === 'roof' && ref.part === 'end');
/** Front, cheeks and windows of a dormer: the walls of the room behind them, which stay when only the roof is taken off. */
const isDormerWall = ({role, ref}: Part): boolean => ref.kind === 'dormer' && role !== 'roof' && role !== 'roof-trim' && (role !== 'roof-lining' || ref.part === 'inside');
/** so much of the roof is seen while one works under it */
const HINT = 0.06;
/** a see-through roof: three faces behind each other still leave what is behind them */
const SHEER = 0.16;
/** how far the storeys go apart */
const LIFT = 3.6;
const TONE: Partial<Record<Part['role'], number>> = {ceiling: 1.05, 'roof-lining': 0.96};

export class HouseScene {
    readonly root = new Group();
    /** something visible has changed: shadows and pictures are out of date */
    changed = true;
    #entries = new Map<string, Entry>();
    #levels = new Map<Id, Storey>();
    /** the house cut into its storeys, for as long as that is seen: nothing of it is kept beyond that */
    #layers: Layers | null = null;
    /** every piece of it with its storey; else only what is over the chosen storey has been cut off the dormers */
    #sorted = false;
    #walls = new Map<Id, WallState>();
    #model: HouseModel | null = null;
    /** the furniture and the lines before the gesture that is going on */
    #placed: Pick<HomeDoc, 'items' | 'lines'> = {items: {}, lines: {}};
    #doc: HomeDoc | null = null;
    #roof = {now: 1, goal: 1};
    /** the roof is switched off: what is left of the dormers stands at its storey, like the walls there */
    #bare = false;
    /** the roof is see-through: its faces are a tint, its edges are drawn */
    #sheer = false;
    /** the chosen storey is shown with its own piece of the roof (`#opens`) */
    #open = false;
    /** what is shown, before it is cut */
    #given: {model: readonly Part[]; age: PlantAge; edges: readonly Part[] | null; all: readonly Part[]} = {model: [], age: 'planted', edges: null, all: []};
    readonly #ages = new Ages();
    #places: {doc: HomeDoc | null; all: Map<Id, DormerPlace | null>} = {doc: null, all: new Map()};
    #veils = new Map<Material, Material>();
    #editor: Editor;
    #materials: MaterialLibrary;
    #lampsOn: (ref: EntityRef, thick?: boolean) => {color: string; power: number} | null = () => null;
    #raycaster = new Raycaster();
    #within = false;
    /** the pieces and lines that are switched off: not seen, and nobody bumps into them */
    #gone: ReadonlySet<Id> = new Set();
    /** the pieces that stand out in a flow view */
    #flowing: ReadonlySet<Id> = new Set();
    /** the house as it is, for a picture: every storey, the roof on, no wall out of the way */
    whole = false;
    #geometries = new Geometries();
    #rev = 0;
    /** doors that stand open for whoever walks */
    #ajar = new Set<Id>();
    /** sections of an attic stair on their way */
    readonly #folding = new Set<Entry>();

    constructor(editor: Editor, materials: MaterialLibrary) {
        this.#editor = editor;
        this.#materials = materials;
        this.#raycaster.layers.enableAll();
        // the lights are not in here: whoever looks for them passes it by (picture.ts)
        this.root.name = 'house';
    }

    set lamps(fn: (ref: EntityRef, thick?: boolean) => {color: string; power: number} | null) {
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
        const cut = this.#layer();
        this.#materials.begin();
        this.#pour(force);
        if (docChanged || force || cut) this.#syncWalls(doc);
        this.#materials.end();
        this.applyVisibility();
        this.changed = true;
    }
    /** The meshes for the parts as they are now. */
    #pour(force: boolean): void {
        const parts = this.#layers?.parts ?? this.#parts();
        const seen = new Set<string>();
        for (const part of parts) {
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
    }
    #apart(): boolean {
        const s = this.#editor.settings;
        return s.levels === 'exploded' && !(s.camera === 'walk' || this.#within || this.whole);
    }
    /** Cuts the house into its storeys as soon as they go apart, and puts it together when they have met again. True: other parts are to be shown. */
    #layer(): boolean {
        const doc = this.#doc, model = this.#model;
        if (!doc || !model) return false;
        const before = this.#given.all, parts = this.#parts();
        const apart = this.#apart() || [...this.#levels.values()].some(l => l.lift), above = apart ? [] : this.#above(doc);
        if (!apart && !above.length) {
            const had = this.#layers;
            this.#layers = null;
            return !!had || parts !== before;
        }
        const layers = this.#layers ??= new Layers();
        this.#sorted = apart;
        return layers.make(doc, parts, this.#editor.store.busy, apart ? null : above, this.#sheer, this.#sheer || this.#open);
    }
    /** The house, and the edges of the roof while that is see-through. */
    #parts(): readonly Part[] {
        const model = this.#model?.parts ?? [], edges = this.#sheer && this.#doc ? roofEdges(this.#doc) : null, age = this.#editor.settings.plantAge, old = this.#given;
        if (old.model !== model || old.age !== age || old.edges !== edges) {
            const shown = this.#ages.of(model, age);
            this.#given = {model, age, edges, all: edges ? [...shown, ...edges] : shown};
        }
        return this.#given.all;
    }
    /** The storeys over the chosen one, when that is looked at by itself: of a wall, a dormer and the roof over both it has only what lies under their floor. */
    #above(doc: HomeDoc): Id[] {
        const s = this.#editor.settings, current = doc.levels.find(l => l.id === this.#editor.store.levelId);
        if (!current || s.levels !== 'current' || (s.showRoof === true && !this.#open) || s.camera === 'walk' || this.#within || this.whole) return [];
        return doc.levels.filter(l => l.elevation > current.elevation + 1e-6).map(l => l.id);
    }
    /** Is the roof over the chosen storey cut at the floor of the next one? Then its piece of it is open above and in nobody's way. */
    #opens(doc: HomeDoc, current: Level | undefined): boolean {
        const s = this.#editor.settings;
        if (!current || s.levels !== 'current' || s.showRoof !== true || s.camera === 'walk' || this.#within || this.whole) return false;
        // nothing comes or goes in the middle of a gesture
        if (this.#editor.store.busy) return this.#open;
        const height = (id: Id): number => doc.levels.find(l => l.id === id)?.elevation ?? Infinity;
        return [...roofCuts(doc)].some(([id, cuts]) => height(doc.roofs[id]!.levelId) <= current.elevation + 1e-6 && cuts.some(c => height(c.levelId) > current.elevation + 1e-6));
    }
    /** Is it a piece that goes by its own storey, and not with the dormer or the wall it is of? */
    #loose(part: Part): boolean {
        return !!this.#layers && (this.#sorted || this.#homeOf(part) !== part.levelId);
    }

    #look(part: Part): Look {
        const glow = part.glow || (part.role === 'glass' && part.ref.kind !== 'item') || part.gleam ? this.#lampsOn(part.ref, !!part.blocks) : null;
        const tone = TONE[part.role];
        return {...(slotOf(part) && slotOf(part) !== 'trunk' ? {plain: true} : {}), ...(tone ? {tone} : {}), ...(part.role === 'glass' ? {glass: true} : {}), ...(part.blocks ? {blocks: part.blocks} : {}), ...(part.doubleSided ? {doubleSided: true} : {}), ...(glow && part.gleam ? {gleam: {...part.gleam, ...glow}} : {}), ...(glow && (part.glow || part.role === 'glass') ? {glow, ...(part.bulbs ? {bulbs: part.bulbs} : {})} : {}), ...(part.picture ? {picture: part.picture} : {}), ...(part.screen ? {screen: true} : {})};
    }
    #add(part: Part): void {
        const mesh = new Mesh(this.#geometries.take(part.mesh), this.#materials.get(part.finish, this.#look(part)));
        const e: Entry = {part, home: part.levelId, mesh, shape: part.mesh, box: null, veiled: false, top: topOf(part.mesh), cutAt: Infinity, shared: part.mesh, rev: 0, wallId: null};
        mesh.matrixAutoUpdate = false;
        mesh.userData.entry = e;
        mesh.name = part.key;
        this.#entries.set(part.key, e);
        this.#dress(e);
    }
    #update(e: Entry, part: Part): void {
        const old = e.part;
        e.part = part;
        // folded out or up with a click: it is seen how it gets there
        if (part.motion?.type === 'fold' && old.motion?.type === 'fold') {
            if (old.state !== part.state) {
                e.ajar ??= old.state ?? 0;
                this.#folding.add(e);
            }
        } else if (part.motion?.type !== old.motion?.type) {
            // under the same key it is another thing now: how far the old one was on its way says nothing about it
            delete e.ajar;
            this.#folding.delete(e);
        }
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
        this.#hang(e);
        this.#pose(e);
    }
    #hang(e: Entry): void {
        const {part, mesh} = e, seat = this.#seatOf(part);
        // a piece that goes with another storey is seen as long as its own is
        e.home = this.#homeOf(part);
        const group = (seat && (this.#layers && e.home !== part.levelId ? seat.loft : seat).group) ?? this.root;
        if (mesh.parent !== group) group.add(mesh);
    }
    #seatOf(part: Part): Storey | undefined {
        const place = !this.#loose(part) && isDormerWall(part) ? this.#placeOf(part.ref) : null;
        return this.#levels.get(place?.levelId ?? this.#storeyOf(part));
    }
    /**
     * The storey a part goes with. A folded up attic stair lies in the floor above and goes with it. As long as it moves it is one with
     * the storey it hangs down into, and so it is while it is in hand and the floor above is not there.
     */
    #storeyOf(part: Part): Id {
        if (part.ref.kind !== 'stair' || part.ref.part === 'guard') return part.levelId;
        const doc = this.#doc ?? this.#editor.store.doc, s = doc.stairs[part.ref.id];
        if (!s || s.levelId === part.levelId) return part.levelId;
        if (part.motion && (this.#entries.get(part.key)?.ajar ?? 0) > 0) return s.levelId;
        const seen = this.#levels.get(part.levelId)?.group.visible ?? true;
        return !seen && ((s.hatch?.open ?? 0) > 0 || this.#editor.store.selection.some(r => r.kind === 'stair' && r.id === s.id)) ? s.levelId : part.levelId;
    }
    #homeOf({ref, levelId}: Part): Id {
        const doc = this.#layers ? this.#doc : null;
        if (!doc) return levelId;
        const {kind, id} = ref, roof = kind === 'roof' ? id : kind === 'dormer' ? doc.dormers[id]?.roofId : kind === 'roofWindow' ? doc.roofWindows[id]?.roofId : undefined;
        return (roof ? doc.roofs[roof]?.levelId : kind === 'wall' ? doc.walls[id]?.levelId : kind === 'opening' ? doc.walls[doc.openings[id]?.wallId ?? '']?.levelId : kind === 'item' ? doc.items[id]?.levelId : kind === 'room' ? doc.rooms[id]?.levelId : undefined) ?? levelId;
    }
    /** Where a dormer stands without the roof; null as long as that is there. */
    #placeOf({kind, id}: EntityRef): DormerPlace | null {
        if (!this.#bare || (kind !== 'dormer' && kind !== 'dormerWindow')) return null;
        const doc = this.#doc ?? this.#editor.store.doc, dormer = kind === 'dormer' ? id : id.slice(0, id.lastIndexOf(':'));
        if (this.#places.doc !== doc) this.#places = {doc, all: new Map()};
        const {all} = this.#places;
        if (!all.has(dormer)) all.set(dormer, dormerPlace(doc, dormer));
        return all.get(dormer)!;
    }
    /** A lamp must not stand in its own light; a tree with candles only while they burn. */
    #inOwnLight({ref}: Part): boolean {
        const item = ref.kind === 'item' ? this.#editor.store.doc.items[ref.id] : undefined, type = itemType(item?.type ?? '');
        // a screen is no shade: its light comes from its front
        return !!item && !type!.display && lightsOf(type, item, item.params).length > 0 && (!type!.lamp || this.#lampsOn(ref) !== null);
    }
    /** Place it; a leaf or shutter as far open as it is. */
    #pose(e: Entry): void {
        const {part, mesh} = e;
        if (!part.node) {
            // a leaf that slid and is fixed now keeps its key, but its form lies in the coordinates of the house: the old place must not be added to it
            mesh.matrix.identity();
            mesh.matrixWorldNeedsUpdate = true;
            return;
        }
        const pose = poseOf(part, e.ajar ?? part.state);
        poseMatrix(part, pose, mesh.matrix);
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
        this.#folding.delete(e);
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
            const crowd = new Crowd(), loft = {group: new Group(), crowd: new Crowd()};
            group.add(crowd.group);
            loft.group.name = `${l.id}:loft`;
            loft.group.add(loft.crowd.group);
            this.root.add(loft.group);
            this.#levels.set(l.id, {group, crowd, loft, lift: 0, goal: 0});
        }
        for (const [id, l] of this.#levels) {
            if (ids.has(id)) continue;
            for (const s of [l, l.loft]) {
                s.group.removeFromParent();
                s.crowd.dispose();
            }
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

    /** Everything meshes hang in. */
    #seats(): Seat[] {
        return [...this.#levels.values()].flatMap(l => [l, l.loft]);
    }

    // --- walls that give way -------------------------------------------------------------------------------------
    #syncWalls(doc: HomeDoc): void {
        const before = this.#walls;
        this.#walls = new Map();
        const state = (key: string, levelId: Id, wall: () => Wall | null | undefined): WallState | undefined => {
            const known = this.#walls.get(key), level = known ? null : doc.levels.find(l => l.id === levelId), of = level ? wall() : null;
            if (known || !level || !of) return known;
            const old = before.get(key), w: WallState = {
                wall: of, level, top: 0, now: old && old.now < old.top - 1e-3 ? old.now : Infinity, goal: old?.goal ?? Infinity, away: old?.away ?? false, cap: old?.cap ?? null, parts: [], cut: old?.cut ?? '',
            };
            before.delete(key);
            this.#walls.set(key, w);
            return w;
        };
        for (const wall of Object.values(doc.walls)) state(wall.id, wall.levelId, () => wall);
        const parts = new Map<Entry, WallState>();
        for (const e of this.#entries.values()) {
            const id = this.#wallOf(doc, e.part), wall = id ? doc.walls[id] : undefined, place = id ? this.#placeOf(e.part.ref) : null, {levelId} = !place || this.#loose(e.part) ? e.part : place;
            // the piece of a gable that went up with the attic is a wall there; a front without a wall under it gives way by itself
            e.wallId = id && (levelId === (wall ?? place)?.levelId ? id : `${id}@${levelId}`);
            const w = e.wallId ? state(e.wallId, levelId, () => wall ?? (place && {id: id!, levelId, a: place.a, b: place.b, thickness: DORMER_WALL})) : undefined;
            if (w) parts.set(e, w);
        }
        for (const w of before.values()) this.#dropCap(w);
        for (const e of this.#entries.values()) {
            const w = parts.get(e);
            if (!w) {
                if (e.cutAt !== Infinity) this.#cutEntry(e, Infinity, []);
                continue;
            }
            w.parts.push(e);
            if (e.part.ref.kind === 'wall' || (isDormerWall(e.part) && !e.part.node)) w.top = Math.max(w.top, e.top);
        }
        for (const w of this.#walls.values()) this.#cutWall(w);
    }
    #wallOf(doc: HomeDoc, part: Part): Id | null {
        const {kind, id} = part.ref;
        if (kind === 'wall') return id;
        if (kind === 'opening') return doc.openings[id]?.wallId ?? null;
        if (kind === 'dormer') {
            const place = isDormerWall(part) ? this.#placeOf(part.ref) : null;
            // lifted apart, what of it goes with another storey is not on that wall
            return place && ((this.#loose(part) && part.levelId !== place.levelId ? null : place.wallId) ?? id);
        }
        // what hangs on a wall goes with it
        return kind === 'item' ? hangingOf(doc, id)?.wall ?? null : null;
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
        const edges: Segment[] = [], fronts: Pt[][] = [];
        for (const e of w.parts) {
            if (e.part.ref.kind === 'item') continue;
            const own: Segment[] = [];
            this.#cutEntry(e, height, own);
            if (e.part.ref.kind === 'wall') edges.push(...own);
            const place = e.part.role === 'wall' ? this.#placeOf(e.part.ref) : null;
            if (place) fronts.push(...cutDormer(place, own));
        }
        this.#dropCap(w);
        if (whole) return;
        const cap = capOf(edges, height, fronts);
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
            // a tool lays something on it: it neither sinks nor is cut
            const stays = w.wall.id === this.#editor.wallInHand, shown = inside && !stays && (s.levels === 'exploded' || w.level.id === this.#editor.store.levelId) && !this.#covered(w);
            if (shown) {
                const gives = s.wallView === 'auto' || s.wallView === 'half';
                if (gives) w.away = this.#inTheWay(doc, w, camera, lift);
                // of one that hangs nothing is left at that height, not even something to pull at: while it is selected it stays
                goal = w.level.elevation + remains(s.wallView, gives && w.away && !(hangs(w.wall) && this.#editor.store.isSelected('wall', w.wall.id)));
            }
            const g = Math.min(goal, w.top);
            if (w.now === Infinity || w.now > w.top) w.now = w.top;
            if (Math.abs(g - w.goal) > 1e-6) w.goal = g;
            if (Math.abs(w.now - w.goal) > 1e-4) moving = true;
        }
        return moving;
    }
    /** A solid roof lies over it: one looks at the house from outside. What goes with the next storey does not count: lifted apart it has gone up, and with one storey chosen it is not shown. */
    #covered({wall, level}: WallState): boolean {
        const doc = this.#editor.store.doc, mid = lerp(wall.a, wall.b, 0.5), ground = groundRoofs(doc), apart = this.#apart() ? this.#layers : null, all = apart ? null : roofCuts(doc);
        if (this.#roof.goal <= 0.5) return false;
        return Object.values(doc.roofs).some(r => {
            if (r.hidden || ground.has(r.id) || !(pointInPolygon(mid, r.footprint) || r.footprint.some((p, i) => nearestOnSegment(mid, p, r.footprint[(i + 1) % r.footprint.length]!).d < wall.thickness))) return false;
            const cuts = apart?.cutsOf({kind: 'roof', id: r.id}) ?? all?.get(r.id) ?? [], at = cuts.findIndex(c => c.levelId === level.id);
            if (at < 0 && r.levelId !== level.id) return false;
            const next = cuts[at + 1];
            return !next || (roofCover(doc, level.id).at(mid) ?? -Infinity) < next.y;
        });
    }
    #inTheWay(doc: HomeDoc, w: WallState, camera: Vector3, lift: number): boolean {
        return hides(w.wall, () => roomsBeside(w.wall, this.#inner(doc, w.level.id)), w.top + lift, camera, w.away);
    }
    /** The rooms one wants to look into, found between walls or drawn by hand; a terrace is seen without any wall giving way. */
    #inner(doc: HomeDoc, levelId: Id): Pt[][] {
        if (this.#rooms.doc !== doc) this.#rooms = {doc, of: new Map()};
        let of = this.#rooms.of.get(levelId);
        if (!of) {
            of = Object.values(doc.rooms).filter(r => r.levelId === levelId && (r.auto || (!r.hidden && r.polygon.length >= 3)) && isInHouse(doc, r)).map(r => r.polygon);
            this.#rooms.of.set(levelId, of);
        }
        return of;
    }
    #rooms: {doc: HomeDoc | null; of: Map<Id, Pt[][]>} = {doc: null, of: new Map()};
    /** What one needs to know to look for the best view of a room or a part of the garden: the walls and the things around it, as they are when its storey is cut open. */
    sight(id: Id): Sight | null {
        const doc = this.#editor.store.doc, s = this.#editor.settings, place = doc.rooms[id] ?? doc.zones[id], level = doc.levels.find(l => l.id === place?.levelId);
        if (!place || !level) return null;
        const room = doc.rooms[id], indoors = !!room && isIndoors(doc, room), floor = level.elevation;
        const inner = this.#inner(doc, level.id), gives = s.wallView === 'auto' || s.wallView === 'half';
        const walls: Fence[] = [...this.#walls.values()].filter(w => w.level === level && !w.wall.hidden).map(w => {
            const open = !this.#covered(w), z0 = floor + Math.min(w.wall.base ?? 0, w.wall.baseB ?? w.wall.base ?? 0);
            // of one that hangs higher than that nothing is left
            const left = (away: boolean): number => Math.max(z0, Math.min(w.top, open ? floor + remains(s.wallView, away) : Infinity));
            return {
                a: w.wall.a, b: w.wall.b, thickness: w.wall.thickness, z0, top: w.top, stands: left(false), low: left(true),
                beside: open && gives ? roomsBeside(w.wall, inner) : null,
            };
        });
        const without = indoors ? [] : levelRooms(doc, level.id).exteriors, blocks: Block[] = [], pieces: Block[] = [];
        for (const i of Object.values(doc.items)) {
            if (this.#gone.has(i.id)) continue;
            const type = itemType(i.type), z0 = (doc.levels.find(l => l.id === i.levelId)?.elevation ?? floor) + i.elevation;
            // a tree reaches past the storey it stands on; what hangs on a wall goes with it
            if ((i.levelId !== level.id && (z0 > floor || z0 + i.h < floor + 0.3)) || i.hidden || i.h < 0.06) continue;
            const hung = hangingOf(doc, i.id);
            if (i.elevation > 0.9 && (hung ? !staysUp(doc, hung, this.#editor.linesAway) : type?.mount === 'wall')) continue;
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
                if (q) walls.push({a: p, b: q, thickness: b.kind !== 'hedge' ? 0.1 : b.species ? hedgeThickness(b) : 0.5, z0: floor + b.elevation, top: floor + b.elevation + b.height, stands: floor + b.elevation + b.height, low: floor + b.elevation + b.height, beside: null});
            });
        }
        // the roof is only a hint there, the windows in it are not
        for (const [kind, all] of [['dormer', doc.dormers], ['roofWindow', doc.roofWindows]] as const) for (const x of Object.values(all)) {
            // without the roof its front is one of the walls above
            const box = kind === 'dormer' && this.#bare ? new Box3() : this.bounds([{kind, id: x.id}]);
            if (box.isEmpty()) continue;
            const up = this.liftOf({kind, id: x.id});
            // where it is, not where it is drawn while the storeys are still coming together
            box.min.y -= up;
            box.max.y -= up;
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
        const bare = !walk && s.showRoof !== true, sheer = !walk && s.showRoof === 'sheer';
        if (sheer !== this.#sheer) {
            this.#sheer = sheer;
            this.#dropVeils();
        }
        if (bare !== this.#bare) {
            this.#bare = bare;
            if (this.#doc) this.#syncWalls(this.#doc);
        }
        const apart = this.#apart();
        this.#open = this.#opens(doc, current);
        if (this.#layer()) {
            this.#pour(false);
            if (this.#doc) this.#syncWalls(this.#doc);
            this.changed = true;
        }
        doc.levels.forEach((l, i) => {
            const g = this.#levels.get(l.id);
            if (!g) return;
            g.group.visible = !l.hidden && (walk || s.levels !== 'current' || !current || l.elevation <= current.elevation + 1e-6);
            g.goal = apart ? i * LIFT : 0;
        });
        // a hint of the roof stays over the storey under it
        this.#roof.goal = walk ? 1 : sheer ? SHEER : !s.showRoof ? 0 : !this.#open && this.#insideWork() ? HINT : 1;
        // a terrace does not float: as long as it is seen, the flat roof under it is its slab
        const slabs = new Set(apart ? [] : Object.values(doc.rooms).flatMap(r => (r.terrace?.roofId && !r.hidden && this.#levels.get(r.levelId)?.group.visible ? [r.terrace.roofId] : [])));
        for (const x of this.#entries.values()) {
            const {role, ref} = x.part;
            let on = true;
            if (isDormerWall(x.part) || ref.kind === 'stair') this.#hang(x);
            if (isDormerWall(x.part) && this.#roof.goal !== HINT) this.#veil(x, 1);
            else if (slabs.has(ref.id) && ref.kind === 'roof' && ref.part !== 'end' && !sheer) this.#veil(x, 1);
            else if (sheer && isRoof(x.part)) {
                // the tiles are a tint; boards, gutters and what lies on the roof would only be in the way. A roof window keeps its frame.
                const window = ref.kind === 'roofWindow' && role !== 'roof-lining', tint = role === 'roof' && ref.part !== 'ridge' && ref.kind !== 'item';
                on = isEdge(x.part) || window || tint || (role !== 'roof-lining' && this.#roof.now > SHEER + 0.02);
                // all of one finish share one see-through copy of it, so all of them get the same opacity
                this.#veil(x, isEdge(x.part) || window ? 1 : this.#roof.now);
                // the lines would lie on the floor a second time
                if (isEdge(x.part)) x.mesh.castShadow = false;
            }
            else if (isRoof(x.part)) {
                on = this.#roof.now > 0.02 && !(role === 'roof-lining' && this.#roof.now < 0.98);
                // a dormer and a roof window are the attic's windows: they stay, to be seen and taken, when the roof is out of the way
                this.#veil(x, s.showRoof && (ref.kind === 'roofWindow' || ref.kind === 'dormer') ? 1 : this.#roof.now);
            }
            else if (role === 'ceiling') on = s.showCeilings || walk;
            else if (ref.kind === 'line') on = this.there(ref.id);
            else if (ref.kind === 'item') {
                on = this.whole || !this.#gone.has(ref.id);
                const w = x.wallId ? this.#walls.get(x.wallId) : undefined;
                // with less than half of it before the wall that is left it would hang in the air
                if (on && w && !this.#stands(doc, ref.id, w, held)) on = held.has(ref.id);
            }
            if (on && x.home !== x.part.levelId && !this.#levels.get(this.#sorted ? x.home : x.part.levelId)?.group.visible) on = false;
            if (x.mesh.visible !== on) {
                x.mesh.visible = on;
                this.changed = true;
            }
        }
    }

    /** The category that stands out; a picture of the house as it is has none. */
    get flow(): TechCategory | null {
        const {flow} = this.#editor.settings;
        return this.whole || flow === 'off' ? null : flow;
    }
    /** Is enough of the wall left for a piece that hangs on it, or on something that does? */
    #stands(doc: HomeDoc, id: Id, w: WallState, held: ReadonlySet<Id>): boolean {
        if (w.now >= w.top - 0.02) return true;
        const hung = hangingOf(doc, id), {elevation = 0, h = 0} = doc.items[hung?.chain.at(-1) ?? id] ?? {};
        // with less than half of it before the wall that is left it would hang in the air, and with it what it carries
        return w.now >= w.level.elevation + elevation + Math.max(0.1, h / 2) || (!!hung && (staysUp(doc, hung, this.#editor.linesAway) || hung.chain.some(x => held.has(x) || this.#joined(doc.items[x]?.type ?? ''))));
    }
    /** Is a building service there together with its pipes and cables? Those stay when their wall gives way, and would end in nothing. */
    #joined(type: string): boolean {
        const category = techCategory(type);
        return !!category && !this.#editor.linesAway.includes(category);
    }
    /** Does a piece stand out in the flow view? */
    flows(id: Id): boolean {
        return this.#flowing.has(id);
    }
    /** The visible meshes of the pieces that stand out. */
    flowing(): Mesh[] {
        return this.#flowing.size ? [...this.#entries.values()].filter(e => this.#flowing.has(e.part.ref.id) && e.mesh.visible && e.mesh.parent?.visible).map(e => e.mesh) : [];
    }
    /** The first of them along the ray: they are seen through everything, so they are taken through everything. */
    pickFlowing(ray: Ray): Hit | null {
        return this.#flowing.size ? this.pick(ray, 1000, p => this.#flowing.has(p.ref.id)) : null;
    }
    #switch(doc: HomeDoc, held: ReadonlySet<Id>): void {
        const {flow} = this;
        if (flow || this.#flowing.size) this.#flowing = flow ? inFlow(doc, flow) : new Set();
        const furniture = this.#editor.settings.showFurniture, {techAway: away, linesAway} = this.#editor, gone = new Set<Id>();
        if (!furniture || away.length) for (const i of Object.values(doc.items)) if (!isShown(i, furniture, held, away)) gone.add(i.id);
        if (linesAway.length) for (const l of Object.values(doc.lines)) if (!isLineShown(l, linesAway, held)) gone.add(l.id);
        if (gone.size === this.#gone.size && [...gone].every(id => this.#gone.has(id))) return;
        this.#gone = gone;
        // what stands in the way is another matter now
        this.#room = {model: null, lists: new Map()};
        this.relight();
    }
    /** Is a piece there, as far as the switches go? */
    there(id: Id): boolean {
        return this.whole || !this.#gone.has(id);
    }

    /** What one works on is seen whatever its wall does: what is selected, the piece in the hand, the screen a projector looks at. */
    #held(): ReadonlySet<Id> {
        const {store} = this.#editor, {items, lines} = store.doc;
        if (!store.busy) this.#placed = {items, lines};
        const ids = new Set(store.selection.filter(r => r.kind === 'item' || r.kind === 'line').map(r => r.id)), was = this.#placed;
        for (const [now, before] of [[items, was.items], [lines, was.lines]] as const) if (now !== before) for (const id in now) if (!(id in before)) ids.add(id);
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
        const doc = e.store.doc, ground = groundRoofs(doc), {levelId, selection} = e.store;
        // an attic under a roof that begins further down is looked at with its roof until one does something in there
        if ((e.tool?.id ?? 'select') === 'select' && !selection.some(r => levelIdOf(doc, r) === levelId) && [...roofCuts(doc).values()].some(c => c.some(x => x.levelId === levelId))) return false;
        return !selection.some(r => (r.kind === 'roof' && !ground.has(r.id)) || r.kind === 'dormer' || r.kind === 'dormerWindow' || r.kind === 'roofWindow');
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
            // from above one looks at some slopes from inside: they are the ceilings of the rooms
            if (this.#sheer) thin.side = DoubleSide;
            this.#veils.set(whole, thin);
        }
        thin.opacity = whole.opacity * now;
        x.mesh.material = thin;
        x.mesh.castShadow = false;
    }

    #dropVeils(): void {
        for (const m of this.#veils.values()) m.dispose();
        this.#veils.clear();
    }

    /** One step of everything that moves by itself; true while something still does. */
    animate(dt: number, still: boolean): boolean {
        let busy = false;
        const k = still ? 1 : 1 - Math.exp(-dt / 0.07);
        for (const l of this.#levels.values()) {
            if (l.lift === l.goal) continue;
            l.lift += (l.goal - l.lift) * k;
            if (Math.abs(l.goal - l.lift) < 0.002) l.lift = l.goal;
            l.group.position.y = l.loft.group.position.y = l.lift;
            busy = true;
        }
        for (const w of this.#walls.values()) {
            if (Math.abs(w.now - w.goal) <= 1e-4) continue;
            w.now += (w.goal - w.now) * k;
            if (Math.abs(w.now - w.goal) < 0.004) w.now = w.goal;
            this.#cutWall(w);
            busy = true;
        }
        for (const e of this.#folding) {
            const goal = e.part.state ?? 0, now = e.ajar ?? goal, step = still ? 1 : dt / FOLD_TIME, next = Math.abs(goal - now) <= step ? goal : now + Math.sign(goal - now) * step;
            if (next === goal) {
                delete e.ajar;
                this.#folding.delete(e);
            } else e.ajar = next;
            e.rev = ++this.#rev;
            this.#pose(e);
            busy = true;
        }
        const r = this.#roof;
        if (r.now === 1) this.#dropVeils();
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
        const doc = this.#editor.store.doc, near = new Map<string, boolean>();
        const isNear = (id: string, part: Part): boolean => {
            let n = near.get(id);
            if (n === undefined) {
                const door = doorIn(doc, part);
                n = false;
                if (feet && door && Math.abs(feet.y - door.floor) < 1) {
                    const {opening: o} = door, {p} = openingPlace(o, door.wall);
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
            if ((part.ref.kind !== 'opening' && part.ref.kind !== 'dormer') || !part.node || !part.motion || part.motion.type === 'roll' || part.motion.type === 'gather') continue;
            const own = part.state ?? 0, goal = isNear(part.ref.kind === 'dormer' ? pointedAt(part.ref).id : part.ref.id, part) ? Math.max(own, 0.92) : own, now = e.ajar ?? own;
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
        const by = new Map<Object3D | null, Entry[]>();
        for (const e of this.#entries.values()) {
            const list = by.get(e.mesh.parent);
            if (list) list.push(e);
            else by.set(e.mesh.parent, [e]);
        }
        for (const s of this.#seats()) s.crowd.arrange(by.get(s.group) ?? [], () => this.#materials.get(LEAVES, {sheet: true}));
    }
    /** Plants near by are drawn finer than those far away. To be called before a picture; true if some wait for the next one, because their forms take longer than `ms`. */
    look(camera: PerspectiveCamera, ms: number): boolean {
        const until = performance.now() + ms;
        let more = false;
        for (const s of this.#seats()) if (s.group.visible) more = s.crowd.plants.look(camera, until).more || more;
        return more;
    }

    /** Everything on levels whose floor lies below an elevation: there the ground is dug away. */
    below(elevation: number): Mesh[] {
        const deep = new Set(this.#editor.store.doc.levels.filter(l => l.elevation < elevation).map(l => l.id));
        return [...this.#entries.values()].filter(e => deep.has(e.part.levelId) && ['wall', 'wall-top', 'floor', 'slab'].includes(e.part.role)).map(e => e.mesh);
    }
    /** The furniture of a storey, and a key that is another one whenever something of it has moved. */
    standing(levelId: Id): Standing {
        // not the plants of the garden: their plain forms are on the graphics card for nobody else, and a garden full of them takes two seconds to get there
        const list = [...this.#entries.values()].filter(e => e.part.levelId === levelId && e.part.ref.kind === 'item' && e.part.role !== 'glass' && !slotOf(e.part) && e.mesh.visible && e.mesh.parent?.visible && e.home === levelId);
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
                id, levelId: e.part.levelId, lift: this.lift(e.part.levelId), centre: box.getCenter(new Vector3()), normal, open: 1 - (shutter?.closed ?? 0),
                // an open leaf reaches into the room: the hole in the wall counts
                width: o?.width ?? across[0]!, height: o?.height ?? Math.hypot(size.y, across[1]!),
            }];
        });
    }
    mirrors(): Mesh[] {
        return [...this.#entries.values()].filter(e => e.part.finish.material === 'mirror' && e.cutAt === Infinity && e.mesh.visible && e.mesh.parent?.visible).map(e => e.mesh);
    }
    /** The screens with a moving picture that are there to be seen. */
    screens(): {mesh: Mesh; asset: Id}[] {
        return [...this.#entries.values()].flatMap(({part, mesh}) => (part.screen && isOwn(part.picture) && part.picture.moves && mesh.visible && mesh.parent?.visible ? [{mesh, asset: part.picture.id}] : []));
    }
    /**
     * What is between the eye and a screen (four corners, from the lower left one round): nothing, something one looks through, or so much that nothing of it is
     * seen. A few places on it stand for the whole.
     */
    between(eye: Vector3, corners: readonly Vector3[]): 'clear' | 'veiled' | 'hidden' {
        const [a, b, , d] = corners as [Vector3, Vector3, Vector3, Vector3], right = b.clone().sub(a), up = d.clone().sub(a), dir = new Vector3();
        let seen = 0, veils = 0;
        for (const u of [0.04, 0.5, 0.96]) for (const v of [0.04, 0.5, 0.96]) {
            const at = a.clone().addScaledVector(right, u).addScaledVector(up, v), far = at.distanceTo(eye) - 0.01;
            dir.copy(at).sub(eye).normalize();
            let free = true, veil = false;
            for (const h of this.#along(new Ray(eye, dir), far)) {
                const m = h.material;
                if (!m.transparent) free = false;
                else if (m.opacity > 0.01) veil = true;
                if (!free) break;
            }
            if (free) seen++;
            if (free && veil) veils++;
        }
        return !seen ? 'hidden' : veils ? 'veiled' : 'clear';
    }
    /** Whatever is drawn along a ray, also what the pointer goes through. */
    *#along(ray: Ray, far: number): Generator<{material: Material}, undefined> {
        this.#raycaster.ray.copy(ray);
        this.#raycaster.near = 0.01;
        this.#raycaster.far = far;
        const list = this.#seats().filter(s => s.group.visible).flatMap(s => s.group.children.filter(c => c.visible && c instanceof Mesh && (c.userData.entry || c.userData.wallId)));
        for (const h of this.#raycaster.intersectObjects(list, false)) yield {material: (h.object as Mesh).material as Material};
        return undefined;
    }
    shows(levelId: Id): boolean {
        return this.#levels.get(levelId)?.group.visible ?? false;
    }
    /** in a room with everything over it */
    get within(): boolean {
        return this.#within;
    }
    /** How much higher than it is a storey is drawn; `liftOf` for a thing, which may be on a roof that went up with another storey. */
    lift(levelId: Id): number {
        return this.#levels.get(levelId)?.lift ?? 0;
    }
    /** With `y`, a height in the house, of what is cut there: the piece in which that lies; without, a roof counts at its eaves. */
    liftOf(ref: EntityRef, y?: number): number {
        return this.lift(this.#layers?.storeyOf(ref, y) ?? levelIdOf(this.#doc ?? this.#editor.store.doc, ref) ?? '');
    }
    /** The heights at which a thing is cut while the storeys are apart, upwards. */
    cutsOf(ref: EntityRef): number[] {
        return this.#layers?.cutsOf(ref).map(c => c.y) ?? [];
    }
    /** Up to where a thing is seen: with one storey chosen, a see-through roof ends at the floor of the next. */
    endOf(ref: EntityRef): number {
        return this.#layers && !this.#sorted ? this.#layers.cutsOf(ref)[0]?.y ?? Infinity : Infinity;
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
    /** How much higher than it is the roof under the pointer is drawn, also a see-through one, for what is put on it; null: there is none. */
    lidAt(ray: Ray): number | null {
        return this.#hits(ray, 1000, p => p.role === 'roof' && p.ref.kind !== 'item', true).next().value?.lift ?? null;
    }
    *#hits(ray: Ray, far: number, only?: (part: Part) => boolean, veiled = false): Generator<Hit, undefined> {
        this.#raycaster.ray.copy(ray);
        this.#raycaster.near = 0.01;
        this.#raycaster.far = far;
        const list: Object3D[] = [];
        for (const g of this.#seats()) if (g.group.visible) {
            for (const c of g.group.children) if (c.visible && (veiled || !(c.userData.entry as Entry | undefined)?.veiled) && (!only || (c.userData.entry && only((c.userData.entry as Entry).part)))) list.push(c);
        }
        this.root.updateMatrixWorld();
        for (const h of this.#raycaster.intersectObjects(list, false)) {
            const e = h.object.userData.entry as Entry | undefined;
            const normal = h.normal?.clone().transformDirection(h.object.matrixWorld) ?? new Vector3(0, 1, 0);
            if (e) {
                yield {ref: pointedAt(e.part.ref), point: h.point, normal, part: e.part, lift: this.lift(this.#storeyOf(e.part))};
                continue;
            }
            const wallId = h.object.userData.wallId as Id | undefined;
            const w = wallId ? this.#walls.get(wallId) : undefined;
            const own = w && this.#doc?.walls[w.wall.id], part = (w?.parts.find(x => x.part.ref.kind === 'wall') ?? w?.parts[0])?.part;
            if (w && part) yield {ref: !own ? pointedAt(part.ref) : {kind: 'wall', id: w.wall.id, part: 'top'}, point: h.point, normal, part, lift: this.lift(part.levelId)};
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
            if (role === 'railing' && ref.kind === 'stair' && ref.part !== 'guard') continue;
            if (e.part.node && doorIn(doc, e.part)) continue;
            // one brushes it aside, and it hangs before the way to the terrace
            if (item && doc.items[ref.id]?.type === 'curtain') continue;
            // one steps over the cable of a wall box
            if (e.part.cable !== undefined && e.part.key.includes(':plug')) continue;
            // what lies on a roof is tilted, and nobody walks there
            if (e.part.motion?.type !== 'fold' && Math.abs(e.mesh.matrixWorld.elements[5]! - 1) > 1e-3) continue;
            const key = item ? ref.id : e.part.key, all = things.get(key);
            if (all) all.push(e);
            else things.set(key, [e]);
        }
        // under a slope one ducks; a wall that ends in mid-air has an edge for the head
        const hanging = (ref: EntityRef): boolean => ref.kind === 'wall' && !!doc.walls[ref.id] && hangs(doc.walls[ref.id]!);
        for (const all of things.values()) {
            const {role, ref} = all[0]!.part, item = ref.kind === 'item', from = floor + (item ? 0.25 : 0.45), to = floor + (item || role === 'stair' || hanging(ref) ? 1.75 : 1.35);
            // a ladder counts where it ends up, not where it is just now
            const folds = all[0]!.part.motion?.type === 'fold', stands = all.map(e => (folds ? poseMatrix(e.part) : e.mesh.matrixWorld));
            const boxes = all.map((e, i) => new Box3().setFromArray(e.part.mesh.positions).applyMatrix4(stands[i]!)), box = new Box3();
            const near = all.filter((_, i) => !boxes[i]!.isEmpty() && boxes[i]!.max.y >= from && boxes[i]!.min.y <= to);
            for (const [i, e] of all.entries()) if (near.includes(e)) box.union(boxes[i]!);
            if (box.isEmpty()) continue;
            box.expandByScalar(1.5 * BODY);
            const at = (e: Entry): Matrix4 => stands[all.indexOf(e)]!, first = folds ? new Matrix4() : at(near[0]!), m = first.elements, y = m[13]!, back = first.clone().invert();
            let p: Print | null | undefined;
            const hit = (x: number, z: number): boolean => {
                if (p === undefined) {
                    const pieces = near.map(e => ({mesh: e.part.mesh, matrix: back.clone().multiply(at(e)).elements}));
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
        if (ref.kind === 'wall') for (const w of this.#walls.values()) if (w.cap && w.wall.id === ref.id) out.push(w.cap);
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
                if (isGround(e.part) || isRunning(e.part) || (only && !only(e.part))) continue;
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
        const lifts = new Map([...this.#levels.values()].flatMap(l => [l, l.loft].map(s => [s.group as Object3D, l.goal - l.lift] as const)));
        // trees and garden chairs do not count: the house is what one wants to see
        const built = [...this.#entries.values()].some(e => e.part.ref.kind === 'wall' && e.mesh.visible && e.mesh.parent?.visible);
        this.root.updateMatrixWorld(true);
        for (const e of this.#entries.values()) {
            const {role, ref, mesh} = e.part;
            // a roof on its way in belongs to the picture already, one on its way out no longer
            const seen = isRoof(e.part) && !isDormerWall(e.part) ? this.#roof.goal > 0.02 : e.mesh.visible;
            if (!seen || !e.mesh.parent?.visible || role === 'ceiling' || (!plot && (isGround(e.part) || isRunning(e.part) || (built && ref.kind === 'item')))) continue;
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
        for (const s of this.#seats()) s.crowd.dispose();
    }
}

