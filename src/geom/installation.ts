// How the lines of a house hang together: a graph over lines and the things they end at. Nothing of it is stored; joints are found where an
// end lies on another line of the same medium, also between two storeys. Whoever asks for a flow or a way reads this. Pure.
// Two things are joined without a line: what stands at the same pool, and a pump with the tank it stands in.
// What is deactivated is not there: a hidden line joins nothing, and an end at a hidden thing is a free end.
import {asksForPools, poolOf, tankOf} from '../catalog/at-water.ts';
import {portsOf} from '../catalog/tech.ts';
import {itemType} from '../catalog/index.ts';
import type {HomeDoc, Id, Line, LineMedium, LinePoint} from '../model/types.ts';
import {inWorld, lineLength, nearestInSpace} from './lines.ts';
import {EPS_JOIN} from './vec.ts';

/** What an end of a line is at: a thing (at one of its ports), another line (metres along it), or nothing. */
export type EndAt = {piece: Id; port?: string} | {line: Id; at: number} | null;
/** From one node to another: along a stretch of a line, or into a thing and out of it, by one of its ports where it has some. */
export type Link =
    | {to: number; line: Id; medium: LineMedium; /** metres along the line; `till` < `from`: against its direction */ from: number; till: number}
    | {to: number; thing: Id; port?: string; medium: LineMedium};
/** A place where things meet: a thing itself, a joint of lines, or an end. */
export interface Node { thing?: Id; links: Link[] }
export interface Installation {
    nodes: readonly Node[];
    /** the nodes of the things that lines end at or that have ports */
    things: ReadonlyMap<Id, number>;
    /** the nodes a line passes, from its start to its end, with the metres along it; hidden lines are not in here */
    lines: ReadonlyMap<Id, readonly {at: number; node: number}[]>;
    /** what the first and the last point of a line are at */
    ends: ReadonlyMap<Id, readonly [EndAt, EndAt]>;
}

interface Laid { line: Line; points: LinePoint[]; length: number; box: readonly number[] }
const boxOf = (points: readonly LinePoint[]): number[] => {
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const p of points) for (const [k, v] of [p.x, p.y, p.z].entries()) { b[k] = Math.min(b[k]!, v); b[k + 3] = Math.max(b[k + 3]!, v); }
    return b;
};
const inBox = (b: readonly number[], p: LinePoint): boolean => [p.x, p.y, p.z].every((v, k) => v >= b[k]! - EPS_JOIN && v <= b[k + 3]! + EPS_JOIN);

function find(doc: HomeDoc): Installation {
    const laid: Laid[] = Object.values(doc.lines).flatMap(line => {
        const points = line.hidden || line.points.length < 2 ? undefined : inWorld(doc, line.levelId, line.points);
        return points ? [{line, points, length: lineLength({points}), box: boxOf(points)}] : [];
    });
    // joints are put together while they are found: `same` leads to the one that stands for all
    const same: number[] = [], made: Node[] = [];
    const root = (n: number): number => { while (same[n] !== n) n = same[n] = same[same[n]!]!; return n; };
    const node = (thing?: Id): number => {
        made.push({...(thing === undefined ? {} : {thing}), links: []});
        same.push(made.length - 1);
        return made.length - 1;
    };
    const join = (a: number, b: number): void => {
        const [p, q] = [root(a), root(b)];
        if (p === q) return;
        same[q] = p;
        made[p]!.links.push(...made[q]!.links);
    };
    const link = (a: number, l: Link): void => void made[root(a)]!.links.push(l);

    const things = new Map<Id, number>();
    const thingAt = (id: Id): number | undefined => {
        const item = doc.items[id];
        if (!things.has(id) && item && !item.hidden) things.set(id, node(id));
        return things.get(id);
    };
    // the water two things stand in: as if a line without any length lay between them
    const waters = new Map<Id, number>(), stand = (id: Id, water: Id, medium: LineMedium): void => {
        const thing = thingAt(id);
        if (thing === undefined) return;
        if (!waters.has(water)) waters.set(water, node());
        link(waters.get(water)!, {to: thing, thing: id, medium});
        link(thing, {to: waters.get(water)!, thing: id, medium});
    };
    for (const i of Object.values(doc.items)) {
        const tech = itemType(i.type)?.tech;
        if (!tech?.ports || thingAt(i.id) === undefined || !tech.meets) continue;
        const medium = tech.media[0]!, water = tech.meets === 'pool' ? poolOf(doc, i) : tankOf(doc, i)?.id;
        if (!water) continue;
        // the tank itself, and a pool that has connections of its own
        if (!waters.has(water) && itemType(doc.items[water]?.type ?? '')?.tech?.ports) stand(water, water, medium);
        stand(i.id, water, medium);
    }

    const stations = new Map<Id, {at: number; node: number}[]>(laid.map(({line, length}) => [line.id, [{at: 0, node: node()}, {at: length, node: node()}]]));
    const ends = new Map<Id, readonly [EndAt, EndAt]>();
    for (const {line, points} of laid) {
        const mine = stations.get(line.id)!, found = ([[line.from, points[0]!, 0], [line.to, points.at(-1)!, 1]] as const).map(([end, p, which]): EndAt => {
            const own = mine[which]!.node, thing = end && thingAt(end.item);
            let at: EndAt = null;
            if (end && thing !== undefined) {
                // a port the thing no longer has is none
                const has = end.port !== undefined && portsOf(doc.items[end.item]!).some(x => x.id === end.port), by = {thing: end.item, medium: line.medium, ...(has ? {port: end.port!} : {})};
                link(own, {to: thing, ...by});
                link(thing, {to: own, ...by});
                at = {piece: end.item, ...(has ? {port: end.port!} : {})};
            }
            // a hop through the air touches nothing on its way
            if (line.kind === 'radio') return at;
            for (const o of laid) {
                if (o.line === line || o.line.kind === 'radio' || o.line.medium !== line.medium || !inBox(o.box, p)) continue;
                const hit = nearestInSpace(o, p), theirs = stations.get(o.line.id)!;
                if (hit.d > EPS_JOIN) continue;
                let s = theirs.find(x => Math.abs(x.at - hit.at) <= EPS_JOIN);
                if (!s) theirs.push(s = {at: hit.at, node: node()});
                join(s.node, own);
                at ??= {line: o.line.id, at: hit.at};
            }
            return at;
        });
        ends.set(line.id, [found[0]!, found[1]!]);
    }
    for (const {line} of laid) {
        const list = stations.get(line.id)!.sort((a, b) => a.at - b.at);
        for (let i = 0; i + 1 < list.length; i++) {
            const a = list[i]!, b = list[i + 1]!, p = a.node, q = b.node;
            link(p, {to: q, line: line.id, medium: line.medium, from: a.at, till: b.at});
            link(q, {to: p, line: line.id, medium: line.medium, from: b.at, till: a.at});
        }
    }
    // only the nodes that are left, numbered anew
    const left = made.map((_, i) => i).filter(i => root(i) === i), now = new Map(left.map((n, i) => [n, i])), of = (n: number): number => now.get(root(n))!;
    return {
        nodes: left.map(i => ({...made[i]!, links: made[i]!.links.map(l => ({...l, to: of(l.to)}))})),
        things: new Map([...things].map(([id, n]) => [id, of(n)])),
        lines: new Map([...stations].map(([id, list]) => [id, list.map(x => ({at: x.at, node: of(x.node)}))])),
        ends,
    };
}

const known = new WeakMap<object, {items: object; levels: object; /** only where something stands at a pool */ zones: object | null; found: Installation}>();
/** The graph of a house, remembered for as long as its lines, its things and its storeys are the same (and its areas, where something stands at a pool). */
export function installationOf(doc: HomeDoc): Installation {
    const k = known.get(doc.lines);
    if (k && k.items === doc.items && k.levels === doc.levels && (!k.zones || k.zones === doc.zones)) return k.found;
    const found = find(doc);
    if (Object.isFrozen(doc.lines) && Object.isFrozen(doc.items) && Object.isFrozen(doc.levels)) known.set(doc.lines, {items: doc.items, levels: doc.levels, zones: asksForPools(doc) ? doc.zones : null, found});
    return found;
}

export type Step = {thing: Id; /** by which port it is entered and left, where it has ports */ in?: string; out?: string} | {line: Id; /** metres along it; `till` < `from`: against its direction */ from: number; till: number};
export interface Way { medium: LineMedium; /** metres of line */ length: number; /** from the first thing to the last, both included */ steps: Step[] }
/** Does a way go on behind this thing? What only gives or only takes ends it; a thing that says nothing of itself (an imported model) lets through. */
export function letsThrough(doc: HomeDoc, thing: Id): boolean {
    const role = itemType(doc.items[thing]?.type ?? '')?.tech?.role;
    return role !== 'source' && role !== 'sink';
}

type Reached = ReadonlyMap<number, {length: number; by?: Link; from?: number}>;
/** The shortest ways from a thing over lines of one medium to all that can be reached. `through`: whether they go on behind a thing. */
function reach(x: Installation, start: number, medium: LineMedium, through: (thing: Id) => boolean): Reached {
    const best = new Map<number, {length: number; by?: Link; from?: number}>([[start, {length: 0}]]), open = new Set([start]), done = new Set<number>();
    while (open.size) {
        let n = -1;
        for (const k of open) if (n < 0 || best.get(k)!.length < best.get(n)!.length) n = k;
        open.delete(n);
        done.add(n);
        const here = x.nodes[n]!, {length} = best.get(n)!;
        if (n !== start && here.thing !== undefined && !through(here.thing)) continue;
        for (const l of here.links) {
            if (l.medium !== medium || done.has(l.to)) continue;
            const d = length + ('line' in l ? Math.abs(l.till - l.from) : 0), old = best.get(l.to);
            if (old && old.length <= d) continue;
            best.set(l.to, {length: d, by: l, from: n});
            open.add(l.to);
        }
    }
    return best;
}
function wayTo(x: Installation, reached: Reached, medium: LineMedium, end: number): Way {
    const links: Link[] = [], steps: Step[] = [];
    let n = end;
    for (let r = reached.get(n)!; r.by; r = reached.get(n)!) { links.unshift(r.by); n = r.from!; }
    if (x.nodes[n]!.thing !== undefined) steps.push({thing: x.nodes[n]!.thing!});
    for (const l of links) {
        const last = steps.at(-1);
        if ('line' in l) {
            // over a joint in the middle it stays the same line
            if (last && 'line' in last && last.line === l.line && last.till === l.from) last.till = l.till;
            else steps.push({line: l.line, from: l.from, till: l.till});
        } else if (x.nodes[l.to]!.thing === l.thing) steps.push({thing: l.thing, ...(l.port === undefined ? {} : {in: l.port})});
        else if (last && 'thing' in last && l.port !== undefined) last.out = l.port;
    }
    return {medium, length: reached.get(end)!.length, steps};
}
const mediaAt = (x: Installation, thing: Id): LineMedium[] => {
    const n = x.things.get(thing);
    return n === undefined ? [] : [...new Set(x.nodes[n]!.links.map(l => l.medium))];
};

/** The ways between two things over lines and other things, one for each medium that joins them (the shortest), the shortest first. */
export function waysBetween(doc: HomeDoc, a: Id, b: Id, through: (thing: Id) => boolean = id => letsThrough(doc, id)): Way[] {
    const x = installationOf(doc), start = x.things.get(a), end = x.things.get(b);
    if (start === undefined || end === undefined || a === b) return [];
    return mediaAt(x, a).flatMap(medium => {
        const reached = reach(x, start, medium, through);
        return reached.has(end) ? [wayTo(x, reached, medium, end)] : [];
    }).toSorted((p, q) => p.length - q.length);
}
/** The things that hang on this one directly, over lines alone, for each medium; the nearest first. Which of the two supplies the other is for the roles and gates to say. */
export function hangsOn(doc: HomeDoc, thing: Id): {thing: Id; way: Way}[] {
    const x = installationOf(doc), start = x.things.get(thing);
    if (start === undefined) return [];
    return mediaAt(x, thing).flatMap(medium => {
        const reached = reach(x, start, medium, () => false);
        return [...x.things].flatMap(([id, n]) => (id !== thing && reached.has(n) ? [{thing: id, way: wayTo(x, reached, medium, n)}] : []));
    }).toSorted((p, q) => p.way.length - q.way.length);
}
