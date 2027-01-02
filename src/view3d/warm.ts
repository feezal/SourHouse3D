import {BackSide, DoubleSide, FrontSide, Group, Mesh, MeshDepthMaterial, Texture, type Camera, type Material, type MeshStandardMaterial, type Scene, type WebGLRenderer, type WebGLRenderTarget} from 'three';

interface Program {isReady(): boolean; getUniforms(): unknown; getAttributes(): unknown}
interface Shaped {isInstancedMesh?: boolean; isBatchedMesh?: boolean; isSkinnedMesh?: boolean; instanceColor?: unknown; _colorsTexture?: unknown; _matricesTexture?: unknown}

/**
 * Translating the programs of a picture takes the graphics driver half a second. Asked for early, it does so beside the
 * page; only a picture that is drawn before they are ready makes the page wait.
 */
export class Warming {
    readonly #renderer: WebGLRenderer;
    /** the shadow's programs hang on materials three keeps to itself; these have the same ones */
    readonly #shades = new Map<string, MeshDepthMaterial>();
    #waiting = new Set<Material>();
    #pictures: Texture[] = [];
    #fence: WebGLSync | null = null;
    #until = 0;
    #asked = false;
    cold = true;

    constructor(renderer: WebGLRenderer) {
        this.#renderer = renderer;
    }

    /** Whether the picture should wait a little. It never does so for long: a driver that says nothing is not waited for. */
    waits(scene: Scene, camera: Camera, target: WebGLRenderTarget, t: number): boolean {
        if (this.cold) {
            this.cold = false;
            this.#asked = false;
            this.#until = t + 3000;
            this.#mark();
        }
        if (!this.#fence) return false;
        const r = this.#renderer, gl = r.getContext() as WebGL2RenderingContext, late = t > this.#until;
        // the first use of a program asks the driver about it, and an answer comes only after all the work handed over before
        if (!late && gl.getSyncParameter(this.#fence, gl.SYNC_STATUS) !== gl.SIGNALED) return true;
        if (!this.#asked) {
            this.#asked = true;
            const before = r.getRenderTarget();
            r.setRenderTarget(target);
            this.#waiting = new Set(r.compile(this.#things(scene), camera, scene) as Set<Material>);
            r.setRenderTarget(before);
            this.#pictures = this.#worn(scene);
            this.#mark();
            if (!late) return true;
        }
        const {properties} = r as unknown as {properties: {get(m: Material): {currentProgram?: Program}}};
        const programs = new Set([...this.#waiting].flatMap(m => properties.get(m).currentProgram ?? []));
        if (!late && [...programs].some(p => !p.isReady())) return true;
        // nothing is under way now, so these questions are answered at once; between the uploads of the first picture they would not be
        for (const p of programs) {
            p.getUniforms();
            p.getAttributes();
        }
        const began = performance.now();
        while (this.#pictures.length && !late) {
            const t = this.#pictures.pop()!, held = (properties as unknown as {get(t: Texture): {__version?: number}}).get(t);
            if (!t.image || t.version === 0 || held.__version === t.version) continue;
            r.initTexture(t);
            if (performance.now() - began < 8) continue;
            this.#mark();
            return true;
        }
        this.#pictures = [];
        this.#waiting.clear();
        this.#drop();
        return false;
    }

    /** every picture the scene needs: handed over in one go they make the page wait for the card */
    #worn(scene: Scene): Texture[] {
        const all = new Set<Texture>();
        scene.traverseVisible(o => {
            const s = o as Mesh & Shaped;
            if (!s.isMesh) return;
            for (const t of [s._matricesTexture, s._colorsTexture, ...[s.material].flat().flatMap(m => Object.values(m) as unknown[])]) if (t instanceof Texture && !(t as {isRenderTargetTexture?: boolean}).isRenderTargetTexture) all.add(t);
        });
        return [...all];
    }

    #mark(): void {
        this.#drop();
        const gl = this.#renderer.getContext() as WebGL2RenderingContext;
        this.#fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
    }
    #drop(): void {
        if (this.#fence) (this.#renderer.getContext() as WebGL2RenderingContext).deleteSync(this.#fence);
        this.#fence = null;
    }

    /** One thing for each program: as it is drawn, and as it is drawn for the shadow. */
    #things(scene: Scene): Scene {
        const all = new Group(), seen = new Set<string>();
        // the thing itself, alone and with one material: what it is made of decides about the program
        const take = (o: Mesh, m: Material, key: string): void => {
            if (seen.has(key)) return;
            seen.add(key);
            all.children.push(Object.create(o, {material: {value: m}, children: {value: []}}) as Mesh);
        };
        scene.traverseVisible(o => {
            if (!(o instanceof Mesh)) return;
            const s = o as Shaped, shape = [s.isInstancedMesh, s.isBatchedMesh, s.isSkinnedMesh, !!s.instanceColor, !!s._colorsTexture, o.receiveShadow, ...Object.keys(o.geometry.attributes)].join();
            for (const m of [o.material].flat() as MeshStandardMaterial[]) {
                // leaves without their picture are not drawn, and have no program yet
                if (!m.visible) continue;
                take(o, m, `${m.uuid} ${shape}`);
                if (!o.castShadow) continue;
                const test = m.alphaToCoverage ? 0.5 : m.alphaTest, side = m.shadowSide ?? (m.side === DoubleSide ? DoubleSide : m.side === FrontSide ? BackSide : FrontSide);
                const key = [shape, !!m.map, m.map?.channel, !!m.alphaMap, test > 0, side].join();
                let d = this.#shades.get(key);
                if (!d) this.#shades.set(key, d = new MeshDepthMaterial());
                Object.assign(d, {map: m.map, alphaMap: m.alphaMap, alphaTest: test, side});
                take(o, d, key);
            }
        });
        return all as unknown as Scene;
    }
}
