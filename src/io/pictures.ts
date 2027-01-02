// The pictures of the project as something a view can show: `picture(id)` answers at once, null while the bytes are on their way;
// `onPictures` tells when one has arrived.
import type {Id} from '../model/types.ts';
import type {OwnPicture} from '../catalog/types.ts';
import {BUILT_IN, BUILT_IN_SIZE, builtInPixels} from '../catalog/screen-picture.ts';
import {getAsset, onAssets} from './assets.ts';
import type {Cut, OwnSource} from './own-export.ts';
import {canvasOf, decode, encodedAs, freed} from './read-picture.ts';

export interface Picture { url: string; /** pixels */ w: number; h: number }

const known = new Map<Id, Picture>(), loading = new Set<Id>(), missing = new Set<Id>();
const listeners = new Set<() => void>();
let listening = false;

export function picture(id: Id): Picture | null {
    const p = known.get(id);
    if (!p && !loading.has(id) && !missing.has(id)) void load(id);
    return p ?? null;
}
export function onPictures(fn: () => void): () => void {
    if (!listening) {
        listening = true;
        onAssets(id => missing.delete(id) && tell());
    }
    listeners.add(fn);
    return () => listeners.delete(fn);
}
const tell = (): void => {
    for (const fn of Array.from(listeners)) fn();
};

async function load(id: Id): Promise<void> {
    loading.add(id);
    const bytes = await getAsset(id), url = bytes && URL.createObjectURL(new Blob([bytes]));
    try {
        if (!url) throw new Error('no bytes');
        const img = new Image();
        img.src = url;
        await img.decode();
        known.set(id, {url, w: img.naturalWidth, h: img.naturalHeight});
    } catch {
        // its frame is shown instead; asked again when its bytes come after all
        missing.add(id);
        if (url) URL.revokeObjectURL(url);
    }
    loading.delete(id);
    tell();
}

let lake: HTMLCanvasElement | null = null;
/** What our own picture for screens is drawn from: computed once, and small. */
function ours(): HTMLCanvasElement {
    if (!lake) {
        const [c, g] = canvasOf(BUILT_IN_SIZE.width, BUILT_IN_SIZE.height, null);
        g.putImageData(new ImageData(builtInPixels(), c.width, c.height), 0, 0);
        lake = c;
    }
    return lake;
}

/** A picture's pixels or those of a part of it, no longer than `longest`, on paper of a colour. Null: its bytes are not here, or no picture. Whoever asked frees the canvas. */
export async function drawn(id: Id, longest: number, under: string | null, part?: Cut): Promise<HTMLCanvasElement | null> {
    const bytes = id === BUILT_IN ? null : await getAsset(id);
    if (!bytes && id !== BUILT_IN) return null;
    try {
        const p = bytes ? await decode(new Blob([bytes])) : ours(), {x, y, w, h} = part ?? {x: 0, y: 0, w: p.width, h: p.height}, k = Math.min(1, longest / Math.max(w, h)), [c, g] = canvasOf(w * k, h * k, under);
        g.drawImage(p, x, y, w, h, 0, 0, c.width, c.height);
        if ('close' in p) p.close();
        return c;
    } catch (e) {
        console.error(`picture ${id}`, e);
        return null;
    }
}

const smalls = new Map<Id, string>(), asked = new Set<Id>();
let line: Promise<unknown> = Promise.resolve();
/** A small copy for the panels, one after the other: thirty photos at once are more than a phone can hold. Null while it is made; `onPictures` tells. */
export function small(id: Id): string | null {
    const s = smalls.get(id);
    if (s || asked.has(id)) return s ?? null;
    asked.add(id);
    line = line.then(async () => {
        const c = await drawn(id, 480, null);
        if (c) {
            smalls.set(id, c.toDataURL('image/png'));
            freed(c);
            tell();
        } else asked.delete(id);
    });
    return null;
}

/** Without the person's own pictures: a television still shows ours. */
export const plainSource: OwnSource = {
    image: async p => (p.id === BUILT_IN ? ownSource.image(p) : null),
    pixels: async (p, longest) => (p.id === BUILT_IN ? ownSource.pixels(p, longest) : null),
    cut: async (p, part, longest) => (p.id === BUILT_IN ? ownSource.cut(p, part, longest) : null),
};

/** What the exports read the person's own pictures with. */
export const ownSource: OwnSource = {
    async image(p: OwnPicture) {
        const bytes = await getAsset(p.id);
        // as it is, when every program can read it
        if (bytes?.[0] === 0xff) return {bytes, mime: 'image/jpeg'};
        const c = await drawn(p.id, Infinity, p.under), b = c && await encodedAs(c, 'image/jpeg', 0.92);
        if (c) freed(c);
        return b ? {bytes: new Uint8Array(await b.arrayBuffer()), mime: 'image/jpeg'} : null;
    },
    async pixels(p, longest) {
        const c = await drawn(p.id, longest, p.under);
        if (!c) return null;
        const {width, height, data} = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
        freed(c);
        return {width, height, data};
    },
    async cut(p, part, longest) {
        const c = await drawn(p.id, longest, p.under, part), b = c && await encodedAs(c, 'image/jpeg', 0.85);
        if (c) freed(c);
        return b ? {bytes: new Uint8Array(await b.arrayBuffer()), mime: 'image/jpeg'} : null;
    },
};
