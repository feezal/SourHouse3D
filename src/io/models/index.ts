// Model packages: what is installed, the ways in (menu, file, drop, paste) and the instructions for an AI. The dialog is loaded when it is needed.
import type {Editor} from '../../app/editor.ts';
import type {Id} from '../../model/types.ts';
import {registerFileType} from '../files.ts';
import type {ModelsDialog} from './dialog.ts';
import {shareInstalled} from './shared.ts';
import {startInstalled} from './store.ts';
import './strings.ts';

/** A package somebody hands in. */
export interface Offer { name: string; bytes: Uint8Array<ArrayBuffer>; text?: boolean }
export const looksLikeModels = (text: string): boolean => /"sourhouse-models\/\d/.test(text);

async function open(editor: Editor, view: 'list' | 'guide', offers: Offer[] = []): Promise<ModelsDialog> {
    await import('./dialog.ts');
    let d = document.querySelector('sh-models');
    if (!d) {
        d = Object.assign(document.createElement('sh-models'), {editor, view});
        document.body.append(d);
    } else if (!offers.length) d.view = view;
    d.offer(offers);
    return d;
}

/** A model of this house as a package, for all houses or for others. */
export async function giveModel(editor: Editor, asset: Id): Promise<void> {
    const d = await open(editor, 'list');
    d.chosen = new Set([asset]);
    d.view = 'give';
}

export async function registerModels(editor: Editor): Promise<void> {
    registerFileType({ext: ['sourmodel'], open: async (_, files) => {
        await open(editor, 'list', await Promise.all(files.map(async f => ({name: f.name, bytes: new Uint8Array(await f.arrayBuffer())}))));
    }});
    editor.registerAction(
        {id: 'file.models', label: 'file.models', icon: 'item', group: 'file', words: 'models.words', run: async () => void (await open(editor, 'list'))},
        {id: 'help.models', label: 'help.models', icon: 'assistant', group: 'help', words: 'models.words', run: async () => void (await open(editor, 'guide'))},
    );
    addEventListener('paste', e => {
        if (e.composedPath().some(x => x instanceof HTMLInputElement || x instanceof HTMLTextAreaElement || x instanceof HTMLDialogElement || (x instanceof HTMLElement && x.isContentEditable))) return;
        const text = e.clipboardData?.getData('text/plain') ?? '';
        if (!looksLikeModels(text)) return;
        e.preventDefault();
        void open(editor, 'list', [{name: '', bytes: new TextEncoder().encode(text), text: true}]);
    });
    await startInstalled(editor);
    shareInstalled(editor);
}
