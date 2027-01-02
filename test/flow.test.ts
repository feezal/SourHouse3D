import {beforeAll, describe, expect, it} from 'vitest';
import {itemType, registerItemType} from '../src/catalog/index.ts';
import {portsOf} from '../src/catalog/tech.ts';
import {roundedBox} from '../src/catalog/kit/shapes.ts';
import {flowOf, gatesOf, neighboursOf, pathOf, stillOf} from '../src/geom/flow.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {HomeDoc, Id, Item, Line, LineMedium, LinePoint} from '../src/model/types.ts';
import {P, line, put, thing} from './lines-kit.ts';

beforeAll(() => registerItemType({
    id: 'test-pool', name: {de: 'Becken', en: 'Pool'}, category: 'outdoor', size: {w: 3, d: 2, h: 1}, mount: 'floor', slots: [{id: 'body', label: {de: 'K', en: 'B'}, finish: {material: 'plastic'}}],
    build: s => [{slot: 'body', mesh: roundedBox([s.w, s.h, s.d])}], tech: {role: 'store', media: ['garden', 'water'], equipment: 'pool'},
}));

/** Puts things up in a row and joins them: `a.out` is a port of `a`. */
class Site {
    d: HomeDoc = emptyHome();
    #n = 0;
    thing(type: string, params: Item['params'] = {}): Item {
        const i = thing(this.d.levels[0]!.id, type, this.#n++ * 3, 0, {...itemType(type)!.size, elevation: itemType(type)!.elevation ?? 0, params});
        put(this.d, i);
        return i;
    }
    at(i: Item, port?: string): LinePoint {
        const p = port ? portsOf(i).find(x => x.id === port) : undefined;
        if (port && !p) throw new Error(`${i.type} has no port ${port}`);
        return p ? P(p.at[0], p.at[2], p.at[1]) : P(i.x, i.y, i.elevation);
    }
    join(medium: LineMedium, a: Item, from: string | undefined, b: Item, to: string | undefined, more: Partial<Line> = {}): Line {
        const l = line(this.d.levels[0]!.id, [this.at(a, from), this.at(b, to)], {medium, from: {item: a.id, ...(from ? {port: from} : {})}, to: {item: b.id, ...(to ? {port: to} : {})}, ...more});
        put(this.d, l);
        return l;
    }
    set(i: Item, params: Item['params']): void { this.d.items[i.id] = {...this.d.items[i.id]!, params: {...this.d.items[i.id]!.params, ...params}}; }
    /** lines that carry something, `-` before one that runs against its direction */
    runs(names: Record<string, Line>): string[] {
        const f = flowOf(this.d);
        return Object.entries(names).flatMap(([name, l]) => (f.lines.get(l.id) ?? []).map(s => (s.till < s.from ? '-' : '') + name)).sort();
    }
}
const ids = (s: ReadonlySet<Id>): Id[] => [...s].sort();

describe('the garden', () => {
    it('a tap, a hose and a sprinkler run only with the tap open, and say what is shut', () => {
        const s = new Site(), tap = s.thing('outdoor-tap', {open: false}), head = s.thing('sprinkler-impact'), hose = s.join('garden', tap, 'out', head, 'in', {kind: 'hose'});
        expect(s.runs({hose})).toEqual([]);
        expect(stillOf(s.d, 'garden')).toEqual({why: 'shut', thing: tap.id, gate: 'open'});
        s.set(tap, {open: true});
        expect(s.runs({hose})).toEqual(['hose']);
        expect(stillOf(s.d, 'garden')).toBeNull();
        expect(ids(flowOf(s.d).takes)).toEqual([head.id]);
    });
    it('a tap with a pipe behind it gives only what comes through the pipe', () => {
        const s = new Site(), entry = s.thing('water-entry', {open: false}), tap = s.thing('outdoor-tap', {open: true}), head = s.thing('sprinkler-impact');
        const pipe = s.join('water', entry, 'out', tap, 'in'), hose = s.join('garden', tap, 'out', head, 'in');
        expect(s.runs({pipe, hose})).toEqual([]);
        expect(stillOf(s.d, 'garden')).toMatchObject({why: 'shut', thing: entry.id});
        s.set(entry, {open: true});
        expect(s.runs({pipe, hose})).toEqual(['hose', 'pipe']);
    });
    it('of a box with three valves only the open zone runs', () => {
        const s = new Site(), entry = s.thing('water-entry', {open: true}), meter = s.thing('water-meter'), valve = s.thing('valve', {open: true}), tap = s.thing('outdoor-tap', {open: true});
        const box = s.thing('valve-box', {valves: 3, open1: false, open2: true, open3: false}), heads = [1, 2, 3].map(() => s.thing('sprinkler-popup'));
        const feed = [s.join('water', entry, 'out', meter, 'in'), s.join('water', meter, 'out', valve, 'in'), s.join('water', valve, 'out', tap, 'in'), s.join('garden', tap, 'out', box, 'in')];
        const [a, b, c] = heads.map((h, i) => s.join('garden', h, 'in', box, `out${i + 1}`)) as [Line, Line, Line];
        // drawn from the sprinkler to the box: it runs against the line
        expect(s.runs({a, b, c})).toEqual(['-b']);
        expect(feed.every(l => flowOf(s.d).lines.has(l.id))).toBe(true);
        s.set(box, {open2: false, open3: true});
        expect(s.runs({a, b, c})).toEqual(['-c']);
        s.set(box, {open3: false});
        expect(stillOf(s.d, 'garden')).toMatchObject({why: 'shut', thing: box.id});
        expect(gatesOf(s.d, box.id).map(g => [g.id, g.port?.id, g.open])).toEqual([['open1', 'out1', false], ['open2', 'out2', false], ['open3', 'out3', false]]);
    });
    it('a barrel gives only through a pump that runs', () => {
        const s = new Site(), barrel = s.thing('rain-barrel'), pump = s.thing('garden-pump', {on: false}), head = s.thing('sprinkler-impact');
        const out = portsOf(barrel).find(p => p.medium === 'garden')?.id, a = s.join('garden', barrel, out, pump, 'in'), b = s.join('garden', pump, 'out', head, 'in');
        expect(s.runs({a, b})).toEqual([]);
        expect(stillOf(s.d, 'garden')).toEqual({why: 'off', thing: pump.id, gate: 'on'});
        s.set(pump, {on: true});
        expect(s.runs({a, b})).toEqual(['a', 'b']);
        // straight to the sprinkler it has no pressure
        const t = new Site(), low = t.thing('rain-barrel'), dry = t.thing('sprinkler-impact'), c = t.join('garden', low, out, dry, 'in');
        expect(t.runs({c})).toEqual([]);
    });
    it('the circle of a pool runs with its pump, and the way the pump drives', () => {
        const s = new Site(), pool = s.thing('test-pool'), pump = s.thing('garden-pump', {on: true}), reel = s.thing('hose-reel');
        const a = s.join('garden', pool, undefined, pump, 'in'), b = s.join('garden', pump, 'out', reel, 'in'), c = s.join('garden', pool, undefined, reel, 'out');
        expect(s.runs({a, b, c})).toEqual(['-c', 'a', 'b']);
        s.set(pump, {on: false});
        expect(s.runs({a, b, c})).toEqual([]);
    });
    it('on a line with a branch it runs to both ends, and not into the one that is shut off', () => {
        const s = new Site(), tap = s.thing('outdoor-tap', {open: true}), one = s.thing('sprinkler-impact'), two = s.thing('sprinkler-impact'), o = s.at(tap, 'out'), e = s.at(one, 'in');
        const mid = P((o.x + e.x) / 2, (o.y + e.y) / 2, (o.z + e.z) / 2), main = s.join('garden', one, 'in', tap, 'out'), level = s.d.levels[0]!.id, end = s.at(two, 'in');
        const branch = line(level, [end, mid], {medium: 'garden', from: {item: two.id, port: 'in'}}), stub = line(level, [mid, P(mid.x, 4, mid.z)], {medium: 'garden'});
        put(s.d, branch, stub);
        expect(s.runs({main, branch, stub})).toEqual(['-branch', '-main']);
        s.d.items[one.id] = {...s.d.items[one.id]!, hidden: true};
        expect(flowOf(s.d).lines.get(main.id)!.map(x => [x.from > x.till, x.till > 0.1])).toEqual([[true, true]]);
    });
    it('a drip line takes along its whole length', () => {
        const s = new Site(), tap = s.thing('outdoor-tap', {open: true}), o = s.at(tap, 'out'), drip = line(s.d.levels[0]!.id, [o, P(o.x, 5, o.z)], {medium: 'garden', kind: 'drip', from: {item: tap.id, port: 'out'}});
        put(s.d, drip);
        expect(s.runs({drip})).toEqual(['drip']);
    });
});

describe('the house', () => {
    it('power comes from the street and from the panels, and a switched off actuator keeps it', () => {
        const s = new Site(), head = s.thing('service-head'), meter = s.thing('meter-cabinet'), board = s.thing('distribution-board'), act = s.thing('switch-actuator'), socket = s.thing('socket'), box = s.thing('socket');
        const pv = s.thing('solar-panels'), inv = s.thing('inverter'), store = s.thing('battery');
        const a = s.join('power', head, 'out', meter, 'in'), b = s.join('power', meter, 'out1', board, 'in'), c = s.join('power', board, 'out1', act, 'in'), e = s.join('power', act, 'out1', socket, 'feed'), f = s.join('power', box, 'feed', board, 'out2');
        const g = s.join('power', pv, 'out', inv, 'pv'), h = s.join('power', inv, 'battery', store, 'feed'), k = s.join('power', inv, 'house', board, 'out3');
        const all = {a, b, c, e, f, g, h, k};
        expect(s.runs(all)).toEqual(['-f', 'a', 'b', 'c', 'e', 'g', 'h', 'k']);
        s.set(act, {on1: false});
        expect(s.runs({c, e, f})).toEqual(['-f']);
        // with nothing else there the battery gives
        for (const x of [head, pv]) s.d.items[x.id] = {...s.d.items[x.id]!, hidden: true};
        expect(s.runs(all)).toEqual(['-f', '-h', 'k']);
    });
    it('a heating goes round: sent to the radiator over the manifold, and back', () => {
        const s = new Site(), boiler = s.thing('gas-boiler', {on: true}), bars = s.thing('heating-manifold'), rad = s.thing('radiator'), entry = s.thing('gas-entry', {open: true});
        const gas = s.join('gas', entry, 'out', boiler, 'gas'), a = s.join('heat', boiler, 'flow', bars, 'flow'), b = s.join('heat', bars, 'flow2', rad, 'flow'), c = s.join('heat', rad, 'return', bars, 'return2'), e = s.join('heat', boiler, 'return', bars, 'return');
        expect(s.runs({gas, a, b, c, e})).toEqual(['-e', 'a', 'b', 'c', 'gas']);
        s.set(boiler, {on: false});
        expect(s.runs({a, b, c, e})).toEqual([]);
        expect(stillOf(s.d, 'heating')).toMatchObject({why: 'off', thing: boiler.id});
    });
    it('a pipe to a washbasin that says nothing of itself supplies it; what is not joined says so', () => {
        const s = new Site(), entry = s.thing('water-entry', {open: true}), basin = s.thing('washbasin'), pipe = s.join('water', entry, 'out', basin, undefined);
        expect(s.runs({pipe})).toEqual(['pipe']);
        const t = new Site(), loose = line(t.d.levels[0]!.id, [P(0, 0), P(4, 0)]);
        expect(stillOf(t.d, 'water')).toEqual({why: 'empty'});
        put(t.d, loose);
        expect(stillOf(t.d, 'water')).toEqual({why: 'giver'});
    });
    it('a thing knows what it supplies and what supplies it, also with everything shut', () => {
        const s = new Site(), tap = s.thing('outdoor-tap', {open: false}), box = s.thing('valve-box', {valves: 2, open1: false, open2: false}), one = s.thing('sprinkler-popup'), two = s.thing('sprinkler-popup');
        const hose = s.join('garden', tap, 'out', box, 'in'), a = s.join('garden', one, 'in', box, 'out1');
        s.join('garden', box, 'out2', two, 'in');
        const near = neighboursOf(s.d, box.id);
        expect(near.map(x => [x.thing, x.how]).sort()).toEqual([[tap.id, 'from'], [one.id, 'to'], [two.id, 'to']].sort());
        expect(near.find(x => x.thing === one.id)!.lines).toEqual([a.id]);
        expect(neighboursOf(s.d, tap.id)).toMatchObject([{thing: box.id, how: 'to', lines: [hose.id]}]);
    });
    it('a stretch in the middle of a line is as it is drawn, in the direction it runs', () => {
        const l = line('l', [P(0, 0), P(4, 0), P(4, 3)]);
        expect(pathOf(l, {from: 6, till: 1})).toEqual([P(4, 2), P(4, 0), P(1, 0)]);
    });
});

describe('gates are read from what a thing says of itself', () => {
    it('ports that open and shut by themselves, whatever they are called, and one that is shut by the same switch that opens another', () => {
        const port = (id: string, x: number, more: object) => ({id, medium: 'power' as const, at: [x, 0.2, 0] as [number, number, number], label: {de: id, en: id}, ...more});
        registerItemType({
            id: 'test-changeover', name: {de: 'U', en: 'C'}, category: 'smarthome', size: {w: 0.3, d: 0.1, h: 0.4}, mount: 'wall', slots: [{id: 'body', label: {de: 'K', en: 'B'}, finish: {material: 'plastic'}}],
            params: [{id: 'island', label: {de: 'Insel', en: 'Island'}, type: 'boolean', default: false}], build: s => [{slot: 'body', mesh: roundedBox([s.w, s.h, s.d])}],
            tech: {role: 'pass', media: ['power'], equipment: 'changeover-switch', ports: () => [port('grid', -0.1, {unless: 'island'}), port('spare', 0, {gate: 'island'}), port('house', 0.1, {})]},
        });
        const s = new Site(), head = s.thing('service-head'), pv = s.thing('solar-panels'), box = s.thing('test-changeover'), socket = s.thing('socket');
        const a = s.join('power', head, 'out', box, 'grid'), b = s.join('power', pv, 'out', box, 'spare'), c = s.join('power', box, 'house', socket, 'feed');
        expect(s.runs({a, b, c})).toEqual(['a', 'c']);
        expect(gatesOf(s.d, box.id)).toMatchObject([{id: 'island', open: false, runs: true}]);
        s.set(box, {island: true});
        expect(s.runs({a, b, c})).toEqual(['b', 'c']);
    });
});

describe('ventilation', () => {
    it('blows towards the rooms and the sky, and draws in from the rooms and the sky', () => {
        const s = new Site(), unit = s.thing('ventilation-unit', {on: false}), fresh = s.thing('air-valve', {kind: 'supply'}), used = s.thing('air-valve', {kind: 'extract'});
        const duct = {kind: 'duct'} as const, supply = s.join('air', unit, 'supply', fresh, 'duct', duct), extract = s.join('air', unit, 'extract', used, 'duct', duct), free = (port: string, x: number): Line => {
            const l = line(s.d.levels[0]!.id, [s.at(unit, port), P(x, 5, 2)], {medium: 'air', kind: 'duct', from: {item: unit.id, port}});
            put(s.d, l);
            return l;
        };
        const outdoor = free('outdoor', 20), exhaust = free('exhaust', 24), all = {supply, extract, outdoor, exhaust};
        expect(s.runs(all)).toEqual([]);
        expect(stillOf(s.d, 'air')).toEqual({why: 'off', thing: unit.id, gate: 'on'});
        s.set(unit, {on: true});
        expect(s.runs(all)).toEqual(['-extract', '-outdoor', 'exhaust', 'supply']);
        expect(neighboursOf(s.d, unit.id).map(n => [n.thing, n.how]).sort()).toEqual([[fresh.id, 'to'], [used.id, 'from']].sort());
    });
});

describe('branches that come together again', () => {
    const tank = (s: Site) => {
        const store = s.thing('water-tank'), pump = s.thing('garden-pump', {on: true});
        return {store, pump, suck: s.join('garden', store, 'out', pump, 'in')};
    };
    /** a line over its own row, so that none lies on another */
    const over = (s: Site, medium: LineMedium, a: Item, from: string, b: Item, to: string, y: number): Line => {
        const p = s.at(a, from), q = s.at(b, to);
        return s.join(medium, a, from, b, to, {points: [p, P(p.x, y, p.z), P(q.x, y, p.z), q]});
    };
    it('two hoses side by side between a pump and its tank both run, back into the same opening', () => {
        const s = new Site(), {store, pump, suck} = tank(s), near = s.thing('hose-reel'), far = s.thing('hose-reel');
        const a = over(s, 'garden', pump, 'out', near, 'in', 3), b = over(s, 'garden', near, 'out', store, 'in', 4), c = over(s, 'garden', pump, 'out', far, 'in', 9), d = over(s, 'garden', far, 'out', store, 'in', 12);
        expect(s.runs({suck, a, b, c, d})).toEqual(['a', 'b', 'c', 'd', 'suck']);
        expect(ids(flowOf(s.d).through)).toEqual([pump.id, near.id, far.id].sort());
        s.set(pump, {on: false});
        expect(s.runs({suck, a, b, c, d})).toEqual([]);
    });
    it('the second return joined to the first one with a tee', () => {
        const s = new Site(), {store, pump, suck} = tank(s), near = s.thing('hose-reel'), far = s.thing('hose-reel');
        const a = over(s, 'garden', pump, 'out', near, 'in', 3), b = over(s, 'garden', near, 'out', store, 'in', 4), c = over(s, 'garden', pump, 'out', far, 'in', 9), from = s.at(far, 'out'), tee = b.points[1]!;
        const d = line(s.d.levels[0]!.id, [tee, P(tee.x, 12, tee.z), P(from.x, 12, from.z), from], {medium: 'garden', to: {item: far.id, port: 'out'}});
        put(s.d, d);
        // drawn from the tee to the reel, so against the line
        expect(s.runs({suck, a, b, c, d})).toEqual(['-d', 'a', 'b', 'c', 'suck']);
    });
    it('three of them', () => {
        const s = new Site(), {store, pump, suck} = tank(s), reels = [0, 1, 2].map(() => s.thing('hose-reel'));
        const there = reels.map((r, k) => over(s, 'garden', pump, 'out', r, 'in', 3 + k * 4)), back = reels.map((r, k) => over(s, 'garden', r, 'out', store, 'in', 4 + k * 4));
        expect(s.runs({suck, ...Object.fromEntries(there.map((l, k) => [`there${k}`, l])), ...Object.fromEntries(back.map((l, k) => [`back${k}`, l]))})).toHaveLength(7);
    });
    it('two radiators on one flow and one return', () => {
        const s = new Site(), boiler = s.thing('gas-boiler', {on: true}), one = s.thing('radiator'), two = s.thing('radiator');
        const a = over(s, 'heat', boiler, 'flow', one, 'flow', 3), b = over(s, 'heat', one, 'return', boiler, 'return', 5), c = over(s, 'heat', boiler, 'flow', two, 'flow', 7), d = over(s, 'heat', two, 'return', boiler, 'return', 9);
        expect(s.runs({a, b, c, d})).toEqual(['a', 'b', 'c', 'd']);
        expect(neighboursOf(s.d, boiler.id).filter(n => n.medium === 'heat').map(n => n.how)).toEqual(['to', 'to']);
    });
    it('a ring of hoses runs away from the tap on both sides; what ends nowhere stands still', () => {
        const s = new Site(), tap = s.thing('outdoor-tap', {open: true}), head = s.thing('sprinkler-impact'), o = s.at(tap, 'out'), e = s.at(head, 'in'), level = s.d.levels[0]!.id, hose = {medium: 'garden', kind: 'hose'} as const;
        // from the tap to the tee, round on two sides, and from the other tee to the sprinkler
        const t = P(o.x, 4), u = P(o.x, 10), lead = line(level, [o, t], {...hose, from: {item: tap.id, port: 'out'}}), left = line(level, [u, P(-8, 10), P(-8, 4), t], hose), right = line(level, [t, P(6, 4), P(6, 10), u], hose);
        const last = line(level, [u, P(e.x, 10), e], {...hose, to: {item: head.id, port: 'in'}}), dead = line(level, [P(-8, 7), P(-12, 7)], hose), loop = line(level, [P(6, 7), P(9, 7), P(9, 9), P(6, 7)], hose);
        put(s.d, lead, left, right, last, dead, loop);
        expect(s.runs({lead, left, right, last, dead})).toEqual(['-left', 'last', 'lead', 'right']);
        expect(s.runs({loop})).toEqual([]);
    });
    it('is quick in a large house', () => {
        const s = new Site(), {store, pump} = tank(s);
        for (let k = 0; k < 100; k++) {
            const r = s.thing('hose-reel');
            over(s, 'garden', pump, 'out', r, 'in', 3 + k * 2);
            over(s, 'garden', r, 'out', store, 'in', 4 + k * 2);
        }
        const before = performance.now(), flow = flowOf(s.d), ms = performance.now() - before;
        expect(flow.lines.size).toBe(201);
        expect(ms).toBeLessThan(500);
    });
});
