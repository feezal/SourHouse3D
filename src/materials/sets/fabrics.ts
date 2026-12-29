// Soft things: upholstery, curtains, carpets, leather, wicker.
import {num, select, swatch, t, variation} from '../params.ts';
import type {MaterialDef} from '../types.ts';

const textiles = [
    swatch('Naturweiß', 'Off-white', '#e6e0d4'), swatch('Beige', 'Beige', '#cbbba3'), swatch('Hellgrau', 'Light grey', '#b9b9b6'), swatch('Grau', 'Grey', '#858686'), swatch('Anthrazit', 'Anthracite', '#4a4c50'),
    swatch('Dunkelblau', 'Dark blue', '#35465f'), swatch('Taubenblau', 'Dove blue', '#7c93a5'), swatch('Petrol', 'Petrol', '#2f5f68'), swatch('Salbei', 'Sage', '#96a38c'), swatch('Moosgrün', 'Moss green', '#58653f'),
    swatch('Senf', 'Mustard', '#c1953c'), swatch('Terrakotta', 'Terracotta', '#b1634a'), swatch('Altrosa', 'Dusky pink', '#c99d95'), swatch('Rot', 'Red', '#9c3531'),
];

export const fabrics: MaterialDef[] = [
    {
        id: 'fabric', name: t('Stoff', 'Fabric'), category: 'fabric', uses: ['furniture'], keywords: ['stoff', 'polster', 'sofa', 'vorhang', 'leinen', 'cord', 'samt', 'upholstery', 'curtain', 'velvet', 'linen'],
        color: '#a8a59f', tintable: true, swatches: textiles, roughness: 0.95, relief: 0.001,
        params: [select('weave', t('Gewebe', 'Weave'), 'plain', [
            ['plain', 'Leinwand', 'Plain'], ['coarse', 'Grob gewebt', 'Coarse'], ['twill', 'Köper', 'Twill'], ['velvet', 'Samt', 'Velvet'], ['corduroy', 'Cord', 'Corduroy'], ['knit', 'Strick', 'Knit'], ['boucle', 'Bouclé', 'Bouclé'], ['smooth', 'Glatt', 'Smooth'],
        ])],
        presets: [
            {id: 'linen', name: t('Leinen', 'Linen'), color: '#cbbba3', params: {weave: 'plain'}}, {id: 'velvet', name: t('Samt', 'Velvet'), color: '#2f5f68', params: {weave: 'velvet'}}, {id: 'corduroy', name: t('Cord', 'Corduroy'), color: '#b1634a', params: {weave: 'corduroy'}},
            {id: 'boucle', name: t('Bouclé', 'Bouclé'), color: '#e6e0d4', params: {weave: 'boucle'}}, {id: 'knit', name: t('Strick', 'Knit'), color: '#b9b9b6', params: {weave: 'knit'}},
        ],
    },
    {
        id: 'fabric-sheer', name: t('Gardine', 'Sheer curtain'), category: 'fabric', uses: ['furniture'], keywords: ['gardine', 'vorhang', 'transparent', 'sheer', 'voile'],
        color: '#f3f1ea', tintable: true, swatches: textiles, roughness: 0.95, opacity: 0.55,
    },
    {
        id: 'leather', name: t('Leder', 'Leather'), category: 'fabric', uses: ['furniture'], keywords: ['leder', 'sofa', 'leather'],
        color: '#7a4d33', tintable: true, roughness: 0.5, relief: 0.0008,
        swatches: [swatch('Cognac', 'Cognac', '#94562f'), swatch('Braun', 'Brown', '#7a4d33'), swatch('Dunkelbraun', 'Dark brown', '#46301f'), swatch('Schwarz', 'Black', '#262524'), swatch('Weiß', 'White', '#e6e1d8'), swatch('Beige', 'Beige', '#c3ab8b'), swatch('Rot', 'Red', '#7e2c28')],
    },
    {
        id: 'carpet', name: t('Teppichboden', 'Carpet'), category: 'carpet', uses: ['floor', 'furniture'], keywords: ['teppich', 'teppichboden', 'auslegware', 'sisal', 'carpet', 'rug'],
        color: '#a9a196', tintable: true, swatches: textiles, roughness: 1, relief: 0.004,
        params: [select('pile', t('Art', 'Pile'), 'velour', [['velour', 'Velours', 'Velour'], ['loop', 'Schlinge', 'Loop'], ['shag', 'Hochflor', 'Shag'], ['sisal', 'Sisal', 'Sisal'], ['tiles', 'Teppichfliesen', 'Carpet tiles']]), variation(0.4)],
        presets: [
            {id: 'velour', name: t('Velours', 'Velour'), params: {pile: 'velour'}}, {id: 'loop', name: t('Schlingenware', 'Loop pile'), color: '#858686', params: {pile: 'loop'}}, {id: 'shag', name: t('Hochflor', 'Shag'), color: '#e6e0d4', params: {pile: 'shag'}},
            {id: 'sisal', name: t('Sisal', 'Sisal'), color: '#c3ab80', params: {pile: 'sisal'}}, {id: 'tiles', name: t('Teppichfliesen', 'Carpet tiles'), color: '#5b6068', params: {pile: 'tiles'}},
        ],
    },
    {
        id: 'rug', name: t('Teppich gemustert', 'Patterned rug'), category: 'carpet', uses: ['furniture', 'floor'], keywords: ['teppich', 'läufer', 'kelim', 'berber', 'rug', 'kilim'],
        color: '#e2dbcd', tintable: true, swatches: textiles, roughness: 1, relief: 0.004,
        params: [
            select('motif', t('Muster', 'Motif'), 'berber', [['berber', 'Berber-Rauten', 'Berber diamonds'], ['stripes', 'Streifen', 'Stripes'], ['kilim', 'Kelim', 'Kilim'], ['check', 'Karo', 'Check'], ['zigzag', 'Zickzack', 'Zigzag']]),
            select('second', t('Musterfarbe', 'Motif colour'), '#4a4c50', [['#4a4c50', 'Anthrazit', 'Anthracite'], ['#858686', 'Grau', 'Grey'], ['#35465f', 'Dunkelblau', 'Dark blue'], ['#b1634a', 'Terrakotta', 'Terracotta'], ['#58653f', 'Moosgrün', 'Moss green'], ['#e6e0d4', 'Naturweiß', 'Off-white']]),
            num('size', t('Mustergröße', 'Motif size'), 0.3, 0.05, 1, 0.01),
        ],
    },
    {
        id: 'wicker', name: t('Geflecht', 'Wicker'), category: 'fabric', uses: ['furniture', 'outdoor'], keywords: ['rattan', 'geflecht', 'korb', 'weide', 'wiener geflecht', 'wicker', 'basket'],
        color: '#b58d5b', tintable: true, roughness: 0.7, relief: 0.004,
        swatches: [swatch('Natur', 'Natural', '#b58d5b'), swatch('Hell', 'Light', '#d3b98e'), swatch('Braun', 'Brown', '#6b4a33'), swatch('Grau', 'Grey', '#7f7d79'), swatch('Schwarz', 'Black', '#2e2d2c')],
        params: [num('size', t('Strangbreite', 'Strand width'), 0.008, 0.003, 0.03, 0.001)],
    },
    {
        id: 'paper-crinkled', name: t('Knitterpapier', 'Crinkled paper'), category: 'fabric', uses: ['furniture'], keywords: ['papier', 'reispapier', 'japanpapier', 'lampenschirm', 'paper', 'rice paper', 'lampshade'],
        color: '#f7f4ea', tintable: true, roughness: 0.92, relief: 0.003,
        swatches: [swatch('Naturweiß', 'Off-white', '#f7f4ea'), swatch('Weiß', 'White', '#fbfbf8'), swatch('Creme', 'Cream', '#eadcba'), swatch('Sand', 'Sand', '#d3bd97'), swatch('Orange', 'Orange', '#d98a4a'), swatch('Rot', 'Red', '#b1423a'), swatch('Hellgrau', 'Light grey', '#c4c3bf')],
    },
];
