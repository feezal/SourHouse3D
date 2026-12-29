// Somebody who walks through a house without a screen: the program's own walker, with any length of a picture.
import {MeshBasicMaterial, Vector3} from 'three';
import {Editor} from '../src/app/editor.ts';
import type {ItemType} from '../src/catalog/types.ts';
import type {Part} from '../src/build/types.ts';
import {MeshBuilder} from '../src/geom/mesh.ts';
import {stairLayoutOf} from '../src/geom/stairs.ts';
import {centroid} from '../src/geom/vec.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {HomeDoc, Id, Pt} from '../src/model/types.ts';
import {Store} from '../src/model/store.ts';
import {CameraRig} from '../src/view3d/camera.ts';
import type {MaterialLibrary} from '../src/view3d/materials.ts';
import {HouseScene} from '../src/view3d/scene.ts';
import {Walker} from '../src/view3d/walk.ts';

const PAINT = new MeshBasicMaterial();

export class Stroll {
    readonly editor: Editor;
    readonly rig = new CameraRig();
    readonly house: HouseScene;
    readonly walker: Walker;
    dt = 1 / 60;

    constructor(doc: HomeDoc, levelId: Id) {
        const store = new Store(emptyHome());
        store.addReconciler(reconcileRooms);
        const own = structuredClone(doc);
        if (!Object.values(own.rooms).some(r => r.auto)) reconcileRooms(own, emptyHome());
        store.load(own);
        this.editor = new Editor(store);
        store.setLevel(levelId);
        this.house = new HouseScene(this.editor, {begin() {}, end() {}, get: () => PAINT} as unknown as MaterialLibrary);
        this.walker = new Walker(this.editor, this.rig, this.house);
        // as the 3D view does it
        store.subscribe(e => {
            if (e === 'level' && this.walker.active && this.walker.levelId !== store.levelId) this.walker.visit();
        });
    }
    enter(at: Editor['walkAt'] = null): this {
        this.editor.set({camera: 'walk'});
        this.house.sync();
        this.house.applyVisibility();
        this.walker.enter(at);
        this.go(1);
        return this;
    }
    /** `seconds` of the way as it is; true as long as somebody moves */
    go(seconds: number, each?: () => void): boolean {
        let busy = false;
        for (let t = 0; t < seconds - 1e-9; t += this.dt) {
            this.house.sync();
            this.rig.update(this.dt);
            busy = this.walker.update(this.dt);
            this.house.openDoors(this.walker.feet, this.walker.going, this.dt, false);
            this.rig.apply();
            each?.();
        }
        return busy;
    }
    put(p: Pt, look?: Pt): this {
        this.walker.place(p);
        this.go(0.5);
        if (look) this.face(look);
        return this;
    }
    face(to: Pt): this {
        this.walker.face(Math.atan2(to.x - this.at.x, this.at.y - to.y));
        return this;
    }
    keys(codes: string[], down: boolean): void {
        for (const code of codes) this.walker.key({code, ctrlKey: false, metaKey: false, altKey: false} as KeyboardEvent, down);
    }
    hold(seconds: number, codes = ['KeyW'], each?: () => void): this {
        this.keys(codes, true);
        this.go(seconds, each);
        this.keys(codes, false);
        this.go(0.4, each);
        return this;
    }
    click(p: Pt, y: number, seconds = 12, each?: () => void): this {
        this.walker.click(new Vector3(p.x, y, p.y), new Vector3(0, 1, 0), true);
        this.go(seconds, each);
        return this;
    }
    /** A click on one of the steps of a stair of ours: up it, or down it for somebody who stands above. */
    climb(id: Id, seconds = 16, each?: () => void): this {
        const {doc} = this.editor.store, s = doc.stairs[id]!, step = stairLayoutOf(doc, s).steps[2]!, c = centroid(step.polygon);
        const part = {key: '', ref: {kind: 'stair', id, part: 'treads'}, levelId: s.levelId, role: 'stair', finish: {material: 'paint'}, mesh: new MeshBuilder().build()} satisfies Part;
        this.walker.click(new Vector3(c.x, step.z, c.y), new Vector3(0, 1, 0), true, part);
        this.go(seconds, each);
        return this;
    }
    get at(): Pt {
        return {x: this.walker.feet.x, y: this.walker.feet.z};
    }
    get height(): number {
        return this.walker.feet.y;
    }
    get storey(): string {
        const {doc, levelId} = this.editor.store;
        return doc.levels.find(l => l.id === levelId)!.name;
    }
}

/** A stair as it comes with a house of another program: nothing but its mesh. `turn`: one steps on it and off it at its right side. */
export function modelStair(id: string, turn: boolean, treads = 13): ItemType {
    return {
        id: `asset:${id}`, name: {de: 'Treppe', en: 'Stair'}, category: 'decor', keywords: [], size: {w: 1, d: 3.6, h: 3.4}, mount: 'floor', slots: [],
        hole: [[{x: 0, y: 0}, {x: 0, y: 1}, {x: 1, y: 1}, {x: 1, y: 0}]],
        build({w, d, h}) {
            const b = new MeshBuilder(), rise = h - 0.9, high = (i: number) => (rise * (i + 1)) / treads;
            const tread = (y: number, p: readonly Pt[]) => {
                for (const [v, n] of [[y, 1], [y - 0.04, -1]] as const) b.polygon(p.map(q => [q.x, v, q.y]), {normal: [0, n, 0]});
            };
            // three winders at each end, around the inner corners at the right
            const W = w - 0.1, flight = turn ? treads - 6 : treads, z0 = turn ? d / 2 - W : d / 2, going = (turn ? d - 2 * W : d) / flight;
            const x0 = -w / 2, x1 = x0 + W, fan = [[[x1, W], [x1 - W * 0.58, W]], [[x1 - W * 0.58, W], [x0, W], [x0, W * 0.58]], [[x0, W * 0.58], [x0, 0]]];
            if (turn) fan.forEach((f, i) => {
                tread(high(i), [...f.map(([x, z]) => ({x: x!, y: z0 + z!})), {x: x1, y: z0 + 0.03}]);
                tread(high(treads - 1 - i), [...f.map(([x, z]) => ({x: x!, y: -z0 - z!})), {x: x1, y: -z0 - 0.03}]);
            });
            for (let i = 0; i < flight; i++) tread(high(i + (turn ? 3 : 0)), [{x: x0, y: z0 - i * going}, {x: x1, y: z0 - i * going}, {x: x1, y: z0 - (i + 1) * going - 0.02}, {x: x0, y: z0 - (i + 1) * going - 0.02}]);
            return [{slot: 'wood', mesh: b.build()}];
        },
        symbol: () => [],
    };
}
