// Which moving pictures go on, and how: only those somebody can see. While the camera moves the whole is drawn at every step and they are part of it;
// when it rests, only the screens are drawn anew (picture.ts), as often as their pictures change.
import {Frustum, Matrix4, Vector3, type PerspectiveCamera} from 'three';
import {plays} from '../app/motion.ts';
import type {Id} from '../model/types.ts';
import type {OwnPictures} from './own-pictures.ts';
import type {Lit} from './picture.ts';
import type {HouseScene} from './scene.ts';

/** a screen smaller than this on ours (pixels) may stand still: nobody sees what is on it */
const SMALLEST = 5;
/** Behind glass a screen cannot be drawn alone, so the whole picture is: not as often. */
const VEILED = 100;

type Screen = ReturnType<HouseScene['screens']>[number];
/** The corners of its sheet in the world, from the lower left one round. */
const cornersOf = ({mesh}: Screen): Vector3[] => {
    const p = mesh.geometry.attributes.position!;
    return [0, 1, 2, 3].map(i => new Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld));
};

export class Telly {
    #own: OwnPictures;
    #all: Screen[] = [];
    #seen: (Screen & {veiled: boolean})[] = [];
    #drawn = 0;
    constructor(own: OwnPictures) {
        this.#own = own;
    }
    /** The house is another one, or other storeys of it are shown. */
    find(screens: Screen[]): void {
        this.#all = screens;
        this.#seen = this.#seen.filter(s => screens.some(x => x.mesh === s.mesh && x.asset === s.asset));
    }
    get any(): boolean {
        return this.#all.length > 0;
    }
    /** Who is seen from here. `house`: the camera rests, and it is worth asking what is in between. */
    look(camera: PerspectiveCamera, height: number, house: HouseScene | null): void {
        if (!this.#all.length) return void (this.#seen = []);
        const view = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)), eye = camera.getWorldPosition(new Vector3());
        this.#seen = this.#all.flatMap(s => {
            if (!plays(s.asset)) return [];
            const c = cornersOf(s), normal = c[1]!.clone().sub(c[0]!).cross(c[3]!.clone().sub(c[0]!)), way = eye.clone().sub(c[0]!), size = c[0]!.distanceTo(c[2]!);
            // the corners of a mirrored one go round the other way
            if (normal.dot(way) * (s.mesh.matrixWorld.determinant() < 0 ? -1 : 1) <= 0 || !view.intersectsObject(s.mesh)) return [];
            if (size * camera.projectionMatrix.elements[5]! * height / 2 / Math.max(0.01, way.length()) < SMALLEST) return [];
            const sight = house?.between(eye, c) ?? 'clear';
            return sight === 'hidden' ? [] : [{...s, veiled: sight === 'veiled'}];
        });
    }
    #ids(): Set<Id> {
        return new Set(this.#seen.map(s => s.asset));
    }
    get playing(): boolean {
        return this.#seen.length > 0;
    }
    /** The next pictures where they are due. 'whole': the house has to be drawn with them, 'screens': they alone will do. */
    turn(t: number): 'whole' | 'screens' | null {
        const veiled = new Set(this.#seen.filter(s => s.veiled).map(s => s.asset)), ids = this.#ids();
        // a film that is due too early for what lies behind glass waits a little
        if (t - this.#drawn < VEILED) for (const id of veiled) ids.delete(id);
        const other = this.#own.turn(ids, t);
        if (!other.length) return null;
        if (!other.some(id => veiled.has(id))) return 'screens';
        this.#drawn = t;
        return 'whole';
    }
    /** How long until there is something to do again (ms); Infinity: nothing by itself. */
    wait(t: number): number {
        const veiled = this.#seen.some(s => s.veiled), wait = this.#own.wait(this.#ids(), t);
        return veiled ? Math.max(wait, VEILED - (t - this.#drawn)) : wait;
    }
    /** What stands still goes back to its first picture. True when one did. */
    calm(): boolean {
        return [...new Set(this.#all.map(s => s.asset))].filter(id => !plays(id) && this.#own.rewind(id)).length > 0;
    }
    /** The screens to be drawn over the picture at rest. */
    lit(power: number): Lit[] {
        return this.#seen.flatMap(s => {
            const film = s.veiled ? null : this.#own.showing(s.asset);
            return film ? [{mesh: s.mesh, film, power}] : [];
        });
    }
}
