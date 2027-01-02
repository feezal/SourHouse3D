// Building services: what a line of each sort starts with and looks like, the categories they are shown by, and where the ports of a piece
// are in the house. One table for the tool, the inspector, the plan, the 3D view and the exports. Pure.
import {openedBy} from '../geom/outside.ts';
import {rotate} from '../geom/vec.ts';
import type {V3} from '../geom/mesh.ts';
import type {Finish, HomeDoc, Item, Line, LineKind, LineMedium, Pt} from '../model/types.ts';
import {catalogVersion, itemType, resolveParams} from './index.ts';
import type {ItemType, Params, TechPort, Text} from './types.ts';

export const MEDIA: readonly LineMedium[] = ['power', 'water', 'garden', 'gas', 'heat', 'data', 'air'];
export const LINE_KINDS: readonly LineKind[] = ['pipe', 'hose', 'drip', 'cable', 'duct', 'radio'];

export const MEDIUM_NAMES: Record<LineMedium, Text> = {
    power: {de: 'Strom', en: 'Electricity'}, water: {de: 'Trinkwasser', en: 'Drinking water'}, garden: {de: 'Gartenwasser', en: 'Garden water'}, gas: {de: 'Gas', en: 'Gas'},
    heat: {de: 'Heizung', en: 'Heating'}, data: {de: 'Netzwerk', en: 'Network'}, air: {de: 'Luft', en: 'Air'},
};
export const KIND_NAMES: Record<LineKind, Text> = {
    pipe: {de: 'Rohr', en: 'Pipe'}, hose: {de: 'Schlauch', en: 'Hose'}, drip: {de: 'Tropfschlauch', en: 'Drip line'},
    cable: {de: 'Kabel', en: 'Cable'}, duct: {de: 'Luftkanal', en: 'Duct'}, radio: {de: 'Funkstrecke', en: 'Wireless link'},
};

/** What is shown and hidden together. */
export type TechCategory = 'power' | 'water' | 'heating' | 'data' | 'garden' | 'air';
export const CATEGORIES: readonly {id: TechCategory; name: Text; media: readonly LineMedium[]}[] = [
    {id: 'power', name: {de: 'Strom', en: 'Electricity'}, media: ['power']},
    {id: 'water', name: {de: 'Wasser', en: 'Water'}, media: ['water']},
    {id: 'heating', name: {de: 'Gas & Heizung', en: 'Gas & heating'}, media: ['gas', 'heat']},
    {id: 'data', name: {de: 'Netzwerk', en: 'Network'}, media: ['data']},
    {id: 'garden', name: {de: 'Bewässerung & Pool', en: 'Watering & pool'}, media: ['garden']},
    {id: 'air', name: {de: 'Lüftung', en: 'Ventilation'}, media: ['air']},
];
/** A medium of a newer version belongs to none: it is always shown. */
export const categoryOf = (medium: LineMedium): TechCategory | null => CATEGORIES.find(c => c.media.includes(medium))?.id ?? null;
/** Pipes and cables are hidden until somebody wants to see them: what a setting says is shown, turned round. */
export const hiddenLines = (s: {shownLines: readonly TechCategory[]}): readonly TechCategory[] => CATEGORIES.map(c => c.id).filter(id => !s.shownLines.includes(id));
/** The medium in whose colour a category as a whole is shown. */
export const signOf = (id: TechCategory): LineMedium => CATEGORIES.find(c => c.id === id)!.media.at(-1)!;

export interface LineSpec {
    medium: LineMedium;
    kind: LineKind;
    name: Text;
    /** ready-made outside diameters, metres; the first one is what a new line starts with */
    diameters: readonly number[];
    /** the height a new line starts at, above the storey's floor; 'ground': it lies on what is under it */
    start: number | 'ground';
    /** laid open; null: nothing to be seen (a hop through the air) */
    finish: Finish | null;
}
const s = (medium: LineMedium, kind: LineKind, de: string, en: string, mm: readonly number[], start: LineSpec['start'], finish: Finish | null): LineSpec =>
    ({medium, kind, name: {de, en}, diameters: mm.map(d => Math.round(d * 10) / 1e4), start, finish});
const plastic = (color: string): Finish => ({material: 'plastic', color});
const COPPER: Finish = {material: 'metal', params: {kind: 'copper'}};

/** Heights after German practice: cables in the lower zone of a wall, water in the ground below the spade, heating in the screed. */
export const LINE_SPECS: readonly LineSpec[] = [
    s('power', 'cable', 'Stromkabel', 'Power cable', [10, 9, 12, 16], 0.3, plastic('#8d9094')),
    s('data', 'cable', 'Netzwerkkabel', 'Network cable', [7.5, 6, 3], 0.3, plastic('#c9ccd0')),
    s('data', 'radio', 'Funkstrecke', 'Wireless link', [0], 0.3, null),
    s('water', 'pipe', 'Wasserrohr', 'Water pipe', [18, 15, 22, 28], 0.1, COPPER),
    s('garden', 'hose', 'Gartenschlauch', 'Garden hose', [19, 26], 'ground', plastic('#3f7f46')),
    s('garden', 'pipe', 'Wasserleitung im Boden', 'Buried water pipe', [25, 20, 32], -0.3, plastic('#2a2b2d')),
    s('garden', 'drip', 'Tropfschlauch', 'Drip line', [16], 'ground', plastic('#6b4a34')),
    s('gas', 'pipe', 'Gasrohr', 'Gas pipe', [22, 18, 28], 1, {material: 'metal-painted', color: '#e0b400'}),
    s('heat', 'pipe', 'Heizungsrohr', 'Heating pipe', [18, 16, 22], -0.05, COPPER),
    s('air', 'duct', 'Lüftungsrohr', 'Air duct', [125, 100, 160], 2.2, {material: 'metal', color: '#a9b0b4'}),
];
/** How far apart the emitters of a drip line are when nobody said it. */
export const DRIP_SPACING = 0.3;
/** What a newer version may write and this one does not know. */
const PLAIN: Omit<LineSpec, 'medium' | 'kind'> = {name: {de: 'Leitung', en: 'Line'}, diameters: [0.01], start: 0.3, finish: plastic('#8d9094')};

type Sort = Pick<Line, 'medium' | 'kind'>;
/** What there is to know about lines of this sort. An unusual pair (a hose in the house) is like its kind elsewhere; what nobody knows is a grey cable. */
export function lineSpec(l: Sort): LineSpec {
    const own = LINE_SPECS.find(x => x.medium === l.medium && x.kind === l.kind);
    const like = own ?? (MEDIA.includes(l.medium) ? LINE_SPECS.find(x => x.kind === l.kind) : undefined);
    return own ?? {...(like ?? PLAIN), ...(like ? {name: KIND_NAMES[l.kind]} : {}), medium: l.medium, kind: l.kind};
}
/** What a line is called while nobody gave it a name. */
export function lineKindName(l: Sort & Pick<Line, 'role'>): Text {
    const {name} = lineSpec(l), way = l.role === 'flow' ? {de: 'Vorlauf', en: 'flow'} : l.role === 'return' ? {de: 'Rücklauf', en: 'return'} : null;
    return way ? {de: `${name.de} ${way.de}`, en: `${name.en}, ${way.en}`} : name;
}
/** Does this port let through with these parameters? The gate of the piece as a whole is another question. */
export const portOpen = (p: Pick<TechPort, 'gate' | 'unless'>, params: Params): boolean => (!p.gate || params[p.gate] === true) && (!p.unless || params[p.unless] !== true);
/** What a line wears; null: nothing of it is to be seen. */
export function lineFinish(l: Sort & Pick<Line, 'color'>): Finish | null {
    const {finish} = lineSpec(l);
    return finish && l.color ? {...finish, color: l.color} : finish;
}

/** A port where it is in the house: `at` is [x, height, y] of the world. */
export interface PortPlace extends TechPort { item: string }
/** A place of a piece (local, as its type gives it) in the world. */
export function inHouse(i: Pick<Item, 'x' | 'y' | 'elevation' | 'rotation' | 'mirrored'>, p: V3, levelElevation = 0): V3 {
    const o = rotate({x: i.mirrored ? -p[0] : p[0], y: p[2]}, i.rotation);
    return [i.x + o.x, levelElevation + i.elevation + p[1], i.y + o.y];
}
const known = new WeakMap<Item, {type: unknown; base: number; ports: readonly PortPlace[]}>();
/** The ports of a piece in the world. `levelElevation`: that of its storey. */
export function portsOf(i: Item, levelElevation = 0): readonly PortPlace[] {
    const type = itemType(i.type);
    if (!type?.tech?.ports) return [];
    const k = known.get(i);
    if (k && k.type === type && k.base === levelElevation) return k.ports;
    const ports = type.tech.ports({w: i.w, d: i.d, h: i.h}, resolveParams(type, i.params)).map(p => ({...p, item: i.id, at: inHouse(i, p.at, levelElevation)}));
    // one in the middle of a change may still become another
    if (Object.isFrozen(i)) known.set(i, {type, base: levelElevation, ports});
    return ports;
}

/** How far the radio of a thing reaches, metres; null: it has none. */
export function reachOf(i: Pick<Item, 'type' | 'params'>): number | null {
    const type = itemType(i.type);
    return type?.tech?.reach?.(resolveParams(type, i.params)) ?? null;
}

/** How deep a thing is let into what it stands on: a sprinkler in the lawn, a valve box to its lid. 0 for everything else. */
export const sunkBy = (t: Pick<ItemType, 'mount' | 'elevation'> | undefined): number => (t?.mount === 'floor' && (t.elevation ?? 0) < 0 ? -t.elevation! : 0);
const open = new WeakMap<HomeDoc['items'], {version: number; list: {levelId: string; ring: Pt[]}[]}>();
/** What stands open in the ground of a storey, on the plan. */
export function openInGround(doc: Pick<HomeDoc, 'items'>, levelId: string): Pt[][] {
    let k = open.get(doc.items);
    if (!k || k.version !== catalogVersion()) {
        const list = Object.values(doc.items).flatMap(i => {
            const type = i.hidden ? undefined : itemType(i.type), ring = type?.opening?.({w: i.w, d: i.d, h: i.h}, resolveParams(type, i.params));
            return ring ? [{levelId: i.levelId, ring: ring.map(p => { const o = rotate({x: i.mirrored ? -p.x : p.x, y: p.y}, i.rotation); return {x: i.x + o.x, y: i.y + o.y}; })}] : [];
        });
        k = {version: catalogVersion(), list};
        // in the middle of a change they may still become others
        if (Object.isFrozen(doc.items)) open.set(doc.items, k);
    }
    return k.list.filter(x => x.levelId === levelId).map(x => x.ring);
}
openedBy(openInGround);
