// PDF pages as pictures, with pdf.js. Loaded when somebody opens a PDF; everything it needs is part of our own build, nothing comes
// from the network: the worker, the decoders for scans (JBIG2, JPEG 2000) and the fonts a PDF may take for granted.
import {GlobalWorkerOptions, getDocument} from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {t} from '../i18n/index.ts';
import {LARGEST_SIDE, encoded, type PlanPicture} from './plan-files.ts';

GlobalWorkerOptions.workerSrc = worker;
const files = {
    ...import.meta.glob<string>('/node_modules/pdfjs-dist/wasm/{jbig2,openjpeg,qcms_bg}.wasm', {query: '?url', import: 'default', eager: true}),
    ...import.meta.glob<string>('/node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}', {query: '?url', import: 'default', eager: true}),
};
/** pdf.js asks for its files by name; the build gives them others. */
class OwnFiles {
    async fetch({filename}: {kind: string; filename: string}): Promise<Uint8Array> {
        const url = Object.entries(files).find(([path]) => path.endsWith(`/${filename}`))?.[1];
        const answer = url ? await fetch(url) : null;
        if (!answer?.ok) throw new Error(`not part of the build: ${filename}`);
        return new Uint8Array(await answer.arrayBuffer());
    }
}

export interface Pdf {
    pages: number;
    /** draws a page as large as the canvas's box allows; pixels */
    draw(page: number, canvas: HTMLCanvasElement, longest: number): Promise<{w: number; h: number}>;
    picture(page: number): Promise<PlanPicture>;
    close(): void;
}

/** a point of a PDF in metres of paper */
const POINT = 0.0254 / 72;

export async function openPdf(bytes: Uint8Array): Promise<Pdf> {
    const task = getDocument({data: bytes, BinaryDataFactory: OwnFiles, isEvalSupported: false, enableXfa: false} as Parameters<typeof getDocument>[0]);
    const doc = await task.promise.catch((e: unknown) => {
        throw new Error(t((e as Error).name === 'PasswordException' ? 'io.why.password' : 'io.why.pdf'));
    });
    const draw: Pdf['draw'] = async (n, canvas, longest) => {
        const page = await doc.getPage(n), whole = page.getViewport({scale: 1});
        const viewport = page.getViewport({scale: longest / Math.max(whole.width, whole.height)});
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        await page.render({canvas, viewport, background: '#ffffff'}).promise;
        page.cleanup();
        return {w: canvas.width, h: canvas.height};
    };
    return {
        pages: doc.numPages,
        draw,
        async picture(n) {
            const canvas = document.createElement('canvas'), size = await draw(n, canvas, LARGEST_SIDE);
            const page = await doc.getPage(n), paper = page.getViewport({scale: 1}).width * page.userUnit * POINT;
            return {...(await encoded(canvas)), ...size, metres: paper * 100};
        },
        close: () => void task.destroy(),
    };
}
