// The plan as a picture: for the list of houses, the project file and the PNG export.
import type {HomeDoc, Id} from '../model/types.ts';
import {planSvg} from '../plan2d/export.ts';

/** The storey one would show: the lowest one above the ground that has walls. */
export function mainLevel(doc: HomeDoc): Id {
    const used = new Set(Object.values(doc.walls).map(w => w.levelId));
    return (doc.levels.find(l => used.has(l.id) && l.elevation >= -0.5) ?? doc.levels.find(l => used.has(l.id)) ?? doc.levels[0]!).id;
}
export const svgOfPlan = (doc: HomeDoc): string => planSvg(doc, mainLevel(doc), {dimensions: false, roof: false, margin: 6});

/** `longest` = pixels of the longer side; or `scale` = pixels per millimetre of paper. */
export async function pngOf(svg: string, longest?: number, scale = 1): Promise<Blob> {
    const img = new Image(), url = URL.createObjectURL(new Blob([svg], {type: 'image/svg+xml'}));
    try {
        img.src = url;
        await img.decode();
        const [, w, h] = /width="([\d.]+)mm" height="([\d.]+)mm"/.exec(svg) ?? [];
        const width = Number(w) || img.width, height = Number(h) || img.height;
        // browsers stop at about 16 000 pixels a side
        const k = longest ? longest / Math.max(width, height) : Math.min(scale, 12_000 / Math.max(width, height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width * k));
        canvas.height = Math.max(1, Math.round(height * k));
        const g = canvas.getContext('2d')!;
        g.drawImage(img, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/png'));
        if (!blob) throw new Error('no picture');
        return blob;
    } finally {
        URL.revokeObjectURL(url);
    }
}
