import {describe, expect, it} from 'vitest';
import {roofCuts, roofUnder} from '../src/geom/roof-storeys.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {pt} from '../src/geom/vec.ts';
import type {HomeDoc} from '../src/model/types.ts';
import {addRoof, furnish, garage, hips, house, tall} from './lids-kit.ts';

/** the topmost storey that takes a piece of each roof along */
const goes = (doc: HomeDoc) => Object.fromEntries([...roofCuts(doc)].map(([id, cuts]) => [id, cuts.at(-1)!.levelId]));

describe('the storeys a roof lies over', () => {
    it('is the attic under it, although the roof belongs to the storey below', () => {
        expect(goes(house())).toEqual({main: 'attic'});
    });
    it('is its own where nothing lies above, and where the attic is only an empty storey', () => {
        expect(goes(house({attic: false}))).toEqual({});
        const doc = house();
        for (const w of Object.values(doc.walls)) if (w.levelId === 'attic') delete doc.walls[w.id];
        reconcileRooms(doc, doc);
        expect(goes(doc)).toEqual({});
    });
    it('is the topmost of several under a tall roof', () => {
        expect(goes(tall())).toEqual({main: 'attic'});
    });
    it('is found by the walls where these enclose no room', () => {
        const doc = house({attic: 'open'});
        expect(Object.values(doc.rooms).some(r => r.levelId === 'attic')).toBe(false);
        expect(goes(doc)).toEqual({main: 'attic'});
    });
    it('leaves a low roof beside the house with its own, however high it leans against the wall', () => {
        expect(goes(garage(house()))).toEqual({main: 'attic'});
        expect(goes(garage(house({attic: false})))).toEqual({});
        // drawn some way into the house by mistake
        const doc = garage(house());
        doc.roofs.garage!.footprint = doc.roofs.garage!.footprint.map(p => (p.x < 10 ? {...p, x: 9.6} : p));
        expect(goes(doc)).toEqual({main: 'attic'});
    });
    it('leaves a flat roof beside a smaller storey on top with its own, and a drive in the garden', () => {
        const doc = house({attic: false}), upper = doc.levels[1]!;
        delete doc.roofs.main;
        addRoof(doc, 'flat', doc.levels[0]!.id, [pt(0, 0), pt(10, 0), pt(10, 9), pt(0, 9)], 2.5, 'flat');
        addRoof(doc, 'drive', doc.levels[0]!.id, [pt(12, 0), pt(15, 0), pt(15, 6), pt(12, 6)], -0.1, 'flat');
        expect(goes(doc)).toEqual({});
        expect(upper.elevation).toBeGreaterThan(2);
    });
    it('is one for roofs that run into each other, not for a porch under the eaves', () => {
        const doc = house(), upper = doc.levels[1]!;
        // a wing whose ridge runs into the slope: nothing of the attic lies under it
        addRoof(doc, 'wing', upper.id, [pt(2, 7), pt(7, 7), pt(7, 13), pt(2, 13)], 0.75, 'gable', {pitch: 45, ridge: 'y'});
        doc.roofs.wing!.footprint = [pt(2, 6.6), pt(7, 6.6), pt(7, 13), pt(2, 13)];
        addRoof(doc, 'porch', doc.levels[0]!.id, [pt(3, -2), pt(6, -2), pt(6, 0.3), pt(3, 0.3)], 2.3, 'shed', {pitch: 10, eaveEdge: 0});
        expect(goes(doc)).toEqual({main: 'attic', wing: 'attic'});
    });
    it('takes no notice of roofs that are switched off, and asks anew when a wall has changed', () => {
        const doc = house();
        doc.roofs.main!.hidden = true;
        expect(goes(doc)).toEqual({});
        const a = house(), b = {...a, items: {}};
        expect(roofCuts(b)).toBe(roofCuts(a));
        const {main} = a.roofs, c = {...a, rooms: {}, walls: Object.fromEntries(Object.entries(a.walls).filter(([, w]) => w.levelId !== 'attic'))};
        expect(main && goes(c)).toEqual({});
    });
});

it('a roof is cut at the underside of the floor of each storey under it', () => {
    const at = (doc: HomeDoc) => Object.fromEntries([...roofCuts(doc)].map(([id, cuts]) => [id, cuts.map(c => [c.levelId, c.y])]));
    const under = (doc: HomeDoc, i: number) => [doc.levels[i]!.id, doc.levels[i]!.elevation - doc.levels[i]!.slab];
    const one = house(), two = tall();
    expect(at(one)).toEqual({main: [under(one, 2)]});
    expect(at(two)).toEqual({main: [under(two, 1), under(two, 2)]});
    // three that run into each other are cut in one plane, also where the attic's rooms lie only under one of them
    const three = hips();
    expect(at(three)).toEqual({main: [under(three, 2)], south: [under(three, 2)], north: [under(three, 2)]});
});

it('what stands on a roof knows which', () => {
    const doc = furnish(garage(house()));
    expect(roofUnder(doc, doc.items.stack!)?.id).toBe('main');
    expect(roofUnder(doc, {...doc.items.stack!, x: 12, y: 4, levelId: doc.levels[0]!.id})?.id).toBe('garage');
    expect(roofUnder(doc, {...doc.items.stack!, x: 30, y: 4})).toBeNull();
});
