// Walking through the house at eye level: W A S D or the arrows, drag to look around, click on the floor to go there.
import {Ray, Vector3} from 'three';
import type {Editor} from '../app/editor.ts';
import type {Part} from '../build/types.ts';
import {stairLayoutOf, type StairLayout} from '../geom/stairs.ts';
import {levelAbove} from '../model/doc.ts';
import {add, area, centroid, dist, mul, pointInPolygon} from '../geom/vec.ts';
import type {Id, Pt, Room} from '../model/types.ts';
import {arrivalIn, eyeAt, isDoor} from './arrive.ts';
import type {CameraRig, Pose} from './camera.ts';
import {Flight} from './climb.ts';
import {BODY, nearestFree, openWay, towards, viewing, wayTo} from './nav.ts';
import type {HouseScene} from './scene.ts';

const SPEED = 1.7, RUN = 3.6, CLIMB = 1.35;
/** what one can step on without jumping */
const STEP = 0.45;
/** before a bare wall one lowers the head until one sees where it meets the floor; `half`: of what one sees from top to bottom */
const wallTilt = (d: number, half: number): number => Math.max(-0.5, half - 0.1 - Math.atan(1.65 / d));
const DOWN = new Vector3(0, -1, 0);

const SOLID = new Set<Part['role']>(['wall', 'glass', 'frame', 'railing', 'barrier', 'roof-lining']);
const ground = (p: Part): boolean => ['floor', 'slab', 'stair', 'zone', 'board'].includes(p.role);

const flights = new WeakMap<StairLayout, Flight>();

export class Walker {
    active = false;
    #editor: Editor;
    #rig: CameraRig;
    #house: HouseScene;
    #keys = new Set<string>();
    #feet = new Vector3();
    #speed = new Vector3();
    /** the corners on the way to the goal, the goal last */
    #way: Vector3[] = [];
    #stuck = 0;
    /** Where a click leads one's eyes: at the thing that was clicked, or, with null, anywhere but at a wall. */
    #gaze: {at: Pt | null; yaw: number | null; /** the head is at least this low */ down: number} | null = null;
    /** the side on which one last slid past something */
    #turn = 1;
    #back: {pose: Pose; focus: number; floor: number} | null = null;
    /** above the feet: less under a slope */
    #eye = 0;
    #arriving = 0;
    #levelId: Id | null = null;
    /** the stair one is on, and which step */
    #on: {flight: Flight; step: number} | null = null;
    /** a click leads along the stair: how far one is on its walking line; `off`: how far beside it */
    #climb: {flight: Flight; s: number; to: number; off: Pt; goal: Vector3 | null} | null = null;
    /** the stair to take when one has come to its end */
    #next: {flight: Flight; up: boolean; goal: Vector3 | null} | null = null;

    constructor(editor: Editor, rig: CameraRig, house: HouseScene) {
        this.#editor = editor;
        this.#rig = rig;
        this.#house = house;
    }

    /** Into the room at a point or the one that is named, else into the biggest of the storey. */
    enter(at: Editor['walkAt'] = null): void {
        const r = this.#rig, s = this.#editor.store;
        this.#back = {pose: {position: r.position.clone(), yaw: r.yaw, pitch: r.pitch}, focus: r.focus, floor: this.#floor()};
        this.active = true;
        const look = r.position.clone().addScaledVector(r.forward(), r.focus), p = at?.p;
        const rooms = this.#rooms(s.levelId), room = p ? rooms.find(x => pointInPolygon(p, x.polygon)) : rooms.find(x => x.id === at?.roomId) ?? rooms[0];
        this.#stand(room, p ?? {x: look.x, y: look.z}, 600, p);
    }
    #floor(): number {
        const s = this.#editor.store;
        return s.doc.levels.find(l => l.id === s.levelId)?.elevation ?? 0;
    }
    /** Another storey or room was chosen while walking. */
    visit(roomId?: Id): void {
        const s = this.#editor.store, room = roomId ? s.doc.rooms[roomId] : undefined;
        if (room && room.levelId !== s.levelId) {
            this.#levelId = room.levelId;
            s.setLevel(room.levelId);
        }
        this.#stand(room ?? this.#rooms(s.levelId)[0], {x: this.#feet.x, y: this.#feet.z}, 0);
    }
    /** the storey one stands on */
    get levelId(): Id | null {
        return this.#levelId;
    }
    get feet(): Vector3 {
        return this.#feet;
    }
    /** metres a second */
    get going(): Vector3 {
        return this.#speed;
    }
    #rooms(levelId: Id): Room[] {
        return Object.values(this.#editor.store.doc.rooms).filter(x => x.levelId === levelId).toSorted((a, b) => area(b.polygon) - area(a.polygon));
    }
    #stand(room: Room | undefined, p: Pt, ms: number, near?: Pt): void {
        const s = this.#editor.store, r = this.#rig, a = room && arrivalIn(s.doc, room, near), aim = a?.p ?? (room ? centroid(room.polygon) : p), to = this.#free(aim, aim) ?? aim;
        this.#levelId = s.levelId;
        this.#on = null;
        this.#feet.set(to.x, this.#floor(), to.y);
        this.#eye = eyeAt(s.doc, s.levelId, to, this.#feet.y);
        this.#speed.set(0, 0, 0);
        this.#halt();
        r.floor = -1000;
        r.fly({position: this.#feet.clone().setY(this.#feet.y + this.#eye), yaw: a?.yaw ?? r.yaw, pitch: 0}, 3, ms);
        this.#arriving = ms / 1000 + 0.02;
    }
    leave(): void {
        this.active = false;
        this.#keys.clear();
        const b = this.#back;
        if (!b) return;
        // somebody who has climbed a stair looks from the same side at the storey they are on now
        if (this.#editor.settings.levels !== 'all') b.pose.position.y += this.#floor() - b.floor;
        this.#rig.fly(b.pose, b.focus, 500);
    }

    /** true = the key is ours */
    key(e: KeyboardEvent, down: boolean): boolean {
        const k = {KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', ShiftLeft: 'run', ShiftRight: 'run'}[e.code];
        if (!k || e.ctrlKey || e.metaKey || e.altKey) return false;
        if (down) {
            this.#keys.add(k);
            if (k !== 'run') this.#halt();
        } else this.#keys.delete(k);
        return true;
    }
    releaseAll(): void {
        this.#keys.clear();
    }
    look(dx: number, dy: number): void {
        const r = this.#rig;
        this.#gaze = null;
        // the picture follows the hand
        r.yaw -= dx * 0.0032;
        r.pitch = Math.max(-1.35, Math.min(1.35, r.pitch + dy * 0.0032));
    }
    face(yaw: number): void {
        this.#gaze = null;
        this.#rig.yaw = yaw;
    }
    #halt(): void {
        this.#way = [];
        this.#next = null;
        this.#climb = null;
        this.#gaze = null;
    }
    /** A click on the floor leads there; on anything that stands (`normal`: of its surface) before it, to look at it; on a stair to its other end. */
    click(p: Vector3, normal: Vector3, floor: boolean, part?: Part): void {
        const wall = part?.role === 'wall';
        this.#halt();
        if (part && this.#byStair(p, normal, part)) return;
        // on a stair one only turns to what one clicked
        if (this.#on) {
            this.#gaze = {at: {x: p.x, y: p.z}, yaw: null, down: 0};
            return;
        }
        const from = this.#here(), hit = {x: p.x, y: p.z}, up = p.y - this.#feet.y;
        if (floor || up > 3.5 || up < -0.5 || !this.#flat()) {
            this.goTo(p);
            this.#gaze = {at: null, yaw: null, down: 0};
            return;
        }
        const roomy = this.#roomy(), room = this.#rooms(this.#editor.store.levelId).find(r => pointInPolygon(add(hit, mul(towards(hit, normal, from), 0.05)), r.polygon));
        const goal = viewing(hit, towards(hit, normal, from), from, (x, y) => (!room || pointInPolygon({x, y}, room.polygon)) && roomy(x, y), wall);
        this.goTo(new Vector3(goal.x, this.#feet.y, goal.y));
        this.#gaze = {at: hit, yaw: null, down: wall ? wallTilt(dist(goal, hit), this.#rig.camera.fov * Math.PI / 360) : 0};
    }
    /** Around what stands in the way; when something stands on the place itself, before it. */
    goTo(p: Vector3): void {
        this.#stuck = 0;
        this.#halt();
        const from = this.#here(), to = {x: p.x, y: p.z};
        this.#way = [p.clone()];
        // on something that is no stair of the plan (an imported one, a slope) one goes straight
        if (!this.#flat() || p.y > this.#feet.y + 2.2 || p.y < this.#feet.y - 0.5) return;
        const goal = this.#free(to, from), way = goal && wayTo(from, goal, this.#roomy());
        // once around the house to the other side of a window is not what a click means
        const long = way?.reduce((n, q, i) => n + dist(q, way[i - 1] ?? from), 0) ?? Infinity;
        if (way && goal && long < 2.5 * dist(from, goal) + 4) this.#way = way.map(q => new Vector3(q.x, this.#feet.y, q.y));
        else if (goal) this.#way = [new Vector3(goal.x, this.#feet.y, goal.y)];
    }
    /** Puts one down somewhere on this storey, at once. */
    place(p: Pt): void {
        this.#on = null;
        const to = this.#free(p, p) ?? p;
        this.#feet.set(to.x, this.#floor(), to.y);
        this.#speed.set(0, 0, 0);
        this.#halt();
        this.#rig.stop();
        this.#arriving = 0;
    }
    #here(): Pt {
        return {x: this.#feet.x, y: this.#feet.z};
    }
    /** Is there room for a body on the floor of a storey? A stair is entered at its ends only (`#enter`): neither its sides nor its hole is a way. */
    #roomy(levelId = this.#editor.store.levelId): (x: number, y: number) => boolean {
        const list = this.#house.obstacles(levelId), stairs = this.#flights().filter(f => f.below === levelId || f.above === levelId);
        return (x, y) => !list.some(o => x > o.box.min.x && x < o.box.max.x && y > o.box.min.z && y < o.box.max.z && o.hit(x, y)) && !stairs.some(f => f.sides(x, y, levelId));
    }
    /** The nearest place with room, in the same room. */
    #free(p: Pt, from: Pt): Pt | null {
        const room = this.#rooms(this.#editor.store.levelId).find(x => pointInPolygon(p, x.polygon)), roomy = this.#roomy();
        return nearestFree(p, from, (x, y) => (!room || pointInPolygon({x, y}, room.polygon)) && roomy(x, y));
    }
    /** On the floor of the storey, not on a stair: only there things are where they are seen from above. */
    #flat(): boolean {
        return !this.#on && Math.abs(this.#feet.y - this.#floor()) < 0.5;
    }
    #flights(): Flight[] {
        const {doc} = this.#editor.store;
        return Object.values(doc.stairs).flatMap(x => {
            const level = x.hidden ? undefined : doc.levels.find(l => l.id === x.levelId);
            if (!level) return [];
            const layout = stairLayoutOf(doc, x), above = levelAbove(doc, x.levelId), known = flights.get(layout);
            if (!layout.steps.length) return [];
            const ends = above && Math.abs(level.elevation + layout.rise - above.elevation) < 0.3 ? above.id : null;
            if (known?.base === level.elevation && known.above === ends) return [known];
            const f = new Flight(x.id, x.levelId, ends, layout, level.elevation);
            flights.set(layout, f);
            return [f];
        });
    }
    /** What was clicked is a stair, or on a storey that a stair leads to: up or down along its walking line. */
    #byStair(p: Vector3, normal: Vector3, part: Part): boolean {
        const all = this.#flights(), on = this.#on, here = this.#editor.store.levelId, {ref} = part;
        if (ref.kind === 'stair') {
            const f = all.find(x => x.id === ref.id);
            if (!f || normal.y < -0.3) return false;
            const i = f.layout.steps.findIndex(x => pointInPolygon({x: p.x, y: p.z}, x.polygon));
            if (ref.part === 'structure' && normal.y < 0.7) {
                // of a concrete stair also the risers belong to it; its flanks are looked at
                const s = f.nearest({x: p.x, y: p.z}), a = f.point(s - 0.05), b = f.point(s + 0.05);
                if (((b.x - a.x) * normal.x + (b.y - a.y) * normal.z) / 0.1 > -0.7) return false;
            }
            if (on) {
                if (on.flight !== f) return false;
                return this.#take(f, i < 0 || i >= on.step, null);
            }
            return (here === f.below || here === f.above) && this.#take(f, here === f.below, null);
        }
        if (!['floor', 'item'].includes(part.role) || (part.role === 'floor' && normal.y < 0.5)) return false;
        const there = part.levelId;
        if (on) return (there === on.flight.above || there === on.flight.below) && this.#take(on.flight, there === on.flight.above, p);
        if (there === here) return false;
        // of several stairs the one with the shortest way to its beginning
        const from = this.#here(), [f] = all.filter(x => (x.below === here && x.above === there) || (x.above === here && x.below === there))
            .toSorted((a, b) => dist(from, a.point(a.below === here ? 0 : a.line.length)) - dist(from, b.point(b.below === here ? 0 : b.line.length)));
        return !!f && this.#take(f, f.below === here, p);
    }
    /** A little before a stair's foot or behind its top, where one can stand. */
    #end(f: Flight, top: boolean): number {
        const level = top ? f.above : f.below, roomy = level ? this.#roomy(level) : null, l = top ? f.line.length : 0;
        const d = [0.45, 0.35, 0.25, 0.15].find(d => {
            const p = f.point(top ? l + d : -d);
            return roomy?.(p.x, p.y);
        });
        // it ends in the air: one stays on the last step
        return !level ? l - 0.1 : top ? l + (d ?? 0.1) : -(d ?? 0.1);
    }
    /** Along a stair, `goal`: on to a place on the other storey. False when there is no way to it. */
    #take(flight: Flight, up: boolean, goal: Vector3 | null): boolean {
        this.#halt();
        if (this.#on) {
            this.#start(flight, up, goal);
            return true;
        }
        const p = flight.point(this.#end(flight, !up)), from = this.#here();
        if (dist(p, from) > 0.3) {
            const way = this.#flat() && wayTo(from, p, this.#roomy());
            if (!way) return false;
            this.#stuck = 0;
            this.#way = way.map(q => new Vector3(q.x, this.#feet.y, q.y));
        }
        this.#next = {flight, up, goal};
        return true;
    }
    #start(flight: Flight, up: boolean, goal: Vector3 | null): void {
        const p = this.#here(), s = this.#on ? flight.along(p, this.#on.step) : this.#end(flight, !up), q = flight.point(s);
        this.#way = [];
        this.#next = null;
        this.#speed.set(0, 0, 0);
        this.#on = {flight, step: flight.stepAt(s)};
        this.#climb = {flight, s, to: this.#end(flight, up), off: {x: p.x - q.x, y: p.y - q.y}, goal};
    }
    /** One step of time along the walking line, looking ahead. */
    #along(dt: number): void {
        const c = this.#climb!, {flight: f} = c, r = this.#rig, up = c.to > c.s, k = Math.exp(-dt / 0.12);
        c.s = up ? Math.min(c.to, c.s + CLIMB * dt) : Math.max(c.to, c.s - CLIMB * dt);
        c.off = {x: c.off.x * k, y: c.off.y * k};
        const p = f.point(c.s), a = f.point(c.s + (up ? 0.7 : -0.7)), step = f.stepAt(c.s);
        this.#feet.set(p.x + c.off.x, this.#feet.y, p.y + c.off.y);
        this.#on = {flight: f, step};
        this.#rise(f.height(step), dt);
        const yaw = Math.atan2(a.x - p.x, p.y - a.y), d = Math.atan2(Math.sin(yaw - r.yaw), Math.cos(yaw - r.yaw));
        r.yaw += d * (1 - Math.exp(-dt / 0.22));
        // one looks where one goes, not at the step that was clicked
        r.pitch += (Math.min(up ? 0.25 : -0.1, Math.max(up ? -0.12 : -0.45, r.pitch)) - r.pitch) * (1 - Math.exp(-dt / 0.35));
        if (Math.abs(c.to - c.s) > 1e-3) return;
        this.#climb = null;
        if (step >= 0 && step <= f.last) return;
        this.#on = null;
        this.#feet.y = f.height(step);
        this.#followLevel();
        if (c.goal) this.goTo(c.goal);
        this.#gaze = {at: null, yaw: null, down: 0};
    }
    #rise(y: number, dt: number): number {
        const rise = y - this.#feet.y;
        this.#feet.y += Math.abs(rise) < 0.001 ? rise : rise * (1 - Math.exp(-dt / 0.07));
        return rise;
    }
    step(m: number): void {
        const f = this.#rig.forward().setY(0).normalize();
        if (this.#on) {
            // the wheel on a stair: up or down along it, as far as one looks that way
            this.#halt();
            const {flight, step} = this.#on, s = flight.along(this.#here(), step), a = flight.point(s - 0.1), b = flight.point(s + 0.1);
            const up = ((b.x - a.x) * f.x + (b.y - a.y) * f.z) * m > 0, q = flight.point(s), ends = [this.#end(flight, false), this.#end(flight, true)] as const;
            this.#climb = {flight, s, to: Math.min(ends[1], Math.max(ends[0], s + (up ? 1 : -1) * Math.abs(m))), off: {x: this.#here().x - q.x, y: this.#here().y - q.y}, goal: null};
            return;
        }
        this.goTo(this.#feet.clone().addScaledVector(f, m));
    }

    update(dt: number): boolean {
        if (this.#arriving > 0) {
            this.#arriving -= dt;
            return true;
        }
        const r = this.#rig, keys = this.#keys, turning = this.#look(dt);
        const f = new Vector3(Math.sin(r.yaw), 0, -Math.cos(r.yaw)), side = new Vector3(Math.cos(r.yaw), 0, Math.sin(r.yaw));
        const want = new Vector3();
        if (this.#climb) this.#along(dt);
        else if (this.#next && !this.#way.length) {
            const {flight, up, goal} = this.#next, p = flight.point(this.#end(flight, !up));
            this.#next = null;
            if (dist(p, this.#here()) < 0.5) this.#start(flight, up, goal);
        }
        if (keys.has('f')) want.add(f);
        if (keys.has('b')) want.sub(f);
        if (keys.has('r')) want.add(side);
        if (keys.has('l')) want.sub(side);
        const pace = keys.has('run') ? RUN : SPEED;
        if (want.lengthSq() > 0) want.normalize().multiplyScalar(pace);
        else if (this.#way.length) {
            const last = this.#way.length === 1, d = this.#way[0]!.clone().sub(this.#feet).setY(0);
            if (this.#stuck > 0.35) this.#way = [];
            else if (d.length() < (last ? 0.06 : 0.12)) this.#way.shift();
            else want.copy(d).setLength(last ? Math.min(RUN, Math.max(0.5, d.length() * 3)) : 2.4);
        }
        this.#speed.lerp(want, 1 - Math.exp(-dt / 0.09));
        if (this.#speed.length() < 0.01) this.#speed.set(0, 0, 0);
        const before = this.#feet.clone();
        this.#go(this.#speed.clone().multiplyScalar(dt));
        const went = Math.hypot(this.#feet.x - before.x, this.#feet.z - before.z);
        this.#stuck = this.#way.length && went < 0.2 * this.#speed.length() * dt ? this.#stuck + dt : 0;

        const on = this.#on, under = on ? null : this.#house.pick(new Ray(this.#feet.clone().setY(this.#feet.y + STEP + 0.05), DOWN), 60, ground);
        const site = this.#editor.store.doc.site.groundElevation;
        const y = on ? on.flight.height(on.step) : under ? under.point.y : Math.min(site, this.#feet.y);
        const rise = this.#climb ? 1 : this.#rise(y, dt);
        this.#followLevel();
        const s = this.#editor.store, stoop = eyeAt(s.doc, s.levelId, {x: this.#feet.x, y: this.#feet.z}, this.#feet.y) - this.#eye;
        this.#eye += Math.abs(stoop) < 0.001 ? stoop : stoop * (1 - Math.exp(-dt / 0.07));
        r.position.set(this.#feet.x, this.#feet.y + this.#eye, this.#feet.z);
        return this.#speed.lengthSq() > 0 || this.#way.length > 0 || Math.abs(rise) > 0.001 || Math.abs(stoop) > 0.001 || keys.size > 0 || turning;
    }
    /** At the end of the way the eyes go to what was clicked. True while they turn. */
    #look(dt: number): boolean {
        const g = this.#gaze, r = this.#rig, here = this.#here(), last = this.#way.at(-1);
        if (!g || (last && (!g.at || this.#way.length > 1 || Math.hypot(last.x - here.x, last.z - here.y) > 0.8))) return false;
        if (g.at) g.yaw = Math.atan2(g.at.x - here.x, here.y - g.at.y);
        else g.yaw ??= openWay(r.yaw, a => this.#house.pick(new Ray(r.position.clone(), r.forward(a, 0)), 4, p => p.role !== 'glass')?.point.distanceTo(r.position) ?? 4);
        const d = Math.atan2(Math.sin(g.yaw - r.yaw), Math.cos(g.yaw - r.yaw));
        const k = r.reduced ? 1 : 1 - Math.exp(-dt / 0.12), nod = Math.min(0, g.down - r.pitch);
        r.yaw += d * k;
        r.pitch += nod * k;
        if (Math.abs(d) < 0.003 && nod > -0.003 && !last) this.#gaze = null;
        return true;
    }
    /** As far as there is room; along what stands in the way rather than not at all. */
    #go(d: Vector3): void {
        if (d.length() < 1e-6) return;
        const at = this.#here(), roomy = this.#flat() ? this.#roomy() : null, storey = this.#editor.store.levelId;
        const near = roomy ? this.#flights().filter(f => f.below === storey || f.above === storey) : [];
        // whoever is in something already (it was put there, or a stair ends beside it) gets out
        const inside = !!roomy && !roomy(at.x, at.y);
        const can = (v: Vector3): boolean => {
            const q = {x: at.x + v.x, y: at.y + v.z};
            if (this.#on) return this.#onStair(at, q);
            for (const flight of near) {
                const step = flight.enter(at, q, storey);
                if (step === null) continue;
                this.#on = {flight, step};
                return true;
            }
            return free(v);
        };
        const free = (v: Vector3): boolean => (roomy && !inside ? roomy(at.x + v.x, at.y + v.z) : this.#passes(v) && !(near.some(f => f.sides(at.x + v.x, at.y + v.z, storey)) && !near.some(f => f.sides(at.x, at.y, storey))));
        if (can(d)) return void this.#feet.add(d);
        // a hand's breadth beside a doorway or the foot of a stair, or at the corner of a table: past it
        if (roomy && !inside && !this.#on) {
            const f = d.clone().normalize(), across = new Vector3(-f.z, 0, f.x);
            const onto = (v: Vector3): boolean => near.some(x => x.enter({x: at.x + v.x, y: at.y + v.z}, {x: at.x + v.x + 0.1 * f.x, y: at.y + v.z + 0.1 * f.z}, storey) !== null);
            for (const open of [onto, (v: Vector3) => free(v.clone().addScaledVector(f, 0.3))]) for (const off of [0.06, 0.12, 0.18, 0.24]) for (const side of [1, -1]) {
                const v = across.clone().multiplyScalar(off * side);
                if (!free(v) || !free(v.clone().multiplyScalar(0.5)) || !open(v)) continue;
                v.setLength(Math.min(off, 0.7 * d.length()));
                if (free(v)) return void this.#feet.add(v);
            }
        }
        for (const a of [0.35, 0.7, 1.05, 1.4]) for (const side of [this.#turn, -this.#turn]) {
            const v = d.clone().applyAxisAngle(DOWN, a * side).multiplyScalar(Math.cos(a));
            if (!can(v)) continue;
            this.#turn = side;
            return void this.#feet.add(v);
        }
    }
    /** Between the sides of the stair, and off it only at its ends. */
    #onStair(p: Pt, q: Pt): boolean {
        const {flight, step} = this.#on!, to = flight.move(p, q, step);
        if (to === null) return false;
        if (typeof to === 'object') {
            this.#on = {flight, step: to.step};
            return true;
        }
        const level = to === 'top' ? flight.above : flight.below;
        if (!level || !this.#roomy(level)(q.x, q.y)) return false;
        this.#on = null;
        this.#feet.y = flight.height(to === 'top' ? flight.last + 1 : -1);
        return true;
    }
    /** Knee and chest; a threshold or a stair step is below the knee. */
    #passes(d: Vector3): boolean {
        const l = d.length(), dir = d.clone().divideScalar(l), {openings} = this.#editor.store.doc;
        // a leaf that moves gives way: doors open for whoever comes (HouseScene.openDoors); a fixed pane does not
        const solid = (p: Part) => SOLID.has(p.role) && p.ref.kind !== 'item' && !(p.node && p.ref.kind === 'opening' && isDoor(openings[p.ref.id]));
        return ![STEP + 0.05, 1.3].some(h => this.#house.pick(new Ray(this.#feet.clone().setY(this.#feet.y + h), dir), BODY + l, solid));
    }
    #followLevel(): void {
        const s = this.#editor.store;
        const here = s.doc.levels.findLast(l => l.elevation <= this.#feet.y + 0.4) ?? s.doc.levels[0];
        this.#levelId = here?.id ?? null;
        if (here && here.id !== s.levelId) s.setLevel(here.id);
    }
}
