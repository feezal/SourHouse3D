// Finishes → three.js materials, shared by everything with the same finish. A painted material starts with its plain colour and
// gets its maps when the worker has painted them.
import {
    Color, DataTexture, DoubleSide, EquirectangularReflectionMapping, FrontSide, LinearFilter, LinearMipmapLinearFilter, MeshPhysicalMaterial, MeshStandardMaterial, NoColorSpace, RGBAFormat,
    RepeatWrapping, SRGBColorSpace, UnsignedByteType, type Texture,
} from 'three';
import {rad} from '../geom/vec.ts';
import {finishLook, materialDef} from '../materials/index.ts';
import type {Finish} from '../model/types.ts';
import {isOwn, type Gleam, type OwnPicture, type Picture} from '../catalog/types.ts';
import type {V3} from '../geom/mesh.ts';
import {lawnShader} from './lawn.ts';
import {gleaming, shineThrough} from './shade.ts';
import type {Maps} from './maps.ts';
import {OwnPictures} from './own-pictures.ts';
import type {PaintDone, PaintJob} from './paint-worker.ts';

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
    /** what this side of a room gets of its light, against a wall: the eye tells ceiling, slope and wall apart by it */
    tone?: number;
}

interface Painted { color: DataTexture; normal?: DataTexture; roughness?: DataTexture; metres: [number, number] }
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

    constructor(onChange: () => void, pxPerMetre = 256) {
        this.#onChange = onChange;
        this.own = new OwnPictures(onChange);
        this.pxPerMetre = pxPerMetre;
    }
    /** maps still being painted */
    get busy(): boolean {
        return this.#jobs.size > 0 || this.own.busy;
    }

    get(finish: Finish, look: Look = {}): MeshStandardMaterial {
        const key = `${paintKey(finish)}|${finish.rotation ?? 0}|${look.glass ? 'g' : ''}${look.doubleSided ? 'd' : ''}|${look.glow ? look.glow.color + look.glow.power + (look.bulbs ?? '') : ''}${look.gleam ? `~${look.gleam.color}${look.gleam.power}/${look.gleam.reach}/${look.gleam.at}` : ''}|${look.picture?.id ?? ''}|${look.tone ?? ''}`;
        const known = this.#entries.get(key);
        if (known) {
            known.used = this.#run;
            return known.material;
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
        if (look.gleam?.at.length) gleaming(m, look.gleam);
        const entry: Entry = {material: m, used: this.#run, copies: []};
        this.#entries.set(key, entry);
        if (isOwn(look.picture)) {
            entry.own = true;
            this.own.anisotropy = this.anisotropy;
            this.own.wear(m, look.picture);
        } else if (look.picture) this.#hang(entry, look.picture);
        else if (def.paint && !look.glass) this.#paint(finish, entry);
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
            list.push(entry.material);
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
        const tex = (data: Uint8Array, srgb: boolean): DataTexture => {
            const t = new DataTexture(data as Uint8Array<ArrayBuffer>, m.width, m.height, RGBAFormat, UnsignedByteType);
            t.wrapS = t.wrapT = RepeatWrapping;
            t.magFilter = LinearFilter;
            t.minFilter = LinearMipmapLinearFilter;
            t.generateMipmaps = true;
            t.anisotropy = this.anisotropy;
            t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
            // the picture's top row is the top of the wall
            t.flipY = true;
            t.needsUpdate = true;
            return t;
        };
        return {
            color: tex(m.color, true), metres: m.metres,
            ...(m.normal ? {normal: tex(m.normal, false)} : {}), ...(m.roughness ? {roughness: tex(m.roughness, false)} : {}),
        };
    }
    #dress(entry: Entry, finish: Finish, p: Painted): void {
        const lay = (t: DataTexture | undefined): DataTexture | null => {
            if (!t) return null;
            // a copy shares the pixels on the GPU and has its own laying direction
            const c = t.clone();
            c.needsUpdate = true;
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
        const old = [...this.#entries].filter(([, e]) => e.used < this.#run);
        if (old.length < 60) return;
        for (const [key, e] of old.toSorted((a, b) => a[1].used - b[1].used).slice(0, old.length - 30)) {
            for (const t of e.copies) t.dispose();
            e.material.dispose();
            this.#entries.delete(key);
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
