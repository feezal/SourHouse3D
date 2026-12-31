// What the person hands over: pictures and PDFs, made ready for the model. The original stays here for a closer look.
import {PICTURE_TYPES, PictureError as PhotoError, canvasOf, decodeFile, encodedAs, freed} from '../io/read-picture.ts';
import {Problem} from './refs.ts';

/** what the models look at in full; more is scaled down on their side anyway */
const LONG = 2576, PIXELS = 3_750_000, PDF_MAX = 30 * 1024 * 1024;
/** what is kept for a closer look: more than this is a canvas on an iPhone not able to hold */
const KEPT = 16_000_000;
export const MAX_FILES = 10;
export const ACCEPT = `${PICTURE_TYPES},application/pdf`;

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
export {PhotoError};

export async function base64(b: Blob): Promise<string> {
    const url = await new Promise<string>((ok, no) => {
        const r = new FileReader();
        r.addEventListener('load', () => ok(r.result as string));
        r.addEventListener('error', () => no(r.error ?? new Error('unreadable')));
        r.readAsDataURL(b);
    });
    return url.slice(url.indexOf(',') + 1);
}
const jpeg = (c: HTMLCanvasElement): string => {
    const url = c.toDataURL('image/jpeg', 0.88);
    return url.slice(url.indexOf(',') + 1);
};

export async function readPhoto(file: File, id: string): Promise<Photo> {
    const name = file.name || 'photo';
    if (file.type === 'application/pdf' || /\.pdf$/i.test(name)) {
        if (file.size > PDF_MAX) throw new PhotoError('large');
        return {id, name, kind: 'pdf', original: new Blob([]), data: await base64(file), width: 0, height: 0, thumb: ''};
    }
    const {picture: bmp, heic} = await decodeFile(file);
    const W = bmp.width, H = bmp.height;
    // drawn anew: small enough, turned the right way up, and without the place and time a camera writes into its files
    const k = Math.min(1, LONG / Math.max(W, H), Math.sqrt(PIXELS / (W * H)));
    const [c, g] = canvasOf(W * k, H * k), s = 160 / Math.min(W, H), [tc, tg] = canvasOf(160, 160);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    tg.drawImage(bmp, (160 - W * s) / 2, (160 - H * s) / 2, W * s, H * s);
    const out: Photo = {id, name, kind: 'picture', original: await original(file, bmp, heic), data: jpeg(c), width: c.width, height: c.height, thumb: tc.toDataURL('image/jpeg', 0.8)};
    if ('close' in bmp) bmp.close();
    freed(c, tc);
    return out;
}
/** For a closer look: the bytes themselves (a file from the camera is gone later), or smaller, when a phone could not open it again. */
async function original(file: File, bmp: ImageBitmap | HTMLImageElement, heic: boolean): Promise<Blob> {
    const k = Math.min(1, Math.sqrt(KEPT / (bmp.width * bmp.height)));
    if (k === 1 && !heic) return new Blob([await file.arrayBuffer()], {type: file.type});
    const [c, g] = canvasOf(Math.floor(bmp.width * k), Math.floor(bmp.height * k));
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const b = await encodedAs(c, 'image/jpeg', 0.9);
    freed(c);
    return b ?? file;
}

/** A part of the original, as large as it is there. Shares of the picture, 0…1. */
export async function cropPhoto(photo: Photo, x: number, y: number, w: number, h: number): Promise<string> {
    if (photo.kind !== 'picture') throw new Problem('that is a PDF, there is no closer look at it');
    // the original may not have survived a reload, the picture made from it has
    const bmp = await createImageBitmap(photo.original, {imageOrientation: 'from-image'}).catch(async () => createImageBitmap(await (await fetch(`data:image/jpeg;base64,${photo.data}`)).blob()));
    try {
        const sx = Math.min(x, 0.99) * bmp.width, sy = Math.min(y, 0.99) * bmp.height, sw = Math.min(w * bmp.width, bmp.width - sx), sh = Math.min(h * bmp.height, bmp.height - sy);
        // a small piece is made bigger, or it is looked at as small as it is
        const k = Math.min(1400 / Math.max(sw, sh), 4), [c, g] = canvasOf(sw * k, sh * k);
        g.drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
        const data = jpeg(c);
        freed(c);
        return data;
    } finally {
        bmp.close();
    }
}

/** An SVG as a picture the model can look at. */
export async function pictureOfSvg(svg: string, longest: number): Promise<string> {
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await img.decode();
    const k = longest / Math.max(img.naturalWidth, img.naturalHeight, 1), [c, g] = canvasOf(img.naturalWidth * k, img.naturalHeight * k);
    g.drawImage(img, 0, 0, c.width, c.height);
    const data = jpeg(c);
    freed(c);
    return data;
}
