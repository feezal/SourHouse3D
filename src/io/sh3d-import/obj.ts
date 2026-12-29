// A Wavefront OBJ/MTL reader for whole furniture models: positions, normals, texture coordinates, groups, materials.
// After the reader of feezal's importer (MIT, same author), with texture coordinates and without a string per line.
import earcut from 'earcut';

export interface ObjPart {
    group: string;
    material: string;
    positions: Float32Array;
    /** null: the file has none, they have to be made */
    normals: Float32Array | null;
    /** v upwards; null where the file has none */
    uvs: Float32Array | null;
    indices: Uint32Array;
}

/** Numbers and words of an OBJ text; the files are up to 10 MB, so nothing is split into lines. */
class Reader {
    readonly s: string;
    i = 0;
    constructor(s: string) {
        this.s = s;
    }
    get end(): boolean {
        return this.i >= this.s.length;
    }
    #blank(): void {
        for (;;) {
            const c = this.s.charCodeAt(this.i);
            // a backslash at the end of a line goes on in the next one
            if (c === 92 && /[\r\n]/.test(this.s[this.i + 1] ?? '')) this.i += this.s[this.i + 1] === '\r' && this.s[this.i + 2] === '\n' ? 3 : 2;
            else if (c === 32 || c === 9 || c === 13) this.i++;
            else return;
        }
    }
    /** The next word of this line, '' at its end. */
    word(): string {
        this.#blank();
        const from = this.i;
        while (this.s.charCodeAt(this.i) > 32) this.i++;
        return this.s.slice(from, this.i);
    }
    number(): number {
        return Number(this.word() || NaN);
    }
    rest(): string {
        const at = this.s.indexOf('\n', this.i), to = at < 0 ? this.s.length : at;
        const out = this.s.slice(this.i, to).trim();
        this.i = to;
        return out;
    }
    line(): void {
        const at = this.s.indexOf('\n', this.i);
        this.i = at < 0 ? this.s.length : at + 1;
    }
}

interface Open {
    group: string; material: string; p: number[]; n: number[]; t: number[]; i: number[]; hasN: boolean; hasT: boolean; seen: Map<string, number>;
}

/** One part per group and material; vertices are shared where the file shares position, normal and texture coordinate. */
export function parseObj(text: string): {parts: ObjPart[]; mtllibs: string[]} {
    const r = new Reader(text);
    const v: number[] = [], vn: number[] = [], vt: number[] = [];
    const parts = new Map<string, Open>();
    const mtllibs: string[] = [];
    let group = '', material = '', part: Open | null = null;
    const index = (word: string | undefined, count: number): number => {
        const k = word ? parseInt(word, 10) : NaN;
        return Number.isNaN(k) ? -1 : k < 0 ? count + k : k - 1;
    };
    for (; !r.end; r.line()) {
        const tag = r.word();
        if (tag === 'v') v.push(r.number(), r.number(), r.number());
        else if (tag === 'vn') vn.push(r.number(), r.number(), r.number());
        else if (tag === 'vt') vt.push(r.number(), r.number());
        else if (tag === 'f') {
            if (!part) {
                const key = `${group}\n${material}`;
                part = parts.get(key) ?? {group, material, p: [], n: [], t: [], i: [], hasN: true, hasT: true, seen: new Map()};
                parts.set(key, part);
            }
            const face: number[] = [];
            for (let w = r.word(); w; w = r.word()) {
                let k = part.seen.get(w);
                if (k === undefined) {
                    const [a, b, c] = w.split('/');
                    const pi = index(a, v.length / 3), ti = index(b, vt.length / 2), ni = index(c, vn.length / 3);
                    k = part.p.length / 3;
                    part.p.push(v[pi * 3] ?? NaN, v[pi * 3 + 1] ?? NaN, v[pi * 3 + 2] ?? NaN);
                    if (ni >= 0 && ni * 3 < vn.length) part.n.push(vn[ni * 3]!, vn[ni * 3 + 1]!, vn[ni * 3 + 2]!);
                    else { part.hasN = false; part.n.push(0, 0, 0); }
                    if (ti >= 0 && ti * 2 < vt.length) part.t.push(vt[ti * 2]!, vt[ti * 2 + 1]!);
                    else { part.hasT = false; part.t.push(0, 0); }
                    part.seen.set(w, k);
                }
                face.push(k);
            }
            triangulate(part.p, face, part.i);
        } else if (tag === 'g' || tag === 'o') {
            group = r.rest();
            part = null;
        } else if (tag === 'usemtl') {
            material = r.rest();
            part = null;
        } else if (tag === 'mtllib') mtllibs.push(r.rest());
    }
    const out: ObjPart[] = [];
    for (const p of parts.values()) {
        if (p.i.length === 0) continue;
        out.push({
            group: p.group, material: p.material, positions: new Float32Array(p.p), indices: new Uint32Array(p.i),
            normals: p.hasN && p.n.every(Number.isFinite) ? new Float32Array(p.n) : null, uvs: p.hasT ? new Float32Array(p.t) : null,
        });
    }
    return {parts: out, mtllibs};
}

/**
 * A face as triangles, without those that have a broken or a double corner. Many files hold faces that are not convex: the front of a
 * railing or a window frame is one outline that runs around each of its holes. A fan would lay a sheet across all of them.
 */
function triangulate(p: number[], face: number[], out: number[]): void {
    const ok = face.filter(k => Number.isFinite(p[k * 3]! + p[k * 3 + 1]! + p[k * 3 + 2]!)), n = ok.length;
    const push = (a: number, b: number, c: number): void => { if (a !== b && b !== c && a !== c) out.push(a, b, c); };
    if (n > 3) {
        const at = (i: number, k: number): number => p[ok[i % n]! * 3 + k]! - p[ok[0]! * 3 + k]!;
        const turn = (a: number, b: number, c: number, u: number, v: number): number => (at(b, u) - at(a, u)) * (at(c, v) - at(b, v)) - (at(b, v) - at(a, v)) * (at(c, u) - at(b, u));
        // looked at along the axis the face is turned to most (Newell's normal); u × v is that axis
        const normal = [0, 1, 2].map(k => { const u = (k + 1) % 3, v = (k + 2) % 3; let s = 0; for (let i = 0; i < n; i++) s += at(i, u) * at(i + 1, v) - at(i + 1, u) * at(i, v); return s; });
        const k = normal.reduce((m, x, i) => (Math.abs(x) > Math.abs(normal[m]!) ? i : m), 0), u = (k + 1) % 3, v = (k + 2) % 3, area = normal[k]!, side = Math.sign(area);
        // a corner the wrong way round; rounding in the file makes tiny ones on straight lines
        if (side && ok.some((_, i) => turn(i, i + 1, i + 2, u, v) * side < -1e-6 * Math.abs(area))) {
            const tris = earcut(ok.flatMap((_, i) => [at(i, u), at(i, v)]));
            for (let i = 0; i < tris.length; i += 3) {
                const a = tris[i]!, b = tris[i + 1]!, c = tris[i + 2]!;
                if (turn(a, b, c, u, v) * side >= 0) push(ok[a]!, ok[b]!, ok[c]!);
                else push(ok[a]!, ok[c]!, ok[b]!);
            }
            if (tris.length) return;
        }
    }
    for (let i = 1; i + 1 < n; i++) push(ok[0]!, ok[i]!, ok[i + 1]!);
}

export interface MtlMaterial {
    /** sRGB 0…1, as the file has it */
    color: [number, number, number];
    opacity: number;
    /** the strength of the highlight 0…1, and its sharpness */
    specular: number;
    shininess: number;
    /** file name of the picture */
    map?: string;
}

export function parseMtl(text: string): Map<string, MtlMaterial> {
    const out = new Map<string, MtlMaterial>();
    let m: MtlMaterial | null = null;
    for (const raw of text.split('\n')) {
        const line = raw.trim(), sp = line.search(/\s/);
        if (sp < 0) continue;
        const tag = line.slice(0, sp).toLowerCase(), rest = line.slice(sp + 1).trim(), first = parseFloat(rest);
        if (tag === 'newmtl') out.set(rest, (m = {color: [0.8, 0.8, 0.8], opacity: 1, specular: 0, shininess: 0}));
        else if (!m) continue;
        else if (tag === 'kd') {
            const c = rest.split(/\s+/).map(Number);
            if (c.length >= 3 && c.every(Number.isFinite)) m.color = [c[0]!, c[1]!, c[2]!];
        } else if (tag === 'd') m.opacity = Number.isFinite(first) ? first : 1;
        else if (tag === 'tr') m.opacity = Number.isFinite(first) ? 1 - first : 1;
        else if (tag === 'ks') m.specular = Math.max(0, ...rest.split(/\s+/).slice(0, 3).map(Number).filter(Number.isFinite));
        else if (tag === 'ns') m.shininess = first || 0;
        // options come before the file name; a name may hold spaces
        else if (tag === 'map_kd') m.map = rest.replace(/^(-\w+\s+(?:[\d.eE+-]+\s+|on\s+|off\s+)*)+/, '');
    }
    return out;
}

// Models without an MTL use the names of an old default library ("white", "flltgrey", "amber" …). There is no table for them at
// hand, so the colour is guessed from the words in the name.
const WORDS: [string, [number, number, number], number?][] = [
    ['glass', [0.75, 0.85, 0.9], 0.3], ['trans', [0.9, 0.7, 0.3], 0.5], ['dkdkgrey', [0.12, 0.12, 0.12]], ['dkgrey', [0.25, 0.25, 0.25]],
    ['ltgrey', [0.75, 0.75, 0.75]], ['grey', [0.5, 0.5, 0.5]], ['gray', [0.5, 0.5, 0.5]], ['silver', [0.75, 0.75, 0.78]], ['white', [0.95, 0.95, 0.95]],
    ['black', [0.04, 0.04, 0.04]], ['amber', [0.9, 0.6, 0.15]], ['redwood', [0.55, 0.25, 0.15]], ['redbrick', [0.6, 0.25, 0.2]],
    ['redorange', [0.9, 0.35, 0.1]], ['ruby', [0.6, 0.05, 0.1]], ['red', [0.8, 0.1, 0.1]], ['yelloworng', [0.95, 0.65, 0.1]],
    ['yellow_green', [0.6, 0.8, 0.2]], ['yellow', [0.95, 0.85, 0.2]], ['lime', [0.5, 0.9, 0.2]], ['green', [0.3, 0.7, 0.3]],
    ['emerald', [0.1, 0.6, 0.35]], ['mint', [0.6, 0.9, 0.7]], ['sky_blue', [0.5, 0.75, 0.95]], ['blue', [0.15, 0.3, 0.85]],
    ['iris', [0.35, 0.3, 0.75]], ['periwinkle', [0.6, 0.6, 0.95]], ['lavendar', [0.75, 0.65, 0.9]], ['violet', [0.55, 0.3, 0.75]],
    ['purple', [0.45, 0.2, 0.55]], ['bone', [0.9, 0.87, 0.78]], ['tan', [0.82, 0.7, 0.55]], ['sand', [0.85, 0.78, 0.6]],
    ['blonde', [0.9, 0.8, 0.55]], ['flesh', [0.95, 0.75, 0.65]], ['skin', [0.75, 0.55, 0.4]], ['brown', [0.45, 0.3, 0.18]],
];
export function guessMaterial(name: string): MtlMaterial {
    const n = name.toLowerCase();
    const hit = WORDS.find(([w]) => n.includes(w));
    return {color: hit?.[1] ?? [0.7, 0.7, 0.7], opacity: hit?.[2] ?? 1, specular: 0, shininess: 0};
}
