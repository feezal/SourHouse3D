// The house's shell as the builders make it, for looking at walls, rooms and roofs (development only, not in the build).
//   /walls.html?house=hip|gable|flat|nasty     a test house (dev/houses.ts)
//   &yaw=35&pitch=30&dist=22&at=4.5,1.5,3.5    the camera: degrees round the target, metres away
//   &only=wall,wall-top,floor                  only these roles;  &not=roof,roof-lining
//   &level=1                                   only this storey (index)
//   &wire=1                                    triangle edges;  &back=1 paints back faces red (holes in the shell show)
//   &plain=1                                   one colour per role instead of the finishes' colours
import * as THREE from 'three';
import {HouseBuilder} from '../src/build/house.ts';
import {finishLook} from '../src/materials/index.ts';
import {houses} from './houses.ts';

const q = new URLSearchParams(location.search);
const doc = (houses[q.get('house') ?? 'hip'] ?? houses['hip']!)();
const model = new HouseBuilder().build(doc);
const only = (q.get('only') ?? '').split(',').filter(Boolean), not = (q.get('not') ?? '').split(',').filter(Boolean);
const level = q.get('level');

const renderer = new THREE.WebGLRenderer({antialias: true, preserveDrawingBuffer: true});
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(-6, 12, -9);
scene.add(sun);

const ROLE: Record<string, number> = {
    'wall': 0xe9e4da, 'wall-top': 0x55555a, 'floor': 0xc79a63, 'ceiling': 0xf6f6f2, 'slab': 0x9a9892, 'roof': 0xa4503c, 'roof-lining': 0xd9c9a8, 'roof-trim': 0x6b4a3a,
};
let tris = 0, shown = 0;
for (const part of model.parts) {
    if (only.length && !only.includes(part.role)) continue;
    if (not.includes(part.role)) continue;
    if (level !== null && doc.levels[Number(level)]?.id !== part.levelId) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(part.mesh.positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(part.mesh.normals, 3));
    g.setIndex(new THREE.BufferAttribute(part.mesh.indices, 1));
    const color = q.get('plain') ? ROLE[part.role] ?? 0xbbbbbb : new THREE.Color(finishLook(part.finish).color);
    const glass = part.role === 'glass';
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({color, roughness: 0.9, transparent: glass, opacity: glass ? 0.3 : 1, side: part.doubleSided ? THREE.DoubleSide : THREE.FrontSide}));
    if (part.node) {
        mesh.position.set(...part.node.position);
        mesh.rotation.y = part.node.rotationY;
    }
    scene.add(mesh);
    if (q.get('back')) {
        const b = new THREE.Mesh(g, new THREE.MeshBasicMaterial({color: 0xff2030, side: THREE.BackSide}));
        b.position.copy(mesh.position);
        b.rotation.copy(mesh.rotation);
        scene.add(b);
    }
    if (q.get('wire')) {
        const w = new THREE.LineSegments(new THREE.WireframeGeometry(g), new THREE.LineBasicMaterial({color: 0x203040, transparent: true, opacity: 0.5}));
        w.position.copy(mesh.position);
        w.rotation.copy(mesh.rotation);
        scene.add(w);
    }
    tris += part.mesh.indices.length / 3;
    shown++;
}
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({color: 0x86a05c, roughness: 1}));
ground.rotation.x = -Math.PI / 2;
ground.position.y = doc.site.groundElevation;
if (!q.get('noground')) scene.add(ground);

const box = new THREE.Box3().setFromObject(scene.children.filter(c => c !== ground).reduce((g, c) => g.add(c.clone()), new THREE.Group()));
const at = q.get('at')?.split(',').map(Number) ?? box.getCenter(new THREE.Vector3()).toArray();
const yaw = Number(q.get('yaw') ?? 35) * Math.PI / 180, pitch = Number(q.get('pitch') ?? 28) * Math.PI / 180;
const dist = Number(q.get('dist') ?? box.getSize(new THREE.Vector3()).length() * 1.25);
const camera = new THREE.PerspectiveCamera(Number(q.get('fov') ?? 40), innerWidth / innerHeight, 0.05, 500);
camera.position.set(at[0]! + dist * Math.cos(pitch) * Math.sin(yaw), at[1]! + dist * Math.sin(pitch), at[2]! + dist * Math.cos(pitch) * Math.cos(yaw));
camera.lookAt(at[0]!, at[1]!, at[2]!);
renderer.render(scene, camera);
document.querySelector('#info')!.textContent = `${shown} parts, ${tris} triangles`;
document.body.dataset['ready'] = '1';
