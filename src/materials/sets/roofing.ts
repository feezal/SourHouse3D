// Roof coverings. v runs up the slope: the lower edge of a tile lies on the one below it.
import {joint, num, select, swatch, t, variation} from '../params.ts';
import type {MaterialDef} from '../types.ts';

const tileColors = [
    swatch('Naturrot', 'Natural red', '#a4503c'), swatch('Kupferrot', 'Copper red', '#8b4535'), swatch('Braun', 'Brown', '#5f4337'), swatch('Rotbraun antik', 'Antique red-brown', '#7d4a3a'),
    swatch('Anthrazit', 'Anthracite', '#43464a'), swatch('Schwarz', 'Black', '#2d2e30'), swatch('Grau', 'Grey', '#7b7c7c'), swatch('Moosgrün', 'Moss green', '#4c5a48'),
];
const metals = [
    swatch('Anthrazit', 'Anthracite', '#4c5156'), swatch('Titanzink', 'Zinc', '#8f979c'), swatch('Kupfer', 'Copper', '#a9684a'), swatch('Patina', 'Verdigris', '#7fa391'),
    swatch('Aluminium', 'Aluminium', '#b8bbbd'), swatch('Ziegelrot', 'Brick red', '#8c4334'), swatch('Schwarz', 'Black', '#2b2d2f'),
];
/** cover width and exposed length of the profiles */
export const profileSizes: Record<string, [number, number]> = {frankfurter: [0.3, 0.34], roman: [0.3, 0.34], pantile: [0.21, 0.33], flat: [0.3, 0.34], interlocking: [0.21, 0.34], beaver: [0.18, 0.145]};

export const roofing: MaterialDef[] = [
    {
        id: 'roof-tiles', name: t('Dachziegel', 'Roof tiles'), category: 'roofing', uses: ['roof'], keywords: ['dachziegel', 'dachsteine', 'frankfurter pfanne', 'biberschwanz', 'pfannen', 'roof tiles'],
        color: '#a4503c', tintable: true, swatches: tileColors, roughness: 0.8, relief: 0.045,
        params: [
            select('profile', t('Form', 'Profile'), 'frankfurter', [
                ['frankfurter', 'Frankfurter Pfanne', 'Double S'], ['roman', 'Doppel-Mulde', 'Double Roman'], ['pantile', 'Hohlpfanne', 'Pantile'],
                ['interlocking', 'Falzziegel', 'Interlocking'], ['flat', 'Glattziegel', 'Smooth'], ['beaver', 'Biberschwanz', 'Beaver tail'],
            ]),
            num('width', t('Deckbreite', 'Cover width'), 0.3, 0.12, 0.45, 0.005), num('length', t('Decklänge', 'Cover length'), 0.34, 0.1, 0.45, 0.005), variation(0.35),
        ],
        defaults: p => {
            const [width, length] = profileSizes[String(p.profile)] ?? profileSizes.frankfurter!;
            return {width, length};
        },
        presets: [
            {id: 'frankfurter-red', name: t('Frankfurter Pfanne rot', 'Double S red'), params: {profile: 'frankfurter'}},
            {id: 'frankfurter-anthracite', name: t('Frankfurter Pfanne anthrazit', 'Double S anthracite'), color: '#43464a', params: {profile: 'frankfurter', variation: 0.2}},
            {id: 'beaver-red', name: t('Biberschwanz rot', 'Beaver tail red'), params: {profile: 'beaver', variation: 0.6}},
            {id: 'flat-anthracite', name: t('Glattziegel anthrazit', 'Smooth anthracite'), color: '#43464a', params: {profile: 'flat', variation: 0.2}},
            {id: 'pantile-red', name: t('Hohlpfanne rot', 'Pantile red'), params: {profile: 'pantile', variation: 0.5}},
            {id: 'interlocking-brown', name: t('Falzziegel braun', 'Interlocking brown'), color: '#5f4337', params: {profile: 'interlocking'}},
        ],
    },
    {
        id: 'roof-slate', name: t('Schieferdeckung', 'Slate roof'), category: 'roofing', uses: ['roof', 'facade'], keywords: ['schiefer', 'eternit', 'slate'],
        color: '#4b5055', tintable: true, roughness: 0.6, relief: 0.012,
        swatches: [swatch('Blaugrau', 'Blue grey', '#4b5055'), swatch('Schwarz', 'Black', '#323538'), swatch('Grün', 'Green', '#5d675f'), swatch('Grau', 'Grey', '#777b7d')],
        params: [
            select('style', t('Deckung', 'Pattern'), 'rect', [['rect', 'Rechteckdeckung', 'Rectangular'], ['scale', 'Altdeutsche Schuppen', 'Scales'], ['diamond', 'Spitzwinkel', 'Diamond']]),
            num('width', t('Steinbreite', 'Slate width'), 0.25, 0.1, 0.6, 0.01), num('length', t('Sichtbare Höhe', 'Exposed height'), 0.2, 0.08, 0.4, 0.01), variation(0.5),
        ],
    },
    {
        id: 'roof-shingles', name: t('Holzschindeln', 'Wood shingles'), category: 'roofing', uses: ['roof', 'facade'], keywords: ['schindeln', 'holz', 'shingles', 'shakes'],
        color: '#8d8175', tintable: true, roughness: 0.9, relief: 0.014,
        swatches: [swatch('Vergraut', 'Weathered', '#8d8175'), swatch('Lärche', 'Larch', '#ad7a4e'), swatch('Dunkel', 'Dark', '#54463b')],
        params: [num('width', t('Schindelbreite', 'Shingle width'), 0.12, 0.05, 0.3, 0.01), num('length', t('Sichtbare Höhe', 'Exposed height'), 0.16, 0.06, 0.3, 0.01), variation(0.7)],
    },
    {
        id: 'roof-metal', name: t('Stehfalzblech', 'Standing seam metal'), category: 'roofing', uses: ['roof', 'facade'], keywords: ['stehfalz', 'blech', 'zink', 'kupfer', 'prefa', 'standing seam'],
        color: '#4c5156', tintable: true, swatches: metals, roughness: 0.45, metalness: 0.55, relief: 0.025,
        params: [num('width', t('Scharenbreite', 'Pan width'), 0.53, 0.25, 0.8, 0.01), variation(0.2)],
        presets: [
            {id: 'anthracite', name: t('Stehfalz anthrazit', 'Anthracite standing seam'), color: '#4c5156'}, {id: 'zinc', name: t('Titanzink', 'Zinc'), color: '#8f979c'},
            {id: 'copper', name: t('Kupfer', 'Copper'), color: '#a9684a'}, {id: 'patina', name: t('Kupfer patiniert', 'Verdigris copper'), color: '#7fa391', params: {variation: 0.6}},
        ],
    },
    {
        id: 'roof-trapezoid', name: t('Trapezblech', 'Trapezoidal sheet'), category: 'roofing', uses: ['roof', 'facade'], keywords: ['trapezblech', 'wellblech', 'carport', 'garage', 'corrugated'],
        color: '#8f979c', tintable: true, swatches: metals, roughness: 0.4, metalness: 0.5, relief: 0.035,
        params: [select('profile', t('Profil', 'Profile'), 'trapezoid', [['trapezoid', 'Trapez', 'Trapezoidal'], ['wave', 'Welle', 'Corrugated']]), num('width', t('Rippenabstand', 'Rib spacing'), 0.2, 0.06, 0.35, 0.005)],
    },
    {
        id: 'roof-green', name: t('Gründach', 'Green roof'), category: 'roofing', uses: ['roof', 'outdoor'], keywords: ['gründach', 'sedum', 'dachbegrünung', 'extensive'],
        color: '#7e8a4f', tintable: true, roughness: 1, relief: 0.03,
        params: [num('bloom', t('Blüten', 'Blossom'), 0.3, 0, 1, 0.05, ''), num('dry', t('Trockenheit', 'Dryness'), 0.3, 0, 1, 0.05, '')],
    },
    {
        id: 'roof-gravel', name: t('Kiesdach', 'Gravel roof'), category: 'roofing', uses: ['roof'], keywords: ['kies', 'flachdach', 'gravel', 'ballast'],
        color: '#a8a197', tintable: true, roughness: 0.95, relief: 0.016, params: [num('size', t('Korngröße', 'Pebble size'), 0.028, 0.008, 0.06, 0.002)],
    },
    {
        id: 'roof-bitumen', name: t('Bitumenbahn', 'Bitumen sheet'), category: 'roofing', uses: ['roof'], keywords: ['bitumen', 'dachpappe', 'flachdach', 'schweißbahn', 'felt'],
        color: '#55575a', tintable: true, roughness: 0.95, relief: 0.004,
        swatches: [swatch('Schiefergrau', 'Slate grey', '#55575a'), swatch('Rot', 'Red', '#7d463a'), swatch('Grün', 'Green', '#56664f')],
        params: [select('style', t('Art', 'Style'), 'sheet', [['sheet', 'Bahnen', 'Sheets'], ['shingle', 'Bitumenschindeln', 'Shingles']])],
    },
    {
        id: 'roof-membrane', name: t('Dachfolie', 'Roof membrane'), category: 'roofing', uses: ['roof'], keywords: ['folie', 'epdm', 'flachdach', 'membrane', 'pvc'],
        color: '#9c9f9f', tintable: true, roughness: 0.6, relief: 0.002, params: [num('width', t('Bahnenbreite', 'Sheet width'), 1.5, 0.8, 2, 0.05), joint(0.004)],
    },
    {
        id: 'roof-thatch', name: t('Reetdach', 'Thatch'), category: 'roofing', uses: ['roof'], keywords: ['reet', 'stroh', 'reetdach', 'thatch'],
        color: '#93805e', tintable: true, roughness: 1, relief: 0.02,
        swatches: [swatch('Frisch', 'Fresh', '#b89b64'), swatch('Gealtert', 'Aged', '#93805e'), swatch('Grau', 'Grey', '#7a7265')],
    },
];
