// The enclosed 3D printer: a glass door and a glass lid, a head on crossed rails, a bed that sinks while it prints.
import type {V3} from '../../geom/mesh.ts';
import {Model, Plan, linePath, painted, plain, plastic, metal, rectOutline, rectPath} from '../kit/index.ts';
import type {P2, SlotFlags} from '../kit/index.ts';
import type {ItemSize, ItemType, Params, Working} from '../types.ts';

/** what the spool and its holder take beside or behind the case */
const SPOOL = 0.082;
/** The way the bed is shown to go, as a share of the way it could: all of it would leave a tower no one prints. */
const SHOWN = 0.45;
/** the half-finished print: where the head is over the bed (across, in depth), and how much of the shown way the bed has gone */
const AT = {a: 0.5, b: 0.5, p: 0.62};
/** the print's radius at the bed and at the layer the head is on */
const VASE = [0.034, 0.047] as const;

/** All measures that more than one part needs. */
function plan({w, d, h}: ItemSize, p: Params) {
    const side = p['spool'] === 'side' ? SPOOL : 0, behind = p['spool'] === 'back' ? SPOOL : 0;
    // `x`, `z`: the middle of the case; the door lies in front of it
    const cw = w - side, cd = d - behind - 0.028, x = -side / 2, back = -d / 2 + behind, z = back + cd / 2;
    const base = h * 0.215, roof = h - 0.05, wall = 0.014, inner = cw / 2 - wall, bw = cw * 0.66, bd = cd * 0.66, bz = z + 0.002;
    const nozzle = h - 0.105, real = nozzle - base - 0.035;
    const work = {a: [bw * 0.84, 0, 0], b: [0, 0, bd * 0.84], progress: [0, -SHOWN * real, 0]} satisfies Working;
    return {w, d, h, side, behind, cw, cd, x, z, back, front: z + cd / 2, base, roof, wall, inner, bw, bd, bz, nozzle, work, start: {x: x - bw * 0.42, z: bz - bd * 0.42}};
}

function printer(size: ItemSize, p: Params): Model {
    const m = new Model(), o = plan(size, p), {h, cw, cd, x, z, back, front, base, roof, wall, inner, bw, bd, bz, nozzle, work, start} = o;
    const dark = plastic('#1c1d1f', 'matt'), body = m.slot('body'), panels = m.slot('panels'), frame = m.slot('frame'), rods = m.slot('rods'), print = p['print'] === true;

    // ---- the case: a base with the electronics, four posts, thin walls between them, a frame around the lid
    for (const a of [-1, 1]) for (const b of [-1, 1]) frame.cylinder([x + a * (cw / 2 - 0.04), 0, z + b * (cd / 2 - 0.04)], 0.014, 0.012, {seg: 16});
    const outline = (inset: number, corner: number): P2[] => rectOutline(cw - 2 * inset, cd - 2 * inset, corner, 6).map(([a, b]): P2 => [a + x, b + z]);
    body.extrude([0, 0.01, 0], outline(0, 0.022), base - 0.01, {r: 0.004});
    for (const a of [-1, 1]) for (const b of [-1, 1]) body.slab([x + a * (cw / 2 - 0.0175), base, z + b * (cd / 2 - 0.0175)], [0.035, roof - base, 0.035], {corner: 0.012, r: 0.001});
    for (const a of [-1, 1]) panels.box([x + a * (cw / 2 - 0.003 - wall / 2), base, z], [wall - 0.004, roof - base, cd - 0.05], {r: 0.001});
    panels.box([x, base, back + 0.003 + wall / 2], [cw - 0.05, roof - base, wall - 0.004], {r: 0.001});
    body.extrude([0, roof, 0], outline(0, 0.022), h - roof, {r: 0.004, holes: [rectOutline(cw - 0.07, cd - 0.07, 0.014, 5).map(([a, b]): P2 => [a + x, b + z])]});
    // the lid lies in a rebate of the frame, with a grip at the front
    m.slot('glass', {glass: true}).box([x, h - 0.008, z], [cw - 0.071, 0.005, cd - 0.071], {r: 0.001});
    frame.box([x, h - 0.003, front - 0.052], [0.07, 0.003, 0.012], {r: 0.001});
    // the louvres of the fan at the back and of the electronics at the sides
    for (let i = 0; i < 7; i++) frame.box([x, roof - 0.05 - i * 0.011, back + 0.001], [0.1, 0.005, 0.004], {r: 0});
    for (const a of [-1, 1]) for (let i = 0; i < 9; i++) frame.box([x + a * (cw / 2 - 0.0005), base * 0.32, z - 0.05 + i * 0.0125], [0.002, base * 0.36, 0.005], {r: 0});

    // ---- the touch screen in the base, leaning back a little
    m.group({at: [x + cw / 2 - 0.085, base * 0.22, front + 0.002], tilt: -4}, () => {
        const sh = base * 0.6;
        frame.box([0, 0, 0.002], [0.112, sh, 0.012], {r: 0.003});
        m.slot('screen').box([0, 0.004, 0.0075], [0.104, sh - 0.008, 0.003], {r: 0.001});
        const lines = m.slot('marks', {glow: true, finish: plastic('#7f9fb4', 'matt')});
        for (const [a, y, l] of [[-0.02, 0.72, 0.05], [-0.027, 0.5, 0.036], [-0.012, 0.28, 0.066]] as const) lines.box([a, sh * y, 0.0092], [l, 0.005, 0.001], {r: 0});
        lines.box([0.035, sh * 0.5, 0.0092], [0.02, 0.02, 0.001], {r: 0});
    });

    // ---- inside: the rails at the sides, the screws the bed hangs on, the strip of light under the front of the frame
    for (const a of [-1, 1]) {
        rods.cylinder([x + a * (inner - 0.016), nozzle + 0.036, z - cd / 2 + 0.02], 0.004, cd - 0.04, {tilt: -90, seg: 10});
        rods.cylinder([x + a * (inner - 0.022), base, bz], 0.004, nozzle - base, {seg: 10});
    }
    rods.cylinder([x, base, back + wall + 0.016], 0.004, nozzle - base, {seg: 10});
    m.slot('light', {glow: true}).box([x, roof - 0.008, front - 0.043], [cw - 0.1, 0.007, 0.01], {r: 0.002});

    // ---- what moves while it prints; drawn where the way of each begins
    const {a, b, progress} = work, way = (on: V3): Pick<SlotFlags, 'motion' | 'state'> => (print ? {motion: {type: 'slide', by: on}, state: 1} : {});
    const beam: SlotFlags = {work: {part: 'beam', b}, ...way([0, 0, b[2] * AT.b])}, head: SlotFlags = {work: {part: 'head', a, b}, ...way([a[0] * AT.a + VASE[1] - 0.008, 0, b[2] * AT.b])};
    const bed: SlotFlags = {work: {part: 'bed', progress}, ...way([0, progress[1] * AT.p, 0])};
    for (const y of [0.028, 0.044]) m.slot('rods', beam).cylinder([x - inner + 0.016, nozzle + y, start.z - 0.012], 0.0035, 2 * inner - 0.032, {roll: 90, seg: 10});
    for (const s of [-1, 1]) m.slot('frame', beam).box([x + s * (inner - 0.016), nozzle + 0.02, start.z - 0.012], [0.026, 0.032, 0.034], {r: 0.003});
    m.group({at: [start.x, nozzle, start.z]}, () => {
        m.slot('frame', head).box([0, 0.02, 0.004], [0.052, 0.062, 0.052], {r: 0.006});
        m.slot('body', head).box([0, 0.026, 0.0305], [0.044, 0.05, 0.004], {r: 0.002});
        m.slot('head', {...head, finish: dark}).cylinder([0, 0.051, 0.031], 0.016, 0.003, {tilt: -90, seg: 24});
        m.slot('rods', head).box([0, 0.007, 0], [0.022, 0.014, 0.02], {r: 0.001}).cylinder([0, 0, 0], 0.0012, 0.0075, {top: 0.005, seg: 12});
    });
    m.slot('bed', bed).slab([x, nozzle - 0.0045, bz], [bw, 0.004, bd], {corner: 0.008, r: 0.001}).box([x, nozzle - 0.0045, bz + bd / 2 + 0.005], [0.05, 0.003, 0.014], {r: 0.001});
    m.slot('rods', bed).slab([x, nozzle - 0.0105, bz], [bw - 0.004, 0.0055, bd - 0.004], {corner: 0.008, r: 0.001});
    const carrier = m.slot('frame', bed), reach = back + wall + 0.016;
    carrier.box([x, nozzle - 0.03, (bz + reach) / 2], [0.05, 0.016, bz - reach + 0.024], {r: 0.002});
    carrier.box([x, nozzle - 0.03, bz], [2 * inner - 0.026, 0.016, 0.034], {r: 0.002});

    // ---- the print, at the height the bed has gone down: a vase that is not finished
    if (print) {
        const low = nozzle - 0.0005 + progress[1] * AT.p, tall = -progress[1] * AT.p, [r0, r1] = VASE, n = 16, side: P2[] = [];
        // the layers one sees, coarser than real ones
        for (let i = 0; i < n; i++) for (const [t, out] of [[0.15, 0], [0.6, 0.001]] as const) {
            const u = (i + t) / n;
            side.push([r0 + (r1 - r0) * u + 0.006 * Math.sin(u * Math.PI * 1.5) + out, u * tall]);
        }
        const rim = side.at(-1)![0];
        m.slot('filament', {making: true}).lathe([x, low, start.z + b[2] * AT.b], [[0, 0], [r0, 0], ...side, [rim, tall], [rim - 0.004, tall], [r0 - 0.004, 0.004], [0, 0.004]], {seg: 36, crease: 50});
    }

    // ---- the door, hinged on the left
    const dw = cw - 0.012, y0 = base + 0.004, dh = roof - base + 0.026, z0 = front + 0.003, t = 0.005, left = x - dw / 2;
    const door: SlotFlags = {motion: {type: 'hinge', turn: -1.92}, pivot: [left, 0, z0], state: p['door'] === true ? 1 : 0};
    m.slot('glass', {glass: true, ...door}).box([x, y0, z0 + t / 2], [dw, dh, t], {r: 0.001});
    // the edge of the pane is black, so one does not see the posts behind it
    const edge = m.slot('frame', door), m0 = 0.018;
    for (const s of [-1, 1]) edge.box([x + s * (dw - m0) / 2, y0, z0 + t], [m0, dh, 0.001], {r: 0});
    for (const y of [y0, y0 + dh - m0]) edge.box([x, y, z0 + t], [dw - 2 * m0, m0, 0.001], {r: 0});
    edge.box([x + dw / 2 - 0.012, y0 + dh * 0.4, z0 + t + 0.0095], [0.012, dh * 0.24, 0.019], {r: 0.004});

    // ---- the spool on its holder
    if (p['spool'] !== 'none') {
        const r = Math.min(0.1, h * 0.22, cd * 0.4), y = h * 0.56;
        // the group's axis is the spool's: out of the wall it hangs on
        m.group(p['spool'] === 'side' ? {at: [x + cw / 2, y, z], turn: -90} : {at: [x, y, back], turn: 180}, () => {
            const disc = (slot: 'frame' | 'filament', from: number, len: number, q: number) => m.slot(slot).cylinder([0, 0, from], q, len, {tilt: -90, seg: 40, edge: slot === 'frame' ? 0 : 0.004});
            disc('frame', 0, SPOOL - 0.001, 0.012);
            disc('frame', 0.008, 0.004, r);
            disc('filament', 0.011, SPOOL - 0.023, r * 0.86);
            disc('frame', SPOOL - 0.013, 0.004, r);
            disc('frame', SPOOL - 0.006, 0.006, 0.022);
        });
    }
    return m;
}

export const printers: ItemType[] = [{
    id: 'printer-3d', name: {de: '3D-Drucker', en: '3D printer'}, category: 'office',
    keywords: ['3d-drucker', 'drucker', 'filament', 'werkstatt', 'hobby', 'hobbyraum', 'gehäuse', 'maker', '3d printer', 'printer', 'spool', 'workshop'],
    size: {w: 0.44, d: 0.4, h: 0.46}, min: {w: 0.36, d: 0.34, h: 0.38}, max: {w: 0.62, d: 0.6, h: 0.68}, mount: 'floor', snapBack: true, device: true,
    params: [
        {id: 'door', label: {de: 'Tür offen', en: 'Door open'}, type: 'boolean', default: false},
        {id: 'print', label: {de: 'Halbfertiger Druck', en: 'Half-finished print'}, type: 'boolean', default: false},
        {id: 'spool', label: {de: 'Spulenhalter', en: 'Spool holder'}, type: 'select', default: 'side', options: [
            {value: 'side', label: {de: 'Rechts', en: 'Right'}}, {value: 'back', label: {de: 'Hinten', en: 'Back'}}, {value: 'none', label: {de: 'Ohne', en: 'None'}},
        ]},
    ],
    slots: [
        {id: 'body', label: {de: 'Gehäuse', en: 'Case'}, finish: plastic('#45484c', 'matt')}, {id: 'panels', label: {de: 'Seitenwände', en: 'Side panels'}, finish: plastic('#2c2e31')},
        {id: 'frame', label: {de: 'Kunststoffteile', en: 'Plastic parts'}, finish: plastic('#1f2022', 'matt')}, {id: 'glass', label: {de: 'Glas', en: 'Glass'}, finish: plain('glass', '#4a5257')},
        {id: 'screen', label: {de: 'Bildschirm', en: 'Screen'}, finish: plastic('#101114', 'high')}, {id: 'rods', label: {de: 'Führungen', en: 'Rails'}, finish: metal('aluminium')},
        {id: 'bed', label: {de: 'Druckplatte', en: 'Build plate'}, finish: painted('#3d3a33')}, {id: 'filament', label: {de: 'Filament', en: 'Filament'}, finish: plastic('#e2762b')},
        {id: 'light', label: {de: 'Lichtleiste', en: 'Light strip'}, finish: plastic('#eef1f4', 'matt')},
    ],
    // the case keeps its measures when the holder goes elsewhere
    resized: (size, from, to) => {
        const [a, b] = [from['spool'], to['spool']], one = (x: unknown, where: string): number => (x === where ? SPOOL : 0), r = (x: number): number => Math.round(x * 1e4) / 1e4;
        return {w: r(size.w + one(b, 'side') - one(a, 'side')), d: r(size.d + one(b, 'back') - one(a, 'back')), h: size.h};
    },
    build: (size, p) => printer(size, p).parts(),
    light: (size, p = {}) => {
        const o = plan(size, p);
        return [{position: [o.x, o.roof - 0.03, o.front - 0.06], kind: 'point', power: 0.25, color: '#eaf1ff', diameter: 0.15}];
    },
    work: (size, p) => {
        const o = plan(size, p);
        return {kind: 'printer', grows: {at: [o.x, o.nozzle - 0.0005, o.bz], size: [o.bw, o.bd]}};
    },
    symbol: (size, p) => {
        const o = plan(size, p), r = Math.min(0.1, o.h * 0.22, o.cd * 0.4), s = new Plan().body(rectPath(o.x, o.z, o.cw, o.cd, 0.022)).soft(rectPath(o.x, o.z, o.cw - 0.07, o.cd - 0.07, 0.014));
        if (o.side) s.body(rectPath(o.w / 2 - o.side / 2, o.z, o.side - 0.012, 2 * r, 0.004));
        if (o.behind) s.body(rectPath(o.x, -o.d / 2 + o.behind / 2, 2 * r, o.behind - 0.012, 0.004));
        const y = o.front + 0.006, x = o.cw / 2 - 0.006, turn = 1.92;
        s.line(p['door'] === true ? linePath([o.x - x, y], [o.x - x + 2 * x * Math.cos(turn), y + 2 * x * Math.sin(turn)]) : linePath([o.x - x, y], [o.x + x, y]));
        return s.line(rectPath(o.x, o.bz, 0.05, 0.05, 0.006)).line(linePath([o.x - o.inner, o.bz], [o.x - 0.025, o.bz])).line(linePath([o.x + 0.025, o.bz], [o.x + o.inner, o.bz])).paths;
    },
}];
