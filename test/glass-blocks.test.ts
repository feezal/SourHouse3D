import {describe, expect, it} from 'vitest';
import {describe as tell} from '../src/assistant/describe.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {blockGrid, blockRow, blockSpans, evenLengths, evenSizes} from '../src/geom/glass-blocks.ts';
import {openingDefaults, openingSymbol} from '../src/geom/openings.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {importHome} from '../src/io/sh3d-import/import.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import {openingType} from '../src/io/sh3d-import/openings.ts';
import type {XmlPiece} from '../src/io/sh3d-import/home-xml.ts';
import {readHome} from '../src/io/validate.ts';
import {finishAt, paintSurface, setOpeningType} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {Opening, Wall} from '../src/model/types.ts';
import {propertiesOf} from '../src/ui/properties.ts';

const o = (more: Partial<Opening> = {}): Opening => ({id: 'o', wallId: 'w0', pos: 3, ...openingDefaults('window-blocks'), ...more});
function house(...openings: Opening[]): Store {
    const store = new Store(emptyHome());
    store.addReconciler(reconcileRooms);
    store.update('house', d => {
        const p = [[0, 0], [8, 0], [8, 6], [0, 6]].map(([x, y]) => ({x: x!, y: y!})), on = {levelId: d.levels[0]!.id};
        p.forEach((a, i) => { d.walls[`w${i}`] = {id: `w${i}`, ...on, thickness: 0.365, a, b: p[(i + 1) % 4]!}; });
        d.walls.p = {id: 'p', ...on, thickness: 0.115, a: {x: 5, y: 0}, b: {x: 5, y: 6}};
        for (const x of openings) d.openings[x.id] = x;
    });
    return store;
}

describe('the grid of glass blocks', () => {
    it('comes out even at n blocks and n + 1 joints', () => {
        expect(blockGrid(o())).toEqual({across: {count: 5, size: 0.19, edge: 0.01, fit: 'even'}, up: {count: 3, size: 0.19, edge: 0.01, fit: 'even'}});
        expect(blockGrid(o({width: 0.51, height: 0.427, blocks: {size: '24x24'}}))).toMatchObject({across: {count: 2, fit: 'even'}, up: {count: 1, fit: 'edge'}});
        expect(blockGrid(o({height: 0.53, blocks: {size: '19x9.4'}})).up).toMatchObject({count: 5, size: 0.094, fit: 'even'});
    });
    it('spreads the rest: a few millimetres into the blocks, more into the mortar at both ends', () => {
        const scaled = blockRow(1.02, 0.19), smaller = blockRow(1, 0.19), edge = blockRow(1.3, 0.19);
        expect(scaled).toMatchObject({count: 5, edge: 0.01, fit: 'scaled'});
        expect(scaled.size).toBeCloseTo(0.192, 6);
        expect(smaller.size).toBeCloseTo(0.188, 6);
        expect(edge).toMatchObject({count: 6, size: 0.19, fit: 'edge'});
        expect(edge.edge).toBeCloseTo(0.055, 6);
        expect(blockRow(0.15, 0.19)).toMatchObject({count: 1, fit: 'small'});
    });
    it('fills every length exactly and never makes a block more than 3 mm larger or smaller', () => {
        for (let mm = 20; mm < 3000; mm += 3) for (const b of [0.19, 0.24, 0.094]) {
            const r = blockRow(mm / 1000, b), last = blockSpans(r).at(-1)!;
            expect(last[1] + r.edge, `${mm} ${b}`).toBeCloseTo(mm / 1000, 9);
            expect(r.edge).toBeGreaterThan(0);
            if (r.fit !== 'small') expect(Math.abs(r.size - b)).toBeLessThanOrEqual(0.003 + 1e-9);
        }
    });
    it('offers the sizes next to it', () => {
        expect(evenLengths(1.3, 0.19)).toEqual([1.21, 1.41]);
        expect(evenLengths(0.1, 0.19)).toEqual([0.21]);
        expect(evenSizes(o())).toEqual([]);
        expect(evenSizes(o({height: 1.3})).map(s => [s.width, s.height, s.across, s.up])).toEqual([[1.01, 1.21, 5, 6], [1.01, 1.41, 5, 7]]);
        for (const s of evenSizes(o({width: 1.27, height: 0.7}))) expect(blockGrid(o(s))).toMatchObject({across: {fit: 'even'}, up: {fit: 'even'}});
    });
});

describe('glass blocks in the house', () => {
    it('are drawn on the plan as a row of blocks in the wall', () => {
        const wall: Wall = {id: 'w0', levelId: 'l', a: {x: 0, y: 0}, b: {x: 6, y: 0}, thickness: 0.365}, s = openingSymbol(o(), wall), glass = s.filter(l => l.style === 'glass');
        expect(glass).toHaveLength(5);
        const xs = glass[0]!.points.map(p => p.x), ys = glass[0]!.points.map(p => p.y);
        expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(0.19, 6);
        expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(0.08, 6);
        expect(s.filter(l => l.style === 'swing' || l.style === 'leaf')).toEqual([]);
    });
    it('are mortar and two faces of glass that know what is behind them, with few triangles', () => {
        const store = house(o(), o({id: 'part', wallId: 'p', pos: 2, width: 1.61, height: 2.01, sill: 0})), {parts} = new HouseBuilder().build(store.doc);
        const of = (id: string) => parts.filter(p => p.ref.kind === 'opening' && p.ref.id === id);
        expect(of('o').map(p => [p.key, p.role, p.blocks?.behind]).toSorted()).toEqual([['opening:o:blocks-in', 'glass', 'room'], ['opening:o:blocks-out', 'glass', 'sky'], ['opening:o:joints', 'frame', undefined]]);
        expect(of('part').flatMap(p => p.blocks?.behind ?? [])).toEqual(['next', 'next']);
        expect(of('part').every(p => !p.motion)).toBe(true);
        const triangles = of('part').reduce((n, p) => n + p.mesh.indices.length / 3, 0);
        expect(triangles).toBeLessThan(3000);
        // the faces look away from each other, and the whole is 8 cm deep
        const xs = of('part').flatMap(p => [...p.mesh.positions].filter((_v, i) => i % 3 === 0));
        expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(0.08, 5);
    });
    it('a flipped one knows the room as well', () => {
        const {parts} = new HouseBuilder().build(house(o({flipSide: true})).doc), at = (key: string) => parts.find(p => p.key === key)!.blocks!.behind;
        // w0 runs from left to right along the top: the room is on its right
        expect([at('opening:o:blocks-in'), at('opening:o:blocks-out')]).toEqual(['sky', 'room']);
    });
    it('take the place of a fixed window and give it back', () => {
        const was: Opening = {id: 'f', wallId: 'w0', kind: 'window', type: 'window-fixed', pos: 2.2, width: 0.62, height: 0.43, sill: 1.6, sashes: 1, boards: true, panes: [2, 1], shutter: {kind: 'roller'}, frameColor: '#383e42', flipSide: true};
        const store = house(was);
        store.update('to', d => setOpeningType(d, 'f', 'window-blocks'));
        const now = store.doc.openings.f!;
        expect(now).toMatchObject({type: 'window-blocks', kind: 'window', pos: 2.2, width: 0.62, height: 0.43, sill: 1.6, flipSide: true});
        for (const k of ['sashes', 'boards', 'panes', 'shutter', 'open'] as const) expect(now[k], k).toBeUndefined();
        store.update('look', d => { d.openings.f!.blocks = {pattern: 'clear'}; });
        store.update('back', d => setOpeningType(d, 'f', 'window-fixed'));
        expect(store.doc.openings.f).toMatchObject({type: 'window-fixed', pos: 2.2, width: 0.62, height: 0.43, sill: 1.6, sashes: 1, boards: true, frameColor: '#383e42'});
        expect(store.doc.openings.f!.blocks).toBeUndefined();
    });
    it('have a format, a pattern and two colours, but nothing that opens', () => {
        const store = house(o()), ids = propertiesOf(store.doc, {kind: 'opening', id: 'o'}).map(p => p.id);
        expect(ids).toEqual(expect.arrayContaining(['type', 'block-size', 'block-pattern', 'boards', 'block-color', 'block-joints']));
        for (const no of ['open', 'sashes', 'shutter-kind', 'panes-x', 'frame', 'leaf', 'handle']) expect(ids).not.toContain(no);
        store.update('paint', d => {
            expect(paintSurface(d, {kind: 'opening', id: 'o', part: 'frame'}, {material: 'paint', color: '#4a4c4e'})).toBe(true);
            expect(paintSurface(d, {kind: 'opening', id: 'o', part: 'glass'}, {material: 'glass', color: '#9fcdb0'})).toBe(true);
        });
        expect(store.doc.openings.o!.blocks).toEqual({joints: '#4a4c4e', color: '#9fcdb0'});
        expect(finishAt(store.doc, {kind: 'opening', id: 'o', part: 'frame'})?.color).toBe('#4a4c4e');
    });
    it('are kept in a file, and a broken look goes without its opening', () => {
        const good = house(o({blocks: {size: '24x24', pattern: 'frosted', joints: '#ffffff'}})).doc, read = readHome(JSON.parse(JSON.stringify(good)));
        expect(read.doc.openings.o).toEqual(good.openings.o);
        const bad = JSON.parse(JSON.stringify(good)) as {openings: {o: {blocks: object}}};
        bad.openings.o.blocks = {size: 7};
        expect(readHome(bad).doc.openings.o).toMatchObject({type: 'window-blocks'});
        expect(readHome(bad).doc.openings.o!.blocks).toBeUndefined();
    });
    it('are recognised by their name when they come from Sweet Home 3D', () => {
        const piece = (name: string, catalogId = 'x#y'): XmlPiece => ({name, catalogId, sashes: [], width: 100, height: 60, wallWidth: 1, wallHeight: 1}) as unknown as XmlPiece;
        for (const name of ['Glass block window', 'glassblock', 'Glasbausteine', 'Fenster Glasbaustein 19x19', 'Pavés de verre']) expect(openingType(piece(name), null, 1, 1, 0.6, true), name).toBe('window-blocks');
        expect(openingType(piece('Keller', 'SourHouse3D#window-blocks'), null, 1, 1, 0.6, true)).toBe('window-blocks');
        expect(openingType(piece('Window'), null, 1, 1, 0.6, true)).toBe('window');
        expect(openingType(piece('Door with glass blocks'), null, 0, 0.9, 2, false)).not.toBe('window-blocks');
    });
});

describe('the assistant and glass blocks', () => {
    const bench = () => {
        const store = house({id: 'f', wallId: 'w0', kind: 'window', type: 'window-fixed', pos: 2, width: 0.62, height: 0.43, sill: 1.6, sashes: 1, flipSide: true}), refs = new Refs();
        const b = new Bench(store.doc, store.levelId, refs, (d, r) => store.derive(d, r));
        return {b, refs, go: (...ops: Record<string, unknown>[]) => carryOut(b, ops), name: refs.name('opening', 'f')};
    };
    it('makes them, and says how many there are and what would come out even', () => {
        const {b, go} = bench(), r = go({op: 'opening', type: 'window-blocks', at: [5, 2], width: 1.61, height: 2.05, sill: 0, blocks: {pattern: 'frosted'}});
        expect(r).toMatchObject({done: 1, failed: 0});
        expect(r.lines[0]).toContain('8×10 blocks (more mortar at the edges; even would be 1.61×2.01)');
        expect(Object.values(b.doc.openings).find(x => x.type === 'window-blocks')).toMatchObject({wallId: 'p', width: 1.61, height: 2.05, blocks: {pattern: 'frosted'}});
    });
    it('turns a fixed window into them', () => {
        const {b, refs, go, name} = bench();
        expect(go({op: 'set_opening', opening: name, type: 'window-blocks', blocks: {color: '#9FCDB0', joints: '#ffffff'}})).toMatchObject({done: 1, failed: 0});
        expect(b.doc.openings.f).toMatchObject({type: 'window-blocks', width: 0.62, height: 0.43, sill: 1.6, blocks: {color: '#9fcdb0', joints: '#ffffff'}});
        expect(JSON.stringify(tell(b.doc, refs))).toContain('19x19 cm wavy');
        expect(go({op: 'set_opening', opening: name, shutter: 'roller'}).failed).toBe(1);
        expect(go({op: 'set_opening', opening: name, frame_color: '#000000'}).lines[0]).toContain('use blocks');
        const bad = go({op: 'set_opening', opening: name, type: 'window-fixed', blocks: {pattern: 'clear'}});
        expect(bad).toMatchObject({done: 1, failed: 0, cut: 1});
        expect(bad.lines[0]).toContain('has no blocks');
    });
});

describe('glass blocks in other programs', () => {
    const doc = () => house(o({name: 'Keller West'}), o({id: 'part', wallId: 'p', pos: 2, width: 1.61, height: 2.01, sill: 0})).doc;
    it('feezal gets a window without leaves', async () => {
        const d = doc(), {glb} = await feezalGlb(d, new HouseBuilder().build(d));
        const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + new DataView(glb.buffer).getUint32(12, true)))) as {nodes: {extras?: {kind?: string; pieces?: {id: string; kind: string; openingType?: string; leaves?: unknown; ranges: object}[]}}[]};
        const piece = json.nodes.flatMap(n => n.extras?.pieces ?? []).find(p => p.id === 'o')!;
        expect(piece).toMatchObject({kind: 'window', openingType: 'window-blocks', ranges: {opaque: expect.anything() as object, glass: expect.anything() as object}});
        expect(piece.leaves).toBeUndefined();
    });
    it('Sweet Home 3D gets them, and they come back at their place in their size', async () => {
        const d = doc(), {doc: back} = await importHome(await sh3dFile(d, new HouseBuilder().build(d)), {fileName: 'x.sh3d'}), all = Object.values(back.openings);
        expect(all.map(x => x.type)).toEqual(['window-blocks', 'window-blocks']);
        expect(all.find(x => x.name === 'Keller West')).toMatchObject({width: 1.01, height: 0.61, sill: 1.2});
        expect(all.find(x => x.name !== 'Keller West')).toMatchObject({width: 1.61, height: 2.01, sill: 0});
    });
});
