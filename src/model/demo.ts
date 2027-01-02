// The example house: an invented family house of today, built through the same commands the tools use. About 10 × 9 m with a bay
// under a cross gable, a porch, a garage and a garden. Loaded on demand (`await import`), so that it does not weigh on the start.
//
// The plan is laid out in clear faces: outer walls 36.5 cm, partitions 11.5 cm, one load-bearing wall of 17.5 cm. North (the street)
// is up, the garden lies to the south.
import {current, produce} from 'immer';
import {itemType, resolveParams} from '../catalog/index.ts';
import {lineSpec, portsOf, sunkBy} from '../catalog/tech.ts';
import {onRoof} from '../geom/on-roof.ts';
import {openingDefaults, openingSpecs} from '../geom/openings.ts';
import {reconcileRooms} from '../geom/rooms.ts';
import {roofPreset} from '../geom/roof.ts';
import {stairHoleOf} from '../geom/stairs.ts';
import {cross, dist, dot, norm, pointInPolygon, pt, r4, sub} from '../geom/vec.ts';
import {language} from '../i18n/index.ts';
import {addHouseBlock, addLevel, addWallChain, splitWall} from './commands/index.ts';
import {emptyHome, idFor, newId} from './doc.ts';
import type {Barrier, Finish, HomeDoc, Id, Item, Line, LineEnd, LinePoint, Opening, OpeningType, Pt, Roof, RoofWindow, Room, Shutter, Stair, Wall, Zone} from './types.ts';

// ---- finishes ---------------------------------------------------------------------------------------------------------

const WHITE = '#f5f2ec', ANTHRACITE = '#3d4246', LINEN = '#e9e3d8';
const paint = (color: string): Finish => ({material: 'paint', color});
const HERRINGBONE: Finish = {material: 'parquet', params: {species: 'oak', pattern: 'herringbone', width: 0.12, length: 0.6}};
/** upstairs, lighter than the ground floor */
const PLANKS: Finish = {material: 'parquet', params: {species: 'ash', pattern: 'plank', width: 0.2, length: 2.2}};
const TILES: Finish = {material: 'tiles-porcelain', color: '#b9b2a6', params: {width: 0.8, height: 0.8}};
const BATH_TILES: Finish = {material: 'tiles-terrazzo', params: {width: 0.6, height: 0.6}};
const LARCH: Finish = {material: 'wood-cladding', params: {species: 'larch', style: 'rhombus'}};
const PLASTER: Finish = {material: 'plaster', color: '#f3f0e9', params: {structure: 'fine'}};
const OAK: Finish = {material: 'wood', params: {species: 'oak'}};
const FRONT: Finish = {material: 'lacquer', color: '#e9e6df', params: {gloss: 'matt'}};
const CONCRETE: Finish = {material: 'concrete'};

// ---- small hands ------------------------------------------------------------------------------------------------------

const text = (de: string, en: string): string => (language() === 'de' ? de : en);
const OUT: Pt[] = [pt(0, 0), pt(10, 0), pt(10, 9), pt(9.4, 9), pt(9.4, 10), pt(5.2, 10), pt(5.2, 9), pt(0, 9)];

type Side = 'N' | 'S' | 'W' | 'E';
type ItemMore = Partial<Omit<Item, 'id' | 'levelId' | 'type' | 'x' | 'y' | 'rotation'>>;
type OpeningMore = Partial<Omit<Opening, 'id' | 'wallId' | 'kind' | 'type' | 'pos'>>;

type Sort = Pick<Line, 'medium' | 'kind'> & Partial<Pick<Line, 'name' | 'role' | 'diameter' | 'spacing'>>;
type Place = readonly [x: number, y: number, z: number];
type End = Place | {item: Item; port?: string};
const at = (item: Item, port?: string): End => ({item, ...(port ? {port} : {})});

class Hand {
    readonly d: HomeDoc;
    readonly level: Id;
    constructor(d: HomeDoc, level: Id) {
        this.d = d;
        this.level = level;
    }
    wall(...points: [number, number][]): void {
        addWallChain(this.d, this.level, points.map(([x, y]) => pt(x, y)));
    }
    /** the wall whose axis passes nearest to a point */
    wallAt(p: Pt): Wall {
        let best: Wall | null = null, least = 0.4;
        for (const w of Object.values(this.d.walls)) {
            if (w.levelId !== this.level) continue;
            const v = norm(sub(w.b, w.a)), t = dot(sub(p, w.a), v), off = Math.abs(cross(v, sub(p, w.a)));
            if (t < 0 || t > dist(w.a, w.b) || off >= least) continue;
            [best, least] = [w, off];
        }
        if (!best) throw new Error(`demo: no wall at ${p.x}, ${p.y}`);
        return best;
    }
    /** `inner`: a point on the side it opens to; `hinge`: a point nearer to the end the hinges are at */
    opening(type: OpeningType, x: number, y: number, inner: Side, more: OpeningMore = {}, hinge?: Side): void {
        const w = this.wallAt(pt(x, y)), v = norm(sub(w.b, w.a)), to = ({N: pt(0, -1), S: pt(0, 1), W: pt(-1, 0), E: pt(1, 0)} as const);
        const id = newId('opening'), spec = openingSpecs[type];
        const right = cross(v, to[inner]) > 0, atA = hinge !== undefined && dot(v, to[hinge]) < 0;
        this.d.openings[id] = {
            id, wallId: w.id, ...openingDefaults(type), pos: dot(sub(pt(x, y), w.a), v),
            ...(right ? {flipSide: true} : {}), ...(atA ? {flipHinge: true} : {}),
            ...(spec.shutter ? {frameColor: ANTHRACITE, shutter: ROLLER} : {}),
            ...more,
        };
    }
    /** paints the side of the wall that looks at a point */
    paint(at: Pt, seenFrom: Pt, finish: Finish): void {
        const w = this.wallAt(at);
        if (cross(sub(w.b, w.a), sub(seenFrom, w.a)) > 0) w.finishRight = finish;
        else w.finishLeft = finish;
    }
    put(type: string, x: number, y: number, rotation = 0, more: ItemMore = {}): Item {
        const def = itemType(type);
        if (!def) throw new Error(`demo: no ${type} in the catalogue`);
        const h = more.h ?? def.size.h, height = this.d.levels.find(l => l.id === this.level)!.height;
        const elevation = def.elevation ?? (def.mount === 'ceiling' ? height - h : 0);
        const item: Item = {id: newId('item'), levelId: this.level, type, x, y, rotation, elevation, ...def.size, ...more};
        this.d.items[item.id] = item;
        return item;
    }
    /** back against a wall face: `side` says which wall of the room, `face` where its surface is, `along` the item's middle */
    against(side: Side, face: number, along: number, type: string, more: ItemMore = {}): Item {
        const d = (more.d ?? itemType(type)?.size.d ?? 0) / 2;
        switch (side) {
            case 'N': return this.put(type, along, face + d, 0, more);
            case 'S': return this.put(type, along, face - d, 180, more);
            case 'W': return this.put(type, face + d, along, 270, more);
            case 'E': return this.put(type, face - d, along, 90, more);
        }
    }
    room(x: number, y: number, name: string, patch: Partial<Room> = {}): void {
        const r = Object.values(this.d.rooms).find(q => q.levelId === this.level && pointInPolygon(pt(x, y), q.polygon));
        if (!r) throw new Error(`demo: no room for ${name}`);
        Object.assign(r, {name, ceiling: paint('#fbfaf7')}, patch);
    }
    /** A pipe, a hose or a cable from one end to the other, in heights above this storey's floor. An end is a place, a thing or one of its ports. */
    line(sort: Sort, from: End, to: End, via: readonly Place[] = []): void {
        const points: LinePoint[] = [];
        for (const e of [from, ...via, to]) {
            const p = this.place(e), last = points.at(-1);
            if (!last || Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z) > 1e-3) points.push(p);
        }
        const id = idFor('line'), hung = (e: End): LineEnd | null => ('item' in e ? {item: e.item.id, ...(e.port ? {port: e.port} : {})} : null), a = hung(from), b = hung(to);
        this.d.lines[id] = {id, levelId: this.level, diameter: lineSpec(sort).diameters[0]!, ...sort, points, ...(a ? {from: a} : {}), ...(b ? {to: b} : {})};
    }
    place(e: End): LinePoint {
        if (!('item' in e)) return {x: r4(e[0]), y: r4(e[1]), z: r4(e[2])};
        const {item, port} = e, up = this.d.levels.find(l => l.id === item.levelId)!.elevation - this.d.levels.find(l => l.id === this.level)!.elevation;
        const p = port ? portsOf(item, up).find(q => q.id === port)?.at : [item.x, up + item.elevation + item.h / 2, item.y] as const;
        if (!p) throw new Error(`demo: no ${port} at ${item.type}`);
        return {x: r4(p[0]), y: r4(p[2]), z: r4(p[1])};
    }
    zone(kind: Zone['kind'], polygon: [number, number][], finish: Finish, height: number, more: Partial<Zone> = {}): void {
        const id = newId('zone');
        this.d.zones[id] = {id, levelId: this.level, kind, polygon: polygon.map(([x, y]) => pt(x, y)), finish, height, ...more};
    }
    barrier(kind: Barrier['kind'], points: [number, number][], height: number, more: Partial<Barrier> = {}): void {
        const id = newId('barrier');
        this.d.barriers[id] = {id, levelId: this.level, kind, points: points.map(([x, y]) => pt(x, y)), height, elevation: this.level === this.d.levels[0]!.id ? this.d.site.groundElevation : 0, ...more};
    }
}
const ROLLER: Shutter = {kind: 'roller', color: '#6d7276'};
const on = {light: {on: true}}, off = {light: {on: false}};

// ---- the house --------------------------------------------------------------------------------------------------------

export function demoHome(): HomeDoc {
    const empty = emptyHome(text('Beispielhaus', 'Example house'), text('Erdgeschoss', 'Ground floor'));
    return produce(empty, d => {
        const ground = d.levels[0]!.id;
        const chain = {closed: true, line: 'left', thickness: 0.365, finishLeft: PLASTER, finishRight: paint(WHITE)} as const;
        addWallChain(d, ground, OUT, chain);
        const attic = addLevel(d, 'above', {name: text('Dachgeschoss', 'Attic floor')});
        const g = new Hand(d, ground), a = new Hand(d, attic);

        // the porch and the garage dock to the house and share its wall
        const porch = addHouseBlock(d, {x: 4.85, y: -1.7, w: 2.6, h: 1.7}, {full: 1, knee: null, thickness: 0.24, pitch: 25, overhang: 0.3, overhangGable: 0.4});
        const garage = addHouseBlock(d, {x: 10, y: 0.5, w: 3.3, h: 5.2}, {full: 1, knee: null, thickness: 0.24, roof: 'flat', overhang: 0.1, overhangGable: 0.1});

        walls(d, g, a);
        reconcileRooms(d, empty);
        roofs(d, attic, porch.roof!, garage.roof!);
        stair(d, ground, attic);
        groundOpenings(g);
        atticOpenings(d, a);
        rooms(g, a);
        facade(d, g, a);
        living(g);
        kitchen(g);
        hallAndUtility(g);
        study(g);
        upstairs(a);
        details(g, a);
        garden(g);
        solar(d);
        services(g);
    });
}

function walls(d: HomeDoc, g: Hand, a: Hand): void {
    // ground floor: the load-bearing wall across the house, then study | hall | guest bath over utility
    addWallChain(d, g.level, [pt(0.1825, 4.0875), pt(9.8175, 4.0875)], {thickness: 0.175});
    g.wall([3.1225, 0.1825], [3.1225, 4.0875]);
    g.wall([6.9575, 0.1825], [6.9575, 4.0875]);
    g.wall([6.9575, 1.7225], [9.8175, 1.7225]);
    // attic: bath | gallery with the stair | child, parents | child
    a.wall([0.1825, 5.1575], [9.8175, 5.1575]);
    a.wall([3.1225, 0.1825], [3.1225, 5.1575]);
    a.wall([6.8575, 0.1825], [6.8575, 5.1575]);
    a.wall([5.3825, 5.1575], [5.3825, 8.8175]);
}

function roofs(d: HomeDoc, attic: Id, porch: Id, garage: Id): void {
    const covering: Finish = {material: 'roof-tiles', color: '#4a4d50', params: {profile: 'flat'}};
    const add = (footprint: Pt[], pitch: number, more: Partial<Roof>): void => {
        const id = newId('roof');
        d.roofs[id] = {
            id, levelId: attic, footprint, ...roofPreset('gable', footprint, {pitch, gables: more.name === MAIN ? [1, 3] : [0, 2]}),
            eave: 1, thickness: 0.3, overhang: 0.5, overhangGable: 0.35, covering, lining: paint('#fbfaf7'), fasciaColor: ANTHRACITE, gutters: true, downpipes: true, ...more,
        };
    };
    add([pt(0, 0), pt(10, 0), pt(10, 9), pt(0, 9)], 40, {name: MAIN});
    add([pt(5.2, 6.2), pt(9.4, 6.2), pt(9.4, 10), pt(5.2, 10)], 45, {name: text('Zwerchgiebel', 'Cross gable')});
    Object.assign(d.roofs[porch]!, {name: text('Vordach', 'Porch roof'), downpipes: true, eave: 2.2, thickness: 0.2, covering, fasciaColor: ANTHRACITE});
    Object.assign(d.roofs[garage]!, {name: text('Garagendach', 'Garage roof'), eave: 2.5, thickness: 0.25, covering: {material: 'roof-green'}, fasciaColor: ANTHRACITE, gutters: false});
}
const MAIN = 'Hauptdach';

/** Three rows of four on the south slope, beside the cross gable; the inverter hangs in the garage. */
function solar(d: HomeDoc): void {
    const type = itemType('solar-panels')!, params = resolveParams(type), more = {...params, columns: 4, rows: 3};
    const size = type.resized!(type.size, params, more), on = onRoof(current(d), pt(2.6, 6.6), size)!, id = newId('item');
    d.items[id] = {id, levelId: on.levelId, type: type.id, x: r4(on.p.x), y: r4(on.p.y), rotation: on.rotation, elevation: r4(on.elevation), w: size.w, d: r4(on.d), h: r4(on.h), params: more};
}

function stair(d: HomeDoc, ground: Id, attic: Id): void {
    const id = newId('stair');
    const s: Stair = {
        id, levelId: ground, name: text('Treppe', 'Stairs'), x: 5.463, y: 2.45, rotation: 270, preset: 'half-winder', width: 0.9,
        segments: [{type: 'flight', length: 1.283}, {type: 'turn', angle: -180, radius: 0.1, steps: 'winder'}, {type: 'flight', length: 1.283}],
        style: 'closed', railing: 'left', treads: OAK, risers: paint('#f4f3f0'), structure: paint('#f4f3f0'), railingColor: ANTHRACITE,
    };
    d.stairs[id] = s;
    // the gallery's railing follows the hole, but for the side where one arrives
    const hole = stairHoleOf(d, s);
    if (!hole) return;
    const x1 = Math.max(...hole.map(p => p.x)), y0 = Math.min(...hole.map(p => p.y)), low = Math.max(...hole.filter(p => p.y < 2.9).map(p => p.x));
    const rail = new Hand(d, attic), look = {finish: {material: 'metal-painted', color: ANTHRACITE}} as const;
    rail.barrier('railing', [[3.18, y0 - 0.03], [low + 0.03, y0 - 0.03], [low + 0.03, 2.87], ...(low < x1 - 0.1 ? [[x1, 2.87] as [number, number]] : [])], 0.95, look);
    rail.barrier('railing', [[3.18, 4.03], [x1, 4.03]], 0.95, look);
}

// Every edge that is measured from outside lies on a whole centimetre: the first plan one sees has no odd millimetres.
function groundOpenings(g: Hand): void {
    g.opening('door-front', 6.145, -1.58, 'S', {width: 1.01, height: 2.135, frameColor: ANTHRACITE, leafColor: '#50666a', name: text('Haustür', 'Front door')}, 'E');
    g.opening('window-fixed', 7.33, -0.75, 'W', {width: 0.6, height: 1.4, sill: 0.7, frameColor: ANTHRACITE, boards: false});
    g.opening('door-glass', 6.145, 0.1825, 'S', {width: 1.01, height: 2.135}, 'E');
    g.opening('door-glass', 6.1, 4.0875, 'S', {width: 1.01, height: 2.135}, 'W');
    g.opening('window', 4.13, 0.1825, 'S', {width: 0.76, height: 1.3, sashes: 1});
    // study
    g.opening('door', 3.1225, 1.05, 'W', {}, 'N');
    g.opening('window', 1.7, 0.1825, 'S', {width: 1.26});
    g.opening('window', 0.1825, 2.195, 'E', {width: 1.51});
    // guest bath, utility, garage
    g.opening('door', 6.9575, 1.0, 'E', {width: 0.76}, 'N');
    g.opening('window', 8.2, 0.1825, 'S', {width: 0.76, height: 0.76, sill: 1.35, sashes: 1});
    g.opening('door', 6.9575, 3.3, 'E', {}, 'S');
    g.opening('door', 9.8175, 3.0, 'E', {width: 0.885, name: text('Tür zur Garage', 'Door to the garage')}, 'S');
    g.opening('door-garage', 11.65, 0.62, 'S', {width: 2.5, height: 2.125, leafColor: ANTHRACITE, frameColor: ANTHRACITE});
    g.opening('window', 11.605, 5.58, 'N', {width: 1.01, height: 0.76, sill: 1.35, sashes: 1, shutter: undefined, boards: false});
    // living, dining, kitchen
    const slit = {width: 0.51, height: 1.9, sill: 0.3, sashes: 1, boards: false} as const;
    g.opening('window-fixed', 0.1825, 4.955, 'E', slit);
    g.opening('window-fixed', 0.1825, 7.845, 'E', slit);
    g.opening('terrace-sliding', 2.605, 8.8175, 'N', {width: 3.01, height: 2.2, name: text('Terrassentür Wohnen', 'Terrace door, living')});
    g.opening('terrace-sliding', 7.305, 9.8175, 'N', {width: 2.51, height: 2.2, name: text('Terrassentür Essen', 'Terrace door, dining')});
    g.opening('window', 9.8175, 6.375, 'W', {width: 1.01, height: 1.0, sill: 1.1, sashes: 1});
}

function atticOpenings(d: HomeDoc, a: Hand): void {
    a.opening('window', 0.1825, 2.705, 'E', {width: 1.01, sashes: 1});
    a.opening('window', 0.1825, 6.605, 'E', {width: 1.51});
    a.opening('window', 9.8175, 3.0, 'W', {width: 1.26});
    a.opening('window', 9.8175, 6.455, 'W', {width: 1.01, sashes: 1});
    a.opening('window', 7.3, 9.8175, 'N', {width: 1.76, height: 1.5, sill: 0.7});
    a.opening('door', 3.1225, 4.55, 'W', {}, 'S');
    a.opening('door', 3.85, 5.1575, 'S', {}, 'W');
    a.opening('door', 6.05, 5.1575, 'S', {}, 'W');
    a.opening('door', 6.8575, 4.4, 'E', {}, 'S');
    const main = Object.values(d.roofs).find(r => r.name === MAIN)!;
    const window = (edge: number, along: number, more: Partial<RoofWindow> = {}): void => {
        const id = newId('roofwindow');
        d.roofWindows[id] = {id, roofId: main.id, edge, along, sill: 1.35, width: 0.78, height: 1.18, frameColor: ANTHRACITE, shutter: ROLLER, ...more};
    };
    // edge 0 is the street side, measured from the left; the garden side belongs to the solar panels
    window(0, 4.4);
    window(0, 5.6);
    window(0, 8.3);
    const id = newId('dormer');
    d.dormers[id] = {
        id, roofId: main.id, edge: 0, along: 1.75, setback: 0.4, width: 2, eave: 2.45, kind: 'shed', pitch: 8, cheeks: LARCH,
        window: {width: 1.4, height: 1, sashes: 2, shutter: ROLLER, frameColor: ANTHRACITE}, covering: {material: 'roof-metal'},
    };
}

function rooms(g: Hand, a: Hand): void {
    g.room(3, 6, text('Wohnen, Essen, Kochen', 'Living, dining, kitchen'), {floor: HERRINGBONE});
    g.room(4, 1, text('Diele', 'Hall'), {floor: TILES});
    g.room(6, -0.7, text('Windfang', 'Entrance'), {floor: TILES});
    g.room(1.5, 2, text('Arbeiten', 'Study'), {floor: HERRINGBONE});
    g.room(8, 1, text('Gäste-Bad', 'WC'), {floor: TILES});
    g.room(8, 3, text('Hauswirtschaft', 'Utility'), {floor: TILES});
    g.room(11.5, 3, text('Garage', 'Garage'), {floor: CONCRETE, livingArea: false});
    a.room(1.5, 2, text('Bad', 'Bathroom'), {floor: BATH_TILES});
    a.room(6, 1, text('Galerie', 'Landing'), {floor: PLANKS, openCeiling: true});
    a.room(2, 7, text('Eltern', 'Bedroom'), {floor: PLANKS});
    a.room(8, 7, text('Kind 1', 'Kid’s room 1'), {floor: PLANKS, openCeiling: true});
    a.room(8, 3, text('Kind 2', 'Kid’s room 2'), {floor: PLANKS});
}

/** Larch on the bay and the porch, plaster everywhere else; one coloured wall in some rooms. */
function facade(d: HomeDoc, g: Hand, a: Hand): void {
    for (const h of [g, a]) for (const x of [5.3825, 9.2175]) h.paint(pt(x, 9.5), pt(x < 7 ? 4 : 11, 9.5), LARCH);
    for (const h of [g, a]) h.paint(pt(7.3, 9.8175), pt(7.3, 12), LARCH);
    for (const [x, y, ox, oy] of [[4.97, -0.8, 3, -0.8], [7.33, -0.8, 9, -0.8], [6, -1.58, 6, -3]] as const) g.paint(pt(x, y), pt(ox, oy), LARCH);
    for (const [x, y] of [[4.97, -0.8], [7.33, -0.8], [6, -1.58]] as const) g.paint(pt(x, y), pt(6.15, -0.7), paint(WHITE));
    for (const [x, y, ox, oy] of [[13.18, 3, 15, 3], [11, 0.62, 11, -2], [11, 5.58, 11, 8]] as const) {
        g.paint(pt(x, y), pt(ox, oy), PLASTER);
        g.paint(pt(x, y), pt(11.6, 3), paint('#e8e6e1'));
    }
    // the wall behind the television is a surface of its own
    const west = g.wallAt(pt(0.1825, 6.4));
    splitWall(d, west.id, dist(west.a, pt(0.1825, 4.0875)));
    g.paint(pt(0.1825, 6.4), pt(3, 6.4), paint('#b9a58c'));
    g.paint(pt(3.1225, 3), pt(1, 3), paint('#6f8288'));
    a.paint(pt(5.3825, 7), pt(3, 7), paint('#8f9a86'));
    a.paint(pt(6.8575, 2), pt(8, 2), paint('#c9d3d2'));
    a.paint(pt(5.3825, 7), pt(7, 7), paint('#c39a80'));
    a.paint(pt(3.1225, 2), pt(5, 2), paint('#8d9ba0'));
}

// ---- furniture, ground floor ------------------------------------------------------------------------------------------

function living(g: Hand): void {
    const W = 0.365, N = 4.175, S = 8.635;
    g.against('W', W, 6.4, 'media-bench', {w: 2.4, h: 0.38, elevation: 0.2, params: {fronts: 'doors'}});
    g.against('W', W, 6.4, 'tv-wall', {w: 1.45, h: 0.83, elevation: 0.95});
    g.against('W', W, 6.4, 'soundbar', {elevation: 0.62});
    g.put('sofa-3-chaise', 3.55, 6.4, 90, {params: {side: 'left'}, finishes: {fabric: {material: 'fabric', color: '#8d8f8b', params: {weave: 'boucle'}}}});
    g.put('rug', 2.35, 6.4, 90, {w: 3, d: 2.4, finishes: {fabric: {material: 'rug', color: LINEN}}});
    g.put('table-coffee-round', 2, 6.85, 90);
    g.put('armchair-bentwood', 1.15, 5.05, 320);
    for (const x of [1.95, 2.75, 3.55]) g.against('N', N, x, 'bookcase-modular', {params: {doors: x === 2.75 ? 'mixed' : 'none'}});
    g.put('lamp-uplighter', 4.25, 4.75, 0, on);
    g.put('lamp-arc', 4.45, 8.1, 180, off);
    g.against('S', S, 2.6, 'curtain', {w: 3.9});
    g.put('robot-vacuum-dock', 4.75, 4.44, 0);
    g.put('robot-vacuum', 5, 5.35, 30);

    g.put('table-dining', 7.3, 8.5, 0, {w: 2.2, d: 0.95, params: {frame: 'cross'}});
    for (const x of [6.6, 7.3, 8]) {
        g.put('chair-soft', x, 7.88, 0);
        g.put('chair-soft', x, 9.12, 180);
    }
    g.put('lamp-pendant-row', 7.3, 8.5, 0, {w: 1.5, ...on});
    g.put('bowl', 7.3, 8.5, 0, {elevation: 0.75});
}

function kitchen(g: Hand): void {
    const E = 9.635;
    const unit = (y: number, type: string, params: Record<string, string | boolean> = {}): void =>
        void g.against('E', E, y, type, {params: {handle: 'none', ...params}, finishes: {front: FRONT, ...(/tall|wall/.test(type) ? {} : {worktop: OAK})}});
    unit(4.475, 'kitchen-tall', {content: 'fridge'});
    unit(5.075, 'kitchen-tall', {content: 'oven'});
    unit(5.675, 'kitchen-base', {fronts: 'drawers'});
    unit(6.375, 'kitchen-sink', {sink: 'single'});
    unit(7.075, 'dishwasher');
    unit(7.675, 'kitchen-base', {fronts: 'drawers'});
    unit(8.275, 'kitchen-base', {fronts: 'doors'});
    for (const y of [7.375, 7.975]) unit(y, 'kitchen-wall', {door: 'flap'});
    g.against('E', E - 0.1, 7.55, 'coffee-machine', {elevation: 0.91});
    g.against('E', E - 0.1, 8.2, 'toaster', {elevation: 0.91});
    g.against('E', E - 0.1, 5.65, 'kettle', {elevation: 0.91});
    g.put('kitchen-island', 7.4, 5.75, 270, {
        w: 2.1, params: {built: 'hob', seats: true, handle: 'none'},
        finishes: {front: {material: 'lacquer', color: '#56655f', params: {gloss: 'matt'}}, body: {material: 'lacquer', color: '#56655f', params: {gloss: 'matt'}}, worktop: OAK},
    });
    for (const y of [5.15, 5.75, 6.35]) g.put('bar-stool', 6.72, y, 270, {h: 0.95});
    g.put('kitchen-hood-island', 7.5, 5.75, 90, on);
    for (const y of [4.9, 6.375, 7.8]) g.put('lamp-downlight', 8.6, y, 0, on);
}

function hallAndUtility(g: Hand): void {
    // porch and hall
    g.against('W', 5.09, -0.75, 'hall-unit', {w: 1.1});
    g.put('lamp-ceiling', 6.15, -0.7, 0, off);
    g.against('E', 6.9, 2.12, 'shoe-cabinet', {w: 0.75, d: 0.2});
    g.against('N', 0.365, 4.36, 'bench', {w: 1.1, params: {cushion: true}});
    g.against('N', 0.365, 5.1, 'mirror', {w: 0.5});
    g.put('lamp-ring', 5, 1.2, 0, {h: 0.6, elevation: 1.9, ...on});
    g.against('S', 4, 6.78, 'tablet-wall', {w: 0.2, elevation: 1.4});
    g.against('N', 0.365, 6.78, 'light-switch', {params: {kind: 'double'}});
    g.against('S', 4, 5.5, 'thermostat-wall');
    // guest bath
    g.put('shower', 9.185, 1.015, 90, {w: 1.3, d: 0.9, params: {kind: 'niche'}});
    g.against('S', 1.665, 8.15, 'toilet');
    g.against('S', 1.665, 7.5, 'washbasin', {w: 0.45, d: 0.3, params: {shape: 'square'}});
    g.against('S', 1.665, 7.5, 'mirror-round', {w: 0.5, h: 0.5, elevation: 1.3});
    g.put('lamp-ceiling', 7.9, 1, 0, off);
    // utility
    g.against('N', 1.78, 9.3, 'heat-pump-indoor');
    g.against('N', 1.78, 8.6, 'battery');
    g.against('N', 1.78, 7.95, 'laundry-tower');
    g.against('N', 1.78, 7.32, 'utility-sink');
    g.against('S', 4, 9.25, 'laundry-basket');
    g.put('lamp-panel', 8.3, 3, 0, off);
    // garage
    g.against('W', 10, 1.5, 'wallbox');
    g.against('W', 10, 4.2, 'inverter');
    g.against('S', 5.46, 12.4, 'storage-rack', {w: 1});
    g.put('lamp-panel', 11.6, 2.8, 0, off);
    g.put('car', 11.95, 2.85, 180, {w: 1.8, d: 3.9, finishes: {paint: {material: 'lacquer', color: '#6f7c80', params: {gloss: 'high'}}}});
}

function study(g: Hand): void {
    const W = 0.365;
    g.against('W', W, 2.2, 'desk-sit-stand');
    g.against('W', W + 0.12, 2.2, 'monitor', {w: 0.8, elevation: 0.74});
    g.put('laptop', 0.8, 1.6, 285, {elevation: 0.74});
    g.put('lamp-desk', 0.63, 2.8, 270, {elevation: 0.74, ...on});
    g.put('chair-office', 1.55, 2.2, 90);
    g.against('S', 4, 0.8, 'bookcase-modular', {params: {doors: 'low'}});
    g.against('S', 4, 1.6, 'bookcase-modular');
    g.against('S', 4, 2.43, 'filing-cabinet');
    g.against('N', W, 1.11, 'cube-shelf', {w: 1.47, h: 0.42, params: {inserts: 'boxes', where: 'all'}});
    g.put('rug', 1.75, 2.3, 90, {w: 2, d: 1.4});
    g.put('router', 2.3, 3.8, 180, {elevation: 1.2});
    g.put('lamp-pendant', 1.75, 2.2, 0, {h: 0.75, elevation: 1.75, params: {shape: 'drum'}, ...off});
}

// ---- furniture, attic floor -------------------------------------------------------------------------------------------

function upstairs(a: Hand): void {
    const W = 0.365, E = 9.635;
    // bathroom
    a.against('N', 0.365, 1.75, 'bathtub', {params: {mixer: 'end'}});
    a.put('shower', 0.965, 4.65, 180, {w: 1.2, d: 0.9, params: {kind: 'corner', frame: 'slim', tray: 'flush'}});
    a.against('W', W, 3.6, 'toilet');
    a.against('E', 3.065, 2.6, 'vanity', {w: 1.2, finishes: {front: OAK, body: OAK}});
    a.against('E', 3.065, 2.6, 'mirror-cabinet', {w: 1.2, ...on});
    a.against('E', 3.065, 1.45, 'towel-radiator', {h: 1.2});
    a.put('rug-round', 1.8, 2.5, 0, {w: 0.9, d: 0.9});
    a.put('lamp-ceiling', 1.7, 3, 0, on);
    // gallery
    a.against('N', 0.365, 4.7, 'cube-shelf', {w: 1.47, h: 0.42, params: {books: true}});
    a.put('armchair-bentwood', 6.2, 1.75, 60);
    a.put('lamp-floor', 6.35, 0.75, 0, {h: 1.4, ...on});
    a.put('lamp-pendant', 4.3, 3, 0, {h: 1.6, elevation: 1.91, w: 0.5, d: 0.5, params: {shape: 'globe'}, ...on});
    // parents
    a.against('N', 5.215, 1.65, 'wardrobe-modular', {w: 2.5, params: {doors: 'sliding', front: 'panels'}});
    a.put('bed-double', 4.275, 7.3, 90, {params: {head: 'soft'}});
    a.against('E', 5.325, 6.17, 'night-table', {w: 0.4, d: 0.36});
    a.against('E', 5.325, 8.43, 'night-table', {w: 0.4, d: 0.36});
    a.put('lamp-table', 5.1, 6.17, 0, {elevation: 0.5, h: 0.36, ...on});
    a.put('lamp-table', 5.1, 8.43, 0, {elevation: 0.5, h: 0.36, ...off});
    a.against('W', W, 6.6, 'chest-plain', {w: 1.6, h: 0.78});
    a.put('rug', 3.2, 7.3, 90, {w: 2.6, d: 1.8});
    a.put('lamp-pendant', 2.6, 6.8, 0, {h: 0.6, elevation: 1.9, w: 0.55, d: 0.55, params: {shape: 'drum'}, ...off});
    // child 1, the older one
    a.against('N', 5.215, 7.35, 'wardrobe-modular', {w: 1.5, params: {doors: 'hinged'}});
    a.put('bed-low', 8.89, 6.28, 0);
    a.against('S', 9.635, 7.3, 'desk', {w: 1.6, params: {drawers: 'right'}});
    a.put('laptop', 7.2, 9.3, 180, {elevation: 0.75});
    a.put('chair-office', 7.2, 8.75, 0, {params: {arms: false}});
    a.against('W', 5.44, 7.6, 'cube-shelf', {w: 1.47, h: 0.77, params: {inserts: 'mixed', where: 'checker', books: true}});
    a.put('rug-round', 7.3, 7.4, 0, {w: 1.8, d: 1.8});
    a.put('lamp-pendant', 7.3, 7.4, 0, {h: 0.9, elevation: 1.95, params: {shape: 'basket'}, ...on});
    // child 2
    a.put('bed-single', 8.55, 0.86, 90);
    a.against('E', E, 3, 'desk', {w: 1.2, d: 0.6, params: {drawers: 'left'}});
    a.put('chair-shell', 8.65, 3, 270);
    a.against('S', 5.1, 9.2, 'wardrobe-modular', {w: 0.75, params: {doors: 'hinged'}});
    a.against('S', 5.1, 8.42, 'cube-shelf', {w: 0.77, h: 1.47, params: {inserts: 'boxes', where: 'bottom', books: true}});
    a.put('rug-round', 8.0, 2.6, 0, {w: 1.5, d: 1.5, finishes: {fabric: {material: 'carpet', color: '#c98f7d'}}});
    a.put('lamp-pendant', 8.1, 2.9, 0, {h: 0.6, elevation: 1.9, params: {shape: 'cone'}, ...off});
}

/** Plants, pictures, books, and what a smart house has on its walls. */
function details(g: Hand, a: Hand): void {
    const W = 0.365;
    g.put('pot-monstera', 0.74, 8.05, 0, {w: 0.7, d: 0.7, h: 1});
    g.put('pot-ficus', 5.89, 9.3, 0, {w: 0.62, d: 0.62});
    g.put('pot-snake', 0.55, 4.55, 0);
    g.put('vase', 0.58, 7.35, 0, {elevation: 0.58, w: 0.22, d: 0.22, h: 0.45});
    g.put('books', 2, 6.85, 20, {elevation: 0.42, h: 0.08, w: 0.28});
    g.against('N', 4.175, 7.35, 'wall-clock', {elevation: 1.7});
    g.against('E', 3.065, 2.7, 'picture-set', {w: 1.3, h: 0.9, elevation: 1.15});
    g.put('pot-succulent', 1.55, 0.56, 0, {elevation: 0.42});
    g.against('S', 4, 2.43, 'picture', {w: 0.6, h: 0.45, elevation: 1.45, params: {motif: 'shapes'}});
    a.against('E', 5.325, 7.3, 'picture', {w: 0.9, h: 0.6, elevation: 1.25, params: {motif: 'hills'}});
    a.put('pot-monstera', 0.8, 8.15, 0, {w: 0.7, d: 0.7, h: 0.9});
    a.put('pot-succulent', 4.3, 0.56, 0, {elevation: 0.42});
    a.against('E', 9.635, 2.2, 'socket');
    a.against('W', 5.44, 7.6, 'wall-shelf-floating', {elevation: 1.25});
    a.put('books', 5.57, 7.45, 270, {elevation: 1.3, w: 0.45});
    a.put('pot-cactus', 5.57, 7.95, 270, {elevation: 1.3, h: 0.3, w: 0.18, d: 0.14});
    a.put('basket', 9.35, 4.2, 0, {w: 0.4, d: 0.4});
    // smart home
    for (const [x, y] of [[4.4, 1.6], [1.6, 3.4], [3.6, 5]] as const) g.put('smoke-detector', x, y);
    for (const [x, y] of [[3.4, 6.2], [8, 4]] as const) a.put('smoke-detector', x, y);
    g.against('N', 0.365, 3.45, 'motion-sensor');
    g.against('E', 3.065, 1.65, 'thermostat-wall');
    g.against('N', 4.175, 5.25, 'light-switch', {params: {kind: 'dimmer'}});
    g.against('N', 4.175, 5.45, 'thermostat-wall', {elevation: 1.4});
    a.against('N', 5.215, 4.5, 'light-switch');
    a.against('N', 5.215, 4.65, 'thermostat-wall');
    a.against('N', 5.215, 6.55, 'light-switch');
    g.against('W', W, 8.45, 'socket');
    g.against('S', 4, 9.3, 'socket', {elevation: 1.1});
}

// ---- outside ----------------------------------------------------------------------------------------------------------

/** What stands on the ground, which lies 15 cm below the floor. */
function garden(g: Hand): void {
    const ground = g.d.site.groundElevation, seeds = {next: 1};
    const plant = (type: string, x: number, y: number, more: ItemMore = {}): void => {
        const seed: Record<string, number> = itemType(type)?.params?.some(p => p.id === 'seed') ? {seed: seeds.next++} : {};
        g.put(type, x, y, (seeds.next * 67) % 360, {elevation: ground, ...more, params: {...seed, ...more.params}});
    };
    const on = (surface: number) => ({elevation: ground + surface});

    // the plot: 21 × 25 m, the street in the north
    g.zone('lawn', [[-4.5, -6.5], [16.5, -6.5], [16.5, 18.5], [-4.5, 18.5]], {material: 'grass', params: {stripes: true}}, 0, {name: text('Garten', 'Garden')});
    g.zone('meadow', [[-4.5, 15.5], [2, 16.4], [6, 18.5], [-4.5, 18.5]], {material: 'meadow'}, 0);
    const slabs: Finish = {material: 'paving-slabs', color: '#a9a69f', params: {width: 0.8, height: 0.4, bond: 'third'}};
    g.zone('paving', [[10.05, -6.5], [13.25, -6.5], [13.25, 0.5], [10.05, 0.5]], {material: 'paving-concrete', color: '#8f8d88', params: {pattern: 'half'}}, 0.02);
    g.zone('paving', [[5.35, -6.5], [6.95, -6.5], [6.95, -1.5], [5.35, -1.5]], slabs, 0.02);
    g.zone('paving', [[6.95, -3.2], [10.05, -3.2], [10.05, -2], [6.95, -2]], slabs, 0.02);
    g.zone('gravel', [[-0.45, -0.45], [0.2, -0.45], [0.2, 9], [-0.45, 9]], {material: 'gravel'}, 0.01, {border: {width: 0.06, height: 0.02, finish: {material: 'paving-concrete'}}});
    g.zone('deck', [[0, 8.8], [9.6, 8.8], [9.6, 13.4], [0, 13.4]], {material: 'decking', color: '#93877a'}, 0.13, {name: text('Terrasse', 'Terrace')});
    g.zone('paving', [[9.6, 5.5], [11, 5.5], [11, 13.4], [9.6, 13.4]], slabs, 0.02);

    const bed = (points: [number, number][], mix: string, density = 0.6): void =>
        g.zone('flowerbed', points, {material: 'flower-bed', params: {mix, density, bloom: 0.5}}, 0.03, {border: {width: 0.08, height: 0.05, finish: {material: 'paving-concrete'}}});
    bed([[0.4, -1.15], [4.6, -1.15], [4.6, 0.1], [0.4, 0.1]], 'cool');
    bed([[7.7, -1.1], [9.8, -1.1], [9.8, 0.1], [7.7, 0.1]], 'cool');
    bed([[0, 13.6], [6.2, 13.6], [5.2, 14.7], [2.6, 15], [0, 14.5]], 'warm');
    g.zone('water', [[11.2, 14.6], [12.6, 13.9], [14.2, 14.3], [14.7, 15.4], [13.7, 16.5], [12, 16.4], [11.1, 15.7]], {material: 'water', color: '#3f6a62'}, -0.06,
        {border: {width: 0.35, height: 0.03, finish: {material: 'gravel', color: '#96948f', params: {size: 0.06}}}});

    g.barrier('hedge', [[-4.2, -6.2], [-4.2, 18.2], [16.2, 18.2], [16.2, 1]], 1.7);
    const slats = {style: 'slats', finish: {material: 'wood', params: {species: 'larch'}}} as const;
    g.barrier('fence', [[-3.7, -6.4], [5.2, -6.4]], 0.95, slats);
    g.barrier('fence', [[7.1, -6.4], [9.9, -6.4]], 0.95, slats);
    g.barrier('fence', [[13.4, -6.4], [16.2, -6.4], [16.2, 0.6]], 0.95, slats);

    const grown = (kind: 'tree' | 'conifer' | 'shrub', species: string, x: number, y: number, w: number, h: number): void => plant(`garden-${kind}`, x, y, {w, d: w, h, params: {species}});
    // street side
    grown('tree', 'maple-globe', -1.6, -4.2, 2.6, 3.9);
    grown('conifer', 'yew-column', 0.75, -0.6, 0.6, 2.2);
    grown('shrub', 'box', 1.9, -0.55, 0.8, 0.75);
    grown('shrub', 'hydrangea', 3.2, -0.6, 1.1, 1);
    grown('shrub', 'box', 4.25, -0.55, 0.55, 0.5);
    grown('shrub', 'hydrangea-smooth', 8.8, -0.55, 1, 0.9);
    for (const x of [7.4, 8, 8.6, 9.2]) plant('lavender', x, -5.8);
    grown('tree', 'maple-japanese', 15, -3.4, 2.6, 2.5);
    for (const y of [-5.6, -3.7]) for (const x of [5.1, 7.2]) g.put('lamp-bollard', x, y, 0, {elevation: ground, light: {on: true}});
    // garden side
    grown('tree', 'cherry', -1.2, 16, 5, 5.8);
    grown('tree', 'apple', 7.6, 16.2, 3.8, 4);
    grown('tree', 'pear', 14.3, 11.2, 2.8, 4);
    grown('tree', 'birch', -2.5, 0.4, 3.2, 7.5);
    grown('shrub', 'rhododendron', -3, 3, 1.6, 1.4);
    grown('shrub', 'weigela', -3, 5.2, 1.5, 1.7);
    grown('shrub', 'lilac', -3, 11.5, 1.8, 2.4);
    grown('shrub', 'dogwood-red', -3.2, 10, 1.5, 1.6);
    for (const [x, y] of [[0.7, 14.1], [1.9, 14.2], [3.4, 14.2]] as const) plant('grass-ornamental', x, y);
    for (const [x, y] of [[2.7, 13.95], [4.3, 14.05], [5.2, 13.9]] as const) plant('lavender', x, y);
    plant('reed', 11.7, 15.9);
    plant('reed', 12.2, 16, {h: 1.3});
    plant('water-lily', 13.4, 15.2, on(-0.06));
    plant('water-lily', 12.7, 14.8, on(-0.06));
    for (const x of [12.4, 14.4]) g.put('raised-bed', x, 9, 0, {elevation: ground, params: {seed: seeds.next++}});
    plant('pot-olive', 0.55, 12.7, on(0.13));
    plant('pot-box', 4.75, 9.5, on(0.13));
    plant('pot-box', 9.05, 10.5, on(0.13));
    plant('pot-flowers', 4.6, 10.05, on(0.13));

    // living outside: a table under the parasol, a lounge, something for the children
    const deck = on(0.13), cushions = {fabric: {material: 'fabric', color: '#b9b4a6'}};
    g.put('garden-table', 7.2, 11.7, 0, {...deck, w: 2});
    g.put('parasol', 7.2, 11.7, 0, {...deck, params: {shape: 'square'}, finishes: {cloth: {material: 'fabric', color: LINEN}}});
    for (const x of [6.65, 7.75]) {
        g.put('garden-chair', x, 11.0, 0, deck);
        g.put('garden-chair', x, 12.4, 180, deck);
    }
    g.put('garden-lounge', 2.4, 12.75, 180, {...deck, finishes: cushions});
    g.put('garden-lounge', 0.75, 11.3, 270, {...deck, w: 1.4, finishes: cushions});
    g.against('W', 10, 7.6, 'grill-gas', on(0.02));
    g.put('sunlounger', 8.7, 14.9, 200, {elevation: ground});
    g.put('sandbox', 12.9, 11.9, 0, {elevation: ground});
    g.put('swing', -2.4, 8, 90, {elevation: ground, w: 2.4, d: 1.8, h: 2.1});
    // what stands by the drive
    g.put('bin-store', 13.75, -1.05, 90, {elevation: ground});
    g.put('mailbox', 5, -6.15, 180, {elevation: ground});
    g.put('bicycle', 9.75, -2.65, 65, on(0.02));
    g.against('W', 13.3, 5.2, 'rain-barrel', {elevation: ground});

    // technology and light on the walls
    g.against('N', 5.7, 12.4, 'heat-pump', {elevation: ground});
    g.against('S', -1.7, 5.15, 'lamp-outdoor-wall', {light: {on: true}});
    g.against('S', -1.7, 7.02, 'doorbell');
    g.against('S', 0, 4.65, 'camera', {elevation: 2.2});
    g.against('N', 9, 0.45, 'lamp-outdoor-wall', {light: {on: true}});
    g.against('N', 9, 4.7, 'lamp-outdoor-wall', {light: {on: true}});
    g.put('weather-station', -3.4, 13.6, 0, {elevation: ground});
}

// ---- what runs in pipes and cables -------------------------------------------------------------------------------------

/**
 * The electricity arrives in the garage, the water in the utility room, the network in the study, and behind the house the lawn and the bed
 * are watered from the tap. The lines are out of sight until somebody asks for them; the tap is shut, so that opening it is the first thing one does.
 */
function services(g: Hand): void {
    const {d} = g, soil = d.site.groundElevation, the = (type: string): Item => Object.values(d.items).find(i => i.type === type)!;
    const x = (e: End): number => g.place(e).x, y = (e: End): number => g.place(e).y;

    // electricity: everything comes together in the meter cabinet on the garage's garden wall
    const power = {medium: 'power', kind: 'cable'} as const, W = 10.01, S = 5.45;
    const head = g.against('S', 5.46, 10.16, 'service-head', {elevation: 0.15}), cabinet = g.against('S', 5.46, 10.69, 'meter-cabinet');
    const inverter = the('inverter'), battery = the('battery'), wallbox = the('wallbox'), outside = the('heat-pump'), inside = the('heat-pump-indoor'), panels = the('solar-panels');
    const out = (n: number): End => at(cabinet, `out${n}`), bottom = (port: string): Place => [x(at(inverter, port)), y(at(inverter, port)), 1.1];
    /** out of the top of the cabinet, to the wall and up to this height */
    const up = (n: number, z: number): Place[] => [[x(out(n)), y(out(n)), 1.86], [x(out(n)), S, 1.86], [x(out(n)), S, z]];
    g.line({...power, diameter: 0.016}, at(head, 'out'), at(cabinet, 'in'), [[x(at(head, 'out')), S, 0.6], [x(at(cabinet, 'in')), S, 0.6]]);
    const house = at(inverter, 'house');
    g.line({...power, diameter: 0.012}, house, out(12), [bottom('house'), [W, y(house), 1.1], [W, S, 1.1], [W, S, 2], ...up(12, 2).toReversed()]);
    const store = at(inverter, 'battery'), feed = at(battery, 'feed');
    g.line({...power, diameter: 0.012}, feed, store, [[x(feed), 1.79, 1.3], [x(feed), 1.79, 2.2], [9.625, 1.79, 2.2], [9.625, 3.7, 2.2], [W, 3.7, 2.2], [W, 3.8, 2.2], [W, 3.8, 1.05], [W, y(store), 1.05], bottom('battery')]);
    const car = at(wallbox, 'feed');
    g.line({...power, diameter: 0.012}, out(11), car, [...up(11, 2.2), [W, S, 2.2], [W, y(car), 2.2], [W, y(car), 1.54]]);
    const air = at(outside, 'feed');
    g.line(power, out(1), air, [...up(1, 2.25), [x(air), S, 2.25], [x(air), y(air), 2.25]]);
    const controller = g.against('W', 10, 3.72 - 0.16, 'irrigation-controller');
    g.line({...power, diameter: 0.009}, out(10), at(controller, 'in'), [...up(10, 2.3), [W, S, 2.3], [W, y(at(controller, 'in')), 2.3], [W, y(at(controller, 'in')), 1.25], [x(at(controller, 'in')), y(at(controller, 'in')), 1.25]]);
    // from the roof through the wall between the bedrooms and the gallery and in the ceiling to the garage
    const sun = at(panels, 'out'), pv = at(inverter, 'pv');
    const under = d.levels[1]!.elevation - 0.1, wall = 5.1575;
    g.line(power, sun, pv, [[x(sun), wall, r4(g.place(sun).z - 0.6)], [x(sun), wall, under], [9.82, wall, under], [9.82, wall, 2.35], [W, wall, 2.35], [W, 4.55, 2.35], [W, 4.55, 1.1], [W, y(pv), 1.1], bottom('pv')]);

    // heating: the outdoor unit and the tank in the utility room
    const heat = {medium: 'heat', kind: 'pipe', diameter: 0.022} as const;
    for (const [role, port, by] of [['flow', 'flow', 0], ['return', 'return', 0.06]] as const) {
        const a = at(outside, port), b = at(inside, `source-${port}`), h = 2.38 + by;
        const way: Place[] = [[x(a), 5.72, g.place(a).z], [x(a), 5.72, h], [x(a), 5.4 - by, h], [10.06 + by, 5.4 - by, h], [10.06 + by, y(b), h], [x(b), y(b), h]];
        if (role === 'flow') g.line({...heat, role}, a, b, way);
        else g.line({...heat, role}, b, a, way.toReversed());
    }

    // water: in at the garden side of the utility room, and under the floor to the kitchen and the tap outside
    const water = {medium: 'water', kind: 'pipe'} as const, wide = {...water, diameter: 0.022} as const, H = 0.935;
    const entry = g.against('S', 4, 9.45, 'water-entry', {elevation: 0.875}), meter = g.against('S', 4, 9.15, 'water-meter'), filter = g.against('S', 4, 8.8, 'water-filter'), main = g.against('S', 4, 8.45, 'valve');
    g.line(wide, at(entry, 'out'), at(meter, 'in'));
    g.line(wide, at(meter, 'out'), at(filter, 'in'));
    g.line(wide, at(filter, 'out'), at(main, 'in'));
    const tap = g.against('W', 10, 8.6, 'outdoor-tap'), T = 8.2, along = y(at(main, 'out'));
    g.line(wide, at(main, 'out'), at(tap, 'in'), [[T, along, H], [T, along, -0.06], [T, 4.6, -0.06], [9.66, 4.6, -0.06], [9.66, 8.6, -0.06], [9.66, 8.6, g.place(at(tap, 'in')).z]]);
    const cold = at(inside, 'cold');
    g.line(water, [T, along, H], cold, [[T, along, 2.42], [7.7, along, 2.42], [7.7, 1.8, 2.42], [x(cold), 1.8, 2.42], [x(cold), y(cold), 2.42]]);
    g.line(water, [7.7, 1.8, 2.42], at(the('utility-sink')), [[7.32, 1.8, 2.42], [7.32, 1.8, 0.6]]);
    g.line(water, [9.66, 6.375, -0.06], at(the('kitchen-sink')), [[9.66, 6.375, 0.55]]);

    // network: from the street to the router, by cable to the television, through the air to the laptop
    const data = {medium: 'data', kind: 'cable'} as const, router = the('router'), tv = the('tv-wall'), lan = at(tv, 'lan'), wan = at(router, 'wan'), first = at(router, 'lan1');
    const line = g.against('S', 4, 2.95, 'line-entry', {elevation: 0.35});
    g.line(data, at(line, 'out'), wan, [[x(at(line, 'out')), 3.99, 0.3], [2.86, 3.99, 0.3], [2.86, 3.99, 1.22], [x(wan), 3.99, 1.22]]);
    g.line(data, first, lan, [[x(first), 4.09, 1.22], [x(first), 4.09, -0.05], [0.34, 4.09, -0.05], [0.34, y(lan), -0.05], [0.34, y(lan), g.place(lan).z]]);
    g.line({medium: 'data', kind: 'radio'}, at(router), at(the('laptop')));

    // the garden: a hose from the tap to the valve box at the corner of the terrace, from there a valve for each zone
    const lawn = (type: string, px: number, py: number, rotation: number, params: ItemMore['params'] = {}): Item => g.put(type, px, py, rotation, {elevation: r4(soil - sunkBy(itemType(type))), params});
    const box = lawn('valve-box', 10.2, 13.95, 180, {valves: 4, open1: true}), into = at(box, 'in'), onLawn = soil + 0.01, below = g.place(into).z;
    g.line({medium: 'garden', kind: 'hose', name: text('Schlauch zur Ventilbox', 'Hose to the valve box')}, at(tap, 'out'), into,
        [[x(at(tap, 'out')), 8.6, soil + 0.03], [11.2, 8.6, soil + 0.03], [11.2, 13.3, onLawn], [10.7, y(into), onLawn], [10.7, y(into), below]]);
    const buried = {medium: 'garden', kind: 'pipe'} as const, reach = {reach: 4, sector: 180, kind: 'spray'};
    const east = lawn('sprinkler-popup', 10, 17.5, 180, reach), south = lawn('sprinkler-popup', 6.3, 17.5, 180, reach), west = lawn('sprinkler-popup', -0.7, 10.6, 90, {...reach, reach: 3.2});
    const from = (n: number): End => at(box, `out${n}`), deep = r4(below - 0.1);
    /** out of the box and down to the depth of the pipes */
    const leave = (n: number, lane: number): Place[] => [[x(from(n)), lane, below], [x(from(n)), lane, deep]];
    g.line({...buried, name: text('Rasen hinten', 'Back lawn')}, from(1), at(east, 'in'), [...leave(1, 13.7), [10.6, 13.7, deep], [10.6, 17.5, deep], [10, 17.5, deep]]);
    g.line(buried, [10, 17.5, deep], at(south, 'in'), [[6.3, 17.5, deep]]);
    g.line({...buried, name: text('Rasen an der Schaukel', 'Lawn at the swing')}, from(2), at(west, 'in'), [...leave(2, 13.5), [-0.7, 13.5, deep], [-0.7, 10.6, deep]]);
    const inBed = soil + 0.03 + 0.008;
    g.line(buried, from(3), [6, 13.6, inBed], [...leave(3, 13.6), [6, 13.6, deep]]);
    g.line({medium: 'garden', kind: 'drip', name: text('Tropfschlauch im Beet', 'Drip line in the bed')}, [6, 13.6, inBed], [0.25, 14.35, inBed], [[5.9, 13.85, inBed], [0.25, 13.85, inBed]]);
    lawn('soil-sensor', 3.9, 14.45, 0);
}
