// The plan pictures lying on the floor of their storey, for those who want them in 3D too.
import {Group, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, TextureLoader} from 'three';
import {picture} from '../io/pictures.ts';
import type {HomeDoc, Id, Underlay} from '../model/types.ts';
import {DEG} from '../geom/vec.ts';

/** above the floor's surface: enough for the depth buffer, too little to see */
const ABOVE = 0.006;

interface Sheet { mesh: Mesh<PlaneGeometry, MeshStandardMaterial>; url: string; u: Underlay | null }

export class FloorPictures {
    readonly group = new Group();
    #sheets = new Map<Id, Sheet>();
    #loader = new TextureLoader();
    #plane = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    #redraw: () => void;
    readonly #sharp: number;
    constructor(redraw: () => void, anisotropy: number) {
        this.#redraw = redraw;
        this.#sharp = anisotropy;
    }

    /** True when the scene looks different now. */
    sync(doc: HomeDoc, shows: (levelId: Id) => boolean, lift: (levelId: Id) => number): boolean {
        let changed = false;
        const gone = new Set(this.#sheets.keys());
        for (const u of Object.values(doc.underlays)) {
            const level = doc.levels.find(l => l.id === u.levelId);
            const p = u.in3d && !u.hidden && level && shows(level.id) ? picture(u.assetId) : null;
            if (!p || !level) continue;
            gone.delete(u.id);
            let s = this.#sheets.get(u.id);
            if (s && s.url !== p.url) {
                this.#drop(u.id, s);
                s = undefined;
            }
            if (!s) this.#sheets.set(u.id, s = this.#add(p.url));
            const y = level.elevation + lift(level.id) + ABOVE;
            if (s.u === u && s.mesh.position.y === y) continue;
            s.u = u;
            s.mesh.position.set(u.x, y, u.y);
            s.mesh.rotation.y = -u.rotation * DEG;
            s.mesh.scale.set(u.width, 1, u.height);
            s.mesh.material.opacity = u.opacity;
            changed = true;
        }
        for (const id of gone) {
            this.#drop(id, this.#sheets.get(id)!);
            changed = true;
        }
        return changed;
    }
    #add(url: string): Sheet {
        const map = this.#loader.load(url, () => this.#redraw());
        map.colorSpace = SRGBColorSpace;
        map.anisotropy = this.#sharp;
        const mesh = new Mesh(this.#plane, new MeshStandardMaterial({map, roughness: 1, transparent: true, depthWrite: false}));
        mesh.receiveShadow = true;
        this.group.add(mesh);
        return {mesh, url, u: null};
    }
    #drop(id: Id, s: Sheet): void {
        s.mesh.removeFromParent();
        s.mesh.material.map?.dispose();
        s.mesh.material.dispose();
        this.#sheets.delete(id);
    }
}
