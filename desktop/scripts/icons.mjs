// All pictures of the application come from ONE file, build/icon.png: 1024 × 1024 with transparency, the motif on its tile, round corners
// included and no room around it. Replace it and run
//   node scripts/icons.mjs
// (scripts/pack.mjs does it by itself). That writes made/icon.png (512), icons/<size>x<size>.png for Linux, icon.ico, icon.icns, and
// house.ico and house.icns, a sheet of paper with the motif on it for a .sourhouse file, and models.ico and models.icns, one with a chair for a .sourmodel.
// Two things may lie beside it, and without them it goes as well: build/mark.png, the motif without its tile, for the sheet of paper, and
// build/small/<size>.png, drawn for that size, where a scaled tile would be a blot (16 to 48 px on Windows and Linux, 16 and 32 on macOS).
// All of them come from artwork/ (docs/artwork.md).
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {crc32, deflateSync, inflateSync} from 'node:zlib';

/** 8 bits a colour, with or without transparency, as every drawing program writes it */
export function readPng(data) {
    let at = 8, head = null;
    const packed = [];
    while (at < data.length) {
        const size = data.readUInt32BE(at), type = data.toString('latin1', at + 4, at + 8), body = data.subarray(at + 8, at + 8 + size);
        if (type === 'IHDR') head = {size: body.readUInt32BE(0), high: body.readUInt32BE(4), depth: body[8], colour: body[9], laced: body[12]};
        if (type === 'IDAT') packed.push(body);
        at += size + 12;
    }
    if (!head || head.size !== head.high || head.size < 512 || head.depth !== 8 || ![2, 6].includes(head.colour) || head.laced) throw new Error('build/icon.png has to be a square PNG, 1024 × 1024, 8 bits a colour, not interlaced, no palette');
    const {size} = head, n = head.colour === 6 ? 4 : 3, wide = size * n, raw = inflateSync(Buffer.concat(packed)), now = Buffer.alloc(wide * size), out = Buffer.alloc(size * size * 4, 255);
    for (let y = 0; y < size; y++) {
        const how = raw[y * (wide + 1)];
        for (let x = 0; x < wide; x++) {
            const i = y * wide + x, a = x < n ? 0 : now[i - n], b = y ? now[i - wide] : 0, c = x < n || !y ? 0 : now[i - wide - n];
            const p = a + b - c, near = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
            now[i] = raw[y * (wide + 1) + 1 + x] + [0, a, b, (a + b) >> 1, near][how];
        }
    }
    for (let i = 0; i < size * size; i++) now.copy(out, i * 4, i * n, i * n + n);
    return {size, data: out};
}

const inside = pts => (x, y) => {
    let is = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[j];
        if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) is = !is;
    }
    return is;
};
const flat = (pts, c) => { const is = inside(pts); return (x, y) => (is(x, y) ? [...c, 255] : null); };
/** the motif, `k` of the whole wide, its middle at (x, y) */
const motif = ({size, data}, k, mx = 0.5, my = 0.5) => (x, y) => {
    const i = Math.floor(((x - mx) / k + 0.5) * size), j = Math.floor(((y - my) / k + 0.5) * size), at = (j * size + i) * 4;
    return i < 0 || j < 0 || i >= size || j >= size ? null : data.subarray(at, at + 4);
};
/** a sheet with a folded corner */
const SHEET = [
    flat([[0.16, 0.03], [0.63, 0.03], [0.84, 0.24], [0.84, 0.97], [0.16, 0.97]], [154, 165, 154]), flat([[0.175, 0.045], [0.624, 0.045], [0.825, 0.246], [0.825, 0.955], [0.175, 0.955]], [255, 255, 255]), flat([[0.63, 0.03], [0.84, 0.24], [0.63, 0.24]], [200, 210, 196]),
];
/** a chair from the side */
const CHAIR = [
    [[0.33, 0.36], [0.39, 0.36], [0.39, 0.82], [0.33, 0.82]], [[0.33, 0.58], [0.67, 0.58], [0.67, 0.65], [0.33, 0.65]], [[0.61, 0.6], [0.67, 0.6], [0.67, 0.82], [0.61, 0.82]],
].map(p => flat(p, [84, 98, 70]));

/** Layers of colours over each other, on 1 × 1, as RGBA. Each point is looked at so often that no point of the motif is missed. */
export function draw(layers, size) {
    const out = Buffer.alloc(size * size * 4), fine = Math.max(2, Math.ceil(1024 / size));
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const sum = [0, 0, 0, 0];
        for (let j = 0; j < fine; j++) for (let i = 0; i < fine; i++) {
            const px = (x + (i + 0.5) / fine) / size, py = (y + (j + 0.5) / fine) / size;
            let [r, g, b, a] = [0, 0, 0, 0];
            for (const layer of layers) {
                const c = layer(px, py);
                if (!c || !c[3]) continue;
                const k = c[3] / 255;
                [r, g, b, a] = [c[0] * k + r * (1 - k), c[1] * k + g * (1 - k), c[2] * k + b * (1 - k), k + a * (1 - k)];
            }
            sum[0] += r;
            sum[1] += g;
            sum[2] += b;
            sum[3] += a;
        }
        const a = sum[3];
        if (a) out.set([sum[0] / a, sum[1] / a, sum[2] / a, 255 * a / fine / fine].map(Math.round), (y * size + x) * 4);
    }
    return out;
}
export function png(pixels, size) {
    const chunk = (type, data) => {
        const body = Buffer.concat([Buffer.from(type), data]), b = Buffer.alloc(body.length + 8);
        b.writeUInt32BE(data.length);
        body.copy(b, 4);
        b.writeUInt32BE(crc32(body), body.length + 4);
        return b;
    };
    const head = Buffer.alloc(13), rows = Buffer.alloc((size * 4 + 1) * size);
    head.writeUInt32BE(size);
    head.writeUInt32BE(size, 4);
    head.set([8, 6], 8);
    for (let y = 0; y < size; y++) pixels.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, {level: 9})), chunk('IEND', Buffer.alloc(0))]);
}
/** both may hold PNGs since Windows Vista and OS X 10.7 */
export function ico(pictures) {
    const head = Buffer.alloc(6 + 16 * pictures.length);
    head.writeUInt16LE(1, 2);
    head.writeUInt16LE(pictures.length, 4);
    let at = head.length;
    pictures.forEach(([size, data], i) => {
        const e = 6 + 16 * i;
        head.set([size % 256, size % 256], e);
        head.writeUInt16LE(1, e + 4);
        head.writeUInt16LE(32, e + 6);
        head.writeUInt32LE(data.length, e + 8);
        head.writeUInt32LE(at, e + 12);
        at += data.length;
    });
    return Buffer.concat([head, ...pictures.map(([, data]) => data)]);
}
export function icns(pictures) {
    const TYPES = [['icp4', 16], ['icp5', 32], ['ic11', 32], ['ic12', 64], ['ic07', 128], ['ic13', 256], ['ic08', 256], ['ic14', 512], ['ic09', 512], ['ic10', 1024]], of = new Map(pictures);
    const parts = TYPES.flatMap(([type, size]) => {
        const head = Buffer.alloc(8), data = of.get(size);
        head.write(type);
        head.writeUInt32BE(data.length + 8, 4);
        return [head, data];
    });
    const all = Buffer.concat(parts), head = Buffer.alloc(8);
    head.write('icns');
    head.writeUInt32BE(all.length + 8, 4);
    return Buffer.concat([head, all]);
}
export function makeIcons(folder, source = join(import.meta.dirname, '../build/icon.png')) {
    mkdirSync(join(folder, 'icons'), {recursive: true});
    const it = readPng(readFileSync(source)), small = [16, 24, 32, 48, 64, 128, 256], macs = [16, 32, 64, 128, 256, 512, 1024];
    const beside = name => join(dirname(source), name), mark = existsSync(beside('mark.png')) ? readPng(readFileSync(beside('mark.png'))) : it;
    const all = (layers, sizes) => sizes.map(s => [s, png(draw(layers, s), s)]), sheet = [...SHEET, motif(mark, mark === it ? 0.5 : 0.62, 0.5, 0.6)];
    const drawn = ([s, made]) => {
        const own = existsSync(beside(`small/${s}.png`)) ? readFileSync(beside(`small/${s}.png`)) : null;
        if (own && own.readUInt32BE(16) !== s) throw new Error(`build/small/${s}.png is not ${s} px wide`);
        return [s, own ?? made];
    };
    const linux = all([motif(it, 1)], [...small, 512]).map(drawn);
    for (const [s, data] of linux) writeFileSync(join(folder, `icons/${s}x${s}.png`), data);
    writeFileSync(join(folder, 'icon.png'), linux.at(-1)[1]);
    writeFileSync(join(folder, 'icon.ico'), ico(linux.slice(0, -1)));
    // macOS wants room around it: 824 of 1024
    writeFileSync(join(folder, 'icon.icns'), icns(all([motif(it, 824 / 1024)], macs).map(p => (p[0] <= 32 ? drawn(p) : p))));
    writeFileSync(join(folder, 'house.ico'), ico(all(sheet, small)));
    writeFileSync(join(folder, 'house.icns'), icns(all(sheet, macs)));
    const models = [...SHEET, ...CHAIR];
    writeFileSync(join(folder, 'models.ico'), ico(all(models, small)));
    writeFileSync(join(folder, 'models.icns'), icns(all(models, macs)));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) makeIcons(join(import.meta.dirname, '../made'));
