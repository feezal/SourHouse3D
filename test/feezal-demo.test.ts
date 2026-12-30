// The demo house for feezal: what people bound to a lamp or a door of it has to be there under the same id, and it has to stay small.
import {beforeAll, expect, test} from 'vitest';
import {demoFiles} from '../dev/feezal-demo-files.ts';
import {feezalDemoHouse} from '../dev/feezal-demo.ts';
import {itemType} from '../src/catalog/index.ts';
import {openingPlace} from '../src/geom/openings.ts';
import {stairFactsOf} from '../src/geom/stairs.ts';
import {pointInPolygon, rotate} from '../src/geom/vec.ts';
import {setLanguage} from '../src/i18n/index.ts';
import {unpackProject} from '../src/io/project-file.ts';
import type {Item, Pt} from '../src/model/types.ts';

/** What bindings hang on: the ids of the house feezal built in code until 6.2.0. This list never changes. */
const IDS = {
    levels: ['ground', 'garden', 'upper'],
    rooms: [
        'room-living', 'room-kitchen', 'room-hall', 'room-wc', 'room-office', 'room-terrace',
        'room-bedroom', 'room-kids', 'room-guest', 'room-landing', 'room-bathroom',
    ],
    doors: ['door-front', 'door-living', 'door-wc', 'door-kitchen', 'door-office', 'door-bedroom', 'door-kids', 'door-bathroom', 'door-guest'],
    windows: [
        'window-living-north', 'window-living-west', 'window-kitchen', 'window-kitchen-east', 'window-office', 'window-wc',
        'window-bedroom', 'window-bedroom-west', 'window-kids', 'window-kids-east', 'window-bathroom', 'window-guest', 'window-landing',
    ],
    lights: [
        'lamp-living', 'lamp-living-floor', 'lamp-kitchen', 'lamp-hall', 'lamp-wc', 'lamp-office',
        'lamp-bedroom', 'lamp-kids', 'lamp-guest', 'lamp-landing', 'lamp-bathroom',
    ],
    furniture: [
        'sofa-living', 'table-coffee', 'sideboard-living', 'tv-living', 'armchair-living',
        'counter-kitchen', 'table-dining', 'chair-dining-1', 'chair-dining-2', 'chair-dining-3', 'chair-dining-4',
        'wardrobe-hall', 'wc-ground', 'sink-ground', 'desk-office', 'chair-office', 'shelf-office',
        'bed-double', 'nightstand-1', 'nightstand-2', 'wardrobe-bedroom', 'bed-kids', 'desk-kids', 'toybox-kids', 'sofabed-guest',
        'bathtub', 'sink-upper', 'wc-upper', 'table-terrace', 'chair-terrace-1', 'chair-terrace-2', 'tree-1', 'tree-2',
    ],
} as const;
interface Extras { kind?: string; id: string; name?: string; level?: string; room?: string | null; pieces?: Extras[]; elevation?: number; leaves?: string[]; shutter?: object }
interface Node { extras?: Extras; children?: number[] }
let made: Awaited<ReturnType<typeof demoFiles>>, nodes: Node[];
const doc = feezalDemoHouse();
beforeAll(async () => {
    made = await demoFiles();
    const n = new DataView(made.glb.buffer, made.glb.byteOffset).getUint32(12, true);
    nodes = (JSON.parse(new TextDecoder().decode(made.glb.subarray(20, 20 + n))) as {nodes: Node[]}).nodes;
    return () => setLanguage('de');
});
const of = (kind: string): Extras[] => nodes.filter(n => n.extras?.kind === kind).map(n => n.extras!);
const pieces = (kind: string): Extras[] => nodes.flatMap(n => n.extras?.pieces ?? []).filter(p => p.kind === kind);
const ids = (list: Extras[]): string[] => list.map(x => x.id).toSorted();

test('every id of the house before is there, and nothing was added to what feezal counts', () => {
    expect(ids(of('level'))).toEqual([...IDS.levels].toSorted());
    expect(ids(of('room'))).toEqual([...IDS.rooms].toSorted());
    const only = (kind: string) => [...new Set(ids([...pieces(kind)]))];
    expect(only('door')).toEqual([...IDS.doors].toSorted());
    expect(only('window')).toEqual([...IDS.windows].toSorted());
    expect(only('light')).toEqual([...IDS.lights].toSorted());
    expect(only('furniture')).toEqual(expect.arrayContaining([...IDS.furniture]));
});

test('each is where it was: in its room, on its level, a lamp in every room', () => {
    const room = (id: string) => nodes.flatMap(n => n.extras?.pieces ?? []).find(p => p.id === id)!.room;
    const inside: Record<string, string[]> = {
        'room-living': ['lamp-living', 'lamp-living-floor', 'sofa-living', 'table-coffee', 'sideboard-living', 'tv-living', 'armchair-living'],
        'room-kitchen': ['lamp-kitchen', 'counter-kitchen', 'table-dining', 'chair-dining-1', 'chair-dining-2', 'chair-dining-3', 'chair-dining-4'],
        'room-hall': ['lamp-hall', 'wardrobe-hall'], 'room-wc': ['lamp-wc', 'wc-ground', 'sink-ground'], 'room-office': ['lamp-office', 'desk-office', 'chair-office', 'shelf-office'],
        'room-terrace': ['table-terrace', 'chair-terrace-1', 'chair-terrace-2'],
        'room-bedroom': ['lamp-bedroom', 'bed-double', 'nightstand-1', 'nightstand-2', 'wardrobe-bedroom'], 'room-kids': ['lamp-kids', 'bed-kids', 'desk-kids', 'toybox-kids'],
        'room-guest': ['lamp-guest', 'sofabed-guest'], 'room-landing': ['lamp-landing'], 'room-bathroom': ['lamp-bathroom', 'bathtub', 'sink-upper', 'wc-upper'],
    };
    for (const [r, list] of Object.entries(inside)) for (const id of list) expect(room(id), id).toBe(r);
    expect(Object.values(inside).flat().length + 2, 'and two trees').toBe(IDS.lights.length + IDS.furniture.length);
    for (const id of ['tree-1', 'tree-2', 'table-terrace']) expect(pieces('furniture').find(p => p.id === id)!.level, id).toBe('garden');
    expect(of('room').find(r => r.id === 'room-terrace')!.level).toBe('garden');
    for (const p of [...pieces('door'), ...pieces('window')]) expect(p.leaves?.length, p.id).toBeGreaterThan(0);
});

test('garden and ground floor lie at one height: feezal shows them as one storey', () => {
    const height = Object.fromEntries(of('level').map(l => [l.id, l.elevation]));
    expect(height).toEqual({ground: 0, garden: 0, upper: 2.62});
});

test('it is small enough for a wall tablet', () => {
    expect(made.stats.triangles).toBeLessThan(20_000);
    expect(made.stats.drawCalls).toBeLessThan(100);
    expect(made.glb.length).toBeLessThan(800_000);
});

test('the same bytes every time, and the .sourhouse opens as the same house', async () => {
    const again = await demoFiles();
    expect(Buffer.compare(again.glb, made.glb)).toBe(0);
    expect(Buffer.compare(again.project, made.project)).toBe(0);
    const {doc: read, problems} = unpackProject(made.project);
    expect(problems).toEqual([]);
    expect(read).toEqual(doc);
});

test('its names are English', () => {
    for (const x of [...of('room'), ...nodes.flatMap(n => n.extras?.pieces ?? [])]) expect(x.name, x.id).toMatch(/^[A-Z0-9][A-Za-z0-9' &,()-]*$/);
});

/** its outline on the plan, a little smaller than it is: touching is allowed */
const outline = (i: Item): Pt[] => ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([u, v]) => {
    const p = rotate({x: u * (i.w / 2 - 0.012), y: v * (i.d / 2 - 0.012)}, i.rotation);
    return {x: i.x + p.x, y: i.y + p.y};
});
function meet(a: Pt[], b: Pt[]): boolean {
    for (const poly of [a, b]) for (const [i, p] of poly.entries()) {
        const q = poly[(i + 1) % poly.length]!, n = {x: q.y - p.y, y: p.x - q.x}, span = (c: Pt[]) => c.map(v => v.x * n.x + v.y * n.y);
        if (Math.max(...span(a)) <= Math.min(...span(b)) || Math.max(...span(b)) <= Math.min(...span(a))) return false;
    }
    return true;
}

test('one could live in it: nothing stands in a wall, in something else or in the way of a door', () => {
    const solid = Object.values(doc.items).filter(i => i.h > 0.05 && i.id !== 'solar-panels');
    const crowded: string[] = [];
    for (const [k, a] of solid.entries()) {
        const at = outline(a), rooms = Object.values(doc.rooms).filter(r => r.levelId === a.levelId);
        const home = rooms.find(r => pointInPolygon(a, r.polygon));
        if (home?.auto && !at.every(p => pointInPolygon(p, home.polygon))) crowded.push(`${a.id} in a wall`);
        for (const b of solid.slice(k + 1)) {
            if (a.levelId !== b.levelId || a.elevation + a.h < b.elevation + 0.01 || b.elevation + b.h < a.elevation + 0.01) continue;
            // a chair is pushed under its table
            if ([a, b].some(i => i.type.startsWith('chair') || i.id.startsWith('chair')) && [a, b].some(i => /table|desk/.test(i.type))) continue;
            if (meet(at, outline(b))) crowded.push(`${a.id} in ${b.id}`);
        }
        for (const o of Object.values(doc.openings)) {
            const w = doc.walls[o.wallId]!;
            if (o.kind !== 'door' || w.levelId !== a.levelId || a.elevation > 2 || itemType(a.type)!.mount === 'ceiling') continue;
            const {p, dir} = openingPlace(o, w), n = {x: -dir.y, y: dir.x}, r = o.width / 2, corner = (u: number, v: number): Pt => ({x: p.x + dir.x * u + n.x * v, y: p.y + dir.y * u + n.y * v});
            if (meet(at, [corner(-r, -0.6), corner(r, -0.6), corner(r, 0.6), corner(-r, 0.6)])) crowded.push(`${a.id} before ${o.id}`);
        }
    }
    expect(crowded).toEqual([]);
    expect(stairFactsOf(doc, doc.stairs['stairs']!)?.rating).not.toBe('steep');
});
