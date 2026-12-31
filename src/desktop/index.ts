// The page inside the desktop application (desktop/main/index.mjs): what the shell outside has to know, and what it asks for. Only in the build for it.
import type {Editor} from '../app/editor.ts';
import {t} from '../i18n/index.ts';
import {projectInfo} from '../io/db.ts';
import {useDisk} from '../io/files.ts';
import {files, session} from '../io/index.ts';
import {onLanguage, language} from '../i18n/index.ts';
import {deepActive} from '../ui/keyboard.ts';
import type {DeskFile, PageState} from './bridge.ts';
import {DeskDisk} from './disk.ts';
import {menusOf} from './menu.ts';
import {answerPrograms} from './programs.ts';
import './mcp-strings.ts';
import {speakAsApp, speakWithoutServer} from './strings.ts';

const desktop = window.sourhouseDesktop;
let disk: DeskDisk, handed: DeskFile[] = [];
/** how the views were divided before there was no 3D */
const BEFORE = 'sh.desktop.layout';
/** the address of the own server; '' = none */
export let server = '';

/** Before the last house is opened. */
export async function prepare(editor: Editor): Promise<void> {
    speakAsApp();
    disk = new DeskDisk(desktop, editor, session);
    useDisk(disk);
    const said = await desktop.begin();
    handed = said.files;
    server = said.server;
    if (!server) speakWithoutServer();
}

/** The shell stands. */
export function arrive(editor: Editor): void {
    editor.registerAction(
        {id: 'file.server', label: 'desktop.server', words: 'desktop.server.words', icon: 'gear', group: 'file', run: async () => {
            const {ServerDialog} = await import('./server-dialog.ts');
            if (!document.querySelector('sh-server')) document.body.append(new ServerDialog());
        }},
        {id: 'file.programs', label: 'mcp.open', words: 'mcp.open.words', icon: 'assistant', group: 'file', run: async () => {
            const {McpDialog} = await import('./mcp-dialog.ts');
            if (!document.querySelector('sh-mcp')) document.body.append(new McpDialog());
        }},
        {id: 'help.about', label: 'desktop.about', group: 'help', run: () => desktop.about()},
    );
    const open = async (f: DeskFile): Promise<void> => {
        const handle = disk.handle(f);
        try {
            await files()!.openAll([await handle.getFile()], handle);
        } catch (e) {
            console.error(e);
            editor.notify(t('io.open.failed', {file: f.name, why: t('desktop.why.gone')}), 'error');
        }
    };
    // one after the other: there is one house open
    let line = (async () => { for (const f of handed) await open(f); })();
    desktop.onOpen(f => (line = line.then(() => open(f))));
    desktop.onRun(id => {
        if (!typed(id)) editor.run(id);
        // a tick the system has set by itself is put right, also where nothing has changed
        said = '';
        soon();
    });

    /** the save that is in the file of the open house; null: it has none */
    let mine: {project: string; file: string; rev: number | null} | null = null, now = 0;
    const look = async (): Promise<void> => {
        const s = session()!, project = s.projectId, r = await disk.row(project);
        now = (await projectInfo(project).catch(() => undefined))?.rev ?? 0;
        mine = r ? {project, file: r.handle.id, rev: r.rev} : null;
    };
    const behind = (): boolean => mine !== null && (session()!.dirty || mine.rev !== now);

    let said = '', timer: ReturnType<typeof setTimeout> | undefined;
    const tell = async (): Promise<void> => {
        await look();
        const state: PageState = {lang: language(), theme: editor.settings.theme, name: editor.store.doc.name, file: mine?.file ?? null, behind: behind(), menus: menusOf(editor.actions)};
        const text = JSON.stringify(state);
        if (text === said) return;
        said = text;
        await desktop.state(state);
    };
    const soon = (): void => {
        timer ??= setTimeout(() => {
            timer = undefined;
            void tell().catch(e => console.error('the menu', e));
        }, 120);
    };
    disk.changed = soon;
    editor.subscribe(soon);
    editor.store.subscribe(soon);
    session()!.subscribe(soon);
    onLanguage(soon);
    soon();

    answerPrograms(desktop, editor);

    desktop.onClosing(() => void (async () => {
        for (let asked = false; ; asked = true) {
            editor.store.commit();
            const saved = await session()!.save() && !session()!.dirty;
            await look();
            // `failed`: as long as nothing can be kept in the application, a file that has everything is as good
            if (await desktop.bye({saved, behind: behind(), asked}) !== 'save') return;
            await files()!.save();
        }
    })());

    const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl2');
    // the shell brings back how the views were divided last time
    void document.querySelector('sh-app')!.updateComplete.then(() => {
        if (!gl) {
            // half a window of nothing looks like a program that hangs: the plan has it all to itself, and who wants 3D is told what it takes
            if (editor.settings.layout !== '2d') localStorage.setItem(BEFORE, editor.settings.layout);
            editor.set({layout: '2d'});
            editor.subscribe(() => {
                if (editor.settings.layout === '2d') return;
                editor.set({layout: '2d'});
                editor.notify(t('desktop.no3d'));
            });
            void desktop.noGraphics();
        } else if (localStorage.getItem(BEFORE)) {
            editor.set({layout: localStorage.getItem(BEFORE) === '3d' ? '3d' : 'split'});
            localStorage.removeItem(BEFORE);
        }
    });
    // there may only be so many at a time
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
}

const FIELD = new Map<string, Parameters<typeof desktop.edit>[0]>([['edit.undo', 'undo'], ['edit.redo', 'redo'], ['edit.cut', 'cut'], ['edit.copy', 'copy'], ['edit.paste', 'paste'], ['edit.selectAll', 'selectAll'], ['edit.delete', 'delete']]);
/** While somebody types, "Copy" in the menu means the text, as the key does (ui/keyboard.ts). */
function typed(id: string): boolean {
    const what = FIELD.get(id), el = deepActive();
    if (!what || !(el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['checkbox', 'radio', 'range', 'button', 'color'].includes(el.type)))) return false;
    if ((what === 'undo' || what === 'redo') && el.hasAttribute('data-idle')) return false;
    void desktop.edit(what);
    return true;
}
