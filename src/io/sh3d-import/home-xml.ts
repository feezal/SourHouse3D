// A Sweet Home 3D file: a ZIP with Home.xml and numbered entries that hold the models and pictures. Written from the published DTD
// and from files as observed. Lengths stay centimetres and angles radians here; structure.ts and import.ts convert.
import {XMLParser} from 'fast-xml-parser';
import {strFromU8, unzipSync} from 'fflate';
import {ImportError} from './fault.ts';

/** Entries are inflated when they are asked for. */
export class Archive {
    readonly names = new Set<string>();
    readonly #bytes: Uint8Array;
    readonly #open = new Map<string, Uint8Array>();

    constructor(bytes: Uint8Array) {
        this.#bytes = bytes;
        try {
            unzipSync(bytes, {filter: f => (this.names.add(f.name), false)});
        } catch (e) {
            throw new ImportError('zip', String(e));
        }
    }
    /** Many entries in one pass over the file. */
    prefetch(names: Iterable<string>): void {
        const want = new Set([...names].filter(n => this.names.has(n) && !this.#open.has(n)));
        if (want.size === 0) return;
        try {
            for (const [k, v] of Object.entries(unzipSync(this.#bytes, {filter: f => want.has(f.name)}))) this.#open.set(k, v);
        } catch (e) {
            throw new ImportError('zip', String(e));
        }
    }
    /** References are sometimes URL-encoded, and `mtllib` lines differ in case from the files. */
    find(name: string): string | undefined {
        if (this.names.has(name)) return name;
        let plain = name;
        try {
            plain = decodeURIComponent(name);
        } catch { /* a bare % */ }
        if (this.names.has(plain)) return plain;
        const low = plain.toLowerCase();
        return [...this.names].find(n => n.toLowerCase() === low);
    }
    read(name: string): Uint8Array | undefined {
        const real = this.find(name);
        if (!real) return undefined;
        this.prefetch([real]);
        return this.#open.get(real);
    }
    /** The files of a folder: a model with its materials and pictures. */
    folder(name: string): string[] {
        const dir = name.slice(0, name.lastIndexOf('/') + 1);
        return dir ? [...this.names].filter(n => n.startsWith(dir) && !n.endsWith('/')) : [name];
    }
    release(name: string): void {
        this.#open.delete(name);
    }
}

export interface XmlTexture {
    attribute?: string; name: string; catalogId: string; image?: string;
    /** cm one picture covers; ≤ 0: as the model lays it */
    width: number; height: number; angle: number; scale: number;
}
export interface XmlLevel { id: string; name: string; elevation: number; floorThickness: number; height: number; elevationIndex: number; visible: boolean }
export interface XmlWall {
    id: string; level: string; xStart: number; yStart: number; xEnd: number; yEnd: number; height?: number; heightAtEnd?: number; thickness: number; arcExtent: number;
    leftColor?: string; rightColor?: string; topColor?: string; leftTexture?: XmlTexture; rightTexture?: XmlTexture;
}
export interface XmlRoom {
    id: string; level: string; name: string; points: [number, number][]; floorVisible: boolean; floorColor?: string; floorTexture?: XmlTexture;
    ceilingVisible: boolean; ceilingFlat: boolean; ceilingColor?: string;
}
export interface XmlSash { xAxis: number; yAxis: number; width: number; startAngle: number; endAngle: number }
export interface XmlMaterial { name: string; key?: string; color?: string; alpha: number; texture?: XmlTexture }
export interface XmlPiece {
    tag: 'pieceOfFurniture' | 'doorOrWindow' | 'light' | 'shelfUnit';
    id: string; level: string; name: string; catalogId: string; creator?: string; license?: string; model?: string;
    x: number; y: number; elevation: number; angle: number; pitch: number; roll: number; width: number; depth: number; height: number;
    rotation?: number[]; mirrored: boolean; backFace: boolean; visible: boolean; color?: string; texture?: XmlTexture; materials: XmlMaterial[];
    staircase?: string; cutOutShape?: string;
    wallThickness: number; wallDistance: number; wallWidth: number; wallLeft: number; wallHeight: number; wallTop: number; sashes: XmlSash[];
    power: number; sources: {x: number; y: number; z: number; color?: string; diameter: number}[]; glowing: string[];
    properties: Record<string, string>;
}
export interface XmlDimension { level: string; xStart: number; yStart: number; xEnd: number; yEnd: number; offset: number }
export interface XmlBackground { level: string; image: string; scaleDistance: number; pixels: number; xOrigin: number; yOrigin: number }
export interface XmlHome {
    name: string; levels: XmlLevel[]; walls: XmlWall[]; rooms: XmlRoom[]; pieces: XmlPiece[]; dimensions: XmlDimension[]; backgrounds: XmlBackground[];
    compass?: {north: number; latitude?: number; longitude?: number};
    /** what is there and has no place here */
    baseboards: number; labels: number; polylines: number; flatDimensions: number;
}

type Node = Record<string, unknown>;
const ONE = new Set(['home', 'compass', 'environment', 'print', 'camera', 'backgroundImage']);

const num = (v: unknown, d: number): number => {
    const n = v === undefined || v === '' ? NaN : Number(v);
    return Number.isFinite(n) ? n : d;
};
const maybe = (v: unknown): number | undefined => {
    const n = num(v, NaN);
    return Number.isNaN(n) ? undefined : n;
};
const bool = (v: unknown, d: boolean): boolean => (v === undefined ? d : v === 'true');
const str = (v: unknown): string => (v === undefined ? '' : String(v));
/** AARRGGBB → #rrggbb; the alpha is not reliable for lights, so it is read apart. */
const color = (v: unknown): string | undefined => (/^[0-9a-f]{6,8}$/i.test(str(v)) ? `#${str(v).slice(-6).toLowerCase()}` : undefined);
const alpha = (v: unknown): number => (str(v).length === 8 ? parseInt(str(v).slice(0, 2), 16) / 255 : 1);

/** Home.xml → plain records, groups flattened (their members carry absolute coordinates). */
export function parseHomeXml(xml: string): XmlHome {
    const parser = new XMLParser({
        ignoreAttributes: false, attributeNamePrefix: '', parseAttributeValue: false, parseTagValue: false,
        isArray: (name, _path, _leaf, isAttribute) => !isAttribute && !ONE.has(name),
    });
    let h: Node | undefined;
    try {
        h = (parser.parse(xml) as Node)['home'] as Node | undefined;
    } catch (e) {
        // cut off in the middle: the parser's own words help nobody
        throw new ImportError('zip', String(e));
    }
    if (!h) throw new ImportError('empty', 'no <home> in Home.xml');
    const list = (n: Node, tag: string): Node[] => ((n[tag] as Node[] | undefined) ?? []).filter(x => typeof x === 'object');
    const texture = (t: Node | undefined): XmlTexture | undefined => t && {
        name: str(t['name']), catalogId: str(t['catalogId']), width: num(t['width'], -1), height: num(t['height'], -1), angle: num(t['angle'], 0), scale: num(t['scale'], 1),
        ...(t['attribute'] ? {attribute: str(t['attribute'])} : {}), ...(t['image'] ? {image: str(t['image'])} : {}),
    };
    const textureOf = (n: Node, attribute: string): XmlTexture | undefined => texture(list(n, 'texture').find(t => t['attribute'] === attribute));

    const wallHeight = num(h['wallHeight'], 250);
    const levels: XmlLevel[] = list(h, 'level').map((l, i) => ({
        id: str(l['id']) || `level-${i}`, name: str(l['name']), elevation: num(l['elevation'], 0), floorThickness: num(l['floorThickness'], 12),
        height: num(l['height'], wallHeight), elevationIndex: num(l['elevationIndex'], i), visible: bool(l['visible'], true) && bool(l['viewable'], true),
    }));
    if (levels.length === 0) levels.push({id: 'level-0', name: '', elevation: 0, floorThickness: 25, height: wallHeight, elevationIndex: 0, visible: true});
    levels.sort((a, b) => a.elevation - b.elevation || a.elevationIndex - b.elevationIndex);
    const known = new Set(levels.map(l => l.id));
    const levelOf = (v: unknown, or = levels[0]!.id): string => (known.has(str(v)) ? str(v) : or);

    const walls = list(h, 'wall').map((w, i): XmlWall => {
        const leftTexture = textureOf(w, 'leftSideTexture'), rightTexture = textureOf(w, 'rightSideTexture');
        const leftColor = color(w['leftSideColor']), rightColor = color(w['rightSideColor']), topColor = color(w['topColor']);
        const height = maybe(w['height']), heightAtEnd = maybe(w['heightAtEnd']);
        return {
            id: str(w['id']) || `wall-${i}`, level: levelOf(w['level']), xStart: num(w['xStart'], NaN), yStart: num(w['yStart'], NaN),
            xEnd: num(w['xEnd'], NaN), yEnd: num(w['yEnd'], NaN), thickness: num(w['thickness'], 10), arcExtent: num(w['arcExtent'], 0),
            height: height ?? wallHeight, ...(heightAtEnd !== undefined ? {heightAtEnd} : {}),
            ...(leftColor ? {leftColor} : {}), ...(rightColor ? {rightColor} : {}), ...(topColor ? {topColor} : {}),
            ...(leftTexture ? {leftTexture} : {}), ...(rightTexture ? {rightTexture} : {}),
        };
    }).filter(w => Number.isFinite(w.xStart + w.yStart + w.xEnd + w.yEnd) && w.thickness > 0);

    const rooms = list(h, 'room').map((r, i): XmlRoom => {
        const floorTexture = textureOf(r, 'floorTexture'), floorColor = color(r['floorColor']), ceilingColor = color(r['ceilingColor']);
        return {
            id: str(r['id']) || `room-${i}`, level: levelOf(r['level']), name: str(r['name']), floorVisible: bool(r['floorVisible'], true),
            ceilingVisible: bool(r['ceilingVisible'], true), ceilingFlat: bool(r['ceilingFlat'], false),
            points: list(r, 'point').map((p): [number, number] => [num(p['x'], NaN), num(p['y'], NaN)]).filter(p => Number.isFinite(p[0] + p[1])),
            ...(floorTexture ? {floorTexture} : {}), ...(floorColor ? {floorColor} : {}), ...(ceilingColor ? {ceilingColor} : {}),
        };
    }).filter(r => r.points.length >= 3);

    const pieces: XmlPiece[] = [];
    const walk = (node: Node, inherited: string | undefined, shown: boolean): void => {
        for (const tag of ['pieceOfFurniture', 'doorOrWindow', 'light', 'shelfUnit'] as const) {
            for (const p of list(node, tag)) {
                const c = color(p['color']), tex = texture(list(p, 'texture')[0]);
                const rotation = str(p['modelRotation']).trim().split(/\s+/).map(Number);
                const piece: XmlPiece = {
                    tag, id: str(p['id']) || `piece-${pieces.length}`, level: levelOf(p['level'], inherited), name: str(p['name']), catalogId: str(p['catalogId']),
                    x: num(p['x'], NaN), y: num(p['y'], NaN), elevation: num(p['elevation'], 0), angle: num(p['angle'], 0),
                    pitch: num(p['pitch'], 0), roll: num(p['roll'], 0), width: num(p['width'], 0), depth: num(p['depth'], 0), height: num(p['height'], 0),
                    mirrored: bool(p['modelMirrored'], false), backFace: bool(p['backFaceShown'], false), visible: shown && bool(p['visible'], true),
                    materials: list(p, 'material').map(m => {
                        const mc = color(m['color']), mt = texture(list(m, 'texture')[0]);
                        return {name: str(m['name']), alpha: alpha(m['color']), ...(m['key'] ? {key: str(m['key'])} : {}), ...(mc ? {color: mc} : {}), ...(mt ? {texture: mt} : {})};
                    }),
                    wallThickness: num(p['wallThickness'], 1), wallDistance: num(p['wallDistance'], 0), wallWidth: num(p['wallWidth'], 1), wallLeft: num(p['wallLeft'], 0),
                    wallHeight: num(p['wallHeight'], 1), wallTop: num(p['wallTop'], 0),
                    sashes: list(p, 'sash').map(s => ({
                        xAxis: num(s['xAxis'], 0), yAxis: num(s['yAxis'], 0), width: num(s['width'], 1), startAngle: num(s['startAngle'], 0), endAngle: num(s['endAngle'], -Math.PI / 2),
                    })),
                    power: num(p['power'], 0.5),
                    sources: list(p, 'lightSource').map(s => {
                        const sc = color(s['color']);
                        return {x: num(s['x'], 0.5), y: num(s['y'], 0.5), z: num(s['z'], 0.5), diameter: num(s['diameter'], 0), ...(sc ? {color: sc} : {})};
                    }),
                    glowing: list(p, 'lightSourceMaterial').map(m => str(m['name'])),
                    properties: Object.fromEntries(list(p, 'property').map(q => [str(q['name']), str(q['value'])])),
                    ...(p['model'] ? {model: str(p['model'])} : {}), ...(p['creator'] ? {creator: str(p['creator'])} : {}), ...(p['license'] ? {license: str(p['license'])} : {}),
                    ...(rotation.length === 9 && rotation.every(Number.isFinite) ? {rotation} : {}), ...(c ? {color: c} : {}), ...(tex ? {texture: tex} : {}),
                    ...(p['staircaseCutOutShape'] ? {staircase: str(p['staircaseCutOutShape'])} : {}), ...(p['cutOutShape'] ? {cutOutShape: str(p['cutOutShape'])} : {}),
                };
                if (Number.isFinite(piece.x + piece.y) && piece.width > 0 && piece.depth > 0 && piece.height > 0) pieces.push(piece);
            }
        }
        for (const g of list(node, 'furnitureGroup')) walk(g, known.has(str(g['level'])) ? str(g['level']) : inherited, shown && bool(g['visible'], true));
    };
    walk(h, undefined, true);

    const dims = list(h, 'dimensionLine').map(d => ({
        level: levelOf(d['level']), xStart: num(d['xStart'], NaN), yStart: num(d['yStart'], NaN), xEnd: num(d['xEnd'], NaN), yEnd: num(d['yEnd'], NaN),
        offset: num(d['offset'], 0), flat: num(d['elevationStart'], 0) === num(d['elevationEnd'], 0),
    })).filter(d => Number.isFinite(d.xStart + d.yStart + d.xEnd + d.yEnd));
    const background = (n: Node, level: string): XmlBackground[] => {
        const b = [n['backgroundImage']].flat()[0] as Node | undefined;
        if (!b?.['image'] || b['visible'] === 'false') return [];
        const pixels = Math.hypot(num(b['scaleDistanceXEnd'], 0) - num(b['scaleDistanceXStart'], 0), num(b['scaleDistanceYEnd'], 0) - num(b['scaleDistanceYStart'], 0));
        const scaleDistance = num(b['scaleDistance'], 0);
        return pixels > 0 && scaleDistance > 0 ? [{level, image: str(b['image']), scaleDistance, pixels, xOrigin: num(b['xOrigin'], 0), yOrigin: num(b['yOrigin'], 0)}] : [];
    };
    const c = h['compass'] as Node | undefined, latitude = maybe(c?.['latitude']), longitude = maybe(c?.['longitude']);
    return {
        name: str(h['name']), levels, walls, rooms, pieces,
        dimensions: dims.filter(d => d.flat),
        backgrounds: [...background(h, levels[0]!.id), ...list(h, 'level').flatMap(l => background(l, str(l['id'])))],
        ...(c ? {compass: {north: num(c['northDirection'], 0), ...(latitude !== undefined ? {latitude} : {}), ...(longitude !== undefined ? {longitude} : {})}} : {}),
        baseboards: list(h, 'wall').reduce((s, w) => s + list(w, 'baseboard').length, 0),
        labels: list(h, 'label').length, polylines: list(h, 'polyline').length, flatDimensions: dims.filter(d => !d.flat).length,
    };
}

export function openHome(bytes: Uint8Array): {archive: Archive; home: XmlHome} {
    const archive = new Archive(bytes);
    const xml = archive.read('Home.xml');
    if (!xml) throw new ImportError(archive.names.has('Home') ? 'old' : 'empty');
    archive.release('Home.xml');
    return {archive, home: parseHomeXml(strFromU8(xml))};
}
