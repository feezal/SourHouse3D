import {describe, expect, it} from 'vitest';
import {emptyHome} from '../src/model/doc.ts';
import type {EntityRef, HomeDoc} from '../src/model/types.ts';
import {addHouseBlock, finishAt, outerSide, paintSurface, plainWalls, wholeRoom} from '../src/model/commands/index.ts';
import {endNames} from '../src/tools/base.ts';
import {slopeAt, slopeMarks} from '../src/tools/onroof.ts';
import {inwards, roundFrom} from '../src/tools/opening.ts';
import {eaveHeight, wallUnder} from '../src/tools/shape.ts';
import type {PlanPointer} from '../src/tools/types.ts';

function house(): {doc: HomeDoc; roof: string} {
    const doc = emptyHome(), {roof} = addHouseBlock(doc, {x: 0, y: 0, w: 10, h: 8}, {full: 1, knee: 0.8});
    return {doc, roof: roof!};
}
const red = {material: 'paint', color: '#aa2222'};

describe('the house by its roof', () => {
    it('knows the wall under each side, and the height of the eaves', () => {
        const {doc, roof} = house(), r = doc.roofs[roof]!;
        const ids = [0, 1, 2, 3].map(i => wallUnder(doc, r, i)?.id);
        expect(new Set(ids).size).toBe(4);
        expect(ids.every(id => id && doc.walls[id]!.levelId === r.levelId)).toBe(true);
        expect(eaveHeight(doc, r)).toBeCloseTo(3.55, 6);
    });
    it('finds the slope under a point, and nothing beside the house', () => {
        const {doc} = house(), s = slopeAt(doc, {x: 4, y: 1})!;
        expect([s.along, s.length - s.along].toSorted((a, b) => a - b)[0]).toBeCloseTo(4, 6);
        expect(s.up).toBeCloseTo(1, 6);
        expect(slopeAt(doc, {x: 14, y: 1})).toBeNull();
        expect(slopeMarks(doc, s, []).some(m => m.word === 'middle' && Math.abs(m.at - 5) < 1e-6)).toBe(true);
    });
});

describe('paint', () => {
    const inner = (doc: HomeDoc): EntityRef[] => plainWalls(doc, doc.levels[0]!.id).map(w => ({kind: 'wall', id: w.id, part: outerSide(plainWalls(doc, w.levelId), w) === 'left' ? 'right' : 'left'}));
    it('paints one side, and the eyedropper takes it up again', () => {
        const {doc} = house(), r = inner(doc)[0]!;
        expect(paintSurface(doc, r, red)).toBe(true);
        expect(finishAt(doc, r)).toEqual(red);
        expect(finishAt(doc, {...r, part: r.part === 'left' ? 'right' : 'left'})).not.toEqual(red);
    });
    it('Shift means all walls that look into the room, or the whole facade', () => {
        const {doc} = house(), walls = inner(doc), key = (x: EntityRef) => `${x.id} ${x.part}`;
        const room = wholeRoom(doc, doc.levels[0]!.id, walls[0]!);
        expect(room.map(key).toSorted()).toEqual(walls.map(key).toSorted());
        const facade = wholeRoom(doc, doc.levels[0]!.id, {...walls[0]!, part: walls[0]!.part === 'left' ? 'right' : 'left'});
        expect(facade).toHaveLength(4);
        expect(facade.some(x => room.some(y => key(x) === key(y)))).toBe(false);
    });
    it('a window takes colours and wood', () => {
        const {doc} = house(), w = plainWalls(doc, doc.levels[0]!.id)[0]!;
        doc.openings.o = {id: 'o', wallId: w.id, kind: 'window', type: 'window', pos: 2, width: 1, height: 1, sill: 1} as HomeDoc['openings'][string];
        expect(paintSurface(doc, {kind: 'opening', id: 'o'}, {material: 'parquet'})).toBe(true);
        expect(doc.openings.o!.frameColor).toEqual({material: 'wood', params: {species: 'oak'}});
        expect(paintSurface(doc, {kind: 'opening', id: 'o'}, red)).toBe(true);
        expect(doc.openings.o!.frameColor).toBe('#aa2222');
    });
});

describe('openings', () => {
    it('open into the house on outer walls, as wished between rooms', () => {
        const {doc} = house();
        for (const w of plainWalls(doc, doc.levels[0]!.id)) {
            const outer = outerSide(plainWalls(doc, w.levelId), w);
            for (const wish of [true, false]) expect(inwards(doc, w, wish)).toBe(outer === 'left');
        }
        doc.walls.p = {id: 'p', levelId: doc.levels[0]!.id, a: {x: 5, y: 0.1825}, b: {x: 5, y: 7.8175}, thickness: 0.115};
        expect([true, false].map(x => inwards(doc, doc.walls.p!, x))).toEqual([true, false]);
    });
    it('count round distances from the nearer corner', () => {
        expect(roundFrom(1.4, 0.2, 5.313, 1)).toBeCloseTo(0.7, 9);
        expect(roundFrom(4.2, 0.2, 5.313, 1)).toBeCloseTo(4.813, 9);
    });
});

describe('the names of the two ends', () => {
    const eye = (dir: [number, number, number]) => ({view: '3d', ray: {origin: [0, 5, 0], dir}}) as unknown as PlanPointer;
    it('on the plan: left before right, above before below, however the wall was drawn', () => {
        expect(endNames({x: 1, y: 0}, null).first).toBe(true);
        expect(endNames({x: -1, y: 0}, null).first).toBe(false);
        expect(endNames({x: 0, y: 1}, null).first).toBe(true);
    });
    it('in 3D: as one looks at it', () => {
        // looking north, east is on the right; from the other side on the left
        expect(endNames({x: 1, y: 0}, eye([0, -0.5, -1])).first).toBe(true);
        expect(endNames({x: 1, y: 0}, eye([0, -0.5, 1])).first).toBe(false);
    });
});
