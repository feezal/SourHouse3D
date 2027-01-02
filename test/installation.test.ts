import {beforeAll, describe, expect, it} from 'vitest';
import {hangsOn, installationOf, waysBetween} from '../src/geom/installation.ts';
import type {HomeDoc} from '../src/model/types.ts';
import {P, line, portType, put, storeOf, thing, twoStoreys} from './lines-kit.ts';

beforeAll(() => {
    portType('test-valve');
    portType('test-tap', 'sink');
    portType('test-boiler', 'pass', ['gas', 'heat']);
});

describe('joints are found', () => {
    const d = twoStoreys(), [a, b] = d.levels.map(l => l.id) as [string, string];
    const main = line(a, [P(0, 0), P(6, 0)]), branch = line(a, [P(2.0005, 0.001), P(2, 3)]), next = line(a, [P(6, 0), P(6, 2)]), cable = line(a, [P(3, 0), P(3, 2)], {medium: 'power', kind: 'cable'});
    const riser = line(a, [P(4, 0), P(4, 0, 2.75)]), above = line(b, [P(3.5, 0), P(9, 0)]), off = line(a, [P(1, 0), P(1, 3)], {hidden: true}), short = line(a, [P(5, 0.01), P(5, 2)]);
    put(d, main, branch, next, cable, riser, above, off, short);
    const x = installationOf(d);
    it('on the body of a line, at ends, and between two storeys', () => {
        const [from, to] = x.ends.get(branch.id)!;
        expect(from).toMatchObject({line: main.id});
        expect((from as {at: number}).at).toBeCloseTo(2.0005, 6);
        expect(to).toBeNull();
        expect(x.ends.get(next.id)![0]).toEqual({line: main.id, at: 6});
        expect(x.ends.get(main.id)).toEqual([null, {line: next.id, at: 0}]);
        expect(x.ends.get(riser.id)).toEqual([{line: main.id, at: 4}, {line: above.id, at: 0.5}]);
    });
    it('but not with another medium, a hidden line, or a centimetre away', () => {
        expect(x.ends.get(cable.id)).toEqual([null, null]);
        expect(x.lines.has(off.id)).toBe(false);
        expect(x.ends.get(short.id)).toEqual([null, null]);
        expect(x.lines.get(main.id)!.map(s => +s.at.toFixed(3))).toEqual([0, 2, 4, 6].map((v, i) => (i === 1 ? 2.001 : v)));
    });
});

describe('ways', () => {
    /** tap — line — valve — line with a branch — line — tap, and a longer way round */
    function house(): {d: HomeDoc; ids: Record<string, string>} {
        const d = twoStoreys(), a = d.levels[0]!.id;
        const start = thing(a, 'test-tap', 0, 0), valve = thing(a, 'test-valve', 3, 0), end = thing(a, 'test-tap', 8, 3), lone = thing(a, 'test-tap', 0, 9);
        const one = line(a, [P(0.2, 0, 0.3), P(2.8, 0, 0.3)], {from: {item: start.id, port: 'out'}, to: {item: valve.id, port: 'in'}});
        const two = line(a, [P(3.2, 0, 0.3), P(9, 0, 0.3)], {from: {item: valve.id, port: 'out'}});
        // drawn from the tap to the pipe: the way goes against it
        const three = line(a, [P(7.8, 3, 0.3), P(7.8, 0, 0.3)], {from: {item: end.id, port: 'in'}});
        const round = line(a, [P(9, 0, 0.3), P(9, 3, 0.3), P(8.2, 3, 0.3)], {to: {item: end.id, port: 'out'}});
        put(d, start, valve, end, lone, one, two, three, round);
        return {d, ids: {start: start.id, valve: valve.id, end: end.id, lone: lone.id, one: one.id, two: two.id, three: three.id}};
    }
    it('takes the shortest over lines and things', () => {
        const {d, ids} = house(), ways = waysBetween(d, ids['start']!, ids['end']!);
        expect(ways.length).toBe(1);
        const [way] = ways;
        expect(way!.medium).toBe('water');
        expect(way!.length).toBeCloseTo(2.6 + 4.6 + 3, 9);
        expect(way!.steps).toMatchObject([
            {thing: ids['start'], out: 'out'}, {line: ids['one'], from: 0}, {thing: ids['valve'], in: 'in', out: 'out'}, {line: ids['two'], from: 0},
            {line: ids['three'], till: 0}, {thing: ids['end'], in: 'in'},
        ]);
        expect(waysBetween(d, ids['start']!, ids['lone']!)).toEqual([]);
        // a closed valve, for whoever asks with one
        expect(waysBetween(d, ids['start']!, ids['end']!, id => id !== ids['valve'])).toEqual([]);
        expect(waysBetween(d, ids['end']!, ids['start']!)[0]!.steps.map(s => ('line' in s ? s.line : s.thing))).toEqual(way!.steps.map(s => ('line' in s ? s.line : s.thing)).toReversed());
    });
    it('says what hangs on a thing directly', () => {
        const {d, ids} = house();
        expect(hangsOn(d, ids['valve']!).map(x => x.thing)).toEqual([ids['start'], ids['end']]);
        expect(hangsOn(d, ids['start']!).map(x => x.thing)).toEqual([ids['valve']]);
        expect(hangsOn(d, ids['lone']!)).toEqual([]);
    });
    it('goes through no thing that only takes, over the air, and not from one medium into another', () => {
        const d = twoStoreys(), a = d.levels[0]!.id, [t, u, v] = [0, 3, 6].map(x => thing(a, 'test-tap', x, 0)), plain = thing(a, 'no-such-type', 3, 0), boiler = thing(a, 'test-boiler', 3, 5);
        const hop = (from: string, to: string, more = {}) => line(a, [P(0, 0, 1), P(3, 0, 1)], {medium: 'data', kind: 'radio', diameter: 0, from: {item: from}, to: {item: to}, ...more});
        put(d, t!, u!, v!, plain, boiler, hop(t!.id, u!.id), hop(u!.id, v!.id));
        expect(waysBetween(d, t!.id, v!.id)).toEqual([]);
        expect(waysBetween(d, t!.id, u!.id).length).toBe(1);
        put(d, hop(t!.id, plain.id), hop(plain.id, v!.id));
        // nothing is remembered of a house that can still change
        expect(waysBetween(d, t!.id, v!.id)[0]!.steps.filter(s => 'thing' in s).map(s => (s as {thing: string}).thing)).toEqual([t!.id, plain.id, v!.id]);
        put(d, hop(t!.id, boiler.id, {medium: 'gas', kind: 'pipe'}), hop(boiler.id, v!.id, {medium: 'heat', kind: 'pipe'}));
        expect(waysBetween(d, t!.id, v!.id).map(w => w.medium)).toEqual(['data']);
    });
    it('is remembered while the house is the same, and a hidden thing is not there', () => {
        const {d, ids} = house(), s = storeOf(d), x = installationOf(s.doc);
        s.update('name', y => void (y.name = 'B'));
        expect(installationOf(s.doc)).toBe(x);
        s.update('off', y => void (y.items[ids['valve']!]!.hidden = true));
        expect(installationOf(s.doc)).not.toBe(x);
        expect(installationOf(s.doc).ends.get(ids['one']!)![1]).toBeNull();
        expect(waysBetween(s.doc, ids['start']!, ids['end']!)).toEqual([]);
    });
});
