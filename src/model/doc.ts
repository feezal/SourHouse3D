// New documents, ids, defaults and small readers.
import type {Dormer, DormerWindow, EntityKind, EntityRef, Finish, HomeDoc, Id, Level, RefKind, Wall} from './types.ts';

export const COLLECTION = {
    wall: 'walls', opening: 'openings', room: 'rooms', roof: 'roofs', dormer: 'dormers', roofWindow: 'roofWindows',
    stair: 'stairs', item: 'items', zone: 'zones', barrier: 'barriers', line: 'lines', spot: 'spots', landline: 'landlines', dimension: 'dimensions', underlay: 'underlays',
} as const satisfies Record<EntityKind, keyof HomeDoc>;

/** The windows in the front of a dormer. */
export const dormerWindows = (d: Dormer): DormerWindow[] => [...(d.window ? [d.window] : []), ...(d.moreWindows ?? [])];
/** How one of them is selected. The one without an id of its own is `w1`. */
export const windowRef = (dormerId: Id, w: Pick<DormerWindow, 'id'>): EntityRef & {kind: 'dormerWindow'} => ({kind: 'dormerWindow', id: `${dormerId}:${w.id ?? 'w1'}`});
/** The dormer and its window behind the id of such a reference. */
export function windowInDormer(doc: HomeDoc, id: Id): {dormer: Dormer; window: DormerWindow; index: number} | null {
    const i = id.lastIndexOf(':'), dormer = doc.dormers[id.slice(0, i)], list = dormer ? dormerWindows(dormer) : [], index = list.findIndex(w => (w.id ?? 'w1') === id.slice(i + 1));
    return dormer && index >= 0 ? {dormer, window: list[index]!, index} : null;
}

const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';
export function newId(prefix: string): Id {
    const bytes = crypto.getRandomValues(new Uint8Array(10));
    let s = '';
    for (const b of bytes) s += ALPHABET[b % ALPHABET.length];
    return `${prefix}-${s}`;
}

/** A new id for a thing of this kind. */
export const idFor = (kind: RefKind): Id => newId(kind === 'line' ? 'ln' : kind);

/** A copy of a piece of the document, also in the middle of a change: structuredClone refuses drafts. */
export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** The finishes things start with. */
export const DEFAULTS = {
    wallThickness: 0.115,
    outerWallThickness: 0.365,
    levelHeight: 2.5,
    slab: 0.25,
    wallInside: {material: 'paint', color: '#f4f1ea'} as Finish,
    wallOutside: {material: 'plaster', color: '#f2efe8'} as Finish,
    wallTop: {material: 'paint', color: '#4a4a4c'} as Finish,
    floor: {material: 'parquet'} as Finish,
    /** screed: nobody lays parquet in a cellar by default */
    cellarFloor: {material: 'concrete'} as Finish,
    ceiling: {material: 'paint', color: '#fbfaf7'} as Finish,
    roof: {material: 'roof-tiles', color: '#a4503c'} as Finish,
    lining: {material: 'paint', color: '#fbfaf7'} as Finish,
    ground: {material: 'grass'} as Finish,
} as const;

export function newLevel(name: string, elevation: number, height: number = DEFAULTS.levelHeight, slab: number = DEFAULTS.slab): Level {
    return {id: newId('level'), name, elevation, height, slab};
}

export function emptyHome(name = 'Mein Haus', levelName = 'Erdgeschoss'): HomeDoc {
    return {
        format: 'sourhouse/1',
        id: newId('home'),
        name,
        site: {north: 0, latitude: 48.78, longitude: 9.18, ground: {...DEFAULTS.ground}, groundElevation: -0.15},
        levels: [newLevel(levelName, 0)],
        walls: {}, openings: {}, rooms: {}, roofs: {}, dormers: {}, roofWindows: {}, stairs: {}, items: {},
        zones: {}, barriers: {}, lines: {}, spots: {}, landlines: {}, dimensions: {}, underlays: {}, assets: {},
    };
}

export const levelOf = (doc: HomeDoc, id: Id): Level | undefined => doc.levels.find(l => l.id === id);
export function levelAbove(doc: HomeDoc, id: Id): Level | undefined {
    const i = doc.levels.findIndex(l => l.id === id);
    return i < 0 ? undefined : doc.levels[i + 1];
}
export function levelBelow(doc: HomeDoc, id: Id): Level | undefined {
    const i = doc.levels.findIndex(l => l.id === id);
    return i <= 0 ? undefined : doc.levels[i - 1];
}
/** From this level's floor to the next one's (its own ceiling height plus the slab above when it is the top one). */
export function floorToFloor(doc: HomeDoc, id: Id): number {
    const l = levelOf(doc, id);
    if (!l) return DEFAULTS.levelHeight + DEFAULTS.slab;
    const up = levelAbove(doc, id);
    return up ? up.elevation - l.elevation : l.height + DEFAULTS.slab;
}
export const wallsOf = (doc: HomeDoc, levelId: Id): Wall[] => Object.values(doc.walls).filter(w => w.levelId === levelId);

/** Entities of one level in one collection. */
export function onLevel<T extends {levelId: Id}>(rec: Record<Id, T>, levelId: Id): T[] {
    return Object.values(rec).filter(e => e.levelId === levelId);
}

/** Does the storey lie in the ground, at least for the most part? */
export const isCellar = (doc: Pick<HomeDoc, 'site'>, l: Pick<Level, 'elevation' | 'height'>): boolean => l.elevation + l.height / 2 < doc.site.groundElevation;
