// Unpacks animated GIFs away from the main thread, one picture whenever it is asked for one. The reader is pure, so it simply runs here too.
import {FilmStrip} from './film-strip.ts';

export type FilmAsk =
    | {kind: 'open'; id: number; bytes: Uint8Array; side: number; least: number}
    | {kind: 'next'; id: number; /** one that has been shown, to be written over */ used?: ArrayBuffer}
    | {kind: 'close'; id: number};
/** `last`: nothing comes after it. No picture: the file cannot be read. */
export interface FilmTold { id: number; picture: {pixels: ArrayBuffer; width: number; height: number; ms: number; last: boolean} | null }

const strips = new Map<number, FilmStrip>();
self.onmessage = (e: MessageEvent<FilmAsk>) => {
    const ask = e.data, {id} = ask;
    if (ask.kind === 'close') return void strips.delete(id);
    if (ask.kind === 'open') {
        const strip = FilmStrip.of(ask.bytes, ask.side, ask.least);
        if (strip) strips.set(id, strip);
        else self.postMessage({id, picture: null} satisfies FilmTold);
        return;
    }
    const strip = strips.get(id);
    if (!strip) return;
    const p = strip.next(ask.used);
    if (p) self.postMessage({id, picture: p} satisfies FilmTold, {transfer: [p.pixels]});
};
