// A picture file from outside → pixels, and a picture of the person's own → what is kept of it. For the assistant's photos and the
// pictures on the walls alike.
import {isGif, readGif} from './gif.ts';

/** no HEIC in here: then an iPhone hands its photos over as JPEG by itself */
export const PICTURE_TYPES = 'image/jpeg,image/png,image/webp';
/** what a screen takes as well */
export const SCREEN_TYPES = `${PICTURE_TYPES},image/gif`;
export type Refused = 'heic' | 'kind' | 'large' | 'broken';
export class PictureError extends Error {
    readonly why: Refused;
    constructor(why: Refused) {
        super(why);
        this.why = why;
    }
}
const isHeic = (f: File): boolean => /hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name);

/** An empty canvas; `ground`: what is see-through in a PNG would turn black in a JPEG. */
export function canvasOf(w: number, h: number, ground: string | null = '#ffffff'): [HTMLCanvasElement, CanvasRenderingContext2D] {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    const g = c.getContext('2d')!;
    if (ground) {
        g.fillStyle = ground;
        g.fillRect(0, 0, c.width, c.height);
    }
    g.imageSmoothingQuality = 'high';
    return [c, g];
}
/** Safari holds on to the memory of a canvas for a while; with several large pictures it would run out. */
export const freed = (...all: HTMLCanvasElement[]): void => { for (const c of all) c.width = c.height = 0; };
export const encodedAs = (c: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> => new Promise(done => c.toBlob(done, type, quality));

/** Turned the right way up. An <img> reads some pictures that createImageBitmap does not, HEIC on Apple's devices among them. */
export async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
    try {
        return await createImageBitmap(file, {imageOrientation: 'from-image'});
    } catch {
        const img = new Image(), url = URL.createObjectURL(file);
        try {
            img.src = url;
            await img.decode();
            return img;
        } finally {
            URL.revokeObjectURL(url);
        }
    }
}
/** The same with the reason when it does not work. SVG is none of these: it can hold scripts and addresses. */
export async function decodeFile(file: File): Promise<{picture: ImageBitmap | HTMLImageElement; heic: boolean}> {
    const heic = isHeic(file);
    if (!heic && !/^image\/(jpeg|png|webp|gif|avif|bmp)$/.test(file.type)) throw new PictureError('kind');
    try {
        const picture = await decode(file);
        if (!picture.width || !picture.height) throw new Error('empty');
        return {picture, heic};
    } catch {
        throw new PictureError(heic ? 'heic' : 'broken');
    }
}

/** Longest side of what is kept: finer than a poster is ever looked at, and a megabyte instead of ten. */
export const KEPT_SIDE = 2048;
/** what a phone can still open */
const LARGEST_FILE = 60 * 1024 * 1024;
/** beyond this a see-through picture is tried as WebP: photographs do not shrink as PNG */
const HEAVY = 3e6;

export interface KeptPicture { bytes: Uint8Array<ArrayBuffer>; format: 'jpg' | 'png' | 'webp' | 'gif'; w: number; h: number }
/** Drawn anew: small enough, turned the right way up, and without the place and time a camera writes into its files. */
export async function readOwnPicture(file: File): Promise<KeptPicture> {
    if (file.size > LARGEST_FILE) throw new PictureError('large');
    const {picture: p} = await decodeFile(file), k = Math.min(1, KEPT_SIDE / Math.max(p.width, p.height)), [c, g] = canvasOf(p.width * k, p.height * k, null);
    try {
        g.drawImage(p, 0, 0, c.width, c.height);
        const {width: w, height: h} = c;
        let blob: Blob | null;
        if (file.type === 'image/jpeg' || opaque(g, w, h)) blob = await encodedAs(c, 'image/jpeg', 0.9);
        else {
            blob = await encodedAs(c, 'image/png');
            const other = blob && blob.size > HEAVY ? await encodedAs(c, 'image/webp', 0.9) : null;
            // a browser that cannot write WebP answers with a PNG
            if (other?.type === 'image/webp') blob = other;
        }
        if (!blob) throw new PictureError('broken');
        return {bytes: new Uint8Array(await blob.arrayBuffer()), format: blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png', w, h};
    } finally {
        if ('close' in p) p.close();
        freed(c);
    }
}
/** What an animated GIF may have, bytes and pixels: it is kept as it is, and one canvas of its size is held as long as it plays. */
export const MOVING = {file: 20 * 1024 * 1024, area: 4e6};
/** For a screen: an animated GIF stays one, byte for byte. `still`: it is too large to play, so its first picture is taken. */
export async function readScreenPicture(file: File): Promise<KeptPicture & {still?: true}> {
    if (file.size > LARGEST_FILE) throw new PictureError('large');
    if (!isGif(new Uint8Array(await file.slice(0, 6).arrayBuffer()))) return readOwnPicture(file);
    const bytes = new Uint8Array(await file.arrayBuffer()), gif = readGif(bytes);
    if (!gif) throw new PictureError('broken');
    const large = bytes.length > MOVING.file || gif.w * gif.h > MOVING.area;
    if (gif.frames.length > 1 && !large) return {bytes, format: 'gif', w: gif.w, h: gif.h};
    return {...await readOwnPicture(new File([bytes], file.name, {type: 'image/gif'})), ...(gif.frames.length > 1 ? {still: true} : {})};
}
function opaque(g: CanvasRenderingContext2D, w: number, h: number): boolean {
    const {data} = g.getImageData(0, 0, w, h);
    for (let i = 3; i < data.length; i += 4) if (data[i]! < 250) return false;
    return true;
}
