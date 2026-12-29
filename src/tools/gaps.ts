// Equal gaps, taken over from feezal's canvas (feezal-canvas-gaps.js, MIT, same author) and brought to metres.
//
// Next to a neighbour that already has a gap to ITS neighbour, the same gap is offered on this side; in a hole between two
// things the middle is offered. Only the adjacent pair counts, and only things that share the lane: a gap between things
// that do not overlap across the axis is not a gap anyone can see.

export interface GapBox { left: number; right: number; top: number; bottom: number }
export interface GapCandidate {
    /** where the moving box's leading edge goes */
    lead: number;
    gap: number;
    anchor: GapBox;
    kind: 'rhythm' | 'centered';
    measured: {from: number; to: number};
    proposed: {from: number; to: number};
}
type Axis = 'x' | 'y';

const sharesLane = (a: GapBox, b: GapBox, axis: Axis): boolean =>
    axis === 'x' ? a.top < b.bottom && a.bottom > b.top : a.left < b.right && a.right > b.left;
const lead = (b: GapBox, axis: Axis): number => axis === 'x' ? b.left : b.top;
const trail = (b: GapBox, axis: Axis): number => axis === 'x' ? b.right : b.bottom;

export function gapCandidates(moving: GapBox, others: readonly GapBox[], axis: Axis, minGap: number): GapCandidate[] {
    const span = trail(moving, axis) - lead(moving, axis);
    const lane = others.filter(o => sharesLane(moving, o, axis)).sort((a, b) => lead(a, axis) - lead(b, axis));
    const out: GapCandidate[] = [];
    for (const anchor of lane) {
        const lo = lead(anchor, axis), hi = trail(anchor, axis);
        const before = lane.filter(o => o !== anchor && trail(o, axis) <= lo).sort((a, b) => trail(b, axis) - trail(a, axis))[0];
        const after = lane.find(o => o !== anchor && lead(o, axis) >= hi);
        if (before) {
            const from = trail(before, axis), gap = lo - from;
            if (gap >= minGap) out.push({lead: hi + gap, gap, anchor, kind: 'rhythm', measured: {from, to: lo}, proposed: {from: hi, to: hi + gap}});
        }
        if (after) {
            const to = lead(after, axis), gap = to - hi;
            if (gap >= minGap) out.push({lead: lo - gap - span, gap, anchor, kind: 'rhythm', measured: {from: hi, to}, proposed: {from: lo - gap, to: lo}});
            const free = (gap - span) / 2;
            if (free >= minGap) {
                out.push({
                    lead: hi + free, gap: free, anchor, kind: 'centered',
                    measured: {from: hi, to: hi + free}, proposed: {from: hi + free + span, to},
                });
            }
        }
    }
    return out;
}

/** The nearest one within `range`. Ties: a rhythm before centring, then the smaller gap — the same answer every time. */
export function bestEqualGap(
    moving: GapBox, others: readonly GapBox[], axis: Axis, {range, minGap = 0.01}: {range: number; minGap?: number},
): GapCandidate | null {
    const now = lead(moving, axis);
    let best: GapCandidate | null = null, bestD = Infinity;
    for (const c of gapCandidates(moving, others, axis, minGap)) {
        const d = Math.abs(c.lead - now);
        if (d > range + 1e-9) continue;
        const tie = best !== null && Math.abs(d - bestD) < 1e-9;
        const better = !best || (!tie && d < bestD) || (tie && best.kind === 'centered' && c.kind === 'rhythm')
            || (tie && best.kind === c.kind && c.gap < best.gap);
        if (better) {
            best = c;
            bestD = d;
        }
    }
    return best;
}
