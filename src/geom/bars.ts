// Bars side by side. What counts is the clear gap between two of them, not from middle to middle: the building rules ask whether a
// child's head fits through.

/** Metres. Smaller than `min` is a slip of the pen and would be thousands of bars; what is wider than `child` lets a small child through. */
export const BAR_GAP = {min: 0.02, max: 1, child: 0.12};

/** Where bars of width `w` begin between two posts: evenly, as few as possible, and no gap wider than `gap`. */
export function spreadBars(from: number, to: number, w: number, gap: number): number[] {
    const g = Math.max(BAR_GAP.min, gap), room = to - from, n = Math.max(0, Math.ceil((room - g) / (w + g) - 1e-6)), real = (room - n * w) / (n + 1);
    return Array.from({length: n}, (_, i) => from + real + i * (w + real));
}

/** The narrowest and the widest clear gap. */
export type GapRange = readonly [number, number];
export const gapRange = (gaps: readonly number[]): GapRange | null => (gaps.length ? [gaps.reduce((a, b) => Math.min(a, b)), gaps.reduce((a, b) => Math.max(a, b))] : null);
