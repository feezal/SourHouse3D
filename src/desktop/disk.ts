// Files on the disk, for src/io/files.ts: what a browser's file pickers do there. And which house belongs to which file:
//  - the houses live in the application ("Meine Häuser") and are saved there by themselves, as in the browser;
//  - a file is what one keeps, sends or takes along. A house knows the file it came from or was saved to, and Ctrl+S writes into it;
//  - opening a file whose house is here already goes on with that house. Only when the file was changed elsewhere does it come as a house of its own.
import type {Editor} from '../app/editor.ts';
import {t} from '../i18n/index.ts';
import {db, projectInfo, type HandleRow} from '../io/db.ts';
import type {Disk, FileHandle} from '../io/files.ts';
import type {Session} from '../io/session.ts';
import type {HomeDoc, Id} from '../model/types.ts';
import type {DeskFile, Desktop} from './bridge.ts';

/** as it lies in the database, in the place where a browser keeps its handles; `rev`: the save the file has, 0 when the house is as it came and lies nowhere yet, null when it had gone on already */
interface Row { projectId: Id; handle: DeskFile; modified: number; rev: number | null }

/** the system's word for why it could not be written, in ours */
function reason(e: unknown): string {
    const text = e instanceof Error ? e.message : String(e);
    return /ENOSPC|EDQUOT/.test(text) ? t('desktop.why.full') : /EACCES|EPERM|EROFS/.test(text) ? t('desktop.why.denied') : text.replace(/^Error invoking remote method '\w+': (\w*Error: )?/, '');
}

export class DeskDisk implements Disk {
    readonly #desktop: Desktop;
    readonly #editor: Editor;
    readonly #session: () => Session | null;
    /** told when a house has got a file, or its file the newest state */
    changed: () => void = () => {};
    constructor(desktop: Desktop, editor: Editor, session: () => Session | null) {
        this.#desktop = desktop;
        this.#editor = editor;
        this.#session = session;
    }

    handle({id, name}: DeskFile): FileHandle {
        const desktop = this.#desktop;
        return Object.assign({
            kind: 'file', id, name, requestPermission: () => Promise.resolve('granted'),
            async getFile() {
                const {bytes, modified} = await desktop.read(id);
                return new File([bytes], name, {lastModified: modified});
            },
            createWritable() {
                let all: Uint8Array;
                return Promise.resolve({write: (d: Uint8Array) => Promise.resolve(void (all = d)), close: () => desktop.write(id, all).catch((e: unknown) => Promise.reject(new Error(reason(e))))});
            },
        }) as unknown as FileHandle;
    }
    async showOpenFilePicker(o: {types: {accept: Record<string, string[]>}[]}): Promise<FileHandle[]> {
        const f = await this.#desktop.pickOpen(o.types.flatMap(x => Object.values(x.accept).flat()).map(e => e.replace('.', '')));
        return f ? [this.handle(f)] : [];
    }
    async showSaveFilePicker(o: {suggestedName: string}): Promise<FileHandle> {
        const f = await this.#desktop.pickSave(o.suggestedName);
        if (!f) throw new DOMException('nothing chosen', 'AbortError');
        return this.handle(f);
    }
    async dropped(file: File): Promise<FileHandle | null> {
        const f = await this.#desktop.dropped(file);
        return f && this.handle(f);
    }

    async #rows(): Promise<Row[]> {
        return (await db().then(d => d.getAll('handles')).catch(() => [])) as unknown as Row[];
    }
    async row(project: Id): Promise<Row | undefined> {
        return (await this.#rows()).find(r => r.projectId === project);
    }
    async recall(project: Id): Promise<{handle: FileHandle; modified: number} | undefined> {
        const r = await this.row(project);
        if (!r) return undefined;
        // moved or deleted since: then one is asked where to, as at the first time
        const there = await this.#desktop.read(r.handle.id).then(() => true, () => false);
        return there ? {handle: this.handle(r.handle), modified: r.modified} : undefined;
    }
    async remember(project: Id, handle: FileHandle, doc: HomeDoc): Promise<void> {
        const {id, name} = handle as unknown as DeskFile, {store} = this.#editor, modified = (await handle.getFile()).lastModified;
        // what was saved here up to now is what is in the file, unless somebody has gone on building while it was written
        const same = store.doc === doc && await this.#session()?.save() === true && store.doc === doc;
        const row: Row = {projectId: project, handle: {id, name}, modified, rev: same ? (await projectInfo(project))?.rev ?? 0 : null};
        await (await db()).put('handles', row as unknown as HandleRow);
        this.changed();
    }
    async again(handle: FileHandle): Promise<boolean> {
        const {id} = handle as unknown as DeskFile, mine = (await this.#rows()).filter(r => r.handle.id === id), session = this.#session();
        if (!mine.length || !session) return false;
        const {lastModified} = await handle.getFile();
        for (const r of mine) {
            const info = r.modified === lastModified ? await projectInfo(r.projectId) : undefined;
            if (info && await session.open(r.projectId)) {
                this.#editor.notify(t(info.rev === r.rev ? 'io.opened' : 'desktop.opened.newer', {name: info.name}), 'success');
                return true;
            }
        }
        for (const r of mine) if (await projectInfo(r.projectId)) {
            this.#editor.notify(t('desktop.opened.other', {file: r.handle.name}));
            break;
        }
        return false;
    }
}
