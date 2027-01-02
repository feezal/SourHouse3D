// Level areas in the hand of a person: where a new one lies, how it gets a fall, and that it stays on its ground.
import {describe, expect, it} from 'vitest';
import {groundAt, groundHeight} from '../src/geom/terrain.ts';
import {addRectangle, addSpot, followGround, seatZone, setFall, setLie, slopedPlot} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, Zone} from '../src/model/types.ts';
import {parseHome} from '../src/io/project-file.ts';
import {hatching} from '../src/plan2d/terrain.ts';

const house = () => { const d = structuredClone(emptyHome()); addRectangle(d, d.levels[0]!.id, {x: 0, y: 0, w: 8, h: 8}); return d; };
const sloping = () => { const d = house(); for (const x of slopedPlot(d, {x: 4, y: 9}, {x: 4, y: 29}, 2)) addSpot(d, x.at, x.z); return d; };
const rect = (x: number, y: number, w: number, h: number) => [{x, y}, {x: x + w, y}, {x: x + w, y: y + h}, {x, y: y + h}];
const lay = (d: HomeDoc, polygon: Zone['polygon'], o: Partial<Zone> = {}) => { d.zones['t'] = {id: 't', levelId: d.levels[0]!.id, kind: 'paving', polygon, height: 0.02, finish: {material: 'paving-slabs'}, ...o}; seatZone(d, 't'); return d.zones['t']; };

describe('a level area in a slope', () => {
    it('lies as high as the ground at its middle when it is drawn, and a path goes along with the slope', () => {
        const d = sloping(), was = groundHeight(d, {x: 4, y: 19}), z = lay(d, rect(2, 17, 4, 4));
        expect(d.site.groundElevation + z.height).toBeCloseTo(was + 0.02, 3);
        expect(lay(sloping(), rect(4, 12, 1, 12)).lie).toBe('follow');
    });
    it('leaves flat ground alone', () => {
        const d = house(), z = lay(d, rect(2, 17, 4, 4));
        expect(z.height).toBe(0.02);
        expect(z.lie).toBeUndefined();
        expect(groundAt(d)).toBeNull();
    });
    it('changes between level and along the slope and is where it was', () => {
        const d = sloping(), z = lay(d, rect(2, 17, 4, 4)), h = z.height;
        setLie(d, 't', 'follow');
        expect(z.height).toBeCloseTo(0.02, 3);
        setLie(d, 't', 'level');
        expect(z.height).toBeCloseTo(h, 3);
    });
    it('falls away from the house by two per cent, on a slope and on flat ground', () => {
        for (const d of [sloping(), house()]) {
            const z = lay(d, rect(2, 8.2, 4, 4));
            setFall(d, 't', 0.02);
            expect(z.slope!.high - z.height).toBeCloseTo(0.08, 3);
            setFall(d, 't', 0);
            expect(z.slope).toBeUndefined();
        }
    });
    it('goes along when the slope gets other heights, and draws its banks', () => {
        const s = new Store(sloping());
        s.addReconciler(followGround);
        s.update('terrace', d => void lay(d, rect(2, 17, 4, 4)));
        const was = s.doc.zones['t']!.height, low = Object.values(s.doc.spots).filter(x => x.at.y > 20).map(x => x.id);
        expect(hatching(groundAt(s.doc)!).length).toBeGreaterThan(200);
        s.update('deeper', d => { for (const id of low) d.spots[id]!.z -= 1; });
        expect(s.doc.zones['t']!.height).toBeLessThan(was - 0.3);
        expect(parseHome(JSON.stringify(s.doc)).doc.zones['t']).toEqual(s.doc.zones['t']);
    });
});
