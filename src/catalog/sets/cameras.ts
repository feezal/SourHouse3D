// Cameras that are more than a lens on an arm: one that is the lamp beside the door as well, and one that stands on a shelf and pulls its
// lens in when nobody is to be watched. Both talk by radio and only want power.
import type {V3} from '../../geom/mesh.ts';
import type {Finish} from '../../model/types.ts';
import {Model, Plan, ellipsePath, fabric, linePath, metal, painted, plain, plastic, rectOutline, rectPath, superOutline} from '../kit/index.ts';
import type {P2, SlotFlags} from '../kit/index.ts';
import {choice, flag, led, own, port, slot} from '../kit/services.ts';
import type {ItemLight, ItemSize, ItemType, Params, PlanPath} from '../types.ts';

const GLASS = plain('screen'), GAP = plastic('#1d1e20', 'matt'), SENSOR = plain('glass-frosted', '#e6e5df'), RING = metal('aluminium');
const same = (a: ItemSize, b: ItemSize): boolean => Math.abs(a.w - b.w) + Math.abs(a.d - b.d) + Math.abs(a.h - b.h) < 1e-4;
/** Another form comes in its own size, unless the person has given this one a size of their own. */
const reformed = (sizes: Record<string, ItemSize>) => (s: ItemSize, from: Params, to: Params): ItemSize =>
    (from.form !== to.form && same(s, sizes[String(from.form)] ?? s) ? sizes[String(to.form)] ?? s : s);
/** An eye: a ring, dark glass in it and the lens as a small dome. It looks along +z from `at`, the middle of its back. */
function eye(m: Model, ring: string, r: number, deep: number, f: SlotFlags = {}): void {
    m.slot(ring, f).lathe([0, 0, 0], [[r * 0.74, 0], [r, 0], [r, deep * 0.7], [r * 0.9, deep], [r * 0.74, deep * 0.55]], {tilt: -90, seg: 28});
    m.slot('dark', f).cylinder([0, 0, 0], r * 0.76, deep * 0.8, {tilt: -90, edge: 0, seg: 24});
    m.slot('dark', f).sphere([0, 0, deep * 0.75], r * 0.5, {from: 0, to: 90, seg: 18, squash: 0.5, tilt: -90});
}
/** What a camera is on the plan: its outline, the lens as a dot, and the two edges of what it sees, towards `turn`. */
function sight(body: Plan, at: P2, r: number, turn = 0): PlanPath[] {
    const a = turn * Math.PI / 180, to = (x: number, y: number): P2 => [at[0] + x * Math.cos(a) - y * Math.sin(a), at[1] + x * Math.sin(a) + y * Math.cos(a)];
    return body.line(ellipsePath(...at, r * 0.2), linePath(to(-r * 0.6, r * 0.8), at, to(r * 0.6, r * 0.8))).paths;
}

// ---- outdoors: the lamp on the wall that also watches ----

const COLUMN: ItemSize = {w: 0.08, d: 0.11, h: 0.22}, BAR: ItemSize = {w: 0.07, d: 0.1, h: 0.24};
const ANTHRACITE = painted('#383b3f');
/** The middle of the upright body in depth and its half width: a plate holds it off the wall, and the eye of the square one stands out of its front, the lid of the round one all round. */
const upright = ({w, d}: ItemSize, p: Params) => { const r = Math.min(w / 2, d * 0.36); return {r, z: d / 2 - (p.form === 'bar' ? r * 1.07 + 0.009 : Math.min(w / 2, r * 1.06))}; };
/** Where the glass that shines begins and ends. */
function shadeOf({w, d, h}: ItemSize, p: Params): [from: number, to: number] {
    const {r} = upright({w, d, h}, p);
    return p.form === 'bar' ? [h * 0.37 + 0.004, h - Math.min(0.02, h * 0.1) - 0.004] : [r * 0.7 + h * 0.25 + 0.004, h - Math.min(0.014, h * 0.08) - 0.004];
}
function lightCamera(s: ItemSize, p: Params): Model {
    const {w, d, h} = s, m = new Model(), c = m.slot('case'), {r, z} = upright(s, p), [from, to] = shadeOf(s, p), back = -d / 2;
    const shade = m.slot('shade', {glow: true}), plate = Math.min(0.011, d * 0.1), pw = Math.min(w, 2 * r) * 0.74, ph = h * 0.46;
    // the plate on the wall and the arm that holds the body off it, so that light gets behind it
    c.extrude([0, h * 0.52, back + plate / 2], rectOutline(pw, ph, pw * 0.42, 6), plate, {axis: 'z', r: 0.002});
    c.box([0, h * 0.52 - ph * 0.27, (back + plate + z) / 2 - 0.002], [pw * 0.5, ph * 0.54, z - back - plate + 0.004], {r: 0.004});
    if (p.form === 'bar') {
        const o = (k: number): P2[] => superOutline(2 * r * k, 2 * r * k, 5, 44), low = from - 0.004, cap = h - to - 0.004;
        c.extrude([0, 0.003, z], o(1), low - 0.003, {r: 0.004}).extrude([0, h - cap - 0.001, z], o(1), cap, {r: 0.004});
        own(m, 'gap', GAP).extrude([0, low - 0.001, z], o(0.9), to - from + 0.01);
        shade.extrude([0, from, z], o(0.955), to - from, {r: 0.0015}).extrude([0, 0, z], o(0.62), 0.004, {r: 0.001}).extrude([0, h - 0.003, z], o(0.62), 0.003, {r: 0.001});
        // a round window in the flat front: the eye behind it looks a little down
        const y = low * 0.54, face = z + r * 0.985, wr = r * 0.7;
        m.slot('dark').cylinder([0, y, face - 0.002], wr, 0.0035, {tilt: -90, edge: 0.001, seg: 36});
        c.lathe([0, y, face - 0.002], [[wr, 0], [wr + 0.003, 0], [wr + 0.003, 0.0035], [wr + 0.0012, 0.0048], [wr, 0.0035]], {tilt: -90, seg: 36});
        m.group({at: [0, y, face + 0.001], tilt: -14}, () => eye(m, 'ring', wr * 0.46, 0.006));
        for (const x of [-1, 1]) own(m, 'sensor', SENSOR).cylinder([x * wr * 0.66, y + wr * 0.38, face + 0.0012], wr * 0.07, 0.0006, {tilt: -90, edge: 0, seg: 10});
        for (let i = -2; i <= 2; i++) own(m, 'gap', GAP).box([i * r * 0.15, low - 0.017, face - 0.0008], [r * 0.06, 0.009, 0.0016], {r: 0.0006});
        return m;
    }
    const dome = r * 0.7, body = from - 0.004 - dome, cap = h - to - 0.004;
    c.cylinder([0, dome, z], r, body, {edge: 0.003, seg: 40});
    own(m, 'gap', GAP).cylinder([0, dome + body - 0.001, z], r * 0.9, to - from + 0.01, {edge: 0, seg: 32});
    shade.cylinder([0, from, z], r * 0.955, to - from, {edge: 0.0015, seg: 40});
    // a lid with a brim, as a lantern has: rain drips off before the glass
    c.cylinder([0, h - cap - 0.001, z], r, cap - 0.003, {edge: 0.002, seg: 40}).lathe([0, h - 0.0045, z], [[0, 0], [Math.min(w / 2, r * 1.06), 0], [Math.min(w / 2, r * 1.06), 0.0022], [r * 0.5, 0.0045], [0, 0.0045]], {seg: 40});
    // below, a dark dome as under a ceiling, and the eye in it looks out and down
    m.slot('dark').sphere([0, 0, z], r * 0.86, {from: -90, to: 0, seg: 36, squash: (dome + 0.001) / (r * 0.86)});
    m.group({at: [0, dome * 0.42, z + r * 0.66], tilt: -36}, () => eye(m, 'ring', r * 0.24, 0.005));
    // what notices somebody coming, and the openings of microphone and loudspeaker
    own(m, 'sensor', SENSOR).sphere([0, dome + body * 0.5 - r * 0.2, z + r * 0.94], r * 0.2, {from: 0, to: 90, seg: 16, squash: 0.3, tilt: -90});
    for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
        m.group({at: [0, 0, z], turn: side * (38 + i * 9)}, () => own(m, 'gap', GAP).box([0, dome + body * 0.3, r - 0.0006], [0.0022, body * 0.4, 0.0014], {r: 0.0006}));
    }
    return m;
}
const lightOf = (s: ItemSize, p: Params = {}): ItemLight[] => { const [from, to] = shadeOf(s, p); return [{position: [0, (from + to) / 2, s.d / 2 + 0.04], kind: 'point', power: 0.7, color: '#ffe2b8'}]; };
const feedAt = (s: ItemSize): V3 => [0, s.h * 0.52, -s.d / 2];

const outdoorCamera: ItemType = {
    id: 'camera-light', kinds: true, category: 'smarthome', mount: 'wall', snapBack: true, elevation: 2.2,
    name: {de: 'Außenkamera mit Licht', en: 'Outdoor camera with light'},
    keywords: ['smart home', 'kamera', 'überwachung', 'überwachungskamera', 'außenkamera', 'außenleuchte', 'lampe', 'haustür', 'camera', 'cctv', 'security', 'floodlight', 'outdoor'],
    size: COLUMN, min: {w: 0.05, d: 0.07, h: 0.14}, max: {w: 0.14, d: 0.2, h: 0.4},
    sizes: [{label: {de: 'Runde Säule', en: 'Round column'}, size: COLUMN, params: {form: 'column'}}, {label: {de: 'Kantige Säule', en: 'Square column'}, size: BAR, params: {form: 'bar'}}],
    params: [choice('form', 'Form', 'Form', [['column', 'Runde Säule', 'Round column'], ['bar', 'Kantige Säule', 'Square column']])],
    resized: reformed({column: COLUMN, bar: BAR}),
    wears: (p): Record<string, Finish> => (p.form === 'bar' ? {case: ANTHRACITE} : {}),
    slots: [slot('case', 'Gehäuse', 'Case', painted('#eceded')), slot('shade', 'Lichtglas', 'Light glass', plain('glass-frosted', '#fff3dc')), slot('dark', 'Kamerafenster', 'Camera window', GLASS), slot('ring', 'Objektivring', 'Lens ring', RING)],
    build: (s, p) => lightCamera(s, p).parts(),
    symbol: (s, p) => {
        const {r, z} = upright(s, p), pw = Math.min(s.w, 2 * r) * 0.74, plan = new Plan().body(rectPath(0, -s.d / 2 + 0.006, pw, 0.012), rectPath(0, (-s.d / 2 + z) / 2, pw * 0.5, z + s.d / 2), p.form === 'bar' ? rectPath(0, z, 2 * r, 2 * r, r * 0.45) : ellipsePath(0, z, r));
        return sight(plan, [0, z], r);
    },
    light: lightOf,
    // the camera is the device; the glass is a lamp one switches by itself
    lamp: {id: 'light', slots: ['shade']},
    tech: {role: 'sink', media: ['power'], equipment: 'camera', sign: (s, p) => [0, s.h, upright(s, p).z], ports: s => [port('feed', 'power', feedAt(s), 'Lampenanschluss 230 V', 'Lamp connection, 230 V')]},
};

// ---- indoors: it stands on a shelf, and its head goes down into the body ----

const SLIM: ItemSize = {w: 0.09, d: 0.09, h: 0.19}, COMPACT: ItemSize = {w: 0.075, d: 0.075, h: 0.16};
/** How far the head comes out, and how thick its lid is. */
const headOf = (h: number) => ({travel: Math.min(0.034, h * 0.17), lid: Math.min(0.006, h * 0.035)});
function indoorCamera({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), c = m.slot('case'), {travel, lid} = headOf(h), top = h - travel - lid, half = Math.min(w, d) / 2, compact = p.form === 'compact';
    // modelled with the head in: whoever shows the house moves it out by `travel`
    const head: SlotFlags = {motion: {type: 'slide', by: [0, travel, 0]}, pivot: [0, top, 0], state: p.privacy ? 0 : 1};
    const rh = compact ? half * 0.6 : half * 0.56 - 0.003, lens = Math.min(travel * 0.36, rh * 0.48);
    m.group({turn: compact ? 0 : Number(p.turn ?? 0)}, () => {
        m.slot('dark', head).cylinder([0, top - travel, 0], rh, travel, {edge: 0, seg: 36});
        m.slot('case', head).cylinder([0, top, 0], rh + (compact ? 0.0015 : 0.003), lid, {edge: 0.0018, seg: 36});
        m.group({at: [0, top - travel * 0.5, rh - 0.003]}, () => eye(m, 'ring', lens, 0.0055, head));
    });
    if (compact) {
        const o = (k: number): P2[] => superOutline(2 * half * k, 2 * half * k, 4, 48), band = top * 0.44, face = half * 0.97;
        own(m, 'gap', GAP).extrude([0, 0, 0], o(0.88), 0.006);
        c.extrude([0, 0.004, 0], o(0.97), top - 0.004, {r: 0.007, holes: [Array.from({length: 28}, (_, i): P2 => [Math.cos(i * Math.PI / 14) * (rh + 0.001), Math.sin(i * Math.PI / 14) * (rh + 0.001)])]});
        c.lathe([0, top - 0.0004, 0], [[rh + 0.001, 0], [rh + 0.005, 0], [rh + 0.0042, 0.0014], [rh + 0.001, 0.0014]], {seg: 36});
        // the loudspeaker behind cloth, as a sleeve round the lower part
        m.slot('cloth').extrude([0, 0.0045, 0], o(1), band, {r: 0.003});
        own(m, 'sensor', SENSOR).sphere([0, band + (top - band) * 0.3, face - 0.0012], half * 0.2, {from: 0, to: 90, seg: 16, squash: 0.3, tilt: -90});
        led(m, true).cylinder([0, top - 0.013, face - 0.0004], 0.0016, 0.0009, {tilt: -90, edge: 0, seg: 8});
        return m;
    }
    // one piece from the foot to the collar: the foot is no plate under it, the body widens into it
    const rc = half * 0.56, foot = half * 0.95, rise = 0.006;
    const flare = Array.from({length: 9}, (_, i): P2 => [rc + (foot * 0.93 - rc) * (1 - i / 8) ** 2.2, rise + (half * 0.8 - rise) * (i / 8)]);
    c.lathe([0, 0, 0], [[0, 0], [foot - 0.002, 0], [foot, 0.002], [foot, rise - 0.002], ...flare, [rc, top - 0.002], [rc - 0.0012, top], [rh + 0.0008, top], [rh + 0.0008, top - 0.004]], {seg: 44});
    for (let i = -5; i <= 5; i++) m.group({turn: i * 11}, () => own(m, 'gap', GAP).box([0, top * 0.46, rc - 0.0008], [0.0019, top * 0.2, 0.0016], {r: 0.0007}));
    led(m, true).cylinder([0, top - 0.012, rc - 0.0005], 0.0015, 0.0009, {tilt: -90, edge: 0, seg: 8});
    return m;
}

const indoor: ItemType = {
    id: 'camera-indoor', kinds: true, category: 'smarthome', mount: 'floor', elevation: 0.75,
    name: {de: 'Innenkamera', en: 'Indoor camera'},
    keywords: ['smart home', 'kamera', 'überwachung', 'überwachungskamera', 'raumkamera', 'babyphone', 'wlan-kamera', 'camera', 'cctv', 'security', 'indoor'],
    size: SLIM, min: {w: 0.05, d: 0.05, h: 0.1}, max: {w: 0.16, d: 0.16, h: 0.32},
    sizes: [{label: {de: 'Schlank, drehbar', en: 'Slim, turning'}, size: SLIM, params: {form: 'slim'}}, {label: {de: 'Kompakt', en: 'Compact'}, size: COMPACT, params: {form: 'compact'}}],
    params: [
        choice('form', 'Form', 'Form', [['slim', 'Schlank, drehbar', 'Slim, turning'], ['compact', 'Kompakt', 'Compact']]),
        flag('privacy', 'Kamerakopf eingefahren', 'Camera head retracted', false),
        {id: 'turn', label: {de: 'Kopf gedreht', en: 'Head turned'}, type: 'number', default: 0, min: -180, max: 180, step: 5, unit: '°'},
    ],
    silent: p => (p.form === 'compact' ? ['turn'] : []),
    resized: reformed({slim: SLIM, compact: COMPACT}),
    slots: [slot('case', 'Gehäuse', 'Case', plastic('#f3f2ee')), slot('dark', 'Kamerakopf', 'Camera head', GLASS), slot('ring', 'Objektivring', 'Lens ring', RING), slot('cloth', 'Lautsprecherstoff', 'Speaker cloth', fabric('#aeb1b3', 'smooth'))],
    build: (s, p) => indoorCamera(s, p).parts(),
    symbol: ({w, d}, p) => {
        const r = Math.min(w, d) / 2, compact = p.form === 'compact';
        const plan = new Plan().body(compact ? rectPath(0, 0, 2 * r, 2 * r, r * 0.5) : ellipsePath(0, 0, r * 0.95));
        return sight(compact ? plan : plan.line(ellipsePath(0, 0, r * 0.56)), [0, 0], r * (compact ? 1 : 0.95), compact ? 0 : Number(p.turn ?? 0));
    },
    tech: {role: 'sink', media: ['power'], equipment: 'camera', ports: (s, p) => [port('feed', 'power', [0, 0.012, -Math.min(s.w, s.d) / 2 * (p.form === 'compact' ? 1 : 0.6)], 'Netzteil', 'Power adapter')]},
};

export const cameras: ItemType[] = [outdoorCamera, indoor];
