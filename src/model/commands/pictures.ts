// Pictures of the person's own in the frames of the house.
import {isDraft, current} from 'immer';
import {shownPictures} from '../../catalog/hang.ts';
import type {Asset, HomeDoc, HungPicture, Id} from '../types.ts';

/** Another picture in the same frame starts with its middle; whether one sees it whole stays as it was. */
export function hangPicture(draft: HomeDoc, itemId: Id, frame: number, asset: Asset): void {
    const it = draft.items[itemId];
    if (!it) return;
    draft.assets[asset.id] ??= asset;
    const was = it.pictures?.[frame];
    it.pictures = {...it.pictures, [frame]: {asset: asset.id, ...(was?.whole ? {whole: true} : {})}};
}
/** Back to the motif. */
export function takeDownPicture(draft: HomeDoc, itemId: Id, frame: number): void {
    const it = draft.items[itemId];
    if (!it?.pictures) return;
    const {[frame]: _, ...rest} = it.pictures;
    if (Object.keys(rest).length) it.pictures = rest;
    else delete it.pictures;
}
export function adjustPicture(draft: HomeDoc, itemId: Id, frame: number, how: Partial<Omit<HungPicture, 'asset'>>): void {
    const p = draft.items[itemId]?.pictures?.[frame];
    if (p) Object.assign(p, how);
}

const plain = <T extends object>(x: T): T => (isDraft(x) ? (current(x as never) as T) : x);
/**
 * Store reconciler: with its last use a picture leaves the document. Its bytes stay as long as an undo step or an earlier state names them.
 * One that nobody showed before the change stays: whoever put it there knows why.
 */
export function dropUnseenPictures(draft: HomeDoc, before: HomeDoc): void {
    // a picture that only hangs in the other state of the garden is still needed
    const items = plain(draft.items), underlays = plain(draft.underlays);
    if (items === before.items && underlays === before.underlays) return;
    if (!Object.values(before.assets).some(a => a.kind === 'image')) return;
    const now = shownPictures({items: {...draft.asIs?.items, ...items}, underlays});
    for (const id of shownPictures(before)) if (!now.has(id) && draft.assets[id]?.kind === 'image') delete draft.assets[id];
}
