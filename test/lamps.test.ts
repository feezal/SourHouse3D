import {Vector3} from 'three';
import {expect, it} from 'vitest';
import {strFromU8, unzipSync} from 'fflate';
import {HouseBuilder} from '../src/build/house.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import {Editor} from '../src/app/editor.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {PointLight} from 'three';
import {itemType} from '../src/catalog/index.ts';
import {Lamps} from '../src/view3d/lamps.ts';

function lit(items: [string, number, number][], quality: 'low' | 'medium' | 'high'): PointLight[] {
    const doc = structuredClone(emptyHome()), levelId = doc.levels[0]!.id;
    items.forEach(([type, x, y], i) => (doc.items[`i${i}`] = {id: `i${i}`, levelId, type, x, y, elevation: 0, rotation: 0, ...itemType(type)!.size, light: {on: true}}));
    const editor = new Editor(undefined, {quality});
    editor.store.load(doc);
    const lamps = new Lamps(editor);
    lamps.setDark(1);
    lamps.place(new Vector3(), () => 0, () => true, true, () => []);
    return (lamps.group.children as PointLight[]).filter(p => p.intensity > 0);
}

it('a tall lamp is a column of light when lights are left, and never takes one from another lamp', () => {
    const alone = lit([['lamp-paper', 0, 0]], 'medium');
    expect(alone).toHaveLength(3);
    expect(new Set(alone.map(p => p.position.y.toFixed(2))).size).toBe(3);
    const three = lit([['lamp-paper', 9, 0], ['lamp-floor', 3, 0], ['lamp-floor', 6, 0]], 'medium');
    expect(three.map(p => Math.round(p.position.x)).toSorted()).toEqual([3, 6, 9]);
    // as bright together as one
    const one = three.find(p => Math.round(p.position.x) === 9)!;
    expect(alone.reduce((s, p) => s + p.intensity, 0)).toBeCloseTo(one.intensity, 5);
    expect(lit([['lamp-paper', 0, 0]], 'low')).toHaveLength(0);
});

it('a tall lamp is not taken together with the lamp beside it', () => {
    const both = lit([['lamp-paper', 0, 0], ['lamp-floor', 0.8, 0]], 'high');
    expect(both).toHaveLength(4);
    expect(both.filter(p => p.position.x > 0.7)).toHaveLength(1);
    expect(both.filter(p => Math.abs(p.position.x) < 0.1)).toHaveLength(3);
});

it('other lamps stay one light each', () => {
    const [a, ...rest] = lit([['lamp-spots', 0, 0]], 'high');
    expect(rest).toHaveLength(0);
    expect(a!.decay).toBe(2);
});

it('the paper lamp glows around its bulbs, which stay inside the paper at any size, and is found by the words one would use', () => {
    const type = itemType('lamp-paper')!;
    for (const size of [type.size, {w: 0.1, d: 0.3, h: 0.3}, {w: 0.6, d: 0.6, h: 2.2}]) {
        for (const shape of ['square', 'round']) {
            const shade = type.build(size, {shape}).find(p => p.slot === 'shade')!, bulbs = shade.bulbs!;
            expect(bulbs.length).toBe(size.h > 1 ? 3 : 2);
            expect(type.light!(size).map(l => l.position)).toEqual(bulbs);
            for (const [x, y, z] of bulbs) {
                expect(Math.hypot(x / size.w, z / size.d)).toBeLessThan(0.3);
                expect(y > 0.03 && y < size.h).toBe(true);
            }
            // a wall tablet draws it too
            expect(shade.mesh.indices.length / 3).toBeLessThanOrEqual(80);
        }
    }
    for (const word of ['stehlampe', 'reispapier', 'papierstehlampe', 'eckig']) expect(type.keywords).toContain(word);
});

it('the paper lamp goes into the exports as a lamp with its three bulbs', async () => {
    const doc = structuredClone(emptyHome()), type = itemType('lamp-paper')!;
    doc.items.l = {id: 'l', levelId: doc.levels[0]!.id, type: type.id, x: 1, y: 1, elevation: 0, rotation: 0, ...type.size, light: {on: true}};
    const model = new HouseBuilder().build(doc);
    const {glb} = await feezalGlb(doc, model), length = new DataView(glb.buffer).getUint32(12, true);
    const {nodes} = JSON.parse(strFromU8(glb.subarray(20, 20 + length))) as {nodes: {extras?: {kind?: string; pieces?: {id: string; kind: string; lightSources: object[]}[]}}[]};
    const lamp = nodes.find(n => n.extras?.kind === 'lights')!.extras!.pieces![0]!;
    expect(lamp).toMatchObject({id: 'l', kind: 'light', catalogId: 'SourHouse3D#lamp-paper'});
    expect(lamp.lightSources).toHaveLength(3);
    expect(strFromU8(unzipSync(await sh3dFile(doc, model))['Home.xml']!).match(/<lightSource /g)).toHaveLength(3);
});

it('a pendant bar has one light in each of its shades', () => {
    const type = itemType('lamp-pendant-row')!;
    for (const count of [2, 3, 5]) {
        const bulbs = type.light!(type.size, {count}).map(l => l.position[0]).toSorted((a, b) => a - b), x = type.build(type.size, {count, shape: 'cone'}).find(p => p.slot === 'bulb')!.mesh.positions;
        expect(bulbs).toHaveLength(count);
        // the outermost shades hang where the outermost lights are
        expect(bulbs[0]).toBeCloseTo(-bulbs.at(-1)!, 6);
        const xs = [...x].filter((_, i) => i % 3 === 0);
        expect(Math.abs(Math.max(...xs) - bulbs.at(-1)!)).toBeLessThan(0.06);
    }
});
