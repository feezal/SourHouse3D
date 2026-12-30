// What a projector throws on its screen, for whoever walks through the house: there nothing is selected, and a grey cloth is no cinema.
import {AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, SRGBColorSpace} from 'three';
import {beamOf, isProjector, type Beam} from '../catalog/projection.ts';
import type {HomeDoc, Id} from '../model/types.ts';

/** before the cloth: enough for the depth buffer */
const BEFORE = 0.012;

/** Evening at a lake, painted here: no film is needed to see what a picture of this size is like. */
function film(): HTMLCanvasElement {
    const c = document.createElement('canvas'), w = c.width = 960, h = c.height = 540, g = c.getContext('2d')!;
    const fade = (y0: number, y1: number, stops: [number, string][]) => {
        const f = g.createLinearGradient(0, y0, 0, y1);
        for (const [at, color] of stops) f.addColorStop(at, color);
        return f;
    };
    const shore = 0.62 * h;
    g.fillStyle = fade(0, shore, [[0, '#1d2f5c'], [0.45, '#7a5a86'], [0.78, '#e58a5e'], [1, '#ffd08a']]);
    g.fillRect(0, 0, w, shore);
    const sun = g.createRadialGradient(0.64 * w, 0.54 * h, 4, 0.64 * w, 0.54 * h, 0.3 * h);
    sun.addColorStop(0, '#fff6d8');
    sun.addColorStop(0.12, '#ffe9ae');
    sun.addColorStop(1, 'rgb(255 190 110 / 0)');
    g.fillStyle = sun;
    g.fillRect(0, 0, w, shore);
    for (const [base, high, wide, color] of [[0.6, 0.2, 170, '#6d5675'], [0.61, 0.13, 110, '#433d5c'], [0.625, 0.06, 60, '#1f2740']] as const) {
        g.fillStyle = color;
        g.beginPath();
        g.moveTo(0, shore);
        for (let x = 0; x <= w; x += 6) g.lineTo(x, base * h - high * h * (0.5 + 0.32 * Math.sin(x / wide + high * 40) + 0.18 * Math.sin(x / (wide * 0.37) + high * 90)));
        g.lineTo(w, shore);
        g.fill();
    }
    g.fillStyle = fade(shore, h, [[0, '#e79a69'], [0.3, '#8a5f7c'], [1, '#18244a']]);
    g.fillRect(0, shore, w, h - shore);
    g.fillStyle = 'rgb(255 232 180 / 0.5)';
    for (let i = 0; i < 34; i++) {
        const k = i / 34, long = (20 + 70 * k) * (0.6 + 0.4 * Math.sin(i * 2.4));
        g.fillRect(0.64 * w - long / 2 + 10 * Math.sin(i * 1.7), shore + 3 + k * (h - shore), long, 1.5 + 2 * k);
    }
    return c;
}

export class Cinema {
    readonly group = new Group();
    #material: MeshBasicMaterial | null = null;
    #shown = '';

    /** `power`: how bright white is beside daylight. True when the scene looks different now. */
    sync(doc: HomeDoc, on: boolean, power: number, shows: (levelId: Id) => boolean, lift: (levelId: Id) => number, there: (id: Id) => boolean = () => true): boolean {
        const beams = on ? Object.values(doc.items).flatMap(i => {
            const b = isProjector(i) && !i.hidden && there(i.id) && shows(i.levelId) ? beamOf(doc, i) : null, level = doc.levels.find(l => l.id === i.levelId);
            return b?.screen && there(b.screen.id) && level ? [{b, base: level.elevation + lift(level.id)}] : [];
        }) : [];
        const key = beams.length ? JSON.stringify([beams, power.toFixed(3)]) : '';
        if (key === this.#shown) return false;
        this.#shown = key;
        this.#clear();
        if (!beams.length) return true;
        if (!this.#material) {
            const map = new CanvasTexture(film());
            map.colorSpace = SRGBColorSpace;
            // light on a cloth: it is added to what is there
            this.#material = new MeshBasicMaterial({map, blending: AdditiveBlending, transparent: true, depthWrite: false, side: DoubleSide});
        }
        this.#material.color.setScalar(power);
        for (const {b, base} of beams) this.group.add(new Mesh(sheet(b, base), this.#material));
        return true;
    }
    #clear(): void {
        for (const m of [...this.group.children] as Mesh[]) {
            m.removeFromParent();
            m.geometry.dispose();
        }
    }
    dispose(): void {
        this.#clear();
        this.#material?.map?.dispose();
        this.#material?.dispose();
    }
}

/** Upright strips, or a picture thrown at an angle would have a crease along its diagonal. */
function sheet(b: Beam, base: number): BufferGeometry {
    const n = 16, s = b.screen!, mid = base + (b.low + b.high) / 2, half = (b.high - b.low) / 2;
    const position = new Float32Array((n + 1) * 6), uv = new Float32Array((n + 1) * 4), index: number[] = [];
    // as seen from the front the picture's left side is where the cloth's own direction begins or ends
    const turned = (b.right.x - b.left.x) * s.n.y - (b.right.y - b.left.y) * s.n.x < 0;
    for (let i = 0; i <= n; i++) {
        const k = i / n, x = b.left.x + (b.right.x - b.left.x) * k + s.n.x * BEFORE, z = b.left.y + (b.right.y - b.left.y) * k + s.n.y * BEFORE;
        const h = half * (b.grow[0] + (b.grow[1] - b.grow[0]) * k), u = turned ? 1 - k : k;
        position.set([x, mid - h, z, x, mid + h, z], i * 6);
        uv.set([u, 0, u, 1], i * 4);
        if (i) index.push(2 * i - 2, 2 * i, 2 * i - 1, 2 * i - 1, 2 * i, 2 * i + 1);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(position, 3));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setIndex(index);
    return g;
}
