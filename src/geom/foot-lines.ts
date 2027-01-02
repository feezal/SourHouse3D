// A fence, a hedge or a railing that rises with a ramp: where its foot runs.
import type {Barrier, HomeDoc, Id, Pt} from '../model/types.ts';
import {inHouse, offsetRing, outlineRings, runsOf, slopeAt, standingHeight, zoneRings, zoneSettings, zoneShape, type ZoneShape} from './outside.ts';
import {levelRooms} from './rooms.ts';
import {segmentInRegion, sideOfRing} from './clip.ts';
import {heightOn, isSloped, slopeFrame, type SlopeFrame} from './slope.ts';
import {groundAt, standsOnGround} from './terrain.ts';
import {add, dist, dot, leftOf, lerp, mul} from './vec.ts';

/** a straight piece, with the elevation of its foot at both ends */
export interface FootPiece { a: Pt; b: Pt; za: number; zb: number }

/** It may stand so far beside the ramp and still belongs to it. */
const BESIDE = 0.25;
/** a step higher than this parts the line in two */
const STEP = 0.02;

/** What stands on the ground goes up and down with it, as long as nobody gave it another height. */
export function onGround(doc: HomeDoc, b: Pick<Barrier, 'levelId' | 'points' | 'closed' | 'elevation'>): boolean {
    if (!standsOnGround(doc, b.levelId) || !groundAt(doc)) return false;
    const level = doc.levels.find(l => l.id === b.levelId)!;
    return Math.abs(b.elevation - (doc.site.groundElevation - level.elevation)) < 0.06 && runsOf(b).some(r => !inHouse(lerp(r.a, r.b, 0.5), levelRooms(doc, level.id).exteriors));
}
/** Does a new line run over a ramp or along its edge? Then it is to rise with it. */
export const onRamp = (doc: HomeDoc, levelId: Id, line: Pick<Barrier, 'points' | 'closed'>): boolean => runsOf(line).some(r =>
    [0.05, 0.25, 0.5, 0.75, 0.95].some(k => [0.05, -0.05].some(s => slopeAt(doc, levelId, add(add(r.a, mul(r.u, r.length * k)), mul(leftOf(r.u), s))))));

/** The line in pieces that go on without a step, each piece with an even foot. Beyond a ramp it stands on what lies there. */
export function footLines(doc: HomeDoc, b: Barrier): FootPiece[][] {
    const level = doc.levels.find(l => l.id === b.levelId);
    if (!level) return [];
    const ramps: {shape: ZoneShape; f: SlopeFrame; near: Pt[]; rings: Pt[][]}[] = [];
    for (const [id, s] of zoneSettings(doc, level.id)) {
        const z = doc.zones[id]!;
        if (isSloped(z)) { const shape = zoneShape(z, s); ramps.push({shape, f: slopeFrame(z), near: offsetRing(z.polygon, BESIDE), rings: [z.polygon, ...outlineRings(shape.surface)]}); }
    }
    const ground = standsOnGround(doc, level.id) ? groundAt(doc) : null, chains: FootPiece[][] = [];
    for (const r of runsOf(b)) {
        const stops = [0, 1], at = (t: number): Pt => lerp(r.a, r.b, t);
        for (const {f, near, rings} of ramps) {
            for (const ring of [near, ...rings]) stops.push(...segmentInRegion(r.a, r.b, ring).flat());
            // beside its ends the ramp goes on level
            for (const [axis, ends] of [[f.up, [f.from, f.to]], [f.right, [f.middle - f.half, f.middle + f.half]]] as const) {
                const u = dot(r.a, axis), v = dot(r.b, axis);
                for (const e of ends) if (Math.abs(v - u) > 1e-9) stops.push((e - u) / (v - u));
            }
        }
        if (ground) {
            stops.push(...ground.along(r.a, r.b).map(x => x.t));
            for (const [id] of zoneSettings(doc, level.id)) stops.push(...segmentInRegion(r.a, r.b, zoneRings(doc.zones[id]!).outer).flat());
        }
        const ts = stops.filter(t => t >= 0 && t <= 1).toSorted((x, y) => x - y).filter((t, i, all) => i === 0 || (t - all[i - 1]!) * r.length > 0.02);
        // the last one is the end, whatever came shortly before it
        ts[ts.length - 1] = 1;
        for (let i = 0; i + 1 < ts.length; i++) {
            const a = at(ts[i]!), c = at(ts[i + 1]!), m = lerp(a, c, 0.5), ramp = ramps.findLast(x => sideOfRing(m, x.near) > 0);
            const piece: FootPiece = {a, b: c, za: 0, zb: 0};
            if (ramp) {
                const {f, shape} = ramp, held = (p: Pt): number => {
                    const t = Math.min(f.to, Math.max(f.from, dot(p, f.up))), s = Math.min(f.middle + f.half, Math.max(f.middle - f.half, dot(p, f.right)));
                    return heightOn(shape.plane!, add(mul(f.up, t), mul(f.right, s)));
                };
                piece.za = held(a); piece.zb = held(c);
            } else {
                const off = mul(leftOf(r.u), 0.05), at = (p: Pt): number => level.elevation + Math.max(standingHeight(doc, level.id, add(p, off)), standingHeight(doc, level.id, add(p, mul(off, -1))));
                // just within the piece: on its end another area may begin
                if (ground) { piece.za = at(lerp(a, m, 0.002)); piece.zb = at(lerp(c, m, 0.002)); } else piece.za = piece.zb = at(m);
            }
            const last = chains.at(-1), end = last?.at(-1);
            if (last && end && dist(end.b, a) < 1e-6 && Math.abs(end.zb - piece.za) < STEP) {
                // a hair of a step is taken along
                if (Math.abs(end.za - end.zb) < 1e-9 && Math.abs(piece.za - piece.zb) > 1e-9) end.za = end.zb = piece.za;
                else if (Math.abs(piece.za - piece.zb) < 1e-9) piece.za = piece.zb = end.zb;
                else end.zb = piece.za;
                last.push(piece);
            } else chains.push([piece]);
        }
    }
    return chains;
}
