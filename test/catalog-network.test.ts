// The things of the network: shapes, ports, lights, reach; the way a film takes from the street to the television, and the last piece of it through the air.
import {describe, expect, it} from 'vitest';
import {networkHouse, FILM} from '../dev/network-house.ts';
import {builtInTypes, itemType, reshaped, resolveParams} from '../src/catalog/index.ts';
import {inFlow} from '../src/catalog/fixed.ts';
import {givenHome, groupNamed, techCategory} from '../src/catalog/groups.ts';
import {findItems} from '../src/catalog/search.ts';
import {portsOf, reachOf} from '../src/catalog/tech.ts';
import {techNetwork} from '../src/catalog/sets/tech-network.ts';
import type {ItemPart, ItemSize, ItemType, Params} from '../src/catalog/types.ts';
import {waysBetween} from '../src/geom/installation.ts';
import {archOf} from '../src/geom/lines.ts';
import {techOf} from '../src/io/feezal-tech.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {HomeDoc, Item} from '../src/model/types.ts';
import {washPaper} from '../src/plan2d/palette.ts';
import {planScene} from '../src/plan2d/scene.ts';
import {Catcher} from '../src/tools/line-snap.ts';
import type {PlanPointer} from '../src/tools/types.ts';
import {bounds, checkSet, insideOut, loose, posed} from './catalog-kit.ts';
import {P, line, put, thing} from './lines-kit.ts';

const T = (id: string): ItemType => itemType(id)!;
const IDS = ['line-entry', 'modem', 'network-switch', 'access-point', 'patch-panel', 'network-cabinet', 'network-socket', 'nas', 'smart-home-hub', 'wifi-repeater', 'powerline-adapter', 'mini-computer', 'rack-server', 'ups', 'sat-multiswitch'];
const TAKERS = ['tv-wall', 'tv-stand', 'computer', 'camera', 'tablet-wall', 'av-receiver', 'game-console'];
function variants(t: ItemType): {size: ItemSize; params: Params}[] {
    const from = resolveParams(t), out = [{size: t.size, params: from}, ...(t.sizes ?? []).map(s => ({size: s.size, params: resolveParams(t, s.params)}))];
    for (const p of t.params ?? []) {
        const values = p.type === 'number' ? [p.min, p.max] : p.type === 'boolean' ? [true, false] : p.type === 'select' ? p.options.map(o => o.value) : [];
        for (const v of values) { const now = reshaped(t, t.size, from, {...from, [p.id]: v}); out.push({size: now.size, params: now.params}); }
    }
    return out;
}
const ports = (id: string, params: Params = {}) => { const t = T(id), from = resolveParams(t), now = reshaped(t, t.size, from, {...from, ...params}); return t.tech!.ports!(now.size, now.params); };
const triangles = (parts: ItemPart[]): number => parts.reduce((n, p) => n + p.mesh.indices.length / 3, 0);

// a door that is open stands out of its cabinet, and where an access point hangs turns its size round: both are looked at below
checkSet('network', techNetwork.map(t => ({...t, params: (t.params ?? []).filter(p => p.id !== 'on' && p.id !== 'open')})), {maxTriangles: 6000, slack: 0.004});

describe('the things of a network', () => {
    it('are fifteen, at home in their group and category, with guests, and found by both languages', () => {
        expect(techNetwork.map(t => t.id)).toEqual(IDS);
        for (const t of techNetwork) {
            expect([givenHome(t)?.id, techCategory(t.id), t.category], t.id).toEqual(['tech-network', 'data', 'media']);
            expect(t.name.de && t.name.en && t.keywords!.length > 3, t.id).toBeTruthy();
            expect(t.tech!.media, t.id).toEqual(t.id === 'ups' ? ['data', 'power'] : ['data']);
        }
        expect(groupNamed('tech-network')!.guests).toEqual(['tv-wall', 'tv-stand', 'computer', 'camera', 'tablet-wall']);
        const found = (text: string) => findItems(builtInTypes(), {text}).map(h => h.type.id);
        for (const [word, id] of [['glasfaser', 'line-entry'], ['patchpanel', 'patch-panel'], ['accesspoint', 'access-point'], ['lan-dose', 'network-socket'], ['serverschrank', 'network-cabinet'], ['backup', 'nas'], ['ethernet', 'network-switch'], ['bridge', 'smart-home-hub'], ['mesh', 'wifi-repeater'], ['dlan', 'powerline-adapter'], ['mini-pc', 'mini-computer'], ['rack', 'rack-server'], ['usv', 'ups'], ['satellit', 'sat-multiswitch']] as const) expect(found(word), word).toContain(id);
    });
    it('say what they are: the world outside gives, what stands at the end takes, all between lets through', () => {
        const role = (id: string) => `${T(id).tech!.equipment} ${T(id).tech!.role}`;
        expect([...IDS, 'router'].map(role)).toEqual(['line-entry source', 'modem pass', 'switch pass', 'access-point pass', 'patch-panel pass', 'network-cabinet pass', 'network-socket pass', 'nas sink', 'hub sink', 'access-point pass', 'powerline-adapter pass', 'computer sink', 'server sink', 'ups pass', 'multiswitch pass', 'router pass']);
        for (const id of TAKERS) {
            expect(T(id).tech!.role, id).toBe('sink');
            expect(ports(id).map(p => [p.id, p.medium]), id).toEqual([['lan', 'data']]);
        }
    });
    it('are whole and fill their size with every choice and in every ready-made size', () => {
        for (const t of techNetwork) for (const {size, params} of variants(t)) {
            const parts = t.build(size, params), b = bounds(parts.map(p => posed({...p, state: 0}))), where = `${t.id} ${JSON.stringify(params)}`;
            expect(triangles(parts), where).toBeLessThan(6000);
            for (const p of parts) expect(insideOut(p.mesh) === 0 && p.mesh.positions.every(Number.isFinite), `${where} ${p.slot}`).toBe(true);
            [[-size.w / 2, size.w / 2], [0, size.h], [-size.d / 2, size.d / 2]].forEach(([from, to], i) => {
                expect(Math.abs(b.min[i]! - from!), `${where} ${'xyz'[i]}`).toBeLessThan(0.004);
                expect(Math.abs(b.max[i]! - to!), `${where} ${'xyz'[i]}`).toBeLessThan(0.004);
            });
        }
    });
    it('have nothing that hangs in the air', () => {
        for (const t of techNetwork) expect(loose(t.build(t.size, resolveParams(t)).map(p => ({...p, mesh: posed({...p, state: 0})}))), t.id).toEqual([]);
    });
    it('have as many ports as jacks, each with a name of its own, at the piece', () => {
        expect(['5', '8', '16', '24'].map(n => ports('network-switch', {ports: n}).length)).toEqual([5, 8, 16, 24]);
        expect(['8', '12', '24'].map(n => ports('patch-panel', {ports: n}).length)).toEqual([8, 12, 24]);
        expect(['1', '2'].map(n => ports('network-socket', {ports: n}).length)).toEqual([1, 2]);
        expect([ports('network-cabinet').length, ports('access-point').map(p => p.label.de), ports('modem').map(p => p.label.de)]).toEqual([24, ['Uplink'], ['WAN', 'LAN 1']]);
        expect(['4', '6', '8'].map(n => ports('sat-multiswitch', {outputs: n}).length)).toEqual([9, 11, 13]);
        expect(ports('router').map(p => p.label.de)).toEqual(['WAN', 'LAN 1', 'LAN 2', 'LAN 3', 'LAN 4']);
        for (const t of [...techNetwork, T('router'), ...TAKERS.map(T)]) for (const {size, params} of variants(t)) {
            const list = t.tech!.ports!(size, params), b = bounds(t.build(size, params).map(p => posed({...p, state: 0}))), points = t.build(size, params).map(p => posed({...p, state: 0}).positions);
            expect(new Set(list.map(p => p.id)).size, t.id).toBe(list.length);
            expect(new Set(list.map(p => p.label.de)).size, t.id).toBe(list.length);
            for (const p of list) {
                p.at.forEach((v, i) => expect(v >= b.min[i]! - 0.004 && v <= b.max[i]! + 0.004, `${t.id} ${p.id} ${'xyz'[i]} ${v}`).toBe(true));
                // a jack has corners close by; a television's back or the disc's is one large face
                if (!techNetwork.includes(t) || ['access-point', 'network-cabinet'].includes(t.id)) continue;
                let near = Infinity;
                for (const q of points) for (let i = 0; i < q.length; i += 3) near = Math.min(near, Math.hypot(q[i]! - p.at[0], q[i + 1]! - p.at[1], q[i + 2]! - p.at[2]));
                expect(near, `${t.id} ${p.id} hangs in the air`).toBeLessThan(0.012);
            }
        }
    });
    it('have their lights as one part for each device, a whole row at a switch', () => {
        for (const t of techNetwork) for (const {size, params} of variants(t)) {
            const lights = t.build(size, params).filter(p => p.slot === 'led'), none = ['patch-panel', 'network-socket'].includes(t.id) || (t.id === 'network-cabinet' && params['switches'] === 0);
            expect(lights.length, `${t.id} ${JSON.stringify(params)}`).toBe(none ? 0 : 1);
            expect(lights.every(p => p.glow), t.id).toBe(true);
        }
    });
    it('turn with their place and grow with what is in them', () => {
        const ap = T('access-point'), from = resolveParams(ap), wall = reshaped(ap, ap.size, from, {...from, on: 'wall'});
        expect(wall.size).toEqual({w: 0.2, d: 0.035, h: 0.2});
        expect(reshaped(ap, wall.size, wall.params, from).size).toEqual(ap.size);
        const cabinet = T('network-cabinet'), usual = resolveParams(cabinet);
        expect(reshaped(cabinet, cabinet.size, usual, {...usual, units: 9}).size.h).toBeCloseTo(0.35 + 3 * 0.04445, 3);
        const door = (open: boolean) => cabinet.build(cabinet.size, {...usual, open}).filter(p => p.motion).map(p => p.state);
        expect([new Set(door(false)), new Set(door(true))]).toEqual([new Set([0]), new Set([1])]);
    });
    it('name no maker and no product, also not among the search words', () => {
        const words = [...techNetwork, T('router'), ...TAKERS.map(T)].flatMap(t => [t.name.de, t.name.en, ...(t.keywords ?? [])]).join(' ').toLowerCase();
        expect(words).not.toMatch(/fritz|speedport|unifi|synology|qnap|ipad|playstation|xbox|nintendo|homematic|sonos|apple|google|amazon|cisco|netgear|tp-link/);
    });
});

/** parts, triangles, box in millimetres and slots, as they were before the things had a port */
const BEFORE: Record<string, [number, number, number[], number[], string]> = {
    'tv-wall': [2, 336, [-615, 0, -35], [615, 703, 35], 'screen case'],
    'tv-stand': [2, 788, [-615, 0, -129], [615, 768, 129], 'screen case'],
    'computer': [4, 1752, [-105, 0, -220], [105, 460, 224], 'case window glow inner'],
    'camera': [2, 1772, [-35, 4, -100], [35, 118, 103], 'case dark'],
    'tablet-wall': [4, 888, [-125, 0, -9], [125, 175, 9], 'case screen tile accent'],
    'av-receiver': [3, 2004, [-215, 0, -178], [215, 160, 180], 'case front screen'],
    'game-console': [3, 796, [-55, 0, -135], [55, 401, 135], 'case dark glow'],
    'router': [3, 972, [-125, 0, -80], [125, 180, 80], 'case dark led'],
};
describe('what was in the catalogue before', () => {
    it('is built exactly as it was', () => {
        const now = Object.fromEntries([...TAKERS, 'router'].map(id => {
            const t = T(id), parts = t.build(t.size, resolveParams(t)), b = bounds(parts.map(p => p.mesh)), mm = (v: number[]) => v.map(x => Math.round(x * 1000) + 0);
            return [id, [parts.length, triangles(parts), mm(b.min), mm(b.max), t.slots.map(s => s.id).join(' ')]];
        }));
        expect(now).toEqual(BEFORE);
    });
});

describe('a network in a house', () => {
    const doc = networkHouse(), passed = (a: string, b: string, d = doc) => waysBetween(d, a, b).map(w => w.steps.flatMap(s => ('thing' in s ? [s.thing] : [])));
    it('leads a film from the street over modem, router, both switches and the socket to the television', () => {
        expect(passed('entry', 'tv')).toEqual([[...FILM]]);
        const way = waysBetween(doc, 'entry', 'tv')[0]!;
        expect(way.medium).toBe('data');
        // over the riser through the floor, which is two lines
        expect(way.steps.flatMap(s => ('line' in s ? [s.line] : []))).toEqual(['street', 'wan', 'first', 'riser', 'riser-up', 'to-socket', 'to-tv']);
        expect(way.steps.find(s => 'thing' in s && s.thing === 'router')).toEqual({thing: 'router', in: 'wan', out: 'lan1'});
    });
    it('reaches the tablet with the last piece through the air', () => {
        expect(passed('entry', 'tablet')).toEqual([['entry', 'modem', 'router', 'switch-low', 'switch-up', 'wifi', 'tablet']]);
        expect(passed('tv', 'tablet')).toEqual([['tv', 'socket', 'switch-up', 'wifi', 'tablet']]);
        // without the hop there is no way
        const cut = structuredClone(doc);
        delete cut.lines['hop'];
        expect(passed('entry', 'tablet', cut)).toEqual([]);
    });
    it('has every cable at the ports it names', () => {
        for (const l of Object.values(doc.lines)) for (const [end, p] of [[l.from, l.points[0]!], [l.to, l.points.at(-1)!]] as const) {
            if (!end?.port) continue;
            const i = doc.items[end.item]!, up = (id: string) => doc.levels.find(x => x.id === id)!.elevation, at = portsOf(i, up(i.levelId)).find(x => x.id === end.port)!.at;
            expect(Math.hypot(at[0] - p.x, at[2] - p.y, at[1] - up(l.levelId) - p.z), `${l.id} ${end.item}`).toBeLessThan(1e-3);
        }
    });
    it('lets the television and the tablet stand out with it, and nothing its lines do not end at', () => {
        const all = inFlow(doc, 'data');
        expect([...FILM, 'nas', 'wifi', 'tablet'].every(id => all.has(id))).toBe(true);
        expect(['sofa', 'board-low', 'board-up'].some(id => all.has(id))).toBe(false);
        expect(inFlow(doc, 'water').size).toBe(0);
        const off = structuredClone(doc);
        off.lines['to-tv']!.hidden = true;
        expect(inFlow(off, 'data').has('tv')).toBe(false);
    });
    it('shows the reach of what sends while it is selected or the network is looked at, as far as it is typed', () => {
        const upper = doc.levels[1]!.id, o = {furniture: true, roof: false, below: false, floors: false, dimensions: false, wash: washPaper};
        const circles = (more: object, d: HomeDoc = doc, level = upper) => planScene(d, level, {...o, ...more}).nodes.filter(x => x.key.startsWith('reach:')).map(x => `${x.key} ${/ r="([^"]+)"/.exec(x.svg)![1]}`);
        expect(circles({})).toEqual([]);
        expect(circles({selected: new Set(['tv'])})).toEqual([]);
        expect(circles({selected: new Set(['wifi'])})).toEqual(['reach:wifi 6']);
        expect(circles({flow: 'data'})).toEqual(['reach:wifi 6']);
        expect(circles({flow: 'data'}, doc, doc.levels[0]!.id)).toEqual(['reach:router 10']);
        expect(circles({flow: 'power'})).toEqual([]);
        expect(reachOf({type: 'tv-wall'})).toBeNull();
        const off = structuredClone(doc);
        off.items['wifi']!.hidden = true;
        expect(circles({flow: 'data'}, off)).toEqual([]);
    });
});

describe('a hop through the air', () => {
    it('is for the file of feezal a sender with its reach in metres, and the thing at the other end has none', () => {
        const doc = networkHouse(), of = (id: string) => techOf(doc.items[id]!, doc.levels.find(l => l.id === doc.items[id]!.levelId)!, doc) as {radio?: {reach: number}};
        expect([of('wifi').radio?.reach, of('router').radio?.reach, of('tablet').radio]).toEqual([6, 10, undefined]);
    });
    it('may end at whatever can report by radio, with a data port or without, and not at a chair', () => {
        const d = emptyHome(), level = d.levels[0]!.id, at = (type: string) => thing(level, type, 1, 1, T(type).size);
        const ends = (i: Item): string | undefined => {
            const doc = put(structuredClone(d), i), e = {p: {x: 1, y: 1}, view: '2d', pxPerM: 100, hit: {kind: 'item', id: i.id}} as PlanPointer;
            return new Catcher(doc, level, {medium: 'data', kind: 'radio', diameter: 0}, () => true, () => true).find(e, {run: 0.3} as never)?.end?.item;
        };
        for (const type of ['access-point', 'router', 'tablet-wall', 'laptop', 'smart-plug', 'leak-sensor', 'heat-pump', 'electricity-meter', 'robot-vacuum', 'smart-home-hub']) { const i = at(type); expect(ends(i), type).toBe(i.id); }
        for (const type of ['chair-wood', 'sofa-3', 'bathtub']) expect(ends(at(type)), type).toBeUndefined();
    });
    it('is drawn as a low arch between its ends', () => {
        const l = line('x', [P(0, 0, 2), P(6, 0, 1)], {medium: 'data', kind: 'radio', diameter: 0}), arch = archOf(l);
        expect([arch[0], arch.at(-1)]).toEqual([P(0, 0, 2), P(6, 0, 1)]);
        expect(arch[10]!.z).toBeCloseTo(1.5 + 0.6);
        const short = archOf({points: [P(0, 0), P(1, 0)]});
        expect(short[10]!.z).toBeCloseTo(0.12);
    });
});
