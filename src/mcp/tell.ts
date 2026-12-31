// The hint that a program has changed something: which one, what, and the way back.
import type {Editor} from '../app/editor.ts';
import {t} from '../i18n/index.ts';
import type {HomeDoc} from '../model/types.ts';
import type {Program} from './contract.ts';
import './strings.ts';

/** The step has the name of the program, and can be taken back right here as long as it is the last one. */
export function tell(editor: Editor, program: Program, what: string, made: HomeDoc): void {
    const {store} = editor;
    editor.notify(what ? t('mcp.changed', {program: program.name, what}) : t('mcp.changed.plain', {program: program.name}), 'info', {
        label: t('mcp.undo'), run: () => {
            if (store.doc === made && !store.busy) store.undo();
            else editor.notify(t('mcp.undo.late'));
        },
    });
}
