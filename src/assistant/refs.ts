// Short names for the things of the house, as the model says them: w3, o1, L2. They hold for one conversation.
import {COLLECTION} from '../model/doc.ts';
import type {EntityKind, EntityRef, HomeDoc, Id} from '../model/types.ts';

/** What is wrong with an operation, said to the model. */
export class Problem extends Error {}

const PREFIX: Record<EntityKind, string> = {
    wall: 'w', opening: 'o', room: 'r', roof: 'roof', dormer: 'dormer', roofWindow: 'rw', stair: 'st', item: 'i', zone: 'z', barrier: 'b', dimension: 'dim', underlay: 'pic',
};
type Kind = EntityKind | 'level';

export class Refs {
    #names = new Map<Id, string>();
    #things = new Map<string, {kind: Kind; id: Id}>();
    #count = new Map<string, number>();

    /** as plain data, to go on after a reload */
    dump(): unknown {
        return [[...this.#names], [...this.#things], [...this.#count]];
    }
    static from(dump: unknown): Refs {
        const [names, things, count] = dump as [[Id, string][], [string, {kind: Kind; id: Id}][], [string, number][]], r = new Refs();
        r.#names = new Map(names);
        r.#things = new Map(things);
        r.#count = new Map(count);
        return r;
    }

    name(kind: Kind, id: Id): string {
        const known = this.#names.get(id);
        if (known) return known;
        const prefix = kind === 'level' ? 'L' : PREFIX[kind], n = (this.#count.get(prefix) ?? 0) + 1, name = `${prefix}${n}`;
        this.#count.set(prefix, n);
        this.#names.set(id, name);
        this.#things.set(name, {kind, id});
        return name;
    }
    /** A name the model has given itself, for the operations that follow. */
    alias(name: string, kind: Kind, id: Id): void {
        this.#things.set(name, {kind, id});
    }

    level(doc: HomeDoc, said: string): Id {
        const known = this.#things.get(said), id = known?.kind === 'level' ? known.id : undefined;
        const level = doc.levels.find(l => l.id === id) ?? doc.levels.find(l => l.name.toLowerCase() === said.toLowerCase());
        if (!level) throw new Problem(`there is no storey "${said}"; there are ${doc.levels.map(l => `${this.name('level', l.id)} "${l.name}"`).join(', ')}`);
        return level.id;
    }
    find(doc: HomeDoc, said: string): EntityRef | {kind: 'level'; id: Id} {
        const known = this.#things.get(said);
        if (known && (known.kind === 'level' ? doc.levels.some(l => l.id === known.id) : Object.hasOwn(doc[COLLECTION[known.kind]], known.id))) return known as EntityRef;
        if (known) throw new Problem(`"${said}" does not exist any more; read the house again`);
        throw new Problem(`there is no "${said}"; use the short names from read_house or from the results of change_house`);
    }
    get(doc: HomeDoc, kind: EntityKind, said: string): Id {
        const r = this.find(doc, said);
        if (r.kind !== kind) throw new Problem(`"${said}" is a ${r.kind}, not a ${kind}`);
        return r.id;
    }
}
