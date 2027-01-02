// Hedges and beds in the words of the assistant: what it may write, and what it reads.

import {MIXES, LOW} from '../catalog/plants/low.ts';
import {SPECIES, speciesById, type Species} from '../catalog/plants/species.ts';
import {bedPlantsOf, HEDGE_SPECIES, hedgeCut, hedgePlants, hedgeThickness, MIXED_HEDGE} from '../geom/planting.ts';
import type {Barrier, HomeDoc, Id, Zone} from '../model/types.ts';
import {Problem} from './refs.ts';

const n = (v: number): string => String(Math.round(v * 100) / 100);
/** what is planted by the square metre */
export const IN_BEDS: readonly Species[] = LOW.filter(s => s.perM2);

export function hedgeKind(id: string): string {
    if (id === MIXED_HEDGE || HEDGE_SPECIES.some(s => s.id === id)) return id;
    throw new Problem(`no hedge is made of ${id}; there are ${HEDGE_SPECIES.map(s => s.id).join(', ')}, ${MIXED_HEDGE}`);
}

/** The name of a mix, or "lavender 40, catmint 60"; without numbers all have the same share. */
export function plantingOf(text: string): NonNullable<Zone['planting']> {
    const t = text.trim(), mix = MIXES.find(m => m.id === t);
    if (mix) return structuredClone([...mix.planting]);
    if (!t || t === 'none') return [];
    const all = t.split(/[,;]/).map(x => x.trim()).filter(Boolean).map(x => {
        const [, species = x, share] = /^([a-z-]+)\s*:?\s*(\d+(?:\.\d+)?)?\s*%?$/.exec(x) ?? [];
        if (!speciesById(species)) throw new Problem(`there is no plant ${species}; mixes: ${MIXES.map(m => m.id).join(', ')}; species: ${IN_BEDS.map(s => s.id).join(', ')}, and the shrubs ${SPECIES.filter(s => s.type === 'garden-shrub').map(s => s.id).join(', ')}`);
        return {species, share: share === undefined ? 1 : Number(share)};
    });
    const sum = all.reduce((s, p) => s + p.share, 0);
    if (!(sum > 0)) throw new Problem('the shares of the plants are all 0');
    return all.map(p => ({...p, share: Math.round((p.share / sum) * 1e4) / 1e4}));
}

export const hedgeText = (b: Barrier): string => (b.kind === 'hedge' && b.species ? ` of ${b.species}, cut ${hedgeCut(b)}, ${n(hedgeThickness(b))} thick, ${hedgePlants(b)} plants` : '');
export function plantingText(doc: HomeDoc, id: Id): string {
    const groups = bedPlantsOf(doc, id);
    return groups.length ? ` planted with ${groups.map(g => `${g.count} ${g.species.id}`).join(', ')}` : '';
}
