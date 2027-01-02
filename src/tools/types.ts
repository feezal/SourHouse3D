// How the views and the tools talk. A tool works in plan metres on the current level; the 2D plan and the 3D view
// send it the same events and draw the same overlay, so every tool works in both.
import type {EntityRef, Pt} from '../model/types.ts';
import type {Editor} from '../app/editor.ts';

export interface PlanPointer {
    /** on the current level's floor (3D: where the ray meets it), not snapped */
    p: Pt;
    /** what is under the pointer; the select tool does not get what belongs to a locked building, but what lies below it */
    hit: EntityRef | null;
    /** the part of the locked building that `hit` is not, although it lies there */
    held?: EntityRef | null;
    /** 3D only: where the ray hit `hit`, absolute world coordinates */
    world?: [number, number, number];
    /** 3D only: the ray through the pointer, world coordinates — what is grabbed high up moves in its own height, not on the floor */
    ray?: {origin: [number, number, number]; dir: [number, number, number]};
    /** a handle — or an editable dimension's label — of the tool's own overlay under the pointer: its id */
    handle: string | null;
    view: '2d' | '3d';
    /** how many screen pixels a metre is here — tolerances are in pixels */
    pxPerM: number;
    /** everything at this place, the topmost first; looked up when it is asked for */
    under?(): EntityRef[];
    clientX: number;
    clientY: number;
    shift: boolean;
    alt: boolean;
    ctrl: boolean;
    button: number;
    /** a finger: nothing follows it between two taps */
    touch?: boolean;
}

/** What a view asks the shell for with the event 'sh-menu': the menu of what is there. */
export interface MenuAsk {
    pointer: PlanPointer;
    /** the pointer is on a handle or a number of what is selected: that is meant */
    own: boolean;
}

export type OverlayStyle = 'preview' | 'accent' | 'guide' | 'muted' | 'danger' | 'measure';

export type OverlayShape = (
    | {type: 'line'; points: Pt[]; closed?: boolean; dash?: boolean; width?: number; /** of each point above `elevation`; the plan does not care */ heights?: number[]}
    | {type: 'area'; points: Pt[]; holes?: Pt[][]; heights?: number[]}
    | {type: 'point'; p: Pt; mark?: 'dot' | 'cross' | 'square' | 'triangle' | /** open: something can be put on here */ 'ring'}
    | {type: 'label'; p: Pt; text: string}
    /**
     * `editable`: the label is a button (pointer cursor, tints on hover, at least 24 px high to hit). A press on it reaches the tool as
     * an ordinary down/up with `handle` = `id`; the tool then opens its field in `<sh-hud>` at the pointer. It wins over what lies below.
     * `elevationB`: height of b when the measure is not level (a wall's height: a = b on the plan).
     * `rank` (editable ones): 0 is always shown (default), 1 while there is room, 2 only when the pointer comes near; see chips.ts.
     * `lit`: pointed at from elsewhere (its row in the panel): shown in any case, and drawn as under the pointer.
     * `pair`: two with the same pair become one number with this id and text while the thing is small on the screen.
     * `other`: the same measure on the opposite side of the thing; the 3D view takes the one that faces the eye.
     */
    | {type: 'dimension'; a: Pt; b: Pt; offset?: number; text?: string; id?: string; editable?: boolean; elevationB?: number;
        rank?: 0 | 1 | 2; lit?: boolean; pair?: {id: string; text: string}; other?: {a: Pt; b: Pt; offset: number}}
    | {type: 'handle'; id: string; p: Pt; shape: 'corner' | 'edge' | 'rotate' | 'height' | 'move' | /** these are pressed, not pulled */ 'plug' | 'gate'; angle?: number; /** of a switch: open, or running */ on?: boolean; title?: string}
) & {style: OverlayStyle; /** above the level's floor; default 0 */ elevation?: number; /** only there, e.g. heights in 3D; default both */ view?: '2d' | '3d'};

export interface HudField {
    id: string;
    label: string;
    value: number;
    unit: 'm' | '°' | '%' | '';
    /** was typed: shown firm, no longer follows the pointer */
    fixed?: boolean;
}
/** The small input next to the pointer: typing digits goes straight into the first field, Tab to the next. */
export interface Hud {
    fields: HudField[];
    /** a word or two under the fields: what was caught, what the length means */
    note?: string;
    /** nothing to see until a number is typed: the last measure can still be corrected */
    quiet?: boolean;
    /** open this field for typing at once, its number selected (a dimension was clicked) */
    edit?: string;
    /** where it stands, client pixels; default: beside the pointer */
    at?: {x: number; y: number};
    /** the field Tab opens when none is open; a digit goes into the first one without it */
    tab?: string;
    /** a field was typed and Enter/Tab pressed. 'offered': it cannot be had, and what can be was said */
    set(id: string, value: number): 'offered' | void;
    /** Enter with everything set */
    done?(): void;
    /** Esc in an open field */
    cancel?(): void;
    /** Tab in the open field, instead of going to the next one: the other end moves. What was typed stays. */
    swap?(): void;
}

export interface Tool {
    readonly id: string;
    readonly cursor: string;
    /** what `activate` was last given, for the shell's pickers */
    readonly options?: unknown;
    /** the kind it would set down now when that is not (only) what `options` say: the wall or the slope decides; 'tool' is emitted when it changes */
    readonly now?: unknown;
    /** what one needs to see for this work: the house from outside, or the storey, cut open. Without it the view stays as it is. */
    readonly shows?: 'house' | 'storey' | undefined;
    /** it draws a part of the building: taking it unlocks that */
    readonly builds?: boolean;
    /** it changes nothing in the house by itself: it can be taken where everything is locked */
    readonly looks?: boolean;
    /** it works on the faces of roofs and dormers: over one of them the 3D view goes by where that is drawn when the storeys are lifted apart */
    readonly onRoofs?: boolean;
    activate?(editor: Editor, options?: unknown): void;
    deactivate?(): void;
    down?(e: PlanPointer): void;
    move?(e: PlanPointer): void;
    up?(e: PlanPointer): void;
    doubleClick?(e: PlanPointer): void;
    /** A menu is about to open, by the right button or a key: take what was pointed at. A tool that has none of this draws, and nothing gets in its way. */
    menu?(ask: MenuAsk | null): void;
    /** true = handled */
    key?(e: KeyboardEvent): boolean;
    /** Esc: end what is going on; false = there was nothing, the editor goes back to the select tool */
    cancel?(): boolean;
    overlay?(): OverlayShape[];
    /** the thing the overlay's numbers belong to and must not bury; heights above the level's floor */
    subject?(): {outline: Pt[]; elevation: number; height: number; /** of each point above `elevation`, where it leans like a roof */ heights?: number[]} | null;
    hud?(): Hud | null;
    /** a magnifier beside the pointer that shows the plan pictures around this point: for points that must be exact */
    loupe?(): Pt | null;
    /** the line in the status bar: what to do now */
    hint?(): string;
}
