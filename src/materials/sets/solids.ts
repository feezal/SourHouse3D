// Plain surfaces of furniture, fittings and frames: a colour and how it shines. Hardly any of them has a texture.
import {num, select, swatch, t} from '../params.ts';
import type {Look, MaterialDef} from '../types.ts';

const furniture = [
    swatch('Weiß', 'White', '#f2f1ed'), swatch('Cremeweiß', 'Cream', '#ebe4d5'), swatch('Hellgrau', 'Light grey', '#c8c9c8'), swatch('Kieselgrau', 'Pebble grey', '#a5a49d'), swatch('Anthrazit', 'Anthracite', '#3f4246'), swatch('Schwarz', 'Black', '#232324'),
    swatch('Salbei', 'Sage', '#9dab93'), swatch('Dunkelgrün', 'Dark green', '#33503f'), swatch('Nachtblau', 'Midnight blue', '#2b3a53'), swatch('Hellblau', 'Light blue', '#a6bfce'), swatch('Rot', 'Red', '#a83230'), swatch('Gelb', 'Yellow', '#e0b43a'), swatch('Altrosa', 'Dusky pink', '#cfa59b'),
];
const car = [
    swatch('Weiß', 'White', '#eceded'), swatch('Silber', 'Silver', '#b4b8ba'), swatch('Grau', 'Grey', '#74797d'), swatch('Anthrazit', 'Anthracite', '#3a3e42'), swatch('Schwarz', 'Black', '#141517'), swatch('Blau', 'Blue', '#3f6f96'),
    swatch('Dunkelblau', 'Dark blue', '#1d3050'), swatch('Rot', 'Red', '#a3211f'), swatch('Grün', 'Green', '#3e5a48'), swatch('Beige', 'Beige', '#b9aa8f'), swatch('Orange', 'Orange', '#c8622a'), swatch('Gelb', 'Yellow', '#dfb431'),
];
const ral = [
    swatch('RAL 9016 Verkehrsweiß', 'RAL 9016 Traffic white', '#f1f0ea'), swatch('RAL 9006 Weißaluminium', 'RAL 9006 White aluminium', '#a1a1a0'), swatch('RAL 7016 Anthrazitgrau', 'RAL 7016 Anthracite grey', '#383e42'),
    swatch('RAL 7035 Lichtgrau', 'RAL 7035 Light grey', '#c5c7c4'), swatch('RAL 8014 Sepiabraun', 'RAL 8014 Sepia brown', '#4a3526'), swatch('RAL 8003 Golden Oak', 'RAL 8003 Golden oak', '#7e4b26'), swatch('RAL 6005 Moosgrün', 'RAL 6005 Moss green', '#0f4336'), swatch('RAL 5010 Enzianblau', 'RAL 5010 Gentian blue', '#004f7c'), swatch('RAL 3003 Rubinrot', 'RAL 3003 Ruby red', '#861a22'),
];
const metalKinds: Record<string, {de: string; en: string} & Pick<Look, 'color' | 'roughness' | 'metalness'>> = {
    steel: {de: 'Edelstahl gebürstet', en: 'Brushed steel', color: '#b9bab9', roughness: 0.38, metalness: 0.9},
    chrome: {de: 'Chrom', en: 'Chrome', color: '#dadcdd', roughness: 0.08, metalness: 1},
    aluminium: {de: 'Aluminium', en: 'Aluminium', color: '#c4c6c7', roughness: 0.45, metalness: 0.85},
    brass: {de: 'Messing', en: 'Brass', color: '#c5a05a', roughness: 0.28, metalness: 0.95},
    gold: {de: 'Gold', en: 'Gold', color: '#d6b05c', roughness: 0.2, metalness: 1},
    copper: {de: 'Kupfer', en: 'Copper', color: '#bd7c5b', roughness: 0.3, metalness: 0.95},
    bronze: {de: 'Bronze', en: 'Bronze', color: '#7b5d3f', roughness: 0.4, metalness: 0.85},
    black: {de: 'Schwarz matt', en: 'Matt black', color: '#29292a', roughness: 0.55, metalness: 0.4},
    white: {de: 'Weiß beschichtet', en: 'White coated', color: '#ecebe7', roughness: 0.5, metalness: 0.05},
    iron: {de: 'Schmiedeeisen', en: 'Wrought iron', color: '#3b3a39', roughness: 0.7, metalness: 0.6},
    galvanised: {de: 'Verzinkt', en: 'Galvanised', color: '#a9afb1', roughness: 0.5, metalness: 0.75},
};
const glossLook = (levels: Record<string, number>, def: string): MaterialDef['look'] => f => ({roughness: levels[String(f.params?.gloss ?? def)] ?? levels[def]!});
const gloss = (def: string) => select('gloss', t('Glanz', 'Gloss'), def, [['matt', 'Matt', 'Matt'], ['satin', 'Seidenmatt', 'Satin'], ['high', 'Hochglanz', 'High gloss']]);

export const solids: MaterialDef[] = [
    {
        id: 'lacquer', name: t('Lack', 'Lacquer'), category: 'paint', uses: ['furniture', 'joinery'], keywords: ['lack', 'möbel', 'mdf', 'hochglanz', 'folie', 'weiß', 'lacquer', 'gloss'],
        color: '#f2f1ed', tintable: true, swatches: furniture, roughness: 0.42, params: [gloss('satin')], look: glossLook({matt: 0.7, satin: 0.42, high: 0.08}, 'satin'),
    },
    {
        id: 'car-paint', name: t('Autolack', 'Car paint'), category: 'paint', uses: ['outdoor'], keywords: ['autolack', 'metallic', 'lack', 'fahrzeug', 'car', 'paint'],
        color: '#8b9094', tintable: true, swatches: car, roughness: 0.2, metalness: 0.35,
        params: [select('kind', t('Art', 'Kind'), 'metallic', [['metallic', 'Metallic', 'Metallic'], ['solid', 'Uni', 'Solid'], ['matt', 'Matt', 'Matt']])],
        look: f => (f.params?.kind === 'matt' ? {roughness: 0.55, metalness: 0.3} : f.params?.kind === 'solid' ? {roughness: 0.3, metalness: 0, coat: 1} : {roughness: 0.34, metalness: 0.5, coat: 1}),
    },
    {
        id: 'plastic', name: t('Kunststoff', 'Plastic'), category: 'plastic', uses: ['furniture', 'outdoor', 'joinery'], keywords: ['kunststoff', 'plastik', 'fenster', 'rahmen', 'pvc', 'plastic', 'upvc'],
        color: '#f1f0ea', tintable: true, swatches: [...ral, ...furniture.slice(4)], roughness: 0.4, params: [gloss('satin')], look: glossLook({matt: 0.65, satin: 0.4, high: 0.12}, 'satin'),
    },
    {
        id: 'metal', name: t('Metall', 'Metal'), category: 'metal', uses: ['furniture', 'outdoor', 'facade', 'joinery'], keywords: ['metall', 'edelstahl', 'chrom', 'messing', 'kupfer', 'alu', 'steel', 'brass', 'chrome'],
        color: metalKinds.steel!.color, tintable: true, swatches: ral, roughness: 0.38, metalness: 0.9,
        params: [select('kind', t('Metall', 'Metal'), 'steel', Object.entries(metalKinds).map(([id, m]) => [id, m.de, m.en]))],
        look: f => {
            const m = metalKinds[String(f.params?.kind ?? 'steel')] ?? metalKinds.steel!;
            return {color: f.color ?? m.color, roughness: m.roughness, metalness: m.metalness};
        },
        presets: Object.entries(metalKinds).map(([id, m]) => ({id, name: t(m.de, m.en), params: {kind: id}})),
    },
    {
        id: 'metal-painted', name: t('Metall lackiert', 'Painted metal'), category: 'metal', uses: ['furniture', 'outdoor', 'facade', 'joinery'], keywords: ['pulverbeschichtet', 'lackiert', 'geländer', 'ral', 'powder coated'],
        color: '#383e42', tintable: true, swatches: ral, roughness: 0.5, metalness: 0.1, params: [gloss('satin')], look: glossLook({matt: 0.7, satin: 0.5, high: 0.15}, 'satin'),
    },
    {
        id: 'glass', name: t('Glas', 'Glass'), category: 'glass', uses: ['furniture'], keywords: ['glas', 'fenster', 'scheibe', 'glass'],
        color: '#dce9ea', tintable: true, roughness: 0.03, opacity: 0.22, swatches: [swatch('Klar', 'Clear', '#dce9ea'), swatch('Grün', 'Green', '#a9c9b5'), swatch('Grau', 'Grey', '#7c8286'), swatch('Bronze', 'Bronze', '#8d745a')],
        params: [num('opacity', t('Deckkraft', 'Opacity'), 0.22, 0.05, 1, 0.01, '')], look: f => ({opacity: Number(f.params?.opacity ?? 0.22) || 0.22}),
    },
    {
        id: 'glass-frosted', name: t('Milchglas', 'Frosted glass'), category: 'glass', uses: ['furniture'], keywords: ['milchglas', 'satiniert', 'opal', 'dusche', 'lampe', 'frosted'],
        color: '#eef1ef', tintable: true, roughness: 0.75, opacity: 0.7,
    },
    {
        id: 'mirror', name: t('Spiegel', 'Mirror'), category: 'glass', uses: ['furniture', 'wall'], keywords: ['spiegel', 'mirror'],
        color: '#e9edee', tintable: false, roughness: 0.02, metalness: 1,
    },
    {
        id: 'ceramic', name: t('Sanitärkeramik', 'Sanitary ceramic'), category: 'tiles', uses: ['furniture'], keywords: ['keramik', 'waschbecken', 'wc', 'porzellan', 'vase', 'ceramic', 'porcelain'],
        color: '#f5f5f2', tintable: true, swatches: furniture, roughness: 0.12,
    },
    {
        id: 'screen', name: t('Bildschirm', 'Screen'), category: 'glass', uses: ['furniture'], keywords: ['bildschirm', 'display', 'tv', 'kochfeld', 'schwarzglas', 'screen', 'hob'],
        color: '#131416', tintable: true, roughness: 0.1,
    },
    {
        id: 'rubber', name: t('Gummi', 'Rubber'), category: 'plastic', uses: ['furniture', 'outdoor'], keywords: ['gummi', 'reifen', 'rubber', 'tyre'],
        color: '#2b2b2b', tintable: true, roughness: 0.95,
    },
    {
        id: 'paper', name: t('Papier', 'Paper'), category: 'fabric', uses: ['furniture'], keywords: ['papier', 'lampenschirm', 'bücher', 'plissee', 'paper', 'lampshade'],
        color: '#f0ebdf', tintable: true, swatches: furniture, roughness: 0.95,
    },
    {
        id: 'wax', name: t('Wachs & Seife', 'Wax'), category: 'plastic', uses: ['furniture'], keywords: ['kerze', 'wachs', 'candle', 'wax'],
        color: '#efe7d6', tintable: true, roughness: 0.6,
    },
];
