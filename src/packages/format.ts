// Model packages: furniture somebody else made, as data. The format is a promise to people who do not know this program, so it has names and a
// version of its own (docs/models/for-ai.md is its description, docs/models/sourhouse-models.schema.json its schema) and says nothing about how the
// catalogue builds things: src/packages/recipe.ts translates. Whatever is added later must leave older packages as they are.
// Pure: no DOM, no three.js. Nothing in a package is trusted, and nothing in it is ever run.
import type {CatalogCategory, Text} from '../catalog/types.ts';

export const FORMAT = 'sourhouse-models/1';
/** of a file: a ZIP with this inside and the GLB files beside it, or only this text */
export const EXTENSION = '.sourmodel';
export const MANIFEST = 'models.json';
/** `Asset.format` of one piece in a house: a package of its own that holds just that piece */
export const ASSET = 'sourmodel';
/** author and licence where nobody said anything; whoever passes the piece on has to say it */
export const UNKNOWN = 'unknown';

/** Bytes, counts and depths a package may have. More is an accident or an attack. */
export const LIMITS = {
    /** the file, everything in it unpacked, its text, one GLB */
    file: 32 * 2 ** 20, unpacked: 64 * 2 ** 20, text: 2 * 2 ** 20, glb: 16 * 2 ** 20,
    entries: 400, models: 100,
    /** of one recipe: written, and made by `repeat` and `mirror` */
    shapes: 400, made: 2000, depth: 8, repeats: 200, points: 200,
    values: 40, parameters: 12, options: 20, surfaces: 16, sizes: 12, lights: 8, plan: 60,
    /** a formula: characters and nesting */
    formula: 300, nesting: 24,
    triangles: {recipe: 40_000, glb: 100_000}, enough: {recipe: 8000, glb: 20_000},
    /** pixels of a picture's side */
    picture: 4096, useful: 512,
    /** millimetres */
    smallest: 1, largest: 20_000, far: 100_000,
} as const;

export const CATEGORIES: readonly CatalogCategory[] = ['living', 'sleeping', 'dining', 'office', 'storage', 'kitchen', 'bath', 'laundry', 'media', 'lighting', 'kids', 'decor',
    'outdoor', 'plants', 'smarthome', 'vehicles'];
export const PLACES = ['floor', 'wall', 'ceiling'] as const;
export const AXES = ['width', 'depth', 'height'] as const;
export type Axis = (typeof AXES)[number];

/** The materials a package can count on, their usual colour, and what can be set. `null` as colour: none can be chosen. The first setting is the usual one. */
export const MATERIALS: Record<string, {color: string | null; settings?: Record<string, readonly string[]>; see?: number; what: string}> = {
    wood: {color: '#b98f5f', what: 'wood with its grain along the longest side of a shape', settings: {
        species: ['oak', 'oak-smoked', 'oak-white', 'grey', 'ash', 'beech', 'birch', 'maple', 'cherry', 'walnut', 'pine', 'spruce', 'larch', 'douglas', 'teak', 'bangkirai'], cut: ['veneer', 'staves', 'butcher'],
    }},
    lacquer: {color: '#f2f1ed', what: 'smooth painted board', settings: {gloss: ['satin', 'matt', 'high']}},
    paint: {color: '#f4f1ea', what: 'plain matt colour'},
    plastic: {color: '#f1f0ea', what: 'plastic', settings: {gloss: ['satin', 'matt', 'high']}},
    metal: {color: '#b9bab9', what: 'bare metal', settings: {kind: ['steel', 'chrome', 'aluminium', 'brass', 'gold', 'copper', 'bronze', 'black', 'white', 'iron', 'galvanised']}},
    'metal-painted': {color: '#383e42', what: 'powder-coated metal', settings: {gloss: ['satin', 'matt', 'high']}},
    glass: {color: '#dce9ea', what: 'clear glass', see: 0.25},
    'glass-frosted': {color: '#eef1ef', what: 'frosted glass'},
    mirror: {color: null, what: 'a mirror'},
    fabric: {color: '#a8a59f', what: 'upholstery, blankets', settings: {weave: ['plain', 'coarse', 'twill', 'velvet', 'corduroy', 'knit', 'boucle', 'smooth']}},
    'fabric-sheer': {color: '#f3f1ea', what: 'a sheer curtain', see: 0.6},
    leather: {color: '#7a4d33', what: 'leather'},
    wicker: {color: '#b58d5b', what: 'rattan, basketwork'},
    carpet: {color: '#a9a196', what: 'a plain rug', settings: {pile: ['velour', 'loop', 'shag', 'sisal']}},
    paper: {color: '#f0ebdf', what: 'paper, card, book pages'},
    'paper-crinkled': {color: '#f7f4ea', what: 'paper lampshades'},
    cork: {color: '#c0925f', what: 'cork'},
    marble: {color: '#e6e5e2', what: 'marble'},
    granite: {color: '#8b8885', what: 'granite'},
    concrete: {color: '#b3b1ad', what: 'concrete'},
    'tiles-terrazzo': {color: '#dedad1', what: 'terrazzo'},
    ceramic: {color: '#f5f5f2', what: 'glazed ceramic, porcelain, basins'},
    screen: {color: '#131416', what: 'a screen that is off'},
    rubber: {color: '#2b2b2b', what: 'rubber, castors'},
    wax: {color: '#efe7d6', what: 'candles'},
    water: {color: '#3f7f8f', what: 'water'},
    soil: {color: '#5b4534', what: 'soil in a pot'},
    foliage: {color: '#4c6b34', what: 'leaves', settings: {leaf: ['small', 'large', 'needle', 'ivy']}},
    bark: {color: '#6b5746', what: 'bark'},
};

/** A length in millimetres, an angle, a count: a number or a formula. */
export type Num = number | string;
export type Vec = [Num, Num, Num];
export type Name = string | Text;

interface Placed { at?: Vec; turn?: Num; tilt?: Num; roll?: Num }
interface Made { surface: string; if?: Num; note?: string }
export type Outline = [Num, Num, Num?][] | {rectangle: [Num, Num]; round?: Num} | {ellipse: [Num, Num]};
export interface Opens { how: 'turns' | 'tips' | 'slides'; at?: Vec; angle?: Num; by?: Vec; share: Num }
export type Shape =
    | ({shape: 'box'; size: Vec; round?: Num} & Made & Placed)
    | ({shape: 'cushion'; size: Vec; round?: Num; crown?: Num} & Made & Placed)
    | ({shape: 'cylinder'; radius: Num; topRadius?: Num; height: Num; round?: Num; oval?: Num} & Made & Placed)
    | ({shape: 'ball'; size: Vec} & Made & Placed)
    | ({shape: 'turned'; profile: [Num, Num][]; smooth?: boolean; oval?: Num} & Made & Placed)
    | ({shape: 'extruded'; outline: Outline; thickness: Num; faces?: 'up' | 'front' | 'side'; holes?: Outline[]; round?: Num} & Made & Placed)
    | ({shape: 'tube'; path: Vec[]; radius?: Num; bar?: [Num, Num]; bend?: Num; closed?: boolean} & Made)
    | ({shape: 'leg'; from: Vec; to: Vec; radius: Num; endRadius?: Num; square?: boolean} & Made)
    | ({shape: 'group'; shapes: Shape[]; opens?: Opens; if?: Num; note?: string} & Placed)
    | {shape: 'mirror'; across: 'x' | 'z' | 'xz'; shapes: Shape[]; if?: Num; note?: string}
    | {shape: 'repeat'; count: Num; step?: Vec; turn?: Num; index?: string; shapes: Shape[]; if?: Num; note?: string};
export type PlanShape = {style?: 'outline' | 'soft' | 'line' | 'hidden'; if?: Num; note?: string} & (
    | {draw: 'rectangle'; at?: [Num, Num]; size: [Num, Num]; round?: Num}
    | {draw: 'ellipse'; at?: [Num, Num]; size: [Num, Num]}
    | {draw: 'line'; points: [Num, Num][]; closed?: boolean});

export type Parameter =
    | {id: string; name: Name; type: 'number'; default: number; min: number; max: number; step?: number; unit?: 'mm' | 'degrees' | 'none'}
    | {id: string; name: Name; type: 'switch'; default: boolean}
    | {id: string; name: Name; type: 'choice'; default: string; options: {id: string; name: Name}[]};
export interface Surface { id: string; name?: Name; material?: string; color?: string; settings?: Record<string, string>; turnGrain?: boolean; glows?: boolean }
export interface Size { width: number; depth: number; height: number }
export interface Light { at: Vec; kind?: 'around' | 'spot'; color?: string; power?: number }
export interface ModelDef {
    id: string;
    name: Name;
    category: CatalogCategory;
    keywords?: string[];
    note?: string;
    /** millimetres, like every length */
    size: Size;
    resize?: Axis[];
    min?: Partial<Size>;
    max?: Partial<Size>;
    sizes?: {name: Name; size?: Partial<Size>; parameters?: Record<string, number | boolean | string>}[];
    place?: (typeof PLACES)[number];
    elevation?: number;
    backToWall?: boolean;
    standOn?: number;
    parameters?: Parameter[];
    surfaces?: Surface[];
    values?: Record<string, Num>;
    lights?: Light[];
    plan?: PlanShape[];
    shapes?: Shape[];
    glb?: string;
    /** only for a GLB: mm at both ends of a side that keep their shape when it is resized */
    keep?: Partial<Record<Axis, [number, number]>>;
}
export interface PackageDef {
    format: typeof FORMAT;
    id: string;
    version?: string;
    name?: Name;
    author: string;
    license: string;
    source?: string;
    note?: string;
    models: ModelDef[];
}

/** The fields there are; the schema is held to the same lists by a test. */
const PLACED = ['at', 'turn', 'tilt', 'roll'], MADE = ['shape', 'surface', 'if', 'note'];
export const FIELDS = {
    package: ['format', 'id', 'version', 'name', 'author', 'license', 'source', 'note', 'models'],
    model: ['id', 'name', 'category', 'keywords', 'note', 'size', 'resize', 'min', 'max', 'sizes', 'place', 'elevation', 'backToWall', 'standOn', 'parameters', 'surfaces', 'values', 'lights', 'plan', 'shapes', 'glb', 'keep'],
    size: ['width', 'depth', 'height'],
    preset: ['name', 'size', 'parameters'],
    number: ['id', 'name', 'type', 'default', 'min', 'max', 'step', 'unit'], switch: ['id', 'name', 'type', 'default'], choice: ['id', 'name', 'type', 'default', 'options'],
    surface: ['id', 'name', 'material', 'color', 'settings', 'turnGrain', 'glows'],
    light: ['at', 'kind', 'color', 'power'],
    opens: ['how', 'at', 'angle', 'by', 'share'],
    box: [...MADE, ...PLACED, 'size', 'round'], cushion: [...MADE, ...PLACED, 'size', 'round', 'crown'], cylinder: [...MADE, ...PLACED, 'radius', 'topRadius', 'height', 'round', 'oval'],
    ball: [...MADE, ...PLACED, 'size'], turned: [...MADE, ...PLACED, 'profile', 'smooth', 'oval'], extruded: [...MADE, ...PLACED, 'outline', 'thickness', 'faces', 'holes', 'round'],
    tube: [...MADE, 'path', 'radius', 'bar', 'bend', 'closed'], leg: [...MADE, 'from', 'to', 'radius', 'endRadius', 'square'],
    group: ['shape', 'if', 'note', ...PLACED, 'shapes', 'opens'], mirror: ['shape', 'if', 'note', 'across', 'shapes'], repeat: ['shape', 'if', 'note', 'count', 'step', 'turn', 'index', 'shapes'],
    rectangle: ['draw', 'style', 'if', 'note', 'at', 'size', 'round'], ellipse: ['draw', 'style', 'if', 'note', 'at', 'size'], line: ['draw', 'style', 'if', 'note', 'points', 'closed'],
} as const satisfies Record<string, readonly string[]>;
export const SHAPES = ['box', 'cushion', 'cylinder', 'ball', 'turned', 'extruded', 'tube', 'leg', 'group', 'mirror', 'repeat'] as const;

export const both = (n: Name): Text => (typeof n === 'string' ? {de: n, en: n} : {de: n.de, en: n.en});
