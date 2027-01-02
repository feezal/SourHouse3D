// The sloping ground in files, in the 3D view's overlay and for the assistant.
import {describe, expect, it} from 'vitest';
import {HouseBuilder} from '../src/build/house.ts';
import {groundPart} from '../src/build/terrain.ts';
import {groundAt} from '../src/geom/terrain.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {modelGlb} from '../src/io/model-glb.ts';
import {addLandline, addRectangle, addSpot, slopedPlot} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import {contoursOf, fallsOf} from '../src/plan2d/terrain.ts';
import {drape, drapeOf} from '../src/view3d/drape.ts';

const house = () => { const d = structuredClone(emptyHome()); addRectangle(d, d.levels[0]!.id, {x: 0, y: 0, w: 8, h: 8}); return d; };
const sloping = () => { const d = house(); for (const x of slopedPlot(d, {x: 4, y: -4}, {x: 4, y: 16}, 2)) addSpot(d, x.at, x.z); return d; };
const json = (glb: Uint8Array) => { const v = new DataView(glb.buffer, glb.byteOffset); return JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + v.getUint32(12, true)))) as {nodes: {name: string; extras?: {ground?: {elevation: number; terrain?: {node: string; low: number}}}}[]}; };

describe('the sloping ground', () => {
    it('is a node of its own for feezal, whose flat ground stays below it', async () => {
        const d = sloping(), g = json((await feezalGlb(d, new HouseBuilder().build(d))).glb), {ground} = g.nodes.find(n => n.name === 'house')!.extras!;
        expect(g.nodes.some(n => n.name === ground!.terrain!.node)).toBe(true);
        expect(ground!.elevation).toBeCloseTo(ground!.terrain!.low - 0.05, 3);
    });
    it('is in no file of a flat garden', async () => {
        const d = house(), g = json((await feezalGlb(d, new HouseBuilder().build(d))).glb);
        expect(g.nodes.find(n => n.name === 'house')!.extras!.ground).toMatchObject({elevation: -0.15});
        expect(g.nodes.find(n => n.name === 'house')!.extras!.ground!.terrain).toBeUndefined();
        expect(g.nodes.some(n => n.name === 'ground')).toBe(false);
    });
    it('is in a plain GLB, without what is under the house', async () => {
        const d = sloping(), {part} = groundPart(d)!, {positions} = part.mesh;
        for (let i = 0; i < positions.length; i += 3) expect(positions[i]! > 0.01 && positions[i]! < 7.99 && positions[i + 2]! > 0.01 && positions[i + 2]! < 7.99).toBe(false);
        expect(json((await modelGlb(d, new HouseBuilder().build(d))).glb).nodes.some(n => n.name === 'Gelände' || n.name === 'Ground')).toBe(true);
    });
    it('has arrows only where somebody gave heights', () => {
        const g = groundAt(sloping())!, falls = fallsOf(g);
        expect(falls.length).toBeGreaterThan(1);
        for (const f of falls) { expect(f.p.y).toBeLessThan(16.1); expect(f.p.y).toBeGreaterThan(-4.1); }
        expect(contoursOf(g, 0.25).length).toBeGreaterThan(5);
    });
    it('carries the lines of a tool over its edges', () => {
        const d = house();
        addLandline(d, [{x: -3, y: 12, z: -1}, {x: 11, y: 12, z: -1}], false);
        const over = drapeOf(d, d.levels[0]!.id)!, [line] = drape([{type: 'line', points: [{x: 4, y: 9}, {x: 4, y: 16}], style: 'accent'}], over);
        expect(line).toMatchObject({type: 'line'});
        const {points, heights} = line as {points: {y: number}[]; heights: number[]};
        const i = points.findIndex(p => Math.abs(p.y - 12) < 1e-3);
        expect(heights[i]).toBeCloseTo(-1, 4);
    });
});
