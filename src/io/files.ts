// Files on disk: picking, saving (File System Access API where there is one, a download elsewhere), dropping onto the window.
import type {Editor} from '../app/editor.ts';
import {t} from '../i18n/index.ts';
import type {HomeDoc, Id} from '../model/types.ts';
import {getAsset, putBytes} from './assets.ts';
import {db} from './db.ts';
import {EXTENSION, LIMIT, MIME, ZipError, packProject, parseHome, unpackProject} from './project-file.ts';
import type {Session} from './session.ts';
import {pngOf, svgOfPlan} from './plan-picture.ts';
import {HomeError} from './validate.ts';

export type FileHandle = FileSystemFileHandle & {
    queryPermission?(o: {mode: 'readwrite'}): Promise<PermissionState>;
    requestPermission?(o: {mode: 'readwrite'}): Promise<PermissionState>;
};
/** what the text of a model package says of itself (packages/format.ts) */
const PACKAGES = 'sourhouse-models/';
interface PickerType { description: string; accept: Record<string, string[]> }
interface Pickers {
    showSaveFilePicker?(o: {suggestedName: string; types: PickerType[]; id?: string}): Promise<FileHandle>;
    showOpenFilePicker?(o: {types: PickerType[]; id?: string; excludeAcceptAllOption?: boolean}): Promise<FileHandle[]>;
}
/** The desktop application has a disk of its own (src/desktop/disk.ts): there one can also ask to which house a file belongs. */
export interface Disk extends Pickers {
    recall(project: Id): Promise<{handle: FileHandle; modified: number} | undefined>;
    remember(project: Id, handle: FileHandle, doc: HomeDoc): Promise<void>;
    dropped(file: File): Promise<FileHandle | null>;
    /** true: the house of this file was here already, and is open now */
    again(handle: FileHandle): Promise<boolean>;
}
let disk: Disk | null = null;
export const useDisk = (d: Disk): void => void (disk = d);
const pickers = (): Pickers => disk ?? window as unknown as Pickers;
const aborted = (e: unknown): boolean => e instanceof DOMException && e.name === 'AbortError';

/** Another kind of file somebody can read: `.sh3d`, models, pictures. Tells the user itself what came of it. */
export interface FileType {
    /** lower case, without the dot: ['sh3d'] */
    ext: string[];
    /** all files of these kinds that were dropped or picked together */
    open(editor: Editor, files: File[]): void | Promise<void>;
}
const types: FileType[] = [];
/** Dropped files and "open a file" go to the first type that knows the extension. */
export function registerFileType(x: FileType): void {
    types.unshift(x);
}

const safe = (name: string): string => name.replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Haus';
export const fileName = (doc: HomeDoc, extension: string): string => safe(doc.name) + extension;

export function download(name: string, data: Blob): void {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(data);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

/** The user picks a file with the native dialog. */
export function pickFile(accept: string): Promise<File | null> {
    return new Promise(done => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = accept;
        // in the page as long as it is asked: nobody else holds it, and Chromium lets the dialog go with a field that the garbage collection takes
        input.hidden = true;
        const end = (file: File | null): void => {
            input.remove();
            done(file);
        };
        input.addEventListener('change', () => end(input.files?.[0] ?? null));
        input.addEventListener('cancel', () => end(null));
        document.body.append(input);
        input.click();
    });
}

export function whyNot(e: unknown): string {
    if (e instanceof HomeError) return t(e.fault === 'newer' ? 'io.why.newer' : 'io.why.home');
    if (e instanceof ZipError) return t(e.fault === 'size' ? 'io.why.size' : 'io.why.zip');
    return e instanceof Error ? e.message : String(e);
}

const SOURHOUSE = (): PickerType[] => [{description: t('io.file.sourhouse'), accept: {[MIME]: [EXTENSION]}}];

/** The file each project was last opened from or saved to. */
async function handleOf(id: Id): Promise<{handle: FileHandle; modified: number} | undefined> {
    return disk ? disk.recall(id) : (await db().then(d => d.get('handles', id)).catch(() => undefined)) as {handle: FileHandle; modified: number} | undefined;
}
async function rememberHandle(projectId: Id, handle: FileHandle, doc: HomeDoc): Promise<void> {
    try {
        if (disk) return await disk.remember(projectId, handle, doc);
        await (await db()).put('handles', {projectId, handle, modified: (await handle.getFile()).lastModified});
    } catch { /* only a comfort */ }
}

export class Files {
    readonly editor: Editor;
    readonly session: Session;
    constructor(editor: Editor, session: Session) {
        this.editor = editor;
        this.session = session;
    }

    async pack(doc: HomeDoc): Promise<{data: Uint8Array<ArrayBuffer>; missing: number}> {
        const bytes = new Map<Id, Uint8Array>();
        for (const id of Object.keys(doc.assets)) {
            const b = await getAsset(id);
            if (b) bytes.set(id, b);
        }
        const picture = await pngOf(svgOfPlan(doc), 480).then(async b => new Uint8Array(await b.arrayBuffer()), () => undefined);
        return {data: packProject(doc, bytes, picture), missing: Object.keys(doc.assets).length - bytes.size};
    }

    /** The picker comes first: the browser only opens it right after the click. */
    async save(as = false): Promise<void> {
        const {doc} = this.editor.store, project = this.session.projectId;
        try {
            let handle: FileHandle | null = null;
            if (pickers().showSaveFilePicker) {
                const known = as ? undefined : await handleOf(project);
                if (known && (await known.handle.requestPermission?.({mode: 'readwrite'}).catch(() => 'denied')) === 'granted') {
                    // changed by another program or on another computer since: then the user decides where to
                    const now = await known.handle.getFile().catch(() => null);
                    if (now && now.lastModified === known.modified) handle = known.handle;
                }
                handle ??= await pickers().showSaveFilePicker!({suggestedName: fileName(doc, EXTENSION), types: SOURHOUSE(), id: 'sourhouse'});
            }
            const {data, missing} = await this.pack(doc);
            if (handle) {
                // written beside the file and moved over it on close
                const w = await handle.createWritable();
                await w.write(data);
                await w.close();
                await rememberHandle(project, handle, doc);
            } else download(fileName(doc, EXTENSION), new Blob([data], {type: MIME}));
            this.session.savedAsFile(doc);
            const name = handle?.name ?? fileName(doc, EXTENSION);
            if (missing) this.editor.notify(t('io.saved.incomplete', {name, n: missing}), 'error');
            else this.editor.notify(t('io.saved.file', {name}), 'success');
        } catch (e) {
            if (aborted(e)) return;
            console.error(e);
            this.editor.notify(t('io.export.failed', {why: whyNot(e)}), 'error');
        }
    }

    /** To another device, over whatever the phone offers for that: AirDrop, mail, a cloud folder. A download where there is nothing. */
    async share(): Promise<void> {
        const {doc} = this.editor.store, name = fileName(doc, EXTENSION);
        try {
            const {data, missing} = await this.pack(doc);
            const file = new File([data], name, {type: MIME});
            if (!navigator.canShare?.({files: [file]})) download(name, file);
            else {
                try {
                    await navigator.share({files: [file]});
                } catch (e) {
                    if (aborted(e)) return;
                    if (!(e instanceof DOMException && e.name === 'NotAllowedError')) throw e;
                    // packing took longer than a tap counts: another one is needed, and now it is quick
                    this.editor.notify(t('io.share.ready'), 'info', {label: t('io.share.go'), run: () => void navigator.share({files: [file]}).catch((x: unknown) => { if (!aborted(x)) download(name, file); })});
                    return;
                }
            }
            this.session.savedAsFile(doc);
            if (missing) this.editor.notify(t('io.saved.incomplete', {name, n: missing}), 'error');
        } catch (e) {
            console.error(e);
            this.editor.notify(t('io.export.failed', {why: whyNot(e)}), 'error');
        }
    }

    async pick(): Promise<void> {
        const known = [EXTENSION, '.json', ...types.flatMap(x => x.ext.map(e => `.${e}`))];
        try {
            if (pickers().showOpenFilePicker) {
                const [handle] = await pickers().showOpenFilePicker!({types: [{description: 'SourHouse3D', accept: {[MIME]: known}}], id: 'sourhouse'});
                if (handle) await this.openAll([await handle.getFile()], handle);
                return;
            }
        } catch (e) {
            if (aborted(e)) return;
            console.error(e);
        }
        const file = await pickFile(known.join(','));
        if (file) await this.openAll([file]);
    }

    async open(file: File, handle?: FileHandle): Promise<void> {
        const ext = /\.[^.]+$/.exec(file.name.toLowerCase())?.[0] ?? '';
        try {
            if (ext === EXTENSION && handle && await disk?.again(handle)) return;
            if (ext === EXTENSION || ext === '.json') {
                const bytes = new Uint8Array(await file.arrayBuffer());
                const text = ext === '.json' ? new TextDecoder().decode(bytes) : '', models = types.find(x => x.ext.includes('sourmodel'));
                // a description of models has no other name when an AI hands it out
                if (models && text.slice(0, 20_000).includes(PACKAGES)) return void (await models.open(this.editor, [file]));
                // a bare home.json is welcome too: it is what somebody finds who unpacks the file
                const p = ext === '.json' ? {...parseHome(text), assets: new Map<Id, Uint8Array>()} : unpackProject(bytes);
                for (const [id, b] of p.assets) await putBytes(id, b);
                const name = p.doc.name || file.name.slice(0, -ext.length);
                if (!(await this.session.openNew({...p.doc, name}))) return;
                if (handle && ext === EXTENSION) await rememberHandle(this.session.projectId, handle, this.editor.store.doc);
                if (p.problems.length) console.warn('left out', p.problems);
                this.editor.notify(p.problems.length ? t('io.opened.problems', {name, n: p.problems.length}) : t('io.opened', {name}), 'success');
                return;
            }
            this.editor.notify(t('io.open.failed', {file: file.name, why: t('io.why.type')}), 'error');
        } catch (e) {
            console.error(e);
            this.editor.notify(t('io.open.failed', {file: file.name, why: whyNot(e)}), 'error');
        }
    }

    /** Several at once: each kind to the one that knows it; of our own only the first, there is one house open. */
    async openAll(list: readonly File[], handle?: FileHandle): Promise<void> {
        const groups = new Map<FileType, File[]>(), rest: File[] = [];
        for (const f of list) {
            // read whole it would take the tab with it, and the house that is open
            if (f.size > LIMIT) {
                this.editor.notify(t('io.open.failed', {file: f.name, why: t('io.why.size')}), 'error');
                continue;
            }
            const ext = /[^.]+$/.exec(f.name.toLowerCase())?.[0] ?? '', type = types.find(x => x.ext.includes(ext));
            if (type) groups.set(type, [...(groups.get(type) ?? []), f]);
            else rest.push(f);
        }
        if (rest[0]) await this.open(rest[0], list.length === 1 ? handle : undefined);
        for (const [type, group] of groups) {
            try {
                await type.open(this.editor, group);
            } catch (e) {
                console.error(e);
                this.editor.notify(t('io.open.failed', {file: group[0]!.name, why: whyNot(e)}), 'error');
            }
        }
    }

    /** Files from the desktop. What is dragged inside the program (furniture from the catalogue) is not ours. */
    listen(): void {
        const files = (e: DragEvent): boolean => e.dataTransfer?.types.includes('Files') ?? false;
        let hint: HTMLElement | null = null, gone: ReturnType<typeof setTimeout> | undefined;
        const hide = () => {
            hint?.remove();
            hint = null;
        };
        addEventListener('dragover', e => {
            if (!files(e)) return;
            e.preventDefault();
            e.dataTransfer!.dropEffect = 'copy';
            if (!hint) {
                hint = document.createElement('div');
                hint.textContent = t('io.drop');
                hint.style.cssText = `position:fixed;inset:12px;z-index:1000;pointer-events:none;display:grid;place-items:center;
                    border:2px dashed var(--sh-primary);border-radius:var(--sh-radius-lg);background:color-mix(in srgb, var(--sh-primary) 12%, transparent);
                    color:var(--sh-text);font:600 20px/1.3 var(--sh-font)`;
                document.body.append(hint);
            }
            // dragleave comes for every child; silence means it has left
            clearTimeout(gone);
            gone = setTimeout(hide, 250);
        });
        addEventListener('drop', e => {
            if (!files(e)) return;
            e.preventDefault();
            hide();
            const list = Array.from(e.dataTransfer!.files);
            // the handle has to be asked for before the event is over
            const item = Array.from(e.dataTransfer!.items).find(i => i.kind === 'file') as (DataTransferItem & {getAsFileSystemHandle?(): Promise<FileHandle | null>}) | undefined;
            const handle = disk && list[0] ? disk.dropped(list[0]).catch(() => null) : item?.getAsFileSystemHandle?.().catch(() => null);
            if (list.length) void (async () => this.openAll(list, (await handle) ?? undefined))();
        });
    }
}
