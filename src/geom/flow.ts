// What is running in the lines of a house as it is drawn: which line carries something, and which way. A picture of how things hang together,
// not a calculation: no amounts, no pressure. It runs from what gives to what takes, on the shortest way on which everything lets through. Pure.
import {itemType, resolveParams} from '../catalog/index.ts';
import {Running, type Move} from './branches.ts';
import {categoryOf, portOpen, portsOf, type TechCategory} from '../catalog/tech.ts';
import type {Tech, TechPort} from '../catalog/types.ts';
import type {HomeDoc, Id, Line, LineMedium, LinePoint} from '../model/types.ts';
import {hangsOn, installationOf, type Installation, type Link} from './installation.ts';
import {centreOf, placeAlong} from './lines.ts';

/** A stretch of a line on which something runs, in metres along it; `till` < `from`: against the direction it was drawn in. */
export interface Stretch { from: number; till: number }
export interface Flow {
    /** the lines that carry something, each with its stretches in the order of the line */
    lines: ReadonlyMap<Id, readonly Stretch[]>;
    /** the things something comes from, arrives at, or runs through */
    gives: ReadonlySet<Id>;
    takes: ReadonlySet<Id>;
    through: ReadonlySet<Id>;
}
/** Why nothing runs: this thing is shut or off (by this parameter), nothing gives, or nothing takes. */
export type Still = {why: 'shut' | 'off'; thing: Id; gate: string} | {why: 'giver' | 'taker' | 'apart' | 'empty'};

/** The boolean parameters a thing is switched by: its own, then those of its ports. */
export interface Gate { id: string; open: boolean; /** it is on or off, like whatever is fed with power; a tap and a valve are open or shut */ runs: boolean; /** whose, when it is a port's */ port?: TechPort }
export function gatesOf(doc: Pick<HomeDoc, 'items'>, thing: Id): Gate[] {
    const i = doc.items[thing], type = i && itemType(i.type), tech = type?.tech;
    if (!i || !tech) return [];
    const p = resolveParams(type, i.params), runs = isMachine(tech);
    return [
        ...(tech.gate ? [{id: tech.gate, open: p[tech.gate] === true, runs}] : []),
        ...portsOf(i).flatMap(port => (port.gate ? [{id: port.gate, open: p[port.gate] === true, runs: runs || port.medium === 'power', port}] : [])),
    ];
}

type Sense = 'in' | 'out' | undefined;
const isReturn = (port: string): boolean => /return\d*$/.test(port);
/** Which way a port is meant; undefined: both. What comes back from the heating goes the other way round than what is sent there. */
export function senseOf(tech: Tech | undefined, port: string | undefined): Sense {
    if (!tech || port === undefined) return undefined;
    if (tech.media[0] === 'air' && tech.role === 'store') return port === 'feed' ? 'in' : 'out';
    if (tech.role === 'store' && tech.pump) return port === 'flow' || port === 'hot' || port === 'source-return' ? 'out' : 'in';
    if (tech.role === 'store') return port === 'flow' || port === 'in-flow' || port === 'out-return' || port === 'cold' ? 'in' : port === 'return' || port === 'in-return' || port === 'out-flow' || port === 'hot' ? 'out' : undefined;
    if (tech.media.includes('heat') && tech.role === 'pass' && !tech.pump) return port === 'flow' || /^return\d+$/.test(port) ? 'in' : port === 'return' || /^flow\d+$/.test(port) ? 'out' : undefined;
    if (tech.pump) return port === 'in' || port === 'out' ? port : undefined;
    if (tech.role === 'sink') return isReturn(port) ? 'out' : undefined;
    return undefined;
}
/** Where a ventilation unit draws the air in: it has all ways in hand from its own place, and these run towards it. */
const SUCKS = new Set(['extract', 'outdoor']);
/** Garden water is water that has come through a tap. */
const kin = (a: LineMedium, b: LineMedium): boolean => a === b || (a === 'water' && b === 'garden');

/** The inside of a thing as far as what comes in here goes: those of the same name are one place. Null: nothing goes on from here. */
function roomIn(tech: Tech | undefined, port: string | undefined, medium: LineMedium): string | null {
    if (!tech || tech.role === 'source') return null;
    if (tech.role === 'store') return port === 'cold' || port === 'hot' ? 'tap' : (/^(.*)(flow|return)$/.exec(port ?? '')?.[1] ?? null);
    const half = tech.role === 'pass' && tech.media.includes('heat') && !tech.pump && port !== undefined && isReturn(port) ? '-return' : '';
    return medium + half;
}

/** The two halves of a heating: does what comes in here go out there? */
function joined(tech: Tech | undefined, a: string | undefined, b: string | undefined): boolean {
    if (!tech || a === undefined || b === undefined) return !(tech?.role === 'store');
    if (a === b) return false;
    if (tech.role === 'store') return (a === 'cold' && b === 'hot') || (a.endsWith('flow') && b === `${a.slice(0, -4)}return`);
    if (tech.role === 'pass' && tech.media.includes('heat') && !tech.pump) return isReturn(a) === isReturn(b);
    return true;
}

interface Came { at: number; /** metres since the giver */ length: number; by?: Extract<Link, {line: Id}>; /** the things passed just before `by`, with the ports */ over?: {thing: Id; in?: string; out?: string; /** what came in */ medium: LineMedium}; from?: number; pumped: boolean }
interface Arrival { thing?: Id; port?: string | undefined; length: number; state: number; giver: Id; how: 'freely' | 'pumped' }
/** What is passed beside the shortest ways: a stretch, or a thing. */
interface Step { by?: Extract<Link, {line: Id}>; thing?: Id; takes?: boolean }

class Search {
    readonly #doc: HomeDoc;
    readonly #x: Installation;
    /** everything let through, whatever it is set to: to find what is in the way */
    readonly #all: boolean;
    readonly #params = new Map<Id, ReturnType<typeof resolveParams>>();
    readonly #loose = new Set<number>();

    constructor(doc: HomeDoc, x: Installation, all: boolean) {
        this.#doc = doc;
        this.#x = x;
        this.#all = all;
        for (const [id, ends] of x.ends) {
            // a drip line takes along its whole length: its free end is where the water has to get to; and a duct ends at a grille or under the sky
            const stations = x.lines.get(id)!;
            if (doc.lines[id]!.kind === 'drip' || doc.lines[id]!.medium === 'air') ends.forEach((e, k) => { if (!e) this.#loose.add((k ? stations.at(-1)! : stations[0]!).node); });
        }
    }

    tech(thing: Id): Tech | undefined { return itemType(this.#doc.items[thing]?.type ?? '')?.tech; }
    /** the parameter that shuts it here, if one does */
    shut(thing: Id, port?: string): string | null {
        const item = this.#doc.items[thing], tech = this.tech(thing);
        if (!item || !tech) return null;
        let p = this.#params.get(thing);
        if (!p) this.#params.set(thing, p = resolveParams(itemType(item.type)!, item.params));
        if (tech.gate && p[tech.gate] !== true) return tech.gate;
        const at = port === undefined ? undefined : portsOf(item).find(q => q.id === port);
        return !at || portOpen(at, p) ? null : at.gate && p[at.gate] !== true ? at.gate : at.unless!;
    }
    #open(thing: Id, port?: string): boolean { return this.#all || this.shut(thing, port) === null; }
    #fed(thing: Id, port: string): boolean { return this.#x.nodes[this.#x.things.get(thing)!]!.links.some(l => 'thing' in l && l.port === port); }

    /** By which of its links something leaves this thing of itself, and whether a pump has to run on the way. */
    gives(thing: Id, l: Extract<Link, {thing: Id}>): false | 'freely' | 'pumped' {
        const tech = this.tech(thing);
        if (!tech?.media.includes(l.medium) || senseOf(tech, l.port) === 'in') return false;
        if (tech.role === 'source') return 'freely';
        // on the wall of the house one sees the tap, and seldom draws the pipe behind it
        // and a dosing pump sucks out of a bottle nobody draws
        if (tech.equipment === 'tap' || tech.equipment === 'dosing-pump') return l.medium === 'garden' && !this.#fed(thing, 'in') ? 'freely' : false;
        if (tech.role !== 'store') return false;
        if (l.medium === 'air') return l.port === undefined ? false : 'freely';
        if (tech.pump) return (l.port === undefined ? l.medium === 'heat' : l.port === 'flow' || (l.port === 'hot' && !this.#fed(thing, 'cold'))) ? 'freely' : false;
        if (l.medium === 'power') return 'freely';
        if (l.port === 'hot') return this.#fed(thing, 'cold') ? false : 'freely';
        return l.port === 'return' || l.port === 'in-return' ? false : 'pumped';
    }
    #takes(thing: Id, l: Extract<Link, {thing: Id}>): boolean {
        const tech = this.tech(thing);
        // a washbasin, a lamp, a laptop: what says nothing of itself is what somebody wanted to supply
        if (!tech) return true;
        if (senseOf(tech, l.port) === 'out') return false;
        if (tech.role === 'sink' || tech.role === 'store') return true;
        // an access point sends on by itself; and a switch or a router needs power although it only passes on data
        return tech.role === 'pass' && (tech.reach !== undefined || (l.medium === 'power' && tech.media[0] !== 'power'));
    }

    /** All that is reached from a thing, and the ways there. */
    from(giver: Id, how: 'freely' | 'pumped'): {came: Came[]; arrivals: Arrival[]} {
        const x = this.#x, came: Came[] = [], arrivals: Arrival[] = [], best = new Map<string, number>(), open: number[] = [];
        const reach = (c: Came): void => {
            const key = `${c.at}${c.pumped ? '+' : ''}`, old = best.get(key);
            if (old !== undefined && came[old]!.length <= c.length + 1e-9) return;
            best.set(key, came.length);
            open.push(came.length);
            came.push(c);
        };
        for (const l of x.nodes[x.things.get(giver)!]!.links) {
            if (!('thing' in l) || this.gives(giver, l) !== how || !this.#open(giver, l.port)) continue;
            reach({at: l.to, length: 0, pumped: how === 'freely', over: {thing: giver, medium: l.medium, ...(l.port === undefined ? {} : {out: l.port})}});
        }
        while (open.length) {
            let k = 0;
            for (let i = 1; i < open.length; i++) if (came[open[i]!]!.length < came[open[k]!]!.length) k = i;
            const state = open.splice(k, 1)[0]!, c = came[state]!;
            if (best.get(`${c.at}${c.pumped ? '+' : ''}`) !== state) continue;
            if (c.pumped && c.by && this.#loose.has(c.at)) arrivals.push({length: c.length, state, giver, how});
            for (const l of x.nodes[c.at]!.links) {
                if ('line' in l) { reach({at: l.to, length: c.length + Math.abs(l.till - l.from), by: l, from: state, pumped: c.pumped}); continue; }
                const {thing} = l, tech = this.tech(thing);
                // not straight back into what it has just come out of
                if ((!c.by && thing === c.over?.thing) || !this.#open(thing, l.port)) continue;
                if (c.pumped && this.#takes(thing, l)) arrivals.push({thing, port: l.port, length: c.length, state, giver, how});
                if (thing === giver || tech?.role === 'source' || !tech || senseOf(tech, l.port) === 'out') continue;
                for (const o of x.nodes[l.to]!.links) {
                    if (!('thing' in o) || o.to === c.at || !kin(l.medium, o.medium) || !joined(tech, l.port, o.port) || senseOf(tech, o.port) === 'in' || !this.#open(thing, o.port)) continue;
                    reach({
                        at: o.to, length: c.length, from: state, pumped: c.pumped || (!!tech.pump && tech.role === 'pass'),
                        over: {thing, medium: l.medium, ...(l.port === undefined ? {} : {in: l.port}), ...(o.port === undefined ? {} : {out: o.port})},
                    });
                }
            }
        }
        return {came, arrivals};
    }

    /** Where one gets from a place beside what runs already: the joints are called by their number, the inside of a thing by its name and the medium that has come in. */
    moves(v: string, gives: ReadonlySet<Id>): Move<Step>[] {
        const x = this.#x, out: Move<Step>[] = [], [at, thing, medium, room] = v.split('|') as [string, Id?, LineMedium?, string?];
        if (thing === undefined) {
            for (const l of x.nodes[+at]!.links) {
                if ('line' in l) { out.push({to: `${l.to}`, key: `${l.line} ${Math.min(l.from, l.till)}:${Math.max(l.from, l.till)}`, length: Math.abs(l.till - l.from), step: {by: l}}); continue; }
                const tech = this.tech(l.thing), inside = roomIn(tech, l.port, l.medium);
                if (inside === null || gives.has(l.thing) || senseOf(tech, l.port) === 'out' || !this.#open(l.thing, l.port)) continue;
                const to = `in|${l.thing}|${l.medium}|${inside}`;
                out.push({to, key: `${v} ${to}`, length: 0, step: {thing: l.thing, takes: this.#takes(l.thing, l)}});
            }
            return out;
        }
        const tech = this.tech(thing);
        for (const o of x.nodes[x.things.get(thing)!]!.links) {
            if (!('thing' in o) || !this.#open(thing, o.port)) continue;
            // the giver itself has its own beginning
            if (at === 'from' ? `${this.gives(thing, o)}` !== medium : !kin(medium!, o.medium) || roomIn(tech, o.port, medium!) !== room || senseOf(tech, o.port) === 'in') continue;
            out.push({to: `${o.to}`, key: `${o.to} ${v}`, length: 0, ...(at !== 'from' && tech?.pump && tech.role === 'pass' ? {pumps: true} : {})});
        }
        return out;
    }
    /** The same places along a way that was found. */
    lay(way: Came[], end: Arrival, on: Running<Step>, gives: ReadonlySet<Id>): void {
        let before = '';
        way.forEach((c, k) => {
            const to = `${c.at}`, at = {length: c.length, pumped: c.pumped};
            if (c.by) on.add(before, to, `${c.by.line} ${Math.min(c.by.from, c.by.till)}:${Math.max(c.by.from, c.by.till)}`, at);
            else if (c.over) {
                const {thing, medium} = c.over, room = k ? `in|${thing}|${medium}|${roomIn(this.tech(thing), c.over.in, medium)}` : `from|${thing}|${end.how}`;
                if (k) on.add(before, room, `${before} ${room}`, {length: c.length, pumped: way[k - 1]!.pumped});
                else on.places.set(room, at);
                on.add(room, to, `${to} ${room}`, at);
            }
            before = to;
        });
        // what takes may let through as well, a radiator or a socket: from there it can go on
        if (end.thing !== undefined) for (const m of this.moves(before, gives)) if (m.step?.thing === end.thing && m.step.takes) on.add(before, m.to, m.key, {length: end.length, pumped: true});
    }

    /** Who comes first where two would send the other way through the same line: the roof before the street, a battery last, then what a pump draws on. */
    #turn(thing: Id): number {
        const tech = this.tech(thing);
        return tech?.equipment === 'pv' ? 0 : tech?.role === 'store' && !tech.pump ? 2 : 1;
    }
    /** The ways from everything that gives to everything that takes, in the order in which they have a say. `sucked`: it runs from the end to the giver. */
    ways(): {way: Came[]; end: Arrival; sucked: boolean}[] {
        const found: {way: Came[]; end: Arrival; turn: number; sucked: boolean}[] = [];
        for (const [id, n] of this.#x.things) for (const how of ['freely', 'pumped'] as const) {
            if (!this.#x.nodes[n]!.links.some(l => 'thing' in l && this.gives(id, l) === how)) continue;
            const {came, arrivals} = this.from(id, how);
            for (const end of arrivals) {
                const way: Came[] = [];
                for (let s: number | undefined = end.state; s !== undefined; s = came[s]!.from) way.unshift(came[s]!);
                found.push({way, end, sucked: way[0]!.by === undefined && this.tech(id)?.media[0] === 'air' && SUCKS.has(way[0]!.over?.out ?? ''), turn: how === 'pumped' ? 3 : this.#turn(id)});
            }
        }
        return found.sort((a, b) => a.turn - b.turn || a.end.length - b.end.length);
    }
}

function find(doc: HomeDoc): Flow {
    const x = installationOf(doc), stretches = new Map<Id, Map<string, Stretch>>(), gives = new Set<Id>(), takes = new Set<Id>(), through = new Set<Id>();
    if (x.lines.size) {
        const search = new Search(doc, x, false), kept: {way: Came[]; end: Arrival; sucked: boolean}[] = [];
        const run = (l: Extract<Link, {line: Id}>, sucked: boolean): void => {
            const [from, till] = sucked ? [l.till, l.from] : [l.from, l.till];
            if (!stretches.has(l.line)) stretches.set(l.line, new Map());
            else if (stretches.get(l.line)!.has(`${till}:${from}`)) return;
            stretches.get(l.line)!.set(`${from}:${till}`, {from, till});
        };
        for (const w of search.ways()) {
            const {way, end, sucked} = w, links = way.flatMap(c => (c.by ? [c.by] : []));
            // what runs here already the other way was nearer to its giver
            if (links.some(l => stretches.get(l.line)?.has(sucked ? `${l.from}:${l.till}` : `${l.till}:${l.from}`))) continue;
            kept.push(w);
            for (const l of links) run(l, sucked);
            (sucked ? takes : gives).add(end.giver);
            if (end.thing !== undefined) (sucked ? gives : takes).add(end.thing);
            for (const c of way.slice(1)) if (c.over) through.add(c.over.thing);
        }
        // what is drawn in runs by itself: followed from the unit, and turned round
        for (const sucked of [false, true]) {
            const ways = kept.filter(w => w.sucked === sucked), givers = new Set(ways.map(w => w.end.giver)), on = new Running<Step>();
            for (const {way, end} of ways) search.lay(way, end, on, givers);
            for (const {step} of on.complete(v => search.moves(v, givers))) {
                if (step?.by) run(step.by, sucked);
                if (step?.thing === undefined) continue;
                through.add(step.thing);
                if (step.takes) (sucked ? gives : takes).add(step.thing);
            }
        }
    }
    const lines = new Map<Id, Stretch[]>();
    for (const [id, all] of stretches) {
        const list: Stretch[] = [];
        // over a joint in its middle it stays one stretch
        for (const s of [...all.values()].sort((a, b) => Math.min(a.from, a.till) - Math.min(b.from, b.till))) {
            const last = list.at(-1);
            if (last && last.from < last.till && s.from < s.till && last.till === s.from) last.till = s.till;
            else if (last && last.from > last.till && s.from > s.till && s.till === last.from) last.from = s.from;
            else list.push({...s});
        }
        lines.set(id, list);
    }
    return {lines, gives, takes, through};
}

const known = new WeakMap<Installation, Flow>();
/** What runs in a house as it is drawn; remembered as long as its installation is the same. */
export function flowOf(doc: HomeDoc): Flow {
    const x = installationOf(doc), k = known.get(x);
    if (k) return k;
    const found = find(doc);
    // the graph itself is only remembered for what the store hands out
    if (installationOf(doc) === x) known.set(x, found);
    return found;
}

/** Does anything of this category run? */
export const flowsIn = (doc: HomeDoc, category: TechCategory): boolean => [...flowOf(doc).lines.keys()].some(id => categoryOf(doc.lines[id]!.medium) === category);

/** Why nothing of this category runs, in the order in which one would look: what is shut on the shortest way, or what is missing. Null: something runs. */
export function stillOf(doc: HomeDoc, category: TechCategory): Still | null {
    if (flowsIn(doc, category)) return null;
    const x = installationOf(doc), here = (m: LineMedium): boolean => categoryOf(m) === category;
    if (![...x.lines.keys()].some(id => here(doc.lines[id]!.medium))) return {why: 'empty'};
    const s = new Search(doc, x, true), why = (thing: Id, gate: string): Still => ({why: gatesOf(doc, thing).find(g => g.id === gate)?.runs ?? isMachine(s.tech(thing)) ? 'off' : 'shut', thing, gate});
    for (const {way, end} of s.ways()) {
        if (!way.some(c => c.by && here(c.by.medium))) continue;
        for (const c of way) {
            if (!c.over) continue;
            const {thing} = c.over, gate = s.shut(thing, c.over.in) ?? s.shut(thing, c.over.out);
            if (gate) return why(thing, gate);
        }
        const gate = end.thing === undefined ? null : s.shut(end.thing, end.port);
        if (gate) return why(end.thing!, gate);
    }
    const giver = [...x.things].some(([id, n]) => x.nodes[n]!.links.some(l => 'thing' in l && here(l.medium) && s.gives(id, l)));
    if (!giver) return {why: 'giver'};
    return [...x.things].some(([id, n]) => ['sink', undefined].includes(s.tech(id)?.role) && x.nodes[n]!.links.some(l => 'thing' in l && here(l.medium))) ? {why: 'apart'} : {why: 'taker'};
}
/** Something that is on or off rather than open or shut. */
const isMachine = (tech: Tech | undefined): boolean => !!tech?.pump || tech?.media[0] === 'power';

/** The middle line of a stretch as it is drawn, in the direction something runs. */
export function pathOf(l: Line, s: Stretch): LinePoint[] {
    const [a, b] = s.from < s.till ? [s.from, s.till] : [s.till, s.from], from = placeAlong(l, a), till = placeAlong(l, b);
    const points = centreOf({...l, points: [from.p, ...l.points.slice(from.piece + 1, till.piece + 1), till.p]});
    return s.from < s.till ? points : points.toReversed();
}

/** What hangs on a thing directly over lines, and how: it is supplied by this one, or supplies it; 'joined': nothing says which. Two that only branch off the same pipe have nothing to do with each other. */
export interface Neighbour { thing: Id; medium: LineMedium; how: 'from' | 'to' | 'joined'; /** the lines between the two */ lines: Id[]; length: number }
/** who comes before whom, and which way each piece of each line leads */
interface Order { pairs: ReadonlySet<string>; leads: ReadonlyMap<Id, readonly Stretch[]> }
const orders = new WeakMap<Installation, Order>();
export function neighboursOf(doc: HomeDoc, thing: Id): Neighbour[] {
    const x = installationOf(doc);
    let order = orders.get(x);
    if (!order) {
        // who supplies whom does not change when a tap is shut
        const found = new Set<string>(), leads = new Map<Id, Stretch[]>();
        for (const {way, end, sucked} of new Search(doc, x, true).ways()) {
            const pieces = way.flatMap(({by}) => (by ? [{line: by.line, from: sucked ? by.till : by.from, till: sucked ? by.from : by.till}] : []));
            // as in the flow: what runs there already the other way was nearer to its giver
            if (!pieces.some(q => leads.get(q.line)?.some(r => r.from === q.till && r.till === q.from))) for (const {line, from, till} of pieces) {
                const all = leads.get(line) ?? [];
                if (!all.some(r => r.from === from)) leads.set(line, [...all, {from, till}]);
            }
            const along = [...way.flatMap(c => (c.over ? [c.over.thing] : [])), ...(end.thing === undefined ? [] : [end.thing])];
            if (sucked) along.reverse();
            along.slice(1).forEach((b, k) => { const a = along[k]!; if (a !== b && !found.has(`${b}|${a}`)) found.add(`${a}|${b}`); });
        }
        orders.set(x, order = {pairs: found, leads});
    }
    const seen = new Map<string, Neighbour>(), flow = flowOf(doc), {pairs, leads} = order;
    /** Beside the shortest way the lines themselves say it. null: first against the stream and then with it, or the other way round. */
    const along = (steps: readonly object[]): Neighbour['how'] | null => {
        const ways = new Set<Neighbour['how']>();
        for (const s of steps as Extract<Link, {line: Id}>[]) {
            if (!('line' in s)) continue;
            const low = Math.min(s.from, s.till) - 1e-6, high = Math.max(s.from, s.till) + 1e-6;
            // a step may lie within a stretch of the flow, and go over several pieces of the line
            const within = (leads.get(s.line) ?? []).filter(r => Math.min(r.from, r.till) >= low && Math.max(r.from, r.till) <= high);
            const around = within.length ? [] : (flow.lines.get(s.line) ?? []).filter(r => Math.min(r.from, r.till) <= low + 2e-6 && Math.max(r.from, r.till) >= high - 2e-6);
            for (const r of [...within, ...around]) ways.add((r.from < r.till) === (s.from < s.till) ? 'to' : 'from');
        }
        return ways.size > 1 ? null : [...ways][0] ?? 'joined';
    };
    for (const {thing: other, way} of hangsOn(doc, thing)) {
        // sent there and back again is one thing that hangs on it
        const key = `${other}|${categoryOf(way.medium)}`, lines = way.steps.flatMap(s => ('line' in s ? [s.line] : [])), old = seen.get(key);
        const how = pairs.has(`${thing}|${other}`) ? 'to' : pairs.has(`${other}|${thing}`) ? 'from' : along(way.steps);
        if (old) old.lines.push(...lines);
        else if (how) seen.set(key, {thing: other, medium: way.medium, how, lines, length: way.length});
    }
    return [...seen.values()];
}
