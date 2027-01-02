// Today's garden against the plan, thing by thing. The ids stay the same when the state is recorded, so nothing has to be guessed.
import type {EntityKind, HomeDoc, Id} from '../model/types.ts';
import {alike, asIsOf, OUTSIDE_KINDS, gardenOf, planOf} from '../model/commands/as-is.ts';

export type Change = 'new' | 'stays' | 'changed' | 'goes';
export interface Compared { kind: EntityKind; id: Id; change: Change }
/** a plant goes along with the ground it stands in: that alone is no other plant */
const MOVED_BY_GROUND: ReadonlySet<string> = new Set(['name', 'locked', 'props', 'elevation']);

const known = new WeakMap<HomeDoc, ReadonlyMap<Id, Compared>>();
/** Null when no state was recorded. What is deactivated is not there. */
export function compareStates(doc: HomeDoc): ReadonlyMap<Id, Compared> | null {
    const today = asIsOf(doc);
    if (!today) return null;
    const have = known.get(doc);
    if (have) return have;
    const a = gardenOf(today).out, b = gardenOf(planOf(doc)).out, out = new Map<Id, Compared>();
    for (const [kind, k] of OUTSIDE_KINDS) {
        const was = a[k] as Record<Id, {hidden?: boolean}>, now = b[k] as Record<Id, {hidden?: boolean}>;
        for (const id of new Set([...Object.keys(was), ...Object.keys(now)])) {
            const p = was[id]?.hidden ? undefined : was[id], q = now[id]?.hidden ? undefined : now[id];
            if (p || q) out.set(id, {kind, id, change: !p ? 'new' : !q ? 'goes' : alike(p, q, kind === 'item' ? MOVED_BY_GROUND : undefined) ? 'stays' : 'changed'});
        }
    }
    if (Object.isFrozen(doc)) known.set(doc, out);
    return out;
}
