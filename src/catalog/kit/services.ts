// What the pieces of the building services have in common: unions, stubs of pipe, clamps, levers, hand wheels, lights, counters. Used by
// the sets tech-power, tech-water and tech-heating. Pipes on a wall run WALL in front of it in all of them, so a row of pieces is joined
// by one straight pipe.
import type {MeshData, V3} from '../../geom/mesh.ts';
import type {Finish, LineMedium} from '../../model/types.ts';
import type {ItemPart, ItemSize, ItemType, Params, ParamSpec, SlotSpec, TechPort} from '../types.ts';
import {metal, painted, plain, plastic} from './finishes.ts';
import {Model} from './model.ts';
import type {SlotFlags} from './model.ts';
import {rectOutline} from './shapes.ts';

/** the middle of a pipe in front of the wall it is clamped to */
export const WALL = 0.04;
/** gas pipes keep further off: the nozzles of a meter are half its depth in front of the wall */
export const GAS_WALL = 0.0825;

export const slot = (id: string, de: string, en: string, finish: Finish): SlotSpec => ({id, label: {de, en}, finish});
export const flag = (id: string, de: string, en: string, on: boolean): ParamSpec => ({id, label: {de, en}, type: 'boolean', default: on});
export const choice = (id: string, de: string, en: string, options: [string, string, string][]): ParamSpec =>
    ({id, label: {de, en}, type: 'select', default: options[0]![0], options: options.map(([value, a, b]) => ({value, label: {de: a, en: b}}))});
export const number = (id: string, de: string, en: string, value: number, min: number, max: number): ParamSpec =>
    ({id, label: {de, en}, type: 'number', default: value, min, max, step: 1, unit: ''});
export const port = (id: string, medium: LineMedium, at: V3, de: string, en: string): TechPort => ({id, medium, at, label: {de, en}});

export const BRASS = metal('brass'), COPPER = metal('copper'), STEEL = metal('steel'), ZINC = metal('galvanised');
export const DARK = plastic('#26282b', 'matt'), WHITE = plastic('#f3f2ee'), GAS_YELLOW = painted('#e0b400');
/** Flow and hot, return and cold: on rings and handles, as on site. */
export const RED = '#c8372d', BLUE = '#2f6db3';
export const LIT = '#4fd06a', ALARM = '#e5443c', OUT = '#4b5054';

/** A light: always there, dull when it is out. No choice of a finish: its colour is what the thing says. */
export const led = (m: Model, on: boolean, color = LIT) => m.slot('led', {finish: plain('plastic', on ? color : OUT), ...(on ? {glow: true} : {})});
/** What is no choice of the user's. */
export const own = (m: Model, id: string, finish: Finish, more: SlotFlags = {}) => m.slot(id, {finish, ...more});

/** A pipe along x, from its left end. */
export const alongX = (m: Model, s: string, x0: number, x1: number, y: number, z: number, r: number, o: {seg?: number; edge?: number; top?: number} = {}): void =>
    void m.slot(s).cylinder([x0, y, z], r, x1 - x0, {roll: 90, edge: 0.0015, ...o});
/** A pipe or knob along z, from its back end. */
export const alongZ = (m: Model, s: string, x: number, y: number, z0: number, z1: number, r: number, o: {seg?: number; edge?: number; top?: number} = {}): void =>
    void m.slot(s).cylinder([x, y, z0], r, z1 - z0, {tilt: -90, edge: 0.0015, ...o});
/** A clamp that holds a pipe along x (or, `up`, along y) to the wall at `back`. */
export function clamp(m: Model, at: V3, r: number, back: number, up = false): void {
    const [x, y, z] = at, s = own(m, 'clamp', ZINC);
    s.cylinder([x, y, back], 0.013, 0.003, {tilt: -90, edge: 0, seg: 12}).cylinder([x, y, back + 0.002], 0.004, z - back - r, {tilt: -90, edge: 0, seg: 6});
    s.lathe(up ? [x, y - 0.0045, z] : [x - 0.0045, y, z], [[r, 0], [r + 0.0024, 0], [r + 0.0024, 0.009], [r, 0.009]], {seg: 14, ...(up ? {} : {roll: 90})});
}
/** Something that turns about the line to the front through its pivot: a lever, a hand wheel. Modelled shut; `turn` counter-clockwise as one looks at it. */
export const turning = (pivot: V3, turn: number, open: boolean): SlotFlags => ({motion: {type: 'tilt', axis: [0, 0, 1], turn}, pivot, state: open ? 1 : 0});
/** The lever of a ball valve, standing across its pipe when shut: `way` is where it points then, in degrees from the right, counter-clockwise. */
export function lever(m: Model, s: string, pivot: V3, long: number, way: number, flags: SlotFlags): void {
    const a = way * Math.PI / 180, [x, y, z] = pivot, bar = 0.0085, g0 = long * 0.3, at = (d: number): V3 => [x + Math.cos(a) * d, y + Math.sin(a) * d, z];
    const box = (id: string, from: number, to: number, wide: number, thick: number, f: SlotFlags, dz = 0) => {
        const c = at((from + to) / 2), o = rectOutline(to - from, wide, wide * 0.45, 3).map(([p, q]): [number, number] => [p * Math.cos(a) - q * Math.sin(a), p * Math.sin(a) + q * Math.cos(a)]);
        m.slot(id, f).extrude([c[0], c[1], c[2] + dz], o, thick, {axis: 'z', r: 0.0012});
    };
    box('steel', -bar, g0 + 0.01, bar * 1.7, 0.003, {finish: STEEL, ...flags});
    box(s, g0, long, bar * 2.3, 0.0085, flags, 0.001);
    m.slot('steel', {finish: STEEL, ...flags}).cylinder([x, y, z], 0.0065, 0.007, {tilt: -90, seg: 6, edge: 0.0008});
}
/** A hand wheel seen from the front, its hub at `pivot`. */
export function handWheel(m: Model, s: string, pivot: V3, r: number, flags: SlotFlags): void {
    const [x, y, z] = pivot, w = m.slot(s, flags), t = r * 0.13, ring = Array.from({length: 20}, (_, i): V3 => [x + Math.cos(i * Math.PI / 10) * (r - t), y + Math.sin(i * Math.PI / 10) * (r - t), z]);
    w.tube(ring, t, {closed: true, sides: 8});
    for (let i = 0; i < 5; i++) {
        const a = Math.PI / 2 + i * 2 * Math.PI / 5;
        w.tube([[x, y, z - 0.004], [x + Math.cos(a) * (r - t), y + Math.sin(a) * (r - t), z]], t * 0.62, {sides: 6});
    }
    w.cylinder([x, y, z - 0.01], r * 0.26, 0.017, {tilt: -90, seg: 14});
}
/** The windows of a counter in a dark strip: nobody's reading, only the look of one. `red`: how many of them are behind the comma. */
export function counter(m: Model, at: V3, w: number, h: number, digits: number, red: number, lying = false): void {
    const [x, y, z] = at, step = w / digits, t = 0.0008;
    const plate = (id: string, f: Finish, px: number, pw: number, ph: number, lift: number) =>
        own(m, id, f).box(lying ? [px, y + lift, z] : [px, y - ph / 2, z + lift], lying ? [pw, t, ph] : [pw, ph, t], {r: 0});
    plate('counter', DARK, x, w + h * 0.24, h, 0);
    for (let i = 0; i < digits; i++) plate(i >= digits - red ? 'counter-red' : 'counter-white', plain('plastic', i >= digits - red ? RED : '#e9e8e2'), x - w / 2 + step * (i + 0.5), step * 0.62, h * 0.62, t);
}
/** A round dial that looks to the front, with a scale and a needle. */
export function gauge(m: Model, at: V3, r: number, t: number, way = 40, seg = 24): void {
    const [x, y, z] = at, a = way * Math.PI / 180;
    own(m, 'gauge', DARK).lathe([x, y, z], [[0, 0], [r, 0], [r, t], [r * 0.86, t], [r * 0.86, t * 0.7], [0, t * 0.7]], {tilt: -90, seg});
    own(m, 'dial', plain('plastic', '#f6f5f0')).cylinder([x, y, z + t * 0.7], r * 0.85, 0.0008, {tilt: -90, edge: 0, seg});
    const zn = z + t * 0.7 + 0.0012, tip: V3 = [x + Math.cos(a) * r * 0.66, y + Math.sin(a) * r * 0.66, zn], tail: V3 = [x - Math.cos(a) * r * 0.2, y - Math.sin(a) * r * 0.2, zn];
    own(m, 'needle', plain('plastic', RED)).bar([tail, tip], Math.max(0.0012, r * 0.08), 0.0006);
}

/**
 * A fitting is made in one size; another one is the same stretched, like the next nominal width. What is known of it by place
 * (ports) is stretched with it.
 */
export function stretched(parts: ItemPart[], from: ItemSize, to: ItemSize): ItemPart[] {
    const k: V3 = [to.w / from.w, to.h / from.h, to.d / from.d];
    if (k.every(x => Math.abs(x - 1) < 1e-9)) return parts;
    const mesh = (m: MeshData): MeshData => {
        const normals = m.normals.slice();
        for (let i = 0; i < normals.length; i += 3) {
            const n = [normals[i]! / k[0], normals[i + 1]! / k[1], normals[i + 2]! / k[2]], l = Math.hypot(...n) || 1;
            n.forEach((x, q) => { normals[i + q] = x / l; });
        }
        return {...m, positions: m.positions.map((x, i) => x * k[i % 3]!), normals};
    };
    return parts.map(p => ({...p, mesh: mesh(p.mesh), ...(p.pivot ? {pivot: place(p.pivot, from, to)} : {})}));
}
export const place = (p: V3, from: ItemSize, to: ItemSize): V3 => [p[0] * to.w / from.w, p[1] * to.h / from.h, p[2] * to.d / from.d];
/** `size`, `build` and the limits of such a fitting. */
export function fitting(size: ItemSize, make: (m: Model, p: Params) => void, o: {from?: number; to?: number} = {}): Pick<ItemType, 'size' | 'min' | 'max' | 'build'> {
    const times = (k: number): ItemSize => ({w: size.w * k, d: size.d * k, h: size.h * k});
    return {
        size, min: times(o.from ?? 0.7), max: times(o.to ?? 1.6),
        build: (s, p) => {
            const m = new Model();
            make(m, p);
            return stretched(m.parts(), size, s);
        },
    };
}
/** Ports given for the size a fitting is made in. */
export const portsIn = (size: ItemSize, ports: (p: Params) => TechPort[]) => (s: ItemSize, p: Params): TechPort[] => ports(p).map(x => ({...x, at: place(x.at, size, s)}));
/** Above a thing that hangs high or fills the room to the ceiling nobody reads a sign: it stands in front of its upper edge. */
export const signInFront = ({d, h}: ItemSize): V3 => [0, h, d / 2 + 0.02];

/** A type at home in the building services, on a wall unless it says otherwise. */
export const service = (o: Omit<ItemType, 'category' | 'mount'> & {mount?: ItemType['mount']}): ItemType =>
    ({category: 'smarthome', mount: 'wall', ...(o.mount === undefined || o.mount === 'wall' ? {snapBack: true} : {}), ...o});
