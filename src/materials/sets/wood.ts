// Wood: floors, boards and what furniture is made of. The grain runs along u.
import {bool, joint, num, select, swatch, t, variation} from '../params.ts';
import type {ParamSpec} from '../../catalog/types.ts';
import type {MaterialDef} from '../types.ts';

export interface Species {
    de: string;
    en: string;
    /** the average colour, oiled or lacquered */
    color: string;
    /** the darker late wood and pores */
    dark: string;
    /** how the grain looks: strength of the lines, share of cathedral figure, pores, knots, difference between two boards */
    grain: number; figure: number; pores: number; knots: number; spread: number;
}
export const species: Record<string, Species> = {
    oak: {de: 'Eiche', en: 'Oak', color: '#b98f5f', dark: '#80592f', grain: 0.55, figure: 0.55, pores: 0.8, knots: 0.07, spread: 0.5},
    'oak-smoked': {de: 'Räuchereiche', en: 'Smoked oak', color: '#6d4c33', dark: '#3b2618', grain: 0.55, figure: 0.55, pores: 0.8, knots: 0.07, spread: 0.55},
    'oak-white': {de: 'Eiche weiß geölt', en: 'White-oiled oak', color: '#cdb491', dark: '#a28560', grain: 0.45, figure: 0.55, pores: 0.6, knots: 0.07, spread: 0.4},
    grey: {de: 'Vergraut', en: 'Weathered grey', color: '#9c948a', dark: '#6a635b', grain: 0.6, figure: 0.5, pores: 0.7, knots: 0.07, spread: 0.5},
    ash: {de: 'Esche', en: 'Ash', color: '#d3b88f', dark: '#a68355', grain: 0.6, figure: 0.7, pores: 0.6, knots: 0.03, spread: 0.35},
    beech: {de: 'Buche', en: 'Beech', color: '#cd9f74', dark: '#a87549', grain: 0.2, figure: 0.2, pores: 0.9, knots: 0, spread: 0.3},
    birch: {de: 'Birke', en: 'Birch', color: '#dfc79f', dark: '#bd9b6a', grain: 0.22, figure: 0.4, pores: 0.15, knots: 0.03, spread: 0.25},
    maple: {de: 'Ahorn', en: 'Maple', color: '#dcc19b', dark: '#bb9767', grain: 0.2, figure: 0.4, pores: 0.12, knots: 0.03, spread: 0.3},
    cherry: {de: 'Kirsche', en: 'Cherry', color: '#ad6f45', dark: '#7e4526', grain: 0.3, figure: 0.5, pores: 0.2, knots: 0.03, spread: 0.35},
    walnut: {de: 'Nussbaum', en: 'Walnut', color: '#75523a', dark: '#3f2819', grain: 0.6, figure: 0.55, pores: 0.6, knots: 0.06, spread: 0.6},
    pine: {de: 'Kiefer', en: 'Pine', color: '#d3a267', dark: '#a86a33', grain: 0.55, figure: 0.65, pores: 0, knots: 0.28, spread: 0.3},
    spruce: {de: 'Fichte', en: 'Spruce', color: '#dcb981', dark: '#b7834a', grain: 0.45, figure: 0.55, pores: 0, knots: 0.38, spread: 0.25},
    larch: {de: 'Lärche', en: 'Larch', color: '#b97f4e', dark: '#824823', grain: 0.65, figure: 0.6, pores: 0, knots: 0.3, spread: 0.45},
    douglas: {de: 'Douglasie', en: 'Douglas fir', color: '#c48b5c', dark: '#90552e', grain: 0.6, figure: 0.55, pores: 0, knots: 0.28, spread: 0.4},
    teak: {de: 'Teak', en: 'Teak', color: '#a4723f', dark: '#694020', grain: 0.45, figure: 0.4, pores: 0.5, knots: 0, spread: 0.4},
    bangkirai: {de: 'Bangkirai', en: 'Bangkirai', color: '#8a5836', dark: '#5c351c', grain: 0.3, figure: 0.2, pores: 0.6, knots: 0, spread: 0.45},
};
export const speciesColor = (id: string): string => (species[id] ?? species.oak!).color;
export const speciesParam = (def: string): ParamSpec =>
    select('species', t('Holzart', 'Wood'), def, Object.entries(species).map(([id, s]) => [id, s.de, s.en]));
const woodLook = (def: string): MaterialDef['look'] => f => ({color: f.color ?? speciesColor(String(f.params?.species ?? def))});
/** Wood one makes things of is oiled or matt as a rule; an instrument or a piano stool is varnished until it shines. */
const sheen = select('gloss', t('Glanz', 'Gloss'), 'matt', [['matt', 'Matt', 'Matt'], ['satin', 'Seidenmatt', 'Satin'], ['high', 'Glänzend lackiert', 'Glossy varnish']]);
const SHEEN: Record<string, {roughness: number; coat?: number}> = {satin: {roughness: 0.38}, high: {roughness: 0.2, coat: 0.8}};
/** Stains; the species' own colour is there without a tint. */
const stains = [
    swatch('Weiß lasiert', 'White glaze', '#e2dbce'), swatch('Hell', 'Light', '#cdb08a'), swatch('Honig', 'Honey', '#bd8a4e'), swatch('Cognac', 'Cognac', '#96602f'),
    swatch('Nuss', 'Nut', '#6f4d35'), swatch('Wenge', 'Wenge', '#46342a'), swatch('Grau', 'Grey', '#9a9389'), swatch('Schwarz', 'Black', '#2e2a28'),
];
const bevel = bool('bevel', t('Gefaste Kanten', 'Bevelled edges'), true);
const patterns: [string, string, string][] = [
    ['plank', 'Landhausdiele', 'Wide planks'], ['deck', 'Schiffsboden', "Ship's deck"], ['strip', '3-Stab', 'Three-strip'], ['english', 'Englischer Verband', 'Regular half bond'],
    ['herringbone', 'Fischgrät', 'Herringbone'], ['chevron', 'Französisches Fischgrät', 'Chevron'], ['basket', 'Würfel', 'Basket weave'], ['mosaic', 'Mosaik', 'Mosaic'],
];
/** width and length of one piece when nothing is said */
export const patternSizes: Record<string, [number, number]> = {
    plank: [0.18, 2.2], deck: [0.07, 0.7], strip: [0.065, 0.45], english: [0.07, 0.49], herringbone: [0.09, 0.54], chevron: [0.09, 0.6], basket: [0.07, 0.35], mosaic: [0.022, 0.154],
};

export const wood: MaterialDef[] = [
    {
        id: 'parquet', name: t('Parkett & Dielen', 'Parquet & floorboards'), category: 'wood', uses: ['floor'], keywords: ['parkett', 'dielen', 'holzboden', 'fischgrät', 'eiche', 'landhausdiele', 'parquet', 'floorboards', 'hardwood'],
        color: species.oak!.color, tintable: true, swatches: stains, roughness: 0.55, relief: 0.0015,
        params: [
            speciesParam('oak'), select('pattern', t('Verlegemuster', 'Pattern'), 'plank', patterns),
            num('width', t('Dielenbreite', 'Plank width'), 0.18, 0.02, 0.4, 0.005), num('length', t('Dielenlänge', 'Plank length'), 2.2, 0.1, 4, 0.01),
            bevel, variation(0.5),
        ],
        defaults: p => {
            const [width, length] = patternSizes[String(p.pattern)] ?? patternSizes.plank!;
            return {width, length, bevel: p.pattern !== 'mosaic'};
        },
        look: woodLook('oak'),
        presets: [
            {id: 'oak-plank', name: t('Eiche Landhausdiele', 'Oak planks'), params: {species: 'oak', pattern: 'plank'}},
            {id: 'oak-white-plank', name: t('Eiche weiß geölt', 'White-oiled oak'), params: {species: 'oak-white', pattern: 'plank', width: 0.22}},
            {id: 'oak-herringbone', name: t('Eiche Fischgrät', 'Oak herringbone'), params: {species: 'oak', pattern: 'herringbone'}},
            {id: 'oak-chevron', name: t('Eiche französisches Fischgrät', 'Oak chevron'), params: {species: 'oak-white', pattern: 'chevron'}},
            {id: 'smoked-plank', name: t('Räuchereiche Diele', 'Smoked oak planks'), params: {species: 'oak-smoked', pattern: 'plank'}},
            {id: 'walnut-herringbone', name: t('Nussbaum Fischgrät', 'Walnut herringbone'), params: {species: 'walnut', pattern: 'herringbone'}},
            {id: 'walnut-deck', name: t('Nussbaum Schiffsboden', "Walnut ship's deck"), params: {species: 'walnut', pattern: 'deck'}},
            {id: 'beech-strip', name: t('Buche 3-Stab', 'Beech three-strip'), params: {species: 'beech', pattern: 'strip'}},
            {id: 'maple-strip', name: t('Ahorn 3-Stab', 'Maple three-strip'), params: {species: 'maple', pattern: 'strip'}},
            {id: 'oak-english', name: t('Eiche Englischer Verband', 'Oak half bond'), params: {species: 'oak', pattern: 'english'}},
            {id: 'oak-basket', name: t('Eiche Würfel', 'Oak basket weave'), params: {species: 'oak', pattern: 'basket'}},
            {id: 'oak-mosaic', name: t('Eiche Mosaik', 'Oak mosaic'), params: {species: 'oak', pattern: 'mosaic'}},
            {id: 'pine-plank', name: t('Kiefer Dielen', 'Pine floorboards'), params: {species: 'pine', pattern: 'plank', width: 0.14, length: 3}},
            {id: 'larch-plank', name: t('Lärche Dielen', 'Larch floorboards'), params: {species: 'larch', pattern: 'plank', width: 0.16, length: 3}},
            {id: 'ash-plank', name: t('Esche Landhausdiele', 'Ash planks'), params: {species: 'ash', pattern: 'plank'}},
            {id: 'grey-plank', name: t('Diele vergraut', 'Weathered grey planks'), params: {species: 'grey', pattern: 'plank', width: 0.2}},
        ],
    },
    {
        id: 'laminate', name: t('Laminat', 'Laminate'), category: 'wood', uses: ['floor'], keywords: ['laminat', 'klick', 'laminate'],
        color: species['oak-white']!.color, tintable: true, swatches: stains, roughness: 0.5, relief: 0.0006,
        params: [speciesParam('oak-white'), num('width', t('Dielenbreite', 'Plank width'), 0.193, 0.08, 0.33, 0.001), num('length', t('Dielenlänge', 'Plank length'), 1.28, 0.6, 2.2, 0.01), variation(0.3)],
        look: woodLook('oak-white'),
    },
    {
        id: 'vinyl', name: t('Vinyl-Designboden', 'Vinyl planks'), category: 'wood', uses: ['floor'], keywords: ['vinyl', 'pvc', 'designboden', 'lvt'],
        color: species.grey!.color, tintable: true, swatches: stains, roughness: 0.6, relief: 0.0006,
        params: [speciesParam('grey'), num('width', t('Dielenbreite', 'Plank width'), 0.18, 0.08, 0.33, 0.001), num('length', t('Dielenlänge', 'Plank length'), 1.22, 0.6, 2.2, 0.01), variation(0.3)],
        look: woodLook('grey'),
    },
    {
        id: 'cork', name: t('Kork', 'Cork'), category: 'wood', uses: ['floor', 'wall', 'furniture'], keywords: ['kork', 'cork', 'pinnwand'],
        color: '#c0925f', tintable: true, roughness: 0.85, relief: 0.0006,
        swatches: [swatch('Natur', 'Natural', '#c0925f'), swatch('Hell', 'Light', '#d8bd95'), swatch('Dunkel', 'Dark', '#7a5233')],
        params: [num('grain', t('Korngröße', 'Grain size'), 0.008, 0.003, 0.02, 0.001)],
    },
    {
        id: 'linoleum', name: t('Linoleum', 'Linoleum'), category: 'wood', uses: ['floor'], keywords: ['linoleum', 'pvc', 'marmoriert', 'lino'],
        color: '#a8a698', tintable: true, roughness: 0.6,
        swatches: [swatch('Grau', 'Grey', '#a8a698'), swatch('Beige', 'Beige', '#cbb995'), swatch('Rot', 'Red', '#a34f3f'), swatch('Grün', 'Green', '#7c9273'), swatch('Blau', 'Blue', '#64819a'), swatch('Anthrazit', 'Anthracite', '#4b4b4a')],
    },
    {
        id: 'wood', name: t('Holz', 'Wood'), category: 'wood', uses: ['furniture', 'ceiling', 'wall', 'joinery'], keywords: ['holz', 'massivholz', 'furnier', 'eiche', 'buche', 'veneer', 'solid wood'],
        color: species.oak!.color, tintable: true, swatches: stains, roughness: 0.6, relief: 0.0004,
        params: [speciesParam('oak'), select('cut', t('Aufbau', 'Make-up'), 'veneer', [['veneer', 'Durchgehend', 'Continuous'], ['staves', 'Verleimte Lamellen', 'Glued staves'], ['butcher', 'Kurze Stäbe', 'Butcher block']]), variation(0.4), sheen],
        look: f => ({...woodLook('oak')!(f), ...SHEEN[String(f.params?.gloss)]}),
        presets: Object.entries(species).filter(([id]) => id !== 'bangkirai').map(([id, s]) => ({id, name: t(s.de, s.en), params: {species: id}})).concat([
            {id: 'oak-staves', name: t('Eiche Leimholz', 'Oak glued staves'), params: {species: 'oak', cut: 'staves'} as never},
            {id: 'beech-butcher', name: t('Buche Arbeitsplatte', 'Beech worktop'), params: {species: 'beech', cut: 'butcher'} as never},
        ]),
    },
    {
        id: 'osb', name: t('OSB-Platte', 'OSB'), category: 'wood', uses: ['wall', 'floor', 'furniture'], keywords: ['osb', 'grobspan', 'platte', 'strand board'],
        color: '#c79e62', tintable: true, roughness: 0.85, relief: 0.0006,
    },
    {
        id: 'decking', name: t('Terrassendielen', 'Decking'), category: 'wood', uses: ['outdoor'], keywords: ['terrasse', 'dielen', 'wpc', 'bangkirai', 'lärche', 'deck', 'balkon'],
        color: species.bangkirai!.color, tintable: true, roughness: 0.8, relief: 0.012,
        swatches: [swatch('WPC grau', 'WPC grey', '#85827e'), swatch('WPC anthrazit', 'WPC anthracite', '#4a4846'), swatch('WPC braun', 'WPC brown', '#6b4a37'), swatch('WPC sand', 'WPC sand', '#b9a88f')],
        params: [
            speciesParam('bangkirai'), num('width', t('Dielenbreite', 'Board width'), 0.145, 0.07, 0.25, 0.001), num('length', t('Dielenlänge', 'Board length'), 3, 1, 5, 0.05),
            select('surface', t('Oberfläche', 'Surface'), 'ribbed', [['ribbed', 'Geriffelt', 'Ribbed'], ['smooth', 'Glatt', 'Smooth']]),
            joint(0.006, 0.015), bool('screws', t('Sichtbare Schrauben', 'Visible screws'), true), variation(0.5),
        ],
        look: woodLook('bangkirai'),
        presets: [
            {id: 'bangkirai', name: t('Bangkirai', 'Bangkirai'), params: {species: 'bangkirai'}},
            {id: 'larch', name: t('Lärche glatt', 'Smooth larch'), params: {species: 'larch', surface: 'smooth'}},
            {id: 'weathered', name: t('Vergraut', 'Weathered'), params: {species: 'grey', surface: 'smooth'}},
            {id: 'wpc-grey', name: t('WPC grau', 'WPC grey'), color: '#85827e', params: {screws: false, variation: 0.15}},
        ],
    },
];
