// The plants of the garden, drawn together: one batch for everything cut from the sheet of leaves, one for each bark. A batch holds the forms that are
// there in up to three details, and every plant is shown in the one its size in the picture asks for. Choosing another one costs a number, no mesh.
import {BatchedMesh, BufferAttribute, BufferGeometry, Color, Group, Matrix4, PerspectiveCamera, Vector3, type Material} from 'three';
import {formKey, plantForm, standardSize, type Detail, type FormChoice, type PlantSlot} from '../catalog/plants/form.ts';
import {finishLook} from '../materials/index.ts';
import type {PlantPart} from '../catalog/types.ts';
import type {Finish} from '../model/types.ts';
import type {MeshData} from '../geom/mesh.ts';
import {WEAK} from '../app/weak.ts';

/** The form in a box of 1 × 1 × 1, as the graphics card wants it. Its normals are those of a plant of its usual proportions. */
export function unitGeometry(m: MeshData, c: FormChoice): BufferGeometry {
    const {w, h, d} = standardSize(c), normals = new Float32Array(m.normals.length), count = m.positions.length / 3;
    for (let i = 0; i < normals.length; i += 3) {
        const x = m.normals[i]! * w, y = m.normals[i + 1]! * h, z = m.normals[i + 2]! * d, l = Math.hypot(x, y, z) || 1;
        normals[i] = x / l; normals[i + 1] = y / l; normals[i + 2] = z / l;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(m.positions, 3));
    g.setAttribute('normal', new BufferAttribute(normals, 3));
    g.setAttribute('uv', new BufferAttribute(m.uvs, 2));
    g.setAttribute('tint', new BufferAttribute(m.tint ?? new Float32Array(count * 2).fill(1), 2));
    g.setIndex(new BufferAttribute(m.indices, 1));
    return g;
}

/** What is drawn of a plant, standing at `matrix`, in the colour of `finish`. */
export interface Growing { plant: PlantPart; finish: Finish; matrix: Matrix4; rev: number }

const DETAILS: readonly Detail[] = WEAK ? ['middle', 'far'] : ['near', 'middle', 'far'];
/** how high a plant is in the picture, as a share of its height, when it is shown in the detail before the one of the same place */
const LIMITS = WEAK ? [0.1] : [0.11, 0.045];
/** it has to come so much nearer before it changes back, or it would flicker on the limit */
const BAND = 0.15;

/** The details a plant is shown in: `was` the one it has. */
export function detailAt(share: number, was: number, limits: readonly number[] = LIMITS): number {
    for (let i = 0; i < limits.length; i++) if (share > limits[i]! * (i < was ? 1 + BAND : i === was ? 1 - BAND : 1)) return i;
    return limits.length;
}

interface Form { choice: FormChoice; slot: PlantSlot; /** by detail: −1 there is nothing to see, undefined not grown yet */ ids: (number | undefined)[]; users: number; vertices: number; indices: number }
interface Plant { at: number; form: string; detail: number; rev: number; color: string; middle: Vector3; height: number }
const white = new Color(), scaled = new Matrix4(), size = new Vector3(), mirror = new Matrix4().makeScale(-1, 1, 1);

/** All plants of one material. */
class Batch {
    readonly mesh: BatchedMesh;
    #forms = new Map<string, Form>();
    #plants = new Map<Growing, Plant>();
    /** each bark has a batch of its own, so it begins small */
    #room = {plants: 32, vertices: 1 << 10, indices: 3 << 11};
    #used = {vertices: 0, indices: 0};

    constructor(material: Material) {
        this.mesh = new BatchedMesh(this.#room.plants, this.#room.vertices, this.#room.indices, material);
        this.mesh.castShadow = this.mesh.receiveShadow = true;
        this.mesh.matrixAutoUpdate = false;
        // each plant is looked at by itself
        this.mesh.frustumCulled = false;
        this.mesh.sortObjects = false;
    }
    get count(): number { return this.#plants.size; }
    /** From afar every form is there at once; what is closer is grown when somebody comes near. */
    #form(c: FormChoice, slot: PlantSlot, key: string): Form {
        let f = this.#forms.get(key);
        if (f) return f;
        f = {choice: c, slot, ids: DETAILS.map(() => undefined), users: 0, vertices: 0, indices: 0};
        // every plant needs a form to stand for it, even where there is nothing to see of it from afar
        for (let d = DETAILS.length - 1; d >= 0 && this.#grow(f, d) < 0;) d--;
        this.#forms.set(key, f);
        return f;
    }
    #grow(f: Form, detail: number): number {
        const p = plantForm(f.choice, DETAILS[detail]!).find(x => x.slot === f.slot);
        // from afar a plant may have no trunk of its own any more
        if (!p) return f.ids[detail] = -1;
        const g = unitGeometry(p.mesh, f.choice), v = g.attributes.position!.count, i = g.index!.count;
        if (this.#used.vertices + v > this.#room.vertices || this.#used.indices + i > this.#room.indices) {
            this.#room.vertices = Math.max(this.#room.vertices * 2, this.#used.vertices + v);
            this.#room.indices = Math.max(this.#room.indices * 2, this.#used.indices + i);
            this.mesh.setGeometrySize(this.#room.vertices, this.#room.indices);
        }
        this.#used.vertices += v;
        this.#used.indices += i;
        f.vertices += v;
        f.indices += i;
        return f.ids[detail] = this.mesh.addGeometry(g);
    }
    #leave(key: string): void {
        const f = this.#forms.get(key);
        if (f) f.users--;
    }
    /** Forms nobody has any more go when they take up most of the room. */
    #tidy(): void {
        let idle = 0;
        for (const f of this.#forms.values()) if (!f.users) idle += f.vertices;
        if (idle < 60_000 || idle < this.#used.vertices / 2) return;
        for (const [k, f] of this.#forms) {
            if (f.users) continue;
            for (const id of f.ids) if (id !== undefined && id >= 0) this.mesh.deleteGeometry(id);
            this.#used.vertices -= f.vertices;
            this.#used.indices -= f.indices;
            this.#forms.delete(k);
        }
        this.mesh.optimize();
    }
    arrange(all: readonly Growing[]): void {
        const now = new Set(all);
        for (const [g, p] of this.#plants) if (!now.has(g)) {
            this.mesh.deleteInstance(p.at);
            this.#leave(p.form);
            this.#plants.delete(g);
        }
        if (all.length > this.#room.plants) this.mesh.setInstanceCount(this.#room.plants = Math.ceil(all.length * 1.5));
        for (const g of all) {
            const was = this.#plants.get(g);
            if (was?.rev === g.rev) continue;
            const {choice, slot, size: s} = g.plant, form = `${formKey(choice)}|${slot}`, color = finishLook(g.finish).color;
            let p = was;
            if (!p || p.form !== form) {
                const f = this.#form(choice, slot, form), last = DETAILS.length - 1, was = p?.detail ?? last, detail = f.ids[was] === undefined ? last : was, id = f.ids.find(x => x !== undefined && x >= 0) ?? 0;
                f.users++;
                if (p) { this.#leave(p.form); p.form = form; p.detail = -1; } else this.#plants.set(g, p = {at: this.mesh.addInstance(Math.max(0, id)), form, detail: -1, rev: 0, color: '', middle: new Vector3(), height: 1});
                this.#show(p, detail);
            }
            scaled.copy(g.matrix);
            if (scaled.determinant() < 0) scaled.multiply(mirror);
            this.mesh.setMatrixAt(p.at, scaled.scale(size.set(s.w, s.h, s.d)));
            p.middle.set(0, 0.5, 0).applyMatrix4(scaled);
            p.height = Math.max(s.h, s.w);
            if (p.color !== color) this.mesh.setColorAt(p.at, white.set(p.color = color));
            p.rev = g.rev;
        }
        this.#tidy();
    }
    #show(p: Plant, detail: number): void {
        if (p.detail === detail) return;
        const id = this.#forms.get(p.form)!.ids[detail]!;
        p.detail = detail;
        if (id >= 0) this.mesh.setGeometryIdAt(p.at, id);
        this.mesh.setVisibleAt(p.at, id >= 0);
    }
    /** Forms are grown until the time `until`; `more`: some plants still wait for theirs and are shown as from further away. */
    look(eye: Vector3, share: number, until: number): {other: boolean; more: boolean} {
        let other = false, more = false;
        for (const p of this.#plants.values()) {
            const d = detailAt((p.height * share) / Math.max(0.1, eye.distanceTo(p.middle) - p.height * 0.5), p.detail);
            if (d === p.detail) continue;
            const f = this.#forms.get(p.form)!;
            if (f.ids[d] === undefined) {
                if (performance.now() > until) { more = true; continue; }
                this.#grow(f, d);
            }
            this.#show(p, d);
            other = true;
        }
        return {other, more};
    }
    dispose(): void {
        this.mesh.removeFromParent();
        this.mesh.dispose();
    }
}

const eye = new Vector3();
/** The plants of one storey. */
export class Planting {
    readonly group = new Group();
    #batches = new Map<Material, Batch>();

    arrange(by: ReadonlyMap<Material, readonly Growing[]>): void {
        for (const [material, all] of by) {
            let b = this.#batches.get(material);
            if (!b) {
                this.#batches.set(material, b = new Batch(material));
                this.group.add(b.mesh);
            }
            b.arrange(all);
        }
        for (const [m, b] of this.#batches) if (!by.has(m)) {
            b.dispose();
            this.#batches.delete(m);
        }
    }
    /** Chooses the details for a place to look from. */
    look(camera: PerspectiveCamera, until = Infinity): {other: boolean; more: boolean} {
        const all = {other: false, more: false};
        if (!this.#batches.size) return all;
        camera.getWorldPosition(eye);
        this.group.worldToLocal(eye);
        const share = 1 / (2 * Math.tan((camera.fov * Math.PI) / 360));
        for (const b of this.#batches.values()) {
            const {other, more} = b.look(eye, share, until);
            all.other ||= other;
            all.more ||= more;
        }
        return all;
    }
    dispose(): void {
        for (const b of this.#batches.values()) b.dispose();
        this.#batches.clear();
    }
}
