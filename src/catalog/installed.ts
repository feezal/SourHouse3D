// Which imported models the catalogue offers: those of the open house, and those of the packages installed on this device (io/models/). Pure.
import type {Asset, HomeDoc, Id} from '../model/types.ts';
import {allItemTypes, itemType} from './index.ts';
import type {ItemType} from './types.ts';

const byId = new Map<Id, Asset>(), byOrigin = new Map<string, Asset>();

let turn = 0;
/** another number: something else is offered (together with `catalogVersion`) */
export const installedTurn = (): number => turn;
export function setInstalled(assets: readonly Asset[]): void {
    turn++;
    byId.clear();
    byOrigin.clear();
    for (const a of assets) {
        byId.set(a.id, a);
        if (a.origin) byOrigin.set(a.origin, a);
    }
}
export const isInstalled = (id: Id): boolean => byId.has(id);
export const installedAsset = (id: Id): Asset | undefined => byId.get(id);

let wanted: ((asset: Asset) => void) | null = null;
export const onWanted = (fn: (asset: Asset) => void): void => void (wanted = fn);
/** Somebody looks at an installed piece whose model has not been read yet: only then it is worth the time. */
export function want(type: ItemType): void {
    const id = assetOf(type.id), a = type.pending && id !== null ? byId.get(id) : undefined;
    if (a) wanted?.(a);
}

const assetOf = (type: string): Id | null => (type.startsWith('asset:') ? type.slice(6) : null);
/** The type of the same piece in the version that is installed, if this is another one. */
export function newerOf(doc: HomeDoc, type: string): ItemType | undefined {
    const id = assetOf(type), origin = id === null || byId.has(id) ? undefined : doc.assets[id]?.origin, now = origin === undefined ? undefined : byOrigin.get(origin);
    return now && itemType(`asset:${now.id}`);
}
/** What can be placed: not what is only looked at before it is taken, nor what has been removed, nor the older version a house still shows. */
export function offeredTypes(doc: HomeDoc): ItemType[] {
    return allItemTypes().filter(t => {
        if (t.retired) return false;
        const id = assetOf(t.id);
        return id === null || byId.has(id) || (doc.assets[id] !== undefined && !newerOf(doc, t.id));
    });
}

/**
 * Store reconciler: a house has in itself what it shows. A piece of an installed package comes into the document with its first use, and leaves it with
 * its last as long as the package is here to bring it, or its newer version, back.
 */
export function carryModels(draft: HomeDoc, before: HomeDoc): void {
    if (draft.items === before.items || !byId.size) return;
    const now = new Set<string>();
    for (const i of Object.values(draft.items)) now.add(i.type);
    for (const type of now) {
        const id = assetOf(type), a = id === null ? undefined : byId.get(id);
        if (a && !draft.assets[a.id]) draft.assets[a.id] = {...a};
    }
    for (const i of Object.values(before.items)) {
        const id = assetOf(i.type);
        const origin = id === null ? undefined : draft.assets[id]?.origin;
        if (id !== null && !now.has(i.type) && draft.assets[id] && (byId.has(id) || (origin !== undefined && byOrigin.has(origin)))) delete draft.assets[id];
    }
}
