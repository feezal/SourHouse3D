// The roof switched off: only what slopes goes, the fronts, cheeks and windows of the dormers stay with their storey.
import {Box3, Ray, Vector3, type Material, type Mesh} from 'three';
import {describe, expect, it} from 'vitest';
import type {Settings} from '../src/app/editor.ts';
import type {Part} from '../src/build/types.ts';
import {dormerPlace} from '../src/geom/dormer-place.ts';
import type {HomeDoc, Id, Wall} from '../src/model/types.ts';
import {furnish, hips, house, tall} from './lids-kit.ts';
import {Stroll} from './walk-kit.ts';

function show(doc: HomeDoc, level: number, settings: Partial<Settings>, eye = new Vector3(5, 0, 45)) {
    const {editor, house: scene} = new Stroll(doc, doc.levels[level]!.id);
    editor.set({camera: 'orbit', levels: 'current', wallView: 'full', showRoof: false, ...settings});
    const settle = (): void => { scene.sync(); scene.applyVisibility(); for (let i = 0; i < 4; i++) { scene.aimWalls(eye); scene.animate(0.02, true); } scene.root.updateMatrixWorld(true); };
    settle();
    const names = (id: Id): string[] => scene.meshesOf({kind: 'dormer', id}).map(m => m.name.slice(`dormer:${id}:`.length));
    const top = (m: Mesh): number => { m.geometry.computeBoundingBox(); return m.geometry.boundingBox!.isEmpty() ? -Infinity : m.geometry.boundingBox!.max.y + m.matrixWorld.elements[13]!; };
    const high = (id: Id): number => Math.max(...scene.meshesOf({kind: 'dormer', id}).filter(m => /r-/.test(m.name)).map(top));
    return {editor, scene, settle, names, high};
}
const rooflike = /:?r-(?!walls|inside)/;

describe('the roof switched off', () => {
    it('leaves front, cheeks and window of a dormer, seen from both sides, and nothing that slopes', () => {
        const doc = furnish(house()), {scene, names} = show(doc, 1, {});
        for (const id of ['d1', 'd2']) {
            expect(names(id)).toEqual(expect.arrayContaining(['r-walls', 'r-inside']));
            expect(names(id).some(n => n.includes('glass'))).toBe(true);
            expect(names(id).filter(n => rooflike.test(n))).toEqual([]);
        }
        expect(scene.meshesOf({kind: 'roof', id: 'main'})).toEqual([]);
        expect(scene.meshesOf({kind: 'roofWindow', id: 'rw'})).toEqual([]);
        // solid at once, they throw shadows and can be taken
        for (const m of scene.meshesOf({kind: 'dormer', id: 'd1'}).filter(x => /r-/.test(x.name))) expect(m.castShadow).toBe(true);
        const {a, b} = dormerPlace(doc, 'd1')!, y = doc.levels[1]!.elevation + 1.6;
        const hit = scene.pick(new Ray(new Vector3((a.x + b.x) / 2, y, 30), new Vector3(0, 0, -1)));
        expect(hit?.ref).toMatchObject({kind: 'dormerWindow'});
        // where the roof only gives way, the lining of a dormer goes with it
        expect(show(furnish(house({attic: false})), 1, {showRoof: true}).names('d1')).not.toContain('r-inside');
    });
    it('is as it was with the whole house, and for whoever walks', () => {
        const doc = furnish(house()), {names, editor, scene, settle} = show(doc, 1, {});
        editor.set({camera: 'walk'});
        settle();
        expect(names('d1').some(n => rooflike.test(n))).toBe(true);
        expect(scene.meshesOf({kind: 'roof', id: 'main'}).length).toBeGreaterThan(0);
    });
    it('a storey below does not show them, the attic above does', () => {
        const doc = furnish(house());
        expect(show(doc, 0, {}).names('d1')).toEqual([]);
        expect(show(doc, 2, {}).names('d1')).toContain('r-walls');
    });
    it('lifted apart they stand at their storey, with the roof on and off', () => {
        const doc = furnish(house()), {scene, editor, settle, names} = show(doc, 1, {levels: 'exploded'});
        const low = (): number => scene.bounds([{kind: 'dormer', id: 'd1'}]).min.y;
        const off = low();
        expect(scene.liftOf({kind: 'dormer', id: 'd1'})).toBeCloseTo(3.6, 6);
        expect(scene.liftOf({kind: 'dormerWindow', id: 'd1:w1'})).toBeCloseTo(3.6, 6);
        // the point of its gable is over the attic's floor and goes with that, as it does with the roof on
        expect(names('d1').filter(n => n.startsWith('r-walls')).sort()).toEqual(['r-walls', 'r-walls:cut:0:top', 'r-walls:cut:0:under', 'r-walls@attic']);
        editor.set({showRoof: true});
        settle();
        expect(low()).toBeCloseTo(off, 3);
        editor.set({showRoof: false, levels: 'all'});
        settle();
        expect(off - low()).toBeCloseTo(3.6, 6);
    });
    it('ends at the floor of the storey above, closed, as long as that is not shown', () => {
        const doc = furnish(house()), attic = doc.levels[2]!, y = attic.elevation - attic.slab, {scene, editor, settle, names, high} = show(doc, 1, {}), all = show(doc, 1, {levels: 'all'});
        expect(all.high('d1')).toBeGreaterThan(y + 0.5);
        expect(high('d1')).toBeCloseTo(y, 4);
        // beside the window, which is never cut
        const {a, b} = dormerPlace(doc, 'd1')!, hit = scene.pick(new Ray(new Vector3(a.x + (b.x - a.x) * 0.04, 30, a.y), new Vector3(0, -1, 0)));
        expect(hit?.point.y).toBeCloseTo(y, 4);
        expect(hit?.ref).toMatchObject({kind: 'dormer', id: 'd1'});
        // the attic chosen it is whole, of the very forms of the model
        editor.store.setLevel('attic');
        settle();
        expect(high('d1')).toBeCloseTo(all.high('d1'), 6);
        expect(names('d1').some(n => n.includes('cut'))).toBe(false);
        editor.store.setLevel(doc.levels[1]!.id);
        settle();
        expect(high('d1')).toBeCloseTo(y, 4);
        editor.set({showRoof: true, levels: 'all'});
        settle();
        expect(names('d1').some(n => n.includes('cut'))).toBe(false);
        // nothing over it, nothing cut
        const plain = furnish(house({attic: false}));
        expect(show(plain, 1, {}).high('d1')).toBeCloseTo(show(plain, 1, {levels: 'all'}).high('d1'), 6);
    });
    it('does with the outer wall under it what that does', () => {
        const doc = furnish(house()), floor = doc.levels[1]!.elevation, near = new Vector3(5, 25, 30), far = new Vector3(5, 25, -20);
        const wall = dormerPlace(doc, 'd1')!.wallId!;
        expect(doc.walls[wall]!.a.y).toBeGreaterThan(8);
        const cut = show(doc, 1, {wallView: 'cut'});
        expect(cut.high('d1')).toBeCloseTo(floor + 1.2, 3);
        // nothing of a front hangs over a wall that has given way
        expect(show(doc, 1, {wallView: 'auto'}, near).high('d1')).toBeLessThan(floor + 0.21);
        const back = show(doc, 1, {wallView: 'auto'}, far), full = show(doc, 1, {});
        expect(back.high('d1')).toBeCloseTo(full.high('d1'), 3);
        cut.editor.set({wallView: 'full'});
        cut.settle();
        expect(cut.high('d1')).toBeCloseTo(full.high('d1'), 3);
        cut.editor.set({wallView: 'cut'});
        cut.settle();
        cut.editor.set({showRoof: true});
        cut.settle();
        expect(cut.high('d1')).toBeGreaterThan(floor + 1.3);
    });
    it('a cut front is closed on top', () => {
        // a low knee wall: the cheeks reach further back at the height of the cut
        const doc = furnish(house({knee: 0.3})), {scene} = show(doc, 1, {wallView: 'cut'}), {a, b, wallId} = dormerPlace(doc, 'd1')!;
        const cap = scene.meshesOf({kind: 'wall', id: wallId!}).find(m => !m.userData.entry)!, down = new Vector3(0, -1, 0);
        // the front beside the window, and both cheeks behind it
        for (const [t, back] of [[0.02, 0.07], [0.98, 0.07], [0.03, 0.3], [0.97, 0.3]] as const) {
            const hit = scene.pick(new Ray(new Vector3(a.x + (b.x - a.x) * t, 30, a.y + 0.07 - back), down));
            expect(hit?.point.y, `${t} ${back}`).toBeCloseTo(doc.levels[1]!.elevation + 1.2, 3);
        }
        expect(cap).toBeDefined();
    });
});

describe('walls that go up past the next floor', () => {
    const gables = (doc: HomeDoc): Wall[] => Object.values(doc.walls).filter(w => w.levelId === doc.levels[1]!.id && w.a.x === w.b.x);
    const down = (scene: ReturnType<typeof show>['scene'], w: Wall, from: number): number | undefined => scene.pick(new Ray(new Vector3(w.a.x + 0.03, from, (w.a.y + w.b.y) / 2 + 0.3), new Vector3(0, -1, 0)), 1000, p => p.ref.kind === 'wall')?.point.y;
    const high = (scene: ReturnType<typeof show>['scene'], w: Wall): number => Math.max(...scene.meshesOf({kind: 'wall', id: w.id}).map(m => new Box3().setFromObject(m).max.y));
    it('are closed where they are cut, lifted apart with the roof and without', () => {
        const doc = furnish(house()), attic = doc.levels[2]!, y = attic.elevation - attic.slab;
        expect(gables(doc).length).toBe(2);
        for (const showRoof of [true, false, 'sheer'] as const) {
            const {scene} = show(doc, 1, {showRoof, levels: 'exploded'});
            // from just under the upper piece, and up against that
            for (const w of gables(doc)) {
                expect(down(scene, w, y + 7.1)).toBeCloseTo(y + 3.6, 4);
                expect(scene.pick(new Ray(new Vector3(w.a.x + 0.03, y + 3.7, (w.a.y + w.b.y) / 2 + 0.3), new Vector3(0, 1, 0)), 1000, p => p.ref.kind === 'wall')?.point.y).toBeCloseTo(y + 7.2, 4);
            }
        }
    });
    it('end at the floor of the storey above, closed, as long as that is not shown', () => {
        const doc = furnish(house()), attic = doc.levels[2]!, y = attic.elevation - attic.slab, {scene, editor, settle} = show(doc, 1, {});
        for (const w of gables(doc)) {
            expect(high(scene, w)).toBeCloseTo(y, 4);
            expect(down(scene, w, 40)).toBeCloseTo(y, 4);
        }
        for (const change of [{levels: 'all'}, {showRoof: true}] as const) {
            editor.set(change);
            settle();
            for (const w of gables(doc)) expect(high(scene, w)).toBeGreaterThan(y + 1);
        }
        const top = show(doc, 2, {}), open = furnish(house({attic: false}));
        for (const w of gables(doc)) expect(high(top.scene, w)).toBeGreaterThan(y + 1);
        // no storey above, nothing to end at
        const alone = show(open, 1, {});
        for (const w of gables(open)) expect(high(alone.scene, w)).toBeGreaterThan(y + 1);
    });
    it('also those that end just over that floor or in the slab', () => {
        const doc = hips(), attic = doc.levels[2]!, y = attic.elevation - attic.slab, up = Object.values(doc.walls).filter(w => w.levelId === doc.levels[1]!.id), tops = (levels: 'current' | 'all'): number[] => { const {scene} = show(doc, 1, {levels}); return up.map(w => high(scene, w)); };
        const whole = tops('all');
        expect(whole.some(t => t > y + 0.25 && t < y + 0.3)).toBe(true);
        tops('current').forEach((t, i) => expect(t).toBeCloseTo(Math.min(whole[i]!, y), 4));
    });
    it('give way and are cut at 1.2 m as ever', () => {
        const doc = furnish(house()), {scene} = show(doc, 1, {wallView: 'cut'}), at = doc.levels[1]!.elevation + 1.2;
        for (const w of gables(doc)) expect(high(scene, w)).toBeCloseTo(at, 2);
    });
});

describe('the roof shown, one storey chosen', () => {
    type Scene = ReturnType<typeof show>['scene'];
    const slopes = (scene: Scene): Mesh[] => scene.meshesOf({kind: 'roof', id: 'main'}).filter(m => m.name.includes(':r-face'));
    const solid = (scene: Scene): number[] => [...new Set(slopes(scene).map(m => (m.material as Material).opacity))];
    const drawn = (scene: Scene, doc: HomeDoc, lift: number): string[] => [...Object.keys(doc.roofs).map(id => ({kind: 'roof' as const, id})), ...Object.keys(doc.dormers).map(id => ({kind: 'dormer' as const, id})), ...Object.keys(doc.roofWindows).map(id => ({kind: 'roofWindow' as const, id})), {kind: 'item' as const, id: 'stack'}]
        .flatMap(ref => scene.meshesOf(ref)).filter(m => Math.abs(m.matrixWorld.elements[13]! - lift) < 1e-6 || m.name.includes('glass'))
        .map(m => `${m.name} ${(new Box3().setFromObject(m).max.y - lift).toFixed(3)}`).sort();
    it.each([['gable', () => furnish(house())], ['hip', hips]] as const)('has the piece that stays with it when the storeys are lifted, solid and closed: %s', (_, make) => {
        const doc = make(), attic = doc.levels[2]!, y = attic.elevation - attic.slab, one = show(doc, 1, {showRoof: true}), apart = show(doc, 1, {showRoof: true, levels: 'exploded'});
        expect(drawn(one.scene, doc, 0).length).toBeGreaterThan(5);
        expect(drawn(one.scene, doc, 0)).toEqual(drawn(apart.scene, doc, 3.6));
        expect(solid(one.scene)).toEqual([1]);
        expect(slopes(one.scene).every(m => m.castShadow)).toBe(true);
        for (const id of Object.keys(doc.dormers)) expect(new Box3().setFromObject(one.scene.meshesOf({kind: 'dormer', id})[0]!).max.y).toBeLessThan(y + 0.1);
        expect(one.scene.meshesOf({kind: 'roof', id: 'main'}).filter(m => m.name.includes(':r-cut')).length).toBeGreaterThan(0);
        expect(one.scene.bounds([{kind: 'roof', id: 'main'}]).max.y).toBeCloseTo(y, 3);
        one.editor.set({levels: 'all'});
        one.settle();
        expect(one.scene.bounds([{kind: 'roof', id: 'main'}]).max.y).toBeGreaterThan(y + 1);
        expect(slopes(one.scene).every(m => one.scene.model!.parts.includes((m.userData.entry as {part: Part}).part))).toBe(true);
    });
    it('is open above: a ray meets what is in the room, and nothing of what stands on the upper piece is there', () => {
        const {scene} = show(furnish(house()), 1, {showRoof: true});
        expect(scene.pick(new Ray(new Vector3(5, 60, 2), new Vector3(0, -1, 0)))?.ref).toMatchObject({kind: 'item', id: 'sofa'});
        expect(scene.meshesOf({kind: 'item', id: 'stack'})).toEqual([]);
    });
    it('stays so with a tool or something in the room in hand, and with the roof itself selected', () => {
        const doc = furnish(house()), {scene, editor, settle} = show(doc, 1, {showRoof: true}), y = doc.levels[2]!.elevation - doc.levels[2]!.slab;
        for (const ref of [{kind: 'item', id: 'sofa'}, {kind: 'roof', id: 'main'}] as const) {
            editor.store.select([ref]);
            settle();
            expect(solid(scene)).toEqual([1]);
            expect(scene.bounds([{kind: 'roof', id: 'main'}]).max.y).toBeCloseTo(y, 3);
        }
    });
    it('the attic is seen with the whole roof, which gives way for what is selected in it', () => {
        const doc = furnish(house()), {scene, editor, settle} = show(doc, 2, {showRoof: true}), wall = Object.values(doc.walls).find(w => w.levelId === 'attic')!;
        expect(solid(scene)).toEqual([1]);
        expect(scene.bounds([{kind: 'roof', id: 'main'}]).max.y).toBeGreaterThan(doc.levels[2]!.elevation + 1);
        editor.store.select([{kind: 'wall', id: wall.id}]);
        settle();
        expect(solid(scene)[0]).toBeCloseTo(0.06, 3);
        editor.store.select([]);
        settle();
        expect(solid(scene)).toEqual([1]);
    });
    it('a roof with no other storey under it gives way as ever', () => {
        const {scene} = show(furnish(house({attic: false})), 1, {showRoof: true});
        expect(solid(scene)[0]).toBeCloseTo(0.06, 3);
    });
});

describe('the roof see-through', () => {
    const edges = (scene: ReturnType<typeof show>['scene'], id = 'main'): Mesh[] => scene.meshesOf({kind: 'roof', id}).filter(m => m.name.includes(':r-edges'));
    it('keeps the tiles as a tint and draws their edges; boards, linings and what lies on it are gone', () => {
        const doc = furnish(house()), {scene, names} = show(doc, 1, {showRoof: 'sheer', levels: 'all'}), kinds = scene.meshesOf({kind: 'roof', id: 'main'}).map(m => m.name.replace(/^roof:main:r-/, '').replace(/:.*/, ''));
        expect(new Set(kinds)).toEqual(new Set(['face', 'edges']));
        for (const m of scene.meshesOf({kind: 'roof', id: 'main'})) {
            expect(m.castShadow).toBe(false);
            if (m.name.includes('r-face')) expect((m.material as Material).opacity).toBeCloseTo(0.16, 2);
        }
        expect(names('d1')).toEqual(expect.arrayContaining(['r-walls', 'r-inside', 'r-edges']));
        expect(scene.meshesOf({kind: 'item', id: 'stack'})).toEqual([]);
        expect(scene.meshesOf({kind: 'roofWindow', id: 'rw'}).length).toBeGreaterThan(0);
    });
    it('a ray goes through it to what is in the room, its edges and the dormers can be taken', () => {
        const doc = furnish(house()), {scene} = show(doc, 1, {showRoof: 'sheer', levels: 'all'}), down = (x: number, z: number) => scene.pick(new Ray(new Vector3(x, 60, z), new Vector3(0, -1, 0)));
        expect(down(5, 2)?.ref).toMatchObject({kind: 'item', id: 'sofa'});
        expect(down(5, 4.5)?.ref).toMatchObject({kind: 'roof', id: 'main'});
        const {a, b} = dormerPlace(doc, 'd1')!;
        expect(scene.pick(new Ray(new Vector3((a.x + b.x) / 2, doc.levels[1]!.elevation + 1.6, 30), new Vector3(0, 0, -1)))?.ref).toMatchObject({kind: 'dormerWindow'});
        expect(scene.lidAt(new Ray(new Vector3(5, 60, 2), new Vector3(0, -1, 0)))).toBe(0);
    });
    it('ends at the floor of a storey that is not shown, with an edge there; lifted apart each piece has its own', () => {
        const doc = furnish(house()), attic = doc.levels[2]!, y = attic.elevation - attic.slab, one = show(doc, 1, {showRoof: 'sheer'});
        expect(one.scene.bounds([{kind: 'roof', id: 'main'}]).max.y).toBeCloseTo(y, 1);
        expect(one.high('d1')).toBeCloseTo(y, 1);
        expect(one.scene.endOf({kind: 'roof', id: 'main'})).toBeCloseTo(y, 6);
        one.editor.set({levels: 'exploded'});
        one.settle();
        for (const m of one.scene.meshesOf({kind: 'roof', id: 'main'}).filter(x => x.name.includes('r-face'))) expect((m.material as Material).opacity).toBeCloseTo(0.16, 2);
        const at = edges(one.scene).map(m => Math.round(m.matrixWorld.elements[13]! * 10) / 10);
        expect(new Set(at)).toEqual(new Set([3.6, 7.2]));
        expect(one.scene.meshesOf({kind: 'roof', id: 'main'}).some(m => m.name.includes('r-cut'))).toBe(false);
        one.editor.set({levels: 'all', showRoof: true});
        one.settle();
        expect(edges(one.scene)).toEqual([]);
        expect(one.scene.meshesOf({kind: 'roof', id: 'main'}).every(m => m.castShadow)).toBe(true);
    });
    it('the walls under it give way or are cut as without it', () => {
        const doc = furnish(house()), {high} = show(doc, 1, {showRoof: 'sheer', wallView: 'cut'});
        expect(high('d1')).toBeGreaterThan(0);
        const {scene} = show(doc, 1, {showRoof: 'sheer', wallView: 'cut'}), wall = scene.meshesOf({kind: 'wall', id: dormerPlace(doc, 'd1')!.wallId!});
        expect(Math.max(...wall.map(m => new Box3().setFromObject(m).max.y))).toBeLessThan(doc.levels[1]!.elevation + 1.21);
    });
});

describe('where a dormer stands', () => {
    it('at the storey its window looks out of, also when the roof is kept with a lower one', () => {
        const doc = furnish(house());
        expect(dormerPlace(doc, 'd1')!.levelId).toBe(doc.levels[1]!.id);
        // set far up it is the attic's; there is no wall under it there, and it is cut all the same
        doc.dormers = {...doc.dormers, d1: {...doc.dormers.d1!, setback: 2.6, eave: 4.4}};
        const place = dormerPlace(doc, 'd1')!;
        expect(place.levelId).toBe('attic');
        expect(show(doc, 1, {}).names('d1')).toEqual([]);
        const {names, high} = show(doc, 2, {wallView: 'cut'});
        expect(names('d1')).toContain('r-walls');
        expect(high('d1')).toBeCloseTo(doc.levels[2]!.elevation + 1.2, 3);
        expect(dormerPlace(furnish(tall()), 'd1')!.levelId).not.toBe('attic');
    });
});
