// From a selected device straight to its line: which connections are offered, and that the line begins there.
import {beforeEach, expect, test} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {itemType} from '../src/catalog/index.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {followThings} from '../src/model/commands/index.ts';
import type {Item, LineMedium} from '../src/model/types.ts';
import {connect, connectActions, freePorts} from '../src/tools/connect.ts';
import {registerTools} from '../src/tools/index.ts';
import type {PlanPointer} from '../src/tools/types.ts';

let e: Editor;
const put = (id: string, type: string, x: number, y: number, params = {}): void => e.store.update('put', d => {
    d.items[id] = {id, levelId: d.levels[0]!.id, type, x, y, rotation: 0, elevation: itemType(type)!.elevation ?? 0, ...itemType(type)!.size, params} as Item;
});
const names = (id: string): string[] => freePorts(e.store.doc, id).map(p => p.id);
const offered = (id: string): string[] => { e.store.select([{kind: 'item', id}]); return connectActions(e).filter(a => a.enabled!()).map(a => a.id); };
const click = (x: number, y: number): void => {
    const p: PlanPointer = {p: {x, y}, hit: null, handle: null, view: '2d', pxPerM: 60, clientX: x * 60, clientY: y * 60, shift: false, alt: false, ctrl: false, button: 0};
    for (const k of ['move', 'down', 'up'] as const) e.pointer(k, p);
};
beforeEach(() => {
    e = new Editor();
    e.store.addReconciler(reconcileRooms);
    e.store.addReconciler(followThings);
    registerTools(e);
});

test('a boiler offers each of its connections by name, a valve box its outlets as one; what is used is not offered', () => {
    put('boiler', 'gas-boiler', 0, 0);
    put('box', 'valve-box', 3, 0);
    put('bed', 'bed-single', 9, 0);
    expect(names('boiler').sort()).toEqual(['cold', 'flow', 'gas', 'hot', 'return']);
    expect(offered('boiler')).toEqual(['line.connect.water', 'line.connect.gas', 'line.connect.flow', 'line.connect.return']);
    expect(names('box')).toEqual(['in', 'out1']);
    expect([names('bed'), offered('bed')]).toEqual([[], []]);
    e.store.update('used', d => { d.lines['l'] = {id: 'l', levelId: d.levels[0]!.id, medium: 'garden', kind: 'hose', diameter: 0.019, points: [{x: 0, y: 5, z: 0}, {x: 3, y: 5, z: 0}], to: {item: 'box', port: 'out1'}}; });
    expect(names('box')).toEqual(['in', 'out2']);
});

test('the line has begun at the connection, its category is shown, and the next click on a sprinkler joins the two in one step', () => {
    put('tap', 'outdoor-tap', 0, 0);
    put('rain', 'sprinkler-impact', 4, 3);
    const before = e.store.doc;
    e.store.select([{kind: 'item', id: 'tap'}]);
    connectActions(e).find(a => a.id === 'line.connect.garden')!.run();
    expect([e.tool?.id, (e.tool as unknown as {drawing: boolean}).drawing, e.settings.shownLines]).toEqual(['line', true, ['garden']]);
    click(4, 2.9);
    const [line] = Object.values(e.store.doc.lines);
    expect(line).toMatchObject({medium: 'garden' satisfies LineMedium, kind: 'hose', from: {item: 'tap', port: 'out'}, to: {item: 'rain', port: 'in'}});
    e.store.undo();
    expect(e.store.doc).toEqual(before);
    // the tool taken again has not begun anywhere
    e.setTool('line', e.tools.get('line')!.options);
    expect((e.tool as unknown as {drawing: boolean}).drawing).toBe(false);
});

test('begun and given up, nothing is left; a heating return is drawn as one', () => {
    put('boiler', 'gas-boiler', 0, 0);
    const before = e.store.doc;
    connect(e, freePorts(before, 'boiler').find(p => p.id === 'return')!);
    expect((e.tool as unknown as {now: object}).now).toEqual({medium: 'heat', kind: 'pipe', role: 'return'});
    e.setTool('select');
    expect(e.store.doc).toBe(before);
    expect(e.store.busy).toBe(false);
});

test('Escape right after the first point takes it back, and the line begins anew where the pointer is', () => {
    e.setTool('line', {medium: 'garden', kind: 'hose'});
    click(2, 2);
    const tool = e.tool as unknown as {drawing: boolean; cancel(): boolean};
    expect([tool.drawing, tool.cancel(), tool.drawing]).toEqual([true, true, false]);
    click(3, 3);
    expect(tool.drawing).toBe(true);
});
