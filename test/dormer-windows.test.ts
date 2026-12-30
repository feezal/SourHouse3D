// Dormers with several windows and with a flared foot: old documents, places and limits, what the assistant does with them, the exports.
import {describe, expect, it} from 'vitest';
import {dormerWindowsText} from '../src/assistant/describe.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {roofParts} from '../src/build/roofs.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {dormerPlaces, dormerWindows} from '../src/geom/dormer-windows.ts';
import {dormerFrame, planeAt, roofPreset, roofSurfaces, solveRoof} from '../src/geom/roof.ts';
import {readHome} from '../src/io/validate.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {finishAt, paintSurface, putDormerWindows, ridgeOf, setRidge, setWindowCount, translate} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {Dormer, DormerWindow, HomeDoc, Pt, Roof} from '../src/model/types.ts';
import {propertiesOf} from '../src/ui/properties.ts';

const OUTLINE: Pt[] = [{x: 0, y: 0}, {x: 12, y: 0}, {x: 12, y: 9}, {x: 0, y: 9}];
const WINDOW = {width: 0.8, height: 1, sashes: 1};
function house(more: Partial<Dormer> = {}, fp = OUTLINE): HomeDoc {
    const doc = emptyHome('t'), roof: Roof = {
        id: 'r', levelId: 'l0', footprint: fp, eave: 0.8, thickness: 0.28, overhang: 0.5, overhangGable: 0.3, covering: {material: 'roof-tiles'}, ...roofPreset('gable', fp, {pitch: 45, ridge: 'x'}),
    };
    doc.levels[0]!.id = 'l0';
    doc.roofs['r'] = roof;
    const edge = roof.edges.findIndex((e, i) => e.type === 'slope' && fp[i]!.y > 8 && fp[(i + 1) % 4]!.y > 8);
    doc.dormers['d'] = {id: 'd', roofId: 'r', edge, along: 6, setback: 0.3, width: 3, eave: 2.7, kind: 'gable', pitch: 45, window: {...WINDOW}, ...more};
    return doc;
}
const glass = (doc: HomeDoc) => roofParts(doc).filter(p => p.ref.kind === 'dormer' && p.role === 'glass');
const box = (doc: HomeDoc, part: string) => {
    const xs: number[] = [], ys: number[] = [];
    for (const p of roofParts(doc).filter(q => q.ref.kind === 'dormer' && q.ref.part === part)) {
        const at = p.node?.position ?? [0, 0, 0], turn = p.node?.rotationY ?? 0, m = p.mesh.positions;
        for (let i = 0; i < m.length; i += 3) {
            xs.push(at[0]! + m[i]! * Math.cos(turn) + m[i + 2]! * Math.sin(turn));
            ys.push(at[1]! + m[i + 1]!);
        }
    }
    return {x: (Math.min(...xs) + Math.max(...xs)) / 2, w: Math.max(...xs) - Math.min(...xs), y0: Math.min(...ys), y1: Math.max(...ys)};
};

describe('windows of a dormer', () => {
    it('a document from before is read as it is, and its window goes by the old names', () => {
        const doc = house({window: {width: 1.4, height: 1, sashes: 2, shutter: {kind: 'roller', closed: 1}, frameColor: '#334455'}});
        const read = readHome(JSON.parse(JSON.stringify(doc)));
        expect(read.problems).toEqual([]);
        expect(read.doc.dormers).toEqual(doc.dormers);
        expect(roofParts(doc).filter(p => p.ref.kind === 'dormer').every(p => /^dormer:d:(r-)?[\w-]+(:[\w:-]+)?$/.test(p.key) && !p.ref.part!.includes('w2'))).toBe(true);
        const [place] = dormerPlaces(doc, 'd');
        expect(place).toMatchObject({limited: false, wish: {at: 0}});
        expect(place!.built!.sill + 1).toBeCloseTo(2.7 - 0.06, 6);
    });
    it('several, spread evenly, each with a shutter of its own', () => {
        const doc = house({window: {...WINDOW, shutter: {kind: 'roller', closed: 1}}, moreWindows: [{...WINDOW, id: 'w2', shutter: {kind: 'roller', closed: 0}}]});
        expect(new Set(roofParts(doc).map(p => p.key)).size).toBe(roofParts(doc).length);
        expect(glass(doc).length).toBe(2);
        const [a, b] = dormerPlaces(doc, 'd');
        // three piers alike: (3 − 1.6) / 3
        expect([a!.built!.at, b!.built!.at]).toEqual([expect.closeTo(-(0.4 + 0.7 / 3), 6), expect.closeTo(0.4 + 0.7 / 3, 6)]);
        const states = roofParts(doc).filter(p => p.role === 'shutter' && p.motion).map(p => [p.ref.part, p.state]);
        expect(new Set(states.filter(s => s[0] === 'shutter').map(s => s[1])).size).toBe(1);
        expect(states.find(s => s[0] === 'shutter')![1]).not.toBe(states.find(s => s[0] === 'shutter:w2')![1]);
        expect(readHome(JSON.parse(JSON.stringify(doc)))).toMatchObject({problems: [], doc: {dormers: doc.dormers}});
    });
    it('right is right from outside, whichever way round the roof was drawn', () => {
        for (const fp of [OUTLINE, OUTLINE.toReversed()]) {
            const doc = house({window: {...WINDOW, at: 0.7}}, fp), middle = {...house({}, fp)};
            // the front looks down the plan: somebody before it has x growing to the right
            expect(box(doc, 'glass').x - box(middle, 'glass').x).toBeCloseTo(0.7, 3);
        }
    });
    it('sill and height hold, also above the eave in the gable', () => {
        const doc = house({window: {...WINDOW, sill: 2.4, width: 0.6, height: 0.9}}), [p] = dormerPlaces(doc, 'd');
        expect(p).toMatchObject({limited: false, built: {sill: expect.closeTo(2.4, 6), height: expect.closeTo(0.9, 6)}});
        expect(box(doc, 'frame').y1).toBeGreaterThan(3.2);
        // under a lean-to there is nothing above the eave
        const flat = dormerPlaces(house({kind: 'flat', window: {...WINDOW, sill: 2, height: 1}}), 'd')[0]!;
        expect(flat.limited).toBe(true);
        expect(flat.built!.sill + flat.built!.height).toBeCloseTo(2.64, 6);
    });
    it('what does not fit is built smaller, never typed smaller', () => {
        const wide: DormerWindow[] = [{...WINDOW, width: 2}, {...WINDOW, id: 'w2', width: 2, at: 0.4}, {...WINDOW, id: 'w3', at: 5}];
        for (const list of [wide, wide.map(({at: _, ...w}) => w), wide.map(w => ({...w, at: 0}))]) {
            const doc = house();
            putDormerWindows(doc.dormers['d']!, list);
            const before = JSON.stringify(doc.dormers), places = dormerPlaces(doc, 'd');
            expect(places.some(p => p.limited)).toBe(true);
            const spans = places.flatMap(p => (p.hole ? [p.hole] : [])).toSorted((a, b) => a.u0 - b.u0);
            expect(spans.length).toBeGreaterThan(0);
            spans.forEach((s, i) => {
                expect(s.u0).toBeGreaterThan(0.18);
                expect(s.u1).toBeLessThan(3 - 0.18);
                if (i) expect(s.u0 - spans[i - 1]!.u1).toBeGreaterThan(0.049);
            });
            roofParts(doc);
            expect(JSON.stringify(doc.dormers)).toBe(before);
        }
        // one above the other is no overlap
        const doc = house({eave: 3.2, window: {...WINDOW, at: 0, sill: 1.6}, moreWindows: [{id: 'w2', width: 0.5, height: 0.5, sashes: 1, at: 0, sill: 2.8}]});
        expect(dormerPlaces(doc, 'd').map(p => p.limited)).toEqual([false, false]);
    });
    it('more and fewer: they divide the front, a typed place is kept, ids are never swapped', () => {
        const d = house({width: 2, window: {...WINDOW, width: 1.4, sashes: 2, shutter: {kind: 'roller'}}}).dormers['d']!;
        setWindowCount(d, 3);
        expect(dormerWindows(d).map(w => [w.id, w.width, w.sashes, w.shutter?.kind])).toEqual([[undefined, 0.44, 1, 'roller'], ['w2', 0.44, 1, 'roller'], ['w3', 0.44, 1, 'roller']]);
        putDormerWindows(d, dormerWindows(d).slice(1));
        expect(dormerWindows(d).map(w => w.id)).toEqual(['w2', 'w3']);
        setWindowCount(d, 0);
        expect(d).not.toHaveProperty('window');
        setWindowCount(d, 1);
        expect(d.window!.id).toBeUndefined();
        const kept = house({window: {...WINDOW, at: -0.8}}).dormers['d']!;
        setWindowCount(kept, 2);
        expect(kept.window).toEqual({...WINDOW, at: -0.8});
        expect(kept.moreWindows![0]!.at).toBeGreaterThan(0.4);
    });
    it('a broken one goes alone', () => {
        const doc = JSON.parse(JSON.stringify(house({moreWindows: [{...WINDOW, id: 'w2'}, {...WINDOW, id: 'w2'}, {...WINDOW, id: 'a b'}, {...WINDOW, id: 'w4', frameColor: 'red'}] as Dormer['moreWindows']})));
        const read = readHome(doc);
        expect(read.problems).toEqual(['dormers.d.moreWindows.1', 'dormers.d.moreWindows.2', 'dormers.d.moreWindows.3.frameColor']);
        expect(dormerWindows(read.doc.dormers['d']!).map(w => w.id)).toEqual([undefined, 'w2', 'w4']);
        delete doc.dormers.d.window;
        expect(readHome(doc).doc.dormers['d']!.window!.id).toBe('w2');
    });
    it('is painted one by one, or all at once', () => {
        const doc = house({moreWindows: [{...WINDOW, id: 'w2', shutter: {kind: 'roller'}}]}), red = {material: 'lacquer', color: '#aa0000'};
        paintSurface(doc, {kind: 'dormer', id: 'd', part: 'leaf:w2'}, red);
        expect(dormerWindows(doc.dormers['d']!).map(w => w.frameColor !== undefined)).toEqual([false, true]);
        expect(finishAt(doc, {kind: 'dormer', id: 'd', part: 'frame:w2'})!.color).toBe('#aa0000');
        paintSurface(doc, {kind: 'dormer', id: 'd', part: 'frame:*'}, red);
        expect(dormerWindows(doc.dormers['d']!).every(w => w.frameColor)).toBe(true);
        paintSurface(doc, {kind: 'dormer', id: 'd', part: 'shutter:w2'}, {material: 'lacquer', color: '#00aa00'});
        expect(doc.dormers['d']!.moreWindows![0]!.shutter!.color).toBe('#00aa00');
        expect(paintSurface(doc, {kind: 'dormer', id: 'd', part: 'shutter'}, red)).toBe(false);
    });
    it('pushed up the slope a window goes with its front; the panel has rows for each', () => {
        const doc = house({window: {...WINDOW, sill: 1.6}});
        translate(doc, [{kind: 'dormer', id: 'd'}], {x: 0, y: -0.5});
        expect(doc.dormers['d']!.window!.sill! - 1.6).toBeCloseTo(doc.dormers['d']!.eave - 2.7, 6);
        setWindowCount(doc.dormers['d']!, 2);
        const rows = propertiesOf(doc, {kind: 'dormer', id: 'd'}), set = (id: string, v: number) => { const p = rows.find(x => x.id === id); if (p?.type === 'number') p.set(doc, v); };
        set('window-at-2', 0.9);
        set('window-sill-2', 1.9);
        expect(doc.dormers['d']!.moreWindows![0]).toMatchObject({at: 0.9, sill: 1.9});
    });
    it('each goes out under an id of its own, the first under the old one', async () => {
        const ids = async (doc: HomeDoc) => {
            const {glb} = await feezalGlb(doc, new HouseBuilder().build(doc)), text = new TextDecoder().decode(glb);
            return [...new Set([...text.matchAll(/"kind":"window","id":"([^"]+)","name":"([^"]+)"/g)].map(m => `${m[1]} ${m[2]}`))];
        };
        const one = await ids(house());
        expect(one).toHaveLength(1);
        expect(one[0]).toMatch(/^d /);
        const two = await ids(house({moreWindows: [{...WINDOW, id: 'w2'}]}));
        expect(two).toEqual([one[0], `d~w2 ${one[0]!.slice(2)} 2`]);
    });
});

describe('a flared foot', () => {
    it('keeps the eave, bends the slope down and leaves the ridge below the one without it', () => {
        const plain = house(), flared = house({foot: {width: 0.6, pitch: 15}, overhang: 0.3});
        const of = (doc: HomeDoc) => dormerFrame(doc.dormers['d']!, doc.roofs['r']!, 0)!;
        expect(of(flared).roof.eave).toBe(2.7);
        const faces = solveRoof(of(flared).roof, 0).faces, a = of(flared).f0;
        // a slope with a foot is the higher one of its planes; at the corner of the front that is the eave
        expect(Math.min(...[1, 3].map(e => Math.max(...faces.filter(f => f.edge === e).map(f => planeAt(f.plane, a)))))).toBeCloseTo(2.7, 6);
        expect(new Set(faces.map(f => f.part))).toEqual(new Set(['foot', 'main']));
        expect(ridgeOf(of(flared).roof)!.height).toBeLessThan(ridgeOf(of(plain).roof)!.height - 0.1);
        expect(roofParts(flared).filter(p => p.ref.kind === 'dormer' && p.role === 'roof' && p.key.includes('face')).length).toBeGreaterThanOrEqual(4);
        expect(new Set(roofParts(flared).map(p => p.key)).size).toBe(roofParts(flared).length);
        expect(readHome(JSON.parse(JSON.stringify(flared))).problems).toEqual([]);
    });
    it.each(['gable', 'hip', 'halfhip', 'pyramid'] as const)('a whole %s roof takes one, over its full area, and its ridge can still be typed', kind => {
        const doc = emptyHome('t'), id = 'r';
        doc.levels[0]!.id = 'l0';
        doc.roofs[id] = {id, levelId: 'l0', footprint: OUTLINE, eave: 0.8, thickness: 0.28, overhang: 0.5, overhangGable: 0.3, covering: {material: 'roof-tiles'}, ...roofPreset(kind, OUTLINE, {pitch: 45}), foot: {width: 0.9, pitch: 22}};
        const size = roofSurfaces(doc).under.flatMap(f => f.regions).reduce((s, r) => s + Math.abs(r.outer.reduce((t, p, i) => t + p.x * r.outer[(i + 1) % r.outer.length]!.y - r.outer[(i + 1) % r.outer.length]!.x * p.y, 0)) / 2, 0);
        const over = kind === 'gable' || kind === 'halfhip' ? (12 + 0.6) * 10 : 13 * 10;
        expect(size).toBeCloseTo(over, 3);
        setRidge(doc, id, 5.5);
        expect(ridgeOf({...doc.roofs[id]!, edges: [...doc.roofs[id]!.edges]})!.height).toBeCloseTo(5.5, 3);
    });
});

describe('the assistant', () => {
    function bench() {
        const store = new Store(house()), refs = new Refs(), b = new Bench(store.doc, 'l0', refs, (d, r) => store.derive(d, r));
        const go = (...ops: Record<string, unknown>[]) => carryOut(b, ops);
        const name = refs.name('dormer', 'd');
        return {b, go, name, now: () => b.doc.dormers['d']!};
    }
    it('puts one down with two windows, one shutter up and one down', () => {
        const {b, go} = bench();
        const r = go({op: 'dormer', at: [3, 1.5], width: 3, front_height: 2.7, pitch: 50, foot_width: 0.5, foot_pitch: 20, overhang: 0.3, trim_color: '#ffffff', frame_color: '#ffffff', shutter: 'roller', as: 'g',
            windows: [{at: -0.7, width: 0.8, sill: 1.6, head: 2.6, shutter_closed: 1}, {at: 0.7, width: 0.8, sill: 1.6, head: 2.6, sashes: 1, panes: [1, 2], shutter_closed: 0}]});
        expect(r.lines.join()).not.toMatch(/NOT DONE|does not fit/);
        const d = Object.values(b.doc.dormers).find(x => x.id !== 'd')!;
        expect(d).toMatchObject({foot: {width: 0.5, pitch: 20}, overhang: 0.3, fasciaColor: '#ffffff'});
        expect(dormerWindows(d)).toEqual([
            expect.objectContaining({at: -0.7, width: 0.8, sill: 1.6, height: 1, frameColor: '#ffffff', shutter: {kind: 'roller', closed: 1}}),
            expect.objectContaining({id: 'w2', at: 0.7, height: 1, panes: [1, 2], shutter: {kind: 'roller', closed: 0}}),
        ]);
    });
    it('the old fields go on working', () => {
        const {b, go} = bench();
        expect(go({op: 'dormer', at: [3, 1.5], kind: 'shed', width: 2.4, window_width: 1.6, window_height: 0.9, window_sashes: 3, window_panes: [2, 2]}).failed).toBe(0);
        const d = Object.values(b.doc.dormers).find(x => x.id !== 'd')!;
        expect(d.window).toEqual({width: 1.6, height: 0.9, sashes: 3, panes: [2, 2]});
        expect(d.moreWindows).toBeUndefined();
    });
    it('changes one that is there and leaves the rest', () => {
        const {b, go, name, now} = bench();
        expect(go({op: 'set_dormer', dormer: name, window_count: 2}).lines[0]).toContain('2 windows');
        expect(now()).toMatchObject({width: 3, window: {width: 0.8}, moreWindows: [{id: 'w2'}]});
        go({op: 'set_dormer', dormer: name, windows: [{}, {shutter: 'roller', shutter_closed: 1}]});
        expect(now().window).toEqual(WINDOW);
        expect(now().moreWindows![0]!.shutter).toEqual({kind: 'roller', closed: 1});
        go({op: 'set_dormer', dormer: name, foot_width: 0.5, trim_color: '#eeeeee', overhang_front: 0.4});
        expect(now()).toMatchObject({foot: {width: 0.5, pitch: 20}, fasciaColor: '#eeeeee', overhangGable: 0.4});
        go({op: 'set_dormer', dormer: name, foot_width: 0, windows: [{}]});
        expect(now()).not.toHaveProperty('foot');
        expect(now()).not.toHaveProperty('moreWindows');
        expect(dormerWindowsText(b.doc, 'd')).toContain('at 0 0.8×1 sill 1.64');
        // what does not fit is done and said
        expect(go({op: 'set_dormer', dormer: name, windows: [{width: 5}]}).lines[0]).toContain('does not fit, built as 2.62×1');
        expect(go({op: 'set_dormer', dormer: name, windows: [{sill: 1, height: 1, head: 3}]}).failed).toBe(1);
        go({op: 'paint', target: name, surface: 'frame', finish: {material: 'lacquer', color: '#112233'}}, {op: 'paint', target: name, surface: 'trim', finish: {material: 'lacquer', color: '#445566'}});
        expect(now().window!.frameColor).toBeDefined();
        expect(now().fasciaColor).not.toBe('#eeeeee');
    });
    it('gives a whole roof a flared foot and takes it away again', () => {
        const {b, go} = bench(), roof = b.refs.name('roof', 'r');
        go({op: 'set_roof', roof, foot_width: 0.8, foot_pitch: 25});
        expect(b.doc.roofs['r']!.foot).toEqual({width: 0.8, pitch: 25});
        go({op: 'set_roof', roof, foot_width: 0});
        expect(b.doc.roofs['r']).not.toHaveProperty('foot');
    });
});
