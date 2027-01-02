// What a smart home talks to: switches, sensors, heating, energy.
import type {V3} from '../../geom/mesh.ts';
import {Model, Plan, ellipseOutline, ellipsePath, linePath, metal, painted, plain, plastic, polyPath, rectOutline, rectPath, spline} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import type {Finish} from '../../model/types.ts';
import {port, signInFront} from '../kit/services.ts';
import {cameras} from './cameras.ts';
import {chargers} from './charger.ts';
import {REACH, reachFacts} from './tech-network.ts';
import type {ItemSize, ItemType, ParamSpec, SlotSpec, TechPort} from '../types.ts';

type Params = Record<string, number | string | boolean>;
const slot = (id: string, de: string, en: string, finish: Finish): SlotSpec => ({id, label: {de, en}, finish});
const flag = (id: string, de: string, en: string, on: boolean): ParamSpec => ({id, label: {de, en}, type: 'boolean', default: on});
const choice = (id: string, de: string, en: string, options: [string, string, string][]): ParamSpec =>
    ({id, label: {de, en}, type: 'select', default: options[0]![0], options: options.map(([value, a, b]) => ({value, label: {de: a, en: b}}))});
const WHITE = plastic('#f3f2ee');
const DARK = plastic('#2a2b2e', 'matt');
const caseSlot = (finish: Finish = WHITE): SlotSpec => slot('case', 'Gehäuse', 'Case', finish);
const screenSlot = slot('screen', 'Anzeige', 'Display', plain('screen'));
const ledSlot = (color = '#53c26b'): SlotSpec => slot('led', 'Leuchtanzeige', 'Indicator', plain('plastic', color));

/** A plate on the wall: its back at the wall, rounded corners; returns the z of its face. */
function plate(m: Model, s: string, x: number, y: number, w: number, h: number, back: number, t: number, corner = 0.008, r = 0.002): number {
    m.slot(s).extrude([x, y + h / 2, back + t / 2], rectOutline(w, h, corner, corner > 0.03 ? 9 : 4), t, {axis: 'z', r});
    return back + t;
}
const wallBox = ({w, d}: ItemSize) => new Plan().body(rectPath(0, 0, w, d)).paths;
const device = (o: Omit<ItemType, 'category' | 'mount'> & Partial<Pick<ItemType, 'category' | 'mount'>>): ItemType =>
    ({category: 'smarthome', mount: 'wall', ...(o.mount === undefined || o.mount === 'wall' ? {snapBack: true} : {}), ...o, keywords: ['smart home', ...(o.keywords ?? [])]});
const fixed = {resize: {w: false, d: false, h: false}};

// ---- switches and sockets: the 71 mm grid of German flush boxes ----

const GRID = 0.071, FRAME = 0.081;
const gangs = (d: number) => [1, 2, 3, 4, 5].map(n => ({label: `${n}-fach`, size: {w: FRAME + (n - 1) * GRID, d, h: FRAME}}));
const gangX = (w: number): number[] => {
    const n = Math.max(1, Math.round((w - FRAME) / GRID) + 1);
    return Array.from({length: n}, (_, i) => (i - (n - 1) / 2) * GRID);
};
function lightSwitch({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), z = plate(m, 'case', 0, 0, w, h, -d / 2, d - 0.004, 0.004, 0.0015);
    for (const x of gangX(w)) {
        if (p.kind === 'dimmer') {
            m.slot('rocker').box([x, h / 2 - 0.0275, z], [0.055, 0.055, 0.003], {r: 0.001}).cylinder([x, h / 2, z + 0.001], 0.019, 0.0042, {tilt: -90, edge: 0.0015, seg: 28});
        } else {
            const n = p.kind === 'double' ? 2 : 1, rw = (0.055 - (n - 1) * 0.0008) / n;
            for (let i = 0; i < n; i++) m.slot('rocker').box([x - 0.0275 + rw / 2 + i * (rw + 0.0008), h / 2 - 0.0272, z - 0.001], [rw, 0.0545, 0.005], {r: 0.0012, tilt: 1.2});
        }
    }
    return m;
}
function socket({w, d, h}: ItemSize): Model {
    const m = new Model(), z = plate(m, 'case', 0, 0, w, h, -d / 2, d - 0.004, 0.004, 0.0015);
    for (const x of gangX(w)) {
        m.slot('rocker').extrude([x, h / 2, z + 0.002], rectOutline(0.055, 0.055, 0.003), 0.004, {axis: 'z', r: 0.0008, holes: [ellipseOutline(0.0195, 0.0195, 28)]});
        m.slot('rocker').cylinder([x, h / 2, z - 0.0045], 0.0195, 0.005, {tilt: -90, edge: 0, seg: 28});
        for (const s of [-1, 1]) {
            m.slot('holes').cylinder([x + s * 0.0095, h / 2, z + 0.0004], 0.0026, 0.0004, {tilt: -90, edge: 0, seg: 10});
            m.slot('contact').box([x, h / 2 + s * 0.0185 - 0.002, z], [0.005, 0.004, 0.0028], {r: 0});
        }
    }
    return m;
}

// ---- heating ----

/** The smart thermostat head on its valve; its axis lies along x, pointing outwards. */
function valve(m: Model, x: number, y: number, z: number, side: number): void {
    m.group({at: [x, y, z], mirror: side < 0}, () => {
        m.slot('pipe').cylinder([-0.02, 0, 0], 0.011, 0.025, {roll: 90}).cylinder([0, 0, 0], 0.014, 0.012, {roll: 90});
        m.slot('head').cylinder([0.011, 0, 0], 0.025, 0.055, {roll: 90, edge: 0.004, seg: 28});
        m.slot('screen').cylinder([0.0655, 0, 0], 0.017, 0.0008, {roll: 90, edge: 0, seg: 24});
    });
}
function radiator({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), b = m.slot('case'), side = p.valve === 'left' ? -1 : 1, head = p.valve === 'none' ? 0 : 0.075;
    const bw = w - head, cx = -side * head / 2, gap = Math.min(0.04, d * 0.35), z0 = -d / 2 + gap, deep = d - gap;
    if (p.kind === 'tubes') {
        // sections of round tubes between two headers, as in old buildings and in new ones that like the look
        const n = Math.max(2, Math.round(bw / 0.046)), step = bw / n, r = Math.min(0.0125, step * 0.36), rows = deep > 0.09 && n < 36 ? 3 : 2;
        for (let i = 0; i < n; i++) for (let k = 0; k < rows; k++) {
            b.cylinder([cx - bw / 2 + step * (i + 0.5), 0.02, z0 + r + (deep - 2 * r) * k / (rows - 1)], r, h - 0.04, {seg: 8, edge: 0});
        }
        for (const y of [0, h - 0.036]) for (let i = 0; i < n; i++) b.box([cx - bw / 2 + step * (i + 0.5), y, z0 + deep / 2], [step * 0.94, 0.036, deep], {r: 0.012, seg: 1});
    } else {
        const front = d / 2, t = 0.012;
        if (p.kind === 'flat') b.box([cx, 0, front - t / 2], [bw, h, t], {r: 0.003});
        else {
            // pressed ribs, 33 mm apart
            const n = Math.max(3, Math.round((bw - 0.04) / 0.0333)), prof: P2[] = [[-bw / 2, 0], [-bw / 2 + 0.018, 0]];
            for (let i = 0; i < n; i++) {
                const a = -bw / 2 + 0.02 + (bw - 0.04) * i / n, s = (bw - 0.04) / n;
                prof.push([a + s * 0.12, 0], [a + s * 0.3, 1], [a + s * 0.7, 1], [a + s * 0.88, 0]);
            }
            prof.push([bw / 2 - 0.018, 0], [bw / 2, 0]);
            const ys = [0, 0.035, 0.055, h - 0.055, h - 0.035, h];
            b.surface(prof.length - 1, ys.length - 1, (u, v) => {
                const [x, k] = prof[Math.round(u * (prof.length - 1))]!, j = Math.round(v * (ys.length - 1));
                return [cx + x, ys[j]!, front - 0.006 + (j > 1 && j < 4 ? k * 0.006 : 0)];
            }, {thickness: 0.004});
        }
        if (deep > 0.05) b.box([cx, 0.004, z0 + t / 2], [bw - 0.004, h - 0.01, t], {r: 0.003});
        for (const s of [-1, 1]) b.box([cx + s * (bw / 2 - 0.0015), 0.004, z0 + deep / 2 - 0.002], [0.003, h - 0.006, deep - 0.008], {r: 0});
        const n = Math.round(bw / 0.03);
        m.slot('grille').slats([cx, h - 0.007, z0 + deep / 2 - 0.004], [bw - 0.01, 0.005, deep - 0.02], n, 'x', {gap: 0.012, r: 0});
    }
    for (const s of [-1, 1]) for (const y of [0.09, h - 0.1]) b.box([cx + s * bw * 0.36, y, -d / 2 + (gap + 0.01) / 2], [0.03, 0.04, gap + 0.01], {r: 0});
    if (head) valve(m, cx + side * bw / 2, h - 0.045, z0 + deep / 2, side);
    return m;
}
/** The flow goes in at the valve, the return leaves below it; without a valve both are under the right end, a hand's breadth from the side. */
function radiatorPorts({w, d, h}: ItemSize, p: Params): TechPort[] {
    const side = p.valve === 'left' ? -1 : 1, none = p.valve === 'none', head = none ? 0 : 0.075, gap = Math.min(0.04, d * 0.35), z = -d / 2 + gap + (d - gap) / 2, x = side * (w / 2 - head);
    const [flow, back]: V3[] = none ? [[w / 2 - 0.06, 0, z], [w / 2 - 0.11, 0, z]] : [[x + side * 0.01, h - 0.045, z], [x, 0.045, z]];
    return [port('flow', 'heat', flow!, 'Vorlauf', 'Flow'), port('return', 'heat', back!, 'Rücklauf', 'Return')];
}
function fan(m: Model, x: number, y: number, z: number, r: number): void {
    // a fan behind its grille, looking to +Z
    m.slot('dark').cylinder([x, y, z - 0.012], r, 0.008, {tilt: -90, edge: 0, seg: 40});
    for (let i = 0; i < 3; i++) m.slot('blades').surface(4, 6, (u, v) => {
        const a = i * 2 * Math.PI / 3 + (u - 0.5) * 0.95 + v * 0.5, q = r * (0.2 + 0.74 * v);
        return [x + Math.cos(a) * q, y + Math.sin(a) * q, z - 0.002 + (u - 0.5) * 0.003];
    }, {thickness: 0.002});
    m.slot('blades').cylinder([x, y, z - 0.005], r * 0.24, 0.008, {tilt: -90, edge: 0.002});
    for (let i = 1; i <= 5; i++) m.slot('grille').tube(ellipseOutline(r * (0.2 + 0.165 * i), r * (0.2 + 0.165 * i), 32).map(([a, b]): V3 => [x + a, y + b, z + 0.007]), 0.0022, {closed: true, sides: 4});
    for (let i = 0; i < 8; i++) {
        const [c, s] = [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)];
        m.slot('grille').tube([[x + c * r * 0.2, y + s * r * 0.2, z + 0.007], [x + c * r * 1.03, y + s * r * 1.03, z + 0.007]], 0.0026, {sides: 4});
    }
}
/** Outdoor unit: heat pump or air conditioning, one or two fans. */
function outdoorUnit({w, d, h}: ItemSize): Model {
    const m = new Model(), c = m.slot('case'), y0 = 0.06, bh = h - y0, two = bh > w * 1.05, z = d / 2 - 0.012;
    c.box([0, y0, -0.006], [w, bh, d - 0.012], {r: 0.012});
    const r = Math.min(two ? bh * 0.225 : bh * 0.42, w * 0.34), x = -w / 2 + r + w * 0.055;
    for (const y of two ? [y0 + bh * 0.26, y0 + bh * 0.74] : [y0 + bh / 2]) fan(m, x, y, z + 0.003, r);
    c.box([w * 0.36, y0 + 0.012, z - 0.001], [0.002, bh - 0.024, 0.004], {r: 0});
    m.slot('dark').slats([w * 0.43, y0 + bh * 0.62, z], [w * 0.09, bh * 0.24, 0.003], 7, 'y', {r: 0});
    m.slot('dark').slats([-w / 2, y0 + bh * 0.08, -0.01], [0.002, bh * 0.84, d * 0.72], 16, 'z', {r: 0});
    for (const s of [-1, 1]) m.slot('dark').box([s * w * 0.32, 0, 0], [0.06, y0 + 0.005, d * 0.92], {r: 0.004});
    return m;
}

const robotSlots = [caseSlot(), slot('dark', 'Dunkle Teile', 'Dark parts', plastic('#2a2b2e', 'high')), ledSlot('#7fd0ea')];
function robotVacuum({w, d, h}: ItemSize, dock: boolean): Model {
    const m = new Model(), c = m.slot('case'), dark = m.slot('dark'), r = Math.min(0.175, w / 2 - (dock ? 0.004 : 0)), z = d / 2 - r, bh = 0.08;
    dark.cylinder([0, 0.008, z], r * 0.97, 0.05, {seg: 48, edge: 0});
    c.cylinder([0, 0.016, z], r, bh - 0.016, {seg: 56, edge: 0.008}).cylinder([0, bh - 0.002, z - r * 0.3], 0.046, 0.019, {seg: 36, edge: 0.004});
    dark.cylinder([0, bh + 0.0155, z - r * 0.3], 0.036, 0.0045, {seg: 32, edge: 0.001}).lathe([0, bh, z], [[r * 0.93, -0.001], [r * 0.93, 0.0006], [r * 0.91, 0.0006]], {seg: 56});
    m.slot('led', {glow: true}).box([0, bh - 0.0002, z + r * 0.45], [0.03, 0.0008, 0.004], {r: 0});
    for (const s of [-1, 1]) dark.cylinder([s * r * 0.6 - 0.01, 0.03, z], 0.03, 0.02, {roll: 90, seg: 16});
    if (dock) {
        const deep = Math.max(0.12, d - 2 * r + 0.02), back = -d / 2 + deep / 2;
        c.slab([0, 0.11, back], [w, h - 0.11, deep], {corner: 0.04, r: 0.012}).box([0, 0, -d / 2 + 0.03], [w - 0.03, 0.14, 0.03], {r: 0.004});
        for (const s of [-1, 1]) c.box([s * (w / 2 - 0.012), 0, back], [0.022, 0.14, deep - 0.06], {r: 0.004});
        dark.slab([0, 0, 0], [w - 0.02, 0.006, Math.min(d - 0.04, 0.4)], {corner: 0.04}).box([0, h * 0.62, -d / 2 + deep - 0.001], [w * 0.9, 0.003, 0.004], {r: 0});
        m.slot('led', {glow: true}).box([0, h * 0.8, -d / 2 + deep - 0.0004], [0.05, 0.003, 0.002], {r: 0});
    }
    return m;
}

const energyScreen = (m: Model, x: number, y: number, w: number, h: number, z: number) => m.slot('screen', {glow: true}).box([x, y, z], [w, h, 0.0012], {r: 0});

export const smarthome: ItemType[] = [
    device({
        id: 'thermostat-wall', name: {de: 'Wandthermostat', en: 'Wall thermostat'}, keywords: ['thermostat', 'heizung', 'temperatur', 'raumregler'], elevation: 1.4, size: {w: 0.086, d: 0.026, h: 0.086}, ...fixed,
        params: [choice('shape', 'Form', 'Shape', [['square', 'Eckig', 'Square'], ['round', 'Rund', 'Round']])],
        slots: [caseSlot(), screenSlot, ledSlot('#f08a3c')],
        build: ({w, d, h}, p) => {
            const m = new Model(), z = d / 2;
            if (p.shape === 'round') {
                m.slot('case').cylinder([0, h / 2, -z], w / 2, d - 0.002, {tilt: -90, edge: 0.005, seg: 48});
                m.slot('screen').cylinder([0, h / 2, z - 0.0024], w * 0.41, 0.0024, {tilt: -90, edge: 0.001, seg: 48});
                m.slot('led', {glow: true}).tube(Array.from({length: 25}, (_, i): V3 => {
                    const a = (215 - i * 7) * Math.PI / 180;
                    return [Math.cos(a) * w * 0.345, h / 2 + Math.sin(a) * w * 0.345, z];
                }), 0.0011, {sides: 5});
            } else {
                plate(m, 'case', 0, 0, w, h, -z, d - 0.001, 0.01, 0.004);
                plate(m, 'screen', 0, h * 0.34, w * 0.78, h * 0.52, z - 0.0016, 0.0014, 0.004, 0);
                m.slot('led', {glow: true}).box([0, h * 0.17, z - 0.0012], [w * 0.24, 0.003, 0.0012], {r: 0});
            }
            return m.parts();
        },
        symbol: wallBox,
    }),
    device({
        id: 'light-switch', name: {de: 'Lichtschalter', en: 'Light switch'}, keywords: ['schalter', 'taster', 'dimmer', 'lichtschalter', 'switch', 'knx'], elevation: 1.05, size: {w: FRAME, d: 0.013, h: FRAME}, sizes: gangs(0.013), min: {w: FRAME}, max: {w: FRAME + 4 * GRID}, resize: {w: true, d: false, h: false},
        params: [choice('kind', 'Art', 'Kind', [['single', 'Wippe', 'Rocker'], ['double', 'Doppelwippe', 'Double rocker'], ['dimmer', 'Drehdimmer', 'Rotary dimmer']])],
        slots: [slot('case', 'Rahmen', 'Frame', WHITE), slot('rocker', 'Wippe', 'Rocker', WHITE)], build: (s, p) => lightSwitch(s, p).parts(), symbol: wallBox,
    }),
    device({
        id: 'socket', name: {de: 'Steckdose', en: 'Socket'}, keywords: ['steckdose', 'schuko', 'strom', 'outlet'], elevation: 0.26, size: {w: FRAME, d: 0.013, h: FRAME}, sizes: gangs(0.013), min: {w: FRAME}, max: {w: FRAME + 4 * GRID}, resize: {w: true, d: false, h: false},
        slots: [slot('case', 'Rahmen', 'Frame', WHITE), slot('rocker', 'Einsatz', 'Insert', WHITE), slot('holes', 'Kontakte', 'Holes', DARK), slot('contact', 'Schutzkontakt', 'Earth', metal('steel'))],
        build: s => socket(s).parts(), symbol: wallBox,
        tech: {role: 'sink', media: ['power'], equipment: 'socket', ports: s => [port('feed', 'power', [0, s.h / 2, -s.d / 2], 'Zuleitung', 'Feed')]},
    }),
    device({
        id: 'smart-plug', name: {de: 'Zwischenstecker', en: 'Smart plug'}, keywords: ['steckdose', 'zwischenstecker', 'schaltsteckdose', 'plug'], elevation: 0.27, size: {w: 0.056, d: 0.06, h: 0.056}, ...fixed, slots: [caseSlot(), slot('holes', 'Kontakte', 'Holes', DARK), ledSlot()],
        build: ({w, d, h}) => {
            const m = new Model(), r = w / 2, z = d / 2;
            m.slot('case').lathe([0, h / 2, -z], [[0, 0], [r - 0.002, 0], [r, 0.003], [r, d - 0.004], [r - 0.004, d], [r * 0.74, d], [r * 0.72, d - 0.014], [0, d - 0.014]], {tilt: -90, seg: 40, crease: 50});
            for (const s of [-1, 1]) m.slot('holes').cylinder([s * 0.0095, h / 2, z - 0.014], 0.0026, 0.0004, {tilt: -90, edge: 0, seg: 10});
            m.slot('led', {glow: true}).cylinder([0, h - 0.0012, z - 0.018], 0.003, 0.0014, {edge: 0});
            return m.parts();
        },
        symbol: wallBox,
        tech: {role: 'sink', media: ['power'], equipment: 'socket', ports: s => [port('feed', 'power', [0, s.h / 2, -s.d / 2], 'Aus der Steckdose', 'From the socket')]},
    }),
    device({
        id: 'smoke-detector', name: {de: 'Rauchmelder', en: 'Smoke detector'}, keywords: ['rauchmelder', 'brandmelder', 'feuer', 'smoke'], mount: 'ceiling', size: {w: 0.11, d: 0.11, h: 0.045}, ...fixed, slots: [caseSlot(), slot('holes', 'Schlitze', 'Slots', DARK), ledSlot('#d23b30')],
        build: ({w, h}) => {
            const m = new Model(), r = w / 2;
            m.slot('case').lathe([0, 0, 0], [[0, 0], [r * 0.6, 0], [r * 0.82, h * 0.12], [r * 0.9, h * 0.32]], {seg: 40}).lathe([0, h * 0.44, 0], [[r * 0.84, 0], [r, h * 0.1], [r, h * 0.56], [0, h * 0.56]], {seg: 40});
            m.slot('holes').cylinder([0, h * 0.3, 0], r * 0.84, h * 0.2, {edge: 0, seg: 40});
            for (let i = 0; i < 16; i++) {
                const a = i * Math.PI / 8;
                m.slot('case').box([Math.cos(a) * r * 0.86, h * 0.28, Math.sin(a) * r * 0.86], [0.004, h * 0.2, 0.0025], {r: 0, turn: i * 22.5});
            }
            m.slot('led', {glow: true}).cylinder([r * 0.42, -0.0004, 0], 0.0018, 0.001, {edge: 0, seg: 8});
            return m.parts();
        },
        symbol: s => new Plan().dash(ellipsePath(0, 0, s.w / 2)).line(ellipsePath(0, 0, s.w * 0.12)).paths,
    }),
    device({
        id: 'motion-sensor', name: {de: 'Bewegungsmelder', en: 'Motion sensor'}, keywords: ['bewegungsmelder', 'präsenzmelder', 'pir', 'sensor', 'motion'], elevation: 2.1, size: {w: 0.07, d: 0.055, h: 0.1}, min: {w: 0.03, d: 0.025, h: 0.03}, max: {w: 0.12, d: 0.1, h: 0.16},
        slots: [caseSlot(), slot('lens', 'Linse', 'Lens', plain('glass-frosted')), ledSlot('#d23b30')],
        build: ({w, d, h}) => {
            const m = new Model(), z = plate(m, 'case', 0, 0, w, h, -d / 2, d * 0.62, Math.min(w, h) * 0.18, Math.min(w, d) * 0.08);
            const r = w * 0.36;
            m.slot('lens').sphere([0, h * 0.44, z - 0.002], r, {from: 0, to: 90, seg: 24, squash: (d * 0.38 + 0.002) / r, tilt: -90});
            m.slot('led', {glow: true}).cylinder([0, h * 0.88, z - 0.0002], Math.min(0.002, w * 0.04), 0.0006, {tilt: -90, edge: 0});
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.01)).line(linePath([-w / 2, d / 2], [0, 0], [w / 2, d / 2])).paths,
    }),
    device({
        id: 'camera', name: {de: 'Überwachungskamera', en: 'Security camera'}, keywords: ['kamera', 'überwachung', 'webcam', 'außenkamera', 'camera', 'cctv'], elevation: 2.4, size: {w: 0.08, d: 0.2, h: 0.12}, min: {w: 0.05, d: 0.12, h: 0.08}, max: {w: 0.12, d: 0.32, h: 0.2}, slots: [caseSlot(), slot('dark', 'Front', 'Face', plain('screen'))],
        build: ({w, d, h}) => {
            const m = new Model(), c = m.slot('case'), r = w * 0.44, len = d * 0.72, y = r * 1.12;
            c.cylinder([0, h - w * 0.42, -d / 2], w * 0.4, 0.014, {tilt: -90, edge: 0.004, seg: 28});
            c.tube(spline<V3>([[0, h - w * 0.42, -d / 2 + 0.01], [0, h - w * 0.42, -d / 2 + d * 0.2], [0, y + r * 0.7, -d / 2 + d * 0.33]], 5), w * 0.13);
            m.group({at: [0, y, d / 2 - 0.004], tilt: -8}, () => {
                c.cylinder([0, 0, -len], r, len - 0.004, {tilt: -90, edge: r * 0.22, seg: 32});
                c.lathe([0, 0, -0.006], [[r * 0.88, 0], [r, 0], [r, 0.008], [r * 0.9, 0.009], [r * 0.88, 0.003]], {tilt: -90, seg: 32});
                m.slot('dark').cylinder([0, 0, -0.006], r * 0.9, 0.007, {tilt: -90, edge: 0.001, seg: 32}).sphere([0, 0, 0], r * 0.34, {from: 0, to: 90, seg: 16, squash: 0.35, tilt: -90});
            });
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w * 0.88, d, w * 0.3)).line(linePath([-w / 2, d / 2], [0, d / 2 - w * 0.6], [w / 2, d / 2])).paths,
        tech: {role: 'sink', media: ['data'], equipment: 'camera', ports: s => [port('lan', 'data', [0, s.h - s.w * 0.42, -s.d / 2], 'LAN', 'LAN')]},
    }),
    device({
        id: 'doorbell', name: {de: 'Video-Türklingel', en: 'Video doorbell'}, keywords: ['klingel', 'türklingel', 'gegensprechanlage', 'doorbell', 'kamera'], elevation: 1.3, size: {w: 0.062, d: 0.028, h: 0.13}, min: {w: 0.045, d: 0.02, h: 0.09}, max: {w: 0.12, d: 0.05, h: 0.3},
        slots: [caseSlot(metal('aluminium')), slot('dark', 'Front', 'Face', plain('screen')), ledSlot('#7fd0ea')],
        build: ({w, d, h}) => {
            const m = new Model(), z = plate(m, 'case', 0, 0, w, h, -d / 2, d - 0.0015, w * 0.2, 0.003);
            plate(m, 'dark', 0, h * 0.5, w * 0.82, h * 0.44, z - 0.001, 0.0018, w * 0.14, 0);
            m.slot('case').cylinder([0, h * 0.24, z - 0.0005], w * 0.25, 0.002, {tilt: -90, edge: 0.0008, seg: 32}).lathe([0, h * 0.78, z + 0.0006], [[w * 0.17, 0], [w * 0.17, 0.0008], [w * 0.145, 0.0008]], {tilt: -90, seg: 28});
            m.slot('led', {glow: true}).tube(ellipseOutline(w * 0.29, w * 0.29, 36).map(([a, b]): V3 => [a, h * 0.24 + b, z]), 0.0011, {closed: true, sides: 5});
            return m.parts();
        },
        symbol: wallBox,
    }),
    device({
        id: 'tablet-wall', name: {de: 'Tablet an der Wand', en: 'Wall tablet'}, keywords: ['tablet', 'dashboard', 'display', 'panel', 'bedienpanel'], elevation: 1.35, size: {w: 0.25, d: 0.018, h: 0.175}, min: {w: 0.12, d: 0.01, h: 0.09}, max: {w: 0.62, d: 0.05, h: 0.4},
        sizes: [{label: '8″', size: {w: 0.2, d: 0.016, h: 0.125}}, {label: '10″', size: {w: 0.25, d: 0.018, h: 0.175}}, {label: '10″ hoch', size: {w: 0.175, d: 0.018, h: 0.25}}, {label: '13″', size: {w: 0.29, d: 0.018, h: 0.215}}, {label: '22″', size: {w: 0.51, d: 0.035, h: 0.31}}],
        slots: [caseSlot(DARK), slot('screen', 'Bildschirm', 'Screen', plain('screen', '#1c232c')), slot('tile', 'Kacheln', 'Tiles', plain('plastic', '#39434f')), slot('accent', 'Akzent', 'Accent', plain('plastic', '#f0b445'))],
        build: ({w, d, h}) => {
            const m = new Model(), z = plate(m, 'case', 0, 0, w, h, -d / 2, d - 0.0008, 0.01, Math.min(0.003, d * 0.3)), [iw, ih] = [w - 0.016, h - 0.016];
            m.slot('screen', {glow: true}).box([0, 0.008, z - 0.0004], [iw, ih, 0.0006], {r: 0});
            // a dashboard, so it is not taken for a picture frame
            const cols = Math.max(2, Math.round(iw / 0.055)), rows = Math.max(2, Math.round(ih / 0.055)), g = 0.005, [cw, ch] = [(iw - g) / cols - g, (ih - g) / rows - g];
            for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
                m.slot((i * 5 + j * 3) % 7 === 2 ? 'accent' : 'tile', {glow: true}).extrude([-iw / 2 + g + cw / 2 + i * (cw + g), 0.008 + g + ch / 2 + j * (ch + g), z + 0.0004], rectOutline(cw, ch, 0.004, 3), 0.0004, {axis: 'z'});
            }
            return m.parts();
        },
        symbol: wallBox,
        tech: {role: 'sink', media: ['data'], equipment: 'tablet', sign: signInFront, ports: s => [port('lan', 'data', [0, s.h / 2, -s.d / 2], 'LAN', 'LAN')]},
    }),
    device({
        id: 'router', name: {de: 'Router', en: 'Router'}, keywords: ['router', 'wlan', 'wifi', 'internet', 'gateway', 'zentrale', 'hub'], mount: 'floor', elevation: 0.75, size: {w: 0.25, d: 0.16, h: 0.18}, min: {w: 0.15, d: 0.1, h: 0.06}, max: {w: 0.35, d: 0.25, h: 0.3},
        params: [REACH], facts: reachFacts,
        slots: [caseSlot(), slot('dark', 'Antennen', 'Aerials', DARK), ledSlot()],
        build: ({w, d, h}) => {
            const m = new Model(), c = m.slot('case'), bh = Math.min(0.045, h * 0.4);
            c.extrude([0, 0.004, 0], rectOutline(w, d, 0.03), bh * 0.55, {r: 0.006}).slab([0, 0.004 + bh * 0.4, -0.004], [w - 0.02, bh * 0.6, d - 0.03], {corner: 0.03, r: 0.008});
            m.slot('dark').slats([0, 0.0035 + bh, -d * 0.12], [w * 0.6, 0.0014, d * 0.42], 12, 'x', {r: 0}).slab([0, 0, 0], [w - 0.05, 0.005, d - 0.05], {corner: 0.02});
            for (const x of [-0.4, 0, 0.4]) m.slot('dark').bar([[x * w, bh * 0.4, -d / 2 + 0.012], [x * w * 1.06, h * 0.45, -d / 2 + 0.008], [x * w * 1.1, h, -d / 2 + 0.006]], 0.013, 0.008, {r: 0.003, scale: t => 1 - 0.25 * t});
            for (let i = 0; i < 5; i++) m.slot('led', {glow: true}).box([(i - 2) * 0.022, 0.004 + bh * 0.18, d / 2 - 0.0005], [0.009, 0.002, 0.002], {r: 0});
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.03)).line(...[-0.4, 0, 0.4].map(x => linePath([x * w, -d / 2], [x * w, -d / 2 + 0.03]))).paths,
        tech: {
            role: 'pass', media: ['data'], equipment: 'router', reach: p => Number(p['reach']),
            // in a row at the back, between the feet of its aerials
            ports: s => ['WAN', 'LAN 1', 'LAN 2', 'LAN 3', 'LAN 4'].map((name, i) => port(name.toLowerCase().replace(' ', ''), 'data', [(2 - i) * s.w * 0.11, Math.min(0.045, s.h * 0.4) * 0.45, -s.d / 2], name, name)),
        },
    }),
    device({
        id: 'radiator', name: {de: 'Heizkörper', en: 'Radiator'}, keywords: ['heizkörper', 'heizung', 'thermostat', 'radiator'], elevation: 0.12, size: {w: 1, d: 0.13, h: 0.6},
        sizes: ([[0.6, 0.6], [0.8, 0.6], [1.2, 0.6], [1.6, 0.6], [1.4, 0.3], [0.5, 1.8]] as const).map(([w, h]) => ({label: `${Math.round(w * 100)} × ${Math.round(h * 100)}`, size: {w, d: 0.13, h}})),
        min: {w: 0.35, d: 0.08, h: 0.2}, max: {w: 3, d: 0.25, h: 2.4},
        params: [
            choice('kind', 'Bauart', 'Type', [['ribbed', 'Profiliert', 'Ribbed'], ['flat', 'Glatt', 'Flat'], ['tubes', 'Röhren', 'Tubes']]),
            choice('valve', 'Thermostat', 'Thermostat', [['right', 'Rechts', 'Right'], ['left', 'Links', 'Left'], ['none', 'Keins', 'None']]),
        ],
        slots: [slot('case', 'Heizkörper', 'Radiator', painted('#f1f0ea')), slot('grille', 'Abdeckung', 'Grille', painted('#e2e1db')), slot('head', 'Thermostatkopf', 'Thermostat head', WHITE), screenSlot, slot('pipe', 'Ventil', 'Valve', metal('chrome'))],
        build: (s, p) => radiator(s, p).parts(),
        symbol: ({w, d}, p) => {
            const head = p.valve === 'none' ? 0 : 0.075, side = p.valve === 'left' ? -1 : 1, x = -side * head / 2, bw = w - head;
            const plan = new Plan().body(rectPath(x, 0.015, bw, d - 0.03)).line(linePath([x - bw / 2, 0.015], [x + bw / 2, 0.015]));
            return head ? plan.body(rectPath(side * (w / 2 - 0.03), 0.015, 0.06, 0.05, 0.005)).paths : plan.paths;
        },
        tech: {role: 'sink', media: ['heat'], equipment: 'radiator', ports: radiatorPorts},
    }),
    device({
        id: 'aircon', name: {de: 'Klimaanlage, Innengerät', en: 'Air conditioner, indoor'}, keywords: ['klimaanlage', 'klimagerät', 'split', 'aircon', 'air conditioning'], elevation: 2.05, size: {w: 0.85, d: 0.21, h: 0.29}, min: {w: 0.6, d: 0.16, h: 0.22}, max: {w: 1.2, d: 0.28, h: 0.36},
        slots: [caseSlot(), slot('dark', 'Auslass', 'Outlet', DARK), ledSlot()],
        build: ({w, d, h}) => {
            const m = new Model(), z = d / 2, prof = spline<P2>([[z * 0.42, 0], [z * 0.8, h * 0.08], [z - 0.001, h * 0.3], [z, h * 0.6], [z * 0.96, h * 0.93], [z * 0.82, h]], 4);
            m.slot('case').extrude([0, 0, 0], [[-z, h], [-z, 0.012], [-z * 0.6, 0], ...prof], w - 0.012, {axis: 'x', r: 0.004, crease: 30});
            for (const s of [-1, 1]) m.slot('case').extrude([s * (w / 2 - 0.004), 0.004, 0], [[-z + 0.002, h - 0.008], [-z + 0.002, 0.012], [-z * 0.6, 0.004], ...prof.map(([a, b]): P2 => [a - 0.003, b * 0.975])], 0.008, {axis: 'x', r: 0.003, crease: 30});
            // the outlet at the lower front edge and its louvre
            m.slot('dark').bar([[-w * 0.42, h * 0.075, z * 0.78], [w * 0.42, h * 0.075, z * 0.78]], 0.045, 0.02, {up: [0, 0.6, 0.8]});
            m.slot('case').box([0, h * 0.02, z * 0.86], [w * 0.83, 0.006, 0.055], {tilt: -38, r: 0.002});
            m.slot('dark').slats([0, h - 0.0008, -z * 0.15], [w * 0.88, 0.0015, d * 0.6], 26, 'x', {r: 0}).box([0, h * 0.27, z - 0.0013], [w - 0.02, 0.0015, 0.0016], {r: 0});
            m.slot('led', {glow: true}).box([w * 0.4, h * 0.34, z - 0.0008], [0.016, 0.003, 0.0014], {r: 0});
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.02)).line(linePath([-w * 0.42, d / 2 - 0.04], [w * 0.42, d / 2 - 0.04])).paths,
    }),
    device({
        id: 'heat-pump', kinds: true, name: {de: 'Wärmepumpe, Außengerät', en: 'Heat pump, outdoor unit'}, keywords: ['wärmepumpe', 'außengerät', 'klimaanlage', 'heizung', 'heat pump'], mount: 'floor', snapBack: true, size: {w: 1.1, d: 0.42, h: 0.95},
        sizes: [{label: 'Ein Lüfter', size: {w: 1.1, d: 0.42, h: 0.95}}, {label: 'Zwei Lüfter', size: {w: 1.1, d: 0.42, h: 1.4}}, {label: 'Klimaanlage', size: {w: 0.8, d: 0.3, h: 0.58}}], min: {w: 0.65, d: 0.25, h: 0.5}, max: {w: 1.6, d: 0.8, h: 1.8},
        slots: [caseSlot(painted('#d9d8d2')), slot('dark', 'Öffnungen', 'Openings', painted('#232527')), slot('blades', 'Lüfter', 'Fan', plastic('#4a4d51', 'matt')), slot('grille', 'Gitter', 'Grille', painted('#c9c8c2'))],
        build: s => outdoorUnit(s).parts(),
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.01)).line(linePath([-w * 0.42, d / 2 - 0.03], [w * 0.22, d / 2 - 0.03]), polyPath([[-w * 0.3, 0], [-w * 0.1, -d * 0.2], [-w * 0.1, d * 0.2]]), polyPath([[w * 0.1, 0], [-w * 0.1, -d * 0.2], [-w * 0.1, d * 0.2]])).paths,
        tech: {
            role: 'store', media: ['power', 'heat'], equipment: 'heat-pump', pump: true,
            // behind, low on the side without the fan
            ports: s => [
                port('feed', 'power', [s.w * 0.44, 0.22, -s.d / 2], 'Stromanschluss', 'Power supply'), port('flow', 'heat', [s.w * 0.36, 0.16, -s.d / 2], 'Vorlauf ins Haus', 'Flow to the house'),
                port('return', 'heat', [s.w * 0.26, 0.16, -s.d / 2], 'Rücklauf aus dem Haus', 'Return from the house'),
            ],
        },
    }),
    device({
        id: 'heat-pump-indoor', name: {de: 'Wärmepumpe, Innengerät', en: 'Heat pump, indoor unit'}, keywords: ['wärmepumpe', 'speicher', 'warmwasser', 'heizung', 'boiler'], mount: 'floor', snapBack: true, size: {w: 0.6, d: 0.65, h: 1.9}, min: {w: 0.4, d: 0.35, h: 0.8}, max: {w: 0.9, d: 0.9, h: 2.2},
        slots: [caseSlot(painted('#f1f0ea')), slot('dark', 'Fuge', 'Joint', DARK), screenSlot, ledSlot()],
        build: ({w, d, h}) => {
            const m = new Model(), z = d / 2;
            m.slot('dark').box([0, 0, -0.01], [w - 0.04, 0.06, d - 0.06], {r: 0}).box([0, h * 0.62, 0], [w - 0.006, 0.02, d - 0.012], {r: 0});
            m.slot('case').box([0, 0.05, 0], [w, h * 0.62 - 0.053, d], {r: 0.012}).box([0, h * 0.62 + 0.004, 0], [w, h * 0.38 - 0.004, d], {r: 0.012});
            plate(m, 'dark', 0, h * 0.74, w * 0.42, 0.13, z - 0.002, 0.004, 0.012, 0.001);
            energyScreen(m, 0, h * 0.74 + 0.02, w * 0.36, 0.09, z + 0.0022);
            m.slot('led', {glow: true}).box([0, h * 0.62 + 0.007, z - 0.004], [w * 0.5, 0.004, 0.003], {r: 0});
            return m.parts();
        },
        symbol: wallBox,
        tech: {
            role: 'store', media: ['power', 'heat', 'water'], equipment: 'heat-pump', pump: true, sign: signInFront,
            // all pipes leave through the top, near the wall
            ports: s => ([
                ['source-flow', 'heat', 'Vorlauf vom Außengerät', 'Flow from the outdoor unit'], ['source-return', 'heat', 'Rücklauf zum Außengerät', 'Return to the outdoor unit'], ['cold', 'water', 'Kaltwasser', 'Cold water'], ['hot', 'water', 'Warmwasser', 'Hot water'],
                ['flow', 'heat', 'Heizung Vorlauf', 'Heating flow'], ['return', 'heat', 'Heizung Rücklauf', 'Heating return'], ['feed', 'power', 'Stromanschluss', 'Power supply'],
            ] as const).map(([id, medium, de, en], i) => port(id, medium, [(i - 3) * s.w * 0.135, s.h, -s.d * 0.32], de, en)),
        },
    }),
    ...chargers.map(device),
    ...cameras,
    device({
        id: 'battery', name: {de: 'Stromspeicher', en: 'Battery storage'}, keywords: ['batteriespeicher', 'speicher', 'photovoltaik', 'pv', 'akku', 'battery'], mount: 'floor', snapBack: true, size: {w: 0.6, d: 0.3, h: 1.3}, min: {w: 0.4, d: 0.18, h: 0.5}, max: {w: 1, d: 0.6, h: 2},
        slots: [caseSlot(painted('#f1f0ea')), slot('dark', 'Sockel und Fugen', 'Base and joints', DARK), ledSlot()],
        build: ({w, d, h}) => {
            const m = new Model(), base = 0.05, head = Math.min(0.28, h * 0.3), n = Math.max(1, Math.round((h - base - head) / 0.3)), mh = (h - base - head) / n;
            m.slot('dark').box([0, 0, 0], [w - 0.03, h - 0.02, d - 0.03], {r: 0.004});
            for (let i = 0; i < n; i++) m.slot('case').box([0, base + i * mh, 0], [w, mh - 0.006, d], {r: 0.012});
            m.slot('case').box([0, h - head, 0], [w, head, d], {r: 0.012});
            m.slot('led', {glow: true}).box([0, h - head * 0.5, d / 2 - 0.0006], [w * 0.4, 0.006, 0.0016], {r: 0});
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.01)).line(linePath([-0.05, 0], [0.05, 0]), linePath([0, -0.05], [0, 0.05])).paths,
        tech: {role: 'store', media: ['power'], equipment: 'battery', ports: s => [port('feed', 'power', [s.w * 0.3, s.h, -s.d * 0.3], 'Zum Wechselrichter', 'To the inverter')]},
    }),
    device({
        id: 'inverter', name: {de: 'Wechselrichter', en: 'Inverter'}, keywords: ['wechselrichter', 'photovoltaik', 'pv', 'solar', 'inverter'], elevation: 1.2, size: {w: 0.5, d: 0.2, h: 0.45}, min: {w: 0.25, d: 0.12, h: 0.25}, max: {w: 0.9, d: 0.35, h: 0.9},
        slots: [caseSlot(painted('#f1f0ea')), slot('dark', 'Kühlkörper', 'Heat sink', painted('#4a4d51')), screenSlot, slot('cable', 'Kabel', 'Cables', plain('rubber'))],
        build: ({w, d, h}) => {
            const m = new Model(), foot = 0.05, back = d * 0.35;
            m.slot('dark').slats([0, foot + 0.02, -d / 2 + back / 2], [w - 0.04, h - foot - 0.04, back], Math.round(w / 0.022), 'x', {gap: 0.014, r: 0});
            const z = plate(m, 'case', 0, foot, w, h - foot, -d / 2 + back - 0.005, d - back + 0.004, 0.03, 0.012);
            energyScreen(m, 0, foot + (h - foot) * 0.62, w * 0.3, (h - foot) * 0.16, z - 0.0002);
            for (const x of [-0.3, -0.18, 0.12, 0.3]) m.slot('cable').cylinder([x * w, 0, d * 0.1], 0.0085, foot + 0.01, {edge: 0}).cylinder([x * w, foot - 0.02, d * 0.1], 0.014, 0.022, {seg: 6});
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.01)).line(linePath([-w / 2, d / 2], [w / 2, -d / 2])).paths,
        tech: {
            role: 'pass', media: ['power'], equipment: 'inverter', sign: signInFront,
            // at the glands its cables come out of
            ports: s => [port('pv', 'power', [-0.3 * s.w, 0, s.d * 0.1], 'Solarmodule', 'Solar panels'), port('battery', 'power', [0.12 * s.w, 0, s.d * 0.1], 'Stromspeicher', 'Battery storage'), port('house', 'power', [0.3 * s.w, 0, s.d * 0.1], 'Hausnetz', 'House supply')],
        },
    }),
    device({
        id: 'meter-cabinet', name: {de: 'Zählerschrank', en: 'Meter cabinet'}, keywords: ['zählerschrank', 'sicherungskasten', 'verteiler', 'stromzähler', 'unterverteilung', 'fuse box'], elevation: 0.7, size: {w: 0.8, d: 0.21, h: 1.1}, min: {w: 0.25, d: 0.09, h: 0.3}, max: {w: 1.6, d: 0.3, h: 1.6},
        params: [flag('open', 'Tür offen', 'Door open', false)],
        slots: [caseSlot(painted('#ecebe7')), slot('inside', 'Einbauten', 'Fittings', plastic('#dfded8')), slot('dark', 'Schalter', 'Switches', DARK), screenSlot],
        build: ({w, d, h}, p) => {
            const m = new Model(), c = m.slot('case'), z = d / 2, n = w > 0.5 ? 2 : 1, dw = (w - 0.03) / n;
            if (!p.open) {
                c.box([0, 0, -0.005], [w, h, d - 0.01], {r: 0.004});
                for (let i = 0; i < n; i++) {
                    const x = -w / 2 + 0.015 + dw * (i + 0.5);
                    c.box([x, 0.015, z - 0.008], [dw - 0.004, h - 0.03, 0.012], {r: 0.003});
                    m.slot('dark').cylinder([x + (i ? -1 : 1) * (dw / 2 - 0.035), h * 0.5, z - 0.0026], 0.009, 0.0024, {tilt: -90, edge: 0});
                }
                return m.parts();
            }
            c.box([0, 0, -z + 0.004], [w, h, 0.008], {r: 0});
            for (const s of [-1, 1]) c.box([s * (w / 2 - 0.006), 0, 0], [0.012, h, d], {r: 0.002}).box([0, s < 0 ? 0 : h - 0.012, 0], [w - 0.024, 0.012, d], {r: 0});
            const iz = z - 0.05, inside = m.slot('inside');
            inside.box([0, 0.014, iz - 0.02], [w - 0.028, h - 0.028, 0.012], {r: 0});
            for (let i = 0; i < n; i++) {
                const x = -w / 2 + 0.015 + dw * (i + 0.5);
                if (i === 0 && h > 0.7) {
                    inside.box([x, h * 0.42, iz], [0.17, 0.28, 0.05], {r: 0.008});
                    m.slot('screen').box([x, h * 0.42 + 0.17, iz + 0.026], [0.1, 0.04, 0.001], {r: 0});
                } else for (let r = 0; r < Math.floor((h - 0.1) / 0.15); r++) {
                    const y = 0.07 + r * 0.15, k = Math.floor((dw - 0.05) / 0.018);
                    inside.slats([x, y, iz], [k * 0.018, 0.075, 0.035], k, 'x', {gap: 0.001, r: 0});
                    m.slot('dark').slats([x, y + 0.03, iz + 0.02], [k * 0.018, 0.018, 0.012], k, 'x', {gap: 0.007, r: 0});
                }
            }
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).line(linePath([-w / 2, d / 2], [w / 2, -d / 2])).paths,
        tech: {
            role: 'pass', media: ['power'], equipment: 'meter-cabinet', sign: signInFront,
            // the cable of the street comes from below, those of the house go up: four to a field of 25 cm
            ports: s => {
                const n = Math.max(4, Math.round(s.w / 0.25) * 4);
                return [port('in', 'power', [-s.w * 0.25, 0, -s.d * 0.2], 'Vom Hausanschluss', 'From the service head'), ...Array.from({length: n}, (_, i) => port(`out${i + 1}`, 'power', [((i + 0.5) / n - 0.5) * (s.w - 0.04), s.h, -s.d * 0.2], `Abgang ${i + 1}`, `Outlet ${i + 1}`))];
            },
        },
    }),
    device({
        id: 'robot-vacuum', name: {de: 'Saugroboter', en: 'Robot vacuum'}, keywords: ['saugroboter', 'staubsauger', 'wischroboter', 'vacuum'], mount: 'floor', size: {w: 0.35, d: 0.35, h: 0.1}, ...fixed,
        slots: robotSlots, build: s => robotVacuum(s, false).parts(),
        symbol: ({w}) => new Plan().body(ellipsePath(0, 0, w / 2)).line(ellipsePath(0, -w * 0.15, 0.046)).paths,
    }),
    device({
        id: 'robot-vacuum-dock', name: {de: 'Saugroboter mit Station', en: 'Robot vacuum with dock'}, keywords: ['saugroboter', 'staubsauger', 'wischroboter', 'absaugstation', 'vacuum', 'dock'], mount: 'floor', snapBack: true,
        size: {w: 0.36, d: 0.5, h: 0.42}, min: {w: 0.3, d: 0.42, h: 0.3}, max: {w: 0.5, d: 0.75, h: 0.6}, slots: robotSlots, build: s => robotVacuum(s, true).parts(),
        symbol: ({w, d}) => {
            const r = Math.min(0.175, w / 2 - 0.004);
            return new Plan().body(rectPath(0, -r + 0.01, w, d - 2 * r + 0.02, 0.03), ellipsePath(0, d / 2 - r, r)).line(ellipsePath(0, d / 2 - r * 1.3, 0.046)).paths;
        },
    }),
    device({
        id: 'weather-station', name: {de: 'Wetterstation', en: 'Weather station'}, keywords: ['wetterstation', 'windmesser', 'regenmesser', 'weather', 'sensor'], mount: 'floor', size: {w: 0.36, d: 0.3, h: 2}, min: {w: 0.3, d: 0.26, h: 0.6}, max: {w: 0.5, d: 0.45, h: 4},
        slots: [caseSlot(), slot('pole', 'Mast', 'Pole', metal('galvanised')), slot('dark', 'Dunkle Teile', 'Dark parts', DARK)],
        build: ({w, d, h}) => {
            const m = new Model(), c = m.slot('case'), y = h - 0.24;
            m.slot('pole').cylinder([0, 0, 0], 0.016, y).cylinder([0, 0, 0], 0.07, 0.008, {edge: 0.002});
            c.bar([[-w / 2 + 0.05, y, 0], [w / 2 - 0.05, y, 0]], 0.028, 0.024, {r: 0.005});
            // anemometer on the left, rain gauge on the right, radiation shield below
            const ax = -w / 2 + 0.073;
            c.cylinder([ax, y, 0], 0.012, 0.18);
            for (let i = 0; i < 3; i++) {
                const a = (60 + i * 120) * Math.PI / 180, q: V3 = [ax + Math.cos(a) * 0.052, h - 0.05, Math.sin(a) * 0.052];
                m.slot('dark').tube([[ax, h - 0.03, 0], [q[0], h - 0.03, q[2]]], 0.003).sphere([q[0], h - 0.05, q[2]], 0.02, {seg: 12});
            }
            m.slot('dark').cylinder([ax, y + 0.18, 0], 0.01, 0.06);
            c.lathe([w / 2 - 0.06, y, 0], [[0, 0], [0.045, 0], [0.056, 0.03], [0.058, 0.12], [0.052, 0.12], [0.02, 0.07], [0, 0.065]], {seg: 28});
            for (let i = 0; i < 6; i++) c.lathe([0, y - 0.13 + i * 0.018, 0.06], [[0.02, 0.008], [0.046, 0], [0.047, 0.003], [0.022, 0.013]], {seg: 24});
            c.box([0, y - 0.03, 0.04], [0.02, 0.03, 0.08], {r: 0.003});
            c.box([0, y - 0.02, -d / 4], [0.012, 0.012, d / 2 - 0.02], {r: 0.002});
            m.slot('dark').extrude([0, y + 0.012, -d / 2 + 0.05], [[-0.05, -0.02], [0.05, -0.035], [0.05, 0.05], [-0.02, 0.03]], 0.003, {axis: 'x'});
            c.bar([[0, y, 0.09], [0, y, d / 2]], 0.01);
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().line(linePath([-w / 2, 0], [w / 2, 0]), linePath([0, -d / 2], [0, d / 2])).body(ellipsePath(0, 0, 0.05)).paths,
    }),
];
