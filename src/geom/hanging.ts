// Walls that do not reach the floor: a lintel, the cheek of a bay over a lean-to. Their lower edge is a straight line from `base` at a to
// `baseB` at b, like their top. What only touches the floor at one point hangs too: nothing stands in the way there.
import type {Wall} from '../model/types.ts';

type Foot = Pick<Wall, 'base' | 'baseB'>;

/** The lower edge at a and at b, above the level's floor. */
export const footOf = (w: Foot): [number, number] => [w.base ?? 0, w.baseB ?? w.base ?? 0];
/** The lower edge at a share of the way from a to b. */
export const footAt = (w: Foot, t: number): number => {
    const [a, b] = footOf(w);
    return a + (b - a) * Math.min(1, Math.max(0, t));
};
/** Does the wall leave the floor free? Less than a millimetre is a floor that was laid twice. */
export const hangs = (w: Foot): boolean => Math.max(...footOf(w)) > 1e-3;
