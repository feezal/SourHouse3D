// Tiles for floors and walls, and polished stone for worktops.
import type {ParamSpec, Text} from '../../catalog/types.ts';
import {joint, jointColor, num, select, swatch, t, variation, type Params} from '../params.ts';
import type {MaterialDef} from '../types.ts';

const formats: [string, string, string][] = [
    ['rect', 'Rechteckig', 'Rectangular'], ['hexagon', 'Sechseck', 'Hexagon'], ['penny', 'Rund (Penny)', 'Penny round'], ['octagon', 'Achteck mit Einleger', 'Octagon with dot'],
    ['herringbone', 'Fischgrät', 'Herringbone'], ['basket', 'Flechtmuster', 'Basket weave'],
];
const bonds: [string, string, string][] = [
    ['straight', 'Kreuzfuge', 'Straight'], ['half', 'Halbverband', 'Half offset'], ['third', 'Drittelverband', 'Third offset'], ['wild', 'Wilder Verband', 'Random offset'], ['diagonal', 'Diagonal', 'Diagonal'],
];
/** width × height of the piece, format, bond and joints: the same for every kind of tile */
const tileParams = (width: number, height: number, color: string, o: {format?: string; bond?: string; joint?: number; variation?: number} = {}): ParamSpec[] => [
    select('format', t('Form', 'Shape'), o.format ?? 'rect', formats),
    num('width', t('Fliesenbreite', 'Tile width'), width, 0.01, 1.8, 0.005), num('height', t('Fliesenhöhe', 'Tile height'), height, 0.01, 1.8, 0.005),
    select('bond', t('Verlegung', 'Bond'), o.bond ?? 'straight', bonds), joint(o.joint ?? 0.003), jointColor(color), variation(o.variation ?? 0.3),
];
/** another shape than the material's usual one comes in the size it is made in */
const shapeSizes: Record<string, [number, number]> = {hexagon: [0.2, 0.2], penny: [0.025, 0.025], octagon: [0.2, 0.2], herringbone: [0.3, 0.1], basket: [0.2, 0.1]};
const byShape = (usual: string): MaterialDef['defaults'] => p => {
    const s = p.format === usual ? undefined : shapeSizes[String(p.format)];
    const out: Params = {};
    if (s) [out.width, out.height] = s;
    if (p.format === 'penny') out.joint = 0.002;
    return out;
};
const neutral = [
    swatch('Weiß', 'White', '#e9e7e2'), swatch('Creme', 'Cream', '#ddd3c1'), swatch('Beige', 'Beige', '#c6b69d'), swatch('Greige', 'Greige', '#b3a899'), swatch('Hellgrau', 'Light grey', '#bfbebb'),
    swatch('Grau', 'Grey', '#8f8e8b'), swatch('Anthrazit', 'Anthracite', '#4d4d4d'), swatch('Schwarz', 'Black', '#2b2b2c'),
];
const glazes = [
    swatch('Weiß', 'White', '#f1f0ec'), swatch('Creme', 'Cream', '#ece2cc'), swatch('Hellgrau', 'Light grey', '#c9cccb'), swatch('Salbei', 'Sage', '#a3b19a'), swatch('Flaschengrün', 'Bottle green', '#2f5644'),
    swatch('Petrol', 'Petrol', '#2b606b'), swatch('Himmelblau', 'Sky blue', '#a4c1d0'), swatch('Kobaltblau', 'Cobalt blue', '#2d4a80'), swatch('Rosa', 'Pink', '#dcb3aa'), swatch('Senf', 'Mustard', '#c79a3a'), swatch('Schwarz', 'Black', '#2a2b2d'),
];
const marbles = [
    swatch('Carrara', 'Carrara', '#e6e5e2'), swatch('Calacatta', 'Calacatta', '#efece4'), swatch('Botticino', 'Botticino', '#dbccb2'), swatch('Emperador', 'Emperador', '#6c4e3b'), swatch('Verde', 'Verde', '#41584c'), swatch('Nero Marquina', 'Nero Marquina', '#2a2a2c'),
];
type Preset = NonNullable<MaterialDef['presets']>[number];
const size = (id: string, name: Text, width: number, height: number, more: Record<string, number | string> = {}, color?: string): Preset =>
    ({id, name, ...(color ? {color} : {}), params: {width, height, ...more}});

export const tiles: MaterialDef[] = [
    {
        id: 'tiles-porcelain', name: t('Feinsteinzeug', 'Porcelain tiles'), category: 'tiles', uses: ['floor', 'wall', 'outdoor'], keywords: ['fliesen', 'feinsteinzeug', 'bad', 'küche', 'tiles'],
        defaults: byShape('rect'),
        color: '#b3a899', tintable: true, swatches: neutral, roughness: 0.45, relief: 0.002, params: tileParams(0.6, 0.6, '#96948f'),
        presets: [
            size('60x60', t('60 × 60 greige', '60 × 60 greige'), 0.6, 0.6), size('120x60', t('120 × 60 grau, Drittelverband', '120 × 60 grey, third offset'), 1.2, 0.6, {bond: 'third'}, '#8f8e8b'),
            size('30x60', t('60 × 30 anthrazit', '60 × 30 anthracite'), 0.6, 0.3, {bond: 'half', jointColor: '#66645f'}, '#4d4d4d'), size('30x30', t('30 × 30 beige', '30 × 30 beige'), 0.3, 0.3, {joint: 0.004}, '#c6b69d'),
            size('diagonal', t('Diagonal verlegt', 'Laid diagonally'), 0.45, 0.45, {bond: 'diagonal'}, '#c6b69d'),
        ],
    },
    {
        id: 'tiles-ceramic', name: t('Keramikfliesen glasiert', 'Glazed ceramic tiles'), category: 'tiles', uses: ['wall', 'floor'], keywords: ['wandfliesen', 'metro', 'fliesenspiegel', 'bad', 'zellige', 'subway'],
        defaults: byShape('rect'),
        color: '#f1f0ec', tintable: true, swatches: glazes, roughness: 0.16, relief: 0.003, params: tileParams(0.2, 0.1, '#c3c1bc', {bond: 'half', joint: 0.002, variation: 0.2}),
        presets: [
            size('metro', t('Metro weiß', 'White metro'), 0.2, 0.1, {bond: 'half'}), size('metro-green', t('Metro flaschengrün', 'Bottle green metro'), 0.2, 0.1, {bond: 'half', variation: 0.5}, '#2f5644'),
            size('square', t('15 × 15 weiß', '15 × 15 white'), 0.15, 0.15, {bond: 'straight'}), size('large', t('60 × 30 weiß', '60 × 30 white'), 0.6, 0.3, {bond: 'straight'}),
            size('zellige', t('Zellige', 'Zellige'), 0.1, 0.1, {bond: 'straight', variation: 1, joint: 0.001}, '#a3b19a'), size('herringbone', t('Fischgrät weiß', 'White herringbone'), 0.2, 0.05, {format: 'herringbone'}),
        ],
    },
    {
        id: 'tiles-mosaic', name: t('Mosaik', 'Mosaic'), category: 'tiles', uses: ['wall', 'floor', 'outdoor'], keywords: ['mosaik', 'pool', 'penny', 'waben', 'dusche', 'mosaic'],
        color: '#8fb0b8', tintable: true, swatches: glazes, roughness: 0.25, relief: 0.002, params: tileParams(0.025, 0.025, '#efece6', {joint: 0.002, variation: 0.7}),
        presets: [
            size('pool', t('Glasmosaik Pool', 'Glass pool mosaic'), 0.025, 0.025, {}, '#5fa3b5'), size('penny', t('Penny weiß', 'White penny'), 0.022, 0.022, {format: 'penny', jointColor: '#66645f', variation: 0.1}, '#f1f0ec'),
            size('hexagon', t('Waben weiß', 'White honeycomb'), 0.05, 0.05, {format: 'hexagon', jointColor: '#96948f', variation: 0.15}, '#f1f0ec'), size('stone', t('Steinmosaik', 'Stone mosaic'), 0.03, 0.03, {variation: 0.9}, '#a89a86'),
        ],
    },
    {
        id: 'tiles-hexagon', name: t('Sechseckfliesen', 'Hexagon tiles'), category: 'tiles', uses: ['floor', 'wall'], keywords: ['hexagon', 'sechseck', 'waben', 'honeycomb'],
        defaults: byShape('hexagon'),
        color: '#bfbebb', tintable: true, swatches: neutral, roughness: 0.5, relief: 0.002, params: tileParams(0.2, 0.2, '#96948f', {format: 'hexagon', variation: 0.6}),
    },
    {
        id: 'tiles-marble', name: t('Marmorfliesen', 'Marble tiles'), category: 'tiles', uses: ['floor', 'wall'], keywords: ['marmor', 'marble', 'carrara', 'naturstein'],
        defaults: byShape('rect'),
        color: '#e6e5e2', tintable: true, swatches: marbles, roughness: 0.2, relief: 0.001, params: tileParams(0.6, 0.6, '#c3c1bc', {joint: 0.002, variation: 0.4}),
        presets: [
            size('carrara', t('Carrara 60 × 60', 'Carrara 60 × 60'), 0.6, 0.6), size('calacatta', t('Calacatta 120 × 60', 'Calacatta 120 × 60'), 1.2, 0.6, {bond: 'half'}, '#efece4'), size('nero', t('Nero Marquina', 'Nero Marquina'), 0.6, 0.6, {jointColor: '#3a3938'}, '#2a2a2c'),
            size('octagon', t('Achteck mit Einleger', 'Octagon with dot'), 0.2, 0.2, {format: 'octagon'}),
        ],
    },
    {
        id: 'tiles-slate', name: t('Schiefer', 'Slate tiles'), category: 'tiles', uses: ['floor', 'wall', 'outdoor'], keywords: ['schiefer', 'slate', 'naturstein'],
        defaults: byShape('rect'),
        color: '#54585a', tintable: true, roughness: 0.75, relief: 0.004, params: tileParams(0.6, 0.3, '#66645f', {bond: 'half', joint: 0.004, variation: 0.6}),
        swatches: [swatch('Anthrazit', 'Anthracite', '#54585a'), swatch('Schwarz', 'Black', '#34373a'), swatch('Grüngrau', 'Green grey', '#69736a'), swatch('Rost', 'Rusty', '#7a6250')],
    },
    {
        id: 'tiles-travertine', name: t('Travertin', 'Travertine'), category: 'tiles', uses: ['floor', 'wall', 'outdoor'], keywords: ['travertin', 'travertine', 'naturstein', 'kalkstein', 'römischer verband'],
        defaults: byShape('rect'),
        color: '#d3bf9f', tintable: true, roughness: 0.55, relief: 0.002, params: tileParams(0.6, 0.4, '#d6d0c4', {bond: 'half', variation: 0.5}),
        swatches: [swatch('Classic', 'Classic', '#d3bf9f'), swatch('Hell', 'Light', '#e2d6c0'), swatch('Noce', 'Noce', '#a68463'), swatch('Silber', 'Silver', '#b5afa4')],
    },
    {
        id: 'tiles-terrazzo', name: t('Terrazzo', 'Terrazzo'), category: 'tiles', uses: ['floor', 'wall', 'furniture'], keywords: ['terrazzo', 'kunststein', 'chips'],
        defaults: byShape('rect'),
        color: '#dedad1', tintable: true, roughness: 0.3, relief: 0.001,
        swatches: [swatch('Weiß', 'White', '#dedad1'), swatch('Grau', 'Grey', '#a7a6a2'), swatch('Rosé', 'Rosé', '#dcc0b4'), swatch('Salbei', 'Sage', '#b1b9a7'), swatch('Anthrazit', 'Anthracite', '#4a4a4a')],
        params: [num('chip', t('Körnung', 'Chip size'), 0.014, 0.004, 0.05, 0.001), select('mix', t('Steinmischung', 'Chip mix'), 'natural', [['natural', 'Natur', 'Natural'], ['mono', 'Schwarz-weiß', 'Black and white'], ['colourful', 'Bunt', 'Colourful']]), ...tileParams(0.6, 0.6, '#c3c1bc', {joint: 0.002, variation: 0.1})],
    },
    {
        id: 'tiles-concrete', name: t('Fliesen in Betonoptik', 'Concrete-look tiles'), category: 'tiles', uses: ['floor', 'wall', 'outdoor'], keywords: ['betonoptik', 'zementoptik', 'concrete'],
        defaults: byShape('rect'),
        color: '#a3a19c', tintable: true, swatches: neutral, roughness: 0.6, relief: 0.0015, params: tileParams(0.8, 0.8, '#96948f', {variation: 0.4}),
    },
    {
        id: 'tiles-wood', name: t('Fliesen in Holzoptik', 'Wood-look tiles'), category: 'tiles', uses: ['floor', 'wall', 'outdoor'], keywords: ['holzoptik', 'wood look'],
        defaults: byShape('rect'),
        color: '#a58a6b', tintable: true, roughness: 0.55, relief: 0.0015, params: tileParams(1.2, 0.2, '#96948f', {bond: 'wild', joint: 0.002, variation: 0.5}),
        swatches: [swatch('Eiche', 'Oak', '#b08c61'), swatch('Natur', 'Natural', '#a58a6b'), swatch('Hell', 'Light', '#cbb79a'), swatch('Grau', 'Grey', '#938b82'), swatch('Dunkel', 'Dark', '#63493a')],
    },
    {
        id: 'tiles-cement', name: t('Zementfliesen', 'Cement tiles'), category: 'tiles', uses: ['floor', 'wall'], keywords: ['zementfliesen', 'ornament', 'marokkanisch', 'patchwork', 'encaustic'],
        color: '#e4dfd4', tintable: true, roughness: 0.7, relief: 0.001,
        swatches: [swatch('Creme', 'Cream', '#e4dfd4'), swatch('Hellgrau', 'Light grey', '#c9c9c4'), swatch('Rosé', 'Rosé', '#dbc2b6')],
        params: [
            select('motif', t('Ornament', 'Ornament'), 'star', [['star', 'Stern', 'Star'], ['quatrefoil', 'Vierpass', 'Quatrefoil'], ['circles', 'Kreise', 'Circles'], ['cube', 'Diagonal geteilt', 'Half square'], ['petals', 'Blüten', 'Petals'], ['patchwork', 'Patchwork', 'Patchwork']]),
            select('second', t('Ornamentfarbe', 'Ornament colour'), '#4c5c66', [['#4c5c66', 'Graublau', 'Grey blue'], ['#3a3938', 'Anthrazit', 'Anthracite'], ['#8c8a85', 'Grau', 'Grey'], ['#35606b', 'Petrol', 'Petrol'], ['#6d7f66', 'Grün', 'Green'], ['#a45b43', 'Terrakotta', 'Terracotta'], ['#c29a4b', 'Ocker', 'Ochre']]),
            num('width', t('Fliesengröße', 'Tile size'), 0.2, 0.1, 0.4, 0.01), joint(0.0015), jointColor('#c3c1bc'), variation(0.3),
        ],
        presets: ([['star', 'Stern', 'Star'], ['quatrefoil', 'Vierpass', 'Quatrefoil'], ['circles', 'Kreise', 'Circles'], ['petals', 'Blüten', 'Petals'], ['patchwork', 'Patchwork', 'Patchwork']] as const).map(([motif, de, en]) => ({id: motif, name: t(de, en), params: {motif}})),
    },
    {
        id: 'terracotta', name: t('Terrakotta', 'Terracotta tiles'), category: 'tiles', uses: ['floor', 'outdoor'], keywords: ['terrakotta', 'cotto', 'mediterran', 'terracotta'],
        defaults: byShape('rect'),
        color: '#b5714e', tintable: true, roughness: 0.8, relief: 0.003, params: tileParams(0.3, 0.3, '#d6d0c4', {joint: 0.008, variation: 0.7}),
        swatches: [swatch('Cotto', 'Cotto', '#b5714e'), swatch('Hell', 'Light', '#cd9870'), swatch('Dunkel', 'Dark', '#8a4f37')],
    },
    {
        id: 'marble', name: t('Marmor', 'Marble'), category: 'stone', uses: ['furniture', 'wall', 'floor'], keywords: ['marmor', 'arbeitsplatte', 'fensterbank', 'marble', 'worktop'],
        color: '#e6e5e2', tintable: true, swatches: marbles, roughness: 0.15,
    },
    {
        id: 'granite', name: t('Granit', 'Granite'), category: 'stone', uses: ['furniture', 'floor', 'outdoor'], keywords: ['granit', 'arbeitsplatte', 'quarz', 'granite', 'quartz', 'worktop'],
        color: '#8b8885', tintable: true, roughness: 0.22, params: [num('grain', t('Körnung', 'Grain'), 0.004, 0.0015, 0.012, 0.0005)],
        swatches: [swatch('Grau', 'Grey', '#8b8885'), swatch('Hell', 'Light', '#c4c0ba'), swatch('Schwarz', 'Black', '#2f3031'), swatch('Rot', 'Red', '#8a5a4e'), swatch('Beige', 'Beige', '#bba88c')],
    },
];
