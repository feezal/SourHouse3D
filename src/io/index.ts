// Projects: autosave, files, import and export.
import type {Editor} from '../app/editor.ts';
import {sweepAssets} from './db.ts';
import {fileActions} from './actions.ts';
import {Files} from './files.ts';
import {registerPlanFiles} from './plan-files.ts';
import {Session} from './session.ts';
import './strings.ts';

export {assetNow, getAsset, onAssets, putAsset} from './assets.ts';
export {pickFile, registerFileType, type FileType} from './files.ts';

let current: Session | null = null;
/** The open project and its state of saving; null before `restore`. */
export const session = (): Session | null => current;

export function registerFileActions(editor: Editor): void {
    current = new Session(editor);
    const files = new Files(editor, current);
    files.listen();
    editor.registerAction(...fileActions(editor, current, files));
    registerPlanFiles(editor);
}

/** Open what was open last. On the first visit the empty house stays: the welcome offers the ways in. */
export async function restore(_editor: Editor): Promise<void> {
    await current?.start();
    setTimeout(() => {
        // a house that waits in localStorage for the database is not looked through there, and its pictures would be gone
        if (!current?.rescues) void sweepAssets().catch(() => undefined);
    }, 20_000);
}
