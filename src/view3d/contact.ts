// What stands on the floor takes light away from it: a soft shade under and around the furniture of one storey. The furniture is looked
// at from below, near things count more than high ones, and the picture is blurred. Made only when nothing moves.
import {
    HalfFloatType, LinearFilter, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, RedFormat, Scene, ShaderMaterial, Vector2, Vector4, WebGLRenderTarget, Box3, type WebGLRenderer,
} from 'three';
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js';

/** metres a pixel, metres around the furniture, and how far the blur reaches (one sigma) */
const PIXEL = 0.025, PAD = 0.5, SOFT = 0.09;
/** what is higher above the floor takes nothing away from it */
const HIGH = 1.2;

export interface Standing { meshes: readonly Mesh[]; /** changes with every one of them */ key: string; floor: number }

export class ContactShade {
    readonly plane: Mesh<PlaneGeometry, ShaderMaterial>;
    #from: WebGLRenderTarget;
    #to: WebGLRenderTarget;
    #key = '';
    #height = new ShaderMaterial({
        uniforms: {floor: {value: 0}}, side: 2,
        vertexShader: 'varying float vY; void main() { vec4 p = modelMatrix * vec4(position, 1.0); vY = p.y; gl_Position = projectionMatrix * viewMatrix * p; }',
        fragmentShader: `uniform float floor; varying float vY; void main() {
            float h = max(vY - floor, 0.0);
            gl_FragColor = vec4(smoothstep(${HIGH.toFixed(2)}, 0.75, h) / (1.0 + h / 0.35), 0.0, 0.0, 1.0);
        }`,
    });
    #blur = new FullScreenQuad(new ShaderMaterial({
        uniforms: {tFrom: {value: null}, dir: {value: new Vector2()}}, depthTest: false, depthWrite: false, blending: NoBlending,
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `uniform sampler2D tFrom; uniform vec2 dir; varying vec2 vUv; void main() {
            float s = 0.0, w = 0.0;
            for (int i = -9; i <= 9; i++) {
                float k = exp(-float(i * i) / 24.5);
                s += k * texture2D(tFrom, vUv + dir * float(i)).r;
                w += k;
            }
            gl_FragColor = vec4(s / w, 0.0, 0.0, 1.0);
        }`,
    }));

    constructor() {
        const o = {type: HalfFloatType, format: RedFormat, minFilter: LinearFilter, magFilter: LinearFilter} as const;
        this.#from = new WebGLRenderTarget(4, 4, o);
        this.#to = new WebGLRenderTarget(4, 4, {...o, depthBuffer: false});
        this.plane = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new ShaderMaterial({
            transparent: true, depthWrite: false,
            uniforms: {tShade: {value: this.#from.texture}, box: {value: new Vector4()}},
            vertexShader: 'varying vec2 vP; void main() { vec4 p = modelMatrix * vec4(position, 1.0); vP = p.xz; gl_Position = projectionMatrix * viewMatrix * p; }',
            // seen from below, left and right have changed places
            fragmentShader: 'uniform sampler2D tShade; uniform vec4 box; varying vec2 vP; void main() { gl_FragColor = vec4(0.03, 0.02, 0.01, 0.85 * texture2D(tShade, 1.0 - (vP - box.xy) / box.zw).r); }',
        }));
        this.plane.visible = false;
        this.plane.raycast = () => {};
        this.plane.renderOrder = -1;
    }

    /** Is the shade that of these things? If not it goes: better none than one that lags behind. True when the picture is out of date. */
    keep(key: string): boolean {
        if (!this.plane.visible || key === this.#key) return false;
        this.plane.visible = false;
        this.#key = '';
        return true;
    }
    /** True when a new one was made. */
    make(r: WebGLRenderer, {meshes, key, floor}: Standing): boolean {
        if (key === this.#key) return false;
        this.#key = key;
        const box = new Box3(), scene = new Scene();
        for (const m of meshes) {
            const own = new Box3().setFromObject(m);
            // carpets lie, lamps hang
            if (own.max.y - floor < 0.06 || own.min.y - floor > HIGH || own.max.y < floor) continue;
            box.union(own);
            const c = new Mesh(m.geometry, this.#height);
            c.matrixAutoUpdate = false;
            c.matrix.copy(m.matrixWorld);
            scene.add(c);
        }
        this.plane.visible = !box.isEmpty();
        if (box.isEmpty()) return true;
        const {min, max} = box, w = max.x - min.x + 2 * PAD, d = max.z - min.z + 2 * PAD, x = (min.x + max.x) / 2, z = (min.z + max.z) / 2;
        const px = [w, d].map(v => Math.min(2048, Math.ceil(v / PIXEL))) as [number, number];
        for (const t of [this.#from, this.#to]) t.setSize(...px);
        const cam = new OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 0.01, HIGH + 0.2);
        cam.position.set(x, floor - 0.1, z);
        cam.up.set(0, 0, -1);
        cam.lookAt(x, floor + 1, z);
        this.#height.uniforms.floor!.value = floor;
        r.setRenderTarget(this.#from);
        r.setClearColor(0x000000, 1);
        r.render(scene, cam);
        const u = (this.#blur.material as ShaderMaterial).uniforms;
        for (const [a, b, dx, dy] of [[this.#from, this.#to, SOFT / 3.5 / w, 0], [this.#to, this.#from, 0, SOFT / 3.5 / d]] as const) {
            u.tFrom!.value = a.texture;
            u.dir!.value.set(dx, dy);
            r.setRenderTarget(b);
            this.#blur.render(r);
        }
        r.setRenderTarget(null);
        this.plane.position.set(x, floor + 0.016, z);
        this.plane.scale.set(w, 1, d);
        this.plane.material.uniforms.box!.value.set(x - w / 2, z - d / 2, w, d);
        return true;
    }
    dispose(): void {
        for (const t of [this.#from, this.#to]) t.dispose();
        for (const m of [this.#height, this.#blur.material as ShaderMaterial, this.plane.material]) m.dispose();
        this.#blur.dispose();
        this.plane.geometry.dispose();
    }
}
