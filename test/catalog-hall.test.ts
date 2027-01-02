import {describe, expect, it} from 'vitest';
import {hall} from '../src/catalog/sets/hall.ts';
import {allItemTypes, itemType, resolveParams} from '../src/catalog/index.ts';
import {groupOf, groupsOf} from '../src/catalog/groups.ts';
import {findItems} from '../src/catalog/search.ts';
import {Model} from '../src/catalog/kit/index.ts';
import {dressHooks, dressRail, hookPlan, railPlan} from '../src/catalog/kit/clothes.ts';
import type {Fill, Wear} from '../src/catalog/kit/clothes.ts';
import type {ItemPart, ItemSize, ItemType, Params} from '../src/catalog/types.ts';
import {hangingOf} from '../src/build/hung.ts';
import {pt} from '../src/geom/vec.ts';
import {addWallChain} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import {bounds, checkSet} from './catalog-kit.ts';

const byId = (id: string): ItemType => itemType(id)!;
const onFloor = hall.filter(t => t.mount === 'floor'), hung = hall.filter(t => t.mount !== 'floor');
// a hat lies on the open stand, above its height
checkSet('hall: standing', onFloor, {slack: 0.16});
// what hangs on a wall or from the ceiling is as high as its rail or its hooks: the clothes hang down below it
checkSet('hall: on the wall and from the ceiling', hung, {slack: 1.3});

const OLD = ['coat-rack', 'coat-stand', 'hall-unit', 'clothes-rack'].map(byId);
const FILLS: Fill[] = ['none', 'few', 'full'], WEARS: Wear[] = ['mixed', 'outer', 'light'];
const build = (type: ItemType, given: Params = {}, size: ItemSize = type.size): ItemPart[] => type.build(size, resolveParams(type, given));
const isCloth = (p: ItemPart): boolean => /^deco\d$/.test(p.slot) || p.slot === 'lining' || p.slot === 'hanger';
const triangles = (parts: ItemPart[]): number => parts.reduce((s, p) => s + p.mesh.indices.length / 3, 0);
const ids = (text: string): string[] => findItems(allItemTypes(), {text}).map(h => h.type.id);

describe('coat racks and clothes rails', () => {
    it('are six, in the hall, and the rails also where one sleeps', () => {
        expect(hall.map(t => t.id)).toEqual(['clothes-rail-wall', 'clothes-rail-ceiling', 'clothes-rail-standing', 'coat-hooks', 'coat-panel', 'hall-stand-open']);
        for (const t of hall) expect(groupOf(t).id, t.id).toBe('hall');
        for (const id of ['clothes-rack', 'clothes-rail-standing', 'clothes-rail-wall', 'clothes-rail-ceiling']) expect(groupsOf(byId(id)).map(g => g.id), id).toContain('cabinets');
        expect(hall.map(t => t.mount)).toEqual(['wall', 'ceiling', 'floor', 'wall', 'wall', 'floor']);
    });
    it('are found by the words one has for them', () => {
        expect(ids('Kleiderstange')).toEqual(expect.arrayContaining(['clothes-rack', 'clothes-rail-ceiling', 'clothes-rail-standing', 'clothes-rail-wall']));
        expect(ids('Kleiderstange').slice(0, 3).toSorted()).toEqual(['clothes-rail-ceiling', 'clothes-rail-standing', 'clothes-rail-wall']);
        expect(ids('Garderobenleiste')).toContain('coat-hooks');
        expect(ids('Kleiderhaken')).toContain('coat-hooks');
        expect(ids('Mantel')).toEqual(expect.arrayContaining(['coat-panel', 'hall-stand-open', 'clothes-rail-wall']));
        expect(ids('Ankleide')).toEqual(expect.arrayContaining(['clothes-rail-ceiling', 'clothes-rail-standing']));
        expect(ids('coat hooks')[0]).toBe('coat-hooks');
    });
    it('are empty, hold a few things or are full, and empty means nothing but the piece', () => {
        for (const type of hall) {
            const [none, few, full] = FILLS.map(fill => build(type, {fill}));
            expect(none!.some(isCloth), type.id).toBe(false);
            expect(few!.some(isCloth), type.id).toBe(true);
            expect(triangles(few!), type.id).toBeGreaterThan(triangles(none!));
            expect(triangles(full!), type.id).toBeGreaterThan(triangles(few!));
            // a new one has a few things on it
            expect(resolveParams(type).fill).toBe('few');
        }
    });
    it('builds the same clothes every time, and other ones for another choice', () => {
        for (const type of [...hall, ...OLD]) for (const wear of WEARS) {
            const given = {fill: 'full', wear, coats: true, filled: true};
            const [a, b] = [build(type, given), build(type, given)];
            const head = (parts: ItemPart[]) => parts.map(p => [p.slot, Array.from(p.mesh.positions.subarray(0, 60))]);
            expect(head(a), type.id).toEqual(head(b));
        }
        const rail = byId('clothes-rail-wall');
        expect(triangles(build(rail, {fill: 'full', wear: 'outer'}))).not.toBe(triangles(build(rail, {fill: 'full', wear: 'light'})));
    });
    it('hangs what was chosen: coats and jackets, or shirts and dresses', () => {
        for (let seed = 1; seed < 30; seed++) {
            expect(railPlan([0, 2], {fill: 'full', wear: 'outer', seed}).every(p => ['jacket', 'coat', 'puffer'].includes(p.kind))).toBe(true);
            expect(railPlan([0, 2], {fill: 'full', wear: 'light', seed}).every(p => ['shirt', 'dress', 'trousers'].includes(p.kind))).toBe(true);
            expect(new Set(railPlan([0, 2], {fill: 'full', wear: 'mixed', seed}).map(p => p.kind)).size).toBeGreaterThan(3);
            const hooks = Array.from({length: 8}, (_, i) => i * 0.2);
            expect(hookPlan(hooks, {fill: 'full', wear: 'outer', seed}).every(p => ['jacket', 'coat', 'puffer', 'scarf'].includes(p.kind))).toBe(true);
            // no two of the same colour side by side
            const slots = railPlan([0, 2], {fill: 'full', wear: 'mixed', seed}).map(p => p.slot);
            expect(slots.some((s, i) => i > 0 && s === slots[i - 1])).toBe(false);
        }
    });
    it('needs no more room than its depth says, with everything on it', () => {
        for (const type of hall) for (const fill of FILLS) for (const wear of WEARS) for (const size of [type.size, {...type.size, ...type.min}, {...type.size, ...type.max}]) {
            const b = bounds(build(type, {fill, wear}, size).map(p => p.mesh)), where = `${type.id} ${fill} ${wear} ${size.w}×${size.d}`;
            expect(b.min[2]!, where).toBeGreaterThan(-size.d / 2 - 0.003);
            expect(b.max[2]!, where).toBeLessThan(size.d / 2 + 0.003);
        }
    });
    it('keeps its clothes as large as they are when it is pulled wider: there are more of them', () => {
        for (const id of ['clothes-rail-wall', 'clothes-rail-ceiling', 'clothes-rail-standing', 'hall-stand-open']) {
            const type = byId(id), cloth = (w: number) => build(type, {fill: 'full'}, {...type.size, w}).filter(p => p.slot.startsWith('deco')).map(p => p.mesh);
            const [small, large] = [cloth(type.min!.w!), cloth(type.max!.w!)].map(ms => bounds(ms));
            // across the rail they take the same, whatever its length
            expect(large!.max[2]! - large!.min[2]!, id).toBeCloseTo(small!.max[2]! - small!.min[2]!, 1);
            expect(large!.max[2]! - large!.min[2]!, id).toBeGreaterThan(0.4);
            expect(large!.max[2]! - large!.min[2]!, id).toBeLessThanOrEqual(0.465);
            expect(large!.max[0]! - large!.min[0]!, id).toBeGreaterThan(2 * (small!.max[0]! - small!.min[0]!));
        }
        expect(railPlan([0, 2.2], {fill: 'full', wear: 'mixed', seed: 1}).length).toBeGreaterThan(2 * railPlan([0, 1], {fill: 'full', wear: 'mixed', seed: 1}).length - 3);
    });
    it('hangs the rail of the wall in the middle of its depth, and says so', () => {
        const rail = byId('clothes-rail-wall'), facts = (d: number) => rail.facts!({...rail.size, d}, resolveParams(rail)).map(f => `${f.label.de}: ${f.value.de}`);
        expect(facts(0.55)).toEqual(['Stange vor der Wand: 27,5 cm', 'Kleidung hängt: bis 1,25 m unter der Stange']);
        expect(facts(0.6)[0]).toBe('Stange vor der Wand: 30 cm');
        const pipe = bounds(build(rail, {fill: 'none'}).filter(p => p.slot === 'metal').map(p => p.mesh));
        expect(pipe.max[2]).toBeCloseTo(0.014, 2);
        expect(pipe.min[1]).toBeCloseTo(0, 3);
        // nothing hangs lower than it says
        for (const type of hung) for (const wear of WEARS) expect(bounds(build(type, {fill: 'full', wear}).map(p => p.mesh)).min[1]!, type.id).toBeGreaterThan(-1.25);
    });
    it('shows on the plan what hangs there: a stroke for each hanger, a shape for each coat on a hook', () => {
        for (const id of ['clothes-rail-wall', 'clothes-rail-ceiling', 'clothes-rail-standing', 'hall-stand-open']) {
            const type = byId(id), strokes = (fill: Fill) => type.symbol!(type.size, resolveParams(type, {fill})).filter(p => p.style === 'line').length;
            expect(strokes('few'), id).toBeGreaterThan(strokes('none') + 1);
            expect(strokes('full'), id).toBeGreaterThan(strokes('few') + 3);
        }
        for (const id of ['coat-hooks', 'coat-panel', 'coat-rack', 'hall-unit']) {
            const type = byId(id), shapes = (given: Params) => type.symbol!(type.size, resolveParams(type, given)).filter(p => p.style === 'soft').length;
            expect(shapes({fill: 'none', coats: false}), id).toBe(0);
            expect(shapes({fill: 'full', coats: true}), id).toBeGreaterThan(1);
        }
    });
    it('goes with its wall when that is lowered, clothes and all, at every size; what hangs from the ceiling or stands does not', () => {
        const doc = emptyHome(), levelId = doc.levels[0]!.id;
        addWallChain(doc, levelId, [pt(0, 0), pt(8, 0), pt(8, 5), pt(0, 5), pt(0, 0)]);
        const north = Object.values(doc.walls).find(w => w.a.y === 0 && w.b.y === 0)!;
        for (const type of hall) for (const [k, size] of [type.size, {...type.size, ...type.min}, {...type.size, ...type.max}].entries()) {
            const id = `${type.id}-${k}`, y = north.thickness / 2 + size.d / 2;
            doc.items[id] = {id, levelId, type: type.id, x: 4, y: type.mount === 'ceiling' ? 2.5 : y, rotation: 0, elevation: type.mount === 'ceiling' ? 2.5 - size.h : type.elevation ?? 0, ...size};
            expect(hangingOf(doc, id)?.wall, id).toBe(type.mount === 'wall' ? north.id : undefined);
            delete doc.items[id];
        }
    });
    it('has round pegs or a strip with folding hooks, and folds out the hooks that are needed', () => {
        const type = byId('coat-hooks'), fact = (given: Params, w = 0.8) => type.facts!({...type.size, w}, resolveParams(type, given))[0]!.value.de;
        expect(fact({form: 'pegs'})).toBe('4, 6 cm vor der Wand');
        expect(fact({form: 'strip'})).toBe('7, 4,5 cm vor der Wand');
        expect(fact({form: 'pegs'}, 0.08)).toBe('1, 6 cm vor der Wand');
        const metal = (fill: Fill) => bounds(build(type, {form: 'strip', fill}).filter(p => p.slot === 'metal').map(p => p.mesh));
        // every third stands out anyway
        expect(metal('none').max[2]! + type.size.d / 2).toBeGreaterThan(0.04);
        expect(build(type, {form: 'pegs', fill: 'none'}).map(p => p.slot)).toEqual(['top']);
        // one peg alone carries a jacket
        expect(build(type, {form: 'pegs', fill: 'few'}, {...type.size, w: 0.08}).some(isCloth)).toBe(true);
    });
});

describe('the pieces that were there before', () => {
    it('keep what their switch meant: with clothes stays with clothes, without stays without', () => {
        for (const type of OLD) {
            const flag = type.id === 'clothes-rack' ? 'filled' : 'coats';
            expect(type.params!.find(p => p.id === flag)!.type, type.id).toBe('boolean');
            // a house drawn before there was a choice has the switch and nothing else
            expect(build(type, {[flag]: true}).some(isCloth), type.id).toBe(true);
            expect(build(type, {[flag]: false}).some(isCloth), type.id).toBe(false);
            expect(build(type, {[flag]: false, fill: 'full'}).some(isCloth), type.id).toBe(false);
            expect(type.silent!(resolveParams(type, {[flag]: false})), type.id).toEqual(['fill', 'wear']);
            expect(type.silent!(resolveParams(type, {[flag]: true})), type.id).toEqual([]);
            expect(triangles(build(type, {[flag]: true, fill: 'full'})), type.id).toBeGreaterThan(triangles(build(type, {[flag]: true, fill: 'few'})));
        }
        expect(OLD.map(t => resolveParams(t)[t.id === 'clothes-rack' ? 'filled' : 'coats'])).toEqual([true, false, true, true]);
    });
    it('reach no further out from the wall than their coats did', () => {
        const rack = byId('coat-rack'), unit = byId('hall-unit'), stand = byId('coat-stand'), rail = byId('clothes-rack');
        for (const wear of WEARS) for (const fill of ['few', 'full']) {
            const given = {coats: true, filled: true, wear, fill};
            // the coats of the wall rack came 17.2 cm out of its panel, those of the hall unit 17.9 cm
            expect(bounds(build(rack, given).filter(isCloth).map(p => p.mesh)).max[2]!).toBeLessThanOrEqual(-rack.size.d / 2 + 0.02 + 0.172);
            const u = bounds(build(unit, given).filter(isCloth).map(p => p.mesh));
            expect(u.max[2]!).toBeLessThanOrEqual(-unit.size.d / 2 + 0.018 + 0.179);
            expect(u.min[0]!).toBeGreaterThanOrEqual(-unit.size.w / 2);
            expect(u.max[0]!).toBeLessThanOrEqual(unit.size.w / 2);
            // above the seat
            expect(u.min[1]!).toBeGreaterThan(0.5);
            for (const type of [stand, rail]) {
                const b = bounds(build(type, given).map(p => p.mesh));
                expect(Math.max(-b.min[0]!, b.max[0]!), type.id).toBeLessThanOrEqual(type.size.w / 2 + 0.012);
                expect(Math.max(-b.min[2]!, b.max[2]!), type.id).toBeLessThanOrEqual(type.size.d / 2 + 0.012);
            }
        }
    });
});

describe('what a garment costs', () => {
    const cost = (make: (m: Model) => void): number => { const m = new Model(); make(m); return triangles(m.parts()); };
    it('stays in hand: a full rail of a metre, a long one, a row of hooks', () => {
        const rail = (len: number, lean?: boolean) => cost(m => dressRail(m, {wire: 'metal', hanger: 'hanger'}, [0, len], 1.5, 0, {fill: 'full', wear: 'mixed', seed: 2, drop: 1.25, ...(lean === undefined ? {} : {lean})}));
        const count = (len: number) => railPlan([0, len], {fill: 'full', wear: 'mixed', seed: 2}).length;
        // about 200 each on a hanger with its hook, 110 in a cupboard or on a long rail
        expect(rail(1) / count(1)).toBeLessThan(230);
        expect(rail(1, true) / count(1)).toBeLessThan(135);
        expect(rail(2.3) / count(2.3)).toBeLessThan(135);
        expect(count(1)).toBeGreaterThan(11);
        const hooks = Array.from({length: 6}, (_, i): [number, number, number] => [i * 0.22, 0, 0]);
        const hung = cost(m => dressHooks(m, {wire: 'metal'}, hooks, {fill: 'full', wear: 'outer', seed: 2, drop: 1.25, back: 0.04, depth: 0.17}));
        expect(hung / hookPlan(hooks.map(h => h[0]), {fill: 'full', wear: 'outer', seed: 2}).length).toBeLessThan(330);
        for (const type of [...hall, ...OLD]) for (const wear of WEARS) expect(triangles(build(type, {fill: 'full', wear, coats: true, filled: true}, {...type.size, ...type.max})), type.id).toBeLessThanOrEqual(6000);
    });
});
