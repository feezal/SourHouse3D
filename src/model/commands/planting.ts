// What is done with the plants of hedges and beds.
import {MIXES} from '../../catalog/plants/low.ts';
import {speciesById} from '../../catalog/plants/species.ts';
import {surfaceOf, zoneSettings, zoneShape} from '../../geom/outside.ts';
import {IN_BED, bedPlants, mixOfPlanting, perM2Of, sharesOf} from '../../geom/planting.ts';
import {newId} from '../doc.ts';
import type {Barrier, HomeDoc, Id, Zone} from '../types.ts';

/** What can be planted. Water bears what floats and what stands at its edge. */
export const isPlantable = (z: Pick<Zone, 'kind'>): boolean => ['flowerbed', 'soil', 'gravel', 'water'].includes(z.kind);

/** A mix instead of what was there; 'none': nothing, 'own': what there is, to be changed. */
export function setMix(z: Zone, mix: string): void {
    const m = MIXES.find(x => x.id === mix);
    if (m) z.planting = m.planting.map(p => ({...p}));
    else if (mix === 'none') delete z.planting;
}
/** Another species is given as much as the others have on average. */
export function addToBed(z: Zone, species: string): void {
    const all = z.planting ?? [];
    if (!speciesById(species) || all.some(p => p.species === species)) return;
    z.planting = [...all, {species, share: all.length ? all.reduce((s, p) => s + p.share, 0) / all.length : 1}];
    evenOut(z);
}
/** A species gets this much of the bed, 0…1; the others share the rest as they did. */
export function setShare(z: Zone, species: string, share: number): void {
    const all = z.planting ?? [], rest = all.filter(p => p.species !== species), sum = rest.reduce((s, p) => s + p.share, 0), own = rest.length ? Math.max(0, Math.min(1, share)) : 1;
    for (const p of all) p.share = p.species === species ? own : sum > 0 ? (p.share / sum) * (1 - own) : 0;
    evenOut(z);
}
function evenOut(z: Zone): void {
    const all = (z.planting ?? []).filter(p => p.share > 1e-6), sum = all.reduce((s, p) => s + p.share, 0);
    if (!all.length) return void delete z.planting;
    for (const p of all) p.share = Math.round((p.share / sum) * 1e4) / 1e4;
    z.planting = all;
}
/** The plants of a bed become pieces of their own, each where it stands; the bed is left as earth. */
export function resolvePlanting(d: HomeDoc, id: Id): Id[] {
    const z = d.zones[id], level = d.levels.find(l => l.id === z?.levelId), set = z && zoneSettings(d, z.levelId).get(id);
    if (!z || !level || !set) return [];
    const s = zoneShape(z, set), shares = sharesOf(z.planting), made: Id[] = [], cm = (v: number): number => Math.round(v * 100) / 100;
    bedPlants(s).forEach((g, k) => {
        const [h, w] = g.species.grown, own = g.species.perM2, tight = IN_BED(own, perM2Of(shares[k]!));
        for (const p of g.places) {
            const item = newId('item'), wide = cm(w * p.size * tight);
            d.items[item] = {id: item, levelId: z.levelId, type: g.species.type, params: {species: g.species.id, seed: p.variant + 1}, x: p.x, y: p.y, elevation: Math.round((surfaceOf(s, p) - level.elevation) * 1e4) / 1e4, rotation: p.turn, w: wide, d: wide, h: cm(h * p.size)};
            made.push(item);
        }
    });
    delete z.planting;
    // without them a flower bed would grow the flowers of no name it had before there were species
    if (z.kind === 'flowerbed') { z.kind = 'soil'; if (z.finish.material === 'flower-bed') z.finish = {material: 'soil'}; }
    return made;
}

/** A hedge of this species; '': only green, as older ones are. */
export function setHedgeSpecies(b: Barrier, species: string): void {
    if (species) {
        b.species = species;
        // it has the colour of its leaves
        delete b.finish;
        delete b.style;
    } else {
        for (const k of ['species', 'cut', 'thickness', 'perMetre'] as const) delete b[k];
    }
}
export {mixOfPlanting};
