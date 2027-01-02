// What the outline of a selected plant goes around: its envelope instead of every leaf.
import {BufferAttribute, BufferGeometry, Matrix4, Vector3} from 'three';
import {BOX, envelope} from '../catalog/plants/envelope.ts';
import {isSquared} from '../catalog/plants/form.ts';
import type {Part} from '../build/types.ts';

const known = new WeakMap<Part, BufferGeometry>(), none = new BufferGeometry();
const shape = (c: NonNullable<Part['plant']>['choice']) => (c.hedge || isSquared(c.species, c.shape) ? BOX : envelope(c));
/** Undefined: the part has the outline of its mesh. */
export function silhouetteOf(part: Part | undefined): BufferGeometry | undefined {
    const {plant, grove} = part ?? {}, slot = plant?.slot ?? grove?.slot;
    // what stands on a trellis or arch is as it is: one sees through between
    if (!part || !slot || plant?.choice.species.type === 'garden-climber') return undefined;
    // leaves, trunk and flowers are parts of their own, and one outline is enough
    if (slot !== 'leaves') return none;
    let g = known.get(part);
    if (g) return g;
    const all = plant ? [{choice: plant.choice, size: plant.size, at: [0, 0, 0] as const, turn: 0}] : grove!.plants;
    const p: number[] = [], x: number[] = [], m = new Matrix4(), v = new Vector3();
    for (const {choice, size, at, turn} of all) {
        const s = shape(choice), from = p.length / 3;
        m.makeRotationY(turn).setPosition(...at as [number, number, number]).scale(v.set(size.w, size.h, size.d));
        for (let i = 0; i < s.positions.length; i += 3) { v.fromArray(s.positions, i).applyMatrix4(m); p.push(v.x, v.y, v.z); }
        for (const i of s.indices) x.push(i + from);
    }
    g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3));
    g.setIndex(x);
    known.set(part, g);
    // the memory on the graphics card goes with the part
    return g;
}
