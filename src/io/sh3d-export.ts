// The house as a Sweet Home 3D file: a ZIP with Home.xml, models as OBJ and pictures. Written from the published DTD and what the
// program was seen to do (docs/research/sh3d-and-feezal.md, parts 1 and 2); no code of it was read.
//
// Walls, rooms, doors and windows become what they are there. It has no roofs, sloped ceilings, terraces or fences: those are
// pieces of furniture with the finished mesh.
import {hangs} from '../geom/hanging.ts';
import {strToU8, zipSync, type Zippable} from 'fflate';
import {GROUND_ID, groundPart} from '../build/terrain.ts';
import {HouseBuilder} from '../build/house.ts';
import type {HouseModel, Part} from '../build/types.ts';
import {itemType} from '../catalog/index.ts';
import {isOwn, type ItemLight, type OwnPicture} from '../catalog/types.ts';
import {openingPlace} from '../geom/openings.ts';
import {MeshBuilder, type MeshData, type V3} from '../geom/mesh.ts';
import {floorOf} from '../geom/terraces.ts';
import {isOpenAbove} from '../geom/rooms.ts';
import {groundRoofs} from '../geom/ground-roofs.ts';
import {stairHoleOf} from '../geom/stairs.ts';
import {dist, rad} from '../geom/vec.ts';
import {t} from '../i18n/index.ts';
import {finishLook, materialDef} from '../materials/index.ts';
import {isOff} from '../model/commands/index.ts';
import {DEFAULTS, onLevel} from '../model/doc.ts';
import type {EntityBase, EntityKind, Finish, HomeDoc, Id, Item, Level, Opening, Stair} from '../model/types.ts';
import {contentId} from './content-id.ts';
import {colorOf, floorKind, floorTexture, isLampPart, itemName, lampId, lampsOf, lightName, lineName, nameOf, openingName} from './entities.ts';
import {png, pngImage, type Encode} from './model-glb.ts';
import {turnedBox, worldMesh} from './meshes.ts';
import {ownKey, type OwnSource} from './own-export.ts';
import {corners, writeObj, type ObjMaterial, type ObjPart} from './obj.ts';
import {keyhole, wallPieces} from './sh3d-walls.ts';

/** pixels per metre of the pictures */
const PX = 128;
type Attributes = Record<string, string | number | boolean | undefined>;

/** Control characters go: XML 1.0 has no way to write them. */
const ENTITY: Record<string, string> = {'&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&apos;', '"': '&quot;'};
const esc = (s: string): string => s.replace(/\p{Cc}/gu, ' ').replace(/[&<>'"]/g, c => ENTITY[c]!);
const n = (v: number): number => Math.round(v * 1e4) / 1e4 + 0;
const cm = (v: number): number => n(v * 100);
/** 0 … 2π */
const turn = (a: number): number => n(((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI));
const el = (tag: string, a: Attributes, children: readonly string[] = []): string => {
    const attributes = Object.entries(a).filter(([, v]) => v !== undefined).map(([k, v]) => ` ${k}='${typeof v === 'string' ? esc(v) : String(v)}'`).join('');
    return children.length ? `<${tag}${attributes}>\n${children.join('\n')}\n</${tag}>` : `<${tag}${attributes}/>`;
};
const argb = (f: Finish): string => `FF${colorOf(f).slice(1).toUpperCase()}`;
const properties = (e: EntityBase): string[] => Object.entries(e.props ?? {}).map(([name, value]) => el('property', {name, value}));

interface Piece { part: Part; mesh: MeshData; group?: string }
interface Box { min: V3; max: V3 }
const boxOf = ([w, h, d]: V3): Box => ({min: [-w / 2, 0, -d / 2], max: [w / 2, h, d / 2]});
const world = (list: readonly Part[], state?: number): Piece[] => list.map(part => ({part, mesh: worldMesh(part, state)}));

interface Painted { bytes: Uint8Array; ext: string; metres: [number, number]; entry?: string }

/** The files of the archive besides Home.xml. */
class Contents {
    readonly files: Zippable = {};
    readonly icon: string;
    #next = 0;
    #encode: Encode;
    #own: OwnSource | undefined;
    #hung = new Map<string, Painted | null>();
    #models = new Map<string, string>();
    #painted = new Map<string, Painted | null>();
    constructor(encode: Encode, own?: OwnSource) {
        this.#encode = encode;
        this.#own = own;
        this.icon = this.#put(iconPng());
    }
    #put(bytes: Uint8Array): string {
        const name = String(this.#next++);
        this.files[name] = [bytes, {level: 0}];
        return name;
    }
    async #paint(f: Finish): Promise<Painted | null> {
        const key = JSON.stringify([f.material, f.color, f.params]), known = this.#painted.get(key);
        if (known !== undefined) return known;
        const r = materialDef(f.material).paint?.(f, PX);
        const p = r ? await this.#encode(r).then(({bytes, mime}): Painted => ({bytes, ext: mime === 'image/jpeg' ? 'jpg' : 'png', metres: r.metres})) : null;
        this.#painted.set(key, p);
        return p;
    }

    async #picture(p: OwnPicture): Promise<Painted | null> {
        const key = ownKey(p);
        if (!this.#hung.has(key)) {
            const i = await this.#own?.image(p);
            this.#hung.set(key, i ? {bytes: i.bytes, ext: i.mime === 'image/jpeg' ? 'jpg' : 'png', metres: [1, 1]} : null);
        }
        return this.#hung.get(key)!;
    }

    /** a texture of a wall or a room */
    async texture(attribute: string, f: Finish, name = materialDef(f.material).name.en): Promise<string[]> {
        const p = await this.#paint(f);
        if (!p) return [];
        p.entry ??= this.#put(p.bytes);
        return [el('texture', {attribute, name, catalogId: `SourHouse3D#${f.material}`, width: cm(p.metres[0]), height: cm(p.metres[1]), angle: turn(rad(f.rotation ?? 0)), image: p.entry})];
    }

    /**
     * A folder with the model; the same model twice is one folder. `centre` and `angle` say where the model's own frame is in the
     * world. What stands out of the box is pressed into it, and the box is filled: it is what the piece's size means there.
     */
    async model(list: readonly Piece[], centre: V3, angle: number, box: Box): Promise<string> {
        const c = Math.cos(angle), s = Math.sin(angle), out: ObjPart[] = [], names = new Map<string, ObjMaterial>(), maps = new Map<string, Uint8Array>();
        const local = (a: Float32Array, [ox, oy, oz]: V3): Float32Array => {
            const r = new Float32Array(a.length);
            for (let i = 0; i < a.length; i += 3) {
                const x = a[i]! - ox, z = a[i + 2]! - oz;
                r[i] = x * c + z * s;
                r[i + 1] = a[i + 1]! - oy;
                r[i + 2] = z * c - x * s;
            }
            return r;
        };
        for (const {part, mesh, group} of list) {
            const f = part.finish, look = finishLook(f), glass = part.role === 'glass', mine = isOwn(part.picture) ? await this.#picture(part.picture) : null;
            const key = JSON.stringify([f.material, f.color, f.params, glass, mine && isOwn(part.picture) ? ownKey(part.picture) : '']), p = glass ? null : mine ?? await this.#paint(f);
            let m = names.get(key);
            if (!m) {
                m = {
                    name: `${f.material.replace(/\W/g, '_')}_${names.size + 1}`, color: look.color, opacity: glass && look.opacity === 1 ? 0.3 : look.opacity,
                    shine: Math.max(0, 1 - look.roughness) ** 2,
                };
                if (p) {
                    m.map = `${m.name}.${p.ext}`;
                    maps.set(m.map, p.bytes);
                }
                names.set(key, m);
            }
            const positions = local(mesh.positions, centre);
            for (let i = 0; i < positions.length; i++) positions[i] = Math.min(box.max[i % 3]!, Math.max(box.min[i % 3]!, positions[i]!));
            let uvs: Float32Array | undefined;
            if (p) {
                const w = rad(f.rotation ?? 0), cw = Math.cos(w), sw = Math.sin(w), uv = mesh.uvs;
                uvs = new Float32Array(uv.length);
                for (let i = 0; i < uv.length; i += 2) {
                    uvs[i] = (cw * uv[i]! + sw * uv[i + 1]!) / p.metres[0];
                    uvs[i + 1] = (cw * uv[i + 1]! - sw * uv[i]!) / p.metres[1];
                }
            }
            out.push({mesh: {...mesh, positions, normals: local(mesh.normals, [0, 0, 0])}, material: m, ...(group ? {group} : {}), ...(uvs ? {uvs} : {})});
        }
        if (out[0]) out.push({mesh: corners(box.min, box.max), material: out[0].material});
        const {obj, mtl} = writeObj(out, 'model.mtl'), key = contentId(strToU8(obj + mtl)), known = this.#models.get(key);
        if (known) return known;
        const folder = String(this.#next++), entry = `${folder}/model.obj`;
        this.files[entry] = [strToU8(obj), {level: 6}];
        this.files[`${folder}/model.mtl`] = strToU8(mtl);
        for (const [name, bytes] of maps) this.files[`${folder}/${name}`] = [bytes, {level: 0}];
        this.#models.set(key, entry);
        return entry;
    }

    /** Any set of meshes as a piece that stands exactly where they are. `top`: the box reaches at least up to there. */
    async piece(tag: string, level: Level, e: EntityBase, name: string, type: string, list: readonly Piece[], angle: number, more: Attributes = {}, children: readonly string[] = [], top = -Infinity): Promise<string[]> {
        const b = turnedBox(list.map(p => p.mesh), angle);
        if (!b) return [];
        const size: V3 = [b.size[0], Math.max(b.size[1], top - b.centre[1]), b.size[2]].map(v => Math.max(0.001, v)) as V3;
        return [el(tag, {
            id: e.id, level: level.id, name, catalogId: `SourHouse3D#${type}`, model: await this.model(list, b.centre, angle, boxOf(size)), icon: this.icon,
            x: cm(b.centre[0]), y: cm(b.centre[2]), elevation: cm(b.centre[1] - level.elevation), angle: turn(angle),
            width: cm(size[0]), depth: cm(size[2]), height: cm(size[1]), movable: !e.locked, ...more,
        }, [...properties(e), ...children])];
    }
}

export async function sh3dFile(doc: HomeDoc, model: HouseModel, encode: Encode = pngImage, own?: OwnSource): Promise<Uint8Array<ArrayBuffer>> {
    const contents = new Contents(encode, own), parts = new Map<string, Part[]>();
    const add = (p: Part): void => {
        const k = `${p.ref.kind}:${p.ref.id}`;
        (parts.get(k) ?? parts.set(k, []).get(k)!).push(p);
    };
    model.parts.forEach(add);
    // there too a piece can be there and not be shown; it needs its model all the same, and only the plan of ours has built none
    const all = withOff(doc);
    if (all !== doc) for (const p of new HouseBuilder().build(all).parts) if (isOff(doc, p.ref)) add(p);
    const of = (kind: EntityKind, id: Id): Part[] => parts.get(`${kind}:${id}`) ?? [];
    const soil = groundPart(doc), drives = groundRoofs(doc), furniture: string[] = [], walls: string[] = [], rooms: string[] = [], dimensions: string[] = [];

    for (const [index, level] of doc.levels.entries()) {
        for (const w of wallPieces(doc, level)) {
            walls.push(el('wall', {
                id: w.id, level: level.id, wallAtStart: w.start, wallAtEnd: w.end, xStart: cm(w.a.x), yStart: cm(w.a.y), xEnd: cm(w.b.x), yEnd: cm(w.b.y),
                height: cm(w.ha), heightAtEnd: Math.abs(w.ha - w.hb) > 5e-5 ? cm(w.hb) : undefined, thickness: cm(w.wall.thickness),
                arcExtent: w.wall.sagitta ? n(4 * Math.atan((2 * w.wall.sagitta) / dist(w.a, w.b))) : undefined,
                topColor: argb(w.wall.finishTop ?? DEFAULTS.wallTop), leftSideColor: argb(w.left), rightSideColor: argb(w.right),
            }, [...properties(w.wall), ...(await contents.texture('leftSideTexture', w.left)), ...(await contents.texture('rightSideTexture', w.right))]));
        }

        for (const w of onLevel(doc.walls, level.id)) if (hangs(w) && !w.hidden) {
            furniture.push(...(await contents.piece('pieceOfFurniture', level, w, w.name ?? t('io.hanging'), 'hanging-wall', world(of('wall', w.id)), Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x))));
        }

        // under a roof the ceiling goes with the roof's model
        const slopes: Part[] = [];
        for (const r of onLevel(doc.rooms, level.id)) {
            if (r.hidden) continue;
            const ceiling = of('room', r.id).filter(p => p.role === 'ceiling' && p.ref.part !== 'lid'), sloped = ceiling.some(p => p.mesh.normals.some((v, i) => i % 3 === 1 && v > -0.999));
            if (sloped) slopes.push(...ceiling);
            const flat = r.auto && !isOpenAbove(doc, r) && !sloped;
            rooms.push(el('room', {
                id: r.id, level: level.id, name: r.name, areaVisible: true, floorColor: argb(r.floor), ceilingColor: argb(r.ceiling), ceilingVisible: flat, ceilingFlat: true,
            }, [...properties(r), ...(await contents.texture('floorTexture', r.floor, floorTexture[floorKind(r.floor)])), ...(flat ? await contents.texture('ceilingTexture', r.ceiling) : []),
                ...keyhole(r.polygon, r.holes ?? []).map(p => el('point', {x: cm(p.x), y: cm(p.y)}))]));
        }
        for (const r of onLevel(doc.roofs, level.id)) {
            if (r.hidden) continue;
            // a drive is no roof: it takes no ceilings with it, and its name must not make one of it when the file is read again
            if (drives.has(r.id)) {
                furniture.push(...(await contents.piece('pieceOfFurniture', level, r, nameOf('zone', r), 'zone-paving', world(of('roof', r.id)), 0)));
                continue;
            }
            const on = [...of('roof', r.id), ...Object.values(doc.dormers).filter(d => d.roofId === r.id).flatMap(d => of('dormer', d.id)),
                ...Object.values(doc.roofWindows).filter(w => w.roofId === r.id).flatMap(w => of('roofWindow', w.id)), ...slopes.splice(0)];
            furniture.push(...(await contents.piece('pieceOfFurniture', level, r, nameOf('roof', r), 'roof', world(on), 0)));
        }
        if (slopes.length) furniture.push(...(await contents.piece('pieceOfFurniture', level, {id: `${level.id}~ceilings`}, nameOf('roof', {}), 'roof', world(slopes), 0)));

        for (const given of Object.values(doc.openings)) {
            const o = model.fitted.get(given.id) ?? given;
            const wall = doc.walls[o.wallId];
            if (wall?.levelId !== level.id || o.hidden || model.fitted.get(o.id) === null) continue;
            const list = of('opening', o.id), pit = list.filter(p => p.ref.part === 'shaft');
            furniture.push(...(await opening(contents, doc, level, o, list.filter(p => !pit.includes(p)))));
            if (pit.length) furniture.push(...(await contents.piece('pieceOfFurniture', level, {id: `${o.id}~shaft`}, t('io.shaft'), 'light-shaft', world(pit), Math.atan2(wall.b.y - wall.a.y, wall.b.x - wall.a.x))));
        }
        for (const s of onLevel(doc.stairs, level.id)) if (!s.hidden) furniture.push(...(await stair(contents, doc, level, s, of('stair', s.id), doc.levels[index + 1])));
        for (const i of onLevel(doc.items, level.id)) furniture.push(...(await item(contents, doc, level, i, of('item', i.id))));
        // a room there lies on the floor of its level: where a terrace is higher or lower it comes as a thing, else only what stands at its edges
        for (const r of onLevel(doc.rooms, level.id)) if (r.terrace && !r.hidden) {
            const off = Math.abs(floorOf(doc, r) - level.elevation) > 0.005, list = of('room', r.id).filter(p => off || p.ref.part === 'guard');
            furniture.push(...(await contents.piece('pieceOfFurniture', level, {id: `${r.id}~guard`}, off ? r.name || t('io.guard') : t('io.guard'), 'barrier-railing', world(list), 0)));
        }
        if (soil?.levelId === level.id) furniture.push(...(await contents.piece('pieceOfFurniture', level, {id: GROUND_ID}, t('io.ground'), 'ground', world([soil.part]), 0)));
        for (const [kind, rec] of [['zone', doc.zones], ['barrier', doc.barriers]] as const) {
            for (const e of onLevel<EntityBase & {levelId: Id; kind: string}>(rec, level.id)) {
                furniture.push(...(await contents.piece('pieceOfFurniture', level, e, nameOf(kind, e), `${kind}-${e.kind}`, world(of(kind, e.id)), 0, shownAs(e))));
            }
        }
        // pipes and cables; a hop through the air has nothing one could show there
        for (const l of onLevel(doc.lines, level.id)) furniture.push(...(await contents.piece('pieceOfFurniture', level, l, lineName(l), `line-${l.medium}-${l.kind}`, world(of('line', l.id)), 0, shownAs(l))));
        for (const d of onLevel(doc.dimensions, level.id)) {
            if (!d.hidden) dimensions.push(el('dimensionLine', {id: d.id, level: level.id, xStart: cm(d.a.x), yStart: cm(d.a.y), xEnd: cm(d.b.x), yEnd: cm(d.b.y), offset: cm(-d.offset)}));
        }
    }

    const {site} = doc, ends = Object.values(doc.walls).flatMap(w => [w.a, w.b]);
    const xml = `<?xml version='1.0'?>\n${el('home', {version: 7200, name: `${doc.name || 'house'}.sh3d`, camera: 'topCamera', wallHeight: cm(doc.levels[0]?.height ?? 2.5)}, [
        el('environment', {groundColor: argb(site.ground), skyColor: 'FFCCE4FC', lightColor: 'FFD0D0D0', wallsAlpha: 0}, await contents.texture('groundTexture', site.ground)),
        el('compass', {
            x: cm(Math.min(0, ...ends.map(p => p.x)) - 1.5), y: cm(Math.min(0, ...ends.map(p => p.y)) - 1.5), diameter: 100, northDirection: turn(rad(site.north)),
            longitude: n(rad(site.longitude)), latitude: n(rad(site.latitude)), timeZone: 'Europe/Berlin',
        }),
        ...doc.levels.map((l, i) => el('level', {id: l.id, name: l.name, elevation: cm(l.elevation), floorThickness: cm(l.slab), height: cm(l.height), elevationIndex: i, visible: !l.hidden})),
        ...furniture, ...walls, ...rooms, ...dimensions,
    ])}\n`;
    return zipSync({'Home.xml': [strToU8(xml), {level: 6}], ...contents.files});
}

const shownAs = (e: EntityBase): Attributes => (e.hidden ? {visible: false} : {});
/** The house with everything that is deactivated in it; the same document when nothing is. */
function withOff(doc: HomeDoc): HomeDoc {
    const shown = <T extends EntityBase>(rec: Record<Id, T>): Record<Id, T> => Object.fromEntries(Object.entries(rec).map(([id, e]) => [id, e.hidden ? {...e, hidden: false} : e]));
    if (![doc.items, doc.zones, doc.barriers, doc.lines].some(rec => Object.values(rec).some(e => e.hidden))) return doc;
    return {...doc, items: shown(doc.items), zones: shown(doc.zones), barriers: shown(doc.barriers), lines: shown(doc.lines)};
}

const leafOf = (p: Part): number => Number(/leaf(\d+)/.exec(p.key)?.[1] ?? 0);
const leavesOf = (list: readonly Part[], type: 'hinge' | 'slide'): number[] => [...new Set(list.filter(p => p.motion?.type === type).map(leafOf))].toSorted((a, b) => a - b);

/** The box is the hole and the wall's thickness, or a little more depth where a handle stands out. The front is the side it opens to. */
async function opening(contents: Contents, doc: HomeDoc, level: Level, o: Opening, list: readonly Part[]): Promise<string[]> {
    const wall = doc.walls[o.wallId]!, pl = openingPlace(o, wall), s = -pl.inner, angle = Math.atan2(s * pl.dir.y, s * pl.dir.x), c = Math.cos(angle), sn = Math.sin(angle);
    const at: V3 = [pl.p.x, level.elevation + o.sill, pl.p.y], w = pl.width, h = o.height, T = wall.thickness;
    // boards and shutters reach beyond the hole: a piece of their own
    const trim = list.filter(p => p.role === 'board' || p.role === 'shutter' || p.key.includes(':shutter')), own = list.filter(p => !trim.includes(p));
    const hinged = leavesOf(own, 'hinge'), sliding = leavesOf(own, 'slide');
    const pieces = world(own, 0).map((p): Piece => {
        const type = p.part.motion?.type, what = p.part.role === 'glass' ? 'window_pane' : 'opening';
        const group = type === 'hinge' ? `sweethome3d_${what}_on_hinge_${hinged.indexOf(leafOf(p.part)) + 1}` : type === 'slide' ? `sweethome3d_${what}_on_rail_${sliding.indexOf(leafOf(p.part)) + 1}`
            : p.part.role === 'glass' ? 'sweethome3d_window_pane' : undefined;
        return {...p, ...(group ? {group} : {})};
    });
    if (pieces.length === 0) {
        // a passage has nothing in it, but a piece needs a model: a lining as thin as paper
        const mesh = lining(at, angle, w, h, T);
        pieces.push({mesh, part: {key: `opening:${o.id}:lining`, ref: {kind: 'opening', id: o.id}, levelId: level.id, role: 'frame', mesh, finish: wall.finishLeft ?? DEFAULTS.wallInside}});
    }
    /** x and z in the piece's own frame, from the hole's middle */
    const local = (p: ArrayLike<number>, i = 0): [number, number] => {
        const dx = p[i]! - at[0], dz = p[i + 2]! - at[2];
        return [dx * c + dz * sn, dz * c - dx * sn];
    };
    let back = -T / 2, front = T / 2;
    for (const {mesh: {positions: p}} of pieces) {
        for (let i = 0; i < p.length; i += 3) {
            const z = local(p, i)[1];
            back = Math.min(back, z);
            front = Math.max(front, z);
        }
    }
    const depth = front - back, mid = (back + front) / 2, centre: V3 = [at[0] - sn * mid, at[1], at[2] + c * mid];
    const sashes = hinged.map((k, i) => {
        const leaf = own.filter(p => p.motion?.type === 'hinge' && leafOf(p) === k), q = leaf[0]!.node!.position, m = leaf[0]!.motion!, [x, z] = local(q), left = m.type === 'hinge' && m.turn < 0;
        // the hinge as a hair: this is how the program finds the axis
        pieces.push({part: leaf[0]!, group: `sweethome3d_hinge_${i + 1}`, mesh: hair(q, h)});
        const size = turnedBox(leaf.filter(p => p.ref.part !== 'handle').map(p => worldMesh(p, 0)), angle)?.size[0] ?? w;
        return el('sash', {xAxis: n(x / w + 0.5), yAxis: n((z - back) / depth), width: n(size / w), startAngle: left ? 0 : 3.1415927, endAngle: left ? -1.5707964 : 4.712389});
    });
    return [
        el('doorOrWindow', {
            id: o.id, level: level.id, name: openingName(o), catalogId: `SourHouse3D#${o.kind === 'opening' ? 'passage-door' : o.type === 'window-blocks' ? o.type : o.kind}`,
            model: await contents.model(pieces, centre, angle, boxOf([w, h, depth])), icon: contents.icon, x: cm(centre[0]), y: cm(centre[2]), elevation: cm(o.sill), angle: turn(angle),
            width: cm(w), depth: cm(depth), height: cm(h), movable: !o.locked, wallThickness: n(T / depth), wallDistance: n((-T / 2 - back) / depth), wallCutOutOnBothSides: true,
            cutOutShape: o.type === 'window-round' ? 'M0.5,0 a0.5,0.5 0 1,1 0,1 a0.5,0.5 0 1,1 0,-1 z' : 'M0,0 v1 h1 v-1 z',
        }, [...properties(o), ...sashes]),
        ...(await contents.piece('pieceOfFurniture', level, {id: `${o.id}~trim`}, t(o.shutter?.kind === 'hinged' ? 'io.trim.hinged' : o.shutter ? 'io.trim.shutter' : 'io.trim'), 'sill', world(trim), angle)),
    ];
}

async function stair(contents: Contents, doc: HomeDoc, level: Level, s: Stair, list: readonly Part[], above: Level | undefined): Promise<string[]> {
    const angle = rad(s.rotation), pieces = world(list), hole = stairHoleOf(doc, s), b = turnedBox(pieces.map(p => p.mesh), angle);
    const unit = (v: number): number => n(Math.min(1, Math.max(0, v)));
    const shape = hole && b && hole.map((p, i) => {
        const dx = p.x - b.centre[0], dy = p.y - b.centre[2], c = Math.cos(angle), sn = Math.sin(angle);
        return `${i ? 'L' : 'M'}${unit((dx * c + dy * sn) / b.size[0] + 0.5)},${unit((dy * c - dx * sn) / b.size[2] + 0.5)}`;
    }).join(' ');
    // it has to reach the floor above, or it cuts nothing
    return contents.piece('pieceOfFurniture', level, s, nameOf('stair', s), 'stairs', pieces, angle, shape ? {staircaseCutOutShape: `${shape} Z`} : {}, [], shape && above ? above.elevation : undefined);
}

async function item(contents: Contents, doc: HomeDoc, level: Level, i: Item, list: readonly Part[]): Promise<string[]> {
    // the light in an appliance makes no lamp of it
    const lamps = itemType(i.type)?.device ? [] : lampsOf(i);
    if (!lamps.length || !itemType(i.type)?.lamp) return placed(contents, doc, level, i, itemName(i), i.type, list, lamps);
    // the candles of a tree are a lamp of their own, as in the file for feezal
    const own = list.filter(p => isLampPart(i, p.ref.part));
    return [...(await placed(contents, doc, level, i, itemName(i), i.type, list.filter(p => !own.includes(p)), [])),
        ...(await placed(contents, doc, level, {...i, id: lampId(i)}, lightName(i), `${i.type}-${itemType(i.type)!.lamp!.id}`, own, lamps))];
}
async function placed(contents: Contents, doc: HomeDoc, level: Level, i: Item, name: string, type: string, list: readonly Part[], lamps: readonly ItemLight[]): Promise<string[]> {
    const angle = rad(i.rotation), pieces = world(list), asset = i.type.startsWith('asset:') ? doc.assets[i.type.slice(6)] : undefined;
    const b = turnedBox(pieces.map(p => p.mesh), angle), c = Math.cos(angle), s = Math.sin(angle);
    const lights = b ? lamps.map(l => {
        const dx = i.x - b.centre[0], dy = i.y - b.centre[2], x = (i.mirrored ? -1 : 1) * l.position[0] + dx * c + dy * s, z = l.position[2] + dy * c - dx * s;
        return el('lightSource', {
            x: n(x / b.size[0] + 0.5), y: n(z / b.size[2] + 0.5), z: n((level.elevation + i.elevation + l.position[1] - b.centre[1]) / b.size[1]),
            color: `00${(i.light?.color ?? l.color).slice(1).toUpperCase()}`, diameter: n((l.diameter ?? Math.min(0.1, i.w / 2)) / b.size[0]),
        });
    }) : [];
    return contents.piece(lights.length ? 'light' : 'pieceOfFurniture', level, i, name, type, pieces, angle, {
        ...(lights.length ? {power: n(Math.min(1, 0.5 * (i.light?.power ?? 1)))} : {}), creator: asset?.creator, license: asset?.license, ...shownAs(i),
    }, lights);
}

/** A prism of a millimetre, standing at p. */
function hair(p: V3, height: number): MeshData {
    const b = new MeshBuilder(), r = 0.0005;
    b.box([p[0] - r, p[1], p[2] - r], [p[0] + r, p[1] + height, p[2] + r]);
    return b.build();
}
function lining(at: V3, angle: number, w: number, h: number, depth: number): MeshData {
    const b = new MeshBuilder(), out = new MeshBuilder(), e = 0.001, c = Math.cos(angle), s = Math.sin(angle);
    b.box([-w / 2, 0, -depth / 2], [-w / 2 + e, h, depth / 2]);
    b.box([w / 2 - e, 0, -depth / 2], [w / 2, h, depth / 2]);
    b.box([-w / 2 + e, h - e, -depth / 2], [w / 2 - e, h, depth / 2]);
    out.append(b.build(), p => [at[0] + p[0] * c - p[2] * s, at[1] + p[1], at[2] + p[0] * s + p[2] * c], q => [q[0] * c - q[2] * s, q[1], q[0] * s + q[2] * c]);
    return out.build();
}

/** One icon for all: a small box. The furniture list shows it beside the name. */
function iconPng(): Uint8Array<ArrayBuffer> {
    const s = 48, color = new Uint8ClampedArray(s * s * 4).fill(255);
    for (let y = 12; y < 38; y++) {
        for (let x = 8; x < 40; x++) color.set(x < 10 || x >= 38 || y < 14 || y >= 36 ? [110, 118, 126] : [214, 220, 226], (y * s + x) * 4);
    }
    return png({width: s, height: s, color});
}
