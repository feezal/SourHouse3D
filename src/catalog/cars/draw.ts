// Short ways to say what most cars have, so that a car's table stays a table: a lamp behind its glass, an air intake with
// slats, a joint. Each gives plain regions (types.ts); the depths are those that look right from a few metres.
import type {CutSlot, On, Pair, Region} from './types.ts';

type Shape = readonly Pair[];
/** A headlamp's housing behind clear glass… */
export const lamp = (shape: Shape, r = 0.025, on: On = 'nose'): Region => ({of: 'body', on, slot: 'housing', shape, r, depth: 0.024, lip: 0.007, cover: true});
/** …a light in it, in a bright bezel… */
export const beam = (shape: Shape, r = 0.016, on: On = 'nose'): Region => ({of: 'body', on, slot: 'lights', shape, r, depth: 0.012, lip: 0.006, rim: 'mirror'});
/** …and a strip of light, there or in a tail lamp. */
export const strip = (line: Shape, width = 0.016, r = 0.03, on: On = 'nose', slot: CutSlot = 'lights'): Region => ({of: 'body', on, slot, line, width, r, depth: 0.012, lip: 0.004});
/** A tail lamp: red behind clear glass. */
export const red = (shape: Shape, r = 0.025, on: On = 'tail'): Region => ({of: 'body', on, slot: 'tail', shape, r, depth: 0.014, lip: 0.006, rim: 'housing', cover: true});
/** Something flat in a lamp or on the body, a little sunk in: a reversing light, a reflector. */
export const inlay = (slot: CutSlot, shape: Shape, r = 0.006, on: On = 'tail', depth = 0.006): Region => ({of: 'body', on, slot, shape, r, depth, lip: 0.003});
/** An opening for air, dark and deep, in a frame… */
export const intake = (shape: Shape, r = 0.025, rim: CutSlot = 'trim', on: On = 'nose', depth = 0.03): Region => ({of: 'body', on, slot: 'gap', shape, r, depth, lip: 0.012, rim});
/** …and level slats in it, from the middle to `to` at each height. */
export const slats = (ys: readonly number[], to: number | readonly number[], on: On = 'nose', slot: CutSlot = 'trim', width = 0.02): Region[] =>
    ys.map((y, i): Region => ({of: 'body', on, slot, line: [[-0.1, y], [typeof to === 'number' ? to : to[i]!, y]], width, depth: 0.012, lip: 0.004}));
/** A joint between two panels. */
export const joint = (line: Shape, r = 0.05, on: On = 'side', width = 0.006): Region => ({of: 'body', on, slot: 'gap', line, r, width});
/** A part of the body in another material: a bumper's dark lower part, a sill. */
export const panel = (slot: CutSlot, shape: Shape, r = 0.03, on: On = 'side'): Region => ({of: 'body', on, slot, shape, r});
/** A side window, and the dark or bright band it lies in. */
export const pane = (shape: Shape, r = 0.02): Region => ({of: 'cabin', on: 'side', slot: 'glass', shape, r});
export const band = (shape: Shape, r = 0.04, slot: CutSlot = 'trim'): Region => ({of: 'cabin', on: 'side', slot, shape, r});
/** The same band with a bright strip all around it. */
export const framed = (shape: Shape, r = 0.04): Region => ({of: 'cabin', on: 'side', slot: 'trim', shape, r, depth: 0.0005, lip: 0.011, rim: 'bright'});
/** The same regions, this much higher. */
export const raised = (by: number, regions: readonly Region[]): Region[] => regions.map(r => ({
    ...r, ...(r.shape ? {shape: r.shape.map(([a, b]): Pair => [a, b + by])} : {}), ...(r.line ? {line: r.line.map(([a, b]): Pair => [a, b + by])} : {}),
}));
/** The third brake light over the rear window. */
export const stop = (y: number, wide = 0.15): Region => ({of: 'cabin', on: 'rear', slot: 'tail', shape: [[-0.1, y], [wide, y], [wide, y + 0.015], [-0.1, y + 0.015]], r: 0.004});
