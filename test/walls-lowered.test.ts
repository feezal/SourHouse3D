// Walls in the way: the steps in which they sink, before which rooms they do, and that whoever looks for a view of a room reckons with the same.
import {Box3, Vector3} from 'three';
import {describe, expect, it} from 'vitest';
import type {Settings} from '../src/app/editor.ts';
import {hangingOf} from '../src/build/hung.ts';
import {Layers} from '../src/build/layers.ts';
import {itemType, registerItemType} from '../src/catalog/index.ts';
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
    it('a building service stays as long as its pipes and cables are shown, which stay too, and goes like the others without them', () => {
        const doc = box(), levelId = doc.levels[0]!.id;
        doc.items['cabinet'] = {id: 'cabinet', type: 'meter-cabinet', levelId, x: 4, y: 7.83, w: 0.55, d: 0.21, h: 1.1, elevation: 1, rotation: 180};
        doc.lines['cable'] = {id: 'cable', levelId, medium: 'power', kind: 'cable', diameter: 0.012, points: [{x: 4, y: 7.8, z: 1}, {x: 8, y: 7.8, z: 2.2}]};
        const {editor, scene, settle} = show(doc, {wallView: 'auto'});
        const seen = (more: Partial<Settings>): string[] => { editor.set({shownLines: [], flow: 'off', ...more}); settle(); return (['item cabinet', 'line cable'] as const).filter(x => { const [kind, id] = x.split(' ') as ['item' | 'line', Id]; return scene.meshesOf({kind, id}).length > 0; }); };
        expect([seen({}), seen({shownLines: ['data']}), seen({shownLines: ['power']})]).toEqual([[], [], ['item cabinet', 'line cable']]);
        // the flow view draws the line itself, in a picture of its own
        expect(seen({flow: 'power'})).toContain('item cabinet');
    });
});

describe('what hangs there by way of something else', () => {
    /** on the south wall, whose inner face is at y 7.94, and in the room before it */
    const furnished = (): HomeDoc => {
        // models from outside: nobody said of them where they belong
        for (const id of ['picture', 'cabinet', 'under', 'panel', 'cupboard', 'box', 'radio']) registerItemType({...itemType('block')!, id: `asset:${id}`});
        const doc = box(), levelId = doc.levels[0]!.id;
        const put = (id: Id, type: string, x: number, y: number, w: number, d: number, h: number, elevation: number): void => { doc.items[id] = {id, type, levelId, x, y, w, d, h, elevation, rotation: 180} as Item; };
        put('shelf', 'wall-shelf', 2, 7.82, 1, 0.24, 0.04, 1.5);
        put('books', 'books', 1.8, 7.82, 0.3, 0.2, 0.25, 1.54);
        put('figure', 'vase', 1.8, 7.82, 0.08, 0.08, 0.15, 1.79);
        put('picture', 'asset:picture', 4, 7.92, 0.8, 0.03, 0.6, 1.4);
        put('cabinet', 'asset:cabinet', 5, 7.76, 0.8, 0.35, 0.7, 1.4);
        put('under', 'asset:under', 5, 7.76, 0.5, 0.05, 0.02, 1.38);
        put('panel', 'asset:panel', 6.5, 7.9, 1.2, 0.08, 2, 0.3);
        put('before', 'picture', 6.5, 7.77, 0.5, 0.03, 0.5, 1.5);
        put('curtain', 'curtain', 8.5, 7.87, 1.5, 0.13, 2.4, 0.02);
        // these stand on the floor, or on something that does
        put('cupboard', 'asset:cupboard', 9.4, 7.74, 0.6, 0.4, 2, 0);
        put('box', 'asset:box', 9.4, 7.8, 0.3, 0.25, 0.3, 2);
        put('sideboard', 'sideboard', 3, 7.7, 1.2, 0.45, 0.8, 0);
        put('radio', 'asset:radio', 3, 7.84, 0.3, 0.2, 0.2, 0.8);
        // and these are looked for when the wall is down, too
        put('telly', 'tv-wall', 0.9, 7.9, 1, 0.08, 0.6, 1.2);
        put('sconce', 'lamp-wall', 7.4, 7.87, 0.12, 0.14, 0.2, 1.7);
        put('candle', 'vase', 0.9, 7.9, 0.05, 0.05, 0.1, 1.8);
        return doc;
    };
    const GO = ['shelf', 'books', 'figure', 'picture', 'cabinet', 'under', 'panel', 'before', 'curtain'], STAND = ['cupboard', 'box', 'sideboard', 'radio'], UP = ['telly', 'sconce', 'candle'];
    const all = [...GO, ...STAND, ...UP];
    it('goes with its wall; what stands on the floor stays, and so do the television and the wall lamp', () => {
        const doc = furnished(), south = wallAt(doc, 8);
        expect(all.filter(id => hangingOf(doc, id)?.wall === south)).toEqual([...GO, ...UP]);
        expect(hangingOf(doc, 'figure')!.chain).toEqual(['figure', 'books', 'shelf']);
        const {editor, scene, settle} = show(doc, {wallView: 'full'}), seen = (): Id[] => all.filter(id => scene.meshesOf({kind: 'item', id}).length > 0);
        expect(seen()).toEqual(all);
        for (const wallView of ['half', 'auto', 'cut'] as const) {
            editor.set({wallView});
            settle();
            expect(seen(), wallView).toEqual([...STAND, ...UP]);
        }
    });
    it('what hangs right under the television stays with it, a picture there, something beside it or further down does not', () => {
        const doc = furnished(), levelId = doc.levels[0]!.id, telly = doc.items['telly']!;
        const put = (id: Id, type: string, x: number, h: number, top: number): void => { doc.items[id] = {id, type, levelId, x, y: 7.9, w: 0.5, d: 0.08, h, elevation: top - h, rotation: 180} as Item; };
        put('bar', 'soundbar', 0.9, 0.07, telly.elevation - 0.1);
        put('art', 'picture', 0.9, 0.2, telly.elevation - 0.1);
        put('beside', 'soundbar', 1.9, 0.07, telly.elevation - 0.1);
        put('deep', 'soundbar', 0.9, 0.07, telly.elevation - 0.5);
        const {scene} = show(doc, {wallView: 'auto'});
        expect(['telly', 'bar', 'art', 'beside', 'deep'].filter(id => scene.meshesOf({kind: 'item', id}).length > 0)).toEqual(['telly', 'bar']);
    });
    it('a camera stays as long as its cable is to be seen, and comes and goes with the switch of the cables and with the flow view', () => {
        const doc = furnished(), levelId = doc.levels[0]!.id;
        for (const [id, x] of [['cam', 5.8], ['other', 9]] as const) doc.items[id] = {id, type: 'camera', levelId, x, y: 7.84, w: 0.08, d: 0.2, h: 0.12, elevation: 2.2, rotation: 180} as Item;
        doc.lines['cable'] = {id: 'cable', levelId, medium: 'data', kind: 'cable', diameter: 0.006, points: [{x: 5.8, y: 7.9, z: 2.2}, {x: 5.8, y: 7.9, z: 0.3}], from: {item: 'cam'}};
        const {editor, scene, settle} = show(doc, {wallView: 'auto'});
        const seen = (more: Partial<Settings>): Id[] => { editor.set({shownLines: [], flow: 'off', ...more}); settle(); return ['cam', 'other', 'picture'].filter(id => scene.meshesOf({kind: 'item', id}).length > 0); };
        expect([seen({}), seen({shownLines: ['power']}), seen({shownLines: ['data']}), seen({}), seen({flow: 'data'}), seen({})]).toEqual([[], [], ['cam'], [], ['cam'], []]);
    });
    it('a camera with a light goes with its wall like any camera, lamp or not, and stays while its cable is to be seen', () => {
        const doc = furnished(), levelId = doc.levels[0]!.id;
        for (const [id, x] of [['cam', 5.8], ['other', 9]] as const) doc.items[id] = {id, type: 'camera-light', levelId, x, y: 7.845, w: 0.08, d: 0.11, h: 0.22, elevation: 2.2, rotation: 180} as Item;
        doc.lines['cable'] = {id: 'cable', levelId, medium: 'power', kind: 'cable', diameter: 0.009, points: [{x: 5.8, y: 7.9, z: 2.3}, {x: 5.8, y: 7.9, z: 0.3}], from: {item: 'cam'}};
        const {editor, scene, settle} = show(doc, {wallView: 'auto'});
        const seen = (more: Partial<Settings>): Id[] => { editor.set({shownLines: [], flow: 'off', ...more}); settle(); return ['cam', 'other'].filter(id => scene.meshesOf({kind: 'item', id}).length > 0); };
        expect([seen({}), seen({shownLines: ['data']}), seen({shownLines: ['power']}), seen({}), seen({wallView: 'full'})]).toEqual([[], [], ['cam'], [], ['cam', 'other']]);
    });
    it('is seen while it is selected, and with its carrier', () => {
        const {editor, scene, settle} = show(furnished(), {wallView: 'auto'}), seen = (): Id[] => GO.filter(id => scene.meshesOf({kind: 'item', id}).length > 0);
        editor.store.select([{kind: 'item', id: 'books'}]);
        settle();
        expect(seen()).toEqual(['books', 'figure']);
        editor.store.select([{kind: 'item', id: 'shelf'}]);
        settle();
        expect(seen()).toEqual(['shelf', 'books', 'figure']);
    });
    it('the look for a view reckons with the television, and not with the shelf', () => {
        const {editor, scene} = show(furnished(), {wallView: 'auto'}), doc = editor.store.doc;
        const pieces = Object.values(doc.rooms).flatMap(r => scene.sight(r.id)!.pieces.map(p => [p.x, p.y].join()));
        const has = (id: Id): boolean => pieces.includes([doc.items[id]!.x, doc.items[id]!.y].join());
        expect([has('telly'), has('cabinet'), has('panel'), has('cupboard')]).toEqual([true, false, true, true]);
    });
    it('follows a curved wall, not the line between its ends', () => {
        const doc = emptyHome(), l = doc.levels[0]!.id;
        addWallChain(doc, l, [pt(0, 0), pt(6, 0)]);
        const wall = Object.values(doc.walls)[0]!;
        wall.sagitta = 1;
        const at = (id: Id, x: number, y: number): void => { doc.items[id] = {id, type: 'picture', levelId: l, x, y, w: 0.5, d: 0.03, h: 0.5, elevation: 1.5, rotation: 0}; };
        // the middle of the arc is one metre beside the chord, on one side only
        at('one', 3, 1 - wall.thickness / 2 - 0.02);
        at('other', 3, -1 + wall.thickness / 2 + 0.02);
        at('chord', 3, 0.05);
        expect(['one', 'other'].filter(id => hangingOf(doc, id)).length).toBe(1);
        expect(hangingOf(doc, 'chord')).toBeNull();
    });
    it('goes with the same storey when they are lifted apart', () => {
        const doc = furnished(), l = doc.levels[0]!;
        doc.levels.push({...l, id: 'up', name: 'up', elevation: l.elevation + 2.75});
        // a wall through both storeys, and things on it above the cut
        doc.walls[wallAt(doc, 8)]!.height = 5;
        Object.assign(doc.items['shelf']!, {elevation: 2.7});
        Object.assign(doc.items['books']!, {elevation: 2.74});
        const {editor} = show(doc, {}), layers = new Layers();
        layers.make(editor.store.doc, editor.model.parts, false);
        const storey = (id: Id): Id[] => [...new Set(layers.parts.filter(p => p.ref.kind === 'item' && p.ref.id === id).map(p => p.levelId))];
        expect(storey('books')).toEqual(storey('shelf'));
    });
});
