// What random work on houses has broken once (fuzz.test.ts), as short as it can be.
import {beforeEach, expect, test} from 'vitest';
import {allItemTypes, resolveParams} from '../src/catalog/index.ts';
import {readHome} from '../src/io/validate.ts';
import {solveRoof} from '../src/geom/roof.ts';
import {stairPreset, stairRises} from '../src/geom/stairs.ts';
import {addHouseBlock, addRectangle, addWallChain, measuresOf, moveCorner, moveWallLine} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {Store} from '../src/model/store.ts';
import type {HomeDoc, Stair} from '../src/model/types.ts';
import {parseMeasure} from '../src/tools/units.ts';
import {parseLength, parseNumber} from '../src/ui/parse.ts';
import {openStore} from './fuzz-kit.ts';

let store: Store, level: string;
beforeEach(() => {
    store = openStore(emptyHome());
    level = store.levelId;
});
const stored = (doc: HomeDoc) => readHome(JSON.parse(JSON.stringify(doc)));
const stair = (more: Partial<Stair>): Stair =>
    ({id: 's', levelId: level, x: 0, y: 0, rotation: 0, preset: 'straight', segments: [], width: 1, style: 'closed', railing: 'none', treads: {material: 'wood'}, ...more});

test('a painted wall can be pulled out of its line alone', () => {
    // two walls in one line: the one that leaves gets a short piece across, painted like itself
    store.update('walls', d => {
        const {walls} = addWallChain(d, level, [{x: 0, y: 0}, {x: 4, y: 0}, {x: 8, y: 0}]);
        for (const id of walls) d.walls[id]!.finishLeft = {material: 'paint', color: '#aa3333'};
    });
    const [first] = Object.keys(store.doc.walls);
    store.update('pull', d => void moveWallLine(d, [first!], 1, {scope: 'walls'}));
    expect(Object.values(store.doc.walls).map(w => w.finishLeft?.color)).toEqual(['#aa3333', '#aa3333', '#aa3333']);
});

test('a corner pulled until its wall is gone', () => {
    // an L whose step disappears when it is pulled flush
    store.update('walls', d => void addWallChain(d, level, [{x: 0, y: 0}, {x: 8, y: 0}, {x: 8, y: 6}, {x: 4, y: 6}, {x: 4, y: 5.6}, {x: 0, y: 5.6}], {closed: true}));
    for (const id of Object.keys(store.doc.walls)) for (const end of ['a', 'b'] as const) for (const dx of [-5, 0, 5]) for (const dy of [-5, -0.5, 0.5, 5]) {
        const p = store.doc.walls[id]![end];
        store.update('corner', d => void moveCorner(d, {wallId: id, end}, {x: p.x + dx, y: p.y + dy}));
        if (store.canUndo && store.undoLabel === 'corner') store.undo();
    }
    expect(Object.keys(store.doc.walls).length).toBe(6);
});

test('a winding stair for a low rise is still there after it was stored', () => {
    // its turns take all the steps, nothing is left for the flights
    const segments = stairPreset('half-winder')!.segments(0.6, 1);
    expect(segments.some(s => s.type === 'flight' && s.length === 0)).toBe(true);
    store.update('stair', d => void (d.stairs['s'] = stair({preset: 'half-winder', segments, rise: 0.6})));
    expect(stored(store.doc)).toMatchObject({problems: [], doc: {stairs: {s: {id: 's'}}}});
});

test('a chain that turns back almost on itself has no corner in the next town', () => {
    store.update('walls', d => void addWallChain(d, level, [{x: 0, y: 0}, {x: 9, y: 0}, {x: 0.5, y: 0.0001}], {line: 'left'}));
    for (const w of Object.values(store.doc.walls)) for (const p of [w.a, w.b]) expect(Math.hypot(p.x, p.y)).toBeLessThan(15);
});

test('numbers nobody means are refused where they are typed, for a house would lose the part when it is stored', () => {
    for (const parse of [parseLength, (s: string) => parseMeasure(s)]) {
        expect(parse('420000 m')).toBeNull();
        expect(parse('99999999999')).toBeNull();
        expect(parse('120 m')).toBe(120);
    }
    expect(parseNumber('1000000')).toBeNull();
    store.update('stair', d => void (d.stairs['s'] = stair({segments: [{type: 'flight', length: 3}]})));
    store.update('steps', d => measuresOf(d, {kind: 'stair', id: 's'}).find(m => m.id === 'steps')!.set(d, 99_999));
    expect(store.doc.stairs['s']!.steps).toBe(200);
    expect(stairRises(1000)).toBe(200);
});

test('a hand that goes on moving after undo changes nothing', () => {
    store.update('block', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}));
    const before = store.doc;
    store.begin('drag');
    store.preview(d => void addRectangle(d, level, {x: 20, y: 0, w: 3, h: 3}));
    expect(store.steps(9).at(-1)!.doc).toBe(before);
    store.undo();
    store.preview(d => void addRectangle(d, level, {x: 20, y: 0, w: 3, h: 3}));
    expect(store.doc).toBe(before);
    expect(store.busy).toBe(false);
});

test('what was not drawn is not selected', () => {
    store.update('block', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}));
    const [wall] = Object.keys(store.doc.walls);
    store.select([{kind: 'roof', id: 'roof-nowhere'}, {kind: 'wall', id: wall!}]);
    expect(store.selection).toEqual([{kind: 'wall', id: wall}]);
    store.select([{kind: 'roof', id: 'roof-nowhere'}]);
    expect(store.selection).toEqual([]);
});

test('a roof whose outline fell together to a line does not run off for hundreds of kilometres', () => {
    store.update('block', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}));
    const [id] = Object.keys(store.doc.roofs);
    store.update('flat', d => void Object.assign(d.roofs[id!]!, {
        footprint: [{x: 10.0717, y: 4.3495}, {x: 7.4956, y: 4.0195}, {x: 9.6111, y: 4.2905}, {x: 8.0551, y: 4.0912}],
        edges: Array.from({length: 4}, () => ({type: 'slope', pitch: 17.15})), eave: 1.85,
    }));
    for (const variant of ['faces', 'under', 'top'] as const) {
        for (const p of solveRoof(store.doc.roofs[id!]!, 0, variant).faces.flatMap(f => f.pieces.flat())) expect(Math.hypot(p.x, p.y)).toBeLessThan(30);
    }
});

test('a stair as wide as a village is cut to a square', () => {
    store.update('stair', d => void (d.stairs['s'] = stair({segments: [{type: 'flight', length: 3}]})));
    store.update('width', d => measuresOf(d, {kind: 'stair', id: 's'}).find(m => m.id === 'width')!.set(d, 1000));
    expect(store.doc.stairs['s']!.width).toBe(20);
});

test('a word where a piece of furniture wants a number', () => {
    const type = allItemTypes().find(x => x.params?.some(p => p.type === 'number'))!, p = type.params!.find(q => q.type === 'number')!;
    expect(resolveParams(type, {[p.id]: 'mount'})[p.id]).toBe(p.default);
});
