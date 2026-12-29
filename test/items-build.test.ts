import {expect, test} from 'vitest';
import {HouseBuilder} from '../src/build/house.ts';
import {poseOf} from '../src/build/motion.ts';
import {itemType} from '../src/catalog/index.ts';
import {emptyHome} from '../src/model/doc.ts';

function parts(type: string, o: {closed: number; mirrored?: boolean; rotation?: number; panels?: string}) {
    const doc = emptyHome(), t = itemType(type)!;
    doc.items.a = {
        id: 'a', levelId: doc.levels[0]!.id, type, x: 10, y: 20, elevation: 1, rotation: o.rotation ?? 0, ...t.size,
        ...(o.mirrored ? {mirrored: true} : {}), params: {closed: o.closed, ...(o.panels ? {panels: o.panels} : {})},
    };
    return new HouseBuilder().build(doc).parts;
}
/** world bounds of the parts of a slot, as the views place them */
function extent(ps: ReturnType<typeof parts>, slot: string) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const p of ps.filter(x => x.ref.part === slot && x.motion)) {
        const q = poseOf(p), c = Math.cos(q.rotationY), s = Math.sin(q.rotationY), a = q.mesh.positions;
        for (let i = 0; i < a.length; i += 3) {
            const x = a[i]! * (p.node?.mirrored ? -1 : 1), z = a[i + 2]!;
            [x * c + z * s + q.position[0], a[i + 1]! + q.position[1], z * c - x * s + q.position[2]].forEach((v, k) => {
                min[k] = Math.min(min[k]!, v);
                max[k] = Math.max(max[k]!, v);
            });
        }
    }
    return {min, max};
}

test('a projection screen rolls up into its housing, its bar goes with it', () => {
    const h = itemType('projection-screen')!.size.h;
    expect(extent(parts('projection-screen', {closed: 1}), 'border').min[1]).toBeLessThan(1.05);
    for (const slot of ['border', 'screen', 'case']) expect(extent(parts('projection-screen', {closed: 0}), slot).min[1]).toBeGreaterThan(1 + h - 0.13);
});
test('opening keeps the mesh, only its state changes', () => {
    const [a, b] = [1, 0.3].map(closed => parts('projection-screen', {closed}).find(p => p.ref.part === 'screen')!);
    expect([...a!.mesh.positions]).toEqual([...b!.mesh.positions]);
    expect(a!.state).toBeCloseTo(0);
    expect(b!.state).toBeCloseTo(0.7);
});
test('a single curtain is pushed to its own end, mirrored to the other one, turned with the item', () => {
    const w = itemType('curtain')!.size.w, one = (o: object) => extent(parts('curtain', {closed: 0, panels: 'one', ...o}), 'fabric');
    expect(one({}).max[0]).toBeLessThan(10 - w * 0.2);
    expect(one({mirrored: true}).min[0]).toBeGreaterThan(10 + w * 0.2);
    // clockwise on the plan by 90°: the left end is up the plan
    expect(one({rotation: 90}).max[2]).toBeLessThan(20 - w * 0.2);
});
