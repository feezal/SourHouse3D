import {describe, expect, it} from 'vitest';
import {describe as tell} from '../src/assistant/describe.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {poseOf} from '../src/build/motion.ts';
import {openingParts} from '../src/build/openings.ts';
import {boardAround} from '../src/build/shutter-leaf.ts';
import type {Part} from '../src/build/types.ts';
import {dormerFace, shuttersFit} from '../src/geom/dormer-windows.ts';
import {openingDefaults, openingPlace} from '../src/geom/openings.ts';
import {shutterBlock} from '../src/geom/shutter-room.ts';
import {HALF_HEART, HEART_WIDTH, SHUTTER_STYLES, boarding, heartOf, hingedShutters, leafAt, shutterReach} from '../src/geom/shutters.ts';
import {area} from '../src/geom/vec.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {modelGlb} from '../src/io/model-glb.ts';
import {readHome} from '../src/io/validate.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import {asShutter, shutterCoat, shutterColor} from '../src/model/coats.ts';
import {finishAt, paintSurface} from '../src/model/commands/index.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, Opening, Shutter, Wall} from '../src/model/types.ts';
import {propertiesOf} from '../src/ui/properties.ts';
import '../src/ui/strings.ts';
import {exportHouse} from './io-house.ts';

const straight: Wall = {id: 'w', levelId: 'l', a: {x: 0, y: 0}, b: {x: 8, y: 0}, thickness: 0.365};
const window = (shutter: Partial<Shutter> = {}, more: Partial<Opening> = {}): Opening =>
    ({id: 'o', wallId: 'w', pos: 4, ...openingDefaults('window'), width: 1, height: 1.35, sill: 0.9, shutter: {kind: 'hinged', ...shutter}, ...more});
const parts = (o: Opening, w: Partial<Wall> = {}): Part[] => openingParts(o, {...straight, ...w}, {id: 'l', elevation: 0});
/** corners of a part in the opening's frame: along the wall from the middle, height, outwards from the axis */
function corners(p: Part, o: Opening, w: Partial<Wall> = {}, state?: number): [number, number, number][] {
    const q = poseOf(p, state), c = Math.cos(q.rotationY), s = Math.sin(q.rotationY), pl = openingPlace(o, {...straight, ...w}), out: [number, number, number][] = [];
    for (let i = 0; i < q.mesh.positions.length; i += 3) {
        const [x, y, z] = [q.mesh.positions[i]!, q.mesh.positions[i + 1]!, q.mesh.positions[i + 2]!];
        const dx = x * c + z * s + q.position[0] - pl.p.x, dy = z * c - x * s + q.position[2] - pl.p.y;
        out.push([dx * pl.dir.x + dy * pl.dir.y, y + q.position[1], -pl.inner * (dx * pl.left.x + dy * pl.left.y)]);
    }
    return out;
}
const range = (all: readonly (readonly number[])[], k: number): [number, number] => [Math.min(...all.map(p => p[k]!)), Math.max(...all.map(p => p[k]!))];
const leaves = (all: Part[]): Part[] => all.filter(p => /:shutter\d$/.test(p.key));
const change = (f: (d: HomeDoc) => void): HomeDoc => { const d = structuredClone(exportHouse()); f(d); return d; };

describe('hinged shutters', () => {
    it('closed they cover the opening, whatever the style, the side and the wall', () => {
        for (const style of SHUTTER_STYLES) for (const flipSide of [false, true]) for (const flipHinge of [false, true]) for (const single of [false, true]) for (const thickness of [0.365, 0.115]) {
            const o = window({style, closed: 1, ...(single ? {leaves: 1} : {})}, {flipSide, flipHinge}), found = leaves(parts(o, {thickness}));
            expect(found).toHaveLength(single ? 1 : 2);
            const all = found.flatMap(p => corners(p, o, {thickness})), [u0, u1] = range(all, 0), [y0, y1] = range(all, 1);
            expect(u0).toBeLessThan(-0.49);
            expect(u1).toBeGreaterThan(0.49);
            expect(y0).toBeLessThan(0.94);
            expect(y1).toBeGreaterThan(2.24);
            // the two meet in the middle
            if (!single) expect(Math.min(...found.map(p => range(corners(p, o, {thickness}), 0)[1]))).toBeGreaterThan(-0.005);
            // outside, and in a thick wall flush with it: only the strip over their joint stands out
            const [o0, o1] = range(all, 2);
            if (thickness > 0.3) expect([o0 > 0, o1 < thickness / 2 + 0.0101]).toEqual([true, true]);
            else expect(o0).toBeGreaterThan(thickness / 2);
        }
    });
    it('open they lie on the wall beside the window, near to it and never in it, and not before the glass', () => {
        for (const style of SHUTTER_STYLES) for (const flipSide of [false, true]) for (const thickness of [0.365, 0.115]) {
            const o = window({style}, {flipSide}), all = leaves(parts(o, {thickness}));
            for (const p of all) {
                const c = corners(p, o, {thickness}), [near, far] = range(c, 2), [u0, u1] = range(c, 0);
                expect(near).toBeGreaterThan(thickness / 2 + 0.005);
                expect(near).toBeLessThan(thickness / 2 + 0.06);
                expect(far).toBeLessThan(thickness / 2 + 0.13);
                expect(u0 > 0.49 || u1 < -0.49).toBe(true);
            }
            const reach = shutterReach(hingedShutters(o, {...straight, thickness})!)[1];
            expect([reach > 0.98, reach < 1.07]).toEqual([true, true]);
        }
    });
    it('no leaf goes through the wall or the reveal on its way', () => {
        for (const sagitta of [0, 0.5, -0.5]) for (const thickness of [0.365, 0.115]) for (const flipSide of [false, true]) {
            const wall = {...straight, thickness, sagitta}, o = window({}, {flipSide}), h = hingedShutters(o, wall)!, pl = openingPlace(o, wall);
            for (const l of h.leaves) for (let i = 0; i <= 24; i++) for (const dx of [l.dx0, (l.dx0 + l.dx1) / 2, l.dx1]) for (const dz of [l.dz0, l.dz1]) {
                const q = leafAt(l, (l.turn * i) / 24, dx, dz);
                if (Math.abs(q.u) < Math.abs(l.hinge.u) - (thickness > 0.3 ? 0 : 0.03)) continue;
                // the nearest point of the outer face
                const near = Math.min(...Array.from({length: 201}, (_, k) => {
                    const f = pl.bend(-2 + k * 0.02, (-pl.inner * thickness) / 2), du = (f.x - pl.p.x) * pl.dir.x + (f.y - pl.p.y) * pl.dir.y, out = -pl.inner * ((f.x - pl.p.x) * pl.left.x + (f.y - pl.p.y) * pl.left.y);
                    return Math.abs(du - q.u) < 0.0101 ? q.out - out : Infinity;
                }));
                expect(near, `${sagitta} ${thickness} ${i}`).toBeGreaterThan(-0.004);
            }
        }
    });
    it('half closed is in between, and a wall that is dragged takes the same meshes along', () => {
        const at = (closed: number) => leaves(parts(window({closed})))[0]!;
        expect(at(0.25).state).toBe(0.75);
        expect(at(0.25).mesh).toBe(at(1).mesh);
    });
    it('a house full of them stays cheap', () => {
        for (const style of SHUTTER_STYLES) {
            const n = parts(window({style})).filter(p => p.key.includes(':shutter')).reduce((s, p) => s + p.mesh.indices.length / 3, 0);
            expect(n, style).toBeLessThan(3500);
        }
    });
});

describe('the heart', () => {
    const outline = [...HALF_HEART.map(([x, y]) => ({x, y})), ...HALF_HEART.map(([x, y]) => ({x: -x, y})).toReversed()], one = Math.abs(area(outline));
    it('is as high as it was typed, in the middle of the upper third', () => {
        const ys = HALF_HEART.map(p => p[1]);
        // from the tip to the top of its bows
        expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(1, 2);
        expect(2 * Math.max(...HALF_HEART.map(p => p[0]))).toBeCloseTo(HEART_WIDTH, 2);
        const h = hingedShutters(window({style: 'heart'}), straight)!, heart = heartOf(h);
        expect(heart.height).toBe(0.1);
        expect(heart.middle).toBeGreaterThan(h.y0 + ((h.y1 - h.y0) * 2) / 3);
        expect(heart.middle).toBeLessThan(h.y1);
    });
    it('is a real hole of that size, in one board or across several', () => {
        for (const height of [0.03, 0.1, 0.2]) for (const edges of [[0, 0.5], [0, 0.25, 0.5], [0, 0.11, 0.22, 0.33, 0.5], [0, 0.2, 0.26, 0.5]]) {
            let left = 0;
            for (let i = 1; i < edges.length; i++) for (const p of boardAround([edges[i - 1]!, edges[i]!], [0, 1], 0.25, {height, middle: 0.8})) {
                const size = (q: readonly (readonly [number, number])[]) => Math.abs(area(q.map(([x, y]) => ({x, y}))));
                left += size(p.outline) - (p.holes ?? []).reduce((s, q) => s + size(q), 0);
            }
            expect(0.5 - left, `${height} ${edges.join()}`).toBeCloseTo(one * height * height, 4);
        }
    });
    it('stays within what the leaf has room for, and the typed height is kept', () => {
        const small = hingedShutters(window({style: 'heart'}, {width: 0.5, height: 0.5}), straight)!, heart = heartOf(small, 0.4);
        expect(heart.height).toBe(heart.most);
        expect(heart.most).toBeLessThan(0.17);
        for (const [w, h] of [[0.3, 1.2], [0.6, 2.2], [1.5, 0.4]] as const) {
            const b = boarding(w, h);
            expect(b.heart.middle + b.heart.most / 2).toBeLessThanOrEqual(b.battens.at(-1)![0] + 1e-9);
            expect(b.heart.most * HEART_WIDTH).toBeLessThan(w);
        }
        expect(readHome(change(d => { d.openings['o-win']!.shutter = {kind: 'hinged', style: 'heart', heart: 0.45}; })).doc.openings['o-win']!.shutter!.heart).toBe(0.45);
    });
});

describe('where they are', () => {
    it('says what is in the way and moves nothing', () => {
        const doc = change(d => { d.openings['o-win']!.shutter = {kind: 'hinged'}; }), o = doc.openings['o-win']!, wall = doc.walls[o.wallId]!;
        expect(shutterBlock(doc, o)).toBeNull();
        const beside = (more: Partial<Opening>): HomeDoc => ({...doc, openings: {...doc.openings, n: {...o, id: 'n', pos: o.pos + o.width + 0.3, ...more}}});
        expect(shutterBlock(beside({shutter: {kind: 'roller'}}), o)).toEqual({by: 'opening'});
        expect(shutterBlock(beside({pos: o.pos + o.width * 1.7}), o)).toEqual({by: 'shutter'});
        expect(shutterBlock(beside({sill: 2.3, height: 0.1}), o)).toBeNull();
        expect(shutterBlock({...doc, openings: {[o.id]: o}}, {...o, pos: o.width / 2 + 0.3})).toEqual({by: 'corner'});
        expect(wall).toBe(doc.walls[o.wallId]);
    });
    it('round windows, doors and roof windows take none', () => {
        const doc = exportHouse(), kinds = (id: string): string[] => {
            const row = propertiesOf(doc, {kind: id === 'rw' ? 'roofWindow' : 'opening', id}).find(p => p.id === 'shutter-kind');
            return row?.type === 'choice' ? row.options.map(x => x[0]) : [];
        };
        expect(kinds('o-win')).toContain('hinged');
        for (const id of ['o-round', 'o-door', 'rw']) expect(kinds(id), id).not.toContain('hinged');
        const given = structuredClone(doc) as HomeDoc;
        given.roofWindows['rw']!.shutter = {kind: 'hinged'};
        expect(readHome(given).doc.roofWindows['rw']!.shutter?.kind).not.toBe('hinged');
    });
    it('a dormer offers them only where its front has room for the open leaves', () => {
        const fits = (width: number): boolean => {
            const face = dormerFace(change(d => { Object.assign(d.dormers['dm']!, {width, window: {width: 0.8, height: 1, sashes: 2, shutter: {kind: 'hinged'}}}); }), 'dm')!;
            return shuttersFit(face, 0);
        };
        expect([fits(1.2), fits(3)]).toEqual([false, true]);
    });
});

describe('their look', () => {
    it('painted or of wood; slats stay with a colour', () => {
        expect(shutterCoat({kind: 'hinged'})).toEqual({material: 'lacquer', color: '#7a1f2b'});
        expect(shutterCoat({kind: 'hinged', style: 'heart'}).material).toBe('wood');
        const doc = change(d => { d.openings['o-win']!.shutter = {kind: 'hinged'}; }), ref = {kind: 'opening', id: 'o-win', part: 'shutter'} as const;
        expect(paintSurface(doc, ref, {material: 'wood', params: {species: 'oak'}})).toBe(true);
        expect(finishAt(doc, ref)).toMatchObject({material: 'wood', params: {species: 'oak'}});
        doc.openings['o-win']!.shutter = asShutter(doc.openings['o-win']!.shutter, 'roller');
        expect(doc.openings['o-win']!.shutter.color).toMatch(/^#[0-9a-f]{6}$/);
    });
    it('another kind keeps how far it is closed and loses what it does not have', () => {
        expect(asShutter({kind: 'hinged', closed: 0.4, style: 'heart', heart: 0.2, leaves: 1}, 'venetian')).toEqual({kind: 'venetian', closed: 0.4});
    });
});

describe('files', () => {
    const all: Shutter = {kind: 'hinged', style: 'heart', heart: 0.12, leaves: 1, closed: 0.3, color: {material: 'wood', params: {species: 'larch'}}};
    it('keep all of it, and a house from before is as it was', () => {
        const doc = change(d => { d.openings['o-win']!.shutter = all; });
        expect(readHome(JSON.parse(JSON.stringify(doc))).doc.openings['o-win']!.shutter).toEqual(all);
        const old = exportHouse();
        expect(readHome(JSON.parse(JSON.stringify(old))).doc.openings).toEqual(JSON.parse(JSON.stringify(old.openings)));
    });
    type Node = {name?: string; extras?: Record<string, unknown>; rotation?: number[]; translation?: number[]; mesh?: number; children?: number[]};
    const nodes = async (doc: HomeDoc): Promise<Node[]> => {
        const {glb} = await feezalGlb(doc, new HouseBuilder().build(doc)), length = new DataView(glb.buffer, glb.byteOffset).getUint32(12, true);
        return (JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + length))) as {nodes: Node[]}).nodes;
    };
    const two = change(d => {
        d.openings['o-win']!.shutter = {kind: 'hinged', style: 'panel', closed: 0.25};
        Object.assign(d.dormers['dm']!, {width: 3, window: {width: 0.8, height: 1, sashes: 2, shutter: {kind: 'hinged', closed: 1}}});
    });
    it('feezal finds each leaf, drawn where it stands, and a contact cannot take it for the window', async () => {
        const list = await nodes(two), mine = list.filter(n => n.extras?.['part'] === 'shutter' && n.extras['piece'] === 'o-win');
        expect(mine.map(n => n.extras!['index'])).toEqual([1, 2]);
        for (const n of mine) {
            const x = n.extras as {kind: string; state: number; swing: {type: string; turn: number}};
            expect(x).toMatchObject({kind: 'moving', state: 0.75, swing: {type: 'hinge', axis: [0, 1, 0]}});
            expect(x).not.toHaveProperty('motion');
            expect(Math.abs(x.swing.turn)).toBe(3.14);
            expect(n.mesh ?? n.children).toBeDefined();
            // the node stands as drawn
            expect(2 * Math.atan2(n.rotation![1]!, n.rotation![3]!)).toBeCloseTo(x.swing.turn * 0.75, 3);
        }
        expect(Math.sign((mine[0]!.extras!['swing'] as {turn: number}).turn)).toBe(-Math.sign((mine[1]!.extras!['swing'] as {turn: number}).turn));
        const window = list.find(n => n.extras?.['kind'] === 'window' && n.extras['id'] === 'o-win')!.extras!;
        expect(window['shutter']).toEqual({kind: 'hinged', style: 'panel', closed: 0.25, outside: true, color: '#7a1f2b', leaves: mine.map(n => n.name)});
        expect((window['leaves'] as string[]).some(n => n.startsWith('shutter'))).toBe(false);
        expect(JSON.stringify(await nodes(two))).toBe(JSON.stringify(list));
    });
    it('the window of a dormer has its own, and its box is the one without them', async () => {
        const list = await nodes(two), leaf = list.filter(n => n.extras?.['part'] === 'shutter' && String(n.extras['piece']).startsWith('dm'));
        expect(leaf).toHaveLength(2);
        const own = (l: Node[]) => l.find(n => n.extras?.['kind'] === 'window' && n.extras['id'] === leaf[0]!.extras!['piece'])!.extras!['size'];
        expect(own(list)).toEqual(own(await nodes(change(d => { Object.assign(d.dormers['dm']!, {width: 3, window: {width: 0.8, height: 1, sashes: 2}}); }))));
    });
    it('the other exports have them as they stand', async () => {
        const model = new HouseBuilder().build(two);
        expect((await modelGlb(two, model)).glb.byteLength).toBeGreaterThan(1000);
        expect((await sh3dFile(two, model)).byteLength).toBeGreaterThan(1000);
    });
});

describe('the assistant', () => {
    const start = () => { const store = new Store(exportHouse()), b = new Bench(store.doc, store.doc.levels[0]!.id, new Refs(), (d, r) => store.derive(d, r)); return {b, go: (...ops: Record<string, unknown>[]) => carryOut(b, ops)}; };
    const named = (b: Bench): string => b.refs.name('opening', 'o-win');
    it('puts them on, closes them, cuts the heart, and reads it back', () => {
        const {b, go} = start(), opening = named(b);
        expect(go({op: 'set_opening', opening, shutter: 'hinged', shutter_style: 'heart', heart: 0.12, shutter_closed: 1, shutter_finish: {material: 'wood'}})).toMatchObject({done: 1, failed: 0});
        // it had a roller shutter: its colour gives way to the one that was said
        expect(b.doc.openings['o-win']!.shutter).toMatchObject({kind: 'hinged', style: 'heart', heart: 0.12, closed: 1, color: {material: 'wood'}});
        expect(tell(b.doc, b.refs, b.levelId)).toMatch(/shutter hinged heart 0\.12 wood.* closed 1/);
        go({op: 'set_opening', opening, shutter_closed: 0.5});
        expect(b.doc.openings['o-win']!.shutter).toMatchObject({style: 'heart', closed: 0.5});
        go({op: 'set_opening', opening, shutter: 'none'});
        expect(b.doc.openings['o-win']!.shutter).toBeUndefined();
    });
    it('says what does not go together', () => {
        const {b, go} = start(), opening = named(b);
        go({op: 'set_opening', opening, shutter: 'roller'});
        expect(go({op: 'set_opening', opening, shutter_style: 'boards'}).lines.join()).toContain('only hinged shutters');
        expect(go({op: 'set_opening', opening: b.refs.name('opening', 'o-round'), shutter: 'hinged'}).lines.join()).toContain('takes no shutter');
        expect(go({op: 'set_dormer', dormer: b.refs.name('dormer', 'dm'), windows: [{shutter: 'hinged', shutter_closed: 1}]}).lines.join()).toContain('no room');
    });
    it('colour: hinged ones have one too', () => {
        expect(shutterColor({kind: 'hinged', color: '#234a36'})).toBe('#234a36');
    });
});
