// Pictures of catalogue pieces for the panels: one small renderer for all, one picture after the other, each made once.
import {
    Box3, DataTexture, DirectionalLight, Group, LinearFilter, Mesh, MeshBasicMaterial, NeutralToneMapping, PerspectiveCamera, PlaneGeometry, Scene, Vector3, WebGLRenderer,
} from 'three';
import {catalogVersion, freshOf, itemType, reshaped, resolveParams, slotsOf} from '../catalog/index.ts';
import type {Finish} from '../model/types.ts';
import {poseOf} from '../build/motion.ts';
import type {Part} from '../build/types.ts';
import {MaterialLibrary} from './materials.ts';
import {geometryOf} from './crowd.ts';
import {plantForm} from '../catalog/plants/form.ts';
import {unitGeometry} from './plants.ts';
import {SkyLight} from './sky.ts';
import {WEAK} from '../app/weak.ts';

export interface ThumbnailOptions {
    /** width, depth, height; default: the type's own */
    size?: {w: number; d: number; h: number};
    params?: Record<string, number | string | boolean>;
    finishes?: Record<string, Finish>;
}

/**
 * Most of the light from all around comes from these few lamps, because lamps throw shadows: so corners, shelves and the ground under a
 * piece are darker than its open sides, and white furniture has a form. Directions, share.
 */
const AROUND: [number, number, number, number][] = [[0, 1, 0.15, 0.34], [-0.9, 0.75, 0.5, 0.26], [0.9, 0.6, 0.5, 0.13], [-0.2, 0.35, 1, 0.3], [0.35, 0.8, -0.8, 0.12]];

interface Lamp { light: DirectionalLight; direction: Vector3 }
interface Studio { renderer: WebGLRenderer; scene: Scene; camera: PerspectiveCamera; lamps: Lamp[]; ground: Mesh; materials: MaterialLibrary; idle(): Promise<void> }
let studio: Studio | null = null;
const done = new Map<string, Promise<string | null>>();
let queue: Promise<unknown> = Promise.resolve();
let closing: ReturnType<typeof setTimeout> | undefined;
/** A second graphics context with patterns and shadows of its own: a phone gets it back when no picture has been asked for in a while. The pictures stay. */
function closeSoon(): void {
    if (!WEAK) return;
    clearTimeout(closing);
    closing = setTimeout(() => {
        const s = studio;
        studio = null;
        s?.materials.dispose();
        s?.renderer.dispose();
        s?.renderer.forceContextLoss();
    }, 15_000);
}

/** A square that fades towards its rim, for the shade between a piece and what it stands on. */
function softPatch(): DataTexture {
    const n = 64, data = new Uint8Array(n * n * 4), edge = (i: number) => {
        const t = Math.min(1, Math.min(i + 0.5, n - i - 0.5) / (n * 0.24));
        return t * t * (3 - 2 * t);
    };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) data.set([0, 255 * edge(x) * edge(y), 0, 255], (y * n + x) * 4);
    const t = new DataTexture(data, n, n);
    t.magFilter = t.minFilter = LinearFilter;
    t.needsUpdate = true;
    return t;
}

function open(): Studio {
    const renderer = new WebGLRenderer({antialias: true, alpha: true, preserveDrawingBuffer: false});
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = NeutralToneMapping;
    renderer.shadowMap.enabled = true;
    const scene = new Scene();
    const sky = new SkyLight();
    sky.set(50, new Vector3(0, 1, 0));
    scene.environment = sky.environment(renderer);
    scene.environmentIntensity = 0.42;
    const lamp = (color: string, power: number, direction: Vector3, size: number, soft: number): Lamp => {
        const light = new DirectionalLight(color, power);
        light.castShadow = true;
        light.shadow.mapSize.set(size, size);
        light.shadow.bias = -0.0006;
        light.shadow.radius = soft;
        scene.add(light, light.target);
        return {light, direction: direction.normalize()};
    };
    const lamps = [lamp('#fff6ea', 1.55, new Vector3(-0.35, 1, 0.95), 1024, 3), ...AROUND.map(([x, y, z, power]) => lamp('#f6f8ff', power * 2.1, new Vector3(x, y, z), 512, 6))];
    const ground = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({color: '#0c0d10', alphaMap: softPatch(), transparent: true, opacity: 0.42, depthWrite: false, toneMapped: false}));
    ground.renderOrder = -1;
    scene.add(ground);
    let waiting: (() => void)[] = [];
    const materials: MaterialLibrary = new MaterialLibrary(() => {
        if (materials.busy) return;
        for (const go of waiting.splice(0)) go();
    }, 128);
    materials.small = true;
    const idle = () => (materials.busy ? new Promise<void>(go => {
        waiting.push(go);
        // a material that never arrives costs its pattern, not the picture
        setTimeout(go, 4000);
    }) : Promise.resolve());
    return {renderer, scene, camera: new PerspectiveCamera(22, 1, 0.05, 200), lamps, ground, materials, idle};
}

/** A square picture (object URL of a PNG with a clear background), `pixels` wide; null for an unknown type. */
export function renderThumbnail(typeId: string, pixels = 160, options: ThumbnailOptions = {}): Promise<string | null> {
    const key = JSON.stringify([typeId, pixels, options, typeId.startsWith('asset:') || itemType(typeId)?.fresh ? catalogVersion() : 0]);
    let p = done.get(key);
    if (!p) {
        p = queue.then(() => draw(typeId, pixels, options)).catch(e => {
            console.error('thumbnail', typeId, e);
            return null;
        });
        queue = p;
        void p.then(closeSoon);
        done.set(key, p);
    }
    return p;
}

async function draw(typeId: string, pixels: number, o: ThumbnailOptions): Promise<string | null> {
    // a car's shape may still have to be fetched
    await itemType(typeId)?.load?.();
    const type = itemType(typeId);
    // of a model that is not read yet there is nothing to see
    if (!type || type.pending) return null;
    clearTimeout(closing);
    // let the page breathe between two pictures
    await new Promise(go => setTimeout(go, 0));
    const {renderer, scene, camera, lamps, ground, materials, idle} = (studio ??= open());
    const fresh = freshOf(type), usual = resolveParams(type, fresh.params), params = resolveParams(type, o.params ?? {...fresh.params, ...type.shown});
    // what it is shown with may be another shape: on a wall what usually hangs from the ceiling
    const size = o.size ?? (o.params || !type.shown ? fresh.size : reshaped(type, fresh.size, usual, params).size), slots = slotsOf(type, params), group = new Group();
    materials.begin();
    for (const part of type.build(size, params)) {
        const finish = o.finishes?.[part.slot] ?? slots.find(s => s.id === part.slot)?.finish ?? part.finish ?? {material: 'paint'};
        const pose = part.motion ? poseOf({mesh: part.mesh, motion: part.motion, state: part.state ?? 0, node: {position: part.pivot ?? [0, 0, 0], rotationY: 0}} as Part) : null;
        const grown = part.plant && plantForm(part.plant.choice, 'near').find(x => x.slot === part.plant!.slot), leaves = grown?.sheet;
        const m = new Mesh(grown ? unitGeometry(grown.mesh, part.plant!.choice) : geometryOf(pose?.mesh ?? part.mesh), materials.get(finish, leaves ? {sheet: true} : {
            ...(part.glass ? {glass: true} : {}), ...(part.doubleSided ? {doubleSided: true} : {}), ...(part.glow && type.light ? {glow: {color: '#fff1d6', power: 0.8}, ...(part.bulbs ? {bulbs: part.bulbs} : {})} : {}),
            ...(part.gleam ? {gleam: {...part.gleam, color: '#ffc06a', power: 0.8}} : {}),
        }));
        m.castShadow = m.receiveShadow = !part.glass && !part.glow;
        if (grown) m.scale.set(size.w, size.h, size.d);
        if (pose) {
            m.rotation.order = 'YXZ';
            m.rotation.set(pose.rotationX, pose.rotationY, 0);
            m.position.set(...pose.position);
        }
        group.add(m);
    }
    materials.end();
    await idle();
    scene.add(group);
    const box = new Box3().setFromObject(group), c = box.getCenter(new Vector3()), r = Math.max(0.02, box.getSize(new Vector3()).length() / 2);
    for (const {light, direction} of lamps) {
        light.target.position.copy(c);
        light.position.copy(c).addScaledVector(direction, 4 * r);
        light.shadow.normalBias = 0.008 * r;
        const s = light.shadow.camera;
        s.left = s.bottom = -r * 1.05;
        s.right = s.top = r * 1.05;
        s.near = r;
        s.far = 8 * r;
        s.updateProjectionMatrix();
    }
    // the shade reaches a little further than the piece, on a wall also below it
    const wall = type.mount === 'wall';
    ground.visible = type.mount !== 'ceiling';
    ground.rotation.x = wall ? 0 : -Math.PI / 2;
    ground.position.set(c.x, wall ? c.y : box.min.y - 0.001 * r, wall ? box.min.z - 0.001 * r : c.z);
    // a crown is far above the ground
    const span = box.getSize(new Vector3()).multiplyScalar(type.category === 'plants' ? 0.55 : 1), rim = 0.16 * r;
    ground.scale.set(span.x + 2 * rim, (wall ? span.y : span.z) + 2 * rim, 1);
    if (wall) ground.position.y -= rim * 0.5;
    // from the front, a little from the side and above; as close as the piece allows
    const dir = new Vector3(0.55, 0.42, 1).normalize();
    camera.position.copy(c).addScaledVector(dir, 10 * r);
    camera.lookAt(c);
    camera.updateMatrixWorld();
    const v = new Vector3(), tan = Math.tan((camera.fov * Math.PI) / 360);
    const corners = Array.from({length: 8}, (_, i) => new Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
    let d = r;
    for (const q of corners) {
        v.copy(q).applyMatrix4(camera.matrixWorldInverse);
        d = Math.max(d, Math.max(Math.abs(v.x), Math.abs(v.y)) / tan / 0.93 + v.z + 10 * r);
    }
    camera.position.copy(c).addScaledVector(dir, d);
    camera.near = Math.max(0.01, d - 2 * r);
    camera.far = d + 2 * r;
    camera.updateProjectionMatrix();
    renderer.setSize(pixels, pixels, false);
    renderer.render(scene, camera);
    const blob = await new Promise<Blob | null>(go => renderer.domElement.toBlob(go));
    scene.remove(group);
    for (const m of group.children) (m as Mesh).geometry.dispose();
    return blob ? URL.createObjectURL(blob) : null;
}
