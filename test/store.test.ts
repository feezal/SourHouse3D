import {expect, test, vi} from 'vitest';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc} from '../src/model/types.ts';
import {Editor} from '../src/app/editor.ts';
import {signedArea, leftOf} from '../src/geom/vec.ts';
import {MeshBuilder} from '../src/geom/mesh.ts';

test('update, undo, redo', () => {
    const s = new Store(emptyHome('a'));
    s.update('rename', d => void (d.name = 'b'));
    expect(s.doc.name).toBe('b');
    s.undo();
    expect(s.doc.name).toBe('a');
    s.redo();
    expect(s.doc.name).toBe('b');
});

test('a drag is one step and starts over from its beginning on every preview', () => {
    const s = new Store(emptyHome('a'));
    s.begin('drag');
    s.preview(d => void (d.name += '1'));
    s.preview(d => void (d.name += '2'));
    s.commit();
    expect(s.doc.name).toBe('a2');
    s.undo();
    expect(s.doc.name).toBe('a');
    expect(s.canUndo).toBe(false);
});

test('conventions: left of east is up the plan; clockwise on the plan is positive', () => {
    const l = leftOf({x: 1, y: 0});
    expect([l.x + 0, l.y]).toEqual([0, -1]);
    expect(signedArea([{x: 0, y: 0}, {x: 1, y: 0}, {x: 1, y: 1}, {x: 0, y: 1}])).toBe(1);
});

test('a box looks outwards', () => {
    const b = new MeshBuilder();
    b.box([0, 0, 0], [1, 2, 3]);
    const m = b.build();
    let volume = 0;
    for (let i = 0; i < m.indices.length; i += 3) {
        const [p, q, r] = [0, 1, 2].map(k => Array.from(m.positions.subarray(m.indices[i + k]! * 3, m.indices[i + k]! * 3 + 3))) as [number[], number[], number[]];
        volume += (p[0]! * (q[1]! * r[2]! - q[2]! * r[1]!) - p[1]! * (q[0]! * r[2]! - q[2]! * r[0]!) + p[2]! * (q[0]! * r[1]! - q[1]! * r[0]!)) / 6;
    }
    expect(volume).toBeCloseTo(6);
});

test('the model is built once per document', () => {
    const e = new Editor();
    expect(e.model).toBe(e.model);
});

test('a number that is none never gets into the document, and is said aloud', () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const s = new Store(emptyHome('a')), id = s.levelId, height = (v: number) => (d: HomeDoc) => void (d.levels[0]!.height = v);
    const was = s.doc;
    s.update('height', height(NaN));
    expect(s.doc).toBe(was);
    expect(s.canUndo).toBe(false);
    expect(said.mock.lastCall?.join(' ')).toContain('levels.0.height');
    // a drag stays at its last good place, and goes on from there
    s.begin('drag');
    s.preview(height(2.6));
    s.preview(height(Infinity));
    expect(s.doc.levels[0]!.height).toBe(2.6);
    s.preview(height(2.7));
    s.preview(height(NaN));
    s.commit();
    expect(s.doc.levels[0]!.height).toBe(2.7);
    s.undo();
    expect(s.doc).toBe(was);
    expect(s.levelId).toBe(id);
    // whoever tries things out is told: the assistant takes back that one operation
    expect(() => s.derive(s.doc, height(NaN))).toThrow('levels.0.height');
    expect(said).toHaveBeenCalledTimes(3);
    said.mockRestore();
});

test('the same house as another device has changed it: one goes on looking at it as before', () => {
    const doc = structuredClone(emptyHome('a')) as HomeDoc, up = {...doc.levels[0]!, id: 'up', elevation: 2.8};
    doc.levels.push(up);
    for (const id of ['w1', 'w2']) doc.walls[id] = {id, levelId: 'up', a: {x: 0, y: 0}, b: {x: 4, y: 0}, thickness: 0.2, height: null, left: {material: 'paint'}, right: {material: 'paint'}} as never;
    const editor = new Editor(new Store(doc)), {store} = editor;
    store.setLevel('up');
    store.update('x', d => void (d.name = 'b'));
    store.select([{kind: 'wall', id: 'w1'}, {kind: 'wall', id: 'w2'}]);
    editor.showWhole();
    const told: string[] = [];
    store.subscribe(e => told.push(e));
    store.follow({...doc, name: 'c', walls: {w2: doc.walls['w2']!}});
    expect([store.doc.name, store.levelId, store.selection, editor.settings.levels, editor.settings.showRoof]).toEqual(['c', 'up', [{kind: 'wall', id: 'w2'}], 'all', true]);
    expect(told).not.toContain('level');
    expect([store.canUndo, store.following]).toEqual([false, false]);
    // the storey itself is gone: another one, but still the whole house
    store.follow({...doc, levels: [doc.levels[0]!], walls: {}});
    expect([store.levelId, store.selection, editor.settings.levels]).toEqual([doc.levels[0]!.id, [], 'all']);
    // picked by hand it opens the house as ever
    store.follow(doc);
    store.setLevel('up');
    expect(editor.settings.levels).toBe('current');
});
