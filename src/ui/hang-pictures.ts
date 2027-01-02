// Pictures of the person's own come into the house: from a dialog, dropped on the panel or on a picture in 3D, or from the clipboard.
import type {Editor} from '../app/editor.ts';
import {frameAt} from '../catalog/hang.ts';
import {itemType, resolveParams} from '../catalog/index.ts';
import type {ItemType} from '../catalog/types.ts';
import {t} from '../i18n/index.ts';
import {putAsset} from '../io/assets.ts';
import {PictureError, readOwnPicture, readScreenPicture} from '../io/read-picture.ts';
import {hangPicture} from '../model/commands/index.ts';
import {levelOf} from '../model/doc.ts';
import type {Asset, HomeDoc, Id, Item} from '../model/types.ts';
import type {PlanPointer} from '../tools/types.ts';
import {isTyping, matchesShortcut} from './keyboard.ts';

/** The frame of a piece the panel is about, and how many files are being read. */
export const hanging = {item: '' as Id, frame: 0, reading: 0};
const listeners = new Set<() => void>();
export function onHanging(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
}
const tell = (): void => { for (const fn of Array.from(listeners)) fn(); };
export function chooseFrame(item: Id, frame: number): void {
    Object.assign(hanging, {item, frame});
    tell();
}
const frameOf = (item: Id): number => (hanging.item === item ? hanging.frame : 0);

type Framed = ItemType & {frames: NonNullable<ItemType['frames']>};
const framed = (it: Item | undefined): Framed | null => {
    const type = it && itemType(it.type);
    return type?.frames ? type as Framed : null;
};
/** The one picture that is selected. */
function selected(editor: Editor): Item | null {
    const [r, more] = editor.store.selection, it = r?.kind === 'item' && !more ? editor.store.doc.items[r.id] : undefined;
    return it && framed(it) ? it : null;
}

/** Whoever gives a screen a picture wants to see it. */
export function switchOn(d: HomeDoc, itemId: Id): void {
    const it = d.items[itemId];
    if (it) it.light = {...it.light, on: true};
}

/** Several files go into the chosen frame, then into the empty ones, then over the others. One step to undo. */
export async function hangFiles(editor: Editor, itemId: Id, files: readonly File[], frame = frameOf(itemId)): Promise<void> {
    const {store} = editor, house = store.doc.id, it = store.doc.items[itemId], type = framed(it);
    if (!it || !type || !files.length) return;
    const n = type.frames(it, resolveParams(type, it.params)).length, others = Array.from({length: n}, (_, i) => i).filter(i => i !== frame), empty = (i: number) => !it.pictures?.[i];
    const places = [frame, ...others.filter(empty), ...others.filter(i => !empty(i))], got: Asset[] = [];
    if (!n) return;
    hanging.reading++;
    tell();
    try {
        // one after the other: several large photos at once are more than a phone can hold
        for (const f of files) {
            if (got.length === n) break;
            try {
                const {bytes, format, w, h, still} = type.display ? await readScreenPicture(f) : {...await readOwnPicture(f), still: undefined};
                got.push(await putAsset(bytes, {name: f.name || t('picture.pasted'), kind: 'image', format, pixels: [w, h]}));
                if (still) editor.notify(t('picture.still', {name: f.name || t('picture.pasted')}));
            } catch (e) {
                if (!(e instanceof PictureError)) console.error(e);
                editor.notify(t(`picture.no.${e instanceof PictureError ? e.why : 'broken'}`, {name: f.name || t('picture.pasted')}), 'error');
            }
        }
    } finally {
        hanging.reading--;
        tell();
    }
    // another house may have been opened meanwhile, or the piece removed
    if (!got.length || store.doc.id !== house || !store.doc.items[itemId]) return;
    store.update(t(type.display ? 'picture.step.screen' : got.length > 1 ? 'picture.step.many' : 'picture.step'), d => {
        got.forEach((a, i) => hangPicture(d, itemId, places[i]!, a));
        if (type.display) switchOn(d, itemId);
    });
    if (files.length > n) editor.notify(n === 1 ? t(type.display ? 'picture.one.screen' : 'picture.one') : t('picture.more', {n}));
}

/** What the computer's clipboard has. For a button: the browser asks first. */
export async function hangFromClipboard(editor: Editor, itemId: Id): Promise<void> {
    try {
        for (const c of await navigator.clipboard.read()) {
            const type = c.types.find(x => x.startsWith('image/') && x !== 'image/svg+xml');
            if (type) return await hangFiles(editor, itemId, [new File([await c.getType(type)], '', {type})]);
        }
        editor.notify(t('picture.clipboard.empty'));
    } catch (e) {
        console.warn('clipboard', e);
        editor.notify(t('picture.clipboard.no'));
    }
}

const isPicture = (f: File): boolean => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|hei[cf])$/i.test(f.name);
interface View { at(e: MouseEvent): PlanPointer }

/** Files and the clipboard, wherever they arrive. In the capture phase: elsewhere a dropped picture is a plan to trace. */
export function installPictures(editor: Editor): () => void {
    const {store} = editor;
    /** the picture in 3D something is dragged over */
    const under = (e: DragEvent): {id: Id; frame: number; hit: PlanPointer['hit']} | null => {
        const view = e.composedPath().find(x => x instanceof HTMLElement && x.localName === 'sh-view3d') as unknown as View | undefined;
        if (!view || !e.dataTransfer?.types.includes('Files')) return null;
        const p = view.at(e), it = p.hit?.kind === 'item' ? store.doc.items[p.hit.id] : undefined, type = framed(it), level = it && levelOf(store.doc, it.levelId);
        return it && type && level ? {id: it.id, hit: p.hit, frame: p.world ? frameAt(type, it, resolveParams(type, it.params), level.elevation, p.world) : 0} : null;
    };
    let over = false;
    const drag = (e: DragEvent): void => {
        const at = under(e);
        if (!at) {
            if (over) store.setHover(null);
            over = false;
            return;
        }
        e.preventDefault();
        e.stopImmediatePropagation();
        e.dataTransfer!.dropEffect = 'copy';
        over = true;
        store.setHover(at.hit);
    };
    const drop = (e: DragEvent): void => {
        const at = under(e), files = [...e.dataTransfer?.files ?? []].filter(isPicture);
        over = false;
        if (!at || !files.length) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        store.setHover(null);
        store.select([{kind: 'item', id: at.id}]);
        chooseFrame(at.id, at.frame);
        void hangFiles(editor, at.id, files, at.frame);
    };

    // Ctrl+V means what was copied last: a piece in here, or a picture in another program. Whoever comes back from there means that.
    let mine = false, waiting: ReturnType<typeof setTimeout> | undefined;
    for (const id of ['edit.copy', 'edit.cut']) {
        const a = editor.actions.get(id);
        if (a) editor.registerAction({...a, run: () => {
            mine = true;
            return a.run();
        }});
    }
    const left = (): void => { mine = false; };
    const own = (): void => {
        clearTimeout(waiting);
        waiting = undefined;
        editor.run('edit.paste');
    };
    const key = (e: KeyboardEvent): void => {
        if (mine || !matchesShortcut(e, 'Ctrl+V') || isTyping(e) || e.composedPath().some(x => x instanceof HTMLDialogElement) || !selected(editor)) return;
        // left to the browser, which then says what is on the clipboard; one that does not gets the program's own paste
        e.stopImmediatePropagation();
        clearTimeout(waiting);
        waiting = setTimeout(own, 200);
    };
    const paste = (e: ClipboardEvent): void => {
        if (waiting === undefined) return;
        const files = [...e.clipboardData?.files ?? []].filter(isPicture), it = selected(editor);
        e.preventDefault();
        if (!files.length || !it) return own();
        clearTimeout(waiting);
        waiting = undefined;
        void hangFiles(editor, it.id, files);
    };
    const all = [['dragover', drag], ['drop', drop], ['keydown', key], ['paste', paste], ['blur', left]] as [string, EventListener][];
    for (const [type, fn] of all) window.addEventListener(type, fn, true);
    return () => { for (const [type, fn] of all) window.removeEventListener(type, fn, true); };
}
