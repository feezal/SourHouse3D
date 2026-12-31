// The short names (w3, i12, L1) as programs of one's own use them. They belong to the house, not to a conversation: these programs come and go, ask without
// any memory on our side, and may name today what they read yesterday. So each house has a book of its names that is kept beside the houses, never in them:
// the file of a house stays as it is. Every house also has a short name (H2), by which a change says which one it means.
import {Problem, Refs, type Kind, type Other} from '../assistant/refs.ts';
import type {Id} from '../model/types.ts';

/** What is kept of one house. `names`: `Refs.dump` */
export interface Page { id: Id; nr: number; name: string; names: unknown }
/** Where the books are kept: the browser's database (keep.ts), or anything else that keeps them. */
export interface Store {
    all(): Promise<Page[]>;
    put(page: Page): Promise<void>;
}
export interface Book { id: Id; nr: number; name: string; refs: Refs; /** as it was written last */ kept: string }

/** All houses that were ever asked about here. The names of a thing never go to another one, also when the thing is gone: undo brings it back. */
export class Books {
    readonly #store: Store;
    readonly #books = new Map<Id, Book>();
    #loaded: Promise<void> | null = null;
    #last = 0;
    constructor(store: Store) {
        this.#store = store;
    }
    /** Has to be waited for before anything else is asked. */
    ready(): Promise<void> {
        return this.#loaded ??= this.#store.all().then(pages => {
            for (const p of pages) {
                this.#books.set(p.id, {id: p.id, nr: p.nr, name: p.name, refs: Refs.from(p.names), kept: JSON.stringify(p)});
                this.#last = Math.max(this.#last, p.nr);
            }
        }).catch((e: unknown) => {
            // names given twice would be worse than no answer
            this.#loaded = null;
            throw e;
        });
    }
    /** The book of a house. `from`: the house it went on from as a copy, whose things have the same ids. */
    of(id: Id, name?: string, from?: Id | null): Book {
        let b = this.#books.get(id);
        if (!b) {
            const old = from ? this.#books.get(from) : undefined;
            this.#books.set(id, b = {id, nr: ++this.#last, name: name ?? '', refs: old ? Refs.from(structuredClone(old.refs.dump())) : new Refs(), kept: ''});
        }
        if (name !== undefined) b.name = name;
        return b;
    }
    byNumber(house: string): Book | undefined {
        const nr = Number(/^h(\d+)$/i.exec(house)?.[1] ?? 0);
        return nr ? [...this.#books.values()].find(b => b.nr === nr) : undefined;
    }
    /** those of this name, however it is written */
    named(name: string): Book[] {
        return [...this.#books.values()].filter(b => plain(b.name) === plain(name));
    }
    /** Writes what is new. An answer waits for it: a name that was given out has to be there after a restart. */
    async save(): Promise<void> {
        for (const b of this.#books.values()) {
            const page: Page = {id: b.id, nr: b.nr, name: b.name, names: b.refs.dump()}, text = JSON.stringify(page);
            if (text === b.kept) continue;
            const was = b.kept;
            b.kept = text;
            await this.#store.put(page).catch((e: unknown) => {
                b.kept = was;
                console.error('mcp: the short names could not be kept', e);
            });
        }
    }
}
export const plain = (s: string): string => s.replace(/[\s"<>„“”‚‘’']+/g, ' ').trim().toLowerCase();

/** What a program has seen of the other houses so far, for "it has been changed since". */
export type Stamps = Map<Id, string>;

/** The names of a house for one call. Of another house they carry its short name in front (H1:w3); a name a program gives itself with `as` holds for this call. */
export class Names extends Refs {
    readonly #books: Books;
    readonly #book: Book;
    readonly #stamps: Stamps;
    readonly #own = new Map<string, {kind: Kind; id: Id}>();
    readonly #others = new Map<Id, Other>();
    override readonly self: string;
    /** `abroad`: it is another house than the open one */
    constructor(books: Books, id: Id, stamps: Stamps, abroad = false) {
        const book = books.of(id);
        super(abroad ? `H${book.nr}:` : '');
        this.#books = books;
        this.#book = book;
        this.#stamps = stamps;
        this.self = `H${book.nr}`;
    }
    override name(kind: Kind, id: Id): string {
        return this.prefix + this.#book.refs.name(kind, id);
    }
    override alias(name: string, kind: Kind, id: Id): void {
        if (/^H\d+(:|$)/i.test(name)) throw new Problem(`"${name}" is no name for a thing of this house: H1, H2, … are houses`);
        this.#own.set(name, {kind, id});
    }
    override thing(said: string): {kind: Kind; id: Id} | undefined {
        const own = this.#own.get(said);
        if (own) return own;
        const [, house, rest] = /^(H\d+):(.*)$/i.exec(said) ?? [];
        return this.#book.refs.thing(house?.toUpperCase() === this.self ? rest! : said);
    }
    override other(id: Id, name: string): Other {
        const known = this.#others.get(id);
        if (known) {
            known.name = name;
            return known;
        }
        const stamps = this.#stamps, {nr} = this.#books.of(id, name);
        const o: Other = {
            house: `H${nr}`, id, name, refs: new Names(this.#books, id, stamps, true),
            get stamp() { return stamps.get(id) ?? ''; },
            set stamp(s) { stamps.set(id, s); },
        };
        this.#others.set(id, o);
        return o;
    }
    override known(house: string): Other | undefined {
        const b = this.#books.byNumber(house);
        return b && this.other(b.id, b.name);
    }
}
