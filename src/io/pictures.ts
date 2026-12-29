// The pictures of the project as something a view can show: `picture(id)` answers at once, null while the bytes are on their way;
// `onPictures` tells when one has arrived.
import type {Id} from '../model/types.ts';
import {getAsset, onAssets} from './assets.ts';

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
