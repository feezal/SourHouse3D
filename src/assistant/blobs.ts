// A conversation as text for the server. Pictures and PDFs in it are megabytes, and it is sent again after every step: they are taken out,
// named by their content, and go there once. What comes back is letter for letter what was said, or the model's own thoughts would not count any more.
import {contentId} from '../io/content-id.ts';
import type {Id} from '../model/types.ts';
import {base64} from './photos.ts';
import type {Kept} from './keep.ts';

/** `as`: '' for plain base64, the start of a data URL, or `file:` and its type */
interface Taken { $blob: Id; as: string; /** it could not be sent to the server: its name, for whoever has it */ lost?: Id }
type Bytes = Uint8Array<ArrayBuffer>;
const LONG = 4000, URL_START = /^data:[\w/+.-]+;base64,/, BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const isTaken = (v: unknown): v is Taken => typeof v === 'object' && v !== null && typeof (v as Taken).$blob === 'string' && typeof (v as Taken).as === 'string';

const bytesOf = (text: string): Bytes => {
    const s = atob(text), out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
};
interface Packed { text: string; bytes: Map<Id, () => Promise<Bytes>> }

export class Packer {
    /** what was packed once does not change any more */
    #packed = new WeakMap<object, Packed>();
    /** the same things by their text, so that what comes back unchanged is the same object, and is not stored anew */
    #same = new Map<string, unknown>();
    #known = new Map<string, unknown>();

    /** another conversation: what belonged to the last one is let go */
    forget(): void {
        this.#same.clear();
        this.#known.clear();
    }
    async pack({head, said, photos}: Kept): Promise<Packed> {
        const bytes: Packed['bytes'] = new Map();
        const list = async (all: readonly unknown[]): Promise<string> => {
            const out: string[] = [];
            for (const x of all) {
                let p = this.#packed.get(x as object);
                if (!p) {
                    this.#packed.set(x as object, p = await this.#one(x));
                    this.#same.set(p.text, x);
                }
                for (const [id, get] of p.bytes) bytes.set(id, get);
                out.push(p.text);
            }
            return `[${out.join(',')}]`;
        };
        // the head changes with every step; the small pictures in it stay the same
        const h = await this.#one(head);
        for (const [id, get] of h.bytes) bytes.set(id, get);
        return {text: `{"head":${h.text},"said":${await list(said)},"photos":${await list(photos)}}`, bytes};
    }
    #names = new Map<string, Id>();
    async #one(x: unknown): Promise<Packed> {
        const bytes: Packed['bytes'] = new Map();
        const walk = async (v: unknown): Promise<unknown> => {
            if (typeof v === 'string') {
                if (v.length < LONG) return v;
                const as = URL_START.exec(v)?.[0] ?? '', rest = v.slice(as.length);
                if (rest.length % 4 || !BASE64.test(rest)) return v;
                let id = this.#names.get(v);
                if (!id) {
                    // another way to write the same bytes would come back differently; only the end can be written in several ways
                    const end = rest.slice(-4);
                    if (btoa(atob(end)) !== end) return v;
                    const b = bytesOf(rest);
                    this.#names.set(v, id = contentId(b));
                }
                this.#known.set(as + id, v);
                bytes.set(id, async () => bytesOf(rest));
                return {$blob: id, as} satisfies Taken;
            }
            if (v instanceof Blob) {
                // an iPhone may let go of the bytes of a file when it ends the connection to the database they lie in: the rest goes without them
                const as = `file:${v.type}`, b = new Uint8Array(await v.arrayBuffer().catch(() => new ArrayBuffer(0)));
                if (!b.length) return {$blob: '', as} satisfies Taken;
                const id = contentId(b);
                this.#known.set(as + id, v);
                bytes.set(id, async () => new Uint8Array(await v.arrayBuffer()));
                return {$blob: id, as} satisfies Taken;
            }
            if (Array.isArray(v)) {
                const out: unknown[] = [];
                for (const y of v) out.push(await walk(y));
                return out;
            }
            if (typeof v !== 'object' || v === null) return v;
            const out: Record<string, unknown> = {};
            for (const [k, y] of Object.entries(v)) out[k] = await walk(y);
            return out;
        };
        const text = JSON.stringify(await walk(x));
        return {text, bytes};
    }

    async unpack(from: unknown, fetch: (id: Id) => Promise<Bytes | null>): Promise<Kept> {
        const back = async (v: unknown): Promise<unknown> => {
            if (isTaken(v)) {
                const known = this.#known.get(v.as + (v.lost ?? v.$blob));
                if (known !== undefined) return known;
                const b = v.$blob ? await fetch(v.$blob) : new Uint8Array();
                // without it, rather than not at all
                if (!b) return v.as.startsWith('file:') ? new Blob([], {type: v.as.slice(5)}) : '';
                const it = v.as.startsWith('file:') ? new Blob([b], {type: v.as.slice(5)}) : v.as + await base64(new Blob([b]));
                if (v.$blob) this.#known.set(v.as + v.$blob, it);
                return it;
            }
            if (Array.isArray(v)) {
                const out: unknown[] = [];
                for (const y of v) out.push(await back(y));
                return out;
            }
            if (typeof v !== 'object' || v === null) return v;
            const out: Record<string, unknown> = {};
            for (const [k, y] of Object.entries(v)) out[k] = await back(y);
            // a model does not take a picture without its bytes
            const source = out['source'] as {type?: string; data?: unknown} | undefined;
            if (source?.type === 'base64' && source.data === '') return {type: 'text', text: '(This picture was lost.)'};
            return out;
        };
        const {head, said, photos} = from as Kept, list = async (all: unknown[]): Promise<unknown[]> => {
            const out: unknown[] = [];
            for (const x of all) {
                const text = JSON.stringify(x);
                if (!this.#same.has(text)) this.#same.set(text, await back(x));
                out.push(this.#same.get(text));
            }
            return out;
        };
        return {head: await back(head), said: await list(said), photos: await list(photos) as Kept['photos']};
    }
}
