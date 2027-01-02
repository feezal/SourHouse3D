// How inner sliding doors are built: on the wall, into it, or as a front on tracks in the opening. What the leaves need of the wall beside
// the opening, for the 3D parts, the plan and the hint. In the opening's own frame: u along the wall from its middle, and `out`, square to
// the wall from its axis to the side the door is on.
import type {Opening, Slide} from '../model/types.ts';

export type SlideRun = NonNullable<Slide['run']>;
export type SlideLeaf = NonNullable<Slide['leaf']>;
export const SLIDE_RUNS: readonly SlideRun[] = ['rail', 'barn', 'covered', 'pocket', 'niche'];
export const SLIDE_LEAVES: readonly SlideLeaf[] = ['plain', 'panel', 'glass', 'loft', 'boards'];
/** glazing bars of the loft look where nobody has said how many */
export const LOFT_PANES: [number, number] = [2, 4];

/** `gap`: from the wall's face to the nearest leaf; `thick`: of a leaf; `pitch`: from one track to the next; `over`: what the rail takes above the opening */
export const SLIDE_SIZE: Record<SlideRun, {gap: number; thick: number; pitch: number; over: number}> = {
    rail: {gap: 0.015, thick: 0.04, pitch: 0, over: 0.13}, barn: {gap: 0.018, thick: 0.044, pitch: 0, over: 0.23}, covered: {gap: 0.015, thick: 0.04, pitch: 0.05, over: 0.11},
    pocket: {gap: 0, thick: 0.04, pitch: 0.048, over: 0}, niche: {gap: 0.014, thick: 0.022, pitch: 0.034, over: 0},
};
/** the lining around an opening into whose wall the leaves run, or that has the tracks in it */
export const LINING = 0.02;
/** how far a leaf on the wall covers the wall beside the opening, and a leaf the next one */
export const LAP = 0.03;
/** of the skins left and right of a pocket */
const SKIN = 0.025;

/** With everything said that the document leaves out. */
export function slideOf(o: Pick<Opening, 'slide' | 'sashes'>): {run: SlideRun; leaf: SlideLeaf; telescope: boolean} {
    const {run = 'rail', leaf = 'plain', telescope = false} = o.slide ?? {}, n = o.sashes ?? 1, [, most] = slideRange(run);
    return {run, leaf, telescope: most > 2 && run !== 'niche' && n > 1 && (telescope || n > 2)};
}
/** Several rails one before the other only make sense where one does not see them. */
export const slideRange = (run: SlideRun): [number, number] => (run === 'niche' ? [2, 3] : run === 'rail' || run === 'barn' ? [1, 2] : [1, 3]);
/** the frame within which the leaves are counted */
export const slideFrame = (run: SlideRun, width: number): number => (run === 'pocket' || run === 'niche' ? Math.min(LINING, width / 8) : 0);

/** The middle of a leaf across the wall, `out` from its axis. `track`: 0 is the one nearest to who stands before the door. */
export function slideTrack(run: SlideRun, tracks: number, track: number, thickness: number): number {
    const {gap, thick, pitch} = SLIDE_SIZE[run], half = thickness / 2;
    if (run === 'pocket') return ((tracks - 1) / 2 - track) * pitch;
    if (run === 'niche') return half - gap - thick / 2 - track * pitch;
    return half + gap + thick / 2 + (tracks - 1 - track) * pitch;
}
/** What a pocket takes of the wall's thickness, and how thick the wall has to be for it. */
export const pocketDepth = (tracks: number): number => SLIDE_SIZE.pocket.thick + (tracks - 1) * SLIDE_SIZE.pocket.pitch + 0.008;
export const pocketWall = (tracks: number): number => pocketDepth(tracks) + 2 * SKIN;
/** The leaves in their tracks: how many lie one before the other. */
export const slideTracks = (o: Pick<Opening, 'slide' | 'sashes'>, leaves: number): number => (slideOf(o).run === 'niche' || slideOf(o).telescope ? leaves : 1);
