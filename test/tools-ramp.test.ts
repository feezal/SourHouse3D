// The ramp's tool: pulled out of a garage door, or drawn like any area.
import {beforeEach, describe, expect, it} from 'vitest';
import {houses} from '../dev/houses.ts';
import {Editor} from '../src/app/editor.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {isSloped, riseOf} from '../src/geom/slope.ts';
import {boundsOf} from '../src/geom/vec.ts';
import {setLanguage} from '../src/i18n/index.ts';
import {registerModelActions} from '../src/model/actions.ts';
import {followSlopes, roofAsRamp} from '../src/model/commands/index.ts';
import type {Zone, ZoneSlope} from '../src/model/types.ts';
import {registerTools} from '../src/tools/index.ts';
import type {PlanPointer} from '../src/tools/types.ts';

let e: Editor;
const at = (x: number, y: number, more: Partial<PlanPointer> = {}): PlanPointer =>
    ({p: {x, y}, hit: null, handle: null, view: '2d', pxPerM: 60, clientX: x * 60, clientY: y * 60, shift: false, alt: false, ctrl: false, button: 0, ...more});
const hud = () => e.tool!.hud!()!;
const field = (id: string) => hud().fields.find(f => f.id === id)?.value;
const ramps = (): (Zone & {slope: ZoneSlope})[] => Object.values(e.store.doc.zones).filter(z => isSloped(z));
const pull = (from: [number, number], to: [number, number]): void => {
    e.pointer('move', at(...from));
    e.pointer('down', at(...from));
    e.pointer('move', at((from[0] + to[0]) / 2, (from[1] + to[1]) / 2));
    e.pointer('move', at(...to));
    e.pointer('up', at(...to));
};

beforeEach(() => {
    setLanguage('de');
    e = new Editor();
    e.store.addReconciler(reconcileRooms);
    e.store.addReconciler(followSlopes);
    registerTools(e);
    registerModelActions(e);
    e.store.load(houses['drives']!());
    e.store.setLevel(e.store.doc.levels[1]!.id);
});

describe('out of a garage door', () => {
    it('as wide as the door, up to the edge of the street, between the two heights', () => {
        e.setTool('ramp');
        e.pointer('move', at(11, 7.8));
        expect(hud().note).toContain('herausziehen');
        pull([11, 7.8], [11.2, 19.9]);
        const [z, ...more] = ramps(), b = boundsOf(z!.polygon)!;
        expect(more).toEqual([]);
        expect([b.minX, b.maxX, b.minY, b.maxY]).toEqual([9.75, 12.25, 7.62, 20]);
        // the street lies 2 cm over the ground, the floor of the garage 90
        expect([z!.height, z!.slope.high, z!.slope.rotation]).toEqual([0.02, 0.9, 0]);
        expect(e.store.selection).toEqual([{kind: 'zone', id: z!.id}]);
        expect(e.tool!.id).toBe('select');
        e.store.undo();
        expect(ramps()).toEqual([]);
    });
    it('from the cellar down through the ground, on the storey of the garden', () => {
        e.store.setLevel(e.store.doc.levels[0]!.id);
        e.setTool('ramp');
        pull([2, 8.3], [2, 19.95]);
        const z = ramps()[0]!;
        expect(z.levelId).toBe(e.store.doc.levels[1]!.id);
        expect(e.store.levelId).toBe(z.levelId);
        expect([z.height, z.slope.high, z.slope.rotation]).toEqual([-1.85, 0.02, 180]);
        expect(riseOf(z).percent).toBeCloseTo((1.87 / 11.8175) * 100, 1);
    });
    it('a click at the door and one at the end; the length and the rise can be typed', () => {
        e.setTool('ramp');
        e.pointer('move', at(11, 7.8));
        e.pointer('down', at(11, 7.8));
        e.pointer('up', at(11, 7.8));
        e.pointer('move', at(11, 12));
        hud().set('length', 10);
        expect(field('length')).toBe(10);
        expect(field('high')).toBeCloseTo(0.9, 4);
        hud().set('rise', 12);
        // the door stays where it is
        expect(field('high')).toBeCloseTo(0.9, 4);
        expect(field('low')).toBeCloseTo(-0.3, 4);
        hud().done!();
        const z = ramps()[0]!, b = boundsOf(z.polygon)!;
        expect(b.maxY - b.minY).toBeCloseTo(10, 3);
        expect(riseOf(z).percent).toBeCloseTo(12, 2);
    });
    it('Escape leaves nothing behind', () => {
        const before = e.store.doc;
        e.setTool('ramp');
        e.pointer('move', at(11, 7.8));
        e.pointer('down', at(11, 7.8));
        e.pointer('move', at(11, 12));
        e.cancel();
        expect(e.store.doc).toBe(before);
    });
});
describe('drawn as a rectangle', () => {
    it('rises along its longer side by a tenth where nothing says how high its ends are', () => {
        e.setTool('ramp');
        pull([-20, 10], [-17, 16]);
        const z = ramps()[0]!;
        expect(z.height).toBe(0);
        expect(riseOf(z).percent).toBeCloseTo(10, 1);
        expect([0, 180]).toContain(z.slope.rotation);
    });
});
it('an end is lifted in 3D and holds at the height beside it', () => {
    e.setTool('ramp');
    pull([11, 7.8], [11.2, 19.9]);
    const id = ramps()[0]!.id, handle = e.tool!.overlay!().find(s => s.type === 'handle' && s.id === 'slope:high') as {p: {x: number; y: number}} | undefined;
    expect(handle).toBeDefined();
    // without a ray a pixel up is a pixel up
    const p = (dy: number): PlanPointer => at(handle!.p.x, handle!.p.y, {view: '3d', handle: 'slope:high', clientX: 500, clientY: 500 - dy * 60});
    e.pointer('down', p(0));
    e.pointer('move', {...p(0.42), alt: true});
    expect(e.store.doc.zones[id]!.slope!.high).toBeCloseTo(1.32, 3);
    e.pointer('move', p(0.05));
    e.pointer('up', p(0.05));
    expect(e.store.doc.zones[id]!.slope!.high).toBeCloseTo(0.9, 4);
});
it('the drive that was drawn as a roof is told from the roofs, with its twelve steps', () => {
    const doc = houses['old-drive']!();
    expect(roofAsRamp(doc, 'drive')!.soil).toHaveLength(12);
    expect(Object.keys(doc.roofs).filter(id => roofAsRamp(doc, id))).toEqual(['drive']);
});
