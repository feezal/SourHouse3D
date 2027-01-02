// The ids of the connections are a promise: lines in a drawing hang at them, and so does what somebody binds in feezal. They never change, and
// an outlet more or less leaves those before it as they are.
import {describe, expect, it} from 'vitest';
import {allItemTypes, resolveParams} from '../src/catalog/index.ts';
import type {ItemSize, ItemType, Params} from '../src/catalog/types.ts';

/** All of every type. `out1-4`: out1 to out4, `a/b1-2`: a1 b1 a2 b2; ` | `: another kind of the thing has others. A new type gets a line; an id that is here stays. */
const IDS: Record<string, string> = {
    'tv-wall': 'lan', 'tv-stand': 'lan', 'av-receiver': 'lan', 'game-console': 'lan', computer: 'lan', 'rain-barrel': 'in out', 'solar-panels': 'out',
    socket: 'feed', 'smart-plug': 'feed', camera: 'lan', 'tablet-wall': 'lan', router: 'wan lan1-4', radiator: 'flow return', 'heat-pump': 'feed flow return',
    'heat-pump-indoor': 'source-flow source-return cold hot flow return feed', wallbox: 'feed', 'wallbox-post': 'feed', battery: 'feed',
    inverter: 'pv battery house', 'meter-cabinet': 'in out1-24', 'service-head': 'out', 'electricity-meter': 'in out', 'distribution-board': 'in out1-24',
    'switch-actuator': 'in out1-4', 'micro-inverter': 'pv1 pv2 house', 'energy-manager': 'feed data', 'sub-meter': 'in out', 'junction-box': 'left right up down',
    'changeover-switch': 'grid backup house', 'water-entry': 'out', 'water-meter': 'in out', 'water-filter': 'in out', valve: 'in out', 'water-softener': 'in out',
    'lifting-unit': 'feed', 'gas-entry': 'out', 'gas-meter': 'in out', 'gas-boiler': 'gas flow return cold hot',
    'storage-tank': 'cold return flow hot | in-flow in-return out-flow out-return', 'heating-manifold': 'flow return flow/return1-12', 'circulation-pump': 'in out',
    'heat-meter': 'in out', 'expansion-vessel': 'in', 'pellet-boiler': 'flow return', 'solar-thermal': 'return flow', 'line-entry': 'out', modem: 'wan lan1',
    'network-switch': 'lan1-24', 'access-point': 'uplink', 'patch-panel': 'lan1-24', 'network-cabinet': 'lan1-24', 'network-socket': 'lan1-2', nas: 'lan',
    'smart-home-hub': 'lan', 'outdoor-tap': 'in out', 'irrigation-controller': 'in', 'solenoid-valve': 'in out', 'valve-box': 'in out1-6', 'sprinkler-popup': 'in',
    'sprinkler-impact': 'in', 'sprinkler-oscillating': 'in', 'hose-reel': 'in out', 'garden-pump': 'in out', 'water-tank': 'in out',
    'pool-skimmer': 'out', 'pool-inlet': 'in', 'pool-pump': 'in out', 'sand-filter': 'in out', 'nutrient-tank': 'in out', 'grow-channel': 'in out', 'grow-table': 'in out', 'submersible-pump': 'out',
    cistern: 'in out', 'tap-timer': 'in out', 'tap-distributor': 'in out1-4', 'hose-cart': 'in out', dripper: 'in', 'micro-sprayer': 'in', waterworks: 'in out',
    'pool-heat-pump': 'in out feed', 'dosing-unit': 'out1-2', 'salt-chlorinator': 'in out feed', 'solar-absorber': 'in out', 'pool-above-ground': 'in out', 'grow-tower': 'in out',
    'grow-tent': 'supply exhaust', 'air-pump': 'out', 'dosing-pump': 'in out',
    'wifi-repeater': 'lan1', 'powerline-adapter': 'lan1', 'mini-computer': 'lan', 'rack-server': 'lan1-2', ups: 'in lan out1-4', 'sat-multiswitch': 'sat1-4 aerial out1-8',
    'ventilation-unit': 'outdoor exhaust supply extract feed', 'air-valve': 'duct',
    'camera-light': 'feed', 'camera-indoor': 'feed',
};
const spelled = (s: string): string[] => s.split(' ').flatMap(x => {
    const m = /^([a-z/]+)1-(\d+)$/.exec(x);
    return m ? Array.from({length: Number(m[2])}, (_, i) => m[1]!.split('/').map(n => `${n}${i + 1}`)).flat() : [x];
});
const TYPES = allItemTypes().filter(t => t.tech?.ports);
const ids = (t: ItemType, p: Params, size: ItemSize = t.size): string[] => t.tech!.ports!(size, resolveParams(t, p)).map(x => x.id);
const starts = (long: readonly string[], short: readonly string[]): boolean => short.every((x, i) => x === long[i]);

describe('the ids of connections', () => {
    it('are the ones they have always been: of every kind, in every size, with as few and as many as there can be', () => {
        expect(TYPES.map(t => t.id).toSorted()).toEqual(Object.keys(IDS).toSorted());
        for (const t of TYPES) {
            const ends = (['min', 'max'] as const).map((k): Params => Object.fromEntries((t.params ?? []).flatMap(p => (p.type === 'number' ? [[p.id, p[k]]] : []))));
            const kinds: Params[] = [{}, ...(t.params ?? []).flatMap((p): Params[] => (p.type === 'select' ? p.options.map(o => ({[p.id]: o.value})) : p.type === 'boolean' ? [{[p.id]: true}, {[p.id]: false}] : []))];
            const sizes = [t.size, {...t.size, ...t.min}, {...t.size, ...t.max}], all = IDS[t.id]!.split(' | ').map(spelled), met = new Set<string[]>();
            for (const size of sizes) for (const e of [{}, ...ends]) for (const k of kinds) {
                const is = ids(t, {...e, ...k}, size), of = all.find(x => starts(x, is));
                expect(of, `${t.id}: ${is.join(' ')}`).toBeDefined();
                if (of!.length === is.length) met.add(of!);
            }
            expect(met.size, t.id).toBe(all.length);
        }
    });
    it('stay with fewer or more of them: what is added comes at the end', () => {
        const counted = new Set<string>();
        for (const t of TYPES) for (const p of t.params ?? []) if (p.type === 'number') {
            const all = Array.from({length: Math.min(40, Math.floor((p.max - p.min) / (p.step || 1)) + 1)}, (_, i) => ids(t, {[p.id]: p.min + i * (p.step || 1)}));
            for (const [i, x] of all.entries()) if (i) {
                expect(x.slice(0, all[i - 1]!.length), `${t.id} ${p.id}`).toEqual(all[i - 1]);
                if (x.length > all[i - 1]!.length) counted.add(t.id);
            }
        }
        expect([...counted]).toEqual(expect.arrayContaining(['distribution-board', 'switch-actuator', 'heating-manifold', 'valve-box']));
    });
    it('do not depend on whether something is switched on', () => {
        for (const t of TYPES) for (const p of t.params ?? []) if (p.type === 'boolean') expect(ids(t, {[p.id]: true}), `${t.id} ${p.id}`).toEqual(ids(t, {[p.id]: false}));
    });
    it('carry only what the thing says it is for: a reader joins the end of a line to a thing when its medium is among those', () => {
        for (const t of TYPES) {
            const kinds: Params[] = [{}, ...(t.params ?? []).flatMap((p): Params[] => (p.type === 'select' ? p.options.map(o => ({[p.id]: o.value})) : p.type === 'boolean' ? [{[p.id]: true}, {[p.id]: false}] : p.type === 'number' ? [{[p.id]: p.min}, {[p.id]: p.max}] : []))];
            for (const k of kinds) for (const x of t.tech!.ports!(t.size, resolveParams(t, k))) expect(t.tech!.media, `${t.id} ${x.id}`).toContain(x.medium);
        }
    });
});
