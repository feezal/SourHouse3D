// The example house has to be a house one could live in: nothing stands in a wall, nothing in something else, every door opens.
import {expect, test} from 'vitest';
import {itemType} from '../src/catalog/index.ts';
import {rotate} from '../src/geom/vec.ts';
import {stairFactsOf} from '../src/geom/stairs.ts';
import {roofCover} from '../src/geom/roof.ts';
import {hasMaterial} from '../src/materials/index.ts';
import {chains} from '../src/plan2d/dimensions.ts';
import {demoHome} from '../src/model/demo.ts';
import {asTheRoof, restsOnRoof, roofTrouble} from '../src/geom/on-roof.ts';
import {Store} from '../src/model/store.ts';
import type {Item, Pt} from '../src/model/types.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {flowOf, neighboursOf, stillOf} from '../src/geom/flow.ts';
import {metBy} from '../src/geom/line-way.ts';

const doc = demoHome();
const label = (i: Item) => `${i.type} at ${i.x.toFixed(2)}/${i.y.toFixed(2)}`;
/** Outline on the plan, a little smaller than it is: touching is allowed. */
const outline = (i: Item, inset = 0.012): Pt[] =>
    ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([u, v]) => {
        const p = rotate({x: u * (i.w / 2 - inset), y: v * (i.d / 2 - inset)}, i.rotation);
        return {x: i.x + p.x, y: i.y + p.y};
    });
/** Separating axes, for convex outlines. */
function overlap(a: Pt[], b: Pt[]): boolean {
    for (const poly of [a, b]) for (let i = 0; i < poly.length; i++) {
        const p = poly[i]!, q = poly[(i + 1) % poly.length]!, n = {x: q.y - p.y, y: p.x - q.x};
        const span = (c: Pt[]) => { const d = c.map(v => v.x * n.x + v.y * n.y); return [Math.min(...d), Math.max(...d)] as const; };
        const [a0, a1] = span(a), [b0, b1] = span(b);
        if (a1 <= b0 || b1 <= a0) return false;
    }
    return true;
}
const items = Object.values(doc.items);
// what lies on the roof is over the rooms, not in them
const indoors = items.filter(i => !(itemType(i.type)?.onRoof && restsOnRoof(doc, i)) && Object.values(doc.rooms).some(r => r.levelId === i.levelId && r.auto && overlap(outline(i), box(r.polygon))));
function box(p: Pt[]): Pt[] {
    const x = p.map(v => v.x), y = p.map(v => v.y);
    const [x0, x1, y0, y1] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
    return [{x: x0, y: y0}, {x: x1, y: y0}, {x: x1, y: y1}, {x: x0, y: y1}];
}
const inHeight = (a: Item, b: Item) => a.elevation + a.h > b.elevation + 0.01 && b.elevation + b.h > a.elevation + 0.01;

test('it has the rooms of a family house, and they stay when the document is opened', () => {
    expect(Object.values(doc.rooms).filter(r => r.auto)).toHaveLength(12);
    const store = new Store(doc);
    store.update('touch', d => void (d.name = 'x'));
    expect(store.doc.rooms).toEqual(doc.rooms);
});

test('everything is in the catalogue and the material library', () => {
    for (const i of items) {
        const type = itemType(i.type);
        expect(type, i.type).toBeDefined();
        for (const slot of Object.keys(i.finishes ?? {})) expect(type!.slots.map(s => s.id), i.type).toContain(slot);
        for (const [k, v] of Object.entries(i.params ?? {})) {
            const spec = type!.params?.find(p => p.id === k);
            expect(spec, `${i.type}.${k}`).toBeDefined();
            if (spec?.type === 'select') expect(spec.options.map(o => o.value), `${i.type}.${k}`).toContain(v);
        }
    }
    const all = JSON.stringify(doc).matchAll(/"material":"([^"]+)"/g);
    for (const [, id] of all) expect(hasMaterial(id!), id).toBe(true);
});

test('no furniture in walls', () => {
    const bad: string[] = [];
    for (const level of doc.levels) {
        const walls = Object.values(doc.walls).filter(w => w.levelId === level.id);
        for (const i of indoors.filter(x => x.levelId === level.id)) for (const w of walls) {
            const t = w.thickness / 2, L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), d = {x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L};
            const body = [[w.a, 1], [w.b, 1], [w.b, -1], [w.a, -1]].map(([p, s]) => ({x: (p as Pt).x + d.y * t * (s as number), y: (p as Pt).y - d.x * t * (s as number)}));
            if (overlap(outline(i), body)) bad.push(label(i));
        }
    }
    expect(bad).toEqual([]);
});

test('no furniture in furniture', () => {
    // chairs go under tables, and what lies on the floor or hangs over a table is meant to
    const free = (i: Item) => /^(rug|chair|bar-stool|lamp-arc|kitchen-hood)/.test(i.type);
    const bad: string[] = [];
    indoors.forEach((a, n) => {
        for (const b of indoors.slice(n + 1)) {
            if (a.levelId !== b.levelId || free(a) || free(b) || !inHeight(a, b)) continue;
            if (overlap(outline(a), outline(b))) bad.push(`${label(a)} in ${label(b)}`);
        }
    });
    expect(bad).toEqual([]);
});

test('every door opens', () => {
    const bad: string[] = [];
    for (const o of Object.values(doc.openings)) {
        if (!['door', 'door-front', 'door-glass'].includes(o.type)) continue;
        const w = doc.walls[o.wallId]!, L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), d = {x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L};
        const s = o.flipSide ? -1 : 1, n = {x: d.y * s, y: -d.x * s}, h = o.flipHinge ? -1 : 1;
        // from the hinge along the open leaf and the closed one: the triangle and a point of the arc between them
        const at = (u: number, v: number): Pt => ({x: w.a.x + d.x * (o.pos + u) + n.x * v, y: w.a.y + d.y * (o.pos + u) + n.y * v});
        const r = o.width, t = w.thickness / 2, hinge = (h * r) / 2;
        const swing = [at(hinge, t), at(-hinge, t), at(hinge - h * r * 0.7, t + r * 0.7), at(hinge, t + r)];
        for (const i of indoors) {
            if (i.levelId !== w.levelId || i.elevation > 1.9 || i.h < 0.05) continue;
            // and one has to get to it from both sides
            const way = [at(-r / 2, -t - 0.6), at(r / 2, -t - 0.6), at(r / 2, t + 0.6), at(-r / 2, t + 0.6)];
            if (overlap(outline(i, 0.03), swing) || overlap(outline(i, 0.03), way)) bad.push(`${label(i)} in the way of ${o.name ?? o.type} at ${at(0, 0).x.toFixed(1)}/${at(0, 0).y.toFixed(1)}`);
        }
    }
    expect(bad).toEqual([]);
});

test('furniture fits under the sloped ceilings', () => {
    const bad: string[] = [];
    for (const level of doc.levels) {
        const cover = roofCover(doc, level.id);
        for (const i of indoors.filter(x => x.levelId === level.id)) for (const p of /^lamp-(pendant|ceiling)$/.test(i.type) ? [i] : outline(i)) {
            const z = cover.at(p);
            if (z !== null && z - level.elevation < i.elevation + i.h - 0.005) bad.push(`${label(i)}: ${(z - level.elevation).toFixed(2)} m for ${(i.elevation + i.h).toFixed(2)}`);
        }
    }
    expect([...new Set(bad)]).toEqual([]);
});

test('windows and doors stand under the roof, not in it', () => {
    const bad: string[] = [];
    for (const o of Object.values(doc.openings)) {
        const w = doc.walls[o.wallId]!, L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), level = doc.levels.find(l => l.id === w.levelId)!;
        const at = (u: number) => ({x: w.a.x + ((w.b.x - w.a.x) * (o.pos + u)) / L, y: w.a.y + ((w.b.y - w.a.y) * (o.pos + u)) / L});
        for (const p of [at(-o.width / 2), at(o.width / 2)]) {
            const z = roofCover(doc, level.id).at(p);
            if (z !== null && z - level.elevation < o.sill + o.height) bad.push(`${o.type} at ${p.x.toFixed(2)}/${p.y.toFixed(2)}: ${(z - level.elevation).toFixed(2)} m`);
        }
    }
    expect(bad).toEqual([]);
});

test('the stair is comfortable and has headroom', () => {
    for (const s of Object.values(doc.stairs)) expect(stairFactsOf(doc, s)).toMatchObject({rating: 'good', hints: []});
});

test('it builds without a complaint, and nothing is made of invalid numbers', () => {
    const model = new HouseBuilder().build(doc);
    expect(model.parts.length).toBeGreaterThan(500);
    for (const p of model.parts) for (const x of p.mesh.positions) if (!Number.isFinite(x)) throw new Error(p.key);
});

test('the solar panels lie on the south slope, clear of its rims', () => {
    const i = items.find(x => x.type === 'solar-panels')!, on = restsOnRoof(doc, i)!;
    expect(i.params).toMatchObject({columns: 4, rows: 3});
    expect(asTheRoof(i, on)).toBe(true);
    expect(roofTrouble(doc, i)).toBeNull();
    expect(i.rotation).toBeCloseTo(0, 6);
});

test('no odd millimetres in the chains, and none where a wall only goes on in the document', () => {
    for (const l of doc.levels) {
        const list = chains(doc, l.id);
        expect(list.length).toBeGreaterThan(10);
        for (const c of list) {
            const cm = Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y) * 100;
            expect(Math.abs(cm - Math.round(cm)), `${c.key}: ${c.text}`).toBeLessThan(0.01);
        }
    }
    // the west wall is two walls, for the colour behind the television
    expect(chains(doc, doc.levels[0]!.id).some(c => c.key.startsWith('chain:w:') && Math.abs(Math.abs(c.b.y - c.a.y) - 9) < 1e-6)).toBe(true);
});

test('pipes and cables: every category has something, no line crosses a door or a window, and each hangs on something', () => {
    const lines = Object.values(doc.lines), run = flowOf(doc).lines;
    expect([...new Set(lines.map(l => l.medium))].sort()).toEqual(['data', 'garden', 'heat', 'power', 'water']);
    for (const l of lines) expect(metBy(doc, l).openings, l.name ?? l.medium).toEqual([]);
    // all but the garden runs at once
    expect(lines.filter(l => l.medium !== 'garden' && !run.has(l.id))).toEqual([]);
});

test('the tap is shut; opened, it waters the back lawn, and with the other valves all of the garden', () => {
    const tap = items.find(i => i.type === 'outdoor-tap')!, box = items.find(i => i.type === 'valve-box')!;
    const garden = (d: typeof doc): number => { const f = flowOf(d); return Object.values(d.lines).filter(l => l.medium === 'garden' && f.lines.has(l.id)).length; };
    expect(garden(doc)).toBe(0);
    expect(stillOf(doc, 'garden')).toEqual({why: 'shut', thing: tap.id, gate: 'open'});
    const open = structuredClone(doc);
    open.items[tap.id]!.params = {...tap.params, open: true};
    const some = garden(open);
    expect(some).toBeGreaterThan(2);
    expect(items.filter(i => i.type === 'sprinkler-popup' && flowOf(open).takes.has(i.id))).toHaveLength(2);
    const all = structuredClone(open);
    all.items[box.id]!.params = {...box.params, open2: true, open3: true};
    expect(garden(all)).toBe(Object.values(doc.lines).filter(l => l.medium === 'garden').length);
    expect(items.filter(i => i.type === 'sprinkler-popup' && flowOf(all).takes.has(i.id))).toHaveLength(3);
});

test('what hangs on a thing is what it supplies or is supplied by, not what only branches off the same pipe', () => {
    const named = (type: string): string[] => neighboursOf(doc, items.find(i => i.type === type)!.id).filter(n => n.medium === 'water' || n.medium === 'garden').map(n => `${n.how} ${doc.items[n.thing]!.type}`).sort();
    expect(named('outdoor-tap')).toEqual(['from valve', 'to valve-box']);
    expect(named('heat-pump-indoor')).toEqual(['from valve']);
    expect(named('valve').filter(x => x.startsWith('to '))).toHaveLength(4);
});
