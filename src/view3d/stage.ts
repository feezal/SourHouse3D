// Everything around the house: renderer, sky, sun, ground.
import {
    Box3, CircleGeometry, Color, BufferAttribute, BufferGeometry, Path, DirectionalLight, DoubleSide, Mesh, MeshBasicMaterial, MeshStandardMaterial, NoToneMapping, OrthographicCamera, PCFShadowMap, PlaneGeometry, Scene,
    ShaderMaterial, Shape, ShapeGeometry, SRGBColorSpace, Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget, type Material, type Texture,
} from 'three';
import {groundMesh} from '../build/terrain.ts';
import type {Ground} from '../geom/terrain.ts';
import {DEFAULTS} from '../model/doc.ts';
import type {Pt, Site} from '../model/types.ts';
import type {Settings} from '../app/editor.ts';
import {LAWN} from './lawn.ts';
import type {MaterialLibrary} from './materials.ts';
import {treeLine} from './horizon.ts';
import type {Outside} from './glass-blocks.ts';
import {SkyLight, type Daylight} from './sky.ts';
import {sunDirection, sunPosition} from './sun.ts';
import {WEAK} from '../app/weak.ts';

const HORIZON = 900;
/** up to the horizon; the UVs are metres like everywhere */
function plain(): BufferGeometry {
    const g = new CircleGeometry(HORIZON, 96).rotateX(-Math.PI / 2), p = g.attributes.position!, uv = g.attributes.uv!;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getZ(i));
    return g;
}
/** The same with slopes in its middle: one body, so that no seam shows in the grass. */
function hilly(ground: Ground, flat: number): BufferGeometry {
    const m = groundMesh(ground), ring = new Shape(Array.from({length: 96}, (_, i) => new Vector2(Math.cos((i * Math.PI) / 48) * HORIZON, Math.sin((i * Math.PI) / 48) * HORIZON)));
    ring.holes.push(new Path(ground.outline.map(p => new Vector2(p.x, p.y))));
    const rest = new ShapeGeometry(ring).rotateX(Math.PI / 2), own = m.positions.length / 3, more = rest.attributes.position!, n = own + more.count;
    const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), uvs = new Float32Array(n * 2), indices: number[] = Array.from(m.indices);
    positions.set(m.positions);
    normals.set(m.normals);
    for (let i = 0; i < own; i++) positions[i * 3 + 1]! -= flat;
    for (let i = 0; i < more.count; i++) { positions.set([more.getX(i), 0, more.getZ(i)], (own + i) * 3); normals[(own + i) * 3 + 1] = 1; }
    for (let i = 0; i < n; i++) uvs.set([positions[i * 3]!, positions[i * 3 + 2]!], i * 2);
    const all = rest.index!;
    // turned over with the plan: seen from above they have to run the other way round
    for (let i = 0; i < all.count; i += 3) indices.push(own + all.getX(i), own + all.getX(i + 2), own + all.getX(i + 1));
    rest.dispose();
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(positions, 3));
    g.setAttribute('normal', new BufferAttribute(normals, 3));
    g.setAttribute('uv', new BufferAttribute(uvs, 2));
    g.setIndex(indices);
    return g;
}

export class Stage {
    readonly renderer: WebGLRenderer;
    readonly scene = new Scene();
    readonly sky = new SkyLight();
    readonly sun = new DirectionalLight('#ffffff', 3);
    readonly ground: Mesh;
    /** a piece of the sky as a light with a shadow: at rest it stands somewhere else in every frame, which adds up to a soft sky */
    readonly #skylight = new DirectionalLight('#ffffff', 0);
    #around: {whole: Texture; indoors?: Texture; rest: Map<number, Texture>} | null = null;
    #indoors = false;
    #placed = false;
    #centre = new Vector3();
    #radius = 10;
    /** metre squares on the floor one is drawing on */
    readonly grid = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new ShaderMaterial({
        transparent: true, depthWrite: false, side: DoubleSide,
        uniforms: {light: {value: 0}, ink: {value: new Color('#1d2b33')}, fine: {value: 0}, centre: {value: new Vector3()}, reach: {value: 20}},
        vertexShader: 'varying vec3 vP; void main() { vec4 p = modelMatrix * vec4(position, 1.0); vP = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
        fragmentShader: `uniform vec3 ink, centre; uniform float fine, reach, light; varying vec3 vP;
            float lines(vec2 p, float step) {
                vec2 q = p / step, w = fwidth(q);
                vec2 d = abs(fract(q - 0.5) - 0.5) / w;
                vec2 k = (1.0 - min(d, 1.0)) * clamp(1.0 - w * 2.5, 0.0, 1.0);
                return max(k.x, k.y);
            }
            void main() {
                float a = max(lines(vP.xz, 1.0) * 0.22, lines(vP.xz, 0.1) * 0.12 * fine);
                a *= 1.0 - smoothstep(0.35, 1.0, length(vP.xz - centre.xz) / reach);
                gl_FragColor = vec4(mix(ink, vec3(1.0), light), a);
            }`,
    }));
    /** trees far away; they stand on the lawn and go down with it */
    readonly #trees = treeLine();
    daylight: Daylight = this.sky.now;
    /** where cellars are: seen from above, white = no ground */
    #dug = new WebGLRenderTarget(1024, 1024, {depthBuffer: false});
    #digging = {uDug: {value: null as Texture | null}, uDugBox: {value: new Vector4(0, 0, 1, 1)}, /** middle and radius of what was built: beyond it the meadow begins */ uPlot: {value: new Vector3(0, 0, 14)}};
    #groundFrom: {material: Material; version: number} | null = null;
    #skyKey = '';
    #shadowSize = 0;

    constructor(canvas: HTMLCanvasElement) {
        const r = new WebGLRenderer({canvas, antialias: false, depth: false, powerPreference: 'high-performance'});
        this.renderer = r;
        r.outputColorSpace = SRGBColorSpace;
        // tone mapping is done in picture.ts
        r.toneMapping = NoToneMapping;
        // asking after every program for its errors makes the page wait for the card
        r.debug.checkShaderErrors = import.meta.env.DEV;
        r.shadowMap.enabled = true;
        r.shadowMap.type = PCFShadowMap;
        for (const l of [this.sun, this.#skylight]) {
            // the outlines are drawn on a layer of their own; a light that is missing there makes three.js look up every shader anew
            l.layers.enableAll();
            l.castShadow = true;
            l.shadow.autoUpdate = false;
            l.shadow.bias = -0.0002;
            l.shadow.normalBias = 0.02;
            l.shadow.radius = 2;
        }
        this.#skylight.shadow.mapSize.set(1024, 1024);
        this.#skylight.intensity = 0;
        // up to the horizon; the UVs are metres like everywhere
        this.ground = new Mesh(plain(), new MeshStandardMaterial());
        this.ground.receiveShadow = true;
        this.ground.name = 'ground';
        this.ground.renderOrder = -5;
        this.scene.add(this.sky.dome, this.sun, this.sun.target, this.#skylight, this.#skylight.target, this.ground, this.grid);
        this.ground.add(this.#trees);
        this.grid.visible = false;
        this.grid.raycast = () => {};
        this.grid.renderOrder = 5;
    }

    /** `at`: where the pointer is; `lawn`: on the empty lawn, before there is a house; true = something changed */
    showGrid(at: Vector3 | null, reach: number, pxPerM: number, lawn = false): boolean {
        const g = this.grid, was = g.visible;
        g.visible = !!at;
        if (!at) return was;
        const u = g.material.uniforms, y = at.y + 0.006;
        const turned = u.light!.value !== +lawn;
        u.light!.value = +lawn;
        const moved = !was || turned || g.position.y !== y || (u.centre!.value as Vector3).distanceToSquared(at) > 1e-6;
        g.position.set(at.x, y, at.z);
        g.scale.setScalar(2.2 * reach);
        (u.centre!.value as Vector3).copy(at);
        u.reach!.value = reach;
        u.fine!.value = Math.min(1, Math.max(0, (pxPerM - 90) / 120));
        return moved;
    }

    setQuality(q: Settings['quality']): void {
        const size = Math.min({low: 1024, medium: 2048, high: 4096}[q], WEAK ? 2048 : 4096);
        if (size === this.#shadowSize) return;
        this.#shadowSize = size;
        this.sun.shadow.mapSize.set(size, size);
        this.sun.shadow.map?.dispose();
        this.sun.shadow.map = null;
        this.sun.shadow.needsUpdate = true;
    }

    /** Sun and sky for a place and time; true when it is another light than before. */
    setTime(site: Site, day: number, time: number, materials: MaterialLibrary): boolean {
        this.dressGround(site, materials);
        const key = [site.north, site.latitude, site.longitude, day, time].join('|');
        if (key === this.#skyKey) return false;
        this.#skyKey = key;
        const s = sunPosition(day, time, site.latitude, site.longitude);
        const d = this.sky.set(s.elevation, new Vector3(...sunDirection(s, site.north)));
        this.daylight = d;
        this.#trees.material.uniforms.color!.value.set('#4a6144').multiplyScalar(Math.max(0.06, 1 - d.dark)).lerp(d.horizon, 0.5);
        this.sun.color.copy(d.color);
        this.sun.intensity = d.power * Math.PI;
        this.scene.userData.outside = {...this.sky.tones, sun: d.direction, light: d.color.clone().multiplyScalar(d.power)} satisfies Outside;
        this.sky.forget();
        this.#around = {whole: this.sky.environment(this.renderer), rest: new Map()};
        this.scene.environment = this.#surroundings();
        return true;
    }

    /** The lawn: the finish as everywhere, but broken up from afar so that its repeat does not show, and dug away where a cellar is. */
    dressGround(site: Site, materials: MaterialLibrary): void {
        const from = materials.get(site.ground);
        if (this.#groundFrom?.material === from && this.#groundFrom.version === from.version) return;
        this.#groundFrom = {material: from, version: from.version};
        (this.ground.material as Material).dispose();
        const m = from.clone();
        m.transparent = true;
        const painted = !!m.map, lawn = site.ground.material === DEFAULTS.ground.material;
        m.onBeforeCompile = shader => {
            Object.assign(shader.uniforms, this.#digging);
            shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGround;\nvarying float vWorld;')
                .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position.xz;\nvWorld = (modelMatrix * vec4(position, 1.0)).y;');
            shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
                varying vec2 vGround;
                varying float vWorld;
                uniform sampler2D uDug;
                uniform vec4 uDugBox;
                uniform vec3 uPlot;
                ${LAWN}
                float gHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
                float gNoise(vec2 p) {
                    vec2 i = floor(p), f = fract(p);
                    f = f * f * (3.0 - 2.0 * f);
                    return mix(mix(gHash(i), gHash(i + vec2(1, 0)), f.x), mix(gHash(i + vec2(0, 1)), gHash(i + vec2(1, 1)), f.x), f.y);
                }`)
                .replace('#include <map_fragment>', `
                vec2 dug = (vGround - uDugBox.xy) / uDugBox.zw;
                if (uDugBox.z > 0.0 && all(greaterThan(dug, vec2(0.0))) && all(lessThan(dug, vec2(1.0))) && texture2D(uDug, dug).r > 0.5) discard;
                // how far out in the open, and how far from the eye
                float wild = smoothstep(uPlot.z, uPlot.z * 1.9 + 6.0, length(vGround - uPlot.xy)), far = smoothstep(6.0, 40.0, length(vViewPosition));
                ${painted ? `
                // a second layer, turned and bigger, hides the repeat of the first
                vec3 t1 = texture2D(map, vMapUv).rgb, t2 = texture2D(map, mat2(0.36, 0.23, -0.23, 0.36) * vMapUv + 0.37).rgb;
                vec3 ground = mix(t1, t2, 0.35 + 0.3 * far);
                ${lawn ? `
                // nobody mows out there: no blades, only the colour
                vec3 even = texture2D(map, vMapUv, 12.0).rgb;
                ground = mix(ground, even, max(0.85 * wild, 0.45 * far));` : ''}
                diffuseColor.rgb *= ground;` : ''}
                ${lawn ? `
                diffuseColor.rgb = lawn(diffuseColor.rgb) * mix(vec3(1.0), vec3(0.93, 0.92, 0.97), wild);` : ''}
                // big and soft, so that no eye finds a pattern in it
                float patches = gNoise(vGround * 0.066) * 0.65 + gNoise(vGround * 0.021 + 9.0) * 0.35;
                diffuseColor.rgb *= 0.92 + 0.16 * patches * mix(0.5, 1.0, wild) + 0.04 * (1.0 - wild);
                diffuseColor.r *= 0.97 + 0.08 * wild * gNoise(vGround * 0.04 + 4.0);
                // into the haze: by the distance, and by how low one looks, or the lawn would end in a line at the height of the eye
                float d = length(vViewPosition), low = max(cameraPosition.y - vWorld, 0.0) / d;
                float haze = 0.4 * (1.0 - smoothstep(0.010, 0.05, low)) * smoothstep(30.0, 110.0, d);
                // a slope one looks up at is no horizon
                diffuseColor.a = (1.0 - haze) * max(smoothstep(0.0, 0.012, low), 1.0 - smoothstep(25.0, 90.0, d)) * (1.0 - smoothstep(120.0, 760.0, d));`);
        };
        m.customProgramCacheKey = () => `ground${painted}${lawn}`;
        this.ground.material = m;
    }
    /** kept: a material made anew has its shader compiled anew, at every step of a drag */
    readonly #white = new MeshBasicMaterial({color: 0xffffff, side: DoubleSide, fog: false});
    #shape: {ground: Ground | null; flat: number} = {ground: null, flat: 0};
    /** The ground as it lies, with its slopes; null: flat. True when it is another one now. */
    shape(ground: Ground | null, flat: number): boolean {
        if (ground === this.#shape.ground && (!ground || flat === this.#shape.flat)) return false;
        this.#shape = {ground, flat};
        this.ground.geometry.dispose();
        this.ground.geometry = ground ? hilly(ground, flat) : plain();
        return true;
    }
    /** Takes the ground away over cellars and in pools. */
    dig(meshes: readonly Mesh[], holes: readonly Pt[][] = []): void {
        const box = new Box3(), u = this.#digging;
        const pits = holes.map(h => new ShapeGeometry(new Shape(h.map(p => new Vector2(p.x, p.y)))).rotateX(Math.PI / 2));
        for (const g of pits) box.union(new Box3().setFromBufferAttribute(g.attributes.position as BufferAttribute));
        for (const m of meshes) box.expandByObject(m);
        if (box.isEmpty()) {
            u.uDugBox.value.set(0, 0, 0, 0);
            return;
        }
        const pad = 0.05, w = box.max.x - box.min.x + 2 * pad, d = box.max.z - box.min.z + 2 * pad;
        const cam = new OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 0.1, 1000);
        cam.position.set((box.min.x + box.max.x) / 2, box.max.y + 1, (box.min.z + box.max.z) / 2);
        cam.up.set(0, 0, -1);
        cam.lookAt(cam.position.x, 0, cam.position.z);
        const scene = new Scene();
        for (const m of meshes) {
            const c = new Mesh(m.geometry, this.#white);
            c.matrixAutoUpdate = false;
            c.matrix.copy(m.matrixWorld);
            scene.add(c);
        }
        for (const g of pits) {
            const c = new Mesh(g, this.#white);
            c.position.y = box.max.y + 0.5;
            scene.add(c);
        }
        const r = this.renderer;
        r.setRenderTarget(this.#dug);
        r.setClearColor(0x000000, 1);
        r.render(scene, cam);
        r.setRenderTarget(null);
        for (const g of pits) g.dispose();
        // the picture's top is -z
        u.uDug.value = this.#dug.texture;
        u.uDugBox.value.set(cam.position.x - w / 2, cam.position.z + d / 2, w, -d);
    }

    /** The shadow map covers the house and what is near it, no more: that keeps shadows sharp. */
    fitSun(box: Box3): void {
        this.#radius = box.isEmpty() ? 10 : Math.max(5, Math.min(45, box.getSize(new Vector3()).length() / 2 + 0.6));
        if (box.isEmpty()) this.#centre.set(0, 0, 0);
        else box.getCenter(this.#centre);
        this.#digging.uPlot.value.set(this.#centre.x, this.#centre.z, Math.max(14, this.#radius));
        this.#trees.position.set(this.#centre.x, 0, this.#centre.z);
        this.live();
    }
    #aim(l: DirectionalLight, dir: Vector3): void {
        const r = this.#radius, s = l.shadow.camera;
        s.left = s.bottom = -r;
        s.right = s.top = r;
        s.near = 0.5;
        s.far = 4 * r + 1;
        s.updateProjectionMatrix();
        l.target.position.copy(this.#centre);
        l.position.copy(this.#centre).addScaledVector(dir, 2 * r);
        l.updateMatrixWorld();
        l.target.updateMatrixWorld();
        l.shadow.needsUpdate = true;
    }
    /** Lets the lawn down to the storey in hand when that is a cellar; true while it moves. */
    sink(elevation: number, dt: number, still: boolean): boolean {
        const p = this.ground.position, goal = elevation - 0.002;
        if (p.y === goal) return false;
        p.y += (goal - p.y) * (still || !this.#placed ? 1 : 1 - Math.exp(-dt / 0.09));
        if (Math.abs(goal - p.y) < 0.004) p.y = goal;
        this.#placed = true;
        return true;
    }
    /** For a frame that stands alone. */
    live(): void {
        this.#aim(this.sun, this.daylight.direction);
        this.#skylight.intensity = 0;
        this.scene.environment = this.#surroundings();
    }
    /** In a room the light comes through the windows, not from all around. */
    set indoors(on: boolean) {
        if (on === this.#indoors) return;
        this.#indoors = on;
        this.live();
    }
    #surroundings(): Texture | null {
        const a = this.#around;
        if (!a) return null;
        const {r, g, b} = this.daylight.skyColor;
        this.scene.userData.around = Math.min(1, (r + g + b) / 3 * (this.#indoors ? 0.75 : 1.4));
        return this.#indoors ? a.indoors ??= this.sky.indoors(this.renderer) : a.whole;
    }
    /** For frame `i` of the picture at rest: another spot on the sun's disc, another piece of the sky. `share`: of the ambient light. */
    refine(i: number, share: number): void {
        const d = this.daylight.direction, u = halton(i, 2), v = halton(i, 3) * 2 * Math.PI;
        const side = new Vector3(d.z, 0, -d.x).normalize(), up = new Vector3().crossVectors(d, side);
        const r = Math.sqrt(u) * 0.016;
        this.#aim(this.sun, d.clone().addScaledVector(side, Math.cos(v) * r).addScaledVector(up, Math.sin(v) * r).normalize());
        if (share <= 0 || this.#indoors) return;
        const a = halton(i, 5), b = halton(i, 7) * 2 * Math.PI, s = Math.sqrt(a) * 0.985;
        this.#aim(this.#skylight, new Vector3(s * Math.cos(b), Math.sqrt(1 - s * s), s * Math.sin(b)));
        this.#skylight.color.copy(this.daylight.skyColor);
        this.#skylight.intensity = share * Math.PI;
        // the light from all around gives up that share of its sky
        const rest = this.#around!.rest;
        if (!rest.has(share)) rest.set(share, this.sky.environment(this.renderer, 1 - share));
        this.scene.environment = rest.get(share)!;
    }
    /** The graphics card has forgotten everything: the next `setTime` makes the light again. */
    reload(): void {
        this.sky.reload();
        this.#skyKey = '';
    }
    /** Nobody looks: the shadows are thrown anew for the next picture. */
    rest(): void {
        for (const l of [this.sun, this.#skylight]) {
            l.shadow.map?.dispose();
            l.shadow.map = null;
            l.shadow.needsUpdate = true;
        }
    }
    dispose(): void {
        this.sky.dispose();
        this.#white.dispose();
        this.#dug.dispose();
        this.#trees.geometry.dispose();
        this.#trees.material.dispose();
        this.ground.geometry.dispose();
        this.sun.dispose();
        this.renderer.dispose();
    }
}

/** evenly spread numbers in 0…1 */
export function halton(i: number, base: number): number {
    let f = 1, r = 0;
    for (let n = i + 1; n > 0; n = Math.floor(n / base)) {
        f /= base;
        r += f * (n % base);
    }
    return r;
}
