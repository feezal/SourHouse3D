// "Replace by …": what is selected waits for a piece of the catalogue. The panel beside the tools shows it and takes the choice.
import type {Editor} from '../app/editor.ts';
import {calledAs, itemType} from '../catalog/index.ts';
import {pieceKey} from '../catalog/spread.ts';
import type {ItemSize, Params} from '../catalog/types.ts';
import {t, tx} from '../i18n/index.ts';
import type {Id} from '../model/types.ts';
import {replaced} from '../tools/replace.ts';
import {rememberItem} from './base.ts';

interface Going { ids: Id[]; /** the catalogue was opened for this and goes again with it */ opened: boolean }
const going = new WeakMap<Editor, Going>();

/** The pieces that can be replaced now. */
export const replaceable = (editor: Editor): Id[] => editor.store.selection.flatMap(r => (r.kind === 'item' && editor.store.doc.items[r.id] && !editor.store.doc.items[r.id]!.locked ? [r.id] : []));

export function startReplacing(editor: Editor, opened: boolean): void {
    const ids = replaceable(editor);
    if (!ids.length) return;
    if (editor.tool?.id !== 'select') editor.setTool('select');
    going.set(editor, {ids, opened});
    editor.emit('tool');
}
/** What waits for its successor. Another selection or another tool means that it was not meant any more. */
export function replacing(editor: Editor): Id[] | null {
    const g = going.get(editor);
    if (!g) return null;
    const now = replaceable(editor);
    if (editor.tool?.id === 'select' && now.length === g.ids.length && now.every((id, i) => id === g.ids[i])) return g.ids;
    going.delete(editor);
    return null;
}
export const forgetReplacing = (editor: Editor): void => void going.delete(editor);
/** true: the catalogue is to be put away again */
export function stopReplacing(editor: Editor): boolean {
    const opened = going.get(editor)?.opened ?? false;
    going.delete(editor);
    editor.emit('tool');
    return opened;
}
export function replaceBy(editor: Editor, type: string, preset?: {size: ItemSize; params: Params}): boolean {
    const ids = replacing(editor), {store} = editor, known = itemType(type), name = tx(known ? calledAs(known, preset?.params) : {de: type, en: type});
    if (!ids) return false;
    rememberItem(pieceKey(type, preset?.params));
    editor.welcome([{id: '', type}]);
    const changed = replaced(store.doc, ids, type, preset);
    store.update(t('edit.replace.step', {name}), d => { for (const i of changed) d.items[i.id] = i; });
    editor.notify(t(ids.length > 1 ? 'edit.replace.done.many' : 'edit.replace.done', {n: ids.length, name}), 'success', {label: t('ui.undo'), run: () => store.undo()});
    return stopReplacing(editor);
}
