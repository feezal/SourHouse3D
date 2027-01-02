// Random work on a house: long sequences of the commands behind tools and panels, with sane and with silly numbers. After each step the
// document, what is built from it, the way back and the stored form are checked. A failing sequence is cut down to the steps it needs.
import {allItemTypes, itemType, resolveParams} from '../src/catalog/index.ts';
import {followRoofs} from '../src/catalog/on-roofs.ts';
import {HouseBuilder} from '../src/build/house.ts';
import type {Part} from '../src/build/types.ts';
import {MOST_WINDOWS} from '../src/geom/dormer-windows.ts';
import {onRoof} from '../src/geom/on-roof.ts';
import {openingDefaults} from '../src/geom/openings.ts';
import {SLIDE_LEAVES, SLIDE_RUNS} from '../src/geom/sliding.ts';
import {BARRIER_DEFAULTS, ZONE_DEFAULTS} from '../src/geom/outside.ts';
import {dormerDefaults, roofPreset, roofWindowDefaults, type RoofKind} from '../src/geom/roof.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {stairPresets} from '../src/geom/stairs.ts';
import {dist, r4} from '../src/geom/vec.ts';
import {lay} from '../src/tools/item.ts';
import {readHome} from '../src/io/validate.ts';
import {allMaterials} from '../src/materials/index.ts';
import * as c from '../src/model/commands/index.ts';
import {demoHome} from '../src/model/demo.ts';
import {idFor, COLLECTION, dormerWindows, emptyHome, newId, windowRef} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {Barrier, Dormer, EntityKind, EntityRef, Finish, HomeDoc, Id, OpeningType, Pt, Roof, ZoneKind} from '../src/model/types.ts';
import {rng, type Rng} from './rng.ts';
import {chains, measureOf} from '../src/plan2d/dimensions.ts';
import {planSvg} from '../src/plan2d/export.ts';

class Dice {
    readonly r: Rng;
    /** numbers nobody means: zero, minus, kilometres */
    readonly wild: boolean;
    constructor(r: Rng, wild: boolean) {
        this.r = r;
        this.wild = wild;
    }
    yes(p = 0.5): boolean { return this.r() < p; }
    int(n: number): number { return Math.floor(this.r() * n); }
    one<T>(list: readonly T[]): T { return list[this.int(list.length)]!; }
    num(lo: number, hi: number, step = 0.01): number {
        if (this.wild && this.yes(0.12)) return this.one([0, -1, 0.0001, 0.01, 1e-7, hi * 10, -hi, 1000]);
        return r4(Math.round((lo + this.r() * (hi - lo)) / step) * step);
    }
    pt(range = 14): Pt { return {x: this.num(-2, range), y: this.num(-2, range)}; }
}

const recipe = (name: string, run: (d: HomeDoc, x: Dice, level: Id) => void) => [name, (s: Store, x: Dice) => s.update(name, d => run(d, x, s.levelId))] as const;
const ids = (rec: object): Id[] => Object.keys(rec);
function pick(doc: HomeDoc, x: Dice, kinds = Object.keys(COLLECTION) as EntityKind[]): EntityRef | null {
    const some = kinds.filter(k => ids(doc[COLLECTION[k]]).length);
    if (!some.length) return null;
    const kind = x.one(some);
    return {kind, id: x.one(ids(doc[COLLECTION[kind]]))};
}
const picks = (doc: HomeDoc, x: Dice, kinds?: EntityKind[]): EntityRef[] =>
    Array.from({length: 1 + x.int(6)}, () => pick(doc, x, kinds)).filter(r => r !== null).filter((r, i, all) => all.findIndex(q => q.id === r.id) === i);
const roofIds = (d: HomeDoc): Id[] => ids(d.roofs);
const KINDS: RoofKind[] = ['gable', 'hip', 'halfhip', 'pyramid', 'shed', 'mansard', 'flat'];
const finish = (x: Dice): Finish => ({material: x.one(allMaterials()).id, ...(x.yes() ? {color: '#335577'} : {}), ...(x.yes(0.2) ? {rotation: x.num(0, 90)} : {})});
const ring = (x: Dice): Pt[] => {
    const at = x.pt(), n = 3 + x.int(4), size = x.num(0.5, 6), odd = x.yes(0.2);
    // sometimes one that crosses itself, as a quick hand draws it
    return Array.from({length: n}, (_, i) => {
        const w = ((odd ? (i * 2) % n : i) / n) * 2 * Math.PI, l = size * (0.5 + x.r());
        return {x: r4(at.x + l * Math.cos(w)), y: r4(at.y + l * Math.sin(w))};
    });
};
const clips = new WeakMap<Store, c.Clip>();
const angles = [0, 0, 0, 90, 30, 7.3, 45, 0.02];

export const STEPS: ReadonlyMap<string, (s: Store, x: Dice) => void> = new Map([
    recipe('block', (d, x) => void c.addHouseBlock(d, {...x.pt(), w: x.num(3, 12), h: x.num(3, 12), rotation: x.one(angles)}, {
        full: 1 + x.int(3), knee: x.yes() ? null : x.num(0.3, 1.8), roof: x.one([...KINDS, 'none'] as const), pitch: x.num(10, 55), ...(x.yes(0.3) ? {thickness: Math.max(0.05, x.num(0.1, 0.5))} : {}),
    })),
    recipe('walls', (d, x, l) => {
        const line = [x.pt()];
        for (let i = 1 + x.int(5); i > 0; i--) {
            const p = line.at(-1)!;
            line.push(x.yes(0.7) ? (x.yes() ? {x: x.num(-2, 14), y: p.y} : {x: p.x, y: x.num(-2, 14)}) : x.pt());
        }
        c.addWallChain(d, l, line, {closed: x.yes(0.3), line: x.one(['axis', 'left', 'right'] as const), thickness: Math.min(1.5, Math.max(0.01, x.num(0.05, 0.5)))});
    }),
    recipe('room', (d, x, l) => void c.addRectangle(d, l, {...x.pt(), w: x.num(0.5, 8), h: x.num(0.5, 8), rotation: x.one(angles)}, {line: x.one(['inside', 'axis', 'outside'] as const)})),
    recipe('wallLine', (d, x) => {
        const w = pick(d, x, ['wall']);
        if (w) c.moveWallLine(d, [w.id], x.num(-4, 4), {scope: x.one(['house', 'level', 'walls'] as const)});
    }),
    recipe('corner', (d, x) => {
        const w = pick(d, x, ['wall']);
        if (w) c.moveCorner(d, {wallId: w.id, end: x.one(['a', 'b'] as const)}, x.pt(), {mode: x.one(['square', 'free'] as const), scope: x.one(['house', 'level', 'walls'] as const)});
    }),
    recipe('bend', (d, x) => {
        const w = pick(d, x, ['wall']);
        if (w) d.walls[w.id]!.sagitta = Math.max(-0.45, Math.min(0.45, x.num(-0.45, 0.45))) * dist(d.walls[w.id]!.a, d.walls[w.id]!.b);
    }),
    recipe('split', (d, x) => {
        const w = pick(d, x, ['wall']);
        if (w) c.splitWall(d, w.id, x.num(0, 6));
    }),
    recipe('merge', d => void c.mergeCollinear(d, ids(d.walls))),
    recipe('thickness', (d, x) => {
        const w = pick(d, x, ['wall']);
        if (w) c.setThickness(d, w.id, x.num(0.05, 0.6));
    }),
    recipe('wallTop', (d, x) => {
        const w = pick(d, x, ['wall']);
        if (w) Object.assign(d.walls[w.id]!, {height: Math.max(0.05, x.num(0.2, 5)), toRoof: x.yes()}, x.yes() ? {heightB: Math.max(0, x.num(0, 5))} : {});
    }),
    recipe('wallBase', (d, x) => {
        const w = pick(d, x, ['wall']);
        if (!w) return;
        if (x.yes(0.3)) c.hangOnRoof(d, w.id);
        else c.setBase(d, w.id, {a: x.num(-0.5, 3), ...(x.yes() ? {b: x.num(-0.5, 3)} : {})});
    }),
    ['measure', (s, x) => {
        // whatever number can be clicked at a thing
        const ref = pick(s.doc, x), list = ref ? c.measuresOf(s.doc, ref) : [];
        if (!ref || !list.length) return;
        const m = x.one(list), v = x.wild && x.yes(0.05) ? (m.unit === 'm' ? 1000 : 99999) : m.unit === '°' ? x.num(0, 90) : m.unit === '' ? x.int(30) : x.num(0.01, m.value * 2 + 0.5);
        s.update('measure', d => c.measuresOf(d, ref).find(y => y.id === m.id)?.set(d, v));
    }],
    ['chain', (s, x) => {
        const list = chains(s.doc, s.levelId);
        if (!list.length) return;
        const line = x.one(list), m = measureOf(s.doc, line);
        if (m) s.update('chain', d => m.set(d, x.wild && x.yes(0.05) ? 1000 : x.num(0.1, m.value * 2), x.one(m.ends)));
    }],
    ['above', s => goto(s, d => c.addLevel(d, 'above', {of: s.levelId}))],
    ['below', s => goto(s, d => c.addLevel(d, 'below', {of: s.levelId}))],
    ['storey', (s, x) => s.setLevel(x.one(s.doc.levels).id)],
    recipe('dropLevel', (d, _, l) => void c.removeLevel(d, l)),
    recipe('levelHeight', (d, x, l) => (x.yes() ? c.setLevelHeight : c.setFloorToFloor)(d, l, x.num(1.8, 4))),
    recipe('roof', (d, x, l) => {
        const poly = x.yes(0.6) ? c.rectPoints({...x.pt(), w: Math.max(0.5, x.num(2, 12)), h: Math.max(0.5, x.num(2, 12)), rotation: x.one(angles)}) : ring(x), id = newId('roof');
        const roof: Roof = {
            id, levelId: l, footprint: poly.map(p => ({x: r4(p.x), y: r4(p.y)})), ...roofPreset(x.one(KINDS), poly, {pitch: Math.max(1, Math.min(80, x.num(5, 60)))}), eave: Math.max(0, x.num(0, 3)),
            thickness: 0.28, overhang: 0.5, overhangGable: 0.3, covering: {material: 'roof-tiles'}, gutters: x.yes(), ...(x.yes() ? {downpipes: true} : {}),
        };
        d.roofs[id] = roof;
    }),
    recipe('roofKind', (d, x) => {
        const r = pick(d, x, ['roof']);
        if (r) c.setRoofKind(d, r.id, x.one(KINDS), x.yes(0.3) ? {ridge: x.one(['x', 'y'] as const)} : {});
    }),
    recipe('roofShape', (d, x) => {
        const r = pick(d, x, ['roof']);
        if (!r) return;
        const roof = d.roofs[r.id]!, edge = x.int(roof.edges.length);
        switch (x.int(8)) {
            case 0: return c.setPitch(d, r.id, x.num(0, 80), x.yes() ? edge : undefined);
            case 1: return c.setRidge(d, r.id, x.num(1, 9));
            case 2: return c.setKneeInside(d, r.id, x.num(0, 2.5));
            case 3: return c.setKneeOutside(d, r.id, x.num(0, 2.5));
            case 4: return void c.setEavesHeight(d, r.id, x.num(2, 12));
            case 5: return void (roof.edges[edge]!.type = x.one(['slope', 'gable', 'halfhip'] as const));
            case 6: return void Object.assign(roof, {overhang: Math.max(0, x.num(0, 1.5)), overhangGable: Math.max(0, x.num(0, 1.5))});
            default: return void (roof.thickness = Math.max(0.05, x.num(0.05, 0.5)));
        }
    }),
    recipe('dormer', (d, x) => {
        if (!roofIds(d).length) return;
        const roof = d.roofs[x.one(roofIds(d))]!, edge = x.int(roof.edges.length);
        const e = dormerDefaults(roof, edge, x.num(0, 10), x.one(['gable', 'shed', 'flat', 'hip'] as const)), id = newId('dormer');
        if (e) d.dormers[id] = {id, ...e, ...(x.yes(0.3) ? {width: Math.max(0.3, x.num(0.5, 6))} : {}), ...(x.yes(0.3) ? {foot: {width: Math.max(0, x.num(0, 1.5)), pitch: x.num(0, 60)}, overhang: Math.max(0, x.num(0, 0.8))} : {})} as Dormer;
        if (e && x.yes(0.4)) c.setWindowCount(d.dormers[id]!, x.int(5));
        if (e && x.yes(0.4)) for (const w of [d.dormers[id]!.window, ...(d.dormers[id]!.moreWindows ?? [])]) if (w && x.yes(0.6)) Object.assign(w, {at: x.num(-3, 3), sill: x.num(0, 4), width: Math.max(0.1, x.num(0.1, 3))});
    }),
    recipe('dormerWindow', (d, x) => {
        const all = Object.values(d.dormers);
        if (!all.length) return;
        const e = x.one(all), wins = dormerWindows(e), id = wins.length ? windowRef(e.id, x.one(wins)).id : '';
        switch (x.int(5)) {
            case 0: return void c.removeWindow(d, id);
            case 1: return c.slideWindow(d, id, x.num(-3, 3));
            case 2: return void c.duplicate(d, wins.length ? [{kind: 'dormerWindow', id}] : []);
            case 3: return c.placeWindow(d, id, x.num(-3, 3));
            default: if (wins.length < MOST_WINDOWS) c.addWindow(e, {width: Math.max(0.1, x.num(0.1, 2)), height: Math.max(0.1, x.num(0.1, 2)), sashes: 1 + x.int(3)}, x.yes() ? x.num(-2, 2) : undefined);
        }
    }),
    recipe('roofWindow', (d, x) => {
        if (!roofIds(d).length) return;
        const roof = d.roofs[x.one(roofIds(d))]!, e = roofWindowDefaults(roof, x.int(roof.edges.length), x.num(0, 10)), id = newId('roofWindow');
        if (e) d.roofWindows[id] = {id, ...e, ...(x.yes(0.3) ? {shutter: {kind: 'roller', closed: x.r()}} : {})};
    }),
    recipe('opening', (d, x) => {
        const w = pick(d, x, ['wall']);
        if (!w) return;
        const type = x.one<OpeningType>(['door', 'door-double', 'door-sliding', 'door-front', 'door-glass', 'door-garage', 'terrace', 'terrace-sliding', 'window', 'window-fixed', 'window-round', 'window-blocks', 'passage']);
        const id = newId('opening'), L = c.axisLength(d.walls[w.id]!);
        d.openings[id] = {
            id, wallId: w.id, ...openingDefaults(type), pos: r4(x.r() * L), flipHinge: x.yes(), flipSide: x.yes(), open: r4(x.r()),
            ...(x.yes(0.3) ? {shutter: {kind: x.one(['roller', 'venetian', 'awning', 'hinged'] as const), closed: r4(x.r())}} : {}), ...(x.yes(0.2) ? {panes: [1 + x.int(3), 1 + x.int(3)]} : {}),
            ...(type === 'door-sliding' && x.yes(0.7) ? {sashes: 1 + x.int(3), slide: {run: x.one(SLIDE_RUNS), leaf: x.one(SLIDE_LEAVES), telescope: x.yes()}} : {}),
        };
    }),
    recipe('stair', (d, x, l) => {
        const p = x.one(stairPresets), id = newId('stair'), rise = Math.max(0.2, x.num(1, 4)), width = Math.min(20, Math.max(0.3, x.num(0.6, 1.5)));
        d.stairs[id] = {
            id, levelId: l, ...x.pt(10), rotation: x.one(angles), preset: p.id, segments: p.segments(rise, width), width, style: x.one(['closed', 'open', 'solid'] as const),
            railing: x.one(['none', 'left', 'right', 'both'] as const), treads: {material: 'wood'}, ...(x.yes(0.3) ? {rise} : {}), ...(x.yes(0.2) ? {steps: 1 + x.int(30)} : {}),
        };
    }),
    recipe('item', (d, x, l) => {
        const t = x.one(allItemTypes()), id = newId('item');
        d.items[id] = {
            id, levelId: l, type: t.id, ...x.pt(12), elevation: t.elevation ?? 0, rotation: x.one(angles), ...t.size, ...(x.yes(0.2) ? {mirrored: true} : {}),
            ...(x.yes(0.3) ? {w: Math.max(0.01, x.num(0.1, 4)), d: Math.max(0.01, x.num(0.1, 4)), h: Math.max(0.01, x.num(0.1, 4))} : {}),
            ...(x.yes(0.3) ? {params: Object.fromEntries((t.params ?? []).map(p => [p.id, p.type === 'number' ? x.one([p.min, p.max]) : p.type === 'boolean' ? x.yes() : p.type === 'grid' ? p.default : x.one(p.options).value]))} : {}),
        };
    }),
    recipe('solar', (d, x) => {
        const t = x.one(allItemTypes().filter(y => y.onRoof)), id = newId('item'), at = x.pt(10), on = onRoof(d, at, t.size);
        if (!on) return;
        d.items[id] = {id, levelId: on.levelId, type: t.id, ...at, elevation: 0, rotation: 0, ...t.size, params: resolveParams(t)};
        lay(d.items[id]!, on);
    }),
    recipe('zone', (d, x, l) => {
        const kind = x.one(Object.keys(ZONE_DEFAULTS) as ZoneKind[]), id = newId('zone');
        d.zones[id] = {id, levelId: l, kind, polygon: ring(x), ...structuredClone(ZONE_DEFAULTS[kind]), ...(x.yes(0.4) ? {height: x.num(-3, 2), slope: {rotation: x.one(angles), high: x.num(-3, 3), ...(x.yes(0.3) ? {cross: x.num(-10, 10)} : {})}} : {})};
    }),
    recipe('barrier', (d, x, l) => {
        const kind = x.one(Object.keys(BARRIER_DEFAULTS) as Barrier['kind'][]), id = newId('barrier');
        d.barriers[id] = {id, levelId: l, kind, points: ring(x), elevation: 0, ...structuredClone(BARRIER_DEFAULTS[kind]), ...(x.yes(0.4) ? {closed: true} : {}), ...(x.yes(0.4) ? {follows: true} : {})};
    }),
    recipe('terrace', (d, x, l) => {
        const id = newId('room');
        d.rooms[id] = {id, levelId: l, name: 'Terrasse', polygon: ring(x), auto: false, floor: finish(x), ceiling: finish(x)};
    }),
    recipe('dimension', (d, x, l) => {
        const id = newId('dimension');
        d.dimensions[id] = {id, levelId: l, a: x.pt(), b: x.pt(), offset: x.num(-1, 1)};
    }),
    recipe('line', (d, x, l) => {
        const id = idFor('line'), end = () => { const i = pick(d, x, ['item']); return i && x.yes() ? {item: i.id} : undefined; }, from = end(), to = end();
        const [medium, kind] = x.one([['water', 'pipe'], ['garden', 'hose'], ['garden', 'drip'], ['data', 'radio'], ['power', 'cable']] as const);
        d.lines[id] = {id, levelId: l, medium, kind, diameter: x.one([0, 0.01, 0.026]), points: Array.from({length: 2 + x.int(4)}, () => ({...x.pt(), z: x.num(-1, 3)})), ...(from ? {from} : {}), ...(to ? {to} : {})};
    }),
    recipe('paint', (d, x) => {
        const r = pick(d, x, ['wall', 'room', 'roof', 'stair', 'item', 'zone', 'barrier']);
        if (!r) return;
        if (r.kind === 'wall') d.walls[r.id]![x.one(['finishLeft', 'finishRight', 'finishTop'] as const)] = finish(x);
        else if (r.kind === 'room') d.rooms[r.id]![x.one(['floor', 'ceiling'] as const)] = finish(x);
        else if (r.kind === 'roof') d.roofs[r.id]![x.one(['covering', 'lining'] as const)] = finish(x);
        else if (r.kind === 'stair') d.stairs[r.id]!.treads = finish(x);
        else if (r.kind === 'zone') d.zones[r.id]!.finish = finish(x);
        else if (r.kind === 'barrier') d.barriers[r.id]!.finish = finish(x);
        else for (const slot of itemType(d.items[r.id]!.type)?.slots ?? []) (d.items[r.id]!.finishes ??= {})[slot.id] = finish(x);
    }),
    recipe('align', (d, x) => {
        const r = picks(d, x, ['item']);
        if (x.yes()) c.align(d, r, x.one(c.ALIGN_EDGES));
        else c.distribute(d, r, x.one(['x', 'y'] as const));
    }),
    recipe('move', (d, x) => c.translate(d, picks(d, x), {x: x.num(-3, 3), y: x.num(-3, 3)})),
    recipe('mirror', (d, x) => c.mirror(d, picks(d, x), x.one(['x', 'y'] as const))),
    recipe('turn', (d, x) => c.turn(d, picks(d, x), x.one([45, 90, -90, 7.3]))),
    // the house on its plot
    recipe('turnAll', (d, x) => c.turn(d, (Object.keys(COLLECTION) as EntityKind[]).filter(k => k !== 'room').flatMap(kind => ids(d[COLLECTION[kind]]).map(id => ({kind, id}))), x.one([90, 7.3, -30]))),
    recipe('duplicate', (d, x) => {
        const r = picks(d, x);
        c.duplicate(d, r, c.besideStep(d, r) ?? undefined);
    }),
    ['copy', (s, x) => void clips.set(s, c.copyEntities(s.doc, picks(s.doc, x)))],
    ['paste', (s, x) => {
        const clip = clips.get(s);
        if (clip) s.update('paste', d => void c.pasteEntities(d, clip, s.levelId, x.pt(3)));
    }],
    recipe('delete', (d, x) => void c.remove(d, picks(d, x))),
    recipe('lock', (d, x) => {
        const r = pick(d, x, ['wall', 'roof', 'item', 'opening', 'stair']);
        if (r) (d[COLLECTION[r.kind as EntityKind]] as unknown as Record<Id, {locked?: boolean; hidden?: boolean}>)[r.id]![x.yes() ? 'locked' : 'hidden'] = x.yes();
    }),
    ['drag', (s, x) => {
        // a drag with many previews, let go or given up
        const refs = picks(s.doc, x), w = pick(s.doc, x, ['wall']), line = x.yes();
        s.begin('drag');
        for (let i = 0; i < 4; i++) s.preview(d => void (line && w ? c.moveWallLine(d, [w.id], x.num(-3, 3)) : c.translate(d, refs, {x: x.num(-3, 3), y: x.num(-3, 3)})));
        if (x.yes(0.7)) s.commit();
        else s.cancel();
    }],
    ['back', (s, x) => {
        for (let i = x.int(4); i > 0; i--) s.undo();
        for (let i = x.int(3); i > 0; i--) s.redo();
    }],
] satisfies (readonly [string, (s: Store, x: Dice) => void])[]);

function goto(s: Store, make: (d: HomeDoc) => Id): void {
    let id = '';
    s.update('level', d => void (id = make(d)));
    s.setLevel(id);
}

export type Start = 'empty' | 'demo' | 'block' | 'turned';
export const STARTS: readonly Start[] = ['empty', 'demo', 'block', 'turned'];
export function openStore(doc: HomeDoc): Store {
    const s = new Store(emptyHome());
    // as in app/boot.ts
    for (const r of [reconcileRooms, c.holdKnees, followRoofs, c.followSlopes, c.followThings, c.followWalls]) s.addReconciler(r);
    s.load(doc);
    return s;
}
export function startStore(start: Start): Store {
    const s = openStore(start === 'demo' ? demoHome() : emptyHome());
    if (start === 'block' || start === 'turned') s.update('block', d => void c.addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8, rotation: start === 'turned' ? 7.3 : 0}, {full: 2, knee: 0.75}));
    return s;
}

// ---- what must always be true

const looked = new WeakSet<object>();
/** Not a number, not finite, or further away than validation lets in. */
function numbers(v: unknown, at: string): void {
    if (typeof v === 'number') {
        if (!(Math.abs(v) < 1e5)) throw new Error(`number: ${v} at ${at}`);
    } else if (typeof v === 'object' && v !== null) {
        if (looked.has(v)) return;
        for (const [k, x] of Object.entries(v)) if (x !== undefined) numbers(x, `${at}.${/^[a-zA-Z]+-[a-z2-9]{10}$/.test(k) ? '*' : k}`);
        if (Object.isFrozen(v)) looked.add(v);
    }
}
const sound = new WeakSet<Part>();
function mesh(p: Part): void {
    if (sound.has(p)) return;
    const what = `${p.role} of ${p.ref.kind}${p.ref.part ? ` ${p.ref.part}` : ''}`, {positions, normals, uvs, indices} = p.mesh, n = positions.length / 3;
    for (const [name, a, size] of [['positions', positions, 3], ['normals', normals, 3], ['uvs', uvs, 2]] as const) {
        if (a.length !== n * size) throw new Error(`mesh: ${what}: ${name} do not fit`);
        for (const v of a) if (!(Math.abs(v) < (name === 'uvs' ? 1e5 : 30_000))) throw new Error(`mesh: ${what}: ${v} in ${name}`);
    }
    for (const i of indices) if (i >= n) throw new Error(`mesh: ${what}: index out of range`);
    if (indices.length % 3) throw new Error(`mesh: ${what}: half a triangle`);
    if (p.node) numbers(p.node.position, `node of ${what}`);
    sound.add(p);
}
function same(a: unknown, b: unknown, at = ''): string | null {
    if (Object.is(a, b)) return null;
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return `${at}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`;
    // what is undefined is not stored
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
        const no = same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${at}.${k}`);
        if (no) return no;
    }
    return null;
}
const plain = (doc: HomeDoc): HomeDoc => JSON.parse(JSON.stringify(doc)) as HomeDoc;

export function checkDoc(doc: HomeDoc, builder: HouseBuilder): void {
    numbers(doc, 'doc');
    if (!doc.levels.length) throw new Error('levels: none left');
    doc.levels.forEach((l, i) => {
        if (i && doc.levels[i - 1]!.elevation > l.elevation) throw new Error('levels: not in order');
    });
    const {doc: read, problems} = readHome(plain(doc));
    if (problems.length) throw new Error(`validate: ${problems.map(p => p.replace(/-[a-z2-9]{10}/g, '')).join(', ')}`);
    const no = same(plain(doc), read);
    if (no) throw new Error(`stored: ${no}`);
    const model = builder.build(doc), keys = new Set<string>();
    for (const p of model.parts) {
        mesh(p);
        if (keys.has(p.key)) throw new Error(`parts: ${p.ref.kind} ${p.role}: twice the same key`);
        keys.add(p.key);
        if (!doc.levels.some(l => l.id === p.levelId)) throw new Error(`parts: ${p.ref.kind} on no storey`);
    }
    for (const l of doc.levels) {
        const bad = /<(\w+)[^<>]*(NaN|Infinity|undefined)[^<>]*>/.exec(planSvg(doc, l.id));
        if (bad) throw new Error(`plan: ${bad[0].replace(/-[a-z2-9]{10}/g, '').slice(0, 60)}`);
    }
}
/** The stored house is the same house when it is opened again. */
export function checkReload(s: Store): void {
    const again = openStore(readHome(plain(s.doc)).doc), no = same(plain(s.doc), plain(again.doc));
    if (no) throw new Error(`reload: ${no.replace(/-[a-z2-9]{10}/g, '')}`);
}

export interface Step { name: string; seed: number; wild: boolean }
export interface Failure { start: Start; steps: Step[]; error: string; stack: string }

/** No crypto in the ids, so a sequence can be played again. */
let count = 0;
export function seededIds(): () => void {
    const was = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (<T extends ArrayBufferView | null>(a: T): T => {
        const r = rng(++count), bytes = a as unknown as Uint8Array;
        for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(r() * 256);
        return a;
    }) as typeof crypto.getRandomValues;
    return () => void (crypto.getRandomValues = was);
}

/** Plays the steps; the first thing that is wrong, and the step after which it was. */
export function play(start: Start, steps: readonly Step[], o: {slow?: number; each?(s: Store): void} = {}): {at: number; error: Error} | null {
    count = 0;
    const s = startStore(start), builder = new HouseBuilder(), said: unknown[][] = [], error = console.error;
    console.error = (...a: unknown[]) => void said.push(a);
    let at = -1;
    try {
        checkDoc(s.doc, builder);
        for (const step of steps) {
            at++;
            const before = s.doc, from = performance.now(), depth = s.steps(1000).length;
            STEPS.get(step.name)!(s, new Dice(rng(step.seed), step.wild));
            const after = s.doc;
            checkDoc(after, builder);
            if (said.length) throw said[0]!.find(e => e instanceof Error) ?? new Error(String(said[0]));
            const took = performance.now() - from;
            if (o.slow && took > o.slow) throw new Error(`slow: ${step.name}`);
            if (s.busy) throw new Error('history: a drag was left open');
            if (step.name !== 'back' && after !== before && s.steps(1000).length > depth) {
                s.undo();
                if (s.doc !== before) throw new Error(`history: undo of ${step.name} leads elsewhere`);
                s.redo();
                if (s.doc !== after) throw new Error(`history: redo of ${step.name} leads elsewhere`);
            }
            checkReload(s);
            o.each?.(s);
        }
        return null;
    } catch (e) {
        return {at, error: e instanceof Error ? e : new Error(String(e))};
    } finally {
        console.error = error;
    }
}

/** What kind of failure it is, without the numbers in it. */
export const kindOf = (e: Error): string => `${e.message.replace(/-?\d+(\.\d+)?(e[-+]?\d+)?/g, '#').slice(0, 90)}${/^(TypeError|RangeError)/.test(e.name) ? ` ${e.stack?.split('\n')[1]?.trim().replace(/:\d+:\d+\)?$/, '') ?? ''}` : ''}`;

export function shrink(start: Start, steps: Step[], kind: string, o: Parameters<typeof play>[2] = {}): Step[] {
    let list = steps;
    for (let size = Math.ceil(list.length / 2); size >= 1; size = size === 1 ? 0 : Math.ceil(size / 2)) {
        for (let i = 0; i < list.length;) {
            const fewer = [...list.slice(0, i), ...list.slice(i + size)], no = play(start, fewer, o);
            if (no && kindOf(no.error) === kind) list = fewer.slice(0, no.at + 1);
            else i += size;
        }
    }
    return list;
}

export function sequence(seed: number, length: number): {start: Start; steps: Step[]} {
    const r = rng(seed), names = [...STEPS.keys()], wild = r() < 0.4;
    return {start: STARTS[Math.floor(r() * STARTS.length)]!, steps: Array.from({length}, () => ({name: names[Math.floor(r() * names.length)]!, seed: Math.floor(r() * 2 ** 31), wild}))};
}
