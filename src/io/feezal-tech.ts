// Building services in the file for feezal: the lines with what they end at, and what a piece is for them. The form is described in
// docs/feezal-format.md, "Installations". Pure: the nodes of what moves are made in feezal.ts.
import {poolOf, tankOf} from '../catalog/at-water.ts';
import {DRIP_SPACING, inHouse, lineFinish, lineKindName, portOpen, portsOf, sunkBy} from '../catalog/tech.ts';
import {techCategory} from '../catalog/groups.ts';
import {itemType, resolveParams} from '../catalog/index.ts';
import type {Params, Tech, TechPort} from '../catalog/types.ts';
import {itemParts} from '../build/items.ts';
import type {Part} from '../build/types.ts';
import {type EndAt, installationOf} from '../geom/installation.ts';
import {senseOf} from '../geom/flow.ts';
import {centreOf, inWorld, lineLength, nearestInSpace, placeAlong} from '../geom/lines.ts';
import type {MeshData, V3} from '../geom/mesh.ts';
import {r4, rad, rotate} from '../geom/vec.ts';
import {tx} from '../i18n/index.ts';
import type {HomeDoc, Id, Item, Level, Line} from '../model/types.ts';
import {colorOf, ownName} from './entities.ts';
import {mm, mm3} from './meshes.ts';

// ---- lines ----

/**
 * The lines of the storeys that are in the file. `pieces`: the things that are in it; an end at any other one is a free end, so whoever
 * reads the file finds everything that is named. Nothing at all for a house without lines.
 */
export function installation(doc: HomeDoc, levels: ReadonlySet<Id>, pieces: ReadonlySet<Id>): object {
    const list = Object.values(doc.lines).filter(l => !l.hidden && levels.has(l.levelId) && centreOf(l).length > 1);
    if (!list.length) return {};
    const {ends} = installationOf(doc), written = new Map(list.map(l => [l.id, l]));
    const end = (e: EndAt | undefined): object | null => {
        if (!e) return null;
        if ('piece' in e) return pieces.has(e.piece) ? e : null;
        const on = written.get(e.line);
        return on ? {line: e.line, at: mm(alongPath(on, e.at))} : null;
    };
    return {installation: {version: 1, lines: list.map(l => {
        const finish = lineFinish(l), color = finish ? colorOf(finish) : l.color, centre = inWorld(doc, l.levelId, centreOf(l))!, [from, to] = ends.get(l.id) ?? [null, null];
        // a hop through the air goes straight from one end to the other
        const path = l.kind === 'radio' ? [centre[0]!, centre.at(-1)!] : centre;
        return {
            id: l.id, ...(l.name ? {name: l.name, ...ownName(l.name, lineKindName(l))} : {}), medium: l.medium, kind: l.kind, ...(l.role ? {role: l.role} : {}), level: l.levelId,
            diameter: fine(l.diameter), length: mm(lineLength(l)), ...(l.kind === 'drip' ? {spacing: mm(l.spacing ?? DRIP_SPACING)} : {}), ...(color ? {color} : {}),
            path: path.map(p => mm3([p.x, p.z, p.y])), from: end(from), to: end(to), ...(l.props ? {properties: l.props} : {}),
        };
    })}};
}
/** A cable of 7.5 mm is not one of 8. */
const fine = (v: number): number => Math.round(v * 1e4) / 1e4;
/** Metres along the stored points → metres along the middle line as it is drawn, which is shorter in round bends. */
const alongPath = (l: Line, at: number): number => nearestInSpace({points: centreOf(l)}, placeAlong(l, at).p).at;

// ---- pieces ----

/** Rounded as the document does first: an end of a line that is at a port has the same numbers as the port. */
const placed = (p: V3): V3 => mm3([r4(p[0]), r4(p[1]), r4(p[2])]);
const FULL = 2 * Math.PI;
/** With what a thing is joined without a line between them: the pool at whose edge it sits, the tank it stands in. */
function metBy(doc: HomeDoc, it: Item): object {
    const kind = itemType(it.type)?.tech?.meets, id = kind && (kind === 'pool' ? poolOf(doc, it) : tankOf(doc, it)?.id);
    return id ? {meets: {kind, id}} : {};
}
const INTO = /^(in|feed|cold|grid|backup|pv\d*|return|outdoor|extract)$/, OUT_OF = /^(out\d*|hot|house|flow|supply|exhaust)$/;
/** Which way something runs at a port, seen from the thing; undefined where both are normal: in the network, at a battery, in a junction box. */
export function directionOf(tech: Tech, {id, medium}: Pick<TechPort, 'id' | 'medium'>, params: Params): 'in' | 'out' | undefined {
    if (medium === 'data' || tech.equipment === 'battery' || id === 'battery') return undefined;
    // the same word is another way at each of these: what is supplied to the rooms leaves the unit, and comes into a tent
    if (tech.equipment === 'air-valve') return params['kind'] === 'extract' ? 'out' : 'in';
    if (tech.equipment === 'grow-tent') return id === 'supply' ? 'in' : 'out';
    // the flow view sends the air of a ventilation unit off from it in every duct, and turns it round there
    return (medium === 'air' ? undefined : senseOf(tech, id)) ?? (tech.role === 'sink' || INTO.test(id) ? 'in' : OUT_OF.test(id) ? 'out' : undefined);
}
/** What a piece is for the lines, and for whoever shows values at it. */
export function techOf(it: Item, level: Level, doc: HomeDoc): object {
    const type = itemType(it.type), x = type?.tech;
    if (!type || !x) return {};
    const size = {w: it.w, d: it.d, h: it.h}, params = resolveParams(type, it.params), at = (p: V3): V3 => placed(inHouse(it, p, level.elevation));
    const way = (p: TechPort): object => { const direction = directionOf(x, p, params); return direction ? {direction} : {}; };
    const reach = x.reach?.(params), tank = x.tank?.(size, params);
    return {
        equipment: x.equipment, sign: at(x.sign?.(size, params) ?? [0, it.h, 0]),
        tech: {
            role: x.role, media: [...x.media], category: techCategory(it.type), ...(x.gate ? {gate: params[x.gate] === true} : {}), ...(x.pump ? {pump: true} : {}),
            ports: portsOf(it, level.elevation).map(p => ({id: p.id, medium: p.medium, position: placed(p.at), name: tx(p.label), ...way(p), ...(p.gate || p.unless ? {open: portOpen(p, params)} : {})})),
        },
        ...metBy(doc, it),
        ...(x.spray ? {spray: sprayOf(x.spray(size, params), it, level.elevation + it.elevation + sunkBy(type), at)} : {}),
        ...(tank ? {tank: {litres: tank.litres, level: {position: at(tank.body.at), size: mm3(tank.body.size)}, top: at(tank.top)}} : {}),
        ...(reach === undefined ? {} : {radio: {position: at([0, it.h / 2, 0]), reach: mm(reach)}}),
    };
}
function sprayOf(s: ReturnType<NonNullable<Tech['spray']>>, it: Item, ground: number, at: (p: V3) => V3): object {
    const more = {rise: mm(s.rise), ground: mm(ground)}, position = at(s.at);
    if ('size' in s) return {shape: 'box', position, size: s.size.map(mm), angle: mm(rad(it.rotation)), ...more};
    const [a, b] = it.mirrored ? [-s.to, -s.from] : [s.from, s.to], wide = rad(b - a), from = ((rad(a + it.rotation) % FULL) + FULL) % FULL;
    // all round: exactly that, so nobody finds a gap
    return {shape: 'sector', position, reach: mm(s.reach), ...(wide > FULL - 1e-3 ? {from: 0, to: FULL} : {from: mm(from), to: mm(from + wide)}), ...more};
}

// ---- parts ----

/** The parts of a piece as they are built with one of its parameters changed. */
const builtWith = (it: Item, level: Level, more: Params): Part[] => {
    const type = itemType(it.type)!;
    return itemParts(it, type, level, {...resolveParams(type, it.params), ...more});
};
const same = (a: Part, b: Part): boolean => JSON.stringify([a.node?.position, a.motion]) === JSON.stringify([b.node?.position, b.motion]);
const PARTS = ['lever', 'riser', 'lid', 'door'];
/**
 * What the moving parts of a piece of the building services are called: `lever` for whatever its gate moves (a lever, a handle, a hand
 * wheel), with the port where every outlet has a gate of its own; else by the slot that says it best.
 */
export function partNames(it: Item, level: Level): (group: readonly Part[]) => object {
    const type = itemType(it.type), x = type?.tech;
    if (!type || !x) return g => ({part: g[0]!.ref.part});
    const params = resolveParams(type, it.params);
    const turned = [...(x.gate ? [{gate: x.gate, port: {}}] : []), ...portsOf(it, level.elevation).flatMap(p => (p.gate ? [{gate: p.gate, port: {port: p.id}}] : []))]
        .map(({gate, port}) => ({port, parts: builtWith(it, level, {[gate]: params[gate] !== true})}));
    return g => {
        const by = turned.find(({parts}) => parts.some(p => p.motion && same(p, g[0]!) && p.state !== (g[0]!.state ?? 0)));
        return by ? {part: 'lever', ...by.port} : {part: g.map(p => p.ref.part!).find(s => PARTS.includes(s)) ?? g[0]!.ref.part};
    };
}
/** The flame of a boiler: as it burns, whether or not it does as drawn. */
export function flameOf(it: Item, level: Level, list: readonly Part[]): {parts: Part[]; burns: boolean} | null {
    const isFlame = (p: Part): boolean => p.ref.part === 'flame', parts = list.filter(isFlame), gate = itemType(it.type)?.tech?.gate;
    if (parts.length) return {parts, burns: true};
    const off = gate ? builtWith(it, level, {[gate]: true}).filter(isFlame) : [];
    return off.length ? {parts: off, burns: false} : null;
}

/** An oscillating sprinkler's tube rocks: so far to either side. An illustration, like its speed. */
const SWING = Math.PI / 4;
/**
 * What turns steadily: about which line, and a point of it in the house. `list`: the parts as they were built, not thinned. A disc and a
 * star turn about the upright through their own middle, a sprinkler's head about that through the piece.
 */
export function spinOf(it: Item, level: Level, part: string, list: readonly Part[]): {at: V3; work: object} {
    if (part === 'tube') {
        const u = rotate({x: 1, y: 0}, it.rotation);
        return {at: inHouse(it, [0, it.h * 0.6, 0], level.elevation), work: {spin: mm3([u.x, 0, u.y]), swing: mm(SWING)}};
    }
    const c = middle(list[0]!.mesh);
    return {at: inHouse(it, part === 'head' ? [0, c[1], 0] : c, level.elevation), work: {spin: [0, 1, 0]}};
}
/** The middle of a mesh's surface: of what looks the same after a part of a turn it lies on the axis. */
function middle({positions: p, indices}: MeshData): V3 {
    const sum: V3 = [0, 0, 0];
    let all = 0;
    for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map(k => [0, 1, 2].map(j => p[indices[i + k]! * 3 + j]!)) as [V3, V3, V3];
        const u = b.map((v, j) => v - a[j]!), v = c.map((w, j) => w - a[j]!);
        const area = Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!);
        for (let j = 0; j < 3; j++) sum[j]! += (area * (a[j]! + b[j]! + c[j]!)) / 3;
        all += area;
    }
    return all > 0 ? sum.map(v => v / all) as V3 : sum;
}
