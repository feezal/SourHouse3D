// A drive that is drawn as a roof belongs to the garden; everything that shelters somebody stays a roof.
import {strFromU8, unzipSync} from 'fflate';
import {Ray, Vector3} from 'three';
import {describe, expect, test} from 'vitest';
import {describe as tell} from '../src/assistant/describe.ts';
import {Refs} from '../src/assistant/refs.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {isGround} from '../src/build/types.ts';
import {groundRoofs} from '../src/geom/ground-roofs.ts';
import {roofCover, roofPreset, roofSurfaces, type RoofKind, type RoofPresetOptions} from '../src/geom/roof.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {area, rad} from '../src/geom/vec.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import {addHouseBlock} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {HomeDoc, Pt, Roof} from '../src/model/types.ts';
import {contentBounds, contentSeen} from '../src/plan2d/plan-bounds.ts';
import {pick} from '../src/plan2d/pick.ts';
import {washPaper} from '../src/plan2d/palette.ts';
import {planScene} from '../src/plan2d/scene.ts';
import {isHouse} from '../src/view3d/scene.ts';
import {Ground} from '../src/view3d/ground.ts';
import {Stroll} from './walk-kit.ts';

const rect = (x: number, y: number, w: number, h: number): Pt[] => [{x, y}, {x: x + w, y}, {x: x + w, y: y + h}, {x, y: y + h}];
/** a house of two storeys, 8 × 10 m, its attic with a knee wall */
const house = (more: (d: HomeDoc, low: string, high: string) => void = () => {}): HomeDoc => {
    const d = emptyHome('t');
    addHouseBlock(d, {x: 0, y: 0, w: 8, h: 10}, {full: 1, knee: 0.75});
    more(d, d.levels[0]!.id, d.levels[1]!.id);
    reconcileRooms(d, emptyHome());
    return d;
};
const roof = (d: HomeDoc, id: string, levelId: string, footprint: Pt[], kind: RoofKind, options: RoofPresetOptions, more: Partial<Roof> = {}): void => {
    d.roofs[id] = {id, levelId, footprint, eave: 0, thickness: 0.05, overhang: 0, overhangGable: 0, covering: {material: 'asphalt', color: '#5a5a5b'}, lining: {material: 'asphalt'}, gutters: false, ...roofPreset(kind, footprint, options), ...more};
};
const RISE = 19.09 * Math.tan(rad(6.869));
/** beside the house, 2.40 × 19.09 m, from the ground at y = 14.09 up to 2.30 m, over soil in steps */
const drive = (d: HomeDoc, low: string): void => {
    roof(d, 'drive', low, rect(-2.4, -5, 2.4, 19.09), 'shed', {eaveEdge: 2, pitch: 6.869});
    for (let i = 0; i < 24; i++) d.zones[`soil${i}`] = {id: `soil${i}`, levelId: low, kind: 'soil', polygon: rect(-2.4, 14.09 - (i + 1) * 19.09 / 24, 2.4, 19.09 / 24), finish: {material: 'soil'}, height: (i + 0.5) / 24 * RISE};
};
const ids = (d: HomeDoc): string[] => [...groundRoofs(d)];

describe('what is ground', () => {
    test('a drive beside the house, whatever lies under it', () => {
        expect(ids(house(drive))).toEqual(['drive']);
        const bare = house(drive);
        bare.zones = {};
        expect(ids(bare)).toEqual(['drive']);
    });
    test('one that begins on a terrace up a slope, and one on the storey above', () => {
        expect(ids(house((d, low) => {
            d.zones['bank'] = {id: 'bank', levelId: low, kind: 'lawn', polygon: rect(-20, -20, 18, 40), finish: {material: 'grass'}, height: 2.4};
            roof(d, 'up', low, rect(-10, -5, 3, 8), 'shed', {eaveEdge: 2, pitch: 10}, {eave: 2.4});
        }))).toEqual(['up']);
        expect(ids(house((d, low, high) => {
            d.zones['bank'] = {id: 'bank', levelId: low, kind: 'lawn', polygon: rect(-20, -20, 18, 40), finish: {material: 'grass'}, height: 2.7};
            roof(d, 'up', high, rect(-10, -5, 3, 8), 'shed', {eaveEdge: 2, pitch: 10});
        }))).toEqual(['up']);
    });
    const stays: [string, Parameters<typeof house>[0]][] = [
        ['a carport', (d, low) => roof(d, 'r', low, rect(-4, 0, 3, 6), 'flat', {}, {eave: 2.3})],
        ['a carport that slopes a little', (d, low) => roof(d, 'r', low, rect(-4, 0, 3, 6), 'shed', {pitch: 5}, {eave: 2.2})],
        ['a carport kept with the storey above', (d, _low, high) => roof(d, 'r', high, rect(-4, 0, 3, 6), 'shed', {pitch: 5})],
        ['a porch', (d, low) => roof(d, 'r', low, rect(2, -1.5, 3, 1.5), 'shed', {eaveEdge: 0, pitch: 12}, {eave: 2.2})],
        ['a pavilion', (d, low) => roof(d, 'r', low, rect(-6, 0, 4, 4), 'pyramid', {pitch: 20}, {eave: 2.1})],
        ['a tent on the lawn', (d, low) => roof(d, 'r', low, rect(-6, 0, 4, 6), 'gable', {pitch: 55})],
        ['a flat roof over an annexe, its eaves on the floor above', (d, _low, high) => {
            addHouseBlock(d, {x: -5, y: 0, w: 5, h: 5}, {full: 1, knee: null, roof: 'none'});
            roof(d, 'r', high, rect(-5, 0, 5, 5), 'shed', {pitch: 5});
        }],
        ['an attic with its eaves on the floor', (d, _low, high) => {
            for (const r of Object.values(d.roofs)) delete d.roofs[r.id];
            roof(d, 'r', high, rect(0, 0, 8, 10), 'gable', {pitch: 18});
        }],
    ];
    test.each(stays)('not %s', (_name, make) => expect(ids(house(make))).toEqual([]));
    test('the answer follows the walls', () => {
        const d = house(drive), walled = structuredClone(d) as HomeDoc;
        roofCover(d, d.levels[0]!.id);
        addHouseBlock(walled, {x: -6, y: 2, w: 5, h: 5}, {full: 1, knee: null, roof: 'none'});
        expect(ids(walled)).toEqual([]);
        // the same roofs with other walls
        const same = {...walled, roofs: d.roofs};
        expect([ids(d), ids(same)]).toEqual([['drive'], []]);
        expect(roofCover(d, d.levels[0]!.id).cells).toHaveLength(0);
        expect(roofCover(same, d.levels[0]!.id).cells.length).toBeGreaterThan(0);
    });
});

test('the eaves of the house over a drive do not cut it, and it covers nothing', () => {
    const d = house((x, low) => {
        drive(x, low);
        for (const r of Object.values(x.roofs)) if (r.id !== 'drive') Object.assign(r, {overhang: 0.6, overhangGable: 0.6});
    });
    const own = roofSurfaces(d).top.filter(f => f.body.owner.id === 'drive');
    expect(own.flatMap(f => f.regions).reduce((s, r) => s + area(r.outer) - r.holes.reduce((q, h) => q + area(h), 0), 0)).toBeCloseTo(2.4 * 19.09, 1);
    expect(roofCover(d, d.levels[0]!.id).at({x: -1, y: 5})).toBeNull();
});

describe('in 3D', () => {
    const doc = house(drive), [low, high] = doc.levels.map(l => l.id) as [string, string];
    const show = (levelId: string, settings: Parameters<Stroll['editor']['set']>[0]) => {
        const {editor, house: scene} = new Stroll(doc, levelId);
        editor.set({camera: 'orbit', ...settings});
        const settle = () => { scene.sync(); scene.applyVisibility(); for (let i = 0; i < 3; i++) scene.animate(1, true); };
        settle();
        const from = (x: number, z: number) => scene.pick(new Ray(new Vector3(x, 30, z), new Vector3(0, -1, 0)))?.ref;
        return {editor, scene, settle, from};
    };
    test.each([
        ['the lowest storey', low, {levels: 'current'}], ['the one above', high, {levels: 'current'}], ['cut open', low, {levels: 'current', wallView: 'cut'}],
        ['no roofs', low, {levels: 'all', showRoof: false}], ['fanned out', low, {levels: 'exploded'}], ['the whole house', low, {levels: 'all'}],
    ] as const)('its surface is there: %s', (_name, levelId, settings) => {
        expect(show(levelId, settings).from(-1.2, 5)).toMatchObject({kind: 'roof', id: 'drive'});
    });
    test('the real roof still gives way, also with the drive selected', () => {
        const v = show(high, {levels: 'current'});
        expect(v.from(3, 5)!.kind).not.toBe('roof');
        v.editor.store.select([{kind: 'roof', id: 'drive'}]);
        v.settle();
        expect(v.from(3, 5)!.kind).not.toBe('roof');
        v.editor.store.select([{kind: 'roof', id: Object.keys(doc.roofs).find(id => id !== 'drive')!}]);
        v.settle();
        expect(v.from(3, 5)!.kind).toBe('roof');
    });
    test('the picture is made for the house, with the garden for all of it', () => {
        const {scene} = show(low, {levels: 'all'}), least = (plot: boolean) => Math.min(...scene.outline(plot).map(p => p.x));
        expect(least(false)).toBeGreaterThan(-1);
        expect(least(true)).toBeCloseTo(-2.4, 1);
        expect(scene.core().min.x).toBeGreaterThan(-1);
        const parts = new HouseBuilder().build(doc).parts.filter(p => p.ref.id === 'drive');
        expect(parts.length).toBeGreaterThan(1);
        for (const p of parts) expect([isGround(p), isHouse(p)]).toEqual([true, false]);
    });
    test('one walks up on it', () => {
        const ground = new Ground(doc, new HouseBuilder().build(doc).parts);
        let y = 0;
        for (let z = 14; z > -4.9; z -= 0.1) y = ground.at(-1.2, z, y)?.y ?? NaN;
        expect(y).toBeCloseTo(RISE - 0.1 * Math.tan(rad(6.869)) + 0.05, 1);
    });
});

describe('on the plan', () => {
    const doc = house(drive), low = doc.levels[0]!.id, o = {furniture: true, below: true, floors: true, dimensions: false, wash: washPaper};
    test('a surface with an arrow, also without the roofs; no dashes', () => {
        for (const roofs of [true, false]) {
            const s = planScene(doc, low, {...o, roof: roofs}), own = s.nodes.find(x => x.key === 'roof:drive')!;
            expect(own.layer).toBe('zone');
            // over the soil it was heaped up from
            expect(s.nodes.indexOf(own)).toBeGreaterThan(s.nodes.findIndex(x => x.key === 'zone:soil23'));
            expect(s.nodes.some(x => x.key === 'roof')).toBe(false);
            expect(s.texts.find(x => x.key.startsWith('ramp:'))!.lines[0]!.text).toBe('6.9°');
        }
        expect(planScene(doc, low, {...o, roof: true, garden: false}).nodes.some(x => x.key === 'roof:drive')).toBe(false);
        expect(planScene(doc, doc.levels[1]!.id, {...o, roof: true}).nodes.some(x => x.key === 'roof-below')).toBe(false);
    });
    test('it is taken by its area, before the soil', () => {
        for (const roofs of [true, false]) expect(pick(doc, low, {x: -1.2, y: 5}, {tolerance: 0.1, furniture: true, roof: roofs, selection: []})).toEqual({kind: 'roof', id: 'drive'});
    });
    test('the page is fitted to the house, with the garden to all of it', () => {
        expect(contentBounds(doc, low)!.minX).toBeCloseTo(0, 1);
        expect(Math.min(...contentSeen(doc, low, false, true)!.plot.map(s => s.p.x))).toBeCloseTo(-2.4);
    });
});

describe('in the exports', () => {
    test('feezal gets a surface of the garden, no roof', async () => {
        const doc = house(drive), {glb} = await feezalGlb(doc, new HouseBuilder().build(doc));
        const {nodes} = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + new DataView(glb.buffer).getUint32(12, true)))) as {nodes: {extras?: {kind: string; pieces?: Record<string, unknown>[]}}[]};
        const at = nodes.find(n => n.extras?.pieces?.some(p => p['id'] === 'drive'))!.extras!, piece = at.pieces!.find(p => p['id'] === 'drive')!;
        expect(at.kind).toBe('outdoor');
        expect(piece).toMatchObject({zone: 'paving', catalogId: 'SourHouse3D#zone-paving', room: null});
        for (const key of ['roof', 'eave', 'color']) expect(piece).not.toHaveProperty(key);
        expect(nodes.flatMap(n => n.extras?.pieces ?? []).filter(p => p['roof'])).toHaveLength(1);
    });
    test('Sweet Home 3D gets a piece that is not called a roof', async () => {
        const doc = house(drive), xml = strFromU8(unzipSync(await sh3dFile(doc, new HouseBuilder().build(doc), async () => ({bytes: new Uint8Array(8), mime: 'image/png'})))['Home.xml']!);
        const own = /<pieceOfFurniture id='drive'[^>]*>/.exec(xml.replaceAll('"', "'"))![0];
        expect(own).toContain('#zone-paving');
        expect(own).not.toMatch(/dach|roof/i);
    });
});

test('the assistant is told what it is', () => {
    const text = tell(house(drive), new Refs());
    expect(text.split('\n').filter(l => l.startsWith('Roof ') && l.includes('drive or ramp'))).toHaveLength(1);
});
