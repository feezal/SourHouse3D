import {describe, expect, it} from 'vitest';
import {games} from '../src/catalog/sets/games.ts';
import {allItemTypes, resolveParams, sizesFor} from '../src/catalog/index.ts';
import {groupOf, placesOf} from '../src/catalog/groups.ts';
import {findItems} from '../src/catalog/search.ts';
import type {ItemPart, ItemSize, Params} from '../src/catalog/types.ts';
import {bodiesOf, bounds, checkSet} from './catalog-kit.ts';

const [billiards, football] = games as [typeof games[number], typeof games[number]];
// the balls are higher than the rail, as they are: the table's height is that of its rail
checkSet('games: billiards', [billiards], {slack: 0.023, maxTriangles: 6500});
checkSet('games: table football', [football], {maxTriangles: 7500});

const build = (type: typeof billiards, size: ItemSize = type.size, given: Params = {}): ItemPart[] => type.build(size, resolveParams(type, given));
const extent = (mesh: ItemPart['mesh']): number[] => {
    // only the corners a body uses: it shares the mesh with the others
    const b = bounds([{...mesh, positions: Float32Array.from([...mesh.indices].flatMap(i => [...mesh.positions.subarray(i * 3, i * 3 + 3)]))}]);
    return b.max.map((x, i) => x - b.min[i]!);
};
const triangles = (mesh: ItemPart['mesh']): number => mesh.indices.length / 3;
const fact = (type: typeof billiards, id: string, size: ItemSize, given: Params = {}): string => type.facts!(size, resolveParams(type, given)).find(f => f.id === id)!.value.en;
const ids = (text: string): string[] => findItems(allItemTypes(), {text}).map(h => h.type.id);

describe('the billiard table', () => {
    it('comes in the sizes one can buy, and says its playing field', () => {
        const fields = sizesFor(billiards).map(s => fact(billiards, 'field', s.size, s.params));
        expect(fields).toEqual(['1.98 × 0.99 m', '2.24 × 1.12 m', '2.54 × 1.27 m', '2.10 × 1.05 m', '2.84 × 1.42 m']);
        expect(billiards.size).toEqual(sizesFor(billiards)[1]!.size);
        // a field is twice as long as wide, whatever the table
        for (const s of sizesFor(billiards)) expect((s.size.w - 0.3) / (s.size.d - 0.3)).toBeCloseTo(2, 5);
        expect(fact(billiards, 'play', billiards.size)).toBe('5.14 × 4.02 m');
    });
    it('has six pockets for pool and none for carom', () => {
        const pockets = (kind: string) => billiards.symbol!(billiards.size, resolveParams(billiards, {kind, balls: false})).filter(p => p.style === 'line' && /a0\.0(62|58) /.test(p.d)).length;
        expect(pockets('pool')).toBe(6);
        expect(pockets('carom')).toBe(0);
        // fifteen and the white one; seven of them are striped: white, with a band
        const bodies = (kind: string) => build(billiards, billiards.size, {kind}).filter(p => p.slot === 'balls').flatMap(p => bodiesOf(p.mesh)).map(triangles);
        expect(bodies('pool').filter(n => n >= 120).length).toBe(9);
        expect(bodies('pool').filter(n => n === 72).length).toBe(7);
        expect(bodies('carom').filter(n => n >= 120).length).toBe(3);
    });
    it('keeps balls and pockets as they are when it is pulled larger or smaller', () => {
        for (const size of [{...billiards.size, ...billiards.min}, {...billiards.size, ...billiards.max}]) {
            const white = build(billiards, size).filter(p => p.slot === 'balls').flatMap(p => bodiesOf(p.mesh)).filter(b => triangles(b) >= 120).map(extent);
            expect(white.length).toBe(9);
            for (const e of white) for (const k of [0, 1, 2]) expect(e[k]!).toBeCloseTo(0.05715, 2);
            const cups = build(billiards, size).filter(p => p.slot === 'pockets').flatMap(p => bodiesOf(p.mesh)).map(extent).filter(e => e[1]! > 0.09);
            expect(cups.length).toBe(6);
            for (const e of cups) expect(Math.abs(e[0]! - e[2]!)).toBeLessThan(0.002);
        }
    });
    it('is as high as its rail without the balls, and has neither balls nor cues then', () => {
        const parts = build(billiards, billiards.size, {balls: false});
        expect(parts.map(p => p.slot)).not.toContain('balls');
        expect(parts.map(p => p.slot)).not.toContain('cues');
        expect(bounds(parts.map(p => p.mesh)).max[1]).toBeCloseTo(0.8, 2);
    });
    it('shows the room a player needs only when asked, a cue behind every cushion', () => {
        const dashes = (room: boolean) => billiards.symbol!(billiards.size, resolveParams(billiards, {room})).filter(p => p.style === 'dash');
        expect(dashes(false)).toEqual([]);
        expect(dashes(true).length).toBe(1);
        // it begins left of the field by the length of a cue
        expect(dashes(true)[0]!.d).toMatch(/^M-1\.12 -2\.01h/);
    });
});

describe('table football', () => {
    it('has two teams of eleven on eight rods, four handles on either side', () => {
        const parts = build(football), figures = (slot: string) => bodiesOf(parts.find(p => p.slot === slot)!.mesh).map(extent).filter(e => e[1]! > 0.1);
        expect(figures('team-a').length).toBe(11);
        expect(figures('team-b').length).toBe(11);
        const rods = bodiesOf(parts.find(p => p.slot === 'rods')!.mesh).map(extent).filter(e => e[2]! > 1);
        expect(rods.length).toBe(8);
        const handles = bodiesOf(parts.find(p => p.slot === 'handles')!.mesh).filter(b => extent(b)[2]! > 0.1).map(b => Math.sign(bounds([{...b, positions: Float32Array.from([...b.indices].flatMap(i => [...b.positions.subarray(i * 3, i * 3 + 3)]))}]).max[2]!));
        expect(handles.filter(s => s > 0).length).toBe(4);
        expect(handles.filter(s => s < 0).length).toBe(4);
    });
    it('counts its rods into its depth, and says how large the cabinet is without them', () => {
        expect(fact(football, 'cabinet', football.size)).toBe('1.40 × 0.75 m');
        expect(fact(football, 'field', football.size)).toBe('1.20 × 0.68 m');
    });
    it('keeps its figures as they are when it is pulled larger or smaller', () => {
        for (const size of [{...football.size, ...football.min}, {...football.size, ...football.max}]) {
            const figures = bodiesOf(build(football, size).find(p => p.slot === 'team-a')!.mesh).map(extent).filter(e => e[1]! > 0.1);
            expect(figures.length).toBe(11);
            for (const e of figures) expect(e[1]!).toBeCloseTo(0.106, 3);
        }
    });
});

describe('where the games are found', () => {
    it('has a group of their own, in the living room and the cellar', () => {
        for (const t of games) {
            expect(groupOf(t).id).toBe('games');
            expect(placesOf(t)).toEqual(['living', 'utility']);
        }
    });
    it('finds them by what people call them', () => {
        for (const word of ['billard', 'pool', 'snooker', 'Poolbillard', 'queue', 'billiards']) expect(ids(word), word).toContain('billiard-table');
        for (const word of ['kicker', 'Tischkicker', 'Tischfußball', 'tischfussball', 'foosball', 'table soccer']) expect(ids(word), word).toContain('table-football');
        expect(ids('billard')[0]).toBe('billiard-table');
        expect(ids('kicker')[0]).toBe('table-football');
        expect(ids('hobbyraum')).toEqual(expect.arrayContaining(['billiard-table', 'table-football']));
    });
});
