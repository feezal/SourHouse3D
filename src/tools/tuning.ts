// Every distance and angle of the interaction in one place, for both views. Distances are SCREEN pixels unless the name says
// otherwise: a fixed distance in metres would feel different at every zoom level.

export const TUNE = {
    /** corners and other single points */
    corner: 14,
    /** the middle of a wall, and other weaker points */
    middle: 10,
    /** a wall's body and other lines one can land on */
    body: 10,
    /** guides: extensions, "level with that corner", equal lengths, equal gaps */
    guide: 8,
    /** something caught is let go only this much farther out than it was caught: no flicker */
    hold: 1.4,
    /** and another catch of the same rank must be this many pixels nearer to take over */
    steal: 3,
    /** a drag begins, a click may slip */
    drag: 4,
    /** nothing shorter than this is a wall, a room, a zone (metres) */
    minLength: 0.05,
    /** directions straighten to the main ones first, then 45°, then the 15° steps (degrees either side) */
    square: 6,
    diagonal: 4,
    step15: 2.5,
    /** an opening looks for a wall this far from the pointer */
    openingCatch: 30,
    /** a sofa turns its back to a wall when it comes this near (metres), and touches it from here (pixels) */
    backTurn: 0.25,
    backTouch: 12,
    /** arrows (metres) */
    nudge: 0.01,
    nudgeBig: 0.1,
    /** R (degrees) */
    turn: 45,
    turnSnap: 15,
    /** after a drag, digits still go to the measure that was dragged (ms) */
    typeAfterDrag: 3000,
} as const;

/** Round numbers fit the zoom: far away whole decimetres, near single centimetres. `grid` is the user's middle step. */
export function roundStep(pxPerM: number, grid = 0.05): number {
    if (pxPerM < 60) return grid * 2;
    if (pxPerM < 200) return grid;
    return Math.min(grid, 0.01);
}
export const toStep = (v: number, step: number): number => Math.round(Math.round(v / step) * step * 1e4) / 1e4;
