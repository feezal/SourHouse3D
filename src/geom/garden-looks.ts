// What garden walls and steps are made of as long as nobody chose anything.
import type {Barrier, EdgingStyle, Finish, Stair} from '../model/types.ts';
import {wallCap, wallStyle, type WallStyle} from './garden-walls.ts';

/** The wall as it is chosen when nothing is said about it. */
export const WALL_FINISH: Record<WallStyle, Finish> = {
    dry: {material: 'stone-wall', color: '#a49a88'}, natural: {material: 'stone-wall', color: '#c0a67e'}, blocks: {material: 'concrete', color: '#b3aca0'}, panels: {material: 'concrete', color: '#b3b1ad'},
    gabion: {material: 'stone-wall', color: '#928f8b'}, palisade: {material: 'granite', color: '#a3a09c'}, sleepers: {material: 'wood', params: {species: 'oak'}, color: '#7a5b3f'},
    clinker: {material: 'clinker'}, plaster: {material: 'plaster', color: '#e4dfd3', params: {structure: 'rough'}},
};
const CAP_FINISH = {rough: null, none: null, stone: {material: 'concrete', color: '#a8a59e'}, brick: null, wood: {material: 'wood', params: {species: 'larch'}}} satisfies Record<NonNullable<Barrier['cap']>, Finish | null>;
/** what lies on top of it, when nobody chose anything */
export const capFinishOf = (b: Barrier): Finish => b.capFinish ?? CAP_FINISH[wallCap(b)] ?? b.finish ?? WALL_FINISH[wallStyle(b)];
export const STEP_FINISH: Record<NonNullable<Stair['garden']>, {treads: Finish; risers: Finish}> = {
    block: {treads: {material: 'granite', color: '#a9a59e'}, risers: {material: 'granite', color: '#a9a59e'}}, slab: {treads: {material: 'concrete', color: '#b9b4a8'}, risers: {material: 'concrete', color: '#8f8b82'}},
    riser: {treads: {material: 'granite', color: '#8f8c88'}, risers: {material: 'gravel'}}, sleeper: {treads: {material: 'wood', params: {species: 'oak'}, color: '#7a5b3f'}, risers: {material: 'gravel'}},
};
export const CHEEK_FINISH: Finish = {material: 'concrete', color: '#a8a59e'};

/** What the border of an area is made of: what each kind starts with. */
export const EDGINGS: Record<EdgingStyle, {width: number; height: number; finish: Finish}> = {
    kerb: {width: 0.06, height: 0.02, finish: {material: 'concrete', color: '#b4b1aa'}}, steel: {width: 0.01, height: 0.04, finish: {material: 'metal', color: '#8a5a3c', params: {kind: 'steel'}}},
    setts: {width: 0.11, height: 0.015, finish: {material: 'plaster', color: '#85837f', params: {structure: 'rough', grain: 0.004}}}, clinker: {width: 0.12, height: 0.015, finish: {material: 'plaster', color: '#8e4f3c', params: {structure: 'rough', grain: 0.002}}},
    sleepers: {width: 0.14, height: 0.06, finish: {material: 'wood', params: {species: 'larch'}}}, boards: {width: 0.03, height: 0.05, finish: {material: 'wood', params: {species: 'larch'}}},
    stones: {width: 0.28, height: 0.14, finish: {material: 'plaster', color: '#98938a', params: {structure: 'rough', grain: 0.006}}}, gabion: {width: 0.3, height: 0.2, finish: {material: 'plaster', color: '#8d8b86', params: {structure: 'rough', grain: 0.006}}},
};
/** the same round a raised bed, where it is a wall */
export const RAISED: Record<EdgingStyle, {width: number; finish?: Finish}> = {
    boards: {width: 0.04}, sleepers: {width: 0.18}, steel: {width: 0.012}, stones: {width: 0.3, finish: {material: 'stone-wall', color: '#a49a88'}}, clinker: {width: 0.24, finish: {material: 'brick'}}, setts: {width: 0.25, finish: {material: 'stone-wall', color: '#c2a878'}},
    kerb: {width: 0.12}, gabion: {width: 0.35, finish: {material: 'stone-wall', color: '#8d8b86'}},
};
/** The looks of each kind; the first one is the default. */
export const BARRIER_STYLES: Record<Barrier['kind'], {id: string; name: {de: string; en: string}}[]> = {
    fence: [
        {id: 'pickets', name: {de: 'Lattenzaun', en: 'Picket fence'}}, {id: 'slats', name: {de: 'Querlatten', en: 'Horizontal slats'}},
        {id: 'privacy', name: {de: 'Sichtschutz', en: 'Privacy fence'}}, {id: 'mesh', name: {de: 'Stabmatten', en: 'Welded mesh'}},
        {id: 'ranch', name: {de: 'Koppelzaun', en: 'Paddock fence'}}, {id: 'gabion', name: {de: 'Gabionen', en: 'Gabions'}},
    ],
    hedge: [{id: 'cut', name: {de: 'Geschnitten', en: 'Trimmed'}}, {id: 'loose', name: {de: 'Freiwachsend', en: 'Natural'}}],
    railing: [
        {id: 'bars', name: {de: 'Stäbe', en: 'Upright bars'}}, {id: 'rails', name: {de: 'Querstäbe', en: 'Horizontal rails'}},
        {id: 'glazed', name: {de: 'Glasfelder', en: 'Glass panels'}}, {id: 'boards', name: {de: 'Holzbretter', en: 'Wooden boards'}},
        {id: 'panel', name: {de: 'Geschlossene Platten', en: 'Solid panels'}},
    ],
    wall: [
        {id: 'dry', name: {de: 'Trockenmauer', en: 'Dry-stone wall'}}, {id: 'natural', name: {de: 'Naturstein, vermörtelt', en: 'Natural stone with mortar'}}, {id: 'blocks', name: {de: 'Mauersteine', en: 'Wall blocks'}},
        {id: 'panels', name: {de: 'L-Steine', en: 'L-shaped concrete'}}, {id: 'gabion', name: {de: 'Gabionen', en: 'Gabions'}}, {id: 'palisade', name: {de: 'Palisaden', en: 'Palisades'}},
        {id: 'sleepers', name: {de: 'Holzschwellen', en: 'Timber sleepers'}}, {id: 'clinker', name: {de: 'Klinker', en: 'Clinker'}}, {id: 'plaster', name: {de: 'Verputzt', en: 'Rendered'}},
    ],
    glass: [{id: 'clamps', name: {de: 'Glasklemmen', en: 'Glass clamps'}}, {id: 'handrail', name: {de: 'Mit Handlauf', en: 'With handrail'}}],
};
