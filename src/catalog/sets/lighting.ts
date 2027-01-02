// Lamps. `light()` says where the light leaves them; power 1 is an ordinary room lamp.
import type {Finish} from '../../model/types.ts';
import {MeshBuilder, norm3} from '../../geom/mesh.ts';
import type {V3} from '../../geom/mesh.ts';
import type {ItemSize, ItemType, SlotSpec} from '../types.ts';
import {Model, Plan, ellipsePath, linePath, metal, plastic, rectOutline, rectPath, roundPath, wood} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import {board, choice, flag, inset, split} from '../kit/cabinet.ts';
import type {Span} from '../kit/cabinet.ts';

const slot = (id: string, de: string, en: string, finish: Finish): SlotSpec => ({id, label: {de, en}, finish});
const body = (f: Finish = metal('black')) => slot('body', 'Gestell', 'Body', f);
const shade = (f: Finish) => slot('shade', 'Schirm', 'Shade', f);
const bulb = slot('bulb', 'Leuchtmittel', 'Bulb', plastic('#fff3dc'));
const cable = slot('cable', 'Kabel', 'Cable', plastic('#1f1f20', 'matt'));
const WARM = '#ffe2b8', NEUTRAL = '#fff1dd';
type Light = ReturnType<NonNullable<ItemType['light']>>;
const point = (x: number, y: number, z: number, power = 1, color = WARM): Light[number] => ({position: [x, y, z], kind: 'point', power, color});
const spot = (x: number, y: number, z: number, power = 0.5, color = NEUTRAL): Light[number] => ({position: [x, y, z], kind: 'spot', power, color});
const base = {category: 'lighting'} as const;
const ceiling = {...base, mount: 'ceiling'} as const;
const onWall = {...base, mount: 'wall', snapBack: true, staysUp: true} as const;
const standing = {...base, mount: 'floor'} as const;
/** the usual sign: a circle with a cross */
const lampSymbol = ({w, d}: ItemSize, dash = false) => {
    const s = new Plan(), rx = w / 2, ry = d / 2, c = Math.SQRT1_2, e = ellipsePath(0, 0, rx, ry);
    (dash ? s.dash(e) : s.body(e)).line(linePath([-rx * c, -ry * c], [rx * c, ry * c]), linePath([rx * c, -ry * c], [-rx * c, ry * c]));
    return s.paths;
};
const glowing = (m: Model, id = 'bulb') => m.slot(id, {glow: true});

/* ---------- ceiling ---------- */

const ceilingDisc: ItemType = {
    ...ceiling, id: 'lamp-ceiling', name: {de: 'Deckenleuchte', en: 'Ceiling light'}, keywords: ['lampe', 'licht', 'deckenlampe', 'led', 'plafoniere', 'ceiling'],
    size: {w: 0.4, d: 0.4, h: 0.08}, sizes: [0.3, 0.4, 0.5, 0.6].map(w => ({label: `Ø ${w * 100} cm`, size: {w, d: w, h: 0.08}})), min: {w: 0.15, d: 0.15, h: 0.04}, max: {w: 1.2, d: 1.2, h: 0.2},
    params: [choice('shape', 'Form', 'Shape', {round: ['Rund', 'Round'], square: ['Eckig', 'Square']})],
    slots: [body(metal('white')), slot('shade', 'Abdeckung', 'Diffuser', {material: 'glass-frosted', color: '#fff6e6'})],
    build({w, d, h}, p) {
        const m = new Model(), rim = h * 0.35;
        if (p.shape === 'square') {
            m.slot('body').slab([0, h - rim, 0], [w, rim, d], {corner: 0.02});
            m.slot('shade', {glow: true}).slab([0, 0, 0], [w - 0.03, h - rim, d - 0.03], {corner: 0.03, r: Math.min(0.012, h * 0.3)});
        } else {
            const k = d / w, r = w / 2 - 0.012;
            m.slot('body').cylinder([0, h - rim, 0], w / 2, rim, {squash: k});
            m.slot('shade', {glow: true}).lathe([0, 0, 0], [[0, 0], [r * 0.6, h * 0.05], [r * 0.9, h * 0.22], [r, h * 0.5], [r, h - rim]], {seg: 40, squash: k, crease: 60});
        }
        return m.parts();
    },
    symbol: size => lampSymbol(size), light: () => [point(0, -0.06, 0, 1, NEUTRAL)],
};
const panel: ItemType = {
    ...ceiling, id: 'lamp-panel', name: {de: 'LED-Panel', en: 'LED panel'}, keywords: ['lampe', 'büro', 'küche', 'led', 'panel', 'office'],
    size: {w: 1.2, d: 0.3, h: 0.045}, sizes: ([[0.6, 0.6], [1.2, 0.3], [1.2, 0.6]] as Span[]).map(([w, d]) => ({label: `${w * 100} × ${d * 100}`, size: {w, d, h: 0.045}})), min: {w: 0.2, d: 0.1, h: 0.015}, max: {w: 2.4, d: 1.2, h: 0.12},
    slots: [body(metal('white')), slot('shade', 'Leuchtfläche', 'Diffuser', {material: 'glass-frosted', color: '#fffaf0'})],
    build({w, d, h}) {
        const m = new Model(), hole = rectOutline(w - 0.024, d - 0.024);
        m.slot('body').extrude([0, 0, 0], rectOutline(w, d), h, {holes: [hole], r: 0.001});
        m.slot('shade', {glow: true}).box([0, 0.004, 0], [w - 0.024, h - 0.005, d - 0.024], {r: 0});
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).line(linePath([-w / 2, -d / 2], [w / 2, d / 2]), linePath([w / 2, -d / 2], [-w / 2, d / 2])).paths,
    light: ({w}) => (w > 0.9 ? [point(-w / 4, -0.05, 0, 0.6, NEUTRAL), point(w / 4, -0.05, 0, 0.6, NEUTRAL)] : [point(0, -0.05, 0, 1.1, NEUTRAL)]),
};

const SHADES = {dome: ['Kuppel', 'Dome'], cone: ['Kegel', 'Cone'], drum: ['Zylinder', 'Drum'], globe: ['Glaskugel', 'Globe'], wide: ['Flacher Schirm', 'Wide'], basket: ['Geflecht', 'Woven'], paper: ['Papierkugel', 'Paper globe'], bulb: ['Glühlampe', 'Bare bulb']} as Record<string, [string, string]>;
/** A pendant's shade filling w × w × sh from `y` up; returns nothing, hangs its bulb inside. */
function hang(m: Model, kind: string, x: number, z: number, y: number, w: number, sh: number, seg = 40): void {
    const r = w / 2, s = m.slot('shade'), at: [number, number, number] = [x, y, z], t = 0.003;
    const shell = (pts: P2[]) => s.lathe(at, [...pts, ...pts.map(([a, b]): P2 => [Math.max(0, a - t), b]).reverse()], {seg, crease: 30});
    if (kind === 'globe') glowing(m).lathe(at, Array.from({length: 13}, (_, i): P2 => [r * Math.sin(Math.PI * i / 12), sh / 2 * (1 - Math.cos(Math.PI * i / 12))]), {seg: Math.min(32, seg), crease: 60});
    else if (kind === 'paper') {
        // paper on hoops: the outline swells a little between one and the next
        const n = seg < 30 ? 14 : 30, open = 0.14;
        glowing(m).lathe(at, Array.from({length: n + 1}, (_, i): P2 => {
            const a = Math.PI * (open + (1 - 2 * open) * i / n), k = i % 2 ? 1 : 0.985;
            return [r * Math.sin(a) * k, sh / 2 * (1 - Math.cos(a) / Math.cos(Math.PI * open))];
        }), {seg: Math.min(32, seg), crease: 20});
        return;
    } else if (kind === 'bulb') {
        glowing(m).lathe(at, [[0, 0], [r * 0.6, sh * 0.06], [r * 0.95, sh * 0.25], [r, sh * 0.38], [r * 0.85, sh * 0.55], [r * 0.45, sh * 0.8], [r * 0.4, sh]], {seg: 24, crease: 60});
        m.slot('body').cylinder([x, y + sh * 0.92, z], r * 0.5, sh * 0.35);
        return;
    } else if (kind === 'cone') shell([[r, 0], [r * 0.24, sh]]);
    else if (kind === 'drum') shell([[r, 0], [r, sh]]);
    else if (kind === 'wide') shell([[r, 0], [r * 0.98, sh * 0.12], [r * 0.3, sh * 0.72], [r * 0.16, sh]]);
    else if (kind === 'basket') {
        // rings on ribs
        const prof = (v: number) => r * Math.pow(Math.sin(Math.PI * (0.24 + 0.66 * (1 - v))), 0.7);
        const rings = seg < 30 ? 7 : 13, sides = seg < 30 ? 14 : 24;
        for (let i = 0; i <= rings; i++) {
            const v = i / rings, q = prof(v);
            s.tube(Array.from({length: sides}, (_, k) => [x + q * Math.cos(k * 2 * Math.PI / sides), y + 0.006 + v * (sh - 0.012), z + q * Math.sin(k * 2 * Math.PI / sides)]), 0.0055, {closed: true, sides: 4});
        }
        for (let k = 0; k < 10; k++) s.tube(Array.from({length: 7}, (_, i) => [x + prof(i / 6) * Math.cos(k * Math.PI / 5), y + 0.006 + i / 6 * (sh - 0.012), z + prof(i / 6) * Math.sin(k * Math.PI / 5)]), 0.003, {sides: 4});
    } else shell(Array.from({length: 9}, (_, i): P2 => [r * Math.cos(Math.PI / 2 * i / 9), sh * Math.sin(Math.PI / 2 * i / 9)]).concat([[r * 0.1, sh]]));
    const bh = Math.min(0.1, sh * 0.6);
    if (kind !== 'globe') glowing(m).sphere([x, y + Math.max(0.006, sh * 0.4 - bh / 2), z], bh / 2, {seg: seg < 30 ? 10 : 14});
    m.slot('body').cylinder([x, y + sh - 0.006, z], Math.min(0.025, r * 0.3), 0.05);
    if (kind === 'drum' || kind === 'basket') {
        for (const a of [0, 90]) m.slot('body').box([x, y + sh - 0.005, z], [r * 2 * (kind === 'drum' ? 0.99 : 0.74), 0.003, 0.004], {r: 0, turn: a});
        m.slot('body').cylinder([x, y + sh * 0.4, z], 0.012, sh * 0.6);
    }
}
const pendant: ItemType = {
    ...ceiling, id: 'lamp-pendant', flatpack: true, name: {de: 'Pendelleuchte', en: 'Pendant light'}, keywords: ['lampe', 'hängelampe', 'esstisch', 'pendelleuchte', 'papierlampe', 'reispapier', 'bambus', 'pendant'],
    size: {w: 0.45, d: 0.45, h: 1.1}, sizes: ([['paper', 'Papierkugel', 'paper globe', 0.45], ['paper', 'Papierkugel', 'paper globe', 0.6], ['basket', 'Geflecht', 'woven', 0.27], ['basket', 'Geflecht', 'woven', 0.5], ['dome', 'Kuppel', 'dome', 0.45]] as const)
        .map(([shape, de, en, w]) => ({label: {de: `${de}, ⌀ ${Math.round(w * 100)}`, en: `${en[0]!.toUpperCase()}${en.slice(1)}, ⌀ ${Math.round(w * 100)}`}, size: {w, d: w, h: 1.1}, params: {shape}})),
    min: {w: 0.08, d: 0.08, h: 0.25}, max: {w: 1.2, d: 1.2, h: 3}, params: [choice('shape', 'Schirm', 'Shade', SHADES)],
    slots: [shade(metal('black')), body(metal('brass')), cable, bulb],
    build({w, h}, p) {
        const m = new Model(), kind = String(p.shape), k = kind === 'globe' ? 1 : kind === 'paper' ? 0.92 : kind === 'wide' ? 0.36 : kind === 'cone' ? 0.8 : kind === 'bulb' ? 1.4 : kind === 'basket' ? 0.72 : 0.56, sh = Math.min(w * k, h - 0.12);
        hang(m, kind, 0, 0, 0, w, sh);
        m.slot('cable').cylinder([0, sh, 0], 0.003, h - sh - 0.02);
        m.slot('body').cylinder([0, h - 0.028, 0], Math.min(0.05, w / 2), 0.028);
        return m.parts();
    },
    symbol: size => lampSymbol(size), light: ({w}) => [point(0, Math.min(0.12, w * 0.15), 0, 1)],
};
const pendantRow: ItemType = {
    ...ceiling, id: 'lamp-pendant-row', name: {de: 'Pendelleuchte mehrflammig', en: 'Pendant bar'}, keywords: ['lampe', 'esstisch', 'hängelampe', 'kücheninsel', 'pendant'],
    size: {w: 1.1, d: 0.22, h: 1.1}, min: {w: 0.5, d: 0.1, h: 0.4}, max: {w: 2.6, d: 0.5, h: 3},
    params: [{id: 'count', label: {de: 'Leuchten', en: 'Lamps'}, type: 'number', default: 3, min: 2, max: 6, step: 1}, choice('shape', 'Schirm', 'Shade', SHADES, 'dome')],
    slots: [shade(metal('black')), body(metal('black')), cable, bulb],
    build({w, d, h}, p) {
        const m = new Model(), n = Math.round(Number(p.count)), dia = Math.min(d, w / n * 0.94), kind = String(p.shape), sh = Math.min(dia * (kind === 'globe' ? 1 : kind === 'bulb' ? 1.4 : 0.7), h - 0.12);
        for (let i = 0; i < n; i++) {
            const x = -w / 2 + dia / 2 + i * (w - dia) / (n - 1);
            hang(m, kind, x, 0, 0, dia, sh, n > 3 ? 16 : 24);
            m.slot('cable').cylinder([x, sh, 0], 0.003, h - sh - 0.02, {seg: 6});
        }
        m.slot('body').box([0, h - 0.03, 0], [w - dia * 0.6, 0.03, 0.06], {r: 0.004});
        // the depth is that of the widest shade, also when many of them have to be narrower
        if (dia < d - 0.02) m.slot('body').box([0, h - 0.012, 0], [0.12, 0.012, d], {r: 0.002});
        return m.parts();
    },
    symbol: ({w, d}, p) => {
        const n = Math.round(Number(p.count)), dia = Math.min(d, w / n * 0.94), s = new Plan().line(linePath([-w / 2 + dia / 2, 0], [w / 2 - dia / 2, 0]));
        for (let i = 0; i < n; i++) s.body(ellipsePath(-w / 2 + dia / 2 + i * (w - dia) / (n - 1), 0, dia / 2));
        return s.paths;
    },
    light: ({w, d}, p) => {
        const n = Math.round(Number(p?.['count'] ?? 3)), dia = Math.min(d, w / n * 0.94);
        return Array.from({length: n}, (_, i) => point((i / (n - 1) - 0.5) * (w - dia), 0.03, 0, 1.2 / n));
    },
};
const ring: ItemType = {
    ...ceiling, id: 'lamp-ring', name: {de: 'LED-Ringleuchte', en: 'LED ring'}, keywords: ['lampe', 'ring', 'led', 'esstisch', 'modern', 'kronleuchter'],
    size: {w: 0.8, d: 0.8, h: 1.1}, min: {w: 0.3, d: 0.3, h: 0.3}, max: {w: 1.6, d: 1.6, h: 3}, params: [flag('double', 'Zwei Ringe', 'Two rings')],
    slots: [body(metal('brass')), slot('shade', 'Lichtband', 'Light band', plastic('#fff3dc')), cable],
    build({w, d, h}, p) {
        const m = new Model(), one = (r: number, y: number) => {
            const o = (q: number): P2[] => Array.from({length: 56}, (_, i): P2 => [q * Math.cos(i * Math.PI / 28), q * d / w * Math.sin(i * Math.PI / 28)]);
            m.slot('body').extrude([0, y + 0.004, 0], o(r), 0.036, {holes: [o(r - 0.022)], r: 0.002});
            m.slot('shade', {glow: true}).extrude([0, y, 0], o(r - 0.004), 0.005, {holes: [o(r - 0.018)]});
            for (let i = 0; i < 3; i++) {
                const a = i * Math.PI * 2 / 3 + 0.5;
                m.slot('cable').tube([[(r - 0.011) * Math.cos(a), y + 0.038, (r - 0.011) * d / w * Math.sin(a)], [0.03 * Math.cos(a), h - 0.02, 0.03 * Math.sin(a)]], 0.0012, {sides: 4});
            }
        };
        one(w / 2, 0);
        if (p.double) one(w * 0.32, Math.min(0.22, h * 0.3));
        m.slot('body').cylinder([0, h - 0.03, 0], 0.07, 0.03);
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(ellipsePath(0, 0, w / 2, d / 2)).soft(ellipsePath(0, 0, w / 2 - 0.03, d / 2 - 0.03)).paths,
    light: () => [point(0, -0.03, 0, 1.2)],
};
const chandelier: ItemType = {
    ...ceiling, id: 'lamp-chandelier', name: {de: 'Kronleuchter', en: 'Chandelier'}, keywords: ['lampe', 'lüster', 'wohnzimmer', 'chandelier', 'sputnik'],
    size: {w: 0.75, d: 0.75, h: 0.9}, min: {w: 0.4, d: 0.4, h: 0.4}, max: {w: 1.4, d: 1.4, h: 2.5}, slots: [body(metal('brass')), slot('bulb', 'Glaskugeln', 'Globes', {material: 'glass-frosted', color: '#fff3dc'})],
    build({w, d, h}) {
        const m = new Model(), s = m.slot('body'), r = Math.min(0.055, w * 0.09), y = Math.min(0.2, h * 0.25), n = 8;
        s.cylinder([0, y - 0.04, 0], 0.022, h - y + 0.04 - 0.02).cylinder([0, h - 0.028, 0], 0.06, 0.028).sphere([0, y - 0.05, 0], 0.04);
        for (let i = 0; i < n; i++) {
            const a = i * 2 * Math.PI / n, [c, q] = [Math.cos(a), Math.sin(a) * d / w], arm = w / 2 - r, up = i % 2 ? r : 0;
            s.tube(roundPath([[0.02 * c, y, 0.02 * q], [arm * c * 0.6, y - 0.05 + up, arm * q * 0.6], [arm * c, y + up, arm * q]], 0.06), 0.006).cylinder([arm * c, y - 0.01 + up, arm * q], 0.018, 0.03);
            glowing(m).sphere([arm * c, y + 0.018 + up, arm * q], r, {seg: 16});
        }
        s.cylinder([0, 0, 0], 0.012, y);
        return m.parts();
    },
    symbol: ({w, d}) => {
        const s = new Plan().body(ellipsePath(0, 0, 0.05));
        for (let i = 0; i < 8; i++) {
            const a = i * Math.PI / 4, r = Math.min(0.055, w * 0.09), x = (w / 2 - r) * Math.cos(a), y = (d / 2 - r) * Math.sin(a);
            s.line(linePath([0, 0], [x, y])).body(ellipsePath(x, y, r));
        }
        return s.paths;
    },
    light: ({h}) => [point(0, Math.min(0.2, h * 0.25) - 0.1, 0, 1.4)],
};
const downlight: ItemType = {
    ...ceiling, id: 'lamp-downlight', name: {de: 'Einbaustrahler', en: 'Recessed spot'}, keywords: ['lampe', 'spot', 'einbauspot', 'downlight', 'badlampe'],
    size: {w: 0.085, d: 0.085, h: 0.012}, min: {w: 0.05, d: 0.05, h: 0.004}, max: {w: 0.25, d: 0.25, h: 0.1}, slots: [body(metal('white')), bulb],
    build({w, d, h}) {
        const m = new Model(), r = w / 2, t = Math.min(0.004, h * 0.4);
        m.slot('body').lathe([0, 0, 0], [[r * 0.7, t], [r * 0.74, 0], [r * 0.97, 0], [r, t], [r, h], [0, h]], {seg: 32, squash: d / w});
        glowing(m).cylinder([0, t * 0.6, 0], r * 0.72, h - t, {seg: 28, edge: 0, squash: d / w});
        return m.parts();
    },
    symbol: size => lampSymbol(size), light: () => [spot(0, -0.01, 0, 0.45)],
};
const spots: ItemType = {
    ...ceiling, id: 'lamp-spots', name: {de: 'Strahlerschiene', en: 'Spotlight bar'}, keywords: ['lampe', 'spot', 'strahler', 'schienensystem', 'track', 'spotlight'],
    size: {w: 0.9, d: 0.12, h: 0.17}, min: {w: 0.25, d: 0.08, h: 0.1}, max: {w: 3, d: 0.2, h: 0.35},
    params: [{id: 'count', label: {de: 'Strahler', en: 'Spots'}, type: 'number', default: 3, min: 1, max: 8, step: 1}], slots: [body(metal('black')), bulb],
    build({w, d, h}, p) {
        const m = new Model(), s = m.slot('body'), n = Math.round(Number(p.count)), r = Math.min(0.032, w / n * 0.3, d * 0.3), l = Math.min(0.11, h * 0.68);
        board(s, [-w / 2, w / 2], [h - 0.022, h], [-0.018, 0.018], 0.002);
        split([-w / 2, w / 2], n).forEach((q, i) => {
            const x = (q[0] + q[1]) / 2, y = h - 0.022 - Math.min(0.045, h * 0.25);
            s.cylinder([x, y, 0], 0.007, h - 0.022 - y);
            // they look in turn to the front and to the back
            m.group({at: [x, y, 0], turn: i % 2 ? 150 : -20, tilt: 28}, () => {
                s.lathe([0, -l * 0.8, 0], [[r - 0.003, 0.008], [r - 0.002, 0], [r, 0], [r, l * 0.9], [r * 0.8, l], [0, l]], {seg: 22});
                glowing(m).cylinder([0, -l * 0.8 + 0.006, 0], r - 0.003, 0.004, {seg: 20, edge: 0});
            });
        });
        const z = Math.max(0.018, d / 2);
        s.box([0, h - 0.008, 0], [0.1, 0.008, z * 2], {r: 0.001});
        // the lowest point of the swivelling range
        s.cylinder([0, 0, 0], 0.0025, h - 0.03, {seg: 6, edge: 0});
        return m.parts();
    },
    symbol: ({w}, p) => {
        const s = new Plan().body(rectPath(0, 0, w, 0.036));
        for (const q of split([-w / 2, w / 2], Math.round(Number(p.count)))) s.body(ellipsePath((q[0] + q[1]) / 2, 0, 0.035));
        return s.paths;
    },
    light: ({w}) => [-1, 0, 1].map(q => spot(q * w / 3, 0, 0.02, 0.4)),
};
const fan: ItemType = {
    ...ceiling, id: 'ceiling-fan', name: {de: 'Deckenventilator mit Licht', en: 'Ceiling fan with light'}, keywords: ['ventilator', 'deckenventilator', 'lampe', 'fan'],
    size: {w: 1.32, d: 1.32, h: 0.38}, min: {w: 0.8, d: 0.8, h: 0.25}, max: {w: 1.8, d: 1.8, h: 1}, slots: [body(metal('white')), slot('blades', 'Flügel', 'Blades', wood('walnut')), bulb],
    build({w, d, h}) {
        const m = new Model(), s = m.slot('body'), y = 0.1, r = w / 2, k = d / w;
        s.cylinder([0, y - 0.02, 0], 0.11, 0.1, {seg: 36, edge: 0.02}).cylinder([0, y + 0.07, 0], 0.014, h - y - 0.07).lathe([0, h - 0.05, 0], [[0.02, 0], [0.065, 0.05], [0, 0.05]], {seg: 28});
        glowing(m).lathe([0, 0, 0], [[0, 0], [0.06, 0.012], [0.095, 0.045], [0.1, y - 0.02]], {seg: 28, crease: 60});
        for (let i = 0; i < 4; i++) {
            const a = 90 * i, len = (i % 2 ? r * k : r) - 0.13;
            m.group({turn: a}, () => {
                s.box([0.13, y + 0.02, 0], [0.12, 0.006, 0.04]);
                m.slot('blades').extrude([0.13 + len / 2, y + 0.027, 0], [[-len / 2, -0.045], [len / 2 - 0.03, -0.07], [len / 2, -0.05], [len / 2, 0.05], [len / 2 - 0.03, 0.07], [-len / 2, 0.045]], 0.007, {r: 0.002});
            });
        }
        return m.parts();
    },
    symbol: ({w, d}) => {
        const s = new Plan().dash(ellipsePath(0, 0, w / 2, d / 2)).body(ellipsePath(0, 0, 0.11));
        return s.line(rectPath(w / 4 + 0.05, 0, w / 2 - 0.1, 0.12, 0.02), rectPath(-w / 4 - 0.05, 0, w / 2 - 0.1, 0.12, 0.02), rectPath(0, d / 4 + 0.05, 0.12, d / 2 - 0.1, 0.02), rectPath(0, -d / 4 - 0.05, 0.12, d / 2 - 0.1, 0.02)).paths;
    },
    light: () => [point(0, -0.06, 0, 0.9)],
};

/* ---------- wall ---------- */

const wallLamp: ItemType = {
    ...onWall, id: 'lamp-wall', name: {de: 'Wandleuchte', en: 'Wall light'}, keywords: ['lampe', 'wandlampe', 'flur', 'sconce', 'wall'], elevation: 1.7,
    size: {w: 0.12, d: 0.14, h: 0.2}, min: {w: 0.06, d: 0.06, h: 0.08}, max: {w: 0.6, d: 0.35, h: 0.8},
    params: [choice('shape', 'Form', 'Shape', {updown: ['Licht nach oben und unten', 'Up and down'], globe: ['Glaskugel', 'Globe'], shade: ['Stoffschirm', 'Fabric shade']})],
    slots: [body(metal('white')), slot('shade', 'Schirm', 'Shade', {material: 'fabric', color: '#efe6d4'}), bulb],
    build({w, d, h}, p) {
        const m = new Model(), s = m.slot('body');
        if (p.shape === 'updown') {
            const o = rectOutline(w, d - 0.012, 0.004, 1), i = rectOutline(w - 0.012, d - 0.024, 0.002, 1);
            s.extrude([0, 0, 0.006], o, h, {holes: [i], r: 0.001}).box([0, h * 0.25, -d / 2 + 0.006], [w * 0.7, h * 0.5, 0.012]).extrude([0, h * 0.3, 0.006], i, h * 0.4);
            for (const y of [h * 0.3 - 0.006, h * 0.7]) glowing(m).box([0, y, 0.006], [w * 0.6, 0.006, (d - 0.02) * 0.6], {r: 0});
            return m.parts();
        }
        const r = Math.min(w / 2, d * 0.42, h * 0.42), z = d / 2 - r;
        s.cylinder([0, h * 0.3, -d / 2], Math.min(0.045, w * 0.45), 0.014, {tilt: -90}).tube(roundPath([[0, h * 0.3, -d / 2 + 0.01], [0, h * 0.3, z], [0, h * 0.42, z]], 0.02), 0.007);
        s.cylinder([0, 0, z], 0.008, h * 0.42);
        if (p.shape === 'globe') {
            glowing(m).sphere([0, h - 2 * r, z], r, {seg: 24});
            s.cylinder([0, h - 2 * r - 0.008, z], Math.min(0.03, r * 0.5), 0.02);
            if (r < w / 2 - 0.01) s.box([0, h * 0.28, -d / 2 + 0.005], [w, h * 0.06, 0.01]);
        } else {
            m.slot('shade').shade([0, h * 0.42, z], Math.min(w / 2, d / 2 - 0.004), Math.min(w / 2, d / 2 - 0.004) * 0.72, h * 0.58);
            glowing(m).sphere([0, h * 0.5, z], Math.min(0.022, r * 0.5), {seg: 12});
            if (d < w - 0.01) s.box([0, h * 0.28, -d / 2 + 0.005], [w, h * 0.06, 0.01]);
        }
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.01)).line(linePath([-w / 2, -d / 2], [w / 2, d / 2]), linePath([w / 2, -d / 2], [-w / 2, d / 2])).paths,
    light: ({d, h}) => [spot(0, -0.01, 0.006, 0.35, WARM), point(0, h + 0.05, d / 2, 0.35)],
};
const strip: ItemType = {
    ...onWall, id: 'led-strip', name: {de: 'LED-Streifen', en: 'LED strip'}, keywords: ['led', 'stripe', 'lichtband', 'indirekt', 'profil', 'strip'], elevation: 2.2,
    size: {w: 2, d: 0.018, h: 0.014}, min: {w: 0.1, d: 0.01, h: 0.006}, max: {w: 12, d: 0.05, h: 0.05}, resize: {w: true, d: false, h: false}, slots: [body(metal('aluminium')), slot('shade', 'Lichtband', 'Light band', plastic('#fff3dc'))],
    build({w, d, h}) {
        const m = new Model();
        board(m.slot('body'), [-w / 2, w / 2], [0, h], [-d / 2, d / 2 - 0.004], 0.0005);
        board(glowing(m, 'shade'), inset([-w / 2, w / 2], 0.002), [0.002, h - 0.002], [d / 2 - 0.004, d / 2]);
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).paths,
    // one source a metre or so, so that a long strip lights its whole length
    light: ({w, d}) => split([-w / 2, w / 2], Math.min(6, Math.max(1, Math.round(w / 1.2)))).map(q => point((q[0] + q[1]) / 2, 0, d / 2 + 0.06, 0.25)),
};
const outdoorWall: ItemType = {
    ...onWall, id: 'lamp-outdoor-wall', name: {de: 'Außenwandleuchte', en: 'Outdoor wall light'}, keywords: ['außenlampe', 'haustür', 'terrasse', 'bewegungsmelder', 'outdoor'], elevation: 1.8,
    size: {w: 0.16, d: 0.18, h: 0.3}, min: {w: 0.08, d: 0.08, h: 0.12}, max: {w: 0.3, d: 0.35, h: 0.6}, params: [flag('sensor', 'Bewegungsmelder', 'Motion sensor')], slots: [body({material: 'metal-painted', color: '#3c3f42'}), {...bulb, finish: {material: 'glass-frosted', color: '#fff3dc'}}],
    build({w, d, h}, p) {
        const m = new Model(), s = m.slot('body'), r = Math.min(w / 2, d / 2 - 0.02), z = d / 2 - r;
        s.box([0, h * 0.1, -d / 2 + 0.009], [w * 0.62, h * 0.8, 0.018]).box([0, h - 0.05, (-d / 2 + z) / 2], [0.03, 0.026, z + d / 2 - 0.01]);
        // a lantern: a lid, four posts, frosted glass
        s.cylinder([0, h - 0.022, z], r, 0.022, {seg: 32}).cylinder([0, 0, z], r * 0.94, 0.02, {seg: 32});
        glowing(m).cylinder([0, 0.02, z], r * 0.78, h - 0.042, {seg: 28, edge: 0});
        for (let i = 0; i < 4; i++) s.cylinder([r * 0.86 * Math.cos(Math.PI / 4 + i * Math.PI / 2), 0.015, z + r * 0.86 * Math.sin(Math.PI / 4 + i * Math.PI / 2)], 0.004, h - 0.035);
        if (r < w / 2 - 0.01) s.box([0, h * 0.4, -d / 2 + 0.005], [w, h * 0.2, 0.01]);
        if (p.sensor) s.sphere([0, h * 0.1 - 0.012, -d / 2 + 0.022], 0.02, {seg: 14});
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, -d / 2 + 0.01, w * 0.62, 0.02), ellipsePath(0, 0.02, w / 2)).paths,
    light: ({d, h}) => [point(0, h / 2, d / 2 + 0.04, 0.8)],
};
const bollard: ItemType = {
    ...standing, id: 'lamp-bollard', name: {de: 'Wegeleuchte', en: 'Path light'}, keywords: ['außenlampe', 'garten', 'pollerleuchte', 'weg', 'bollard', 'garden'],
    size: {w: 0.12, d: 0.12, h: 0.65}, min: {w: 0.05, d: 0.05, h: 0.25}, max: {w: 0.3, d: 0.3, h: 1.2}, slots: [body({material: 'metal-painted', color: '#3c3f42'}), {...bulb, finish: {material: 'glass-frosted', color: '#fff3dc'}}],
    build({w, d, h}) {
        const m = new Model(), s = m.slot('body'), r = w / 2, k = d / w, g = Math.min(0.12, h * 0.25);
        s.cylinder([0, 0, 0], r, 0.012, {seg: 28, squash: k}).cylinder([0, 0.01, 0], r * 0.8, h - g - 0.03, {seg: 28, squash: k}).cylinder([0, h - 0.022, 0], r * 0.84, 0.022, {seg: 28, squash: k});
        glowing(m).cylinder([0, h - g - 0.022, 0], r * 0.7, g + 0.002, {seg: 24, edge: 0, squash: k});
        for (let i = 1; i < 4; i++) s.cylinder([0, h - g - 0.022 + g * i / 4 - 0.002, 0], r * 0.8, 0.004, {seg: 24, edge: 0, squash: k});
        return m.parts();
    },
    symbol: size => lampSymbol(size), light: ({h}) => [point(0, h + 0.04, 0, 0.5)],
};

/* ---------- standing ---------- */

const textile = shade({material: 'fabric', color: '#efe7d8'});
const floorLamp: ItemType = {
    ...standing, id: 'lamp-floor', name: {de: 'Stehleuchte', en: 'Floor lamp'}, keywords: ['lampe', 'stehlampe', 'wohnzimmer', 'dreibein', 'tripod', 'floor lamp'],
    size: {w: 0.45, d: 0.45, h: 1.55}, min: {w: 0.25, d: 0.25, h: 0.9}, max: {w: 0.8, d: 0.8, h: 2.1}, params: [choice('stand', 'Fuß', 'Stand', {disc: ['Teller', 'Disc'], tripod: ['Dreibein', 'Tripod']})],
    slots: [textile, body(metal('black')), slot('legs', 'Beine', 'Legs', wood('oak')), bulb],
    build({w, d, h}, p) {
        const m = new Model(), s = m.slot('body'), r = Math.min(w, d) / 2, sh = Math.min(0.32, h * 0.24), y = h - sh;
        m.slot('shade', {doubleSided: true}).shade([0, y, 0], r, r * 0.82, sh);
        glowing(m).sphere([0, y + sh * 0.3, 0], 0.035, {seg: 14});
        for (const a of [0, 90]) s.box([0, h - 0.02, 0], [r * 1.66, 0.003, 0.004], {r: 0, turn: a});
        if (p.stand === 'tripod') {
            for (let i = 0; i < 3; i++) {
                const a = Math.PI / 2 + i * 2 * Math.PI / 3, q = r * 0.96;
                m.slot('legs').leg([0.03 * Math.cos(a), y - 0.04, 0.03 * Math.sin(a)], [q * Math.cos(a), 0, q * Math.sin(a)], 0.014, 0.011);
            }
            s.cylinder([0, y - 0.07, 0], 0.045, 0.035).cylinder([0, y - 0.04, 0], 0.009, sh + 0.02);
        } else s.cylinder([0, 0, 0], Math.min(0.15, r * 0.75), 0.018, {seg: 36, edge: 0.005}).cylinder([0, 0.015, 0], 0.011, h - 0.035);
        return m.parts();
    },
    symbol: size => lampSymbol(size), light: ({h}) => [point(0, h - Math.min(0.32, h * 0.24) * 0.6, 0, 0.8)],
};
/** A paper lamp's shade stands a hand above the floor; two or three bulbs one above the other, none quite in the middle. */
const paperLamp = ({w, d, h}: ItemSize): {foot: number; bulbs: [number, number, number][]} => {
    const foot = Math.min(0.07, h * 0.12), sh = h - foot, up = sh < 0.8 ? [0.3, 0.7] : [0.23, 0.49, 0.76];
    return {foot, bulbs: up.map((t, i) => [(i % 2 ? 0.13 : -0.13) * w, foot + t * sh, (i % 2 ? -0.05 : 0.1) * d])};
};
const paperColumn: ItemType = {
    ...standing, id: 'lamp-paper', name: {de: 'Papier-Stehleuchte', en: 'Paper floor lamp'},
    keywords: ['lampe', 'stehlampe', 'papierlampe', 'papierleuchte', 'papierstehlampe', 'reispapier', 'japanpapier', 'eckig', 'säule', 'lichtsäule', 'wohnzimmer', 'paper lamp', 'rice paper', 'square', 'column', 'stoffleuchte'], flatpack: true,
    sizes: [{label: {de: 'Eckig, 22 × 22 × 140', en: 'Square, 22 × 22 × 140'}, size: {w: 0.22, d: 0.22, h: 1.4}, params: {shape: 'square'}},
        {label: {de: 'Rund, ⌀ 19 × 138', en: 'Round, ⌀ 19 × 138'}, size: {w: 0.19, d: 0.19, h: 1.38}, params: {shape: 'round'}}],
    size: {w: 0.22, d: 0.22, h: 1.4}, min: {w: 0.1, d: 0.1, h: 0.3}, max: {w: 0.6, d: 0.6, h: 2.2},
    params: [choice('shape', 'Form', 'Shape', {square: ['Eckig', 'Square'], round: ['Rund', 'Round']})],
    slots: [slot('shade', 'Papier', 'Paper', {material: 'paper-crinkled'}), slot('body', 'Fuß', 'Foot', metal('steel')), bulb, cable],
    build(size, p) {
        const {w, d, h} = size, {foot, bulbs} = paperLamp(size), m = new Model(), s = m.slot('body'), k = d / w, round = p.shape === 'round', sh = h - foot;
        const paper = new MeshBuilder(), n = round ? 40 : 4;
        const at = (i: number): P2 => {
            const a = 2 * Math.PI * i / n;
            return round ? [w / 2 * Math.sin(a), d / 2 * Math.cos(a)] : [i % 4 === 1 || i % 4 === 2 ? w / 2 : -w / 2, i % 4 < 2 ? d / 2 : -d / 2];
        };
        // the sheet runs once around, so no side looks like another
        for (let i = 0, u = 0; i < n; i++) {
            const a = at(i), b = at(i + 1), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
            const normal = (q: P2): V3 => (round ? norm3([q[0] / (w * w), 0, q[1] / (d * d)]) : [(a[1] - b[1]) / l, 0, (b[0] - a[0]) / l]);
            const v = [[a, 0, u], [b, 0, u + l], [b, sh, u + l], [a, sh, u]].map(([q, y, t]) => paper.vertex([(q as P2)[0], foot + (y as number), (q as P2)[1]], normal(q as P2), t as number, y as number));
            paper.triangle(v[0]!, v[1]!, v[2]!);
            paper.triangle(v[0]!, v[2]!, v[3]!);
            u += l;
        }
        m.slot('shade', {glow: true, doubleSided: true, bulbs}).add(paper.build());
        // the plate is bent up a little towards its rim
        const t = 0.004, lift = Math.min(0.014, foot * 0.3), fw = w * 0.96, fd = d * 0.96, bend = (q: number) => t + lift * q ** 2;
        if (round) {
            const line = Array.from({length: 7}, (_, i): P2 => [fw / 2 * i / 6, bend(i / 6)]);
            s.lathe([0, 0, 0], [...line.map(([r, y]): P2 => [r, y - t]), ...line.reverse()], {seg: 36, squash: k, crease: 50});
        } else {
            s.surface(10, 10, (a, b) => {
                const x = a * 2 - 1, z = 1 - b * 2;
                return [x * fw / 2, bend(Math.min(1, Math.hypot(x, z) / Math.SQRT2)), z * fd / 2];
            }, {thickness: t});
        }
        // one rod carries the bulbs and, on two wires below and above, the paper
        s.cylinder([0, 0.002, 0], 0.007, h - 0.006, {seg: 10});
        for (const y of [foot + 0.004, h - 0.006]) for (const a of [0, 90]) s.box([0, y, 0], [(a ? d : w) - 0.004, 0.002, 0.003], {r: 0, turn: a});
        for (const [x, y, z] of bulbs) {
            const r = Math.min(0.022, w * 0.1);
            s.tube([[0, y - r, 0], [x, y - r, z]], 0.005);
            glowing(m).sphere([x, y - r, z], r, {seg: 10});
        }
        m.slot('cable').tube(roundPath([[0, 0.012, -0.01], [0.004, 0.0035, -d * 0.3], [0, 0.0035, -d / 2 - 0.008]], 0.03), 0.003);
        return m.parts();
    },
    symbol: ({w, d}, p) => {
        const c = p.shape === 'round' ? Math.SQRT1_2 : 1, x = w / 2 * c, y = d / 2 * c;
        return new Plan().body(p.shape === 'round' ? ellipsePath(0, 0, w / 2, d / 2) : rectPath(0, 0, w, d)).line(linePath([-x, -y], [x, y]), linePath([x, -y], [-x, y])).paths;
    },
    light: size => paperLamp(size).bulbs.map(([x, y, z], _, all) => point(x, y, z, 0.5 / all.length, '#ffc76e')),
};
/** Where the arc lamp's parts are: its disc and where the rod leaves it, the lower rim of the shade, the shade's height. */
const arcLampAt = ({w, d, h}: ItemSize): {r: number; disc: number; foot: number; x1: number; y: number; sh: number} => {
    const r = d / 2, disc = d * 0.45;
    return {r, disc, foot: -w / 2 + disc * 0.6, x1: w / 2 - r, y: h * 0.72 - r * 0.9 - 0.01, sh: r * 0.8};
};
const arcLamp: ItemType = {
    ...standing, id: 'lamp-arc', name: {de: 'Bogenleuchte', en: 'Arc lamp'}, keywords: ['lampe', 'stehlampe', 'bogenlampe', 'sofa', 'arc'],
    size: {w: 1.5, d: 0.36, h: 2}, min: {w: 0.9, d: 0.25, h: 1.4}, max: {w: 2.4, d: 0.6, h: 2.6}, slots: [shade(metal('steel')), body(metal('steel')), slot('base', 'Sockel', 'Base', {material: 'marble'}), bulb, cable],
    build(size) {
        const m = new Model(), {r, disc, foot, x1, y, sh} = arcLampAt(size), {w, h} = size, rod = 0.013, thick = 0.045, s = m.slot('body');
        m.slot('base').cylinder([-w / 2 + disc, 0, 0], disc, thick, {seg: 40, edge: 0.008});
        // a rod that bends the more the further it is from its foot, as one does that carries a weight at its tip
        const N = 40, raw: P2[] = [[0, 0]];
        for (let i = 0; i < N; i++) {
            const a = (7 + 118 * ((i + 0.5) / N) ** 1.7) * Math.PI / 180, [px, py] = raw[i]!;
            raw.push([px + Math.sin(a), py + Math.cos(a)]);
        }
        const top = Math.max(...raw.map(q => q[1])), [reach, end] = raw[N]!, y0 = thick + 0.03, tip = Math.min(h - rod - 0.04, y + sh + 0.16);
        const path = raw.map(([px, py], i): V3 => {
            const over = i > 0 && py < raw[i - 1]![1];
            return [foot + px / reach * (x1 - foot), over ? tip + (py - end) / (top - end) * (h - rod - tip) : y0 + py / top * (h - rod - y0), 0];
        });
        s.tube(path, rod, {sides: 10, scale: v => 1 - 0.55 * v}).cylinder([foot, thick - 0.002, 0], 0.024, 0.07, {seg: 16, edge: 0.003});
        // the shade hangs from the tip on its cable
        m.slot('cable').tube([[x1, tip, 0], [x1, y + sh + 0.03, 0]], 0.0025, {sides: 6});
        s.sphere([x1, tip, 0], rod * 0.62, {seg: 10}).cylinder([x1, y + sh - 0.006, 0], r * 0.24 + 0.006, 0.04, {seg: 20, edge: 0.004});
        const cone: P2[] = [[r, 0], [r * 0.985, 0.012], [r * 0.24, sh]];
        m.slot('shade').lathe([x1, y, 0], [...cone, ...cone.map(([a, b]): P2 => [a - 0.003, b]).reverse()], {seg: 36, crease: 30});
        glowing(m).sphere([x1, y + sh * 0.3, 0], Math.min(0.035, r * 0.22), {seg: 14});
        return m.parts();
    },
    symbol(size) {
        const {r, disc, foot, x1} = arcLampAt(size);
        // the shade is the lamp's sign, so one sees which end lights
        const c = r * Math.SQRT1_2;
        return new Plan().body(ellipsePath(-size.w / 2 + disc, 0, disc)).line(linePath([foot, 0], [x1 - r, 0])).body(ellipsePath(x1, 0, r))
            .line(linePath([x1 - c, -c], [x1 + c, c]), linePath([x1 + c, -c], [x1 - c, c])).paths;
    },
    light: ({w, d, h}) => [point(w / 2 - d / 2, h * 0.72 - d * 0.45, 0, 0.8)],
};
const uplighter: ItemType = {
    ...standing, id: 'lamp-uplighter', name: {de: 'Deckenfluter', en: 'Uplighter'}, keywords: ['lampe', 'stehlampe', 'fluter', 'leselampe', 'uplighter', 'torchiere'],
    size: {w: 0.28, d: 0.28, h: 1.8}, min: {w: 0.2, d: 0.2, h: 1.2}, max: {w: 0.5, d: 0.6, h: 2.1}, params: [flag('reader', 'Mit Leselampe', 'With reading light', true)], slots: [body(metal('steel')), bulb],
    build({w, d, h}, p) {
        const m = new Model(), s = m.slot('body'), r = w / 2, k = d / w;
        s.cylinder([0, 0, 0], r, 0.02, {seg: 36, edge: 0.004, squash: k}).cylinder([0, 0.018, 0], 0.011, h - 0.07);
        s.lathe([0, h - 0.06, 0], [[0, 0], [r * 0.5, 0.012], [r * 0.9, 0.05], [r * 0.92, 0.06], [r * 0.87, 0.06], [r * 0.5, 0.02], [0, 0.012]], {seg: 36, squash: k});
        glowing(m).cylinder([0, h - 0.036, 0], r * 0.66, 0.006, {seg: 28, edge: 0, squash: k});
        if (p.reader) {
            const y = h * 0.66, reach = Math.min(d / 2 - 0.02, 0.2);
            s.cylinder([0, y - 0.015, 0], 0.018, 0.04).tube(roundPath([[0, y, 0.01], [0, y + 0.1, reach * 0.5], [0, y + 0.03, reach]], 0.05), 0.006);
            s.cylinder([0, y - 0.05, reach], 0.034, 0.07, {top: 0.018, edge: 0});
            glowing(m).cylinder([0, y - 0.053, reach], 0.028, 0.004, {edge: 0});
        }
        return m.parts();
    },
    symbol: size => lampSymbol(size), light: ({h}) => [point(0, h + 0.1, 0, 1)],
};
const tableLamp: ItemType = {
    ...standing, id: 'lamp-table', name: {de: 'Tischleuchte', en: 'Table lamp'}, keywords: ['lampe', 'nachttischlampe', 'tischlampe', 'bedside', 'table lamp'],
    size: {w: 0.26, d: 0.26, h: 0.42}, min: {w: 0.1, d: 0.1, h: 0.15}, max: {w: 0.6, d: 0.6, h: 0.9}, params: [choice('kind', 'Form', 'Shape', {vase: ['Keramikfuß', 'Ceramic base'], stick: ['Schlanker Fuß', 'Slim stem'], globe: ['Glaskugel', 'Globe'], mushroom: ['Pilz', 'Mushroom']})],
    slots: [textile, slot('body', 'Fuß', 'Base', {material: 'ceramic', color: '#8fa39b'}), slot('metal', 'Metall', 'Metal', metal('brass')), bulb],
    build({w, d, h}, p) {
        const m = new Model(), r = Math.min(w, d) / 2, b = m.slot('body'), kind = String(p.kind);
        if (kind === 'globe') {
            const q = Math.min(r, h * 0.45);
            b.cylinder([0, 0, 0], Math.max(q * 0.62, r > q ? r : 0), h - 2 * q + q * 0.14, {seg: 32, edge: 0.004});
            glowing(m).sphere([0, h - 2 * q, 0], q, {seg: 28});
            return m.parts();
        }
        if (kind === 'mushroom') {
            const cap = h * 0.45, line: P2[] = Array.from({length: 10}, (_, i): P2 => [r * Math.cos(Math.PI / 2 * i / 9), h - cap + cap * Math.sin(Math.PI / 2 * i / 9)]);
            m.slot('shade', {glow: true}).lathe([0, 0, 0], [[0, h - cap + 0.004], [r * 0.96, h - cap + 0.002], ...line], {seg: 36, crease: 50});
            b.lathe([0, 0, 0], [[0, 0], [r * 0.55, 0], [r * 0.52, 0.02], [r * 0.3, h * 0.25], [r * 0.34, h - cap + 0.005]], {seg: 28});
            return m.parts();
        }
        const sh = h * 0.46, y = h - sh, foot = y - 0.02;
        m.slot('shade', {doubleSided: true}).shade([0, y, 0], r, r * 0.72, sh);
        glowing(m).sphere([0, y + sh * 0.25, 0], Math.min(0.03, r * 0.35), {seg: 12});
        if (kind === 'vase') b.lathe([0, 0, 0], [[0, 0], [r * 0.4, 0], [r * 0.46, foot * 0.06], [r * 0.66, foot * 0.4], [r * 0.6, foot * 0.62], [r * 0.24, foot * 0.92], [r * 0.2, foot], [0, foot]], {seg: 32, crease: 45});
        else b.cylinder([0, 0, 0], r * 0.55, 0.014, {seg: 28}).cylinder([0, 0.01, 0], 0.007, foot);
        m.slot('metal').cylinder([0, foot - 0.004, 0], 0.012, 0.045).cylinder([0, foot, 0], 0.003, sh + 0.014);
        for (const a of [0, 90]) m.slot('metal').box([0, h - 0.012, 0], [r * 1.46, 0.002, 0.003], {r: 0, turn: a});
        return m.parts();
    },
    symbol: size => lampSymbol(size), light: ({h}) => [point(0, h * 0.7, 0, 0.45)],
};
const deskLamp: ItemType = {
    ...standing, id: 'lamp-desk', name: {de: 'Schreibtischleuchte', en: 'Desk lamp'}, keywords: ['lampe', 'schreibtisch', 'arbeitsleuchte', 'büro', 'desk', 'office'],
    size: {w: 0.18, d: 0.5, h: 0.48}, min: {w: 0.12, d: 0.3, h: 0.3}, max: {w: 0.3, d: 0.9, h: 0.8}, slots: [body({material: 'metal-painted', color: '#30343a'}), slot('metal', 'Metall', 'Metal', metal('chrome')), bulb],
    build({w, d, h}) {
        const m = new Model(), s = m.slot('body'), r = w / 2, z0 = -d / 2 + r, k: [number, number] = [h * 0.62, -d / 2 + 0.02], head: [number, number] = [h - 0.05, d / 2 - r * 0.74 - 0.03];
        s.cylinder([0, 0, z0], r, 0.02, {seg: 36, edge: 0.004});
        // two arms with a pair of rods each, an elbow and a head
        for (const x of [-0.011, 0.011]) m.slot('metal').tube([[x, 0.03, z0], [x, k[0], k[1]]], 0.0042).tube([[x, k[0], k[1]], [x, head[0], head[1] - 0.03]], 0.0042);
        s.cylinder([0, 0.018, z0], 0.014, 0.03).cylinder([-0.018, k[0], k[1]], 0.014, 0.036, {roll: 90}).cylinder([-0.018, head[0] - 0.005, head[1] - 0.03], 0.013, 0.036, {roll: 90});
        m.group({at: [0, head[0] - 0.09, head[1] + 0.02], tilt: 14}, () => {
            s.lathe([0, 0, 0], [[r * 0.74, 0], [r * 0.7, 0.02], [r * 0.34, 0.085], [r * 0.3, 0.125], [0, 0.13], [0, 0.126], [r * 0.27, 0.12], [r * 0.3, 0.084], [r * 0.67, 0.02], [r * 0.71, 0], [r * 0.74, 0]], {seg: 30});
            glowing(m).sphere([0, 0.012, 0], r * 0.32, {seg: 14});
        });
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(ellipsePath(0, -d / 2 + w / 2, w / 2)).line(linePath([0, -d / 2 + 0.02], [0, d / 2 - w * 0.6])).body(ellipsePath(0, d / 2 - w * 0.45, w * 0.37)).paths,
    light: ({w, d, h}) => [spot(0, h - 0.17, d / 2 - w * 0.5, 0.6)],
};

export const lighting: ItemType[] = [
    ceilingDisc, panel, pendant, pendantRow, ring, chandelier, downlight, spots, fan, wallLamp, strip, outdoorWall, bollard, floorLamp, paperColumn, arcLamp, uplighter, tableLamp, deskLamp,
];
