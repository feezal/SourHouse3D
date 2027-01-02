// What grows low, climbs or stands in water: perennials, grasses, ferns, bulbs, herbs, vegetables, water plants and climbers, and the mixes a bed
// is planted with. Sizes are those in flower, height × width in metres; plants a m² are what one sets so that the bed closes.
import type {Text} from '../types.ts';
import type {ClimbShape} from './forms/climb.ts';
import type {HerbShape} from './forms/herb.ts';
import type {Light, Species} from './species.ts';

/** What it is asked for under, in the search too. */
const GROUPS = {
    perennial: 'staude stauden perennial', cover: 'staude bodendecker perennial ground cover', grass: 'gras gräser ziergras staude grass', fern: 'farn farne staude fern', bulb: 'zwiebel zwiebelblume frühling bulb', herb: 'kräuter küchenkräuter herb',
    vegetable: 'gemüse nutzgarten vegetable', fruit: 'obst beere nutzgarten fruit', water: 'teich teichpflanze wasserpflanze pond water',
} as const;
type Group = keyof typeof GROUPS;
type Row = [id: string, de: string, en: string, botanical: string, size: readonly [h: number, w: number], perM2: number, leaf: string, light: Light];
const low = (group: Group, [id, de, en, botanical, size, perM2, leaf, light]: Row, herb: HerbShape, more: Partial<Species> = {}): Species => ({
    id, name: {de, en}, botanical, type: 'garden-perennial', planted: [Math.round(Math.max(0.08, size[0] * 0.45) * 100) / 100, Math.round(Math.max(0.1, size[1] * 0.45) * 100) / 100], grown: size, years: 3, leaf, light, bark: '#6d8a4a', habit: {herb}, perM2,
    ...(group === 'vegetable' ? {rows: true} : {}), ...more, words: `${GROUPS[group]} ${more.words ?? ''}`.trim(),
});
const bloom = (color: string, from: number, to = from) => ({bloom: {color, from, to}});
type Flower = NonNullable<HerbShape['flower']>;
const face = (cell: Flower['cell'], count: number, size: number, more: Partial<Flower> = {}): {flower: Flower} => ({flower: {cell, count, size, as: 'face', ...more}});
const spike = (cell: Flower['cell'], count: number, size: number, long: number, more: Partial<Flower> = {}): {flower: Flower} => ({flower: {cell, count, size, as: 'spike', long, ...more}});
const globe = (cell: Flower['cell'], count: number, size: number, more: Partial<Flower> = {}): {flower: Flower} => ({flower: {cell, count, size, as: 'ball', ...more}});

const PERENNIALS: Species[] = [
    low('perennial', ['lavender', 'Lavendel', 'Lavender', 'Lavandula angustifolia', [0.5, 0.5], 5, '#8b9c7c', 'sun'], {base: 'dome', leaf: 'grassblades', leaves: 80, high: 0.62, wide: 0.9, ...spike('lavender', 20, 0.5, 0.95, {low: 0.2})}, {...bloom('#7766b4', 6, 8), evergreen: true, words: 'duft'}),
    low('perennial', ['sage-wood', 'Steppen-Salbei', 'Woodland sage', 'Salvia nemorosa', [0.5, 0.45], 7, '#75905a', 'sun'], {base: 'fan', leaf: 'ovate', leaves: 60, high: 0.55, wide: 0.8, ...spike('spikes', 18, 0.28, 1.5, {low: 0.3})}, {...bloom('#5d4aa8', 5, 9), words: 'salbei blau'}),
    low('perennial', ['catmint', 'Katzenminze', 'Catmint', 'Nepeta × faassenii', [0.5, 0.5], 5, '#8fa283', 'sun'], {base: 'dome', leaf: 'herb', leaves: 70, high: 0.7, ...spike('spikes', 24, 0.24, 1.4, {low: 0.45})}, {...bloom('#8a86cc', 5, 9), words: 'blau'}),
    low('cover', ['cranesbill', 'Storchschnabel', 'Cranesbill', "Geranium 'Rozanne'", [0.4, 0.5], 6, '#648c42', 'half'], {base: 'dome', leaf: 'maple', leaves: 74, high: 0.85, wide: 1, ...face('clematis', 26, 0.1, {low: 0.5})}, {...bloom('#6f74cf', 6, 10), words: 'geranium blau'}),
    low('cover', ['lady-mantle', 'Frauenmantel', "Lady's mantle", 'Alchemilla mollis', [0.4, 0.5], 6, '#83a35a', 'half'], {base: 'dome', leaf: 'lobed', leaves: 48, high: 0.7, wide: 1, ...face('umbel', 22, 0.24, {low: 0.35})}, {...bloom('#c5cc5a', 6, 8)}),
    low('perennial', ['rudbeckia', 'Sonnenhut', 'Black-eyed Susan', "Rudbeckia fulgida 'Goldsturm'", [0.7, 0.45], 6, '#567f38', 'sun'], {base: 'fan', leaf: 'ovate', leaves: 54, high: 0.62, wide: 0.8, ...face('daisy', 24, 0.19, {low: 0.3})}, {...bloom('#eeb21d', 7, 10), words: 'gelb'}),
    low('perennial', ['echinacea', 'Roter Scheinsonnenhut', 'Coneflower', 'Echinacea purpurea', [0.9, 0.45], 6, '#567c3c', 'sun'], {base: 'fan', leaf: 'ovate', leaves: 46, high: 0.55, wide: 0.75, ...face('daisy', 13, 0.25, {low: 0.3})}, {...bloom('#c9659a', 7, 9), words: 'sonnenhut purpur'}),
    low('perennial', ['stonecrop', 'Fetthenne', 'Stonecrop', "Hylotelephium 'Herbstfreude'", [0.5, 0.45], 6, '#8aa874', 'sun'], {base: 'fan', leaf: 'glossy', leaves: 50, high: 0.78, wide: 0.8, ...face('umbel', 13, 0.34, {low: 0.12})}, {...bloom('#b8596c', 8, 10), words: 'sedum'}),
    low('perennial', ['daylily', 'Taglilie', 'Daylily', 'Hemerocallis-Hybriden', [0.8, 0.5], 4, '#6c9840', 'sun'], {base: 'blades', leaf: 'sword', leaves: 30, high: 0.68, wide: 0.55, arch: 0.75, ...face('lily', 9, 0.24, {low: 0.25})}, {...bloom('#e68a2e', 6, 8), words: 'orange'}),
    low('perennial', ['hosta', 'Funkie', 'Hosta', 'Hosta-Hybriden', [0.5, 0.7], 4, '#6f9a58', 'shade'], {base: 'arch', leaf: 'bigleaf', leaves: 46, high: 0.72, wide: 0.72, ...spike('bells', 6, 0.1, 2.4)}, {...bloom('#c3b2dc', 7, 8), words: 'herzblattlilie'}),
    low('perennial', ['peony', 'Pfingstrose', 'Peony', 'Paeonia lactiflora', [0.9, 0.9], 1, '#4f7c3c', 'sun'], {base: 'dome', leaf: 'palmate', leaves: 84, high: 0.86, wide: 1, ...globe('rose', 11, 0.15, {low: 0.25})}, {...bloom('#e193ad', 5, 6), words: 'päonie'}),
    low('perennial', ['delphinium', 'Rittersporn', 'Delphinium', 'Delphinium elatum', [1.6, 0.6], 3, '#5f8a42', 'sun'], {base: 'fan', leaf: 'palmate', leaves: 56, high: 0.48, wide: 0.9, ...spike('foxtail', 9, 0.22, 4.2, {low: 0.3})}, {...bloom('#3f57b5', 6, 7), poisonous: true, words: 'blau'}),
    low('perennial', ['phlox', 'Hohe Flammenblume', 'Garden phlox', 'Phlox paniculata', [1, 0.5], 5, '#5d8a44', 'sun'], {base: 'fan', leaf: 'narrow', leaves: 64, high: 0.84, wide: 0.55, ...globe('mophead', 9, 0.3, {low: 0.15})}, {...bloom('#d873a8', 7, 9), words: 'phlox'}),
    low('perennial', ['aster', 'Herbstaster', 'Aster', 'Symphyotrichum novae-angliae', [1, 0.5], 4, '#5a7f45', 'sun'], {base: 'fan', leaf: 'fine', leaves: 62, high: 0.85, wide: 0.6, ...face('daisy', 40, 0.1, {low: 0.35})}, {...bloom('#8f6cc0', 9, 10)}),
    low('perennial', ['yarrow', 'Schafgarbe', 'Yarrow', 'Achillea filipendulina', [0.7, 0.45], 6, '#87a069', 'sun'], {base: 'fan', leaf: 'fern', leaves: 50, high: 0.6, wide: 0.55, ...face('umbel', 12, 0.27, {low: 0.25})}, {...bloom('#e5c03a', 6, 9)}),
    low('perennial', ['astilbe', 'Prachtspiere', 'Astilbe', 'Astilbe × arendsii', [0.8, 0.45], 6, '#527f3c', 'shade'], {base: 'dome', leaf: 'fern', leaves: 54, high: 0.58, wide: 0.9, ...spike('plume', 9, 0.3, 1.7, {low: 0.3})}, {...bloom('#cf6a91', 7, 9), words: 'astilbe'}),
    low('perennial', ['daisy', 'Margerite', 'Oxeye daisy', 'Leucanthemum × superbum', [0.7, 0.4], 7, '#5a8a40', 'sun'], {base: 'fan', leaf: 'narrow', leaves: 46, high: 0.55, wide: 0.5, ...face('daisy', 18, 0.21, {low: 0.3})}, {...bloom('#f5f4ec', 6, 8), words: 'weiß'}),
    low('perennial', ['iris', 'Schwertlilie', 'Bearded iris', 'Iris × germanica', [0.8, 0.4], 6, '#7c9f6c', 'sun'], {base: 'blades', leaf: 'sword', leaves: 18, high: 0.7, wide: 0.6, arch: 0.12, ...face('iris', 6, 0.32, {low: 0.2})}, {...bloom('#6a55ad', 5, 6), words: 'bartiris'}),
    low('cover', ['phlox-creeping', 'Polsterphlox', 'Moss phlox', 'Phlox subulata', [0.1, 0.4], 9, '#6b9047', 'sun'], {base: 'dome', leaf: 'cushion', leaves: 44, high: 0.95, wide: 1.1, ...face('blossom', 34, 0.24, {low: 0.6})}, {...bloom('#dd78ae', 4, 5), evergreen: true, words: 'steingarten'}),
    low('cover', ['aubrieta', 'Blaukissen', 'Aubrieta', 'Aubrieta-Hybriden', [0.1, 0.4], 9, '#7b9768', 'sun'], {base: 'dome', leaf: 'cushion', leaves: 44, high: 0.95, wide: 1.1, ...face('blossom', 36, 0.22, {low: 0.6})}, {...bloom('#7d62b8', 4, 5), evergreen: true, words: 'steingarten'}),
    low('cover', ['periwinkle', 'Immergrün', 'Periwinkle', 'Vinca minor', [0.15, 0.4], 9, '#3f6f33', 'shade'], {base: 'dome', leaf: 'glossy', leaves: 62, high: 0.95, wide: 0.8, ...face('clematis', 9, 0.1, {low: 0.3})}, {...bloom('#7480cf', 4, 5), evergreen: true, poisonous: true}),
    low('cover', ['pachysandra', 'Ysander', 'Japanese spurge', 'Pachysandra terminalis', [0.25, 0.3], 11, '#4b7f38', 'shade'], {base: 'dome', leaf: 'lobed', leaves: 42, high: 0.95, wide: 1, ...spike('spikes', 6, 0.1, 1)}, {...bloom('#eef0e2', 4, 5), evergreen: true, words: 'dickmännchen'}),
    low('fern', ['fern', 'Wurmfarn', 'Male fern', 'Dryopteris filix-mas', [0.9, 0.7], 4, '#55853c', 'shade'], {base: 'fronds', leaf: 'fern', leaves: 26, high: 0.95, wide: 0.42}),
];
const GRASSES: Species[] = [
    low('grass', ['miscanthus', 'Chinaschilf', 'Eulalia grass', 'Miscanthus sinensis', [1.8, 1.1], 1, '#8aa35a', 'sun'], {base: 'blades', leaf: 'grassblades', leaves: 76, high: 0.84, wide: 0.5, arch: 0.45, ...spike('plume', 13, 0.15, 2, {low: 0.25})}, {...bloom('#cdb39a', 8, 10), words: 'sichtschutz'}),
    low('grass', ['fountain-grass', 'Lampenputzergras', 'Fountain grass', 'Pennisetum alopecuroides', [0.8, 0.7], 3, '#86a255', 'sun'], {base: 'blades', leaf: 'grassblades', leaves: 70, high: 0.78, wide: 0.7, arch: 0.85, ...spike('foxtail', 18, 0.11, 2, {low: 0.4})}, {...bloom('#b59a7c', 8, 10), words: 'federborstengras'}),
    low('grass', ['reed-grass', 'Reitgras', 'Feather reed grass', "Calamagrostis × acutiflora 'Karl Foerster'", [1.5, 0.6], 3, '#8ba556', 'sun'], {base: 'blades', leaf: 'grassblades', leaves: 62, high: 0.7, wide: 0.42, arch: 0.2, ...spike('foxtail', 18, 0.13, 3.4, {low: 0.15})}, {...bloom('#c9b07d', 6, 10), words: 'sandrohr'}),
    low('grass', ['feather-grass', 'Federgras', 'Feather grass', 'Nassella tenuissima', [0.5, 0.4], 6, '#a5b070', 'sun'], {base: 'blades', leaf: 'grassblades', leaves: 62, high: 0.95, wide: 0.6, arch: 0.55, ...spike('plume', 12, 0.2, 2, {low: 0.35})}, {...bloom('#dccfa6', 6, 8), words: 'engelshaar'}),
    low('grass', ['fescue', 'Blauschwingel', 'Blue fescue', 'Festuca glauca', [0.25, 0.3], 9, '#8faeb0', 'sun'], {base: 'blades', leaf: 'grassblades', leaves: 62, high: 0.9, wide: 0.8, arch: 0.95}, {evergreen: true, words: 'blau steingarten'}),
    low('grass', ['sedge', 'Segge', 'Sedge', 'Carex morrowii', [0.3, 0.4], 8, '#6f9a4c', 'shade'], {base: 'blades', leaf: 'grassblades', leaves: 60, high: 0.95, wide: 0.85, arch: 1.1}, {evergreen: true, words: 'carex'}),
    low('grass', ['pampas', 'Pampasgras', 'Pampas grass', 'Cortaderia selloana', [2.2, 1.5], 1, '#86a067', 'sun'], {base: 'blades', leaf: 'grassblades', leaves: 84, high: 0.62, wide: 0.75, arch: 0.95, ...spike('plume', 13, 0.17, 2.7, {low: 0.2})}, {...bloom('#efe7cf', 9, 11)}),
    low('grass', ['bamboo', 'Bambus, horstig', 'Clumping bamboo', 'Fargesia murielae', [3, 1.5], 1, '#7ba546', 'half'], {base: 'fan', leaf: 'bamboo', leaves: 118, high: 1, wide: 0.4, uneven: 0.3}, {evergreen: true, years: 8, words: 'schirmbambus sichtschutz'}),
];
const BULBS: Species[] = [
    low('bulb', ['tulip', 'Tulpen', 'Tulips', 'Tulipa', [0.45, 0.35], 9, '#7ca06a', 'sun'], {base: 'fan', leaf: 'sword', leaves: 14, high: 0.55, wide: 0.6, ...face('tulip', 9, 0.18, {as: 'spike', long: 1, low: 0.15})}, {...bloom('#d2373f', 4, 5), words: 'tulpe'}),
    low('bulb', ['narcissus', 'Narzissen', 'Daffodils', 'Narcissus', [0.4, 0.35], 9, '#749f5a', 'sun'], {base: 'blades', leaf: 'sword', leaves: 14, high: 0.8, wide: 0.5, arch: 0.15, ...face('lily', 9, 0.2, {low: 0.15})}, {...bloom('#f2cd2f', 3, 4), poisonous: true, words: 'osterglocke'}),
    low('bulb', ['crocus', 'Krokusse', 'Crocuses', 'Crocus', [0.12, 0.25], 16, '#6d9850', 'sun'], {base: 'blades', leaf: 'grassblades', leaves: 16, high: 0.85, wide: 0.8, arch: 0.4, ...face('tulip', 12, 0.22, {as: 'spike', long: 1, low: 0.3})}, {...bloom('#8462c2', 2, 3), words: 'krokus'}),
    low('bulb', ['allium', 'Zierlauch', 'Ornamental onion', "Allium 'Purple Sensation'", [0.9, 0.4], 7, '#7fa061', 'sun'], {base: 'blades', leaf: 'sword', leaves: 14, high: 0.42, wide: 0.6, arch: 0.9, ...globe('globe', 6, 0.3, {low: 0.3})}, {...bloom('#8b5cb6', 5, 6), words: 'kugellauch'}),
];
const KITCHEN: Species[] = [
    low('herb', ['rosemary', 'Rosmarin', 'Rosemary', 'Salvia rosmarinus', [0.9, 0.7], 2, '#6c8a68', 'sun'], {base: 'fan', leaf: 'narrow', leaves: 90, high: 0.98, wide: 0.42, uneven: 0.3}, {evergreen: true, years: 6}),
    low('herb', ['chives', 'Schnittlauch', 'Chives', 'Allium schoenoprasum', [0.3, 0.25], 12, '#6fa045', 'sun'], {base: 'blades', leaf: 'grassblades', leaves: 46, high: 0.85, wide: 0.7, arch: 0.25, ...globe('globe', 9, 0.16, {low: 0.2})}, {...bloom('#b187c9', 5, 8)}),
    low('herb', ['thyme', 'Thymian', 'Thyme', 'Thymus vulgaris', [0.2, 0.3], 9, '#7d9563', 'sun'], {base: 'dome', leaf: 'herb', leaves: 62, high: 0.9, ...face('blossom', 22, 0.2, {low: 0.5})}, {...bloom('#cf9ccb', 5, 9), evergreen: true, words: 'bodendecker'}),
    low('herb', ['herbs', 'Kräuter, gemischt', 'Mixed herbs', 'Petersilie, Basilikum, Minze, Oregano', [0.35, 0.35], 9, '#66983d', 'sun'], {base: 'fan', leaf: 'herb', leaves: 72, high: 0.98, wide: 0.9}, {words: 'petersilie basilikum minze oregano'}),
    low('vegetable', ['tomato', 'Tomate', 'Tomato', 'Solanum lycopersicum', [1.6, 0.6], 2.5, '#5f8c3c', 'sun'], {base: 'staked', leaf: 'tomato', leaves: 34, high: 0.97, wide: 0.85, ...globe('berries', 12, 0.17, {low: 0.75})}, {fruit: {color: '#d0402c'}, years: 1}),
    low('vegetable', ['lettuce', 'Salat', 'Lettuce', 'Lactuca sativa', [0.22, 0.3], 11, '#9cc552', 'sun'], {base: 'dome', leaf: 'lettuce', leaves: 26, high: 1, wide: 1}, {years: 1, words: 'kopfsalat'}),
    low('vegetable', ['cabbage', 'Kohl', 'Cabbage', 'Brassica oleracea', [0.4, 0.5], 4, '#85a98c', 'sun'], {base: 'arch', leaf: 'kale', leaves: 30, high: 0.98, wide: 0.9}, {years: 1, words: 'weißkohl wirsing'}),
    low('vegetable', ['courgette', 'Zucchini', 'Courgette', 'Cucurbita pepo', [0.6, 1], 1, '#5d8a3c', 'sun'], {base: 'arch', leaf: 'lobed', leaves: 26, high: 1, wide: 0.9, ...face('lily', 4, 0.12, {low: 0.6})}, {...bloom('#f0b522', 6, 9), years: 1, words: 'kürbis'}),
    low('fruit', ['strawberry', 'Erdbeere', 'Strawberry', 'Fragaria × ananassa', [0.25, 0.35], 6, '#5c9140', 'sun'], {base: 'dome', leaf: 'strawberry', leaves: 38, high: 0.95, wide: 1, ...face('blossom', 8, 0.16, {low: 0.5})}, {...bloom('#f6f5ee', 5, 6), rows: true}),
    low('vegetable', ['rhubarb', 'Rhabarber', 'Rhubarb', 'Rheum rhabarbarum', [0.7, 1.2], 1, '#5f9040', 'half'], {base: 'arch', leaf: 'kale', leaves: 22, high: 1, wide: 0.85}, {bark: '#a8434a'}),
];
const WATER: Species[] = [
    low('water', ['water-lily', 'Seerose', 'Water lily', 'Nymphaea', [0.12, 1.2], 1, '#4f7f3f', 'sun'], {base: 'pads', leaf: 'waterlily', leaves: 24, high: 0.3, wide: 0.42, ...face('magnolia', 4, 0.13, {low: 0.2})}, {...bloom('#f0c3d2', 6, 9), words: 'seerosen schwimmblatt'}),
    low('water', ['cattail', 'Rohrkolben', 'Cattail', 'Typha latifolia', [1.8, 0.6], 4, '#7c9f54', 'sun'], {base: 'blades', leaf: 'reedmace', leaves: 24, high: 1, wide: 0.38, arch: 0.12}, {words: 'schilfkolben ufer'}),
    low('water', ['reed', 'Schilf', 'Reed', 'Phragmites australis', [2.5, 0.8], 3, '#86a056', 'sun'], {base: 'fan', leaf: 'bamboo', leaves: 62, high: 0.9, wide: 0.28, uneven: 0.25, ...spike('plume', 13, 0.14, 2.4, {low: 0.2})}, {...bloom('#a48b74', 7, 9), words: 'schilfrohr ufer'}),
    low('water', ['iris-yellow', 'Sumpf-Schwertlilie', 'Yellow flag', 'Iris pseudacorus', [1, 0.5], 5, '#6d9a4c', 'half'], {base: 'blades', leaf: 'sword', leaves: 24, high: 0.86, wide: 0.45, arch: 0.15, ...face('iris', 7, 0.22, {low: 0.25})}, {...bloom('#edc81f', 5, 6), poisonous: true, words: 'iris ufer'}),
    low('water', ['pickerel', 'Hechtkraut', 'Pickerelweed', 'Pontederia cordata', [0.7, 0.45], 5, '#5d9145', 'sun'], {base: 'arch', leaf: 'bigleaf', leaves: 24, high: 0.8, wide: 0.5, ...spike('foxtail', 7, 0.15, 1.7, {low: 0.15})}, {...bloom('#6b72c6', 6, 9), words: 'ufer'}),
];

type Climber = [id: string, de: string, en: string, botanical: string, years: number, leaf: string, light: Light];
/** As wide and high as somebody lets them: what is here is what one begins with. */
const climber = ([id, de, en, botanical, years, leaf, light]: Climber, climb: ClimbShape, more: Partial<Species> = {}): Species =>
    ({id, name: {de, en}, botanical, type: 'garden-climber', planted: [1.5, 0.8], grown: [3, 2.5], years, leaf, light, bark: '#7a6654', habit: {climb}, ...more, words: `kletterpflanze rankpflanze climber ${more.words ?? ''}`.trim()});
const CLIMBERS: Species[] = [
    climber(['ivy', 'Efeu', 'Ivy', 'Hedera helix', 10, '#3f6a34', 'shade'], {leaf: 'ivy', cover: 1.15}, {evergreen: true, poisonous: true, words: 'fassadenbegrünung'}),
    climber(['boston-ivy', 'Wilder Wein', 'Boston ivy', 'Parthenocissus tricuspidata', 8, '#5f8c3c', 'sun'], {leaf: 'vine', cover: 1.1}, {words: 'fassadenbegrünung jungfernrebe'}),
    climber(['hydrangea-climbing', 'Kletterhortensie', 'Climbing hydrangea', 'Hydrangea petiolaris', 12, '#5a8a3e', 'shade'], {leaf: 'round', cover: 1, bloom: {cell: 'umbel', count: 46, size: 0.2}}, {...bloom('#f3f2e6', 6, 7), words: 'hortensie'}),
    climber(['clematis', 'Waldrebe', 'Clematis', 'Clematis-Hybriden', 5, '#62883f', 'half'], {leaf: 'ovate', cover: 0.75, bloom: {cell: 'clematis', count: 70, size: 0.13}}, {...bloom('#7a56b8', 5, 9), words: 'klematis'}),
    climber(['wisteria', 'Blauregen', 'Wisteria', 'Wisteria sinensis', 10, '#7fa04c', 'sun'], {leaf: 'pinnate', cover: 0.85, bloom: {cell: 'wisteria', count: 80, size: 0.2, hangs: true}}, {...bloom('#9a86cf', 4, 5), poisonous: true, words: 'glyzinie'}),
    climber(['rose-climbing', 'Kletterrose', 'Climbing rose', 'Rosa (Kletterrosen)', 5, '#4f7a3c', 'sun'], {leaf: 'ovate', cover: 0.8, bloom: {cell: 'rose', count: 90, size: 0.1}}, {...bloom('#d5607f', 6, 9), bark: '#5f7143', words: 'rose'}),
    climber(['grapevine', 'Weinrebe', 'Grapevine', 'Vitis vinifera', 6, '#719a3f', 'sun'], {leaf: 'vine', cover: 0.85, fruit: {cell: 'berries', count: 22, size: 0.17, hangs: true}}, {fruit: {color: '#5d4a78'}, words: 'wein trauben'}),
    climber(['honeysuckle', 'Geißblatt', 'Honeysuckle', 'Lonicera caprifolium', 6, '#6b9149', 'half'], {leaf: 'ovate', cover: 0.85, bloom: {cell: 'bells', count: 70, size: 0.14}}, {...bloom('#efd9a4', 5, 7), poisonous: true, words: 'jelängerjelieber'}),
];
export const LOW: readonly Species[] = [...PERENNIALS, ...GRASSES, ...BULBS, ...KITCHEN, ...WATER, ...CLIMBERS];

/** One kind of a bed: what, and on how much of it. */
export interface Share { species: string; share: number; perM2?: number }
export interface Mix { id: string; name: Text; planting: readonly Share[] }
const mixOf = (id: string, de: string, en: string, parts: Record<string, number>): Mix => ({id, name: {de, en}, planting: Object.entries(parts).map(([species, share]) => ({species, share}))});
export const MIXES: readonly Mix[] = [
    mixOf('dry', 'Sonnig und trocken', 'Sunny and dry', {lavender: 0.25, 'sage-wood': 0.2, yarrow: 0.15, stonecrop: 0.15, 'feather-grass': 0.15, thyme: 0.1}),
    mixOf('half', 'Halbschatten', 'Partial shade', {cranesbill: 0.3, 'lady-mantle': 0.25, astilbe: 0.2, hosta: 0.15, sedge: 0.1}),
    mixOf('shade', 'Schatten', 'Shade', {fern: 0.25, hosta: 0.25, pachysandra: 0.2, periwinkle: 0.15, sedge: 0.15}),
    mixOf('grasses', 'Gräser', 'Grasses', {'fountain-grass': 0.3, 'reed-grass': 0.25, 'feather-grass': 0.2, fescue: 0.15, miscanthus: 0.1}),
    mixOf('cottage', 'Bauerngarten', 'Cottage garden', {phlox: 0.2, daisy: 0.2, peony: 0.15, delphinium: 0.15, echinacea: 0.15, 'lady-mantle': 0.15}),
    mixOf('cover', 'Bodendecker', 'Ground cover', {cranesbill: 0.35, periwinkle: 0.25, 'phlox-creeping': 0.2, aubrieta: 0.2}),
    mixOf('vegetables', 'Gemüse', 'Vegetables', {tomato: 0.25, lettuce: 0.25, cabbage: 0.25, strawberry: 0.25}),
];
