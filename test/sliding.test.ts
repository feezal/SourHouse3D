import {describe, expect, it} from 'vitest';
import {describe as tell} from '../src/assistant/describe.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {poseOf} from '../src/build/motion.ts';
import {openingParts} from '../src/build/openings.ts';
import type {Part} from '../src/build/types.ts';
import {openingDefaults, openingPlace, openingSymbol, sashesOf, thresholdLine} from '../src/geom/openings.ts';
import {slideBlock} from '../src/geom/slide-room.ts';
import {SLIDE_LEAVES, SLIDE_RUNS, pocketWall} from '../src/geom/sliding.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import {readHome} from '../src/io/validate.ts';
import {openingCoats} from '../src/model/coats.ts';
import {setOpeningType, setSlide} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, Opening, Slide, Wall} from '../src/model/types.ts';
import {propertiesOf} from '../src/ui/properties.ts';
import '../src/ui/strings.ts';
import {exportHouse} from './io-house.ts';

const wall: Wall = {id: 'w', levelId: 'l', a: {x: 0, y: 0}, b: {x: 8, y: 0}, thickness: 0.2};
const door = (slide?: Slide, more: Partial<Opening> = {}): Opening => ({id: 'o', wallId: 'w', pos: 4, ...openingDefaults('door-sliding'), width: 1, ...(slide ? {slide} : {}), ...more});
const parts = (o: Opening, w: Partial<Wall> = {}): Part[] => openingParts(o, {...wall, ...w}, {id: 'l', elevation: 0});
/** what a part takes, in the opening's frame: along the wall, up, and from the axis to the inner side */
function box(p: Part, o: Opening, state: number): [[number, number], [number, number], [number, number]] {
    const q = poseOf(p, state), c = Math.cos(q.rotationY), s = Math.sin(q.rotationY), pl = openingPlace(o, wall), out: ReturnType<typeof box> = [[Infinity, -Infinity], [Infinity, -Infinity], [Infinity, -Infinity]];
    for (let i = 0; i < q.mesh.positions.length; i += 3) {
        const [x, y, z] = [q.mesh.positions[i]!, q.mesh.positions[i + 1]!, q.mesh.positions[i + 2]!], dx = x * c + z * s + q.position[0] - pl.p.x, dy = z * c - x * s + q.position[2] - pl.p.y;
        [dx * pl.dir.x + dy * pl.dir.y, y + q.position[1], pl.inner * (dx * pl.left.x + dy * pl.left.y)].forEach((v, k) => { out[k] = [Math.min(out[k]![0], v), Math.max(out[k]![1], v)]; });
    }
    return out;
}
const leaves = (all: Part[]): Part[] => all.filter(p => /:leaf\d$/.test(p.key));
const builds: [Slide, number][] = [...SLIDE_RUNS.flatMap(run => SLIDE_LEAVES.flatMap((leaf): [Slide, number][] => (run === 'niche' ? [2, 3] : run === 'rail' || run === 'barn' ? [1, 2] : [1, 2, 3]).map(n => [{run, leaf}, n]))),
    [{run: 'covered', telescope: true}, 2], [{run: 'pocket', telescope: true}, 2]];
const all = (f: (o: Opening, run: string) => void): void => {
    for (const [slide, sashes] of builds) for (const flipSide of [false, true]) for (const flipHinge of [false, true]) f(door(slide, {sashes, flipSide, flipHinge, width: 1.8}), slide.run!);
};

describe('sliding doors', () => {
    it('closed the leaves cover the opening from side to side, whatever the build', () => all((o, run) => {
        const found = leaves(parts(o)).map(p => box(p, o, 0)[0]!).toSorted((a, b) => a[0] - b[0]), edge = run === 'pocket' || run === 'niche' ? 0.88 : 0.9;
        expect(found).toHaveLength(o.sashes!);
        expect(found[0]![0]).toBeLessThan(-edge + 0.006);
        expect(Math.max(...found.map(x => x[1]))).toBeGreaterThan(edge - 0.006);
        for (let i = 1; i < found.length; i++) expect(found[i]![0]).toBeLessThan(found[i - 1]![1] + 0.005);
    }));
    it('open they leave the way free and stand on the chosen side, in the wall, or in the opening', () => all((o, run) => {
        for (const p of leaves(parts(o))) {
            const [u, , v] = box(p, o, 1), single = o.sashes === 1 || o.sashes === 3 || o.slide!.telescope;
            if (run === 'niche') {
                expect([u[0] > -0.9, u[1] < 0.9, v[1] < 0.1, v[0] > -0.02]).toEqual([true, true, true, true]);
                continue;
            }
            expect(u[0] > 0.86 || u[1] < -0.86).toBe(true);
            if (single) expect(u[0] > 0).toBe(!o.flipHinge);
            if (run === 'pocket') expect([v[0] > -0.1, v[1] < 0.1]).toEqual([true, true]);
            else expect(v[0]).toBeGreaterThan(0.1 + 0.01);
        }
    }));
    it('leaves one behind the other never touch', () => {
        for (const [slide, sashes] of builds.filter(([s, n]) => s.telescope || n === 3 || s.run === 'niche')) {
            const o = door(slide, {sashes, width: 2.4}), v = leaves(parts(o)).map(p => box(p, o, 0)[2]!).toSorted((a, b) => a[0] - b[0]);
            for (let i = 1; i < v.length; i++) expect(v[i]![0]).toBeGreaterThan(v[i - 1]![1] + 0.004);
        }
    });
    it('nothing of it is broken, and everything hangs over the floor', () => all(o => {
        const made = parts(o);
        expect(new Set(made.map(p => p.key)).size).toBe(made.length);
        for (const p of made) {
            expect([...p.mesh.positions, ...p.mesh.normals, ...p.mesh.uvs].every(Number.isFinite), p.key).toBe(true);
            expect(box(p, o, 0)[1]![0]).toBeGreaterThan(-1e-6);
        }
    }));
    it('without a wish it is the door it has always been, and choosing that again leaves nothing behind', () => {
        const o = door({run: 'pocket', leaf: 'loft', telescope: true}, {sashes: 2, panes: [3, 5]});
        setSlide(o, {run: 'rail', leaf: 'plain'});
        expect(o.slide).toBeUndefined();
        expect(o.panes).toBeUndefined();
        expect(parts(door({})).map(p => [p.key, p.mesh.positions.length])).toEqual(parts(door()).map(p => [p.key, p.mesh.positions.length]));
    });
    it('the number of leaves keeps within what the build can have; the measures stay', () => {
        const o = door(undefined, {sashes: 1, width: 2.345});
        setSlide(o, {run: 'niche'});
        expect([o.sashes, o.width]).toEqual([2, 2.345]);
        setSlide(o, {run: 'covered'});
        o.sashes = 3;
        setSlide(o, {run: 'barn', leaf: 'boards'});
        expect([sashesOf(o), o.slide]).toEqual([2, {run: 'barn', leaf: 'boards'}]);
        const d = {...emptyHome(), openings: {o}} as HomeDoc;
        setOpeningType(d, 'o', 'door');
        expect(d.openings['o']!.slide).toBeUndefined();
    });
    it('boards are wood and slim bars black until somebody chooses', () => {
        expect(openingCoats(door({leaf: 'boards'})).leaf.material).toBe('wood');
        expect(openingCoats(door({leaf: 'loft'}, {frameColor: '#ffffff'})).leaf.color).toBe('#2b2d2f');
        expect(openingCoats(door({leaf: 'loft'}, {leafColor: '#aa0000'})).leaf.color).toBe('#aa0000');
        expect(parts(door({leaf: 'loft'})).filter(p => p.role === 'glass')).toHaveLength(1);
    });
    it('the plan shows the pocket in the wall with the leaf half in it', () => {
        const lines = openingSymbol(door({run: 'pocket'}), wall), pocket = lines.filter(l => l.style === 'hole')[1]!, leaf = lines.find(l => l.style === 'leaf')!;
        expect(Math.max(...pocket.points.map(p => p.x))).toBeGreaterThan(5.45);
        expect(pocket.points.every(p => Math.abs(p.y) < 0.1)).toBe(true);
        expect([Math.min(...leaf.points.map(p => p.x)), Math.max(...leaf.points.map(p => p.x))].map(x => Math.round(x * 10) / 10)).toEqual([4, 5]);
        expect(thresholdLine(door({run: 'pocket'}), 0.2)).toBe(0);
    });
    it('a broken field goes, the door stays', () => {
        const d = emptyHome(), l = d.levels[0]!.id;
        d.walls['w'] = {...wall, levelId: l};
        d.openings['o'] = door({run: 'teleport'} as unknown as Slide);
        d.openings['p'] = door({run: 'pocket', leaf: 'glass', telescope: true}, {id: 'p', pos: 2});
        const read = readHome(JSON.parse(JSON.stringify(d))) as unknown as {doc?: HomeDoc} & HomeDoc, back = read.doc ?? read;
        expect(back.openings['o']).toBeDefined();
        expect(back.openings['o']!.slide).toBeUndefined();
        expect(back.openings['p']!.slide).toEqual({run: 'pocket', leaf: 'glass', telescope: true});
    });
});

describe('what is in the way of a sliding door', () => {
    const house = (o: Opening, change: (d: HomeDoc, level: string) => void = () => {}): HomeDoc => {
        const d = emptyHome(), levelId = d.levels[0]!.id;
        d.walls['w'] = {...wall, levelId};
        d.openings['o'] = o;
        change(d, levelId);
        return d;
    };
    const meets = (o: Opening, change?: (d: HomeDoc, level: string) => void) => slideBlock(house(o, change), o);
    it('nothing where there is room, on either side', () => {
        for (const run of SLIDE_RUNS) for (const flipHinge of [false, true]) expect(meets(door({run}, {flipHinge, sashes: run === 'niche' ? 2 : 1}))).toBeNull();
    });
    it('the end of the wall, with both measures', () => {
        const at = meets(door({run: 'pocket'}, {pos: 7}));
        expect(at).toMatchObject({by: 'corner', pocket: true});
        expect((at as {has: number}).has).toBeCloseTo(0.5, 6);
        expect((at as {need: number}).need).toBeCloseTo(0.982, 6);
        // the other way there is room
        expect(meets(door({run: 'pocket'}, {pos: 7, flipHinge: true}))).toBeNull();
    });
    it('a wall that meets it: the door on that side stops at its face, a pocket goes past it', () => {
        const t = (d: HomeDoc, levelId: string) => { d.walls['t'] = {id: 't', levelId, a: {x: 5.3, y: 0}, b: {x: 5.3, y: 3}, thickness: 0.1}; };
        // u runs to b, and +y is the wall's left
        const on = [false, true].map(flipSide => meets(door({run: 'covered'}, {flipSide}), t));
        expect(on.filter(Boolean)).toHaveLength(1);
        expect(on.find(Boolean)).toMatchObject({by: 'corner'});
        expect((on.find(Boolean) as {has: number}).has).toBeCloseTo(0.75, 2);
        expect(meets(door({run: 'pocket'}), t)).toBeNull();
        expect(meets(door({run: 'pocket'}), (d, l) => { t(d, l); d.walls['t']!.a = {x: 5.3, y: -2}; })).toMatchObject({by: 'corner'});
    });
    it('another opening, another sliding door, a wall too thin or bent, a low ceiling, a cupboard', () => {
        const beside = (more: Partial<Opening>) => (d: HomeDoc) => { d.openings['x'] = {...door(undefined, {pos: 5.6, ...more}), id: 'x'}; };
        const by = meets(door({run: 'pocket'}), beside({type: 'window', sill: 0.9}));
        expect(by).toMatchObject({by: 'opening'});
        expect((by as {has: number}).has).toBeCloseTo(0.6, 6);
        // one that is high above it is not in the way
        expect(meets(door({run: 'pocket'}), beside({type: 'window', sill: 2.1, height: 0.3}))).toBeNull();
        expect(meets(door({run: 'pocket'}), beside({pos: 6.6, flipHinge: true, slide: {run: 'pocket'}}))).toMatchObject({by: 'leaf', pocket: true});
        expect(meets(door({run: 'pocket'}), beside({pos: 6.6, flipHinge: true}))).toBeNull();
        expect(meets(door({run: 'pocket'}), d => void (d.walls['w']!.thickness = 0.07))).toMatchObject({by: 'thin', has: 0.07, need: pocketWall(1)});
        expect(meets(door({run: 'pocket'}), d => void (d.walls['w']!.sagitta = 0.5))).toMatchObject({by: 'curve'});
        expect([false, true].map(flipSide => meets(door({run: 'covered'}, {flipSide}), d => void (d.walls['w']!.sagitta = 0.5))?.by)).toEqual([undefined, 'curve']);
        expect(meets(door({run: 'barn'}, {height: 2.4}))).toMatchObject({by: 'ceiling'});
        expect(meets(door({run: 'pocket'}, {height: 2.4}))).toBeNull();
        const shelf = (y: number) => (d: HomeDoc, levelId: string) => { d.items['i'] = {id: 'i', levelId, type: 'wardrobe', x: 5, y, rotation: 0, elevation: 0, w: 1, d: 0.4, h: 2}; };
        expect([0.3, -0.3].map(y => meets(door(), shelf(y))?.by)).toEqual(expect.arrayContaining(['thing', undefined]));
    });
    it('is only a hint: the doors of old houses get it too, and no measure changes', () => {
        const o = door(undefined, {pos: 7.5}), before = JSON.stringify(o);
        expect(meets(o)).toMatchObject({by: 'corner', pocket: false});
        expect(JSON.stringify(o)).toBe(before);
    });
});

describe('the choice', () => {
    const rows = (o: Opening, sagitta = 0) => {
        const d = emptyHome();
        d.walls['w'] = {...wall, levelId: d.levels[0]!.id, sagitta};
        d.openings['o'] = o;
        return Object.fromEntries(propertiesOf(d, {kind: 'opening', id: 'o'}).map(p => [p.id, p]));
    };
    it('offers what the build can have', () => {
        expect(rows(door())['slide-run']).toMatchObject({value: 'rail'});
        expect(rows(door())['sashes']).toMatchObject({min: 1, max: 2});
        expect(rows(door({run: 'covered'}, {sashes: 2}))['slide-way']).toMatchObject({value: 'apart'});
        expect(rows(door({run: 'barn'}, {sashes: 2}))['slide-way']).toBeUndefined();
        expect(rows(door({leaf: 'loft'}))['panes-y']).toMatchObject({value: 4, many: false});
        const offered = (s: number) => (rows(door(), s)['slide-run'] as unknown as {options: [string, string][]}).options.map(x => x[0]);
        expect([offered(0).includes('pocket'), offered(0.4).includes('pocket')]).toEqual([true, false]);
        expect(rows({...door(), ...openingDefaults('door')})['slide-run']).toBeUndefined();
    });
    it('the assistant builds one, lets it run to where there is room, and is told what is in the way', () => {
        const d = emptyHome(), levelId = d.levels[0]!.id;
        d.walls['w'] = {...wall, levelId};
        const store = new Store(d), refs = new Refs(), b = new Bench(store.doc, levelId, refs, (x, r) => store.derive(x, r)), go = (...ops: Record<string, unknown>[]) => carryOut(b, ops);
        const made = go({op: 'opening', type: 'door-sliding', at: [7.2, 0], slide: {run: 'pocket', leaf: 'glass'}, as: 'A'});
        expect(made.failed).toBe(0);
        const o = Object.values(b.doc.openings)[0]!;
        expect([o.slide, o.flipHinge]).toEqual([{run: 'pocket', leaf: 'glass'}, true]);
        expect(made.lines.join()).not.toContain('needs');
        expect(go({op: 'set_opening', opening: 'A', hinge_near: [8, 0]}).lines.join()).toMatch(/its pocket needs .* there are 0\.3/);
        expect(tell(b.doc, refs, levelId)).toContain('slide pocket glass');
        expect(go({op: 'set_opening', opening: 'A', slide: {run: 'barn', leaf: 'boards'}, sashes: 3}).lines.join()).toContain('LEFT OUT sashes: a door-sliding (barn) has 1 to 2 sashes');
        expect(Object.values(b.doc.openings)[0]!.slide).toEqual({run: 'barn', leaf: 'boards'});
        expect(go({op: 'opening', type: 'door', at: [2, 0], slide: {run: 'pocket'}}).lines.join()).toContain('the type is door-sliding');
    });
});

describe('sliding doors in other programs', () => {
    const d = structuredClone(exportHouse()), w = Object.values(d.walls).find(x => !x.sagitta && Math.hypot(x.b.x - x.a.x, x.b.y - x.a.y) > 4 && !Object.values(d.openings).some(o => o.wallId === x.id)) ?? Object.values(d.walls)[0]!;
    d.openings['slides'] = {...door({run: 'pocket', telescope: true}, {sashes: 2, open: 0.5, pos: 1.5}), id: 'slides', wallId: w.id};
    d.openings['front'] = {...door({run: 'niche'}, {sashes: 3, pos: 3.2}), id: 'front', wallId: w.id};
    it('feezal gets every leaf as a node that slides along the wall, and nothing it does not know', async () => {
        const {glb} = await feezalGlb(d, new HouseBuilder().build(d)), length = new DataView(glb.buffer, glb.byteOffset).getUint32(12, true);
        const {nodes} = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + length))) as {nodes: {extras?: {kind?: string; piece?: string; type?: string; open?: number; motion?: {type: string; by: number[]}}}[]};
        const of = (id: string) => nodes.flatMap(n => (n.extras?.kind === 'leaf' && n.extras.piece === id ? [n.extras] : []));
        // the last leaf of a front stays where it is
        expect([of('slides').length, of('front').length]).toEqual([2, 2]);
        for (const l of [...of('slides'), ...of('front')]) expect(l).toMatchObject({type: 'rail', motion: {type: 'slide'}});
        const far = of('slides').map(l => Math.hypot(...l.motion!.by)).toSorted((a, b) => a - b);
        expect([far[0], far[1]].map(x => Math.round(x! * 100) / 100)).toEqual([0.48, 0.96]);
        expect(of('slides')[0]!.open).toBe(0.5);
    });
    it('and the file for Sweet Home 3D is written', async () => {
        expect((await sh3dFile(d, new HouseBuilder().build(d))).byteLength).toBeGreaterThan(1000);
    });
});
