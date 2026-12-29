// From the scene to the screen: HDR picture → ambient occlusion → tone mapping → averaged over several frames while nothing moves →
// outlines of what is selected. While the camera moves one frame has to do; at rest the picture settles within half a second
// into smooth edges and soft shadows, and then nothing is computed any more.
import {
    AddEquation, AdditiveBlending, Color, CustomBlending, DepthTexture, FloatType, HalfFloatType, LinearFilter, Matrix4, MeshBasicMaterial, NearestFilter, NoBlending,
    OneMinusSrcAlphaFactor, RGBAFormat, RedFormat, SrcAlphaFactor, ShaderMaterial, UnsignedByteType, Vector2, WebGLRenderTarget, DoubleSide,
    type Mesh, type PerspectiveCamera, type Scene, type WebGLRenderer,
} from 'three';
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js';

const vert = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const aoFrag = /* glsl */`
uniform sampler2D tDepth;
uniform mat4 projInv;
uniform vec2 size;
uniform float scale, radius, turn, strength, most;
varying vec2 vUv;
const int N = 14;
vec3 at(vec2 uv) {
    vec4 p = projInv * vec4(vec3(uv, texture2D(tDepth, uv).r) * 2.0 - 1.0, 1.0);
    return p.xyz / p.w;
}
void main() {
    float d = texture2D(tDepth, vUv).r;
    if (d >= 1.0) { gl_FragColor = vec4(1.0); return; }
    vec2 px = 1.0 / size;
    vec3 p = at(vUv);
    // the normal from the nearer neighbour on each side, so edges stay sharp
    vec3 l = p - at(vUv - vec2(px.x, 0.0)), r = at(vUv + vec2(px.x, 0.0)) - p;
    vec3 b = p - at(vUv - vec2(0.0, px.y)), t = at(vUv + vec2(0.0, px.y)) - p;
    vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t));
    float reach = min(radius * scale / -p.z, 0.16 * size.y);
    // close to the eye the reach on the screen is limited, and with it the size of what counts as a corner
    float R = reach * -p.z / scale;
    if (reach < 2.0) { gl_FragColor = vec4(1.0); return; }
    float phi = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + turn);
    float sum = 0.0;
    for (int i = 0; i < N; i++) {
        float f = (float(i) + 0.5) / float(N);
        float a = phi + f * 6.2831853 * 5.0;
        vec2 uv = vUv + vec2(cos(a), sin(a)) * f * reach * px;
        vec3 v = at(uv) - p;
        float vv = dot(v, v), vn = dot(v, n) - 0.004 - 0.0012 * -p.z;
        float w = max(R * R - vv, 0.0) / (R * R);
        sum += w * w * max(vn, 0.0) / (vv + 0.0025) * f;
    }
    // no corner gets darker than that: a line of dirt is what the eye sees otherwise
    float ao = 1.0 - most * (1.0 - exp(-strength * R * sum * 4.0 / float(N) / most));
    gl_FragColor = vec4(ao, 0.0, 0.0, 1.0);
}`;
const blurFrag = /* glsl */`
uniform sampler2D tAo, tDepth;
uniform vec2 dir;
uniform vec2 nearFar;
varying vec2 vUv;
float z(vec2 uv) { float d = texture2D(tDepth, uv).r; return nearFar.x * nearFar.y / (nearFar.y - d * (nearFar.y - nearFar.x)); }
void main() {
    float c = z(vUv), sum = texture2D(tAo, vUv).r, w = 1.0;
    float slope = z(vUv + dir) - z(vUv - dir);
    for (int i = -3; i <= 3; i++) {
        if (i == 0) continue;
        vec2 uv = vUv + dir * float(i);
        float k = exp(-float(i * i) * 0.12) * step(abs(z(uv) - c - slope * 0.5 * float(i)), 0.006 * c + 0.01);
        sum += texture2D(tAo, uv).r * k;
        w += k;
    }
    gl_FragColor = vec4(sum / w, 0.0, 0.0, 1.0);
}`;
const resolveFrag = /* glsl */`
uniform sampler2D tColor, tAo, tGlow;
uniform float exposure, weight, useAo, useGlow, toe;
varying vec2 vUv;
// Khronos PBR Neutral: leaves colours as they are up to 0.76 and only rolls off what is brighter
vec3 neutral(vec3 c) {
    float x = min(c.r, min(c.g, c.b));
    // takes back the veil that reflections lay over dark colours; at night there is none
    float o = 0.55 * toe * (x < 0.08 ? x - 6.25 * x * x : 0.04);
    c -= o;
    float peak = max(c.r, max(c.g, c.b));
    if (peak < 0.76) return c;
    float d = 0.24, np = 1.0 - d * d / (peak + d - 0.76);
    c *= np / peak;
    return mix(c, vec3(np), 1.0 - 1.0 / (0.15 * (peak - np) + 1.0));
}
void main() {
    vec3 c = texture2D(tColor, vUv).rgb;
    if (useAo > 0.0) {
        float a = texture2D(tAo, vUv).r;
        // light reflected in a corner takes the corner's own colour
        vec3 tint = clamp(c, 0.0, 1.0);
        vec3 ao = mix(vec3(a), vec3(a) / (1.0 - 0.45 * tint * (1.0 - a)), 0.8);
        // the sun itself is not dimmed by a corner
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c *= mix(ao, vec3(1.0), 0.45 * smoothstep(0.55, 1.1, l));
    }
    if (useGlow > 0.0) c += texture2D(tGlow, vUv).rgb * useGlow;
    gl_FragColor = vec4(clamp(neutral(max(c, 0.0) * exposure), 0.0, 1.0), weight);
}`;
const presentFrag = /* glsl */`
uniform sampler2D tPicture, tMask;
uniform vec2 px;
uniform vec3 selected, hovered;
uniform float useMask;
varying vec2 vUv;
vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(0.41666)) - 0.055, step(0.0031308, c)); }
void main() {
    vec3 c = toSrgb(texture2D(tPicture, vUv).rgb);
    if (useMask > 0.0) {
        vec2 m = texture2D(tMask, vUv).rg, o = vec2(0.0);
        for (int i = 0; i < 8; i++) {
            float a = float(i) * 0.7853982;
            o = max(o, texture2D(tMask, vUv + vec2(cos(a), sin(a)) * px).rg);
        }
        // a whole roof in blue says less than its edge
        c = mix(c, hovered, 0.10 * m.g * (1.0 - m.r) * (1.0 - texture2D(tMask, vUv).b));
        c = mix(c, hovered, 0.75 * clamp(o.g - m.g, 0.0, 1.0) * (1.0 - m.r));
        c = mix(c, selected, 0.07 * m.r);
        c = mix(c, selected, clamp(o.r - m.r, 0.0, 1.0));
    }
    float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
    gl_FragColor = vec4(c + noise / 255.0, 1.0);
}`;
const glowFrag = /* glsl */`
uniform sampler2D tColor;
uniform vec2 dir;
uniform float cut;
varying vec2 vUv;
void main() {
    vec3 s = vec3(0.0);
    float w = 0.0;
    for (int i = -8; i <= 8; i++) {
        float k = exp(-float(i * i) / 28.0);
        vec3 c = texture2D(tColor, vUv + dir * float(i)).rgb;
        s += k * (cut > 0.0 ? min(max(c - cut, 0.0), 4.0) : c);
        w += k;
    }
    gl_FragColor = vec4(s / w, 1.0);
}`;

type Uniforms = Record<string, {value: unknown}>;
const pass = (fragmentShader: string, uniforms: Uniforms): FullScreenQuad => new FullScreenQuad(new ShaderMaterial({
    vertexShader: vert, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false,
}));
const uniformsOf = (q: FullScreenQuad): Uniforms => (q.material as ShaderMaterial).uniforms as Uniforms;

/** The shade of corners: reach (m), strength, and the most it takes away. */
const CORNERS = {soft: [0.7, 1, 1], deep: [0.6, 2, 0.4]} as const;

export interface PictureOptions {
    corners: 'none' | keyof typeof CORNERS;
    /** 0 = none; lamps at night */
    glow: number;
    exposure: number;
    /** 1 = day, 0 = night: how much the darkest tones are pulled down */
    toe: number;
    /** this frame's share of the averaged picture; 1 starts a new one */
    weight: number;
    /** changes the noise from frame to frame */
    turn: number;
}

export class Picture {
    readonly renderer: WebGLRenderer;
    #scene: WebGLRenderTarget;
    #ao: WebGLRenderTarget;
    #ao2: WebGLRenderTarget;
    #sum: WebGLRenderTarget;
    #mask: WebGLRenderTarget;
    #glow: WebGLRenderTarget;
    #glow2: WebGLRenderTarget;
    #hasMask = false;
    #aoPass = pass(aoFrag, {
        tDepth: {value: null}, projInv: {value: new Matrix4()}, size: {value: new Vector2()}, scale: {value: 1}, radius: {value: 0.7}, turn: {value: 0}, strength: {value: 1}, most: {value: 1},
    });
    #blurPass = pass(blurFrag, {tAo: {value: null}, tDepth: {value: null}, dir: {value: new Vector2()}, nearFar: {value: new Vector2()}});
    #glowPass = pass(glowFrag, {tColor: {value: null}, dir: {value: new Vector2()}, cut: {value: 0}});
    #resolvePass = pass(resolveFrag, {
        tColor: {value: null}, tAo: {value: null}, tGlow: {value: null}, exposure: {value: 1}, weight: {value: 1}, toe: {value: 1}, useAo: {value: 0}, useGlow: {value: 0},
    });
    #presentPass = pass(presentFrag, {
        tPicture: {value: null}, tMask: {value: null}, px: {value: new Vector2()}, selected: {value: new Color()}, hovered: {value: new Color()}, useMask: {value: 0},
    });
    #red = new MeshBasicMaterial({color: 0xff0000, depthTest: false, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, transparent: true, fog: false});
    #green = this.#seen(0x00ff00);
    /** only the edge */
    #edge = this.#seen(0x00ffff);
    #depth: {tDepth: {value: DepthTexture | null}; nearFar: {value: Vector2}} = {tDepth: {value: null}, nearFar: {value: new Vector2()}};

    constructor(renderer: WebGLRenderer, samples = 4) {
        this.renderer = renderer;
        const flat = {depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter};
        this.#scene = new WebGLRenderTarget(4, 4, {type: HalfFloatType, samples, depthTexture: new DepthTexture(4, 4, FloatType)});
        this.#scene.depthTexture!.minFilter = this.#scene.depthTexture!.magFilter = NearestFilter;
        const ao = {...flat, type: UnsignedByteType, format: RedFormat} as const;
        this.#ao = new WebGLRenderTarget(4, 4, ao);
        this.#ao2 = new WebGLRenderTarget(4, 4, ao);
        // averaging needs more bits than the picture; blending into 32-bit floats is an extension
        const deep = renderer.extensions.has('EXT_float_blend') && renderer.extensions.has('OES_texture_float_linear');
        this.#sum = new WebGLRenderTarget(4, 4, {...flat, type: deep ? FloatType : HalfFloatType, format: RGBAFormat});
        this.#mask = new WebGLRenderTarget(4, 4, {...flat, samples: 4});
        this.#glow = new WebGLRenderTarget(4, 4, {...flat, type: HalfFloatType});
        this.#glow2 = this.#glow.clone();
        const m = this.#resolvePass.material as ShaderMaterial;
        m.blending = CustomBlending;
        m.blendEquation = AddEquation;
        m.blendSrc = SrcAlphaFactor;
        m.blendDst = OneMinusSrcAlphaFactor;
        m.transparent = true;
        m.premultipliedAlpha = false;
    }

    resize(w: number, h: number): void {
        for (const t of [this.#scene, this.#ao, this.#ao2, this.#sum, this.#mask]) t.setSize(w, h);
        for (const t of [this.#glow, this.#glow2]) t.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2));
        this.#hasMask = false;
    }
    get size(): {width: number; height: number} {
        return {width: this.#scene.width, height: this.#scene.height};
    }

    /** One frame into the averaged picture. */
    add(scene: Scene, camera: PerspectiveCamera, o: PictureOptions): void {
        const r = this.renderer, {width: w, height: h} = this.#scene;
        r.setRenderTarget(this.#scene);
        r.render(scene, camera);
        const depth = this.#scene.depthTexture;
        if (o.corners !== 'none') {
            const a = uniformsOf(this.#aoPass);
            a.tDepth!.value = depth;
            (a.projInv!.value as Matrix4).copy(camera.projectionMatrixInverse);
            (a.size!.value as Vector2).set(w, h);
            a.scale!.value = (camera.projectionMatrix.elements[5]! * h) / 2;
            a.turn!.value = o.turn;
            [a.radius!.value, a.strength!.value, a.most!.value] = CORNERS[o.corners];
            r.setRenderTarget(this.#ao);
            this.#aoPass.render(r);
            const b = uniformsOf(this.#blurPass);
            b.tDepth!.value = depth;
            (b.nearFar!.value as Vector2).set(camera.near, camera.far);
            for (const [from, to, x, y] of [[this.#ao, this.#ao2, 1 / w, 0], [this.#ao2, this.#ao, 0, 1 / h]] as const) {
                b.tAo!.value = from.texture;
                (b.dir!.value as Vector2).set(x, y);
                r.setRenderTarget(to);
                this.#blurPass.render(r);
            }
        }
        if (o.glow > 0) {
            const g = uniformsOf(this.#glowPass), gw = this.#glow.width, gh = this.#glow.height;
            for (const [from, to, x, y, cut] of [[this.#scene, this.#glow, 1.6 / gw, 0, 1.1], [this.#glow, this.#glow2, 0, 1.6 / gh, 0]] as const) {
                g.tColor!.value = from.texture;
                (g.dir!.value as Vector2).set(x, y);
                g.cut!.value = cut;
                r.setRenderTarget(to);
                this.#glowPass.render(r);
            }
        }
        const u = uniformsOf(this.#resolvePass);
        u.tColor!.value = this.#scene.texture;
        u.tAo!.value = this.#ao.texture;
        u.tGlow!.value = this.#glow2.texture;
        u.useAo!.value = o.corners === 'none' ? 0 : 1;
        u.useGlow!.value = o.glow;
        u.exposure!.value = o.exposure;
        u.weight!.value = o.weight;
        u.toe!.value = o.toe;
        r.setRenderTarget(this.#sum);
        const clear = r.autoClear;
        r.autoClear = false;
        this.#resolvePass.render(r);
        r.autoClear = clear;
        r.setRenderTarget(null);
    }

    /** Only where it is seen: what the pointer rests on is not drawn through what stands before it. */
    #seen(color: number): MeshBasicMaterial {
        const m = new MeshBasicMaterial({color, depthTest: false, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, transparent: true, fog: false});
        m.onBeforeCompile = shader => {
            Object.assign(shader.uniforms, this.#depth);
            shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
                uniform sampler2D tDepth;
                uniform vec2 nearFar;
                float away(float d) { return nearFar.x * nearFar.y / (nearFar.y - d * (nearFar.y - nearFar.x)); }`)
                .replace('#include <map_fragment>', `
                float mine = away(gl_FragCoord.z), slope = fwidth(mine);
                if (mine > away(texelFetch(tDepth, ivec2(gl_FragCoord.xy), 0).r) + 0.02 + 0.004 * mine + 2.0 * slope) discard;`);
        };
        m.customProgramCacheKey = () => 'seen';
        return m;
    }
    /** The silhouettes for the outlines. What is selected is drawn through walls, so that it is never lost. `edge`: hovered things without a tint. */
    mark(scene: Scene, camera: PerspectiveCamera, selected: readonly Mesh[], hovered: readonly Mesh[], edge = false): void {
        this.#hasMask = selected.length + hovered.length > 0;
        if (!this.#hasMask) return;
        this.#depth.tDepth.value = this.#scene.depthTexture;
        this.#depth.nearFar.value.set(camera.near, camera.far);
        const r = this.renderer, background = scene.background, clear = r.autoClear, layers = camera.layers.mask;
        scene.background = null;
        r.setRenderTarget(this.#mask);
        r.setClearColor(0x000000, 0);
        r.clear();
        r.autoClear = false;
        // both at once: a multisampled target does not keep its samples for a second round
        const all = [...selected.map(m => [m, this.#red] as const), ...hovered.map(m => [m, edge ? this.#edge : this.#green] as const)];
        const own = all.map(([m]) => m.material);
        for (const [m, material] of all) {
            m.layers.enable(30);
            m.material = material;
        }
        camera.layers.set(30);
        r.render(scene, camera);
        all.forEach(([m], i) => {
            m.layers.disable(30);
            m.material = own[i]!;
        });
        scene.background = background;
        camera.layers.mask = layers;
        r.autoClear = clear;
        r.setRenderTarget(null);
    }

    show(selected: Color, hovered: Color, target: WebGLRenderTarget | null = null, outlines = true): void {
        const u = uniformsOf(this.#presentPass), ratio = this.renderer.getPixelRatio();
        u.tPicture!.value = this.#sum.texture;
        u.tMask!.value = this.#mask.texture;
        (u.px!.value as Vector2).set((1.6 * ratio) / this.#sum.width, (1.6 * ratio) / this.#sum.height);
        (u.selected!.value as Color).copy(selected);
        (u.hovered!.value as Color).copy(hovered);
        u.useMask!.value = outlines && this.#hasMask ? 1 : 0;
        this.renderer.setRenderTarget(target);
        this.#presentPass.render(this.renderer);
        this.renderer.setRenderTarget(null);
    }

    dispose(): void {
        this.#scene.depthTexture?.dispose();
        for (const t of [this.#scene, this.#ao, this.#ao2, this.#sum, this.#mask, this.#glow, this.#glow2]) t.dispose();
        for (const p of [this.#aoPass, this.#blurPass, this.#glowPass, this.#resolvePass, this.#presentPass]) {
            (p.material as ShaderMaterial).dispose();
            p.dispose();
        }
        this.#red.dispose();
        this.#green.dispose();
        this.#edge.dispose();
    }
}
