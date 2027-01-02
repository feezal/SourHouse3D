// An invented house full of building services: a cellar with meters and a boiler, a network over three storeys, a garden that is watered.
// For the tests of the exports and as an example for whoever reads the file for feezal: `node scripts/check-feezal.mjs --installations`.
import {intoWater} from '../src/catalog/at-water.ts';
import {itemType} from '../src/catalog/index.ts';
import {portsOf, sunkBy} from '../src/catalog/tech.ts';
import {placeAlong} from '../src/geom/lines.ts';
import type {V3} from '../src/geom/mesh.ts';
import {ZONE_DEFAULTS} from '../src/geom/outside.ts';
import {openingDefaults} from '../src/geom/openings.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {dist, r4} from '../src/geom/vec.ts';
import {addHouseBlock, addLevel, addWallChain} from '../src/model/commands/index.ts';
import {emptyHome, levelOf} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, Id, Item, Line, LineEnd, LinePoint, OpeningType} from '../src/model/types.ts';

type End = LineEnd | [number, number, number];
const GROUND = -0.15, HOSE = 0.0095;
const at = (item: Id, port?: string): LineEnd => ({item, ...(port ? {port} : {})});

/** Puts things and lines in a house for a test or a picture. */
export class Fitter {
    readonly d: HomeDoc;
    constructor(d: HomeDoc) { this.d = d; }
    /** `rotation`: 0 looks down the plan, with its back at the north wall */
    put(id: Id, name: string, levelId: Id, type: string, x: number, y: number, rotation = 0, more: Partial<Item> = {}): void {
        const t = itemType(type);
        if (!t) throw new Error(`no ${type} in the catalogue`);
        this.d.items[id] = {id, name, levelId, type, x, y, rotation, elevation: t.elevation ?? 0, ...t.size, ...more};
    }
    /** in the garden: on the lawn or let into it */
    lawn(id: Id, name: string, levelId: Id, type: string, x: number, y: number, rotation = 0, more: Partial<Item> = {}): void {
        this.put(id, name, levelId, type, x, y, rotation, {elevation: r4(GROUND - sunkBy(itemType(type))), ...more});
    }
    place(levelId: Id, end: End): LinePoint {
        if (Array.isArray(end)) return {x: end[0], y: end[1], z: end[2]};
        const i = this.d.items[end.item]!, up = levelOf(this.d, i.levelId)!.elevation, down = levelOf(this.d, levelId)!.elevation;
        const p: V3 = end.port ? portsOf(i, up).find(q => q.id === end.port)!.at : [i.x, up + i.elevation + i.h / 2, i.y];
        return {x: r4(p[0]), y: r4(p[2]), z: r4(p[1] - down)};
    }
    line(id: Id, name: string, levelId: Id, sort: Pick<Line, 'medium' | 'kind' | 'diameter'> & Partial<Line>, from: End, to: End, via: [number, number, number][] = []): void {
        const points = [this.place(levelId, from), ...via.map(p => this.place(levelId, p)), this.place(levelId, to)].filter((p, i, all) => !i || Math.hypot(p.x - all[i - 1]!.x, p.y - all[i - 1]!.y, p.z - all[i - 1]!.z) > 1e-3);
        this.d.lines[id] = {id, name, levelId, points, ...sort, ...(Array.isArray(from) ? {} : {from}), ...(Array.isArray(to) ? {} : {to})};
    }
    /** up or down to a height, along the walls, and to the other end */
    over(id: Id, name: string, levelId: Id, z: number, sort: Pick<Line, 'medium' | 'kind' | 'diameter'> & Partial<Line>, from: End, to: End, y?: number): void {
        const a = this.place(levelId, from), b = this.place(levelId, to), lane = y ?? a.y;
        this.line(id, name, levelId, sort, from, to, [[a.x, a.y, z], [a.x, lane, z], [b.x, lane, z], [b.x, b.y, z]]);
    }
}

/** `all`: with everything the catalogue has for it, as others get it for an example; without, as much as one test can take in. */
export function installationsHouse(all = false): HomeDoc {
    const store = new Store(emptyHome('House with installations', 'Ground floor'));
    store.addReconciler(reconcileRooms);
    store.update('build', d => {
        d.site.groundElevation = GROUND;
        const ground = d.levels[0]!.id;
        addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}, {full: 1, knee: 0.9});
        d.levels[1]!.name = 'Upper floor';
        const upper = d.levels[1]!.id, cellar = addLevel(d, 'below', {name: 'Cellar'}), f = new Fitter(d);
        addWallChain(d, ground, [{x: 6, y: 0.365}, {x: 6, y: 7.635}], {thickness: 0.115});
        const wall = (level: Id, test: (x: number, y: number) => boolean) => Object.values(d.walls).find(w => w.levelId === level && dist(w.a, w.b) > 5 && test((w.a.x + w.b.x) / 2, (w.a.y + w.b.y) / 2))!;
        const opening = (id: Id, type: OpeningType, w: {id: Id}, pos: number, name: string) => { d.openings[id] = {id, name, wallId: w.id, pos, flipSide: true, ...openingDefaults(type)}; };
        opening('front-door', 'door-front', wall(ground, (_, y) => y < 1), 7.6, 'Front door');
        opening('terrace-door', 'terrace-sliding', wall(ground, (_, y) => y > 7), 6.6, 'Terrace door');
        opening('kitchen-window', 'window', wall(ground, (_, y) => y < 1), 3, 'North window');
        opening('inner-door', 'door', wall(ground, (x, y) => x > 5.9 && x < 6.1 && y < 7), 2, 'Hall door');

        // ---- the cellar, everything along its north wall
        const N = 0.365, north = (id: Id, name: string, type: string, x: number, more: Partial<Item> = {}): void => {
            f.put(id, name, cellar, type, x, N + (more.d ?? itemType(type)!.size.d) / 2, 0, more);
        };
        north('service-head', 'Service head', 'service-head', 0.7);
        north('meter', 'Electricity meter', 'electricity-meter', 1.15, {params: {kind: 'disc', reader: true}});
        north('board', 'Distribution board', 'distribution-board', 1.7);
        north('actuator', 'Switching actuator', 'switch-actuator', 2.2, {params: {on: true}});
        north('inverter', 'Inverter', 'inverter', 2.8);
        north('battery', 'Battery storage', 'battery', 3.7);
        north('water-entry', 'Water entry', 'water-entry', 4.6, {elevation: 0.875});
        north('water-meter', 'Water meter', 'water-meter', 5, {elevation: 0.9});
        north('water-filter', 'Water filter', 'water-filter', 5.4);
        north('main-valve', 'Main water valve', 'valve', 5.8);
        north('gas-entry', 'Gas entry', 'gas-entry', 6.5);
        north('gas-meter', 'Gas meter', 'gas-meter', 7);
        north('boiler', 'Gas boiler', 'gas-boiler', 7.9, {params: {on: false}});
        north('pump', 'Heating pump', 'circulation-pump', 8.5);
        north('manifold', 'Heating manifold', 'heating-manifold', 9.2);
        f.put('hot-tank', 'Hot-water tank', cellar, 'storage-tank', 9.1, 3);
        f.put('leak', 'Leak sensor', cellar, 'leak-sensor', 5.2, 0.9);

        const power = {medium: 'power', kind: 'cable', diameter: 0.012} as const, water = {medium: 'water', kind: 'pipe', diameter: 0.022} as const, gas = {medium: 'gas', kind: 'pipe', diameter: 0.022} as const;
        const flow = {medium: 'heat', kind: 'pipe', diameter: 0.018, role: 'flow'} as const, back = {...flow, role: 'return'} as const, data = {medium: 'data', kind: 'cable', diameter: 0.0075} as const;
        f.over('power-entry', 'Service cable', cellar, 1, power, at('service-head', 'out'), at('meter', 'in'));
        f.over('power-main', 'Main cable', cellar, 1.9, power, at('meter', 'out'), at('board', 'in'));
        f.over('power-actuator', 'Actuator cable', cellar, 2, power, at('board', 'out3'), at('actuator', 'in'));
        f.over('power-house', 'Inverter to house', cellar, 2.1, power, at('inverter', 'house'), at('board', 'out1'));
        f.over('power-battery', 'Battery cable', cellar, 0.15, power, at('battery', 'feed'), at('inverter', 'battery'));
        f.line('water-1', 'Entry to meter', cellar, water, at('water-entry', 'out'), at('water-meter', 'in'));
        f.line('water-2', 'Meter to filter', cellar, water, at('water-meter', 'out'), at('water-filter', 'in'));
        f.line('water-3', 'Filter to valve', cellar, water, at('water-filter', 'out'), at('main-valve', 'in'));
        f.over('gas-1', 'Gas to meter', cellar, 1.35, gas, at('gas-entry', 'out'), at('gas-meter', 'in'));
        f.over('gas-2', 'Gas to boiler', cellar, 1.5, gas, at('gas-meter', 'out'), at('boiler', 'gas'));
        f.over('heat-1', 'Flow to pump', cellar, 0.8, flow, at('boiler', 'flow'), at('pump', 'in'));
        f.over('heat-2', 'Flow to manifold', cellar, 1.2, flow, at('pump', 'out'), at('manifold', 'flow'));
        f.over('heat-3', 'Return to boiler', cellar, 0.25, back, at('manifold', 'return'), at('boiler', 'return'));

        // ---- the ground floor
        f.put('wallbox', 'Wall box', ground, 'wallbox', 10 + itemType('wallbox')!.size.d / 2, 2, -90);
        f.put('controller', 'Watering controller', ground, 'irrigation-controller', 1, 7.635 - 0.03, 180);
        f.put('router', 'Router', ground, 'router', 7, 7.3, 180, {elevation: 0.8});
        f.put('tv', 'Television', ground, 'tv-wall', 2, N + itemType('tv-wall')!.size.d / 2);
        f.put('laptop', 'Laptop', ground, 'laptop', 4, 5, 20, {elevation: 0.75});
        f.put('radiator', 'Radiator', ground, 'radiator', 3.6, N + itemType('radiator')!.size.d / 2 + 0.02);
        f.put('paper-bin', 'Paper bin', ground, 'bin', -0.5, 1, 90, {elevation: GROUND});
        f.over('power-wallbox', 'Wall box cable', cellar, 2.2, power, at('board', 'out2'), at('wallbox', 'feed'));
        f.over('power-controller', 'Controller cable', cellar, 2.3, power, at('actuator', 'out1'), at('controller', 'in'), 0.45);
        f.over('heat-radiator', 'Radiator flow', cellar, 2.25, flow, at('manifold', 'flow1'), at('radiator', 'flow'));
        f.over('heat-radiator-back', 'Radiator return', cellar, 2.3, back, at('radiator', 'return'), at('manifold', 'return1'), 0.42);
        f.over('data-tv', 'Television cable', ground, 0.3, data, at('router', 'lan1'), at('tv', 'lan'), 7.55);
        // up to the next floor, where another cable goes on
        const top = levelOf(d, upper)!.elevation;
        f.line('data-riser', 'Riser', ground, data, at('router', 'lan2'), [7, 7.5, top], [[7, 7.5, 0.9]]);
        f.put('computer', 'Computer', upper, 'computer', 3, 4, 0, {elevation: 0.74});
        f.line('data-upstairs', 'Study cable', upper, data, [7, 7.5, 0], at('computer', 'lan'), [[7, 7.5, 0.05], [3, 7.5, 0.05], [3, 4, 0.05]]);
        f.line('wifi', 'Wi-Fi', ground, {medium: 'data', kind: 'radio', diameter: 0}, at('router'), at('laptop'));

        // ---- the garden, south of the house
        const hose = {medium: 'garden', kind: 'hose', diameter: 2 * HOSE} as const, z = GROUND + HOSE;
        f.put('tap', 'Garden tap', ground, 'outdoor-tap', 3, 8 + 0.065, 0, {params: {open: true}});
        f.over('water-tap', 'Pipe to the tap', cellar, 2.1, water, at('main-valve', 'out'), at('tap', 'in'));
        f.lawn('valve-box', 'Valve box', ground, 'valve-box', 4.5, 10, 0, {params: {valves: 3, open1: true, open2: true}});
        f.line('hose-main', 'Hose to the valve box', ground, hose, at('tap', 'out'), at('valve-box', 'in'), [[3, 8.3, 0.1], [3, 8.3, z], [3, 9.908, z], [3.9, 9.908, z], [3.9, 9.908, -0.3]]);
        f.lawn('popup', 'Pop-up sprinkler', ground, 'sprinkler-popup', 2, 12, 180, {params: {kind: 'rotor', reach: 5, sector: 180, up: true}});
        f.lawn('impact', 'Impact sprinkler', ground, 'sprinkler-impact', 6, 13, 0, {params: {reach: 6, sector: 360}});
        f.lawn('oscillating', 'Oscillating sprinkler', ground, 'sprinkler-oscillating', 11, 11, 0, {params: {width: 4, length: 7}});
        const buried = {medium: 'garden', kind: 'pipe', diameter: 0.025} as const;
        for (const [k, to] of [[1, 'popup'], [2, 'impact'], [3, 'oscillating']] as const) {
            const from = f.place(ground, at('valve-box', `out${k}`)), end = f.place(ground, at(to, 'in')), lane = 10.3 + 0.1 * k;
            f.line(`zone-${k}`, `Zone ${k}`, ground, buried, at('valve-box', `out${k}`), at(to, 'in'), [[from.x, lane, from.z], [end.x, lane, from.z], [end.x, end.y, from.z]]);
        }
        // the drip line branches off in the middle of the hose, past a bend
        const on = placeAlong(d.lines['hose-main']!, 2.2).p;
        f.line('drip', 'Drip line in the bed', ground, {medium: 'garden', kind: 'drip', diameter: 0.016, spacing: 0.4}, [on.x, on.y, on.z], [-1, 9.6, on.z], [[1.5, on.y, on.z], [1.5, 9.6, on.z]]);
        f.lawn('barrel', 'Rain barrel', ground, 'rain-barrel', -0.6, 8.6);
        f.lawn('garden-pump', 'Barrel pump', ground, 'garden-pump', -1.6, 8.6, 0, {params: {on: false}});
        f.line('barrel-hose', 'Barrel to pump', ground, hose, at('barrel', 'out'), at('garden-pump', 'in'));
        f.line('spare-hose', 'Spare hose', ground, {...hose, color: '#c8372d'}, at('garden-pump', 'out'), [-3, 10, z], [[-1.9, 9.1, 0.25], [-2.2, 9.5, z]]);
        f.lawn('soil', 'Soil sensor', ground, 'soil-sensor', 0.5, 9.9);
        d.zones['lawn'] = {id: 'lawn', levelId: ground, kind: 'lawn', name: 'Garden', polygon: [{x: -5, y: 8}, {x: 15, y: 8}, {x: 15, y: 20}, {x: -5, y: 20}], finish: {material: 'grass'}, height: 0};
        const drawn = (id: Id, name: string, x0: number, y0: number, x1: number, y1: number): void => {
            d.rooms[id] = {id, levelId: ground, name, auto: false, polygon: [{x: x0, y: y0}, {x: x1, y: y0}, {x: x1, y: y1}, {x: x0, y: y1}], floor: {material: id === 'terrace' ? 'decking' : 'parquet'}, ceiling: {material: 'paint', color: '#ffffff'}};
        };
        drawn('dining', 'Dining corner', 0.365, 5, 3, 7.635);
        drawn('terrace', 'Terrace', 5.2, 8, 9.5, 9.6);
        f.put('terrace-table', 'Terrace table', ground, 'table-round', 8, 8.9);
        f.put('solar', 'Solar panels', ground, 'solar-panels', 13, 10, 0, {elevation: GROUND});
        f.over('power-solar', 'Solar cable', cellar, 2.4, power, at('solar', 'out'), at('inverter', 'pv'), 10.6);
    });
    if (all) addRest(store);
    store.update('names', d => {
        for (const r of Object.values(d.rooms)) if (r.auto) r.name = {[d.levels[0]!.id]: 'Cellar', [d.levels[1]!.id]: r.polygon.some(p => p.x < 3) ? 'Living room' : 'Hall', [d.levels[2]!.id]: 'Upper floor'}[r.levelId] ?? r.name;
    });
    // ids one can read, and the same in every file
    const {doc} = store, ids: [Id, string][] = [[doc.id, 'house'], ...doc.levels.map((l, i): [Id, string] => [l.id, ['cellar', 'ground', 'upper'][i]!]), ...Object.values(doc.rooms).filter(r => r.auto).map((r): [Id, string] => [r.id, `room-${r.name.toLowerCase().replaceAll(' ', '-')}`])];
    for (const kind of ['walls', 'roofs'] as const) Object.keys(doc[kind]).forEach((id, i) => ids.push([id, `${kind.slice(0, -1)}-${i + 1}`]));
    return JSON.parse(ids.reduce((s, [was, now]) => s.replaceAll(`"${was}"`, `"${now}"`), JSON.stringify(doc))) as HomeDoc;
}

/**
 * What else there is: a counter of its own, a changeover switch, a supply that bridges a power cut and ventilation in the cellar; the network
 * from the street to an access point; two taps' worth of beds, a cistern; a pool with all that cleans and warms it, one that stands on the
 * lawn, and plants that grow in water.
 */
function addRest(store: Store): void {
    const level = (k: number): Id => store.doc.levels[k]!.id, [cellar, ground, upper] = [level(0), level(1), level(2)];
    const S = 7.635, deep = (type: string): number => itemType(type)!.size.d / 2;
    store.update('things', d => {
        const f = new Fitter(d), south = (id: Id, name: string, type: string, x: number, more: Partial<Item> = {}): void => f.put(id, name, cellar, type, x, S - deep(type), 180, more);
        south('changeover', 'Changeover switch', 'changeover-switch', 3.2);
        south('sub-meter', 'Meter for the office', 'sub-meter', 2.6);
        south('ups', 'Uninterruptible power supply', 'ups', 1.8);
        south('office-socket', 'Office socket', 'socket', 1.2);
        south('line-entry', 'Fibre entry', 'line-entry', 5);
        south('modem', 'Modem', 'modem', 5.6);
        south('server', 'Server', 'rack-server', 6.6);
        south('nas', 'Network storage', 'nas', 6.6, {elevation: 0.088});
        f.put('ventilation', 'Ventilation unit', cellar, 'ventilation-unit', 9.635 - deep('ventilation-unit'), 5.5, 90);
        f.put('supply-valve', 'Supply air hall', ground, 'air-valve', 8, 5.5, 0, {elevation: 2.46});
        f.put('extract-valve', 'Extract air kitchen', ground, 'air-valve', 4, 2, 0, {elevation: 2.46, params: {kind: 'extract'}});
        f.put('switch', 'Network switch', ground, 'network-switch', 7.6, 7.4, 180, {elevation: 0.8});
        f.put('mini', 'Home automation', ground, 'mini-computer', 8.2, 7.4, 180, {elevation: 0.8});
        f.put('access-point', 'Access point', ground, 'access-point', 8, 3.5, 0, {elevation: 2.465});
        f.put('repeater', 'Wi-Fi repeater', upper, 'wifi-repeater', 0.365 + deep('wifi-repeater'), 4, -90);
        f.put('dish', 'Satellite dish', ground, 'satellite-dish', 9.2, 8 + deep('satellite-dish'));
        f.put('multiswitch', 'Satellite multiswitch', ground, 'sat-multiswitch', 9.2, S - deep('sat-multiswitch'), 180, {elevation: 1.9});

        // plants that grow in water, in the cellar
        f.put('tent', 'Grow tent', cellar, 'grow-tent', 3.9, 4.6);
        f.put('tower', 'Strawberry tower', cellar, 'grow-tower', 3.9, 4.6, 0, {elevation: 0.01});
        f.put('lamp', 'Plant lamp', cellar, 'plant-lamp', 3.9, 4.6, 0, {elevation: 1.64, h: 0.3});
        f.put('grow-tank', 'Nutrient tank', cellar, 'nutrient-tank', 2.3, 4.6);
        f.put('channel', 'Lettuce channel', cellar, 'grow-channel', 2.3, 5.7);
        f.put('air-pump', 'Air pump', cellar, 'air-pump', 1.7, 4.6);
        f.put('feed-pump', 'Fertiliser pump', cellar, 'dosing-pump', 0.365 + deep('dosing-pump'), 4.6, -90, {params: {on: true}});
        f.put('probe', 'Probe for pH and EC', cellar, 'water-probe', 0.365 + deep('water-probe'), 4.3, -90);

        // beds at the house, and the cistern
        const wall = (id: Id, name: string, type: string, elevation: number): void => f.put(id, name, ground, type, 4.6, 8 + deep(type), 0, {elevation});
        wall('tap-beds', 'Tap for the beds', 'outdoor-tap', 0.56);
        wall('timer', 'Watering timer', 'tap-timer', 0.37);
        wall('splitter', 'Tap distributor', 'tap-distributor', 0.24);
        Object.assign(d.items['tap-beds']!, {params: {open: true}});
        Object.assign(d.items['timer']!, {params: {open: true}});
        Object.assign(d.items['splitter']!, {params: {open1: false, open2: true}});
        f.lawn('cart', 'Hose cart', ground, 'hose-cart', 3.9, 8.9);
        for (const [k, x] of [0.5, 1, 1.5].entries()) f.lawn(`dripper-${k + 1}`, `Dripper ${k + 1}`, ground, 'dripper', x, 8.5);
        f.put('rain', 'Rain sensor', ground, 'rain-sensor', -deep('rain-sensor'), 5, 90);
        f.lawn('cistern', 'Cistern', ground, 'cistern', -3.4, 16);
        f.lawn('waterworks', 'Domestic waterworks', ground, 'waterworks', -1.4, 16, 0, {params: {on: true}});
        for (const [k, x] of [-3.5, -2, -0.5].entries()) f.lawn(`micro-${k + 1}`, `Micro-sprayer ${k + 1}`, ground, 'micro-sprayer', x, 18.5);

        // the pool, and what stands beside it
        const area = (id: Id, name: string, kind: 'lawn' | 'pool', x0: number, y0: number, x1: number, y1: number): void => {
            d.zones[id] = {id, levelId: ground, kind, name, polygon: [{x: x0, y: y0}, {x: x1, y: y0}, {x: x1, y: y1}, {x: x0, y: y1}], ...structuredClone(ZONE_DEFAULTS[kind])};
        };
        area('pool-lawn', 'Pool garden', 'lawn', -5, 20, 15, 30);
        area('pool', 'Pool', 'pool', 0, 24, 8, 28);
        const on = {params: {on: true}};
        f.lawn('pool-pump', 'Pool pump', ground, 'pool-pump', 1, 22.2, 0, on);
        f.lawn('pool-filter', 'Sand filter', ground, 'sand-filter', 2.2, 22.2);
        f.lawn('absorber', 'Solar absorber', ground, 'solar-absorber', 4.4, 20.8);
        f.lawn('pool-heater', 'Pool heat pump', ground, 'pool-heat-pump', 3.8, 22.2, 0, on);
        d.barriers['pool-fence'] = {id: 'pool-fence', levelId: ground, kind: 'fence', name: 'Fence behind the pool', points: [{x: 5, y: 21.95}, {x: 7.2, y: 21.95}], height: 1.2, elevation: GROUND, style: 'boards'};
        f.put('chlorinator', 'Salt chlorinator', ground, 'salt-chlorinator', 5.5, 22.04, 0, {elevation: 0.3, ...on});
        f.put('dosing', 'Dosing unit', ground, 'dosing-unit', 6.6, 22.04, 0, {elevation: 0.3, ...on});
        f.lawn('basin', 'Above-ground pool', ground, 'pool-above-ground', 12.2, 25.5);
        f.lawn('basin-pump', 'Pump of the small pool', ground, 'pool-pump', 13, 22.4);
        f.lawn('basin-filter', 'Filter of the small pool', ground, 'sand-filter', 11.4, 22.4);
    });
    // into the edge of the pool, and down into the tank
    store.update('water', d => {
        const f = new Fitter(d);
        for (const [id, name, levelId, type, x, y] of [['skimmer', 'Skimmer', ground, 'pool-skimmer', 1.5, 24], ['inlet', 'Pool inlet', ground, 'pool-inlet', 6.5, 24], ['grow-pump', 'Pump in the nutrient tank', cellar, 'submersible-pump', 2.4, 4.6]] as const) {
            f.put(id, name, levelId, type, x, y);
            Object.assign(d.items[id]!, intoWater(store.doc, d.items[id]!));
        }
        d.items['grow-pump']!.params = {on: true};
    });
    store.update('lines', d => {
        const f = new Fitter(d), power = {medium: 'power', kind: 'cable', diameter: 0.012} as const, data = {medium: 'data', kind: 'cable', diameter: 0.0075} as const, air = {medium: 'air', kind: 'duct', diameter: 0.125} as const;
        const water = {medium: 'water', kind: 'pipe', diameter: 0.022} as const, hose = {medium: 'garden', kind: 'hose', diameter: 2 * HOSE} as const, thin = {...hose, diameter: 0.006} as const, pipe = {medium: 'garden', kind: 'pipe', diameter: 0.05} as const;
        const along = (id: Id, m: number): [number, number, number] => { const {x, y, z} = placeAlong(d.lines[id]!, m).p; return [x, y, z]; };
        f.over('power-changeover', 'Grid to the changeover switch', cellar, 2.15, power, at('board', 'out4'), at('changeover', 'grid'), 0.5);
        const branch = along('power-battery', 0.4);
        f.line('power-backup', 'Battery to the changeover switch', cellar, power, branch, at('changeover', 'backup'), [[branch[0], branch[1], 2.05], [3.145, branch[1], 2.05], [3.145, 7.4, 2.05], [3.145, 7.4, 1.2]]);
        f.over('power-office', 'Changeover switch to the meter', cellar, 1.9, power, at('changeover', 'house'), at('sub-meter', 'in'));
        f.over('power-ups', 'Meter to the power supply', cellar, 1.2, power, at('sub-meter', 'out'), at('ups', 'in'));
        f.over('power-socket', 'Power supply to the socket', cellar, 0.5, power, at('ups', 'out1'), at('office-socket', 'feed'));
        f.over('power-ventilation', 'Ventilation cable', cellar, 2.2, power, at('board', 'out5'), at('ventilation', 'feed'), 0.55);
        f.over('power-heater', 'Pool heat pump cable', cellar, 2.3, power, at('board', 'out6'), at('pool-heater', 'feed'), 0.6);

        f.over('data-entry', 'Fibre to the modem', cellar, 1.1, data, at('line-entry', 'out'), at('modem', 'wan'));
        f.over('data-wan', 'Modem to the router', cellar, 2.35, data, at('modem', 'lan1'), at('router', 'wan'));
        f.over('data-switch', 'Router to the switch', ground, 0.7, data, at('router', 'lan3'), at('switch', 'lan1'));
        f.over('data-access-point', 'Access point cable', ground, 2.5, data, at('switch', 'lan2'), at('access-point', 'uplink'));
        f.over('data-mini', 'Home automation cable', ground, 0.7, data, at('switch', 'lan3'), at('mini', 'lan'));
        f.over('data-server', 'Server cable', cellar, 2.25, data, at('server', 'lan1'), at('switch', 'lan4'));
        f.over('data-nas', 'Network storage cable', cellar, 2.3, data, at('nas', 'lan'), at('switch', 'lan5'));
        f.line('wifi-repeater', 'Wi-Fi to the repeater', ground, {medium: 'data', kind: 'radio', diameter: 0}, at('access-point'), at('repeater'));
        f.line('sat-dish', 'Dish to the multiswitch', ground, {...data, color: '#e6e6e2'}, at('dish'), at('multiswitch', 'sat1'), [[9.268, 8.41, 2.3], [9.268, 7.604, 2.3]]);
        f.over('sat-tv', 'Aerial cable', ground, 0.2, {...data, color: '#e6e6e2'}, at('multiswitch', 'out1'), at('tv'), 7.5);

        // the two that lead outside end under the sky
        for (const [id, name, port, y] of [['air-outdoor', 'Outdoor air', 'outdoor', 5], ['air-exhaust', 'Exhaust air', 'exhaust', 6]] as const) {
            const a = f.place(cellar, at('ventilation', port));
            f.line(id, name, cellar, air, at('ventilation', port), [10.5, y, 2.25], [[a.x, a.y, 2.25], [a.x, y, 2.25]]);
        }
        f.over('air-supply', 'Supply air', cellar, 5.28, air, at('ventilation', 'supply'), at('supply-valve', 'duct'));
        f.over('air-extract', 'Extract air', cellar, 5.28, air, at('ventilation', 'extract'), at('extract-valve', 'duct'));

        f.over('grow-up', 'Up to the tower', cellar, 0.6, {...hose, diameter: 0.013}, at('grow-pump', 'out'), at('tower', 'in'));
        f.over('grow-down', 'Back from the tower', cellar, 0.5, {...hose, diameter: 0.016}, at('tower', 'out'), at('grow-tank', 'in'), 5);
        const fork = along('grow-up', 0.6);
        f.line('channel-up', 'Up to the channel', cellar, {...hose, diameter: 0.013}, fork, at('channel', 'in'), [[fork[0], 5.2, fork[2]], [1.55, 5.2, fork[2]], [1.55, 5.7, 0.77]]);
        f.line('channel-down', 'Back from the channel', cellar, {...hose, diameter: 0.016}, at('channel', 'out'), at('grow-tank', 'in'), [[3, 5.7, 0.6], [3, 5.25, 0.55], [2.12, 5.25, 0.55]]);
        f.line('grow-air', 'Air for the roots', cellar, thin, at('air-pump', 'out'), at('grow-tank'), [[1.68, 4.45, 0.45], [2.25, 4.45, 0.45]]);
        f.line('grow-feed', 'Fertiliser', cellar, thin, at('feed-pump', 'out'), at('grow-tank'), [[0.45, 4.63, 0.5], [2.2, 4.63, 0.5]]);

        const z = GROUND + HOSE, buried = GROUND - 0.3;
        f.over('water-beds', 'Pipe to the tap for the beds', cellar, 2, water, at('main-valve', 'out'), at('tap-beds', 'in'));
        f.line('beds-1', 'Tap to timer', ground, hose, at('tap-beds', 'out'), at('timer', 'in'));
        f.line('beds-2', 'Timer to distributor', ground, hose, at('timer', 'out'), at('splitter', 'in'));
        f.line('beds-cart', 'Hose to the cart', ground, hose, at('splitter', 'out1'), at('cart', 'in'), [[4.57, 8.3, 0], [3.5, 8.3, z], [3.5, 8.915, 0.1]]);
        const first = f.place(ground, at('dripper-3', 'in'));
        f.line('beds-drip', 'Thin pipe for the drippers', ground, {...hose, diameter: 0.016}, at('splitter', 'out2'), at('dripper-1', 'in'), [[4.63, 8.2, z + 0.03], [2, 8.2, z + 0.03], [2, 8.35, first.z], [0.5, 8.35, first.z]]);
        for (const k of [2, 3]) { const to = f.place(ground, at(`dripper-${k}`, 'in')); f.line(`beds-drip-${k}`, `To dripper ${k}`, ground, {...hose, diameter: 0.006}, [to.x, 8.35, first.z], at(`dripper-${k}`, 'in')); }
        f.over('cistern-suction', 'Cistern to the waterworks', ground, buried, {...pipe, diameter: 0.032}, at('cistern', 'out'), at('waterworks', 'in'));
        const last = f.place(ground, at('micro-1', 'in'));
        f.line('micro', 'Pipe for the micro-sprayers', ground, {...hose, diameter: 0.016}, at('waterworks', 'out'), at('micro-1', 'in'), [[-1.305, 16.5, z], [-1.305, 18, z], [0, 18, z], [0, 18.3, z], [last.x, 18.3, z]]);
        for (const k of [2, 3]) { const to = f.place(ground, at(`micro-${k}`, 'in')); f.line(`micro-to-${k}`, `To micro-sprayer ${k}`, ground, {...hose, diameter: 0.006}, [to.x, 18.3, z], at(`micro-${k}`, 'in')); }

        const pool = (id: Id, name: string, from: End, to: End, lane?: number): void => f.over(id, name, ground, GROUND + 0.025, pipe, from, to, lane);
        f.over('pool-suction', 'Skimmer to pump', ground, GROUND - 0.4, pipe, at('skimmer', 'out'), at('pool-pump', 'in'), 23.2);
        pool('pool-pressure', 'Pump to filter', at('pool-pump', 'out'), at('pool-filter', 'in'), 21.8);
        pool('pool-solar', 'Filter to absorber', at('pool-filter', 'out'), at('absorber', 'in'), 21.7);
        pool('pool-warm', 'Absorber to heat pump', at('absorber', 'out'), at('pool-heater', 'in'), 21.5);
        pool('pool-salt', 'Heat pump to chlorinator', at('pool-heater', 'out'), at('chlorinator', 'in'), 22.6);
        f.over('pool-clean', 'Chlorinator to inlet', ground, GROUND - 0.4, pipe, at('chlorinator', 'out'), at('inlet', 'in'), 22.8);
        const clean = d.lines['pool-clean']!.points, joint = {x: (clean[2]!.x + clean[3]!.x) / 2, y: clean[2]!.y, z: clean[2]!.z};
        f.line('pool-acid', 'pH into the pipe', ground, thin, at('dosing', 'out1'), [joint.x, joint.y, joint.z], [[joint.x, 22.04, 0.55], [joint.x, joint.y, 0.3]]);
        pool('basin-suction', 'Small pool to its pump', at('basin', 'out'), at('basin-pump', 'in'), 23);
        pool('basin-pressure', 'Pump to filter of the small pool', at('basin-pump', 'out'), at('basin-filter', 'in'), 21.9);
        pool('basin-clean', 'Filter to the small pool', at('basin-filter', 'out'), at('basin', 'in'), 23.1);
    });
}
