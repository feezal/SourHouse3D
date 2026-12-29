// PNG and JPEG → pixels, in a worker. Pictures of furniture need no more than this many pixels.
import type {DecodePicture} from './model.ts';

const MAX = 512;

export const decodePicture: DecodePicture = async (bytes, id) => {
    if (typeof createImageBitmap === 'undefined' || typeof OffscreenCanvas === 'undefined') return null;
    const bitmap = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>]));
    const k = Math.min(1, MAX / Math.max(bitmap.width, bitmap.height)), width = Math.max(1, Math.round(bitmap.width * k)), height = Math.max(1, Math.round(bitmap.height * k));
    const g = new OffscreenCanvas(width, height).getContext('2d', {willReadFrequently: true})!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const {data} = g.getImageData(0, 0, width, height);
    // the mean in linear light: what the picture looks like from afar
    let r = 0, gr = 0, b = 0, n = 0, holes = 0;
    for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3]! < 128) {
            holes++;
            continue;
        }
        r += data[i]! ** 2.2; gr += data[i + 1]! ** 2.2; b += data[i + 2]! ** 2.2;
        n++;
    }
    const c = (s: number) => Math.round((s / (n || 1)) ** (1 / 2.2)).toString(16).padStart(2, '0');
    return {picture: {id, width, height, data, ...(holes > (width * height) / 100 ? {cutout: true} : {})}, average: `#${c(r)}${c(gr)}${c(b)}`};
};
