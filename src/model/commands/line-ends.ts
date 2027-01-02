// The end of a line follows the thing it is at: to its port, or, without one, with the place on the piece it was at.
import {current, isDraft} from 'immer';
import {inHouse, portsOf} from '../../catalog/tech.ts';
import type {V3} from '../../geom/mesh.ts';
import {r4, rotate} from '../../geom/vec.ts';
import {levelOf} from '../doc.ts';
import type {HomeDoc, Id, Item, LinePoint} from '../types.ts';
import {sideParam} from './edit.ts';

const plain = <T extends object>(x: T): T => (isDraft(x) ? (current(x as never) as T) : x);
/** A piece that has a left and a right form is mirrored by becoming the other one. */
const isTurnedOver = (i: Item): boolean => (i.mirrored ?? false) !== ((i.params?.[sideParam(i.type)?.id ?? ''] ?? sideParam(i.type)?.default) === 'right');
/** Where a place of the world is on the piece, as shares of its size. */
function onPiece(i: Item, [x, h, y]: V3, base: number): V3 {
    const p = rotate({x: x - i.x, y: y - i.y}, -i.rotation);
    return [(isTurnedOver(i) ? -p.x : p.x) / i.w, (h - base - i.elevation) / i.h, p.y / i.d];
}

/** Store reconciler. It moves no other point and reroutes nothing; what stays where it is, is not touched. An end whose thing is gone is free. */
export function followThings(draft: HomeDoc, before: HomeDoc): void {
    const lines = plain(draft.lines);
    if (!Object.values(lines).some(l => l.from || l.to)) return;
    const items = plain(draft.items), levels = plain(draft.levels);
    if (lines === before.lines && items === before.items && levels === before.levels) return;
    const base = (doc: Pick<HomeDoc, 'levels'>, id: Id): number => levelOf(doc as HomeDoc, id)?.elevation ?? 0;
    for (const l of Object.values(lines)) for (const end of ['from', 'to'] as const) {
        const at = l[end];
        if (!at) continue;
        const item = items[at.item], i = end === 'from' ? 0 : l.points.length - 1, p = l.points[i];
        if (!item) {
            delete draft.lines[l.id]![end];
            continue;
        }
        if (!p) continue;
        const own = base({levels}, l.levelId), now = base({levels}, item.levelId), port = at.port === undefined ? undefined : portsOf(item, now).find(x => x.id === at.port);
        let to: V3 | undefined = port?.at;
        if (!port) {
            // as far as it was on the piece before this step, whatever else moved the point meanwhile
            const was = before.items[at.item], old = before.lines[l.id], q = old?.[end]?.item === at.item ? old.points[end === 'from' ? 0 : old.points.length - 1] : undefined;
            if (!was || !q || was === item) continue;
            const [u, v, w] = onPiece(was, [q.x, q.z + base(before, old!.levelId), q.y], base(before, was.levelId));
            to = inHouse({x: item.x, y: item.y, elevation: item.elevation, rotation: item.rotation}, [(isTurnedOver(item) ? -u : u) * item.w, v * item.h, w * item.d], now);
        }
        const next: LinePoint = {x: r4(to![0]), y: r4(to![2]), z: r4(to![1] - own)};
        if (next.x !== p.x || next.y !== p.y || next.z !== p.z) draft.lines[l.id]!.points[i] = next;
    }
}
