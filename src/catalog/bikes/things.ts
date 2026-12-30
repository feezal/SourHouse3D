// What goes with two-wheelers: a child trailer, an electric kick scooter, a rack for the floor and a hook for the wall.
// Made in the item's own axes (x across, y up, z to the front), in the sizes of layout.ts.
import {Model, extrude, lacquer, lathe, plastic, roundPath, spline} from '../kit/index.ts';
import type {Shaper} from '../kit/index.ts';
import type {ItemPart, Params} from '../types.ts';
import {thingSize} from './layout.ts';
import type {P2, Thing, V3} from './layout.ts';

const RAD = Math.PI / 180;
const RED = lacquer('#a81b19', 'high'), LENS = lacquer('#f1f4f2', 'high'), DARK = plastic('#17181a', 'satin'), SCREEN = lacquer('#0d1a21', 'high'), AMBER = lacquer('#e08a1c', 'high');

/** A small wheel with its axle along x: tyre, rim, hub and spokes. */
function wheel(m: Model, at: V3, R: number, wide: number, o: {rims: string; spokes?: number; motor?: boolean}): void {
    const t = wide / 2, rc = R - t, prof: P2[] = [], turned = {roll: 90};
    for (let i = 0; i <= 10; i++) { const a = (-126 + 25.2 * i) * RAD; prof.push([rc + t * Math.cos(a), t * Math.sin(a)]); }
    m.slot('rubber').add(lathe(prof, 40, {crease: 60}), at, turned);
    const hw = t * 0.7, r2 = rc - t * 0.6, r1 = r2 - 0.016;
    m.slot(o.rims).add(lathe([[r2 + 0.005, hw], [r2, hw], [r1, 0], [r2, -hw], [r2 + 0.005, -hw]], 40, {crease: 50}), at, turned);
    if (o.motor) { m.slot(o.rims).cylinder([at[0] - t * 0.8, at[1], at[2]], r1 + 0.004, t * 1.6, {roll: 90, seg: 24, edge: 0.008}); return; }
    m.slot(o.rims).cylinder([at[0] - 0.03, at[1], at[2]], 0.018, 0.06, {roll: 90, seg: 10});
    for (let i = 0; i < (o.spokes ?? 0); i++) {
        const a = (i * 360 / o.spokes!) * RAD, side = i % 2 ? 1 : -1;
        m.slot(o.rims).tube([[at[0] + side * 0.024, at[1] + 0.016 * Math.sin(a), at[2] + 0.016 * Math.cos(a)], [at[0], at[1] + (r1 + 0.002) * Math.sin(a), at[2] + (r1 + 0.002) * Math.cos(a)]], 0.0012, {sides: 3, caps: false});
    }
}

function trailer(m: Model): void {
    const frame = m.slot('frame'), fabric = m.slot('fabric'), tub = m.slot('tub'), glass = m.slot('window', {glass: true, doubleSided: true}), x = 0.3;
    for (const a of [-1, 1]) {
        wheel(m, [a * 0.37, 0.25, -0.28], 0.25, 0.045, {rims: 'rims', spokes: 20});
        frame.cylinder([a * 0.37 - 0.034, 0.25, -0.28], 0.008, 0.062, {roll: 90, seg: 8});
    }
    // its outline from the side: back, roof, the window that falls to the front
    const A: P2 = [-0.68, 0.27], B: P2 = [-0.64, 0.86], C: P2 = [-0.28, 0.9], D: P2 = [0.16, 0.5], E: P2 = [0.16, 0.27], at = ([z, y]: P2, sx: number): V3 => [sx, y, z];
    frame.tube(roundPath([[-x, 0.27, -0.68], [x, 0.27, -0.68], [x, 0.27, 0.16], [-x, 0.27, 0.16]], 0.05, 3, true), 0.014, {closed: true, sides: 8});
    for (const a of [-1, 1]) {
        frame.tube(roundPath([A, B, C, D, E].map(p => at(p, a * x)), 0.07, 4), 0.014, {sides: 8});
        fabric.add(extrude([A, B, C, D, E], 0.004, {axis: 'x'}), [a * (x - 0.004), 0, 0]);
        tub.add(extrude([[-0.685, 0.262], [-0.676, 0.46], [0.164, 0.46], [0.164, 0.262]], 0.008, {axis: 'x'}), [a * (x - 0.002), 0, 0]);
        glass.add(extrude([[-0.5, 0.52], [-0.52, 0.8], [-0.3, 0.845], [0, 0.6], [0, 0.52]], 0.003, {axis: 'x', r: 0}), [a * (x - 0.001), 0, 0]);
        frame.tube([[a * 0.24, 0.27, 0.16], [a * 0.37, 0.25, -0.2]], 0.01, {sides: 6});
    }
    for (const p of [B, C, D]) frame.tube([at(p, -x), at(p, x)], 0.012, {sides: 8});
    // skins across: back, roof, the clear front, the tub's nose and its floor
    const across = (s: Shaper, from: P2, to: P2, flip: boolean): void => {
        s.surface(2, 2, (u, v) => [(flip ? 1 - 2 * u : 2 * u - 1) * (x - 0.006), from[1] + (to[1] - from[1]) * v, from[0] + (to[0] - from[0]) * v]);
    };
    across(m.slot('fabric', {doubleSided: true}), A, B, true);
    across(m.slot('fabric', {doubleSided: true}), B, C, true);
    across(glass, C, D, true);
    across(m.slot('tub', {doubleSided: true}), E, D, false);
    tub.box([0, 0.252, -0.26], [0.58, 0.016, 0.84], {r: 0.004, seg: 1});
    // the bar it is pushed by, the drawbar to the bicycle's rear axle, reflectors
    frame.tube(roundPath([[-0.29, 0.8, -0.645], [-0.29, 0.9, -0.686], [0.29, 0.9, -0.686], [0.29, 0.8, -0.645]], 0.04, 3), 0.014, {sides: 8});
    frame.tube(roundPath([[0.3, 0.27, 0.1], [0.33, 0.27, 0.32], [0.12, 0.3, 0.6], [0.06, 0.3, 0.684]], 0.1, 4), 0.016, {sides: 8});
    m.slot('hitch', {finish: DARK}).sphere([0.06, 0.284, 0.684], 0.016, {seg: 8});
    for (const a of [-1, 1]) m.slot('tail', {finish: RED}).box([a * 0.2, 0.36, -0.688], [0.08, 0.04, 0.012], {r: 0.004, seg: 1});
}

function kickScooter(m: Model, socket: V3): void {
    const paint = m.slot('paint'), steel = m.slot('steel'), grip = m.slot('deck'), R = 0.108, zf = 0.45, zr = -0.45;
    wheel(m, [0, R, zf], R, 0.05, {rims: 'paint', motor: true});
    wheel(m, [0, R, zr], R, 0.05, {rims: 'paint', spokes: 0});
    paint.cylinder([-0.02, R, zr], 0.05, 0.04, {roll: 90, seg: 16});
    // the deck with its mat, and the neck that rises to the stem
    paint.box([0, 0.105, -0.07], [0.15, 0.05, 0.62], {r: 0.02, seg: 2});
    grip.box([0, 0.155, -0.07], [0.128, 0.004, 0.56], {r: 0.002, seg: 1});
    paint.tube(roundPath([[0, 0.13, 0.2], [0, 0.15, 0.32], [0, 0.245, 0.405]], 0.06, 4), 0.026, {sides: 10});
    for (const a of [-1, 1]) {
        paint.tube([[a * 0.04, 0.25, 0.41], [a * 0.04, R, zf]], 0.012, {sides: 8});
        paint.tube([[a * 0.045, 0.125, -0.36], [a * 0.04, R, zr]], 0.012, {sides: 8});
    }
    // mudguards; the rear one carries the light
    const guard = (z: number, from: number, to: number): void => {
        paint.surface(8, 4, (u, v) => { const deg = from + (to - from) * u, a = (0.5 - v) * Math.PI, r = R + 0.016 - 0.014 * (1 - Math.cos(a)); return [0.034 * Math.sin(a), R + r * Math.sin(deg * RAD), z + r * Math.cos(deg * RAD)]; }, {thickness: 0.003});
    };
    guard(zf, 40, 150);
    guard(zr, 30, 140);
    m.group({at: [0, R, zr], tilt: 46}, () => m.slot('tail', {finish: RED}).box([0, R + 0.012, 0], [0.04, 0.016, 0.03], {r: 0.004, seg: 1}));
    // the stem, the joint it folds at, the handlebar with display, lever and lamp
    const foot: V3 = [0, 0.25, 0.408], top: V3 = [0, 1.13, 0.24];
    paint.tube([foot, top], 0.021, {sides: 12});
    steel.box([0, 0.235, 0.408], [0.058, 0.06, 0.062], {r: 0.012, seg: 2});
    steel.tube([[0.03, 0.27, 0.4], [0.036, 0.36, 0.378]], 0.006, {sides: 6});
    steel.tube([[-0.19, 1.14, 0.24], [0.19, 1.14, 0.24]], 0.011, {sides: 8});
    paint.tube([[-0.03, 1.14, 0.24], [0.03, 1.14, 0.24]], 0.024, {sides: 12});
    for (const a of [-1, 1]) grip.tube([[a * 0.12, 1.14, 0.24], [a * 0.226, 1.14, 0.24]], 0.0165, {sides: 12}).tube([[a * 0.218, 1.14, 0.24], [a * 0.23, 1.14, 0.24]], 0.018, {sides: 12});
    steel.tube([[-0.115, 1.132, 0.262], [-0.2, 1.128, 0.272]], 0.005, {sides: 6});
    steel.sphere([0.085, 1.134, 0.24], 0.018, {from: 0, seg: 10});
    m.slot('screen', {finish: SCREEN}).box([0, 1.147, 0.236], [0.062, 0.01, 0.04], {r: 0.003, seg: 1});
    m.slot('dark', {finish: DARK}).lathe([0, 1.02, 0.282], [[0, 0], [0.014, 0], [0.024, 0.02], [0.024, 0.032]], {tilt: -90, seg: 12});
    m.slot('lens', {finish: LENS}).lathe([0, 1.02, 0.282], [[0.024, 0.032], [0.012, 0.035], [0, 0.036]], {tilt: -90, seg: 12});
    m.slot('dark', {finish: DARK}).tube([[-0.1, 1.13, 0.262], [-0.06, 1.06, 0.3], [-0.012, 0.92, 0.3], [-0.012, 0.8, 0.325]], 0.003, {sides: 5});
    for (const a of [-1, 1]) m.slot('amber', {finish: AMBER}).box([a * 0.076, 0.12, -0.3], [0.003, 0.014, 0.05], {r: 0});
    // the stand, and the socket under its cap
    steel.tube([[0.07, 0.11, -0.1], [0.15, 0.008, -0.14]], 0.006, {sides: 6});
    m.slot('dark', {finish: DARK}).cylinder([socket[0] - 0.004, socket[1], socket[2]], 0.011, 0.006, {roll: -90, seg: 12});
}

function rack(m: Model, w: number, x: Thing): void {
    const s = m.slot('steel'), {each, ends} = x.places!, n = Math.round((w - ends) / each);
    for (const z of [-0.18, 0.18]) s.box([0, 0, z], [w, 0.03, 0.04], {r: 0.004, seg: 1});
    for (let i = 0; i < n; i++) {
        // every other place stands high, so that the handlebars of neighbours pass each other
        const at = -w / 2 + ends / 2 + (i + 0.5) * each, high = i % 2 ? 0.27 : 0.389;
        for (const a of [-1, 1]) s.tube(roundPath([[at + a * 0.035, 0.02, 0.18], [at + a * 0.035, high, 0.1], [at + a * 0.035, high, -0.06], [at + a * 0.035, 0.02, -0.18]], 0.06, 4), 0.011, {sides: 8});
        s.tube([[at - 0.035, high - 0.03, 0.02], [at + 0.035, high - 0.03, 0.02]], 0.006, {sides: 6});
    }
}

function hook(m: Model): void {
    const s = m.slot('steel'), back = -0.16;
    s.box([0, 0, back + 0.006], [0.09, 0.14, 0.012], {r: 0.004, seg: 1});
    for (const y of [0.025, 0.115]) m.slot('screw', {finish: {material: 'metal', params: {kind: 'steel'}}}).cylinder([0, y, back + 0.012], 0.007, 0.003, {tilt: -90, seg: 8});
    const arm = spline([[0, 0.095, back + 0.01], [0, 0.088, -0.02], [0, 0.068, 0.07], [0, 0.036, 0.108], [0, 0.03, 0.13], [0, 0.052, 0.144], [0, 0.11, 0.146]] as V3[], 3);
    s.tube(arm, 0.009, {sides: 8});
    m.slot('pad').tube(arm.slice(Math.floor(arm.length * 0.45)), 0.0135, {sides: 10});
    s.tube([[0, 0.02, back + 0.01], [0, 0.074, 0.05]], 0.007, {sides: 6});
}

/** The parts of a trailer, a kick scooter, a rack or a hook in its own size. */
export function buildThing(x: Thing, p: Params): ItemPart[] {
    const m = new Model();
    if (x.id === 'bike-trailer') trailer(m);
    else if (x.id === 'kick-scooter') kickScooter(m, x.socket!);
    else if (x.places) rack(m, thingSize(x, p).w, x);
    else hook(m);
    return m.parts();
}
