// The folding attic stair: a hatch in the ceiling, its lid, and a ladder in sections that lies folded on the lid and reaches the floor
// when it is let down.
//
// It is a `Stair` like the others (model/types.ts, StairHatch): x, y is where the line through the noses of its treads meets the floor,
// `rotation` the way up, towards the end of the hatch where the lid hangs. How it moves is worked out from that hinge: `s` runs along the
// lid away from it, `p` square to the lid towards whoever climbs; both turn with the lid.
import type {Finish, HomeDoc, Id, Pt, Stair} from '../model/types.ts';
import {floorToFloor, levelAbove, levelOf} from '../model/doc.ts';
import {openingPlace} from './openings.ts';
import {intersectConvex, positive} from './clip.ts';
import {roofCover} from './roof.ts';
import type {StairHint, StairLayout, StairLine, StairStep} from './stairs.ts';
import {add, area, deg, mul, norm, pt, r4, rad, rotate, sub} from './vec.ts';

/** What the parts measure, and what a new one is like (metres, degrees). */
export const FOLDING = {
    length: 1.2, width: 0.7, angle: 66, rung: 0.235, headroom: 1.8,
    /** the boards that line the opening, and the gap between them and the lid */
    casing: 0.02, gap: 0.004,
    lid: 0.025, /** the ladder's sides, square to the slope, and the air between them and the lid */ depth: 0.08, air: 0.01,
    /** the ladder begins so far from the hinge */
    top: 0.04,
} as const;
/** The openings one can buy a stair for: length × width. */
export const HATCHES: readonly (readonly [number, number])[] = [[1.1, 0.6], [1.2, 0.6], [1.2, 0.7], [1.3, 0.7], [1.4, 0.7]];
/** steeper is no way down with something in one's hands, flatter the ladder bends */
const STEEP = 78, FLAT = 52;

/** Lid and frame as long as nothing is chosen: painted white, like the ceiling around them. */
export const HATCH_WHITE: Finish = {material: 'lacquer', color: '#f1f0ec'};

export const isFolding = (s: Pick<Stair, 'preset'>): boolean => s.preset === 'folding';
export const hatchOf = (s: Pick<Stair, 'hatch'>): NonNullable<Stair['hatch']> => s.hatch ?? {length: FOLDING.length};
/** Folded out far enough to stand on? */
export const isFoldedOut = (s: Pick<Stair, 'hatch'>): boolean => (s.hatch?.open ?? 0) > 0.98;

/** Folded out onto the floor, or up into the ceiling. */
export function foldStair(s: Stair, out: boolean): void {
    const {open: _, ...hatch} = hatchOf(s);
    s.hatch = out ? {...hatch, open: 1} : hatch;
}

/** the hinge lies so far inside the end of the opening */
const INSET = FOLDING.casing + FOLDING.gap;
/** the noses of the treads lie so far above the lid's lower face */
const NOSES = FOLDING.lid + FOLDING.air + FOLDING.depth;

/** Rounded to whole millimetres the reach that gives an angle. */
export function reachFor(angle: number, clear: number): number {
    const a = rad(Math.min(STEEP, Math.max(FLAT, angle)));
    return r4(Math.round(((clear * Math.cos(a) + NOSES) / Math.sin(a) + INSET) * 1e3) / 1e3);
}
/** How steep the ladder stands, in degrees, when it reaches so far. */
export function angleOfReach(reach: number, clear: number): number {
    const r = Math.max(0.05, reach - INSET);
    return deg(Math.atan2(clear, r) + Math.asin(Math.min(1, NOSES / Math.hypot(clear, r))));
}

export interface Fold {
    /** radians */
    angle: number;
    /** the hatch, along the way up and across */
    length: number;
    width: number;
    /** from the foot to the end of the hatch where the lid hangs */
    reach: number;
    inset: number;
    /** the clear height: where the hinge is */
    clear: number;
    /** of the ladder */
    ladder: number;
    noses: number;
    /** where the line of the noses meets the floor */
    foot: number;
    treads: {/** above the floor */ z: number; s: number}[];
    /** the ladder's sections, from the lid down: from where to where */
    sections: [number, number][];
    /** from floor to floor, and how many steps that is with the last one onto the attic's floor */
    rise: number;
    steps: number;
}

export function foldOf(stair: Pick<Stair, 'segments' | 'width' | 'hatch'>, rise: number, clear: number): Fold {
    const flight = stair.segments[0], reach = Math.max(0.3, flight?.type === 'flight' ? flight.length : 1.2), width = Math.max(0.3, stair.width);
    const c = Math.max(0.6, Math.min(clear, rise - 0.01)), length = Math.max(0.4, hatchOf(stair).length), angle = rad(angleOfReach(reach, c));
    const sin = Math.sin(angle), cos = Math.cos(angle), foot = (c + NOSES * cos) / sin;
    const steps = Math.min(200, Math.max(3, Math.round(rise / FOLDING.rung))), each = rise / steps;
    const treads: Fold['treads'] = [];
    for (let k = 1; k < steps && k * each < c - 0.06; k++) treads.push({z: k * each, s: (c + NOSES * cos - k * each) / sin});
    // as few sections as fit on the lid, parted between two treads, near the middle
    const cuts = treads.map((t, i) => (t.s + (treads[i - 1]?.s ?? foot)) / 2).slice(1).flatMap(v => [v, v - 0.05, v + 0.05]), room = length - 2 * INSET - FOLDING.top - 0.02;
    const lies = (at: readonly number[]): boolean => {
        // the first lies on the lid, the next one goes back from its end, the one after that forward again
        let s = at[1]!, way = -1;
        if (s > room + FOLDING.top) return false;
        for (let i = 2; i < at.length; i++) {
            if (at[i]! < at[i - 1]! + 0.1) return false;
            s += way * (at[i]! - at[i - 1]!);
            way = -way;
            if (s < 0 || s > length - 2 * INSET) return false;
        }
        return true;
    };
    let ends: number[] = [FOLDING.top, foot];
    for (let n = 2; n <= 8; n++) {
        const even = Array.from({length: n - 1}, (_, i) => FOLDING.top + ((foot - FOLDING.top) * (i + 1)) / n);
        const near = even.map(want => cuts.toSorted((a, b) => Math.abs(a - want) - Math.abs(b - want)).slice(0, n < 5 ? 5 : 2));
        // as even as it goes
        const all = near.reduce<number[][]>((list, some) => list.flatMap(l => some.map(c => [...l, c])), [[]]).map(l => [FOLDING.top, ...l, foot]);
        const off = (l: number[]): number => even.reduce((sum, want, i) => sum + Math.abs(l[i + 1]! - want), 0);
        const best = all.filter(lies).toSorted((a, b) => off(a) - off(b))[0];
        ends = best ?? all.find(l => l.every((v, i) => !i || v > l[i - 1]!)) ?? ends;
        if (best) break;
    }
    const sections = ends.slice(1).map((b, i): [number, number] => [ends[i]!, b]);
    return {angle, length, width, reach, inset: INSET, clear: c, ladder: Math.min(0.6, Math.max(0.28, width - 0.2)), noses: NOSES, foot, treads, sections, rise, steps};
}

/** The hatch as it lies in the plan: what is held on to when anything about the stair changes. */
export interface HatchPlace {
    c: Pt;
    rotation: number;
    length: number;
    width: number;
    reach: number;
}
const ahead = (rotation: number): Pt => rotate(pt(0, -1), rotation);
export function hatchPlace(s: Pick<Stair, 'x' | 'y' | 'rotation' | 'width' | 'segments' | 'hatch'>): HatchPlace {
    const f = s.segments[0], reach = f?.type === 'flight' ? f.length : 1.2, {length} = hatchOf(s);
    return {c: add(s, mul(ahead(s.rotation), reach - length / 2)), rotation: s.rotation, length, width: s.width, reach};
}
/** The stair whose hatch lies there. */
export function atHatch(p: HatchPlace, was: Stair['hatch']): Pick<Stair, 'x' | 'y' | 'rotation' | 'width' | 'segments' | 'hatch'> {
    const length = r4(Math.min(4, Math.max(0.4, p.length))), reach = r4(Math.max(0.4, p.reach)), foot = add(p.c, mul(ahead(p.rotation), length / 2 - reach));
    return {
        x: r4(foot.x), y: r4(foot.y), rotation: r4(((p.rotation % 360) + 360) % 360), width: r4(Math.min(3, Math.max(0.3, p.width))),
        segments: [{type: 'flight', length: reach}], hatch: {...was, length},
    };
}
/** A new one whose hatch lies there: folded out, so that one sees where the ladder comes to stand. */
export function newFolding(id: Id, levelId: Id, place: HatchPlace): Stair {
    return {id, levelId, ...atHatch(place, {length: place.length, open: 1}), preset: 'folding', style: 'open', railing: 'none', treads: {material: 'wood', params: {species: 'spruce'}}};
}
/** Another size. `hold` is what stays: -1 the end at the foot or the left side, 1 the end at the hinge or the right side, 0 the middle. */
export function resizeHatch(p: HatchPlace, axis: 'length' | 'width', value: number, hold: -1 | 0 | 1): HatchPlace {
    const v = r4(Math.min(axis === 'length' ? 4 : 3, Math.max(axis === 'length' ? 0.4 : 0.3, value)));
    const d = axis === 'length' ? ahead(p.rotation) : rotate(pt(1, 0), p.rotation), by = ((p[axis] - v) * hold) / 2;
    return {...p, [axis]: v, c: add(p.c, mul(d, by))};
}
/** Hung from its other end: the hatch stays, the ladder comes down the other way. */
export const turnHatch = (p: HatchPlace): HatchPlace => ({...p, rotation: (p.rotation + 180) % 360});
/** The reach within what the ladder can do under a ceiling so high. */
export const fitReach = (reach: number, clear: number): number => r4(Math.min(reachFor(FLAT, clear), Math.max(reachFor(STEEP, clear), reach)));

/** Its corners, the two at the hinge last. */
export function hatchCorners(p: HatchPlace): Pt[] {
    const l = p.length / 2, w = p.width / 2;
    return [[-w, l], [w, l], [w, -l], [-w, -l]].map(([x, y]) => add(p.c, rotate(pt(x!, y!), p.rotation)));
}

/** The clear height under the ceiling a stair of the document hangs in. */
export const clearOf = (doc: HomeDoc, levelId: Id): number => Math.min(levelOf(doc, levelId)?.height ?? 2.5, floorToFloor(doc, levelId) - 0.01);

const STAND = 0.3;
/** `steps` only when one can stand on them. */
export function layoutFolding(stair: Stair, rise: number, clear = rise - 0.25): StairLayout {
    const f = foldOf(stair, rise, clear), w = f.ladder / 2, out = isFoldedOut(stair), each = f.rise / f.steps, going = each / Math.tan(f.angle);
    const at = (x: number, d: number): Pt => add(stair, rotate(pt(x, -d), stair.rotation));
    const steps = f.treads.map(({z}, i): StairStep => {
        // one gets onto the first tread from in front of the ladder: it is so steep that nobody comes to stand between its sides
        const a = i ? (i + 1) * going : -STAND, b = i === f.treads.length - 1 ? f.reach : (i + 2) * going;
        return {number: i + 1, kind: 'step', z, front: [at(-w, a), at(w, a)], back: [at(-w, b), at(w, b)], polygon: [at(-w, a), at(-w, b), at(w, b), at(w, a)], at: [Math.max(0, a), Math.max(0, a)]};
    });
    const place = hatchPlace(stair), hatch = hatchCorners(place), before = f.reach - f.length, end = at(0, f.reach);
    const W = f.width / 2;
    // the hatch, and the ladder where it stands out from under it
    const outline = [at(-W, before), at(-W, f.reach), at(W, f.reach), at(W, before), ...(out && before > 1e-3 ? [at(w, before), at(w, 0), at(-w, 0), at(-w, before)] : [])];
    return {
        steps: out ? steps : [], walkingLine: [at(0, 0), end], left: [at(-w, 0), at(-w, f.reach)], right: [at(w, 0), at(w, f.reach)], outline, hatch,
        facts: {steps: f.steps, rise: each, going, rule: 2 * each + going, run: f.reach, pitch: deg(f.angle), winderInner: null, rating: 'steep', hints: []},
        end: {...end, rotation: ((stair.rotation % 360) + 360) % 360}, rise: f.rise,
    };
}

/** Its symbol: the hatch dashed over the storey it hangs in, with the ladder as far as it reaches; on the floor above the opening. */
export function foldingSymbol(stair: StairLayout, above: boolean): StairLine[] {
    const hatch = stair.hatch!, [a, b, c, d] = hatch as [Pt, Pt, Pt, Pt], out: StairLine[] = [];
    const [foot, end] = stair.walkingLine as [Pt, Pt], up = norm(sub(end, foot)), open = stair.steps.length > 0;
    const arrow = (to: Pt, dir: Pt): StairLine => ({style: 'arrow', points: [add(to, mul(rotate(dir, 150), 0.12)), to, add(to, mul(rotate(dir, -150), 0.12))]});
    if (above) {
        out.push({style: 'outline', points: hatch, closed: true}, {style: 'step', points: [a, c]}, {style: 'step', points: [b, d]});
        return out;
    }
    if (open) {
        out.push({style: 'outline', points: [...stair.left, ...stair.right.toReversed()], closed: true});
        const tread = (k: number): Pt[] => [stair.left, stair.right].map(([a, b]) => add(a!, mul(norm(sub(b!, a!)), k * stair.facts.going)));
        for (const s of stair.steps) out.push({style: 'step', points: tread(s.number)});
    } else out.push({style: 'reach', points: [stair.left[1]!, stair.left[0]!, stair.right[0]!, stair.right[1]!]});
    out.push({style: 'hatch', points: hatch, closed: true}, {style: 'walk', points: [add(foot, mul(up, 0.08)), end]}, arrow(end, up));
    return out;
}

/** What is in its way where it hangs, and how high it is over the place where one gets off. */
export function foldingFacts(doc: HomeDoc, stair: Stair, layout: StairLayout): {hints: StairHint[]; headroom: number | null} {
    const hints: StairHint[] = [], level = levelOf(doc, stair.levelId), above = levelAbove(doc, stair.levelId), pitch = layout.facts.pitch;
    if (!level) return {hints, headroom: null};
    const ladder = positive([...layout.left, ...layout.right.toReversed()]), hatch = positive(layout.hatch!);
    const covers = (a: Pt[], b: readonly Pt[]): boolean => {
        const x = intersectConvex(a, positive(b));
        return !!x && area(x) > 2e-3;
    };
    const walls = (id: Id) => Object.values(doc.walls).filter(w => w.levelId === id && !w.hidden && !w.sagitta);
    const band = (a: Pt, b: Pt, half: number): Pt[] => {
        const d = norm(sub(b, a)), n = mul(pt(-d.y, d.x), half);
        return [add(a, n), add(b, n), sub(b, n), sub(a, n)];
    };
    if (walls(level.id).some(w => [ladder, hatch].some(p => covers(p, band(w.a, w.b, w.thickness / 2 - 0.005)))) || (above && walls(above.id).some(w => covers(hatch, band(w.a, w.b, w.thickness / 2 - 0.005))))) hints.push('ladder-wall');
    // the lower half of the ladder is what one walks into
    const low = positive([layout.left[0]!, mix(layout.left), mix(layout.right), layout.right[0]!]);
    if (Object.values(doc.openings).some(o => {
        const w = doc.walls[o.wallId];
        if (o.kind === 'window' || o.hidden || w?.levelId !== level.id) return false;
        const q = openingPlace(o, w), half = w.thickness / 2 + Math.min(0.8, o.width);
        return covers(low, band(q.at(-q.width / 2, 0), q.at(q.width / 2, 0), half));
    })) hints.push('ladder-door');
    if (pitch > 75 || pitch < 56) hints.push('ladder-angle');
    if (!above) return {hints: [...hints, 'no-attic'], headroom: null};
    const cover = roofCover(doc, above.id), up = ahead(stair.rotation), {end} = layout;
    const tops = [-0.2, 0, 0.3].map(d => cover.at(add(end, mul(up, d)))).filter(z => z !== null);
    // under a roof the ceiling is the roof, flat or not
    const headroom = Math.min(...(tops.length ? tops : [above.elevation + above.height])) - above.elevation;
    if (headroom < FOLDING.headroom - 5e-3) hints.push('ladder-head');
    return {hints, headroom};
}
const mix = ([a, b]: readonly Pt[]): Pt => add(a!, mul(sub(b!, a!), 0.5));
