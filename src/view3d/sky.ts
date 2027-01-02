// Daylight: the sky, the sun and the ambient light made from the same sky. Colours are display-referred (1 = white wall in the
// sun), chosen by the sun's height; so a painted wall keeps its colour at every hour.
import {
    BackSide, Color, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3, type Texture, type WebGLRenderer, type WebGLRenderTarget,
} from 'three';

interface Key { e: number; zenith: string; horizon: string; glow: string; sun: string; power: number; ambient: number; exposure: number }
const KEYS: Key[] = [
    {e: -14, zenith: '#101a36', horizon: '#26335a', glow: '#26335a', sun: '#a9bdf0', power: 0.2, ambient: 1.05, exposure: 1.5},
    {e: -6, zenith: '#1d2f5c', horizon: '#6d6582', glow: '#d98a5e', sun: '#9db4e8', power: 0.1, ambient: 0.92, exposure: 1.32},
    {e: -1, zenith: '#3a5b94', horizon: '#dba98c', glow: '#ff9d5c', sun: '#ff9a5a', power: 0.12, ambient: 0.9, exposure: 1.3},
    {e: 4, zenith: '#5583bd', horizon: '#f2cfa6', glow: '#ffc27d', sun: '#ff9f52', power: 0.8, ambient: 0.66, exposure: 1.2},
    {e: 14, zenith: '#5b8fcb', horizon: '#f0dcbd', glow: '#ffd69c', sun: '#ffc583', power: 0.88, ambient: 0.66, exposure: 1.08},
    {e: 26, zenith: '#5a92d2', horizon: '#e6e6dc', glow: '#ffe9c4', sun: '#ffe2ba', power: 0.9, ambient: 0.66, exposure: 1.01},
    {e: 40, zenith: '#5593db', horizon: '#dcebf5', glow: '#fff4dc', sun: '#fff0dc', power: 0.9, ambient: 0.7, exposure: 1},
];

const vertex = /* glsl */`
varying vec3 vDir;
void main() {
    vDir = (modelMatrix * vec4(position, 0.0)).xyz;
    vec4 p = projectionMatrix * viewMatrix * vec4(cameraPosition + vDir * 900.0, 1.0);
    gl_Position = p.xyww;
}`;
const fragment = /* glsl */`
uniform vec3 zenith, horizon, glow, ground, sunDir;
uniform float disc, clouds, soft;
varying vec3 vDir;
vec2 grad(vec2 i) {
    vec3 p = fract(i.xyx * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yzx + 33.33);
    return fract((p.xx + p.yz) * p.zy) * 2.0 - 1.0;
}
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float a = dot(grad(i), f), b = dot(grad(i + vec2(1, 0)), f - vec2(1, 0));
    float c = dot(grad(i + vec2(0, 1)), f - vec2(0, 1)), d = dot(grad(i + vec2(1, 1)), f - vec2(1, 1));
    return 0.5 + 0.8 * mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; }
    return s;
}
void main() {
    vec3 d = normalize(vDir);
    float up = max(d.y, 0.0);
    float t = 1.0 - pow(1.0 - up, 3.2);
    vec3 c = mix(horizon, zenith, t);
    float toSun = max(dot(d, sunDir), 0.0);
    float low = pow(1.0 - up, 6.0);
    c = mix(c, glow, clamp(0.75 * low * pow(toSun, 3.0) + 0.35 * pow(toSun, 24.0), 0.0, 1.0));
    if (clouds > 0.0 && d.y > 0.0) {
        vec2 q = d.xz / (d.y + 0.16) * 1.15;
        float n = smoothstep(0.5, 0.78, fbm(q * vec2(0.8, 1.25) + vec2(3.1, 7.7)));
        vec3 lit = mix(vec3(1.0), glow, 0.35) * (0.35 + 0.75 * max(horizon.g, 0.02));
        c = mix(c, lit, n * clouds * smoothstep(0.02, 0.3, d.y));
    }
    c += disc * glow * 6.0 * smoothstep(0.99985, 0.99996, dot(d, sunDir));
    // the picture's sky goes on below the horizon: the lawn fades into it. The light from all around has a ground
    if (soft > 0.0) {
        // brighter towards the sun: so the two shaded sides of a corner differ
        float side = 0.5 + 0.5 * dot(d.xz, normalize(sunDir.xz + 1e-4));
        c *= 0.78 + 0.55 * side * side;
        c = mix(c, ground * (0.86 + 0.3 * side), smoothstep(soft, -soft, d.y));
    }
    gl_FragColor = vec4(c, 1.0);
}`;

export interface Daylight {
    /** to the sun — or, at night, to the moon */
    direction: Vector3;
    color: Color;
    /** irradiance / π on a surface facing it */
    power: number;
    ambient: number;
    exposure: number;
    horizon: Color;
    /** the ambient light on a surface facing up */
    skyColor: Color;
    /** 0 = day … 1 = night: lamps matter */
    dark: number;
}

export class SkyLight {
    readonly dome: Mesh<SphereGeometry, ShaderMaterial>;
    readonly now: Daylight = {direction: new Vector3(0, 1, 0), color: new Color(), power: 1, ambient: 1, exposure: 1, horizon: new Color(), skyColor: new Color(), dark: 0};
    #envDome: Mesh<SphereGeometry, ShaderMaterial>;
    #envScene = new Scene();
    #pmrem: PMREMGenerator | null = null;
    #targets: WebGLRenderTarget[] = [];

    constructor() {
        const material = () => new ShaderMaterial({
            vertexShader: vertex, fragmentShader: fragment, side: BackSide, depthWrite: false, depthTest: true, toneMapped: false,
            uniforms: {
                zenith: {value: new Color()}, horizon: {value: new Color()}, glow: {value: new Color()}, ground: {value: new Color()},
                sunDir: {value: new Vector3(0, 1, 0)}, disc: {value: 1}, clouds: {value: 0.55}, soft: {value: 0},
            },
        });
        this.dome = new Mesh(new SphereGeometry(1, 48, 32), material());
        this.dome.frustumCulled = false;
        this.dome.renderOrder = -10;
        this.dome.raycast = () => {};
        this.#envDome = new Mesh(new SphereGeometry(1, 48, 32), material());
        this.#envDome.frustumCulled = false;
        this.#envDome.material.uniforms.disc!.value = 0;
        this.#envDome.material.uniforms.clouds!.value = 0;
        this.#envDome.material.uniforms.soft!.value = 0.35;
        this.#envScene.add(this.#envDome);
    }

    set(elevation: number, direction: Vector3): Daylight {
        let i = KEYS.findIndex(k => k.e > elevation);
        if (i < 0) i = KEYS.length;
        const a = KEYS[Math.max(0, i - 1)]!, b = KEYS[Math.min(KEYS.length - 1, i)]!;
        const k = a === b ? 0 : (elevation - a.e) / (b.e - a.e);
        const mix = (x: string, y: string) => new Color(x).lerp(new Color(y), k);
        const num = (x: number, y: number) => x + (y - x) * k;
        const n = this.now;
        const night = elevation < -4;
        n.direction.copy(direction);
        // the moon stands opposite; it gives the garden a shape at night
        if (night) n.direction.set(-direction.x, 0, -direction.z).normalize().multiplyScalar(0.62).setY(0.78).normalize();
        else if (n.direction.y < 0.035) n.direction.setY(0.035).normalize();
        n.color.copy(mix(a.sun, b.sun));
        n.power = num(a.power, b.power);
        // change from sun to moon while neither is seen
        if (elevation > -6 && elevation < 0) n.power *= Math.min(1, Math.abs(elevation + 4) / 3);
        n.ambient = num(a.ambient, b.ambient);
        n.exposure = num(a.exposure, b.exposure);
        n.horizon.copy(mix(a.horizon, b.horizon));
        n.dark = Math.min(1, Math.max(0, (6 - elevation) / 10));
        const zenith = mix(a.zenith, b.zenith), glow = mix(a.glow, b.glow);
        const u = this.dome.material.uniforms;
        u.zenith!.value.copy(zenith);
        u.horizon!.value.copy(n.horizon);
        u.glow!.value.copy(glow);
        u.sunDir!.value.copy(direction);
        u.clouds!.value = 0.6 * (1 - n.dark * 0.6);
        // the light in the rooms is a good deal greyer than the sky itself: it has been reflected by walls and ground
        const grey = (c: Color, s: number) => {
            const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
            return c.clone().lerp(new Color(l, l, l), s);
        };
        // around sunrise and sunset the whole sky is coloured, and one sees it on the walls
        const red = Math.max(0, 1 - Math.abs(elevation - 2) / 9);
        const e = this.#envDome.material.uniforms;
        const level = n.ambient / Math.max(0.05, luminance(n.horizon) * 0.45 + luminance(zenith) * 0.55);
        const day = 1 - n.dark;
        const scale = level * (0.2 + 0.8 * day ** 0.7);
        e.zenith!.value.copy(grey(zenith, 0.78 - 0.2 * red)).multiplyScalar(scale);
        e.horizon!.value.copy(grey(n.horizon, 0.45 * (1 - red))).multiplyScalar(scale * 1.12);
        n.skyColor.copy(e.zenith!.value as Color).lerp(e.horizon!.value as Color, 0.45);
        e.glow!.value.copy(glow).multiplyScalar(scale);
        e.ground!.value.setRGB(0.74, 0.7, 0.63).multiplyScalar(0.12 + 0.88 * day);
        e.sunDir!.value.copy(direction);
        return n;
    }

    /** The sky and the ground as they light things, without the sun. */
    get tones(): {zenith: Color; horizon: Color; ground: Color} {
        const u = this.#envDome.material.uniforms;
        return {zenith: u.zenith!.value as Color, horizon: u.horizon!.value as Color, ground: u.ground!.value as Color};
    }
    /** The light from all around. `sky`: how much of the sky's part is in it; what comes back from the ground always is. */
    environment(renderer: WebGLRenderer, sky = 1): Texture {
        this.#pmrem ??= new PMREMGenerator(renderer);
        const u = this.#envDome.material.uniforms, parts = [u.zenith!, u.horizon!, u.glow!].map(x => x.value as Color), whole = parts.map(c => c.clone());
        for (const c of parts) c.multiplyScalar(sky);
        const next = this.#pmrem.fromScene(this.#envScene, 0, 0.1, 2000);
        parts.forEach((c, i) => c.copy(whole[i]!));
        this.#targets.push(next);
        return next.texture;
    }
    /** What walls, floor and ceiling of a room pass on to each other: weak, even, and hardly coloured. */
    indoors(renderer: WebGLRenderer): Texture {
        this.#pmrem ??= new PMREMGenerator(renderer);
        const u = this.#envDome.material.uniforms, parts = [u.zenith!, u.horizon!, u.glow!, u.ground!].map(x => x.value as Color), whole = parts.map(c => c.clone());
        const l = luminance(this.now.skyColor), tone = [[1, 0.98, 0.95, 0.46], [1, 0.985, 0.96, 0.48], [1, 1, 1, 0], [1, 0.95, 0.88, 0.425]] as const;
        parts.forEach((c, i) => c.setRGB(tone[i]![0], tone[i]![1], tone[i]![2]).multiplyScalar(tone[i]![3] * l));
        const next = this.#pmrem.fromScene(this.#envScene, 0, 0.1, 2000);
        parts.forEach((c, i) => c.copy(whole[i]!));
        this.#targets.push(next);
        return next.texture;
    }
    /** Before new ones are made for another hour. */
    forget(): void {
        for (const t of this.#targets.splice(0)) t.dispose();
    }
    /** What it keeps between two is gone with the graphics card's memory. */
    reload(): void {
        this.#pmrem?.dispose();
        this.#pmrem = null;
    }
    dispose(): void {
        this.forget();
        this.#pmrem?.dispose();
        for (const d of [this.dome, this.#envDome]) {
            d.geometry.dispose();
            d.material.dispose();
        }
    }
}
const luminance = (c: Color): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
