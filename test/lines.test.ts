import {beforeAll, describe, expect, it} from 'vitest';
import {HouseBuilder} from '../src/build/house.ts';
import {lineParts} from '../src/build/lines.ts';
import {CATEGORIES, LINE_SPECS, MEDIA, categoryOf, lineFinish, lineKindName, lineSpec, portsOf} from '../src/catalog/tech.ts';
import {bendRadius, centreOf, lineLength, nearestInSpace, nearestOnPlan, pieceLengths, placeAlong} from '../src/geom/lines.ts';
import {copyEntities, duplicate, mirror, partsOn, pasteEntities, remove, removeLevel, resizeItem, setOff, takeOver, translate, turn} from '../src/model/commands/index.ts';
import {setLanguage} from '../src/i18n/index.ts';
import {isBuilt} from '../src/model/lock.ts';
import {pick} from '../src/plan2d/pick.ts';
import {PAPER} from '../src/plan2d/palette.ts';
import {planScene} from '../src/plan2d/scene.ts';
import {tokens} from '../src/ui/tokens.ts';
import type {HomeDoc, LineMedium, LinePoint} from '../src/model/types.ts';
import {P, line, portType, put, storeOf, thing, twoStoreys} from './lines-kit.ts';

beforeAll(() => {
    setLanguage('de');
    portType('test-valve');
});

describe('the route of a line', () => {
    const l = {points: [P(0, 0, 0.3), P(4.2, 0, 0.3), P(4.2, 0, 1.05), P(4.2, 3, 1.05)]};
    it('measures along its points, upright pieces too', () => {
        expect(pieceLengths(l.points).map(x => +x.toFixed(6))).toEqual([4.2, 0.75, 3]);
        expect(lineLength(l)).toBeCloseTo(7.95, 9);
        // the bends of a hose are only drawn
        expect(lineLength({points: l.points})).toBe(lineLength(l));
    });
    it('finds places on it', () => {
        expect(placeAlong(l, 4.5)).toMatchObject({piece: 1, p: {x: 4.2, y: 0}});
        expect(placeAlong(l, 4.5).p.z).toBeCloseTo(0.6, 9);
        expect(placeAlong(l, -1).p).toEqual(l.points[0]);
        expect(placeAlong(l, 99).p).toEqual(l.points[3]);
        const near = nearestOnPlan(l, {x: 2, y: -0.1});
        expect([near.d, near.at, near.piece]).toEqual([0.1, 2, 0]);
        expect(nearestInSpace(l, P(4.2, 0.1, 0.5))).toMatchObject({piece: 1});
        expect(nearestInSpace(l, P(4.2, 0.1, 0.5)).at).toBeCloseTo(4.4, 9);
    });
    it('bends hoses round and leaves pipes sharp; a bend never leaves its pieces', () => {
        const pipe = {kind: 'pipe' as const, diameter: 0.018, points: l.points}, hose = {...pipe, kind: 'hose' as const, diameter: 0.026};
        expect(centreOf(pipe)).toEqual(l.points);
        const round = centreOf(hose);
        expect(round.length).toBeGreaterThan(8);
        expect([round[0], round.at(-1)]).toEqual([l.points[0], l.points[3]]);
        // beside a corner of 90° an arc begins one radius before it
        expect(nearestInSpace({points: round}, l.points[1]!).d / (bendRadius(hose) * (Math.SQRT2 - 1))).toBeCloseTo(1, 1);
        // pieces much shorter than the radius: the arcs stay within them, one after the other
        const tight = [P(0, 0), P(1, 0), P(1, 0.02), P(2, 0.02), P(2.01, 0)];
        const ats = centreOf({...hose, points: tight}).map(p => nearestInSpace({points: tight}, p));
        for (const [i, a] of ats.entries()) {
            expect(a.d).toBeLessThan(0.01);
            if (i) expect(a.at).toBeGreaterThanOrEqual(ats[i - 1]!.at - 0.011);
        }
    });
    it('survives points on top of each other and a way straight back', () => {
        for (const points of [[P(0, 0), P(0, 0)], [P(0, 0), P(1, 0), P(1, 0), P(0, 0)]]) for (const kind of ['hose', 'drip', 'pipe'] as const) {
            for (const part of lineParts(line('l', points, {kind}), 0)) for (const v of part.mesh.positions) expect(Number.isFinite(v)).toBe(true);
        }
    });
});

describe('what lines are', () => {
    it('has every medium in exactly one category, and a start for every sort', () => {
        for (const m of MEDIA) expect(CATEGORIES.filter(c => c.media.includes(m)).length, m).toBe(1);
        expect([categoryOf('gas'), categoryOf('heat'), categoryOf('garden')]).toEqual(['heating', 'heating', 'garden']);
        expect(categoryOf('steam' as LineMedium)).toBeNull();
        expect(lineSpec({medium: 'power', kind: 'cable'}).diameters[0]).toBe(0.01);
        expect(lineSpec({medium: 'data', kind: 'cable'}).diameters).toEqual([0.0075, 0.006, 0.003]);
        for (const x of LINE_SPECS) expect(x.name.de && x.name.en).toBeTruthy();
    });
    it('takes what it does not know for a grey cable', () => {
        const steam = {medium: 'steam' as LineMedium, kind: 'cable' as const};
        expect(lineFinish(steam)).toEqual(lineFinish({medium: 'power', kind: 'cable'}));
        expect(lineKindName(steam).de).toBe('Leitung');
        expect(lineFinish({medium: 'water', kind: 'pipe', color: '#112233'})).toMatchObject({material: 'metal', color: '#112233'});
        expect(lineKindName({medium: 'heat', kind: 'pipe', role: 'return'}).de).toBe('Heizungsrohr Rücklauf');
    });
});

const heights = (m: {positions: ArrayLike<number>}, k = 1): [number, number] => { const v = Array.from(m.positions).filter((_, i) => i % 3 === k); return [Math.min(...v), Math.max(...v)]; };
describe('a line that is built and drawn', () => {
    const d = twoStoreys(), up = d.levels[1]!.id;
    const pipe = line(up, [P(1, 2, 0.1), P(3, 2, 0.1)]), wifi = line(up, [P(0, 0, 1), P(3, 3, 1)], {medium: 'data', kind: 'radio', diameter: 0}), off = line(up, [P(0, 5), P(3, 5)], {hidden: true});
    const riser = line(up, [P(5, 5, 0), P(5, 5, 2.6), P(6, 5, 2.6)], {medium: 'heat'});
    put(d, pipe, wifi, off, riser);
    it('is a tube at its height in the house, for each that can be seen', () => {
        const parts = new HouseBuilder().build(d).parts.filter(p => p.ref.kind === 'line');
        expect(parts.map(p => p.key).toSorted()).toEqual([`line:${pipe.id}:tube`, `line:${riser.id}:tube`].toSorted());
        const tube = parts.find(p => p.ref.id === pipe.id)!;
        expect(tube).toMatchObject({role: 'line', levelId: up, finish: {material: 'metal'}});
        const [lo, hi] = heights(tube.mesh);
        expect(lo).toBeCloseTo(2.75 + 0.1 - 0.009, 3);
        expect(hi).toBeCloseTo(2.75 + 0.1 + 0.009, 3);
        expect(heights(tube.mesh, 0).map(v => +v.toFixed(4))).toEqual([1, 3]);
    });
    it('has fewer sides when it is thin, and rings where a drip line drips', () => {
        const count = (kind: 'pipe' | 'drip', diameter: number, more = {}) => lineParts(line('l', [P(0, 0), P(3, 0)], {kind, diameter, ...more}), 0)[0]!.mesh.indices.length;
        expect(count('pipe', 0.01)).toBeLessThan(count('pipe', 0.018));
        const plain = count('pipe', 0.016), ring = plain;
        expect(count('drip', 0.016)).toBe(plain + 10 * ring);
        expect(count('drip', 0.016, {spacing: 0.5})).toBe(plain + 6 * ring);
    });
    const wash = () => '#ffffff', scene = (off = true) => planScene(d, up, {furniture: true, roof: true, below: false, floors: true, dimensions: false, off, wash});
    it('is on the plan of its storey, upright pieces as a dot with both heights', () => {
        const s = scene(), of = (id: string) => s.nodes.find(n => n.key === `line:${id}`)?.svg;
        expect(of(pipe.id)).toContain('m-water');
        expect(of(wifi.id)).toMatch(/radio.*Q/);
        expect(of(off.id)).toContain('class="off"');
        expect(scene(false).nodes.some(n => n.key === `line:${off.id}`)).toBe(false);
        expect(of(riser.id)).toContain('<circle');
        expect(s.texts.find(x => x.key === `line:${riser.id}:0`)!.lines[0]!.text).toBe('0,00 → 2,60');
        expect(planScene(d, d.levels[0]!.id, {furniture: true, roof: true, below: false, floors: true, dimensions: false, wash}).nodes.some(n => n.layer === 'line')).toBe(false);
    });
    it('reads on the paper of the plan, light and dark, in every medium', () => {
        const [light, dark] = String(tokens).split(":root[data-theme='dark']"), token = (css: string, name: string) => new RegExp(`--sh-${name}: (#[0-9a-f]{6})`).exec(css)![1]!;
        const lum = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i]!, 0);
        for (const css of [light!, dark!]) for (const m of MEDIA) for (const paper of ['surface', 'canvas']) {
            const [a, b] = [lum(token(css, `medium-${m}`)), lum(token(css, paper))].toSorted((x, y) => y - x);
            expect((a! + 0.05) / (b! + 0.05), `${m} on ${paper}`).toBeGreaterThanOrEqual(3);
        }
        for (const m of MEDIA) expect(PAPER.medium[m]).toBe(token(light!, `medium-${m}`));
    });
    it('is under the pointer beside itself too', () => {
        const at = (x: number, y: number) => pick(d, up, {x, y}, {tolerance: 0.1, furniture: true, roof: true, selection: []});
        expect(at(2, 2.05)).toEqual({kind: 'line', id: pipe.id});
        expect(at(2, 2.2)).toBeNull();
    });
    it('is built: a locked building holds it', () => expect(isBuilt(d, {kind: 'line', id: pipe.id})).toBe(true));
});

describe('what is done to anything is done to lines', () => {
    const start = (): HomeDoc => { const d = twoStoreys(); return put(d, line(d.levels[0]!.id, [P(0, 0, 0.3), P(2, 0, 0.3), P(2, 1, 1)])); };
    const each: [string, (d: HomeDoc, id: string) => void, (p: LinePoint) => LinePoint][] = [
        ['move', (d, id) => translate(d, [{kind: 'line', id}], {x: 1, y: 2}), p => P(p.x + 1, p.y + 2, p.z)],
        ['turn', (d, id) => turn(d, [{kind: 'line', id}], 90, {x: 0, y: 0}), p => P(-p.y + 0, p.x, p.z)],
        ['mirror', (d, id) => mirror(d, [{kind: 'line', id}], 'x', {x: 0, y: 0}), p => P(-p.x + 0, p.y, p.z)],
    ];
    for (const [name, run, to] of each) it(`${name}, and back`, () => {
        const s = storeOf(start()), before = s.doc, [l] = Object.values(before.lines);
        s.update(name, d => run(d, l!.id));
        expect(s.doc.lines[l!.id]!.points).toEqual(l!.points.map(to));
        s.undo();
        expect(s.doc).toBe(before);
    });
    it('delete, lock, switch off, duplicate, and back', () => {
        const s = storeOf(start()), before = s.doc, [l] = Object.values(before.lines), ref = {kind: 'line' as const, id: l!.id};
        s.update('off', d => void setOff(d, [ref], true));
        expect(s.doc.lines[l!.id]!.hidden).toBe(true);
        s.update('on', d => void setOff(d, [ref], false));
        s.update('lock', d => void (d.lines[l!.id]!.locked = true));
        s.update('no', d => void (remove(d, [ref]), translate(d, [ref], {x: 1, y: 0})));
        expect(s.doc.lines[l!.id]!.points).toEqual(l!.points);
        s.update('unlock', d => void delete d.lines[l!.id]!.locked);
        s.update('double', d => void duplicate(d, [ref], {x: 1, y: 0}));
        const copy = Object.values(s.doc.lines).find(x => x.id !== l!.id)!;
        expect(copy.id).toMatch(/^ln-/);
        expect(copy.points).toEqual(l!.points.map(p => P(p.x + 1, p.y, p.z)));
        s.update('gone', d => void remove(d, [ref]));
        expect(Object.keys(s.doc.lines)).toEqual([copy.id]);
        while (s.canUndo) s.undo();
        expect(s.doc).toBe(before);
    });
    it('goes with its storey', () => {
        const d = start();
        removeLevel(d, d.levels[0]!.id);
        expect(d.lines).toEqual({});
    });
    it('comes from another house, with its things or without them', () => {
        const from = twoStoreys(), a = from.levels[0]!.id, t = thing(a, 'test-valve', 0, 0), l = line(a, [P(0.2, 0, 0.3), P(3, 0, 0.3)], {from: {item: t.id, port: 'out'}});
        put(from, t, l);
        const to = twoStoreys(), all = takeOver(to, from, partsOn(from, a, ['things', 'lines']), to.levels[1]!.id);
        expect(to.lines[all.get(l.id)!]).toMatchObject({levelId: to.levels[1]!.id, points: l.points, from: {item: all.get(t.id), port: 'out'}});
        const alone = twoStoreys(), ids = takeOver(alone, from, [{kind: 'line', id: l.id}], alone.levels[0]!.id), got = alone.lines[ids.get(l.id)!]!;
        expect(got.points).toEqual(l.points);
        expect('from' in got).toBe(false);
        // also on the clipboard within the house: the copy does not hang on the old thing
        const [again] = pasteEntities(from, copyEntities(from, [{kind: 'line', id: l.id}]), a);
        expect(from.lines[again!.id]!.from).toBeUndefined();
    });
});

describe('an end follows its thing', () => {
    const start = (more = {}) => {
        const d = twoStoreys(), a = d.levels[0]!.id, t = thing(a, 'test-valve', 1, 1), l = line(d.levels[1]!.id, [P(1.2, 1, -2.45), P(4, 1, 0), P(4, 4, 0)], {from: {item: t.id, port: 'out'}, ...more});
        put(d, t, l);
        return {s: storeOf(d), t, l, ref: {kind: 'item' as const, id: t.id}, first: (s: {doc: HomeDoc}) => s.doc.lines[l.id]!.points[0]!, rest: l.points.slice(1)};
    };
    it('says where the ports are', () => {
        const {t} = start();
        expect(portsOf(t, 2.75).map(p => [p.id, ...p.at.map(v => +v.toFixed(4))])).toEqual([['in', 0.8, 3.05, 1], ['out', 1.2, 3.05, 1]]);
    });
    it('to its port: moved, turned, mirrored, resized, lifted, and nothing else moves', () => {
        const {s, ref, first, rest, l} = start(), was = s.doc;
        s.update('move', d => translate(d, [ref], {x: 1, y: 1}));
        expect(first(s)).toEqual(P(2.2, 2, -2.45));
        s.update('turn', d => turn(d, [ref], 90));
        expect(first(s)).toEqual(P(2, 2.2, -2.45));
        s.update('mirror', d => mirror(d, [ref], 'y'));
        expect(first(s)).toEqual(P(2, 1.8, -2.45));
        s.update('size', d => resizeItem(d.items[ref.id]!, {w: 0.6, d: 0.2, h: 0.8}));
        expect(first(s)).toEqual(P(2, 1.7, -2.35));
        s.update('lift', d => void (d.items[ref.id]!.elevation = 1));
        expect(first(s)).toEqual(P(2, 1.7, -1.35));
        expect(s.doc.lines[l.id]!.points.slice(1)).toEqual(rest);
        while (s.canUndo) s.undo();
        expect(s.doc).toBe(was);
    });
    it('without a port with the place on the piece it had', () => {
        const {s, ref, first, t} = start({from: undefined}), id = Object.keys(s.doc.lines)[0]!;
        s.update('hang', d => { const l = d.lines[id]!; l.from = {item: t.id}; l.points[0] = P(1.1, 1.1, -2.15); });
        expect(first(s)).toEqual(P(1.1, 1.1, -2.15));
        s.update('move', d => translate(d, [ref], {x: 1, y: 0}));
        expect(first(s)).toEqual(P(2.1, 1.1, -2.15));
        s.update('turn', d => turn(d, [ref], 90));
        expect(first(s)).toEqual(P(1.9, 1.1, -2.15));
        s.update('back', d => turn(d, [ref], -90));
        s.update('mirror', d => mirror(d, [ref], 'x'));
        expect(first(s)).toEqual(P(1.9, 1.1, -2.15));
        s.update('size', d => resizeItem(d.items[ref.id]!, {w: 0.8, d: 0.2, h: 1.2}));
        expect(first(s)).toEqual(P(1.8, 1.1, -1.55));
        // the end itself is pulled to another place on the piece: that is what was meant
        s.update('pull', d => void (d.lines[id]!.points[0] = P(1.95, 1.1, -1.55)));
        expect(first(s)).toEqual(P(1.95, 1.1, -1.55));
    });
    it('and both moved together stay together; the line alone leaves its end at the thing', () => {
        const {s, ref, l, first, rest} = start();
        s.update('both', d => translate(d, [ref, {kind: 'line', id: l.id}], {x: 1, y: 0}));
        expect(s.doc.lines[l.id]!.points).toEqual([P(2.2, 1, -2.45), ...rest.map(p => P(p.x + 1, p.y, p.z))]);
        s.update('line', d => translate(d, [{kind: 'line', id: l.id}], {x: 0, y: 1}));
        expect(first(s)).toEqual(P(2.2, 1, -2.45));
        expect(s.doc.lines[l.id]!.points[1]).toEqual(P(5, 2, 0));
    });
    it('stays where it is when the thing is deleted, however that happens', () => {
        for (const how of [(d: HomeDoc, id: string) => void remove(d, [{kind: 'item', id}]), (d: HomeDoc, id: string) => void delete d.items[id]]) {
            const {s, l, t} = start();
            s.update('delete', d => how(d, t.id));
            expect(s.doc.lines[l.id]!.points).toEqual(l.points);
            expect('from' in s.doc.lines[l.id]!).toBe(false);
            s.undo();
            expect(s.doc.lines[l.id]!.from).toEqual({item: t.id, port: 'out'});
        }
    });
});
