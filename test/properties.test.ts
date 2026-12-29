import {beforeEach, describe, expect, it} from 'vitest';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {stairStrip} from '../src/geom/stairs.ts';
import {addHouseBlock, paintAll, plainWalls} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {EntityRef, Finish, Item} from '../src/model/types.ts';
import '../src/ui/strings.ts';
import {propertiesOf, setShared, sharedProperties, shortOf, type Shared} from '../src/ui/properties.ts';

let store: Store, L: string, walls: string[];
beforeEach(() => {
    store = new Store(emptyHome());
    store.addReconciler(reconcileRooms);
    store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}));
    L = store.levelId;
    walls = plainWalls(store.doc, L).map(w => w.id);
    const item = (id: string, type: string, more: Partial<Item> = {}): Item => ({id, levelId: L, type, x: 3, y: 3, elevation: 0, rotation: 0, w: 0.8, d: 0.4, h: 2, ...more});
    store.update('things', d => {
        d.items.shelf = item('shelf', 'bookcase-modular');
        d.items.shelf2 = item('shelf2', 'bookcase-modular', {h: 1.2, x: 5});
        d.items.tree = item('tree', 'tree-birch', {x: 7});
        d.openings.w1 = {id: 'w1', wallId: walls[0]!, kind: 'window', type: 'window', pos: 2, width: 1, height: 1.2, sill: 0.9, sashes: 1};
        d.openings.w2 = {id: 'w2', wallId: walls[0]!, kind: 'window', type: 'window', pos: 4, width: 1, height: 1.2, sill: 0.9, sashes: 2, frameColor: '#111111'};
        d.openings.w3 = {id: 'w3', wallId: walls[0]!, kind: 'window', type: 'window-round', pos: 6, width: 0.8, height: 0.8, sill: 1.3};
        d.openings.d1 = {id: 'd1', wallId: walls[1]!, kind: 'door', type: 'door', pos: 2, width: 0.9, height: 2, sill: 0};
    });
});
const wall = (i: number): EntityRef => ({kind: 'wall', id: walls[i]!}), item = (id: string): EntityRef => ({kind: 'item', id}), opening = (id: string): EntityRef => ({kind: 'opening', id});
const groups = (...sel: EntityRef[]) => sharedProperties(store.doc, sel);
const row = (id: string, ...sel: EntityRef[]): Shared => {
    const found = groups(...sel).flatMap(g => g.rows).filter(r => r.like.id === id);
    expect(found, id).toHaveLength(1);
    return found[0]!;
};
const set = (r: Shared, v: number | string | boolean) => store.update('set', d => setShared(d, r, v));

describe('what several things share', () => {
    it('a value they agree on is shown, one they differ in is not, and it is set for all', () => {
        const same = row('width', item('shelf'), item('shelf2')), height = row('height', item('shelf'), item('shelf2'));
        expect([same.same, height.same]).toEqual([true, false]);
        set(height, 1.8);
        expect([store.doc.items.shelf!.h, store.doc.items.shelf2!.h, store.doc.items.tree!.h]).toEqual([1.8, 1.8, 2]);
        store.undo();
        expect([store.doc.items.shelf!.h, store.doc.items.shelf2!.h]).toEqual([2, 1.2]);
    });
    it('things that lack a property are counted and left alone', () => {
        const sel = [opening('w1'), opening('w2'), opening('w3')], before = store.doc.openings.w3, shutter = row('shutter-kind', ...sel);
        expect([shutter.of.length, shutter.total]).toEqual([2, 3]);
        set(shutter, 'roller');
        expect(['w1', 'w2'].map(id => store.doc.openings[id]!.shutter?.kind)).toEqual(['roller', 'roller']);
        expect(store.doc.openings.w3).toBe(before);
    });
    it('what only one of them has is not offered', () => {
        const ids = groups(item('shelf'), item('tree')).flatMap(g => g.rows).map(r => r.like.id);
        const own = propertiesOf(store.doc, item('tree')).map(p => p.id).filter(id => !propertiesOf(store.doc, item('shelf')).some(p => p.id === id));
        expect(own.length).toBeGreaterThan(0);
        expect(ids).toContain('height');
        expect(ids.filter(id => own.includes(id))).toEqual([]);
    });
    it('sizes are asked for kind by kind; what is there once shares with the others that are there once', () => {
        const mixed = groups(wall(0), wall(1), item('shelf'), item('shelf2'), opening('d1'));
        expect(mixed.map(g => [g.kind, g.total])).toEqual([['wall', 2], ['item', 2]]);
        const height = mixed[0]!.rows.find(r => r.like.id === 'height')!;
        set(height, 2.2);
        expect([store.doc.walls[walls[0]!]!.height, store.doc.walls[walls[1]!]!.height, store.doc.items.shelf!.h, store.doc.openings.d1!.height]).toEqual([2.2, 2.2, 2, 2]);
        const single = groups(wall(0), item('shelf'));
        expect(single.map(g => g.kind)).toEqual([null]);
        expect(single[0]!.rows.map(r => r.like.id)).toEqual(['height']);
    });
    it('the colour of frames is one question for windows and doors', () => {
        const r = row('frame', opening('w1'), opening('w2'), opening('d1'), item('shelf'));
        expect([r.of.length, r.total, r.same]).toEqual([3, 4, false]);
        const paint = (f: Finish) => store.update('paint', d => paintAll(d, store.doc, r.of.flatMap(p => (p.type === 'finish' ? [p.surface] : [])), f)), frames = () => ['w1', 'w2', 'd1'].map(id => store.doc.openings[id]!.frameColor);
        paint({material: 'lacquer', color: '#333333'});
        expect(frames()).toEqual(['#333333', '#333333', '#333333']);
        paint({material: 'wood', params: {species: 'oak-white'}});
        expect(frames()).toEqual(Array(3).fill({material: 'wood', params: {species: 'oak-white'}}));
        expect(row('frame', opening('w1'), opening('d1')).finish).toEqual({finish: {material: 'wood', params: {species: 'oak-white'}}, differs: new Set()});
    });
    it('the gap between bars is one row for several railings, and pickets are another question', () => {
        const points = [{x: 0, y: 0}, {x: 3, y: 0}], bar = (id: string, kind: 'railing' | 'fence', style: string) => ({id, levelId: L, kind, style, points, height: 1, elevation: 0});
        store.update('rails', d => void Object.assign(d.barriers, {r1: {...bar('r1', 'railing', 'bars'), barGap: 0.08}, r2: bar('r2', 'railing', 'rails'), f: bar('f', 'fence', 'pickets'), g: bar('g', 'railing', 'none')}));
        const all = ['r1', 'r2', 'f', 'g'].map((id): EntityRef => ({kind: 'barrier', id})), r = row('bar-gap', ...all);
        expect([r.of.length, r.total, r.same]).toEqual([2, 4, false]);
        set(r, 0.05);
        expect(['r1', 'r2', 'f', 'g'].map(id => store.doc.barriers[id]!.barGap)).toEqual([0.05, 0.05, undefined, undefined]);
    });
    it('how one gets on and off several stairs in a rectangle is set at once, each in its own rectangle', () => {
        const stair = (id: string, x: number, form: 'straight' | 'half-winder') => ({id, levelId: L, x, y: 2, rotation: 0, width: 1, style: 'closed' as const, railing: 'left' as const, treads: {material: 'wood-oak'}, preset: form,
            segments: form === 'straight' ? [{type: 'flight' as const, length: 3.6}] : [{type: 'flight' as const, length: 1.5}, {type: 'turn' as const, angle: 180, radius: 0.1, steps: 'winder' as const}, {type: 'flight' as const, length: 1.5}]});
        store.update('stairs', d => { d.stairs.a = stair('a', 2, 'straight'); d.stairs.b = stair('b', 4, 'straight'); d.stairs.c = stair('c', 7, 'half-winder'); });
        const all = ['a', 'b', 'c'].map((id): EntityRef => ({kind: 'stair', id})), before = store.doc.stairs.c, end = row('stair-top', ...all);
        expect([end.of.length, end.total, end.same]).toEqual([2, 3, true]);
        set(end, 'left');
        expect(['a', 'b'].map(id => stairStrip(store.doc.stairs[id]!)?.top)).toEqual(['left', 'left']);
        expect(['a', 'b'].map(id => stairStrip(store.doc.stairs[id]!)?.bottom)).toEqual(['straight', 'straight']);
        expect(store.doc.stairs.c).toEqual(before);
        expect(row('bar-gap', ...all).total).toBe(3);
    });
    it('switches that differ, and choices', () => {
        store.update('one', d => void (d.items.shelf!.mirrored = true));
        const mirrored = row('mirrored', item('shelf'), item('shelf2'));
        expect(mirrored.same).toBe(false);
        set(mirrored, true);
        expect([store.doc.items.shelf!.mirrored, store.doc.items.shelf2!.mirrored]).toEqual([true, true]);
    });
    it('a finish says what they agree on', () => {
        store.update('one', d => void (d.items.shelf!.finishes = {body: {material: 'paint', color: '#aa2222'}}));
        const body = groups(item('shelf'), item('shelf2')).flatMap(g => g.rows).filter(r => r.like.type === 'finish');
        expect(body.length).toBeGreaterThan(0);
        const it = body.find(r => r.like.id === 'body')!;
        expect(it.same).toBe(false);
        expect(it.finish!.differs.size).toBeGreaterThan(0);
        expect(body.filter(r => r.like.id !== 'body').every(r => r.same)).toBe(true);
    });
});

describe('limits', () => {
    it('each keeps to its own, and it is known for how many', () => {
        // the gap to the next window is smaller on both sides of w2 than of w1
        const sel = [opening('w1'), opening('w2')], width = row('width', ...sel);
        set(width, 4);
        const now = ['w1', 'w2'].map(id => store.doc.openings[id]!.width);
        expect(now.some(w => w < 4)).toBe(true);
        expect(shortOf(store.doc, sel, width, 4)).toBe(now.filter(w => w < 4 - 5e-4).length);
        store.undo();
        set(width, 1.2);
        expect(shortOf(store.doc, sel, width, 1.2)).toBe(0);
    });
    it('the field takes what any of them can take, a panel no more than it can', () => {
        store.update('sashes', d => void (d.openings.w3 = {...d.openings.w3!, type: 'terrace-sliding', sashes: 2}));
        const sel = [opening('w1'), opening('w3')], sashes = row('sashes', ...sel);
        expect(sashes.like).toMatchObject({min: 1, max: 6});
        set(sashes, 6);
        expect([store.doc.openings.w1!.sashes, store.doc.openings.w3!.sashes]).toEqual([6, 4]);
        expect(shortOf(store.doc, sel, sashes, 6)).toBe(1);
    });
});

describe('one description for one thing and for several', () => {
    it('ids are unique for a thing, and setting a value to itself changes nothing one can see', () => {
        const refs: EntityRef[] = [...walls.map((_, i) => wall(i)), item('shelf'), item('tree'), ...['w1', 'w2', 'w3', 'd1'].map(opening),
            ...Object.keys(store.doc.rooms).map((id): EntityRef => ({kind: 'room', id})), ...Object.keys(store.doc.roofs).map((id): EntityRef => ({kind: 'roof', id}))];
        for (const ref of refs) {
            const all = propertiesOf(store.doc, ref), ids = all.map(p => `${p.type === 'finish'} ${p.id}`);
            expect(new Set(ids).size, `${ref.kind}: ${ids.join()}`).toBe(ids.length);
            expect(all.every(p => p.label && !p.label.startsWith('ui.')), ref.kind).toBe(true);
            for (const p of all) {
                if (p.type === 'finish') continue;
                const next = store.derive(store.doc, d => (p.set as (d: unknown, v: unknown) => void)(d, p.value));
                const again = propertiesOf(next, ref).find(x => x.id === p.id && x.type === p.type)!;
                expect(again.value, `${ref.kind} ${p.id}`).toEqual(p.value);
            }
        }
    });
});
