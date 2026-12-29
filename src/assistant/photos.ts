// What the person hands over: pictures and PDFs, made ready for the model. The original stays here for a closer look.
import {Problem} from './refs.ts';

/** what the models look at in full; more is scaled down on their side anyway */
const LONG = 2576, PIXELS = 3_750_000, PDF_MAX = 30 * 1024 * 1024;
export const MAX_FILES = 10;
export const ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';

export interface Photo {
    /** photo1, photo2, … over the whole conversation */
    id: string;
    name: string;
    kind: 'picture' | 'pdf';
    /** base64 without a prefix: a JPEG, or the PDF as it is */
    data: string;
    width: number;
    height: number;
    /** for the list: a data URL */
    thumb: string;
    original: Blob;
}
export type Refused = 'heic' | 'kind' | 'large' | 'broken';
export class PhotoError extends Error {
    readonly why: Refused;
    constructor(why: Refused) {
        super(why);
        this.why = why;
    }
}

export async function base64(b: Blob): Promise<string> {
    const url = await new Promise<string>((ok, no) => {
        const r = new FileReader();
        r.addEventListener('load', () => ok(r.result as string));
        r.addEventListener('error', () => no(r.error ?? new Error('unreadable')));
        r.readAsDataURL(b);
    });
    return url.slice(url.indexOf(',') + 1);
}
const canvasOf = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    const g = c.getContext('2d')!;
    // what is see-through in a PNG would turn black in a JPEG
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, c.width, c.height);
    return [c, g];
};
const jpeg = (c: HTMLCanvasElement): string => {
    const url = c.toDataURL('image/jpeg', 0.88);
    return url.slice(url.indexOf(',') + 1);
};

export async function readPhoto(file: File, id: string): Promise<Photo> {
    const name = file.name || 'photo', base = {id, name, original: file};
    if (file.type === 'application/pdf' || /\.pdf$/i.test(name)) {
        if (file.size > PDF_MAX) throw new PhotoError('large');
        return {...base, kind: 'pdf', data: await base64(file), width: 0, height: 0, thumb: ''};
    }
    if (/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(name)) throw new PhotoError('heic');
    if (!/^image\/(jpeg|png|webp|gif|avif|bmp)$/.test(file.type)) throw new PhotoError('kind');
    let bmp: ImageBitmap;
    try {
        bmp = await createImageBitmap(file);
    } catch {
        throw new PhotoError('broken');
    }
    // drawn anew: small enough, turned the right way up, and without the place and time a camera writes into its files
    const k = Math.min(1, LONG / Math.max(bmp.width, bmp.height), Math.sqrt(PIXELS / (bmp.width * bmp.height)));
    const [c, g] = canvasOf(bmp.width * k, bmp.height * k), s = 160 / Math.min(bmp.width, bmp.height), [tc, tg] = canvasOf(160, 160);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    tg.drawImage(bmp, (160 - bmp.width * s) / 2, (160 - bmp.height * s) / 2, bmp.width * s, bmp.height * s);
    const out: Photo = {...base, kind: 'picture', data: jpeg(c), width: c.width, height: c.height, thumb: tc.toDataURL('image/jpeg', 0.8)};
    bmp.close();
    return out;
}

/** A part of the original, as large as it is there. Shares of the picture, 0…1. */
export async function cropPhoto(photo: Photo, x: number, y: number, w: number, h: number): Promise<string> {
    if (photo.kind !== 'picture') throw new Problem('that is a PDF, there is no closer look at it');
    const bmp = await createImageBitmap(photo.original);
    try {
        const sx = Math.min(x, 0.99) * bmp.width, sy = Math.min(y, 0.99) * bmp.height, sw = Math.min(w * bmp.width, bmp.width - sx), sh = Math.min(h * bmp.height, bmp.height - sy);
        // a small piece is made bigger, or it is looked at as small as it is
        const k = Math.min(1400 / Math.max(sw, sh), 4), [c, g] = canvasOf(sw * k, sh * k);
        g.imageSmoothingQuality = 'high';
        g.drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
        return jpeg(c);
    } finally {
        bmp.close();
    }
}

/** An SVG as a picture the model can look at. */
export async function pictureOfSvg(svg: string, longest = 1400): Promise<string> {
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await img.decode();
    const k = longest / Math.max(img.naturalWidth, img.naturalHeight, 1), [c, g] = canvasOf(img.naturalWidth * k, img.naturalHeight * k);
    g.drawImage(img, 0, 0, c.width, c.height);
    return jpeg(c);
}
