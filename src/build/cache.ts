// Parts of unchanged entities stay the same objects: the views only touch what is new.
import type {Part} from './types.ts';

export class PartCache {
    #map = new Map<string, {deps: readonly unknown[]; parts: Part[]; used: number}>();
    #run = 0;

    begin(): void {
        this.#run++;
    }
    /** `deps` are compared by identity (entities of the document are immutable). */
    get(key: string, deps: readonly unknown[], build: () => Part[]): Part[] {
        const e = this.#map.get(key);
        if (e && e.deps.length === deps.length && e.deps.every((d, i) => Object.is(d, deps[i]))) {
            e.used = this.#run;
            return e.parts;
        }
        const parts = build();
        this.#map.set(key, {deps, parts, used: this.#run});
        return parts;
    }
    end(): void {
        for (const [k, e] of this.#map) if (e.used !== this.#run) this.#map.delete(k);
    }
}
