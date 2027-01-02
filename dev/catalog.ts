// Contact sheet of the catalogue, for looking at one's own furniture (development only, not in the build).
//   /catalog.html?set=seating            a set's file name or a category; several with commas
//   &ids=sofa-3,sofa-2                   only these types
//   &sizes=1                             also the ready-made sizes
//   &limits=1                            also the smallest and the largest size
//   &params={"open":1}                   parameters for all of them
//   &addon=/x.json                      with an add-on set (docs/addon-sets.md)
//   &view=back|front|top|side            another view than 3/4 from the front; &yaw=30&pitch=20
//   &views=0/5,90/4,38/14              several views of each, as yaw/pitch
//   &same=1                              all at the scale of the largest, on one ground line
//   &fit=1                               framed by what is built, not by the size: coats hang down below their rack
//   &cols=5&cell=280                     the grid
import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {poseOf} from '../src/build/motion.ts';
import type {Part} from '../src/build/types.ts';
import {adoptLooks, allItemTypes, itemType, loadShapes, resolveParams, slotsOf} from '../src/catalog/index.ts';
import {looksOf} from '../src/io/addon-sets.ts';
import type {ItemSize, ItemType} from '../src/catalog/types.ts';
import {finishLook, materialDef} from '../src/materials/index.ts';
import {tx} from '../src/i18n/index.ts';
import type {Finish} from '../src/model/types.ts';

const q = new URLSearchParams(location.search);
if (q.get('addon')) adoptLooks(looksOf([await (await fetch(q.get('addon')!)).json()]));
const sets = import.meta.glob<Record<string, ItemType[]>>('../src/catalog/sets/*.ts', {eager: true});
const wanted = (q.get('set') ?? '').split(',').filter(Boolean);
const ids = (q.get('ids') ?? '').split(',').filter(Boolean);
let types = wanted.flatMap(s => sets[`../src/catalog/sets/${s}.ts`]?.[s] ?? allItemTypes().filter(x => x.category === s));
if (ids.length) types = ids.map(id => itemType(id)).filter(x => x !== undefined);
else if (!wanted.length) types = allItemTypes();
// cars are blocks until their shapes have been fetched
if (await loadShapes(types.map(x => x.id))) types = types.map(x => itemType(x.id) ?? x);
const given = JSON.parse(q.get('params') ?? '{}') as Record<string, number | string | boolean>;

interface Entry { type: ItemType; size: ItemSize; params: Record<string, number | string | boolean>; label: string }
const entries: Entry[] = types.flatMap(type => [
    {type, size: type.size, params: resolveParams(type, given), label: type.name.de},
    ...(q.get('limits') ? [['min', type.min] as const, ['max', type.max] as const].map(([l, s]) => ({type, size: {...type.size, ...s}, params: resolveParams(type, given), label: `${type.name.de} · ${l}`})) : []),
    ...(q.get('sizes') ? (type.sizes ?? []).map(s => ({type, size: s.size, params: resolveParams(type, {...s.params, ...given}), label: `${type.name.de} · ${tx(s.label)}`})) : []),
]);

const cell = Number(q.get('cell') ?? 280), cols = Number(q.get('cols') ?? 5);
const [vw, vh] = [cell, Math.round(cell * 0.82)];
const grid = document.querySelector<HTMLElement>('#grid')!;
grid.style.gridTemplateColumns = `repeat(${cols}, ${cell}px)`;

const renderer = new THREE.WebGLRenderer({antialias: true, preserveDrawingBuffer: true});
renderer.setPixelRatio(1);
renderer.setSize(vw, vh);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.85;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

const cache = new Map<string, THREE.Material>();
function material(f: Finish, flags: {glass?: boolean; glow?: boolean; doubleSided?: boolean}): THREE.Material {
    const key = JSON.stringify([f, flags]);
    const old = cache.get(key);
    if (old) return old;
    const def = materialDef(f.material), look = finishLook(f);
    const color = new THREE.Color(look.color);
    const basic = {color, roughness: look.roughness, metalness: look.metalness, side: flags.doubleSided ? THREE.DoubleSide : THREE.FrontSide};
    const m = look.coat ? new THREE.MeshPhysicalMaterial({...basic, clearcoat: look.coat, clearcoatRoughness: 0.1}) : new THREE.MeshStandardMaterial(basic);
    const opacity = flags.glass && look.opacity === 1 ? 0.3 : look.opacity;
    if (opacity < 1) Object.assign(m, {transparent: true, opacity, depthWrite: false, roughness: 0.05});
    if (flags.glow) Object.assign(m, {emissive: color, emissiveIntensity: 0.9});
    const r = def.paint?.(f, 512);
    if (r) {
        const tex = (data: Uint8ClampedArray, srgb: boolean) => {
            const t = new THREE.DataTexture(new Uint8Array(data), r.width, r.height);
            t.wrapS = t.wrapT = THREE.RepeatWrapping;
            t.repeat.set(1 / r.metres[0], 1 / r.metres[1]);
            t.rotation = -(f.rotation ?? 0) * Math.PI / 180;
            t.magFilter = THREE.LinearFilter;
            t.minFilter = THREE.LinearMipmapLinearFilter;
            t.generateMipmaps = true;
            t.anisotropy = 8;
            if (srgb) t.colorSpace = THREE.SRGBColorSpace;
            t.needsUpdate = true;
            return t;
        };
        m.map = tex(r.color, true);
        m.color.set('#fff');
        if (r.height8 && def.relief) {
            const g = new Uint8ClampedArray(r.width * r.height * 4);
            r.height8.forEach((v, i) => g.set([v, v, v, 255], i * 4));
            m.bumpMap = tex(g, false);
            m.bumpScale = def.relief * 200;
        }
    }
    cache.set(key, m);
    return m;
}

const views: Record<string, [number, number]> = {front: [0, 8], back: [155, 25], side: [90, 8], top: [0, 88], '34': [32, 22]};
const [yaw0, pitch0] = views[q.get('view') ?? '34'] ?? views['34']!;
const angles = (q.get('views') ?? `${q.get('yaw') ?? yaw0}/${q.get('pitch') ?? pitch0}`).split(',').map(v => v.split('/').map(a => Number(a) * Math.PI / 180) as [number, number]);

// all at one scale, standing on one line: to compare them
const same = q.get('same') ? Math.max(...entries.map(e => Math.hypot(e.size.w, e.size.d, e.size.h) / 2)) : 0;
const NS = 'http://www.w3.org/2000/svg';
function symbol(e: Entry): SVGElement | undefined {
    const paths = e.type.symbol?.(e.size, e.params);
    if (!paths) return undefined;
    const s = document.createElementNS(NS, 'svg'), pad = Math.max(e.size.w, e.size.d) * 0.06;
    s.setAttribute('viewBox', `${-e.size.w / 2 - pad} ${-e.size.d / 2 - pad} ${e.size.w + 2 * pad} ${e.size.d + 2 * pad}`);
    for (const p of paths) {
        const x = document.createElementNS(NS, 'path');
        x.setAttribute('d', p.d);
        x.setAttribute('fill', p.style === 'body' ? '#e3dfd6' : p.style === 'soft' ? '#f3f1ec' : 'none');
        x.setAttribute('stroke', '#444');
        x.setAttribute('stroke-width', '1');
        x.setAttribute('vector-effect', 'non-scaling-stroke');
        if (p.style === 'dash' || p.style === 'wet') x.setAttribute('stroke-dasharray', '3 2');
        s.append(x);
    }
    return s;
}

for (const e of entries) for (const [yaw, pitch] of angles) {
    const div = document.createElement('div');
    div.className = 'cell';
    grid.append(div);
    const note = document.createElement('p');
    try {
        const scene = new THREE.Scene();
        scene.background = new THREE.Color('#e9e7e2');
        scene.environment = env;
        scene.environmentIntensity = 0.55;
        let triangles = 0;
        const t0 = performance.now();
        const parts = e.type.build(e.size, e.params);
        const ms = performance.now() - t0;
        for (const p of parts) {
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.BufferAttribute(p.mesh.positions, 3));
            g.setAttribute('normal', new THREE.BufferAttribute(p.mesh.normals, 3));
            g.setAttribute('uv', new THREE.BufferAttribute(p.mesh.uvs, 2));
            g.setIndex(new THREE.BufferAttribute(p.mesh.indices, 1));
            const pose = poseOf({mesh: p.mesh, motion: p.motion, state: p.state, node: {position: p.pivot ?? [0, 0, 0], rotationY: 0}} as Part);
            g.setAttribute('position', new THREE.BufferAttribute(pose.mesh.positions, 3));
            const mesh = new THREE.Mesh(g, material(slotsOf(e.type, e.params).find(s => s.id === p.slot)?.finish ?? p.finish ?? {material: 'paint', color: '#ff00ff'}, p));
            mesh.position.set(...pose.position);
            mesh.rotation.set(pose.rotationX, pose.rotationY, 0, 'YXZ');
            mesh.castShadow = !p.glass;
            mesh.receiveShadow = true;
            scene.add(mesh);
            triangles += p.mesh.indices.length / 3;
        }
        const {w, d, h} = e.size, big = Math.max(w, d, h), built = q.get('fit') ? new THREE.Box3().setFromObject(scene) : null;
        const radius = same || (built ? built.getSize(new THREE.Vector3()).length() / 2 : Math.hypot(w, d, h) / 2);
        const target = built ? built.getCenter(new THREE.Vector3()) : new THREE.Vector3(0, same ? same * 0.26 : h / 2, 0);
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(40 * big, 40 * big), new THREE.MeshStandardMaterial({color: '#d9d5cd', roughness: 1}));
        if (e.type.mount === 'wall') plane.position.set(0, h / 2, -d / 2 - 0.0005);
        else {
            plane.rotation.x = -Math.PI / 2;
            plane.position.y = e.type.mount === 'ceiling' ? Math.min(-big * 0.3, (built?.min.y ?? 0) - 0.3) : -0.0005;
        }
        plane.receiveShadow = true;
        scene.add(plane);
        const sun = new THREE.DirectionalLight('#fff4e4', 1.9);
        sun.position.set(-radius * 1.6, h / 2 + radius * 3, radius * 2.4);
        sun.target.position.copy(target);
        sun.castShadow = true;
        sun.shadow.mapSize.set(2048, 2048);
        Object.assign(sun.shadow.camera, {left: -radius * 1.6, right: radius * 1.6, top: radius * 1.6, bottom: -radius * 1.6, near: 0.01, far: radius * 9});
        sun.shadow.normalBias = radius * 0.008;
        sun.shadow.radius = 4;
        scene.add(sun, sun.target);
        const fov = 24, camera = new THREE.PerspectiveCamera(fov, vw / vh, radius * 0.05, radius * 60);
        const far = radius * 1.04 / Math.sin(fov * Math.PI / 360) * Number(q.get('zoom') ?? 0.92);
        camera.position.set(target.x + Math.sin(yaw) * Math.cos(pitch) * far, target.y + Math.sin(pitch) * far, target.z + Math.cos(yaw) * Math.cos(pitch) * far);
        camera.lookAt(target);
        renderer.render(scene, camera);
        const c = document.createElement('canvas');
        c.width = vw;
        c.height = vh;
        c.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
        div.append(c);
        const s = symbol(e);
        if (s) div.append(s);
        note.textContent = `${e.label} · ${Math.round(w * 100)}×${Math.round(d * 100)}×${Math.round(h * 100)} · ${triangles} △ ${ms.toFixed(0)} ms`;
        note.title = e.type.id;
        if (triangles > 10000) note.className = 'bad';
    } catch (err) {
        note.textContent = `${e.type.id}: ${String(err)}`;
        note.className = 'bad';
        console.error(e.type.id, err);
    }
    div.append(note);
}
document.body.dataset.ready = '1';
