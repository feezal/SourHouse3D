// Where one steps out of a dormer, and the floor of a cut in the slope: which storey that belongs to, and how high the threshold is. It
// follows from the terrace or the balcony before it. Everybody who asks for the roofs asks this first, so it may not ask for them itself.
import {isDraft} from 'immer';
import type {Dormer, Finish, HomeDoc, Id, Level, Pt, Roof} from '../model/types.ts';
import {type DormerFrame, dormerFrame, hasDoor, planeAt} from './roof.ts';
import {deckOnRoof} from './terraces.ts';
import {pointInPolygon} from './vec.ts';

export interface Step {
    /** the storey whose floor is behind the door */
    levelId: Id;
    floor: number;
    /** what one steps on: a terrace may lie a little higher than the floor, and the door then stands on that */
    sill: number;
    /** the surface before the door, when there is one: how high, and what it wears */
    outside?: {z: number; finish: Finish};
}
/** a door this high is one somebody gets through */
const HEAD = 1.8;
const NONE: ReadonlyMap<Id, Step> = new Map();
const known = new WeakMap<HomeDoc, ReadonlyMap<Id, Step>>();

export function doorSteps(doc: HomeDoc): ReadonlyMap<Id, Step> {
    const old = known.get(doc);
    if (old) return old;
    let out: Map<Id, Step> | null = null;
    for (const id in doc.dormers) {
        const d = doc.dormers[id]!, owner = d.kind === 'cut' || hasDoor(d) ? doc.roofs[d.roofId] : undefined, own = owner && doc.levels.find(l => l.id === owner.levelId);
        const frame = owner && own ? dormerFrame(d, owner, own.elevation) : null;
        if (owner && own && frame) (out ??= new Map()).set(id, stepOf(doc, d, owner, own, frame));
    }
    const found = out ?? NONE;
    if (!isDraft(doc)) known.set(doc, found);
    return found;
}

function stepOf(doc: HomeDoc, d: Dormer, owner: Roof, own: Level, fr: DormerFrame): Step {
    const on = (x: number): Pt => ({x: fr.a.x + fr.d.x * d.along + fr.n.x * x, y: fr.a.y + fr.d.y * d.along + fr.n.y * x});
    const thick = owner.thickness * Math.hypot(1, fr.m), head = own.elevation + fr.roof.eave - HEAD;
    // in a cut the slope before it stands over the floor
    const most = fr.cut ? planeAt(fr.plane, on(fr.cut.x0)) + thick : Infinity;
    const level = doc.levels.filter(l => l.elevation >= own.elevation - 1e-6 && l.elevation < most && (l.id === own.id || l.elevation <= head)).reduce((a, b) => (b.elevation > a.elevation ? b : a), own);
    const step: Step = {levelId: level.id, floor: level.elevation, sill: level.elevation}, rooms = Object.values(doc.rooms).filter(r => !r.auto && !r.hidden);
    if (fr.cut) {
        const r = rooms.find(x => x.terrace?.dormerId === d.id);
        return r ? {...step, sill: level.elevation + (r.terrace!.buildUp ?? 0), outside: {z: level.elevation + (r.terrace!.buildUp ?? 0), finish: r.floor}} : step;
    }
    const p = on(-0.25);
    for (const r of rooms) {
        if (!pointInPolygon(p, r.polygon)) continue;
        const z = r.terrace ? deckOnRoof(doc, r)?.z : doc.levels.find(l => l.id === r.levelId)?.elevation;
        if (z !== undefined && Math.abs(z - level.elevation) < 1) return {...step, sill: Math.max(level.elevation, z), outside: {z, finish: r.floor}};
    }
    return step;
}
