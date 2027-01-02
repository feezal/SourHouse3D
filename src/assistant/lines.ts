// Pipes, hoses and cables for the assistant: what an end is that is given by a short name, the way between two of them, and what there is to say about it.
// The way itself is found in geom/line-way.ts; what a medium starts with and which things take it, the catalogue says.
import {itemType} from '../catalog/index.ts';
import {hears, takes} from '../catalog/line-takers.ts';
import {inHouse, LINE_SPECS, lineSpec, portsOf, type PortPlace} from '../catalog/tech.ts';
import {installationOf} from '../geom/installation.ts';
import {laidOf, type Laid} from '../geom/line-faces.ts';
import {groundAt, layBetween, lies, metBy, wallFoot, type Laying, type Place} from '../geom/line-way.ts';
import {dist3, nearestInSpace, pieceLengths} from '../geom/lines.ts';
import {groundLevel} from '../geom/outside.ts';
import {cross, dist, r4} from '../geom/vec.ts';
import {setLaid, setPointHeight, tidy} from '../model/commands/index.ts';
import {idFor, levelOf} from '../model/doc.ts';
import type {HomeDoc, Id, Item, Line, LineEnd, LineKind, LineMedium, LinePoint} from '../model/types.ts';
import {lineText, portsText, shutSide, typeName} from './describe.ts';
import type {Bench} from './operations.ts';
import {Problem} from './refs.ts';

type Role = NonNullable<Line['role']>;
/** One end: a thing, a place on another line, or a free place. `p` is in the heights of the house. */
interface End { p: LinePoint; levelId: Id; end?: LineEnd; line?: Id; out?: Place['out']; role?: Role | undefined }
type Which = 'from' | 'to';

const floorOf = (doc: HomeDoc, levelId: Id): number => levelOf(doc, levelId)?.elevation ?? 0;
const lifted = (p: LinePoint, by: number): LinePoint => ({x: p.x, y: p.y, z: r4(p.z + by)});

/** The kinds a medium is laid in, the usual one first. */
const kindsOf = (medium: LineMedium): LineKind[] => LINE_SPECS.filter(s => s.medium === medium).map(s => s.kind);
/** What an operation says of the sorts there are: from the one table. */
export const sortsText = (): string => LINE_SPECS.map(s => `${s.medium} ${s.kind}${s.kind === 'radio' ? ' (wireless, between two things)' : ` ${s.diameters[0]}${s.start === 'ground' ? ' on the ground' : ` at ${s.start}`}`}`).join(', ');

const used = (doc: HomeDoc, skip?: Id): Set<string> => new Set(Object.values(doc.lines).flatMap(l => (l.id === skip ? [] : [l.from, l.to].flatMap(e => (e?.port !== undefined ? [`${e.item}/${e.port}`] : [])))));
const roleOf = (port: string): Role | undefined => (/return/.test(port) ? 'return' : /flow/.test(port) ? 'flow' : undefined);

/** `i3`, or `i3/out1`. A name of one's own may have anything in it, so the whole is tried first. */
function split(b: Bench, said: string): [string, string | undefined] {
    const m = /^(.+?)\s*[/ ]\s*([\w-]+)$/.exec(said.trim());
    return b.refs.thing(said.trim()) || !m ? [said.trim(), undefined] : [m[1]!, m[2]];
}
/** What `i3/out1` means for a line of this medium. `near`: where the other end is, as far as that is known. */
function thingEnd(b: Bench, said: string, which: Which, sort: Pick<Line, 'medium' | 'kind'>, o: {role?: Role | undefined; skip?: Id | undefined; other?: Item | undefined} = {}): End {
    const {doc} = b, [name, wanted] = split(b, said), r = b.refs.find(doc, name);
    if (r.kind !== 'item') throw new Problem(`${name} is a ${r.kind}; a line ends at a thing or at another line`);
    const i = doc.items[r.id]!, floor = floorOf(doc, i.levelId), ports = portsOf(i, floor), what = `${name} ${typeName(i.type)}`, {medium} = sort;
    const spot = (p: readonly [number, number, number]): LinePoint => ({x: r4(p[0]), y: r4(p[2]), z: r4(p[1])});
    if (sort.kind === 'radio') {
        if (!hears(i)) throw new Problem(`${what} has no radio`);
        return {p: {x: i.x, y: i.y, z: r4(floor + i.elevation + i.h / 2)}, levelId: i.levelId, end: {item: i.id}};
    }
    const has = `its ports are ${portsText(i)}`, fits = ports.filter(p => p.medium === medium);
    // which port is right does not hang on how the thing stands just now, but whoever lays the line should know
    const told = (p: PortPlace): void => { if (shutSide(i, p.id)) b.note(`the port ${p.id} of ${what} is shut now: it stands on its other side`); };
    if (wanted !== undefined) {
        const port = ports.find(p => p.id === wanted);
        if (!port) throw new Problem(`${what} has no port "${wanted}"; ${ports.length ? has : 'it has no ports: give only its short name'}`);
        if (port.medium !== medium) throw new Problem(`the port ${wanted} of ${what} is for ${port.medium}, not for ${medium}; ${has}`);
        if (used(doc, o.skip).has(`${i.id}/${wanted}`)) b.note(`another line is at ${name}/${wanted} already`);
        told(port);
        return atPort(i, port, floor, spot);
    }
    if (!fits.length) {
        if (!takes(i, medium)) throw new Problem(`${what} takes no ${medium}${ports.length ? `; ${has}` : itemType(i.type)?.tech ? `, only ${itemType(i.type)!.tech!.media.join(', ')}` : '. To end beside it, give the place as the last of `points` and leave this end out'}`);
        const mount = itemType(i.type)?.mount, h = mount === 'ceiling' ? i.h : mount === 'wall' ? i.h / 2 : Math.min(i.h / 2, 0.3);
        return {p: spot(inHouse(i, [0, h, mount === 'ceiling' ? 0 : -i.d / 2], floor)), levelId: i.levelId, end: {item: i.id}};
    }
    // a free one that lets out where the line begins and in where it ends; where things name a port after the other one, that
    const taken = used(doc, o.skip), kind = o.other && itemType(o.other.type)?.tech?.equipment, role = o.role ?? (medium === 'heat' ? 'flow' : undefined);
    const cost = (p: PortPlace): number => (taken.has(`${i.id}/${p.id}`) ? 20 : 0) + (kind !== undefined && (p.id === kind || (p.id === 'backup' && /^(battery|inverter)$/.test(kind))) ? -5 : 0) + (role && roleOf(p.id) && roleOf(p.id) !== role ? 10 : 0)
        + (/^(out|hot|house)/.test(p.id) ? (which === 'from' ? 0 : 2) : /^(in|cold)/.test(p.id) ? (which === 'from' ? 2 : 0) : 1);
    const port = fits.reduce((p, q) => (cost(q) < cost(p) ? q : p));
    if (taken.has(`${i.id}/${port.id}`)) b.note(`no port of ${what} for ${medium} is free: it is at ${port.id} with another line`);
    told(port);
    return atPort(i, port, floor, spot);
}
function atPort(i: Item, port: PortPlace, floor: number, spot: (p: readonly [number, number, number]) => LinePoint): End {
    const p = spot(port.at), up = (p.z - floor - i.elevation) / i.h;
    return {p, levelId: i.levelId, end: {item: i.id, port: port.id}, out: up > 0.9 ? 1 : up < 0.1 ? -1 : undefined, role: port.medium === 'heat' ? roleOf(port.id) : undefined};
}
/** A branch: the place on a line that is nearest to the other end. */
function lineEnd(b: Bench, said: string, medium: LineMedium, other: LinePoint): End {
    const l = b.doc.lines[b.refs.get(b.doc, 'line', said)]!, floor = floorOf(b.doc, l.levelId);
    if (l.medium !== medium) throw new Problem(`${said} is a line for ${l.medium}; a line for ${medium} cannot branch off it`);
    return {p: lifted(nearestInSpace(l, lifted(other, -floor)).p, floor), levelId: l.levelId, line: l.id};
}
const isLine = (b: Bench, said: string): boolean => b.refs.thing(said.trim())?.kind === 'line';
const itemOf = (b: Bench, e: string | undefined): Item | undefined => {
    const r = e === undefined ? undefined : b.refs.thing(split(b, e)[0]);
    return r?.kind === 'item' ? b.doc.items[r.id] : undefined;
};

interface Wanted { medium: LineMedium; kind: LineKind; diameter: number; role?: Role | undefined; laid: Laid; height?: number | undefined; levelId: Id }
/** The points as they were given: one without a height lies where such a line runs. */
function pointsIn(b: Bench, raw: readonly number[][], o: Wanted): LinePoint[] {
    const {start} = lineSpec(o);
    return raw.map(([x, y, z]) => { const p = {x: r4(x!), y: r4(y!)}; return {...p, z: r4(z ?? o.height ?? (start === 'ground' ? groundAt(b.doc, o.levelId, p, o.diameter) : start))}; });
}
function endsIn(b: Bench, a: {from?: string | undefined; to?: string | undefined}, o: Wanted, skip: Id | undefined, free: LinePoint[]): [End | undefined, End | undefined] {
    const sort = {medium: o.medium, kind: o.kind};
    const thing = (which: Which, other: string | undefined, role = o.role): End | undefined => {
        const said = a[which];
        return said === undefined || isLine(b, said) ? undefined : thingEnd(b, said, which, sort, {role, skip, other: itemOf(b, other)});
    };
    // what one end says of flow and return holds for the other
    const named = (which: Which): Role | undefined => { const port = a[which] === undefined || o.medium !== 'heat' ? undefined : split(b, a[which])[1]; return port === undefined ? undefined : roleOf(port); };
    const role = o.role ?? named('from') ?? named('to');
    let from = thing('from', a.to, role), to = thing('to', a.from, role);
    if (from?.end && to?.end && from.end.item === to.end.item) throw new Problem('from and to are the same thing');
    const floor = floorOf(b.doc, o.levelId), near = (which: Which): LinePoint => {
        const p = which === 'from' ? free[0] : free.at(-1), other = which === 'from' ? to : from;
        if (p) return lifted(p, floor);
        if (!other) throw new Problem('a branch needs a thing at its other end, or points');
        return other.p;
    };
    if (a.from !== undefined && !from) from = lineEnd(b, a.from, o.medium, near('from'));
    if (a.to !== undefined && !to) to = lineEnd(b, a.to, o.medium, near('to'));
    return [from, to];
}

interface Leg { levelId: Id; points: LinePoint[]; from?: LineEnd; to?: LineEnd }
/** The way between two ends. From storey to storey it is a line for each, joined at the floor, as the tool draws it. */
function legsBetween(b: Bench, o: Wanted, from: End, to: End): Leg[] {
    const {doc} = b, own = (levelId: Id): Laying => ({levelId, sort: o, laid: o.laid, ...(o.height === undefined ? {} : {height: o.height})});
    const place = (e: End, levelId: Id): Place => ({p: lifted(e.p, -floorOf(doc, levelId)), out: e.out}), ends = {...(from.end ? {from: from.end} : {}), ...(to.end ? {to: to.end} : {})};
    if (from.levelId === to.levelId || o.kind === 'radio') return [{levelId: from.levelId, points: layBetween(doc, own(from.levelId), place(from, from.levelId), place(to, from.levelId)), ...ends}];
    const order = doc.levels.toSorted((p, q) => p.elevation - q.elevation), up = floorOf(doc, from.levelId) < floorOf(doc, to.levelId), [low, high] = up ? [from, to] : [to, from];
    const first = order.findIndex(l => l.id === low.levelId), last = order.findIndex(l => l.id === high.levelId), riser = wallFoot(doc, high.levelId, o.diameter, o.laid, high.p) ?? high.p;
    const legs: Leg[] = [];
    for (let k = first; k <= last; k++) {
        const l = order[k]!, foot = {x: riser.x, y: riser.y, z: 0}, head = k < last ? {...foot, z: r4(order[k + 1]!.elevation - l.elevation)} : null;
        legs.push({levelId: l.id, points: !head ? layBetween(doc, own(l.id), {p: foot}, place(high, l.id)) : k === first ? layBetween(doc, own(l.id), place(low, l.id), {p: head}) : [foot, head]});
    }
    const way = up ? legs : legs.toReversed().map(x => ({...x, points: x.points.toReversed()}));
    if (from.end) way[0]!.from = from.end;
    if (to.end) way.at(-1)!.to = to.end;
    return way;
}
/** From an end to the first point that was given: up or down at the end, then along. */
const joined = (e: LinePoint, p: LinePoint): LinePoint[] => (Math.abs(e.z - p.z) > 1e-4 && dist(e, p) > 1e-4 ? [e, {x: e.x, y: e.y, z: p.z}] : [e]);
function legThrough(b: Bench, o: Wanted, from: End | undefined, points: LinePoint[], to: End | undefined): Leg {
    const floor = floorOf(b.doc, o.levelId);
    const all = [...(from ? joined(lifted(from.p, -floor), points[0]!) : []), ...points, ...(to ? joined(lifted(to.p, -floor), points.at(-1)!).toReversed() : [])];
    const route = all.filter((p, i) => !i || dist3(p, all[i - 1]!) > 5e-5);
    if (route.length < 2) throw new Problem('a line needs two places: from and to, or one of them and points, or at least two points');
    return {levelId: o.levelId, points: route, ...(from?.end ? {from: from.end} : {}), ...(to?.end ? {to: to.end} : {})};
}

/** What is to be said of lines as they lie now: what they run across and go through, and an end that stops short of a port. */
function remarks(b: Bench, ids: readonly Id[]): void {
    const {doc} = b, graph = installationOf(doc), taken = used(doc);
    for (const id of ids) {
        const l = doc.lines[id]!, name = b.refs.name('line', id), {openings, walls} = metBy(doc, l);
        if (openings.length) b.note(`${name} runs across ${openings.map(o => `the ${doc.openings[o]!.type} ${b.refs.name('opening', o)}`).join(', ')}; another \`height\` or points would lead it round`);
        if (walls.length) b.note(`${name} goes through the ${walls.length > 1 ? 'walls' : 'wall'} ${walls.map(w => b.refs.name('wall', w)).join(', ')}`);
        graph.ends.get(id)?.forEach((e, k) => {
            if (e || l.kind === 'radio') return;
            const floor = floorOf(doc, l.levelId), p = lifted(k ? l.points.at(-1)! : l.points[0]!, floor);
            const port = Object.values(doc.items).filter(i => !i.hidden).flatMap(i => portsOf(i, floorOf(doc, i.levelId))).find(q => q.medium === l.medium && !taken.has(`${q.item}/${q.id}`) && dist3(p, {x: q.at[0], y: q.at[2], z: q.at[1]}) <= 0.1);
            if (port) b.note(`${name} ends at nothing, but ${b.refs.name('item', port.item)}/${port.id} is free within 10 cm of it: set_line with ${k ? 'to' : 'from'} connects it`);
        });
    }
}
const told = (b: Bench, ids: readonly Id[]): string => ids.map(id => lineText(b.doc, b.doc.lines[id]!, b.refs)).join('; and on through the floor as ');

/** The fields of a line that were given; the same for a new one and one that is there. */
export interface LineFields {
    medium?: LineMedium; kind?: LineKind; from?: string; to?: string; points?: number[][]; height?: number; laid?: Laid; diameter?: number; color?: string; spacing?: number; role?: Role; name?: string;
}
function looks(l: Line, a: LineFields): Line {
    const out = {...l};
    if (a.color !== undefined) out.color = a.color;
    if (a.name !== undefined) out.name = a.name;
    if (a.spacing !== undefined) {
        if (l.kind !== 'drip') throw new Problem('only a drip line has a spacing');
        out.spacing = r4(a.spacing);
    }
    if (a.role !== undefined) {
        if (l.medium !== 'heat') throw new Problem('only a heating pipe has a role');
        out.role = a.role;
    }
    return out;
}
function kindIn(medium: LineMedium, kind: LineKind | undefined): LineKind {
    const all = kindsOf(medium);
    if (kind === undefined) return all[0]!;
    // a hose in the house is unusual and not wrong; a wireless pipe is
    if ((kind === 'radio' || kind === 'duct' || kind === 'cable') && !all.includes(kind)) throw new Problem(`${medium} is laid as ${all.join(', ')}, not as ${kind}`);
    return kind;
}

/** `levelId`: the storey that was named; without one it is that of the things, or the ground for a hose. Gives back the new lines in their order. */
export function layLine(b: Bench, a: LineFields & {medium: LineMedium}, levelId: Id | undefined): {ids: Id[]; text: string} {
    const kind = kindIn(a.medium, a.kind), diameter = kind === 'radio' ? 0 : r4(a.diameter ?? lineSpec({medium: a.medium, kind}).diameters[0]!), of = (itemOf(b, a.from) ?? itemOf(b, a.to))?.levelId;
    const o: Wanted = {medium: a.medium, kind, diameter, role: a.role, laid: a.laid ?? 'on', height: a.height, levelId: levelId ?? of ?? (lies({medium: a.medium, kind}) ? groundLevel(b.doc)?.id : undefined) ?? b.levelId};
    if (kind === 'radio' && (a.from === undefined || a.to === undefined || a.points)) throw new Problem('a wireless link goes from a thing to a thing, without points');
    const points = pointsIn(b, a.points ?? [], o), [from, to] = endsIn(b, a, o, undefined, points);
    if (!points.length && !(from && to)) throw new Problem('say where: from and to, or one of them and points, or at least two points');
    const legs = points.length ? [legThrough(b, o, from, points, to)] : legsBetween(b, o, from!, to!), role = a.medium === 'heat' ? a.role ?? from?.role ?? to?.role : undefined, ids = legs.map(() => idFor('line'));
    b.change(d => legs.forEach((leg, i) => { const id = ids[i]!; d.lines[id] = looks({id, medium: a.medium, kind, diameter, ...leg, ...(role ? {role} : {})}, a); }));
    for (const leg of legs) b.touched.add(leg.levelId);
    for (const id of ids) b.laid.add(id);
    remarks(b, ids);
    return {ids, text: told(b, ids)};
}

/** A route whose first point goes to p, a little beside it: the pieces across that way go along, up to the one that only gets longer or shorter. */
function endMoved(route: readonly LinePoint[], p: LinePoint): LinePoint[] {
    const [old] = route as [LinePoint], v = {x: p.x - old.x, y: p.y - old.y}, far = Math.hypot(v.x, v.y), rise = p.z - old.z, last = route.length - 1;
    const flat = (i: number): LinePoint => { const a = route[i]!, b = route[i + 1]!; return {x: b.x - a.x, y: b.y - a.y, z: b.z - a.z}; };
    const until = (takes: (d: LinePoint) => boolean): number => { for (let i = 0; i + 1 <= last; i++) if (takes(flat(i))) return i; return -1; };
    const along = far < 1e-4 ? -1 : until(d => Math.hypot(d.x, d.y) > 1e-3 && Math.abs(cross(d, v)) < 1e-3 * Math.hypot(d.x, d.y) * far), up = Math.abs(rise) < 1e-4 ? -1 : until(d => Math.hypot(d.x, d.y) < 1e-3 && Math.abs(d.z) > 1e-3);
    if (far >= 1e-4 && along < 0) return tidy([...joined(p, route[1]!), ...route.slice(1)]);
    const next = route.map((q, i) => ({x: r4(q.x + (i <= along ? v.x : 0)), y: r4(q.y + (i <= along ? v.y : 0)), z: r4(q.z + (i <= up ? rise : 0))}));
    return tidy(up < 0 && Math.abs(rise) >= 1e-4 ? [p, ...next] : next);
}
/** So near an end may go to another port without the line being laid anew. */
const CLOSE = 0.5;
export function changeLine(b: Bench, id: Id, a: LineFields): string {
    const was = b.doc.lines[id]!, name = b.refs.name('line', id);
    if (a.kind !== undefined && (was.kind === 'radio') !== (a.kind === 'radio')) throw new Problem('a wireless link and a cable are not made of each other: remove it and lay the other');
    const kind = kindIn(was.medium, a.kind ?? was.kind), diameter = a.diameter !== undefined ? r4(a.diameter) : kind === was.kind ? was.diameter : lineSpec({medium: was.medium, kind}).diameters[0]!;
    const o: Wanted = {medium: was.medium, kind, diameter, role: a.role ?? was.role, laid: a.laid ?? laidOf(b.doc, was) ?? 'on', height: a.height, levelId: was.levelId};
    let ids = [id], how = '';
    const off = (['from', 'to'] as const).filter(k => a[k]?.trim().toLowerCase() === 'none'), said = {...(a.from !== undefined && !off.includes('from') ? {from: a.from} : {}), ...(a.to !== undefined && !off.includes('to') ? {to: a.to} : {})};
    let legs: Leg[] | null = null;
    if (was.kind === 'radio' && (a.points || off.length)) throw new Problem('a wireless link goes from a thing to a thing, without points');
    if (a.points || Object.keys(said).length) {
        const floor = floorOf(b.doc, was.levelId), points = pointsIn(b, a.points ?? [], o), ended = endsIn(b, said, o, id, points.length ? points : was.points);
        // an end nobody spoke of stays as it is
        const kept = (k: Which): End => ({p: lifted(k === 'from' ? was.points[0]! : was.points.at(-1)!, floor), levelId: was.levelId, ...(was[k] && !off.includes(k) ? {end: was[k]} : {})});
        const [from, to] = [ended[0] ?? (a.points && !(was.from && !off.includes('from')) ? undefined : kept('from')), ended[1] ?? (a.points && !(was.to && !off.includes('to')) ? undefined : kept('to'))];
        if (from?.end && from.end.item === to?.end?.item) throw new Problem('from and to are the same thing');
        const moved = said.from !== undefined ? from! : to!, old = lifted(said.from !== undefined ? was.points[0]! : was.points.at(-1)!, floor);
        if (points.length) legs = [legThrough(b, o, from, points, to)];
        else if (Object.keys(said).length === 1 && o.height === undefined && moved.levelId === was.levelId && dist3(moved.p, old) < CLOSE && kind !== 'radio') {
            // the way stays: what goes up, down and off the wall at this end moves along with it
            const route = said.from !== undefined ? was.points : was.points.toReversed(), next = endMoved(route, lifted(moved.p, -floor));
            legs = [{levelId: was.levelId, points: said.from !== undefined ? next : next.toReversed(), ...(from!.end ? {from: from!.end} : {}), ...(to!.end ? {to: to!.end} : {})}];
        } else {
            legs = legsBetween(b, o, from!, to!);
            how = ', laid anew';
        }
    }
    b.change(d => {
        const {from: _, to: __, ...bare} = was, ends = {...(was.from ? {from: was.from} : {}), ...(was.to ? {to: was.to} : {})};
        for (const k of off) delete ends[k];
        const base = {...bare, kind, diameter};
        if (kind !== was.kind) {
            delete base.color;
            if (kind !== 'drip') delete base.spacing;
        }
        if (!legs) d.lines[id] = looks({...base, ...ends}, a);
        else {
            ids = legs.map((_leg, i) => (i ? idFor('line') : id));
            legs.forEach((leg, i) => { d.lines[ids[i]!] = looks({...base, id: ids[i]!, ...leg}, a); });
        }
    });
    // the height of the longest level run, and the wall it is on or in
    if (!legs && a.height !== undefined) {
        const long = pieceLengths(was.points).map((v, i) => (Math.abs(was.points[i]!.z - was.points[i + 1]!.z) < 1e-4 ? v : -1)), i = long.indexOf(Math.max(...long));
        if ((long[i] ?? -1) < 0) throw new Problem(`${name} has no level piece to put at a height; give points`);
        b.change(d => setPointHeight(d, id, i, a.height!));
    }
    if (!legs && a.laid && laidOf(b.doc, b.doc.lines[id]!) !== a.laid) {
        if (!laidOf(b.doc, b.doc.lines[id]!)) b.note(`laid LEFT OUT: ${name} runs along no wall, floor or ceiling`);
        else b.change(d => setLaid(d, id, a.laid!));
    }
    for (const x of ids) b.laid.add(x);
    b.touched.add(was.levelId);
    if (legs || a.height !== undefined) remarks(b, ids);
    return `${told(b, ids)}${how}`;
}

/** A thing that lines are at has been moved: their ends went along, nothing else did. */
export function linesAt(b: Bench, was: Item): void {
    const now = b.doc.items[was.id], all = Object.values(b.doc.lines).filter(l => [l.from, l.to].some(e => e?.item === was.id));
    if (!now || !all.length || (dist(was, now) < 1e-6 && was.elevation === now.elevation && was.rotation === now.rotation && was.levelId === now.levelId)) return;
    b.note(`of ${all.map(l => b.refs.name('line', l.id)).join(', ')} only the end came along with it: set_line with from and to lays a line anew`);
}
/** Lines that were at something which is gone. */
export function leftLoose(b: Bench, before: HomeDoc): void {
    if (before.lines === b.doc.lines) return;
    const loose = Object.values(b.doc.lines).filter(l => { const was = before.lines[l.id]; return was && ((was.from && !l.from) || (was.to && !l.to)); });
    if (loose.length) b.note(`${loose.map(l => b.refs.name('line', l.id)).join(', ')} ${loose.length > 1 ? 'end' : 'ends'} at nothing now`);
}
/** The one medium two things can be joined by; why not, if there is none or more than one. */
export function mediumFor(b: Bench, from: string, to: string): LineMedium {
    const media = [from, to].map(said => {
        const [name, port] = split(b, said), r = b.refs.find(b.doc, name);
        if (r.kind === 'line') return [b.doc.lines[r.id]!.medium];
        if (r.kind !== 'item') throw new Problem(`${name} is a ${r.kind}; a line goes from one thing to another`);
        const i = b.doc.items[r.id]!, all = portsOf(i), own = all.find(p => p.id === port);
        return own ? [own.medium] : all.length ? all.map(p => p.medium) : LINE_SPECS.map(s => s.medium).filter(m => takes(i, m));
    }), both = [...new Set(media[0])].filter(m => media[1]!.includes(m));
    if (both.length === 1) return both[0]!;
    throw new Problem(both.length ? `say the medium: ${both.join(' or ')}` : `nothing runs between ${from} and ${to}: ${from} takes ${[...new Set(media[0])].join(', ') || 'nothing'}, ${to} takes ${[...new Set(media[1])].join(', ') || 'nothing'}`);
}
