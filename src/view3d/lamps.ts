// The lamps of the house. A few real lights with shadows — the ones near what is looked at — and a bright shade for all others.
import {Group, PointLight, type Vector3} from 'three';
import type {Editor} from '../app/editor.ts';
import {itemType} from '../catalog/index.ts';
import type {LightSource} from '../build/types.ts';
import {roomAt, type Pane} from './daylight.ts';
import type {EntityRef, Id} from '../model/types.ts';

const COUNT = {low: 0, medium: 3, high: 8};

/** The bulbs of one lamp: are they well above each other? */
const isTall = (of: readonly LightSource[]): boolean => {
    const y = of.map(l => l.position[1]);
    return Math.max(...y) - Math.min(...y) > 0.3;
};

export class Lamps {
    readonly group = new Group();
    #editor: Editor;
    #pool: PointLight[] = [];
    #dark = 0;
    #shown = '';
    #placed = '';
    /** windows of rooms that have a lamp on but none of the real lights: they shine by themselves */
    windows = new Map<Id, string>();
    /** the same for glass blocks */
    blocks: ReadonlyMap<Id, string> = new Map();

    #lights: () => LightSource[];

    /** `lights`: of the house as it is shown, which may be a step behind the document while something is pulled */
    constructor(editor: Editor, lights: () => LightSource[] = () => editor.model.lights) {
        this.#editor = editor;
        this.#lights = lights;
        this.group.visible = false;
    }

    /** A lamp nobody has switched goes on by itself when it gets dark. */
    isOn(l: LightSource): boolean {
        if (l.on) return true;
        const item = this.#editor.store.doc.items[l.ref.id];
        return !!item && item.light === undefined && this.#dark > 0.45 && !itemType(item.type)?.device;
    }
    /** How a shade (or a screen) shines; null = off. `thick`: glass one hardly sees through; it takes the light of every lit room, a clear pane shows the room itself. */
    glow(ref: EntityRef, thick = false): {color: string; power: number} | null {
        if (ref.kind !== 'item') {
            const color = (thick ? this.blocks : this.windows).get(ref.id);
            return color ? {color, power: 0.75 * this.#dark} : null;
        }
        const own = this.#lights().find(l => l.ref.id === ref.id);
        const item = this.#editor.store.doc.items[ref.id];
        if (own ? !this.isOn(own) : !item?.light?.on) return null;
        const color = own?.color ?? item?.light?.color ?? '#ffffff';
        return {color, power: this.#dark > 0.45 ? (own ? 1.7 : 0.9) : 1};
    }

    /** True when lamps have gone on or off with the daylight: the shades need other materials. */
    setDark(dark: number): boolean {
        const before = this.#dark > 0.45;
        this.#dark = dark;
        return before !== this.#dark > 0.45;
    }

    /** Hands the real lights to the lamps nearest to `focus`. `changed`: the house is another one, the shadows are out of date. */
    place(focus: Vector3, lift: (ref: EntityRef) => number, shown: (levelId: string) => boolean, changed: boolean, panes: () => Pane[]): boolean {
        const {settings: s, store} = this.#editor, n = COUNT[s.quality];
        // from the garden no storey comes first
        const level = s.levels === 'all' && s.camera === 'orbit' ? null : store.levelId;
        const on = this.#dark > 0.05 && n ? this.#lights().filter(l => shown(l.levelId) && this.isOn(l)) : [];
        // several bulbs of one lamp, or spots side by side, count as one
        const isScreen = (l: LightSource): boolean => itemType(store.doc.items[l.ref.id]?.type ?? '')?.display === true;
        const joined: {l: LightSource; at: [number, number, number]; power: number; n: number; of: LightSource[]}[] = [];
        const tall = new Set([...new Set(on.map(l => l.ref.id))].filter(id => isTall(on.filter(l => l.ref.id === id))));
        for (const l of on) {
            // a light in the middle between a tall lamp and its neighbour would shine on both from outside
            const near = isScreen(l) ? undefined : joined.find(j => j.l.levelId === l.levelId && !isScreen(j.l) && (j.l.ref.id === l.ref.id || !(tall.has(j.l.ref.id) || tall.has(l.ref.id))) && Math.hypot(...j.at.map((v, i) => v / j.n - l.position[i]!)) < 1.3);
            if (near) {
                near.at = near.at.map((v, i) => v + l.position[i]!) as [number, number, number];
                near.power += l.power;
                near.n++;
                near.of.push(l);
            } else joined.push({l, at: [...l.position], power: l.power, n: 1, of: [l]});
        }
        const all = joined
            .map(j => ({color: j.l.color, of: j.of, tall: tall.has(j.l.ref.id), screen: isScreen(j.l), power: Math.min(j.power, 2.5), at: [j.at[0] / j.n, j.at[1] / j.n + lift(j.l.ref), j.at[2] / j.n] as const, level: j.l.levelId,
                room: roomAt(store.doc, {x: j.at[0] / j.n, y: j.at[1] / j.n, z: j.at[2] / j.n}, j.l.levelId)}))
            .map(j => ({...j, far: Math.hypot(j.at[0] - focus.x, j.at[1] - focus.y, j.at[2] - focus.z) + (!level || j.level === level ? 0 : 4) + (j.screen ? 6 : 0)}))
            .toSorted((a, b) => a.far - b.far);
        // rather one lamp in each room than all of them in one
        let spent = 0;
        const lit: typeof all = [], perRoom = new Map<Id | null, number>();
        for (const rest = [...all]; rest.length && lit.length < n;) {
            const cost = (j: typeof all[number]) => j.far + 4 * (perRoom.get(j.room) ?? 0);
            const next = rest.reduce((a, b) => (cost(b) < cost(a) ? b : a));
            rest.splice(rest.indexOf(next), 1);
            lit.push(next);
            perRoom.set(next.room, (perRoom.get(next.room) ?? 0) + 1);
        }
        // what is left of the lights goes to tall lamps: a column of light, not a spot on the wall beside it
        const list = lit.flatMap(j => {
            if (!j.tall || lit.length + spent + j.of.length - 1 > n) return [j];
            spent += j.of.length - 1;
            return j.of.map((l): typeof j => ({...j, power: j.power / j.of.length, at: [l.position[0], l.position[1] + lift(l.ref), l.position[2]]}));
        });
        const dim = new Map(all.filter(j => j.room && !j.screen && !perRoom.has(j.room)).map(j => [j.room!, j.color]));
        const rooms = Object.values(store.doc.openings).some(o => o.type === 'window-blocks') ? new Map(all.filter(j => j.room && !j.screen).map(j => [j.room!, j.color])) : new Map<Id, string>();
        const placed = `${[...dim].flat().toSorted().join()}|${[...rooms].flat().toSorted().join()}|${this.#dark > 0.45}`;
        if (placed !== this.#placed || changed) {
            this.#placed = placed;
            const lit = (of: ReadonlyMap<Id, string>) => new Map(of.size && this.#dark > 0.45 ? panes().flatMap(p => {
                const room = [0.45, -0.45].map(d => roomAt(store.doc, p.centre.clone().setY(p.centre.y - p.lift).addScaledVector(p.normal, d), p.levelId)).find(r => r && of.has(r));
                return room ? [[p.id, of.get(room)!] as const] : [];
            }) : []);
            this.windows = lit(dim);
            this.blocks = lit(rooms);
        }
        const key = `${n}|${this.#dark.toFixed(2)}|${list.map(j => [...j.at, j.color, j.power, j.tall].join()).toSorted().join(';')}`;
        if (key === this.#shown && !changed) return false;
        this.#shown = key;
        this.group.visible = list.length > 0;
        if (!list.length) return !changed;
        // always the same number of lights: another number would mean new shaders
        while (this.#pool.length < n) {
            const p = new PointLight('#ffffff', 0, 11, 2);
            p.layers.enableAll();
            p.castShadow = true;
            p.shadow.mapSize.set(512, 512);
            p.shadow.autoUpdate = false;
            p.shadow.camera.near = 0.05;
            p.shadow.bias = -0.002;
            p.shadow.normalBias = 0.03;
            p.shadow.radius = 5;
            this.#pool.push(p);
            this.group.add(p);
        }
        this.#pool.forEach((p, i) => {
            const j = list[i];
            p.visible = i < n;
            p.intensity = j ? (j.tall ? 4.2 : 7.5) * j.power * (0.25 + 0.75 * this.#dark) : 0;
            if (!j) return;
            // close to a long source light grows with the distance, not with its square
            p.decay = j.tall ? 1.15 : 2;
            p.color.set(j.color);
            p.position.set(j.at[0], j.at[1] - 0.04, j.at[2]);
            p.shadow.needsUpdate = true;
        });
        return true;
    }
    /** Nobody looks: their shadows, six sides each, are thrown anew when somebody does. */
    rest(): void {
        for (const p of this.#pool) {
            p.shadow.map?.dispose();
            p.shadow.map = null;
            p.shadow.needsUpdate = true;
        }
    }
    dispose(): void {
        for (const p of this.#pool) p.dispose();
    }
}
