import {writeFileSync} from 'node:fs';
import {describe, expect, it, vi} from 'vitest';
import {BatchedMesh, Matrix4, MeshBasicMaterial, PerspectiveCamera, type Material} from 'three';
import {gardenHouse} from '../dev/garden-house.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {Ages} from '../src/build/ages.ts';
import {HouseBuilder} from '../src/build/house.ts';
import type {Part} from '../src/build/types.ts';
import {aged, grownAfter} from '../src/catalog/plants/ages.ts';
import {choiceOf, formKey, plantForm, type Detail} from '../src/catalog/plants/form.ts';
import {SPECIES, speciesById} from '../src/catalog/plants/species.ts';
import {Planting, detailAt, type Growing} from '../src/view3d/plants.ts';

const DETAILS: Detail[] = ['near', 'middle', 'far'];
const {doc} = gardenHouse(), model = new HouseBuilder().build(doc);
const plants = model.parts.filter(p => p.plant);
/** all that grows, also in hedges and beds */
const standing: {plant: NonNullable<Part['plant']>; at: readonly [number, number, number]; turn: number; finish: Part['finish']}[] = model.parts.flatMap(p => (p.plant
    ? [{plant: p.plant, at: p.node!.position, turn: p.node!.rotationY, finish: p.finish}]
    : p.grove?.plants.map(g => ({plant: {choice: g.choice, size: g.size, slot: p.grove!.slot}, at: g.at, turn: g.turn, finish: p.finish})) ?? []));
const triangles = new Map<string, number>();
const countOf = ({choice, slot}: NonNullable<Part['plant']>, d: Detail): number => {
    const key = `${formKey(choice)}|${slot}|${d}`;
    let n = triangles.get(key);
    if (n === undefined) triangles.set(key, n = (plantForm(choice, d).find(x => x.slot === slot)?.mesh.indices.length ?? 0) / 3);
    return n;
};
function inView(eye: [number, number, number], details: Detail[], limits: number[], fov = 50): number {
    let n = 0;
    for (const {plant, at: [x, y, z]} of standing) {
        const {h, w} = plant.size, high = Math.max(h, w), far = Math.hypot(x - eye[0], y + h / 2 - eye[1], z - eye[2]) - high / 2;
        n += countOf(plant, details[detailAt(high / (2 * Math.tan((fov * Math.PI) / 360)) / Math.max(0.1, far), details.length - 1, limits)]!);
    }
    return n;
}
// in the middle of the garden, at the hedge, from above, and over the whole plot
const EYES: [number, number, number][] = [[0, 1.6, 10], [20, 1.6, 15], [-30, 1.6, -24], [0, 14, 30], [0, 45, 55]];

describe('a garden full of plants', () => {
    it('keeps its number of triangles, with nothing left out behind the camera', () => {
        if (process.env.SHOW) writeFileSync(process.env.SHOW, EYES.map(e => `${e}: ${inView(e, DETAILS, [0.2, 0.06])} weak ${inView(e, ['middle', 'far'], [0.1])}`).join('\n') + `\n${standing.length} pieces`);
        for (const eye of EYES) {
            expect(inView(eye, DETAILS, [0.2, 0.06]), `computer ${eye}`).toBeLessThanOrEqual(600_000);
            expect(inView(eye, ['middle', 'far'], [0.1]), `weak ${eye}`).toBeLessThanOrEqual(180_000);
        }
    });
    const byMaterial = (): Map<Material, Growing[]> => {
        const by = new Map<Material, Growing[]>();
        for (const {plant, at, turn, finish} of standing) {
            const m = plant.slot === 'trunk' ? bark : leaves;
            by.set(m, [...(by.get(m) ?? []), {plant, finish, rev: 1, matrix: new Matrix4().makeRotationY(turn).setPosition(...at)}]);
        }
        return by;
    };
    const bark = new MeshBasicMaterial(), leaves = new MeshBasicMaterial();
    it('is drawn with one call for all leaves and one for each bark; walking through builds nothing, moving one tree touches that one', () => {
        const garden = new Planting(), by = byMaterial(), called = {addGeometry: 0, setMatrixAt: 0, addInstance: 0, setGeometryIdAt: 0};
        for (const k of Object.keys(called) as (keyof typeof called)[]) {
            const real = BatchedMesh.prototype[k] as (...a: unknown[]) => unknown;
            vi.spyOn(BatchedMesh.prototype, k).mockImplementation(function (this: BatchedMesh, ...a: unknown[]) { called[k]++; return real.apply(this, a) as never; });
        }
        garden.arrange(by);
        expect(garden.group.children.length).toBe(2);
        expect(new Set(plants.filter(p => p.plant!.slot === 'trunk').map(p => JSON.stringify(p.finish))).size).toBeLessThan(60);
        Object.assign(called, {addGeometry: 0, setMatrixAt: 0, addInstance: 0, setGeometryIdAt: 0});
        const camera = new PerspectiveCamera(50, 1.6);
        const walk = (ms: number): boolean[] => Array.from({length: 15}, (_, i) => { camera.position.set(i * 4 - 28, 1.6, 9); camera.updateMatrixWorld(); return garden.look(camera, performance.now() + ms).more; });
        // closer forms are grown in small portions while one walks, and only once
        expect(walk(-1)).toContain(true);
        expect(called.addGeometry).toBe(0);
        expect(walk(Infinity)).not.toContain(true);
        expect(called.addGeometry).toBeGreaterThan(20);
        Object.assign(called, {addGeometry: 0, setGeometryIdAt: 0});
        walk(-1);
        expect(called.setGeometryIdAt).toBeGreaterThan(20);
        expect({...called, setGeometryIdAt: 0}).toEqual({addGeometry: 0, setMatrixAt: 0, addInstance: 0, setGeometryIdAt: 0});
        const one = by.get(leaves)![5]!;
        one.matrix.setPosition(3, 0, 12);
        one.rev++;
        garden.arrange(by);
        expect(called.setMatrixAt).toBe(1);
        expect(called.addGeometry).toBe(0);
        vi.restoreAllMocks();
        garden.dispose();
    });
    it('goes to a file for feezal within the budget for furniture and garden', async () => {
        const {stats} = await feezalGlb(doc, model);
        expect(stats.triangles).toBeLessThan(110_000);
    }, 30_000);
});
describe('a garden some years later', () => {
    const birch = speciesById('birch')!, part = (h: number, w: number, more = {}) => ({choice: choiceOf(birch, h, more), slot: 'leaves' as const, size: {w, d: w, h}});
    it('grows fast at first, and ends at the size of its species', () => {
        expect([grownAfter(0), grownAfter(1)]).toEqual([0, 1]);
        for (const s of SPECIES) {
            const p = {choice: choiceOf(s, s.planted[0], {}), slot: 'leaves' as const, size: {w: s.planted[1], d: s.planted[1], h: s.planted[0]}}, [five, ten, grown] = (['five', 'ten', 'grown'] as const).map(a => aged(p, a).size);
            expect(five!.h > p.size.h && ten!.h >= five!.h && grown!.h >= ten!.h, s.id).toBe(true);
            expect(ten!.h - five!.h, s.id).toBeLessThan(five!.h - p.size.h);
            expect([grown!.h, grown!.w], s.id).toEqual([expect.closeTo(s.grown[0], 6), expect.closeTo(s.grown[1], 6)]);
        }
    });
    it('goes on from the size a plant has, and leaves a larger one alone', () => {
        const half = part(10, 4.5), old = part(20, 9);
        expect(aged(half, 'five').size.h).toBeGreaterThan(10);
        expect(aged(half, 'five').size.h).toBeLessThan(18);
        expect(aged(old, 'grown')).toBe(old);
        expect(aged(half, 'planted')).toBe(half);
        // the trunk somebody asked for does not grow longer
        const high = part(3, 1.2, {shape: 'high', trunk: 2});
        expect(aged(high, 'grown').choice.trunk * 18).toBeCloseTo(2, 0);
    });
    it('changes the plants by species and nothing else, and says the same twice', () => {
        const ages = new Ages(), then = ages.of(model.parts, 'ten');
        expect(ages.of(model.parts, 'planted')).toBe(model.parts);
        const others = (list: readonly Part[]) => list.filter(p => !p.plant);
        expect(others(then)).toEqual(others(model.parts));
        const again = new Ages(), a = again.of(model.parts, 'ten'), b = again.of([...model.parts], 'ten');
        expect(a.every((p, i) => p === b[i])).toBe(true);
    });
});
