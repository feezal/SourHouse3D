// What goes on walls and ceilings, inside and outside.
import {bool, joint, jointColor, num, select, swatch, t, variation, type Params} from '../params.ts';
import type {MaterialDef} from '../types.ts';
import {speciesColor, speciesParam} from './wood.ts';

const wallColors = [
    swatch('Reinweiß', 'Pure white', '#f7f7f4'), swatch('Warmweiß', 'Warm white', '#f4f1ea'), swatch('Creme', 'Cream', '#efe6d3'),
    swatch('Sand', 'Sand', '#dccdb2'), swatch('Greige', 'Greige', '#cfc7ba'), swatch('Hellgrau', 'Light grey', '#d5d6d5'),
    swatch('Steingrau', 'Stone grey', '#a5a5a0'), swatch('Anthrazit', 'Anthracite', '#4a4c4f'), swatch('Salbei', 'Sage', '#a9b39b'),
    swatch('Olive', 'Olive', '#7d7f5c'), swatch('Waldgrün', 'Forest green', '#3f5a49'), swatch('Nebelblau', 'Misty blue', '#a9bcc8'),
    swatch('Petrol', 'Petrol', '#2f5d68'), swatch('Nachtblau', 'Midnight blue', '#2c3a52'), swatch('Altrosa', 'Dusky pink', '#cfa59b'),
    swatch('Terrakotta', 'Terracotta', '#b8694c'), swatch('Ocker', 'Ochre', '#c99a45'), swatch('Bordeaux', 'Burgundy', '#6f2f37'),
];
const facadeColors = [
    swatch('Weiß', 'White', '#f2efe8'), swatch('Creme', 'Cream', '#eee3cb'), swatch('Sandgelb', 'Sand yellow', '#e3cd9b'),
    swatch('Hellgrau', 'Light grey', '#d3d3d0'), swatch('Grau', 'Grey', '#a3a4a2'), swatch('Anthrazit', 'Anthracite', '#4c4e51'),
    swatch('Terrakotta', 'Terracotta', '#c98a68'), swatch('Schwedenrot', 'Falu red', '#8c3a2e'), swatch('Salbei', 'Sage', '#b4bba2'),
    swatch('Graublau', 'Grey blue', '#a0b0ba'),
];
const brickColors = [
    swatch('Ziegelrot', 'Brick red', '#9c5140'), swatch('Rotbunt', 'Red blend', '#8a4a3d'), swatch('Braun', 'Brown', '#74503e'),
    swatch('Gelb', 'Yellow', '#c7a56d'), swatch('Sand', 'Sand', '#c9b699'), swatch('Grau', 'Grey', '#8d8985'),
    swatch('Anthrazit', 'Anthracite', '#4a4745'), swatch('Weiß geschlämmt', 'Whitewashed', '#e4dfd5'),
];
const brickParams = (jointDefault: string) => [
    select('format', t('Format', 'Format'), 'nf', [
        ['df', 'Dünnformat DF (24 × 5,2 cm)', 'Thin DF (240 × 52 mm)'], ['nf', 'Normalformat NF (24 × 7,1 cm)', 'Normal NF (240 × 71 mm)'],
        ['2df', '2DF (24 × 11,3 cm)', '2DF (240 × 113 mm)'], ['long', 'Langformat (49 × 4 cm)', 'Long (490 × 40 mm)'],
    ]),
    select('bond', t('Verband', 'Bond'), 'stretcher', [
        ['stretcher', 'Läuferverband', 'Stretcher'], ['third', 'Schleppender Verband', 'Third offset'], ['wild', 'Wilder Verband', 'Random'],
        ['block', 'Blockverband', 'English'], ['flemish', 'Gotischer Verband', 'Flemish'], ['stack', 'Stapelverband', 'Stack'],
    ]),
    joint(0.011), jointColor(jointDefault), variation(0.5),
];

export const walls: MaterialDef[] = [
    {
        id: 'paint', name: t('Wandfarbe', 'Paint'), category: 'paint', uses: ['wall', 'ceiling', 'furniture'], keywords: ['farbe', 'anstrich', 'glatt', 'smooth', 'colour'],
        color: '#f4f1ea', tintable: true, swatches: wallColors, roughness: 0.92,
    },
    {
        id: 'plaster', name: t('Putz', 'Plaster'), category: 'plaster', uses: ['facade', 'wall', 'ceiling'], keywords: ['putz', 'fassade', 'render', 'stucco', 'kratzputz', 'reibeputz'],
        color: '#f2efe8', tintable: true, swatches: facadeColors, roughness: 0.95, relief: 0.003,
        params: [
            select('structure', t('Struktur', 'Structure'), 'scraped', [
                ['fine', 'Feinputz', 'Fine'], ['scraped', 'Kratzputz', 'Scraped'], ['grooved', 'Rillenputz', 'Grooved'],
                ['rough', 'Rauputz', 'Rough cast'], ['trowel', 'Spachteltechnik', 'Trowelled'],
            ]),
            num('grain', t('Korn', 'Grain'), 0.003, 0.001, 0.008, 0.0005),
        ],
        presets: [
            {id: 'fine', name: t('Feinputz', 'Fine plaster'), params: {structure: 'fine', grain: 0.0015}},
            {id: 'scraped', name: t('Kratzputz', 'Scraped render'), params: {structure: 'scraped', grain: 0.003}},
            {id: 'grooved', name: t('Rillenputz', 'Grooved render'), params: {structure: 'grooved', grain: 0.004}},
            {id: 'rough', name: t('Rauputz', 'Rough cast'), params: {structure: 'rough', grain: 0.006}},
            {id: 'trowel', name: t('Spachteltechnik', 'Trowelled plaster'), color: '#d8d2c6', params: {structure: 'trowel'}},
        ],
    },
    {
        id: 'clay-plaster', name: t('Lehmputz', 'Clay plaster'), category: 'plaster', uses: ['wall', 'ceiling'], keywords: ['lehm', 'öko', 'clay', 'loam'],
        color: '#c4ab8a', tintable: true, roughness: 0.97, relief: 0.0015,
        swatches: [swatch('Lehmbraun', 'Loam', '#b0906b'), swatch('Sandstein', 'Sandstone', '#c4ab8a'), swatch('Weißer Lehm', 'White clay', '#e2d8c6'),
            swatch('Terrakotta', 'Terracotta', '#b97a58'), swatch('Schiefergrau', 'Slate', '#8d8a83')],
        params: [bool('straw', t('Strohfasern', 'Straw fibres'), true)],
    },
    {
        id: 'wallpaper-woodchip', name: t('Raufaser', 'Woodchip wallpaper'), category: 'wallpaper', uses: ['wall', 'ceiling'], keywords: ['raufaser', 'tapete', 'wallpaper', 'ingrain'],
        color: '#f3f1ec', tintable: true, swatches: wallColors, roughness: 0.95, relief: 0.0015,
        params: [select('coarseness', t('Körnung', 'Coarseness'), 'medium', [['fine', 'Fein', 'Fine'], ['medium', 'Mittel', 'Medium'], ['coarse', 'Grob', 'Coarse']])],
    },
    {
        id: 'wallpaper-stripes', name: t('Streifentapete', 'Striped wallpaper'), category: 'wallpaper', uses: ['wall'], keywords: ['tapete', 'streifen', 'stripes'],
        color: '#cfd6d2', tintable: true, swatches: wallColors, roughness: 0.85,
        params: [
            num('width', t('Streifenbreite', 'Stripe width'), 0.09, 0.01, 0.5, 0.005),
            select('style', t('Art', 'Style'), 'even', [['even', 'Gleich breit', 'Even'], ['fine', 'Mit feinen Linien', 'With fine lines'], ['tone', 'Ton in Ton', 'Tone on tone']]),
            select('second', t('Zweite Farbe', 'Second colour'), '#f4f1ea', [['#f4f1ea', 'Warmweiß', 'Warm white'], ['#ffffff', 'Weiß', 'White'], ['#d8c9a8', 'Sand', 'Sand'], ['#8f9497', 'Grau', 'Grey'], ['#3c4146', 'Anthrazit', 'Anthracite'], ['#b89a5b', 'Gold', 'Gold']]),
        ],
    },
    {
        id: 'wallpaper-pattern', name: t('Mustertapete', 'Patterned wallpaper'), category: 'wallpaper', uses: ['wall'], keywords: ['tapete', 'muster', 'blätter', 'geometrisch', 'damask', 'pattern'],
        color: '#dfe3dc', tintable: true, swatches: wallColors, roughness: 0.85,
        params: [
            select('motif', t('Motiv', 'Motif'), 'leaves', [
                ['leaves', 'Blätter', 'Leaves'], ['scallop', 'Fächer', 'Scallops'], ['trellis', 'Rauten', 'Trellis'], ['dots', 'Punkte', 'Dots'],
                ['hexagons', 'Waben', 'Honeycomb'], ['stars', 'Sterne', 'Stars'], ['linen', 'Leinenstruktur', 'Linen look'],
            ]),
            num('size', t('Mustergröße', 'Motif size'), 0.16, 0.03, 0.6, 0.01),
            select('second', t('Musterfarbe', 'Motif colour'), '#7f9683', [
                ['#7f9683', 'Salbei', 'Sage'], ['#ffffff', 'Weiß', 'White'], ['#b89a5b', 'Gold', 'Gold'], ['#8f9497', 'Grau', 'Grey'],
                ['#3c4146', 'Anthrazit', 'Anthracite'], ['#4d6f84', 'Blau', 'Blue'], ['#bb7f73', 'Altrosa', 'Dusky pink'],
            ]),
        ],
        presets: [
            {id: 'leaves', name: t('Blätter', 'Leaves'), params: {motif: 'leaves'}},
            {id: 'scallop', name: t('Fächer gold', 'Gold scallops'), color: '#2f4a4d', params: {motif: 'scallop', second: '#b89a5b', size: 0.12}},
            {id: 'trellis', name: t('Rauten', 'Trellis'), color: '#e9e4da', params: {motif: 'trellis', second: '#8f9497'}},
            {id: 'dots', name: t('Punkte', 'Dots'), color: '#f1e2dd', params: {motif: 'dots', second: '#ffffff', size: 0.07}},
            {id: 'stars', name: t('Sterne', 'Stars'), color: '#d3dde4', params: {motif: 'stars', second: '#ffffff', size: 0.12}},
        ],
    },
    {
        id: 'brick', name: t('Ziegelmauerwerk', 'Brickwork'), category: 'brick', uses: ['facade', 'wall', 'outdoor'], keywords: ['ziegel', 'backstein', 'mauer', 'brick', 'handstrich'],
        color: '#9c5140', tintable: true, swatches: brickColors, roughness: 0.93, relief: 0.008, params: brickParams('#96948f'),
        presets: [
            {id: 'red', name: t('Ziegel rot', 'Red brick'), color: '#9c5140'},
            {id: 'red-blend', name: t('Handstrich rotbunt', 'Handmade red blend'), color: '#8a4a3d', params: {bond: 'wild', variation: 0.9}},
            {id: 'white', name: t('Weiß geschlämmt', 'Whitewashed'), color: '#e4dfd5', params: {jointColor: '#c3c1bc', variation: 0.3}},
            {id: 'yellow', name: t('Ziegel gelb', 'Yellow brick'), color: '#c7a56d', params: {jointColor: '#d6d0c4'}},
        ],
    },
    {
        id: 'clinker', name: t('Klinker', 'Clinker'), category: 'brick', uses: ['facade', 'wall', 'outdoor'], keywords: ['klinker', 'verblender', 'riemchen', 'clinker'],
        color: '#6f3f36', tintable: true, swatches: brickColors, roughness: 0.65, relief: 0.007, params: brickParams('#66645f'),
        presets: [
            {id: 'red-blue', name: t('Klinker blaurot', 'Blue-red clinker'), color: '#6f3f36', params: {variation: 0.8, bond: 'wild'}},
            {id: 'anthracite', name: t('Klinker anthrazit', 'Anthracite clinker'), color: '#4a4745', params: {jointColor: '#3a3938', bond: 'wild'}},
            {id: 'grey-long', name: t('Langformat grau', 'Grey long format'), color: '#8d8985', params: {format: 'long', bond: 'wild', jointColor: '#96948f'}},
        ],
    },
    {
        id: 'stone-wall', name: t('Natursteinmauer', 'Natural stone wall'), category: 'stone', uses: ['facade', 'wall', 'outdoor'], keywords: ['naturstein', 'bruchstein', 'trockenmauer', 'riemchen', 'stone', 'sockel'],
        color: '#a49a88', tintable: true, roughness: 0.92, relief: 0.02,
        swatches: [swatch('Sandstein', 'Sandstone', '#c0a67e'), swatch('Kalkstein', 'Limestone', '#cfc6b2'), swatch('Muschelkalk', 'Shell limestone', '#a49a88'),
            swatch('Granit', 'Granite', '#928f8b'), swatch('Schiefer', 'Slate', '#5b5e60'), swatch('Buntsandstein', 'Red sandstone', '#a6705a')],
        params: [
            select('style', t('Mauerwerk', 'Masonry'), 'layered', [['layered', 'Schichtenmauerwerk', 'Coursed'], ['rubble', 'Bruchstein', 'Rubble'], ['slips', 'Schmale Riemchen', 'Narrow slips']]),
            num('size', t('Steinhöhe', 'Stone height'), 0.18, 0.03, 0.4, 0.01), joint(0.012, 0.04), jointColor('#96948f'), variation(0.6),
        ],
        defaults: (p): Params => (p.style === 'slips' ? {size: 0.05, joint: 0.002} : {}),
        presets: [
            {id: 'layered', name: t('Schichtenmauerwerk', 'Coursed stone'), params: {style: 'layered'}},
            {id: 'rubble', name: t('Bruchsteinmauer', 'Rubble wall'), color: '#928f8b', params: {style: 'rubble', size: 0.24}},
            {id: 'slips', name: t('Steinriemchen', 'Stone slips'), color: '#8d857a', params: {style: 'slips', size: 0.05, joint: 0.002, jointColor: '#3a3938'}},
        ],
    },
    {
        id: 'concrete', name: t('Beton glatt', 'Smooth concrete'), category: 'concrete', uses: ['wall', 'floor', 'ceiling', 'outdoor', 'furniture'], keywords: ['beton', 'estrich', 'mikrozement', 'beton ciré', 'screed', 'microcement'],
        color: '#b3b1ad', tintable: true, roughness: 0.7, relief: 0.0006,
        swatches: [swatch('Betongrau', 'Concrete grey', '#b3b1ad'), swatch('Hell', 'Light', '#cfcdc8'), swatch('Warmgrau', 'Warm grey', '#a89f94'), swatch('Dunkel', 'Dark', '#75746f'), swatch('Anthrazit', 'Anthracite', '#4b4b4a')],
        params: [variation(0.5)],
    },
    {
        id: 'concrete-exposed', name: t('Sichtbeton', 'Exposed concrete'), category: 'concrete', uses: ['wall', 'ceiling', 'facade', 'outdoor'], keywords: ['beton', 'sichtbeton', 'schalung', 'formwork'],
        color: '#adaba6', tintable: true, roughness: 0.82, relief: 0.004,
        params: [
            select('formwork', t('Schalung', 'Formwork'), 'panels', [['panels', 'Tafeln mit Ankerlöchern', 'Panels with tie holes'], ['boards', 'Bretterschalung', 'Boards']]),
            num('width', t('Tafel-/Brettbreite', 'Panel / board width'), 1.25, 0.08, 2.5, 0.01), num('height', t('Tafelhöhe', 'Panel height'), 1.25, 0.5, 2.7, 0.05), variation(0.5),
        ],
        defaults: (p): Params => (p.formwork === 'boards' ? {width: 0.12} : {}),
        presets: [
            {id: 'panels', name: t('Sichtbeton-Tafeln', 'Concrete panels'), params: {formwork: 'panels'}},
            {id: 'boards', name: t('Bretterschalung', 'Board-formed concrete'), params: {formwork: 'boards', width: 0.12}},
        ],
    },
    {
        id: 'wood-panelling', name: t('Holzvertäfelung', 'Wood panelling'), category: 'wood', uses: ['wall', 'ceiling'], keywords: ['profilholz', 'nut und feder', 'täfelung', 'akustikpaneel', 'lamellen', 'panelling', 'slats'],
        color: speciesColor('spruce'), tintable: true, roughness: 0.7, relief: 0.008,
        params: [
            select('style', t('Art', 'Style'), 'tongue', [['tongue', 'Nut und Feder', 'Tongue and groove'], ['slats', 'Akustiklamellen', 'Acoustic slats'], ['smooth', 'Glatte Bretter', 'Flush boards']]),
            speciesParam('spruce'), num('width', t('Brettbreite', 'Board width'), 0.096, 0.015, 0.3, 0.001),
            select('direction', t('Richtung', 'Direction'), 'vertical', [['vertical', 'Senkrecht', 'Vertical'], ['horizontal', 'Waagrecht', 'Horizontal']]), variation(0.4),
        ],
        defaults: (p): Params => (p.style === 'slats' ? {width: 0.027, species: 'oak'} : {}),
        look: f => ({color: f.color ?? speciesColor(String(f.params?.species ?? (f.params?.style === 'slats' ? 'oak' : 'spruce')))}),
        presets: [
            {id: 'spruce', name: t('Fichte Profilholz', 'Spruce panelling'), params: {style: 'tongue', species: 'spruce'}},
            {id: 'white', name: t('Weiß lasiert', 'White glazed'), color: '#e9e4da', params: {style: 'tongue', species: 'spruce', variation: 0.2}},
            {id: 'slats-oak', name: t('Akustikpaneel Eiche', 'Oak acoustic slats'), params: {style: 'slats', species: 'oak', width: 0.027}},
            {id: 'slats-walnut', name: t('Akustikpaneel Nussbaum', 'Walnut acoustic slats'), params: {style: 'slats', species: 'walnut', width: 0.027}},
        ],
    },
    {
        id: 'wood-cladding', name: t('Holzfassade', 'Wood cladding'), category: 'wood', uses: ['facade', 'outdoor'], keywords: ['holzfassade', 'schalung', 'rhombus', 'lärche', 'stülpschalung', 'cladding', 'gartenhaus'],
        color: speciesColor('larch'), tintable: true, roughness: 0.82, relief: 0.018,
        swatches: [swatch('Schwedenrot', 'Falu red', '#8c3a2e'), swatch('Weiß', 'White', '#e8e5de'), swatch('Grau', 'Grey', '#8f908d'), swatch('Anthrazit', 'Anthracite', '#46484a'), swatch('Schwarz', 'Black', '#2c2b2a')],
        params: [
            select('style', t('Art', 'Style'), 'rhombus', [['rhombus', 'Rhombusleisten', 'Rhombus battens'], ['lap', 'Stülpschalung', 'Lap siding'], ['board-batten', 'Boden-Deckel-Schalung', 'Board and batten'], ['tongue', 'Nut und Feder', 'Tongue and groove']]),
            speciesParam('larch'), num('width', t('Brettbreite', 'Board width'), 0.07, 0.03, 0.3, 0.001),
            select('direction', t('Richtung', 'Direction'), 'horizontal', [['horizontal', 'Waagrecht', 'Horizontal'], ['vertical', 'Senkrecht', 'Vertical']]), variation(0.5),
        ],
        defaults: (p): Params => (p.style === 'board-batten' ? {width: 0.2, direction: 'vertical'} : p.style === 'lap' ? {width: 0.16} : p.style === 'tongue' ? {width: 0.135} : {}),
        look: f => ({color: f.color ?? speciesColor(String(f.params?.species ?? 'larch'))}),
        presets: [
            {id: 'larch-rhombus', name: t('Rhombus Lärche', 'Larch rhombus'), params: {style: 'rhombus', species: 'larch'}},
            {id: 'weathered', name: t('Lärche vergraut', 'Weathered larch'), params: {style: 'rhombus', species: 'grey'}},
            {id: 'sweden', name: t('Schwedenrot', 'Falu red'), color: '#8c3a2e', params: {style: 'board-batten', species: 'spruce', variation: 0.25}},
            {id: 'lap-white', name: t('Stülpschalung weiß', 'White lap siding'), color: '#e8e5de', params: {style: 'lap', species: 'spruce', variation: 0.15}},
        ],
    },
    {
        id: 'facade-panels', name: t('Fassadenplatten', 'Facade panels'), category: 'concrete', uses: ['facade'], keywords: ['faserzement', 'hpl', 'eternit', 'fibre cement', 'platten'],
        color: '#84888a', tintable: true, roughness: 0.75, relief: 0.008,
        swatches: [swatch('Grau', 'Grey', '#84888a'), swatch('Anthrazit', 'Anthracite', '#46494c'), swatch('Weiß', 'White', '#e4e4e1'), swatch('Sand', 'Sand', '#c4b79f'), swatch('Rost', 'Rust', '#8f5136')],
        params: [num('width', t('Plattenbreite', 'Panel width'), 1.2, 0.3, 3, 0.05), num('height', t('Plattenhöhe', 'Panel height'), 0.6, 0.2, 3, 0.05), joint(0.008), variation(0.2)],
    },
];
