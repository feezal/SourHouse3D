// The garden: paving, paths, lawn, beds, water, and leaves for hedges and trees.
import {bool, joint, jointColor, num, select, swatch, t, variation} from '../params.ts';
import type {MaterialDef} from '../types.ts';

const stones = [
    swatch('Hellgrau', 'Light grey', '#b9b6b0'), swatch('Grau', 'Grey', '#8f8d89'), swatch('Anthrazit', 'Anthracite', '#55555a'), swatch('Sandstein', 'Sandstone', '#c4a981'),
    swatch('Muschelkalk', 'Shell limestone', '#bdb09a'), swatch('Porphyr', 'Porphyry', '#8a665b'), swatch('Basalt', 'Basalt', '#47494c'),
];
const joints = select('fill', t('Fugen', 'Joints'), 'sand', [['sand', 'Sand / Splitt', 'Sand / chippings'], ['mortar', 'Mörtel', 'Mortar'], ['grass', 'Gras', 'Grass']]);

export const ground: MaterialDef[] = [
    {
        id: 'grass', name: t('Rasen', 'Lawn'), category: 'ground', uses: ['outdoor'], keywords: ['rasen', 'gras', 'garten', 'lawn', 'grass'],
        color: '#64803f', tintable: true, roughness: 1, relief: 0.02,
        swatches: [swatch('Sattgrün', 'Lush', '#557a38'), swatch('Rasen', 'Lawn', '#64803f'), swatch('Hell', 'Light', '#7f9a4c'), swatch('Trocken', 'Dry', '#98965a')],
        params: [bool('stripes', t('Mähstreifen', 'Mowing stripes'), false), num('daisies', t('Gänseblümchen', 'Daisies'), 0, 0, 1, 0.05, '')],
        presets: [
            {id: 'lawn', name: t('Rasen', 'Lawn')}, {id: 'striped', name: t('Gemähter Rasen', 'Mown lawn'), color: '#557a38', params: {stripes: true}},
            {id: 'daisies', name: t('Rasen mit Gänseblümchen', 'Lawn with daisies'), params: {daisies: 0.5}},
        ],
    },
    {
        id: 'meadow', name: t('Blumenwiese', 'Flower meadow'), category: 'ground', uses: ['outdoor'], keywords: ['wiese', 'wildblumen', 'blumen', 'meadow'],
        color: '#748245', tintable: true, roughness: 1, relief: 0.05,
        params: [num('bloom', t('Blüten', 'Blossom'), 0.5, 0, 1, 0.05, ''), select('mix', t('Blütenfarben', 'Blossom colours'), 'mixed', [['mixed', 'Bunt', 'Mixed'], ['white', 'Weiß', 'White'], ['yellow', 'Gelb', 'Yellow'], ['poppy', 'Mohn und Kornblume', 'Poppies and cornflowers']])],
    },
    {
        id: 'soil', name: t('Erde', 'Soil'), category: 'ground', uses: ['outdoor'], keywords: ['erde', 'acker', 'beet', 'soil', 'earth'],
        color: '#5b4534', tintable: true, roughness: 1, relief: 0.025,
        swatches: [swatch('Gartenerde', 'Garden soil', '#5b4534'), swatch('Humus', 'Humus', '#3f3027'), swatch('Lehm', 'Loam', '#83613f')],
        params: [bool('furrows', t('Furchen', 'Furrows'), false)],
    },
    {
        id: 'flower-bed', name: t('Blumenbeet', 'Flower bed'), category: 'plants', uses: ['outdoor'], keywords: ['beet', 'blumen', 'stauden', 'flower bed', 'planting'],
        color: '#5a4636', tintable: true, roughness: 1, relief: 0.06,
        params: [
            num('density', t('Bepflanzung', 'Planting'), 0.7, 0.1, 1, 0.05, ''), num('bloom', t('Blüten', 'Blossom'), 0.5, 0, 1, 0.05, ''),
            select('mix', t('Blütenfarben', 'Blossom colours'), 'mixed', [['mixed', 'Bunt', 'Mixed'], ['cool', 'Lavendel und Weiß', 'Lavender and white'], ['warm', 'Gelb und Rot', 'Yellow and red'], ['pink', 'Rosa', 'Pink'], ['none', 'Nur Bodendecker', 'Ground cover only']]),
        ],
        presets: [
            {id: 'mixed', name: t('Beet bunt', 'Mixed bed'), params: {mix: 'mixed'}}, {id: 'lavender', name: t('Lavendelbeet', 'Lavender bed'), params: {mix: 'cool'}},
            {id: 'cover', name: t('Bodendecker', 'Ground cover'), params: {mix: 'none', density: 1, bloom: 0}},
        ],
    },
    {
        id: 'bark-mulch', name: t('Rindenmulch', 'Bark mulch'), category: 'ground', uses: ['outdoor'], keywords: ['rindenmulch', 'mulch', 'beet', 'bark'],
        color: '#6e4a32', tintable: true, roughness: 1, relief: 0.02, swatches: [swatch('Natur', 'Natural', '#6e4a32'), swatch('Pinie', 'Pine', '#8f5a39'), swatch('Verwittert', 'Weathered', '#6f625a')],
        params: [num('size', t('Stückgröße', 'Chip size'), 0.04, 0.015, 0.1, 0.005)],
    },
    {
        id: 'gravel', name: t('Kies & Splitt', 'Gravel'), category: 'ground', uses: ['outdoor'], keywords: ['kies', 'splitt', 'schotter', 'zierkies', 'gravel', 'pebbles', 'traufstreifen'],
        color: '#aaa297', tintable: true, roughness: 0.95, relief: 0.016,
        swatches: [swatch('Rheinkies', 'River gravel', '#ab9f8c'), swatch('Hell', 'Light', '#d2cdc3'), swatch('Grau', 'Grey', '#96948f'), swatch('Basalt', 'Basalt', '#4e5052'), swatch('Rosé', 'Rosé', '#b79a8c')],
        params: [num('size', t('Korngröße', 'Pebble size'), 0.022, 0.006, 0.08, 0.002), select('shape', t('Form', 'Shape'), 'round', [['round', 'Rundkies', 'Rounded'], ['crushed', 'Splitt', 'Crushed']]), variation(0.6)],
        presets: [
            {id: 'river', name: t('Rheinkies', 'River gravel'), color: '#ab9f8c', params: {size: 0.022}}, {id: 'chippings', name: t('Basaltsplitt', 'Basalt chippings'), color: '#4e5052', params: {size: 0.012, shape: 'crushed'}},
            {id: 'pebbles', name: t('Grobe Kiesel hell', 'Light pebbles'), color: '#d2cdc3', params: {size: 0.05}},
        ],
    },
    {
        id: 'sand', name: t('Sand', 'Sand'), category: 'ground', uses: ['outdoor'], keywords: ['sand', 'sandkasten', 'spielplatz', 'sandpit'],
        color: '#d3bd90', tintable: true, roughness: 1, relief: 0.012, params: [bool('ripples', t('Rippel', 'Ripples'), false)],
    },
    {
        id: 'water', name: t('Wasser', 'Water'), category: 'ground', uses: ['outdoor'], keywords: ['wasser', 'teich', 'pool', 'water', 'pond'],
        color: '#3f7f8f', tintable: true, roughness: 0.05, opacity: 0.85, relief: 0.012,
        swatches: [swatch('Pool', 'Pool', '#4fb0c4'), swatch('Teich', 'Pond', '#3f6a62'), swatch('See', 'Lake', '#3f7f8f')],
    },
    {
        id: 'paving-slabs', name: t('Terrassenplatten', 'Paving slabs'), category: 'stone', uses: ['outdoor', 'floor'], keywords: ['terrassenplatten', 'gehwegplatten', 'naturstein', 'steinplatten', 'terrasse', 'patio', 'slabs'],
        color: '#a9a49b', tintable: true, swatches: stones, roughness: 0.85, relief: 0.006,
        params: [
            select('stone', t('Material', 'Material'), 'concrete', [['concrete', 'Betonstein', 'Concrete'], ['granite', 'Granit', 'Granite'], ['sandstone', 'Sandstein', 'Sandstone'], ['slate', 'Schiefer', 'Slate'], ['travertine', 'Travertin', 'Travertine']]),
            num('width', t('Plattenbreite', 'Slab width'), 0.6, 0.1, 1.2, 0.01), num('height', t('Plattentiefe', 'Slab depth'), 0.4, 0.1, 1.2, 0.01),
            select('bond', t('Verlegung', 'Bond'), 'half', [['straight', 'Kreuzfuge', 'Straight'], ['half', 'Halbverband', 'Half offset'], ['third', 'Drittelverband', 'Third offset'], ['wild', 'Wilder Verband', 'Random offset'], ['roman', 'Römischer Verband', 'French pattern'], ['diagonal', 'Diagonal', 'Diagonal']]),
            joint(0.005, 0.03), jointColor('#96948f'), joints, variation(0.4),
        ],
        presets: [
            {id: 'concrete', name: t('Betonplatten 60 × 40', 'Concrete slabs 60 × 40')}, {id: 'granite', name: t('Granitplatten 60 × 60', 'Granite slabs 60 × 60'), color: '#a3a09c', params: {stone: 'granite', width: 0.6, height: 0.6, bond: 'straight'}},
            {id: 'sandstone', name: t('Sandstein, Römischer Verband', 'Sandstone French pattern'), color: '#c4a981', params: {stone: 'sandstone', bond: 'roman', joint: 0.01, variation: 0.6}},
            {id: 'slate', name: t('Schieferplatten', 'Slate slabs'), color: '#5a5e61', params: {stone: 'slate', width: 0.6, height: 0.3}}, {id: 'large', name: t('Feinsteinzeug 80 × 80', 'Porcelain 80 × 80'), color: '#8f8d89', params: {width: 0.8, height: 0.8, bond: 'straight', joint: 0.004, variation: 0.15}},
        ],
    },
    {
        id: 'flagstones', name: t('Polygonalplatten', 'Crazy paving'), category: 'stone', uses: ['outdoor', 'floor', 'wall'], keywords: ['polygonalplatten', 'bruchplatten', 'naturstein', 'flagstones', 'crazy paving'],
        color: '#a08c74', tintable: true, roughness: 0.88, relief: 0.01,
        swatches: [swatch('Quarzit', 'Quartzite', '#a08c74'), swatch('Porphyr', 'Porphyry', '#8a665b'), swatch('Granit', 'Granite', '#929089'), swatch('Schiefer', 'Slate', '#5f6364'), swatch('Solnhofer', 'Solnhofen', '#cdbb96')],
        params: [num('size', t('Plattengröße', 'Slab size'), 0.4, 0.15, 0.9, 0.01), joint(0.015, 0.05), jointColor('#96948f'), joints, variation(0.6)],
    },
    {
        id: 'cobbles', name: t('Natursteinpflaster', 'Cobblestones'), category: 'stone', uses: ['outdoor'], keywords: ['kopfsteinpflaster', 'granit', 'pflaster', 'einfahrt', 'cobbles', 'setts'],
        color: '#8b8985', tintable: true, swatches: stones, roughness: 0.85, relief: 0.018,
        params: [select('pattern', t('Muster', 'Pattern'), 'rows', [['rows', 'Reihen', 'Rows'], ['arcs', 'Segmentbogen', 'Segmental arcs'], ['wild', 'Wildpflaster', 'Random']]), num('size', t('Steingröße', 'Stone size'), 0.1, 0.05, 0.2, 0.005), joints, variation(0.6)],
        presets: [
            {id: 'rows', name: t('Granitpflaster in Reihen', 'Granite setts in rows'), params: {pattern: 'rows'}}, {id: 'arcs', name: t('Segmentbogen', 'Segmental arcs'), params: {pattern: 'arcs', size: 0.09}},
            {id: 'wild', name: t('Kopfsteinpflaster', 'Cobblestones'), params: {pattern: 'wild', size: 0.14}}, {id: 'basalt', name: t('Basaltpflaster', 'Basalt setts'), color: '#47494c', params: {pattern: 'rows'}},
        ],
    },
    {
        id: 'paving-clinker', name: t('Pflasterklinker', 'Clinker paving'), category: 'brick', uses: ['outdoor', 'floor'], keywords: ['pflasterklinker', 'klinker', 'ziegelpflaster', 'hof', 'brick paving'],
        color: '#8f4c3b', tintable: true, roughness: 0.85, relief: 0.006,
        swatches: [swatch('Rot', 'Red', '#8f4c3b'), swatch('Rotbunt', 'Red blend', '#7c453a'), swatch('Braun', 'Brown', '#674637'), swatch('Gelb', 'Yellow', '#b9945c'), swatch('Anthrazit', 'Anthracite', '#4a4644')],
        params: [select('pattern', t('Verband', 'Pattern'), 'herringbone', [['herringbone', 'Fischgrät', 'Herringbone'], ['half', 'Läuferverband', 'Stretcher'], ['basket', 'Blockparkett', 'Basket weave']]), joint(0.004, 0.015), joints, variation(0.6)],
    },
    {
        id: 'paving-concrete', name: t('Betonpflaster', 'Concrete pavers'), category: 'concrete', uses: ['outdoor'], keywords: ['betonpflaster', 'verbundpflaster', 'einfahrt', 'garage', 'rasengitter', 'pavers', 'driveway'],
        color: '#99968f', tintable: true, swatches: stones, roughness: 0.93, relief: 0.008,
        params: [select('pattern', t('Muster', 'Pattern'), 'half', [['half', 'Rechteck, versetzt', 'Rectangular, staggered'], ['herringbone', 'Fischgrät', 'Herringbone'], ['mixed', 'Gemischte Formate', 'Mixed sizes'], ['bone', 'Doppel-T-Verbund', 'Interlocking'], ['grid', 'Rasengitter', 'Grass grid']]), num('width', t('Steinlänge', 'Paver length'), 0.2, 0.1, 0.4, 0.01), joint(0.004, 0.02), joints, variation(0.4)],
        presets: [
            {id: 'rect', name: t('Rechteckpflaster', 'Rectangular pavers'), params: {pattern: 'half'}}, {id: 'mixed', name: t('Gemischte Formate', 'Mixed sizes'), color: '#8f8d89', params: {pattern: 'mixed'}},
            {id: 'bone', name: t('Doppel-T-Verbundstein', 'Interlocking pavers'), params: {pattern: 'bone'}}, {id: 'grid', name: t('Rasengitter', 'Grass grid'), params: {pattern: 'grid', fill: 'grass'}},
        ],
    },
    {
        id: 'asphalt', name: t('Asphalt', 'Asphalt'), category: 'ground', uses: ['outdoor'], keywords: ['asphalt', 'straße', 'einfahrt', 'teer', 'tarmac', 'road'],
        color: '#5a5a5b', tintable: true, roughness: 0.95, relief: 0.004, swatches: [swatch('Frisch', 'Fresh', '#3e3e40'), swatch('Gealtert', 'Aged', '#6b6a68')],
    },
    {
        id: 'foliage', name: t('Laub', 'Foliage'), category: 'plants', uses: ['outdoor'], keywords: ['hecke', 'laub', 'blätter', 'buchs', 'thuja', 'efeu', 'baum', 'hedge', 'ivy', 'leaves'],
        color: '#4c6b34', tintable: true, roughness: 0.85, relief: 0.03,
        swatches: [swatch('Buchs', 'Box', '#4c6b34'), swatch('Hainbuche', 'Hornbeam', '#638343'), swatch('Thuja', 'Thuja', '#3f5a34'), swatch('Kirschlorbeer', 'Cherry laurel', '#3c6633'), swatch('Blutbuche', 'Copper beech', '#5b2f33'), swatch('Herbst', 'Autumn', '#b0742f')],
        params: [select('leaf', t('Blattform', 'Leaf'), 'small', [['small', 'Klein', 'Small'], ['large', 'Groß', 'Large'], ['needle', 'Nadeln', 'Needles'], ['ivy', 'Efeu', 'Ivy']])],
    },
    {
        id: 'bark', name: t('Baumrinde', 'Tree bark'), category: 'plants', uses: ['outdoor'], keywords: ['rinde', 'stamm', 'baum', 'bark', 'trunk'],
        color: '#6b5746', tintable: true, roughness: 1, relief: 0.012, swatches: [swatch('Eiche', 'Oak', '#6b5746'), swatch('Buche', 'Beech', '#8b8880'), swatch('Birke', 'Birch', '#d8d4ca'), swatch('Kiefer', 'Pine', '#8a5b41')],
    },
];
