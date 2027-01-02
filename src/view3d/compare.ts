// The comparison of today's garden with the plan in 3D: colours on the ground by how much is dug off or filled up, and what goes as a ghost.
import {BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshBasicMaterial} from 'three';
import {HouseBuilder} from '../build/house.ts';
import {compareStates} from '../geom/compare.ts';
import type {EarthResult} from '../geom/earthwork.ts';
import {asIsOf} from '../model/commands/as-is.ts';
import type {HomeDoc} from '../model/types.ts';
import {geometryOf} from './crowd.ts';

const CUT = ['#f2c38f', '#e8924a', '#c85f1c', '#8f3a08'], FILL = ['#a9cdf0', '#64a2e0', '#2c70bf', '#123f7d'];
/** so far over the planned surface that the two do not flicker */
const OVER = 0.03;

export class CompareView {
    readonly group = new Group();
    #earth: EarthResult | null = null;
    #doc: HomeDoc | null = null;
    #colours = new Group();
    #ghosts = new Group();
    #paint = new MeshBasicMaterial({vertexColors: true, transparent: true, opacity: 0.62, depthWrite: false, side: DoubleSide, toneMapped: false});
    #ghost = new MeshBasicMaterial({color: '#d4322c', transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false});
    #builder = new HouseBuilder();

    constructor() {
        this.group.add(this.#colours, this.#ghosts);
        // neither is there: nothing of it is taken by hand or throws a shadow
        this.group.traverse(o => { o.raycast = () => undefined; });
    }
    /** True: another picture is due. `on` false: nothing is compared. */
    sync(doc: HomeDoc, on: boolean, earth: EarthResult | null, busy: boolean): boolean {
        const shown = on && doc.asIs && !doc.asIs.shows ? doc : null;
        let news = this.group.visible !== !!shown;
        this.group.visible = !!shown;
        if (!shown) { if (this.#doc || this.#earth) { this.#clear(this.#colours); this.#clear(this.#ghosts); this.#doc = this.#earth = null; } return news; }
        if (earth !== this.#earth) { this.#earth = earth; this.#dig(earth); news = true; }
        if (this.#doc !== shown && !busy) {
            const was = this.#doc;
            this.#doc = shown;
            if (!was || was.asIs !== shown.asIs || this.#gone(was) !== this.#gone(shown)) { this.#haunt(shown); news = true; }
        }
        return news;
    }
    #gone(doc: HomeDoc): string {
        return [...compareStates(doc)?.values() ?? []].filter(c => c.change === 'goes').map(c => c.id).join();
    }
    #clear(g: Group): void {
        for (const m of g.children) (m as Mesh).geometry.dispose();
        g.clear();
    }
    #dig(earth: EarthResult | null): void {
        this.#clear(this.#colours);
        if (!earth?.bands.length) return;
        const at: number[] = [], ink: number[] = [], index: number[] = [], c = new Color();
        for (const b of earth.bands) {
            c.set((b.band < 0 ? CUT : FILL)[Math.abs(b.band) - 1]!);
            let i = 0;
            for (const n of b.counts) {
                const first = at.length / 3;
                for (let k = 0; k < n; k++, i += 3) { at.push(b.corners[i]!, b.corners[i + 2]! + OVER, b.corners[i + 1]!); ink.push(c.r, c.g, c.b); }
                for (let k = 1; k + 1 < n; k++) index.push(first, first + k, first + k + 1);
            }
        }
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
        g.setAttribute('color', new BufferAttribute(new Float32Array(ink), 3));
        g.setIndex(index);
        const m = new Mesh(g, this.#paint);
        m.raycast = () => undefined;
        m.renderOrder = 3;
        this.#colours.add(m);
    }
    #haunt(doc: HomeDoc): void {
        this.#clear(this.#ghosts);
        const today = asIsOf(doc), gone = new Set(this.#gone(doc).split(',').filter(Boolean));
        if (!today || !gone.size) return;
        // an area that goes is seen by its colour; what stood there is seen as it stood
        for (const p of this.#builder.build(today).parts) {
            if (!gone.has(p.ref.id) || p.role === 'zone') continue;
            const m = new Mesh(geometryOf(p.mesh), this.#ghost);
            if (p.node) { m.position.set(...p.node.position); m.rotation.y = p.node.rotationY; if (p.node.mirrored) m.scale.x = -1; }
            m.raycast = () => undefined;
            m.renderOrder = 4;
            this.#ghosts.add(m);
        }
    }
    dispose(): void {
        this.#clear(this.#colours);
        this.#clear(this.#ghosts);
        this.#paint.dispose();
        this.#ghost.dispose();
    }
}
