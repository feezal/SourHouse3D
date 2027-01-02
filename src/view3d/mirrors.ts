// Mirrors that show the room: the nearest ones get a real reflection, all others go on shining like metal.
import {BufferAttribute, BufferGeometry, Group, Matrix4, Vector3, type Mesh} from 'three';
import {Reflector} from 'three/examples/jsm/objects/Reflector.js';
import {WEAK} from '../app/weak.ts';

const COUNT = {low: 0, medium: 1, high: 2}, REACH = 9;
/** A phone's reflection has the shape of its picture and no more pixels than this: a square of 2048 is 200 MB with its samples, more than the whole house. */
const ROOM = 600_000;
/** What a mirror has to be sharp enough for. `kept`: a picture somebody looks at closely, and not the screen. */
export interface Sight { width: number; height: number; kept: boolean }

function sizeFor({width, height, kept}: Sight): [number, number] {
    if (!WEAK) {
        const size = Math.min(2048, Math.max(512, height));
        return [size, size];
    }
    // a little finer than the picture, or what stands in the mirror is softer than what stands beside it
    const k = kept ? 1.25 : Math.min(1, Math.sqrt(ROOM / Math.max(1, width * height)));
    return [Math.max(256, Math.round(width * k)), Math.max(256, Math.round(height * k))];
}

interface Face { mesh: Mesh; key: string; centre: Vector3; normal: Vector3; geometry: () => BufferGeometry; matrix: Matrix4 }

export class Mirrors {
    readonly group = new Group();
    #faces: Face[] = [];
    #shown = new Map<string, Reflector>();

    /** The house is another one. */
    find(meshes: readonly Mesh[]): void {
        this.#faces = meshes.flatMap(m => faceOf(m) ?? []);
    }
    /** True when other mirrors are near than before. */
    place(eye: Vector3, quality: keyof typeof COUNT, sight: Sight): boolean {
        const near = this.#faces.filter(f => f.centre.distanceTo(eye) < REACH && f.normal.dot(eye.clone().sub(f.centre)) > 0)
            .toSorted((a, b) => a.centre.distanceToSquared(eye) - b.centre.distanceToSquared(eye)).slice(0, COUNT[quality]);
        const [w, h] = sizeFor(sight), keyOf = (f: Face): string => (WEAK ? `${f.key}|${w}|${h}` : f.key), keys = new Set(near.map(keyOf));
        let changed = false;
        for (const [k, r] of this.#shown) if (!keys.has(k)) {
            this.#drop(k, r);
            changed = true;
        }
        for (const f of near) {
            if (this.#shown.has(keyOf(f))) continue;
            const r = new Reflector(f.geometry(), {textureWidth: w, textureHeight: h, clipBias: 0.001, multisample: 4, color: 0xb9bbbb});
            r.matrixAutoUpdate = false;
            r.matrix.copy(f.matrix);
            r.raycast = () => {};
            this.group.add(r);
            this.#shown.set(keyOf(f), r);
            changed = true;
        }
        return changed;
    }
    #drop(key: string, r: Reflector): void {
        r.removeFromParent();
        r.geometry.dispose();
        r.dispose();
        this.#shown.delete(key);
    }
    #clear(): void {
        for (const [k, r] of this.#shown) this.#drop(k, r);
    }
    /** Nobody looks: `place` makes them again. */
    rest(): void {
        this.#clear();
    }
    dispose(): void {
        this.#clear();
    }
}

/** The flat side of a pane that looks into the room: the one with the largest area. */
function faceOf(mesh: Mesh): Face | null {
    const p = mesh.geometry.attributes.position!, index = mesh.geometry.index;
    if (!index) return null;
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), sides = new Map<string, {normal: Vector3; area: number; at: number; tris: number[]}>();
    for (let i = 0; i < index.count; i += 3) {
        const [x, y, z] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
        a.fromBufferAttribute(p, x);
        b.fromBufferAttribute(p, y).sub(a);
        c.fromBufferAttribute(p, z).sub(a);
        const n = b.cross(c), area = n.length() / 2;
        if (area < 1e-9) continue;
        n.divideScalar(2 * area);
        const at = n.dot(a), key = [n.x, n.y, n.z].map(v => Math.round(v * 50)).join() + `|${Math.round(at * 500)}`;
        const s = sides.get(key);
        if (s) {
            s.area += area;
            s.tris.push(x, y, z);
        } else sides.set(key, {normal: n.clone(), area, at, tris: [x, y, z]});
    }
    // of two equal sides the one the piece looks to (its front is +z)
    const best = [...sides.values()].toSorted((s, t) => (Math.abs(t.area - s.area) > 1e-3 * s.area ? t.area - s.area : t.normal.z - s.normal.z))[0];
    if (!best || best.area < 0.04) return null;
    const {normal: n, tris} = best;
    const right = new Vector3(0, 1, 0).cross(n);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    right.normalize();
    const frame = new Matrix4().makeBasis(right, new Vector3().crossVectors(n, right), n), origin = new Vector3();
    for (const i of tris) origin.add(a.fromBufferAttribute(p, i));
    origin.divideScalar(tris.length).addScaledVector(n, 0.0015);
    frame.setPosition(origin);
    mesh.updateWorldMatrix(true, false);
    // a mirrored piece turns the frame inside out
    if (mesh.matrixWorld.determinant() < 0) return null;
    const matrix = mesh.matrixWorld.clone().multiply(frame), back = frame.clone().invert();
    return {
        mesh, key: `${mesh.uuid}|${mesh.geometry.id}|${matrix.elements.map(v => v.toFixed(3)).join()}`, matrix,
        centre: origin.clone().applyMatrix4(mesh.matrixWorld), normal: n.clone().transformDirection(mesh.matrixWorld),
        geometry: () => {
            const g = new BufferGeometry(), out = new Float32Array(tris.length * 3), v = new Vector3();
            tris.forEach((i, k) => v.fromBufferAttribute(p, i).applyMatrix4(back).setZ(0).toArray(out, 3 * k));
            g.setAttribute('position', new BufferAttribute(out, 3));
            return g;
        },
    };
}
