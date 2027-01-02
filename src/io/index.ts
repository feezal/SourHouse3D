// Projects: autosave, files, import and export.
import type {Editor} from '../app/editor.ts';
import {sweepAssets} from './db.ts';
import {fileActions} from './actions.ts';
import {Files} from './files.ts';
import {registerPlanFiles} from './plan-files.ts';
import {registerScanFiles} from './scan-files.ts';
import {Session} from './session.ts';
import {Sync} from './sync.ts';
import './strings.ts';

export {assetNow, getAsset, onAssets, putAsset} from './assets.ts';
export {pickFile, registerFileType, type FileType} from './files.ts';

let current: Session | null = null, syncing: Sync | null = null, onDisk: Files | null = null;
/** The open project and its state of saving; null before `restore`. */
export const session = (): Session | null => current;
/** Files on disk; for the desktop application, which opens some by itself. */
export const files = (): Files | null => onDisk;
/** What the optional server has of it. */
export const sync = (): Sync | null => syncing;

export function registerFileActions(editor: Editor): void {
    current = new Session(editor);
    syncing = new Sync(editor, current);
    const files = onDisk = new Files(editor, current);
    files.listen();
    editor.registerAction(...fileActions(editor, current, files, syncing));
    registerPlanFiles(editor);
    registerScanFiles(editor);
}

/** Open what was open last. On the first visit the empty house stays: the welcome offers the ways in. */
export async function restore(_editor: Editor): Promise<void> {
    if (current && syncing) current.first = await syncing.begin(current.mine);
    await current?.start();
    syncing?.run();
    setTimeout(() => {
        // a house that waits in localStorage for the database is not looked through there, and its pictures would be gone
        if (!current?.rescues) void sweepAssets().catch(() => undefined);
    }, 20_000);
}
