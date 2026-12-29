// The whole import: the bytes of a .sh3d in, a document with its assets and a report out. No DOM: it runs in a worker and in Node.
import type {PackageDef} from '../../packages/format.ts';
import {zipSync} from 'fflate';
import type {CatalogCategory} from '../../catalog/types.ts';
import {floorsOver, isBelowStorey, roomsOfGraph, type FoundRoom} from '../../geom/rooms.ts';
import {area, centroid, deg, pointInPolygon, r4} from '../../geom/vec.ts';
import {wallGraph} from '../../geom/walls.ts';
import {hasMaterial} from '../../materials/index.ts';
import {DEFAULTS, emptyHome, levelOf} from '../../model/doc.ts';
import type {Asset, Finish, HomeDoc, Id, Item, Level, Opening, Room, Wall} from '../../model/types.ts';
import {contentId} from '../content-id.ts';
import {readHome} from '../validate.ts';
import {pictureSize, surfaceFinish, type Surface} from './finishes.ts';
import {openHome, type Archive, type XmlPiece, type XmlTexture} from './home-xml.ts';
import {buildModel, readObj, type DecodePicture, type ModelData, type ModelMeta, type Raw} from './model.ts';
import {leafLook, matchOpening, plainHole, type LeafLook} from './openings.ts';
import {pathPolygons} from './path.ts';
import {joinWalls, matchRooms} from './structure.ts';

export type Lost =
    | 'missingModels' | 'foreignModels' | 'roundHoles' | 'looseOpenings' | 'baseboards' | 'labels' | 'polylines' | 'slopedDimensions' | 'surfaces' | 'plants' | 'damaged';
export interface ImportReport {
    levels: number; walls: number; joined: number; rooms: number; doors: number; windows: number; furniture: number; lamps: number; stairs: number;
    /** furniture that is a roof: kept as it is */
    roofs: number;
    dimensions: number;
    /** what was simplified or left out, and how often */
    lost: Partial<Record<Lost, number>>;
}
export interface NewAsset { asset: Asset; bytes: Uint8Array; model?: ModelData; meta?: ModelMeta; /** as a piece of a package */ pack?: PackageDef }
export interface ImportedHome { doc: HomeDoc; assets: NewAsset[]; report: ImportReport }
export interface ImportOptions {
    fileName?: string;
    /** names for what has none in the file */
    names?: {home: string; ground: string; upper: string; room: string};
    decode?: DecodePicture;
    onProgress?(phase: 'read' | 'walls' | 'models', done: number, total: number): void;
}

const ROOF = /\b\w*(dach|roof|toit|tetto|tejado)\w*\b/, NO_ROOF = /dach(fenster|boden|terrasse|geschoss|luke)|roof ?(window|light|terrace)|sunroof/;
const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const isRoofName = (name: string): boolean => {
    const n = fold(name);
    return ROOF.test(n) && !NO_ROOF.test(n);
};
const CATEGORIES: [RegExp, CatalogCategory][] = [
    [/tree|plant|bush|hedge|flower|palm|grass|shrub|baum|pflanze|hecke|busch|blume|strauch|tanne|cactus/, 'plants'],
    [/\bbed|\bbett|matratze|mattress|nightstand|nachttisch/, 'sleeping'],
    [/wash(ing)? ?machine|waschmaschine|dryer|trockner|laundry/, 'laundry'],
    [/sink|spule|oven|herd|fridge|kuhlschrank|cooker|hob|dishwasher|spulmaschine|kitchen|kuche|microwave|mikrowelle|toaster|kettle/, 'kitchen'],
    [/bath|bad|toilet|\bwc|shower|dusche|washbasin|waschbecken|bidet|towel|handtuch/, 'bath'],
    [/\btv|television|fernseher|speaker|lautsprecher|hifi|projector|beamer|piano|klavier|radio/, 'media'],
    [/desk|schreibtisch|computer|laptop|printer|drucker|office|buro|monitor|keyboard/, 'office'],
    [/wardrobe|schrank|shelf|shelves|regal|bookcase|cupboard|kommode|chest|drawer|cabinet|bucherschrank/, 'storage'],
    [/dining|esstisch|table|tisch|chair|stuhl|stool|hocker/, 'dining'],
    [/sofa|couch|armchair|sessel|fireplace|kamin|rug|teppich/, 'living'],
    [/toy|spielzeug|crib|cradle|kinder|swing|schaukel/, 'kids'],
    [/car\b|auto\b|bike|bicycle|fahrrad|motorcycle|scooter/, 'vehicles'],
    [/garden|garten|fence|zaun|pool|grill|barbecue|parasol|sonnenschirm|outdoor/, 'outdoor'],
];
export const categoryOf = (name: string): CatalogCategory => CATEGORIES.find(([w]) => w.test(fold(name)))?.[1] ?? 'decor';

// always the same bytes for the same model, so that it is one asset
const MTIME = new Date(2000, 0, 1);
export function packModel(obj: string, files: ReadonlyMap<string, Uint8Array>, meta: ModelMeta): Uint8Array {
    const zip: Record<string, [Uint8Array, {level: 0 | 1; mtime: Date}]> = {'sourhouse.json': [new TextEncoder().encode(JSON.stringify({format: 1, obj, ...meta})), {level: 0, mtime: MTIME}]};
    for (const [k, v] of [...files].toSorted(([a], [b]) => (a < b ? -1 : 1))) zip[k] = [v, {level: /\.(jpe?g|png)$/i.test(k) ? 0 : 1, mtime: MTIME}];
    return zipSync(zip);
}

/** The files of a model in the archive under their plain names; null when it is not there. */
export function modelFiles(archive: Archive, entry: string): {obj: string; files: Map<string, Uint8Array>} | null {
    const real = archive.find(entry);
    if (!real) return null;
    const names = archive.folder(real).filter(n => n === real || /\.(mtl|jpe?g|png|bmp|gif)$/i.test(n));
    archive.prefetch(names);
    const files = new Map<string, Uint8Array>();
    let obj = '';
    for (const n of names) {
        const base = n.slice(n.lastIndexOf('/') + 1), plain = n === real && !/\.obj$/i.test(base) ? `${/^\d+$/.test(base) ? 'model' : base}.obj` : base;
        const bytes = archive.read(n);
        if (bytes) files.set(plain, bytes);
        if (n === real) obj = plain;
    }
    return files.has(obj) ? {obj, files} : null;
}
const isText = (b: Uint8Array): boolean => !b.subarray(0, 400).includes(0);

export async function importHome(bytes: Uint8Array, o: ImportOptions = {}): Promise<ImportedHome> {
    const progress = o.onProgress ?? (() => {}), names = o.names ?? {home: 'Haus', ground: 'Erdgeschoss', upper: 'Geschoss', room: 'Raum'};
    progress('read', 0, 1);
    const {archive, home} = openHome(bytes);
    const lost: ImportReport['lost'] = {};
    const lose = (what: Lost, n = 1) => {
        if (n > 0) lost[what] = (lost[what] ?? 0) + n;
    };
    const m = (cm: number): number => r4(cm / 100);
    const ids = new Set<string>();
    /** The file's ids are kept (another import, or feezal, knows things by them) unless one is there twice. */
    const id = (kind: string, own: string): Id => {
        let out = own || kind;
        for (let k = 2; ids.has(out); k++) out = `${own}-${k}`;
        ids.add(out);
        return out;
    };
    const doc = emptyHome(o.fileName?.replace(/\.sh3d$/i, '') || home.name.replace(/^.*[\\/]/, '').replace(/\.sh3d$/i, '') || names.home);
    doc.site.groundElevation = -0.02;
    if (home.compass) {
        doc.site.north = r4(deg(home.compass.north));
        if (home.compass.latitude !== undefined && Math.abs(home.compass.latitude) <= 1.6) doc.site.latitude = r4(deg(home.compass.latitude));
        if (home.compass.longitude !== undefined && Math.abs(home.compass.longitude) <= 3.2) doc.site.longitude = r4(deg(home.compass.longitude));
    }

    // --- pictures of surfaces: only their mean colour is taken over ---
    const averages = new Map<string, string | undefined>();
    const average = async (t: XmlTexture | undefined): Promise<string | undefined> => {
        if (!t?.image || !o.decode) return undefined;
        if (!averages.has(t.image)) {
            const b = archive.read(t.image);
            averages.set(t.image, b ? (await o.decode(b, t.image).catch(() => null))?.average : undefined);
        }
        return averages.get(t.image);
    };
    const surface = async (on: Surface, t: XmlTexture | undefined, color: string | undefined): Promise<Finish | undefined> => {
        const f = surfaceFinish(on, t, color, await average(t), hasMaterial);
        if (t && f?.material === 'paint') lose('surfaces');
        return f;
    };

    // --- levels: two at one height (a garden plan beside the ground floor) are one storey ---
    const levels = new Map<string, Level>(), hiddenLevels = new Set<string>();
    doc.levels = [];
    // the one with the real walls gives name and height: fences and flower beds do not make a storey
    const weight = (l: string) => home.walls.filter(w => w.level === l && Math.max(w.height ?? 0, w.heightAtEnd ?? 0) >= 180).length * 1000 + home.pieces.filter(p => p.level === l).length;
    for (const l of home.levels) {
        if (!l.visible) hiddenLevels.add(l.id);
        const last = doc.levels.at(-1);
        if (last && Math.abs(last.elevation - l.elevation / 100) < 0.005) {
            const own = [...levels].filter(([, x]) => x === last).map(([k]) => k);
            if (weight(l.id) > Math.max(...own.map(weight))) Object.assign(last, {name: l.name || last.name, height: Math.max(0.1, m(l.height)), slab: Math.max(0, m(l.floorThickness))});
            levels.set(l.id, last);
            continue;
        }
        const level: Level = {id: id('level', l.id), name: l.name || (doc.levels.length ? `${names.upper} ${doc.levels.length}` : names.ground), elevation: m(l.elevation), height: Math.max(0.1, m(l.height)), slab: Math.max(0, m(l.floorThickness))};
        doc.levels.push(level);
        levels.set(l.id, level);
    }
    for (const level of doc.levels) if ([...levels].every(([k, x]) => x !== level || hiddenLevels.has(k))) level.hidden = true;
    /** on a hidden plan that has become one storey with a visible one */
    const shown = (l: string): boolean => !hiddenLevels.has(l) || levels.get(l)!.hidden === true;

    // --- walls ---
    progress('walls', 0, 1);
    const wallsOf = new Map<Id, Wall[]>(), colors = new Map<Id, (typeof home.walls)[number]>();
    for (const w of home.walls) {
        const level = levels.get(w.level)!, chord = Math.hypot(w.xEnd - w.xStart, w.yEnd - w.yStart) / 100;
        if (chord < 0.005) continue;
        // a wall may run out to nothing under a slope, but it has to be a wall
        const height = Math.max(0.01, w.height === undefined ? level.height : m(w.height)), end = w.heightAtEnd === undefined ? height : Math.max(0, m(w.heightAtEnd));
        const sagitta = r4((chord / 2) * Math.tan(w.arcExtent / 4));
        const wall: Wall = {
            id: id('wall', w.id), levelId: level.id, a: {x: m(w.xStart), y: m(w.yStart)}, b: {x: m(w.xEnd), y: m(w.yEnd)}, thickness: m(w.thickness),
            ...(sagitta ? {sagitta} : {}), ...(Math.abs(height - level.height) > 0.0006 || end !== height ? {height} : {}), ...(end !== height ? {heightB: end} : {}),
            // a parapet or a half-high wall is not meant to grow to a roof
            ...(Math.max(height, end) < Math.min(1.5, level.height - 0.3) ? {toRoof: false} : {}), ...(shown(w.level) ? {} : {hidden: true}),
        };
        wallsOf.set(level.id, [...(wallsOf.get(level.id) ?? []), wall]);
        colors.set(wall.id, w);
    }
    let joined = 0;
    const foundRooms = new Map<Id, FoundRoom[]>();
    for (const [levelId, walls] of wallsOf) {
        joined += joinWalls(walls);
        const {rooms, sides} = roomsOfGraph(wallGraph(walls));
        foundRooms.set(levelId, rooms);
        for (const w of walls) {
            const c = colors.get(w.id)!, s = sides.get(w.id);
            const dress = async (t: XmlTexture | undefined, color: string | undefined, out: boolean) => {
                const f = await surface('wall', t, color);
                return f && out && f.material === 'paint' ? {...f, material: 'plaster'} : f;
            };
            const outside = s && (s.left >= 0) !== (s.right >= 0);
            const l = await dress(c.leftTexture, c.leftColor, !!outside && s.left < 0), r = await dress(c.rightTexture, c.rightColor, !!outside && s.right < 0);
            if (l) w.finishLeft = l;
            if (r) w.finishRight = r;
            if (c.topColor) w.finishTop = {material: 'paint', color: c.topColor};
            doc.walls[w.id] = w;
        }
    }

    // --- rooms ---
    let roomNumber = 1;
    for (const level of doc.levels) {
        const drawn = home.rooms.filter(r => levels.get(r.level) === level && shown(r.level)), found = foundRooms.get(level.id) ?? [];
        const {owner, loose} = matchRooms(found, drawn.map(r => r.points.map(([x, y]) => ({x: x / 100, y: y / 100}))));
        const used = new Set<number>();
        const finishes = async (r: (typeof drawn)[number]) => ({
            floor: (await surface('floor', r.floorTexture, r.floorColor)) ?? {...DEFAULTS.floor},
            ceiling: r.ceilingColor ? {material: 'paint', color: r.ceilingColor} : {...DEFAULTS.ceiling},
        });
        for (const [i, f] of found.entries()) {
            const k = owner.get(i), r = k === undefined ? undefined : drawn[k], first = k !== undefined && !used.has(k);
            if (k !== undefined) used.add(k);
            const room: Room = {
                id: id('room', first ? r!.id : `room-${level.id}-${i}`), levelId: level.id, name: (first && r!.name) || `${names.room} ${roomNumber++}`,
                polygon: f.polygon, ...(f.holes.length ? {holes: f.holes} : {}), auto: true,
                ...(r ? await finishes(r) : {floor: {...DEFAULTS.floor}, ceiling: {...DEFAULTS.ceiling}}),
                // walls lower than the storey: there is a slope above, which a flat ceiling would stick out of
                ...((r && !r.ceilingVisible) || slopes(level, f, wallsOf.get(level.id) ?? []) ? {openCeiling: true} : {}),
            };
            doc.rooms[room.id] = room;
        }
        for (const k of loose) {
            const r = drawn[k]!;
            if (used.has(k) || !r.floorVisible) continue;
            const room: Room = {
                id: id('room', r.id), levelId: level.id, name: r.name || `${names.room} ${roomNumber++}`, polygon: r.points.map(([x, y]) => ({x: m(x), y: m(y)})), auto: false, ...(await finishes(r)),
                // a part of an open plan is lived in, a terrace is not
                ...(found.some(f => pointInPolygon(middle(r.points), f.polygon)) ? {livingArea: true} : {}),
            };
            doc.rooms[room.id] = room;
        }
    }

    // the ceiling is often switched off only to look in from above: a room is open where no storey lies over it
    for (const r of Object.values(doc.rooms)) {
        if (!r.openCeiling) continue;
        // a floor there also reaches past walls that enclose nothing; what lies under its walls is not in its outline
        const own = levelOf(doc, r.levelId)!, drawn = home.rooms.filter(x => x.floorVisible && shown(x.level) && levels.get(x.level)!.elevation > own.elevation + 1).map(x => x.points.map(([x, y]) => ({x: x / 100, y: y / 100})));
        const floors = floorsOver(doc, r.levelId);
        // walls may go up past the storey's height to a floor that lies higher: open, the room reaches up to it as it did there
        if (floors[0] && floors[0].z > own.elevation + own.height + 0.01 && isBelowStorey(r, floors)) continue;
        if (isBelowStorey(r, [...floors, {outlines: drawn}], Math.max(0.1, area(r.polygon) * 0.1))) delete r.openCeiling;
    }

    // --- doors, windows, furniture ---
    const count = {doors: 0, windows: 0, furniture: 0, lamps: 0, stairs: 0, roofs: 0};
    /** What stands in no wall, and everything else: models with the pieces that show them. */
    interface Use { piece: XmlPiece; level: Level; meta: ModelMeta; extra: Map<string, Uint8Array> }
    const byModel = new Map<string, Use[]>();
    const doors = new Map<string, XmlPiece[]>();
    for (const p of home.pieces) {
        const tiny = p.width < 35 && p.height < 35;
        if (p.tag === 'doorOrWindow' && !tiny) {
            const key = p.model ?? '';
            doors.set(key, [...(doors.get(key) ?? []), p]);
        } else use(p);
    }
    function use(p: XmlPiece): void {
        if (!p.model || !archive.find(p.model)) return lose('missingModels');
        const extra = new Map<string, Uint8Array>();
        byModel.set(p.model, [...(byModel.get(p.model) ?? []), {piece: p, level: levels.get(p.level)!, meta: metaOf(p, extra), extra}]);
    }
    function metaOf(p: XmlPiece, extra: Map<string, Uint8Array>): ModelMeta {
        const level = levels.get(p.level)!, meta: ModelMeta = {};
        if (p.rotation && !p.rotation.every((v, i) => Math.abs(v - (i % 4 === 0 ? 1 : 0)) < 1e-6)) meta.rotation = p.rotation;
        if (Math.abs(p.pitch) > 1e-4 || Math.abs(p.roll) > 1e-4) {
            meta.tilt = {pitch: p.pitch, roll: p.roll, size: [m(p.width), m(p.height), m(p.depth)], ...(p.mirrored ? {mirrored: true} : {})};
        }
        const hide = p.materials.filter(x => x.color && x.alpha < 0.01).map(x => x.name);
        if (hide.length) meta.hide = hide;
        const pictures: NonNullable<ModelMeta['pictures']> = {};
        const picture = (material: string, t: XmlTexture | undefined) => {
            const b = t?.image ? archive.read(t.image) : undefined, s = b && pictureSize(b);
            if (!b || !s) return;
            const file = `picture-${t!.image!.replace(/\W+/g, '-')}.${s.format}`;
            extra.set(file, b);
            pictures[material] = {file, ...(t!.width > 0 && t!.height > 0 ? {metres: [m(t!.width * t!.scale), m(t!.height * t!.scale)] as [number, number]} : {}), ...(t!.angle ? {angle: r4(t!.angle)} : {})};
        };
        picture('*', p.texture);
        for (const x of p.materials) picture(x.name, x.texture);
        if (Object.keys(pictures).length) meta.pictures = pictures;
        if (p.backFace) meta.backFace = true;
        if (p.sources.length) meta.lights = p.sources.slice(0, 12).map(s => ({x: r4(s.x), y: r4(s.y), z: r4(s.z), ...(s.color ? {color: s.color} : {})}));
        if (p.glowing.length) meta.glow = p.glowing;
        if (p.staircase) meta.hole = pathPolygons(p.staircase).map(r => r.map(q => ({x: r4(q.x), y: r4(q.y)})));
        if (isRoofName(p.name) || isRoofName(p.catalogId)) meta.roof = true;
        const top = (p.elevation + p.height) / 100;
        const mount = p.tag === 'light' && top > level.height - 0.2 ? 'ceiling' : p.elevation > 25 && atWall(p, wallsOf.get(level.id) ?? []) ? 'wall' : 'floor';
        return {...meta, category: p.tag === 'light' ? 'lighting' : categoryOf(`${p.name} ${p.catalogId}`), mount, ...(mount === 'wall' ? {elevation: m(p.elevation)} : {})};
    }

    const total = doors.size + new Set(home.pieces.filter(p => p.tag !== 'doorOrWindow').map(p => p.model)).size;
    let done = 0;
    const step = async () => {
        progress('models', ++done, Math.max(total, done));
        // lets the messages out
        if (done % 8 === 0) await new Promise(go => setTimeout(go, 0));
    };
    for (const [model, list] of doors) {
        const src = model ? modelFiles(archive, model) : null;
        const raw: Raw | null = src && isText(src.files.get(src.obj)!) ? readObj(src.obj, src.files) : null;
        const mean = new Map<string, string | undefined>();
        if (raw && src && o.decode) for (const [name, mat] of raw.materials) {
            const b = mat.map ? src.files.get(mat.map) : undefined;
            if (b) mean.set(name, (await o.decode(b, `${model}/${mat.map}`).catch(() => null))?.average);
        }
        for (const p of list) {
            const level = levels.get(p.level)!;
            const over = new Map(mean);
            for (const x of p.materials) if (x.texture) over.set(x.name, await average(x.texture));
            const look: LeafLook | null = raw && leafLook(raw, p, n => over.get(n));
            const hit = shown(p.level) ? matchOpening(p, wallsOf.get(level.id) ?? [], foundRooms.get(level.id) ?? [], look) : null;
            if (!hit) {
                lose('looseOpenings');
                use(p);
                continue;
            }
            const props = Object.keys(p.properties).length ? {props: p.properties} : {};
            const main: Opening = {id: id('opening', p.id), ...hit.opening, ...props};
            doc.openings[main.id] = main;
            hit.more.forEach((x, i) => {
                const key = id('opening', `${main.id}-${i + 2}`);
                doc.openings[key] = {id: key, ...x};
            });
            if (main.kind === 'window') count.windows++;
            else count.doors++;
            if (main.type !== 'window-round' && !plainHole(p)) lose('roundHoles');
        }
        if (!byModel.has(model)) for (const n of model ? archive.folder(archive.find(model) ?? model) : []) archive.release(n);
        await step();
    }

    const assets = new Map<Id, NewAsset>();
    for (const [model, uses] of byModel) {
        const src = modelFiles(archive, model);
        const raw = src && isText(src.files.get(src.obj)!) ? readObj(src.obj, src.files) : null;
        const variants = new Map<string, {asset: Id; data: ModelData} | null>();
        for (const {piece: p, level, meta, extra} of uses) {
            if (!src || !raw) {
                lose('foreignModels');
                continue;
            }
            const {category, mount, elevation, ...shape} = meta, key = JSON.stringify(shape);
            if (!variants.has(key)) {
                const files = new Map([...src.files, ...extra]), full = {...shape, category, mount, elevation} as ModelMeta;
                const packed = packModel(src.obj, files, full), asset = contentId(packed);
                const data = await buildModel(raw, full, files, o.decode, asset);
                variants.set(key, data && {asset, data});
                if (data?.from) lose('plants');
                if (data && !assets.has(asset)) {
                    assets.set(asset, {
                        bytes: packed, model: data, meta: full,
                        asset: {
                            id: asset, name: p.name || p.catalogId || src.obj, kind: 'model', format: 'obj-zip',
                            size: shape.tilt ? [r4(data.size[0]), r4(data.size[2]), r4(data.size[1])] : [m(p.width), m(p.depth), m(p.height)],
                            ...(p.creator ? {creator: p.creator} : {}), ...(p.license ? {license: p.license} : {}),
                        },
                    });
                }
            }
            const v = variants.get(key);
            // everything about it is invisible: nothing to show, nothing lost
            if (!v) continue;
            const item = itemOf(p, level, v.asset, v.data, meta);
            doc.items[item.id] = item;
            if (meta.roof) count.roofs++;
            else if (meta.hole) count.stairs++;
            else if (p.tag === 'light') count.lamps++;
            else count.furniture++;
        }
        for (const n of archive.folder(archive.find(model) ?? model)) archive.release(n);
        await step();
    }
    function itemOf(p: XmlPiece, level: Level, asset: Id, data: ModelData, meta: ModelMeta): Item {
        const [w, h, d] = meta.tilt ? data.size : [p.width / 100, p.height / 100, p.depth / 100];
        const finishes: Record<string, Finish> = {};
        for (const s of data.slots) {
            const own = p.materials.find(x => x.name === s.name || x.key === s.name);
            if (own?.texture || (p.texture && !own?.color)) continue;
            const color = own?.color ?? p.color;
            if (!color) continue;
            const alpha = own && own.alpha < 0.99 ? own.alpha : undefined;
            finishes[s.id] = s.glass || alpha !== undefined
                ? {material: 'glass', color, params: {opacity: alpha !== undefined ? r4(Math.max(0.05, alpha)) : s.finish.params?.['opacity'] ?? 0.3}}
                : {material: s.finish.material === 'glass' ? 'paint' : s.finish.material, color};
        }
        return {
            id: id('item', p.id), levelId: level.id, type: `asset:${asset}`, x: m(p.x), y: m(p.y), elevation: m(p.elevation), rotation: r4((((deg(p.angle) % 360) + 360) % 360)),
            w: Math.max(0.001, r4(w!)), d: Math.max(0.001, r4(d!)), h: Math.max(0.001, r4(h!)),
            ...(p.name ? {name: p.name} : {}), ...(p.mirrored && !meta.tilt ? {mirrored: true} : {}), ...(Object.keys(finishes).length ? {finishes} : {}),
            ...(data.lights.length ? {light: {on: false, power: r4(Math.min(3, Math.max(0.1, p.power * 2)))}} : {}),
            ...(p.visible && shown(p.level) ? {} : {hidden: true}), ...(Object.keys(p.properties).length ? {props: p.properties} : {}),
        };
    }

    // --- measures, plan pictures ---
    for (const [i, q] of home.dimensions.entries()) {
        if (!shown(q.level)) continue;
        const key = id('dimension', `dimension-${i}`);
        // a positive offset is to the right there and to the left here
        doc.dimensions[key] = {id: key, levelId: levels.get(q.level)!.id, a: {x: m(q.xStart), y: m(q.yStart)}, b: {x: m(q.xEnd), y: m(q.yEnd)}, offset: -m(q.offset) || 0};
    }
    for (const b of home.backgrounds) {
        const data = archive.read(b.image), s = data && pictureSize(data);
        if (!data || !s) continue;
        const asset: Asset = {id: contentId(data), name: levels.get(b.level)!.name, kind: 'image', format: s.format};
        const scale = b.scaleDistance / b.pixels / 100, key = id('underlay', `underlay-${b.level}`);
        assets.set(asset.id, {asset, bytes: data});
        doc.underlays[key] = {
            id: key, levelId: levels.get(b.level)!.id, assetId: asset.id, x: r4((s.width * scale) / 2 - b.xOrigin / 100), y: r4((s.height * scale) / 2 - b.yOrigin / 100),
            width: r4(s.width * scale), height: r4(s.height * scale), rotation: 0, opacity: 0.5, locked: true,
        };
    }
    lose('baseboards', home.baseboards);
    lose('labels', home.labels);
    lose('polylines', home.polylines);
    lose('slopedDimensions', home.flatDimensions);
    for (const a of assets.values()) doc.assets[a.asset.id] = a.asset;
    // what our own files would not hold must not be shown either: it would be gone after the next reload
    const sound = readHome(doc);
    lose('damaged', sound.problems.length);
    const report: ImportReport = {
        levels: sound.doc.levels.length, walls: Object.keys(sound.doc.walls).length, joined, rooms: Object.keys(sound.doc.rooms).length, ...count, dimensions: Object.keys(sound.doc.dimensions).length, lost,
    };
    return {doc: sound.doc, assets: [...assets.values()], report};
}

const middle = (p: readonly [number, number][]) => centroid(p.map(([x, y]) => ({x: x / 100, y: y / 100})));
/** Does a room lie under a slope? Then some of its walls are clearly lower than the storey. */
function slopes(level: Level, room: FoundRoom, walls: readonly Wall[]): boolean {
    return walls.some(w => {
        const low = Math.min(w.height ?? level.height, w.heightB ?? Infinity);
        if (low > level.height - 0.1 || w.toRoof === false) return false;
        const c = {x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2};
        return room.polygon.some((p, i) => {
            const q = room.polygon[(i + 1) % room.polygon.length]!, l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
            const t = ((c.x - p.x) * (q.x - p.x) + (c.y - p.y) * (q.y - p.y)) / (l * l);
            return t > 0 && t < 1 && Math.abs((q.x - p.x) * (c.y - p.y) - (q.y - p.y) * (c.x - p.x)) / l < w.thickness / 2 + 0.02;
        });
    });
}
/** Is the back of a piece at a wall? */
function atWall(p: XmlPiece, walls: readonly Wall[]): boolean {
    const back = {x: (p.x + Math.sin(p.angle) * (p.depth / 2)) / 100, y: (p.y - Math.cos(p.angle) * (p.depth / 2)) / 100};
    return walls.some(w => {
        const dx = w.b.x - w.a.x, dy = w.b.y - w.a.y, l = Math.hypot(dx, dy) || 1;
        const t = ((back.x - w.a.x) * dx + (back.y - w.a.y) * dy) / (l * l);
        return t > -0.02 && t < 1.02 && Math.abs(Math.abs(dx * (back.y - w.a.y) - dy * (back.x - w.a.x)) / l - w.thickness / 2) < 0.06;
    });
}
