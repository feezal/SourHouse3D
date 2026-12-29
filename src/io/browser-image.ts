// Pictures for exports, encoded by the browser: a JPEG of a material is a tenth of its PNG.
import type {Raster} from '../materials/types.ts';
import type {GlbImage} from './glb.ts';

export async function jpegImage(r: Raster): Promise<GlbImage> {
    const canvas = document.createElement('canvas');
    canvas.width = r.width;
    canvas.height = r.height;
    const data = new Uint8ClampedArray(r.color);
    for (let i = 3; i < data.length; i += 4) data[i] = 255;
    canvas.getContext('2d')!.putImageData(new ImageData(data, r.width, r.height), 0, 0);
    const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', 0.86));
    if (!blob) throw new Error('no picture');
    return {bytes: new Uint8Array(await blob.arrayBuffer()), mime: 'image/jpeg'};
}
