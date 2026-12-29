// Pictures for tests, drawn here: four coloured corners, so that one sees which way up they are and whether a side is missing.
import type {Page} from '@playwright/test';

export interface Drawn {
    w: number; h: number; type?: 'image/jpeg' | 'image/png' | 'image/webp';
    /** a camera held upright: stored lying on its side, with a note how to turn it, and with a place */
    exif?: boolean;
    /** a hole in the middle */
    hole?: boolean;
    /** makes it another picture */
    mark?: string;
}
export const PLACE = 'SECRETPLACE';
export interface FileOf { name: string; mimeType: string; buffer: Buffer }

/** red | green over blue | yellow */
export async function picture(page: Page, name: string, o: Drawn): Promise<FileOf> {
    const {type = 'image/jpeg'} = o;
    const data = await page.evaluate(async ({w, h, type, exif, hole, mark}) => {
        const c = document.createElement('canvas'), g = c.getContext('2d')!;
        [c.width, c.height] = exif ? [h, w] : [w, h];
        if (exif) {
            g.translate(0, w);
            g.rotate(-Math.PI / 2);
        }
        [['#d02020', 0, 0], ['#20a020', 1, 0], ['#2040d0', 0, 1], ['#e0c020', 1, 1]].forEach(([color, x, y]) => {
            g.fillStyle = color as string;
            g.fillRect((x as number) * w / 2, (y as number) * h / 2, w / 2, h / 2);
        });
        g.strokeStyle = g.fillStyle = '#ffffff';
        g.lineWidth = Math.max(2, h / 200);
        g.beginPath();
        g.arc(w / 2, h / 2, Math.min(w, h) / 4, 0, 7);
        g.stroke();
        g.font = `${h / 12}px sans-serif`;
        g.textAlign = 'center';
        g.fillText(`OBEN ${mark}`, w / 2, h / 8);
        if (hole) g.clearRect(w / 3, h / 3, w / 3, h / 3);
        const blob = await new Promise<Blob | null>(go => c.toBlob(go, type, 0.9));
        return [...new Uint8Array(await blob!.arrayBuffer())];
    }, {w: o.w, h: o.h, type, exif: o.exif ?? false, hole: o.hole ?? false, mark: o.mark ?? ''});
    const plain = Buffer.from(data);
    return {name, mimeType: type, buffer: o.exif ? Buffer.concat([plain.subarray(0, 2), exifOf(6), plain.subarray(2)]) : plain};
}
/** The segment a camera puts behind the first two bytes: the orientation, and a description. */
function exifOf(orientation: number): Buffer {
    const text = Buffer.from(`${PLACE}\0`), tiff = Buffer.alloc(38 + text.length);
    tiff.write('MM\0*', 0, 'latin1');
    tiff.writeUInt32BE(8, 4);
    tiff.writeUInt16BE(2, 8);
    // ImageDescription, a text further down
    [0x010e, 2].forEach((v, i) => tiff.writeUInt16BE(v, 10 + i * 2));
    tiff.writeUInt32BE(text.length, 14);
    tiff.writeUInt32BE(38, 18);
    [0x0112, 3].forEach((v, i) => tiff.writeUInt16BE(v, 22 + i * 2));
    tiff.writeUInt32BE(1, 26);
    tiff.writeUInt16BE(orientation, 30);
    text.copy(tiff, 38);
    const head = Buffer.from([0xff, 0xe1, 0, 0, ...Buffer.from('Exif\0\0', 'latin1')]);
    head.writeUInt16BE(tiff.length + 8, 2);
    return Buffer.concat([head, tiff]);
}
