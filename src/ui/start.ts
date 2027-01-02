// Starting the two tools that take their subject from a panel: a piece of furniture, a finish.
import type {Editor} from '../app/editor.ts';
import {freshOf, itemType} from '../catalog/index.ts';
import {pieceKey} from '../catalog/spread.ts';
import type {ItemSize} from '../catalog/types.ts';
import {tx, t} from '../i18n/index.ts';
import type {Finish, HomeDoc, Item} from '../model/types.ts';
import {rememberFinish, rememberItem} from './base.ts';

type Params = Record<string, number | string | boolean>;

export function placeItem(editor: Editor, type: string, preset?: {size?: ItemSize; params?: Params}): void {
    rememberItem(pieceKey(type, preset?.params));
    const known = itemType(type);
    if (known?.fresh && !preset) preset = freshOf(known);
    if (!editor.tools.has('item')) return editor.notify(t('ui.tool.soon', {name: tx(itemType(type)?.name ?? {de: type, en: type})}));
    editor.setTool('item', {type, ...preset});
}

/** One more of a piece that stands in the house: the same type in its size, with its settings, finishes and pictures. Its name and what is bound to it stay its own. */
export function placeLike(editor: Editor, like: Item): void {
    rememberItem(itemType(like.type)?.spread ? pieceKey(like.type, like.params) : like.type);
    if (!editor.tools.has('item')) return;
    const {finishes, pictures, mirrored, light, lightName} = like;
    editor.setTool('item', {
        type: like.type, size: {w: like.w, d: like.d, h: like.h}, ...(like.params ? {params: like.params} : {}),
        item: {...(finishes ? {finishes} : {}), ...(pictures ? {pictures} : {}), ...(mirrored ? {mirrored} : {}), ...(light ? {light} : {}), ...(lightName ? {lightName} : {})},
    });
}
/** The different things that stand in a house, the most frequent first: what is the same in type, size, settings and finishes is one. */
export function thingsIn(doc: HomeDoc): {like: Item; count: number}[] {
    const seen = new Map<string, {like: Item; count: number}>();
    for (const i of Object.values(doc.items)) {
        if (i.hidden || !itemType(i.type)) continue;
        // every plant grows its own way: that is no other thing
        const {seed: _, ...params} = i.params ?? {};
        const key = JSON.stringify([i.type, i.w, i.d, i.h, params, i.finishes ?? {}, i.pictures ?? {}]), was = seen.get(key);
        if (was) was.count++;
        else seen.set(key, {like: i, count: 1});
    }
    return [...seen.values()].sort((a, b) => b.count - a.count);
}

export function paintWith(editor: Editor, finish: Finish): void {
    rememberFinish(finish);
    if (!editor.tools.has('paint')) return;
    editor.setTool('paint', {finish});
}

/** The finish the paint tool holds, if it says so. */
export function brushOf(editor: Editor): Finish | undefined {
    const tool = editor.tool as {id: string; options?: {finish?: Finish}} | null;
    return tool?.id === 'paint' ? tool.options?.finish : undefined;
}
