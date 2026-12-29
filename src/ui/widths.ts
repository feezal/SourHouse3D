// How wide the panels beside the drawing are: what the person has chosen, as far as the window has room for it.

/** The catalogue and the materials stand in the same place and share a width. */
export type Side = 'side' | 'chat' | 'inspector';
export const WIDTHS: Record<Side, {usual: number; min: number; max: number}> = {
    side: {usual: 288, min: 240, max: 640}, chat: {usual: 372, min: 300, max: 800}, inspector: {usual: 288, min: 256, max: 560},
};
/** what the drawing keeps, whatever stands beside it */
export const STAGE = 420;
/** in a window too small for all of them the panels give way below their smallest width, but one must still be able to read them */
const LEAST = 200;

export const within = (side: Side, w: number): number => Math.round(Math.min(WIDTHS[side].max, Math.max(WIDTHS[side].min, w)));

/** `chosen`: the panels that are open and the width each was given, if any; `room`: for them and the drawing together. */
export function fitWidths(chosen: ReadonlyMap<Side, number | undefined>, room: number): Map<Side, number> {
    const want = [...chosen].map(([side, w]): [Side, number] => [side, within(side, Number.isFinite(w) ? w! : WIDTHS[side].usual)]);
    const sum = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0);
    /** everything above `low` gives its share */
    const squeeze = (list: [Side, number][], low: (side: Side) => number): [Side, number][] => {
        const over = sum(list.map(x => x[1])) - (room - STAGE), spare = sum(list.map(([side, w]) => w - low(side)));
        return over <= 0 || spare <= 0 ? list : list.map(([side, w]) => [side, Math.floor(w - (w - low(side)) * Math.min(1, over / spare))]);
    };
    return new Map(squeeze(squeeze(want, side => WIDTHS[side].min), () => LEAST));
}
