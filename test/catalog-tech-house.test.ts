// The things of the house's electricity, water, gas and heating: they fill their size, their ports are where the pipes join, what moves is shut
// as modelled, and what was in the catalogue before looks as it did.
import {describe, expect, it} from 'vitest';
import type {MeshData} from '../src/geom/mesh.ts';
import {builtInTypes, itemType, reshaped, resolveParams, sizesFor, slotsOf} from '../src/catalog/index.ts';
import {groupOf, groupsOf, techCategory} from '../src/catalog/groups.ts';
import {findItems} from '../src/catalog/search.ts';
import {portsOf} from '../src/catalog/tech.ts';
import {techAir} from '../src/catalog/sets/tech-air.ts';
import {techHeating} from '../src/catalog/sets/tech-heating.ts';
import {techPower} from '../src/catalog/sets/tech-power.ts';
import {techWater} from '../src/catalog/sets/tech-water.ts';
import type {ItemPart, ItemSize, ItemType, Params} from '../src/catalog/types.ts';
import {materialDef} from '../src/materials/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import {waysBetween} from '../src/geom/installation.ts';
import {bounds, insideOut, posed} from './catalog-kit.ts';
import {P, line, put, thing} from './lines-kit.ts';

const SETS: [string, string, ItemType[]][] = [['tech-power', 'power', techPower], ['tech-water', 'water', techWater], ['tech-heating', 'heating', techHeating], ['tech-air', 'air', techAir]];
const ALL = SETS.flatMap(([, , set]) => set);
const IDS = ['service-head', 'electricity-meter', 'distribution-board', 'switch-actuator', 'water-entry', 'water-meter', 'water-filter', 'valve', 'leak-sensor', 'gas-entry', 'gas-meter', 'gas-boiler', 'storage-tank', 'heating-manifold', 'circulation-pump',
    'micro-inverter', 'energy-manager', 'sub-meter', 'junction-box', 'changeover-switch', 'water-softener', 'lifting-unit', 'heat-meter', 'expansion-vessel', 'oil-tank', 'pellet-boiler', 'solar-thermal', 'ventilation-unit', 'air-valve'];
/** part of how the house looks: at home on the roof, not hidden with the heating */
const ON_ROOF = 'solar-thermal';
const triangles = (parts: ItemPart[]): number => parts.reduce((s, p) => s + p.mesh.indices.length / 3, 0);
/** Every choice of every parameter, one at a time, and the numbers at both ends. */
const choices = (t: ItemType): Params[] => [{}, ...(t.params ?? []).flatMap(p => (p.type === 'boolean' ? [true, false] : p.type === 'select' ? p.options.map(o => o.value) : p.type === 'number' ? [p.min, p.max] : []).map(v => ({[p.id]: v})))];
/** As it is made: what turns or opens stands shut. */
const shut = (p: ItemPart): MeshData => posed({...p, state: 0});

describe('building services of a house', () => {
    it('are each at home in its group with names in both languages, a symbol and words to be found by', () => {
        expect(ALL.map(t => t.id).toSorted()).toEqual(IDS.toSorted());
        for (const [group, category, set] of SETS) for (const t of set) {
            expect(groupOf(t).id, t.id).toBe(t.id === ON_ROOF ? 'roof-facade' : group);
            expect(groupsOf(t).map(g => g.id), t.id).toContain(group);
            expect(techCategory(t.id), t.id).toBe(t.id === ON_ROOF ? null : category);
            expect(t.name.de && t.name.en && t.keywords?.length, t.id).toBeTruthy();
            expect(t.category, t.id).toBe(t.id === ON_ROOF ? 'outdoor' : 'smarthome');
            expect(t.tech, t.id).toBeDefined();
        }
        const found = (text: string) => findItems(builtInTypes(), {text}).map(h => h.type.id);
        expect(found('gastherme')[0]).toBe('gas-boiler');
        expect(found('gastherme')).not.toContain('heat-pump-indoor');
        for (const [word, id] of [['wasseruhr', 'water-meter'], ['smartmeter', 'electricity-meter'], ['kugelhahn', 'valve'], ['sicherungskasten', 'distribution-board'], ['pufferspeicher', 'storage-tank'], ['fußbodenheizung', 'heating-manifold'], ['gasuhr', 'gas-meter'], ['balkonkraftwerk', 'micro-inverter'], ['entkalkungsanlage', 'water-softener'], ['notstrom', 'changeover-switch'], ['heizöl', 'oil-tank'], ['solarthermie', 'solar-thermal'], ['wohnraumlüftung', 'ventilation-unit'], ['tellerventil', 'air-valve']] as const) expect(found(word), word).toContain(id);
    });

    for (const t of ALL) it(`${t.id}: fills its size with sound shapes, small and large and with every choice`, () => {
        const sizes: [string, ItemSize, Params][] = [['usual', t.size, {}], ['smallest', {...t.size, ...t.min}, {}], ['largest', {...t.size, ...t.max}, {}], ...sizesFor(t).map((s): [string, ItemSize, Params] => ['ready-made', s.size, s.params ?? {}])];
        for (const [label, size, given] of sizes) for (const c of choices(t)) {
            const params = resolveParams(t, {...given, ...c}), where = `${t.id} ${label} ${JSON.stringify(c)}`, at = reshaped(t, size, resolveParams(t, given), params).size;
            const parts = t.build(at, params), slots = slotsOf(t, params).map(s => s.id);
            for (const p of parts) {
                if (p.finish) expect(materialDef(p.finish.material).id).toBeTruthy(); else expect(slots, where).toContain(p.slot);
                expect(p.mesh.positions.every(Number.isFinite) && p.mesh.normals.every(Number.isFinite), `${where} ${p.slot}`).toBe(true);
                expect(insideOut(p.mesh), `${where} ${p.slot}: inside out`).toBe(0);
                // a slot that can be painted, or a colour that says something: never both
                if (p.finish) expect(slots, where).not.toContain(p.slot);
            }
            // a lever fills the height shut and the width open
            const b = bounds([...parts.map(shut), ...parts.filter(p => p.motion?.type === 'tilt').map(p => posed({...p, state: 1}))]), box = [[-at.w / 2, at.w / 2], [0, at.h], [-at.d / 2, at.d / 2]];
            const slack = 0.004 * Math.max(1, at.w / t.size.w, at.h / t.size.h, at.d / t.size.d);
            box.forEach(([from, to], i) => {
                expect(Math.abs(b.min[i]! - from!), `${where}: ${'xyz'[i]} starts at ${b.min[i]}, not ${from}`).toBeLessThan(slack);
                // a reading head on a flat front stands out of it
                expect(Math.abs(b.max[i]! - to!), `${where}: ${'xyz'[i]} ends at ${b.max[i]}, not ${to}`).toBeLessThan(slack + (i === 2 && params.reader === true ? 0.012 * at.d / t.size.d : 0));
            });
            expect(triangles(parts), `${where}: triangles`).toBeLessThan(4000);
            for (const p of t.symbol!(at, params)) expect(p.d, where).toMatch(/^M(?!.*(NaN|undefined|Infinity))/);
        }
    });

    it('have their ports at a pipe, a gland or an edge of the piece, each with a name of its own', () => {
        const old = ['meter-cabinet', 'inverter', 'battery', 'heat-pump', 'heat-pump-indoor', 'solar-panels', 'wallbox', 'wallbox-post', 'radiator', 'socket', 'smart-plug'].map(id => itemType(id)!);
        for (const t of [...ALL, ...old]) for (const size of [t.size, {...t.size, ...t.min}, {...t.size, ...t.max}]) for (const c of choices(t)) {
            const params = resolveParams(t, c), at = reshaped(t, size, resolveParams(t), params).size, ports = t.tech!.ports?.(at, params) ?? [];
            if (!['leak-sensor', 'oil-tank'].includes(t.id)) expect(ports.length, t.id).toBeGreaterThan(0);
            for (const key of ['id', 'de', 'en'] as const) expect(new Set(ports.map(p => (key === 'id' ? p.id : p.label[key]))).size, `${t.id}: ${key}`).toBe(ports.length);
            const b = bounds(t.build(at, params).map(shut)), points = t.build(at, params).flatMap(p => (p.glass ? [] : [shut(p).positions]));
            for (const p of ports) {
                expect(t.tech!.media, `${t.id} ${p.id}`).toContain(p.medium);
                p.at.forEach((v, i) => {
                    expect(v, `${t.id} ${p.id} ${'xyz'[i]}`).toBeGreaterThanOrEqual(b.min[i]! - 0.004);
                    expect(v, `${t.id} ${p.id} ${'xyz'[i]}`).toBeLessThanOrEqual(b.max[i]! + 0.004);
                });
                // the new ones: something of the piece is right there, or around it where a pipe for air is open
                if (!ALL.includes(t) || t.id === 'distribution-board' || t.id === 'switch-actuator') continue;
                let near = Infinity;
                for (const q of points) for (let i = 0; i < q.length; i += 3) near = Math.min(near, Math.hypot(q[i]! - p.at[0], q[i + 1]! - p.at[1], q[i + 2]! - p.at[2]));
                expect(near, `${t.id} ${p.id} hangs in the air`).toBeLessThan((p.medium === 'air' ? 0.065 : 0.03) * Math.max(1, at.w / t.size.w, at.d / t.size.d));
            }
        }
    });

    it('have as many ports as places for a pipe: six for each row of a board, a pair for each circuit', () => {
        const count = (id: string, p: Params) => itemType(id)!.tech!.ports!(itemType(id)!.size, resolveParams(itemType(id)!, p)).length;
        expect([1, 2, 4].map(rows => count('distribution-board', {rows}))).toEqual([7, 13, 25]);
        expect([2, 6, 12].map(circuits => count('heating-manifold', {circuits}))).toEqual([6, 14, 26]);
        expect([1, 4].map(channels => count('switch-actuator', {channels}))).toEqual([2, 5]);
        expect(itemType('gas-boiler')!.tech!.ports!(itemType('gas-boiler')!.size, {}).map(p => `${p.id} ${p.medium}`).toSorted()).toEqual(['cold water', 'flow heat', 'gas gas', 'hot water', 'return heat']);
        expect(itemType('storage-tank')!.tech!.ports!(itemType('storage-tank')!.size, {kind: 'buffer'}).every(p => p.medium === 'heat')).toBe(true);
    });

    it('have a parameter for each gate, and a lever, a light or a flame that follows it', () => {
        for (const t of ALL) if (t.tech!.gate) expect(t.params?.find(p => p.id === t.tech!.gate)?.type, t.id).toBe('boolean');
        for (const [id, more] of [['valve', {}], ['valve', {drive: 'motor'}], ['water-entry', {}], ['gas-entry', {}], ['distribution-board', {}]] as const) {
            const t = itemType(id)!, state = (open: boolean) => t.build(t.size, resolveParams(t, {...more, open})).filter(p => p.motion).map(p => p.state);
            expect(new Set(state(false)), id).toEqual(new Set([0]));
            expect(new Set(state(true)), id).toEqual(new Set([1]));
        }
        const of = (id: string, p: Params, slot: string) => itemType(id)!.build(itemType(id)!.size, resolveParams(itemType(id)!, p)).filter(x => x.slot === slot);
        expect(of('gas-boiler', {on: true}, 'flame').length).toBeGreaterThan(0);
        expect(of('gas-boiler', {on: true}, 'flame').every(p => p.glow)).toBe(true);
        expect(of('gas-boiler', {on: false}, 'flame')).toEqual([]);
        expect([true, false].map(on => of('circulation-pump', {on}, 'led').some(p => p.glow))).toEqual([true, false]);
        // every channel has a switch and a light of its own; those there are not have no switch either
        const actuator = itemType('switch-actuator')!, gates = (p: Params) => actuator.tech!.ports!(actuator.size, resolveParams(actuator, p)).map(x => x.gate);
        expect([actuator.tech!.gate, ...gates({channels: 3})]).toEqual([undefined, undefined, 'on1', 'on2', 'on3']);
        expect(actuator.silent!({channels: 3})).toEqual(['on4']);
        for (const t of ALL) for (const q of t.tech!.ports?.(t.size, resolveParams(t)) ?? []) for (const g of [q.gate, q.unless]) if (g) expect(t.params?.find(p => p.id === g)?.type, `${t.id} ${g}`).toBe('boolean');
        const lit = (p: Params) => of('switch-actuator', p, 'led').filter(x => x.glow).reduce((n, x) => n + x.mesh.indices.length, 0);
        expect([lit({on2: false, on3: false}), lit({on1: false, on2: false, on3: false, on4: false})]).toEqual([lit({}) / 2, 0]);
        // a lever that is open lies along its pipe
        const b = bounds(of('valve', {open: true}, 'lever').map(posed)), c = bounds(of('valve', {open: false}, 'lever').map(posed));
        expect(b.max[0]! - b.min[0]!).toBeGreaterThan(2 * (b.max[1]! - b.min[1]!));
        expect(c.max[1]! - c.min[1]!).toBeGreaterThan(2 * (c.max[0]! - c.min[0]!));
    });

    it('have what turns as a part of its own, and a reading head that changes nothing but the look', () => {
        const turns = (id: string, p: Params) => [...new Set(itemType(id)!.build(itemType(id)!.size, resolveParams(itemType(id)!, p)).flatMap(x => x.work?.part ?? []))];
        expect(turns('electricity-meter', {kind: 'disc'})).toEqual(['disc']);
        expect(turns('electricity-meter', {})).toEqual([]);
        expect(turns('water-meter', {})).toEqual(['wheel']);
        for (const id of ['electricity-meter', 'water-meter', 'gas-meter']) {
            const t = itemType(id)!, ports = (reader: boolean) => t.tech!.ports!(t.size, resolveParams(t, {reader}));
            expect(ports(true)).toEqual(ports(false));
            expect(t.build(t.size, resolveParams(t, {reader: true})).some(p => p.slot === 'reader'), id).toBe(true);
            expect(t.build(t.size, resolveParams(t)).some(p => p.slot === 'reader'), id).toBe(false);
        }
    });

    it('has a sign in front of what hangs high, and a level inside the tank', () => {
        for (const id of ['service-head', 'electricity-meter', 'distribution-board', 'gas-boiler', 'storage-tank', 'meter-cabinet', 'inverter']) {
            const t = itemType(id)!, s = t.tech!.sign!(t.size, resolveParams(t));
            expect(s[1], id).toBeCloseTo(t.size.h);
            expect(s[2], id).toBeGreaterThan(t.size.d / 2);
        }
        const t = itemType('storage-tank')!, k = t.tech!.tank!(t.size, resolveParams(t));
        expect(k.litres).toBeGreaterThan(250);
        expect(k.litres).toBeLessThan(350);
        expect(k.body.at[1] + k.body.size[1]).toBeLessThan(t.size.h);
        expect(k.body.size[0]).toBeLessThan(t.size.w);
    });

    it('say with their parameters which ways are open and what they hold', () => {
        const ports = (id: string, p: Params = {}) => itemType(id)!.tech!.ports!(itemType(id)!.size, resolveParams(itemType(id)!, p));
        // the grid is shut while the house runs on the other source, and the other way round
        expect(ports('changeover-switch').map(p => [p.id, p.gate, p.unless])).toEqual([['grid', undefined, 'backup'], ['backup', 'backup', undefined], ['house', undefined, undefined]]);
        const t = itemType('changeover-switch')!, lit = (backup: boolean) => t.build(t.size, resolveParams(t, {backup})).filter(p => p.slot === 'led' && p.glow).map(p => Math.sign(bounds([p.mesh]).min[0]!));
        expect([lit(false), lit(true)]).toEqual([[-1], [1]]);
        expect([ports('expansion-vessel'), ports('expansion-vessel', {kind: 'water'})].map(x => x.map(p => p.medium))).toEqual([['heat'], ['water']]);
        expect(ports('ventilation-unit').map(p => `${p.id} ${p.medium}`)).toEqual(['outdoor air', 'exhaust air', 'supply air', 'extract air', 'feed power']);
        // oil and waste water are in no line: no medium may say they are
        expect([itemType('oil-tank')!.tech!.media, itemType('lifting-unit')!.tech!.media]).toEqual([[], ['power']]);
        for (const id of ['oil-tank', 'lifting-unit', 'pellet-boiler']) {
            const t = itemType(id)!, k = t.tech!.tank!(t.size, resolveParams(t)), {at, size} = k.body;
            expect(k.litres, id).toBeGreaterThan(10);
            // never more than fits into the box that shows the level
            expect(k.litres, id).toBeLessThanOrEqual(size[0] * size[1] * size[2] * 1000 * 1.02);
            expect(Math.abs(at[0]) + size[0] / 2, id).toBeLessThanOrEqual(t.size.w / 2);
            expect(Math.abs(at[2]) + size[2] / 2, id).toBeLessThanOrEqual(t.size.d / 2);
            expect(at[1] + size[1], id).toBeLessThan(t.size.h);
        }
        expect(itemType('oil-tank')!.tech!.tank!(itemType('oil-tank')!.size, {}).litres).toBe(1500);
    });
    it('make room for more: a meter grows by its modules, a field by whole collectors', () => {
        const meter = itemType('sub-meter')!, field = itemType('solar-thermal')!, wide = (t: ItemType, p: Params) => reshaped(t, t.size, resolveParams(t), resolveParams(t, p)).size.w;
        expect([1, 2, 3, 4].map(modules => wide(meter, {modules}))).toEqual([0.018, 0.036, 0.054, 0.072]);
        expect(wide(field, {columns: 3}) - field.size.w).toBeCloseTo(1.21, 4);
        const of = (kind: string) => field.build(field.size, resolveParams(field, {kind})).map(p => p.slot);
        expect(of('flat')).toContain('weld');
        expect(of('tubes')).not.toContain('weld');
    });

    it('stand in one line: entry to filter over a straight pipe, and a way leads through all of them', () => {
        const d = emptyHome(), level = d.levels[0]!.id, at = (type: string, x: number) => { const t = itemType(type)!; return thing(level, type, x, t.size.d / 2, {...t.size, elevation: t.elevation}); };
        const [meter, valve, filter] = [at('water-meter', 1), at('valve', 1.4), at('water-filter', 1.8)], port = (i: typeof meter, id: string) => portsOf(i).find(p => p.id === id)!.at;
        for (const [a, b] of [[meter, valve], [valve, filter]] as const) {
            const [p, q] = [port(a, 'out'), port(b, 'in')];
            expect(p[1]).toBeCloseTo(q[1], 4);
            expect(p[2]).toBeCloseTo(q[2], 4);
            expect(q[0]).toBeGreaterThan(p[0]);
            put(d, line(level, [P(p[0], p[2], p[1]), P(q[0], q[2], q[1])], {from: {item: a.id, port: 'out'}, to: {item: b.id, port: 'in'}}));
        }
        put(d, meter, valve, filter);
        expect(waysBetween(d, meter.id, filter.id)[0]!.steps.filter(s => 'thing' in s)).toHaveLength(3);
    });
});

/** parts, triangles, box in millimetres and slots, as they were before the things knew what they are for the lines */
const BEFORE: Record<string, [number, number, number[], number[], string]> = {
    'meter-cabinet': [2, 388, [-400, 0, -105], [400, 1100, 105], 'case inside dark screen'],
    'inverter': [4, 860, [-250, 0, -100], [250, 450, 99], 'case dark screen cable'],
    'battery': [3, 552, [-300, 0, -150], [300, 1300, 150], 'case dark led'],
    'heat-pump': [4, 2844, [-551, 0, -210], [550, 950, 211], 'case dark blades grille'],
    'heat-pump-indoor': [4, 420, [-300, 0, -325], [300, 1900, 328], 'case dark screen led'],
    'solar-panels': [3, 1200, [-1721, 0, -1509], [1721, 1762, 1509], 'frame cells lines'],
    'wallbox': [5, 3444, [-160, 0, -110], [160, 750, 104], 'case dark'],
    'wallbox-post': [7, 3836, [-160, 0, -150], [160, 1350, 150], 'case post dark'],
    'radiator': [5, 3860, [-500, 0, -65], [491, 600, 65], 'case grille head screen pipe'],
    'socket': [4, 788, [-41, 0, -6], [41, 81, 7], 'case rocker holes contact'],
    'smart-plug': [3, 592, [-28, 0, -30], [28, 56, 30], 'case holes led'],
};
describe('what was in the catalogue before', () => {
    it('is built exactly as it was, and says what it is for the lines', () => {
        for (const [id, [count, sum, min, max, slots]] of Object.entries(BEFORE)) {
            const t = itemType(id)!, parts = t.build(t.size, resolveParams(t)), b = bounds(parts.map(p => p.mesh)), mm = (v: number[]) => v.map(x => Math.round(x * 1000) + 0);
            expect([parts.length, triangles(parts), mm(b.min), mm(b.max), t.slots.map(s => s.id).join(' ')], id).toEqual([count, sum, min, max, slots]);
            expect(t.tech?.equipment, id).toBeTruthy();
        }
        const role = (id: string) => itemType(id)!.tech!.role;
        expect(['solar-panels', 'inverter', 'meter-cabinet', 'battery', 'wallbox', 'radiator'].map(role)).toEqual(['source', 'pass', 'pass', 'store', 'sink', 'sink']);
        // still found where they were
        expect(groupsOf(itemType('solar-panels')!).map(g => g.id)).toEqual(['roof-facade', 'heating', 'tech-power']);
    });
    it('has the pipes of a radiator on the side of its valve', () => {
        const t = itemType('radiator')!, x = (valve: string) => t.tech!.ports!(t.size, resolveParams(t, {valve})).map(p => Math.sign(p.at[0]));
        expect([x('right'), x('left'), x('none')]).toEqual([[1, 1], [-1, -1], [1, 1]]);
    });
});
