// Two-wheelers as data, and where their points are. A bicycle is a table of the measures a maker's geometry sheet gives
// (wheelbase, chainstay, stack, angles, bar width) and a few words for what it has; from these the frame's points follow, and
// from those its size as it stands: on its stand it leans, so the room it takes is not its handlebar's width. Light and pure:
// the catalogue needs this at once (size, plan symbol), the shapes (build.ts, scooter.ts) are fetched when one is asked for.
//
// Coordinates here, in metres: z forward from the rear axle, y up from the ground, x to the rider's LEFT (the stand's side;
// the chain is at −x). A point of the side view is [z, y].
import type {Params, Text} from '../types.ts';

export type P2 = [number, number];
export type V3 = [number, number, number];

/** One frame size. */
export interface Geo {
    id: string;
    label: Text;
    /** outer diameter and width of the tyre */
    wheel: number;
    tyre: number;
    /** bottom bracket over the ground */
    bb: number;
    chainstay: number;
    wheelbase: number;
    /** seat tube: angle, length */
    seat: [number, number];
    /** head tube: angle, length */
    head: [number, number];
    /** top of the head tube over the bottom bracket */
    stack: number;
    /** fork offset */
    rake: number;
    /** saddle and grips over the ground */
    saddle: number;
    grip: number;
    /** over the grips' ends; a drop bar: between the hoods */
    bar: number;
    stem: [number, number];
    crank: number;
    /** a smaller front wheel: its outer diameter */
    front?: number;
    /** the head tube's top this far before the bottom bracket, when the front wheel does not follow from it (a cargo bike's is far ahead of its steering column) */
    reach?: number;
}

export type Pose = 'stand' | 'lean' | 'upright' | 'side';
export type Option = 'basket' | 'childSeat' | 'lock';

export interface BikeKind {
    is: 'bike';
    id: string;
    name: Text;
    keywords: string[];
    /** two tubes that swing low, one thick one that does, or a triangle */
    frame: 'step' | 'wave' | 'diamond' | 'fold' | 'cargo';
    sizes: Geo[];
    /** the size it comes in unless one chooses, and what the choice is called */
    size: string;
    sizeLabel: Text;
    bars: 'flat' | 'riser' | 'city' | 'drop' | 'high';
    saddle: 'city' | 'sport' | 'race';
    fork: 'curved' | 'straight' | 'suspension';
    /** hub gear, derailleur, derailleur with two chainrings, one gear */
    gears: 'hub' | 'derailleur' | 'double' | 'single';
    /** radius of the chainring and of the largest sprocket */
    ring: number;
    sprocket: number;
    brakes: 'rim' | 'disc';
    guards: boolean;
    chainguard: boolean;
    rack: boolean;
    lights: boolean;
    tread: 'slick' | 'touring' | 'knob';
    /** what shines back from the side: a stripe on the tyre, reflectors in the spokes */
    reflex: 'stripe' | 'spokes' | 'none';
    spokes: number;
    /** a leg at the bottom bracket, one at the rear axle, two legs under the bottom bracket */
    stand: 'side' | 'rear' | 'twin' | 'none';
    poses: Pose[];
    motor?: {battery: 'rack' | 'tube'};
    options: Option[];
    bottle?: boolean;
    bell?: boolean;
    paint: string;
    /** mudguards and chain guard in the frame's colour */
    painted?: boolean;
    bright: 'chrome' | 'aluminium' | 'black';
    leather?: string;
}

export interface ScooterKind {
    is: 'scooter';
    id: string;
    name: Text;
    keywords: string[];
    look: 'classic' | 'modern';
    length: number;
    /** over the handlebar's ends */
    bar: number;
    /** over the mirrors: across, and how high */
    mirrors: [number, number];
    /** the body where it is widest */
    body: number;
    wheelbase: number;
    seat: number;
    /** front and rear tyre: outer diameter, width */
    wheels: [P2, P2];
    /** how far the tail reaches behind the rear axle */
    tail: number;
    poses: Pose[];
    paint: string;
}
export type Kind = BikeKind | ScooterKind;

const t = (de: string, en: string): Text => ({de, en});
const FRAME = t('Rahmengröße', 'Frame size'), WHEEL = t('Laufradgröße', 'Wheel size');
type Mid = Omit<Geo, 'id' | 'label'>;
/** The same bicycle a size smaller and a size larger: what makers change between sizes, and by about how much. */
const sml = (m: Mid): Geo[] => ([['s', 'S · 155–170 cm', -1], ['m', 'M · 168–182 cm', 0], ['l', 'L · 180–195 cm', 1]] as const).map(([id, label, k]) => ({
    ...m, id, label: t(label, label), seat: [m.seat[0], m.seat[1] + 0.05 * k], stack: m.stack + 0.02 * k, wheelbase: m.wheelbase + 0.015 * k, saddle: m.saddle + 0.05 * k, grip: m.grip + 0.03 * k,
}));
const inch = (n: number, m: Mid): Geo => ({...m, id: String(n), label: t(`${n} Zoll`, `${n} inch`)});

export const KINDS: readonly Kind[] = [
    {
        is: 'bike', id: 'bike-city', name: t('Cityrad mit tiefem Einstieg', 'City bike, step-through'), keywords: ['hollandrad', 'damenrad', 'tiefeinsteiger', 'stadtrad', 'city bike', 'dutch bike'],
        frame: 'step', sizeLabel: FRAME, size: 'm', bars: 'city', saddle: 'city', fork: 'curved', gears: 'hub', ring: 0.085, sprocket: 0.04, brakes: 'rim', guards: true, chainguard: true, rack: true, lights: true,
        tread: 'touring', reflex: 'stripe', spokes: 36, stand: 'twin', poses: ['stand', 'lean'], options: ['basket', 'childSeat', 'lock'], bell: true, paint: '#9dbfb0', painted: true, bright: 'chrome', leather: '#7b4a2b',
        sizes: sml({wheel: 0.7, tyre: 0.04, bb: 0.28, chainstay: 0.47, wheelbase: 1.11, seat: [71, 0.5], head: [70, 0.17], stack: 0.645, rake: 0.05, saddle: 0.91, grip: 1.1, bar: 0.63, stem: [0.07, 25], crank: 0.17}),
    },
    {
        // the bicycle that was there before the others: its id stays, and about its size
        is: 'bike', id: 'bicycle', name: t('Trekkingrad', 'Trekking bike'), keywords: ['tourenrad', 'herrenrad', 'touring bike', 'hybrid'],
        frame: 'diamond', sizeLabel: FRAME, size: 'm', bars: 'riser', saddle: 'sport', fork: 'straight', gears: 'derailleur', ring: 0.08, sprocket: 0.066, brakes: 'disc', guards: true, chainguard: false, rack: true, lights: true,
        tread: 'touring', reflex: 'stripe', spokes: 32, stand: 'rear', poses: ['stand', 'lean', 'upright'], options: ['childSeat', 'lock'], bell: true, paint: '#3f6b60', bright: 'black',
        sizes: sml({wheel: 0.706, tyre: 0.042, bb: 0.29, chainstay: 0.45, wheelbase: 1.07, seat: [73, 0.52], head: [71, 0.15], stack: 0.62, rake: 0.045, saddle: 0.97, grip: 1.02, bar: 0.64, stem: [0.09, 17], crank: 0.17}),
    },
    {
        is: 'bike', id: 'bike-mountain', name: t('Mountainbike', 'Mountain bike'), keywords: ['mtb', 'hardtail', 'geländerad'],
        frame: 'diamond', sizeLabel: FRAME, size: 'm', bars: 'flat', saddle: 'sport', fork: 'suspension', gears: 'derailleur', ring: 0.066, sprocket: 0.098, brakes: 'disc', guards: false, chainguard: false, rack: false, lights: false,
        tread: 'knob', reflex: 'none', spokes: 28, stand: 'none', poses: ['lean', 'upright'], options: ['lock'], bottle: true, paint: '#c9502a', bright: 'black',
        sizes: sml({wheel: 0.74, tyre: 0.06, bb: 0.315, chainstay: 0.44, wheelbase: 1.16, seat: [74, 0.42], head: [67, 0.11], stack: 0.62, rake: 0.046, saddle: 0.99, grip: 0.99, bar: 0.75, stem: [0.05, 5], crank: 0.17}),
    },
    {
        is: 'bike', id: 'bike-road', name: t('Rennrad', 'Road bike'), keywords: ['rennvelo', 'racer', 'racing bike', 'gravel'],
        frame: 'diamond', sizeLabel: FRAME, size: 'm', bars: 'drop', saddle: 'race', fork: 'straight', gears: 'double', ring: 0.1, sprocket: 0.056, brakes: 'disc', guards: false, chainguard: false, rack: false, lights: false,
        tread: 'slick', reflex: 'none', spokes: 24, stand: 'none', poses: ['lean', 'upright'], options: [], bottle: true, paint: '#b9272a', bright: 'black',
        sizes: sml({wheel: 0.683, tyre: 0.03, bb: 0.268, chainstay: 0.42, wheelbase: 1.015, seat: [73.5, 0.51], head: [72.5, 0.15], stack: 0.59, rake: 0.047, saddle: 0.965, grip: 0.905, bar: 0.42, stem: [0.1, 11], crank: 0.172}),
    },
    {
        is: 'bike', id: 'bike-kids', name: t('Kinderfahrrad', 'Children\'s bike'), keywords: ['kinderrad', 'kind', 'kids bike', 'child'],
        frame: 'diamond', sizeLabel: WHEEL, size: '20', bars: 'high', saddle: 'sport', fork: 'straight', gears: 'single', ring: 0.062, sprocket: 0.034, brakes: 'rim', guards: true, chainguard: true, rack: false, lights: false,
        tread: 'touring', reflex: 'spokes', spokes: 20, stand: 'side', poses: ['stand', 'lean', 'upright'], options: ['basket'], bell: true, paint: '#e9a916', painted: false, bright: 'aluminium',
        sizes: [
            inch(12, {wheel: 0.328, tyre: 0.047, bb: 0.185, chainstay: 0.235, wheelbase: 0.64, seat: [69, 0.2], head: [68, 0.09], stack: 0.3, rake: 0.03, saddle: 0.45, grip: 0.63, bar: 0.48, stem: [0.04, 30], crank: 0.09}),
            inch(16, {wheel: 0.407, tyre: 0.05, bb: 0.215, chainstay: 0.285, wheelbase: 0.705, seat: [70, 0.23], head: [68, 0.1], stack: 0.345, rake: 0.032, saddle: 0.53, grip: 0.71, bar: 0.52, stem: [0.045, 30], crank: 0.1}),
            inch(20, {wheel: 0.495, tyre: 0.047, bb: 0.245, chainstay: 0.35, wheelbase: 0.835, seat: [71, 0.27], head: [69, 0.1], stack: 0.4, rake: 0.036, saddle: 0.63, grip: 0.79, bar: 0.56, stem: [0.05, 25], crank: 0.125}),
            inch(24, {wheel: 0.605, tyre: 0.047, bb: 0.265, chainstay: 0.4, wheelbase: 0.955, seat: [72, 0.33], head: [69.5, 0.11], stack: 0.465, rake: 0.04, saddle: 0.73, grip: 0.88, bar: 0.59, stem: [0.06, 20], crank: 0.14}),
        ],
    },
    {
        is: 'bike', id: 'ebike-city', name: t('City-E-Bike', 'City e-bike'), keywords: ['pedelec', 'e-bike', 'ebike', 'elektrorad', 'elektrofahrrad', 'tiefeinsteiger', 'electric bike'],
        frame: 'wave', sizeLabel: FRAME, size: 'm', bars: 'city', saddle: 'city', fork: 'suspension', gears: 'hub', ring: 0.075, sprocket: 0.042, brakes: 'disc', guards: true, chainguard: true, rack: true, lights: true,
        tread: 'touring', reflex: 'stripe', spokes: 36, stand: 'rear', poses: ['stand', 'lean', 'upright'], motor: {battery: 'rack'}, options: ['basket', 'childSeat', 'lock'], bell: true, paint: '#e4e0d5', bright: 'aluminium', leather: '#5d4636',
        sizes: sml({wheel: 0.722, tyre: 0.05, bb: 0.29, chainstay: 0.49, wheelbase: 1.15, seat: [72, 0.5], head: [69.5, 0.18], stack: 0.655, rake: 0.05, saddle: 0.93, grip: 1.13, bar: 0.66, stem: [0.08, 30], crank: 0.17}),
    },
    {
        is: 'bike', id: 'ebike-trekking', name: t('Trekking-E-Bike', 'Trekking e-bike'), keywords: ['pedelec', 'e-bike', 'ebike', 'elektrorad', 'elektrofahrrad', 'suv', 'electric bike'],
        frame: 'diamond', sizeLabel: FRAME, size: 'm', bars: 'riser', saddle: 'sport', fork: 'suspension', gears: 'derailleur', ring: 0.075, sprocket: 0.095, brakes: 'disc', guards: true, chainguard: false, rack: true, lights: true,
        tread: 'touring', reflex: 'stripe', spokes: 32, stand: 'rear', poses: ['stand', 'lean', 'upright'], motor: {battery: 'tube'}, options: ['childSeat', 'lock'], bell: true, paint: '#474c52', bright: 'black',
        sizes: sml({wheel: 0.732, tyre: 0.055, bb: 0.29, chainstay: 0.46, wheelbase: 1.17, seat: [74, 0.48], head: [68, 0.14], stack: 0.66, rake: 0.05, saddle: 0.98, grip: 1.05, bar: 0.7, stem: [0.07, 12], crank: 0.17}),
    },
    {
        is: 'bike', id: 'bike-folding', name: t('Faltrad', 'Folding bike'), keywords: ['klapprad', 'faltrad', 'pendlerrad', 'folder', 'folding bike', 'commuter'],
        frame: 'fold', sizeLabel: FRAME, size: 'one', bars: 'flat', saddle: 'sport', fork: 'straight', gears: 'derailleur', ring: 0.092, sprocket: 0.05, brakes: 'rim', guards: true, chainguard: false, rack: true, lights: true,
        tread: 'touring', reflex: 'stripe', spokes: 20, stand: 'side', poses: ['stand', 'lean', 'upright'], options: [], bell: true, paint: '#2f5d8a', bright: 'aluminium',
        sizes: [{id: 'one', label: t('Einheitsgröße', 'One size'), wheel: 0.5, tyre: 0.045, bb: 0.28, chainstay: 0.4, wheelbase: 1.02, seat: [72, 0.42], head: [71, 0.12], stack: 0.4, rake: 0.04, saddle: 0.95, grip: 1.02, bar: 0.56, stem: [0.03, 0], crank: 0.17}],
    },
    {
        is: 'bike', id: 'bike-cargo', name: t('Lastenrad', 'Cargo bike'), keywords: ['lastenfahrrad', 'e-lastenrad', 'transportrad', 'bakfiets', 'long john', 'kindertransport', 'pedelec', 'cargo bike', 'box bike'],
        frame: 'cargo', sizeLabel: FRAME, size: 'one', bars: 'riser', saddle: 'city', fork: 'straight', gears: 'hub', ring: 0.075, sprocket: 0.042, brakes: 'disc', guards: true, chainguard: true, rack: true, lights: true,
        tread: 'touring', reflex: 'stripe', spokes: 36, stand: 'twin', poses: ['stand', 'lean'], motor: {battery: 'tube'}, options: ['lock'], bell: true, paint: '#3d4a3f', bright: 'black',
        sizes: [{id: 'one', label: t('Einheitsgröße', 'One size'), wheel: 0.66, tyre: 0.055, front: 0.5, bb: 0.3, chainstay: 0.47, wheelbase: 2.05, reach: 0.42, seat: [72, 0.48], head: [72, 0.16], stack: 0.62, rake: 0, saddle: 0.96, grip: 1.08, bar: 0.68, stem: [0.06, 20], crank: 0.17}],
    },
    {
        is: 'scooter', id: 'scooter-classic', name: t('Klassischer Roller', 'Classic scooter'), keywords: ['motorroller', 'roller', 'blechroller', 'oldtimer', 'moped', 'scooter', 'vintage'],
        look: 'classic', length: 1.8, bar: 0.69, mirrors: [0.8, 1.2], body: 0.6, wheelbase: 1.26, seat: 0.79, wheels: [[0.43, 0.09], [0.43, 0.09]], tail: 0.297, poses: ['stand', 'side'], paint: '#b8cfc4',
    },
    {
        is: 'scooter', id: 'scooter-modern', name: t('Moderner Roller', 'Modern scooter'), keywords: ['motorroller', 'roller', 'plastikroller', '125er', 'moped', 'scooter', 'maxi'],
        look: 'modern', length: 1.9, bar: 0.72, mirrors: [0.86, 1.22], body: 0.52, wheelbase: 1.3, seat: 0.775, wheels: [[0.485, 0.11], [0.51, 0.13]], tail: 0.342, poses: ['stand', 'side'], paint: '#2d3f55',
    },
];

export const FRAME_ID = 'frame', POSE = 'pose';
/** How far it leans on its stand, and against a wall on its other side. */
export const LEAN: Record<Pose, number> = {stand: 9, side: 11, lean: -13, upright: 0};
const RAD = Math.PI / 180;

/** Something round that a two-wheeler reaches furthest with, sideways or up: [x, y, radius, and the radius sideways if it is another]. */
type Reach = [number, number, number, number?];

export interface Stance {
    /** degrees to the left */
    lean: number;
    /** the height it turns about: the middle of the tyre's round */
    about: number;
    /** x and z of the rear axle's foot in the item */
    shift: P2;
    size: {w: number; d: number; h: number};
}

function stance(reach: Reach[], lean: number, about: number, back: number, length: number): Stance {
    const c = Math.cos(lean * RAD), s = Math.sin(lean * RAD);
    let lo = Infinity, hi = -Infinity, top = 0;
    for (const [x, y, r, rx = r] of reach) {
        const u = x * c + (y - about) * s, v = about + (y - about) * c - x * s;
        lo = Math.min(lo, u - rx);
        hi = Math.max(hi, u + rx);
        top = Math.max(top, v + r);
    }
    const mm = (v: number): number => Math.round(v * 1000) / 1000;
    return {lean, about, shift: [-(lo + hi) / 2, back - length / 2], size: {w: mm(hi - lo), d: mm(length), h: mm(top)}};
}

export interface BikeLayout extends Stance {
    kind: BikeKind;
    geo: Geo;
    pose: Pose;
    has: Record<Option, boolean>;
    r: number;
    /** the front wheel's radius */
    rf: number;
    /** side view */
    rear: P2;
    front: P2;
    bb: P2;
    seatTop: P2;
    /** where the saddle sits on its post */
    post: P2;
    headTop: P2;
    headLow: P2;
    /** down the steering axis, and square to it to the front */
    axis: P2;
    fore: P2;
    steerer: P2;
    clamp: P2;
    /** the handlebar's left half from the clamp to the end of the grip */
    bar: V3[];
    /** middle of each pedal, left and right */
    pedals: [V3, V3];
    /** how far the mudguard and its lamp reach behind the tyre */
    tail: number;
    /** top of the carrier */
    rack: number;
    /** top of the child seat's back */
    seatBack: number;
    /** where the charging plug goes in: [x, y, z] */
    socket?: V3;
}

/** The handlebar's left half as seen from its clamp: [x, up, forward]; the grip is its last piece. */
function barHalf(kind: BikeKind, w: number): V3[] {
    const h = w / 2;
    switch (kind.bars) {
        case 'flat': return [[0, 0, 0], [0.07, 0, 0], [0.13, 0.012, -0.004], [h - 0.13, 0.016, -0.02], [h, 0.016, -0.045]];
        case 'riser': return [[0, 0, 0], [0.05, 0, 0], [0.12, 0.032, -0.006], [h - 0.13, 0.036, -0.022], [h, 0.036, -0.052]];
        case 'high': return [[0, 0, 0], [0.04, 0, 0], [0.1, 0.07, -0.004], [h - 0.11, 0.08, -0.012], [h, 0.08, -0.03]];
        case 'city': return [[0, 0, 0], [0.05, 0, 0.004], [0.14, 0.05, -0.004], [h - 0.07, 0.075, -0.07], [h - 0.02, 0.075, -0.115], [h, 0.072, -0.245]];
        case 'drop': return [[0, 0, 0], [h - 0.06, 0, 0], [h - 0.008, 0, 0.03], [h, -0.004, 0.08], [h, -0.045, 0.1], [h, -0.1, 0.082], [h + 0.006, -0.128, 0.03], [h + 0.012, -0.132, -0.045]];
    }
}
/** How far over the clamp the grips are. */
const rise = (kind: BikeKind): number => ({flat: 0.016, riser: 0.036, high: 0.08, city: 0.074, drop: 0}[kind.bars]);
export const hoodTop = 0.052;
/** The box of a cargo bike: its floor and its rim over the ground, how wide it is below and above. */
export const CARGO = {floor: 0.3, top: 0.64, low: 0.46, wide: 0.6};

export const isBike = (k: Kind): k is BikeKind => k.is === 'bike';
export const geoOf = (k: BikeKind, p: Params): Geo => k.sizes.find(g => g.id === p[FRAME_ID]) ?? k.sizes.find(g => g.id === k.size)!;
export const poseOf = (k: Kind, p: Params): Pose => k.poses.find(x => x === p[POSE]) ?? k.poses[0]!;

export function bikeLayout(kind: BikeKind, p: Params = {}): BikeLayout {
    const g = geoOf(kind, p), pose = poseOf(kind, p), r = g.wheel / 2, rf = (g.front ?? g.wheel) / 2;
    const has = {basket: false, childSeat: false, lock: false};
    for (const o of kind.options) has[o] = p[o] === true;
    const bb: P2 = [Math.sqrt(g.chainstay ** 2 - (r - g.bb) ** 2), g.bb];
    const sa = g.seat[0] * RAD, ha = g.head[0] * RAD, axis: P2 = [Math.cos(ha), -Math.sin(ha)], fore: P2 = [Math.sin(ha), Math.cos(ha)];
    const seatTop: P2 = [bb[0] - g.seat[1] * Math.cos(sa), bb[1] + g.seat[1] * Math.sin(sa)];
    const along = (g.saddle - 0.055 - bb[1]) / Math.sin(sa), post: P2 = [bb[0] - along * Math.cos(sa), g.saddle - 0.055];
    // the front axle lies beside the steering axis by the fork's offset, at the wheel's height: that says how long the fork is and where the head tube is
    const down = (g.stack + g.bb + g.rake * fore[1] - rf) / Math.sin(ha);
    const headTop: P2 = [g.reach === undefined ? g.wheelbase - down * axis[0] - g.rake * fore[0] : bb[0] + g.reach, g.bb + g.stack];
    const headLow: P2 = [headTop[0] + axis[0] * g.head[1], headTop[1] + axis[1] * g.head[1]];
    const clampY = g.grip - rise(kind), sy = clampY - g.stem[0] * Math.sin(g.stem[1] * RAD), up = Math.max(0.012, (sy - headTop[1]) / Math.sin(ha));
    const steerer: P2 = [headTop[0] - axis[0] * up, headTop[1] - axis[1] * up];
    const clamp: P2 = [steerer[0] + g.stem[0] * Math.cos(g.stem[1] * RAD), steerer[1] + g.stem[0] * Math.sin(g.stem[1] * RAD)];
    const bar = barHalf(kind, g.bar).map(([x, y, z]): V3 => [x, clamp[1] + y, clamp[0] + z]);
    // the right crank points to the front and a little down, where it is in nobody's way
    const turn = 22 * RAD, out = (kind.motor ? 0.1 : kind.bars === 'drop' ? 0.075 : g.crank < 0.15 ? 0.07 : 0.09) + 0.045;
    const pedals: [V3, V3] = [[out, bb[1] + g.crank * Math.sin(turn), bb[0] - g.crank * Math.cos(turn)], [-out, bb[1] - g.crank * Math.sin(turn), bb[0] + g.crank * Math.cos(turn)]];
    const tail = kind.guards ? 0.016 : 0, rack = g.wheel + 0.04, seatBack = rack + 0.52, end = bar.at(-1)!;
    // a grip that points sideways ends in a flat face
    const flatEnd = kind.bars === 'city' || kind.bars === 'drop' ? 0.018 : 0.004;
    const reach: Reach[] = [[0, g.tyre / 2, g.tyre / 2], [0, g.wheel - g.tyre / 2, g.tyre / 2], [0, g.saddle, 0]];
    for (const a of [-1, 1]) {
        reach.push([a * end[0], end[1], 0.018, flatEnd], [a * bar.at(-2)![0], bar.at(-2)![1], 0.018], [a * (out + 0.046), pedals[a > 0 ? 0 : 1][1], 0.002], [a * (kind.saddle === 'city' ? 0.1 : 0.07), g.saddle - 0.012, 0.01]);
        if (kind.bars === 'drop') reach.push([a * g.bar / 2, clamp[1] + hoodTop - 0.02, 0.02]);
        if (kind.frame === 'cargo') reach.push([a * 0.3, CARGO.top, 0.014], [a * 0.24, CARGO.floor, 0]);
        if (has.childSeat) reach.push([a * 0.13, seatBack - 0.03, 0.03], [a * 0.19, rack + 0.2, 0.012], [a * 0.2, rack - 0.29, 0.025]);
    }
    const lean = LEAN[kind.stand === 'twin' && pose === 'stand' ? 'upright' : pose], length = g.wheelbase + r + rf + tail;
    const st = stance(reach, lean, g.tyre / 2, r + tail, length);
    const socket: V3 | undefined = kind.motor?.battery === 'rack' ? [0.066, rack - 0.045, 0.1]
        : kind.motor ? [0.04, bb[1] + 0.17, bb[0] + 0.17 * (headLow[0] - bb[0]) / (headLow[1] - bb[1])] : undefined;
    return {
        ...st, kind, geo: g, pose, has, r, rf, rear: [0, r], front: [g.wheelbase, rf], bb, seatTop, post, headTop, headLow, axis, fore, steerer, clamp, bar, pedals, tail, rack, seatBack,
        ...(socket ? {socket} : {}),
    };
}

export interface ScooterLayout extends Stance {
    kind: ScooterKind;
    pose: Pose;
    /** the axles, in the side view */
    rear: P2;
    front: P2;
    /** middle of the handlebar and of each mirror's glass */
    bar: P2;
    mirror: V3;
}

export function scooterLayout(kind: ScooterKind, p: Params = {}): ScooterLayout {
    const pose = poseOf(kind, p), [f, b] = kind.wheels, rear: P2 = [0, b[0] / 2], front: P2 = [kind.wheelbase, f[0] / 2];
    const bar: P2 = [kind.wheelbase - (kind.look === 'classic' ? 0.36 : 0.4), kind.look === 'classic' ? 1.0 : 1.03], mirror: V3 = [kind.mirrors[0] / 2 - 0.055, kind.mirrors[1] - 0.05, bar[0] + 0.02];
    const reach: Reach[] = [[0, b[1] / 2, b[1] / 2]];
    for (const a of [-1, 1]) reach.push([a * mirror[0], mirror[1], 0.05], [a * kind.bar / 2, bar[1], 0.02], [a * (kind.body / 2 - 0.05), 0.5, 0.05], [a * (kind.body / 2 - 0.05), 0.3, 0.03], [a * (kind.body / 2 + 0.008), 0.31, 0]);
    return {...stance(reach, LEAN[pose === 'stand' ? 'upright' : pose], b[1] / 2, kind.tail, kind.length), kind, pose, rear, front, bar, mirror};
}

/** Where a point of the two-wheeler is in the item: leaning, and in the middle of its box. [x, y, z] */
export function placed(s: Stance, [x, y, z]: V3): V3 {
    const c = Math.cos(s.lean * RAD), k = Math.sin(s.lean * RAD);
    return [x * c + (y - s.about) * k + s.shift[0], s.about + (y - s.about) * c - x * k, z + s.shift[1]];
}

/** What goes with two-wheelers and neither leans nor has a frame size: a trailer, a kick scooter, a rack, a hook. In the item's own axes. */
export interface Thing {
    id: string;
    name: Text;
    keywords: string[];
    mount: 'floor' | 'wall';
    elevation?: number;
    size: {w: number; d: number; h: number};
    /** it is as wide as it has places: how many it comes with, how wide each is, and what is left over at its ends */
    places?: {usual: number; each: number; ends: number};
    /** where a charging plug goes in */
    socket?: V3;
}
export const PLACES = 'places';
export const THINGS: readonly Thing[] = [
    {id: 'bike-trailer', name: t('Fahrradanhänger für Kinder', 'Child bike trailer'), keywords: ['kinderanhänger', 'anhänger', 'fahrrad', 'zweisitzer', 'trailer', 'child carrier'], mount: 'floor', size: {w: 0.8, d: 1.4, h: 0.915}},
    {id: 'kick-scooter', name: t('E-Tretroller', 'Electric kick scooter'), keywords: ['e-scooter', 'tretroller', 'elektroroller', 'scooter', 'roller', 'kick scooter'], mount: 'floor', size: {w: 0.46, d: 1.12, h: 1.16}, socket: [0.078, 0.13, 0.1]},
    {id: 'bike-rack', name: t('Fahrradständer', 'Bicycle rack'), keywords: ['reihenständer', 'fahrradparker', 'radständer', 'fahrrad', 'bike rack', 'cycle stand'], mount: 'floor', size: {w: 1.54, d: 0.4, h: 0.4}, places: {usual: 4, each: 0.36, ends: 0.1}},
    {id: 'bike-hook', name: t('Wandhaken fürs Fahrrad', 'Wall hook for a bicycle'), keywords: ['wandhalter', 'fahrradhalter', 'fahrradaufhängung', 'haken', 'fahrrad', 'bike hook', 'wall mount'], mount: 'wall', elevation: 1.85, size: {w: 0.09, d: 0.32, h: 0.14}},
];
export const thingSize = (x: Thing, p: Params): {w: number; d: number; h: number} =>
    (x.places ? {...x.size, w: Math.round((Math.max(1, Math.round(Number(p[PLACES] ?? x.places.usual))) * x.places.each + x.places.ends) * 1000) / 1000} : x.size);
