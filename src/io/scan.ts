// Points of a scan: OBJ, GLB and PLY as scanning applications write them, and XYZ text as surveying offices do. Only where the surface is counts;
// pictures on it are not read. Pure, and made for millions of points: numbers are read from the bytes, without a string for each.

/** Metres on the plan: x to the right, y down, z up; taken from `origin`, because official coordinates have more digits than these numbers hold. */
export interface Scan { points: Float32Array; /** 0…255 each, when the file has colours */ colors: Uint8Array | null; origin: [number, number, number] }
export type ScanFault = 'format' | 'compressed' | 'empty';
export class ScanError extends Error {
    readonly fault: ScanFault;
    constructor(fault: ScanFault) { super(fault); this.fault = fault; }
}
export const SCAN_FILES = ['obj', 'glb', 'ply', 'xyz', 'txt', 'csv'] as const;
/** A triangle larger than this has points put on it as well, or a flat lawn would be four corners. */
const DENSE = 0.12;
const MOST = 12_000_000;

/** Grows as it is filled. */
class Cloud {
    points = new Float32Array(1 << 16);
    colors: Uint8Array | null = null;
    n = 0;
    origin: [number, number, number] | null = null;
    add(x: number, y: number, z: number): void {
        if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) || this.n >= MOST) return;
        this.origin ??= [Math.round(x), Math.round(y), Math.round(z)];
        const k = this.n * 3;
        if (k + 3 > this.points.length) {
            const more = new Float32Array(this.points.length * 2);
            more.set(this.points);
            this.points = more;
            if (this.colors) { const c = new Uint8Array(more.length); c.set(this.colors); this.colors = c; }
        }
        this.points[k] = x - this.origin[0];
        this.points[k + 1] = y - this.origin[1];
        this.points[k + 2] = z - this.origin[2];
        this.n++;
    }
    /** of the point added last */
    paint(r: number, g: number, b: number): void {
        this.colors ??= new Uint8Array(this.points.length).fill(160);
        const k = (this.n - 1) * 3;
        this.colors[k] = r; this.colors[k + 1] = g; this.colors[k + 2] = b;
    }
    /** points on a large triangle between corners that are there */
    fill(a: number, b: number, c: number): void {
        const p = this.points, [i, j, k] = [a * 3, b * 3, c * 3], far = Math.max(Math.hypot(p[j]! - p[i]!, p[j + 1]! - p[i + 1]!, p[j + 2]! - p[i + 2]!), Math.hypot(p[k]! - p[i]!, p[k + 1]! - p[i + 1]!, p[k + 2]! - p[i + 2]!), Math.hypot(p[k]! - p[j]!, p[k + 1]! - p[j + 1]!, p[k + 2]! - p[j + 2]!)), n = Math.min(400, Math.ceil(far / DENSE));
        if (!(far > DENSE)) return;
        const o = this.origin!, at = [0, 1, 2].map(x => [p[i + x]!, p[j + x]!, p[k + x]!] as const), tint = this.colors ? [this.colors[i]!, this.colors[i + 1]!, this.colors[i + 2]!] as const : null;
        for (let u = 0; u <= n; u++) for (let v = 0; u + v <= n; v++) {
            if ((u === n && !v) || (v === n && !u) || (!u && !v)) continue;
            const s = u / n, t = v / n, [x, y, z] = at.map(([e, f, g]) => e + (f - e) * s + (g - e) * t);
            this.add(x! + o[0], y! + o[1], z! + o[2]);
            if (tint) this.paint(...tint);
        }
    }
    done(): Scan {
        if (this.n < 3) throw new ScanError('empty');
        return {points: this.points.slice(0, this.n * 3), colors: this.colors?.slice(0, this.n * 3) ?? null, origin: this.origin!};
    }
}

/** Reads numbers and words from bytes, line by line. */
class Text {
    readonly b: Uint8Array;
    i: number;
    constructor(b: Uint8Array, i = 0) { this.b = b; this.i = i; }
    get more(): boolean { return this.i < this.b.length; }
    line(): void { while (this.i < this.b.length && this.b[this.i] !== 10) this.i++; this.i++; }
    /** the next number in this line, NaN when there is none */
    num(): number {
        const {b} = this;
        let c = b[this.i]!;
        while (c === 32 || c === 9 || c === 44 || c === 59) c = b[++this.i]!;
        const start = this.i;
        let sign = 1, v = 0, digits = 0;
        if (c === 45) { sign = -1; c = b[++this.i]!; } else if (c === 43) c = b[++this.i]!;
        while (c >= 48 && c <= 57) { v = v * 10 + c - 48; digits++; c = b[++this.i]!; }
        if (c === 46) { c = b[++this.i]!; let f = 0.1; while (c >= 48 && c <= 57) { v += (c - 48) * f; f /= 10; digits++; c = b[++this.i]!; } }
        if (digits && (c === 101 || c === 69)) {
            let e = 0, down = false;
            c = b[++this.i]!;
            if (c === 45 || c === 43) { down = c === 45; c = b[++this.i]!; }
            while (c >= 48 && c <= 57) { e = e * 10 + c - 48; c = b[++this.i]!; }
            v *= 10 ** (down ? -e : e);
        }
        if (!digits) { this.i = start; return NaN; }
        return sign * v;
    }
    word(): string {
        const {b} = this;
        while (b[this.i] === 32 || b[this.i] === 9) this.i++;
        const start = this.i;
        while (this.i < b.length && b[this.i]! > 32) this.i++;
        return String.fromCharCode(...b.subarray(start, Math.min(this.i, start + 64)));
    }
}

/** y is up in it: what is z there comes towards one, which is down on the plan. */
function readObj(bytes: Uint8Array): Scan {
    const t = new Text(bytes), c = new Cloud();
    for (; t.more; t.line()) {
        if (bytes[t.i] !== 118 || bytes[t.i + 1]! > 32) continue;
        t.i += 2;
        const x = t.num(), y = t.num(), z = t.num(), r = t.num(), g = t.num(), b = t.num();
        c.add(x, z, y);
        if (b === b && r <= 1 && g <= 1 && b <= 1) c.paint(r * 255, g * 255, b * 255);
    }
    const corners = c.n, f = new Text(bytes);
    for (; f.more; f.line()) {
        if (bytes[f.i] !== 102 || bytes[f.i + 1] !== 32) continue;
        f.i += 2;
        const ids: number[] = [];
        for (let v = f.num(); v === v; v = f.num()) { ids.push(v < 0 ? corners + v : v - 1); while (bytes[f.i]! > 32) f.i++; }
        for (let k = 1; k + 1 < ids.length; k++) if (Math.max(ids[0]!, ids[k]!, ids[k + 1]!) < corners && Math.min(ids[0]!, ids[k]!, ids[k + 1]!) >= 0) c.fill(ids[0]!, ids[k]!, ids[k + 1]!);
    }
    return c.done();
}

const SIZE: Record<string, number> = {char: 1, uchar: 1, int8: 1, uint8: 1, short: 2, ushort: 2, int16: 2, uint16: 2, int: 4, uint: 4, int32: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8};
function readPly(bytes: Uint8Array): Scan {
    const t = new Text(bytes), elements: {name: string; count: number; props: {name: string; type: string; list?: string}[]}[] = [];
    let format = '';
    if (t.word() !== 'ply') throw new ScanError('format');
    for (t.line(); t.more; t.line()) {
        const w = t.word();
        if (w === 'format') format = t.word();
        else if (w === 'element') elements.push({name: t.word(), count: t.num(), props: []});
        else if (w === 'property') { const type = t.word(); if (type === 'list') { const list = t.word(); elements.at(-1)?.props.push({list, type: t.word(), name: t.word()}); } else elements.at(-1)?.props.push({type, name: t.word()}); } else if (w === 'end_header') { t.line(); break; }
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), little = format !== 'binary_big_endian', ascii = format === 'ascii';
    let at = t.i;
    const one = (type: string): number => {
        if (ascii) return t.num();
        const o = at;
        at += SIZE[type] ?? 0;
        switch (type) {
            case 'char': case 'int8': return view.getInt8(o);
            case 'uchar': case 'uint8': return view.getUint8(o);
            case 'short': case 'int16': return view.getInt16(o, little);
            case 'ushort': case 'uint16': return view.getUint16(o, little);
            case 'int': case 'int32': return view.getInt32(o, little);
            case 'uint': case 'uint32': return view.getUint32(o, little);
            case 'float': case 'float32': return view.getFloat32(o, little);
            case 'double': case 'float64': return view.getFloat64(o, little);
            default: throw new ScanError('format');
        }
    };
    const raw: number[][] = [[], [], []], tint: number[] = [], faces: number[] = [];
    for (const e of elements) {
        const where = ['x', 'y', 'z'].map(k => e.props.findIndex(p => p.name === k)), hue = ['red', 'green', 'blue'].map(k => e.props.findIndex(p => p.name === k || p.name === `diffuse_${k}`)), v: number[] = [];
        for (let n = 0; n < e.count && (ascii ? t.more : at < bytes.length); n++) {
            for (const [k, p] of e.props.entries()) {
                if (!p.list) { v[k] = one(p.type); continue; }
                const many = one(p.list), ids: number[] = [];
                for (let m = 0; m < many; m++) ids.push(one(p.type));
                if (e.name === 'face' && /vertex_ind/.test(p.name)) for (let m = 1; m + 1 < ids.length; m++) faces.push(ids[0]!, ids[m]!, ids[m + 1]!);
            }
            if (ascii) t.line();
            if (e.name !== 'vertex') continue;
            for (const k of [0, 1, 2] as const) raw[k]!.push(v[where[k]!]!);
            if (hue[0]! >= 0) tint.push(v[hue[0]!]!, v[hue[1]!]!, v[hue[2]!]!);
        }
    }
    // which way is up nobody wrote down: a garden is wider than high
    const wide = raw.map(r => { let a = Infinity, b = -Infinity; for (const x of r) { if (x < a) a = x; if (x > b) b = x; } return b - a; }), lying = wide[1]! < wide[2]!, c = new Cloud(), real = tint.some(x => x > 1) ? 1 : 255;
    for (let i = 0; i < raw[0]!.length; i++) {
        const x = raw[0]![i]!, y = raw[1]![i]!, z = raw[2]![i]!;
        if (lying) c.add(x, z, y); else c.add(x, -y, z);
        if (tint.length) c.paint(tint[i * 3]! * real, tint[i * 3 + 1]! * real, tint[i * 3 + 2]! * real);
    }
    const corners = c.n;
    for (let k = 0; k < faces.length; k += 3) if (Math.max(faces[k]!, faces[k + 1]!, faces[k + 2]!) < corners) c.fill(faces[k]!, faces[k + 1]!, faces[k + 2]!);
    return c.done();
}

interface Gltf {
    scene?: number; scenes?: {nodes?: number[]}[]; nodes?: {mesh?: number; children?: number[]; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]}[];
    meshes?: {primitives: {attributes: Record<string, number>; indices?: number; mode?: number; extensions?: object}[]}[];
    accessors?: {bufferView?: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean}[]; bufferViews?: {byteOffset?: number; byteLength: number; byteStride?: number; extensions?: object}[]; extensionsRequired?: string[];
}
const times = (a: readonly number[], b: readonly number[]): number[] => Array.from({length: 16}, (_, i) => [0, 1, 2, 3].reduce((m, k) => m + a[k * 4 + i % 4]! * b[(i >> 2) * 4 + k]!, 0));
function nodeMatrix(n: NonNullable<Gltf['nodes']>[number]): number[] {
    if (n.matrix) return n.matrix;
    const [x, y, z, w] = (n.rotation ?? [0, 0, 0, 1]) as [number, number, number, number], [a, b, c] = (n.scale ?? [1, 1, 1]) as [number, number, number], [p, q, r] = (n.translation ?? [0, 0, 0]) as [number, number, number];
    return [(1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0, 2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0, 2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0, p, q, r, 1];
}
function readGlb(bytes: Uint8Array): Scan {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < 20 || v.getUint32(0, true) !== 0x46546c67) throw new ScanError('format');
    const long = v.getUint32(12, true), doc = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + long))) as Gltf, bin = 20 + long + 8, c = new Cloud();
    if (doc.extensionsRequired?.some(x => /draco|meshopt|quantization/i.test(x))) throw new ScanError('compressed');
    const values = (id: number): {count: number; at: (i: number, k: number) => number} => {
        const a = doc.accessors![id]!, b = doc.bufferViews![a.bufferView!]!, size = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}[a.componentType]!, wide = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4}[a.type] ?? 1, step = b.byteStride ?? size * wide, from = bin + (b.byteOffset ?? 0) + (a.byteOffset ?? 0);
        const read = (o: number): number => a.componentType === 5126 ? v.getFloat32(o, true) : a.componentType === 5125 ? v.getUint32(o, true) : a.componentType === 5123 ? v.getUint16(o, true) / (a.normalized ? 65535 : 1) : a.componentType === 5121 ? v.getUint8(o) / (a.normalized ? 255 : 1) : a.componentType === 5122 ? v.getInt16(o, true) : v.getInt8(o);
        return {count: a.count, at: (i, k) => read(from + i * step + k * size)};
    };
    const seen = (id: number, above: readonly number[]): void => {
        const n = doc.nodes![id]!, m = times(above, nodeMatrix(n));
        for (const p of n.mesh === undefined ? [] : doc.meshes![n.mesh]!.primitives) {
            const pos = p.attributes['POSITION'] === undefined ? null : values(p.attributes['POSITION']), hue = p.attributes['COLOR_0'] === undefined ? null : values(p.attributes['COLOR_0']), base = c.n;
            if (!pos) continue;
            for (let i = 0; i < pos.count; i++) {
                const [x, y, z] = [pos.at(i, 0), pos.at(i, 1), pos.at(i, 2)], w = [0, 1, 2].map(k => m[k]! * x + m[4 + k]! * y + m[8 + k]! * z + m[12 + k]!);
                c.add(w[0]!, w[2]!, w[1]!);
                if (hue) c.paint(hue.at(i, 0) * 255, hue.at(i, 1) * 255, hue.at(i, 2) * 255);
            }
            if ((p.mode ?? 4) !== 4 || c.n - base !== pos.count) continue;
            const ids = p.indices === undefined ? null : values(p.indices), count = ids?.count ?? pos.count, of = (i: number): number => base + (ids ? ids.at(i, 0) : i);
            for (let i = 0; i + 2 < count; i += 3) c.fill(of(i), of(i + 1), of(i + 2));
        }
        for (const k of n.children ?? []) seen(k, m);
    };
    const roots = doc.scenes?.[doc.scene ?? 0]?.nodes ?? doc.nodes?.map((_, i) => i) ?? [];
    for (const r of roots) seen(r, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    return c.done();
}

/** East, north, height in each line. */
function readXyz(bytes: Uint8Array): Scan {
    const t = new Text(bytes), c = new Cloud();
    for (; t.more; t.line()) { const x = t.num(), y = t.num(), z = t.num(); if (z === z) c.add(x, -y, z); }
    return c.done();
}

export function readScan(name: string, bytes: Uint8Array): Scan {
    const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
    switch (ext) {
        case 'obj': return readObj(bytes);
        case 'ply': return readPly(bytes);
        case 'glb': return readGlb(bytes);
        case 'xyz': case 'txt': case 'csv': return readXyz(bytes);
        default: throw new ScanError('format');
    }
}

export interface ScanView { /** of the picture, in metres, and its middle among the points */ w: number; h: number; x: number; y: number; width: number; height: number; color: Uint8ClampedArray }
/** The scan from straight above: its colours if it has any, else shaded as the sun would. What nothing was scanned of is white. */
export function scanFromAbove({points, colors}: Scan, most = 1400): ScanView {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < points.length; i += 3) { const x = points[i]!, y = points[i + 1]!; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const w = Math.max(0.5, x1 - x0), h = Math.max(0.5, y1 - y0), per = Math.min(most / Math.max(w, h), 25, Math.sqrt(points.length / 3 / (w * h)) * 1.2), W = Math.max(8, Math.ceil(w * per)), H = Math.max(8, Math.ceil(h * per)), top = new Float32Array(W * H).fill(-Infinity), from = new Int32Array(W * H).fill(-1);
    for (let i = 0; i < points.length; i += 3) {
        const k = Math.min(H - 1, Math.floor((points[i + 1]! - y0) * per)) * W + Math.min(W - 1, Math.floor((points[i]! - x0) * per));
        if (points[i + 2]! > top[k]!) { top[k] = points[i + 2]!; from[k] = i; }
    }
    // a pixel between points takes what is beside it
    for (let pass = 0; pass < 2; pass++) { const was = from.slice(); for (let k = 0; k < was.length; k++) if (was[k]! < 0) { const n = [k - 1, k + 1, k - W, k + W].find(j => j >= 0 && j < was.length && was[j]! >= 0 && Math.abs(j % W - k % W) < 2); if (n !== undefined) { from[k] = was[n]!; top[k] = top[n]!; } } }
    let low = Infinity, high = -Infinity;
    for (const z of top) if (z > -Infinity) { if (z < low) low = z; if (z > high) high = z; }
    const color = new Uint8ClampedArray(W * H * 4).fill(255);
    for (let k = 0; k < from.length; k++) {
        const i = from[k]!;
        if (i < 0) continue;
        if (colors) { color[k * 4] = colors[i]!; color[k * 4 + 1] = colors[i + 1]!; color[k * 4 + 2] = colors[i + 2]!; continue; }
        const l = k % W && from[k - 1]! >= 0 ? top[k - 1]! : top[k]!, u = k >= W && from[k - W]! >= 0 ? top[k - W]! : top[k]!, slope = Math.max(-1, Math.min(1, ((top[k]! - l) + (top[k]! - u)) * per * 0.5)), v = 95 + 100 * (top[k]! - low) / (high - low || 1) + 45 * slope;
        color[k * 4] = v; color[k * 4 + 1] = v + 4; color[k * 4 + 2] = v - 6;
    }
    return {w, h, x: (x0 + x1) / 2, y: (y0 + y1) / 2, width: W, height: H, color};
}
