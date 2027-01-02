import {beforeEach, describe, expect, it} from 'vitest';
import {installationsHouse} from '../dev/installations-house.ts';
import {Editor} from '../src/app/editor.ts';
import {flowOf} from '../src/geom/flow.ts';
import {measuresOf, sprayGrips} from '../src/model/commands/index.ts';
import type {Pt} from '../src/model/types.ts';
import {registerTools} from '../src/tools/index.ts';
import type {OverlayShape, PlanPointer} from '../src/tools/types.ts';

let e: Editor;
const at = (p: Pt, more: Partial<PlanPointer> = {}): PlanPointer => ({p, hit: null, handle: null, view: '2d', pxPerM: 60, clientX: p.x * 60, clientY: p.y * 60, shift: false, alt: false, ctrl: false, button: 0, ...more});
const click = (p: Pt, more: Partial<PlanPointer> = {}): void => { for (const k of ['move', 'down', 'up'] as const) e.pointer(k, at(p, more)); };
const handles = () => (e.tool?.overlay?.() ?? []).filter((s): s is Extract<OverlayShape, {type: 'handle'}> => s.type === 'handle');
const param = (id: string, name: string): unknown => e.store.doc.items[id]!.params?.[name];
const take = (id: string): void => e.store.select([{kind: 'item', id}]);
const pull = (handle: string, to: Pt, more: Partial<PlanPointer> = {}): void => {
    const h = handles().find(x => x.id === handle)!;
    e.pointer('down', at(h.p, {handle}));
    e.pointer('move', at({x: (h.p.x + to.x) / 2, y: (h.p.y + to.y) / 2}, more));
    e.pointer('move', at(to, more));
    e.pointer('up', at(to, more));
};

beforeEach(() => {
    e = new Editor();
    registerTools(e);
    e.store.load(installationsHouse());
    e.store.setLevel(e.store.doc.levels.find(l => l.elevation === 0)!.id);
    e.setTool('select');
});

describe('what opens and runs is switched', () => {
    it('by the small switch beside a tap, one undo step each', () => {
        take('tap');
        const [h] = handles().filter(x => x.shape === 'gate');
        expect(h).toMatchObject({id: 'gate:open', on: true});
        click(h!.p, {handle: h!.id});
        expect(param('tap', 'open')).toBe(false);
        expect(flowOf(e.store.doc).lines.has('hose-main')).toBe(false);
        e.store.undo();
        expect(param('tap', 'open')).toBe(true);
    });
    it('a valve box has one for each of its outlets', () => {
        take('valve-box');
        expect(handles().filter(x => x.shape === 'gate').map(x => [x.id, x.on])).toEqual([['gate:open1', true], ['gate:open2', true], ['gate:open3', false]]);
        const third = handles().find(x => x.id === 'gate:open3')!;
        click(third.p, {handle: third.id});
        expect(flowOf(e.store.doc).takes.has('oscillating')).toBe(true);
    });
    it('in the flow view by a click on the thing itself, of a box the valve that is nearest; elsewhere a click only takes it', () => {
        const tap = e.store.doc.items['tap']!, hit = {kind: 'item' as const, id: 'tap'};
        click(tap, {hit});
        expect(param('tap', 'open')).toBe(true);
        e.set({flow: 'power'});
        click(tap, {hit});
        expect(param('tap', 'open')).toBe(true);
        e.set({flow: 'garden'});
        click(tap, {hit});
        expect(param('tap', 'open')).toBe(false);
        // the second half of a double click does not open it again
        click(tap, {hit});
        expect(param('tap', 'open')).toBe(false);
    });
    it('the nearest valve of a box', () => {
        e.set({flow: 'garden'});
        const box = e.store.doc.items['valve-box']!;
        click({x: box.x + 0.15, y: box.y}, {hit: {kind: 'item', id: 'valve-box'}});
        expect([param('valve-box', 'open1'), param('valve-box', 'open2'), param('valve-box', 'open3')]).toEqual([true, true, true]);
    });
});

describe('what a sprinkler waters is pulled at and typed', () => {
    it('its reach, in decimetres, never beyond what it can do', () => {
        take('impact');
        const i = e.store.doc.items['impact']!, [g] = sprayGrips(e.store.doc, 'impact'), u = {x: (g!.p.x - i.x) / 6, y: (g!.p.y - i.y) / 6};
        pull('spray:0', {x: i.x + u.x * 8.03, y: i.y + u.y * 8.03});
        expect(param('impact', 'reach')).toBe(8);
        pull('spray:0', {x: i.x + u.x * 30, y: i.y + u.y * 30});
        expect(param('impact', 'reach')).toBe(12.5);
        const m = measuresOf(e.store.doc, {kind: 'item', id: 'impact'}).find(x => x.id === 'reach')!;
        expect(m.value).toBe(12.5);
        e.store.update('typed', d => m.set(d, 7.35));
        expect(param('impact', 'reach')).toBe(7.35);
        expect(m.near!(20)).toEqual([12.5]);
        expect(m.near!(9)).toBeNull();
    });
    it('the far end opens the sector, the near one turns the sprinkler and leaves the other where it is', () => {
        take('popup');
        const i = e.store.doc.items['popup']!, edge = (k: number): Pt => sprayGrips(e.store.doc, 'popup')[k]!.p, round = (p: Pt, deg: number): Pt => {
            const a = (deg * Math.PI) / 180, v = {x: p.x - i.x, y: p.y - i.y};
            return {x: i.x + v.x * Math.cos(a) - v.y * Math.sin(a), y: i.y + v.x * Math.sin(a) + v.y * Math.cos(a)};
        };
        pull('spray:2', round(edge(2), 44));
        expect(param('popup', 'sector')).toBe(225);
        const far = edge(2);
        pull('spray:1', round(edge(1), 30));
        expect(param('popup', 'sector')).toBe(195);
        expect(e.store.doc.items['popup']!.rotation).toBeCloseTo(210, 6);
        expect(edge(2).x).toBeCloseTo(far.x, 6);
        expect(edge(2).y).toBeCloseTo(far.y, 6);
    });
    it('a rectangle at its far side and beside it, where the sprinkler stays in the middle', () => {
        take('oscillating');
        const grips = sprayGrips(e.store.doc, 'oscillating');
        pull('spray:0', {x: grips[0]!.p.x, y: grips[0]!.p.y + 2});
        expect(param('oscillating', 'length')).toBe(9);
        const side = sprayGrips(e.store.doc, 'oscillating')[1]!.p, {x} = e.store.doc.items['oscillating']!;
        pull('spray:1', {x: side.x + Math.sign(side.x - x), y: side.y});
        expect(param('oscillating', 'width')).toBe(6);
        expect(e.store.doc.items['oscillating']!.x).toBe(x);
    });
});
