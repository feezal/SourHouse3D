// Test houses for the development pages and the tests of the shell: plain documents, reconciled like the store does it.
import type {HomeDoc, Opening, OpeningType, Roof, RoofEdge, Wall} from '../src/model/types.ts';
import {emptyHome} from '../src/model/doc.ts';
import {openingDefaults} from '../src/geom/openings.ts';
import {hangOnRoof} from '../src/model/commands/index.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';

export class HouseMaker {
    doc: HomeDoc = emptyHome('Test');
    #n = 0;
    get ground(): string {
        return this.doc.levels[0]!.id;
    }
    level(name: string, height = 2.5): string {
        const below = this.doc.levels[this.doc.levels.length - 1]!;
        const id = `level-${this.doc.levels.length}`;
        this.doc.levels.push({id, name, elevation: below.elevation + below.height + 0.25, height, slab: 0.25});
        return id;
    }
    wall(levelId: string, ax: number, ay: number, bx: number, by: number, thickness = 0.365, more: Partial<Wall> = {}): Wall {
        const w: Wall = {id: `w${++this.#n}`, levelId, a: {x: ax, y: ay}, b: {x: bx, y: by}, thickness, ...more};
        this.doc.walls[w.id] = w;
        return w;
    }
    /** a closed loop, clockwise on the plan when the points are */
    loop(levelId: string, pts: [number, number][], thickness = 0.365): Wall[] {
        return pts.map((p, i) => this.wall(levelId, p[0], p[1], pts[(i + 1) % pts.length]![0], pts[(i + 1) % pts.length]![1], thickness));
    }
    opening(wall: Wall, type: OpeningType, pos: number, more: Partial<Opening> = {}): Opening {
        const o: Opening = {id: `o${++this.#n}`, wallId: wall.id, pos, ...openingDefaults(type), ...more};
        this.doc.openings[o.id] = o;
        return o;
    }
    /** over the outside of a loop of axis points */
    roof(levelId: string, pts: [number, number][], grow: number, eave: number, edges: RoofEdge[], more: Partial<Roof> = {}): Roof {
        const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
        const r: Roof = {
            id: `r${++this.#n}`, levelId, footprint: pts.map(p => ({x: p[0] + Math.sign(p[0] - cx) * grow, y: p[1] + Math.sign(p[1] - cy) * grow})), edges, eave,
            thickness: 0.3, overhang: 0.5, overhangGable: 0.3, covering: {material: 'roof-tiles', color: '#a4503c'}, ...more,
        };
        this.doc.roofs[r.id] = r;
        return r;
    }
    done(): HomeDoc {
        reconcileRooms(this.doc, this.doc);
        return this.doc;
    }
}
const slope = (pitch: number): RoofEdge => ({type: 'slope', pitch});
const gable: RoofEdge = {type: 'gable', pitch: 0};
const RECT: [number, number][] = [[0, 0], [9, 0], [9, 7], [0, 7]];

function bayHouse(): HomeDoc {
    const m = new HouseMaker(), up = m.level('Dachgeschoss'), top = m.level('Spitzboden', 2);
    // clockwise: the bay x 2.4–5.3 and y 1.4–9, beside it the parts under the lean-tos from y 7.1
    const T: [number, number][] = [[2.5825, 1.5825], [5.1175, 1.5825], [5.1175, 7.2825], [7.5175, 7.2825], [7.5175, 8.8175], [0.1825, 8.8175], [0.1825, 7.2825], [2.5825, 7.2825]];
    m.loop(m.ground, T);
    const south = m.loop(up, T)[4]!;
    m.opening(south, 'window', 3.6675, {width: 1.6, sill: 0.9});
    const leanTo = (id: string, x: number): void => {
        m.doc.roofs[id] = {
            id, levelId: up, footprint: [{x, y: 7.1}, {x: x + 2.4, y: 7.1}, {x: x + 2.4, y: 9}, {x, y: 9}], edges: [gable, gable, slope(48), gable], eave: 0.5,
            thickness: 0.28, overhang: 0.4, overhangGable: 0, covering: {material: 'roof-tiles', color: '#a4503c'},
        };
    };
    leanTo('lean-l', 0);
    leanTo('lean-r', 5.3);
    m.doc.roofs['bay'] = {
        id: 'bay', levelId: top, footprint: [{x: 2.4, y: 1.4}, {x: 5.3, y: 1.4}, {x: 5.3, y: 9}, {x: 2.4, y: 9}], edges: [gable, slope(40), gable, slope(40)], eave: 0,
        thickness: 0.28, overhang: 0.3, overhangGable: 0.3, covering: {material: 'roof-tiles', color: '#a4503c'},
    };
    const cheek = (id: string, x: number): void => {
        m.doc.walls[id] = {id, levelId: up, a: {x, y: 8.99}, b: {x, y: 7.1}, thickness: 0.075, height: 2.62, toRoof: false};
        m.opening(m.doc.walls[id]!, 'passage', 0.9, {width: 0.9, height: 1.9});
    };
    cheek('cheek-l', 2.44);
    cheek('cheek-r', 5.26);
    return m.done();
}

function twoStoreys(m: HouseMaker): {up: string; walls: Wall[][]} {
    const up = m.level('Obergeschoss');
    const walls = [m.ground, up].map(lv => {
        const ws = m.loop(lv, RECT);
        m.wall(lv, 4, 0, 4, 7, 0.115);
        m.wall(lv, 4, 3.5, 9, 3.5, 0.115);
        return ws;
    });
    const [g, u] = walls as [Wall[], Wall[]];
    m.opening(g[0]!, 'window', 2);
    m.opening(g[0]!, 'door-front', 6.5);
    m.opening(g[1]!, 'window-round', 3.5);
    m.opening(g[2]!, 'terrace', 4.5);
    m.opening(g[3]!, 'window', 3.5);
    m.opening(u[0]!, 'window', 2);
    m.opening(u[0]!, 'window', 6.5);
    m.opening(u[2]!, 'window', 4.5);
    return {up, walls};
}

/** A house 90 cm over the street, with a garage beside it and another one in its cellar: one drive goes up, one down. `old`: the upper one drawn as a flat roof over steps of soil. */
function driveHouse(old = false): HomeDoc {
    const m = new HouseMaker(), {doc} = m, ground = doc.levels[0]!, cellar = 'level-cellar';
    doc.levels.unshift({id: cellar, name: 'Keller', elevation: -2.75, height: 2.5, slab: 0.25});
    doc.site.groundElevation = -0.9;
    ground.name = 'Erdgeschoss';
    const box: [number, number][] = [[0, 0], [9, 0], [9, 8], [0, 8]];
    // clockwise: the third side is the one to the street, from right to left
    const below = m.loop(cellar, box), house = m.loop(ground.id, box), garage: [number, number][] = [[9, 1.5], [13, 1.5], [13, 7.5], [9, 7.5]];
    m.opening(below[2]!, 'door-garage', 7, {id: 'gate-down', width: 2.5});
    m.opening(house[2]!, 'door-front', 2.5);
    m.opening(house[2]!, 'window', 6.6, {width: 1.8});
    m.wall(ground.id, 9, 1.5, 13, 1.5, 0.24);
    m.wall(ground.id, 13, 1.5, 13, 7.5, 0.24);
    m.opening(m.wall(ground.id, 13, 7.5, 9, 7.5, 0.24), 'door-garage', 2, {id: 'gate-up', width: 2.5});
    m.roof(ground.id, box, 0.1825, 2.5, [slope(38), gable, slope(38), gable]);
    m.roof(ground.id, garage, 0.12, 2.5, [slope(2), gable, gable, gable], {thickness: 0.2, overhang: 0.1, overhangGable: 0.1, covering: {material: 'gravel'}});
    const lay = (id: string, x: number, y: number, w: number, d: number, height: number, kind: 'paving' | 'soil', material: string): void => {
        doc.zones[id] = {id, levelId: ground.id, kind, polygon: [{x, y}, {x: x + w, y}, {x: x + w, y: y + d}, {x, y: y + d}], finish: {material}, height};
    };
    lay('street', -8, 20, 34, 5, 0.02, 'paving', 'asphalt');
    if (old) {
        const top = 7.62, run = 20 - top, steps = 12;
        doc.roofs['drive'] = {
            id: 'drive', levelId: ground.id, footprint: [{x: 9.75, y: top}, {x: 12.25, y: top}, {x: 12.25, y: 20}, {x: 9.75, y: 20}], edges: [gable, gable, slope((Math.atan(0.85 / run) * 180) / Math.PI), gable], eave: -0.9,
            thickness: 0.05, overhang: 0, overhangGable: 0, covering: {material: 'asphalt', color: '#5a5a5b'}, gutters: false,
        };
        for (let i = 0; i < steps; i++) lay(`soil${i}`, 9.75, 20 - ((i + 1) * run) / steps, 2.5, run / steps, ((i + 0.5) / steps) * 0.85, 'soil', 'soil');
    }
    return m.done();
}

/**
 * A storey with a knee wall of 1.2 m and an attic above it, both under one roof: outer walls of `outer`, partitions at x = 5 and y = 4.5, two dormers whose
 * fronts stand `setback` behind the facade (the one at x = 2.5 a gable with its window, the one at x = 7.5 a lean-to with two).
 */
export function atticHouse(setback = 0.2, outer = 0.3, pitch = 45): HomeDoc {
    const m = new HouseMaker(), g = m.ground, up = m.level('Spitzboden', 1.8), W = 10, D = 9, h = outer / 2;
    m.doc.levels[0]!.name = 'Obergeschoss';
    const ring = (y0: number, y1: number): [number, number][] => [[h, y0], [W - h, y0], [W - h, y1], [h, y1]];
    m.loop(g, ring(h, D - h), outer);
    m.wall(g, 5, h, 5, D - h, 0.115, {id: 'middle'});
    m.wall(g, h, 4.5, 5, 4.5, 0.115, {id: 'across'});
    // the attic is narrower: it ends where one cannot sit any more
    m.loop(up, ring(2.2, D - 2.2), 0.115);
    m.doc.roofs['roof'] = {
        id: 'roof', levelId: g, footprint: [{x: 0, y: 0}, {x: W, y: 0}, {x: W, y: D}, {x: 0, y: D}], edges: [slope(pitch), gable, slope(pitch), gable], eave: 1.2,
        thickness: 0.28, overhang: 0.5, overhangGable: 0.3, covering: {material: 'roof-tiles', color: '#a4503c'},
    };
    // high enough for a window of 0.7 m over the tiles before it, whatever the pitch
    const window = {width: 1, height: 1, sashes: 1}, t = (pitch * Math.PI) / 180, eave = 1.2 + Math.tan(t) * setback + 0.28 / Math.cos(t) + 0.85;
    m.doc.dormers['d1'] = {id: 'd1', roofId: 'roof', edge: 2, along: 7.5, setback, width: 1.8, eave, kind: 'gable', pitch: 40, window};
    m.doc.dormers['d2'] = {id: 'd2', roofId: 'roof', edge: 2, along: 2.5, setback, width: 3, eave: eave + 0.1, kind: 'shed', pitch: 12, window, moreWindows: [{id: 'w2', ...window}]};
    return m.done();
}

export const houses: Record<string, () => HomeDoc> = {
    drives: () => driveHouse(),
    'old-drive': () => driveHouse(true),
    /** two storeys, a hip roof on top of the upper one */
    hip() {
        const m = new HouseMaker(), {up} = twoStoreys(m);
        m.roof(up, RECT, 0.1825, 2.5, [slope(35), slope(35), slope(35), slope(35)]);
        return m.done();
    },
    /** ground floor and an attic with a knee wall under a gable roof */
    gable() {
        const m = new HouseMaker(), {up, walls} = twoStoreys(m);
        for (const o of Object.values(m.doc.openings)) if (walls[1]!.some(w => w.id === o.wallId)) delete m.doc.openings[o.id];
        m.opening(walls[1]![1]!, 'window', 3.5, {sill: 0.9});
        m.opening(walls[1]![3]!, 'window-round', 3.5, {sill: 2.3});
        m.roof(up, RECT, 0.1825, 1, [slope(40), gable, slope(40), gable]);
        return m.done();
    },
    flat() {
        const m = new HouseMaker();
        twoStoreys(m);
        return m.done();
    },
    /** two storeys with a straight stair along the partition */
    stair() {
        const m = new HouseMaker();
        twoStoreys(m);
        m.doc.stairs['s1'] = {
            id: 's1', levelId: m.ground, x: 3.4, y: 6.2, rotation: 0, preset: 'straight', segments: [{type: 'flight', length: 4}], width: 1,
            style: 'closed', railing: 'left', treads: {material: 'parquet'},
        };
        for (const r of Object.values(m.done().rooms)) if (r.levelId === m.ground) r.ceiling = {material: 'paint', color: '#c9d8e6'};
        return m.doc;
    },
    /** a storey with a knee wall and dormers, an attic above it */
    attic: () => atticHouse(),
    /** a bay of full height between two lean-tos, its cheeks full walls with a passage */
    bay() {
        return bayHouse();
    },
    /** the same, the cheeks hanging down to the lean-to roofs only */
    cheeks() {
        const full = bayHouse(), doc = structuredClone(full);
        for (const id of ['cheek-l', 'cheek-r']) hangOnRoof(doc, id);
        reconcileRooms(doc, full);
        return doc;
    },
    /** what goes wrong first: sharp corners, a curve, a step in thickness, crossing walls, an L with a cross gable */
    nasty() {
        const m = new HouseMaker(), g = m.ground;
        const L: [number, number][] = [[0, 0], [10, 0], [10, 4], [6, 4], [6, 9], [0, 9]];
        m.loop(g, L);
        const p = m.wall(g, 3, 0, 3, 9, 0.115);
        m.wall(g, 0, 5, 6, 5, 0.175);
        m.wall(g, 6, 2, 10, 2, 0.115, {height: 1.2});
        m.opening(p, 'door', 2);
        m.opening(p, 'passage', 7, {width: 1.6});
        m.roof(g, [[0, 0], [10, 0], [10, 4], [0, 4]], 0.1825, 2.5, [slope(38), gable, slope(38), gable]);
        m.roof(g, [[0, 0], [6, 0], [6, 9], [0, 9]], 0.1825, 2.5, [gable, slope(38), gable, slope(38)]);
        const c = m.wall(g, 12, 0, 16, 0, 0.3, {sagitta: 1.5});
        m.wall(g, 16, 0, 12, 0, 0.3);
        m.opening(c, 'window', 2.6);
        m.wall(g, 12, 3, 14, 3, 0.4);
        m.wall(g, 14, 3, 16, 3, 0.15);
        m.wall(g, 12, 5, 16, 5, 0.2);
        m.wall(g, 12, 5, 16, 5.6, 0.2);
        m.wall(g, 12, 7, 16, 9, 0.24, {height: 1, heightB: 2.4});
        return m.done();
    },
    /** walls through walls: a cross of equal ones, a thick one, a low one, two on the same line, one twice */
    cross() {
        const m = new HouseMaker(), g = m.ground;
        m.loop(g, [[0, 0], [8, 0], [8, 6], [0, 6]]);
        const p = m.wall(g, 3, 0, 3, 6, 0.115);
        m.wall(g, 0, 2.5, 8, 2.5, 0.115);
        m.wall(g, 5.5, -1.5, 5.5, 7.5, 0.24);
        m.wall(g, 0, 4.5, 8, 4.8, 0.175, {height: 1.2});
        m.opening(p, 'door', 1.2, {open: 0.4});
        m.wall(g, 10, 0, 14, 0, 0.3, {finishLeft: {material: 'paint', color: '#c65b4a'}});
        m.wall(g, 12, 0, 16, 0, 0.3, {finishLeft: {material: 'paint', color: '#4a7fc6'}});
        m.wall(g, 10, 2, 14, 2, 0.2);
        m.wall(g, 10, 2, 14, 2, 0.2);
        m.wall(g, 10, 4, 14, 4, 0.2, {sagitta: 0.6});
        m.wall(g, 11.2, 2.8, 12.6, 5, 0.2);
        return m.done();
    },
    /** doors between floors of different kinds, straight, curved, sliding, open passage, outside */
    thresholds() {
        const m = new HouseMaker(), g = m.ground, ws = m.loop(g, RECT);
        const p = m.wall(g, 4, 0, 4, 7, 0.24), q = m.wall(g, 4, 3.5, 9, 3.5, 0.24, {sagitta: 0.5});
        m.opening(p, 'door', 1.5, {open: 0.6});
        m.opening(p, 'passage', 5.2, {width: 1.4});
        m.opening(q, 'door', 1.6, {open: 0.6, flipSide: true});
        m.opening(q, 'door-sliding', 3.4, {open: 1});
        m.opening(ws[2]!, 'terrace', 2.5, {flipSide: true, open: 0.7});
        m.opening(ws[0]!, 'door-front', 7, {flipSide: true, open: 0.7});
        const looks = [{material: 'parquet'}, {material: 'tiles', color: '#7d8a92'}, {material: 'tiles', color: '#b0603f'}];
        Object.values(m.done().rooms).forEach((r, i) => void (r.floor = looks[i % 3]!));
        return m.doc;
    },
};
