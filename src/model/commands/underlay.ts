// A plan picture to trace: brought to scale with two points and the real distance between them, set straight, moved.
import {add, boundsOf, dist, r4, rotate, sub} from '../../geom/vec.ts';
import {levelAbove, levelBelow, newId, onLevel, wallsOf} from '../doc.ts';
import type {Asset, HomeDoc, Id, Pt, Underlay} from '../types.ts';

/** the longer side of a picture whose scale nobody knows yet */
const GUESS = 15;
/** a house is this much smaller than the sheet it is drawn on */
const SHEET = 1.6;
const SMALLEST = 0.05, LARGEST = 5000;
export const UNDERLAY_OPACITY = 0.4;

const quarter = (degrees: number): number => ((degrees % 360) + 360) % 360;
/** A ten-thousandth of a degree is 0.03 mm at 20 m. */
const turned = (degrees: number): number => quarter(r4(quarter(degrees)));

export function pictureCorners(u: Pick<Underlay, 'x' | 'y' | 'width' | 'height' | 'rotation'>): [Pt, Pt, Pt, Pt] {
    const w = u.width / 2, h = u.height / 2;
    return [{x: -w, y: -h}, {x: w, y: -h}, {x: w, y: h}, {x: -w, y: h}].map(p => add(rotate(p, u.rotation), u)) as [Pt, Pt, Pt, Pt];
}

/** Scale the picture so that what lies between a and b is `metres` long. `a` stays where it is. False: that cannot be meant. */
export function calibrate(u: Underlay, a: Pt, b: Pt, metres: number): boolean {
    const d = dist(a, b), k = metres / d;
    if (!(metres > 0) || d < 1e-6 || Math.min(u.width, u.height) * k < SMALLEST || Math.max(u.width, u.height) * k > LARGEST) return false;
    u.x = r4(a.x + (u.x - a.x) * k);
    u.y = r4(a.y + (u.y - a.y) * k);
    u.width = r4(u.width * k);
    u.height = r4(u.height * k);
    return true;
}

/** By how much a→b misses the nearer of level and upright: degrees, −45…45, positive = it is turned clockwise too far. */
export function skewOf(a: Pt, b: Pt): number {
    const w = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    return w - Math.round(w / 90) * 90;
}
/** Turn the picture about `a` until a→b is level or upright, whichever is nearer. */
export function straighten(u: Underlay, a: Pt, b: Pt): void {
    if (dist(a, b) < 1e-6) return;
    const by = -skewOf(a, b), c = add(a, rotate(sub(u, a), by));
    u.x = r4(c.x);
    u.y = r4(c.y);
    u.rotation = turned(u.rotation + by);
}

/** Lay the picture so that what is at `from` comes to `to`. */
export function movePicture(u: Underlay, from: Pt, to: Pt): void {
    u.x = r4(u.x + to.x - from.x);
    u.y = r4(u.y + to.y - from.y);
}

export interface NewPicture {
    /** pixels, or anything else that says its proportions */
    w: number;
    h: number;
    /** width in metres when the paper tells it: a sheet at 1 : 100 */
    metres?: number;
}

/**
 * Put a picture under a storey. The sheets of one house are usually alike: when a neighbouring storey has one of the same
 * proportions, the new one takes over its scale and place, and its id is returned as `like`.
 */
export function addUnderlay(draft: HomeDoc, levelId: Id, asset: Asset, size: NewPicture, name?: string): {id: Id; like: Id | null} {
    const ratio = size.h / size.w, near = [levelBelow(draft, levelId)?.id, levelAbove(draft, levelId)?.id];
    const like = near.flatMap(id => (id ? onLevel(draft.underlays, id) : [])).find(u => Math.abs(u.height / u.width / ratio - 1) < 0.002);
    let place: Pick<Underlay, 'x' | 'y' | 'width' | 'height' | 'rotation'>;
    if (like) place = {x: like.x, y: like.y, width: like.width, height: like.height, rotation: like.rotation};
    else {
        const walls = [levelId, ...near].map(id => (id ? wallsOf(draft, id) : [])).find(x => x.length) ?? [];
        const house = boundsOf(walls.flatMap(w => [w.a, w.b]));
        const width = size.metres
            ?? (house ? SHEET * Math.max(house.maxX - house.minX, (house.maxY - house.minY) / ratio) : GUESS / Math.max(1, ratio));
        place = {
            x: house ? r4((house.minX + house.maxX) / 2) : 0, y: house ? r4((house.minY + house.maxY) / 2) : 0,
            width: r4(width), height: r4(width * ratio), rotation: 0,
        };
    }
    const id = newId('underlay');
    draft.assets[asset.id] = asset;
    draft.underlays[id] = {id, levelId, assetId: asset.id, ...(name ? {name} : {}), ...place, opacity: UNDERLAY_OPACITY, locked: true};
    return {id, like: like?.id ?? null};
}

/** Locked or not: it is locked against slips of the hand, not against its own delete button. The bytes go with the last use. */
export function removeUnderlay(draft: HomeDoc, id: Id): void {
    const u = draft.underlays[id];
    if (!u) return;
    delete draft.underlays[id];
    const used = Object.values(draft.underlays).some(x => x.assetId === u.assetId) || Object.values(draft.items).some(i => i.type === `asset:${u.assetId}`);
    if (!used) delete draft.assets[u.assetId];
}
