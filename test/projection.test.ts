import {beforeEach, describe, expect, it} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {itemType, resolveParams} from '../src/catalog/index.ts';
import {beamOf, beamsOn, beside, fitted, whiteOf} from '../src/catalog/projection.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {ceilingAt} from '../src/geom/on-roof.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {addHouseBlock, addWallChain, measuresOf} from '../src/model/commands/index.ts';
import type {HomeDoc, Item} from '../src/model/types.ts';
import {registerTools} from '../src/tools/index.ts';
import type {PlanPointer} from '../src/tools/types.ts';

let e: Editor;
const at = (x: number, y: number, more: Partial<PlanPointer> = {}): PlanPointer =>
    ({p: {x, y}, hit: null, handle: null, view: '2d', pxPerM: 60, clientX: x * 60, clientY: y * 60, shift: false, alt: false, ctrl: false, button: 0, ...more});
const change = (f: (d: HomeDoc) => void) => e.store.update('x', f);
const get = (id: string): Item => e.store.doc.items[id]!;
/** a house of 8 × 7 m, open inside, a screen of 100″ on its north wall */
beforeEach(() => {
    e = new Editor();
    e.store.addReconciler(reconcileRooms);
    registerTools(e);
    change(d => void addHouseBlock(d, {x: 0, y: 0, w: 8, h: 7}, {full: 2, knee: null, thickness: 0.3}));
    e.store.setLevel(e.store.doc.levels.find(l => l.elevation === 0)!.id);
    const type = itemType('projection-screen')!;
    change(d => void (d.items.s = {id: 's', levelId: e.store.levelId, type: type.id, x: 4, y: 0.3 + 0.045, elevation: 0.8, rotation: 0, ...type.size}));
});
function put(type: string, p: PlanPointer): Item {
    e.setTool('item', {type});
    e.pointer('move', p);
    e.pointer('up', p);
    return Object.values(e.store.doc.items).at(-1)!;
}
function drag(id: string, x: number, y: number, more: Partial<PlanPointer> = {}): Item {
    const i = get(id), from = at(i.x, i.y, {hit: {kind: 'item', id}});
    e.setTool('select');
    e.store.select([{kind: 'item', id}]);
    e.pointer('move', from);
    e.pointer('down', from);
    e.pointer('move', at((i.x + x) / 2, (i.y + y) / 2, more));
    e.pointer('move', at(x, y, more));
    e.pointer('up', at(x, y, more));
    return get(id);
}

describe('the picture', () => {
    it('distance = throw ratio × width, from the lens; a 100″ screen is 2,21 × 1,25 m', () => {
        const s = whiteOf(get('s'));
        expect(s.w).toBeCloseTo(100 * 0.0254 * 16 / Math.hypot(16, 9), 2);
        expect(s.w / s.h).toBeCloseTo(16 / 9, 2);
        const p = put('projector-ceiling', at(4, 4)), b = beamOf(e.store.doc, p)!;
        expect(b.screen?.id).toBe('s');
        expect(b.distance / b.width).toBeCloseTo(1.5, 6);
        expect(b.width / b.height).toBeCloseTo(16 / 9, 6);
        expect(Math.hypot(b.right.x - b.left.x, b.right.y - b.left.y)).toBeCloseTo(b.width, 4);
        // the lens itself, not the middle of the box, is on the axis
        expect(b.lens.x).toBeCloseTo(4, 3);
        expect(p.x).not.toBeCloseTo(4, 2);
        expect(b.skew).toBeLessThan(0.01);
        expect(beamsOn(e.store.doc, get('s')).map(x => x.projector.id)).toEqual([p.id]);
    });
    it('without a screen it lands on the wall it faces; outside on nothing; a partition hides the screen', () => {
        change(d => void (d.items.s!.hidden = true));
        const p = put('projector', at(4, 4));
        change(d => void (d.items[p.id]!.rotation = 90));
        let b = beamOf(e.store.doc, get(p.id))!;
        expect(b.screen).toBeNull();
        expect(b.hit.x).toBeCloseTo(0.3, 3);
        change(d => { delete d.items.s!.hidden; d.items[p.id]!.rotation = 180; });
        expect(beamOf(e.store.doc, get(p.id))!.screen?.id).toBe('s');
        change(d => void addWallChain(d, e.store.levelId, [{x: 0.15, y: 2}, {x: 7.85, y: 2}], {thickness: 0.1}));
        b = beamOf(e.store.doc, get(p.id))!;
        expect(b.screen).toBeNull();
        expect(b.hit.y).toBeCloseTo(2.05, 3);
        change(d => Object.assign(d.items[p.id]!, {x: 30, y: 4}));
        expect(beamOf(e.store.doc, get(p.id))).toBeNull();
    });
    it('formats: 21:9 has the same width and less height, and hangs from the same top when chosen', () => {
        const type = itemType('projection-screen')!, from = resolveParams(type), size = type.resized!(type.size, from, {...from, format: '21:9'});
        const a = type.picture!(type.size, from), b = type.picture!(size, {...from, format: '21:9'});
        expect(b.w).toBeCloseTo(a.w, 4);
        expect(b.w / b.h).toBeCloseTo(2.35, 2);
        for (const s of type.sizes!) {
            const p = type.picture!(s.size, resolveParams(type, s.params)), inch = Number(/^\d+/.exec(String(s.label))![0]);
            expect(Math.hypot(p.w, p.h) / 0.0254, String(s.label)).toBeCloseTo(inch, 0);
        }
    });
});

describe('aiming', () => {
    it('near the axis: straight, centred, and at the distance that fills the screen', () => {
        const fills = 1.5 * whiteOf(get('s')).w, p = put('projector-ceiling', at(4.12, 0.345 + fills + 0.1)), b = beamOf(e.store.doc, p)!;
        expect(p.rotation).toBeCloseTo(180, 6);
        expect(b.distance).toBeCloseTo(fills, 3);
        expect(beside(b)).toBeCloseTo(0, 3);
        expect(p.elevation + p.h).toBeCloseTo(2.5, 4);
    });
    it('from the side it looks at the middle, also when it is dragged there; Alt leaves it as it is', () => {
        const p = put('projector-ceiling', at(6.5, 3));
        let b = beamOf(e.store.doc, p)!;
        expect(b.hit.x).toBeCloseTo(4, 1);
        expect(b.skew).toBeGreaterThan(20);
        // the side farther away is the taller one
        expect(b.grow[0] > b.grow[1]).toBe(Math.hypot(b.left.x - b.lens.x, b.left.y - b.lens.y) > Math.hypot(b.right.x - b.lens.x, b.right.y - b.lens.y));
        const q = drag(p.id, 1.5, 4);
        b = beamOf(e.store.doc, q)!;
        expect(b.hit.x).toBeCloseTo(4, 1);
        expect(drag(p.id, 6, 5, {alt: true}).rotation).toBe(q.rotation);
        const f = fitted(e.store.doc, get(p.id))!;
        change(d => Object.assign(d.items[p.id]!, f.p, {rotation: f.rotation}));
        expect(beside(beamOf(e.store.doc, get(p.id))!)).toBeCloseTo(0, 3);
    });
    it('the distance to the screen is typed, and is what was typed', () => {
        const p = put('projector-ceiling', at(4, 4)), m = () => measuresOf(e.store.doc, {kind: 'item', id: p.id}).find(x => x.id === 'dist-screen')!;
        change(d => m().set(d, 2.75));
        expect(m().value).toBeCloseTo(2.75, 3);
        expect(beamOf(e.store.doc, get(p.id))!.width).toBeCloseTo(2.75 / 1.5, 3);
    });
    it('the beam is drawn while it is placed and as long as it or the screen is selected', () => {
        const areas = () => e.tool!.overlay!().filter(s => s.type === 'area').map(s => s.view);
        e.setTool('item', {type: 'projector-ceiling'});
        e.pointer('move', at(4, 4));
        expect(areas()).toEqual(['2d', '3d']);
        e.pointer('up', at(4, 4));
        expect(areas()).toEqual(['2d', '3d']);
        e.store.select([{kind: 'item', id: 's'}]);
        expect(areas()).toEqual(['2d', '3d']);
        e.store.select([]);
        expect(areas()).toEqual([]);
    });
    it('on a sideboard it stays on that and turns to the screen', () => {
        change(d => void (d.items.b = {id: 'b', levelId: e.store.levelId, type: 'lowboard', x: 5.2, y: 4, elevation: 0, rotation: 0, w: 1.6, d: 0.4, h: 0.5}));
        if (itemType('lowboard')?.surface === undefined) change(d => void (d.items.b!.type = 'table-dining'));
        const p = put('projector', at(5.2, 4));
        expect(Math.abs(p.y - 4)).toBeLessThan(0.1);
        expect(p.elevation).toBeCloseTo(0.5, 3);
        expect(beamOf(e.store.doc, p)!.hit.x).toBeCloseTo(4, 1);
    });
});

describe('hanging things need a ceiling', () => {
    it('outside they stand on the ground, and go up again in the house', () => {
        const low = e.store.doc.site.groundElevation, p = put('projector-ceiling', at(12, 3));
        expect(ceilingAt(e.store.doc, p.levelId, p)).toBeNull();
        expect(p.elevation).toBeCloseTo(low, 4);
        expect(drag(p.id, 4, 5).elevation + p.h).toBeCloseTo(2.5, 4);
        expect(drag(p.id, 12, 5).elevation).toBeCloseTo(low, 4);
    });
    it('under a sloped ceiling they hang lower, and before any wall is drawn as in a room', () => {
        const up = e.store.doc.levels.find(l => l.elevation > 0)!;
        expect(ceilingAt(e.store.doc, up.id, {x: 4, y: 3.5})).toBeGreaterThan(1.5);
        const fresh = new Editor();
        expect(ceilingAt(fresh.store.doc, fresh.store.levelId, {x: 0, y: 0})).toBe(2.5);
    });
});

it('the feezal export names the screen, the lens and the picture', async () => {
    const p = put('projector-ceiling', at(4, 4)), {doc} = e.store, b = beamOf(doc, p)!;
    const glb = (await feezalGlb(doc, new HouseBuilder().build(doc))).glb, n = new DataView(glb.buffer).getUint32(12, true);
    const tree = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + n))) as {nodes: {extras?: {pieces?: Record<string, unknown>[]}}[]};
    const piece = (id: string) => tree.nodes.flatMap(x => x.extras?.pieces ?? []).find(x => x['id'] === id)!;
    const from = piece(p.id)['projector'] as {screen: string; throw: number; distance: number; lens: number[]; picture: {position: number[]; size: number[]; angle: number}};
    const white = piece('s')['screen'] as {position: number[]; size: number[]; projectors: string[]};
    expect(from).toMatchObject({screen: 's', throw: 1.5});
    expect(from.distance).toBeCloseTo(b.distance, 3);
    expect(from.lens[2]! - from.picture.position[2]!).toBeCloseTo(b.distance, 2);
    // it looks into the room, as the screen does
    expect(Math.abs(from.picture.angle)).toBeCloseTo(0, 3);
    expect(from.picture.size[0]).toBeCloseTo(b.width, 3);
    expect(white.projectors).toEqual([p.id]);
    for (const k of [0, 1, 2]) expect(white.position[k]).toBeCloseTo(from.picture.position[k]!, 2);
});
