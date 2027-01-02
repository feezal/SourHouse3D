// Documents from outside (files, the database, older versions) → a HomeDoc every other part of the program can rely on.
// Broken parts are left out and counted, never the whole house. Fields we do not know are kept: a newer version may have written them.
import {OUTSIDE_KINDS, planOf} from '../model/commands/as-is.ts';
import {freeze} from 'immer';
import {MOST_WINDOWS} from '../geom/dormer-windows.ts';
import {openingSpecs} from '../geom/openings.ts';
import {ZONE_DEFAULTS} from '../geom/outside.ts';
import {emptyHome} from '../model/doc.ts';
import {readNotes} from '../model/notes.ts';
import type {Step} from '../model/store.ts';
import type {HomeDoc} from '../model/types.ts';

export type ReadFault = 'home' | 'newer';
export class HomeError extends Error {
    readonly fault: ReadFault;
    constructor(fault: ReadFault, message: string) {
        super(message);
        this.fault = fault;
    }
}

type Obj = Record<string, unknown>;
type Check = (v: unknown) => boolean;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
/** nothing in a house is further away than this many metres; also keeps out NaN and Infinity */
const num: Check = v => typeof v === 'number' && Math.abs(v) < 1e5;
const pos: Check = v => num(v) && (v as number) > 0;
const nonNeg: Check = v => num(v) && (v as number) >= 0;
const str: Check = v => typeof v === 'string';
const bool: Check = v => typeof v === 'boolean';
const point: Check = v => isObj(v) && num(v['x']) && num(v['y']);
const list = (item: Check, min = 0): Check => v => Array.isArray(v) && v.length >= min && v.every(item);
const one = (...values: string[]): Check => v => values.includes(v as string);
const shape = (need: Record<string, Check>, may: Record<string, Check> = {}): Check => v =>
    isObj(v) && Object.entries(need).every(([k, c]) => c(v[k])) && Object.entries(may).every(([k, c]) => v[k] === undefined || c(v[k]));
const record = (item: Check): Check => v => isObj(v) && Object.values(v).every(item);
const scalar: Check = v => num(v) || str(v) || bool(v);

const color: Check = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const finish = shape({material: str}, {color, rotation: num, params: record(scalar)});
/** a colour, or a finish: model/coats.ts */
const coat: Check = v => color(v) || finish(v);
const shutter = shape({kind: one('roller', 'venetian', 'awning', 'hinged')}, {
    color: coat, closed: num, style: one('panel', 'louvre', 'boards', 'heart'), heart: pos, leaves: v => v === 1 || v === 2,
});
const nodes = list(shape({x: num, y: num}, {bulge: num, radius: nonNeg}), 2);
/** of a kind this version does not know only the points are kept */
const curved: Check = v => shape({kind: one('outline'), nodes})(v) || shape({kind: one('path'), nodes, width: pos}, {ends: one('round'), start: pos, end: pos})(v);
/** in a roof nothing can lie open beside the window */
const roofShutter: Check = v => shutter(v) && (v as Obj)['kind'] !== 'hinged';

/** Required fields: without them the entity goes. Optional ones: a broken value is dropped, the entity stays. */
const panes: Check = v => list(pos)(v) && (v as unknown[]).length === 2;
const foot = shape({width: nonNeg, pitch: num});
const dormerWindow = shape({width: pos, height: pos, sashes: pos}, {id: v => str(v) && /^[\w-]{1,24}$/.test(v as string), at: num, sill: num, shutter, panes, door: bool});
const edges = list(shape({type: one('slope', 'gable', 'halfhip'), pitch: num}, {hipStart: num, overhang: nonNeg}), 3), mansard = shape({height: num, pitch: num});
const guard = shape({kind: one('railing', 'glass', 'parapet', 'none')}, {height: pos, style: str, finish});
const terrace: Check = v => shape({}, {roofId: str, dormerId: str, part: bool, buildUp: nonNeg, guard})(v) && ((v as Obj)['roofId'] === undefined) !== ((v as Obj)['dormerId'] === undefined);
const before: Check = v => shape({footprint: list(point, 3), edges, eave: num, thickness: pos, overhang: num, overhangGable: num}, {kneeInside: num, mansard, foot, flatTop: num, rest: list(str)})(v)
    && ((v as Obj)['footprint'] as unknown[]).length === ((v as Obj)['edges'] as unknown[]).length;
const lineEnd = shape({item: str}, {port: str});
const ENTITIES: Record<string, {need: Record<string, Check>; may?: Record<string, Check>}> = {
    walls: {
        need: {levelId: str, a: point, b: point, thickness: pos},
        may: {sagitta: num, height: pos, heightB: nonNeg, base: nonNeg, baseB: nonNeg, toRoof: bool, ownHeight: bool, finishLeft: finish, finishRight: finish, finishTop: finish},
    },
    openings: {
        need: {wallId: str, kind: one('door', 'window', 'opening'), type: str, pos: num, width: pos, height: pos, sill: num},
        may: {
            sashes: nonNeg, flipHinge: bool, flipSide: bool, open: num, frameColor: coat, leafColor: coat, handleColor: coat, shutter,
            panes, boards: bool, shaft: bool, blocks: shape({}, {size: one('19x19', '24x24', '19x9.4'), pattern: one('clear', 'wavy', 'frosted'), color, joints: color}),
            slide: shape({}, {run: one('rail', 'barn', 'covered', 'pocket', 'niche'), leaf: one('plain', 'panel', 'glass', 'loft', 'boards'), telescope: bool}),
        },
    },
    rooms: {
        need: {levelId: str, name: str, polygon: list(point, 3), auto: bool, floor: finish, ceiling: finish},
        may: {holes: list(list(point, 3)), openCeiling: bool, livingArea: bool, terrace},
    },
    roofs: {
        need: {
            levelId: str, footprint: list(point, 3), edges,
            eave: num, thickness: pos, overhang: num, overhangGable: num, covering: finish,
        },
        may: {kneeInside: num, mansard, flatTop: num, foot, before, lining: finish, fasciaColor: coat, gutters: bool, downpipes: bool, snowGuards: one('lattice', 'tubes')},
    },
    dormers: {
        need: {roofId: str, edge: nonNeg, along: num, setback: num, width: pos, eave: num, kind: one('gable', 'shed', 'flat', 'hip', 'cut'), pitch: num},
        may: {window: dormerWindow, moreWindows: Array.isArray, covering: finish, cheeks: finish, fasciaColor: coat, overhang: nonNeg, overhangGable: nonNeg, foot, depth: pos},
    },
    roofWindows: {
        need: {roofId: str, edge: nonNeg, along: num, sill: num, width: pos, height: pos},
        may: {open: num, frameColor: coat, shutter: roofShutter, type: str, reveal: str, hinge: str},
    },
    stairs: {
        need: {
            levelId: str, x: num, y: num, rotation: num, preset: str, width: pos, style: one('closed', 'open', 'solid'),
            railing: one('none', 'left', 'right', 'both'), treads: finish,
            segments: list(v => shape({type: one('flight'), length: nonNeg})(v)
                || shape({type: one('turn'), angle: num, radius: nonNeg, steps: one('winder', 'landing')})(v), 1),
        },
        may: {steps: pos, rise: pos, risers: finish, structure: finish, railingColor: coat, handrail: bool, barGap: pos, cutsFloor: bool, garden: one('block', 'slab', 'riser', 'sleeper'), cheeks: bool, hatch: shape({length: pos}, {open: num, lid: finish, frame: finish, guard: bool})},
    },
    items: {
        need: {levelId: str, type: str, x: num, y: num, elevation: num, rotation: num, w: pos, d: pos, h: pos},
        may: {mirrored: bool, params: record(scalar), finishes: record(finish), light: shape({on: bool}, {color, power: nonNeg}), lightName: str, pictures: record(shape({asset: str}, {whole: bool, x: num, y: num, zoom: pos}))},
    },
    zones: {
        need: {levelId: str, kind: str, polygon: list(point, 3), finish, height: num},
        may: {use: one('drive'), layers: list(shape({what: one('slab', 'grit', 'gravel', 'ballast', 'topsoil'), thickness: nonNeg})), shape: curved, edging: one('kerb', 'steel', 'setts', 'clinker', 'sleepers', 'boards', 'stones', 'gabion'), stepping: shape({size: pos, step: pos}, {round: bool}), raised: bool, stream: bool, around: shape({pool: str, widths: list(nonNeg)}), basin: shape({}, {shelves: list(shape({width: nonNeg, depth: pos})), depth: pos, deep: pos, entry: one('corner', 'full', 'roman', 'ladder'), at: nonNeg, bench: bool, lining: finish, cover: nonNeg}), border: shape({width: nonNeg, height: num, finish}), slope: shape({rotation: num, high: num}, {cross: num, sides: finish}), lie: one('level', 'follow'), bank: pos, planting: list(shape({species: str, share: nonNeg}, {perM2: pos}))},
    },
    barriers: {
        need: {levelId: str, kind: one('fence', 'hedge', 'railing', 'glass', 'wall'), points: list(point, 2), height: pos, elevation: num},
        may: {shape: curved, closed: bool, finish, style: str, barGap: pos, follows: bool, species: str, cut: one('box', 'trapeze', 'round', 'waves', 'loose'), thickness: pos, perMetre: pos, batter: num, cap: one('none', 'rough', 'stone', 'brick', 'wood'), capFinish: finish, top: one('follow', 'level', 'steps')},
    },
    // a medium or a kind of a newer version is drawn as the plainest, and stays what it is
    lines: {
        need: {levelId: str, medium: str, kind: str, points: list(v => point(v) && num((v as Obj)['z']), 2), diameter: nonNeg},
        may: {from: lineEnd, to: lineEnd, color, spacing: pos, role: str},
    },
    spots: {need: {at: point, z: num, from: one('measured', 'estimated', 'scan')}},
    landlines: {need: {points: list(v => point(v) && num((v as Obj)['z']), 2), from: one('measured', 'estimated', 'scan')}, may: {closed: bool, level: bool, bank: pos}},
    dimensions: {need: {levelId: str, a: point, b: point, offset: num}},
    underlays: {
        need: {levelId: str, assetId: str, x: num, y: num, width: pos, height: pos, rotation: num, opacity: num},
        may: {in3d: bool},
    },
    assets: {
        need: {name: str, kind: one('model', 'image'), format: str},
        may: {size: v => list(nonNeg)(v) && (v as unknown[]).length === 3, pixels: panes, creator: str, license: str, origin: str},
    },
};
/** A kind only a newer version knows: shown as the plainest of ours rather than lost. */
const PLAIN: Record<string, {key: string; known: object; plain: (e: Obj) => string}> = {
    openings: {key: 'type', known: openingSpecs, plain: e => (e['kind'] === 'opening' ? 'passage' : `${e['kind']}`)},
    zones: {key: 'kind', known: ZONE_DEFAULTS, plain: () => 'paving'},
};
/** The windows of a dormer one by one: a broken one goes alone, a broken colour of a frame without its window. */
function windowsOf(dormer: Obj, path: string, problems: string[]): void {
    const seen = new Set<unknown>();
    const sound = (win: unknown, at: string): Obj[] => {
        if (win === undefined) return [];
        // two windows under one name would be one thing in every export
        if (!dormerWindow(win) || seen.has((win as Obj)['id']) || seen.size >= MOST_WINDOWS) {
            problems.push(at);
            return [];
        }
        seen.add((win as Obj)['id']);
        const {frameColor, ...rest} = win as Obj;
        if (frameColor === undefined || coat(frameColor)) return [win as Obj];
        problems.push(`${at}.frameColor`);
        return [rest];
    };
    const [first] = sound(dormer['window'], `${path}.window`), more = (dormer['moreWindows'] ?? []) as unknown[];
    const all = [...(first ? [first] : []), ...more.flatMap((w, i) => sound(w, `${path}.moreWindows.${i}`))];
    if (all[0]) dormer['window'] = all[0];
    if (all.length > 1) dormer['moreWindows'] = all.slice(1);
    else delete dormer['moreWindows'];
}
/** Every record here is a plain object: under such an id something else is found before the part itself. */
const odd = (id: string): boolean => id in {};
const BASE: Record<string, Check> = {name: str, locked: bool, hidden: bool, props: record(str)};

/** Steps from an older format to the next one: `migrations[n]` makes version n+1 out of version n. */
const VERSION = 1;
const migrations: Record<number, (doc: Obj) => Obj> = {};

export interface ReadHome {
    doc: HomeDoc;
    /** what was left out, for the log and a hint */
    problems: string[];
}

export function readHome(input: unknown): ReadHome {
    if (!isObj(input) || typeof input['format'] !== 'string') throw new HomeError('home', 'not a SourHouse3D document');
    const version = Number(/^sourhouse\/(\d+)$/.exec(input['format'])?.[1] ?? 0);
    if (version < 1) throw new HomeError('home', `unknown format ${input['format'].slice(0, 40)}`);
    if (version > VERSION) throw new HomeError('newer', `format ${version}, this program knows ${VERSION}`);
    let raw = input;
    for (let v = version; v < VERSION; v++) raw = migrations[v]!(raw);

    const problems: string[] = [];
    const fresh = emptyHome('');
    const given = (k: string, ok: Check): unknown => (ok(raw[k]) ? raw[k] : undefined);

    const levels = (Array.isArray(raw['levels']) ? raw['levels'] : []).flatMap((l: unknown, i): HomeDoc['levels'] => {
        if (!shape({id: v => str(v) && !odd(v as string), elevation: num, height: pos, slab: nonNeg})(l)) {
            problems.push(`levels[${i}]`);
            return [];
        }
        const o = l as Obj;
        return [{...o, name: str(o['name']) ? o['name'] : `${i}`} as unknown as HomeDoc['levels'][number]];
    });
    const unique = levels.filter((l, i) => levels.findIndex(k => k.id === l.id) === i).toSorted((a, b) => a.elevation - b.elevation);
    if (unique.length === 0) throw new HomeError('home', 'no storeys');

    const siteRaw = isObj(raw['site']) ? raw['site'] : {}, site: Obj = {...siteRaw};
    for (const [k, ok] of Object.entries({north: num, latitude: num, longitude: num, ground: finish, groundElevation: num})) {
        if (!ok(site[k])) site[k] = (fresh.site as unknown as Obj)[k];
    }
    if (site['soil'] !== undefined && !shape({kind: one('sand', 'loam', 'rock'), topsoil: nonNeg})(site['soil'])) delete site['soil'];
    if (site['assume'] !== undefined && !record(nonNeg)(site['assume'])) delete site['assume'];

    const doc: Obj = {
        ...raw, format: `sourhouse/${VERSION}`, id: given('id', str) ?? fresh.id, name: given('name', str) ?? '', site, levels: unique,
    };
    const notes = readNotes(raw['notes']);
    if (notes.length) doc['notes'] = notes;
    else delete doc['notes'];
    if (Array.isArray(raw['notes']) && raw['notes'].length > notes.length) problems.push('notes');
    const read = (key: keyof typeof ENTITIES, from: unknown, path: string): Obj => {
        const {need, may} = ENTITIES[key]!, out: Obj = {}, rec = isObj(from) ? from : {};
        for (const [id, e] of Object.entries(rec)) {
            if (odd(id) || !shape(need)(e)) {
                problems.push(`${path}.${id}`);
                continue;
            }
            const copy: Obj = {...(e as Obj), id}, is = PLAIN[key];
            if (is && !Object.hasOwn(is.known, copy[is.key] as string)) {
                problems.push(`${path}.${id}.${is.key}`);
                copy[is.key] = is.plain(copy);
            }
            for (const [k, ok] of Object.entries({...BASE, ...may})) {
                if (copy[k] !== undefined && !ok(copy[k])) {
                    problems.push(`${path}.${id}.${k}`);
                    delete copy[k];
                }
            }
            if (key === 'dormers') windowsOf(copy, `${path}.${id}`, problems);
            out[id] = copy;
        }
        return out;
    };
    for (const key of Object.keys(ENTITIES)) doc[key] = read(key, raw[key], key);
    const today = raw['asIs'];
    if (isObj(today) && num(today['taken']) && num(today['groundElevation'])) {
        doc['asIs'] = {
            taken: today['taken'], ...(today['shows'] === true ? {shows: true} : {}), groundElevation: today['groundElevation'],
            ...Object.fromEntries(OUTSIDE_KINDS.map(([, k]) => [k, read(k, today[k], `asIs.${k}`)])),
        };
    } else if (today !== undefined) { delete doc['asIs']; problems.push('asIs'); }

    // references: what hangs on something that is not there cannot be shown or edited
    const d = doc as unknown as HomeDoc, storeys = new Set(unique.map(l => l.id));
    const drop = <T>(key: string, rec: Record<string, T>, ok: (e: T) => boolean) => {
        for (const [id, e] of Object.entries(rec)) {
            if (ok(e)) continue;
            delete rec[id];
            problems.push(`${key}.${id}`);
        }
    };
    for (const k of ['walls', 'rooms', 'roofs', 'stairs', 'items', 'zones', 'barriers', 'lines', 'dimensions', 'underlays'] as const) {
        drop<{levelId: string}>(k, d[k], e => storeys.has(e.levelId));
    }
    drop('roofs', d.roofs, r => r.edges.length === r.footprint.length);
    drop('openings', d.openings, o => Object.hasOwn(d.walls, o.wallId));
    const onRoof = (e: {roofId: string; edge: number}) => Object.hasOwn(d.roofs, e.roofId) && Number.isInteger(e.edge) && e.edge < d.roofs[e.roofId]!.edges.length;
    drop('dormers', d.dormers, onRoof);
    drop('roofWindows', d.roofWindows, onRoof);
    // a terrace without what it lies on stays as an ordinary floor
    for (const [id, r] of Object.entries(d.rooms)) {
        const on = r.terrace;
        if (!on || (on.roofId !== undefined ? Object.hasOwn(d.roofs, on.roofId) : Object.hasOwn(d.dormers, on.dormerId!) && d.dormers[on.dormerId!]!.kind === 'cut')) continue;
        delete r.terrace;
        problems.push(`rooms.${id}.terrace`);
    }
    // a line is where its points are, also without the thing it ended at
    for (const [id, l] of Object.entries(d.lines)) for (const end of ['from', 'to'] as const) {
        if (!l[end] || Object.hasOwn(d.items, l[end].item)) continue;
        delete l[end];
        problems.push(`lines.${id}.${end}`);
    }
    drop('underlays', d.underlays, u => Object.hasOwn(d.assets, u.assetId));
    if (d.asIs) for (const k of ['zones', 'barriers', 'stairs', 'items', 'lines'] as const) drop<{levelId: string}>(`asIs.${k}`, d.asIs[k], e => storeys.has(e.levelId));
    // whoever opens a house wants to go on planning, also when it was kept while somebody looked at the garden of today
    return {doc: planOf(d), problems};
}

/** The undo steps kept with a document, back to the first one that is not sound. They are a convenience: nothing is repaired here. */
export function readSteps(input: unknown, doc: HomeDoc): Step[] {
    const steps: Step[] = [];
    for (const s of Array.isArray(input) ? input.toReversed() : []) {
        if (!isObj(s) || !str(s['label']) || !isObj(s['doc']) || s['doc']['format'] !== doc.format || s['doc']['id'] !== doc.id) break;
        try {
            if (readHome(s['doc']).problems.length) break;
        } catch {
            break;
        }
        // as it is, not the checked copy: steps share what they have in common, and the views build only what differs.
        // Only collections that came later are put in
        const {lines = {}, spots = {}, landlines = {}} = s['doc'] as Partial<HomeDoc>;
        steps.unshift({label: s['label'] as string, doc: freeze({...(s['doc'] as unknown as HomeDoc), lines, spots, landlines}, true)});
    }
    return steps;
}
