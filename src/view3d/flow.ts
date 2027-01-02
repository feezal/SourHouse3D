// The lines of a flow view: tubes in the colour of what runs in them, seen through everything and never thinner on the screen than one can
// follow. They hang in the scene on a layer of their own, which only the picture's second pass draws (picture.ts).
import {AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, ShaderMaterial, type IUniform} from 'three';
import {sweep} from '../catalog/kit/shapes.ts';
import {categoryOf, type TechCategory} from '../catalog/tech.ts';
import {archOf, centreOf, lineLength} from '../geom/lines.ts';
import type {MeshData, V3} from '../geom/mesh.ts';
import {levelOf} from '../model/doc.ts';
import type {HomeDoc, Id, Line, LineMedium} from '../model/types.ts';

/** what is drawn over the pale house; the picture's outlines have 30 */
export const FLOW_LAYER = 29;
/** how wide they are at least, pixels of the page, and how much paper is seen on both sides together */
const LEAST = 4, RIM = 3;
/** and where something runs through them, which has to be seen in there */
const RUNNING = 7;
/** a hop through the air: how thick it is up close, and how long a dash with its gap is, metres */
const HOP = 0.012, DASH = 0.3;

const vert = /* glsl */`
attribute vec3 centre;
uniform float radius, least, reach;
varying float along;
void main() {
    vec4 c = modelViewMatrix * vec4(centre, 1.0);
    // half the least width at this distance, in metres; reach: what one metre at one metre's distance is on the page, pixels
    float need = 0.5 * least * max(-c.z, 0.01) / reach;
    along = uv.x;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(centre + (position - centre) * max(1.0, need / radius), 1.0);
}`;
const frag = /* glsl */`
uniform vec3 color;
uniform float dash, light;
varying float along;
void main() {
    if (dash > 0.0 && fract(along / dash) > 0.6) discard;
    gl_FragColor = vec4(color * light, 1.0);
}`;

/** A tube that knows its middle line, so that it can be drawn wider without its corners coming apart. */
function tube(l: Line, elevation: number): {geometry: BufferGeometry; radius: number} | null {
    const path = (l.kind === 'radio' ? archOf(l) : centreOf(l)).map((p): V3 => [p.x, elevation + p.z, p.y]);
    if (path.length < 2) return null;
    const radius = Math.max(l.diameter, HOP) / 2, of = (r: number): MeshData => sweep(path, r, {sides: l.diameter < 0.06 ? 8 : 16}), m = of(radius), g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(m.positions, 3));
    g.setAttribute('centre', new BufferAttribute(of(1e-7).positions, 3));
    g.setAttribute('uv', new BufferAttribute(m.uvs, 2));
    g.setIndex(new BufferAttribute(m.indices, 1));
    return {geometry: g, radius};
}

/** What the picture needs to draw them. */
export interface FlowColors { medium: Record<LineMedium, Color>; paper: Color }
interface Drawn { line: Line; elevation: number; body: Mesh<BufferGeometry, ShaderMaterial>; rim: Mesh<BufferGeometry, ShaderMaterial> }

export class FlowLines {
    readonly group = new Group();
    #drawn = new Map<Id, Drawn>();
    /** the same for all of them */
    #reach: IUniform<number> = {value: 500};
    #light: IUniform<number> = {value: 1};
    #colors: FlowColors;

    constructor(colors: FlowColors) {
        this.#colors = colors;
        this.group.matrixAutoUpdate = false;
    }
    /** In step with the house; true when something of it is another one now. `category` null: there is no flow view, and nothing is kept. */
    sync(doc: HomeDoc, category: TechCategory | null, shows: (levelId: Id) => boolean, lift: (levelId: Id) => number, runs?: {has(id: Id): boolean}): boolean {
        if (!category && !this.#drawn.size) return false;
        let changed = false;
        const gone = new Set(this.#drawn.keys());
        if (category) for (const l of Object.values(doc.lines)) {
            if (l.hidden || l.points.length < 2 || categoryOf(l.medium) !== category) continue;
            const elevation = levelOf(doc, l.levelId)?.elevation ?? 0;
            let d = this.#drawn.get(l.id);
            if (!d || d.line !== l || d.elevation !== elevation) {
                if (d) this.#drop(d);
                this.#drawn.delete(l.id);
                changed = true;
                const made = this.#make(l, elevation);
                if (!made) continue;
                this.#drawn.set(l.id, d = made);
            }
            gone.delete(l.id);
            const on = shows(l.levelId), y = lift(l.levelId), least = runs?.has(l.id) ? RUNNING : LEAST, {least: wide} = d.body.material.uniforms;
            if (d.body.visible === on && d.body.position.y === y && wide!.value === least) continue;
            wide!.value = least;
            d.rim.material.uniforms.least!.value = least + RIM;
            d.body.visible = d.rim.visible = on;
            d.body.position.y = d.rim.position.y = y;
            changed = true;
        }
        for (const id of gone) {
            const d = this.#drawn.get(id);
            if (d) this.#drop(d);
            changed = this.#drawn.delete(id) || changed;
        }
        return changed;
    }
    /** The view's height on the page and the exposure it is shown with: a line has the colour of its medium at every hour. */
    look(projection: number, height: number, exposure: number): void {
        this.#reach.value = (projection * height) / 2;
        this.#light.value = 1 / exposure;
    }
    /** The colours are others now (light, dark). */
    paint(): void {
        for (const d of this.#drawn.values()) this.#color(d);
    }
    meshOf(id: Id): Mesh | null {
        const d = this.#drawn.get(id);
        return d?.body.visible ? d.body : null;
    }

    /** What is seen of them, for whoever lets something run through: `length` as it is drawn, metres. */
    *tubes(): Iterable<{line: Line; geometry: BufferGeometry; radius: number; y: number; length: number}> {
        for (const {line, body} of this.#drawn.values()) if (body.visible) {
            yield {line, geometry: body.geometry, radius: body.material.uniforms.radius!.value as number, y: body.position.y, length: lineLength({points: line.kind === 'radio' ? archOf(line) : centreOf(line)})};
        }
    }

    #make(l: Line, elevation: number): Drawn | null {
        const t = tube(l, elevation);
        if (!t) return null;
        const mesh = (least: number, order: number): Mesh<BufferGeometry, ShaderMaterial> => {
            const m = new Mesh(t.geometry, new ShaderMaterial({
                vertexShader: vert, fragmentShader: frag, depthTest: false, depthWrite: false, transparent: true, side: DoubleSide,
                uniforms: {radius: {value: t.radius}, least: {value: least}, reach: this.#reach, light: this.#light, color: {value: new Color()}, dash: {value: l.kind === 'radio' ? DASH : 0}},
            }));
            m.renderOrder = order;
            m.layers.set(FLOW_LAYER);
            // it may be wider than its geometry says
            m.frustumCulled = false;
            this.group.add(m);
            return m;
        };
        // all the paper first: where two meet no edge runs across
        const d: Drawn = {line: l, elevation, rim: mesh(LEAST + RIM, 1), body: mesh(LEAST, 2)};
        // for the outline of what is selected: as wide as it is seen
        d.body.userData.mask = (color: Color): ShaderMaterial => {
            const m = d.body.material.clone();
            Object.assign(m.uniforms, {reach: this.#reach, light: {value: 1}, color: {value: color}});
            m.blending = AdditiveBlending;
            return m;
        };
        this.#color(d);
        return d;
    }
    #color({line: {medium, role}, body, rim}: Drawn): void {
        const {medium: of, paper} = this.#colors;
        // the way back is the cold one
        body.material.uniforms.color!.value = role === 'return' ? of.water : of[medium] ?? of.air;
        rim.material.uniforms.color!.value = paper;
    }
    #drop({body, rim}: Drawn): void {
        body.geometry.dispose();
        for (const m of [body, rim]) {
            m.removeFromParent();
            m.material.dispose();
        }
    }
}
