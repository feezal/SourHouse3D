// Walls in the way: the steps in which they sink, before which rooms they do, and that whoever looks for a view of a room reckons with the same.
import {Box3, Vector3} from 'three';
import {describe, expect, it} from 'vitest';
import type {Settings} from '../src/app/editor.ts';
import {pt} from '../src/geom/vec.ts';
import {addWallChain} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {HomeDoc, Id, Item, Room} from '../src/model/types.ts';
import {nextWalls} from '../src/ui/actions.ts';
import {hides, overviewOf, remains} from '../src/view3d/overview.ts';
import {Stroll} from './walk-kit.ts';

const NEAR = new Vector3(5, 14, 22);

function show(doc: HomeDoc, settings: Partial<Settings>, eye = NEAR) {
    const {editor, house: scene} = new Stroll(doc, doc.levels[0]!.id);
    const settle = (): void => { scene.sync(); scene.applyVisibility(); for (let i = 0; i < 4; i++) { scene.aimWalls(eye); scene.animate(0.02, true); } scene.root.updateMatrixWorld(true); };
    editor.set({camera: 'orbit', levels: 'current', showRoof: false, ...settings});
    settle();
    const top = (id: Id): number => Math.max(...scene.meshesOf({kind: 'wall', id}).map(m => new Box3().setFromObject(m).max.y));
    return {editor, scene, settle, top};
}
/** 10 × 8 m, a wall across the middle; the south wall is `south`, the one in the middle `mid` */
function box(): HomeDoc {
    const doc = emptyHome(), l = doc.levels[0]!.id;
    addWallChain(doc, l, [pt(0, 0), pt(10, 0), pt(10, 8), pt(0, 8), pt(0, 0)]);
    addWallChain(doc, l, [pt(0, 4), pt(10, 4)]);
    return doc;
}
const wallAt = (doc: HomeDoc, y: number): Id => Object.values(doc.walls).find(w => Math.abs(w.a.y - y) < 0.01 && Math.abs(w.b.y - y) < 0.01)!.id;
const drawn = (doc: HomeDoc, id: Id, x: number, y: number, w: number, h: number, more: Partial<Room> = {}): void => {
    doc.rooms[id] = {id, levelId: doc.levels[0]!.id, name: id, polygon: [pt(x, y), pt(x + w, y), pt(x + w, y + h), pt(x, y + h)], auto: false, floor: {material: 'x'}, ceiling: {material: 'x'}, ...more};
};

describe('the steps', () => {
    it('go round, and out of the cut into them', () => {
        expect((['full', 'half', 'auto', 'cut'] as const).map(nextWalls)).toEqual(['half', 'auto', 'full', 'full']);
    });
    it('leave of a wall in the way 1.2 m or 0.2 m, of the others everything', () => {
        expect((['full', 'half', 'auto', 'cut'] as const).map(v => [remains(v, true), remains(v, false)])).toEqual([[Infinity, Infinity], [1.2, Infinity], [0.2, Infinity], [1.2, 1.2]]);
    });
    it('are what the scene shows, one after the other', () => {
        const doc = box(), {editor, settle, top} = show(doc, {wallView: 'full'}), south = wallAt(doc, 8), mid = wallAt(doc, 4), north = wallAt(doc, 0);
        const all = (): number[] => [south, mid, north].map(id => Math.round(top(id) * 100) / 100);
        for (const [wallView, want] of [['full', [2.5, 2.5, 2.5]], ['half', [1.2, 1.2, 2.5]], ['auto', [0.2, 0.2, 2.5]], ['cut', [1.2, 1.2, 1.2]], ['half', [1.2, 1.2, 2.5]]] as const) {
            editor.set({wallView});
            settle();
            expect(all(), wallView).toEqual(want);
        }
    });
});

describe('rooms drawn by hand', () => {
    /** the west wall is missing, so nothing is found between the walls */
    const open = (): HomeDoc => {
        const doc = box();
        for (const w of Object.values(doc.walls)) if (w.a.x < 0.01 && w.b.x < 0.01) delete doc.walls[w.id];
        doc.rooms = {};
        return doc;
    };
    it('let the walls before them give way like the others', () => {
        const doc = open();
        drawn(doc, 'cellar', 0.1, 4.1, 9.8, 3.8, {livingArea: true});
        const {top, scene} = show(doc, {wallView: 'auto'});
        expect(Object.values(doc.rooms).some(r => r.auto)).toBe(false);
        expect(top(wallAt(doc, 8))).toBeCloseTo(0.2, 3);
        // behind this one there is none
        expect(top(wallAt(doc, 4))).toBeCloseTo(2.5, 1);
        expect(scene.sight('cellar')!.walls.some(w => w.beside?.left || w.beside?.right)).toBe(true);
    });
    it('are indoors when the house stands over them, also where the walls do not quite meet and nobody said so; beside it they are not', () => {
        for (const [x, want] of [[0, 0.2], [20, 2.5]] as const) {
            const doc = open(), l = doc.levels[0]!, up = {...l, id: 'up', name: 'up', elevation: l.elevation + 2.75};
            doc.levels.push(up);
            addWallChain(doc, up.id, [pt(x, 0), pt(x + 10, 0), pt(x + 10, 8), pt(x, 8), pt(x, 0)]);
            drawn(doc, 'cellar', 0.1, 4.1, 9.8, 3.8);
            expect(show(doc, {wallView: 'auto'}).top(wallAt(doc, 8)), String(x)).toBeCloseTo(want, 1);
        }
    });
    it('do not when they are a terrace, or hidden', () => {
        const terrace = box();
        drawn(terrace, 'terrace', 0, -4, 10, 3.8);
        // from the north one looks over the terrace into the house, from the south nothing is behind the north wall but the terrace
        expect(show(terrace, {wallView: 'auto'}).top(wallAt(terrace, 0))).toBeCloseTo(2.5, 1);
        const hidden = open();
        drawn(hidden, 'cellar', 0.1, 4.1, 9.8, 3.8, {livingArea: true, hidden: true});
        expect(show(hidden, {wallView: 'auto'}).top(wallAt(hidden, 8))).toBeCloseTo(2.5, 1);
    });
});

describe('the look for a view', () => {
    it('reckons with walls as high as they are drawn, in every step', () => {
        const doc = box(), hung = Object.values(doc.walls).find(w => w.id === wallAt(doc, 4))!;
        // one that begins 0.6 m over the floor: half lowered there is something left of it, fully lowered nothing
        hung.base = 0.6;
        for (const wallView of ['full', 'half', 'auto', 'cut'] as const) for (const eye of [NEAR, new Vector3(-9, 12, -3)]) {
            const {editor, scene, top} = show(doc, {wallView}, eye), room = Object.values(editor.store.doc.rooms)[0]!, sight = scene.sight(room.id)!;
            for (const w of sight.walls) {
                const wall = Object.values(doc.walls).find(x => x.a.x === w.a.x && x.a.y === w.a.y && x.b.x === w.b.x && x.b.y === w.b.y)!, away = !!w.beside && hides(w, () => w.beside!, w.top, eye, false), said = away ? w.low : w.stands, is = top(wall.id);
                if (said <= w.z0) expect(is === -Infinity || is <= w.z0 + 1e-3, `${wallView} ${wall.id}`).toBe(true);
                else expect(is, `${wallView} ${wall.id}`).toBeCloseTo(said, 3);
            }
        }
    });
    it('finds a good one with walls half down, a little steeper at most', () => {
        const lens = {tan: Math.tan(19 * Math.PI / 180), aspect: 1.6, free: {left: -1, right: 1, bottom: -1, top: 1}};
        for (const wallView of ['auto', 'half'] as const) {
            const {editor, scene} = show(box(), {wallView});
            for (const r of Object.values(editor.store.doc.rooms)) expect(overviewOf(scene.sight(r.id)!, lens, 0).seen, wallView).toBeGreaterThan(0.85);
        }
    });
});

describe('what hangs on a wall that is half down', () => {
    it('goes when most of it would hang in the air, and stays while it is selected', () => {
        const doc = box(), levelId = doc.levels[0]!.id;
        const put = (id: Id, x: number, elevation: number, h: number): void => { doc.items[id] = {id, type: 'picture', levelId, x, y: 7.86, w: 0.6, d: 0.04, h, elevation, rotation: 180} as Item; };
        put('low', 2, 0.3, 0.6);
        put('over', 4, 1, 0.8);
        put('high', 6, 1.6, 0.5);
        const {editor, scene, settle} = show(doc, {wallView: 'full'}), seen = (): Id[] => ['low', 'over', 'high'].filter(id => scene.meshesOf({kind: 'item', id}).length > 0);
        expect(seen()).toEqual(['low', 'over', 'high']);
        editor.set({wallView: 'half'});
        settle();
        expect(seen()).toEqual(['low']);
        editor.store.select([{kind: 'item', id: 'high'}]);
        settle();
        expect(seen()).toEqual(['low', 'high']);
        editor.set({wallView: 'auto'});
        editor.store.select([]);
        settle();
        expect(seen()).toEqual([]);
    });
});
