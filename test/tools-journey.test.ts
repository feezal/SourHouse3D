import {beforeEach, describe, expect, it} from 'vitest';
import {itemType} from '../src/catalog/index.ts';
import {Editor} from '../src/app/editor.ts';
import {openingDefaults} from '../src/geom/openings.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {boundsOf} from '../src/geom/vec.ts';
import {setLanguage} from '../src/i18n/index.ts';
import {registerModelActions} from '../src/model/actions.ts';
import {addHouseBlock, setOpeningType} from '../src/model/commands/index.ts';
import type {OpeningType} from '../src/model/types.ts';
import {registerTools} from '../src/tools/index.ts';
import {buildScene} from '../src/tools/snap.ts';
import type {PlanPointer} from '../src/tools/types.ts';

let e: Editor;
const at = (x: number, y: number, more: Partial<PlanPointer> = {}): PlanPointer =>
    ({p: {x, y}, hit: null, handle: null, view: '2d', pxPerM: 60, clientX: x * 60, clientY: y * 60, shift: false, alt: false, ctrl: false, button: 0, ...more});
const hud = () => e.tool!.hud!()!;
const field = (id: string) => hud().fields.find(f => f.id === id)?.value;

beforeEach(() => {
    setLanguage('de');
    e = new Editor();
    e.store.addReconciler(reconcileRooms);
    registerTools(e);
    registerModelActions(e);
    e.store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}, {full: 1, knee: null}));
});

describe('the typed gap to the house', () => {
    // from the far side towards the house and the other way round; on either side of it
    it.each([[[-3, 2], [-1.8, 4.5]], [[-1.8, 4.5], [-3, 2]], [[13, 2], [11.8, 4.5]]])('moves a dragged deck and leaves its sizes, %j → %j', (a, b) => {
        for (const gap of [0, 0.5]) {
            e.setTool('zone', {kind: 'deck'});
            const free = {alt: true};
            e.pointer('move', at(a[0]!, a[1]!, free));
            e.pointer('down', at(a[0]!, a[1]!, free));
            e.pointer('move', at(b[0]!, b[1]!, free));
            const w = field('w')!, d = field('d')!;
            expect(w).toBeCloseTo(1.2, 3);
            expect(field('gap')).toBeCloseTo(1.8, 2);
            hud().set('gap', gap);
            expect([field('w'), field('d')]).toEqual([expect.closeTo(w, 6), expect.closeTo(d, 6)]);
            hud().done!();
            const box = boundsOf(Object.values(e.store.doc.zones).at(-1)!.polygon)!;
            expect(box.maxX - box.minX).toBeCloseTo(1.2, 3);
            expect(box.maxY - box.minY).toBeCloseTo(2.5, 3);
            expect(a[0]! < 0 ? -box.maxX : box.minX - 10).toBeCloseTo(gap, 3);
        }
    });
    it('moves a house block too', () => {
        e.setTool('house');
        e.pointer('move', at(12, 2));
        e.pointer('down', at(12, 2));
        e.pointer('move', at(15, 5));
        const w = field('w')!;
        hud().set('gap', 0.5);
        expect(field('w')).toBeCloseTo(w, 6);
        expect(field('gap')).toBeCloseTo(0.5, 6);
        e.cancel();
    });
});

describe('sizes that are missing', () => {
    it.each([['zone', {kind: 'deck'}], ['house', undefined]])('a typed 0 keeps the %s in hand and says what is missing', (id, options) => {
        const before = e.store.doc;
        e.setTool(id as 'zone', options);
        e.pointer('move', at(14, 2));
        e.pointer('down', at(14, 2));
        e.pointer('move', at(17, 5));
        hud().set('d', 0);
        hud().done!();
        expect(hud().note).toContain('Tiefe fehlt');
        e.pointer('up', at(17, 5));
        expect(hud().note).toContain('Tiefe fehlt');
        hud().set('d', 2);
        expect(hud().note).not.toContain('fehlt');
        hud().done!();
        expect(e.store.doc).not.toBe(before);
        expect(e.store.busy).toBe(false);
    });
    it('after a single click nothing is measured yet, but a number can be typed', () => {
        e.setTool('house');
        const p = at(20, 20, {view: '3d'});
        e.pointer('move', p);
        e.pointer('down', p);
        e.pointer('up', p);
        expect(hud().quiet).toBe(true);
        expect(hud().fields.length).toBeGreaterThan(1);
        hud().set('w', 5);
        expect(hud().quiet).toBeUndefined();
    });
});

describe('openings', () => {
    it('between the house and its porch a door is offered, beside the porch a window', () => {
        e.store.update('porch', d => void addHouseBlock(d, {x: 1, y: 7.635, w: 4, h: 3}, {full: 1, knee: null}));
        const south = Object.values(e.store.doc.walls).find(w => Math.abs(w.a.y - w.b.y) < 1e-6 && w.a.y > 7 && w.a.y < 8)!;
        e.store.update('front door', d => void (d.openings['f'] = {...openingDefaults('door-front'), id: 'f', wallId: Object.values(d.walls).find(w => w.levelId === south.levelId && w.a.y < 1 && w.b.y < 1)!.id, pos: 5}));
        e.setTool('opening');
        e.pointer('move', at(3, south.a.y));
        expect(e.tool!.now).toEqual({type: 'door'});
        e.pointer('move', at(8, south.a.y));
        expect(e.tool!.now).toEqual({type: 'window'});
        e.pointer('move', at(3, south.a.y));
        expect(e.tool!.now).toEqual({type: 'door'});
    });
    it('any kind becomes any other: same place, same width, and one can walk through a door', () => {
        const wallId = Object.keys(e.store.doc.walls)[0]!, kinds: OpeningType[] = ['door', 'door-front', 'passage', 'terrace', 'window', 'window-round', 'door-garage'];
        for (const from of kinds) for (const to of kinds) {
            e.store.update('put', d => void (d.openings['o'] = {...openingDefaults(from), id: 'o', wallId, pos: 4, width: 1.26}));
            e.store.update('kind', d => setOpeningType(d, 'o', to));
            const o = e.store.doc.openings['o']!, usual = openingDefaults(to);
            expect(o, `${from} → ${to}`).toMatchObject({type: to, kind: usual.kind, width: 1.26, pos: 4, sill: from === to ? usual.sill : o.sill});
            if (usual.sill === 0) expect(o.sill === 0 && o.height >= 1.8, `${from} → ${to}`).toBe(true);
            else expect(o.sill, `${from} → ${to}`).toBeGreaterThan(0.5);
        }
    });
});

it('what was caught is stored to a tenth of a millimetre, placed and dragged', () => {
    const tidy = (v: number) => v === Math.round(v * 1e4) / 1e4;
    // a projector in front of its screen, and a pointer that was never on a round number
    e.store.update('screen', d => void (d.items['s'] = {id: 's', levelId: e.store.levelId, type: 'projection-screen', x: 5.0123, y: 0.4321, elevation: 1, rotation: 0, ...itemType('projection-screen')!.size}));
    for (const type of ['projector-ceiling', 'wardrobe-modular', 'kitchen-wall', 'lamp-floor', 'chair-wood']) for (const [x, y] of [[2.80263, 0.7], [9.3, 3.33333], [5.123456, 4.98765], [5.03, 2.8026], [5.03, 3.1111]] as const) {
        e.setTool('item', {type});
        for (const free of [false, true]) {
            e.pointer('move', at(x, y, {alt: free}));
            const i = Object.values(e.store.doc.items).at(-1)!;
            expect(tidy(i.x) && tidy(i.y), `${type} ${i.x} ${i.y}`).toBe(true);
        }
        e.pointer('up', at(x, y));
        const i = Object.values(e.store.doc.items).at(-1)!, hit = {kind: 'item' as const, id: i.id};
        e.pointer('down', at(i.x, i.y, {hit}));
        e.pointer('move', at(i.x + 0.777777, i.y + 0.33337, {hit}));
        e.pointer('up', at(i.x + 0.777777, i.y + 0.33337, {hit}));
        const j = e.store.doc.items[i.id]!;
        expect(tidy(j.x) && tidy(j.y), `${type} dragged ${j.x} ${j.y}`).toBe(true);
    }
});

it('a projector on the axis of its screen as well', () => {
    for (let k = 0; k < 12; k++) {
        e.store.update('screen', d => void (d.items = {s: {id: 's', levelId: e.store.levelId, type: 'projection-screen', x: 5 + k * 0.0123, y: 0.4326 + k * 0.0317, elevation: 1, rotation: 0, ...itemType('projection-screen')!.size}}));
        e.setTool('item', {type: 'projector-ceiling'});
        e.pointer('move', at(5.02, 3.1));
        e.pointer('up', at(5.02, 3.1));
        const i = Object.values(e.store.doc.items).at(-1)!;
        expect([i.x, i.y].map(String)).toEqual([i.x, i.y].map(v => String(Math.round(v * 1e4) / 1e4)));
    }
});

it('in the garden only the outside of the house is caught', () => {
    e.store.update('indoors', d => {
        const levelId = e.store.levelId;
        const wall = Object.values(e.store.doc.walls)[0]!;
        d.walls['p'] = {...structuredClone(wall), id: 'p', a: {x: 4, y: 0.18}, b: {x: 4, y: 7.8}, thickness: 0.115} as typeof wall;
        for (const [id, y] of [['in', 4], ['out', 12]] as const) d.items[id] = {id, levelId, type: 'wardrobe-modular', x: 7, y, elevation: 0, rotation: 0, ...itemType('wardrobe-modular')!.size};
        d.openings['w'] = {...openingDefaults('terrace'), id: 'w', wallId: Object.values(d.walls).find(w => w.id !== 'p' && w.a.y > 7 && w.b.y > 7)!.id, pos: 5, width: 2};
    });
    const s = buildScene(e.store.doc, e.store.levelId, {walls: 'faces', boxes: true, outside: true});
    const edge = (p: {x: number; y: number}) => [p.x, p.x - 10].some(v => Math.abs(v) < 1e-6) || [p.y, p.y - 8].some(v => Math.abs(v) < 1e-6);
    expect(s.segments).toHaveLength(4);
    expect(s.points.every(q => edge(q.p))).toBe(true);
    expect(s.points.filter(q => q.word === 'window').map(q => q.p.x).sort()).toEqual([expect.closeTo(3.8175, 4), expect.closeTo(5.8175, 4)]);
    expect(s.boxes.map(b => b.id)).toEqual(['out']);
    expect(buildScene(e.store.doc, e.store.levelId, {walls: 'faces', boxes: true}).segments.length).toBeGreaterThan(8);
});
