// Looks of the metal furniture: which sizes its system knows, the section of its frame, its panels, handles, feet and colours, and the pieces it
// is offered as. Our own is data like any other (sets/metal.ts). More can come from an add-on set: a JSON file that lies with the houses on one's
// own server and is read here. Such a set is data only, and nothing in it is trusted: what does not fit is refused, with the place where it does not.
// The format is described in docs/addon-sets.md.
import type {Finish} from '../model/types.ts';
import {materialDef, hasMaterial} from '../materials/index.ts';
import {readGrid} from './grid.ts';
import type {Text} from './types.ts';

/** millimetres: across and up; of what is turned: radius and height */
export type Outline = [number, number][];
/** what the furniture may stand on */
export const BASES = ['feet', 'legs', 'castors', 'none'] as const;
export type Base = (typeof BASES)[number];

export interface Piece { label: Text; grid: string; d: number; base: Base }
/** All lengths in millimetres. */
export interface Look {
    /** what is stored in a house; '' is our own */
    id: string;
    name: Text;
    /** `free`: these are only the usual ones, any other can be typed */
    sizes: {w: number[]; h: number[]; d: number[]; free: boolean};
    /** outside = sum of the lines + this */
    add: number;
    /** the frame's section, and how far its middle lies behind the outside */
    frame: {outline: Outline; axis: number; finish: Finish; /** turned, its middle at height 0; without one the bars meet flush */ joint?: Outline};
    panel: {thick: number; gap: number; finish: Finish};
    /** a slot in the front, or something turned that stands on it */
    handle: {slot: [length: number, height: number]} | {turned: Outline; finish: Finish};
    /** how high; what is missing is as high as ours */
    base: Record<Base, number>;
    /** turned, from the floor up */
    foot: Outline;
    colors: {name: Text; color: string}[];
    pieces: Piece[];
}
export interface AddonSet { id: string; name: Text; looks: Look[] }

export const SET_FORMAT = 'sourhouse-set', SET_VERSION = 1;
export class BadSet extends Error {}

type Raw = Record<string, unknown>;
const no = (where: string, what: string): never => { throw new BadSet(`${where}: ${what}`); };
function object(v: unknown, where: string, keys: readonly string[]): Raw {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return no(where, 'an object is needed');
    for (const k of Object.keys(v)) if (!keys.includes(k)) no(where, `"${k}" is unknown`);
    return v as Raw;
}
const list = (v: unknown, where: string, least: number, most: number): unknown[] =>
    (Array.isArray(v) && v.length >= least && v.length <= most ? v : no(where, `a list of ${least} to ${most} is needed`));
const number = (v: unknown, where: string, min: number, max: number): number =>
    (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : no(where, `a number from ${min} to ${max} is needed`));
const color = (v: unknown, where: string): string => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : no(where, '#rrggbb is needed'));
const word = (v: unknown, where: string): string => (typeof v === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(v) ? v : no(where, 'a short name of a–z, 0–9 and - is needed'));
function text(v: unknown, where: string): Text {
    const {de, en} = object(v, where, ['de', 'en']), fine = (x: unknown): x is string => typeof x === 'string' && x.trim() !== '' && x.length <= 80;
    return fine(de) && fine(en) ? {de, en} : no(where, 'de and en are needed, 80 characters at most');
}
const outline = (v: unknown, where: string, turned: boolean): Outline => list(v, where, turned ? 2 : 3, 32).map((p, i) => {
    const [a, b] = list(p, `${where}[${i}]`, 2, 2);
    return [number(a, `${where}[${i}]`, turned ? 0 : -100, 100), number(b, `${where}[${i}]`, -200, 200)];
});
function finish(v: unknown, where: string): Finish {
    const x = object(v, where, ['material', 'color', 'params']), id = String(x['material']);
    if (!hasMaterial(id)) no(where, `there is no material "${id}"`);
    const given = x['params'] === undefined ? undefined : object(x['params'], `${where}.params`, (materialDef(id).params ?? []).map(p => p.id));
    for (const [k, value] of Object.entries(given ?? {})) {
        const p = materialDef(id).params!.find(q => q.id === k)!;
        if (typeof value !== typeof p.default || (p.type === 'number' && !(Number(value) >= p.min && Number(value) <= p.max)) || (p.type === 'select' && !p.options.some(o => o.value === value))) no(`${where}.params.${k}`, 'that value is not possible');
    }
    return {material: id, ...(x['color'] === undefined ? {} : {color: color(x['color'], `${where}.color`)}), ...(given ? {params: given as Record<string, number | string | boolean>} : {})};
}
const sizes = (v: unknown, where: string): number[] => [...new Set(list(v, where, 1, 40).map((x, i) => number(x, `${where}[${i}]`, 50, 2000)))].sort((a, b) => a - b);

function look(v: unknown, where: string, own: Look): Look {
    const x = object(v, where, ['id', 'name', 'sizes', 'add', 'frame', 'panel', 'handle', 'base', 'foot', 'colors', 'pieces']);
    const s = object(x['sizes'], `${where}.sizes`, ['w', 'h', 'd', 'free']), f = object(x['frame'], `${where}.frame`, ['outline', 'axis', 'finish', 'joint']);
    const p = object(x['panel'], `${where}.panel`, ['thick', 'gap', 'finish']), h = object(x['handle'], `${where}.handle`, ['slot', 'turned', 'finish']);
    const b = object(x['base'] ?? {}, `${where}.base`, BASES), slot = h['slot'] === undefined ? null : list(h['slot'], `${where}.handle.slot`, 2, 2);
    return {
        id: word(x['id'], `${where}.id`), name: text(x['name'], `${where}.name`),
        sizes: {w: sizes(s['w'], `${where}.sizes.w`), h: sizes(s['h'], `${where}.sizes.h`), d: sizes(s['d'], `${where}.sizes.d`), free: s['free'] === true},
        add: number(x['add'], `${where}.add`, 0, 100),
        frame: {
            outline: outline(f['outline'], `${where}.frame.outline`, false), axis: number(f['axis'], `${where}.frame.axis`, 1, 50), finish: finish(f['finish'], `${where}.frame.finish`),
            ...(f['joint'] === undefined ? {} : {joint: outline(f['joint'], `${where}.frame.joint`, true)}),
        },
        panel: {thick: number(p['thick'], `${where}.panel.thick`, 1, 40), gap: number(p['gap'], `${where}.panel.gap`, 0, 20), finish: finish(p['finish'], `${where}.panel.finish`)},
        handle: slot ? {slot: [number(slot[0], `${where}.handle.slot[0]`, 10, 1000), number(slot[1], `${where}.handle.slot[1]`, 3, 60)]}
            : {turned: outline(h['turned'], `${where}.handle.turned`, true), finish: finish(h['finish'], `${where}.handle.finish`)},
        base: {...own.base, ...Object.fromEntries(Object.entries(b).map(([k, mm]) => [k, number(mm, `${where}.base.${k}`, 0, 400)]))},
        foot: outline(x['foot'], `${where}.foot`, true),
        colors: list(x['colors'], `${where}.colors`, 1, 40).map((c, i) => {
            const y = object(c, `${where}.colors[${i}]`, ['name', 'color']);
            return {name: text(y['name'], `${where}.colors[${i}].name`), color: color(y['color'], `${where}.colors[${i}].color`)};
        }),
        pieces: list(x['pieces'], `${where}.pieces`, 1, 8).map((q, i) => {
            const at = `${where}.pieces[${i}]`, y = object(q, at, ['label', 'grid', 'd', 'base']);
            if (!readGrid(y['grid'], CONTENTS)) no(`${at}.grid`, 'that cannot be read');
            if (!BASES.includes(y['base'] as Base)) no(`${at}.base`, `one of ${BASES.join(', ')} is needed`);
            return {label: text(y['label'], `${at}.label`), grid: y['grid'] as string, d: number(y['d'], `${at}.d`, 50, 2000), base: y['base'] as Base};
        }),
    };
}
/** Checks a set; throws `BadSet` with the place where something is wrong. `own`: what stands in for heights it does not name. */
export function readSet(v: unknown, own: Look): AddonSet {
    const x = object(v, 'set', ['format', 'version', 'id', 'name', 'looks']);
    if (x['format'] !== SET_FORMAT) no('set.format', `"${SET_FORMAT}" is needed`);
    if (x['version'] !== SET_VERSION) no('set.version', `this program reads version ${SET_VERSION}`);
    const looks = list(x['looks'], 'set.looks', 1, 20).map((l, i) => look(l, `set.looks[${i}]`, own));
    if (new Set(looks.map(l => l.id)).size < looks.length) no('set.looks', 'an id is there twice');
    return {id: word(x['id'], 'set.id'), name: text(x['name'], 'set.name'), looks};
}

/** What a cell can hold. */
export const CONTENTS: {id: string; name: Text}[] = [
    {id: 'back', name: {de: 'Offen mit Rückwand', en: 'Open with a back'}},
    {id: 'open', name: {de: 'Offen ohne Rückwand', en: 'Open without a back'}},
    {id: 'boards', name: {de: 'Nur Böden', en: 'Shelves only'}},
    {id: 'frame', name: {de: 'Nur Gestell', en: 'Frame only'}},
    {id: 'closed', name: {de: 'Geschlossen', en: 'Closed'}},
    {id: 'flap', name: {de: 'Klappe', en: 'Flap door'}},
    {id: 'lift', name: {de: 'Einschubtür', en: 'Slide-in door'}},
    {id: 'door-left', name: {de: 'Tür, Anschlag links', en: 'Door, hinged left'}},
    {id: 'door-right', name: {de: 'Tür, Anschlag rechts', en: 'Door, hinged right'}},
    {id: 'glass', name: {de: 'Glastür', en: 'Glass door'}},
    {id: 'drawer', name: {de: 'Schublade', en: 'Drawer'}},
    {id: 'drawers-2', name: {de: '2 Schubladen', en: '2 drawers'}},
    {id: 'drawers-3', name: {de: '3 Schubladen', en: '3 drawers'}},
    {id: 'files', name: {de: 'Hängeregister', en: 'Hanging files'}},
    {id: 'shelf', name: {de: 'Mit Fachboden', en: 'With a shelf'}},
    {id: 'glass-shelf', name: {de: 'Mit Glasboden', en: 'With a glass shelf'}},
    {id: 'slanted', name: {de: 'Schräger Boden', en: 'Slanted shelf'}},
    {id: 'pull-out', name: {de: 'Auszugboden', en: 'Pull-out shelf'}},
];
