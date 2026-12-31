// The 3D mouse, a cap that is pushed, lifted, tilted and twisted: which of the connected devices it is, and what its six axes mean. Pure.
//
// The browser shows it as a gamepad. Its axes are taken as: 0 to the right, 1 towards the person, 2 down, 3 tilted towards the person,
// 4 tilted sideways, 5 twisted clockwise. That is what the device seen so far fits; every direction can be turned round in the settings.
// Sideways tilt is not used: the horizon stays level.

export const DIRECTIONS = ['right', 'ahead', 'up', 'tilt', 'turn'] as const;
export type Direction = (typeof DIRECTIONS)[number];
/** What the hand does to the cap: pushed to the right, pushed away, lifted, tilted away, twisted clockwise. ±1 is all it can at normal speed. */
export type Push = Readonly<Record<Direction, number>>;

export interface Mouse3dSettings {
    on: boolean;
    /** there was one at this browser: only then the settings are shown */
    seen: boolean;
    speed: number;
    /** what follows the cap when one looks from outside: the house as if it were in the hand, or the camera */
    moves: 'house' | 'camera';
    reversed: readonly Direction[];
    /** the ids of the actions of the left and the right button; '' = none */
    buttons: readonly [string, string];
}
export const SPEED = {min: 0.25, max: 3};
export const MOUSE3D: Mouse3dSettings = {on: true, seen: false, speed: 1, moves: 'house', reversed: [], buttons: ['view.fit', 'view.walk']};

/** What was stored, from whichever version of the program. */
export function mouse3dSettings(raw: unknown): Mouse3dSettings {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Mouse3dSettings, unknown>>, d = MOUSE3D;
    const button = (i: 0 | 1): string => (Array.isArray(r.buttons) && typeof r.buttons[i] === 'string' ? r.buttons[i] : d.buttons[i]);
    return {
        on: typeof r.on === 'boolean' ? r.on : d.on, seen: r.seen === true, moves: r.moves === 'camera' ? 'camera' : 'house',
        speed: typeof r.speed === 'number' && Number.isFinite(r.speed) ? Math.min(SPEED.max, Math.max(SPEED.min, r.speed)) : d.speed,
        reversed: DIRECTIONS.filter(x => Array.isArray(r.reversed) && r.reversed.includes(x)), buttons: [button(0), button(1)],
    };
}

/** The part of a Gamepad that is read here. */
export interface Pad { readonly id: string; readonly axes: readonly number[]; readonly buttons: readonly {readonly pressed: boolean}[] }

/** older ones carry the USB vendor of ordinary mice and game controllers: of those only the products that are known to have six axes */
const OLDER = new Set(['c603', 'c605', 'c606', 'c621', 'c623', 'c625', 'c626', 'c627', 'c628', 'c629', 'c62b']);
/** By the numbers in its id: "… (Vendor: 256f Product: c635)", or "256f-c635-…". What a driver emulates beside it has other ones, and so has a game controller. */
export function isMouse3d(pad: Pick<Pad, 'id' | 'axes'>): boolean {
    const [, vendor, product] = /Vendor: ?([0-9a-f]{4}) Product: ?([0-9a-f]{4})/i.exec(pad.id) ?? /^([0-9a-f]{4})-([0-9a-f]{4})-/i.exec(pad.id) ?? [];
    if (!vendor || !product) return false;
    return (vendor.toLowerCase() === '256f' && pad.axes.length >= 6) || (vendor.toLowerCase() === '046d' && pad.axes.length === 6 && OLDER.has(product.toLowerCase()));
}
/** One device may be there twice, by cable and by its receiver: the one that is moved counts. */
export function findMouse3d<P extends Pad>(pads: readonly (P | null)[]): P | null {
    const all = pads.filter((p): p is P => p !== null && isMouse3d(p));
    return all.find(p => p.axes.some(v => v !== 0) || p.buttons.some(b => b.pressed)) ?? all[0] ?? null;
}

/** a hand that rests on the cap moves nothing */
const DEAD = 0.06;
/** Small pushes are for the last bit of the way, and what a push brings along on the other axes nearly vanishes. */
export function curve(v: number): number {
    if (!Number.isFinite(v)) return 0;
    const a = (Math.min(1, Math.abs(v)) - DEAD) / (1 - DEAD);
    return a <= 0 ? 0 : Math.sign(v) * a ** 1.7;
}

/** null: the cap is at rest */
export function pushOf(axes: readonly number[], s: Pick<Mouse3dSettings, 'speed' | 'reversed'>): Push | null {
    const at = (d: Direction, v: number | undefined, sign: 1 | -1): number => curve(v ?? 0) * sign * (s.reversed.includes(d) ? -1 : 1) * s.speed || 0;
    const push = {right: at('right', axes[0], 1), ahead: at('ahead', axes[1], -1), up: at('up', axes[2], -1), tilt: at('tilt', axes[3], -1), turn: at('turn', axes[5], 1)};
    return DIRECTIONS.some(d => push[d] !== 0) ? push : null;
}

/** How the camera goes from outside, a second: shares of the distance to what is looked at (`ahead`: as an exponent), and radians. */
export interface Drive { right: number; up: number; ahead: number; yaw: number; pitch: number }
export function driveOf(p: Push, moves: Mouse3dSettings['moves']): Drive {
    // the house to the right is the camera to the left, and so on with all of them
    const k = moves === 'house' ? -1 : 1;
    return {right: k * 0.8 * p.right || 0, up: k * 0.8 * p.up || 0, ahead: k * 1.3 * p.ahead || 0, yaw: k * 1.6 * p.turn || 0, pitch: k * -0.9 * p.tilt || 0};
}
/** On foot: metres and radians a second. There it is always oneself who moves. */
export interface Steps { right: number; ahead: number; yaw: number; pitch: number }
export const stepsOf = (p: Push): Steps => ({right: 2.4 * p.right || 0, ahead: 2.4 * p.ahead || 0, yaw: 1.9 * p.turn || 0, pitch: -1.1 * p.tilt || 0});
/** The plan like a sheet of paper on the desk: shares of the view's size, and an exponent, a second. Lifted it comes nearer. */
export function slideOf(p: Push, moves: Mouse3dSettings['moves']): {x: number; y: number; zoom: number} {
    const k = moves === 'house' ? 1 : -1;
    return {x: k * 0.8 * p.right || 0, y: k * -0.8 * p.ahead || 0, zoom: k * 1.3 * p.up || 0};
}
