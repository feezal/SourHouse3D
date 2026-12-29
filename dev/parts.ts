// Contact sheet of doors, windows, shutters and stairs (development only, not in the build).
//   /parts.html?cases=[{"type":"door","open":0.5,"yaw":30,"pitch":10,"wall":{"thickness":0.365}}]&cols=4&cell=360
//   a case is an opening (its fields, plus wall) or a stair {"stair":"half-winder", "rise":2.75, …its fields}; close, look: camera
import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {Opening, OpeningType, Pt, Stair, StairPreset, Wall} from '../src/model/types.ts';
import type {Part} from '../src/build/types.ts';
import {openingParts} from '../src/build/openings.ts';
import * as stairs from '../src/build/stairs.ts';
import {poseOf} from '../src/build/motion.ts';
import {openingDefaults, openingHole, wallAxisAt, wallAxisLength} from '../src/geom/openings.ts';
import {mirrorSegments, stairPreset} from '../src/geom/stairs.ts';
import {leftOf} from '../src/geom/vec.ts';
import {materialDef} from '../src/materials/index.ts';

interface Case { [k: string]: unknown; type?: OpeningType; stair?: StairPreset; wall?: Partial<Wall>; yaw?: number; pitch?: number; close?: number; look?: [number, number, number]; label?: string; mirror?: boolean; rise?: number }
const q = new URLSearchParams(location.search);
const cases = JSON.parse(q.get('cases') ?? '[]') as Case[], cell = Number(q.get('cell') ?? 360), cols = Number(q.get('cols') ?? 4);
const [vw, vh] = [cell, Math.round(cell * 0.9)];
const grid = document.querySelector<HTMLElement>('#grid')!;
grid.style.gridTemplateColumns = `repeat(${cols}, ${cell}px)`;
const renderer = new THREE.WebGLRenderer({antialias: true, preserveDrawingBuffer: true});
renderer.setSize(vw, vh);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

function meshOf(part: Part): THREE.Mesh {
    const pose = poseOf(part), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pose.mesh.positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(pose.mesh.normals, 3));
    g.setIndex(new THREE.BufferAttribute(pose.mesh.indices, 1));
    const def = materialDef(part.finish.material), glass = part.role === 'glass';
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
        color: part.finish.color ?? def.color, roughness: glass ? 0.05 : def.roughness, metalness: def.metalness ?? 0,
        ...(glass ? {transparent: true, opacity: part.finish.material === 'glass-frosted' ? 0.7 : 0.25, depthWrite: false} : {}),
    }));
    m.position.set(...pose.position);
    m.rotation.set(pose.rotationX, pose.rotationY, 0, 'YXZ');
    m.castShadow = !glass;
    m.receiveShadow = true;
    return m;
}
/** A piece of wall with the hole in it. */
function wallMesh(o: Opening, w: Wall): THREE.Mesh {
    const L = wallAxisLength(w), s = new THREE.Shape([[0, 0], [L, 0], [L, 2.5], [0, 2.5]].map(p => new THREE.Vector2(...p as [number, number])));
    s.holes.push(new THREE.Path(openingHole(o).map(p => new THREE.Vector2(p.x + o.pos, Math.max(p.y, 0.0005)))));
    const g = new THREE.ExtrudeGeometry(s, {depth: w.thickness, bevelEnabled: false});
    const a = g.attributes.position!;
    for (let i = 0; i < a.count; i++) {
        const f = wallAxisAt(w, a.getX(i)), n = leftOf(f.dir), v = a.getZ(i) - w.thickness / 2;
        a.setXYZ(i, f.p.x + n.x * v, a.getY(i), f.p.y + n.y * v);
    }
    g.computeVertexNormals();
    return new THREE.Mesh(g, new THREE.MeshStandardMaterial({color: '#e8e2d4', side: THREE.DoubleSide, roughness: 1}));
}
for (const c of cases) {
    const div = document.createElement('div'), note = document.createElement('p');
    div.className = 'cell';
    grid.append(div);
    const scene = new THREE.Scene(), t0 = performance.now();
    scene.background = new THREE.Color('#dfe5ea');
    scene.environment = env;
    scene.environmentIntensity = 0.5;
    let parts: Part[];
    if (c.stair) {
        const p = stairPreset(c.stair)!, rise = c.rise ?? 2.75, width = (c.width as number) ?? p.width, seg = p.segments(rise, width);
        const st: Stair = {id: 's', levelId: 'l', x: 0, y: 0, rotation: 0, preset: c.stair, segments: c.mirror ? mirrorSegments(seg) : seg, width, style: 'closed', railing: 'both', treads: {material: 'wood', color: '#c08a52'}, ...c as object};
        parts = stairs.stairParts(st, rise, {id: 'l', elevation: 0});
    } else {
        const w: Wall = {id: 'w', levelId: 'l', a: {x: 0, y: 0}, b: {x: 3, y: 0}, thickness: 0.115, ...c.wall};
        const o: Opening = {id: 'o', wallId: 'w', pos: wallAxisLength(w) / 2, ...openingDefaults(c.type!), ...c as object};
        parts = openingParts(o, w, {id: 'l', elevation: 0});
        const m = wallMesh(o, w);
        m.castShadow = m.receiveShadow = true;
        scene.add(m);
    }
    const ms = performance.now() - t0, body = new THREE.Group();
    for (const p of parts) body.add(meshOf(p));
    scene.add(body);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({color: '#b9b4a8', roughness: 1}));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    const box = new THREE.Box3().setFromObject(c.stair ? body : scene.children[0]!), mid = c.look ? new THREE.Vector3(...c.look) : box.getCenter(new THREE.Vector3());
    const yaw = (c.yaw ?? 30) * Math.PI / 180, pitch = (c.pitch ?? 12) * Math.PI / 180, r = (c.close ?? 1) * box.getSize(new THREE.Vector3()).length() * 1.15;
    const cam = new THREE.PerspectiveCamera(38, vw / vh, 0.02, 100);
    cam.position.set(mid.x + r * Math.sin(yaw) * Math.cos(pitch), Math.max(0.1, mid.y + r * Math.sin(pitch)), mid.z + r * Math.cos(yaw) * Math.cos(pitch));
    cam.lookAt(mid);
    const sun = new THREE.DirectionalLight('#fff4e0', 2.2);
    sun.position.set(cam.position.x + 3, 7, cam.position.z + (Math.cos(yaw) > 0 ? 1 : -1));
    sun.target.position.copy(mid);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, {left: -5, right: 5, top: 5, bottom: -5});
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.01;
    scene.add(sun, sun.target);
    renderer.render(scene, cam);
    const cv = document.createElement('canvas');
    [cv.width, cv.height] = [vw, vh];
    cv.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
    const tris = parts.reduce((a, p) => a + p.mesh.indices.length / 3, 0);
    note.textContent = `${c.label ?? c.type ?? c.stair} · ${parts.length} parts · ${tris} tris · ${ms.toFixed(0)} ms`;
    div.append(cv, note);
}
export type {Pt};
document.body.dataset.ready = '1';
