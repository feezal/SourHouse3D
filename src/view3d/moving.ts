// What moves in a flow view: light running through the lines that carry something, and the water of the sprinklers. The house is not drawn again
// for it: these things are drawn over the finished picture, and only their clock goes on. What lies still belongs to the picture itself: the
// ground that gets wet, and the riser of a sprinkler that has come up.
import {
    BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, FloatType, FrontSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NearestFilter, RGBAFormat, Scene, ShaderMaterial, Vector2,
    type IUniform, type Side, type PerspectiveCamera, type Texture,
} from 'three';
import {sweep} from '../catalog/kit/shapes.ts';
import type {TechCategory} from '../catalog/tech.ts';
import {itemType, resolveParams} from '../catalog/index.ts';
import {flowOf, pathOf, type Flow} from '../geom/flow.ts';
import {lawnOf, wetDir, wetOf, type Wet} from '../geom/wet.ts';
import {lineLength} from '../geom/lines.ts';
import type {V3} from '../geom/mesh.ts';
import {levelOf} from '../model/doc.ts';
import type {HomeDoc, Id, Item, LineMedium} from '../model/types.ts';
import {FLOW_LAYER, type FlowColors, type FlowLines} from './flow.ts';

/** all drops of all sprinklers together, and of one of them */
const DROPS = 2000, MOST = 650;
/** how many directions of a sprinkler know how far the water comes there */
const RAYS = 180, HEAD = 5;
/** water in a pipe and what one cannot see: marks a second that pass a place */
const PACE: Record<LineMedium, number> = {power: 2.2, data: 2.2, gas: 1.2, water: 1.3, garden: 1.3, heat: 1, air: 1};
/** a mark and the gap after it, pixels where the camera looks at: kept between this and twice as much */
const SPACING = 30;
/** how close arrows can come, metres: every second, fourth … of them is shown from further away */
const STEP = 0.125;

const hidden = /* glsl */`
uniform sampler2D tDepth;
uniform vec2 size, nearFar;
float away(float d) { return nearFar.x * nearFar.y / (nearFar.y - d * (nearFar.y - nearFar.x)); }
/** 1 where nothing of the house stands before it */
float seen(float slack) { return step(away(gl_FragCoord.z), away(texture2D(tDepth, gl_FragCoord.xy / size).r) + slack); }`;

const runVert = /* glsl */`
attribute vec3 centre;
uniform float radius, least, reach;
varying float along;
varying vec3 out_, middle, skin;
void main() {
    vec4 c = modelViewMatrix * vec4(centre, 1.0);
    float need = 0.5 * least * max(-c.z, 0.01) / reach;
    along = uv.x;
    out_ = mat3(modelViewMatrix) * (position - centre) / radius;
    middle = c.xyz;
    vec4 v = modelViewMatrix * vec4(centre + (position - centre) * max(1.0, need / radius), 1.0);
    skin = v.xyz;
    gl_Position = projectionMatrix * v;
}`;
const runFrag = /* glsl */`
uniform vec3 color;
uniform vec2 span;
uniform float clock, spacing, way;
varying float along;
varying vec3 out_, middle, skin;
void main() {
    if (along < span.x || along > span.y) discard;
    // from the middle of the tube as it is seen (0) to its edge (1), also where the tube runs away from the eye
    vec3 dx = dFdx(middle), dy = dFdy(middle), t = dot(dx, dx) > dot(dy, dy) ? dx : dy;
    float across = abs(dot(out_, normalize(cross(t, skin)))), soft = fwidth(across);
    float u = way * along / spacing, per = fwidth(u);
    // along something that points at the eye nothing can be told apart
    float flat_ = 1.0 - smoothstep(0.25, 0.5, per);
    float f = fract(u - clock), tail = smoothstep(0.3, 1.0, f), a = tail * tail * smoothstep(0.0, per * 1.5, 1.0 - f);
    // it gets narrower towards its tail
    float wide = mix(0.22, 0.62, tail);
    a *= (1.0 - smoothstep(wide - soft, wide + soft, across)) * flat_;
    if (a <= 0.01) discard;
    gl_FragColor = vec4(color, 0.95 * a);
}`;

/** Where nothing may move: an arrow every now and then, flat to the eye, pointing where the line goes as one sees it. */
const arrowVert = /* glsl */`
attribute vec3 ahead;
attribute float nth;
uniform float spacing, pixel;
uniform vec2 size;
varying vec2 at;
void main() {
    vec4 a = projectionMatrix * modelViewMatrix * vec4(position, 1.0), b = projectionMatrix * modelViewMatrix * vec4(position + ahead * 0.05, 1.0);
    vec2 d = (b.xy / b.w - a.xy / a.w) * size;
    float every = max(1.0, 2.0 * spacing / ${STEP});
    at = uv * 11.0;
    if (a.w < 0.1 || b.w < 0.1 || mod(nth, every) > 0.5 || length(d) * a.w < 0.02 * projectionMatrix[1][1] * size.y) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    d = normalize(d);
    a.xy += (d * at.x + vec2(-d.y, d.x) * at.y) * pixel * 2.0 / size * a.w;
    gl_Position = a;
}`;
const arrowFrag = /* glsl */`
uniform vec3 color, edge;
varying vec2 at;
void main() {
    // how far outside a head with a notch in its tail, pixels
    float y = abs(at.y), out_ = max(dot(vec2(at.x - 7.5, y), vec2(0.42, 0.9075)), dot(vec2(at.x + 3.0, y), vec2(-0.9, 0.43))), soft = fwidth(at.x) * 0.6;
    float a = 1.0 - smoothstep(1.4 - soft, 1.4 + soft, out_);
    if (a <= 0.01) discard;
    gl_FragColor = vec4(mix(color, edge, smoothstep(-soft, soft, out_)), a);
}`;

/** A drop's way through the air, worked out on the card: one row of the table for each sprinkler. */
const dropVert = /* glsl */`
uniform sampler2D tTable;
uniform float time, pixel;
uniform vec2 size;
attribute float row;
attribute vec3 seed;
varying vec2 at;
varying float shade;
vec4 cell(float x) { return texelFetch(tTable, ivec2(int(x), int(row)), 0); }
vec3 place(float s, vec4 nozzle, vec2 land, float rise) {
    return vec3(nozzle.x + land.x * s, nozzle.y + 4.0 * rise * s * (1.0 - s) + (nozzle.w - nozzle.y) * s * s, nozzle.z + land.y * s);
}
void main() {
    vec4 nozzle = cell(0.0), axes = cell(1.0), kind = cell(2.0), sector = cell(3.0);
    float life = time / kind.z + seed.x, s = fract(life), turn = floor(life), sent = time - s * kind.z;
    // another place at every new start
    vec2 dice = fract(seed.yz + turn * vec2(0.61803, 0.75488));
    vec2 go;
    float big = 1.0, mist = 0.0;
    if (kind.x < 1.5) {
        float whole = step(6.27, sector.y - sector.x), swing = fract(sent / kind.w), to_and_fro = 1.0 - abs(2.0 * swing - 1.0);
        // one jet that goes round, loose at its edges; and over all of it the fine drops it leaves in the air
        mist = step(1.5, kind.x + 1.0) * step(seed.y, 0.3);
        float off = (dice.x - 0.5) * 2.0, jet = mix(sector.x, sector.y, mix(to_and_fro, swing, whole)) + off * abs(off) * 0.13;
        float a = kind.x < 0.5 || mist > 0.5 ? mix(sector.x, sector.y, fract(dice.x * 7.13 + dice.y)) : clamp(jet, sector.x, sector.y);
        big = kind.x < 0.5 ? 0.3 + 0.7 * sqrt(dice.y) : 0.35 + 0.65 * sqrt(dice.y);
        go = vec2(sin(a), cos(a)) * sector.z * big;
    } else {
        float swing = abs(2.0 * fract(sent / kind.w) - 1.0);
        go = vec2((dice.x - 0.5) * sector.z, clamp(swing + (dice.y - 0.5) * 0.06, 0.02, 1.0) * sector.w);
        big = 0.45 + 0.55 * go.y / sector.w;
    }
    float far = length(go), angle = atan(go.x, go.y);
    if (angle < sector.x) angle += 6.2831853;
    float free = cell(${HEAD}.0 + clamp((angle - sector.x) / (sector.y - sector.x), 0.0, 1.0) * ${RAYS - 1}.0).x;
    vec2 land = axes.xy * go.y + axes.zw * go.x;
    float rise = kind.y * big, back = max(0.0, s - 0.034);
    vec4 a = projectionMatrix * viewMatrix * vec4(place(back, nozzle, land, rise), 1.0), b = projectionMatrix * viewMatrix * vec4(place(s, nozzle, land, rise), 1.0);
    // the wall of the house stops it
    if (far * s > free || a.w < 0.1 || b.w < 0.1) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec2 p = a.xy / a.w, q = b.xy / b.w, d = (q - p) * size;
    d = length(d) > 0.01 ? normalize(d) : vec2(1.0, 0.0);
    // as thick as a splash, and never thinner than one can see
    float wide = clamp(mix(0.011, 0.008, mist) * projectionMatrix[1][1] * size.y * 0.5 / b.w, 0.95 * pixel, 2.4 * pixel);
    vec4 c = mix(a, b, uv.x);
    c.xy += (vec2(-d.y, d.x) * (uv.y - 0.5) * 2.0 + d * (uv.x - 0.5) * 1.2) * wide / size * 2.0 * c.w;
    gl_Position = c;
    at = uv;
    shade = mix(1.0, 0.5, mist) * smoothstep(0.0, 0.05, s) * (1.0 - 0.5 * smoothstep(0.9, 1.0, s));
}`;
const dropFrag = /* glsl */`
uniform vec3 color;
uniform float strength;
varying vec2 at;
varying float shade;
${hidden}
void main() {
    float y = abs(at.y - 0.5) * 2.0, a = (1.0 - smoothstep(0.35, 1.0, y)) * smoothstep(0.0, 0.7, at.x) * (1.0 - smoothstep(0.88, 1.0, at.x));
    a *= shade * strength * seen(0.05);
    if (a <= 0.01) discard;
    gl_FragColor = vec4(color, a);
}`;
/** The ground that gets wet, and the still veil of water where no drops fly. */
const areaVert = /* glsl */`
attribute float rim;
varying float border;
void main() { border = rim; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const areaFrag = /* glsl */`
uniform vec3 color;
uniform float alpha, light, edged;
varying float border;
${hidden}
void main() {
    float line = edged * (1.0 - smoothstep(0.5, 1.6, (1.0 - border) / max(fwidth(border), 1e-6)));
    float a = mix(alpha, min(1.0, alpha * 3.2), line) * seen(0.06);
    if (a <= 0.005) discard;
    gl_FragColor = vec4(color * light, a);
}`;

interface Shared { tDepth: IUniform<Texture | null>; size: IUniform<Vector2>; nearFar: IUniform<Vector2>; reach: IUniform<number>; clock: IUniform<number>; time: IUniform<number>; pixel: IUniform<number>; spacing: IUniform<number>; light: IUniform<number> }
type Kind = 'fan' | 'jet' | 'box';
interface Rain { item: Item; wet: Wet; base: number; lawn: number; kind: Kind }
const kindOf = (w: Wet): Kind => ('size' in w.spray ? 'box' : w.spray.turns ? 'jet' : 'fan');
/** How long a drop is in the air, a little slower than it is, so that the eye can follow; and how long a turn of the head takes. */
const flightOf = (r: Rain): number => 1.25 * Math.sqrt((8 * Math.max(0.15, r.wet.rise)) / 9.81), turnOf = (r: Rain): number => (r.kind === 'box' ? 16 : 10);

const fill = (positions: number[], indices: number[], rim?: number[]): BufferGeometry => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    if (rim) g.setAttribute('rim', new BufferAttribute(new Float32Array(rim), 1));
    g.setIndex(indices);
    return g;
};

export class Moving {
    /** drawn over the finished picture */
    readonly #over = new Scene();
    /** in the picture, on the layer of what stands out */
    readonly group = new Group();
    readonly #colors: FlowColors;
    readonly #u: Shared = {
        tDepth: {value: null}, size: {value: new Vector2(1, 1)}, nearFar: {value: new Vector2(0.1, 100)}, reach: {value: 500}, clock: {value: 0}, time: {value: 0}, pixel: {value: 1}, spacing: {value: 0.5}, light: {value: 1},
    };
    /** one clock for each medium, all in step */
    readonly #clocks = new Map<number, IUniform<number>>();
    readonly #water = {value: new Color()};
    readonly #drop = {value: new Color()};
    readonly #mark = {value: new Color()};
    readonly #ink = {value: new Color()};
    #known: {flow: Flow; category: TechCategory; key: string} | null = null;
    #moves = false;
    readonly #few: boolean;

    /** `few`: a weak device, which shows the water as a veil instead of drops */
    constructor(colors: FlowColors, few: boolean) {
        this.#colors = colors;
        this.#few = few;
        this.group.matrixAutoUpdate = false;
    }
    /** Something runs: the clock has to go on. */
    get moves(): boolean { return this.#moves; }

    /** In step with the house and the lines. `calm`: nothing may move. True when something in the picture itself is another one now. */
    sync(doc: HomeDoc, category: TechCategory | null, lines: FlowLines, changed: boolean, calm: boolean, shows: (levelId: Id) => boolean, lift: (levelId: Id) => number): boolean {
        if (!category) {
            if (!this.#known) return false;
            this.#clear();
            this.#known = null;
            this.#moves = false;
            return true;
        }
        const flow = flowOf(doc), key = `${calm} ${doc.levels.map(l => (shows(l.id) ? lift(l.id) : 'x')).join()}`;
        if (!changed && this.#known?.flow === flow && this.#known.category === category && this.#known.key === key) return false;
        this.#known = {flow, category, key};
        this.#clear();
        for (const {line, geometry, radius, y, length} of lines.tubes()) {
            const runs = flow.lines.get(line.id) ?? [], stretch = length / (lineLength(line) || 1);
            for (const s of runs) this.#run(geometry, radius, y, line.medium, Math.min(s.from, s.till) * stretch, Math.max(s.from, s.till) * stretch, s.from < s.till ? 1 : -1, calm);
            if (line.kind === 'drip' && category === 'garden') for (const s of runs) this.#soaked(pathOf(line, s).map((p): V3 => [p.x, (levelOf(doc, line.levelId)?.elevation ?? 0) + y + p.z, p.y]));
        }
        if (category === 'garden') {
            const rains: Rain[] = [];
            for (const item of Object.values(doc.items)) {
                const wet = !item.hidden && shows(item.levelId) ? wetOf(doc, item.id) : null;
                if (!wet) continue;
                const base = (levelOf(doc, item.levelId)?.elevation ?? 0) + lift(item.levelId), r: Rain = {item, wet, base, lawn: lawnOf(doc, item), kind: kindOf(wet)}, on = flow.takes.has(item.id);
                this.#area(r, on);
                if (!on) continue;
                rains.push(r);
                this.#riser(r);
            }
            if (rains.length) {
                if (this.#few || calm) for (const r of rains) this.#veil(r);
                else this.#drops(rains);
            }
        }
        this.#moves = !calm && this.#over.children.length > 0;
        return true;
    }

    /** The camera and the canvas the next picture is drawn for. `focus`: how far away is what one looks at. */
    look(camera: PerspectiveCamera, focus: number, depth: Texture | null, canvas: {width: number; height: number}, pixel: number, exposure: number): void {
        const u = this.#u, k = camera.projectionMatrix.elements[5]!;
        u.tDepth.value = depth;
        u.size.value.set(canvas.width, canvas.height);
        u.nearFar.value.set(camera.near, camera.far);
        u.reach.value = (k * canvas.height) / 2 / pixel;
        u.pixel.value = pixel;
        u.light.value = 1 / exposure;
        // in steps of two: a distance that changes with the camera would let the marks crawl
        u.spacing.value = 2 ** Math.ceil(Math.log2((SPACING * focus) / u.reach.value));
    }
    /** The time on all clocks, seconds. */
    at(seconds: number): void {
        for (const [pace, c] of this.#clocks) c.value = (seconds * pace) % 1;
        this.#u.time.value = seconds % 3600;
    }
    draw(renderer: {render(s: Scene, c: PerspectiveCamera): void; autoClear: boolean}, camera: PerspectiveCamera): void {
        if (!this.#over.children.length) return;
        const clear = renderer.autoClear;
        renderer.autoClear = false;
        renderer.render(this.#over, camera);
        renderer.autoClear = clear;
    }
    get empty(): boolean { return !this.#over.children.length; }
    /** The colours are others now (light, dark). What is drawn over the picture has them as the screen has them. */
    paint(): void {
        const {medium, paper} = this.#colors, dark = paper.r + paper.g + paper.b < 1.2, white = new Color(1, 1, 1), screen = (c: Color): Color => c.clone().convertLinearToSRGB();
        // the blue of the pipes, a little towards the green of a pool: on the pale lawn it would look violet
        const water = medium.water.clone().lerp(new Color(0.02, 0.45, 0.62), 0.6);
        this.#water.value.copy(water);
        this.#drop.value.copy(screen(water)).lerp(white, dark ? 0.65 : 0.1);
        this.#mark.value.copy(white);
        this.#ink.value.copy(dark ? new Color(0.05, 0.06, 0.07) : new Color(0.12, 0.14, 0.16));
    }

    #clear(): void {
        for (const o of [...this.#over.children, ...this.group.children] as Mesh[]) {
            // the tubes belong to the lines
            if (!o.userData.borrowed) o.geometry.dispose();
            (o.material as ShaderMaterial).dispose();
            (o.userData.table as Texture | undefined)?.dispose();
            o.removeFromParent();
        }
    }
    #put(m: Mesh, order: number, over: boolean): void {
        m.renderOrder = order;
        m.frustumCulled = false;
        if (over) this.#over.add(m);
        else {
            m.layers.set(FLOW_LAYER);
            this.group.add(m);
        }
    }
    #material(vertexShader: string, fragmentShader: string, uniforms: Record<string, IUniform>, side: Side = DoubleSide): ShaderMaterial {
        return new ShaderMaterial({vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, transparent: true, side, toneMapped: false});
    }
    #run(geometry: BufferGeometry, radius: number, y: number, medium: LineMedium, from: number, till: number, way: number, calm: boolean): void {
        const pace = PACE[medium], {reach, spacing, size, pixel} = this.#u;
        if (!this.#clocks.has(pace)) this.#clocks.set(pace, {value: 0});
        const m = calm
            ? new Mesh(arrowsOn(geometry, from, till, way), this.#material(arrowVert, arrowFrag, {spacing, size, pixel, color: this.#mark, edge: this.#ink}))
            : new Mesh(geometry, this.#material(runVert, runFrag, {
                radius: {value: radius}, least: {value: 7}, reach, spacing, color: this.#mark, span: {value: new Vector2(from, till)}, way: {value: way}, clock: this.#clocks.get(pace)!,
            }, FrontSide));
        m.position.y = y;
        m.userData.run = true;
        m.userData.borrowed = !calm;
        this.#put(m, 1, true);
    }

    #veiled(alpha: number, edged: boolean, color = this.#water, light: IUniform<number> = this.#u.light): ShaderMaterial {
        const {tDepth, size, nearFar} = this.#u;
        return this.#material(areaVert, areaFrag, {tDepth, size, nearFar, light, color, alpha: {value: alpha}, edged: {value: edged ? 1 : 0}});
    }
    /** What gets wet, on the lawn: pale while nothing runs there. */
    #area({wet, base, lawn}: Rain, on: boolean): void {
        const y = base + lawn + 0.02, p = [wet.at.x, y, wet.at.y], rim = [0], index: number[] = [];
        wet.rays.forEach((r, k) => {
            p.push(wet.at.x + r.u.x * r.reach, y, wet.at.y + r.u.y * r.reach);
            rim.push(1);
            if (k) index.push(0, k, k + 1);
        });
        this.#put(new Mesh(fill(p, index, rim), this.#veiled(on ? 0.17 : 0.05, true)), -2, false);
    }
    /** The ground along a drip line, a hand's breadth to each side. */
    #soaked(path: V3[]): void {
        const p: number[] = [], index: number[] = [], W = 0.15;
        path.forEach((c, k) => {
            const a = path[Math.max(0, k - 1)]!, b = path[Math.min(path.length - 1, k + 1)]!, x = b[0] - a[0], z = b[2] - a[2], l = Math.hypot(x, z) || 1;
            p.push(c[0] - (z / l) * W, c[1], c[2] + (x / l) * W, c[0] + (z / l) * W, c[1], c[2] - (x / l) * W);
            if (k) index.push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k, 2 * k - 1, 2 * k + 1);
        });
        this.#put(new Mesh(fill(p, index), this.#veiled(0.34, false)), -1, false);
    }
    /** A pop-up sprinkler has come up while it waters, whatever the document says: that is drawn here and stored nowhere. */
    #riser({item, wet, base}: Rain): void {
        const type = itemType(item.type)!, top = item.elevation + item.h;
        if (wet.height - top < 0.03 || resolveParams(type, item.params)['up'] === true) return;
        const m = sweep([[wet.at.x, base + top - 0.01, wet.at.y], [wet.at.x, base + wet.height + 0.006, wet.at.y]], 0.011, {sides: 10});
        this.#put(new Mesh(fill([...m.positions], [...m.indices]), this.#veiled(1, false, {value: new Color('#3c4346')})), 0, false);
    }
    /** Where no drops fly: the outer skin of the water, seen through. */
    #veil({wet, base, lawn}: Rain): void {
        const p: number[] = [], rim: number[] = [], index: number[] = [], N = 12, y0 = base + wet.height, y1 = base + lawn;
        for (const [k, r] of wet.rays.entries()) for (let i = 0; i <= N; i++) {
            const s = i / N, far = r.free * s, near = Math.min(far, r.reach), at = near / (r.free || 1);
            p.push(wet.at.x + r.u.x * near, Math.max(y1, y0 + 4 * wet.rise * at * (1 - at) + (y1 - y0) * at * at), wet.at.y + r.u.y * near);
            rim.push(0);
            if (k && i) { const a = k * (N + 1) + i, b = a - N - 1; index.push(b - 1, a - 1, b, b, a - 1, a); }
        }
        this.#put(new Mesh(fill(p, index, rim), this.#veiled(0.13, false, this.#drop, {value: 1})), 0, true);
    }
    /** Every drop of every sprinkler, one mesh for all. */
    #drops(rains: readonly Rain[]): void {
        const width = HEAD + RAYS, table = new Float32Array(width * rains.length * 4);
        // the larger ones get more of them
        const sizes = rains.map(r => 2 + Math.sqrt(r.wet.area)), all = sizes.reduce((a, b) => a + b, 0), counts = sizes.map(s => Math.min(MOST, Math.floor((DROPS * s) / all)));
        const rows = new Float32Array(counts.reduce((a, b) => a + b, 0)), seeds = new Float32Array(rows.length * 3);
        let n = 0;
        for (const [row, r] of rains.entries()) {
            const {wet, item, base, lawn} = r, {spray} = wet, front = wetDir(item, 0), side = wetDir(item, 90), o = row * width * 4;
            const from = 'reach' in spray ? spray.from : -90, to = 'reach' in spray ? spray.to : 90, rad = Math.PI / 180;
            table.set([
                wet.at.x, base + wet.height, wet.at.y, base + lawn, front.x, front.y, side.x, side.y,
                r.kind === 'fan' ? 0 : r.kind === 'jet' ? 1 : 2, wet.rise, flightOf(r), turnOf(r), from * rad, to * rad, 'reach' in spray ? spray.reach : spray.size[0], 'reach' in spray ? 0 : spray.size[1],
            ], o);
            // the rays are not evenly apart: beside the corners of the house there are more
            const angles = wet.rays.map(q => q.reach), count = wet.rays.length, turned = wet.rays.map((q, k) => (k === 0 ? from : k === count - 1 ? to : angleOf(q.u, front, side, from)));
            for (let k = 0, i = 0; k < RAYS; k++) {
                const a = from + ((to - from) * k) / (RAYS - 1);
                while (i < count - 2 && turned[i + 1]! < a) i++;
                table[o + (HEAD + k) * 4] = Math.min(angles[i]!, angles[i + 1]!) + 0.02;
            }
            for (let k = 0; k < counts[row]!; k++, n++) {
                rows[n] = row;
                seeds.set([(k + 0.5) / counts[row]!, (k * 0.61803398875) % 1, (k * 0.75487766625 + 0.3) % 1], n * 3);
            }
        }
        const tex = new DataTexture(table, width, rains.length, RGBAFormat, FloatType);
        tex.minFilter = tex.magFilter = NearestFilter;
        tex.needsUpdate = true;
        const g = new InstancedBufferGeometry();
        g.setAttribute('position', new BufferAttribute(new Float32Array(12), 3));
        g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
        g.setIndex([0, 1, 2, 0, 2, 3]);
        g.setAttribute('row', new InstancedBufferAttribute(rows, 1));
        g.setAttribute('seed', new InstancedBufferAttribute(seeds, 3));
        g.instanceCount = rows.length;
        const {tDepth, size, nearFar, time, pixel} = this.#u, m = new Mesh(g, this.#material(dropVert, dropFrag, {tDepth, size, nearFar, time, pixel, tTable: {value: tex}, color: this.#drop, strength: {value: 0.85}}));
        m.userData.table = tex;
        this.#put(m, 2, true);
    }
    /** for the tests: how many drops there are, and how many meshes */
    get facts(): {drops: number; veils: number; runs: number} {
        const all = this.#over.children as Mesh[], drops = all.find(m => m.userData.table);
        return {drops: drops ? (drops.geometry as InstancedBufferGeometry).instanceCount : 0, runs: all.filter(m => m.userData.run).length, veils: all.filter(m => !m.userData.table && !m.userData.run).length};
    }
    dispose(): void { this.#clear(); }
}
/** Places for arrows along the middle of a tube, as that lies there with its bends. */
function arrowsOn(tube: BufferGeometry, from: number, till: number, way: number): BufferGeometry {
    const centre = tube.getAttribute('centre'), uv = tube.getAttribute('uv'), axis: {s: number; p: V3}[] = [];
    for (let i = 0; i < uv.count; i++) {
        const s = uv.getX(i);
        if (!axis.length || s > axis.at(-1)!.s + 1e-5) axis.push({s, p: [centre.getX(i), centre.getY(i), centre.getZ(i)]});
    }
    const p: number[] = [], ahead: number[] = [], nth: number[] = [], uvs: number[] = [], index: number[] = [], count = Math.max(1, Math.floor((till - from) / STEP));
    for (let n = 0, k = 0; n < count; n++) {
        // the first one in the middle of a short piece, and never on its very end
        const s = count === 1 ? (from + till) / 2 : from + (n + 0.5) * STEP;
        while (k < axis.length - 2 && axis[k + 1]!.s < s) k++;
        const a = axis[k], b = axis[k + 1];
        if (!a || !b) break;
        const t = (s - a.s) / (b.s - a.s), d = b.p.map((v, i) => ((v - a.p[i]!) / (b.s - a.s)) * way);
        for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
            p.push(...a.p.map((v, i) => v + (b.p[i]! - v) * t));
            ahead.push(...d);
            nth.push(n - (count >> 1));
            uvs.push(x, y);
        }
        index.push(...[0, 1, 2, 0, 2, 3].map(i => n * 4 + i));
    }
    const g = fill(p, index);
    g.setAttribute('ahead', new BufferAttribute(new Float32Array(ahead), 3));
    g.setAttribute('nth', new BufferAttribute(new Float32Array(nth), 1));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    return g;
}
/** A direction on the plan as the sprinkler counts it, in degrees from `from` on. */
function angleOf(u: {x: number; y: number}, front: {x: number; y: number}, side: {x: number; y: number}, from: number): number {
    const a = (Math.atan2(u.x * side.x + u.y * side.y, u.x * front.x + u.y * front.y) * 180) / Math.PI;
    return a < from - 1e-6 ? a + 360 : a;
}
