// The house for feezal's 3D element: a GLB in its runtime format `feezal-house/1` (docs/research/sh3d-and-feezal.md, part 4).
// The extras beyond what feezal's own importer writes, and what feezal does with them: docs/feezal-format.md.
import {t} from '../i18n/index.ts';
import {itemType, resolveParams} from '../catalog/index.ts';
import {cablesOf} from '../build/cables.ts';
import {chargerOf, plugsOf} from '../catalog/charging.ts';
import {stateOf} from '../catalog/sets/charger.ts';
import {beamOf, beamsOn, throwOf, whiteOf} from '../catalog/projection.ts';
import type {Waste} from '../catalog/types.ts';
import type {HouseModel, Motion, Part} from '../build/types.ts';
import {shutterColor} from '../model/coats.ts';
import {openingPlace} from '../geom/openings.ts';
import {isInHouse, isOpenAbove} from '../geom/rooms.ts';
import {MeshBuilder, type MeshData, type V3} from '../geom/mesh.ts';
import {GROUND_ID, groundPart} from '../build/terrain.ts';
import {runsOf, surfaceOf, zoneHeight, zoneSettings} from '../geom/outside.ts';
import {floorOf as terraceFloor} from '../geom/terraces.ts';
import {dormerWindows, windowPart} from '../geom/dormer-windows.ts';
import {groundRoofs} from '../geom/ground-roofs.ts';
import {restsOnRoof} from '../geom/on-roof.ts';
import {add, area, dot, leftOf, mul, rad, rotate, sub} from '../geom/vec.ts';
import {finishLook} from '../materials/index.ts';
import type {Barrier, EntityKind, Finish, HomeDoc, Id, Item, Pt, Room, Shutter} from '../model/types.ts';
import {colorOf, leafColors, floorKind, floorLaid, floorTexture, innerPoint, isLampPart, itemName, itemNamed, kindNamed, lampId, lampsOf, lightName, nameOf, openingName, openingNamed, ownName, roomAt} from './entities.ts';
import {writeGlb, type GlbMaterial, type GlbNode, type GlbPrimitive, type GlbStats} from './glb.ts';
import {flameOf, installation, partNames, spinOf, techOf} from './feezal-tech.ts';
import {append, mm, mm3, placed, rgb, turnedBox, worldMesh} from './meshes.ts';
import {prints, type OwnSource} from './own-export.ts';
import {scatter, simplifier} from './simplify.ts';

/** feezal's own importer keeps to these: wall tablets have to draw it */
const FURNITURE_BUDGET = 100_000;

const MATERIALS: GlbMaterial[] = [
    {name: 'wall', color: '#f4f2ee'}, {name: 'floor', color: '#c8a57c'}, {name: 'slab', color: '#d8d5cf'}, {name: 'ceiling', color: '#fbfaf7'},
    {name: 'colors', doubleSided: true}, {name: 'glass', color: '#c6dce4', opacity: 0.35, doubleSided: true},
];
const M = {wall: 0, floor: 1, slab: 2, ceiling: 3, colors: 4, glass: 5};

const ring = (r: readonly Pt[]): [number, number][] => r.map(p => [mm(p.x), mm(p.y)]);

/** One primitive that grows, with a colour per vertex. */
class Merged {
    readonly builder = new MeshBuilder();
    #colors: number[] = [];
    add(mesh: MeshData, color: string | readonly number[]): void {
        this.builder.append(mesh);
        if (typeof color !== 'string') {
            for (const c of color) this.#colors.push(c);
            return;
        }
        const c = rgb(color).map(v => Math.round(v * 255));
        for (let i = mesh.positions.length / 3; i > 0; i--) this.#colors.push(c[0]!, c[1]!, c[2]!);
    }
    primitive(material: number): GlbPrimitive {
        return {mesh: this.builder.build(), colors: Uint8Array.from(this.#colors), material};
    }
}
const isGlass = (p: Part): boolean => p.role === 'glass' || finishLook(p.finish).opacity < 0.99;

type Print = Awaited<ReturnType<typeof prints>>['print'];
type Ranges = {opaque?: [number, number]; glass?: [number, number]; /** primitive, first vertex, count */ textured?: [number, number, number][]};
/** opaque + glass + one primitive per picture, with the vertex ranges of every piece */
class Group {
    readonly opaque = new Merged();
    readonly glass = new Merged();
    readonly pieces: object[] = [];
    #print: Print;
    /** the sheets of paper with a picture on it: they are among the opaque vertices, their triangles are not */
    #sheets: {image: number; first: number; uv: Float32Array; indices: Uint32Array; of: Ranges}[] = [];
    constructor(print: Print) {
        this.#print = print;
    }
    piece(extras: object, meshes: readonly {mesh: MeshData; part: Part}[]): void {
        const ranges: Ranges = {};
        for (const [name, to] of [['opaque', this.opaque], ['glass', this.glass]] as const) {
            const from = to.builder.vertexCount;
            for (const m of meshes) {
                if (isGlass(m.part) !== (name === 'glass')) continue;
                const p = this.#print(m.part, m.mesh), first = to.builder.vertexCount;
                if (p?.image) {
                    this.#sheets.push({image: p.image.index, first, uv: p.image.uv, indices: p.mesh.indices.map(i => i + first), of: ranges});
                    to.add({...p.mesh, indices: new Uint32Array(0)}, p.colors);
                } else to.add(p?.mesh ?? m.mesh, p?.colors ?? leafColors({...m.part, mesh: {...(p?.mesh ?? m.mesh), ...(m.part.mesh.tint ? {tint: m.part.mesh.tint} : {})}}) ?? colorOf(m.part.finish));
            }
            if (to.builder.vertexCount > from) ranges[name] = [from, to.builder.vertexCount - from];
        }
        this.pieces.push({...extras, ranges});
    }
    node(kind: string): GlbNode[] {
        if (this.pieces.length === 0) return [];
        // feezal hangs a piece it cuts out (a lamp that is on) beside the mesh and forgets the mesh's own transform: so that is the group's
        const opaque = this.opaque.primitive(M.colors), glass = this.glass.primitive(M.glass);
        if (this.#sheets.length) {
            // Before 0.7.0 feezal's element looks up every vertex in `opaque`. The pictures share its vertices and colours, so there they are
            // the coloured points they always were, and belong to their piece.
            const images = [...new Set(this.#sheets.map(s => s.image))], before = [opaque, glass].filter(p => p.mesh.indices.length > 0).length;
            for (const s of this.#sheets) (s.of.textured ??= []).push([before + images.indexOf(s.image), s.first, s.uv.length / 2]);
            opaque.sheets = {
                uvs: this.#sheets.map(s => ({first: s.first, uv: s.uv})),
                faces: images.map(i => ({material: MATERIALS.length + i, indices: Uint32Array.from(this.#sheets.filter(s => s.image === i).flatMap(s => [...s.indices]))})),
            };
        }
        return [{name: kind, framed: true, extras: {kind, pieces: this.pieces}, primitives: [opaque, glass]}];
    }
}

const floorOf = (f: Finish): object => {
    const kind = floorKind(f), {size, pattern} = floorLaid(f);
    return {
        floorColor: colorOf(f), ...(floorTexture[kind] ? {floorTexture: floorTexture[kind]} : {}),
        floor: {
            kind, color: colorOf(f), angle: rad(f.rotation ?? 0), material: f.material,
            ...(size ? {size: size.map(mm)} : {}), ...(pattern ? {pattern} : {}),
        },
    };
};

/** A projector knows its picture and the screen it lands on, a screen its white area and who throws on it: enough to light the picture. */
function projection(doc: HomeDoc, it: Item, floor: number): object {
    const b = beamOf(doc, it);
    if (b) {
        const p = mul(add(b.left, b.right), 0.5), u = sub(b.right, b.left), s = b.screen;
        // the way the picture looks: back to the lens
        const n = {x: -u.y, y: u.x}, out = dot(sub(b.lens, p), n) < 0 ? mul(n, -1) : n;
        return {projector: {
            screen: s?.id ?? null, throw: mm(throwOf(it)), distance: mm(b.distance), lens: mm3([b.lens.x, floor + b.up, b.lens.y]),
            picture: {position: mm3([p.x, floor + (b.low + b.high) / 2, p.y]), size: [mm(b.width), mm(b.height)], angle: mm(Math.atan2(-out.x, out.y))},
        }};
    }
    if (!itemType(it.type)?.picture) return {};
    const w = whiteOf(it);
    return {screen: {position: mm3([w.c.x, floor + w.y, w.c.y]), size: [mm(w.w), mm(w.h)], projectors: beamsOn(doc, it).map(x => x.projector.id)}};
}

/** A television, a monitor: where its glass is, and whether it is on. What a reader shows there is its own business; the file has a still picture. */
function display(it: Item, floor: number): object {
    const type = itemType(it.type), f = type?.display ? type.frames!(it, resolveParams(type, it.params))[0] : undefined;
    if (!f) return {};
    const p = rotate({x: f.x * (it.mirrored ? -1 : 1), y: f.z ?? 0}, it.rotation);
    return {display: {on: it.light?.on ?? false, position: mm3([it.x + p.x, floor + it.elevation + f.y + f.h / 2, it.y + p.y]), size: [mm(f.w), mm(f.h)], angle: mm(rad(it.rotation))}};
}

/** Where a piece blows its air: for a reader that wants to show a breeze there. */
function airflow(it: Item, floor: number): object {
    const type = itemType(it.type), a = type?.airflow?.(it, resolveParams(type, it.params));
    if (!a) return {};
    const p = rotate({x: a.at[0] * (it.mirrored ? -1 : 1), y: a.at[2]}, it.rotation);
    return {airflow: {position: mm3([it.x + p.x, floor + it.elevation + a.at[1], it.y + p.y]), ring: a.ring.map(mm), height: mm(a.height)}};
}

/** What names say of a bin. Nothing for the colours: a blue one is for paper in one town and for packaging in the next. */
const SAYS: readonly [Waste['kind'], RegExp][] = [
    ['residual', /\brest|residual|general waste/i], ['paper', /papier(?!korb)|pappe|karton|paper(?! ?basket)|cardboard/i], ['organic', /\bbio(?=$|[^a-zäöüß]|tonne|müll|muell|abf|eimer|gut)|kompost|organic|food waste/i],
    ['packaging', /gelbe[rn]? (tonne|sack)|wertstoff|verpackung|packaging/i], ['glass', /altglas|glas(tonne|container|müll|$)|\bglass\b/i],
];
/** What a bin is for when nobody chose it: as drawn that is residual waste, but one that is called "Papiertonne" is none for that. */
export function wasteKind(drawn: Waste['kind'], name = ''): Waste['kind'] {
    const says = SAYS.filter(([, word]) => word.test(name));
    return drawn === 'residual' && says.length === 1 ? says[0]![0] : drawn;
}
/** A refuse bin: what goes in, how much, the box of its body (which can be shown filling up) and the middle of its lid's upper side. */
function wasteOf(it: Item, floor: number): object {
    const type = itemType(it.type), w = type?.waste?.(it, resolveParams(type, it.params));
    if (!w) return {};
    const at = (v: V3): V3 => { const p = rotate({x: v[0] * (it.mirrored ? -1 : 1), y: v[2]}, it.rotation); return mm3([it.x + p.x, floor + it.elevation + v[1], it.y + p.y]); };
    return {waste: {kind: wasteKind(w.kind, it.name), litres: w.litres, level: {position: at(w.body.at), size: mm3(w.body.size)}, top: at(w.top), ...(w.bag ? {bag: true} : {})}};
}

/** A folding-arm awning: how far it is out, the way of its bar, and what a reader needs to stand its arms anew. */
function awningOf(it: Item, floor: number): object {
    const type = itemType(it.type), a = type?.awning?.(it, resolveParams(type, it.params));
    if (!a) return {};
    const turn = (v: V3): V3 => { const p = rotate({x: v[0] * (it.mirrored ? -1 : 1), y: v[2]}, it.rotation); return [p.x, v[1], p.y]; };
    const at = (v: V3): V3 => { const q = turn(v); return mm3([it.x + q[0], floor + it.elevation + q[1], it.y + q[2]]); };
    return {awning: {state: mm(a.state), travel: mm3(turn(a.travel)), arms: a.arms.map(x => ({shoulder: at(x.shoulder), hand: at(x.hand), elbow: mm3(turn(x.elbow)), length: mm(x.length)}))}};
}

/** A machine with parts that work: what kind, and where something grows on it. */
function working(it: Item, floor: number): object {
    const type = itemType(it.type), w = type?.work?.(it, resolveParams(type, it.params));
    if (!w) return {};
    const g = w.grows, p = g && rotate({x: g.at[0] * (it.mirrored ? -1 : 1), y: g.at[2]}, it.rotation);
    return {work: {kind: w.kind, ...(g && p ? {grows: {position: mm3([it.x + p.x, floor + it.elevation + g.at[1], it.y + p.y]), size: g.size.map(mm)}} : {})}};
}

const isLed = (p: Part): boolean => p.glow === true && /^led2?$/.test(p.ref.part ?? '');
/** A wall box: how many cables, how long, and what its light says as drawn. */
function charger(doc: HomeDoc, it: Item): object {
    const c = chargerOf(it);
    if (!c) return {};
    const params = resolveParams(itemType(it.type)!, it.params), plugs = plugsOf(doc).get(it.id) ?? [];
    return {charger: {
        length: c.length, fixed: params['cable'] !== 'socket',
        points: c.points.map((_, k) => { const p = plugs.find(x => x.point === k), on = p !== undefined && !p.trouble; return {plugged: on, state: stateOf(params, on)}; }),
    }};
}
/**
 * Its cables in both states, as nodes of their own: hung up, and in the car that is in reach. The one that is not shown is there with a scale
 * of 0, so a reader that knows nothing of it draws the house as it is. The line along its middle is for something that flows.
 */
function charging(doc: HomeDoc, it: Item, list: readonly Part[]): GlbNode[] {
    const out: GlbNode[] = [], c = chargerOf(it), plugs = plugsOf(doc).get(it.id) ?? [];
    if (!c) return out;
    const at: V3 = [...(list[0]?.node?.position ?? [it.x, 0, it.y])] as V3;
    const node = (part: string, point: number, more: object, parts: Part[]): GlbNode => ({
        ...movingNode(`${part}:${itemName(it)}:${point + 1}`, {kind: 'moving', piece: it.id, part, point: point + 1, ...more}, parts.map(p => ({...p, mesh: worldMesh(p, 0, at), node: {position: at, rotationY: 0}}))), translation: at,
    });
    for (const b of cablesOf(doc, it)) {
        const k = b.point, now = plugs.some(p => p.point === k && !p.trouble);
        for (const [state, parts, shown] of [['hung', b.hung, !now], ['plugged', b.plugged, now]] as const) {
            if (!parts.length) continue;
            const line = state === 'plugged' && b.plug?.line ? {car: b.plug.car, path: b.plug.line.map(mm3), length: mm(b.plug.need)} : {};
            out.push({...node('cable', k, {cable: {state, shown, ...line}}, parts), ...(shown ? {} : {away: true})});
        }
        const led = list.filter(p => isLed(p) && (p.ref.part === 'led2' ? 1 : 0) === k);
        if (led.length) out.push(node('led', k, {}, led));
    }
    return out;
}

/**
 * The room a railing or a fence belongs to: the one most of it runs through or along. Its middle says nothing: that of a hedge
 * around the garden is in the living room.
 */
function roomAlong(b: Barrier, at: (p: Pt) => Room | null): Room | null {
    const seen = new Map<Room, number>();
    let all = 0;
    for (const r of runsOf(b)) {
        const n = Math.max(1, Math.ceil(r.length / 0.5));
        for (let i = 0; i < n; i++) {
            const p = add(r.a, mul(r.u, (r.length * (i + 0.5)) / n)), side = mul(leftOf(r.u), 0.05);
            all++;
            // it may stand right on the edge of its room
            for (const room of new Set([add(p, side), sub(p, side)].map(at))) if (room) seen.set(room, (seen.get(room) ?? 0) + 1);
        }
    }
    const [room, share] = [...seen].toSorted((x, y) => y[1] - x[1])[0] ?? [null, 0];
    return share > all / 2 ? room : null;
}

/** A motion in world directions: what a leaf's node needs that is not turned itself. */
function motionOf(part: Part): object {
    const m = part.motion!, {turn} = placed(part, 0), dir = (v: V3): V3 => mm3(turn(v));
    const flip = part.node?.mirrored ? -1 : 1;
    if (m.type === 'hinge') return {type: 'hinge', axis: [0, 1, 0], turn: mm(m.turn)};
    if (m.type === 'slide') return {type: 'slide', by: dir([m.by[0] * flip, m.by[1], m.by[2]])};
    // mirrored, a turn about an upright or across it goes the other way, one about the line from side to side does not
    if (m.type === 'tilt') return {type: 'tilt', axis: dir(m.axis ? [m.axis[0] * flip, m.axis[1] * flip, m.axis[2] * flip] : [flip, 0, 0]), turn: mm(m.turn)};
    if (m.type === 'roll') return {type: 'roll', by: dir([m.by[0] * flip, m.by[1], m.by[2]])};
    if (m.type === 'gather') return {type: 'gather', axis: dir([1, 0, 0]), to: mm(m.to)};
    // an attic stair goes there as it is, folded out or up: its parts are no piece of their own
    throw new Error('a folding ladder has no single motion');
}
/** The ways of a working part in world directions. */
function workOf(part: Part): object {
    const {a, b, progress} = part.work!, {turn} = placed(part, 0);
    return Object.fromEntries(Object.entries({a, b, progress}).flatMap(([k, v]) => (v ? [[k, mm3(turn(v))]] : [])));
}
const sameMotion = (a: Part, b: Part): boolean => JSON.stringify([a.node?.position, a.motion]) === JSON.stringify([b.node?.position, b.motion]);
/** Parts that move together. */
function moving(parts: readonly Part[]): Part[][] {
    const out: Part[][] = [];
    for (const p of parts) {
        const g = out.find(q => sameMotion(q[0]!, p));
        if (g) g.push(p);
        else out.push([p]);
    }
    return out;
}
/** A node at the hinge; `bend`: what a node cannot do (rolling up, gathering) goes into a morph target. */
function movingNode(name: string, extras: object, parts: Part[], bend = false, at: V3 = parts[0]!.node?.position ?? [0, 0, 0]): GlbNode {
    const prims = ([[false, M.colors], [true, M.glass]] as const).flatMap(([glass, material]): GlbPrimitive[] => {
        const mine = parts.filter(p => isGlass(p) === glass);
        if (mine.length === 0) return [];
        const m = new Merged(), open = new MeshBuilder();
        for (const p of mine) {
            m.add(worldMesh(p, 0, at), colorOf(p.finish));
            if (bend) append(open, p, 1, at);
        }
        return [{...m.primitive(material), ...(bend ? {moved: open.build().positions} : {})}];
    });
    return {name, extras, translation: at, primitives: prims, ...(bend ? {weight: parts[0]!.state ?? 0} : {})};
}
const bends = (m: Motion): boolean => m.type === 'roll' || m.type === 'gather';

export interface FeezalOptions {
    /** triangles of furniture and garden; more are thinned out */
    budget?: number;
    /** metres doors, windows and stairs may differ from their shape when there is too much: 0.002 is what nobody sees */
    coarse?: number;
    /** pictures of the person's own. Without it their frames are empty */
    own?: OwnSource;
    /**
     * What is outside on the storey `beside` goes into a level of its own at the same height, as in a house that was drawn with a garden level. feezal shows
     * both as one storey, and finds it by either id. Our own houses have no such level: an import makes one storey of the two.
     */
    garden?: {id: Id; name: string; beside: Id};
}
export async function feezalGlb(doc: HomeDoc, model: HouseModel, o: FeezalOptions = {}): Promise<{glb: Uint8Array<ArrayBuffer>; stats: GlbStats}> {
    const parts = new Map<string, Part[]>(), byLevel = new Map<Id, Part[]>();
    for (const p of await thinned(doc, model.parts, o.budget ?? FURNITURE_BUDGET, o.coarse)) {
        const k = `${p.ref.kind}:${p.ref.id}`;
        (parts.get(k) ?? parts.set(k, []).get(k)!).push(p);
        (byLevel.get(p.levelId) ?? byLevel.set(p.levelId, []).get(p.levelId)!).push(p);
    }
    const {images, print} = await prints(model.parts.filter(p => !doc.levels.find(l => l.id === p.levelId)?.hidden), o.own);
    /** the pieces of furniture that are in the file: lines may name these */
    const written = new Set<Id>();
    const isShaft = (p: Part): boolean => p.ref.part === 'shaft';
    const of = (kind: EntityKind, id: Id): Part[] => parts.get(`${kind}:${id}`) ?? [];

    const soil = groundPart(doc);
    const children = doc.levels.filter(l => !l.hidden).flatMap((level, elevationIndex): GlbNode[] => {
        const own = byLevel.get(level.id) ?? [], inner = new Set(Object.values(doc.rooms).filter(r => r.levelId === level.id && isInHouse(doc, r)).map(r => r.id));
        const inside = (r: Room | null): boolean => r !== null && inner.has(r.id), at = (p: Pt): Room | null => roomAt(doc, level.id, p, inner);
        const merged = (kind: string, material: number, list: Part[], extras: object = {}): GlbNode[] => {
            if (list.length === 0) return [];
            const m = new Merged();
            for (const p of list) m.add(worldMesh(p), colorOf(p.finish));
            return [{name: kind, extras: {kind, ...extras}, primitives: [m.primitive(material)]}];
        };
        const furniture = new Group(print), outdoor = new Group(print), lights = new Group(print), openings = new Group(print);
        const nodes: GlbNode[] = [], mobile: GlbNode[] = [], single: GlbNode[] = [], singleOutside: GlbNode[] = [];
        const piece = (kind: string, id: Id, name: string, type: string, more: object): object =>
            ({kind, id, name, catalogId: `SourHouse3D#${type}`, level: level.id, room: null, ...more});
        const props = (e: {props?: Record<string, string>}): object => (e.props ? {properties: e.props} : {});
        const world = (list: readonly Part[]) => list.map(part => ({part, mesh: worldMesh(part)}));

        // ---- doors and windows
        const opening = (kind: 'door' | 'window', id: Id, name: string, type: string, list: Part[], box: {position: V3; size: V3; angle: number}, more: object, shutter?: Shutter) => {
            const still = list.filter(p => p.role !== 'shutter' && !p.motion), leaves = moving(list.filter(p => p.role !== 'shutter' && p.motion));
            const place = {position: mm3(box.position), size: mm3(box.size), angle: mm(box.angle)};
            // feezal lowers a pane of its own; the extra tells it where the curtain hangs
            const hung = shutter?.kind === 'hinged' ? hungLeaves(id, name, list) : [];
            mobile.push(...hung);
            const curtain = shutter && (shutter.kind === 'hinged'
                // without a place and a size: a reader that knows no hinged shutters would lower a pane there
                ? {kind: shutter.kind, style: shutter.style ?? 'panel', closed: shutter.closed ?? 0, outside: true, color: shutterColor(shutter), leaves: hung.map(n => n.name)}
                : {kind: shutter.kind, closed: shutter.closed ?? 0, outside: true, ...hanging(list), ...(shutter.color ? {color: shutterColor(shutter)} : {})});
            const names: string[] = [], nodesOf = leaves.map((g, i): GlbNode => {
                const m = g[0]!.motion!, index = Number(/leaf(\d+)/.exec(g[0]!.key)?.[1] ?? i + 1), hinge = m.type === 'hinge';
                names.push(`leaf:${hinge ? 'hinge' : 'rail'}_${index}`);
                return movingNode(names.at(-1)!, {
                    kind: 'leaf', type: hinge ? 'hinge' : 'rail', index, piece: id,
                    // a leaf always opens to the front: that is how the opening's own frame is chosen
                    ...(hinge ? {turn: mm(m.turn), side: 1} : {}), motion: motionOf(g[0]!), open: g[0]!.state ?? 0,
                }, g);
            });
            const extras = piece(kind, id, name, type, {...place, ...more, ...(names.length ? {leaves: names} : {}), ...(curtain ? {shutter: curtain} : {})});
            openings.piece(extras, world(still));
            if (nodesOf.length) nodes.push({name: `${kind}:${name}`, extras, children: nodesOf});
        };
        for (const given of Object.values(doc.openings)) {
            const op = model.fitted.get(given.id) ?? given, wall = doc.walls[op.wallId];
            if (!wall || model.fitted.get(op.id) === null || wall.levelId !== level.id || op.hidden || op.kind === 'opening') continue;
            const pl = openingPlace(op, wall), s = -pl.inner;
            // the front is the side it opens to
            opening(op.kind, op.id, openingName(op), op.type, of('opening', op.id).filter(p => !isShaft(p)), {
                position: [pl.p.x, level.elevation + op.sill, pl.p.y], size: [pl.width, op.height, wall.thickness], angle: Math.atan2(s * pl.dir.y, s * pl.dir.x),
            }, {...openingNamed(op), openingType: op.type, ...props(op)}, op.shutter);
            // the pit in front of a cellar window belongs to the garden, not to the window that opens
            const pit = world(of('opening', op.id).filter(isShaft)), box = turnedBox(pit.map(m => m.mesh), 0);
            if (box) outdoor.piece(piece('furniture', `${op.id}~shaft`, t('io.shaft'), 'light-shaft', {position: mm3(box.centre), size: mm3(box.size), angle: 0}), pit);
        }
        const loose = (kind: 'dormer' | 'roofWindow', e: {id: Id; name?: string; props?: Record<string, string>; hidden?: boolean}, list: Part[], more: object, shutter?: Shutter, which = '') => {
            const frame = list.filter(p => (p.role === 'frame' && !p.key.endsWith(':shutter-fittings')) || p.role === 'glass');
            if (e.hidden || frame.length === 0) return;
            const fp = doc.roofs[(e as {roofId?: Id}).roofId ?? ''], edge = (e as {edge?: number}).edge ?? 0;
            const a = fp?.footprint[edge], b = fp?.footprint[(edge + 1) % (fp?.footprint.length ?? 1)];
            // along the eave; the front looks inwards, as with every window
            let angle = a && b ? Math.atan2(b.y - a.y, b.x - a.x) : 0;
            const box = turnedBox(frame.map(p => worldMesh(p, 0)), angle)!;
            if (a && b) {
                const mid = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2};
                if ((box.centre[0] - mid.x) * -Math.sin(angle) + (box.centre[2] - mid.y) * Math.cos(angle) < 0) angle += Math.PI;
            }
            opening('window', which ? `${e.id}~${which}` : e.id, which ? `${nameOf(kind, e)} ${/^w\d+$/.test(which) ? which.slice(1) : which}` : nameOf(kind, e), kind, list, {position: box.centre, size: box.size, angle}, {...(which ? {} : kindNamed(kind, e)), ...more, ...props(e)}, shutter);
        };
        for (const d of Object.values(doc.dormers)) {
            if (doc.roofs[d.roofId]?.levelId !== level.id) continue;
            const all = of('dormer', d.id).filter(p => ['frame', 'glass', 'leaf', 'shutter', 'board'].includes(p.role));
            // one for each window: they are opened and shaded by themselves
            for (const w of dormerWindows(d)) loose('dormer', d, all.filter(p => windowPart(p.ref.part ?? '').id === w.id), {}, w.shutter, w.id);
        }
        for (const w of Object.values(doc.roofWindows)) {
            const roof = doc.roofs[w.roofId];
            if (roof?.levelId === level.id) loose('roofWindow', w, of('roofWindow', w.id).filter(p => p.role !== 'roof-lining'), {tilt: mm(rad(roof.edges[w.edge]?.pitch ?? 0))}, w.shutter);
        }

        // ---- roofs: one piece each, whatever belongs to it
        const drives = groundRoofs(doc), roofs = Object.values(doc.roofs).filter(r => r.levelId === level.id && !r.hidden);
        for (const r of roofs) {
            const with_ = [...of('roof', r.id), ...Object.values(doc.dormers).filter(d => d.roofId === r.id).flatMap(d => of('dormer', d.id).filter(p => p.role.startsWith('roof') || p.role === 'wall' || p.ref.part === 'way')),
                ...Object.values(doc.roofWindows).filter(w => w.roofId === r.id).flatMap(w => of('roofWindow', w.id).filter(p => p.role === 'roof-lining'))];
            const meshes = world(with_), box = turnedBox(meshes.map(m => m.mesh), 0);
            if (!box) continue;
            // a drive or ramp drawn as a roof is a surface of the garden, and says so in the words feezal knows
            if (drives.has(r.id)) {
                outdoor.piece(piece('furniture', r.id, nameOf('zone', r), 'zone-paving', {...kindNamed('zone', r), zone: 'paving', position: mm3(box.centre), size: mm3(box.size), angle: 0, ...props(r)}), meshes);
                continue;
            }
            // Looking into a storey, feezal cuts all its roofs a little above the lowest of these heights: a knee wall's roof keeps
            // its rim, but one that lies over the rooms (a flat roof, a porch) would stay as a lid on them.
            const foot = level.elevation + (r.eave > 1.6 ? 0 : r.eave);
            furniture.piece(piece('furniture', r.id, nameOf('roof', r), 'roof', {
                ...kindNamed('roof', r), roof: true, position: mm3([box.centre[0], foot, box.centre[2]]), size: mm3(box.size), angle: 0,
                eave: mm(level.elevation + r.eave), color: colorOf(r.covering), ...props(r),
            }), meshes);
        }

        // ---- stairs, furniture, lamps, the garden
        for (const st of Object.values(doc.stairs)) {
            if (st.levelId !== level.id || st.hidden) continue;
            const meshes = world(of('stair', st.id)), angle = rad(st.rotation), box = turnedBox(meshes.map(m => m.mesh), angle);
            // its first step may lie in a doorway
            const room = at({x: st.x, y: st.y}) ?? (box && at({x: box.centre[0], y: box.centre[2]}));
            if (box) (room ? furniture : outdoor).piece(piece('furniture', st.id, nameOf('stair', st), 'stairs', {...kindNamed('stair', st), staircase: true, room: room?.id ?? null, position: mm3(box.centre), size: mm3(box.size), angle: mm(angle), ...props(st)}), meshes);
        }
        for (const it of Object.values(doc.items)) {
            if (it.levelId !== level.id || it.hidden) continue;
            const type = itemType(it.type), list = of('item', it.id).filter(p => !p.making);
            if (!type || list.length === 0) continue;
            const room = at({x: it.x, y: it.y}), lamps = model.lights.filter(l => l.ref.id === it.id);
            // the candles of a tree are a lamp of their own: what one switches is they, and only they glow
            const apart = lamps.length > 0 && Boolean(type.lamp);
            // a switch bound to a printer is not the switch of a lamp, whatever shines in it
            const inner = lamps.length > 0 && type.device === true, whole = lamps.length > 0 && !apart && !inner;
            const shining = {
                power: mm(Math.min(1, 0.5 * Math.max(...lamps.map(l => l.power)))),
                lightSources: lamps.map(l => ({position: mm3(l.position), color: rgb(l.color).map(mm), diameter: mm(l.diameter ?? Math.min(0.15, it.w / 2)), type: l.kind})),
            };
            // a bin is a node of its own: whoever shows when it is collected takes hold of it alone, whatever was merged around it
            const alone = type.waste && !whole ? new Group(print) : null;
            const to = alone ?? (whole ? lights : inside(room) ? furniture : outdoor);
            const extras = piece(whole ? 'light' : 'furniture', it.id, itemName(it), it.type, {
                ...itemNamed(it), room: room?.id ?? null, position: mm3([it.x, level.elevation + it.elevation, it.y]), size: mm3([it.w, it.h, it.d]), angle: mm(rad(it.rotation)),
                ...(type.category === 'plants' ? {vegetation: true} : {}), ...(type.roof ? {roof: true} : {}), ...(type.onRoof && restsOnRoof(doc, it) ? {onRoof: true} : {}), ...(type.hole ? {staircase: true} : {}), ...projection(doc, it, level.elevation), ...display(it, level.elevation), ...airflow(it, level.elevation), ...working(it, level.elevation), ...charger(doc, it), ...wasteOf(it, level.elevation), ...awningOf(it, level.elevation), ...techOf(it, level, doc), ...props(it),
                ...(whole ? shining : inner && !type.display ? {lightSources: shining.lightSources} : {}),
            });
            written.add(it.id);
            if (type.charger) mobile.push(...charging(doc, it, list));
            // the lights and the flame of building services are parts of their own; those of a wall box come with its cables
            const shines = (p: Part): boolean => type.tech !== undefined && !type.charger && (p.ref.part === 'led' || p.ref.part === 'flame');
            const rolls = (p: Part): boolean => Boolean(alone && type.wheels?.includes(p.ref.part ?? ''));
            to.piece(extras, world(list.filter(p => !p.motion && !rolls(p) && !p.work && !p.limb && p.cable === undefined && !(type.charger && isLed(p)) && !shines(p) && !(apart && isLampPart(it, p.ref.part)))));
            if (alone) (inside(room) ? single : singleOutside).push(...alone.node(inside(room) ? 'furniture' : 'outdoor').map(n => ({...n, name: `bin:${itemName(it)}`})));
            if (apart) {
                const own = world(list.filter(p => isLampPart(it, p.ref.part))), box = turnedBox(own.map(m => m.mesh), rad(it.rotation));
                if (box) lights.piece(piece('light', lampId(it), lightName(it), `${it.type}-${type.lamp!.id}`, {...ownName(it.lightName), room: room?.id ?? null, position: mm3(box.centre), size: mm3(box.size), angle: mm(rad(it.rotation)), ...props(it), ...shining}), own);
            }
            const called = partNames(it, level);
            for (const [i, g] of moving(list.filter(p => p.motion && !p.work)).entries()) {
                const bend = bends(g[0]!.motion!);
                const n = movingNode(`moving:${itemName(it)}:${i + 1}`, {kind: 'moving', piece: it.id, ...called(g), motion: motionOf(g[0]!), state: g[0]!.state ?? 0, ...(bend ? {morph: true} : {})}, g, bend);
                mobile.push(bend ? n : posed(n, g));
            }
            // its wheels do not fill: apart from the body, and without `motion`, as nothing moves them
            const wheels = list.filter(rolls);
            if (wheels.length) mobile.push(movingNode(`wheels:${itemName(it)}`, {kind: 'moving', piece: it.id, part: 'wheels'}, wheels));
            // without `motion`: a contact at the door must not move them. As they stand where their ways begin, whatever our own view shows
            // the halves of folding arms: as they stand, each at its joint, without `motion`: the piece's `awning` says how to turn them
            for (const g of list.filter(p => p.limb)) mobile.push(movingNode(`arm:${itemName(it)}:${g.limb!.arm + 1}.${g.limb!.half + 1}`, {kind: 'moving', piece: it.id, part: 'arm', arm: g.limb!.arm, half: g.limb!.half}, [g]));
            for (const part of new Set(list.flatMap(p => p.work?.part ?? []))) {
                const g = list.filter(p => p.work?.part === part);
                // one with ways goes to and fro; one without turns, about a line through its node
                const {a, b, progress} = g[0]!.work!, turns = a || b || progress ? null : spinOf(it, level, part, model.parts.filter(p => p.ref.kind === 'item' && p.ref.id === it.id && p.work?.part === part));
                mobile.push(movingNode(`work:${itemName(it)}:${part}`, {kind: 'moving', piece: it.id, part, work: turns?.work ?? workOf(g[0]!)}, g, false, turns?.at));
            }
            if (type.tech && !type.charger) {
                const led = list.filter(p => p.ref.part === 'led'), flame = flameOf(it, level, list), middle = (l: readonly Part[]): V3 | undefined => turnedBox(l.map(p => worldMesh(p)), 0)?.centre;
                if (led.length) mobile.push(movingNode(`led:${itemName(it)}`, {kind: 'moving', piece: it.id, part: 'led'}, led, false, middle(led)));
                if (flame) mobile.push({...movingNode(`flame:${itemName(it)}`, {kind: 'moving', piece: it.id, part: 'flame'}, flame.parts, false, middle(flame.parts)), ...(flame.burns ? {} : {away: true})});
            }
        }
        // what stands along the edges of a terrace is no thing of its own in the document; here it is one, as any railing outside
        for (const r of Object.values(doc.rooms)) {
            const list = r.terrace && r.levelId === level.id && !r.hidden ? world(of('room', r.id).filter(p => p.ref.part === 'guard')) : [], box = turnedBox(list.map(m => m.mesh), 0);
            if (!box) continue;
            const kind = r.terrace!.guard?.kind === 'glass' ? 'glass' : 'railing';
            outdoor.piece(piece('furniture', `${r.id}~guard`, t('io.guard'), `barrier-${kind}`, {barrier: kind, room: r.id, position: mm3(box.centre), size: mm3(box.size), angle: 0}), list);
        }
        for (const [kind, rec] of [['zone', doc.zones], ['barrier', doc.barriers]] as const) {
            for (const e of Object.values(rec)) {
                if (e.levelId !== level.id || e.hidden) continue;
                const meshes = world(of(kind, e.id)), box = turnedBox(meshes.map(m => m.mesh), 0);
                // the railing of a gallery belongs to its room
                const room = 'points' in e ? roomAlong(e, at) : null;
                if (box) (inside(room) ? furniture : outdoor).piece(piece('furniture', e.id, nameOf(kind, e), `${kind}-${e.kind}`, {...kindNamed(kind, e), [kind]: e.kind, room: room?.id ?? null, position: mm3(box.centre), size: mm3(box.size), angle: 0, ...props(e)}), meshes);
            }
        }

        // ---- rooms; an area outside that has a name counts as one, so that lamps and sensors can be bound to it
        const room = (id: Id, name: string, r: {polygon: Pt[]; holes?: Pt[][] | undefined}, elevation: number, floor: Finish, more: object): GlbNode => {
            const c = innerPoint(r);
            return {name: `room:${name}`, extras: {
                kind: 'room', id, name, level: level.id, polygon: ring(r.polygon), ...(r.holes?.length ? {holes: r.holes.map(ring)} : {}),
                area: mm(area(r.polygon) - (r.holes ?? []).reduce((s, h) => s + area(h), 0)), centre: mm3([c.x, elevation, c.y]), floorElevation: mm(elevation),
                floorVisible: true, ...floorOf(floor), ...more,
            }};
        };
        for (const r of Object.values(doc.rooms)) {
            if (r.levelId !== level.id || r.hidden) continue;
            nodes.push(room(r.id, r.name, r, terraceFloor(doc, r), r.floor, {ceilingHeight: level.height, ceilingVisible: r.auto && !isOpenAbove(doc, r), outdoor: !inside(r), ...props(r)}));
        }
        // the sloping ground is a node of its own, so that a reader with a ground of its own can leave out the one or the other
        if (soil?.levelId === level.id) {
            const list = world([soil.part]), box = turnedBox(list.map(m => m.mesh), 0), g = new Group(print);
            if (box) g.piece(piece('furniture', GROUND_ID, t('io.ground'), 'ground', {position: mm3(box.centre), size: mm3(box.size), angle: 0}), list);
            singleOutside.push(...g.node('outdoor').map(n => ({...n, name: 'ground'})));
        }
        const lie = zoneSettings(doc, level.id);
        for (const z of Object.values(doc.zones)) {
            if (z.levelId !== level.id || z.hidden || !z.name) continue;
            const s = lie.get(z.id);
            // where its surface is drawn: on the ground, which lies lower than the storey's floor; of a ramp, at the point that stands for it
            nodes.push(room(z.id, z.name, z, s ? surfaceOf(zoneHeight(z, s), innerPoint(z)) : level.elevation + z.height, z.finish, {ceilingHeight: 0, ceilingVisible: false, outdoor: true, ...props(z)}));
        }

        const walls = own.filter(p => p.ref.kind === 'wall'), garden = o.garden?.beside === level.id ? o.garden : null;
        const node = (id: Id, name: string, index: number, list: GlbNode[]): GlbNode => ({
            name: `level:${name}`,
            extras: {
                kind: 'level', id, name, elevation: level.elevation, height: level.height, floorThickness: level.slab,
                elevationIndex: index, visible: true, viewable: true,
            },
            children: list,
        });
        const outside = garden ? [...outdoor.node('outdoor'), ...singleOutside, ...nodes.filter(isOutside)].map(n => movedTo(garden.id, n)) : [];
        return [
            node(level.id, level.name, elevationIndex, [
                ...merged('walls', M.wall, walls, {ids: [...new Set(walls.map(p => p.ref.id))]}),
                ...merged('floors', M.floor, own.filter(p => p.role === 'floor')),
                ...merged('slabs', M.slab, own.filter(p => p.role === 'slab')),
                ...merged('ceilings', M.ceiling, own.filter(p => p.role === 'ceiling')),
                ...furniture.node('furniture'), ...single, ...(garden ? [] : [...outdoor.node('outdoor'), ...singleOutside]), ...openings.node('openings'), ...lights.node('lights'),
                // beside the merged nodes, not in them: feezal cuts pieces out of every mesh below those
                ...(mobile.length ? [{name: 'moving', extras: {kind: 'furniture'}, children: mobile}] : []), ...(garden ? nodes.filter(n => !isOutside(n)) : nodes),
            ]),
            ...(garden ? [node(garden.id, garden.name, elevationIndex + 1, outside)] : []),
        ];
    });
    const {site} = doc;
    const root: GlbNode = {
        name: 'house',
        extras: {
            kind: 'house', format: 'feezal-house/1', units: 'm', up: 'Y', name: doc.name,
            source: {app: 'SourHouse3D', format: doc.format, id: doc.id},
            compass: {northDirection: rad(site.north), latitude: rad(site.latitude), longitude: rad(site.longitude)},
            storedCameras: [], ground: {
                // a reader without the slopes paints one flat ground: that stays out of their way
                elevation: soil ? mm(soil.ground.low - 0.05) : site.groundElevation, color: colorOf(site.ground), kind: floorKind(site.ground),
                ...(soil ? {terrain: {node: 'ground', outline: ring(soil.ground.outline), low: mm(soil.ground.low), high: mm(soil.ground.high)}} : {}),
            },
            ...installation(doc, new Set(doc.levels.filter(l => !l.hidden).map(l => l.id)), written),
        },
        children,
    };
    return writeGlb(root, [...MATERIALS, ...images.map((_, image) => ({name: 'picture', image}))], {images, clamp: true, quantize: true});
}

const isOutside = (n: GlbNode): boolean => (n.extras as {kind?: string; outdoor?: boolean}).kind === 'room' && (n.extras as {outdoor?: boolean}).outdoor === true;
/** A room, or a merged node with its pieces, as part of another level. */
function movedTo(level: Id, n: GlbNode): GlbNode {
    const x = n.extras as {pieces?: object[]};
    return {...n, extras: {...x, ...(x.pieces ? {pieces: x.pieces.map(p => ({...p, level}))} : {level})}};
}

/** The node of a leaf that turns or slides, put where it stands now. */
function posed(n: GlbNode, g: Part[]): GlbNode {
    const p = g[0]!, state = p.state ?? 0, m = p.motion!;
    if (state === 0) return n;
    if (m.type === 'hinge') return {...n, rotationY: m.turn * state};
    if (m.type === 'slide') {
        const a = placed(p, 0).point([0, 0, 0]), b = placed(p, state).point([0, 0, 0]), t = n.translation!;
        return {...n, translation: [t[0] + b[0] - a[0], t[1] + b[1] - a[1], t[2] + b[2] - a[2]]};
    }
    return n;
}

/**
 * The leaves of hinged shutters, each about its own pin. What turns them is called `swing` and not `motion`: a contact at the window drives
 * everything that has a `motion`, and the shutters stay where they are when somebody airs the room.
 */
function hungLeaves(id: string, name: string, list: readonly Part[]): GlbNode[] {
    return moving(list.filter(p => p.role === 'shutter' && p.motion)).map((g, i) => {
        const m = g[0]!.motion!, state = mm(g[0]!.state ?? 0), index = Number(/shutter(\d+)/.exec(g[0]!.key)?.[1] ?? i + 1);
        // just short of half a turn: a reader that takes the shortest way between two poses must not go through the house
        const turn = m.type === 'hinge' ? Math.max(-3.14, Math.min(3.14, mm(m.turn))) : 0;
        return {...movingNode(`shutter:${name}:${index}`, {kind: 'moving', piece: id, part: 'shutter', index, swing: {type: 'hinge', axis: [0, 1, 0], turn}, state}, g), ...(state ? {rotationY: turn * state} : {})};
    });
}

/** The shutter's curtain as it hangs when it is closed. */
function hanging(list: readonly Part[]): object {
    const curtain = list.filter(p => p.role === 'shutter' && p.motion);
    if (curtain.length === 0) return {};
    const angle = -(curtain[0]!.node?.rotationY ?? 0), box = turnedBox(curtain.map(p => worldMesh(p, 0)), angle);
    return {color: colorOf(curtain[0]!.finish), ...(box ? {position: mm3(box.centre), size: mm3(box.size), motion: motionOf(curtain[0]!)} : {})};
}

/**
 * How far a mesh may be off without losing its thickness: the front of a cupboard is a plate of 19 mm before the dark of its joints, and
 * thinned by more than that it lay behind them and was black. A flat rug took the light of its edge.
 */
function thin(m: MeshData): number {
    let least = Infinity;
    for (let k = 0; k < 3; k++) {
        let lo = Infinity, hi = -Infinity;
        for (let i = k; i < m.positions.length; i += 3) [lo, hi] = [Math.min(lo, m.positions[i]!), Math.max(hi, m.positions[i]!)];
        least = Math.min(least, hi - lo);
    }
    // what is only a surface has none; wires and rods may go on losing their roundness
    return least < 0.001 ? Infinity : Math.max(0.007, 0.4 * least);
}

/** The parts with furniture and garden thinned as little as the budget allows, and doors and windows by what nobody sees. */
async function thinned(doc: HomeDoc, parts: readonly Part[], budget: number, coarse = 0.002): Promise<readonly Part[]> {
    const many = parts.filter(p => ['item', 'zone', 'barrier'].includes(p.ref.kind)), count = (m: MeshData): number => m.indices.length / 3;
    if (many.reduce((s, p) => s + count(p.mesh), 0) <= budget) return parts;
    // A railing or a fence stays as it is: its bars are few triangles, and one can count them.
    // A tree with candles stays whole too, or they would stand in the air where a bough is gone.
    const barred = (p: Part): boolean => (p.ref.kind === 'item' ? itemType(doc.items[p.ref.id]?.type ?? '')?.lamp !== undefined && lampsOf(doc.items[p.ref.id]!).length > 0 : p.ref.kind === 'barrier' && doc.barriers[p.ref.id]?.kind !== 'hedge');
    // only what grows: the tiles of an imported roof are small and loose too, and must not go
    const leafy = (p: Part): boolean => p.ref.kind !== 'item' || itemType(doc.items[p.ref.id]?.type ?? '')?.category === 'plants';
    const simplify = await simplifier(), now = new Map<MeshData, MeshData>();
    // the last two only take leaves: a garden with more plants than a wall tablet can draw
    for (const [error, share] of [[0.002, 0.7], [0.004, 0.55], [0.007, 0.45], [0.01, 0.35], [0.02, 0.25], [0.04, 0.15], [0.04, 0.1], [0.04, 0.06]] as const) {
        now.clear();
        let total = 0;
        for (const p of many) {
            const {mesh} = p;
            // from the original each time: errors do not add up
            const m = now.get(mesh) ?? (barred(p) ? mesh : leafy(p) ? scatter(mesh, share, p.plant?.slot === 'leaves' ? 12 : 100) : null) ?? simplify(mesh, Math.min(error, thin(mesh)));
            now.set(mesh, m);
            total += count(m);
        }
        if (total <= budget) break;
    }
    for (const {ref, mesh} of parts) if (['opening', 'stair', 'dormer', 'roofWindow'].includes(ref.kind)) now.set(mesh, simplify(mesh, coarse));
    return parts.map(p => ({...p, mesh: now.get(p.mesh) ?? p.mesh}));
}
