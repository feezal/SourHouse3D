import {describe, expect, it} from 'vitest';
import {describe as tell} from '../src/assistant/describe.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {downpipes} from '../src/build/roofs.ts';
import {roofPreset, dormerDefaults, type RoofKind} from '../src/geom/roof.ts';
import {lightShafts} from '../src/geom/shafts.ts';
import {pointInPolygon} from '../src/geom/vec.ts';
import {Refs} from '../src/assistant/refs.ts';
import {readHome} from '../src/io/validate.ts';
import {emptyHome, newLevel} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, Id, Pt, Roof} from '../src/model/types.ts';

const rect = (x: number, y: number, w: number, d: number): Pt[] => [{x, y}, {x: x + w, y}, {x: x + w, y: y + d}, {x, y: y + d}];
let seq = 0;
/** four outer walls of 36 cm, their outside faces on the rectangle; the ids of the walls: top, right, bottom, left */
function body(doc: HomeDoc, levelId: Id, x: number, y: number, w: number, d: number, height?: number): Id[] {
    const c = rect(x + 0.18, y + 0.18, w - 0.36, d - 0.36);
    return c.map((a, i) => {
        const id = `w${seq++}`;
        doc.walls[id] = {id, levelId, a, b: c[(i + 1) % 4]!, thickness: 0.36, ...(height ? {height} : {})};
        return id;
    });
}
function roof(doc: HomeDoc, levelId: Id, footprint: Pt[], kind: RoofKind = 'gable', more: Partial<Roof> = {}): Roof {
    const id = `r${seq++}`;
    return (doc.roofs[id] = {
        id, levelId, footprint, eave: 2.5, thickness: 0.28, overhang: 0.5, overhangGable: 0.3, covering: {material: 'roof-tiles'},
        ...roofPreset(kind, footprint, {ridge: 'x'}), downpipes: true, ...more,
    });
}
/** ground floor and upper storey, the ground 10 cm below the floor */
function home(): HomeDoc {
    const doc = emptyHome('t');
    doc.levels = [{...newLevel('EG', 0), id: 'eg'}, {...newLevel('OG', 2.7), id: 'og'}];
    doc.site.groundElevation = -0.1;
    return doc;
}
/** a copy each time: what is derived is kept per collection, and these tests change them in place */
const fresh = (doc: HomeDoc): HomeDoc => JSON.parse(JSON.stringify(doc)) as HomeDoc;
const pipesOf = (doc: HomeDoc) => downpipes(fresh(doc));
/** where the pipes end, sorted, to 5 cm */
const feet = (doc: HomeDoc): [number, number, number][] => [...pipesOf(doc).values()].flat().map(p => p.at(-1)!)
    .map(f => [f.p.x, f.p.y, f.z].map(v => Math.round(v * 20) / 20 + 0) as [number, number, number]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
const meshes = (doc: HomeDoc) => new HouseBuilder().build(fresh(doc)).parts.filter(p => p.key.endsWith(':r-downpipes'));

/** a two-storey house of 10 × 8 */
function tall(more: Partial<Roof> = {}): {doc: HomeDoc; r: Roof; eg: Id[]; og: Id[]} {
    const doc = home(), eg = body(doc, 'eg', 0, 0, 10, 8), og = body(doc, 'og', 0, 0, 10, 8);
    return {doc, eg, og, r: roof(doc, 'og', rect(0, 0, 10, 8), 'gable', more)};
}

describe('downpipes are there when somebody wants them', () => {
    it('nothing stored: none, and the gutters stay', () => {
        const {doc, r} = tall();
        delete r.downpipes;
        expect(meshes(doc)).toEqual([]);
        expect(new HouseBuilder().build(fresh(doc)).parts.some(p => p.ref.part === 'gutter')).toBe(true);
        r.downpipes = true;
        expect(meshes(doc)).toHaveLength(1);
        r.gutters = false;
        expect(meshes(doc)).toEqual([]);
    });
    it('the switch is kept in a file', () => {
        const {doc, r} = tall(), read = readHome(JSON.parse(JSON.stringify(doc)));
        expect(read.doc.roofs[r.id]!.downpipes).toBe(true);
    });
    it('the assistant switches them, reads them, and hears when there is no place', () => {
        const {doc, r} = tall();
        delete r.downpipes;
        const store = new Store(doc), b = new Bench(store.doc, 'og', new Refs(), (d, x) => store.derive(d, x)), name = b.refs.name('roof', r.id);
        carryOut(b, [{op: 'set_roof', roof: name, downpipes: true}]);
        expect(b.doc.roofs[r.id]!.downpipes).toBe(true);
        expect(tell(b.doc, b.refs, 'og')).toContain('with downpipes');
        const none = carryOut(b, [{op: 'set_roof', roof: name, gutters: false, downpipes: true}]);
        expect(none.lines.join()).toContain('only there with gutters');
        expect(tell(b.doc, b.refs, 'og')).toContain('no gutters');
        carryOut(b, [{op: 'set_roof', roof: name, downpipes: false}]);
        expect('downpipes' in b.doc.roofs[r.id]!).toBe(false);
    });
});

describe('a downpipe stands outside on an outer wall', () => {
    it('near the ends of each eave, in front of the wall, down to the ground', () => {
        expect(feet(tall().doc)).toEqual([[0.3, -0.05, -0.1], [9.7, -0.05, -0.1], [0.3, 8.05, -0.1], [9.7, 8.05, -0.1]]);
    });
    it('keeps clear of the windows of every storey', () => {
        const {doc, eg, og} = tall();
        doc.openings.a = {id: 'a', wallId: eg[0]!, kind: 'window', type: 'window', pos: 0.7, width: 1, height: 1.2, sill: 0.9};
        doc.openings.b = {id: 'b', wallId: og[0]!, kind: 'window', type: 'window', pos: 1.6, width: 1, height: 1.2, sill: 0.9};
        const [first, second] = feet(doc);
        // the lower one reaches to 1.38, the upper one to 2.28
        expect(first![0]).toBeGreaterThan(2.28 + 0.1);
        expect(first![0]).toBeLessThan(2.6);
        expect(second![0]).toBeCloseTo(9.7);
    });
    it('a hip roof has one at each corner, not two', () => {
        const doc = home();
        body(doc, 'eg', 0, 0, 10, 8);
        roof(doc, 'eg', rect(0, 0, 10, 8), 'hip');
        expect(feet(doc)).toHaveLength(4);
    });
    it('hangs in front of the storey that stands furthest out by a little', () => {
        const doc = home();
        body(doc, 'eg', 0, -0.1, 10, 8.1);
        body(doc, 'og', 0, 0, 10, 8);
        roof(doc, 'og', rect(0, 0, 10, 8));
        for (const pipes of pipesOf(doc).values()) for (const p of pipes) if (p[0]!.p.y < 0) expect(p.at(-1)!.p.y).toBeCloseTo(-0.17, 6);
        expect(feet(doc)).toHaveLength(4);
    });
});

describe('where there is no such place there is none', () => {
    it('an upper storey set back: not through the storey below it', () => {
        const doc = home();
        body(doc, 'eg', 0, 0, 10, 8);
        body(doc, 'og', 0, 2, 10, 6);
        roof(doc, 'og', rect(0, 2, 10, 6));
        // only on the side where both stand in one line
        expect(feet(doc).map(f => f[1])).toEqual([8.05, 8.05]);
        // with a roof over the lower part they end on it
        const low = roof(doc, 'eg', rect(0, 0, 10, 2), 'flat', {overhang: 0, overhangGable: 0});
        const on = feet(doc).filter(f => f[1] < 2);
        expect(on.map(f => f[0])).toEqual([0.3, 9.7]);
        for (const f of on) { expect(f[1]).toBeCloseTo(1.95); expect(f[2]).toBeGreaterThan(2.7); expect(f[2]).toBeLessThan(2.85); }
        delete doc.roofs[low.id];
        expect(feet(doc)).toHaveLength(2);
    });
    it('an eave that ends above the inside', () => {
        const doc = home();
        body(doc, 'eg', 0, 0, 10, 8);
        roof(doc, 'eg', rect(0, 3, 10, 5));
        expect(feet(doc).map(f => f[1])).toEqual([8.05, 8.05]);
    });
    it('an upper storey that juts out, and a roof on posts', () => {
        const doc = home();
        body(doc, 'eg', 0, 2, 10, 6);
        body(doc, 'og', 0, 0, 10, 8);
        roof(doc, 'og', rect(0, 0, 10, 8));
        expect(feet(doc).map(f => f[1])).toEqual([8.05, 8.05]);
        const posts = home();
        roof(posts, 'eg', rect(0, 0, 5, 5));
        expect(feet(posts)).toEqual([]);
    });
    it('a balcony, a roof terrace and a pergola are not run through; a terrace at the ground is where it ends', () => {
        const top = {name: 'T', auto: false, floor: {material: 'wood'}, walls: undefined, ceiling: {material: 'paint'}};
        const make = (levelId: Id): HomeDoc => {
            const {doc} = tall();
            doc.rooms.t = {...top, id: 't', levelId, polygon: rect(-1, -3, 12, 3)} as unknown as HomeDoc['rooms'][string];
            return doc;
        };
        expect(feet(make('og')).map(f => f[1])).toEqual([8.05, 8.05]);
        expect(feet(make('eg')).filter(f => f[1] < 0).map(f => f[2])).toEqual([0, 0]);
        const {doc} = tall();
        doc.items.p = {id: 'p', levelId: 'eg', type: 'pergola', x: 5, y: -1.5, elevation: 0, rotation: 0, w: 11, d: 3, h: 2.5};
        expect(feet(doc).map(f => f[1])).toEqual([8.05, 8.05]);
    });
    it('a house on a slope: down to the ground on the valley side, onto the raised ground on the other', () => {
        const doc = home();
        doc.site.groundElevation = 0;
        // the lower storey stands in the slope: it is less deep than the one above it
        body(doc, 'eg', 0, 3, 10, 5);
        body(doc, 'og', 0, 0, 10, 8);
        roof(doc, 'og', rect(0, 0, 10, 8));
        // the slope is not drawn: over the air it would hang free
        expect(feet(doc)).toEqual([[0.3, 8.05, 0], [9.7, 8.05, 0]]);
        doc.zones.z = {id: 'z', levelId: 'eg', kind: 'lawn', polygon: rect(-4, -6, 18, 6.2), finish: {material: 'grass'}, height: 2.5};
        expect(feet(doc)).toEqual([[0.3, -0.05, 2.5], [9.7, -0.05, 2.5], [0.3, 8.05, 0], [9.7, 8.05, 0]]);
    });
    it('a cellar that is half in the ground has no pipe in front of its light shafts', () => {
        const {doc} = tall(), cellar = body(doc, 'ug', 0, 0, 10, 8);
        doc.levels.unshift({...newLevel('UG', -2.7), id: 'ug'});
        doc.openings.c = {id: 'c', wallId: cellar[0]!, kind: 'window', type: 'window', pos: 0.7, width: 1, height: 0.6, sill: 1.6};
        const [first] = feet(doc);
        expect(first![1]).toBeCloseTo(-0.05);
        expect(first![0]).toBeGreaterThan(Math.max(...lightShafts(doc)[0]!.outer.map(q => q.x)));
    });
    it('a dormer: the pipe stands beside it or below the gutter, never in it', () => {
        // the high part's eave is over the low part's roof, which has a dormer just there
        const doc = home();
        body(doc, 'eg', 0, 0, 10, 4);
        body(doc, 'eg', 0, 4, 10, 6);
        body(doc, 'og', 0, 4, 10, 6);
        roof(doc, 'og', rect(0, 4, 10, 6));
        const low = roof(doc, 'eg', rect(0, 0, 10, 4), 'shed', roofPreset('shed', rect(0, 0, 10, 4), {pitch: 15, eaveEdge: 0}));
        const plain = feet(doc).filter(f => f[1] > 3.5 && f[1] < 4);
        expect(plain.map(f => f[0])).toEqual([0.3, 9.7]);
        expect(plain.every(f => f[2] > 3.4)).toBe(true);
        const flat = feet(doc);
        doc.dormers.d = {id: 'd', ...dormerDefaults(low, 0, 1.5, 'flat')!, width: 2.6, setback: 0.5};
        // it reaches the wall at the left end: whichever is on top there is what the pipe ends on
        for (const [x, y, z] of feet(doc)) if (y < 4) expect(z).toBeGreaterThanOrEqual(flat.find(f => f[0] === x)?.[2] ?? 3.8);
        // one in the roof itself, its front flush with the wall: the gutter runs on below it, and so does the pipe
        const {doc: own, r} = tall();
        own.dormers.d = {id: 'd', ...dormerDefaults(r, 0, 1.4)!, setback: 0};
        expect(feet(own)).toEqual(feet(tall().doc));
        for (const pipe of pipesOf(own).get(r.id)!) for (const q of pipe) expect(q.z).toBeLessThan(2.7 + r.eave);
    });
    it('two buildings side by side: not in the gap that is too narrow, not in the neighbour', () => {
        const two = (gap: number): HomeDoc => {
            const {doc} = tall();
            body(doc, 'eg', 0, -5 - gap, 10, 5);
            body(doc, 'og', 0, -5 - gap, 10, 5);
            return doc;
        };
        expect(feet(two(0.08)).map(f => f[1])).toEqual([8.05, 8.05]);
        expect(feet(two(3))).toHaveLength(4);
        // a lower one in front of a part of the wall, with a roof of its own: one pipe on the ground, one on that roof
        const {doc} = tall();
        body(doc, 'eg', 0, -4, 5, 4);
        roof(doc, 'eg', rect(0, -4, 5, 4), 'flat', {overhang: 0, overhangGable: 0});
        const front = feet(doc).filter(f => f[1] > -1 && f[1] < 0);
        expect(front.map(f => f[0])).toEqual([0.3, 9.7]);
        expect(front[0]![2]).toBeGreaterThan(2.7);
        expect(front[1]![2]).toBeCloseTo(-0.1);
    });
    it('no point of the drawn pipes lies in a room', () => {
        const doc = home();
        body(doc, 'eg', 0, 0, 10, 8);
        body(doc, 'og', 1, 2, 8, 5);
        roof(doc, 'og', rect(1, 2, 8, 5), 'hip');
        expect(meshes(doc)).toEqual([]);
        for (const p of meshes(tall().doc)) for (let i = 0; i < p.mesh.positions.length; i += 3) {
            expect(pointInPolygon({x: p.mesh.positions[i]!, y: p.mesh.positions[i + 2]!}, rect(0, 0, 10, 8))).toBe(false);
        }
    });
});
