// Starting the two tools that take their subject from a panel: a piece of furniture, a finish.
import type {Editor} from '../app/editor.ts';
import {freshOf, itemType} from '../catalog/index.ts';
import type {ItemSize} from '../catalog/types.ts';
import {tx, t} from '../i18n/index.ts';
import type {Finish} from '../model/types.ts';
import {rememberFinish, rememberItem} from './base.ts';

type Params = Record<string, number | string | boolean>;

export function placeItem(editor: Editor, type: string, preset?: {size?: ItemSize; params?: Params}): void {
    rememberItem(type);
    const known = itemType(type);
    if (known?.fresh && !preset) preset = freshOf(known);
    if (!editor.tools.has('item')) return editor.notify(t('ui.tool.soon', {name: tx(itemType(type)?.name ?? {de: type, en: type})}));
    editor.setTool('item', {type, ...preset});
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
