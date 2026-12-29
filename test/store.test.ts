import {expect, test} from 'vitest';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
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
