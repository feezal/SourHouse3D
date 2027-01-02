// From the scene to the screen: HDR picture → ambient occlusion → tone mapping → averaged over several frames while nothing moves →
// outlines of what is selected. While the camera moves one frame has to do; at rest the picture settles within half a second
// into smooth edges and soft shadows, and then nothing is computed any more.
import type {Part} from '../build/types.ts';
import {silhouetteOf} from './silhouette.ts';
import {
    AddEquation, AdditiveBlending, Color, CustomBlending, DepthTexture, FloatType, HalfFloatType, LinearFilter, Matrix4, MeshBasicMaterial, NearestFilter, NoBlending,
    OneFactor, OneMinusSrcAlphaFactor, RGBAFormat, RedFormat, SrcAlphaFactor, ShaderMaterial, UnsignedByteType, Vector2, WebGLRenderTarget, DoubleSide,
    Mesh, PerspectiveCamera, Scene, Vector4, type Light, type Material, type Texture, type WebGLRenderer,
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
const neutral = /* glsl */`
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
}`;
const resolveFrag = /* glsl */`
uniform sampler2D tColor, tAo, tGlow, tFlow;
uniform float exposure, weight, useAo, useGlow, toe, pale;
uniform vec3 paper;
varying vec2 vUv;
${neutral}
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
    c = clamp(neutral(max(c, 0.0) * exposure), 0.0, 1.0);
    if (pale > 0.0) {
        // mixed as the eye counts it: halfway to the paper has to look like halfway
        // and in the evening the house would sink into one grey: its dark tones are pulled apart first
        vec3 s = pow(c, vec3(mix(0.62, 1.0, toe) / 2.2));
        s = mix(mix(s, vec3(dot(s, vec3(0.2126, 0.7152, 0.0722))), 0.6), paper, pale);
        c = pow(s, vec3(2.2));
        vec4 f = texture2D(tFlow, vUv);
        if (f.a > 0.0) c = mix(c, clamp(neutral(max(f.rgb / f.a, 0.0) * exposure), 0.0, 1.0), min(f.a, 1.0));
    }
    gl_FragColor = vec4(c, weight);
}`;
const marked = /* glsl */`
uniform sampler2D tMask;
uniform vec2 px;
uniform vec3 selected, hovered, flowing;
uniform float useMask;
vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(0.41666)) - 0.055, step(0.0031308, c)); }
vec3 marks(vec3 c, vec2 vUv) {
    if (useMask > 0.0) {
        vec4 mask = texture2D(tMask, vUv);
        vec2 m = mask.rg, o = vec2(0.0);
        float around = 0.0;
        for (int i = 0; i < 8; i++) {
            float a = float(i) * 0.7853982;
            vec4 there = texture2D(tMask, vUv + vec2(cos(a), sin(a)) * px);
            o = max(o, there.rg);
            around = max(around, there.a);
        }
        c = mix(c, flowing, clamp(around - mask.a, 0.0, 1.0));
        // a whole roof in blue says less than its edge
        c = mix(c, hovered, 0.10 * m.g * (1.0 - m.r) * (1.0 - mask.b));
        c = mix(c, hovered, 0.75 * clamp(o.g - m.g, 0.0, 1.0) * (1.0 - m.r));
        c = mix(c, selected, 0.07 * m.r);
        c = mix(c, selected, clamp(o.r - m.r, 0.0, 1.0));
    }
    float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
    return c + noise / 255.0;
}`;
const presentFrag = /* glsl */`
uniform sampler2D tPicture;
varying vec2 vUv;
${marked}
void main() { gl_FragColor = vec4(marks(toSrgb(texture2D(tPicture, vUv).rgb), vUv), 1.0); }`;
// A screen alone, over the picture that is there already: it comes out as if everything had been drawn anew.
const screenVert = /* glsl */`
varying vec2 vMap;
void main() { vMap = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const screenFrag = /* glsl */`
uniform sampler2D tFilm, tDepth, tAo;
uniform vec4 field;
uniform vec2 size, nearFar;
uniform float power, exposure, toe, useAo;
varying vec2 vMap;
${neutral}
${marked}
float away(float d) { return nearFar.x * nearFar.y / (nearFar.y - d * (nearFar.y - nearFar.x)); }
void main() {
    vec2 at = gl_FragCoord.xy / size, q = (vMap - field.xy) / field.zw, w = max(fwidth(q), vec2(1e-6)), e = min(q, 1.0 - q) / w;
    // what stands before it hides it, with a soft edge; and it has one itself
    float mine = away(gl_FragCoord.z), slack = 0.02 + 0.004 * mine + 2.0 * fwidth(mine), seen = 0.0;
    for (int i = 0; i < 5; i++) {
        vec2 o = i == 0 ? vec2(0.0) : i == 1 ? vec2(0.5, 0.2) : i == 2 ? vec2(-0.5, -0.2) : i == 3 ? vec2(-0.2, 0.5) : vec2(0.2, -0.5);
        seen += step(mine, away(texture2D(tDepth, at + o / size).r) + slack);
    }
    float a = seen / 5.0 * clamp(e.x + 0.5, 0.0, 1.0) * clamp(e.y + 0.5, 0.0, 1.0);
    if (a <= 0.0) discard;
    vec3 c = texture2D(tFilm, vMap).rgb * power;
    if (useAo > 0.0) {
        float k = texture2D(tAo, at).r;
        c *= mix(mix(vec3(k), vec3(k) / (1.0 - 0.45 * clamp(c, 0.0, 1.0) * (1.0 - k)), 0.8), vec3(1.0), 0.45 * smoothstep(0.55, 1.1, dot(c, vec3(0.2126, 0.7152, 0.0722))));
    }
    gl_FragColor = vec4(marks(toSrgb(clamp(neutral(c * exposure), 0.0, 1.0)), at), a);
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
    /** the flow view: these things, and what is on `layer`, are drawn over a house that pales towards `paper` (0…1, sRGB) */
    flow?: {things: readonly Mesh[]; layer: number; paper: Color; pale: number} | null;
}

/** A screen whose picture has changed since the whole was drawn: its sheet, what it shows, and how bright white is. */
export interface Lit { mesh: Mesh; film: Texture; power: number }

export class Picture {
    readonly renderer: WebGLRenderer;
    #scene: WebGLRenderTarget;
    #ao: WebGLRenderTarget;
    #ao2: WebGLRenderTarget;
    #sum: WebGLRenderTarget;
    #mask: WebGLRenderTarget;
    #glow: WebGLRenderTarget;
    #glow2: WebGLRenderTarget;
    /** there only while a flow view is on */
    #flow: WebGLRenderTarget | null = null;
    #hasMask = false;
    #aoPass = pass(aoFrag, {
        tDepth: {value: null}, projInv: {value: new Matrix4()}, size: {value: new Vector2()}, scale: {value: 1}, radius: {value: 0.7}, turn: {value: 0}, strength: {value: 1}, most: {value: 1},
    });
    #blurPass = pass(blurFrag, {tAo: {value: null}, tDepth: {value: null}, dir: {value: new Vector2()}, nearFar: {value: new Vector2()}});
    #glowPass = pass(glowFrag, {tColor: {value: null}, dir: {value: new Vector2()}, cut: {value: 0}});
    #resolvePass = pass(resolveFrag, {
        tColor: {value: null}, tAo: {value: null}, tGlow: {value: null}, exposure: {value: 1}, weight: {value: 1}, toe: {value: 1}, useAo: {value: 0}, useGlow: {value: 0},
        tFlow: {value: null}, pale: {value: 0}, paper: {value: new Color()},
    });
    #presentPass = pass(presentFrag, {
        tPicture: {value: null}, tMask: {value: null}, px: {value: new Vector2()}, selected: {value: new Color()}, hovered: {value: new Color()}, flowing: {value: new Color()}, useMask: {value: 0},
    });
    #red = new MeshBasicMaterial({color: 0xff0000, depthTest: false, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, transparent: true, fog: false});
    #green = this.#seen(0x00ff00);
    /** what flows is told in the fourth channel, which the others leave alone: three.js adds up only their colours */
    #edgeOfFlow = this.#fourth();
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
        this.#flow?.setSize(w, h);
        this.#hasMask = false;
    }
    /** how far away everything is in the picture that was drawn last: for what is drawn over it */
    get depth(): DepthTexture | null {
        return this.#scene.depthTexture;
    }
    /** what the scene itself is drawn into */
    get target(): WebGLRenderTarget {
        return this.#scene;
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
        if (o.flow) this.#standOut(scene, camera, o.flow);
        else if (this.#flow) {
            this.#flow.dispose();
            this.#flow = null;
        }
        const u = uniformsOf(this.#resolvePass);
        u.tFlow!.value = this.#flow?.texture ?? null;
        u.pale!.value = o.flow?.pale ?? 0;
        if (o.flow) (u.paper!.value as Color).copy(o.flow.paper);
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

    /** What stands out in a flow view, by itself: nothing of the house hides it. The picture is mixed from both. */
    #standOut(scene: Scene, camera: PerspectiveCamera, {things, layer}: NonNullable<PictureOptions['flow']>): void {
        const r = this.renderer, background = scene.background, layers = camera.layers.mask;
        this.#flow ??= new WebGLRenderTarget(this.#scene.width, this.#scene.height, {type: HalfFloatType, samples: this.#scene.samples, minFilter: LinearFilter, magFilter: LinearFilter});
        for (const m of things) m.layers.enable(layer);
        // a light that the camera does not see lights nothing
        for (const o of scene.children) if (o.name !== 'house') o.traverse(x => { if ((x as Light).isLight) x.layers.enable(layer); });
        scene.background = null;
        camera.layers.set(layer);
        r.setRenderTarget(this.#flow);
        r.setClearColor(0x000000, 0);
        r.clear();
        r.render(scene, camera);
        for (const m of things) m.layers.disable(layer);
        scene.background = background;
        camera.layers.mask = layers;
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
    #fourth(): MeshBasicMaterial {
        return new MeshBasicMaterial({
            color: 0, depthTest: false, depthWrite: false, side: DoubleSide, transparent: true, fog: false,
            blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneFactor,
        });
    }
    /** The silhouettes for the outlines. What is selected is drawn through walls, so that it is never lost. `edge`: hovered things without a tint. `flowing`: what stands out in a flow view. */
    mark(scene: Scene, camera: PerspectiveCamera, selected: readonly Mesh[], hovered: readonly Mesh[], edge = false, flowing: readonly Mesh[] = []): void {
        this.#hasMask = selected.length + hovered.length + flowing.length > 0;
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
        const own = new Map<Mesh, Mesh['material']>(), formed = new Map<Mesh, Mesh['geometry']>(), made: Material[] = [];
        const wear = (all: readonly Mesh[], material: MeshBasicMaterial): void => {
            for (const m of all) {
                if (!own.has(m)) {
                    own.set(m, m.material);
                    const shape = silhouetteOf((m.userData.entry as {part: Part} | undefined)?.part);
                    if (shape) {
                        formed.set(m, m.geometry);
                        m.geometry = shape;
                    }
                }
                m.layers.enable(30);
                // what is drawn wider than it is has a silhouette of its own
                const mask = (m.userData.mask as ((c: Color) => Material) | undefined)?.(material.color);
                if (mask) made.push(mask);
                m.material = mask ?? material;
            }
        };
        // what is selected or pointed at has that outline and not this one
        wear(flowing, this.#edgeOfFlow);
        wear(hovered, edge ? this.#edge : this.#green);
        wear(selected, this.#red);
        camera.layers.set(30);
        r.render(scene, camera);
        for (const [m, material] of own) {
            m.layers.disable(30);
            m.material = material;
        }
        for (const [m, geometry] of formed) m.geometry = geometry;
        for (const m of made) m.dispose();
        scene.background = background;
        camera.layers.mask = layers;
        r.autoClear = clear;
        r.setRenderTarget(null);
    }

    /** The screens that go on moving, over the picture at rest. Nothing else is drawn for them: no shadow, no reflection, none of the house. */
    #screens = new Map<Texture, ShaderMaterial>();
    #stage = new Scene();
    #noScreens(): void {
        for (const m of this.#screens.values()) m.dispose();
        this.#screens.clear();
    }
    #over(lit: readonly Lit[], camera: PerspectiveCamera, o: PictureOptions): void {
        const r = this.renderer, clear = r.autoClear, ratio = r.getPixelRatio(), canvas = r.domElement, mask = uniformsOf(this.#presentPass);
        for (const [t, m] of this.#screens) if (!lit.some(l => l.film === t)) {
            m.dispose();
            this.#screens.delete(t);
        }
        for (const {mesh, film, power} of lit) {
            let m = this.#screens.get(film);
            if (!m) this.#screens.set(film, m = new ShaderMaterial({
                vertexShader: screenVert, fragmentShader: screenFrag, depthTest: false, depthWrite: false, transparent: true, toneMapped: false, side: DoubleSide,
                uniforms: {
                    tFilm: {value: film}, tDepth: {value: null}, tAo: {value: null}, tMask: mask.tMask!, selected: mask.selected!, hovered: mask.hovered!, flowing: mask.flowing!, useMask: mask.useMask!, px: {value: new Vector2()},
                    field: {value: new Vector4()}, size: {value: new Vector2()}, nearFar: {value: new Vector2()}, power: {value: 1}, exposure: {value: 1}, toe: {value: 1}, useAo: {value: 0},
                },
            }));
            const u = m.uniforms as Uniforms;
            u.tDepth!.value = this.#scene.depthTexture;
            u.tAo!.value = this.#ao.texture;
            u.useAo!.value = o.corners === 'none' ? 0 : 1;
            (u.size!.value as Vector2).set(canvas.width, canvas.height);
            (u.px!.value as Vector2).set((1.6 * ratio) / this.#sum.width, (1.6 * ratio) / this.#sum.height);
            (u.nearFar!.value as Vector2).set(camera.near, camera.far);
            Object.assign(u.power!, {value: power});
            Object.assign(u.exposure!, {value: o.exposure});
            Object.assign(u.toe!, {value: o.toe});
            const one = new Mesh(mesh.geometry, m), uv = mesh.geometry.attributes.uv!, us = [0, 1, 2, 3].map(i => uv.getX(i)), vs = [0, 1, 2, 3].map(i => uv.getY(i));
            // the same film may be cut otherwise on another screen
            const field = new Vector4(Math.min(...us), Math.min(...vs), Math.max(...us) - Math.min(...us), Math.max(...vs) - Math.min(...vs));
            one.onBeforeRender = () => {
                (u.field!.value as Vector4).copy(field);
                m!.uniformsNeedUpdate = true;
            };
            one.matrixAutoUpdate = false;
            one.matrix.copy(mesh.matrixWorld);
            one.frustumCulled = false;
            this.#stage.add(one);
        }
        r.autoClear = false;
        r.render(this.#stage, camera);
        r.autoClear = clear;
        this.#stage.clear();
    }

    /** What stands out in a flow view has an outline in this colour. */
    set flowing(c: Color) {
        (uniformsOf(this.#presentPass).flowing!.value as Color).copy(c);
    }
    show(selected: Color, hovered: Color, target: WebGLRenderTarget | null = null, outlines = true, moving?: {lit: readonly Lit[]; camera: PerspectiveCamera; o: PictureOptions}): void {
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
        if (moving?.lit.length) this.#over(moving.lit, moving.camera, moving.o);
        else this.#noScreens();
    }

    dispose(): void {
        this.#scene.depthTexture?.dispose();
        for (const t of [this.#scene, this.#ao, this.#ao2, this.#sum, this.#mask, this.#glow, this.#glow2, this.#flow]) t?.dispose();
        for (const p of [this.#aoPass, this.#blurPass, this.#glowPass, this.#resolvePass, this.#presentPass]) {
            (p.material as ShaderMaterial).dispose();
            p.dispose();
        }
        this.#noScreens();
        this.#red.dispose();
        this.#green.dispose();
        this.#edge.dispose();
        this.#edgeOfFlow.dispose();
    }
}
