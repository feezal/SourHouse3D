// The species one finds in German gardens, as data: a row says how large a plant is when it is bought and when it is grown, and how it looks.
//
// Sizes, height × width in metres. Trees were compared one by one with two public lists that give height and crown (Stadt Günzburg, "Bäume und
// Sträucher für Ihren Garten", 2024; Stadt Eupen, plant list) and the Bavarian LWG's "Empfehlenswerte Kleinbäume": what is here lies inside their
// ranges, mostly below the middle, because a garden is no park. Shrubs: heights within the ranges of the Eupen list and of the general botanical
// literature; for their widths, for conifers other than the yew and for sizes at planting no public list with both figures was found, they are
// usual nursery figures. Sorts differ from all this: every size can be typed.
import type {Text} from '../types.ts';
import type {Cell} from './atlas.ts';
import type {ConiferShape} from './forms/conifer.ts';
import type {ClimbShape} from './forms/climb.ts';
import {OUTLINES, type CrownShape} from './forms/crown.ts';
import type {HerbShape} from './forms/herb.ts';
import {LOW} from './low.ts';

export type PlantType = 'garden-tree' | 'garden-conifer' | 'garden-shrub' | 'garden-perennial' | 'garden-climber';
/** How a tree or shrub grows or is cut. 'usual': as the species does it by itself. */
export const SHAPES = ['usual', 'high', 'half', 'multi', 'bush', 'ball', 'roof', 'espalier', 'pollard', 'box'] as const;
/** What shrubs are clipped to, from the ground. */
export const CUTS = ['globe', 'dome', 'cone', 'cube', 'pillar', 'spiral', 'clouds'] as const;
export type CutId = (typeof CUTS)[number];
/** What a climber grows on. */
export const SUPPORTS = ['wall', 'trellis', 'arch'] as const;
export type ShapeId = (typeof SHAPES)[number] | CutId | (typeof SUPPORTS)[number];
export const isCut = (s: ShapeId): s is CutId => (CUTS as readonly string[]).includes(s);
/** grows closely, as if it were cut */
export interface SkinShape { body: 'cone' | 'column' | 'ball' | 'mat'; cell: Cell; up?: number; loose?: number; needles?: boolean; cover?: number }
export type Habit = {crown: CrownShape} | {conifer: ConiferShape} | {skin: SkinShape} | {herb: HerbShape} | {climb: ClimbShape};
export type Light = 'sun' | 'half' | 'shade';

export interface Species {
    id: string;
    name: Text;
    botanical: string;
    /** for the search, lower case */
    words: string;
    type: PlantType;
    planted: readonly [h: number, w: number];
    grown: readonly [h: number, w: number];
    /** until it is nearly grown */
    years: number;
    leaf: string;
    bark?: string;
    habit: Habit;
    /** what it is when nothing is chosen: a tree that one buys with several stems, a ball on a stem */
    usually?: Exclude<ShapeId, 'usual'>;
    bloom?: {color: string; from: number; to: number};
    fruit?: {color: string};
    evergreen?: true;
    /** plants a metre of hedge, from … to */
    perMetre?: readonly [number, number];
    /** it bears being clipped to a figure */
    clips?: true;
    /** plants a square metre of a bed */
    perM2?: number;
    /** it is set in rows, as vegetables are */
    rows?: true;
    light: Light;
    poisonous?: true;
}

const BARK = {oak: '#6b5746', grey: '#8b8880', birch: '#dcd8ce', pine: '#9a6244', dark: '#4f4238', twig: '#77664f', red: '#a3382f'};
const O = OUTLINES;
type Row = [id: string, de: string, en: string, botanical: string, planted: Species['planted'], grown: Species['grown'], years: number, leaf: string, light: Light];
const row = (type: PlantType, [id, de, en, botanical, planted, grown, years, leaf, light]: Row, habit: Habit, more: Partial<Species> = {}): Species =>
    ({id, name: {de, en}, botanical, words: '', type, planted, grown, years, leaf, light, habit, ...more});
const tree = (r: Row, c: Partial<CrownShape> & Pick<CrownShape, 'cell'>, more?: Partial<Species>): Species => row('garden-tree', r, {crown: {outline: O.round, from: 0.28, tufts: 42, tuft: 0.34, ...c}}, {bark: BARK.oak, ...more});
const shrub = (r: Row, c: Partial<CrownShape> & Pick<CrownShape, 'cell'>, more?: Partial<Species>): Species => row('garden-shrub', r, {crown: {outline: O.bush, from: 0.02, tufts: 24, tuft: 0.42, stems: 7, apart: 0.62, trunk: 0.02, rise: 0.8, ...c}}, {bark: BARK.twig, ...more});

const TREES: Species[] = [
    tree(['maple-globe', 'Kugelahorn', 'Globe maple', "Acer platanoides 'Globosum'", [3, 1], [5, 5], 25, '#557a35', 'sun'], {cell: 'maple', from: 0.42, cover: 1.15, rough: 0.05}, {words: 'ahorn kugelbaum', usually: 'ball', bark: BARK.grey}),
    tree(['maple-norway', 'Spitzahorn', 'Norway maple', 'Acer platanoides', [3.5, 1.2], [20, 15], 50, '#54793a', 'sun'], {cell: 'boughmaple', outline: O.egg, from: 0.16, tufts: 50}, {words: 'ahorn', bark: BARK.grey}),
    tree(['maple-japanese', 'Fächerahorn', 'Japanese maple', 'Acer palmatum', [1, 0.8], [4, 4], 30, '#8d3a34', 'half'], {cell: 'palmate', outline: O.umbrella, from: 0.16, tufts: 34, tuft: 0.34, flat: 0.45, stems: 3, apart: 0.5, trunk: 0.02, rise: 0.35, airy: true, up: -0.1}, {words: 'ahorn japanischer schlitzahorn rot', bark: BARK.dark}),
    tree(['amelanchier', 'Felsenbirne', 'Juneberry', 'Amelanchier lamarckii', [1.5, 1], [6, 4.5], 20, '#6f8a45', 'sun'], {cell: 'ovate', outline: O.vase, from: 0.12, tufts: 40, tuft: 0.3, stems: 5, apart: 0.55, trunk: 0.014, rise: 0.9, airy: true, cover: 0.85, bloom: {cell: 'blossom', count: 130, size: 0.1, up: 0.5, along: true, leaves: 0.55}, fruit: {cell: 'berries', count: 60, size: 0.07}}, {words: 'kupferfelsenbirne', usually: 'multi', bark: BARK.grey, bloom: {color: '#f6f3ee', from: 4, to: 5}, fruit: {color: '#4b2a45'}}),
    tree(['birch', 'Hänge-Birke', 'Silver birch', 'Betula pendula', [3, 1.2], [18, 8], 35, '#86a44c', 'sun'], {cell: 'fine', outline: O.egg, from: 0.2, tufts: 46, tuft: 0.28, trunk: 0.011, rise: 1.1, airy: true, leader: true, cover: 0.85, hang: {cell: 'hang', share: 0.62, long: 1.9}, rough: 0.2}, {words: 'sandbirke weißbirke weissbirke', bark: BARK.birch}),
    tree(['hornbeam', 'Hainbuche', 'Hornbeam', 'Carpinus betulus', [2.5, 1], [15, 10], 40, '#5f8238', 'half'], {cell: 'bough', outline: O.cone, from: 0.12, tufts: 52, tuft: 0.3, rise: 0.9}, {words: 'weißbuche weissbuche', bark: BARK.grey, perMetre: [3, 4]}),
    tree(['beech', 'Rotbuche', 'Beech', 'Fagus sylvatica', [2.5, 1], [25, 20], 60, '#557c34', 'half'], {cell: 'bough', outline: O.broad, from: 0.1, tufts: 58, tuft: 0.28, flat: 0.62, rise: 0.6}, {words: 'buche', bark: BARK.grey, perMetre: [3, 4]}),
    tree(['crab-apple', 'Zierapfel', 'Crab apple', 'Malus (Zierformen)', [2.5, 1.2], [5, 4], 20, '#5b7a3a', 'sun'], {cell: 'ovate', outline: O.round, from: 0.3, tufts: 32, bloom: {cell: 'blossom', count: 150, size: 0.12, along: true, leaves: 0.5}, fruit: {count: 110, size: 0.028}}, {words: 'malus apfel', bloom: {color: '#eeb4c4', from: 4, to: 5}, fruit: {color: '#c43a26'}}),
    tree(['apple', 'Apfelbaum', 'Apple tree', 'Malus domestica', [2, 1], [5, 5], 20, '#5d7c3e', 'sun'], {cell: 'ovate', outline: O.broad, from: 0.3, tufts: 32, tuft: 0.33, rise: 0.3, airy: true, bloom: {cell: 'blossom', count: 130, size: 0.1, along: true, leaves: 0.5}, fruit: {count: 62, size: 0.085}}, {words: 'apfel obstbaum obst', bloom: {color: '#f3dfe0', from: 4, to: 5}, fruit: {color: '#c2452c'}}),
    tree(['pear', 'Birnbaum', 'Pear tree', 'Pyrus communis', [2, 1], [8, 5], 25, '#587d37', 'sun'], {cell: 'bough', outline: O.cone, from: 0.22, tufts: 40, tuft: 0.33, rise: 1.1, leader: true, bloom: {cell: 'blossom', count: 140, size: 0.1, along: true, leaves: 0.5}, fruit: {count: 50, size: 0.1}}, {words: 'birne obstbaum obst', bark: BARK.dark, bloom: {color: '#f8f6f0', from: 4, to: 5}, fruit: {color: '#b9ac48'}}),
    tree(['cherry', 'Süßkirsche', 'Sweet cherry', 'Prunus avium', [2.5, 1.2], [8, 7], 25, '#5a7c35', 'sun'], {cell: 'bough', outline: O.round, from: 0.26, tufts: 42, tuft: 0.32, rise: 0.8, twig: 0.8, bloom: {cell: 'blossom', count: 210, size: 0.085, along: true, leaves: 0.35}, fruit: {cell: 'berries', count: 70, size: 0.13}}, {words: 'kirsche kirschbaum suesskirsche obstbaum obst vogelkirsche', bark: '#6d4a41', bloom: {color: '#fbf6f4', from: 4, to: 5}, fruit: {color: '#9a1f27'}}),
    tree(['plum', 'Zwetschge', 'Plum tree', 'Prunus domestica', [2, 1], [5, 4], 20, '#5f7f3d', 'sun'], {cell: 'ovate', outline: O.round, from: 0.28, tufts: 32, rise: 0.7, airy: true, bloom: {cell: 'blossom', count: 130, size: 0.1, along: true, leaves: 0.45}, fruit: {count: 80, size: 0.05}}, {words: 'pflaume zwetsche obstbaum obst', bark: BARK.dark, bloom: {color: '#f8f7f1', from: 4, to: 4}, fruit: {color: '#4a3b6b'}}),
    tree(['cherry-japanese', 'Japanische Blütenkirsche', 'Japanese cherry', "Prunus serrulata 'Kanzan'", [2.5, 1.2], [7, 6], 25, '#64803f', 'sun'], {cell: 'bough', outline: O.vase, from: 0.24, tufts: 40, tuft: 0.32, rise: 1.1, bloom: {cell: 'truss', count: 330, size: 0.085, along: false, leaves: 0.18}}, {words: 'zierkirsche nelkenkirsche kirschblüte sakura', bark: '#6d4a41', bloom: {color: '#eda3bd', from: 4, to: 5}}),
    tree(['magnolia', 'Tulpen-Magnolie', 'Saucer magnolia', 'Magnolia × soulangeana', [1.5, 1], [6, 6], 30, '#5f8440', 'sun'], {cell: 'glossy', outline: O.broad, from: 0.14, tufts: 34, tuft: 0.33, stems: 3, apart: 0.45, trunk: 0.017, rise: 0.8, bloom: {cell: 'magnolia', count: 150, size: 0.04, up: 0.95, leaves: 0.1}}, {words: 'magnolie', bark: BARK.grey, bloom: {color: '#eccbd6', from: 4, to: 5}}),
    tree(['sweetgum', 'Amberbaum', 'Sweetgum', 'Liquidambar styraciflua', [3, 1], [15, 8], 40, '#5f8a3c', 'sun'], {cell: 'boughmaple', outline: O.cone, from: 0.14, tufts: 50, tuft: 0.3, leader: true, rise: 0.8}, {words: 'liquidambar', bark: BARK.dark}),
    tree(['rowan', 'Eberesche', 'Rowan', 'Sorbus aucuparia', [2.5, 1], [9, 5], 25, '#5d8143', 'sun'], {cell: 'pinnate', outline: O.egg, from: 0.24, tufts: 36, tuft: 0.34, rise: 1, airy: true, bloom: {cell: 'umbel', count: 70, size: 0.07, leaves: 0.9}, fruit: {cell: 'berries', count: 64, size: 0.17}}, {words: 'vogelbeere', bark: BARK.grey, bloom: {color: '#f4f1e4', from: 5, to: 6}, fruit: {color: '#d9481f'}}),
    tree(['lime', 'Winterlinde', 'Small-leaved lime', 'Tilia cordata', [3.5, 1.2], [25, 15], 60, '#5a8137', 'sun'], {cell: 'boughround', outline: O.egg, from: 0.12, tufts: 58, tuft: 0.27, rise: 0.5}, {words: 'linde', bark: BARK.dark}),
    tree(['walnut', 'Walnuss', 'Walnut', 'Juglans regia', [2.5, 1], [18, 13], 45, '#6c8a42', 'sun'], {cell: 'pinnate', outline: O.round, from: 0.18, tufts: 44, tuft: 0.33, rise: 0.5, airy: true}, {words: 'nussbaum walnuß', bark: BARK.grey}),
    tree(['willow-weeping', 'Trauerweide', 'Weeping willow', "Salix alba 'Tristis'", [2.5, 1.5], [15, 13], 30, '#96a957', 'sun'], {cell: 'narrow', outline: O.umbrella, from: 0.3, tufts: 46, tuft: 0.3, rise: 0.9, cover: 1.1, hang: {cell: 'hangnarrow', share: 0.72, long: 3.4}, rough: 0.16}, {words: 'weide hängeweide', bark: BARK.oak}),
    tree(['plane-roof', 'Dachplatane', 'Roof plane tree', 'Platanus × hispanica', [3.5, 2.5], [4, 5], 15, '#6a8a40', 'sun'], {cell: 'maple', from: 0.62, cover: 1}, {words: 'platane schattenbaum spalier', usually: 'roof', bark: '#a39c84'}),
    tree(['oak', 'Stieleiche', 'English oak', 'Quercus robur', [3, 1], [25, 18], 80, '#54723a', 'sun'], {cell: 'oak', outline: O.broad, from: 0.16, tufts: 54, tuft: 0.27, rise: 0.25, rough: 0.2, trunk: 0.021}, {words: 'eiche'}),
    tree(['maple-field', 'Feldahorn', 'Field maple', 'Acer campestre', [2, 0.8], [12, 9], 40, '#6d8f3c', 'sun'], {cell: 'boughmaple', outline: O.round, from: 0.14, tufts: 46, tuft: 0.3}, {words: 'ahorn maßholder', bark: BARK.grey, perMetre: [3, 4]}),
    tree(['hawthorn', 'Weißdorn', 'Hawthorn', 'Crataegus monogyna', [1.5, 0.7], [6, 5], 30, '#587f3a', 'sun'], {cell: 'bough', outline: O.round, from: 0.12, tufts: 40, tuft: 0.3, rough: 0.18, bloom: {cell: 'blossom', count: 170, size: 0.09, leaves: 0.7}, fruit: {cell: 'berries', count: 80, size: 0.05}}, {words: 'dorn vogelschutz', bark: BARK.grey, perMetre: [3, 4], bloom: {color: '#f4f2ea', from: 5, to: 6}, fruit: {color: '#a92a26'}}),
];

const conifer = (r: Row, c: Partial<ConiferShape>, more?: Partial<Species>): Species => row('garden-conifer', r, {conifer: {cell: 'spruce', from: 0.03, whorls: 34, boughs: 9.5, droop: 0.22, ...c}}, {bark: BARK.oak, evergreen: true, ...more});
const close = (r: Row, s: SkinShape, more?: Partial<Species>): Species => row('garden-conifer', r, {skin: {needles: true, ...s}}, {bark: BARK.oak, evergreen: true, ...more});
const CONIFERS: Species[] = [
    row('garden-conifer', ['pine-scots', 'Waldkiefer', 'Scots pine', 'Pinus sylvestris', [1.5, 1], [18, 7], 50, '#56734c', 'sun'], {crown: {cell: 'pine', outline: O.umbrella, from: 0.48, tufts: 26, tuft: 0.4, flat: 0.5, rise: 0.15, rough: 0.28, airy: true, up: 0.5, leader: true, trunk: 0.016, twig: 1, cover: 1.15}}, {words: 'kiefer föhre foehre', bark: BARK.pine, evergreen: true}),
    row('garden-conifer', ['pine-mountain', 'Bergkiefer', 'Mountain pine', 'Pinus mugo', [0.4, 0.5], [2, 3], 30, '#4b6d3b', 'sun'], {crown: {cell: 'pine', outline: O.dome, from: 0.02, tufts: 30, tuft: 0.3, stems: 7, apart: 0.7, trunk: 0.03, up: 0.75, twig: 1, cover: 1.2}}, {words: 'kiefer latsche legföhre', bark: BARK.dark, evergreen: true}),
    conifer(['spruce', 'Gemeine Fichte', 'Norway spruce', 'Picea abies', [1.5, 0.9], [25, 8], 50, '#3f6138', 'sun'], {cell: 'sprucebough', droop: 0.42, taper: 0.78, whorls: 24, boughs: 9, hang: 0.42}, {words: 'fichte rottanne', bark: '#6b4b3a'}),
    close(['spruce-sugarloaf', 'Zuckerhutfichte', 'Dwarf Alberta spruce', "Picea glauca 'Conica'", [0.5, 0.3], [2.5, 1.2], 30, '#5f8a45', 'sun'], {body: 'cone', cell: 'spruce', up: 0.35, loose: 0.3}, {words: 'fichte zwergfichte kegel'}),
    conifer(['fir-nordmann', 'Nordmanntanne', 'Nordmann fir', 'Abies nordmanniana', [1.5, 1], [20, 8], 50, '#35583b', 'half'], {cell: 'firbough', droop: 0.06, taper: 0.74, whorls: 24, boughs: 9, fan: 0.84, hang: 0.26}, {words: 'tanne weihnachtsbaum', bark: BARK.grey}),
    close(['yew-column', 'Säuleneibe', 'Irish yew', "Taxus baccata 'Fastigiata'", [1, 0.3], [4, 1.2], 35, '#33512c', 'half'], {body: 'column', cell: 'firbough', up: 0.6, loose: 0.3}, {words: 'eibe säule', poisonous: true, bark: '#6b4b3a'}),
    row('garden-conifer', ['yew', 'Eibe', 'Yew', 'Taxus baccata', [0.8, 0.5], [10, 7], 80, '#35532c', 'shade'], {crown: {cell: 'firbough', outline: O.cone, from: 0.03, tufts: 44, tuft: 0.32, stems: 4, apart: 0.5, trunk: 0.016, cover: 1.15, up: 0.1}}, {words: 'taxus', bark: '#6b4b3a', evergreen: true, poisonous: true, perMetre: [2, 4]}),
    close(['arborvitae', "Lebensbaum 'Smaragd'", "Arborvitae 'Smaragd'", "Thuja occidentalis 'Smaragd'", [1, 0.3], [5, 1.5], 25, '#4f7a3a', 'sun'], {body: 'column', cell: 'scale', up: 0.7, loose: 0.22}, {words: 'thuja smaragd säule', poisonous: true, perMetre: [2, 3]}),
    close(['cypress', 'Scheinzypresse', 'Lawson cypress', 'Chamaecyparis lawsoniana', [1, 0.4], [8, 3], 30, '#53795c', 'sun'], {body: 'column', cell: 'scale', up: 0.5, loose: 0.42}, {words: 'zypresse', poisonous: true, perMetre: [2, 3]}),
    close(['juniper-column', 'Säulen-Wacholder', 'Column juniper', "Juniperus communis 'Hibernica'", [1, 0.3], [4, 0.9], 30, '#67877a', 'sun'], {body: 'column', cell: 'scale', up: 0.75, loose: 0.3}, {words: 'wacholder säule'}),
    close(['juniper-creeping', 'Kriechwacholder', 'Creeping juniper', 'Juniperus horizontalis', [0.2, 0.5], [0.4, 2.5], 15, '#64857a', 'sun'], {body: 'mat', cell: 'scale', loose: 0.9}, {words: 'wacholder bodendecker'}),
];

const SHRUBS: Species[] = [
    shrub(['hydrangea', 'Bauernhortensie', 'Bigleaf hydrangea', 'Hydrangea macrophylla', [0.5, 0.5], [1.4, 1.4], 8, '#5a863f', 'half'], {cell: 'round', outline: O.dome, tufts: 22, twig: 1, bloom: {cell: 'mophead', count: 40, size: 0.19, round: true, top: true}}, {words: 'hortensie', bloom: {color: '#7f93cf', from: 6, to: 9}, poisonous: true}),
    shrub(['hydrangea-panicle', 'Rispenhortensie', 'Panicle hydrangea', 'Hydrangea paniculata', [0.6, 0.5], [2, 1.8], 10, '#638a42', 'sun'], {cell: 'ovate', outline: O.umbrella, tufts: 22, up: 0.35, bloom: {cell: 'panicle', count: 46, size: 0.17, up: 0.75, top: true}}, {words: 'hortensie', bloom: {color: '#f3f0dc', from: 7, to: 9}, poisonous: true}),
    shrub(['hydrangea-smooth', 'Schneeball-Hortensie', 'Smooth hydrangea', "Hydrangea arborescens 'Annabelle'", [0.5, 0.5], [1.4, 1.5], 8, '#6a9448', 'half'], {cell: 'round', outline: O.dome, tufts: 22, bloom: {cell: 'mophead', count: 22, size: 0.23, round: true, top: true}}, {words: 'hortensie annabelle', bloom: {color: '#eef2e2', from: 6, to: 9}, poisonous: true}),
    shrub(['lilac', 'Flieder', 'Lilac', 'Syringa vulgaris', [0.8, 0.6], [5, 3.5], 20, '#587f3d', 'sun'], {cell: 'round', outline: O.egg, tufts: 30, tuft: 0.36, from: 0.06, up: 0.35, bloom: {cell: 'panicle', count: 95, size: 0.085, up: 0.8}}, {words: 'syringa', bloom: {color: '#a68ac6', from: 5, to: 5}}),
    shrub(['forsythia', 'Forsythie', 'Forsythia', 'Forsythia × intermedia', [0.8, 0.6], [2.8, 2.5], 10, '#6c9140', 'sun'], {cell: 'ovate', outline: O.vase, tufts: 28, tuft: 0.34, stems: 9, apart: 0.9, arch: 1, rise: 1.1, airy: true, up: 0.5, twig: 0.7, bloom: {cell: 'bells', count: 330, size: 0.16, up: 0.9, along: true, leaves: 0.05}}, {words: 'goldflieder goldglöckchen', bloom: {color: '#f2c92c', from: 3, to: 4}}),
    shrub(['rhododendron', 'Rhododendron', 'Rhododendron', 'Rhododendron-Hybriden', [0.5, 0.6], [2.5, 3], 25, '#3f6a35', 'half'], {cell: 'glossy', outline: O.dome, tufts: 30, tuft: 0.34, cover: 1.1, bloom: {cell: 'truss', count: 62, size: 0.07, round: true}}, {words: 'azalee alpenrose', evergreen: true, poisonous: true, bloom: {color: '#c4588f', from: 5, to: 6}}),
    shrub(['cherry-laurel', 'Kirschlorbeer', 'Cherry laurel', 'Prunus laurocerasus', [0.8, 0.5], [3, 3], 15, '#467a32', 'half'], {cell: 'glossy', tufts: 28, tuft: 0.36, cover: 1.15, up: 0.45, bloom: {cell: 'spikes', count: 60, size: 0.05, up: 0.9}}, {words: 'lorbeerkirsche', evergreen: true, poisonous: true, perMetre: [2, 4], bloom: {color: '#f4f1e4', from: 4, to: 5}}),
    shrub(['buddleja', 'Sommerflieder', 'Butterfly bush', 'Buddleja davidii', [0.6, 0.5], [3, 2.5], 8, '#7f9a72', 'sun'], {cell: 'narrow', outline: O.vase, tufts: 26, tuft: 0.34, stems: 8, apart: 0.9, arch: 0.8, rise: 1.1, airy: true, up: 0.3, twig: 0.75, bloom: {cell: 'wisteria', count: 48, size: 0.12, up: 0.7}}, {words: 'schmetterlingsflieder schmetterlingsstrauch', bloom: {color: '#7e5bb0', from: 7, to: 9}}),
    shrub(['spirea', 'Spierstrauch', 'Spirea', 'Spiraea japonica', [0.4, 0.4], [1, 1.2], 6, '#7a9a45', 'sun'], {cell: 'tiny', outline: O.dome, tufts: 20, up: 0.5, bloom: {cell: 'umbel', count: 46, size: 0.12, top: true}}, {words: 'spiere spiräe', bloom: {color: '#d77a9d', from: 6, to: 8}}),
    shrub(['weigela', 'Weigelie', 'Weigela', 'Weigela florida', [0.6, 0.5], [2.5, 2.2], 10, '#62853f', 'sun'], {cell: 'ovate', outline: O.bush, tufts: 26, arch: 0.6, up: 0.1, twig: 0.75, bloom: {cell: 'bells', count: 130, size: 0.12, up: 0.3, along: true}}, {words: 'weigela', bloom: {color: '#d0587e', from: 5, to: 7}}),
    shrub(['dogwood-red', 'Roter Hartriegel', 'Red-barked dogwood', "Cornus alba 'Sibirica'", [0.8, 0.6], [3, 3], 10, '#6b9046', 'sun'], {cell: 'ovate', outline: O.umbrella, tufts: 26, tuft: 0.36, stems: 12, apart: 0.9, trunk: 0.013, airy: true, rise: 1.2, up: 0.3, from: 0.12}, {words: 'hartriegel purpurhartriegel', bark: BARK.red}),
    shrub(['hazel', 'Haselnuss', 'Hazel', 'Corylus avellana', [1, 0.8], [5, 4.5], 15, '#64893f', 'half'], {cell: 'round', outline: O.umbrella, tufts: 32, tuft: 0.33, stems: 9, apart: 0.7, trunk: 0.014, rise: 1.1, from: 0.08}, {words: 'hasel nuss'}),
    shrub(['elder', 'Schwarzer Holunder', 'Elder', 'Sambucus nigra', [1, 0.8], [6, 5], 15, '#587f3f', 'sun'], {cell: 'pinnate', outline: O.umbrella, tufts: 32, tuft: 0.34, stems: 5, apart: 0.6, trunk: 0.016, from: 0.1, arch: 0.5, bloom: {cell: 'umbel', count: 72, size: 0.085, top: true}, fruit: {cell: 'berries', count: 54, size: 0.17}}, {words: 'holunder holler flieder', bark: BARK.grey, bloom: {color: '#f5f0d6', from: 5, to: 7}, fruit: {color: '#29202e'}}),
    shrub(['cornelian', 'Kornelkirsche', 'Cornelian cherry', 'Cornus mas', [1, 0.8], [5, 4], 20, '#638742', 'sun'], {cell: 'ovate', outline: O.bush, tufts: 32, tuft: 0.33, stems: 4, apart: 0.55, trunk: 0.016, from: 0.1, fruit: {count: 90, size: 0.022}}, {words: 'dirndl herlitze', fruit: {color: '#b01f22'}}),
    shrub(['rose-shrub', 'Strauchrose', 'Shrub rose', 'Rosa (Strauchrosen)', [0.5, 0.4], [1.6, 1.3], 5, '#4f7a3c', 'sun'], {cell: 'ovate', outline: O.bush, tufts: 20, arch: 0.7, airy: true, cover: 0.9, bloom: {cell: 'rose', count: 52, size: 0.066}}, {words: 'rose', bark: '#5f7143', bloom: {color: '#dc8fa4', from: 6, to: 9}}),
    shrub(['rose-bed', 'Beetrose', 'Bed rose', 'Rosa (Beetrosen)', [0.4, 0.3], [0.8, 0.6], 3, '#47713a', 'sun'], {cell: 'ovate', outline: O.umbrella, tufts: 14, stems: 5, airy: true, cover: 0.9, up: 0.3, bloom: {cell: 'rose', count: 20, size: 0.14, top: true}}, {words: 'rose', bark: '#5f7143', bloom: {color: '#b52334', from: 6, to: 10}}),
    shrub(['currant', 'Johannisbeere', 'Redcurrant', 'Ribes rubrum', [0.5, 0.4], [1.4, 1.3], 5, '#67893f', 'sun'], {cell: 'maple', outline: O.umbrella, tufts: 20, rise: 1.1, airy: true, fruit: {cell: 'berries', count: 42, size: 0.085}}, {words: 'ribisel beerenstrauch beere obst stachelbeere', fruit: {color: '#c9222a'}}),
    shrub(['raspberry', 'Himbeere', 'Raspberry', 'Rubus idaeus', [0.6, 0.3], [1.7, 0.5], 2, '#6d9148', 'sun'], {cell: 'pinnate', outline: O.column, tufts: 16, tuft: 0.6, stems: 4, apart: 0.5, trunk: 0.006, airy: true, fruit: {cell: 'berries', count: 26, size: 0.045}}, {words: 'beerenstrauch beere obst brombeere', fruit: {color: '#c2304c'}}),
    shrub(['blueberry', 'Heidelbeere', 'Blueberry', 'Vaccinium corymbosum', [0.4, 0.3], [1.6, 1.3], 10, '#608344', 'sun'], {cell: 'tiny', outline: O.bush, tufts: 22, airy: true, up: 0.3, fruit: {cell: 'berries', count: 42, size: 0.06}}, {words: 'blaubeere beerenstrauch beere obst', fruit: {color: '#3c4a86'}}),
    shrub(['box', 'Buchsbaum', 'Box', 'Buxus sempervirens', [0.3, 0.3], [1.5, 1.5], 25, '#476d2f', 'half'], {cell: 'tiny', outline: O.bush, tufts: 30, tuft: 0.3, cover: 2.1, full: 0.85, rough: 0.08, up: 0.3}, {words: 'buchs buxus', evergreen: true, poisonous: true, perMetre: [6, 8]}),
    shrub(['holly', 'Stechpalme', 'Holly', 'Ilex aquifolium', [0.6, 0.4], [5, 3], 35, '#2f5730', 'half'], {cell: 'glossy', outline: O.cone, tufts: 34, tuft: 0.34, stems: 1, trunk: 0.016, cover: 1.15, fruit: {cell: 'berries', count: 60, size: 0.07}}, {words: 'ilex', bark: BARK.grey, evergreen: true, poisonous: true, fruit: {color: '#c41f1f'}}),
    shrub(['photinia', 'Glanzmispel', 'Photinia', "Photinia × fraseri 'Red Robin'", [0.8, 0.5], [3, 2.5], 12, '#8a4a36', 'sun'], {cell: 'glossy', outline: O.bush, tufts: 28, tuft: 0.35, cover: 1.1, up: 0.6, bloom: {cell: 'umbel', count: 46, size: 0.07, top: true}}, {words: 'photinie red robin', evergreen: true, perMetre: [2, 3], bloom: {color: '#f5efe2', from: 5, to: 6}}),
    shrub(['smoke-bush', 'Perückenstrauch', 'Smoke bush', "Cotinus coggygria 'Royal Purple'", [0.8, 0.6], [3.5, 3.5], 15, '#663243', 'sun'], {cell: 'round', outline: O.bush, tufts: 28, tuft: 0.35, bloom: {cell: 'panicle', count: 90, size: 0.15, up: 0.6}}, {words: 'cotinus rot', bloom: {color: '#c79aa0', from: 6, to: 8}}),
    shrub(['spindle', 'Pfaffenhütchen', 'Spindle', 'Euonymus europaeus', [0.8, 0.6], [3.5, 3], 15, '#64883f', 'sun'], {cell: 'ovate', outline: O.bush, tufts: 28, tuft: 0.34, stems: 5, airy: true, fruit: {cell: 'berries', count: 72, size: 0.06}}, {words: 'spindelstrauch euonymus', poisonous: true, fruit: {color: '#d9527e'}}),
    shrub(['privet', 'Liguster', 'Privet', 'Ligustrum vulgare', [0.8, 0.5], [4, 3], 12, '#5d8a3e', 'half'], {cell: 'ovate', outline: O.bush, tufts: 30, tuft: 0.34, bloom: {cell: 'panicle', count: 60, size: 0.05, up: 0.7}}, {words: 'rainweide', perMetre: [4, 5], poisonous: true, bloom: {color: '#f3f1e2', from: 6, to: 7}}),
    shrub(['barberry', 'Berberitze', 'Barberry', "Berberis thunbergii 'Atropurpurea'", [0.4, 0.4], [2, 2], 12, '#7d3a42', 'sun'], {cell: 'tiny', outline: O.bush, tufts: 28, arch: 0.5, cover: 1.3, fruit: {cell: 'berries', count: 40, size: 0.05}}, {words: 'sauerdorn rot', perMetre: [3, 4], fruit: {color: '#c23028'}}),
];

const CLIPPED = new Set(['box', 'yew', 'yew-column', 'holly', 'privet', 'hornbeam', 'beech', 'cherry-laurel', 'arborvitae', 'photinia', 'maple-field', 'pine-mountain', 'cypress', 'hawthorn', 'barberry']);
export const SPECIES: readonly Species[] = [...TREES, ...CONIFERS, ...SHRUBS, ...LOW].map(s => (CLIPPED.has(s.id) ? {...s, clips: true} : s));
const byId = new Map(SPECIES.map(s => [s.id, s]));
export const speciesById = (id: unknown): Species | undefined => (typeof id === 'string' ? byId.get(id) : undefined);
export const speciesOfType = (t: PlantType): Species[] => SPECIES.filter(s => s.type === t);
