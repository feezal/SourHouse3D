import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {expect, test} from 'vitest';
import {strToU8, zipSync} from 'fflate';
import {contentId} from '../src/io/content-id.ts';
import {packProject, unpackProject} from '../src/io/project-file.ts';
import {readHome, readSteps} from '../src/io/validate.ts';
import {surplusVersions} from '../src/io/versions.ts';
import {addHouseBlock} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {HomeDoc} from '../src/model/types.ts';

const house = (): HomeDoc => {
    const d = emptyHome('Haus');
    addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}, {full: 1, knee: 0.75});
    return d;
};

test('a house goes through a file unchanged', () => {
    const d = house(), bytes = new Uint8Array([1, 2, 3]), id = contentId(bytes);
    d.assets[id] = {id, name: 'Sofa', kind: 'model', format: 'glb'};
    const p = unpackProject(packProject(d, new Map([[id, bytes]])));
    expect(p.doc).toEqual(JSON.parse(JSON.stringify(d)));
    expect(p.problems).toEqual([]);
    expect(p.assets.get(id)).toEqual(bytes);
});

test('broken parts are left out, the rest stays; unknown fields are kept', () => {
    const d = JSON.parse(JSON.stringify(house())), n = Object.keys(d.walls).length, [first, second] = Object.keys(d.walls);
    d.walls[first!].thickness = 'thick';
    d.walls[second!].height = null;
    d.walls[second!].later = {a: 1};
    d.openings.o = {id: 'o', wallId: first, kind: 'door', type: 'door', pos: 1, width: 1, height: 2, sill: 0};
    d.items.x = {id: 'x', levelId: 'nowhere', type: 'sofa', x: 0, y: 0, elevation: 0, rotation: 0, w: 1, d: 1, h: 1};
    delete d.zones;
    const r = readHome(d);
    expect(Object.keys(r.doc.walls).length).toBe(n - 1);
    expect(r.doc.walls[second!]).toMatchObject({later: {a: 1}});
    expect(r.doc.walls[second!]!.height).toBeUndefined();
    expect(r.doc.openings).toEqual({});
    expect(r.doc.items).toEqual({});
    expect(r.doc.zones).toEqual({});
    expect(r.problems.length).toBe(4);
});

test('how far the bars of a railing stand apart is kept, and nonsense there costs only itself', () => {
    const d = JSON.parse(JSON.stringify(house())), levelId = d.levels[0].id, points = [{x: 0, y: 0}, {x: 2, y: 0}];
    d.barriers = {a: {id: 'a', levelId, kind: 'railing', points, height: 1, elevation: 0, barGap: 0.085}, b: {id: 'b', levelId, kind: 'railing', points, height: 1, elevation: 0, barGap: 'wide'}};
    d.stairs = {s: {id: 's', levelId, x: 1, y: 1, rotation: 0, preset: 'straight', segments: [{type: 'flight', length: 3}], width: 1, style: 'open', railing: 'both', treads: {material: 'wood'}, barGap: 0.09}};
    const {doc} = readHome(d);
    expect([doc.barriers['a']!.barGap, doc.barriers['b']!.barGap, 'b' in doc.barriers]).toEqual([0.085, undefined, true]);
    expect(doc.stairs['s']!.barGap).toBe(0.09);
});

test('a kind only a newer version knows is shown as a plain one; ids that every object has are refused', () => {
    const d = JSON.parse(JSON.stringify(house())) as Record<string, Record<string, Record<string, unknown>>>;
    const [wall] = Object.values(d['walls']!), levelId = wall!['levelId'], square = [{x: 0, y: 0}, {x: 2, y: 0}, {x: 2, y: 2}];
    d['openings'] = {o: {wallId: wall!['id'], kind: 'window', type: 'window-triangle', pos: 1, width: 1, height: 1, sill: 1}};
    d['zones'] = {z: {levelId, kind: 'tennis', polygon: square, finish: {material: 'grass'}, height: 0}, constructor: {levelId, kind: 'lawn', polygon: square, finish: {material: 'grass'}, height: 0}};
    const r = readHome(d);
    expect(r.doc.openings['o']!.type).toBe('window');
    expect(Object.entries(r.doc.zones).map(([id, z]) => [id, z.kind])).toEqual([['z', 'paving']]);
    expect(r.problems.toSorted()).toEqual(['openings.o.type', 'zones.constructor', 'zones.z.kind']);
});

test('what is not a house is refused', () => {
    const fault = (fn: () => unknown): unknown => {
        try {
            fn();
        } catch (e) {
            return (e as {fault?: string}).fault;
        }
        return 'none';
    };
    expect(fault(() => readHome({...house(), format: 'sourhouse/2'}))).toBe('newer');
    expect(fault(() => readHome([]))).toBe('home');
    expect(fault(() => readHome({format: 'sourhouse/1', levels: []}))).toBe('home');
    expect(fault(() => unpackProject(new Uint8Array(40)))).toBe('zip');
    expect(fault(() => unpackProject(zipSync({'a.txt': strToU8('a')})))).toBe('home');
    expect(fault(() => unpackProject(zipSync({'home.json': strToU8('{')})))).toBe('home');
});

test('versions thin out with age', () => {
    const now = Date.UTC(2026, 5, 1, 12), min = 60_000, times: number[] = [];
    for (let t = now - 60 * 24 * 60 * min; t < now; t += 10 * min) times.push(t);
    const gone = new Set(surplusVersions(times, now)), kept = times.filter(t => !gone.has(t));
    expect(kept.length).toBeGreaterThan(50);
    expect(kept.length).toBeLessThan(90);
    expect(kept.slice(-3)).toEqual(times.slice(-3));
    expect(kept[0]).toBe(times[0]);
    // once thinned they stay
    expect(surplusVersions(kept, now)).toEqual([]);
});

test('notes on the house come through a file; what is none is left out, and an old file has none', () => {
    const d = {...house(), notes: [{id: 'n1', text: '  Bad  2,40 m '}, {id: 'n1', text: 'twice'}, {id: 'constructor', text: 'x'}, {id: 'n2'}, 'n3', {id: 'n4', text: 'y'.repeat(900), more: 1}]}, r = readHome(d);
    expect(r.doc.notes).toEqual([{id: 'n1', text: 'Bad 2,40 m'}, {id: 'n4', text: 'y'.repeat(240)}]);
    expect(readHome({...house(), notes: {length: 3}}).doc).not.toHaveProperty('notes');
    expect(readHome(house()).doc).not.toHaveProperty('notes');
});

test('a house from before there were lines opens as it was, its undo steps too', () => {
    const d = JSON.parse(JSON.stringify(house())), {lines, ...old} = d;
    expect(lines).toEqual({});
    const r = readHome(old);
    expect(r.problems).toEqual([]);
    expect(r.doc).toEqual({...old, lines: {}});
    const [step] = readSteps([{label: 'Wand', doc: old}], r.doc);
    expect(step!.doc).toEqual({...old, lines: {}});
    // what it has in common with the next one stays the same object
    expect(step!.doc.walls).toBe(old.walls);
});

test('lines go through a file unchanged, also of a sort that only a newer version knows', () => {
    const d = house(), levelId = d.levels[0]!.id, points = [{x: 0, y: 0, z: -0.3}, {x: 2, y: 0, z: 1}];
    d.items['i'] = {id: 'i', levelId, type: 'radiator', x: 0, y: 0, elevation: 0, rotation: 0, w: 1, d: 0.1, h: 0.6};
    d.lines['a'] = {id: 'a', levelId, medium: 'heat', kind: 'pipe', points, diameter: 0.018, from: {item: 'i', port: 'x'}, to: {item: 'i'}, color: '#aabbcc', role: 'flow'};
    d.lines['b'] = {id: 'b', levelId, medium: 'steam', kind: 'channel', points, diameter: 0, bar: 3} as never;
    const p = unpackProject(packProject(d, new Map()));
    expect(p.problems).toEqual([]);
    expect(p.doc).toEqual(JSON.parse(JSON.stringify(d)));
});

test('of a broken line only what is broken goes', () => {
    const d = JSON.parse(JSON.stringify(house())), levelId = d.levels[0].id, points = [{x: 0, y: 0, z: 0}, {x: 2, y: 0, z: 1}], line = {levelId, medium: 'water', kind: 'pipe', points, diameter: 0.018};
    d.lines = {
        ok: line, flat: {...line, points: [{x: 0, y: 0}, {x: 2, y: 0}]}, one: {...line, points: points.slice(1)}, lost: {...line, levelId: 'nowhere'},
        loose: {...line, from: {item: 'gone'}, to: 'there', color: 'red', spacing: 0},
    };
    const r = readHome(d);
    expect(Object.keys(r.doc.lines)).toEqual(['ok', 'loose']);
    expect(r.doc.lines['loose']).toEqual({...line, id: 'loose'});
});

test('the server reads a house with lines as the program does', async () => {
    execFileSync(process.execPath, [join(import.meta.dirname, '../scripts/server-bundle.mjs')]);
    const path = '../server/house.mjs', server = await import(/* @vite-ignore */ path) as {readHome: typeof readHome}, d = house();
    d.lines['a'] = {id: 'a', levelId: d.levels[0]!.id, medium: 'water', kind: 'pipe', points: [{x: 0, y: 0, z: 0}, {x: 2, y: 0, z: 1}], diameter: 0.018};
    expect(server.readHome(d)).toEqual(readHome(d));
});
