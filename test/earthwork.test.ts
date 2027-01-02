// Earth in cubic metres against bodies that have a formula, and today's garden next to the planned one.
import {describe, expect, it} from 'vitest';
import {compareStates} from '../src/geom/compare.ts';
import {groundAt} from '../src/geom/terrain.ts';
import {balance, earthwork, section, soilOf, SOILS, TOPSOIL_LOOSE} from '../src/geom/earthwork.ts';
import {readHome} from '../src/io/validate.ts';
import {addRectangle, addSpot, asIsOf, carryCorrections, changesPlaces, dropAsIs, holdEdges, notCarried, planOf, recordAsIs, showAsIs, slopedPlot} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, Pt, Zone} from '../src/model/types.ts';

const rect = (x: number, y: number, w: number, h: number): Pt[] => [{x, y}, {x: x + w, y}, {x: x + w, y: y + h}, {x, y: y + h}];
const home = (): Store => { const d = structuredClone(emptyHome()); addRectangle(d, d.levels[0]!.id, {x: 0, y: 0, w: 8, h: 8}); const s = new Store(d); s.addReconciler(carryCorrections); return s; };
const zone = (d: HomeDoc, id: string, kind: Zone['kind'], polygon: Pt[], o: Partial<Zone> = {}): void =>
    void (d.zones[id] = {id, levelId: d.levels[0]!.id, kind, polygon, height: 0, finish: {material: kind === 'paving' ? 'paving-slabs' : 'soil'}, ...o});
const record = (s: Store): void => s.update('record', d => recordAsIs(d, s.doc, 1));
const close = (got: number, want: number): void => expect(Math.abs(got - want), `${got} instead of ${want}`).toBeLessThan(Math.max(0.05, want * 0.005));

describe('cut and fill', () => {
    it('is the example of the concept, to the litre', () => {
        const s = home();
        record(s);
        expect(earthwork(s.doc)).toMatchObject({cut: 0, fill: 0, topsoilCut: 0, parts: []});
        s.update('terrace', d => zone(d, 't', 'paving', rect(0, 12, 4, 5)));
        const e = earthwork(s.doc)!;
        expect(e.topsoilCut + e.cut).toBeCloseTo(5.6, 3);
        expect(e.topsoilCut).toBeCloseTo(4, 3);
        expect(e.topsoilCut * TOPSOIL_LOOSE).toBeCloseTo(4.8, 3);
        expect(e.cut).toBeCloseTo(1.6, 3);
        expect(e.cut * SOILS[soilOf(s.doc).kind].loose).toBeCloseTo(2, 3);
        expect([e.fill, e.topsoilFill]).toEqual([0, 0]);
        expect(e.parts).toHaveLength(1);
        expect(e.parts[0]).toMatchObject({id: 't', area: expect.closeTo(20, 6)});
        // nobody gave any height: all of it is assumed to be flat
        expect(e.guessed).toBeCloseTo(20, 6);
        expect(e.doubt).toBeCloseTo(2, 6);
    });
    it('of a terrace that goes again is the hole it leaves, filled with what was taken out', () => {
        const s = home();
        s.update('terrace', d => zone(d, 't', 'paving', rect(0, 12, 4, 5)));
        record(s);
        s.update('away', d => { delete d.zones['t']; });
        const e = earthwork(s.doc)!;
        expect(e.topsoilFill).toBeCloseTo(4, 3);
        expect(e.fill).toBeCloseTo(1.6, 3);
        expect(e.parts[0]!.id).toBe('t');
        expect(compareStates(s.doc)!.get('t')!.change).toBe('goes');
    });
    it('of a wedge, a ridge and a pond against their formulas', () => {
        const s = home();
        s.update('plot', d => { for (const p of rect(10, 0, 20, 10)) addSpot(d, p, 0); d.site.groundElevation = 0; d.site.soil = {kind: 'loam', topsoil: 0}; });
        record(s);
        // one side goes up by 1 m: half a cuboid, and around it nothing that was drawn
        s.update('tilt', d => { for (const p of Object.values(d.spots)) if (p.at.y > 9) p.z = 1; });
        const plot = earthwork(s.doc)!;
        // no colour for what stays, and the deepest one where it rises by more than 60 cm
        expect(plot.bands.map(x => x.band)).toEqual([1, 2, 3, 4]);
        expect(plot.cut).toBeCloseTo(0, 6);
        expect(plot.fill).toBeGreaterThan(100);
        const w = home();
        w.update('soil', d => { d.site.soil = {kind: 'loam', topsoil: 0}; zone(d, 'a', 'soil', rect(20, 0, 6, 4), {height: 0.0001}); });
        record(w);
        w.update('wedge', d => { d.zones['a'] = {...d.zones['a']!, height: 0, slope: {rotation: 0, high: 1.2}}; });
        close(earthwork(w.doc)!.fill, 6 * 4 * 1.2 / 2);
        const p = home();
        record(p);
        p.update('pond', d => zone(d, 'p', 'water', rect(20, 0, 4, 3), {height: -0.1}));
        const e = earthwork(p.doc)!, inside = 3.86 * 2.86;
        close(e.topsoilCut + e.cut, inside * 0.7);
        close(e.topsoilCut, inside * 0.2);
    });
    it('of a level terrace in a slope: the banks above and below it, as a prism with two triangles', () => {
        const s = new Store(structuredClone(emptyHome()));
        s.update('slope', d => { for (const p of rect(10, 0, 40, 40)) addSpot(d, p, -p.y / 10); d.site.soil = {kind: 'loam', topsoil: 0}; });
        record(s);
        const at = groundAt(s.doc)!.height({x: 30, y: 20}) - s.doc.site.groundElevation;
        s.update('terrace', d => zone(d, 't', 'paving', rect(20, 18, 20, 4), {lie: 'level', bank: 2, layers: [], height: at}));
        const e = earthwork(s.doc)!;
        // 1 : 10 over 4 m: 20 cm deep at the upper edge and as high at the lower one, 4 m³ each; what was made level is exact
        expect(e.parts[0]).toMatchObject({id: 't', cut: expect.closeTo(4, 3), fill: expect.closeTo(4, 3)});
        // the banks 1 : 2 meet the slope after 50 cm. The ground beside paving lies 2 cm lower than it at least, 6 at most
        const bank = (deep: number): number => 20 * deep * deep / 0.4 / 2, rest = e.parts.find(p => p.id === null)!;
        expect(rest.cut).toBeGreaterThan(bank(0.2));
        expect(rest.cut).toBeLessThan(bank(0.218) + 0.15);
        expect(rest.fill).toBeGreaterThan(bank(0.14));
        expect(rest.fill).toBeLessThan(bank(0.2));
    });
    it('does not change when the whole plot is turned or moved, nor by what happens in the house', () => {
        const volume = (turn: number, by: Pt): number[] => {
            const k = (p: Pt): Pt => ({x: p.x * Math.cos(turn) - p.y * Math.sin(turn) + by.x, y: p.x * Math.sin(turn) + p.y * Math.cos(turn) + by.y}), s = new Store(structuredClone(emptyHome()));
            s.update('plot', d => { for (const [x, y, z] of [[0, 0, 0], [20, 0, 0.6], [20, 15, 1.4], [0, 15, 0.3], [9, 6, 0.9]] as const) addSpot(d, k({x, y}), z); });
            record(s);
            s.update('plan', d => { zone(d, 't', 'paving', rect(4, 4, 6, 5).map(k), {height: 0.6, lie: 'level'}); zone(d, 'b', 'soil', rect(12, 4, 3, 3).map(k)); });
            const e = earthwork(s.doc)!;
            return [e.cut, e.fill, e.topsoilCut, e.topsoilFill];
        };
        const [a, b] = [volume(0, {x: 0, y: 0}), volume(0.7, {x: -31, y: 12})];
        a.forEach((v, i) => close(b[i]!, v));
        const s = home();
        record(s);
        s.update('house', d => { const w = Object.values(d.walls)[0]!; w.thickness = 0.24; });
        expect(earthwork(s.doc)).toMatchObject({cut: 0, fill: 0});
    });
    it('balances firm with firm', () => {
        expect(balance(5, 3, 1.25)).toEqual({cut: 5, fill: 3, here: 3, away: 2, brought: 0, loose: 1.25});
        expect(balance(1, 3, 1.25)).toMatchObject({away: 0, brought: 2});
    });
    it('holds back what a wall holds, and is quick on a large garden', () => {
        const s = home();
        s.update('slope', d => { for (const p of slopedPlot(d, {x: 30, y: 0}, {x: 30, y: 35}, 3)) addSpot(d, p.at, p.z); for (let i = 0; i < 40; i++) addSpot(d, {x: 12 + (i * 7) % 30, y: (i * 11) % 34}, -0.08 * ((i * 11) % 34) + 0.1 * Math.sin(i), 'estimated'); });
        record(s);
        s.update('plan', d => {
            zone(d, 't', 'paving', rect(15, 10, 10, 6), {height: -1, lie: 'level'});
            holdEdges(d, 't');
            for (let i = 0; i < 12; i++) zone(d, `b${i}`, i % 2 ? 'soil' : 'paving', rect(14 + (i % 4) * 5, 20 + Math.floor(i / 4) * 4, 3, 2.5), i % 2 ? {} : {lie: 'level', height: -1.6 - Math.floor(i / 4) * 0.3});
        });
        const from = performance.now(), e = earthwork(s.doc)!, took = performance.now() - from;
        expect(took).toBeLessThan(1500);
        expect(e.cut + e.fill).toBeGreaterThan(5);
        expect(e.guessed).toBeGreaterThan(e.area * 0.5);
        const line = section(s.doc, {x: 20, y: 5}, {x: 20, y: 20}) as {length: number} & Record<"today" | "plan", {s: number; z: number}[]>;
        expect(line.length).toBe(15);
        expect(line.plan.some(p => Math.abs(p.z + 1) < 0.02)).toBe(true);
        expect(line.today[0]!.s).toBeCloseTo(0, 3);
        expect(line.today.at(-1)!.s).toBeCloseTo(15, 3);
    });
});

describe('today and the plan', () => {
    const both = (): Store => {
        const s = home();
        s.update('today', d => { zone(d, 'a', 'paving', rect(10, 0, 3, 3)); zone(d, 'b', 'soil', rect(20, 0, 3, 3)); addSpot(d, {x: 30, y: 0}, 0.5, 'estimated'); });
        record(s);
        s.update('plan', d => { d.zones['a']!.polygon = rect(10, 0, 5, 3); zone(d, 'c', 'lawn', rect(30, 0, 3, 3)); });
        return s;
    };
    const look = (s: Store, on: boolean): void => s.update('look', d => showAsIs(d, s.doc, on));
    it('tells what is new, what stays, what was changed and what goes', () => {
        const s = both(), of = (id: string) => compareStates(s.doc)!.get(id)?.change;
        expect([of('a'), of('b'), of('c')]).toEqual(['changed', 'stays', 'new']);
        s.update('x', d => { d.zones['b']!.hidden = true; });
        expect(of('b')).toBe('goes');
        expect(compareStates(home().doc)).toBeNull();
    });
    it('change places and back without a trace', () => {
        const s = both(), before = s.doc, zones = Object.keys(before.zones);
        look(s, true);
        expect(s.doc.zones['a']!.polygon[1]!.x).toBe(13);
        expect(s.doc.zones['c']).toBeUndefined();
        expect(Object.keys(s.doc.walls)).toEqual(Object.keys(before.walls));
        expect(planOf(s.doc).zones).toEqual(before.zones);
        expect(asIsOf(s.doc)).toBe(s.doc);
        expect(earthwork(s.doc)!.cut).toBeCloseTo(earthwork(before)!.cut, 9);
        look(s, false);
        expect(s.doc).toEqual(before);
        expect(Object.keys(s.doc.zones)).toEqual(zones);
        s.undo(); s.undo();
        expect(s.doc).toBe(before);
    });
    it('a correction goes into the plan as far as the plan had not changed the thing', () => {
        const s = both();
        look(s, true);
        const was = s.doc;
        s.update('correct', d => {
            d.zones['a']!.finish = {material: 'clinker'}; d.zones['b']!.polygon = rect(20, 0, 4, 3); zone(d, 'n', 'soil', rect(40, 0, 1, 1));
            for (const p of Object.values(d.spots)) { p.z = 0.7; p.from = 'measured'; }
        });
        expect(notCarried(s.doc, was)).toEqual([{kind: 'zone', id: 'a'}]);
        look(s, false);
        expect(s.doc.zones['a']!.finish.material).toBe('paving-slabs');
        expect(s.doc.zones['b']!.polygon[1]!.x).toBe(24);
        expect(s.doc.zones['n']).toBeDefined();
        expect(Object.values(s.doc.spots)[0]).toMatchObject({z: 0.7, from: 'measured'});
        expect(compareStates(s.doc)!.get('b')!.change).toBe('stays');
        look(s, true);
        s.update('gone', d => { delete d.zones['b']; });
        look(s, false);
        expect(s.doc.zones['b']).toBeUndefined();
    });
    it('goes through a file, which opens with the plan, and a broken one loses only what is broken', () => {
        const s = both();
        const plain = readHome(JSON.parse(JSON.stringify(s.doc)));
        expect(plain.problems).toEqual([]);
        expect(plain.doc).toEqual(s.doc);
        const planned = s.doc;
        look(s, true);
        expect(readHome(JSON.parse(JSON.stringify(s.doc))).doc.zones).toEqual(planned.zones);
        const raw = JSON.parse(JSON.stringify(planned)) as {asIs: {zones: Record<string, {polygon: unknown}>}};
        raw.asIs.zones['a']!.polygon = 'x';
        const mended = readHome(raw);
        expect(Object.keys(mended.doc.asIs!.zones)).toEqual(['b']);
        expect(mended.problems).toEqual(['asIs.zones.a']);
        expect(readHome({...structuredClone(planned), asIs: 7}).doc.asIs).toBeUndefined();
        const gone = both(), kept = gone.doc.zones;
        gone.update('drop', d => dropAsIs(d, gone.doc));
        expect(gone.doc.asIs).toBeUndefined();
        expect(gone.doc.zones).toEqual(kept);
        expect(changesPlaces(gone.doc, planned)).toBe(false);
    });
});
