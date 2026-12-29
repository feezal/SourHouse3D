// Contact sheet of the materials, to judge them: flat (one repeat outlined, black bar = 1 m) and lying in the light, seen from
// the eye of somebody standing there.
//   materials.html?m=parquet            every preset of one material (comma separated list; default: all materials without presets)
//   materials.html?each=brick.bond,rug.motif   every option of a parameter
//   &presets=1  &ppm=256  &size=300  &metres=3 (width of the flat picture)  &view=floor|roof|wall  &color=%23aabbcc  &p={"width":0.1}
import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {allMaterials, finishLook, materialDef} from '../src/materials/index.ts';
import type {Raster} from '../src/materials/types.ts';
import type {Finish} from '../src/model/types.ts';

const q = new URLSearchParams(location.search), size = Number(q.get('size') ?? 300), ppm = Number(q.get('ppm') ?? 256), flatWidth = Number(q.get('metres') ?? 3);
const list: {label: string; finish: Finish}[] = [];
for (const pair of q.get('each')?.split(',') ?? []) {
    const [id = '', param] = pair.split('.'), spec = materialDef(id).params?.find(p => p.id === param);
    if (spec?.type === 'select') for (const o of spec.options) list.push({label: `${pair} = ${o.label.de}`, finish: {material: id, params: {[spec.id]: o.value}}});
}
const wanted = q.has('each') ? [] : q.get('m')?.split(',') ?? allMaterials().filter(m => m.paint).map(m => m.id);
for (const id of wanted) {
    const def = materialDef(id), color = q.get('color');
    const params = q.get('p') ? JSON.parse(q.get('p')!) as Finish['params'] : undefined;
    if (def.presets && (q.get('m') || q.get('presets')) && !params) for (const p of def.presets) list.push({label: `${id} / ${p.name.de}`, finish: {material: id, ...(p.color ? {color: p.color} : {}), ...(p.params ? {params: p.params} : {})}});
    else list.push({label: `${id} — ${def.name.de}`, finish: {material: id, ...(color ? {color} : {}), ...(params ? {params} : {})}});
}

const renderer = new THREE.WebGLRenderer({antialias: true, preserveDrawingBuffer: true});
renderer.setSize(size * 1.5, size);
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#cfd8de');
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;
const sun = new THREE.DirectionalLight('#fff3e0', 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, {left: -6, right: 6, top: 6, bottom: -6});
scene.add(sun);
const camera = new THREE.PerspectiveCamera(45, 1.5, 0.05, 80);
const marker = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1, 0.06), new THREE.MeshStandardMaterial({color: '#ffffff'}));
marker.castShadow = true;
scene.add(marker);

function normals(r: Raster, relief: number): Uint8Array {
    const {width: w, height: h} = r, z = r.height8!, out = new Uint8Array(w * h * 4);
    const kx = relief / 255 / (r.metres[0] / w) / 2, ky = relief / 255 / (r.metres[1] / h) / 2;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const dx = (z[y * w + ((x + 1) % w)]! - z[y * w + ((x + w - 1) % w)]!) * kx, dy = (z[((y + h - 1) % h) * w + x]! - z[((y + 1) % h) * w + x]!) * ky;
            const l = 127.5 / Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
            out.set([127.5 - dx * l, 127.5 - dy * l, 127.5 + l, 255], i);
        }
    }
    return out;
}
function tex(data: Uint8Array, r: Raster, srgb: boolean, m: number): THREE.DataTexture {
    const t = new THREE.DataTexture(data as Uint8Array<ArrayBuffer>, r.width, r.height);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.flipY = true;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.repeat.set(m / r.metres[0], m / r.metres[1]);
    t.needsUpdate = true;
    return t;
}

const grid = document.querySelector<HTMLElement>('#grid')!;
grid.style.gridTemplateColumns = `repeat(auto-fill, ${size * 2.5}px)`;
const times: Record<string, number> = {};
for (const {label, finish} of list) {
    const def = materialDef(finish.material), look = finishLook(finish), t0 = performance.now();
    if (!def.paint) continue;
    def.paint(finish, ppm);
    const t1 = performance.now(), r = def.paint(finish, ppm), ms = performance.now() - t1;
    times[label] = Math.round(ms);
    const cellEl = document.createElement('div');
    cellEl.className = 'cell';
    const pics = document.createElement('div');
    pics.className = 'pics';
    // flat, at true scale
    const src = document.createElement('canvas');
    src.width = r.width;
    src.height = r.height;
    src.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(r.color), r.width, r.height), 0, 0);
    const flat = document.createElement('canvas');
    flat.width = flat.height = size;
    const g = flat.getContext('2d')!, k = size / flatWidth, w = r.metres[0] * k, h = r.metres[1] * k;
    g.imageSmoothingQuality = 'high';
    for (let y = 0; y < size; y += h) for (let x = 0; x < size; x += w) g.drawImage(src, x, y, w + 0.5, h + 0.5);
    if (!q.has('clean')) {
        g.strokeStyle = 'rgba(255,0,120,0.5)';
        g.strokeRect(-1, -1, w + 1, h + 1);
        g.fillStyle = '#000';
        g.fillRect(8, size - 12, k, 4);
    }
    // in the light
    const roof = def.uses[0] === 'roof', wall = !roof && ['wall', 'facade'].includes(def.uses[0]!), view = q.get('view') ?? (roof ? 'roof' : wall ? 'wall' : 'floor');
    const m = view === 'floor' ? 24 : 12;
    const mat = new THREE.MeshStandardMaterial({
        map: tex(new Uint8Array(r.color), r, true, m), metalness: look.metalness, roughness: 1, opacity: look.opacity, transparent: look.opacity < 1,
        ...(look.relief && r.height8 ? {normalMap: tex(normals(r, look.relief), r, false, m)} : {}),
    });
    if (r.roughness8) {
        const o = new Uint8Array(r.width * r.height * 4);
        for (let i = 0; i < r.roughness8.length; i++) o.set([255, r.roughness8[i]!, 255, 255], i * 4);
        mat.roughnessMap = tex(o, r, false, m);
    }
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(m, m), mat);
    plane.receiveShadow = true;
    scene.add(plane);
    if (view === 'floor') {
        plane.rotation.x = -Math.PI / 2;
        camera.position.set(0.4, 1.6, 2.6);
        camera.lookAt(0.2, 0.2, -0.6);
        marker.position.set(-0.9, 0.5, -0.4);
        sun.position.set(-5, 6, -3);
    } else if (view === 'roof') {
        plane.rotation.x = -Math.PI / 2 + THREE.MathUtils.degToRad(38);
        camera.position.set(1.8, 0.9, 5.4);
        camera.lookAt(0, 0.4, 0);
        marker.position.set(-1, 0.4, 0.3);
        sun.position.set(-5, 7, 3);
    } else {
        camera.position.set(1.6, 0.2, 2.9);
        camera.lookAt(0.1, 0, 0);
        marker.position.set(-0.9, 0, 0.1);
        sun.position.set(-5, 5, 3.2);
    }
    renderer.render(scene, camera);
    const lit = document.createElement('canvas');
    lit.width = size * 1.5;
    lit.height = size;
    lit.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
    scene.remove(plane);
    pics.append(flat, lit);
    const p = document.createElement('p');
    p.textContent = `${label} · ${r.metres.map(v => v.toFixed(2)).join(' × ')} m · ${r.width} × ${r.height} · ${ms.toFixed(0)} ms (first ${(t1 - t0).toFixed(0)})`;
    cellEl.append(pics, p);
    grid.append(cellEl);
}
Object.assign(window, {times, ready: true});
