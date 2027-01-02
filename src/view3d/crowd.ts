// Equal pieces are kept and drawn once: twelve chairs are one form in twelve places.
import {BufferAttribute, BufferGeometry, Group, InstancedMesh, Matrix4, Quaternion, Vector3, type Material, type Mesh} from 'three';
import type {PlantSlot} from '../catalog/plants/form.ts';
import type {Part} from '../build/types.ts';
import type {MeshData} from '../geom/mesh.ts';
import {Planting, type Growing} from './plants.ts';

export function geometryOf(m: MeshData): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(m.positions, 3));
    g.setAttribute('normal', new BufferAttribute(m.normals, 3));
    g.setAttribute('uv', new BufferAttribute(m.uvs, 2));
    g.setIndex(new BufferAttribute(m.indices, 1));
    return g;
}

/** Puts another form of the same size into a geometry: its buffers on the GPU are written over instead of made anew. */
export function refill(g: BufferGeometry, m: MeshData): boolean {
    const {position, normal, uv} = g.attributes as Record<string, BufferAttribute>, index = g.index;
    if (!position || !normal || !uv || !index || position.array.length !== m.positions.length || normal.array.length !== m.normals.length
        || uv.array.length !== m.uvs.length || index.array.length !== m.indices.length || index.array.constructor !== m.indices.constructor) return false;
    for (const [a, data] of [[position, m.positions], [normal, m.normals], [uv, m.uvs], [index, m.indices]] as const) {
        a.array = data;
        a.needsUpdate = true;
    }
    g.boundingBox = g.boundingSphere = null;
    return true;
}

/** One geometry per form, for as long as somebody uses it. */
export class Geometries {
    #known = new Map<MeshData, {geometry: BufferGeometry; users: number}>();

    take(m: MeshData): BufferGeometry {
        let k = this.#known.get(m);
        if (!k) this.#known.set(m, k = {geometry: geometryOf(m), users: 0});
        k.users++;
        return k.geometry;
    }
    /** `take(next)` and `drop(old)` in one, keeping the buffers where nobody else uses them. */
    exchange(old: MeshData, next: MeshData): BufferGeometry {
        const k = this.#known.get(old);
        if (old !== next && k?.users === 1 && !this.#known.has(next) && refill(k.geometry, next)) {
            this.#known.delete(old);
            this.#known.set(next, k);
            return k.geometry;
        }
        const g = this.take(next);
        this.drop(old);
        return g;
    }
    drop(m: MeshData): void {
        const k = this.#known.get(m);
        if (!k || --k.users > 0) return;
        k.geometry.dispose();
        this.#known.delete(m);
    }
}

/** A mesh that may be drawn together with its equals; `rev` counts up whenever it is placed anew. */
export interface Member { mesh: Mesh; rev: number; part?: Part }
interface Batch { drawn: InstancedMesh; members: Member[]; revs: number }

/** Fewer than this are drawn one by one. */
const ENOUGH = 3;
/** Members stay in the scene for the pointer and the outlines, but on a layer the camera does not see. */
const ALONE = 0, TOGETHER = 1;

/** The batches of one storey. */
export class Crowd {
    readonly group = new Group();
    readonly plants = new Planting();
    #batches = new Map<string, Batch>();
    /** each plant as it is drawn, by the mesh that stands for it */
    #growing = new WeakMap<Member, {rev: number; all: Growing[]}>();

    constructor() {
        this.group.add(this.plants.group);
    }

    /** Sorts the meshes into batches anew; what has not changed is not touched. */
    arrange(all: Iterable<Member>, leaves: () => Material): void {
        const sets = new Map<string, Member[]>(), plants = new Map<Material, Growing[]>();
        for (const m of all) {
            const slot = m.part && slotOf(m.part);
            if (slot && !(m.mesh.material as Material).transparent) {
                m.mesh.layers.set(TOGETHER);
                if (!m.mesh.visible) continue;
                const material = slot === 'trunk' ? (m.mesh.material as Material) : leaves(), list = plants.get(material);
                let g = this.#growing.get(m);
                if (g?.rev !== m.rev) this.#growing.set(m, g = {rev: m.rev, all: growingOf(m, g?.all ?? [])});
                if (list) for (const x of g.all) list.push(x);
                else plants.set(material, [...g.all]);
                continue;
            }
            const key = keyOf(m.mesh);
            if (!key) {
                m.mesh.layers.set(ALONE);
                continue;
            }
            const s = sets.get(key);
            if (s) s.push(m);
            else sets.set(key, [m]);
        }
        for (const [key, members] of sets) {
            const together = members.length >= ENOUGH;
            for (const m of members) m.mesh.layers.set(together ? TOGETHER : ALONE);
            if (together) this.#place(key, members);
            else this.#drop(key);
        }
        for (const key of [...this.#batches.keys()]) if (!sets.has(key)) this.#drop(key);
        this.plants.arrange(plants);
    }
    #place(key: string, members: Member[]): void {
        const revs = members.reduce((n, m) => n + m.rev, 0), first = members[0]!.mesh;
        let b = this.#batches.get(key);
        if (b && b.revs === revs && b.members.length === members.length && b.members.every((m, i) => m === members[i])) return;
        if (!b || b.drawn.instanceMatrix.count < members.length) {
            this.#drop(key);
            const drawn = new InstancedMesh(first.geometry, twinOf(first.material as Material), Math.ceil(members.length * 1.5));
            drawn.castShadow = first.castShadow;
            drawn.receiveShadow = first.receiveShadow;
            drawn.matrixAutoUpdate = false;
            this.group.add(drawn);
            this.#batches.set(key, b = {drawn, members, revs});
        }
        const {drawn} = b;
        b.members = members;
        b.revs = revs;
        members.forEach((m, i) => drawn.setMatrixAt(i, m.mesh.matrix));
        drawn.count = members.length;
        drawn.instanceMatrix.needsUpdate = true;
        drawn.computeBoundingSphere();
    }
    #drop(key: string): void {
        const b = this.#batches.get(key);
        if (!b) return;
        // form and material belong to the members
        b.drawn.removeFromParent();
        b.drawn.dispose();
        this.#batches.delete(key);
    }
    dispose(): void {
        this.plants.dispose();
        for (const key of [...this.#batches.keys()]) this.#drop(key);
    }
}

/** What a part shows of a plant or of many. */
export const slotOf = (p: Part): PlantSlot | undefined => p.plant?.slot ?? p.grove?.slot;
const UP = new Vector3(0, 1, 0), ONE = new Vector3(1, 1, 1), turn = new Quaternion();
/** The plants a mesh stands for: the one it is, or all of a hedge or a bed. What was drawn for it before is used again. */
function growingOf(m: Member, was: readonly Growing[]): Growing[] {
    const {plant, grove, finish} = m.part!;
    if (!grove) return [Object.assign(was[0] ?? {}, {plant: plant!, finish, matrix: m.mesh.matrix, rev: m.rev})];
    return grove.plants.map((p, i) => Object.assign(was[i] ?? {}, {plant: {choice: p.choice, slot: grove.slot, size: p.size}, finish, rev: m.rev, matrix: new Matrix4().compose(new Vector3(...p.at), turn.setFromAxisAngle(UP, p.turn), ONE).premultiply(m.mesh.matrix)}));
}

const twins = new WeakMap<Material, Material>();
/**
 * The same material for pieces drawn together. three.js keeps one shader for each material object, and one that is used for
 * single meshes and for instances is looked up anew at every change between them, some hundred times per picture. The twin
 * inherits everything, also what is painted later.
 */
function twinOf(m: Material): Material {
    let t = twins.get(m);
    if (!t) twins.set(m, t = Object.create(m) as Material);
    return t;
}

function keyOf(m: Mesh): string | null {
    const material = m.material as Material;
    // see-through things are drawn from back to front, mirrored ones the other way round
    if (!m.visible || material.transparent || m.matrix.determinant() < 0) return null;
    return `${m.geometry.id}|${material.id}|${m.castShadow ? 1 : 0}${m.receiveShadow ? 1 : 0}`;
}
