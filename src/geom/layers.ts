// What an area outside is built of, and what the list of quantities reckons with where nobody measured anything.
import type {Text} from '../catalog/types.ts';
import type {HomeDoc, Layer, Zone} from '../model/types.ts';
import {slabsOf} from './shape.ts';

export const LAYER_NAMES: Record<Layer['what'], Text> = {
    slab: {de: 'Belag', en: 'Paving'}, grit: {de: 'Splittbett', en: 'Grit bed'}, gravel: {de: 'Kies', en: 'Gravel'}, ballast: {de: 'Schotter', en: 'Crushed stone'}, topsoil: {de: 'Oberboden', en: 'Topsoil'},
};
/** As one builds it on ordinary ground, from above; a path or a terrace, and where cars drive. */
export function usualLayers(z: Pick<Zone, 'kind' | 'use' | 'finish'>): Layer[] {
    const drive = z.use === 'drive';
    // stone that is laid in grit is thicker under a car; concrete and other poured things are one slab
    if (z.kind === 'paving') return [{what: 'slab', thickness: drive ? 0.08 : 0.04}, {what: 'grit', thickness: 0.04}, {what: 'ballast', thickness: drive ? 0.3 : 0.2}];
    if (z.kind === 'gravel') return [{what: 'gravel', thickness: 0.05}, {what: 'ballast', thickness: drive ? 0.3 : 0.15}];
    return z.kind === 'deck' ? [{what: 'gravel', thickness: 0.1}] : [];
}
/** Single slabs in the lawn, a raised bed and water have their own way. */
export const layersOf = (z: Zone): Layer[] => (z.raised || slabsOf(z).length || z.stepping ? [] : z.layers ?? usualLayers(z));

export interface Assumption { name: Text; unit: string; value: number; step: number; most: number }
const a = (de: string, en: string, unit: string, value: number, step: number, most: number): Assumption => ({name: {de, en}, unit, value, step, most});
export const ASSUME = {
    waste: a('Verschnitt bei Belägen und Einfassungen', 'Waste of paving and edging', '%', 5, 1, 50),
    tBallast: a('Schotter, verdichtet', 'Crushed stone, compacted', 't/m³', 2, 0.05, 4),
    tGrit: a('Splitt, verdichtet', 'Grit, compacted', 't/m³', 1.7, 0.05, 4),
    tGravel: a('Kies', 'Gravel', 't/m³', 1.7, 0.05, 4),
    tTopsoil: a('Oberboden, gesetzt', 'Topsoil, settled', 't/m³', 1.6, 0.05, 4),
    tStone: a('Mauer aus Naturstein, mit Fugen', 'Natural stone wall with its joints', 't/m³', 2.2, 0.05, 4),
    tGabion: a('Füllung der Gabionen', 'Filling of gabions', 't/m³', 1.7, 0.05, 4),
    haunch: a('Beton je Meter Einfassung', 'Concrete for each metre of edging', 'm³/m', 0.04, 0.005, 1),
    footing: a('Tiefe der Betonfundamente unter Mauern', 'Depth of concrete footings under walls', 'm', 0.8, 0.05, 3),
    bedding: a('Schotter unter Trockenmauern, Gabionen und Schwellen', 'Crushed stone under dry-stone walls, gabions and sleepers', 'm', 0.3, 0.05, 2),
    stepBase: a('Schotter unter Gartenstufen', 'Crushed stone under garden steps', 'm', 0.2, 0.05, 2),
    pondDepth: a('Mittlere Tiefe von Teichen', 'Mean depth of ponds', 'm', 0.6, 0.05, 5),
    poolDepth: a('Mittlere Tiefe von Pools', 'Mean depth of pools', 'm', 1.4, 0.05, 5),
    liner: a('Folie: Zugabe für den Rand, je Seite', 'Liner: added for the edge, each side', 'm', 0.5, 0.05, 3),
} satisfies Record<string, Assumption>;
export type AssumeKey = keyof typeof ASSUME;
export const assumed = (doc: Pick<HomeDoc, 'site'>, key: AssumeKey): number => doc.site.assume?.[key] ?? ASSUME[key].value;
