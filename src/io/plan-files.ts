// An architect's plan as a file — picture or PDF — becomes a picture that can lie under a storey.
import type {Action, Editor} from '../app/editor.ts';
import {t} from '../i18n/index.ts';
import {levelOf, onLevel} from '../model/doc.ts';
import {addUnderlay} from '../model/commands/index.ts';
import type {UnderlayMode} from '../tools/underlay.ts';
import {putAsset} from './assets.ts';
import {pickFile, registerFileType, whyNot} from './files.ts';

/** Finer than any screen shows it, and what every graphics card takes. */
export const LARGEST_SIDE = 4096;
/** Beyond this a scan is kept as a JPEG: photographs of paper do not shrink as PNG. */
const HEAVY = 6e6;

export interface PlanPicture {
    bytes: Uint8Array<ArrayBuffer>;
    format: 'png' | 'jpg' | 'webp';
    w: number;
    h: number;
    /** the sheet's width in metres of house, when its paper size is known and it is drawn at 1 : 100 */
    metres?: number;
}

const EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'pdf'];

export async function encoded(canvas: HTMLCanvasElement): Promise<Pick<PlanPicture, 'bytes' | 'format'>> {
    const as = async (type: string, quality?: number): Promise<Uint8Array<ArrayBuffer>> => {
        const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, type, quality));
        if (!blob) throw new Error(t('io.why.picture'));
        return new Uint8Array(await blob.arrayBuffer());
    };
    const png = await as('image/png');
    return png.length > HEAVY ? {bytes: await as('image/jpeg', 0.9), format: 'jpg'} : {bytes: png, format: 'png'};
}

/** The size that fits, never larger than it was. */
export function fitted(w: number, h: number, most = LARGEST_SIDE): {w: number; h: number} {
    const k = Math.min(1, most / Math.max(w, h));
    return {w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k))};
}

async function readPicture(file: File): Promise<PlanPicture> {
    const bytes = new Uint8Array(await file.arrayBuffer()), url = URL.createObjectURL(file);
    try {
        const img = new Image();
        img.src = url;
        await img.decode().catch(() => { throw new Error(t('io.why.picture')); });
        const {naturalWidth: w0, naturalHeight: h0} = img, size = fitted(w0, h0);
        const png = bytes[0] === 0x89, jpg = bytes[0] === 0xff;
        if (size.w === w0 && size.h === h0) return {bytes, format: png ? 'png' : jpg ? 'jpg' : 'webp', ...size};
        const canvas = document.createElement('canvas');
        canvas.width = size.w;
        canvas.height = size.h;
        const g = canvas.getContext('2d')!;
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, size.w, size.h);
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, 0, 0, size.w, size.h);
        return {...(await encoded(canvas)), ...size};
    } finally {
        URL.revokeObjectURL(url);
    }
}

async function readPdf(file: File): Promise<{picture: PlanPicture; page: number; pages: number} | null> {
    const {openPdf} = await import('./pdf.ts');
    const pdf = await openPdf(new Uint8Array(await file.arrayBuffer()));
    try {
        const page = pdf.pages === 1 ? 1 : await (await import('../ui/pdf-pages.ts')).choosePage(file.name, pdf);
        return page === null ? null : {picture: await pdf.picture(page), page, pages: pdf.pages};
    } finally {
        pdf.close();
    }
}

/** Puts the file under the current storey and goes on to the scale. */
export async function layUnder(editor: Editor, file: File): Promise<void> {
    if (editor.lock === 'all') return editor.refuse();
    const {store} = editor, levelId = store.levelId;
    const pdf = /\.pdf$/i.test(file.name);
    if (pdf) editor.notify(t('underlay.reading'));
    const read = pdf ? await readPdf(file) : {picture: await readPicture(file), page: 1, pages: 1};
    // the storey may be gone by now: reading takes a moment
    if (!read || !levelOf(store.doc, levelId)) return;
    const {picture: p} = read;
    const name = file.name.replace(/\.[^.]+$/, '') + (read.pages > 1 ? ` · ${t('underlay.page', {n: read.page})}` : '');
    const asset = await putAsset(p.bytes, {name: file.name, kind: 'image', format: p.format});
    let made = {id: '', like: null as string | null};
    store.update(t('file.underlay.step'), d => {
        made = addUnderlay(d, levelId, asset, {w: p.w, h: p.h, ...(p.metres ? {metres: p.metres} : {})}, name);
    });
    store.setLevel(levelId);
    if (editor.settings.layout === '3d') editor.set({layout: '2d'});
    store.select([{kind: 'underlay', id: made.id}]);
    editor.lookAt({to: 'selection'});
    if (made.like) {
        editor.setTool('select');
        editor.notify(t('underlay.like'), 'success', {label: t('underlay.scale'), run: () => editor.setTool('underlay', {id: made.id, mode: 'scale'})});
    } else editor.setTool('underlay', {id: made.id, mode: 'scale'});
}

export function registerPlanFiles(editor: Editor): void {
    registerFileType({ext: EXTENSIONS, open: async (ed, files) => { for (const f of files) await layUnder(ed, f); }});
    const here = (): boolean => onLevel(editor.store.doc.underlays, editor.store.levelId).some(u => !u.hidden);
    const tool = (mode: UnderlayMode): Action => ({
        id: `underlay.${mode}`, label: `underlay.${mode}.long`, icon: 'plan', group: 'object', enabled: here,
        run: () => {
            const s = editor.store.selection[0];
            editor.setTool('underlay', {mode, ...(s?.kind === 'underlay' ? {id: s.id} : {})});
        },
    });
    editor.registerAction(
        {
            id: 'file.underlay', label: 'file.underlay', icon: 'plan', group: 'file', changes: true,
            run: async () => {
                const file = await pickFile(EXTENSIONS.map(x => `.${x}`).join(','));
                if (!file) return;
                try {
                    await layUnder(editor, file);
                } catch (e) {
                    console.error(e);
                    editor.notify(t('io.open.failed', {file: file.name, why: whyNot(e)}), 'error');
                }
            },
        },
        tool('scale'), tool('straighten'), tool('place'),
    );
}
