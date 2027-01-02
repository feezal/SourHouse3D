// The scan that is open: its picture lies under the plan like that of a building plan, its points are with the worker as long as the page is open.
import {groundLevel} from '../geom/terrain.ts';
import type {ScanGround, ScanPlace} from '../geom/scan-ground.ts';
import {levelRooms} from '../geom/rooms.ts';
import type {HomeDoc, Id, Pt, Underlay} from '../model/types.ts';
import type {Editor} from './editor.ts';
import type {ScanDone, ScanOrder, ScanRead} from './scan-worker.ts';

export interface OpenScan extends Omit<ScanRead, 'picture'> { name: string; underlay: Id; lift: number; ground: ScanGround | null; busy: boolean }
let open: OpenScan | null = null, worker: Worker | null = null, count = 0, asked = '', timer: ReturnType<typeof setTimeout> | undefined;
const waiting = new Map<number, (r: ScanDone) => void>();
type Order = ScanOrder extends infer O ? O extends {id: number} ? Omit<O, 'id'> : never : never;

function ask(order: Order, move: Transferable[] = []): Promise<ScanDone> {
    return new Promise(answer => {
        if (!worker) {
            worker = new Worker(new URL('./scan-worker.ts', import.meta.url), {type: 'module'});
            worker.onmessage = (e: MessageEvent<ScanDone>) => { waiting.get(e.data.id)?.(e.data); waiting.delete(e.data.id); };
            // out of memory, as a rule
            worker.onerror = () => { worker?.terminate(); worker = null; for (const [id, f] of waiting) f({id, fault: 'failed'}); waiting.clear(); };
        }
        const id = ++count;
        waiting.set(id, answer);
        worker.postMessage({id, ...order}, move);
    });
}
export const readPoints = (name: string, bytes: ArrayBuffer): Promise<ScanDone> => ask({read: {name, bytes}}, [bytes]);

/** The open scan, as long as its picture is there. */
export function scanOf(doc: HomeDoc): OpenScan | null {
    return open && doc.underlays[open.underlay] ? open : null;
}
export function openScan(r: ScanRead, name: string, underlay: Id): void {
    const {picture: _, ...facts} = r;
    asked = '';
    open = {...facts, name, underlay, lift: 0, ground: null, busy: false};
}
/** The points go; the picture stays where it is, if it is wanted. */
export function closeScan(): void {
    open = null;
    asked = '';
    worker?.terminate();
    worker = null;
    for (const [id, f] of waiting) f({id, fault: 'failed'});
    waiting.clear();
}
export const placeOf = (u: Underlay): ScanPlace => ({x: u.x, y: u.y, rotation: u.rotation});

/** Finds the ground again where the picture lies now; `editor` is told when it is there. */
export function findGround(editor: Editor): void {
    const {doc} = editor.store, now = scanOf(doc), u = now && doc.underlays[now.underlay];
    if (!now || !u || editor.store.busy) return;
    const level = groundLevel(doc), houses = level ? levelRooms(doc, level.id).exteriors : [], known = Object.values(doc.spots).filter(s => s.from === 'measured').map(s => ({x: s.at.x, y: s.at.y, z: s.z}));
    const order = {place: placeOf(u), middle: now.middle, houses, ground: doc.site.groundElevation, known, lift: now.lift}, key = JSON.stringify(order);
    if (key === asked) return;
    asked = key;
    now.busy = true;
    clearTimeout(timer);
    timer = setTimeout(() => void ask({ground: order}).then(r => {
        if (open !== now || asked !== key) return;
        now.ground = r.ground ?? null;
        now.busy = false;
        editor.emit('overlay');
    }), 150);
}
/** Turned and moved, never made larger: where two points of it belong. What is left between them is how much the two measures differ (m). */
export function byTwoPoints(u: Underlay, from: readonly [Pt, Pt], to: readonly [Pt, Pt]): {place: ScanPlace; off: number} {
    const a = {x: from[1].x - from[0].x, y: from[1].y - from[0].y}, b = {x: to[1].x - to[0].x, y: to[1].y - to[0].y}, turn = Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y), c = Math.cos(turn), s = Math.sin(turn);
    const m = {x: (from[0].x + from[1].x) / 2, y: (from[0].y + from[1].y) / 2}, n = {x: (to[0].x + to[1].x) / 2, y: (to[0].y + to[1].y) / 2}, d = {x: u.x - m.x, y: u.y - m.y}, r = (v: number): number => Math.round(v * 1e4) / 1e4;
    return {place: {x: r(n.x + d.x * c - d.y * s), y: r(n.y + d.x * s + d.y * c), rotation: r((((u.rotation + turn * 180 / Math.PI) % 360) + 360) % 360)}, off: Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y)};
}
