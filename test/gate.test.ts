import {expect, test} from 'vitest';
import {gates} from '../src/catalog/sets/gate.ts';
import {allItemTypes, itemType, resolveParams} from '../src/catalog/index.ts';
import {findItems} from '../src/catalog/search.ts';
import {bounds, checkSet, loose, posed} from './catalog-kit.ts';

// an open leaf leaves the box, which is the closed gate; without posts the leaves hang on the fence's and are thinner than the box.
// The lever of the lock stands out of the line of the posts
checkSet('gates', gates.map(t => ({...t, params: t.params?.filter(p => p.id !== 'open')})), {maxTriangles: 3000, slack: 0.03, moving: ['posts']});

const gate = itemType('garden-gate')!, parts = (p: Record<string, number | string | boolean> = {}, size = gate.size) => gate.build(size, resolveParams(gate, p));

test('a garden gate is found in both languages', () => {
    for (const word of ['Gartentor', 'gartentür', 'Pforte', 'Zauntor', 'garden gate', 'gate']) expect(findItems(allItemTypes(), {text: word}, word.includes('gate') ? 'en' : 'de').map(h => h.type.id), word).toContain('garden-gate');
});
test('its leaves are parts that turn about their hinges, as far as it is opened', () => {
    const closed = parts(), leaf = closed.find(p => p.slot === 'leaf')!;
    expect(leaf.motion).toMatchObject({type: 'hinge'});
    expect(leaf.state).toBe(0);
    for (const p of closed) expect(Boolean(p.motion), p.slot).toBe(p.slot !== 'posts');
    // hung on the left it opens to the back, away from whoever stands in front of it
    const open = parts({open: 90}), box = bounds(open.filter(p => p.slot === 'leaf').map(posed));
    expect(open.find(p => p.slot === 'leaf')!.state).toBeCloseTo(90 / 110, 6);
    expect(box.min[2]!).toBeLessThan(-0.9);
    expect(box.max[0]!).toBeLessThan(-0.4);
    expect(bounds(parts({open: 90, opens: 'front'}).filter(p => p.slot === 'leaf').map(posed)).max[2]!).toBeGreaterThan(0.9);
    const right = bounds(parts({open: 90, hinge: 'right'}).filter(p => p.slot === 'leaf').map(posed));
    expect(right.min[0]!).toBeGreaterThan(0.4);
    expect(right.min[2]!).toBeLessThan(-0.9);
    // the plan draws the leaf as it stands
    const line = (p: Record<string, number | string>) => gate.symbol!(gate.size, resolveParams(gate, p)).find(x => x.style === 'line')!.d;
    expect(line({open: 90})).not.toBe(line({}));
    expect(line({open: 90})).toMatch(/L-0\.4\d+ -0\.9\d+$/);
});
test('two leaves meet in the middle and open to the same side; one of them has the lock', () => {
    const two = parts({leaves: 'two', open: 90}, {w: 3, d: 0.1, h: 1.2}), leaves = two.filter(p => p.slot === 'leaf');
    expect(leaves.length).toBe(2);
    expect(leaves[0]!.motion).toMatchObject({turn: -(leaves[1]!.motion as {turn: number}).turn});
    for (const l of leaves) expect(bounds([posed(l)]).min[2]!).toBeLessThan(-1.3);
    expect(two.filter(p => p.slot === 'lock').length).toBe(1);
    expect(parts({lock: false}).some(p => p.slot === 'lock')).toBe(false);
});
test('it fits between two fence ends: nothing but the lever is outside its width and its posts, and nothing hangs in the air', () => {
    for (const p of [{}, {posts: false}, {posts: false, leaves: 'two'}, {hinge: 'right', opens: 'front'}, {leaves: 'two'}, {filling: 'slats'}, {filling: 'panel'}]) {
        const built = parts(p as Record<string, string | boolean>), b = bounds(built.map(posed));
        expect(b.max[0]! - b.min[0]!, JSON.stringify(p)).toBeLessThan(gate.size.w + 0.011);
        if (p.posts !== false) expect(b.max[0]! - b.min[0]!, JSON.stringify(p)).toBeCloseTo(gate.size.w, 3);
        expect(loose(built.map(x => ({...x, mesh: posed(x)}))), JSON.stringify(p)).toEqual([]);
    }
});
