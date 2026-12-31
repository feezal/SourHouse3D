// Daylight in the rooms while one walks through them: every window is a lamp as wide as itself, bright beside it and soft further in.
import {Group, SpotLight, Vector3, type Color} from 'three';
import type {Editor} from '../app/editor.ts';
import {pointInPolygon} from '../geom/vec.ts';
import type {HomeDoc, Id} from '../model/types.ts';
import type {HouseScene} from './scene.ts';
import {halton} from './stage.ts';

/** a hole with sky behind it */
export interface Pane { id: Id; levelId: Id; /** how much higher than it is it is drawn, which is where `centre` is */ lift: number; centre: Vector3; /** unit vector, to either side */ normal: Vector3; width: number; height: number; /** 0…1, what the shutter leaves */ open: number }

const ANGLE = 1.32;

/** The room a point is in; without a storey: the highest one that has it, up into the roof. */
export function roomAt(doc: HomeDoc, p: {x: number; y: number; z: number}, levelId?: Id): Id | null {
    let best: Id | null = null, height = -Infinity;
    for (const r of Object.values(doc.rooms)) {
        if (!r.auto || (levelId && r.levelId !== levelId)) continue;
        const l = doc.levels.find(x => x.id === r.levelId);
        if (!l || l.hidden || p.y < l.elevation - 0.1 || p.y > l.elevation + l.height + 3 || l.elevation < height) continue;
        if (!pointInPolygon({x: p.x, y: p.z}, r.polygon)) continue;
        best = r.id;
        height = l.elevation;
    }
    return best;
}

export class WindowLight {
    readonly group = new Group();
    /** 0 = outside … 1 = in a room: eyes get used to it */
    inside = 0;
    #editor: Editor;
    #house: HouseScene;
    #pool: SpotLight[] = [];
    #lit: {pane: Pane; inward: Vector3}[] = [];
    #count: number;
    #key = '';

    /** `units`: how many textures a material may use; every light needs one for its shadow. */
    constructor(editor: Editor, house: HouseScene, units: number) {
        this.#editor = editor;
        this.#house = house;
        this.#count = units > 16 ? 5 : 3;
        this.group.visible = false;
    }

    /** One step of getting used to the light; true while it goes on. */
    adapt(eye: Vector3 | null, dt: number, still: boolean): boolean {
        const goal = eye && roomAt(this.#editor.store.doc, eye) ? 1 : 0;
        if (goal === this.inside) return false;
        this.inside += (goal - this.inside) * (still ? 1 : 1 - Math.exp(-dt / 0.25));
        if (Math.abs(goal - this.inside) < 0.02) this.inside = goal;
        return true;
    }

    /** The windows nearest to the eye; `changed`: the house is another one. True when the picture is out of date. */
    place(eye: Vector3, sky: Color, dark: number, changed: boolean): boolean {
        const on = this.inside > 0.5 && this.#editor.settings.quality !== 'low' && dark < 0.8;
        if (!on) {
            const was = this.group.visible;
            this.group.visible = false;
            this.#key = '';
            return was;
        }
        const lit = this.#house.panes().flatMap(pane => {
            if (pane.open <= 0.02) return [];
            const to = [1, -1].filter(s => roomAt(this.#editor.store.doc, pane.centre.clone().addScaledVector(pane.normal, 0.45 * s), pane.levelId));
            // a glazed door between two rooms brings no daylight
            return to.length === 1 ? [{pane, inward: pane.normal.clone().multiplyScalar(to[0]!)}] : [];
        }).toSorted((a, b) => a.pane.centre.distanceToSquared(eye) - b.pane.centre.distanceToSquared(eye)).slice(0, this.#count);
        const key = `${lit.map(l => l.pane.id + l.pane.open).toSorted().join()}|${sky.getHexString()}|${dark.toFixed(2)}`;
        if (key === this.#key && !changed) return false;
        this.#key = key;
        this.#lit = lit;
        while (this.#pool.length < this.#count) {
            const l = new SpotLight('#ffffff', 0, 14, ANGLE, 1, 2);
            l.layers.enableAll();
            l.castShadow = true;
            l.shadow.mapSize.set(1024, 1024);
            l.shadow.autoUpdate = false;
            l.shadow.camera.near = 0.05;
            l.shadow.bias = -0.002;
            l.shadow.normalBias = 0.03;
            l.shadow.radius = 5;
            this.#pool.push(l);
            this.group.add(l, l.target);
        }
        this.group.visible = true;
        this.#pool.forEach((l, i) => {
            const w = lit[i];
            // the sky in the window, as wide as the window; a little more for what the garden sends up
            l.intensity = w ? 4.2 * w.pane.width * w.pane.height * w.pane.open : 0;
            l.color.copy(sky);
        });
        this.live();
        return true;
    }
    /** For a frame that stands alone. */
    live(): void {
        this.#aim(0.5, 0.5);
    }
    /** For frame `i` of the picture at rest: the light comes from another spot in each window. */
    refine(i: number): void {
        if (this.group.visible) this.#aim(halton(i, 2), halton(i, 5));
    }
    #aim(u: number, v: number): void {
        this.#lit.forEach(({pane, inward}, i) => {
            const l = this.#pool[i]!, side = new Vector3(-inward.z, 0, inward.x);
            if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
            side.normalize();
            const up = new Vector3().crossVectors(side, inward);
            l.position.copy(pane.centre).addScaledVector(inward, 0.12)
                .addScaledVector(side, (u - 0.5) * pane.width * 0.9).addScaledVector(up, (v - 0.5) * pane.height * 0.9);
            // sky comes from above: it falls to the floor rather than to the ceiling
            l.target.position.copy(l.position).add(inward).setY(l.position.y + inward.y - 0.25);
            l.updateMatrixWorld();
            l.target.updateMatrixWorld();
            l.shadow.needsUpdate = true;
        });
    }
    dispose(): void {
        for (const l of this.#pool) l.dispose();
    }
}
