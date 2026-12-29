// Pictures of "the person's own" for the exports, painted by a formula. Also used by scripts/check-feezal.mjs.
import {itemType} from '../src/catalog/index.ts';
import type {OwnPicture} from '../src/catalog/types.ts';
import type {OwnSource} from '../src/io/own-export.ts';
import {png} from '../src/io/png.ts';
import type {HomeDoc, HungPicture} from '../src/model/types.ts';

/** Red grows to the right, green downwards: a colour tells the place it was taken from. Blue tells the pictures apart. */
export const colorAt = (id: string, u: number, v: number): [number, number, number] => [u * 255, v * 255, (Number(/\d+$/.exec(id)?.[0] ?? 0) * 25) % 256];
function painted(p: OwnPicture, {x, y, w, h}: {x: number; y: number; w: number; h: number}, longest: number): {width: number; height: number; data: Uint8ClampedArray} {
    const k = Math.min(1, longest / Math.max(w, h)), width = Math.max(1, Math.round(w * k)), height = Math.max(1, Math.round(h * k)), data = new Uint8ClampedArray(width * height * 4);
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) data.set([...colorAt(p.id, (x + (i + 0.5) * w / width) / p.width, (y + (j + 0.5) * h / height) / p.height), 255], (j * width + i) * 4);
    return {width, height, data};
}
const all = (p: OwnPicture) => ({x: 0, y: 0, w: p.width, h: p.height});
const file = ({data, ...size}: ReturnType<typeof painted>) => ({bytes: png({...size, color: data}), mime: 'image/png'});
export const paintedSource: OwnSource = {
    image: async p => file(painted(p, all(p), Infinity)),
    pixels: async (p, longest) => painted(p, all(p), longest),
    cut: async (p, part, longest) => file(painted(p, part, longest)),
};

/** Ten pictures: a wall of six, seen in every way there is, and four more, one of them twice. `photo-10` is the smallest, `photo-9` the next. */
export function hangTen(d: HomeDoc, levelId = d.levels[0]!.id, x = 3, y = 0.4): void {
    const sizes: [number, number][] = [[1600, 1200], [1200, 1600], [2048, 1024], [300, 300]];
    const hang = (id: string, type: string, at: [number, number, number], size: object, pictures: (Partial<HungPicture> & {n: number})[], more: object = {}): void => {
        const t = itemType(type)!, own: Record<number, HungPicture> = {};
        pictures.forEach(({n, ...how}, i) => {
            const asset = `photo-${n}`;
            d.assets[asset] = {id: asset, name: `${asset}.jpg`, kind: 'image', format: 'jpg', pixels: sizes[n % 4]!};
            own[i] = {asset, ...how};
        });
        d.items[id] = {id, levelId, type, x: at[0], y: at[1], elevation: at[2], rotation: 0, ...t.size, ...size, pictures: own, ...more};
    };
    hang('own-wall', 'picture-set', [x, y, 1], {w: 1.8, h: 1.2}, [{n: 1}, {n: 2, whole: true}, {n: 3, x: 0, zoom: 2}, {n: 4, x: 1, y: 0.2, zoom: 3}, {n: 5, y: 1}, {n: 6}]);
    hang('own-mirrored', 'picture', [x + 1.5, y, 1], {w: 0.7, h: 0.5}, [{n: 7, zoom: 1.5, x: 0.2}], {mirrored: true});
    hang('own-again', 'picture', [x + 1.5, y, 1.7], {w: 0.7, h: 0.5}, [{n: 7, x: 0.9, zoom: 2}]);
    hang('own-turned', 'picture', [0.6, 3, 1], {w: 0.6, h: 0.8}, [{n: 8}], {rotation: -90});
    hang('own-small', 'picture', [x - 1.4, y, 1], {w: 0.13, h: 0.18}, [{n: 9}]);
    hang('own-smallest', 'picture', [x - 1.4, y, 1.4], {w: 0.1, h: 0.13}, [{n: 10}]);
}
