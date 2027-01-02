import {describe, expect, it} from 'vitest';
import {houses} from '../dev/houses.ts';
import {feezalDemoHouse} from '../dev/feezal-demo.ts';
import {installationsHouse} from '../dev/installations-house.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {followRoofs} from '../src/catalog/on-roofs.ts';
import {roofCover} from '../src/geom/roof.ts';
import {comesThrough, coverFaults, fallsApart, floatsOver} from '../src/geom/roof-rest.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {holdKnees, roofToStorey, wallsToTheRoof} from '../src/model/commands/index.ts';
import {demoHome} from '../src/model/demo.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, Id, RoofEdge} from '../src/model/types.ts';

function bench() {
    const store = new Store(emptyHome()), refs = new Refs();
    for (const r of [reconcileRooms, holdKnees, followRoofs]) store.addReconciler(r);
    const b = new Bench(store.doc, store.doc.levels[0]!.id, refs, (d, r) => store.derive(d, r));
    const go = (...ops: Record<string, unknown>[]) => carryOut(b, ops).lines, id = (name: string): Id => refs.find(b.doc, name).id;
    return {b, go, id};
}
const HOUSE = {op: 'house', x: 0, y: 0, width: 10, depth: 8, storeys: 2, roof: 'gable', pitch: 40, ridge: 'horizontal'};
/** a wing on the ground floor beside a house with two storeys: its walls are w9 to w11, its roof is roof2 */
const WING = {op: 'walls', level: 'L1', points: [[10, 2], [14, 2], [14, 6], [10, 6]], thickness: 0.3}, OVER = [[10, 1.85], [14.15, 1.85], [14.15, 6.15], [10, 6.15]];
const faults = (doc: HomeDoc) => coverFaults(doc).filter(f => f.kind !== 'open');

describe('a roof and its walls', () => {
    it('says nothing about houses that are as they should be', () => {
        for (const [name, doc] of Object.entries({demo: demoHome(), feezal: feezalDemoHouse(), installations: installationsHouse(), ...Object.fromEntries(Object.entries(houses).filter(([k]) => k !== 'bay' && k !== 'cheeks').map(([k, f]) => [k, f()]))})) {
            const d = structuredClone(doc) as HomeDoc;
            reconcileRooms(d, d);
            expect(faults(d), name).toEqual([]);
        }
    });
    it('is quiet about roofs that stand free: a carport, a porch before the door, a low wall below either, a canopy high over a wall', () => {
        const {go, b} = bench();
        const r = go({...HOUSE, storeys: 1},
            {op: 'roof', level: 'L1', kind: 'flat', points: [[11, 0], [14, 0], [14, 5], [11, 5]], eave: 2.3}, {op: 'roof', level: 'L1', kind: 'shed', low_side: 'bottom', points: [[3, 8], [6, 8], [6, 10], [3, 10]], eave: 2.2},
            {op: 'walls', points: [[11, 0], [11, 5]], height: 1.2}, {op: 'walls', points: [[3, 9.9], [6, 9.9]], height: 0.9});
        expect(r.join('\n')).not.toMatch(/NOTE|NOT DONE/);
        expect(faults(b.doc)).toEqual([]);
    });
    it('tells how far a roof floats above the walls of the storey below, and takes them up to it', () => {
        const {go, b, id} = bench(), lines = go(HOUSE, WING, {op: 'roof', level: 'L2', kind: 'flat', points: OVER, eave: 0.12});
        expect(lines[2]).toContain('roof2 does not rest on its walls: a gap of 0.12 above w9, w10, w11');
        expect(lines[2]).toContain('set_roof level L1');
        // said once: nothing about it when something else is done
        expect(go({op: 'set_roof', roof: 'roof2', overhang: 0.3})[0]).not.toContain('NOTE');
        const was = roofCover(b.doc, b.doc.levels[1]!.id).at({x: 12, y: 4})!;
        expect(go({op: 'set_roof', roof: 'roof2', level: 'L1'})[0]).not.toContain('NOTE');
        expect(roofCover(b.doc, b.doc.levels[0]!.id).at({x: 12, y: 4})).toBeCloseTo(was, 6);
        expect(floatsOver(b.doc, id('roof2'))).toEqual([]);
    });
    it('finds the open triangle below a gable that nobody raised the wall for', () => {
        const {go, b, id} = bench();
        expect(go(HOUSE, WING, {op: 'roof', level: 'L2', kind: 'gable', ridge: 'horizontal', points: OVER, eave: 0})[2]).toMatch(/a gap of up to 1\.68 above w10, which ends/);
        b.change(d => expect(wallsToTheRoof(d, id('roof2'))).toBe(true));
        expect(faults(b.doc)).toEqual([]);
        expect(b.doc.roofs[id('roof2')]!.levelId).toBe(b.doc.levels[0]!.id);
    });
    it('offers the walls with a height of their own along when the roof over them is raised, however far', () => {
        for (const eave of [2.62, 3.4]) {
            const {go, b, id} = bench(), low = {...WING, height: 2.5}, flat = {op: 'roof', level: 'L1', kind: 'flat', points: OVER, eave: 2.5};
            expect(go(HOUSE, low, flat)[2]).not.toContain('NOTE');
            const said = go({op: 'set_roof', roof: 'roof2', eave})[0]!;
            expect(said).toContain(`a gap of ${Number((eave - 2.5).toFixed(3))} above w9, w10, w11`);
            expect(said).toContain('set_wall usual_height takes them up to it');
            expect(go({op: 'set_wall', wall: ['w9', 'w10', 'w11'], usual_height: true}).join()).not.toContain('NOTE');
            expect(floatsOver(b.doc, id('roof2'))).toEqual([]);
        }
    });
    it('does not mention what the next operation of the same change mends, and names the step that broke it', () => {
        const {go} = bench();
        go(HOUSE, {...WING, height: 2.5}, {op: 'roof', level: 'L1', kind: 'flat', points: OVER, eave: 2.5});
        expect(go({op: 'set_roof', roof: 'roof2', eave: 2.7}, {op: 'set_wall', wall: ['w9', 'w10', 'w11'], height: 2.7}).join()).not.toContain('NOTE');
        const r = go({op: 'set_roof', roof: 'roof2', overhang: 0.4}, {op: 'set_roof', roof: 'roof2', eave: 2.8}, {op: 'facade', finish: {material: 'plaster'}});
        expect(r.map(x => x.includes('NOTE'))).toEqual([false, true, false]);
    });
    it('sees walls of the storey below come through the tiles', () => {
        const {go, b, id} = bench();
        go(HOUSE, WING, {op: 'roof', level: 'L2', kind: 'flat', points: OVER, eave: 0});
        const roof = id('roof2');
        b.change(d => void (d.roofs[roof]!.eave = -0.7));
        expect(comesThrough(b.doc, roof).map(r => Number(r.out.toFixed(2)))).toEqual([0.42, 0.42, 0.42]);
        expect(coverFaults(b.doc).filter(f => f.kind === 'through')).toHaveLength(3);
        b.change(d => void wallsToTheRoof(d, roof));
        expect(faults(b.doc)).toEqual([]);
    });
    it('notices level pieces between slopes, two roofs side by side that differ by a little, and a slab above its walls', () => {
        const {go, b, id} = bench();
        go({...HOUSE, storeys: 1}, {op: 'roof', level: 'L1', kind: 'gable', ridge: 'horizontal', pitch: 40, points: [[10, 0], [14, 0], [14, 8], [10, 8]]});
        expect(faults(b.doc)).toEqual([]);
        expect(go({op: 'set_roof', roof: 'roof2', pitch: 38})[0]).toContain('roof1 has a pitch of 40, roof2 beside it 38');
        expect(go({op: 'set_roof', roof: 'roof2', pitch: 40, eave: 2.56})[0]).toContain('a step of 0.06');
        // that much is meant
        expect(go({op: 'set_roof', roof: 'roof2', pitch: 25, eave: 2.5})[0]).not.toContain('NOTE');
        const roof = b.doc.roofs[id('roof1')]!;
        expect(fallsApart(roof)).toBe(false);
        // slopes on two neighbouring sides of an L, with nothing that could close the rest
        const torn = {...roof, footprint: [{x: 0, y: 0}, {x: 10, y: 0}, {x: 10, y: 8}, {x: 6, y: 8}, {x: 6, y: 5}, {x: 0, y: 5}], edges: [0, 0, 0, 0, 1, 1].map((s): RoofEdge => (s ? {type: 'slope', pitch: 30} : {type: 'gable', pitch: 0}))};
        expect(fallsApart(torn)).toBe(true);
        expect(fallsApart({...torn, flatTop: 1})).toBe(false);
        const shaft = bench();
        shaft.go({op: 'walls', points: [[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]], thickness: 0.2, height: 2.5});
        expect(shaft.go({op: 'item', type: 'block', at: [1, 1], w: 2.3, d: 2.3, h: 0.2, elevation: 2.62, as: 'lid'})[0]).toMatch(/NOTE: i\d+ lies 0\.12 above w\d, which ends at 2\.5/);
        expect(shaft.go({op: 'set_item', item: 'lid', elevation: 2.5})[0]).not.toContain('above w');
    });
    it('says which rooms lost what covered them', () => {
        const {go} = bench();
        go(HOUSE);
        expect(go({op: 'remove', targets: ['roof1']})[0]).toMatch(/neither roof nor storey is over r2 ".+" any more/);
    });
    it('keeps all that is in a roof where it is when another storey carries it', () => {
        const d = structuredClone(houses['attic']!()) as HomeDoc, up = d.levels[1]!, by = up.elevation - d.levels[0]!.elevation, was = structuredClone(d.dormers['d1']!);
        roofToStorey(d, 'roof', up.id);
        expect(d.roofs['roof']).toMatchObject({levelId: up.id, eave: 1.2 - by});
        expect(d.dormers['d1']!.eave).toBeCloseTo(was.eave - by, 4);
    });
});
