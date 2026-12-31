// Walking through the house at eye level: W A S D or the arrows, drag to look around, click on the floor to go there.
// One stands on something at every moment (ground.ts) and leaves it only for what a foot reaches: another height is come to by steps,
// by stairs, or because another storey was chosen. That does not depend on how long a picture takes.
import {Ray, Vector3} from 'three';
import type {Editor} from '../app/editor.ts';
import type {Steps} from '../app/mouse3d.ts';
import type {Part} from '../build/types.ts';
import {stairLayoutOf, type StairLayout} from '../geom/stairs.ts';
import {levelAbove} from '../model/doc.ts';
import {add, area, centroid, dist, mul, pointInPolygon} from '../geom/vec.ts';
import type {Id, Pt, Room, Zone} from '../model/types.ts';
import {isIndoors} from '../geom/rooms.ts';
import {openingPlace} from '../geom/openings.ts';
import {t} from '../i18n/index.ts';
import {arrivalIn, arrivalOn, eyeAt, isDoor} from './arrive.ts';
import type {CameraRig, Pose} from './camera.ts';
import {Flight} from './climb.ts';
import {STEP, type Footing} from './ground.ts';
import {BODY, nearestFree, openWay, towards, viewing, wayOver, wayTo, type Spot, type Tread} from './nav.ts';
import type {HouseScene} from './scene.ts';

const SPEED = 1.7, RUN = 3.6, CLIMB = 1.35;
/** of one's way in one go: no crack, no threshold and no edge is stepped over because the machine is slow */
const STRIDE = 0.05;
/** what goes on so near to the height of one's storey still belongs to it: the garden before a raised ground floor */
const NEAR = 1.5;
/** before a bare wall one lowers the head until one sees where it meets the floor; `half`: of what one sees from top to bottom */
const wallTilt = (d: number, half: number): number => Math.max(-0.5, half - 0.1 - Math.atan(1.65 / d));
/** milliseconds of the way into a room */
const FLIGHT = 600;
/** in a room there is more to see on the floor than on the ceiling */
const NOD = -0.14;
const DOWN = new Vector3(0, -1, 0);

const SOLID = new Set<Part['role']>(['wall', 'glass', 'frame', 'railing', 'barrier', 'roof-lining']);

const flights = new WeakMap<StairLayout, Flight>();

type Why = 'drop' | 'door' | 'stair' | 'hole';

export class Walker {
    active = false;
    #editor: Editor;
    #rig: CameraRig;
    #house: HouseScene;
    #keys = new Set<string>();
    /** how the cap of a 3D mouse is pushed */
    #push: Steps | null = null;
    #feet = new Vector3();
    /** the height of what one stands on; the feet follow it softly */
    #base = 0;
    /** why it does not go on here: for how long, how it was said last and where */
    #edge = {why: null as Why | null, t: 0, said: null as Pt | null};
    #speed = new Vector3();
    /** the corners on the way to the goal, the goal last */
    #way: Vector3[] = [];
    #stuck = 0;
    /** the next place on the way, and how near one has come to it */
    #near: {next: Vector3 | undefined; far: number} = {next: undefined, far: 0};
    /** finds the way anew from where one is, when one got stuck at a corner; and how often it may */
    #again: {find: () => Spot[] | null; left: number} | null = null;
    /** Where a click leads one's eyes: at the thing that was clicked, or, with null, anywhere but at a wall. */
    #gaze: {at: Pt | null; yaw: number | null; /** the head is at least this low */ down: number} | null = null;
    /** the side on which one last slid past something */
    #turn = 1;
    #back: {pose: Pose; focus: number; floor: number} | null = null;
    /** above the feet: less under a slope */
    #eye = 0;
    #arriving = 0;
    #under: Footing | null = null;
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

    /** Into the room at a point or the one that is named, else into the biggest of the storey; a terrace or a garden only when there is no other. */
    enter(at: Editor['walkAt'] = null): void {
        const r = this.#rig, s = this.#editor.store;
        this.#back = {pose: {position: r.position.clone(), yaw: r.yaw, pitch: r.pitch}, focus: r.focus, floor: this.#floor()};
        this.active = true;
        const look = r.position.clone().addScaledVector(r.forward(), r.focus), p = at?.p, into = this.#place(at?.into);
        const rooms = this.#rooms(s.levelId), room = p ? rooms.find(x => pointInPolygon(p, x.polygon)) : into ?? rooms[0];
        this.#stand(room, p ?? {x: look.x, y: look.z}, FLIGHT, p);
    }
    /** A room or a part of the garden by its id; from here on its storey is the current one. */
    #place(id: Id | undefined): Room | Zone | undefined {
        const s = this.#editor.store, place = id ? s.doc.rooms[id] ?? s.doc.zones[id] : undefined;
        if (place && place.levelId !== s.levelId) {
            // first ours: the news of the other storey must not lead into its biggest room
            this.#levelId = place.levelId;
            s.setLevel(place.levelId);
        }
        return place;
    }
    #floor(): number {
        const s = this.#editor.store;
        return s.doc.levels.find(l => l.id === s.levelId)?.elevation ?? 0;
    }
    /** Another storey, room or part of the garden was chosen while walking. */
    visit(id?: Id): void {
        const place = this.#place(id);
        // to a place one named oneself one flies, so that one sees where it lies
        this.#stand(place ?? this.#rooms(this.#editor.store.levelId)[0], {x: this.#feet.x, y: this.#feet.z}, place ? FLIGHT : 0);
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
        const {doc} = this.#editor.store, inside = (r: Room): number => (isIndoors(doc, r) ? 1 : 0);
        return Object.values(doc.rooms).filter(x => x.levelId === levelId && !x.hidden).toSorted((a, b) => inside(b) - inside(a) || area(b.polygon) - area(a.polygon));
    }
    #stand(room: Room | Zone | undefined, p: Pt, ms: number, near?: Pt): void {
        const s = this.#editor.store, r = this.#rig, there = (i: {id: Id}): boolean => this.#house.there(i.id), a = room && ('kind' in room ? arrivalOn(s.doc, room, there) : arrivalIn(s.doc, room, near, there)), to = this.#settle(a?.p ?? (room ? centroid(room.polygon) : p));
        this.#eye = eyeAt(s.doc, s.levelId, to, this.#feet.y);
        this.#speed.set(0, 0, 0);
        this.#halt();
        r.floor = -1000;
        r.fly({position: this.#feet.clone().setY(this.#feet.y + this.#eye), yaw: a?.yaw ?? r.yaw, pitch: room && 'kind' in room ? 0 : NOD}, 3, ms);
        this.#arriving = (r.reduced ? 0 : ms / 1000) + 0.02;
    }
    /** Puts the feet on the floor of the storey at a place, or near it. Outside, where the storey has no floor, on what lies below. */
    #settle(p: Pt): Pt {
        const g = this.#house.ground(), s = this.#editor.store, floor = this.#floor(), {groundElevation} = s.doc.site;
        this.#levelId = s.levelId;
        this.#on = null;
        this.#edge = {why: null, t: 0, said: null};
        const low = g.at(p.x, p.y, floor) || g.indoors(p, s.levelId) ? null : g.below(p.x, p.y, floor) ?? g.below(p.x, p.y, groundElevation);
        const y = low?.y ?? floor, to = this.#free(p, p, y) ?? p;
        this.#base = g.at(to.x, to.y, y)?.y ?? y;
        this.#feet.set(to.x, this.#base, to.y);
        this.#followLevel();
        return to;
    }
    leave(): void {
        this.active = false;
        this.#push = null;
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
    /** By a 3D mouse, until it is told otherwise; null: it rests. */
    drive(push: Steps | null): void {
        this.#push = push;
        if (push && (push.right || push.ahead)) this.#halt();
        else if (push) this.#gaze = null;
    }
    face(yaw: number): void {
        this.#gaze = null;
        this.#rig.yaw = yaw;
    }
    #halt(): void {
        this.#way = [];
        this.#again = null;
        this.#next = null;
        this.#climb = null;
        this.#gaze = null;
    }
    /** A click on the floor leads there; on anything that stands (`normal`: of its surface) before it, to look at it; on a stair to its other end. */
    click(p: Vector3, normal: Vector3, floor: boolean, part?: Part): void {
        const wall = part?.role === 'wall';
        this.#halt();
        if (part && this.#byStair(p, normal, part)) return;
        const ladder = this.#on ? undefined : this.#flights().find(f => f.below === this.#editor.store.levelId && f.behind(this.#rig.position, p));
        if (ladder && this.#take(ladder, true, null)) return;
        // on a stair one only turns to what one clicked
        if (this.#on) {
            this.#gaze = {at: {x: p.x, y: p.z}, yaw: null, down: 0};
            return;
        }
        const from = this.#here(), hit = {x: p.x, y: p.z}, up = p.y - this.#base;
        if (part?.ref.kind === 'opening' && this.#through(part.ref.id)) return;
        if (floor || up > 3.5 || up < -0.5) {
            // under what is high up one stands on the floor
            this.goTo(floor || up < 0 ? p : p.clone().setY(this.#base));
            this.#gaze = {at: null, yaw: null, down: 0};
            return;
        }
        // one looks at a thing from the floor, not from the stair beside it
        const roomy = (x: number, y: number): boolean => this.#tread(x, y, this.#base) !== null && this.#house.ground().at(x, y, this.#base)?.kind !== 'stair', room = this.#rooms(this.#editor.store.levelId).find(r => pointInPolygon(add(hit, mul(towards(hit, normal, from), 0.05)), r.polygon));
        const goal = viewing(hit, towards(hit, normal, from), from, (x, y) => (!room || pointInPolygon({x, y}, room.polygon)) && roomy(x, y), wall);
        this.goTo(new Vector3(goal.x, this.#feet.y, goal.y));
        this.#gaze = {at: hit, yaw: null, down: wall ? wallTilt(dist(goal, hit), this.#rig.camera.fov * Math.PI / 360) : 0};
    }
    /** Around what stands in the way, over steps and stairs; when something stands on the place itself, before it. */
    goTo(p: Vector3): void {
        this.#stuck = 0;
        this.#halt();
        const from = this.#here(), to = {x: p.x, y: p.z}, level = Math.abs(p.y - this.#base) <= STEP;
        const goal = this.#free(to, from, p.y), find = (): Spot[] | null => goal && this.#wayTo({p: goal, h: p.y}), way = find();
        // once around the house to the other side of a window is not what a click means
        const long = way?.reduce((n, q, i) => n + dist(q, way[i - 1] ?? from), 0) ?? Infinity;
        if (way && goal && (!level || long < 2.5 * dist(from, goal) + 4)) this.#follow(way, find);
        else if (level) this.#way = [goal ? new Vector3(goal.x, p.y, goal.y) : p.clone()];
        else this.#tell('none');
    }
    #follow(way: readonly Spot[], find: () => Spot[] | null, left = 4): void {
        this.#stuck = 0;
        this.#way = way.map(q => new Vector3(q.x, q.h, q.y));
        this.#again = left > 0 ? {find, left: left - 1} : null;
    }
    #wayTo(goal: Parameters<typeof wayOver>[1]): Spot[] | null {
        const from = {...this.#here(), h: this.#base};
        return wayOver(from, goal, this.#wary) ?? wayOver(from, goal, this.#bold);
    }
    #bold: Tread = (x, z, y) => this.#tread(x, z, y);
    /** The same, but not along the very edge of a step: who goes there never treads exactly where the way was worked out. */
    #wary: Tread = (x, z, y) => {
        const g = this.#house.ground(), f = g.at(x, z, y);
        if (!f || !this.#fits(x, z, f)) return null;
        return !g.nearStair(x, z) || [[0.07, 0], [-0.07, 0], [0, 0.07], [0, -0.07]].every(([a, b]) => g.at(x + a!, z + b!, f.y)) ? f.y : null;
    };
    /** A click on a door leads through it. */
    #through(id: Id): boolean {
        const {doc} = this.#editor.store, o = doc.openings[id], w = o && doc.walls[o.wallId], floor = doc.levels.find(l => l.id === w?.levelId)?.elevation;
        if (!o || !w || floor === undefined || !isDoor(o)) return false;
        const q = openingPlace(o, w), from = this.#here(), side = (from.x - q.p.x) * q.left.x + (from.y - q.p.y) * q.left.y > 0 ? -1 : 1, g = this.#house.ground();
        for (const d of [0.9, 0.6, 0.4]) {
            // behind it the ground may lie lower, or a stair may begin
            const sill = q.at(0, side * w.thickness / 2);
            let h: number | null = floor;
            for (let v = 0; h !== null && v < d; v += 0.05) h = g.at(sill.x + side * q.left.x * v, sill.y + side * q.left.y * v, h)?.y ?? null;
            const p = q.at(0, side * (w.thickness / 2 + d));
            if (h === null || this.#tread(p.x, p.y, h) === null) continue;
            const goal = {p, h}, find = (): Spot[] | null => this.#wayTo(goal), way = find();
            if (!way) continue;
            this.#follow(way, find);
            this.#gaze = {at: null, yaw: null, down: 0};
            return true;
        }
        return false;
    }
    /** Puts one down somewhere on this storey, at once. */
    place(p: Pt): void {
        this.#settle(p);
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
        const floor = this.#editor.store.doc.levels.find(l => l.id === levelId)?.elevation ?? 0;
        return (x, y) => this.#tread(x, y, floor) !== null;
    }
    /** How high one stands at a place, coming from the height y; null where there is nothing to stand on or no room. */
    #tread(x: number, z: number, y: number): number | null {
        const f = this.#house.ground().at(x, z, y);
        return f && this.#fits(x, z, f) ? f.y : null;
    }
    #fits(x: number, z: number, f: Pick<Footing, 'y' | 'kind'>): boolean {
        const {doc} = this.#editor.store, g = this.#house.ground(), {y} = f;
        // what stands in the way is asked for in slices a quarter of a metre high
        const l = doc.levels.findLast(l => l.elevation <= y + 0.1) ?? doc.levels[0], over = y - (l?.elevation ?? 0);
        const list = this.#house.obstacles((l?.elevation ?? 0) + (Math.abs(over) < 0.1 ? 0 : Math.ceil(over / 0.25 - 0.2) * 0.25));
        const hit = list.filter(o => x > o.box.min.x && x < o.box.max.x && z > o.box.min.z && z < o.box.max.z && o.hit(x, z));
        if (hit.length) {
            const stair = g.stairAt(x, z, y);
            if (hit.some(o => o.kind !== 'item' || o.id !== stair)) return false;
        }
        if (g.roofed(x, z, y, f.kind)) return false;
        return !this.#flights().some(s => [s.below, s.above].some(id => {
            const at = id && doc.levels.find(q => q.id === id);
            return at && Math.abs(at.elevation - y) < 0.5 && s.sides(x, z, at.id);
        }));
    }
    /** The nearest place with room at a height, in the same room. */
    #free(p: Pt, from: Pt, y: number): Pt | null {
        const {doc} = this.#editor.store, near = new Set(doc.levels.filter(l => Math.abs(l.elevation - y) < 0.5).map(l => l.id));
        const room = Object.values(doc.rooms).filter(r => near.has(r.levelId)).toSorted((a, b) => area(a.polygon) - area(b.polygon)).find(r => pointInPolygon(p, r.polygon));
        return nearestFree(p, from, (x, z) => (!room || pointInPolygon({x, y: z}, room.polygon)) && this.#tread(x, z, y) !== null);
    }
    #flights(): Flight[] {
        const {doc} = this.#editor.store;
        return Object.values(doc.stairs).flatMap(x => {
            const level = x.hidden ? undefined : doc.levels.find(l => l.id === x.levelId);
            if (!level) return [];
            const layout = stairLayoutOf(doc, x), above = levelAbove(doc, x.levelId), known = flights.get(layout);
            if (!layout.steps.length) return [];
            const ends = above && Math.abs(level.elevation + layout.rise - above.elevation) <= STEP ? above.id : null;
            if (known?.base === level.elevation && known.above === ends) return [known];
            const f = new Flight(x.id, x.levelId, ends, layout, level.elevation);
            flights.set(layout, f);
            return [f];
        });
    }
    /** What was clicked is a stair, or on a storey that a stair leads to: up or down along its walking line. */
    #byStair(p: Vector3, normal: Vector3, part: Part): boolean {
        const all = this.#flights(), on = this.#on, here = this.#editor.store.levelId, {ref} = part;
        if (ref.kind === 'item' && this.#house.ground().stairs.has(ref.id)) return !on && this.#climbModel(ref.id, p.y);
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
    /** An imported stair: over its steps to the floor at its other end. */
    #climbModel(id: Id, y: number): boolean {
        const g = this.#house.ground(), s = g.stairs.get(id)!, from = this.#base, there = (): boolean => g.at(this.#feet.x, this.#feet.z, this.#base)?.item === id, on = there();
        const up = on ? y > from - 0.1 : Math.abs(from - s.low) < 0.7 + STEP, far = on ? 0.02 : 0.6;
        const find = (tread: Tread, clear: boolean): Spot[] | null => {
            const start = {...this.#here(), h: this.#base};
            // first onto this very stair, without a detour over another storey
            const onto = there() ? [] : wayOver(start, {there: (x, z, h) => g.at(x, z, h)?.item === id}, (x, z, h) => {
                const to = tread(x, z, h);
                return to !== null && Math.abs(to - from) < 1 ? to : null;
            });
            const over = onto && wayOver(onto.at(-1) ?? start, {there: (x, z, h) => (up ? h > from + far : h < from - far) && (clear ? !g.nearStair(x, z) : g.stairAt(x, z, h) === null) && g.at(x, z, h)?.kind !== 'stair'}, tread);
            return onto && over && [...onto, ...over];
        };
        const any = (): Spot[] | null => find(this.#wary, true) ?? find(this.#wary, false) ?? find(this.#bold, false), way = any();
        if (!way) {
            // a few steps in the garden are looked at, not climbed
            if (s.high - s.low > 1) this.#tell('climb');
            return false;
        }
        this.#follow(way, any);
        this.#gaze = {at: null, yaw: null, down: 0};
        return true;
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
            const way = wayTo(from, p, this.#roomy());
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
        this.#base = f.height(step);
        this.#rise(this.#base, dt);
        const yaw = Math.atan2(a.x - p.x, p.y - a.y), d = Math.atan2(Math.sin(yaw - r.yaw), Math.cos(yaw - r.yaw));
        r.yaw += d * (1 - Math.exp(-dt / 0.22));
        // one looks where one goes, not at the step that was clicked
        r.pitch += (Math.min(up ? 0.25 : -0.1, Math.max(up ? -0.12 : -0.45, r.pitch)) - r.pitch) * (1 - Math.exp(-dt / 0.35));
        if (Math.abs(c.to - c.s) > 1e-3) return;
        this.#climb = null;
        if (step >= 0 && step <= f.last) return;
        this.#on = null;
        this.#feet.y = this.#base = f.height(step);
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
        const to = this.#feet.clone().addScaledVector(f, m);
        this.goTo(to.setY(this.#house.ground().at(to.x, to.z, this.#base)?.y ?? this.#base));
    }

    update(dt: number): boolean {
        if (this.#arriving > 0) {
            this.#arriving -= dt;
            return true;
        }
        const r = this.#rig, keys = this.#keys, push = this.#push, turning = this.#look(dt);
        if (push) {
            r.yaw += push.yaw * dt;
            r.pitch = Math.max(-1.35, Math.min(1.35, r.pitch + push.pitch * dt));
        }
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
        const stairs = !this.#on && this.#under?.kind === 'stair', pace = stairs ? CLIMB : keys.has('run') ? RUN : SPEED;
        if (want.lengthSq() > 0) want.normalize().multiplyScalar(pace);
        // as fast as the cap is pushed, together with the keys
        if (push && (push.right || push.ahead)) want.addScaledVector(f, push.ahead).addScaledVector(side, push.right).clampLength(0, stairs ? CLIMB : RUN);
        else if (!want.lengthSq() && this.#way.length) {
            const last = this.#way.length === 1, d = this.#way[0]!.clone().sub(this.#feet).setY(0);
            if (this.#stuck > 0.35) {
                const again = this.#again, way = again?.find();
                this.#way = [];
                if (way) this.#follow(way, again!.find, again!.left);
            }
            else if (d.length() < (stairs ? 0.01 : last ? 0.06 : 0.12)) this.#way.shift();
            else want.copy(d).setLength(Math.min(stairs ? CLIMB : RUN, last ? Math.max(0.5, d.length() * 3) : 2.4));
        }
        // up a winding stair every corner of the way counts: no swing beyond it
        if (stairs && !keys.size && this.#way.length) this.#speed.copy(want).clampLength(0, this.#way[0]!.clone().sub(this.#feet).setY(0).length() / dt);
        else this.#speed.lerp(want, 1 - Math.exp(-dt / 0.09));
        if (this.#speed.length() < 0.01) this.#speed.set(0, 0, 0);
        const before = this.#feet.clone();
        const way = this.#speed.clone().multiplyScalar(dt), strides = Math.ceil(way.length() / STRIDE);
        this.#edge.why = null;
        for (let i = 0; i < strides; i++) this.#go(way.clone().divideScalar(strides));
        const went = Math.hypot(this.#feet.x - before.x, this.#feet.z - before.z);
        // sliding to and fro along a corner is no way on either: what counts is that the next place comes nearer
        const next = this.#way[0], far = next ? dist(this.#here(), {x: next.x, y: next.z}) : 0;
        if (!next || next !== this.#near.next || far < this.#near.far - 0.2 * dt) {
            this.#near = {next, far};
            this.#stuck = 0;
        } else this.#stuck += dt;

        this.#explain(went, want.length() * dt, dt);
        if (this.#on) this.#base = this.#on.flight.height(this.#on.step);
        else {
            this.#under = this.#house.ground().at(this.#feet.x, this.#feet.z, this.#base);
            // the floor may have been taken away: one stays where one is
            if (this.#under) this.#base = this.#under.y;
        }
        const rise = this.#climb ? 1 : this.#rise(this.#base, dt);
        this.#followLevel();
        const s = this.#editor.store, stoop = eyeAt(s.doc, s.levelId, {x: this.#feet.x, y: this.#feet.z}, this.#feet.y) - this.#eye;
        this.#eye += Math.abs(stoop) < 0.001 ? stoop : stoop * (1 - Math.exp(-dt / 0.07));
        r.position.set(this.#feet.x, this.#feet.y + this.#eye, this.#feet.z);
        return this.#speed.lengthSq() > 0 || this.#way.length > 0 || Math.abs(rise) > 0.001 || Math.abs(stoop) > 0.001 || keys.size > 0 || turning || push !== null;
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
        const at = this.#here(), storey = this.#editor.store.levelId, g = this.#house.ground(), level = Math.abs(this.#base - this.#floor()) < 0.5;
        const near = level && !this.#on ? this.#flights().filter(f => f.below === storey || f.above === storey) : [];
        // whoever is in something already (it was put there, or a stair ends beside it) gets out
        const under = this.#on ? null : g.at(at.x, at.y, this.#base), inside = !this.#on && (!under || !this.#fits(at.x, at.y, under));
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
        const free = (v: Vector3): boolean => {
            const x = at.x + v.x, z = at.y + v.z, f = g.at(x, z, this.#base);
            // where one stands on nothing one may go on until there is something
            if (!f && under) {
                this.#edge.why ??= under.kind === 'stair' ? 'stair' : under.kind === 'door' || g.at(at.x - v.x, at.y - v.z, this.#base)?.kind === 'door' ? 'door' : 'drop';
                return false;
            }
            if (!inside) {
                if (this.#fits(x, z, f!)) return true;
                if (f!.kind === 'stair' && g.roofed(x, z, f!.y, 'stair')) this.#edge.why ??= 'hole';
                return false;
            }
            return this.#passes(v) && !(near.some(q => q.sides(x, z, storey)) && !near.some(q => q.sides(at.x, at.y, storey)));
        };
        const go = (v: Vector3): void => {
            this.#feet.add(v);
            if (this.#on) this.#base = this.#on.flight.height(this.#on.step);
            else this.#base = g.at(this.#feet.x, this.#feet.z, this.#base)?.y ?? this.#base;
        };
        if (can(d)) return go(d);
        // a hand's breadth beside a doorway or the foot of a stair, or at the corner of a table: past it
        if (!inside && !this.#on) {
            const f = d.clone().normalize(), across = new Vector3(-f.z, 0, f.x);
            const onto = (v: Vector3): boolean => near.some(x => x.enter({x: at.x + v.x, y: at.y + v.z}, {x: at.x + v.x + 0.1 * f.x, y: at.y + v.z + 0.1 * f.z}, storey) !== null);
            for (const open of [onto, (v: Vector3) => free(v.clone().addScaledVector(f, 0.3))]) for (const off of [0.06, 0.12, 0.18, 0.24]) for (const side of [1, -1]) {
                const v = across.clone().multiplyScalar(off * side);
                if (!free(v) || !free(v.clone().multiplyScalar(0.5)) || !open(v)) continue;
                v.setLength(Math.min(off, 0.7 * d.length()));
                if (free(v)) return go(v);
            }
        }
        for (const a of [0.35, 0.7, 1.05, 1.4]) for (const side of [this.#turn, -this.#turn]) {
            const v = d.clone().applyAxisAngle(DOWN, a * side).multiplyScalar(Math.cos(a));
            if (!can(v)) continue;
            this.#turn = side;
            return go(v);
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
        if (!level || !this.#roomy(level)(q.x, q.y)) {
            this.#edge.why ??= 'stair';
            return false;
        }
        this.#on = null;
        this.#base = this.#feet.y = flight.height(to === 'top' ? flight.last + 1 : -1);
        return true;
    }
    /** Knee and chest; a threshold or a stair step is below the knee. */
    #passes(d: Vector3): boolean {
        const l = d.length(), dir = d.clone().divideScalar(l), {openings} = this.#editor.store.doc;
        // a leaf that moves gives way: doors open for whoever comes (HouseScene.openDoors); a fixed pane does not
        const solid = (p: Part) => SOLID.has(p.role) && p.ref.kind !== 'item' && !(p.node && p.ref.kind === 'opening' && isDoor(openings[p.ref.id]));
        return ![STEP + 0.05, 1.3].some(h => this.#house.pick(new Ray(this.#feet.clone().setY(this.#feet.y + h), dir), BODY + l, solid));
    }
    /** The storey whose floor one stands on. On stairs the one that is under one's feet, outside the one whose garden it is. */
    #followLevel(): void {
        const s = this.#editor.store, {levels} = s.doc, y = this.#base, f = this.#on ? null : this.#under = this.#house.ground().at(this.#feet.x, this.#feet.z, y);
        const now = levels.find(l => l.id === s.levelId);
        let here = f?.kind === 'stair' || !f?.levelId ? undefined : levels.find(l => l.id === f.levelId);
        if (!here && (f?.kind === 'terrain' || (!f && !this.#on))) here = now && Math.abs(now.elevation - y) <= NEAR ? now : levels.toSorted((a, b) => Math.abs(a.elevation - y) - Math.abs(b.elevation - y))[0];
        here ??= levels.findLast(l => l.elevation <= y + 0.4) ?? levels[0];
        this.#levelId = here?.id ?? null;
        if (here && here.id !== s.levelId) s.setLevel(here.id);
    }
    /** Somebody who wants to go on and cannot, because it goes down there or a stair leads nowhere, is told so, once at each place. */
    #explain(went: number, wanted: number, dt: number): void {
        const e = this.#edge, here = this.#here();
        if (!e.why || wanted < 1e-6 || went > 0.3 * wanted) {
            e.t = 0;
            if (e.said && dist(e.said, here) > 1.5) e.said = null;
            return;
        }
        e.t += dt;
        if (e.t < 0.6 || e.said) return;
        e.said = here;
        this.#tell(e.why);
    }
    #tell(what: Why | 'none' | 'climb'): void {
        this.#editor.notify(t(`view3d.walk.no.${what}`));
    }
}
