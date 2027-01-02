// How a plant goes on growing: fast at first, then ever slower, until it is as large as its species gets. Only the view asks for it; a house keeps
// the sizes its plants were given.
import type {PlantPart} from '../types.ts';
import {isSquared, isYoung, trunkOf, type FormChoice} from './form.ts';

export const AGES = ['planted', 'five', 'ten', 'grown'] as const;
export type PlantAge = (typeof AGES)[number];
const YEARS: Record<PlantAge, number> = {planted: 0, five: 5, ten: 10, grown: Infinity};

/** how much faster a plant grows at the beginning than at the end, as a power of e */
const EAGER = 2.5;
const whole = 1 - Math.exp(-EAGER);
/** The share of the way from planted to grown after a share of the years, and the other way round. */
export const grownAfter = (t: number): number => (t >= 1 ? 1 : (1 - Math.exp(-EAGER * Math.max(0, t))) / whole);
const sharePassed = (f: number): number => -Math.log(1 - Math.min(1, Math.max(0, f)) * whole) / EAGER;

/** The plant some years later. One that is as large as its species or larger stays as it is. */
export function aged(p: PlantPart, age: PlantAge): PlantPart {
    const {choice: c, size} = p, s = c.species, [h0] = s.planted, [h1, w1] = s.grown, years = YEARS[age];
    // what is cut stays as it is cut, and a climber where it is let
    if (!years || size.h >= h1 || c.box) return p;
    const now = Math.max(0, (size.h - h0) / (h1 - h0)), then = grownAfter(sharePassed(now) + years / s.years), k = (then - now) / (1 - now);
    const h = size.h + (h1 - size.h) * k, w = size.w + (Math.max(w1, size.w) - size.w) * k;
    // what is kept flat along a wall stays flat
    const d = isSquared(s, c.shape) && size.d < size.w * 0.6 ? size.d : size.d * (w / size.w);
    return {...p, size: {w, d, h}, choice: later(c, size.h, h)};
}
/** A trunk does not grow longer where somebody has chosen its length; where nobody has, it is that of the larger plant. */
function later(c: FormChoice, h: number, to: number): FormChoice {
    const s = c.species, step = (v: number): number => Math.min(0.8, Math.round(v / 0.05) * 0.05), usual = Math.abs(step(trunkOf(s, c.shape, h) / h) - c.trunk) < 0.01;
    return {...c, trunk: usual ? step(trunkOf(s, c.shape, to) / to) : step((c.trunk * h) / to), young: isYoung(s, to)};
}
