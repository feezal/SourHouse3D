// A size that cannot be made of a thing's parts: nothing is changed and the nearest ones there are are offered.
import type {Editor} from '../app/editor.ts';
import {fmtLength, t} from '../i18n/index.ts';
import type {EntityRef} from '../model/types.ts';
import {measuresOf} from './commands.ts';
import './strings.ts';

/** true: it could not be made, and that was said. Ask before the value is set. */
export function offerNear(editor: Editor, ref: EntityRef, id: string, value: number): boolean {
    const find = () => measuresOf(editor.store.doc, ref).find(m => m.id === id), near = find()?.near?.(value);
    if (!near) return false;
    const ways = near.map(v => ({label: fmtLength(v, 3), run: () => editor.store.update(t('drag.measure'), d => measuresOf(d, ref).find(m => m.id === id)?.set(d, v))}));
    editor.notify(t('hud.near', {value: fmtLength(value, 3)}), 'info', ways[0], ways[1]);
    return true;
}
