// Short names for the things of the house, as the model says them: w3, o1, L2. They hold for one conversation.
// Those of another house carry its own name in front (H1:w3), so that none can be taken for one of the open house.
import {COLLECTION} from '../model/doc.ts';
import type {EntityKind, EntityRef, HomeDoc, Id, Room} from '../model/types.ts';
import {said as quoted} from './describe.ts';

/** What is wrong with an operation, said to the model. */
export class Problem extends Error {}

const PREFIX: Record<EntityKind, string> = {
    wall: 'w', opening: 'o', room: 'r', roof: 'roof', dormer: 'dormer', roofWindow: 'rw', stair: 'st', item: 'i', zone: 'z', barrier: 'b', line: 'ln', spot: 'sp', landline: 'll', dimension: 'dim', underlay: 'pic',
};
export type Kind = EntityKind | 'level';
type Known = EntityRef & {kind: EntityKind};
/** a name that says which other house it belongs to */
const FOREIGN = /^(H\d+)(?::|$)/i;

/** Another house of the person that came up in this conversation. */
export interface Other {
    /** H1, H2, … */
    house: string;
    /** the project's id */
    id: Id;
    name: string;
    /** the state that was read last, '' = none yet */
    stamp: string;
    refs: Refs;
}

export class Refs {
    readonly prefix: string;
    /** the short name of the open house itself, where it has one (mcp/names.ts); '' = it needs none */
    readonly self: string = '';
    #others = new Map<string, Other>();
    #names = new Map<Id, string>();
    #things = new Map<string, {kind: Kind; id: Id}>();
    #count = new Map<string, number>();
    /** rooms whose walls were opened, the last one first: closed again a step later, it is the same room. For as long as one works, never written down */
    readonly opened: Room[] = [];

    constructor(prefix = '') {
        this.prefix = prefix;
    }
    /** as plain data, to go on after a reload */
    dump(): unknown {
        return [[...this.#names], [...this.#things], [...this.#count], [...this.#others.values()].map(o => ({...o, refs: o.refs.dump()}))];
    }
    static from(dump: unknown, prefix = ''): Refs {
        // conversations from before there were other houses have no fourth part
        const [names, things, count, others = []] = dump as [[Id, string][], [string, {kind: Kind; id: Id}][], [string, number][], (Omit<Other, 'refs'> & {refs: unknown})[]?], r = new Refs(prefix);
        for (const o of others) r.#others.set(o.house, {...o, refs: Refs.from(o.refs, `${o.house}:`)});
        r.#names = new Map(names);
        r.#things = new Map(things);
        r.#count = new Map(count);
        return r;
    }

    /** The name of another house, the same one for the whole conversation. */
    other(id: Id, name: string): Other {
        let o = [...this.#others.values()].find(x => x.id === id);
        if (!o) {
            const house = `H${this.#others.size + 1}`;
            this.#others.set(house, o = {house, id, name, stamp: '', refs: new Refs(`${house}:`)});
        }
        o.name = name;
        return o;
    }
    /** the other house of this short name, if one has it */
    known(house: string): Other | undefined {
        return this.#others.get(house.toUpperCase());
    }
    /** Is this said of another house? Then it must not be looked for here. */
    #foreign(said: string): void {
        const house = FOREIGN.exec(said)?.[1]?.toUpperCase();
        if (!house || `${house}:` === this.prefix || house === this.self) return;
        const name = this.known(house)?.name;
        throw new Problem(this.prefix ? `"${said}" does not belong to ${this.prefix.slice(0, -1)}; its short names begin with ${this.prefix}`
            : `"${said}" belongs to another house${name ? `, ${quoted(name)}` : ''}, which is only read and never changed. Use the short names of the open house here (w3, not ${house}:w3); to take something over from there use copy_from`);
    }
    /** What a name stands for. In another house the name in front may be left out. */
    thing(said: string): {kind: Kind; id: Id} | undefined {
        return this.#things.get(said) ?? (this.prefix ? this.#things.get(this.prefix + said) : undefined);
    }

    name(kind: Kind, id: Id): string {
        const known = this.#names.get(id);
        if (known) return known;
        const prefix = kind === 'level' ? 'L' : PREFIX[kind], n = (this.#count.get(prefix) ?? 0) + 1, name = `${this.prefix}${prefix}${n}`;
        this.#count.set(prefix, n);
        this.#names.set(id, name);
        this.#things.set(name, {kind, id});
        return name;
    }
    /** A name the model has given itself, for the operations that follow. */
    alias(name: string, kind: Kind, id: Id): void {
        if (FOREIGN.test(name)) throw new Problem(`"${name}" is no name for a thing of this house: H1, H2, … are other houses`);
        this.#things.set(name, {kind, id});
    }

    level(doc: HomeDoc, said: string): Id {
        const known = this.thing(said), id = known?.kind === 'level' ? known.id : undefined;
        const level = doc.levels.find(l => l.id === id) ?? doc.levels.find(l => l.name.toLowerCase() === said.toLowerCase());
        if (!level) this.#foreign(said);
        if (!level) throw new Problem(`there is no storey "${said}"; there are ${doc.levels.map(l => `${this.name('level', l.id)} ${quoted(l.name)}`).join(', ')}`);
        return level.id;
    }
    find(doc: HomeDoc, said: string): Known | {kind: 'level'; id: Id} {
        const known = this.thing(said);
        if (!known) this.#foreign(said);
        if (known && (known.kind === 'level' ? doc.levels.some(l => l.id === known.id) : Object.hasOwn(doc[COLLECTION[known.kind]], known.id))) return known as Known;
        if (known) throw new Problem(`"${said}" does not exist any more; read the house again`);
        throw new Problem(`there is no "${said}"; use the short names from read_house or from the results of change_house`);
    }
    get(doc: HomeDoc, kind: EntityKind, said: string): Id {
        const r = this.find(doc, said);
        if (r.kind !== kind) throw new Problem(`"${said}" is a ${r.kind}, not a ${kind}`);
        return r.id;
    }
}
