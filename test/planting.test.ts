import {describe, expect, it} from 'vitest';
import {describe as tell} from '../src/assistant/describe.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {LOW, MIXES} from '../src/catalog/plants/low.ts';
import {speciesById} from '../src/catalog/plants/species.ts';
import {bedPlantsOf, HEDGE_SPECIES, hedgeLength, hedgePlants, hedgeThickness, mixOfPlanting, MOST_DRAWN} from '../src/geom/planting.ts';
import {pointInPolygon} from '../src/geom/vec.ts';
import {readHome} from '../src/io/validate.ts';
import {addToBed, resolvePlanting, setHedgeSpecies, setMix, setShare} from '../src/model/commands/planting.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {Barrier, HomeDoc, Zone} from '../src/model/types.ts';
import {planScene} from '../src/plan2d/scene.ts';

const empty = (): HomeDoc => structuredClone(emptyHome('Test')) as HomeDoc;
const build = (d: HomeDoc) => new HouseBuilder().build(d).parts;
function hedge(more: Partial<Barrier> = {}): {d: HomeDoc; b: Barrier} {
    const d = empty(), b: Barrier = {id: 'h', levelId: d.levels[0]!.id, kind: 'hedge', points: [{x: 0, y: 0}, {x: 10, y: 0}, {x: 10, y: 6}], height: 1.8, elevation: 0, species: 'hornbeam', ...more};
    d.barriers['h'] = b;
    return {d, b};
}
function bed(more: Partial<Zone> = {}): {d: HomeDoc; z: Zone} {
    const d = empty(), z: Zone = {id: 'z', levelId: d.levels[0]!.id, kind: 'soil', height: 0.02, finish: {material: 'soil'}, polygon: [{x: 0, y: 0}, {x: 6, y: 0}, {x: 6, y: 3}, {x: 0, y: 3}], ...more};
    d.zones['z'] = z;
    if (!more.planting) setMix(z, 'dry');
    return {d, z};
}
function reach(d: HomeDoc, id: string): {x: [number, number]; y: [number, number]; z: [number, number]} {
    const out = {x: [Infinity, -Infinity], y: [Infinity, -Infinity], z: [Infinity, -Infinity]} as ReturnType<typeof reach>;
    for (const p of build(d)) if (p.ref.id === id) for (let i = 0; i < p.mesh.positions.length; i++) { const k = (['x', 'y', 'z'] as const)[i % 3]!, v = p.mesh.positions[i]!; out[k] = [Math.min(out[k][0], v), Math.max(out[k][1], v)]; }
    return out;
}

describe('a hedge of a species', () => {
    it('knows its plants, also round a corner', () => {
        const {b} = hedge({perMetre: 3});
        expect(hedgeLength(b)).toBeCloseTo(16, 6);
        expect(hedgePlants(b)).toBe(48);
        expect(hedgePlants({...b, closed: true})).toBe(Math.round((16 + Math.hypot(10, 6)) * 3));
        expect(hedgePlants({...b, species: undefined})).toBe(0);
    });
    it('is as high and as thick as it is to be, in every cut and of every species', () => {
        const level = (d: HomeDoc) => d.levels[0]!.elevation;
        for (const cut of ['box', 'trapeze', 'round', 'waves'] as const) for (const species of cut === 'box' ? HEDGE_SPECIES.map(s => s.id) : ['yew']) {
            const {d} = hedge({cut, species, height: 1.63, thickness: 0.47, points: [{x: 0, y: 0}, {x: 7.3, y: 0}]}), r = reach(d, 'h'), name = `${cut} ${species}`;
            expect(r.y[1] - level(d), name).toBeCloseTo(1.63, 3);
            expect(r.z[1] - r.z[0], name).toBeGreaterThan(0.40);
            expect(r.z[1] - r.z[0], name).toBeLessThan(0.4701);
            expect(r.x[0], name).toBeGreaterThan(-0.005);
            expect(r.x[1], name).toBeLessThan(7.305);
            expect(r.x[1] - r.x[0], name).toBeGreaterThan(7.2);
        }
        const {d} = hedge({cut: 'loose', points: [{x: 0, y: 0}, {x: 7.3, y: 0}]});
        expect(reach(d, 'h').y[1] - level(d)).toBeCloseTo(1.8, 2);
    }, 60_000);
    it('is thicker the higher it is, unless somebody says how thick', () => {
        expect(hedgeThickness(hedge({height: 2}).b)).toBeGreaterThan(hedgeThickness(hedge({height: 0.4}).b));
        expect(hedgeThickness(hedge({thickness: 0.33}).b)).toBe(0.33);
    });
    it('leaves one without a species as it was', () => {
        const {d, b} = hedge({species: undefined, style: 'hedge', finish: {material: 'hedge'}});
        expect(build(d).filter(p => p.ref.id === 'h').every(p => !p.grove)).toBe(true);
        setHedgeSpecies(b, 'yew');
        expect(build(d).filter(p => p.ref.id === 'h').every(p => p.grove)).toBe(true);
    });
});

describe('a planted bed', () => {
    it('has each species by its share, inside the outline', () => {
        const {d, z} = bed(), groups = bedPlantsOf(d, 'z');
        expect(groups.map(g => g.species.id)).toEqual(z.planting!.map(p => p.species));
        for (const g of groups) for (const p of g.places) expect(pointInPolygon(p, z.polygon), g.species.id).toBe(true);
        // a mix wants about what the species need for their part of the 18 m²
        const want = z.planting!.reduce((s, p) => s + 18 * p.share * speciesById(p.species)!.perM2!, 0), is = groups.reduce((s, g) => s + g.count, 0);
        expect(is / want).toBeGreaterThan(0.75);
        expect(is / want).toBeLessThan(1.25);
    });
    it('comes out at its shares also where it is small or narrow', () => {
        for (const [w, h] of [[6, 2.2], [5, 2], [12, 1.6], [4, 4]] as const) for (const m of MIXES) {
            const {d, z} = bed({polygon: [{x: 0.3, y: 0.1}, {x: 0.3 + w, y: 0.1}, {x: 0.3 + w, y: 0.1 + h}, {x: 0.3, y: 0.1 + h}]});
            setMix(z, m.id);
            bedPlantsOf(d, 'z').forEach((g, k) => {
                const want = w * h * z.planting![k]!.share * g.species.perM2!;
                expect(Math.abs(g.count - want), `${m.id} ${w}×${h} ${g.species.id}: ${g.count} of ${want.toFixed(1)}`).toBeLessThanOrEqual(Math.max(3, want * 0.5));
            });
        }
    });
    it('goes round what lies on it', () => {
        const {d} = bed();
        d.zones['hole'] = {id: 'hole', levelId: d.levels[0]!.id, kind: 'paving', height: 0.03, finish: {material: 'paving'}, polygon: [{x: 2, y: 1}, {x: 4, y: 1}, {x: 4, y: 2}, {x: 2, y: 2}]};
        const places = bedPlantsOf(d, 'z').flatMap(g => g.places);
        expect(places.length).toBeGreaterThan(30);
        expect(places.filter(p => p.x > 2 && p.x < 4 && p.y > 1 && p.y < 2)).toEqual([]);
    });
    it('keeps the plants in the middle where they are when a corner is moved', () => {
        const {d, z} = bed({polygon: [{x: 0, y: 0}, {x: 14, y: 0}, {x: 14, y: 6}, {x: 0, y: 6}]}), at = () => new Set(bedPlantsOf(d, 'z').flatMap(g => g.places.filter(p => p.x < 9).map(p => `${g.species.id} ${p.x.toFixed(3)} ${p.y.toFixed(3)}`)));
        const before = at();
        z.polygon[2] = {x: 14.6, y: 6.2};
        const after = at();
        expect([...before].filter(x => after.has(x)).length / before.size).toBeGreaterThan(0.9);
    });
    it('counts a large one without drawing every plant', () => {
        const {d} = bed({polygon: [{x: 0, y: 0}, {x: 40, y: 0}, {x: 40, y: 20}, {x: 0, y: 20}]}), groups = bedPlantsOf(d, 'z');
        expect(groups.reduce((s, g) => s + g.places.length, 0)).toBeLessThanOrEqual(MOST_DRAWN * 1.05);
        expect(groups.reduce((s, g) => s + g.count, 0)).toBeGreaterThan(3000);
    });
    it('can be changed by share, and the shares stay a whole', () => {
        const {z} = bed(), whole = () => z.planting!.reduce((s, p) => s + p.share, 0);
        expect(mixOfPlanting(z.planting)).toBe('dry');
        setShare(z, 'lavender', 0.5);
        expect(z.planting!.find(p => p.species === 'lavender')!.share).toBeCloseTo(0.5, 3);
        expect(whole()).toBeCloseTo(1, 3);
        expect(mixOfPlanting(z.planting)).toBeUndefined();
        addToBed(z, 'hosta');
        expect(z.planting!.at(-1)!.species).toBe('hosta');
        expect(whole()).toBeCloseTo(1, 3);
        setShare(z, 'hosta', 0);
        expect(z.planting!.some(p => p.species === 'hosta')).toBe(false);
    });
    it('comes apart into single plants where they stood, and together again with undo', () => {
        const {d} = bed({kind: 'flowerbed', finish: {material: 'flower-bed'}}), s = new Store(d), places = bedPlantsOf(d, 'z').flatMap(g => g.places);
        s.update('x', x => void resolvePlanting(x, 'z'));
        const items = Object.values(s.doc.items);
        expect(items.map(i => [i.x, i.y])).toEqual(places.map(p => [p.x, p.y]));
        expect(s.doc.zones['z']).toMatchObject({kind: 'soil', finish: {material: 'soil'}});
        expect(s.doc.zones['z']!.planting).toBeUndefined();
        s.undo();
        expect(s.doc).toEqual(d);
    });
    it('only grows what there is', () => {
        for (const m of MIXES) {
            expect(m.planting.reduce((s, p) => s + p.share, 0), m.id).toBeCloseTo(1, 6);
            for (const p of m.planting) expect(speciesById(p.species), p.species).toBeDefined();
        }
        for (const s of LOW) if (s.type === 'garden-perennial') expect(s.perM2, s.id).toBeGreaterThan(0);
        // of a later version: the rest of the bed is there all the same
        expect(bedPlantsOf(bed({planting: [{species: 'moon-flower', share: 0.5}, {species: 'hosta', share: 0.5}]}).d, 'z').map(g => g.species.id)).toEqual(['hosta']);
    });
});

describe('planting, in a file, on the plan and with the assistant', () => {
    it('is kept in a file', () => {
        const {d} = bed();
        d.barriers['h'] = {...hedge({cut: 'trapeze', thickness: 0.5, perMetre: 4}).b, levelId: d.levels[0]!.id};
        const back = readHome(JSON.parse(JSON.stringify(d))).doc!;
        expect(back.zones['z']).toEqual(d.zones['z']);
        expect(back.barriers['h']).toEqual(d.barriers['h']);
    });
    it('has its plants and names on the plan', () => {
        const {d} = bed();
        d.barriers['h'] = {...hedge({perMetre: 3}).b, levelId: d.levels[0]!.id};
        const plan = planScene(d, d.levels[0]!.id, {plantNames: true, furniture: 'all', floors: true, wash: () => '#abc', language: 'de'} as never);
        expect(plan.texts.find(x => x.key === 'hedge:h')?.lines[0]!.text).toMatch(/^(Hainbuche|Hornbeam), 48$/);
        expect(JSON.stringify(plan.nodes).match(/bed-plant/g)?.length).toBe(d.zones['z']!.planting!.length);
    });
    it('is done by the assistant, for new ones and for what is there', () => {
        const s = new Store(empty()), refs = new Refs(), b = new Bench(s.doc, s.doc.levels[0]!.id, refs, (d, r) => s.derive(d, r)), go = (...ops: Record<string, unknown>[]) => carryOut(b, ops).lines.join('\n');
        const said = go({op: 'fence', kind: 'hedge', points: [[0, 0], [10, 0]], species: 'yew', as: 'hedge'}, {op: 'ground', kind: 'flowerbed', points: [[0, 2], [5, 2], [5, 4], [0, 4]], planting: 'shade', as: 'bed'});
        expect(said).toMatch(/of yew, cut box/);
        const h = Object.values(b.doc.barriers)[0]!, z = Object.values(b.doc.zones)[0]!;
        expect(mixOfPlanting(z.planting)).toBe('shade');
        expect(go({op: 'plant', target: refs.name('barrier', h.id), cut: 'round', thickness: 0.6, per_metre: 2})).toMatch(/cut round, 0.6 thick, 20 plants/);
        expect(go({op: 'plant', target: refs.name('zone', z.id), planting: 'lavender 3, hosta 1'})).toMatch(/planted with \d+ lavender, \d+ hosta/);
        expect(Object.values(b.doc.zones)[0]!.planting).toEqual([{species: 'lavender', share: 0.75}, {species: 'hosta', share: 0.25}]);
        expect(tell(b.doc, refs)).toMatch(/of yew, cut round[\s\S]*|planted with/);
        expect(go({op: 'plant', target: refs.name('zone', z.id), planting: 'rhubarbarum 3'})).toMatch(/there is no plant/);
        expect(go({op: 'plant', target: refs.name('zone', z.id), resolve: true})).toMatch(/\d+ single plants/);
        expect(Object.keys(b.doc.items).length).toBeGreaterThan(20);
    });
});
