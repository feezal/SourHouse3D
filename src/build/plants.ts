// Hedges by species and planted beds: many plants in few parts. The mesh of a part has their plain forms, for files and the pointer; `grove` says
// which plants they are, and the view draws each of them in the detail it needs.
import {MeshBuilder, type V3} from '../geom/mesh.ts';
import {IN_BED, bedPlants, hedgeCut, hedgeSpecies, hedgeThickness, perM2Of, sharesOf} from '../geom/planting.ts';
import {runsOf, surfaceOf, type ZoneShape} from '../geom/outside.ts';
import {HEDGE_END, choiceOf, hedgeChoice, plantForm, type PlantSlot} from '../catalog/plants/form.ts';
import type {Species} from '../catalog/plants/species.ts';
import {itemType, resolveParams, slotsOf} from '../catalog/index.ts';
import type {Barrier, EntityRef, Finish} from '../model/types.ts';
import type {Grown, Part} from './types.ts';

/** What a species wears in a slot. */
function worn(s: Species, slot: PlantSlot): Finish {
    const type = itemType(s.type)!;
    return slotsOf(type, resolveParams(type, {species: s.id})).find(x => x.id === slot)!.finish;
}
/** One part for each thing that is worn. */
export function grove(s: Species, plants: readonly Grown[], o: {key: string; ref: EntityRef; levelId: string; role: Part['role']; leaves?: Finish | undefined}): Part[] {
    const by = new Map<PlantSlot, {b: MeshBuilder; plants: Grown[]}>();
    for (const p of plants) {
        const c = Math.cos(p.turn), n = Math.sin(p.turn), {w, h, d} = p.size, turned = (x: number, y: number, z: number): V3 => [x * c + z * n, y, z * c - x * n];
        for (const f of plantForm(p.choice, 'file')) {
            let g = by.get(f.slot);
            if (!g) by.set(f.slot, g = {b: new MeshBuilder(), plants: []});
            g.b.append(f.mesh, q => { const [x, y, z] = turned(q[0] * w, q[1] * h, q[2] * d); return [x + p.at[0], y + p.at[1], z + p.at[2]]; }, q => turned(...q));
            g.plants.push(p);
        }
    }
    return [...by].map(([slot, g]): Part => ({
        key: `${o.key}:${s.id}:${slot}`, ref: {...o.ref, part: slot === 'leaves' ? 'foliage' : slot}, levelId: o.levelId, role: o.role, mesh: g.b.build(), finish: slot === 'leaves' && o.leaves ? o.leaves : worn(s, slot), ...(slot === 'trunk' ? {} : {doubleSided: true}), grove: {slot, plants: g.plants},
    }));
}

/** A hedge of a species: cut ones are laid of pieces, free ones stand shrub by shrub. */
export function hedgeOf(b: Barrier, y: number, lift: (x: number, z: number) => number = () => 0): Part[] {
    const kinds = hedgeSpecies(b), cut = hedgeCut(b), h = Math.max(0.1, b.height), t = hedgeThickness(b), runs = runsOf(b), plants = new Map<Species, Grown[]>();
    let n = 0;
    const put = (s: Species, x: number, z: number, more: Omit<Grown, 'at'>): void => { plants.set(s, [...(plants.get(s) ?? []), {...more, at: [x, y + lift(x, z), z]}]); n++; };
    for (const [k, r] of runs.entries()) {
        const along = -Math.atan2(r.u.y, r.u.x);
        if (cut === 'loose') {
            const wide = Math.min(t, Math.max(0.2, r.length)), many = Math.max(1, Math.round(Math.max(0, r.length - wide) / (t * 0.5)) + 1);
            // the corner belongs to one of the two
            for (let i = k || b.closed ? 1 : 0; i < many; i++) {
                const s = kinds[n % kinds.length]!, at = many === 1 ? r.length / 2 : wide / 2 + ((r.length - wide) * i) / (many - 1), q = (n * 0.618034) % 1, tall = kinds.length > 1 ? Math.min(h, s.grown[0]) : h;
                // shrubs reach over the line that is shears' work elsewhere
                const size = {w: t * 1.3, d: t * 1.3, h: tall * (i % 3 ? 0.86 + 0.14 * q : 1)}, choice = choiceOf(s, size.h, {shape: s.type === 'garden-tree' ? 'bush' : 'usual', density: 0.9, fruit: false, bloom: kinds.length > 1 && !!s.bloom && s.bloom.from > 3, seed: 1 + (n % 4)});
                put(s, r.a.x + r.u.x * at, r.a.y + r.u.y * at, {choice, size, turn: q * 6.2832});
            }
            continue;
        }
        // at a corner both go on to its outer side
        const closed = b.closed ?? false, before = k || closed ? t / 2 : -HEDGE_END, after = k < runs.length - 1 || closed ? t / 2 : -HEDGE_END, length = Math.max(0.1, r.length + before + after), piece = cut === 'waves' ? 2 : 1, many = Math.max(1, Math.round(length / piece)), l = length / many;
        for (let i = 0; i < many; i++) {
            const ends = i === 0 || i === many - 1, at = -before + l * (i + 0.5);
            // every other one the other way round: nobody finds the piece that comes again
            put(kinds[0]!, r.a.x + r.u.x * at, r.a.y + r.u.y * at, {choice: hedgeChoice(kinds[0]!, cut, {h, t}, ends, (i * 3 + k) % 4), size: {w: l, h, d: t}, turn: along + (i % 2 ? Math.PI : 0)});
        }
    }
    return [...plants].flatMap(([s, list]) => grove(s, list, {key: `barrier:${b.id}`, ref: {kind: 'barrier', id: b.id}, levelId: b.levelId, role: 'barrier', leaves: kinds.length === 1 ? b.finish : undefined}));
}

/** The plants of a bed, as large as they are in their third summer. */
export function bedOf(s: ZoneShape): Part[] {
    const z = s.zone, shares = sharesOf(z.planting);
    return bedPlants(s).flatMap((g, k) => {
        const wide = IN_BED(g.species.perM2, perM2Of(shares[k]!)), [h, w] = g.species.grown;
        return grove(g.species, g.places.map((p): Grown => {
            const size = {w: w * p.size * wide, d: w * p.size * wide, h: h * p.size};
            return {choice: choiceOf(g.species, h, {bloom: !!g.species.bloom, density: 0.8, seed: p.variant + 1}), size, at: [p.x, surfaceOf(s, p) - 0.01, p.y], turn: (p.turn * Math.PI) / 180};
        }), {key: `zone:${z.id}`, ref: {kind: 'zone', id: z.id}, levelId: z.levelId, role: 'zone'});
    });
}
