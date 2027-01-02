// Wall boxes: a case on the wall or on a post, for one car or two, with a cable of its own or a socket for the one in the boot.
// Where the cable goes when it is plugged in is found in charging.ts; here are the box and the cable as it hangs on it.
import type {V3} from '../../geom/mesh.ts';
import type {Finish} from '../../model/types.ts';
import {Model, Plan, ellipsePath, painted, plain, plastic, rectOutline, rectPath} from '../kit/index.ts';
import {port} from '../kit/services.ts';
import type {Charger, ItemSize, ItemType, ParamSpec, Params, SlotSpec, Text} from '../types.ts';

export const CABLE_R = 0.0105;
/** What the light says, in the colours most boxes have. */
export const STATES = {free: '#53c26b', connected: '#f2b233', charging: '#2f86ff', fault: '#e5443c'} as const;
export type ChargeState = keyof typeof STATES;
/** the state of a point: a car can only be charged when its plug is in */
export const stateOf = (p: Params, plugged: boolean): ChargeState => (p['state'] === 'fault' ? 'fault' : !plugged ? 'free' : p['state'] === 'charging' ? 'charging' : 'connected');

/** how far the loops hang below the case, and how long one is */
const DROP = 0.3916, LOOP = 1.05;
const DARK: Finish = {material: 'plastic', color: '#1b1c1e', params: {gloss: 'satin'}};
const PIN: Finish = {material: 'metal', params: {kind: 'steel'}};
const hungLoops = (p: Params): number => (p['length'] === '7.5' ? 4 : 3);
/** The loops that stay on the hook when `used` metres of the cable are needed. */
export const loopsLeft = (p: Params, used: number): number => (p['cable'] === 'socket' ? 0 : Math.max(0, Math.min(hungLoops(p), Math.floor((Number(p['length']) - used) / LOOP))));

interface Lay { /** width of the case for one point */ one: number; xs: number[]; case_: {y: number; h: number; back: number; deep: number}; front: number; plugY: number; socket: boolean }
function layout({w, d, h}: ItemSize, p: Params, post: boolean): Lay {
    const two = p['points'] === '2', socket = p['cable'] === 'socket', one = two ? w / 1.4 : w;
    const ch = socket && !post ? h : Math.min(h * 0.9, one * 1.12), y = h - ch;
    const back = post ? -d / 2 + d * 0.32 : -d / 2, deep = post ? d * 0.36 : socket ? d - 0.024 : d * 0.5;
    return {one, xs: two ? [-w * 0.25, w * 0.25] : [0], case_: {y, h: ch, back, deep}, front: back + deep, plugY: y + ch * 0.36, socket};
}

function build(size: ItemSize, p: Params, post: boolean): Model {
    const m = new Model(), {w, d, h} = size, {one, xs, case_: c, front, plugY, socket} = layout(size, p, post);
    m.slot('case').extrude([0, c.y + c.h / 2, c.back + c.deep / 2], rectOutline(w, c.h, 0.05, 9), c.deep, {axis: 'z', r: Math.min(0.016, c.deep * 0.3)});
    if (post) {
        const col = m.slot('post');
        col.slab([0, 0, 0], [Math.min(w, 0.26), 0.012, d], {corner: 0.02}).box([0, 0.01, -d / 2 + d * 0.17], [0.14, h - 0.06, d * 0.32], {r: 0.012});
        for (const x of [-0.09, 0.09]) for (const z of [-0.4, 0.4]) m.slot('screws', {finish: PIN}).cylinder([x, 0.011, z * d], 0.008, 0.006, {seg: 6, edge: 0});
    }
    xs.forEach((x, i) => {
        const plugged = p[i ? 'plugged2' : 'plugged'] === true, wide = xs.length > 1 ? one * 0.3 : one * 0.34;
        // no choice of a finish: its colour is what the box says
        m.slot(i ? 'led2' : 'led', {glow: true, finish: plain('plastic', STATES[stateOf(p, plugged)])}).box([x, c.y + c.h * 0.8, front - 0.0006], [wide, 0.007, 0.0016], {r: 0});
        const rim = m.slot('rim', {finish: DARK});
        if (socket) {
            // a socket behind a lid that swings up
            const lid = 0.041;
            rim.cylinder([x, plugY, front - 0.002], 0.046, 0.01, {tilt: -90, edge: 0.003, seg: 32});
            if (plugged) {
                m.group({at: [x, plugY + 0.043, front + 0.008], tilt: -72}, () => void m.slot('case').cylinder([0, -lid, 0], lid, 0.007, {tilt: -90, edge: 0.002, seg: 32}));
                plugInto(m, i, [x, plugY, front + 0.006]);
            } else m.slot('case').cylinder([x, plugY, front + 0.0075], lid, 0.0125, {tilt: -90, edge: 0.003, seg: 32}).box([x, plugY - lid - 0.004, front + 0.007], [0.022, 0.008, 0.009], {r: 0.002});
            return;
        }
        // the holder of the plug, which is the hook of the cable too
        rim.lathe([x, plugY, front - 0.002], [[0.047, 0], [0.047, 0.026], [0.043, 0.031], [0.034, 0.031], [0.034, 0.004], [0, 0.004]], {seg: 32, tilt: -90});
        const depth = d / 2 - front, hung = m.slot('dark', {cable: i}), r = xs.length > 1 ? one * 0.28 : one * 0.39;
        // the gland the cable comes out of
        rim.cylinder([exitX(x, one), c.y - 0.022, c.back + c.deep * 0.5], 0.0155, 0.03, {seg: 16, edge: 0.003});
        if (!plugged) {
            const z = front + 0.012;
            hung.cylinder([x, plugY, z], 0.032, depth - 0.018, {tilt: -90, top: 0.024, edge: 0.006, seg: 24});
            m.slot('rim', {finish: DARK, cable: i}).cylinder([x, plugY, z + depth * 0.32], 0.0335, 0.012, {tilt: -90, edge: 0.003, seg: 24});
        }
        const n = plugged ? Math.max(0, Math.round(Number(p[i ? 'rest2' : 'rest'] ?? hungLoops(p)))) : hungLoops(p), low = post ? 0.42 : 0;
        // each a little different, as one hangs them up; the first one reaches down to the foot of the piece
        const all: [number, number, number][] = [[1, 0.014, 0], [0.9, 0.036, 0.075], [0.95, 0.057, 0.035], [0.86, 0.079, 0.11]];
        const bottom = post ? Math.max(low, c.y - DROP) : CABLE_R, top = plugY + 0.052;
        const loop = ([k, back, up]: [number, number, number]) => (a: number): V3 =>
            [x + Math.sin(a) * r * k * (0.8 + 0.2 * Math.sin(a / 2)), top - ((top - bottom - up) * (1 - Math.cos(a))) / 2, Math.min(d / 2 - CABLE_R, front + back)];
        for (const l of all.slice(0, n)) hung.tube(Array.from({length: 36}, (_, j) => loop(l)((j * Math.PI) / 18)), CABLE_R, {closed: true});
        if (!plugged) {
            // from the gland into the first loop, which it meets on its way down
            const at = loop(all[0]!), to = at(1.3 * Math.PI), next = at(1.27 * Math.PI), step = Math.hypot(...to.map((v, q) => next[q]! - v));
            const from: V3 = [exitX(x, one), c.y - 0.01, c.back + c.deep * 0.5], reach = (from[1] - to[1]) * 0.45, line = [from, [from[0], from[1] - reach, from[2]], to.map((v, q) => v - ((next[q]! - v) / step) * reach), to] as V3[];
            hung.tube(Array.from({length: 11}, (_, j) => {
                const t = j / 10, u = 1 - t, w = [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3];
                return [0, 1, 2].map(q => line.reduce((sum, v, i) => sum + v[q]! * w[i]!, 0)) as V3;
            }), CABLE_R);
        }
    });
    return m;
}
const exitX = (x: number, one: number): number => x - one * 0.22;
/** A plug in the box's own socket, its grip to the front and a little down. */
function plugInto(m: Model, i: number, at: V3): void {
    const [x, y, z] = at;
    m.slot('dark', {cable: i}).tube([[x, y, z], [x, y, z + 0.034], [x, y - 0.004, z + 0.06], [x, y - 0.016, z + 0.1]], 0.029, {sides: 16, scale: t => (t < 0.4 ? 1 : 0.8 - 0.25 * t)});
}

function charger(size: ItemSize, p: Params, post: boolean): Charger {
    const {one, xs, case_: c, front, plugY, socket} = layout(size, p, post), drop = (post ? size.d / 2 : front) + 0.13;
    return {
        length: Number(p['length']),
        points: xs.map(x => {
            const gx = exitX(x, one), gz = c.back + c.deep * 0.5;
            return socket ? {exits: [[x, plugY - 0.016, front + 0.1], [x, plugY - 0.035, front + 0.15]], drop: [x, front + 0.2]}
                : {exits: [[gx, c.y - 0.015, gz], [gx, c.y - 0.09, gz + 0.01]], drop: [gx, drop]};
        }),
    };
}

const choice = (id: string, label: Text, options: [string, string, string][]): ParamSpec =>
    ({id, label, type: 'select', default: options[0]![0], options: options.map(([value, de, en]) => ({value, label: {de, en}}))});
const flag = (id: string, de: string, en: string): ParamSpec => ({id, label: {de, en}, type: 'boolean', default: false});
const params: ParamSpec[] = [
    choice('points', {de: 'Ladepunkte', en: 'Charging points'}, [['1', '1', '1'], ['2', '2', '2']]),
    choice('cable', {de: 'Anschluss', en: 'Connection'}, [['fixed', 'Mit Kabel', 'With a cable'], ['socket', 'Steckdose', 'Socket only']]),
    choice('length', {de: 'Kabellänge', en: 'Cable length'}, [['5', '5 m', '5 m'], ['7.5', '7,5 m', '7.5 m']]),
    flag('plugged', 'Eingesteckt', 'Plugged in'), flag('plugged2', 'Punkt 2 eingesteckt', 'Point 2 plugged in'),
    choice('state', {de: 'Leuchte', en: 'Light'}, [['auto', 'Frei / verbunden', 'Free / connected'], ['charging', 'Lädt', 'Charging'], ['fault', 'Störung', 'Fault']]),
];
const r4 = (v: number): number => Math.round(v * 1e4) / 1e4;
const slots = (post: boolean): SlotSpec[] => [
    {id: 'case', label: {de: 'Gehäuse', en: 'Case'}, finish: plastic('#f3f2ee')},
    ...(post ? [{id: 'post', label: {de: 'Säule', en: 'Post'}, finish: painted('#4a4d51')}] : []),
    {id: 'dark', label: {de: 'Kabel und Stecker', en: 'Cable and plug'}, finish: plain('rubber', '#1f2022')},
];

function entry(post: boolean, own: Pick<ItemType, 'id' | 'name' | 'size' | 'min' | 'max'> & Partial<ItemType>): Omit<ItemType, 'category' | 'mount'> & {mount?: ItemType['mount']} {
    return {
        keywords: ['wallbox', 'ladestation', 'ladesäule', 'elektroauto', 'e-auto', 'laden', 'ladekabel', 'typ 2', 'charger', 'charging station', 'ev'], slots: slots(post), params,
        backStays: true, hangs: !post,
        resized: (s, from, to) => {
            let {w, d, h} = s;
            if (from['points'] !== to['points']) w = to['points'] === '2' ? w * 1.4 : w / 1.4;
            const one = to['points'] === '2' ? w / 1.4 : w;
            if (!post && from['cable'] !== to['cable']) [d, h] = to['cable'] === 'socket' ? [d * 0.6, one * 1.12] : [d / 0.6, one * 1.12 + DROP];
            return {w: r4(w), d: r4(d), h: r4(h)};
        },
        build: (s, p) => build(s, p, post).parts(), charger: (s, p) => charger(s, p, post),
        symbol: (s, p) => {
            const {xs, case_: c} = layout(s, p, post), plan = new Plan();
            if (post) plan.soft(rectPath(0, 0, Math.min(s.w, 0.26), s.d, 0.02));
            return plan.body(rectPath(0, c.back + c.deep / 2, s.w, c.deep, 0.02)).line(...xs.map(x => ellipsePath(x, Math.min(s.d / 2 - 0.035, c.back + c.deep + 0.01), 0.035))).paths;
        },
        // a box on the wall is fed from above, one on a post out of the ground
        tech: {role: 'sink', media: ['power'], equipment: 'wallbox', ports: (s, p) => { const {case_: c} = layout(s, p, post); return [port('feed', 'power', post ? [0, 0, -s.d / 2 + s.d * 0.17] : [0, c.y + c.h, c.back + c.deep * 0.5], 'Zuleitung', 'Feed')]; }},
        ...own,
    };
}
export const chargers = [
    entry(false, {id: 'wallbox', name: {de: 'Wallbox', en: 'EV charger'}, elevation: 0.75, size: {w: 0.32, d: 0.22, h: 0.75}, min: {w: 0.2, d: 0.1, h: 0.22}, max: {w: 0.7, d: 0.35, h: 1.1}}),
    entry(true, {id: 'wallbox-post', name: {de: 'Wallbox auf Säule', en: 'EV charger on a post'}, mount: 'floor', snapBack: false, size: {w: 0.32, d: 0.3, h: 1.35}, min: {w: 0.24, d: 0.22, h: 1}, max: {w: 0.7, d: 0.45, h: 1.7}}),
];
