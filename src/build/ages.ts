// The parts of a house with its garden some years older. For the view alone: nothing of it is stored or exported.
import {aged, type PlantAge} from '../catalog/plants/ages.ts';
import {formKey, plantForm, sized} from '../catalog/plants/form.ts';
import type {MeshData} from '../geom/mesh.ts';
import type {Part} from './types.ts';

export class Ages {
    #age: PlantAge = 'planted';
    #older = new WeakMap<Part, Part | null>();
    /** equal plants share their meshes, as when they are built */
    #meshes = new Map<string, MeshData>();

    /** The same list as long as neither it nor the age is another one; a part that has not changed stays the same one. */
    of(parts: readonly Part[], age: PlantAge): readonly Part[] {
        if (age !== this.#age) {
            this.#age = age;
            this.#older = new WeakMap();
            this.#meshes.clear();
        }
        if (age === 'planted') return parts;
        return parts.flatMap(p => {
            if (!p.plant) return p;
            let o = this.#older.get(p);
            if (o === undefined) this.#older.set(p, o = this.#grow(p, age));
            return o ?? [];
        });
    }
    /** Null: the older one has nothing of the kind, as a grown conifer without a bare trunk. */
    #grow(p: Part, age: PlantAge): Part | null {
        const plant = aged(p.plant!, age);
        if (plant === p.plant) return p;
        const {choice, slot, size} = plant, key = [formKey(choice), slot, size.w.toFixed(3), size.d.toFixed(3), size.h.toFixed(3)].join();
        let mesh = this.#meshes.get(key);
        if (!mesh) {
            const form = plantForm(choice, 'file').find(x => x.slot === slot);
            if (!form) return null;
            this.#meshes.set(key, mesh = sized(form.mesh, size));
        }
        return {...p, plant, mesh};
    }
}
