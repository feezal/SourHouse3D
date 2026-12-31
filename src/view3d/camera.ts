// The free camera: turn around the point under the pointer, drag the ground along, zoom to the pointer, fly.
// It is kept as position + yaw + pitch, so looking straight down is an ordinary view and nothing ever flips.
import {Box3, PerspectiveCamera, Plane, Ray, Vector3} from 'three';

/** yaw: clockwise from "up the plan" (-Z); pitch: 0 = level, negative = down */
export interface Pose { position: Vector3; yaw: number; pitch: number }

const MIN_PITCH = -Math.PI / 2, MAX_PITCH = Math.PI / 3;
const TURN = 0.0052;
/** up and down there is only a quarter circle, and it changes the picture more: calmer */
const TILT = 0.0026;
/** the glide after letting go fades with this time constant */
const GLIDE = 0.055;
const ZOOM = 0.05;
const FURTHEST = 260;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const Y = new Vector3(0, 1, 0);

export class CameraRig {
    readonly camera = new PerspectiveCamera(38, 1, 0.1, 1600);
    readonly position = new Vector3(9, 11, 16);
    yaw = -0.5;
    pitch = -0.6;
    /** the distance to what is looked at; for flights and for turning without a point */
    focus = 20;
    /** never below this elevation */
    floor = 0.2;
    readonly centre = new Vector3();
    reduced = false;

    #spin = {yaw: 0, pitch: 0, pivot: new Vector3(), on: false};
    #glide = new Vector3();
    #zoom = {rest: 0, at: new Vector3(), dir: new Vector3()};
    #grab: {point: Vector3; plane: Plane} | null = null;
    #flight: {from: Pose & {focus: number}; to: Pose & {focus: number}; t: number; ms: number} | null = null;
    #moved: {t: number; yaw: number; pitch: number; pan: Vector3}[] = [];

    constructor() {
        this.camera.rotation.order = 'YXZ';
        this.apply();
    }

    forward(yaw = this.yaw, pitch = this.pitch): Vector3 {
        return new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    }
    apply(): void {
        const c = this.camera;
        c.position.copy(this.position);
        c.rotation.set(this.pitch, -this.yaw, 0);
        c.updateMatrixWorld();
    }
    resize(aspect: number): void {
        this.camera.aspect = aspect;
        this.camera.updateProjectionMatrix();
    }
    /** x, y in −1…1 */
    ray(x: number, y: number): Ray {
        const origin = this.position.clone();
        const dir = new Vector3(x, y, 0.5).unproject(this.camera).sub(origin).normalize();
        return new Ray(origin, dir);
    }
    /** screen pixels per metre at a point */
    pxPerM(at: Vector3, height: number): number {
        const depth = Math.max(0.05, at.clone().sub(this.position).dot(this.forward()));
        return height / (2 * Math.tan((this.camera.fov * Math.PI) / 360) * depth);
    }
    /** where it looks, at the end of a flight that is going on */
    get heading(): {yaw: number; pitch: number} {
        return this.#flight?.to ?? this;
    }
    stop(): void {
        this.#flight = null;
        this.#spin.on = false;
        this.#glide.set(0, 0, 0);
        this.#zoom.rest = 0;
    }

    // --- turning -------------------------------------------------------------------------------------------------
    startTurn(pivot: Vector3): void {
        this.stop();
        this.#moved = [];
        this.#spin.pivot.copy(pivot);
    }
    turn(dx: number, dy: number): void {
        const yaw = dx * TURN, pitch = -dy * TILT;
        this.#turnBy(yaw, pitch, this.#spin.pivot);
        this.#note(yaw, pitch);
    }
    endTurn(): void {
        const v = this.#speed();
        if (!v || this.reduced) return;
        this.#spin.yaw = v.yaw;
        this.#spin.pitch = v.pitch;
        this.#spin.on = true;
    }
    #turnBy(yaw: number, pitch: number, pivot: Vector3): void {
        const p = Math.min(MAX_PITCH, Math.max(MIN_PITCH, this.pitch + pitch)) - this.pitch;
        const offset = this.position.clone().sub(pivot);
        offset.applyAxisAngle(Y, -yaw);
        this.yaw = wrap(this.yaw + yaw);
        const right = new Vector3(Math.cos(this.yaw), 0, Math.sin(this.yaw));
        const tilted = offset.clone().applyAxisAngle(right, p);
        // at the ground the view goes on turning sideways, it just does not dive
        if (pivot.y + tilted.y >= this.floor || tilted.y > offset.y) {
            offset.copy(tilted);
            this.pitch += p;
        }
        this.position.copy(pivot).add(offset);
        this.#limit();
    }

    // --- dragging the ground along -------------------------------------------------------------------------------
    startPan(point: Vector3): void {
        this.stop();
        this.#moved = [];
        const f = this.forward();
        const n = f.y < -0.3 ? Y.clone() : new Vector3(f.x, 0, f.z).normalize();
        this.#grab = {point: point.clone(), plane: new Plane().setFromNormalAndCoplanarPoint(n, point)};
    }
    pan(ray: Ray): void {
        const g = this.#grab;
        if (!g) return;
        const q = ray.intersectPlane(g.plane, new Vector3());
        if (!q) return;
        const d = g.point.clone().sub(q);
        const reach = 6 * Math.max(2, g.point.distanceTo(this.position));
        if (d.length() > reach) return;
        this.position.add(d);
        this.#limit();
        this.#note(0, 0, d);
    }
    endPan(): void {
        this.#grab = null;
        const v = this.#speed();
        if (v && !this.reduced) this.#glide.copy(v.pan);
    }
    /** without a grabbed point: arrow keys; pixels */
    shift(dx: number, dy: number, height: number): void {
        this.stop();
        const m = 1 / this.pxPerM(this.position.clone().addScaledVector(this.forward(), this.focus), height);
        const right = new Vector3(Math.cos(this.yaw), 0, Math.sin(this.yaw));
        const ahead = new Vector3(Math.sin(this.yaw), 0, -Math.cos(this.yaw));
        this.position.addScaledVector(right, dx * m).addScaledVector(ahead, dy * m);
        this.#limit();
    }

    /** two fingers: ln of the spread, twist in radians; the grabbed point stays between them */
    pinch(spread: number, twist: number): void {
        const at = this.#grab?.point;
        if (!at) return;
        this.position.sub(at).multiplyScalar(Math.exp(-spread)).add(at);
        this.focus = Math.max(0.8, this.focus * Math.exp(-spread));
        this.#turnBy(-twist, 0, at);
        this.apply();
    }

    // --- by a 3D mouse -------------------------------------------------------------------------------------------
    /**
     * A moment of a push, `dt` seconds long: along the picture and into it as shares of the distance to the pivot, around it in radians, all a second.
     * What a hand on the mouse does at the same time goes on; a flight is let to its end. False when nothing was moved.
     */
    drive(v: {right: number; up: number; ahead: number; yaw: number; pitch: number}, pivot: Vector3, dt: number): boolean {
        if (this.#flight) return false;
        if (v.yaw || v.pitch) this.#turnBy(v.yaw * dt, v.pitch * dt, pivot);
        const f = this.forward(), right = new Vector3(Math.cos(this.yaw), 0, Math.sin(this.yaw)), up = new Vector3().crossVectors(right, f);
        // close to a wall the steps stay useful and lead through it, as with the wheel
        const away = Math.max(1.4, pivot.clone().sub(this.position).dot(f)), step = away * (1 - Math.exp(-v.ahead * dt));
        this.position.addScaledVector(right, v.right * away * dt).addScaledVector(up, v.up * away * dt).addScaledVector(f, step);
        this.focus = Math.min(FURTHEST, Math.max(0.8, this.focus - step));
        this.#limit();
        this.apply();
        return true;
    }

    // --- zoom ----------------------------------------------------------------------------------------------------
    /** amount > 0 = closer, in natural-log steps, towards a point */
    zoom(amount: number, at: Vector3): void {
        this.#flight = null;
        this.#spin.on = false;
        const z = this.#zoom;
        if (Math.sign(amount) !== Math.sign(z.rest)) z.rest = 0;
        z.at.copy(at);
        z.dir.copy(at).sub(this.position).normalize();
        z.rest += amount;
        if (!this.reduced) return;
        this.#zoomBy(z.rest);
        z.rest = 0;
    }
    #zoomBy(amount: number): void {
        const {at, dir} = this.#zoom;
        const d = at.clone().sub(this.position).dot(dir);
        // close to a wall the steps stay useful and lead through it
        const reach = Math.max(1.4, Math.abs(d));
        const step = reach * (1 - Math.exp(-amount));
        this.position.addScaledVector(dir, step);
        this.focus = Math.max(0.8, this.focus - step);
        this.#limit();
    }

    // --- flights -------------------------------------------------------------------------------------------------
    fly(to: Pose, focus: number, ms = 350): void {
        this.stop();
        const end = {position: to.position.clone(), yaw: to.yaw, pitch: to.pitch, focus};
        if (this.reduced || ms <= 0) {
            this.position.copy(end.position);
            this.yaw = end.yaw;
            this.pitch = end.pitch;
            this.focus = focus;
            this.apply();
            return;
        }
        this.#flight = {from: {position: this.position.clone(), yaw: this.yaw, pitch: this.pitch, focus: this.focus}, to: end, t: 0, ms};
    }
    /** The pose from which something fills the picture, seen from a direction; `margin`: the share of the picture it may take. */
    frame(what: Box3 | readonly Vector3[], yaw: number, pitch: number, margin = 0.8): {pose: Pose; focus: number} {
        const points = what instanceof Box3 ? cornersOf(what) : what;
        const f = this.forward(yaw, pitch), right = new Vector3(Math.cos(yaw), 0, Math.sin(yaw)), up = new Vector3().crossVectors(right, f);
        const v = Math.tan((this.camera.fov * Math.PI) / 360) * margin, h = v * this.camera.aspect;
        // every point has to lie between the four planes of the view: the two tightest pairs say where the eye is
        let left = -Infinity, rightmost = Infinity, low = -Infinity, high = Infinity, near = Infinity, far = -Infinity;
        for (const p of points) {
            const x = p.dot(right), y = p.dot(up), z = p.dot(f);
            left = Math.max(left, x - h * z);
            rightmost = Math.min(rightmost, x + h * z);
            low = Math.max(low, y - v * z);
            high = Math.min(high, y + v * z);
            near = Math.min(near, z);
            far = Math.max(far, z);
        }
        const z = Math.min((rightmost - left) / (2 * h), (high - low) / (2 * v), near - 1);
        const position = f.clone().multiplyScalar(z).addScaledVector(right, (left + rightmost) / 2).addScaledVector(up, (low + high) / 2);
        return {pose: {position, yaw, pitch}, focus: Math.max(1, (near + far) / 2 - z)};
    }
    /** Is all of it in the picture? */
    sees(points: readonly Vector3[]): boolean {
        this.apply();
        this.camera.updateMatrixWorld();
        const q = new Vector3();
        return points.every(p => {
            q.copy(p).project(this.camera);
            return Math.abs(q.x) < 1 && Math.abs(q.y) < 1 && q.z < 1;
        });
    }

    /** True while something still moves. */
    update(dt: number): boolean {
        let busy = false;
        const fl = this.#flight;
        if (fl) {
            fl.t = Math.min(1, fl.t + (dt * 1000) / fl.ms);
            const k = ease(fl.t), a = fl.from, b = fl.to;
            // the point looked at moves in a line, the camera turns around it
            const ta = a.position.clone().addScaledVector(this.forward(a.yaw, a.pitch), a.focus);
            const tb = b.position.clone().addScaledVector(this.forward(b.yaw, b.pitch), b.focus);
            this.yaw = a.yaw + wrap(b.yaw - a.yaw) * k;
            this.pitch = a.pitch + (b.pitch - a.pitch) * k;
            this.focus = Math.exp(Math.log(a.focus) + (Math.log(b.focus) - Math.log(a.focus)) * k);
            this.position.copy(ta.lerp(tb, k)).addScaledVector(this.forward(), -this.focus);
            if (fl.t >= 1) {
                this.position.copy(b.position);
                this.yaw = wrap(b.yaw);
                this.#flight = null;
            }
            busy = true;
        }
        if (this.#spin.on) {
            const s = this.#spin;
            this.#turnBy(s.yaw * dt, s.pitch * dt, s.pivot);
            const k = Math.exp(-dt / GLIDE);
            s.yaw *= k;
            s.pitch *= k;
            if (Math.hypot(s.yaw, s.pitch) < 0.01) s.on = false;
            busy = true;
        }
        if (this.#glide.lengthSq() > 1e-4) {
            this.position.addScaledVector(this.#glide, dt);
            this.#glide.multiplyScalar(Math.exp(-dt / GLIDE));
            this.#limit();
            busy = true;
        }
        const z = this.#zoom;
        if (z.rest !== 0) {
            const part = Math.abs(z.rest) < 0.002 ? z.rest : z.rest * (1 - Math.exp(-dt / ZOOM));
            this.#zoomBy(part);
            z.rest -= part;
            busy = true;
        }
        this.apply();
        return busy;
    }

    #limit(): void {
        const d = this.position.clone().sub(this.centre);
        if (d.length() > FURTHEST) this.position.copy(this.centre).add(d.setLength(FURTHEST));
        if (this.position.y < this.floor) this.position.y = this.floor;
    }
    #note(yaw: number, pitch: number, pan = new Vector3()): void {
        const t = performance.now();
        this.#moved.push({t, yaw, pitch, pan});
        while (this.#moved.length > 1 && t - this.#moved[0]!.t > 70) this.#moved.shift();
    }
    #speed(): {yaw: number; pitch: number; pan: Vector3} | null {
        const m = this.#moved, now = performance.now();
        this.#moved = [];
        // a hand that stopped before it let go does not throw
        if (m.length < 3 || now - m.at(-1)!.t > 40) return null;
        const dt = Math.max(0.016, (now - m[0]!.t) / 1000);
        const out = {yaw: 0, pitch: 0, pan: new Vector3()};
        for (const x of m) {
            out.yaw += x.yaw / dt;
            out.pitch += x.pitch / dt;
            out.pan.addScaledVector(x.pan, 1 / dt);
        }
        return out;
    }
}

export function cornersOf(b: Box3): Vector3[] {
    return Array.from({length: 8}, (_, i) => new Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z));
}
