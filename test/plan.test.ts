import {describe, expect, it} from 'vitest';
import {chains, fmtMeasure} from '../src/plan2d/dimensions.ts';
import {ZONE_DEFAULTS} from '../src/geom/outside.ts';
import {layingDefs} from '../src/plan2d/patterns.ts';
import type {HomeDoc} from '../src/model/types.ts';
import {planSvg} from '../src/plan2d/export.ts';
import {readable} from '../src/plan2d/overlay.ts';
import {pick} from '../src/plan2d/pick.ts';
import {facesOf, outlinesOf} from '../src/plan2d/geometry.ts';
import {washPaper} from '../src/plan2d/palette.ts';
import {planScene, visualCentre} from '../src/plan2d/scene.ts';
import {between, fitted, holding, niceStep, shows, toPlan, toScreen, zoomed} from '../src/plan2d/viewport.ts';
import {textSvg} from '../src/plan2d/text.ts';
import {demoHome} from '../src/model/demo.ts';
import {planSeed} from '../e2e/plan-seed.ts';

describe('viewport', () => {
    it('zooms about a point', () => {
        const v = {x: 1, y: 2, scale: 50}, at = {x: 300, y: 120}, w = zoomed(v, at, 1.7);
        const p = toPlan(v, at), q = toScreen(w, p);
        expect(q.x).toBeCloseTo(at.x, 9);
        expect(q.y).toBeCloseTo(at.y, 9);
    });
    it('steps in 1, 2, 5', () => {
        expect(niceStep(100, 12)).toBeCloseTo(0.2);
        expect(niceStep(60, 60)).toBeCloseTo(1);
        expect(niceStep(2, 12)).toBeCloseTo(10);
    });
    it('fits into any view', () => {
        const v = fitted([{p: {x: 0, y: 0}}, {p: {x: 10, y: 8}}], {w: 800, h: 600}, {left: 50, top: 50, right: 50, bottom: 50});
        expect(toScreen(v, {x: 5, y: 4})).toEqual({x: expect.closeTo(400), y: expect.closeTo(300)});
        expect(v.scale).toBeCloseTo(62.5);
    });
});

describe('a view that follows', () => {
    const size = {w: 500, h: 400}, e = {left: 20, top: 20, right: 20, bottom: 20}, v = {x: 0, y: 0, scale: 50};
    it('stays when all is there, moves when it fits, gets smaller when it must', () => {
        expect(holding(v, [{p: {x: 2, y: 2}}, {p: {x: 5, y: 5}}], size, e)).toEqual(v);
        const moved = holding(v, [{p: {x: 6, y: 2}}, {p: {x: 12, y: 5}}], size, e);
        expect(moved.scale).toBe(50);
        expect(toScreen(moved, {x: 12, y: 0}).x).toBeCloseTo(480, 6);
        const long = [{p: {x: 0, y: 2}}, {p: {x: 20, y: 5}}], small = holding(v, long, size, e);
        expect(small.scale).toBeCloseTo(23, 4);
        expect(shows(small, long, size, 19.9)).toBe(true);
    });
    it('counts what stands off in pixels', () => {
        const list = [{p: {x: 0, y: 0}, out: {x: -1, y: 0}, clear: 0.5, px: 60}, {p: {x: 10, y: 1}}], f = fitted(list, size, e);
        expect(f.scale).toBeCloseTo((460 - 60) / 10.5, 4);
    });
    it('goes from one view to the other', () => {
        const to = {x: 4, y: 1, scale: 20};
        expect(between(v, to, 0)).toEqual({x: 0, y: 0, scale: 50});
        const end = between(v, to, 1);
        expect([end.x, end.y, end.scale]).toEqual([expect.closeTo(4), expect.closeTo(1), expect.closeTo(20)]);
    });
});

describe('text', () => {
    it('writes measures with raised millimetres', () => {
        expect(fmtMeasure(3.015).replace(',', '.')).toBe('3.01⁵');
        expect(fmtMeasure(0.365).replace(',', '.')).toBe('0.36⁵');
        expect(fmtMeasure(2).replace(',', '.')).toBe('2.00');
        // only the half centimetre is raised
        expect(fmtMeasure(2.368).replace(',', '.')).toBe('2.368');
    });
    it('says when a number is rounded', () => {
        expect(fmtMeasure(1.4325).replace(',', '.')).toBe('≈1.433');
        expect(fmtMeasure(1.4325, true).replace(',', '.')).toBe('≈1.433');
        expect(fmtMeasure(3.0152).replace(',', '.')).toBe('≈3.01⁵');
        // arithmetic is not a rounded measure
        expect(fmtMeasure(0.1 + 0.2)).not.toContain('≈');
        expect(fmtMeasure(10.365 - 0.365)).not.toContain('≈');
    });
    it('is never upside down', () => {
        expect(readable({x: 5, y: 0}, {x: 0, y: 0})).toBeCloseTo(0);
        expect(readable({x: 0, y: 0}, {x: 0, y: 5})).toBeCloseTo(-90);
        expect(readable({x: 0, y: 5}, {x: 0, y: 0})).toBeCloseTo(-90);
    });
    it('finds the inside of an L', () => {
        const c = visualCentre({polygon: [{x: 0, y: 0}, {x: 8, y: 0}, {x: 8, y: 2}, {x: 2, y: 2}, {x: 2, y: 8}, {x: 0, y: 8}]});
        expect(c.r).toBeGreaterThan(0.95);
    });
});

describe('the seed house', () => {
    const doc = planSeed(), o = {tolerance: 0.1, furniture: true, roof: true, selection: []};
    it('is measured along every side', () => {
        const list = chains(doc, 'eg');
        const north = list.filter(x => x.key.startsWith('chain:n:1:'));
        expect(north.reduce((s, x) => s + x.b.x - x.a.x, 0)).toBeCloseTo(10, 3);
        expect(list.some(x => Math.abs(x.b.x - x.a.x - 1.51) < 1e-3)).toBe(true);
    });
    it('draws a cross gable: a second ridge and two valleys', () => {
        const home = structuredClone(doc), roof = home.roofs['roof']!;
        home.dormers = {};
        const slope = {type: 'slope' as const, pitch: 38}, gable = {type: 'gable' as const, pitch: 38};
        roof.footprint = [[0, 0], [10, 0], [10, 8], [7, 8], [3, 8], [0, 8]].map(([x, y]) => ({x: x!, y: y!}));
        roof.edges = [slope, gable, slope, gable, slope, gable];
        const svg = planScene(home, 'og', {furniture: true, roof: true, below: true, floors: true, dimensions: true, wash: washPaper}).nodes.find(x => x.key === 'roof')!.svg;
        const lines = (cls: string): number => (new RegExp(`${cls}" d="([^"]*)`).exec(svg)?.[1]?.match(/M/g) ?? []).length;
        expect(lines('roof-valley')).toBe(2);
        expect(lines('roof-ridge')).toBeGreaterThanOrEqual(2);
    });
    it('says no piece of a side twice', () => {
        for (const home of [doc, demoHome()]) for (const level of home.levels) {
            const all = chains(home, level.id).map(x => [x.key.split(':')[1], ...[x.a.x, x.a.y, x.b.x, x.b.y].map(q => q.toFixed(2))].join(' '));
            expect(new Set(all).size).toBe(all.length);
        }
    });
    it('names a room before it says how large it is', () => {
        const x = {key: 'room:r', p: {x: 0, y: 0}, space: 3, free: {w: 3, h: 3}, lines: [{cls: 'name' as const, text: 'Hauswirtschaft'}, {cls: 'sub' as const, text: '5,82 m²'}]};
        const words = (scale: number): string[] => [...textSvg(x, {x: 0, y: 0, scale}).matchAll(/>([^<]+)<\/text>/g)].map(m => m[1]!);
        expect(words(60)).toEqual(['Hauswirtschaft', '5,82 m²']);
        // broken between its words before anything is cut, and never so short that it could be another room
        expect(words(26).slice(0, 2)).toEqual(['Haus-', 'wirtschaft']);
        const other = {...x, lines: [{cls: 'name' as const, text: 'Schwimmhalle'}]};
        expect(textSvg({...other, free: {w: 2.4, h: 2}}, {x: 0, y: 0, scale: 30})).toMatch(/data-cut="Schwimmhalle".*>Schwim[a-z]*…</);
        expect(textSvg({...other, free: {w: 1.2, h: 2}}, {x: 0, y: 0, scale: 30})).toMatch(/data-cut="Schwimmhalle"><\/g>/);
        expect(textSvg({...x, lines: [{cls: 'name', text: 'Wohnen, Essen, Kochen'}], free: {w: 3.8, h: 3}}, {x: 0, y: 0, scale: 30})).not.toContain('…');
        expect(textSvg({...x, free: {w: 3, h: 0.5}}, {x: 0, y: 0, scale: 60})).not.toContain('m²');
        expect(words(12)).toEqual([]);
    });
    it('gives small things first and the wall beside them', () => {
        expect(pick(doc, 'eg', {x: 2.4, y: 5.9}, o)).toMatchObject({id: 'coffee'});
        expect(pick(doc, 'eg', {x: 3.3, y: 5.9}, o)).toMatchObject({id: 'rug'});
        expect(pick(doc, 'eg', {x: 2.4, y: 5.9}, {...o, selection: [{kind: 'item', id: 'rug'}]})).toMatchObject({id: 'rug'});
        expect(pick(doc, 'eg', {x: 9.9, y: 1}, o)).toMatchObject({kind: 'wall', id: 'e', part: 'left'});
        expect(pick(doc, 'eg', {x: 9.6, y: 1}, o)).toMatchObject({kind: 'wall', id: 'e'});
        expect(pick(doc, 'eg', {x: 30, y: 30}, o)).toBeNull();
        // the crown of a tree outside reaches into the house, but whoever points into a room means the room
        const like = Object.values(doc.items)[0]!, tree = {...like, id: 'tree', levelId: 'eg', type: 'tree-broadleaf', x: 12, y: 1, w: 6, d: 6};
        const garden = {...doc, items: {...doc.items, tree}};
        expect(pick(garden, 'eg', {x: 9.2, y: 1}, o)).toEqual(pick(doc, 'eg', {x: 9.2, y: 1}, o));
        expect(pick(garden, 'eg', {x: 13, y: 1}, o)).toMatchObject({id: 'tree'});
        expect(pick(doc, 'og', {x: 5, y: -0.4}, o)).toMatchObject({kind: 'roof', part: 'edge:0'});
    });
    it('draws the attic under its roof: ridge, height lines, living area', () => {
        const s = planScene(doc, 'og', {furniture: true, roof: true, below: true, floors: true, dimensions: true, wash: washPaper});
        const roof = s.nodes.find(x => x.key === 'roof')!.svg;
        // the ridge lies in the middle and runs out to the verge
        expect(roof).toMatch(/roof-ridge" d="M(-0\.3|10\.3) 4L/);
        expect(s.nodes.filter(x => x.layer === 'heights').length).toBeGreaterThanOrEqual(2);
        const bed = s.texts.find(x => x.key === 'room:r-bed')!;
        expect(bed.lines).toHaveLength(3);
        // the name does not stand on the ridge
        expect(Math.abs(bed.p.y - 4)).toBeGreaterThan(0.3);
        expect(s.texts.filter(x => x.key.startsWith('slope:')).map(x => x.lines[0]!.text)).toContain('38°');
    });
    it('draws no line where walls run into each other', () => {
        const d = facesOf(outlinesOf(doc, 'eg').get('n')!);
        // two faces, the inner one interrupted by the partitions
        expect(d.length).toBeGreaterThanOrEqual(2);
        for (const l of d) for (let i = 1; i < l.length; i++) expect(Math.abs(l[i]!.y - l[i - 1]!.y)).toBeLessThan(1e-6);
    });
    it('is written as a file that stands alone', () => {
        const s = planSvg(doc, 'eg');
        expect(s).toMatch(/^<svg xmlns=/);
        expect(s).not.toMatch(/var\(--|color-mix|NaN|undefined|non-scaling/);
        // a real sheet at a real scale: 10 m are 100 mm
        expect(s).toMatch(/width="(210|297)mm" height="(297|210)mm"/);
        const [, , view] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(s)!, k = Number(/scale\(([\d.]+)\)">/.exec(s)![1]);
        expect((10 * k) / Number(view) * Number(/height="(\d+)mm"/.exec(s)![1])).toBeCloseTo(100, 1);
        expect(s).toMatch(/id="title".*M 1 : 100|id="title"[^]*Scale 1 : 100/);
        expect(planSvg(doc, 'eg', {margin: 32})).toMatch(/width="164mm"/);
        expect(s.split('<g').length).toBe(s.split('</g>').length);
    });
    it('takes a larger sheet for the garden, and draws it lightly while the chains stand in it', () => {
        const wide = structuredClone(doc) as HomeDoc;
        wide.barriers['f'] = {id: 'f', levelId: 'eg', kind: 'fence', points: [{x: -8, y: -8}, {x: 18, y: -8}, {x: 18, y: 16}], height: 1} as unknown as HomeDoc['barriers'][string];
        const s = planSvg(wide, 'eg');
        expect(s).toMatch(/width="(297|420)mm" height="(420|297)mm"/);
        const fence = (dimensions: boolean) => planScene(wide, 'eg', {furniture: true, roof: true, below: true, floors: true, dimensions, wash: washPaper}).nodes.find(x => x.key === 'barrier:f')!.svg;
        expect(fence(true)).toContain('class="pale"');
        expect(fence(false)).not.toContain('pale');
    });
    it('draws the house alone when the garden is switched off', () => {
        const wide = structuredClone(doc) as HomeDoc;
        const line = {kind: 'fence', height: 1};
        // one in the garden, one that crosses the drawing's frame beside the house, a railing in a room
        Object.assign(wide.barriers, {
            f: {...line, id: 'f', levelId: 'eg', points: [{x: -8, y: -8}, {x: 18, y: -8}]}, g: {...line, id: 'g', levelId: 'eg', points: [{x: -2, y: -1}, {x: 4, y: -1}]},
            h: {...line, id: 'h', levelId: 'eg', points: [{x: 1, y: 6}, {x: 2, y: 6}]}, up: {...line, id: 'up', levelId: 'og', points: [{x: 2, y: 9}, {x: 5, y: 9}]},
        });
        Object.assign(wide.items, {tree: {...structuredClone(wide.items['coffee']!), id: 'tree', x: -1.5, y: 3}});
        const keys = (level: string, garden: boolean) => planScene(wide, level, {furniture: true, roof: true, below: false, floors: true, dimensions: true, garden, wash: washPaper}).nodes.map(x => x.key);
        const bare = keys('eg', false);
        for (const k of ['barrier:f', 'barrier:g', 'item:tree']) { expect(keys('eg', true)).toContain(k); expect(bare).not.toContain(k); }
        expect(bare).toEqual(expect.arrayContaining(['barrier:h', 'item:coffee', 'wall:e']));
        expect(bare.some(k => k.startsWith('zone:'))).toBe(false);
        // what is on an upper storey is a balcony
        expect(keys('og', false)).toContain('barrier:up');
        const s = planSvg(wide, 'eg', {garden: false});
        expect(s).not.toContain('class="pale"');
        expect(s).toMatch(/width="(210|297)mm" height="(297|210)mm"/);
    });
    it('tells the kinds of ground apart, also from afar', () => {
        const garden = structuredClone(doc) as HomeDoc;
        garden.zones = {};
        const kinds = Object.keys(ZONE_DEFAULTS) as (keyof typeof ZONE_DEFAULTS)[];
        kinds.forEach((kind, i) => {
            const x = i * 5, at = (dx: number, dy: number) => ({x: x + dx, y: 20 + dy});
            garden.zones[kind] = {...structuredClone(ZONE_DEFAULTS[kind]), id: kind, levelId: 'eg', kind, polygon: [at(0, 0), at(4, 0), at(4, 4), at(0, 4)]};
        });
        const o = {furniture: true, roof: true, below: false, floors: true, dimensions: true, wash: washPaper};
        const fills = (d: HomeDoc) => kinds.map(k => /fill:(#\w+)/.exec(planScene(d, 'eg', o).nodes.find(x => x.key === `zone:${k}`)!.svg)![1]!);
        expect(new Set(fills(garden)).size).toBe(kinds.length);
        const {layings} = planScene(garden, 'eg', o), ink = {joint: '#000', slab: '#000', symbol: '#000'};
        // every kind but the two waters has a sign of its own, and none is lost when the plan is small
        expect(layings.filter(l => l.outside)).toHaveLength(kinds.length - 1);
        expect(layingDefs(layings.filter(l => l.outside), 10, 0.05, ink).match(/<path/g)).toHaveLength(kinds.length - 1);
        // what somebody has laid there himself keeps its look
        const bark = structuredClone(garden);
        bark.zones['flowerbed']!.finish = {material: 'bark-mulch'};
        expect(fills(bark)[kinds.indexOf('flowerbed')]).not.toBe(fills(garden)[kinds.indexOf('flowerbed')]);
    });
    it('lets the roof of a porch stand back on its storey until it is in hand', () => {
        const d = structuredClone(doc) as HomeDoc, main = Object.values(d.roofs)[0]!;
        d.roofs['porch'] = {...structuredClone(main), id: 'porch', levelId: 'eg', footprint: [{x: 12, y: 1}, {x: 15, y: 1}, {x: 15, y: 4}, {x: 12, y: 4}]};
        const of = (level: string, roofsInHand?: 'all' | Set<string>) => {
            const s = planScene(d, level, {furniture: true, roof: true, ...(roofsInHand ? {roofsInHand} : {}), below: false, floors: true, dimensions: true, wash: washPaper});
            return {svg: s.nodes.find(x => x.key === 'roof')!.svg, slopes: s.texts.filter(x => x.key.startsWith('slope:')).length};
        };
        expect(of('eg').svg).toContain('roof-edge');
        expect(of('eg').svg).not.toContain('roof-ridge');
        expect(of('eg').slopes).toBe(0);
        for (const hand of ['all', new Set(['porch'])] as const) expect(of('eg', hand as 'all' | Set<string>).svg).toContain('roof-ridge');
        // the roof of the house itself is what its storey is about
        expect(of('og').svg).toContain('roof-ridge');
    });
    it('writes one chain in one way', () => {
        const odd = structuredClone(doc) as HomeDoc, rows = new Map<string, string[]>();
        for (const x of chains(odd, 'eg')) { const k = x.key.split(':').slice(0, 3).join(':'); rows.set(k, [...(rows.get(k) ?? []), x.text]); }
        for (const texts of rows.values()) if (texts.some(q => /[.,]\d{3}$/.test(q))) expect(texts.join(' ')).not.toContain('⁵');
        expect(fmtMeasure(1.135, true).replace(',', '.')).toBe('1.135');
    });
});
