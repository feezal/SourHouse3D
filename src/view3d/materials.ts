// Finishes → three.js materials, shared by everything with the same finish. A painted material starts with its plain colour and
// gets its maps when the worker has painted them.
import {
    Color, DataTexture, DoubleSide, EquirectangularReflectionMapping, FrontSide, LinearFilter, LinearMipmapLinearFilter, MeshPhysicalMaterial, MeshStandardMaterial, NoColorSpace, RGBAFormat,
    RGFormat, RepeatWrapping, SRGBColorSpace, UnsignedByteType, type Material, type Texture,
} from 'three';
import {rad} from '../geom/vec.ts';
import {finishLook, materialDef} from '../materials/index.ts';
import type {Finish} from '../model/types.ts';
import {isOwn, type Gleam, type OwnPicture, type Picture} from '../catalog/types.ts';
import type {BlockFace} from '../build/types.ts';
import type {V3} from '../geom/mesh.ts';
import {glassBlocks} from './glass-blocks.ts';
import {lawnShader} from './lawn.ts';
import {gleaming, shineThrough} from './shade.ts';
import type {Maps} from './maps.ts';
import {OwnPictures} from './own-pictures.ts';
import type {PaintDone, PaintJob} from './paint-worker.ts';
import {leafMaterial, sheetTexture} from './leaves.ts';

export interface Look {
    glass?: boolean;
    doubleSided?: boolean;
    /** a lamp's shade or a screen that is on */
    glow?: {color: string; power: number} | null;
    /** where the bulbs are behind a glowing shade, in the mesh's own coordinates */
    bulbs?: V3[];
    /** small flames that light it up around them, in the mesh's own coordinates */
    gleam?: Gleam & {color: string; power: number};
    /** the picture of an imported model or of the person's own, instead of the painted material */
    picture?: Picture | OwnPicture;
    /** a screen that is on: the picture shines */
    screen?: boolean;
    /** what this side of a room gets of its light, against a wall: the eye tells ceiling, slope and wall apart by it */
    tone?: number;
    /** cut out of the sheet of leaves (leaves.ts) */
    sheet?: boolean;
    /** its colour alone, without a pattern: the pointer needs it, the eye does not see it */
    plain?: boolean;
    /** a face of glass blocks */
    blocks?: BlockFace;
}

interface Painted { color: DataTexture; normal?: DataTexture; roughness?: DataTexture; metres: [number, number]; /** names of what it shares with other colours */ shares: string[] }
/** so many finishes nobody wears any more a small machine keeps, in case they come back */
const SPARE = 6;
/** For a machine with little memory. `upload`: hands a texture to the graphics card at once; `worn`: all materials that are in the scene. */
export interface Sparing { upload(t: Texture): void; worn(): Iterable<Material> }
interface Entry { material: MeshStandardMaterial; used: number; copies: Texture[]; own?: true }

const sorted = (o: Record<string, unknown> | undefined): string => (o ? JSON.stringify(Object.entries(o).toSorted(([a], [b]) => (a < b ? -1 : 1))) : '');
const paintKey = (f: Finish): string => `${f.material}|${f.color ?? ''}|${sorted(f.params)}`;

/** What a mirror shows that has no picture of the room: a bright, slightly blue room without things in it. */
let room: DataTexture | null = null;
function emptyRoom(): DataTexture {
    if (room) return room;
    const w = 128, h = 64, data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        // rows go from the floor to the ceiling. A flat mirror shows only a small piece of it, so the slanting bands are narrow
        const up = y / (h - 1), k = 0.76 + 0.12 * up + 0.12 * Math.sin((x / w * 8 + up * 5) * 2 * Math.PI);
        data.set([k * 222, k * 234, k * 244, 255], (y * w + x) * 4);
    }
    room = new DataTexture(data, w, h, RGBAFormat, UnsignedByteType);
    room.mapping = EquirectangularReflectionMapping;
    room.magFilter = room.minFilter = LinearFilter;
    room.colorSpace = SRGBColorSpace;
    room.needsUpdate = true;
    return room;
}

export class MaterialLibrary {
    anisotropy = 8;
    #entries = new Map<string, Entry>();
    #painted = new Map<string, Painted | null>();
    #pictures = new Map<string, DataTexture>();
    readonly own: OwnPictures;
    #waiting = new Map<string, MeshStandardMaterial[]>();
    #jobs = new Map<number, {key: string; retried?: boolean}>();
    #next = 1;
    #run = 0;
    #worker: Worker | null = null;
    #onChange: () => void;
    readonly pxPerMetre: number;
    #sparing: Sparing | null;
    /** reliefs that several colours have in common */
    #shared = new Map<string, {texture: DataTexture; users: number}>();

    constructor(onChange: () => void, pxPerMetre = 256, sparing: Sparing | null = null) {
        this.#sparing = sparing;
        this.#onChange = onChange;
        this.own = new OwnPictures(onChange);
        this.pxPerMetre = pxPerMetre;
    }
    /** maps still being painted */
    get busy(): boolean {
        return this.#leaves === 'painting' || this.#jobs.size > 0 || this.own.busy;
    }

    /** small pictures only */
    small = false;
    #leaves: DataTexture | 'painting' | null = null;
    /** Leaves get their sheet, now or when it is painted. */
    #cut(m: MeshStandardMaterial): void {
        if (this.#leaves instanceof DataTexture) {
            m.map = this.#leaves;
            m.visible = true;
            return;
        }
        if (this.#leaves === 'painting') return;
        this.#leaves = 'painting';
        void sheetTexture(this.small).then(t => {
            this.#leaves = t;
            if (t) for (const e of this.#entries.values()) if (e.material.userData.leaves) {
                this.#cut(e.material);
                e.material.needsUpdate = true;
            }
            this.#onChange();
        });
    }

    get(finish: Finish, look: Look = {}): MeshStandardMaterial {
        const key = `${look.sheet ? 'sheet' : look.plain ? 'plain' : ''}${paintKey(finish)}|${finish.rotation ?? 0}|${look.glass ? 'g' : ''}${look.doubleSided ? 'd' : ''}|${look.glow ? look.glow.color + look.glow.power + (look.bulbs ?? '') : ''}${look.gleam ? `~${look.gleam.color}${look.gleam.power}/${look.gleam.reach}/${look.gleam.at}` : ''}|${look.picture?.id ?? ''}${look.screen ? '*' : ''}|${look.tone ?? ''}${look.blocks ? `|${look.blocks.pattern}${look.blocks.size}${look.blocks.behind}` : ''}`;
        const known = this.#entries.get(key);
        if (known) {
            known.used = this.#run;
            return known.material;
        }
        if (look.sheet) {
            const m = leafMaterial(finishLook(finish).color);
            m.name = key;
            m.userData.leaves = true;
            this.#entries.set(key, {material: m, used: this.#run, copies: []});
            this.#cut(m);
            return m;
        }
        const def = materialDef(finish.material);
        const {color, roughness, metalness, opacity, coat} = finishLook(finish);
        const basic = {color: new Color(color), roughness, metalness, side: look.doubleSided ? DoubleSide : FrontSide};
        const m = coat ? new MeshPhysicalMaterial({...basic, clearcoat: coat, clearcoatRoughness: 0.1}) : new MeshStandardMaterial(basic);
        if (look.tone) m.color.multiplyScalar(look.tone);
        m.name = key;
        m.shadowSide = DoubleSide;
        if (look.glass || opacity < 1) {
            const pane = look.glass && opacity === 1;
            m.transparent = true;
            m.opacity = pane ? 0.16 : opacity;
            m.depthWrite = false;
            m.roughness = Math.min(m.roughness, pane ? 0.03 : 1);
            if (pane && !finish.color) m.color.set('#dcebea');
            m.envMapIntensity = 1.3;
            // the pane of a lit room
            if (look.glow) m.opacity = Math.max(m.opacity, 0.72);
        }
        if (finish.material === 'mirror') {
            m.envMap = emptyRoom();
            // its own surroundings know nothing of the hour: they go dark with the scene's
            m.onBeforeRender = (_r, scene) => {
                m.envMapIntensity = (scene.userData.around as number | undefined) ?? 1;
            };
        }
        if (finish.material === 'grass' && !look.picture) {
            m.onBeforeCompile = lawnShader;
            m.customProgramCacheKey = () => 'lawn';
        }
        if (look.glow) {
            m.emissive.set(look.glow.color);
            m.emissiveIntensity = look.glow.power;
            if (look.bulbs?.length) shineThrough(m, look.bulbs, color);
        }
        if (look.blocks) glassBlocks(m, look.blocks, color);
        if (look.gleam?.at.length) gleaming(m, look.gleam);
        const entry: Entry = {material: m, used: this.#run, copies: []};
        this.#entries.set(key, entry);
        if (isOwn(look.picture)) {
            entry.own = true;
            this.own.anisotropy = this.anisotropy;
            if (look.screen) {
                // nothing but its own light, or the lamps would lie on it like a veil
                m.color.set('#000000');
                m.roughness = 1;
                m.envMapIntensity = 0;
            }
            this.own.wear(m, look.picture, look.screen);
        } else if (look.picture) this.#hang(entry, look.picture);
        else if (def.paint && !look.glass && !look.plain) this.#paint(finish, entry);
        return m;
    }

    #hang(entry: Entry, p: Picture): void {
        let t = this.#pictures.get(p.id);
        if (!t) {
            t = new DataTexture(new Uint8Array(p.data.buffer as ArrayBuffer, p.data.byteOffset, p.data.byteLength), p.width, p.height, RGBAFormat, UnsignedByteType);
            t.wrapS = t.wrapT = RepeatWrapping;
            t.magFilter = LinearFilter;
            t.minFilter = LinearMipmapLinearFilter;
            t.generateMipmaps = true;
            t.anisotropy = this.anisotropy;
            t.colorSpace = SRGBColorSpace;
            t.flipY = true;
            t.needsUpdate = true;
            this.#pictures.set(p.id, t);
        }
        const m = entry.material;
        m.map = t;
        m.color.set('#ffffff');
        if (p.cutout) m.alphaTest = 0.5;
    }
    #paint(finish: Finish, entry: Entry): void {
        const key = paintKey(finish);
        entry.material.userData.finish = finish;
        const done = this.#painted.get(key);
        if (done !== undefined) {
            if (done) this.#dress(entry, finish, done);
            return;
        }
        const list = this.#waiting.get(key);
        if (list) {
            if (!list.includes(entry.material)) list.push(entry.material);
            return;
        }
        this.#waiting.set(key, [entry.material]);
        const id = this.#next++;
        this.#jobs.set(id, {key});
        this.#worker ??= this.#start();
        this.#worker.postMessage({id, finish: structuredClone(finish), pxPerMetre: this.pxPerMetre} satisfies PaintJob);
    }
    #start(): Worker {
        const w = new Worker(new URL('./paint-worker.ts', import.meta.url), {type: 'module'});
        w.onmessage = (e: MessageEvent<PaintDone>) => this.#arrived(e.data);
        w.onerror = e => {
            console.error('painting materials failed', e.message);
            this.#jobs.clear();
        };
        return w;
    }
    #arrived({id, maps, error}: PaintDone): void {
        const job = this.#jobs.get(id);
        this.#jobs.delete(id);
        if (!job) return;
        if (error) console.error('painting', job.key, error);
        const p = maps ? this.#upload(maps) : null;
        this.#painted.set(job.key, p);
        const list = this.#waiting.get(job.key) ?? [];
        this.#waiting.delete(job.key);
        if (p) {
            for (const m of list) {
                const entry = this.#entries.get(m.name);
                if (entry?.material === m) this.#dress(entry, m.userData.finish as Finish, p);
            }
        }
        this.#onChange();
    }
    #upload(m: Maps): Painted {
        const shares: string[] = [];
        const tex = (data: Uint8Array, srgb: boolean, name?: string): DataTexture => {
            const there = name === undefined ? undefined : this.#shared.get(name);
            if (name !== undefined) shares.push(name);
            if (there) {
                there.users++;
                return there.texture;
            }
            const t = new DataTexture(data as Uint8Array<ArrayBuffer>, m.width, m.height, data.length === m.width * m.height * 2 ? RGFormat : RGBAFormat, UnsignedByteType);
            t.wrapS = t.wrapT = RepeatWrapping;
            t.magFilter = LinearFilter;
            t.minFilter = LinearMipmapLinearFilter;
            t.generateMipmaps = true;
            t.anisotropy = this.anisotropy;
            t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
            // the picture's top row is the top of the wall
            t.flipY = true;
            t.needsUpdate = true;
            if (this.#sparing) {
                this.#sparing.upload(t);
                // The graphics card has it now, and here it is as large once more. When the card forgets it, it is painted again (`reload`).
                t.source.data = {data: null, width: m.width, height: m.height};
                t.source.dataReady = false;
            }
            if (name !== undefined) this.#shared.set(name, {texture: t, users: 1});
            return t;
        };
        return {
            color: tex(m.color, true), metres: m.metres, shares,
            ...(m.normal ? {normal: tex(m.normal, false, m.same?.normal && `n${m.same.normal}`)} : {}), ...(m.roughness ? {roughness: tex(m.roughness, false, m.same?.roughness && `r${m.same.roughness}`)} : {}),
        };
    }
    /** Nobody wears this finish any more. */
    #letGo(p: Painted): void {
        const kept = new Set<Texture>();
        for (const name of p.shares) {
            const s = this.#shared.get(name);
            if (!s) continue;
            if (--s.users > 0) kept.add(s.texture);
            else this.#shared.delete(name);
        }
        for (const t of [p.color, p.normal, p.roughness]) if (t && !kept.has(t)) t.dispose();
    }
    /** What was tried and is not in the house any more: on a small machine it goes soon, with its pictures, and is painted again if it comes back. */
    #thin(sparing: Sparing): void {
        const old = [...this.#entries].filter(([, e]) => e.used < this.#run);
        if (old.length <= SPARE) return;
        // a material may be worn without being asked for in every round, and a copy of it (the lawn, a wall one looks through) has its pictures
        const worn = new Set<unknown>();
        for (const m of sparing.worn()) {
            worn.add(m);
            for (const k of ['map', 'normalMap', 'roughnessMap'] as const) worn.add((m as MeshStandardMaterial)[k]);
        }
        const idle = old.filter(([, e]) => !worn.has(e.material) && !e.copies.some(t => worn.has(t))).toSorted((a, b) => b[1].used - a[1].used);
        for (const [key, e] of idle.slice(SPARE)) this.#drop(key, e);
        const used = new Set([...this.#entries.values()].flatMap(e => (e.material.userData.finish ? [paintKey(e.material.userData.finish as Finish)] : [])));
        for (const [key, p] of this.#painted) {
            if (used.has(key)) continue;
            if (p) this.#letGo(p);
            this.#painted.delete(key);
        }
    }
    #drop(key: string, e: Entry): void {
        for (const t of e.copies) t.dispose();
        e.material.dispose();
        this.#entries.delete(key);
    }
    /** The graphics card has forgotten everything (a phone does that to a page in the background). What is not here any more is painted again. */
    reload(): void {
        this.own.reload();
        if (!this.#sparing) return;
        this.#painted.clear();
        this.#shared.clear();
        for (const e of this.#entries.values()) {
            const finish = e.material.userData.finish as Finish | undefined;
            if (!finish) continue;
            for (const t of e.copies.splice(0)) t.dispose();
            const m = e.material;
            m.map = m.normalMap = m.roughnessMap = null;
            m.color.set(finishLook(finish).color);
            m.needsUpdate = true;
            this.#paint(finish, e);
        }
    }
    #dress(entry: Entry, finish: Finish, p: Painted): void {
        const lay = (t: DataTexture | undefined): DataTexture | null => {
            if (!t) return null;
            // a copy shares the pixels on the GPU and has its own laying direction
            const c = t.clone();
            // not `needsUpdate`: that would hand over the pixels themselves once more
            (c as {version: number}).version = 1;
            c.repeat.set(1 / p.metres[0], 1 / p.metres[1]);
            c.rotation = rad(finish.rotation ?? 0);
            entry.copies.push(c);
            return c;
        };
        const m = entry.material;
        m.map = lay(p.color);
        m.normalMap = lay(p.normal);
        m.roughnessMap = lay(p.roughness);
        m.color.set('#ffffff');
        if (m.roughnessMap) m.roughness = 1;
        m.needsUpdate = true;
    }

    /** Bytes of all pictures on the graphics card, with their smaller copies. */
    get bytes(): number {
        const all = new Set<Texture>([...this.#painted.values()].flatMap(p => [p?.color, p?.normal, p?.roughness].filter(t => t !== undefined)));
        for (const t of this.#pictures.values()) all.add(t);
        let n = this.own.pixels * 4;
        for (const t of all) {
            const {width, height} = t.image as {width: number; height: number};
            n += width * height * (t.format === RGFormat ? 2 : 4);
        }
        return n * 4 / 3;
    }
    /** Between two scene updates: what was not asked for since then may go when it becomes too much. */
    begin(): void {
        this.#run++;
    }
    end(): void {
        // photographs are large: they do not wait until there are many
        for (const [key, e] of this.#entries) {
            if (!e.own || e.used === this.#run) continue;
            this.own.drop(e.material);
            e.material.dispose();
            this.#entries.delete(key);
        }
        this.own.settle();
        if (this.#sparing) return this.#thin(this.#sparing);
        const old = [...this.#entries].filter(([, e]) => e.used < this.#run);
        if (old.length < 60) return;
        for (const [key, e] of old.toSorted((a, b) => a[1].used - b[1].used).slice(0, old.length - 30)) {
            this.#drop(key, e);
        }
    }
    dispose(): void {
        this.#worker?.terminate();
        this.#worker = null;
        this.own.dispose();
        for (const e of this.#entries.values()) {
            for (const t of e.copies) t.dispose();
            e.material.dispose();
        }
        for (const p of this.#painted.values()) for (const t of [p?.color, p?.normal, p?.roughness]) t?.dispose();
        for (const t of this.#pictures.values()) t.dispose();
        this.#pictures.clear();
        this.#entries.clear();
        this.#painted.clear();
    }
}
