// Furniture in the taste of the 1920s to 1960s.
import {expect, it} from 'vitest';
import {allItemTypes, itemType, lightsOf, reshaped, resolveParams} from '../src/catalog/index.ts';
import {catalogueText} from '../src/assistant/knowledge.ts';
import {modern} from '../src/catalog/sets/modern.ts';
import type {MeshData} from '../src/geom/mesh.ts';
import {bodiesOf, bounds, checkSet, inside} from './catalog-kit.ts';

const apart = ['chair-swivel-leather', 'lamp-floor-cones', 'daybed-wood'];
checkSet('modern', modern.filter(x => !apart.includes(x.id)), {maxTriangles: 7000, slack: 0.03});
// five castors do not end where a rectangle does, and three shades neither
checkSet('modern, on a star and with three arms', modern.filter(x => x.id === 'chair-swivel-leather' || x.id === 'lamp-floor-cones'), {slack: 0.06});
// without its wedges it is as high as its mattress
checkSet('modern, day-bed', modern.filter(x => x.id === 'daybed-wood'), {slack: 0.03, moving: ['back']});

it('every piece of the set is marked, found by words for its kind in both languages, and says nothing but what it is', () => {
    const fold = (s: string): string => s.toLowerCase();
    const hay = (id: string): string => {
        const x = itemType(id)!;
        return fold(`${x.name.de} ${x.name.en} ${x.keywords!.join(' ')}`);
    };
    for (const x of modern) expect(x.modern, x.id).toBe(true);
    for (const [word, id] of [
        ['freischwinger', 'chair-cantilever-shell'], ['cantilever', 'chair-cantilever-shell'], ['stahlrohr', 'armchair-tube'], ['club chair', 'armchair-tube'], ['loungesessel', 'armchair-lounge'],
        ['fußhocker', 'footstool-lounge'], ['dreisitzer', 'sofa-slim'], ['tagesliege', 'daybed-wood'], ['daybed', 'daybed-wood'], ['formholz', 'chair-plywood'], ['chefsessel', 'chair-swivel-leather'],
        ['office chair', 'chair-swivel-leather'], ['schiebetüren', 'sideboard-sliding'], ['credenza', 'sideboard-sliding'], ['nierentisch', 'table-kidney'], ['coffee table', 'table-kidney'],
        ['regalsystem', 'shelf-rails'], ['kopfteil', 'bed-headboard-wide'], ['tütenlampe', 'lamp-floor-cones'], ['tischlampe', 'lamp-table-cone'], ['opalglas', 'lamp-pendant-bicone'], ['mid-century', 'sofa-slim'],
    ] as const) expect(hay(id), `${word} → ${id}`).toContain(word);
    // a living room, a dining place, a study and a bedroom can be furnished from what is marked
    const marked = allItemTypes().filter(x => x.modern);
    for (const c of ['living', 'dining', 'office', 'sleeping', 'storage', 'lighting']) expect(marked.some(x => x.category === c), c).toBe(true);
    expect(marked.length).toBeGreaterThanOrEqual(modern.length + 4);
});

it('the lamps of the set are lamps: one light for each shade, where the shade is', () => {
    for (const [id, n] of [['lamp-floor-cones', 3], ['lamp-table-cone', 1], ['lamp-pendant-bicone', 1]] as const) {
        const x = itemType(id)!, lights = lightsOf(x, x.size), parts = x.build(x.size, resolveParams(x)), b = bounds(parts.filter(p => p.glow).map(p => p.mesh));
        expect(lights, id).toHaveLength(n);
        expect(parts.some(p => p.glow), id).toBe(true);
        for (const l of lights) l.position.forEach((v, i) => {
            expect(v, `${id} ${'xyz'[i]}`).toBeGreaterThan(b.min[i]! - 0.09);
            expect(v, `${id} ${'xyz'[i]}`).toBeLessThan(b.max[i]! + 0.09);
        });
    }
});

it('arms and night shelves make a piece wider, and without them it is what it was', () => {
    for (const [id, flag, by] of [['chair-cantilever-shell', 'arms', 0.08], ['bed-headboard-wide', 'shelves', -0.88]] as const) {
        const x = itemType(id)!, from = resolveParams(x), to = {...from, [flag]: !from[flag]};
        const there = reshaped(x, x.size, from, to).size;
        expect(there.w, id).toBeCloseTo(x.size.w + by, 6);
        expect(reshaped(x, there, to, from).size.w, id).toBeCloseTo(x.size.w, 6);
    }
});

it('the seats are as high as one sits', () => {
    const top = (id: string, slot: string, x = 0, z = 0.1): number => {
        const t = itemType(id)!, p = t.build(t.size, resolveParams(t)).filter(q => q.slot === slot);
        let y = 0;
        for (const q of p) for (let i = 0; i < q.mesh.positions.length; i += 3) {
            if (Math.abs(q.mesh.positions[i]! - x) < 0.13 && Math.abs(q.mesh.positions[i + 2]! - z) < 0.13) y = Math.max(y, q.mesh.positions[i + 1]!);
        }
        return y;
    };
    for (const [id, slot, low, high] of [
        ['chair-cantilever-shell', 'fabric', 0.44, 0.48], ['chair-plywood', 'shell', 0.43, 0.47], ['chair-swivel-leather', 'fabric', 0.44, 0.5], ['armchair-tube', 'fabric', 0.38, 0.45],
        ['armchair-lounge', 'fabric', 0.34, 0.42], ['sofa-slim', 'fabric', 0.4, 0.46], ['daybed-wood', 'fabric', 0.38, 0.45], ['footstool-lounge', 'fabric', 0.36, 0.4],
    ] as const) {
        const y = top(id, slot, id === 'sofa-slim' ? 0.3 : 0);
        expect(y, id).toBeGreaterThan(low);
        expect(y, id).toBeLessThan(high);
    }
});

it('the assistant knows the pieces as it knows the others', () => {
    const text = catalogueText();
    for (const x of modern) expect(text, x.id).toContain(`${x.id}|${x.name.en}|`);
});

it('the legs of the lounge chair and its footstool begin inside the frame, whose corners are round', () => {
    for (const id of ['armchair-lounge', 'footstool-lounge']) {
        const x = itemType(id)!;
        for (const size of [x.size, {...x.size, ...x.min}, {...x.size, ...x.max}]) {
            const bodies = bodiesOf(x.build(size, resolveParams(x)).find(q => q.slot === 'legs')!.mesh);
            const y = (b: MeshData, i: number) => b.positions[i * 3 + 1]!, lowest = (b: MeshData) => Math.min(...[...b.indices].map(i => y(b, i)));
            const legs = bodies.filter(b => lowest(b) < 0.01), rest = bodies.filter(b => !legs.includes(b));
            expect(legs, id).toHaveLength(4);
            for (const leg of legs) {
                const top = Math.max(...[...leg.indices].map(i => y(leg, i))), ring = [...new Set([...leg.indices].filter(i => y(leg, i) > top - 0.012))];
                const mid = [0, 1, 2].map(k => ring.reduce((s, i) => s + leg.positions[i * 3 + k]!, 0) / ring.length);
                expect(rest.some(b => inside(b, mid)), `${id} ${JSON.stringify(size)}: a leg at ${mid.map(v => v.toFixed(3)).join(' ')}`).toBe(true);
            }
        }
    }
});
