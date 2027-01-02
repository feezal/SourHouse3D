// The inspector: what is selected, with its measures as fields (the same list the views show as clickable dimensions),
// its options and its finishes. With nothing selected it shows the storey and its rooms.
import {basinOf} from '../geom/basin.ts';
import {isWater} from '../geom/zone-rings.ts';
import {quantities} from '../geom/quantities.ts';
import {zoneSettings, zoneShape} from '../geom/outside.ts';
import {bedPlantsOf} from '../geom/planting.ts';
import {isPlantable} from '../model/commands/planting.ts';
import {connect, freePorts} from '../tools/connect.ts';
import {footOf, hangs} from '../geom/hanging.ts';
import {baseOnRoof} from '../geom/roofline.ts';
import {css, html, nothing, svg} from 'lit';
import type {TemplateResult} from 'lit';
import {itemType, lacksLook, resolveParams, sizesFor} from '../catalog/index.ts';
import {PLUGGED, chargerOf, plugsOf} from '../catalog/charging.ts';
import {troubleText} from '../tools/charge.ts';
import {CANDLES, type ItemSize, type ItemType, type Text as Words} from '../catalog/types.ts';
import {itemName, lampsOf, lightName} from '../io/entities.ts';
import {beamOf, beside, fitted, throwOf} from '../catalog/projection.ts';
import {ceilingAt, roofTrouble} from '../geom/on-roof.ts';
import {comesThrough, fallsApart, floatsOver} from '../geom/roof-rest.ts';
import {deckOf} from '../geom/terraces.ts';
import {putDoor} from './terrace-actions.ts';
import {type WindowPlace, doorRoom, dormerFace, dormerPlaces, dormerWindows, heartRoom, shuttersFit, windowSuffix} from '../geom/dormer-windows.ts';
import {dormerFrame, hasDoor, roofWindowFrame} from '../geom/roof.ts';
import {offLine} from '../geom/garden-walls.ts';
import {heldBy, visibleOf, wallProfile} from '../geom/wall-profile.ts';
import {groundAt, groundLevel} from '../geom/terrain.ts';
import {nodesOf, outlineOf, putNodes} from '../geom/shape.ts';
import {levelRooms, roomFacts, storeyArea} from '../geom/rooms.ts';
import {zoneArea} from '../geom/slope.ts';
import {add, area, dist, leftOf, mul, nearestOnSegment, pointInPolygon, roundPt} from '../geom/vec.ts';
import {LAYER_NAMES, layersOf} from '../geom/layers.ts';
import {fmtArea, fmtLength, language, t, tx} from '../i18n/index.ts';
import {materialDef} from '../materials/index.ts';
import type {MaterialUse} from '../materials/types.ts';
import type {Action} from '../app/editor.ts';
import {ROOF_HATCH_SIZES, WINDOW_SIZES} from '../tools/onroof.ts';
import {offerNear} from '../tools/near.ts';
import './own-model.ts';
import './grid-editor.ts';
import {holdEdges, FALL, setFall, ALIGN_EDGES, atThing, axisAt, axisLength, dormerAtTerrace, duplicate, facesOfRooms, finishAt, hangOnRoof, hiddenWindows, isOff, isRailingModel, measuresOf, outerSide, outsideOf, paintAll, plainWalls, putDormerWindows, railingFromModel, remove, roofAsRamp, wallsToTheRoof, roofKindOf, resizeItem, setLevelHeight, setOff, setPitch, setRoofKind, spreadWindows, besideStair, isModelStair, modelStair, takeStairLook, usualLook, surfacesOf} from '../model/commands/index.ts';
import {CATEGORIES, MEDIUM_NAMES, categoryOf, lineKindName, type PortPlace} from '../catalog/tech.ts';
import {gatesOf, neighboursOf} from '../geom/flow.ts';
import {wetOf} from '../geom/wet.ts';
import {lineLength} from '../geom/lines.ts';
import {endName, onGround} from '../tools/line-snap.ts';
import {barrierGaps, barsOf} from '../build/barriers.ts';
import {downpipes} from '../build/roofs.ts';
import {stairGaps} from '../build/stairs.ts';
import {blockGrid, blockSide, blockSizeOf, evenSizes} from '../geom/glass-blocks.ts';
import {openingSpecs, sashesOf} from '../geom/openings.ts';
import {BAR_GAP, type GapRange} from '../geom/bars.ts';
import {isCovered} from '../geom/overlap.ts';
import {shutterBlock} from '../geom/shutter-room.ts';
import {slideBlock} from '../geom/slide-room.ts';
import {slideOf} from '../geom/sliding.ts';
import {HEART, heartOf, hingedShutters} from '../geom/shutters.ts';
import {atHatch, clearOf, foldOf, HATCHES, hatchOf, hatchPlace, isFoldedOut, isFolding} from '../geom/folding-stair.ts';
import {betterSteps, betterStepsFor, stairFactsOf, stairLayoutOf, stairHintText, stairPreset, stairPresets, stairStrip, stripStair, turnEnds, type StairEnd, type StairStrip} from '../geom/stairs.ts';
import type {Measure, SharedFinish, Surface} from '../model/commands/index.ts';
import {COLLECTION, floorToFloor, levelOf, onLevel, windowInDormer} from '../model/doc.ts';
import {entityOf} from '../model/store.ts';
import type {Barrier, Dormer, DormerWindow, EntityRef, Finish, HomeDoc, Id, Item, Layer, Line, Opening, Roof, RoofWindow, Room, Shutter, Stair, Underlay, Wall, Zone} from '../model/types.ts';
import {ShElement, controls, dismissable, getPrefs, rememberFinish, sameFinish, shortcutLabel} from './base.ts';
import {formatValue, unitLabel} from './parse.ts';
import {onSwatches, swatchStyle} from './material-picker.ts';
import type {FinishEvent} from './material-picker.ts';
import {Painting, counted, putOn, surfaceLabel, wornBy} from './painting.ts';
import type {Put} from './painting.ts';
import {aloneRow, propertiesOf, setShared, setStairEnd, sharedProperties, shortOf} from './properties.ts';
import type {ColorProperty, NumberProperty, Shared} from './properties.ts';
import {offersFor} from '../materials/offers.ts';
import type {Offer} from '../materials/offers.ts';
import {ICONS} from './icons.ts';
import {rowMenu} from './context-menu.ts';
import {menuOf, turnable} from './menus.ts';
import {beneath} from './object-actions.ts';
import {titleOf} from './titles.ts';
import {convertStairs, formText, lookKey, lookOf, lookOptions, whyText} from './stair-models.ts';
import './material-picker.ts';
import './number-field.ts';
import './own-picture.ts';

type Recipe = (d: HomeDoc) => void;
/** a property by its id, as a row */
/** what stands under "charging" and not among the options of a wall box */
const CHARGING = new Set(['plugged', 'plugged2', 'length', 'state']);
type Rows = (id: string, o?: {prefix?: string; name?: string}) => TemplateResult | typeof nothing;
type Side = 'left' | 'right';
const finishKey = (side: Side) => (side === 'left' ? 'finishLeft' : 'finishRight');

const SAME: ReadonlySet<string> = new Set();
/** Two decimals, three when the length has a millimetre. */
const decimalsOf = (m: number): number => (Math.abs(m * 100 - Math.round(m * 100)) > 1e-6 ? 3 : 2);
const COMPASS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
const ROOFS = ['gable', 'hip', 'halfhip', 'pyramid', 'shed', 'mansard', 'flat'] as const;

/** the reach of a sprinkler stands among what it is set to */
const SPRAYED = ['reach', 'sector', 'spray-length', 'spray-width'];

/** The grains of a layer that is cut open, in rows, so that one tells grit from crushed stone without reading. */
function speckles(what: Layer['what'], y: number, h: number): unknown {
    const r = {slab: 0, grit: 0.9, gravel: 1.9, ballast: 2.8, topsoil: 0.6}[what], every = r * 3.1;
    if (!r) return nothing;
    const at = Array.from({length: Math.floor((h - r) / every)}, (_, j) => Array.from({length: Math.floor(56 / every)}, (_, i) => [(i + (j % 2 ? 0.95 : 0.45)) * every, y + (j + 0.6) * every] as const)).flat().filter(([x]) => x < 55);
    return svg`<path class="grain" d=${at.map(([a, b]) => `M${(a - r).toFixed(1)} ${b.toFixed(1)}l${r} ${-r}l${r} ${(r * 0.8).toFixed(1)}l${-r * 0.7} ${r}z`).join('')}></path>`;
}

export class Inspector extends ShElement {
    static override properties = {picking: {state: true}, renaming: {state: true}};
    static override styles = [controls, css`
        :host { display: flex; flex-direction: column; width: var(--sh-panel); min-height: 0; background: var(--sh-surface); border-left: 1px solid var(--sh-border); position: relative; }
        .scroll { flex: 1; }
        .all[inert] { opacity: 0.7; }
        .fixed { display: flex; align-items: center; gap: var(--sh-space-2); padding: 0 var(--sh-space-3) var(--sh-space-3); color: var(--sh-text-muted); }
        .fixed span { flex: 1; }
        header { display: flex; align-items: center; gap: var(--sh-space-2); padding: var(--sh-space-3) var(--sh-space-2) var(--sh-space-2) var(--sh-space-3); }
        header .kind { flex: 1; min-width: 0; }
        header .kind small { display: block; color: var(--sh-text-muted); font-size: var(--sh-font-xs); line-height: 1.3; }
        header .kind b { display: block; font: 600 var(--sh-font-lg) / 1.3 var(--sh-font); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        header sh-icon.big { color: var(--sh-text); --sh-icon-accent: var(--sh-primary); }
        section { padding: var(--sh-space-2) var(--sh-space-3) var(--sh-space-3); display: flex; flex-direction: column; gap: var(--sh-space-1); border-top: 1px solid var(--sh-border); }
        section:first-of-type { border-top: 0; padding-top: 0; }
        h4 { margin: var(--sh-space-1) 0; font: 500 var(--sh-font-xs) / 1.4 var(--sh-font); color: var(--sh-text-muted); }
        .row { display: flex; align-items: center; justify-content: space-between; gap: var(--sh-space-2); min-height: var(--sh-control-md); padding-left: var(--sh-space-2); }
        .row > span:first-child { color: var(--sh-text-muted); font-size: var(--sh-font-sm); flex: none; }
        .row .seg button { padding: 0 var(--sh-space-2); font-size: var(--sh-font-sm); }
        .fin { display: flex; align-items: center; gap: var(--sh-space-2); width: 100%; height: 40px; padding: 0 var(--sh-space-2) 0 var(--sh-space-1); border-radius: var(--sh-radius-md); text-align: left; }
        .fin:hover { background: var(--sh-hover); }
        .fin.on { background: var(--sh-primary-soft); }
        .fin i { width: 30px; height: 30px; border-radius: var(--sh-radius-sm); border: 1px solid var(--sh-border-strong); flex: none; }
        .fin i.mixed { border-style: dashed; background: linear-gradient(135deg, transparent 47%, var(--sh-border-strong) 47% 53%, transparent 53%); }
        .fin .what { flex: 1; min-width: 0; }
        .fin .what small { display: block; color: var(--sh-text-muted); font-size: var(--sh-font-xs); line-height: 1.2; }
        .fin .what span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.3; }
        .fin sh-icon { color: var(--sh-text-muted); }
        .switch { width: 32px; height: 18px; border-radius: 9px; background: var(--sh-border-strong); position: relative; transition: background var(--sh-duration) var(--sh-ease); flex: none; }
        .switch::after { content: ''; position: absolute; left: 2px; top: 2px; width: 14px; height: 14px; border-radius: 50%; background: var(--sh-surface); transition: transform var(--sh-duration) var(--sh-ease); }
        .switch[aria-checked='true'] { background: var(--sh-primary-fill); }
        .switch[aria-checked='true']::after { transform: translateX(14px); }
        .row.stack { flex-direction: column; align-items: stretch; gap: 2px; padding: var(--sh-space-1) 0 0 var(--sh-space-2); }
        .row.stack select { max-width: none; margin-left: calc(-1 * var(--sh-space-2)); }
        select { font: inherit; color: inherit; height: var(--sh-control-md); border: 1px solid transparent; border-radius: var(--sh-radius-md); background: var(--sh-surface-sub);
            padding: 0 var(--sh-space-2); max-width: 168px; min-width: 0; }
        select:hover { border-color: var(--sh-border-strong); }
        .colors { display: flex; flex-direction: column; gap: var(--sh-space-1); padding: var(--sh-space-1) 0; }
        .colors > span { color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
        .swatches { display: flex; flex-wrap: wrap; gap: 6px; }
        .swatch { width: 24px; height: 24px; border-radius: 50%; border: 1px solid var(--sh-border-strong); position: relative; flex: none; }
        .swatch[aria-checked='true'], .swatch.own.on { box-shadow: 0 0 0 2px var(--sh-surface), 0 0 0 4px var(--sh-primary); }
        .swatch.own { display: grid; place-items: center; overflow: hidden; color: var(--sh-text-muted); background: var(--sh-surface-sub); }
        .swatch.own input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
        .switch[aria-checked='mixed']::after { transform: translateX(7px); }
        .differ { flex: 1; text-align: right; color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
        .chips { display: flex; flex-wrap: wrap; gap: var(--sh-space-1); }
        .chips button { height: 24px; padding: 0 var(--sh-space-2); border-radius: var(--sh-radius-full); border: 1px solid var(--sh-border); font-size: var(--sh-font-xs); }
        .chips button:hover { background: var(--sh-hover); }
        .chips button[aria-pressed='true'] { background: var(--sh-primary-soft); border-color: transparent; color: var(--sh-primary-text); }
        .pair { display: grid; grid-template-columns: 1fr 1fr; gap: var(--sh-space-1); }
        .pair.long { grid-template-columns: 1fr; }
        .pair .btn { padding: 0 var(--sh-space-2); min-width: 0; }
        .rooms { display: flex; flex-direction: column; }
        .room { display: flex; justify-content: space-between; gap: var(--sh-space-2); height: var(--sh-control-md); align-items: center; padding: 0 var(--sh-space-2); border-radius: var(--sh-radius-md); text-align: left; }
        .room:hover { background: var(--sh-hover); }
        .room span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .plan { display: flex; align-items: center; }
        .plan .room { flex: 1; min-width: 0; }
        .enter { width: 100%; margin-top: var(--sh-space-2); }
        .plan .btn[aria-pressed] { background: none; color: var(--sh-text-muted); }
        .add { align-self: flex-start; color: var(--sh-primary-text); max-width: 100%; }
        .add .muted { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
        .jobs { display: flex; gap: var(--sh-space-1); }
        .jobs .btn { flex: 1 1 auto; padding: 0 var(--sh-space-1); font-size: var(--sh-font-sm); }
        .total { display: flex; justify-content: space-between; padding: var(--sh-space-2) var(--sh-space-2) 0; border-top: 1px solid var(--sh-border); margin-top: var(--sh-space-1); font-weight: 600; }
        .total.sub { border-top: 0; margin-top: 0; padding-top: 2px; font-weight: 400; color: var(--sh-text-muted); }
        .empty { color: var(--sh-text-muted); padding: var(--sh-space-1) var(--sh-space-2); }
        .edge { display: flex; align-items: center; gap: var(--sh-space-1); }
        .edge .n { width: 26px; text-align: center; color: var(--sh-text-muted); font-size: var(--sh-font-sm); flex: none; }
        .edge select { flex: 1; max-width: none; }
        .edge sh-number, .edge .none { width: 84px; flex: none; }
        .forms { display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; --sh-icon-accent: var(--sh-primary); --sh-icon-stroke: 1.3; }
        .forms button { height: 36px; border-radius: var(--sh-radius-md); display: grid; place-items: center; border: 1px solid transparent; }
        .forms button:hover { background: var(--sh-hover); }
        .forms button[aria-checked='true'] { background: var(--sh-primary-soft); border-color: var(--sh-primary); }
        .formname { text-align: center; color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
        section[data-section='form'] { padding-top: var(--sh-space-1); }
        .cut { display: flex; gap: var(--sh-space-3); align-items: center; padding: var(--sh-space-1) var(--sh-space-2); }
        .cut > div { flex: 1; min-width: 0; display: grid; gap: var(--sh-space-1); }
        .cut svg { flex: none; border: 1px solid var(--sh-border-strong); border-radius: var(--sh-radius-sm); }
        .lay { fill: var(--sh-surface-sub); stroke: var(--sh-border-strong); stroke-width: 0.6; }
        .lay.slab { fill: var(--sh-text-muted); }
        .lay.topsoil { fill: var(--sh-active); }
        .grain { fill: var(--sh-text-muted); opacity: 0.55; }
        .fact { display: flex; justify-content: space-between; padding: 0 var(--sh-space-2); min-height: 24px; align-items: center; }
        .fact span:first-child { color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
        .fact .num { white-space: nowrap; padding-left: var(--sh-space-2); }
        .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; background: var(--sh-success); }
        .dot.warn, .hint .dot { background: var(--sh-warn); }
        .hint { display: flex; align-items: baseline; padding: 2px var(--sh-space-2); font-size: var(--sh-font-sm); line-height: 1.35; }
        .hint .dot { flex: none; }
        .off { display: flex; flex-direction: column; gap: var(--sh-space-2); padding: var(--sh-space-2); border: 1px dashed var(--sh-off); border-radius: var(--sh-radius-md); font-size: var(--sh-font-sm); line-height: 1.35; }
        .off b { color: var(--sh-off); font-weight: 600; }
        .dims { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--sh-space-1); }
        .dims label { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
        .dims span { color: var(--sh-text-muted); font-size: var(--sh-font-xs); padding-left: var(--sh-space-2); }
        .dims select { max-width: none; width: 100%; }
        .acts { display: flex; flex-wrap: wrap; gap: 2px; }
        .line-ends .fact { gap: var(--sh-space-2); }
        .acts.lines { gap: 2px var(--sh-space-2); flex-wrap: nowrap; }
        .acts.lines .btn { min-width: 30px; padding: 0 5px; }
        .row.slide input { flex: 1; min-width: 0; accent-color: var(--sh-primary-fill); }
        .row.slide .pct { width: 44px; text-align: right; font-size: var(--sh-font-sm); }
        .acts.lines span { display: flex; gap: 2px; }
        .picker { position: fixed; right: var(--sh-beside, calc(var(--sh-panel) + 8px)); width: 304px; height: min(620px, calc(100vh - 96px)); z-index: 40; display: flex; flex-direction: column;
            overflow: hidden; animation: pop var(--sh-duration) var(--sh-ease); }
        .picker sh-material-picker { flex: 1; min-height: 0; }
        /* a phone has no room beside the panel: over it, and the house stays in sight above */
        @media (max-width: 720px) { .picker { top: auto !important; left: 8px !important; right: 8px !important; bottom: 64px; width: auto; height: 56%; } }
        header input.name { height: 24px; margin: 0 0 0 -5px; padding: 0 4px; width: calc(100% + 5px); background: none; font: 600 var(--sh-font-lg) / 1.3 var(--sh-font);
            border-radius: var(--sh-radius-sm); text-overflow: ellipsis; }
        header .title { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; text-align: left; width: calc(100% + 5px);
            margin-left: -5px; padding: 1px 4px; border-radius: var(--sh-radius-sm); font: 600 var(--sh-font-lg) / 1.3 var(--sh-font); cursor: text; overflow-wrap: anywhere; }
        /* one long word: a little smaller before it would break in its middle */
        header .title.long { font-size: var(--sh-font-sm); letter-spacing: -.01em; }
        /* the buttons move together for it: "Gartenschlauch" and "Außenwasserhahn" are one word */
        header > .btn { flex: none; }
        header > .btn + .btn { margin-left: calc(-1 * var(--sh-space-2)); }
        @media (min-width: 721px) { header > .btn { min-width: 30px; padding: 0 var(--sh-space-1); } }
        header .title:hover { background: var(--sh-hover); }
        header input.name::placeholder { color: var(--sh-text); opacity: 1; }
        header input.name:focus::placeholder { color: var(--sh-text-muted); }
        header input.name:hover { background: var(--sh-hover); border-color: transparent; }
    `];
    protected override watch = ['store:doc', 'store:selection', 'store:level', 'lang', 'prefs', 'actions', 'settings'] as const;
    /** the finish that is being picked: its key, where the popover stands and how to write it */
    declare picking: {key: string; top: number; left: number | null} | null;
    declare renaming: boolean;
    #pick: {painting: Painting; room?: (d: HomeDoc, f: Finish) => void} | null = null;
    #off: (() => void) | null = null;
    #offSwatches: (() => void) | null = null;

    constructor() {
        super();
        this.picking = null;
        this.renaming = false;
    }
    #fixed = '';
    protected override changed(e: string): void {
        // of the settings only the lock is of interest here
        const fixed = this.editor.looksBack ? 'today' : this.editor.lock === 'all' ? 'locked' : '';
        if (e === 'settings' && this.#fixed === fixed) return;
        this.#fixed = fixed;
        if (e === 'store:selection' || e === 'store:level') {
            this.#closePicker();
            // the slider went away under the hand and will never say that it was let go
            if (this.#sliding) this.#slid();
            this.renaming = false;
        }
        this.requestUpdate();
    }
    override connectedCallback(): void {
        super.connectedCallback();
        this.#offSwatches = onSwatches(() => this.requestUpdate());
    }
    override disconnectedCallback(): void {
        this.#offSwatches?.();
        this.#closePicker();
        super.disconnectedCallback();
    }

    // ---------------------------------------------------------------- writing
    /** a slider or colour field that is one step until it is let go */
    #sliding = false;
    #slide(label: string, recipe: Recipe): void {
        const {store} = this.editor;
        if (!store.busy) store.begin(label);
        this.#sliding = true;
        store.preview(recipe);
    }
    #slid(): void {
        this.#sliding = false;
        this.editor.store.commit();
    }
    #apply(label: string, recipe: Recipe): void {
        this.editor.store.update(label, recipe);
    }
    /** A number field whose scrub is one undo step. */
    #num(label: string, value: number | undefined, unit: 'm' | '°' | '%' | '', set: (d: HomeDoc, v: number) => void,
        o: {min?: number; max?: number; step?: number; id?: string; wide?: boolean; placeholder?: string; cls?: string; after?: (typed: number) => void; count?: boolean; decimals?: number;
            hover?: EntityRef} = {}): TemplateResult {
        const {store} = this.editor;
        const what = t('ui.insp.change', {what: label});
        return html`<sh-number class=${o.cls ?? ''} ?wide=${o.wide ?? true} ?count=${o.count ?? false} .decimals=${o.decimals}
            @pointerenter=${o.hover ? () => store.setHover(o.hover!) : nothing} @pointerleave=${o.hover ? () => store.setHover(null) : nothing} data-field=${o.id ?? label} label=${label} unit=${unit} .value=${value} .min=${o.min} .max=${o.max} .step=${o.step}
            placeholder=${o.placeholder ?? ''}
            @sh-begin=${() => store.begin(what)}
            @sh-preview=${(e: CustomEvent<number>) => store.preview(d => set(d, e.detail))}
            @sh-commit=${(e: CustomEvent<number>) => {
                if (store.busy) {
                    store.preview(d => set(d, e.detail));
                    store.commit();
                } else store.update(what, d => set(d, e.detail));
                o.after?.(e.detail);
            }}
            @sh-cancel=${() => store.cancel()}></sh-number>`;
    }
    /** What a measure is called here: a gap says to which side, a flight which one. */
    #measureLabel(ref: EntityRef, m: Measure, all: readonly Measure[]): string {
        const side = /^dist-(left|right|front|back|a|b)$/.exec(m.id)?.[1];
        // whoever stands on the wall's left side and looks at it has its start (a) on the right
        if (ref.from && (side === 'a' || side === 'b')) return t(`ui.insp.gap.${(side === 'a') === (ref.from === 'right') ? 'left' : 'right'}`);
        // along a roof: down to the eave, up to the ridge
        if (side && m.elevationB !== undefined) return t(side === 'front' ? 'ui.insp.gap.down' : 'ui.insp.gap.up');
        // otherwise as it lies on the plan: which way round a thing was drawn or turned nobody can see
        if (m.away) {
            const {x, y} = m.away, k = Math.abs(x) - Math.abs(y);
            // on the exact diagonal the four sides still get four names
            const level = Math.abs(k) < 1e-6 ? x * y > 0 : k > 0;
            const where = level ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down';
            return m.to ? t(`ui.insp.to.${m.to}`, {side: t(`ui.insp.side.${where}`)}) : t(`ui.insp.gap.${where}`);
        }
        if (side) return t(`ui.insp.gap.${side}`);
        if (m.id.startsWith('flight-')) {
            const flights = all.filter(x => x.id.startsWith('flight-'));
            return flights.length > 1 ? t('ui.insp.flight', {n: flights.indexOf(m) + 1}) : t(m.label);
        }
        return t(m.label);
    }
    #measure(ref: EntityRef, m: Measure, all: readonly Measure[], decimals: number, name?: string): TemplateResult {
        // the measure is looked up again in the draft: its `set` belongs to the document it was read from
        return this.#num(name ?? this.#measureLabel(ref, m, all), m.value, m.unit, (d, v) => measuresOf(d, ref).find(x => x.id === m.id)?.set(d, v),
            {id: m.id, ...(m.kind === 'count' ? {step: 1, min: 1, count: true} : {}), ...(m.unit === 'm' && m.kind !== 'count' ? {min: m.distance || m.signed || ['sill', 'base', 'base-b'].includes(m.id) || (ref.kind === 'zone' && (m.id === 'height' || m.id === 'high')) ? undefined : 0.01, decimals} : {}),
                // the views light the chip of the measure the pointer is on
                hover: {...ref, part: `measure:${m.id}`},
                // a measure that does not fit is taken as far as it goes: say so, briefly
                after: typed => {
                    if (offerNear(this.editor, ref, m.id, typed)) return;
                    const now = measuresOf(this.editor.store.doc, ref).find(x => x.id === m.id)?.value;
                    // a lower end typed above the upper one became the upper one
                    if (ref.kind === 'zone' && measuresOf(this.editor.store.doc, ref).some(x => (x.id === 'height' || x.id === 'high') && Math.abs(x.value - typed) < 5e-4)) return;
                    if (now !== undefined && Math.abs(now - typed) > 5e-4) {
                        this.editor.notify(t('ui.insp.clamped', {value: `${formatValue(now, m.unit, getPrefs().unit, language())} ${unitLabel(m.unit, getPrefs().unit)}`.trim()}));
                    }
                }});
    }
    /** `on` undefined: they differ; the first press switches all on. */
    #toggle(label: string, on: boolean | undefined, set: (d: HomeDoc, on: boolean) => void, id = label): TemplateResult {
        return html`<div class="row"><span>${label}</span>${on === undefined ? html`<span class="differ">${t('ui.insp.mixed')}</span>` : nothing}<button class="switch" role="switch" data-field=${id} aria-label=${label} aria-checked=${on ?? 'mixed'}
            @click=${() => this.#apply(label, d => set(d, !on))}></button></div>`;
    }
    #seg<T extends string | number>(label: string, value: T | undefined, options: readonly (readonly [T, string])[], set: (d: HomeDoc, v: T) => void, id = label): TemplateResult {
        return html`<div class="row" data-field=${id}><span>${label}</span><div class="seg" role="radiogroup" aria-label=${label}>
            ${options.map(([v, name]) => html`<button role="radio" aria-checked=${v === value} @click=${() => this.#apply(label, d => set(d, v))}>${name}</button>`)}</div></div>`;
    }
    #select<T extends string>(label: string, value: T | undefined, options: readonly (readonly [T, string])[], set: (d: HomeDoc, v: T) => void, id = label): TemplateResult {
        return html`<div class="row ${options.some(o => o[1].length > 16) ? 'stack' : ''}"><span>${label}</span><select data-field=${id} aria-label=${label} @change=${(e: Event) => {
            const v = (e.target as HTMLSelectElement).value as T;
            this.#apply(label, d => set(d, v));
        }}>${value === undefined ? html`<option value="" disabled .selected=${true}>${t('ui.insp.mixed')}</option>` : nothing}${options.map(([v, name]) => html`<option value=${v} .selected=${v === value}>${name}</option>`)}</select></div>`;
    }
    /** Where a thing has a colour but no material: the usual ones, and any other. */
    #color(label: string, value: string | undefined, swatches: ColorProperty['swatches'], set: (d: HomeDoc, v: string) => void, id = label): TemplateResult {
        const is = (c: string) => value?.toLowerCase() === c.toLowerCase(), own = value !== undefined && !swatches.some(s => is(s.color));
        return html`<div class="colors" data-field=${id}><span>${label}${value === undefined ? ` · ${t('ui.insp.mixed')}` : ''}</span><div class="swatches" role="radiogroup" aria-label=${label}>
            ${swatches.map(s => html`<button class="swatch" role="radio" title=${tx(s.name)} aria-label=${tx(s.name)} aria-checked=${is(s.color)} style="background: ${s.color}" @click=${() => this.#apply(label, d => set(d, s.color))}></button>`)}
            <label class="swatch own ${own ? 'on' : ''}" title=${t('ui.materials.custom')} style=${own ? `background: ${value}` : nothing}>${own ? nothing : html`<sh-icon name="plus" size="16"></sh-icon>`}
                <input type="color" aria-label=${`${label}: ${t('ui.materials.custom')}`} .value=${value ?? '#808080'}
                    @input=${(e: Event) => {
                        const v = (e.target as HTMLInputElement).value;
                        this.#slide(label, d => set(d, v));
                    }}
                    @change=${() => this.#slid()}></label></div></div>`;
    }

    // ---------------------------------------------------------------- properties
    /** One property of one thing, or the same one of several (properties.ts). `name`: what it is called here instead. */
    #row(row: Shared, o: {prefix?: string; name?: string} = {}): TemplateResult {
        const {like: p, of, same} = row, id = `${o.prefix ?? ''}${p.id}`, change = <V extends string | number | boolean>(d: HomeDoc, v: V) => setShared(d, row, v);
        const label = (o.name ?? p.label) + (of.length < row.total ? ` · ${t('ui.insp.nOf', {n: of.length, of: row.total})}` : '');
        switch (p.type) {
            case 'finish': return this.#finish(id, label, row.finish, putOn(of.flatMap(x => (x.type === 'finish' ? [x.surface] : []))), p.use, undefined, undefined, p.offers ? offersFor(p.offers) : []);
            case 'toggle': return this.#toggle(label, same ? p.value : undefined, change, id);
            case 'color': return this.#color(label, same ? p.value : undefined, p.swatches, change, id);
            case 'choice': return p.row ? this.#seg(label, same ? p.value : undefined, p.options, change, id) : this.#select(label, same ? p.value : undefined, p.options, change, id);
            case 'number': {
                if (p.share) return this.#share(p, label, id, same, change);
                return this.#num(label, same ? p.value : undefined, p.unit, change, {
                    id, min: p.min, max: p.max, ...(p.step ? {step: p.step} : {}), ...(p.decimals ? {decimals: p.decimals} : {}), count: p.count ?? false, placeholder: t('ui.insp.mixed'),
                    // what does not fit is taken as far as it goes: say for how many
                    ...(of.length > 1 ? {after: v => {
                        const n = shortOf(this.editor.store.doc, this.editor.store.selection, row, v);
                        if (n) this.editor.notify(t(n === 1 ? 'ui.insp.short.one' : 'ui.insp.short', {n, of: of.length}));
                    }} : {}),
                });
            }
        }
    }
    #share(p: NumberProperty, label: string, id: string, same: boolean, set: (d: HomeDoc, v: number) => void): TemplateResult {
        const min = p.min ?? 0, max = p.max ?? 1;
        return html`<div class="row slide"><span>${label}</span><input type="range" data-field=${id} aria-label=${label} min=${min} max=${max} step=${p.step ?? 0.01} .value=${String(same ? p.value : (min + max) / 2)}
            @input=${(e: Event) => {
                const v = Number((e.target as HTMLInputElement).value);
                this.#slide(t('ui.insp.change', {what: label}), d => set(d, v));
            }} @change=${() => this.#slid()}><span class="num pct">${same ? `${Math.round(((p.value - min) / (max - min)) * 100)} %` : '–'}</span></div>`;
    }
    /** The properties of one thing by name, wherever they stand in its panel. */
    #rows(ref: EntityRef): Rows {
        const all = propertiesOf(this.editor.store.doc, ref).filter(p => !p.many);
        return (id, o) => {
            const p = all.find(x => x.id === id);
            return p ? this.#row(aloneRow(p), o) : nothing;
        };
    }

    // ---------------------------------------------------------------- finishes
    #finish(key: string, label: string, worn: Finish | SharedFinish | undefined, put: Put, use: MaterialUse, room?: (d: HomeDoc, f: Finish) => void, all = t('ui.materials.room'), offers: readonly Offer[] = []): TemplateResult {
        const {finish, differs}: SharedFinish = worn && 'differs' in worn ? worn : {finish: worn ?? {material: 'paint'}, differs: SAME};
        const open = this.picking?.key === key, mixed = differs.size > 0;
        // of different things it says what they have in common, and that the rest differs
        const offer = mixed ? undefined : offers.find(x => sameFinish(x.finish, finish)), name = offer ? tx(offer.name) : finish ? tx(materialDef(finish.material).name) : '';
        return html`<button class="fin ${open ? 'on' : ''}" data-finish=${key} aria-expanded=${open} @click=${(e: Event) => this.#openPicker(key, e, put, room)}>
            <i class=${mixed ? 'mixed' : ''} style=${mixed || !finish ? nothing : swatchStyle(finish)}></i>
            <span class="what"><small>${label}</small><span>${mixed ? (name ? `${name}, ${t('ui.insp.mixed')}` : t('ui.insp.mixed')) : name}</span></span>
            <sh-icon name="chevron-right" size="16"></sh-icon></button>
            ${open ? html`<div class="picker card" style="top: ${this.picking!.top}px; ${this.picking!.left === null ? '' : `left: ${this.picking!.left}px; right: auto`}">
                <sh-material-picker .finish=${finish} .differs=${differs} .offers=${offers} use=${use} ?room=${!!room && !!finish} all=${all}
                    @sh-finish=${(e: FinishEvent) => this.#pick?.painting.choose(e.detail, e.patch)} @sh-room=${() => finish && this.#wholeRoom(finish)}></sh-material-picker></div>` : nothing}`;
    }
    #openPicker(key: string, e: Event, put: Put, room?: (d: HomeDoc, f: Finish) => void): void {
        const same = this.picking?.key === key;
        this.#closePicker();
        if (same) return;
        const top = (e.currentTarget as HTMLElement).getBoundingClientRect().top;
        // beside the inspector the card would lie on the 3D view, where the effect is to be seen: in the split it goes over the plan
        const plan = this.editor.settings.layout === 'split' ? (this.getRootNode() as ShadowRoot).querySelector?.('sh-plan')?.getBoundingClientRect() : undefined;
        const left = plan && plan.width >= 328 ? Math.round(plan.right - 304 - 12) : null;
        this.picking = {key, left, top: Math.max(56, Math.min(top - 48, innerHeight - Math.min(620, innerHeight - 96) - 40))};
        // everything chosen while the picker is open is one step, shown live
        this.#pick = {painting: new Painting(this.editor, put), ...(room ? {room} : {})};
        this.#off = dismissable(this, () => this.#closePicker());
    }
    #wholeRoom(shown: Finish): void {
        const pick = this.#pick, room = pick?.room;
        if (!pick || !room) return;
        const f = pick.painting.last ?? shown;
        pick.painting.also(d => room(d, f));
        this.#closePicker();
    }
    #closePicker(): void {
        this.#off?.();
        this.#off = null;
        if (!this.picking) return;
        const painting = this.#pick?.painting;
        this.picking = null;
        this.#pick = null;
        if (painting?.last) rememberFinish(painting.last);
        painting?.end();
    }
    /** One row for the surfaces of several things, or for several of one thing. */
    #surface(s: Surface): TemplateResult {
        return this.#finish(s.id, surfaceLabel(s), wornBy(this.editor.store.doc, s), putOn(s.refs), s.use);
    }

    // ---------------------------------------------------------------- kinds
    /**
     * The measures of a thing as fields. `o.keep` chooses among them, `o.name` gives one its own name (a side of a terrace,
     * a stretch of a fence), `o.after` is what follows in the same section.
     */
    #measures(ref: EntityRef, skip: readonly string[] = [],
        o: {keep?: (m: Measure) => boolean; name?: (m: Measure) => string | undefined; after?: TemplateResult | typeof nothing; edges?: boolean} = {}): TemplateResult | typeof nothing {
        const all = measuresOf(this.editor.store.doc, ref).filter(m => !skip.includes(m.id) && (o.keep?.(m) ?? true));
        // the sides of an outline are many and stand at the thing itself; here they would bury the rest
        const list = all.length > 6 && !o.edges ? all.filter(m => !/^edge-\d+$/.test(m.id)) : all;
        if (!list.length) return nothing;
        // one column of numbers: two decimals, and three for all as soon as one of them has a millimetre
        const decimals = list.some(m => m.unit === 'm' && Math.abs(m.value * 100 - Math.round(m.value * 100)) > 1e-6) ? 3 : 2;
        return html`<section data-section="measures"><h4>${t('ui.insp.measures')}</h4>${list.map(m => this.#measure(ref, m, list, decimals, o.name?.(m)))}${o.after ?? nothing}</section>`;
    }

    #wall(w: Wall, ref: EntityRef): TemplateResult {
        const doc = this.editor.store.doc;
        const outer = outerSide(plainWalls(doc, w.levelId), plainWalls(doc, w.levelId).find(x => x.id === w.id) ?? w);
        const name = (side: Side) => (outer ? t(outer === side ? 'ui.insp.outside' : 'ui.insp.inside') : t(`ui.insp.${side}`));
        const both = surfacesOf(doc, [ref]).find(s => s.id === 'both');
        const fin = (side: Side) => {
            const key = finishKey(side), face: EntityRef = {kind: 'wall', id: w.id, part: side}, room = facesOf(doc, side);
            // the face that was clicked in 3D says so: "Seite A" alone tells nobody which one it is
            const label = ref.from === side ? `${name(side)} · ${t('ui.insp.clicked')}` : name(side), worn = finishAt(doc, face) ?? undefined, put = putOn([face]);
            const all = (refs: readonly EntityRef[]) => (d: HomeDoc, f: Finish) => paintAll(d, d, refs, f);
            // outside "all" is the whole façade, on every storey; inside it is the room
            if (outer === side) return this.#finish(key, label, worn, put, 'facade', all(doc.levels.flatMap(l => onLevel(doc.walls, l.id)).flatMap((x): EntityRef[] => {
                const part = outsideOf(doc, x);
                return part ? [{kind: 'wall', id: x.id, part}] : [];
            })), t('ui.materials.facade'));
            return this.#finish(key, label, worn, put, 'wall', room ? all(room) : undefined);
        };
        // the walls of the room this side looks into, itself among them
        const facesOf = (doc: HomeDoc, side: Side): EntityRef[] | null => {
            const at = axisAt(w, axisLength(w) * 0.47), q = add(at.p, mul(leftOf(at.d), (side === 'left' ? 1 : -1) * (w.thickness / 2 + 0.08)));
            const room = onLevel(doc.rooms, w.levelId).find(r => pointInPolygon(q, r.polygon));
            return room ? [...facesOfRooms(doc, [room]).filter(r => r.id !== w.id || r.part !== side), {kind: 'wall', id: w.id, part: side}] : null;
        };
        const line = w.locked ? null : baseOnRoof(doc, w), [low, lowB] = footOf(w), high = w.height ?? doc.levels.find(l => l.id === w.levelId)?.height ?? 0;
        const follows = line && Math.abs(line[0] - low) < 1e-6 && Math.abs(line[1] - lowB) < 1e-6;
        return html`${hangs(w) && low >= high && lowB >= (w.heightB ?? high) ? html`<section data-section="hints"><div class="hint"><i class="dot"></i>${t('ui.insp.noWallLeft')}</div></section>` : nothing}
            ${this.#measures(ref)}
            <section>${this.#rows(ref)('toRoof')}${line && !follows ? html`<button class="btn outline" data-field="hang-on-roof" title=${t('ui.insp.hangOnRoof.tip')}
                @click=${() => this.#apply(t('ui.insp.hangOnRoof'), d => void hangOnRoof(d, w.id))}><sh-icon name="roof" size="16"></sh-icon>${t('ui.insp.hangOnRoof')}</button>` : nothing}</section>
            <section data-section="finishes"><h4>${t('ui.insp.finishes')}</h4>${fin('left')}${fin('right')}${both ? this.#finish('both', t('ui.insp.surface.both'), wornBy(doc, both), putOn(both.refs), 'wall') : nothing}</section>`;
    }

    #opening(o: Opening, ref: EntityRef): TemplateResult {
        const get = (d: HomeDoc) => d.openings[o.id]!;
        const spec = openingSpecs[o.type];
        const row = this.#rows(ref);
        // a pair that goes apart has no end it opens to
        const slides = o.type === 'door-sliding', {run, telescope} = slideOf(o), apart = slides && sashesOf(o) > 1 && !telescope && run !== 'niche';
        const cm = (v: number) => (v * 100).toLocaleString(language(), {maximumFractionDigits: 1});
        const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;
        const fit = this.editor.model.fitted.get(o.id);
        const hint = fit === null ? t('ui.insp.offWall') : fit && fit.sill > o.sill + 1e-3 ? t('ui.insp.tooLow', {h: fmtLength(fit.sill)}) : fit ? t('ui.insp.tooHigh', {h: fmtLength(fit.sill + fit.height)}) : isCovered(this.editor.store.doc, o) ? t('ui.insp.covered') : '';
        return html`
            ${hint ? html`<section data-section="hints"><div class="hint"><i class="dot"></i>${hint}</div></section>` : nothing}
            ${slides ? this.#slideHint(o) : nothing}
            ${spec.sizes.length > 1 && (o.type !== 'window-blocks' || blockSizeOf(o) === '19x19') ? html`<section data-section="sizes"><h4>${t('ui.insp.sizes')}</h4><div class="chips">
                ${spec.sizes.map(([w, h]) => html`<button class="num" aria-pressed=${near(w, o.width) && near(h, o.height)}
                    @click=${() => this.#apply(t('ui.insp.sizes'), d => {
                        // through the measures, so the wall's rules about what fits hold for a preset too
                        measuresOf(d, ref).find(m => m.id === 'width')?.set(d, w);
                        measuresOf(d, ref).find(m => m.id === 'height')?.set(d, h);
                    })}>${cm(w)} × ${cm(h)}</button>`)}</div></section>` : nothing}
            ${this.#measures(ref)}
            ${o.type === 'window-blocks' ? this.#blocks(o, ref) : spec.kind === 'window' ? this.#panes(o, sashesOf(o), get, d => Object.values(d.openings).filter(x => x.type === o.type && sashesOf(x) === sashesOf(o) && !x.locked)) : nothing}
            <section data-section="options"><h4>${t('ui.insp.options')}</h4>
                ${row('type')}${row('block-size')}${row('block-pattern')}${row('slide-run')}${row('slide-leaf')}${row('panes-x')}${row('panes-y')}${row('sashes')}${row('slide-way')}
                ${spec.flips && !(apart && run === 'pocket') ? html`<div class="pair">
                    ${o.type === 'window-blocks' || apart ? nothing : html`<button class="btn outline" data-field="flipHinge" @click=${() => this.editor.run('opening.flipHinge')}><sh-icon name="mirror-x" size="16"></sh-icon>${t(slides ? 'ui.insp.slide.to' : 'ui.insp.flipHinge')}</button>`}
                    ${slides && run === 'pocket' ? nothing : html`<button class="btn outline" data-field="flipSide" @click=${() => this.editor.run('opening.flipSide')}><sh-icon name="mirror-y" size="16"></sh-icon>${t('ui.insp.flipSide')}</button>`}</div>` : nothing}
                ${row('open')}${row('shutter-kind')}${row('shutter-style')}${row('shutter-leaves')}${row('shutter-heart')}${row('shutter')}${this.#shutterHint(o)}${row('boards')}${row('shaft')}
            </section>
            ${o.type === 'passage' ? nothing : html`<section data-section="finishes"><h4>${t('ui.insp.finishes')}</h4>
                ${row('block-color')}${row('block-joints')}${row('frame')}${row('leaf', o.type === 'door-garage' ? {name: t('ui.insp.leaf.garage')} : {})}${row('handle')}${row('shutter-color')}
            </section>`}`;
    }

    /** What the leaves of a sliding door meet, with the measures that do not go together. */
    #slideHint(o: Opening): TemplateResult | typeof nothing {
        const {doc} = this.editor.store, meets = slideBlock(doc, o);
        if (!meets) return nothing;
        const own = meets.pocket && ['corner', 'opening', 'leaf', 'curve'].includes(meets.by) ? '.pocket' : '';
        return html`<section data-section="hints"><div class="hint" data-hint="slide-${meets.by}"><i class="dot"></i>${t(`ui.insp.slide.meets.${meets.by}${own}`,
            'need' in meets ? {need: fmtLength(meets.need), has: fmtLength(meets.has)} : meets.by === 'thing' ? {name: itemName(doc.items[meets.id]!)} : {})}</div></section>`;
    }
    /** What the open leaves of hinged shutters meet on the wall, and a heart that is cut smaller than it was typed. */
    #shutterHint(o: Opening): TemplateResult | typeof nothing {
        const {doc} = this.editor.store, wall = doc.walls[o.wallId], h = wall && hingedShutters(o, wall);
        if (!h) return nothing;
        const meets = shutterBlock(doc, o);
        return html`${this.#heartHint(o.shutter!, heartOf(h).most)}${meets ? html`<div class="hint" data-hint="shutter-meets"><i class="dot"></i>${
            t(`ui.insp.shutter.meets.${meets.by}`, meets.by === 'thing' ? {name: itemName(doc.items[meets.id]!)} : {})}</div>` : nothing}`;
    }
    #heartHint(s: Shutter, most: number | undefined): TemplateResult | typeof nothing {
        if (s.style !== 'heart' || most === undefined || (s.heart ?? HEART) < most + 0.005) return nothing; // less than one reads in the hint
        return html`<div class="hint" data-hint="heart-small"><i class="dot"></i>${most < 0.005 ? t('ui.insp.shutter.heart.none') : t('ui.insp.shutter.heart.small', {h: fmtLength(most)})}</div>`;
    }

    /** How many blocks there are, what happens to the rest, and the sizes near this one at which whole blocks fit. */
    #blocks(o: Opening, ref: EntityRef): TemplateResult {
        const {doc} = this.editor.store, {across, up} = blockGrid(o), n = across.count * up.count, w = doc.walls[o.wallId];
        const cm = (v: number) => (v * 100).toLocaleString(language(), {maximumFractionDigits: 1});
        const say = (way: 'across' | 'up'): string => {
            const r = way === 'across' ? across : up, off = r.size - blockSide(o, way);
            return r.fit === 'even' ? '' : t(`ui.insp.blocks.${way}.${r.fit}`, r.fit === 'edge' ? {e: cm(r.edge)}
                : {e: (Math.abs(off) * 1000).toLocaleString(language(), {maximumFractionDigits: 1, minimumFractionDigits: 1}), how: t(`ui.insp.blocks.${off > 0 ? 'larger' : 'smaller'}`)});
        };
        const hints = [say('across'), say('up')].filter(Boolean), of = new Map(measuresOf(doc, ref).map(m => [m.id, m.value]));
        // only what fits beside the neighbours and into the wall
        const wide = o.width + (of.get('dist-a') ?? 0) + (of.get('dist-b') ?? 0) + 1e-6, high = (w?.height ?? doc.levels.find(l => l.id === w?.levelId)?.height ?? Infinity) - o.sill + 1e-6;
        const sizes = evenSizes(o).filter(s => (s.width <= o.width || s.width <= wide) && (s.height <= o.height || s.height <= high)).slice(0, 4);
        return html`<section data-section="blocks"><h4>${t('ui.kind.window-blocks')}</h4>
            <div class="fact"><span>${t('ui.insp.blocks.count', {x: across.count, y: up.count})}</span><span class="num" data-field="blocks-count">${n === 1 ? t('ui.insp.blocks.one') : t('ui.insp.blocks.n', {n})}</span></div>
            ${hints.length ? hints.map(x => html`<div class="hint" data-hint="blocks-rest"><i class="dot"></i>${x}</div>`) : html`<div class="fact" data-field="blocks-even"><span>${t('ui.insp.blocks.even')}</span></div>`}
            ${sizes.length ? html`<div class="fact"><span>${t('ui.insp.blocks.fits')}</span></div><div class="chips">${sizes.map(s => html`<button class="num" data-even="${s.across}x${s.up}" title=${t('ui.insp.blocks.count', {x: s.across, y: s.up})}
                @click=${() => this.#apply(t('ui.insp.blocks.fit'), d => {
                    measuresOf(d, ref).find(m => m.id === 'width')?.set(d, s.width);
                    measuresOf(d, ref).find(m => m.id === 'height')?.set(d, s.height);
                })}>${cm(s.width)} × ${cm(s.height)}</button>`)}</div>` : nothing}
        </section>`;
    }

    /** Glazing bars, said as the panes they make in each sash. `alike`: the windows that can take them over. */
    #panes(w: {panes?: [number, number]}, sashes: number, get: (d: HomeDoc) => {panes?: [number, number]}, alike?: (d: HomeDoc) => {panes?: [number, number]}[], no = '', all = t('ui.insp.panes.all')): TemplateResult {
        const [x, y] = w.panes ?? [1, 1];
        const put = (to: {panes?: [number, number]}, nx: number, ny: number): void => {
            if (nx > 1 || ny > 1) to.panes = [nx, ny];
            else delete to.panes;
        };
        const of = (o: {panes?: [number, number]}, i: 0 | 1): number => o.panes?.[i] ?? 1, same = (o: {panes?: [number, number]}): boolean => of(o, 0) === x && of(o, 1) === y;
        const field = {min: 1, max: 8, step: 1, count: true};
        return html`<section data-section="panes${no}"><h4>${t('ui.insp.panes')}</h4>
            <div class="chips">${([[1, 1], [1, 2], [1, 3], [2, 2], [2, 3], [2, 4]] as const).map(([nx, ny]) => html`<button class="num" data-panes="${nx}x${ny}" aria-pressed=${x === nx && y === ny}
                title=${nx * ny > 1 ? t('ui.insp.panes.preset', {x: nx, y: ny}) : ''} @click=${() => this.#apply(t('ui.insp.panes'), d => put(get(d), nx, ny))}>${nx * ny > 1 ? `${nx} × ${ny}` : t('ui.insp.panes.none')}</button>`)}</div>
            ${this.#num(t('ui.insp.panes.x'), x, '', (d, v) => put(get(d), Math.round(v), of(get(d), 1)), {...field, id: `panes-x${no}`})}
            ${this.#num(t('ui.insp.panes.y'), y, '', (d, v) => put(get(d), of(get(d), 0), Math.round(v)), {...field, id: `panes-y${no}`})}
            ${sashes > 1 && x * y > 1 ? html`<div class="fact"><span>${t('ui.insp.panes.total', {n: sashes})}</span><span class="num" data-field="panes-total">${sashes * x * y}</span></div>` : nothing}
            ${alike?.(this.editor.store.doc).some(o => !same(o)) ? html`<button class="btn outline" data-field="panes-all${no}"
                @click=${() => this.#apply(t('ui.insp.panes'), d => { for (const o of alike(d)) put(o, x, y); })}>${all}</button>` : nothing}
        </section>`;
    }

    #room(r: Room, ref: EntityRef): TemplateResult {
        const get = (d: HomeDoc) => d.rooms[r.id]!;
        const doc = this.editor.store.doc;
        const walls = surfacesOf(doc, [ref]).find(s => s.id === 'walls');
        const facts = roomFacts(doc, r.id);
        // only under a slope the living area is another number than the floor's
        const sloped = facts !== null && Math.abs(facts.livingArea - facts.area) > 0.005 && facts.livingArea > 0;
        return html`
            <section>
                <div class="fact"><span>${t('ui.insp.area')}</span><span class="num" data-field="area">${fmtArea(facts?.area ?? area(r.polygon))}</span></div>
                <button class="btn outline enter" data-act="view.enter" @click=${() => this.editor.run('view.enter')}><sh-icon name="enter" size="18"></sh-icon>${t('view.enter')}</button>
                ${sloped ? html`<div class="fact" title=${t('ui.living.rule')}><span>${t('ui.insp.living')}</span><span class="num" data-field="living">${fmtArea(facts.livingArea)}</span></div>
                    <div class="fact"><span>${t('ui.insp.heights')}</span><span class="num">${facts.heightMin.toLocaleString(language(), {minimumFractionDigits: 2, maximumFractionDigits: 2})} – ${fmtLength(facts.heightMax)}</span></div>` : nothing}
            </section>
            ${this.#measures(ref)}
            ${r.terrace ? this.#terrace(r, ref) : nothing}
            <section data-section="finishes"><h4>${t('ui.insp.finishes')}</h4>
                ${this.#finish('floor', t('ui.insp.floor'), r.floor, (d, f) => void (get(d).floor = f), 'floor')}
                ${r.terrace ? this.#rows(ref)('guard-finish') : nothing}
                ${walls && !r.terrace ? this.#finish('walls', t('ui.insp.walls'), wornBy(doc, walls), putOn(walls.refs), 'wall') : nothing}
                ${r.terrace ? nothing : this.#finish('ceiling', t('ui.insp.ceiling'), r.ceiling, (d, f) => void (get(d).ceiling = f), 'ceiling')}
            </section>
            ${r.terrace ? nothing : html`<section>
                ${this.#rows(ref)('openCeiling')}${this.#rows(ref)('livingArea')}
            </section>`}`;
    }
    /** What a terrace lies on, what is at its edges, and what is still missing to get out onto it. */
    #terrace(r: Room, ref: EntityRef): TemplateResult {
        const {store} = this.editor, {doc} = store, row = this.#rows(ref), deck = deckOf(doc, r), up = deck ? deck.z - (levelOf(doc, r.levelId)?.elevation ?? 0) : 0, roof = doc.roofs[r.terrace!.roofId ?? ''], enabled = (id: string) => !store.busy && this.editor.actions.get(id)?.enabled?.();
        const act = (id: string, icon: string) => (enabled(id) ? html`<button class="btn outline" data-field=${id} @click=${() => this.editor.run(id)}><sh-icon name=${icon} size="16"></sh-icon>${t(id)}</button>` : nothing);
        const without = Object.values(doc.dormers).filter(x => !hasDoor(x) && dormerAtTerrace(doc, x.id)?.id === r.id);
        return html`<section data-section="terrace"><h4>${t(r.terrace!.dormerId ? 'ui.insp.terrace.loggia' : 'ui.insp.terrace')}</h4>
                ${['guard', 'guard-style', 'guard-height', 'buildUp'].map(x => row(x))}
                ${deck ? html`<div class="fact"><span>${t('ui.insp.terrace.step')}</span><span class="num" data-field="terrace-step">${fmtLength(up)}</span></div>` : nothing}
                ${up > 0.15 ? html`<div class="hint" data-hint="terrace-high"><i class="dot"></i>${t('ui.insp.terrace.stepHigh', {by: fmtLength(up)})}</div>` : up < -0.05 ? html`<div class="hint" data-hint="terrace-low"><i class="dot"></i>${t('ui.insp.terrace.stepLow', {by: fmtLength(-up)})}</div>` : nothing}
                ${without.map(x => html`<div class="hint" data-hint="terrace-no-door"><i class="dot"></i>${t('ui.insp.terrace.noDoor')}</div><button class="btn outline" data-door=${x.id} @click=${() => putDoor(this.editor, x.id)}><sh-icon name="opening" size="16"></sh-icon>${t('dormer.door')}</button>`)}
                ${act('terrace.whole', 'roof-terrace')}${act('terrace.restore', 'roof')}
                ${r.terrace!.dormerId ? html`<button class="btn outline" data-field="to-cut" @click=${() => store.select([{kind: 'dormer', id: r.terrace!.dormerId!}])}><sh-icon name="roof-cut" size="16"></sh-icon>${t('ui.insp.terrace.toCut')}</button>`
                    : roof ? html`<button class="btn outline" data-field="to-roof" @click=${() => store.select([{kind: 'roof', id: roof.id}])}><sh-icon name="roof" size="16"></sh-icon>${t('ui.insp.terrace.toRoof')}</button>` : nothing}
            </section>`;
    }

    #roof(r: Roof, ref: EntityRef): TemplateResult {
        const get = (d: HomeDoc) => d.roofs[r.id]!;
        const kinds = (['slope', 'gable', 'halfhip'] as const).map(x => [x, t(`ui.insp.edge.${x}`)] as const);
        const kind = roofKindOf(r), row = this.#rows(ref), ramp = r.locked || this.editor.store.busy ? null : roofAsRamp(this.editor.store.doc, r.id);
        // the sides by the compass, as the plan's north arrow shows them; two that look the same way get a number
        const fp = r.footprint, turn = fp.reduce((s, q, i) => s + q.x * fp[(i + 1) % fp.length]!.y - fp[(i + 1) % fp.length]!.x * q.y, 0) > 0 ? 1 : -1;
        const north = this.editor.store.doc.site.north;
        const points = fp.map((q, i) => {
            const n = fp[(i + 1) % fp.length]!, out = {x: (n.y - q.y) * turn, y: -(n.x - q.x) * turn};
            // degrees clockwise from the plan's up, then from north
            const bearing = (((Math.atan2(out.x, -out.y) * 180) / Math.PI - north) % 360 + 360) % 360;
            return COMPASS[Math.round(bearing / 45) % 8]!;
        });
        const sides = points.map((c, i) => {
            const twice = points.filter(x => x === c).length > 1, n = points.slice(0, i + 1).filter(x => x === c).length;
            return {short: t(`ui.compass.${c}.short`) + (twice ? n : ''), name: t(`ui.compass.${c}`) + (twice ? ` ${n}` : '')};
        });
        return html`
            ${ramp ? html`<section data-section="ramp"><div class="hint" data-hint="to-ramp"><i class="dot"></i>${t(`ui.insp.toRamp.${ramp.soil.length ? (ramp.soil.length > 1 ? 'many' : 'one') : 'none'}`, {n: ramp.soil.length})}</div>
                <button class="btn outline" data-field="to-ramp" @click=${() => this.editor.run('ramp.fromRoof')}><sh-icon name="ramp" size="16"></sh-icon>${t('ramp.fromRoof')}</button></section>` : nothing}
            ${this.#roofRest(r)}
            ${(['terrace.make', 'terrace.restore'] as const).filter(x => !this.editor.store.busy && this.editor.actions.get(x)?.enabled?.()).map(x => html`<section><button class="btn outline" data-field=${x} @click=${() => this.editor.run(x)}><sh-icon name=${x === 'terrace.make' ? 'roof-terrace' : 'roof'} size="16"></sh-icon>${t(x)}</button></section>`)}
            <section data-section="form"><div class="forms" role="radiogroup" aria-label=${t('ui.group.roofs')}>
                ${ROOFS.map(k => html`<button role="radio" data-roof=${k} aria-checked=${kind === k} title=${t(`ui.kind.roof-${k}`)} aria-label=${t(`ui.kind.roof-${k}`)}
                    @click=${() => this.#apply(t(`ui.kind.roof-${k}`), d => setRoofKind(d, r.id, k))}><sh-icon name="roof-${k}" size="28"></sh-icon></button>`)}
            </div><div class="formname">${kind ? t(`ui.kind.roof-${kind}`) : t('ui.insp.roof.own')}</div></section>
            ${this.#measures(ref)}
            <section data-section="edges"><h4>${t('ui.insp.edges')}</h4>
                ${r.edges.map((e, i) => html`<div class="edge" data-edge=${i}
                    @pointerenter=${() => this.editor.store.setHover({kind: 'roof', id: r.id, part: `edge-${i}`})} @pointerleave=${() => this.editor.store.setHover(null)}>
                    <span class="n" title=${sides[i]!.name}>${sides[i]!.short}</span>
                    <select aria-label=${sides[i]!.name} @change=${(ev: Event) => {
                        const v = (ev.target as HTMLSelectElement).value as typeof e.type;
                        this.#apply(sides[i]!.name, d => void (get(d).edges[i]!.type = v));
                    }}>${kinds.map(([v, name]) => html`<option value=${v} ?selected=${e.type === v}>${name}</option>`)}</select>
                    ${e.type === 'gable' ? html`<span class="none"></span>` : this.#num('', e.pitch, '°', (d, v) => setPitch(d, r.id, v, i), {min: 1, max: 80, step: 1, wide: false, id: `pitch-${i}`})}
                </div>`)}
            </section>
            <section data-section="finishes"><h4>${t('ui.insp.finishes')}</h4>
                ${['covering', 'lining', 'fascia', 'thickness', 'gutters', 'downpipes', 'snowGuards', 'foot', 'foot-width', 'foot-pitch'].map(x => row(x))}
                ${r.gutters !== false && r.downpipes && !r.hidden && !downpipes(this.editor.store.doc).has(r.id) ? html`<div class="hint" data-hint="downpipes"><i class="dot"></i>${t('ui.insp.downpipes.none')}</div>` : nothing}
            </section>`;
    }

    /** A roof that does not lie on its walls, or is no whole roof. What is meant to stand free is none of it (geom/roof-rest.ts). */
    #roofRest(r: Roof): TemplateResult | typeof nothing {
        const doc = this.editor.store.doc;
        if (r.hidden || this.editor.store.busy) return nothing;
        const floats = floatsOver(doc, r.id), out = comesThrough(doc, r.id), apart = fallsApart(r);
        if (!floats.length && !out.length && !apart) return nothing;
        const gap = Math.max(...floats.map(x => x.most)), even = floats.every(x => x.most - x.gap < 0.01 && gap - x.gap < 0.01), act = t('ui.insp.roof.toWalls');
        return html`<section data-section="hints">
            ${floats.length ? html`<div class="hint" data-hint="roof-floats"><i class="dot"></i>${t(`ui.insp.roof.floats${even ? '' : '.upTo'}`, {h: fmtLength(gap)})}</div>` : nothing}
            ${out.length ? html`<div class="hint" data-hint="roof-through"><i class="dot"></i>${t('ui.insp.roof.through', {h: fmtLength(Math.max(...out.map(x => x.out)))})}</div>` : nothing}
            ${(floats.length || out.length) && !r.locked ? html`<button class="btn outline" data-field="walls-to-roof" title=${t('ui.insp.roof.toWalls.tip')} @click=${() => this.#apply(act, d => void wallsToTheRoof(d, r.id))}>${act}</button>` : nothing}
            ${apart ? html`<div class="hint" data-hint="roof-apart"><i class="dot"></i>${t('ui.insp.roof.apart')}</div>` : nothing}
        </section>`;
    }

    /** How one gets on or off a stair that fills a rectangle; it stays where it is. */
    #stairEnd(end: 'bottom' | 'top', now: StairStrip, id: string): TemplateResult {
        const label = t(`ui.insp.stair.${end}`);
        return html`<div class="row stack" data-field="stair-${end}"><span>${label}</span><div class="seg fill" role="radiogroup" aria-label=${label} data-tip=${t('ui.insp.stair.sides')}>
            ${(['left', 'straight', 'right'] as const).map(x => html`<button role="radio" data-end=${x} aria-checked=${now[end] === x} @click=${() => this.#apply(label, d => setStairEnd(d, id, end, x))}>${t(`ui.insp.stair.${end}.${x}`)}</button>`)}</div></div>`;
    }
    /** A folding attic stair: out or up, from which end, and the hatch it hangs in. */
    #foldingStair(s: Stair, ref: EntityRef): TemplateResult {
        const doc = this.editor.store.doc, row = this.#rows(ref), out = isFoldedOut(s), facts = stairFactsOf(doc, s), {length} = hatchOf(s);
        const f = foldOf(s, floorToFloor(doc, s.levelId), clearOf(doc, s.levelId)), near = (a: number, b: number) => Math.abs(a - b) < 1e-3, cm = (v: number) => Math.round(v * 100);
        return html`
            <section data-section="form">
                <button class="btn outline" data-field="fold" aria-pressed=${out} ?disabled=${s.locked === true} @click=${() => this.editor.run(out ? 'stair.foldUp' : 'stair.foldOut')}><sh-icon name="stair-folding" size="16"></sh-icon>${t(out ? 'ui.insp.folding.up' : 'ui.insp.folding.down')}</button>
                <button class="btn outline" data-field="hang" ?disabled=${s.locked === true} data-tip=${t('ui.insp.folding.turn.tip')} @click=${() => this.editor.run('stair.hang')}><sh-icon name="flip" size="16"></sh-icon>${t('ui.insp.folding.turn')}</button>
            </section>
            <section data-section="facts" class="facts">
                <div class="fact"><span>${t('ui.insp.folding.treads')}</span><span class="num">${f.treads.length}</span></div>
                <div class="fact"><span>${t('ui.insp.folding.last')}</span><span class="num">${fmtLength(f.rise - (f.treads.at(-1)?.z ?? 0))}</span></div>
                ${facts.hints.map(h => html`<div class="hint" data-hint=${h}><i class="dot"></i>${tx(stairHintText[h])}</div>`)}
            </section>
            <section data-section="sizes"><h4>${t('ui.insp.folding.sizes')}</h4><div class="chips">
                ${HATCHES.map(([l, w]) => html`<button class="num" data-size-of="${cm(l)}x${cm(w)}" aria-pressed=${near(l, length) && near(w, s.width)} @click=${() => this.#apply(t('ui.insp.folding.sizes'), d => {
                    const x = d.stairs[s.id]!;
                    Object.assign(x, atHatch({...hatchPlace(x), length: l, width: w}, x.hatch));
                })}>${cm(l)} × ${cm(w)}</button>`)}
            </div></section>
            ${this.#measures(ref)}
            <section data-section="options"><h4>${t('ui.insp.options')}</h4>${row('railing')}${row('guard')}</section>
            <section data-section="finishes"><h4>${t('ui.insp.finishes')}</h4>${row('treads')}${row('structure')}${row('lid')}${row('frame')}${row('railing-finish')}</section>`;
    }
    #stair(s: Stair, ref: EntityRef): TemplateResult {
        if (isFolding(s)) return this.#foldingStair(s, ref);
        if (s.garden) return this.#gardenSteps(s, ref);
        const get = (d: HomeDoc) => d.stairs[s.id]!;
        const doc = this.editor.store.doc, lang = language(), row = this.#rows(ref);
        const facts = stairFactsOf(doc, s), better = betterSteps(doc, s), strip = stairStrip(s);
        // its size is the user's own: other steps share it out anew
        const flights = s.segments.flatMap(q => (q.type === 'flight' ? [q.length] : [])), sized = s.preset === 'custom' || s.preset === 'winder-ends' || Math.max(...flights) - Math.min(...flights) > 0.4;
        const cm = (v: number) => `${(v * 100).toLocaleString(lang, {minimumFractionDigits: 1, maximumFractionDigits: 1})} cm`;
        const rise = (d: HomeDoc) => get(d).rise ?? floorToFloor(d, get(d).levelId);
        // the dot stands at the number that is the reason, not at the step rule for everything
        const warn = (...hints: typeof facts.hints) => (hints.some(h => facts.hints.includes(h)) ? html`<i class="dot warn"></i>` : nothing);
        const reshape = (d: HomeDoc, preset = get(d).preset, steps = get(d).steps) => {
            const p = stairPreset(preset);
            if (!p) return;
            get(d).preset = preset;
            get(d).segments = p.segments(rise(d), get(d).width, steps);
            // another form starts with the step count it would recommend
            const better = steps === undefined ? betterStepsFor(get(d), rise(d)) : null;
            if (better !== null) {
                get(d).steps = better;
                get(d).segments = p.segments(rise(d), get(d).width, better);
            }
        };
        return html`
            <section data-section="form">
                ${this.#select(t('ui.group.stairs'), s.preset, [...stairPresets.map(p => [p.id, tx(p.name)] as const), ...(s.preset === 'custom' ? [['custom', t('ui.insp.stair.custom')] as const] : [])],
                    (d, v) => {
                        if (v === 'custom') return;
                        const now = stairStrip(get(d));
                        // between a straight one and one with turned ends nothing but the ends is another
                        if (now && (v === 'winder-ends' || v === 'straight')) {
                            const e: StairEnd = v === 'straight' ? 'straight' : 'right';
                            Object.assign(get(d), stripStair(turnEnds(now, {bottom: e, top: e})));
                            return;
                        }
                        delete get(d).steps;
                        reshape(d, v, undefined);
                    })}
                ${strip ? html`${this.#stairEnd('bottom', strip, s.id)}${this.#stairEnd('top', strip, s.id)}` : nothing}
                ${stairPreset(s.preset)?.mirrors !== false ? html`<button class="btn outline" data-field="mirror" @click=${() => this.editor.run('stair.mirror')}><sh-icon name="flip" size="16"></sh-icon>${t('ui.insp.stair.mirror')}</button>` : nothing}
            </section>
            <section data-section="facts" class="facts ${facts.rating}">
                ${this.#num(t('ui.insp.steps'), facts.steps, '', (d, v) => {
                    get(d).steps = Math.round(v);
                    if (!sized) reshape(d);
                }, {min: 2, max: 40, step: 1, id: 'steps', count: true})}
                <div class="fact"><span>${t('ui.insp.treads.count')}</span><span class="num">${facts.steps - 1}</span></div>
                <div class="fact"><span>${t('ui.insp.stair.rise')}</span><span class="num">${warn('rise')}${cm(facts.rise)}</span></div>
                <div class="fact"><span>${t('ui.insp.stair.going')}</span><span class="num">${warn('going', 'uneven')}${cm(facts.going)}</span></div>
                <div class="fact"><span>${t('ui.insp.stair.rule')}</span><span class="num"><i class="dot ${facts.hints.includes('rule') ? 'warn' : ''}"></i>${cm(facts.rule)}</span></div>
                ${facts.headroom !== null && facts.hints.includes('headroom') ? html`<div class="fact"><span>${t('ui.insp.stair.headroom')}</span><span class="num"><i class="dot warn"></i>${fmtLength(facts.headroom)}</span></div>` : nothing}
                ${facts.hints.map(h => html`<div class="hint"><i class="dot"></i>${tx(stairHintText[h])}</div>`)}
                ${better !== null ? html`<button class="btn outline" data-field="better" @click=${() => this.#apply(t('ui.insp.steps'), d => {
                    get(d).steps = better;
                    if (!sized) reshape(d);
                })}>${t('ui.insp.stair.better', {from: facts.steps, to: better})}</button>` : nothing}
            </section>
            ${this.#measures(ref, ['steps'])}
            <section data-section="options"><h4>${t('ui.insp.options')}</h4>
                ${row('style')}${row('railing')}${row('railing-kind')}${row('bar-gap')}${s.railing === 'none' || s.handrail ? nothing : this.#gapNotes(s.barGap, stairGaps(doc, s))}
            </section>
            <section data-section="finishes"><h4>${t('ui.insp.finishes')}</h4>
                ${row('treads')}${row('risers')}${row('railing-finish')}
                ${this.#stairLike(s)}
            </section>`;
    }

    /** The look of another stair for this one. */
    #stairLike(s: Stair): TemplateResult | typeof nothing {
        const options = lookOptions(this.editor.store.doc, s.id);
        if (!options.length || s.locked) return nothing;
        return html`<label class="row" data-field="stair-like"><span>${t('ui.insp.stair.like')}</span><select aria-label=${t('ui.insp.stair.like')} .value=${''} @change=${(e: Event) => {
            const box = e.target as HTMLSelectElement, from = lookOf(this.editor.store.doc, box.value);
            box.value = '';
            if (from) this.#apply(t('ui.insp.stair.like'), d => takeStairLook(d, s.id, from));
        }}><option value="">${t('ui.insp.stair.like.pick')}</option>${options.map(([k, label]) => html`<option value=${k}>${label}</option>`)}</select></label>`;
    }
    /** An imported stair: what it would become as one of ours, and whose look it takes. */
    #stairModel(it: Item): TemplateResult {
        const {doc} = this.editor.store, m = modelStair(doc, it.id);
        if (typeof m === 'string') return html`<section data-section="stair"><div class="hint muted" data-hint="stair-model">${whyText(m)}</div></section>`;
        const options = lookOptions(doc, it.id), usual = lookKey(usualLook(doc)), look = this.#like?.id === it.id ? this.#like.key : usual;
        return html`<section data-section="stair"><div class="hint muted" data-hint="stair-model">${t('ui.insp.stairModel')}</div>
            <div class="hint muted" data-hint="stair-becomes">${t('ui.stairs.becomes', {form: formText(doc, m.stair)})}</div>
            ${m.sure ? nothing : html`<div class="hint" data-hint="stair-unsure"><i class="dot"></i>${t('ui.stairs.unsure')}</div>`}
            ${options.length ? html`<label class="row" data-field="stair-look"><span>${t('ui.stairs.look')}</span><select aria-label=${t('ui.stairs.look')} @change=${(e: Event) => {
                this.#like = {id: it.id, key: (e.target as HTMLSelectElement).value};
                this.requestUpdate();
            }}><option value="own" .selected=${look === 'own'}>${t('ui.stairs.look.own')}</option>${options.map(([k, label]) => html`<option value=${k} .selected=${k === look}>${t('ui.stairs.look.like', {name: label})}</option>`)}</select></label>` : nothing}
            <button class="btn outline" data-field="own-stair" @click=${() => convertStairs(this.editor, [{item: it.id, like: lookOf(doc, look)}])}><sh-icon name="stair" size="16"></sh-icon>${t('stair.convert')}</button></section>`;
    }
    #like: {id: Id; key: string} | null = null;

    /** The ready-made sizes of a piece: a few as chips, many as one choice per dimension (a shelf comes in 34). */
    #sizes(it: Item, sizes: NonNullable<ItemType['sizes']>): TemplateResult {
        const get = (d: HomeDoc) => d.items[it.id]!, head = t(itemType(it.type)?.kinds && !itemType(it.type)?.stages ? 'ui.insp.kinds' : 'ui.insp.sizes');
        const cm = (v: number) => Math.round(v * 100);
        const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;
        const take = (s: (typeof sizes)[number]) => this.#apply(head, d => {
            resizeItem(get(d), s.size);
            if (s.params) get(d).params = {...get(d).params, ...s.params};
        });
        // two of one size differ in how they are made
        const params = resolveParams(itemType(it.type)!, it.params), other = (s: (typeof sizes)[number]) => Object.entries(s.params ?? {}).filter(([k, v]) => params[k] !== v).length;
        const same = (a: ItemSize, b: ItemSize) => near(a.w, b.w) && near(a.d, b.d) && near(a.h, b.h), taken = sizes.filter(s => same(s.size, it)).sort((a, b) => other(a) - other(b))[0];
        if (sizes.length <= 8) {
            return html`<section data-section="sizes"><h4>${head}</h4><div class="chips">
                ${sizes.map(s => html`<button class="num" data-size-of=${tx(s.label)} title="${cm(s.size.w)} × ${cm(s.size.d)} × ${cm(s.size.h)}"
                    aria-pressed=${s === taken} @click=${() => take(s)}>${tx(s.label)}</button>`)}
            </div></section>`;
        }
        const dims = [['w', 'ui.insp.width'], ['d', 'ui.insp.depth'], ['h', 'ui.insp.height']] as const;
        // choosing one dimension takes the ready-made size that has it and is nearest in the other two
        const choose = (dim: 'w' | 'd' | 'h', v: number) => {
            const fits = sizes.filter(s => near(s.size[dim], v));
            const far = (s: (typeof sizes)[number]) => dims.reduce((n, [k]) => n + Math.abs(s.size[k] - it[k]), 0);
            const best = fits.sort((a, b) => far(a) - far(b) || other(a) - other(b))[0];
            if (best) take(best);
        };
        return html`<section data-section="sizes"><h4>${head}</h4><div class="dims">
            ${dims.map(([k, label]) => {
                const values = [...new Set(sizes.map(s => cm(s.size[k])))].sort((a, b) => a - b);
                const now = cm(it[k]);
                return html`<label><span>${t(label)}</span><select class="num" data-size=${k} aria-label=${t(label)} ?disabled=${values.length < 2}
                    @change=${(e: Event) => choose(k, Number((e.target as HTMLSelectElement).value) / 100)}>
                    ${values.includes(now) ? nothing : html`<option selected disabled>${now}</option>`}
                    ${values.map(v => html`<option value=${v} ?selected=${v === now}>${v}</option>`)}</select></label>`;
            })}</div></section>`;
    }

    #item(it: Item, ref: EntityRef): TemplateResult {
        const get = (d: HomeDoc) => d.items[it.id]!;
        const type = itemType(it.type);
        const params = type ? resolveParams(type, it.params) : {};
        const has = measuresOf(this.editor.store.doc, ref).some(m => m.id === 'rotation');
        // a tree's gap to a house wall metres away says nothing
        const outdoors = type?.category === 'plants' || type?.category === 'outdoor';
        const trouble = type?.onRoof ? roofTrouble(this.editor.store.doc, it) : null, gates = gatesOf(this.editor.store.doc, it.id), facts = this.#facts(it, type?.facts?.(it, params) ?? []);
        // a projector's throw ratio stands with its picture
        const options = (type?.params ?? []).filter(p => p.type !== 'grid' && p.id !== CANDLES && !(type!.lens && p.id === 'throw') && !(type!.charger && CHARGING.has(p.id)) && !gates.some(g => g.id === p.id));
        const covers = hiddenWindows(this.editor.store.doc, it).length;
        const row = this.#rows(ref);
        return html`
            ${this.#projection(it, row)}
            ${type && lacksLook(type, params) ? html`<section data-section="hints"><div class="hint" data-hint="look"><i class="dot"></i>${t('ui.insp.look.hint')}</div></section>` : nothing}
            ${trouble ? html`<section data-section="hints"><div class="hint" data-hint=${`roof-${trouble}`}><i class="dot"></i>${t(`ui.insp.roof.${trouble}`)}</div></section>` : nothing}
            ${covers ? html`<section data-section="hints"><div class="hint" data-hint="covers"><i class="dot"></i>${t(covers > 1 ? 'ui.insp.covers.many' : 'ui.insp.covers', {n: covers})}</div></section>` : nothing}
            ${isRailingModel(it) ? html`<section data-section="railing"><div class="hint muted" data-hint="railing-model">${t('ui.insp.railingModel')}</div>
                <button class="btn outline" data-field="own-railing" @click=${() => {
                    let to: EntityRef | null = null;
                    this.#apply(t('ui.insp.railingModel.do'), d => void (to = railingFromModel(d, it.id)));
                    if (to) this.editor.store.select([to]);
                }}><sh-icon name="railing" size="16"></sh-icon>${t('ui.insp.railingModel.do')}</button></section>` : nothing}
            ${isModelStair(it) && !besideStair(this.editor.store.doc, it) ? this.#stairModel(it) : nothing}
            ${gates.length ? html`<section data-section="gates">${gates.map(g => row(g.id))}</section>` : nothing}
            ${this.#hangs(it)}${this.#connect(it)}
            ${type?.display ? html`<section data-section="screen">${row('light')}</section>` : nothing}
            ${type?.frames ? html`<sh-own-picture .editor=${this.editor} .item=${it.id}></sh-own-picture>` : nothing}
            ${type?.stages ? this.#sizes(it, type.stages(params)) : type && sizesFor(type, params).length ? this.#sizes(it, sizesFor(type, params)) : nothing}
            ${type?.grid ? html`<section data-section="grid"><h4>${t('ui.grid')}</h4><sh-grid-editor .editor=${this.editor} .item=${it.id}></sh-grid-editor></section>` : nothing}
            ${this.#measures(ref, SPRAYED, outdoors ? {keep: m => !m.id.startsWith('dist-') || m.value < 2} : {})}
            <section data-section="position">
                ${has ? nothing : this.#num(t('ui.insp.rotation'), it.rotation, '°', (d, v) => void (get(d).rotation = ((v % 360) + 360) % 360), {step: 15, id: 'rotation'})}
                ${row('aboveRoof')}${row('mirrored')}${type?.lamp || type?.display ? nothing : row('light')}
            </section>
            ${type?.lamp ? (type.lamp.id === CANDLES ? this.#candles(it, row) : this.#ownLamp(it, row)) : nothing}
            ${type?.charger ? this.#charging(it, row) : nothing}
            ${options.length ? html`<section data-section="options"><h4>${t('ui.insp.options')}</h4>
                ${options.map(p => row(p.id))}
                ${facts.map(f => html`<div class="fact"><span>${tx(f.label)}</span><span class="num" data-field=${f.id}>${tx(f.value)}</span></div>`)}</section>`
                : facts.length ? html`<section data-section="facts">${facts.map(f => html`<div class="fact"><span>${tx(f.label)}</span><span class="num" data-field=${f.id}>${tx(f.value)}</span></div>`)}</section>` : nothing}
            ${type?.slots.length ? html`<section data-section="finishes"><h4>${t('ui.insp.finishes')}</h4>
                ${propertiesOf(this.editor.store.doc, ref).filter(p => p.type === 'finish').map(p => this.#row(aloneRow(p), {prefix: 'slot-'}))}
            </section>` : nothing}
            <section data-section="replace" style="display: flex; flex-wrap: wrap; gap: var(--sh-space-2)">
                <button class="btn outline" data-act="edit.another" title=${t('edit.another.hint')} @click=${() => this.editor.run('edit.another')}><sh-icon name="plus" size="16"></sh-icon>${t('edit.another')}</button>
                ${it.locked ? nothing : html`<button class="btn outline" data-act="edit.replace" @click=${() => this.editor.run('edit.replace')}><sh-icon name="replace" size="16"></sh-icon>${t('edit.replace')}</button>`}
            </section>
            ${it.type.startsWith('asset:') && !isRailingModel(it) ? html`<sh-own-model .editor=${this.editor} .item=${it.id}></sh-own-model>` : nothing}`;
    }

    /** A sprinkler waters as far as the house lets it; its type knows only how far it could. */
    #facts(it: Item, facts: readonly {id: string; label: Words; value: Words}[]): readonly {id: string; label: Words; value: Words}[] {
        const wet = wetOf(this.editor.store.doc, it.id);
        if (!wet?.cut) return facts;
        const value = (l: string): string => `${wet.area.toLocaleString(l, {maximumFractionDigits: 1})} m²`;
        return facts.map(f => (f.id === 'wetted' ? {...f, value: {de: value('de-DE'), en: value('en-GB')}} : f));
    }
    /** What is supplied by it, and what it is supplied by: the next things along its lines, each one click away. */
    #hangs(it: Item): TemplateResult | typeof nothing {
        const {store} = this.editor, {doc} = store, all = neighboursOf(doc, it.id);
        if (!all.length) return nothing;
        // what runs there is said where it is not the same everywhere
        const several = new Set(all.map(x => categoryOf(x.medium))).size > 1, take = (id: Id): void => {
            const level = doc.items[id]?.levelId;
            if (level && level !== store.levelId) store.setLevel(level);
            store.select([{kind: 'item', id}]);
        };
        return html`<section data-section="hangs">${(['from', 'to', 'joined'] as const).map(how => {
            const list = all.filter(x => x.how === how);
            return list.length ? html`<h4>${t(`ui.insp.hangs.${how}`)}</h4><div class="rooms" data-how=${how}>${list.map(x => {
                const name = titleOf(doc, {kind: 'item', id: x.thing}).name, c = CATEGORIES.find(k => k.id === categoryOf(x.medium)), level = doc.items[x.thing]!.levelId === it.levelId ? null : levelOf(doc, doc.items[x.thing]!.levelId);
                return html`<button class="room" data-thing=${x.thing} title=${name} @click=${() => take(x.thing)}
                    @pointerenter=${() => store.setHover({kind: 'item', id: x.thing})} @pointerleave=${() => store.setHover(null)}>
                    <span>${name}</span>${several || level ? html`<span class="muted">${[several && c ? tx(c.name) : '', level?.name ?? ''].filter(Boolean).join(' · ')}</span>` : nothing}</button>`;
            })}</div>` : nothing;
        })}</section>`;
    }

    /** From here to the next thing: the line begins at a connection of this one. By name where there are several. */
    #connect(it: Item): TemplateResult | typeof nothing {
        const free = freePorts(this.editor.store.doc, it.id);
        if (!free.length) return nothing;
        const go = (p: PortPlace) => () => connect(this.editor, p);
        return html`<section data-section="connect">${free.length === 1
            ? html`<button class="btn outline" data-port=${free[0]!.id} title=${tx(free[0]!.label)} @click=${go(free[0]!)}><sh-icon name="pipes" size="16"></sh-icon>${t('line.connect')}</button>`
            : html`<h4>${t('line.connect')}</h4><div class="chips">${free.map(p => html`<button data-port=${p.id} @click=${go(p)}>${tx(p.label)}</button>`)}</div>`}</section>`;
    }

    /** What a wall box charges: a switch for each cable, the car it is in and how much of the cable that takes, or why it does not get there. */
    #charging(it: Item, row: Rows): TemplateResult {
        const {doc} = this.editor.store, c = chargerOf(it)!, two = c.points.length > 1, plugs = plugsOf(doc).get(it.id) ?? [];
        return html`<section data-section="charging"><h4>${t('ui.insp.charging')}</h4>
            ${c.points.map((_, k) => {
                const p = plugs.find(x => x.point === k), said = troubleText(doc, p), car = p && !p.trouble && p.car ? doc.items[p.car] : undefined, n = k ? '2' : '';
                return html`${row(PLUGGED[k]!, two ? {name: t('ui.insp.charging.point', {n: k + 1})} : {})}
                    ${said ? html`<div class="hint" data-hint="plug${n}"><i class="dot"></i>${said}</div>` : nothing}
                    ${car ? html`<div class="fact"><span>${two ? t('ui.insp.charging.car.of', {n: k + 1}) : t('ui.insp.charging.car')}</span><span data-field="plug-car${n}">${itemName(car)}</span></div>
                        <div class="fact"><span>${t('ui.insp.charging.need')}</span><span class="num" data-field="plug-need${n}">${fmtLength(Math.ceil(p!.need * 100) / 100)}</span></div>` : nothing}`;
            })}
            ${row('length')}${row('state')}</section>`;
    }

    /** What the lamp on a thing is called for others, where it is a piece of its own there. */
    #lightName(it: Item): TemplateResult {
        const name = t('ui.insp.candles.name');
        return html`<label class="row"><span>${name}</span><input type="text" data-field="light-name" aria-label=${name} placeholder=${lightName({...it, lightName: ''})} .value=${it.lightName ?? ''}
            @change=${(e: Event) => {
                const v = (e.target as HTMLInputElement).value.trim();
                this.#apply(name, d => { if (v) d.items[it.id]!.lightName = v; else delete d.items[it.id]!.lightName; });
            }} @keydown=${(e: KeyboardEvent) => (e.key === 'Enter' || e.key === 'Escape') && (e.target as HTMLInputElement).blur()}></label>`;
    }
    /** The lamp in a device: switched and named by itself, the device stays what it is. */
    #ownLamp(it: Item, row: Rows): TemplateResult {
        return html`<section data-section="own-lamp"><h4>${t('ui.insp.ownLamp')}</h4>
            ${row('light')}${row('light-color')}${this.#lightName(it)}
            <div class="hint muted" data-hint="own-lamp">${t('ui.insp.ownLamp.hint')}</div></section>`;
    }
    /** Candles on a tree: a button puts them on it, then they are a lamp with a name of its own. */
    #candles(it: Item, row: Rows): TemplateResult {
        const lit = lampsOf(it).length > 0;
        return html`<section data-section="candles"><h4>${t('ui.insp.candles')}</h4>
            ${lit ? html`${row(CANDLES, {name: t('ui.insp.candles.count')})}${row('light')}${row('light-color')}${this.#lightName(it)}
                <div class="hint muted" data-hint="candles">${t('ui.insp.candles.hint')}</div>` : nothing}
            <button class="btn outline" data-field="candles-do" @click=${() => this.editor.run(lit ? 'tree.candles.off' : 'tree.candles')}><sh-icon name="candle" size="16"></sh-icon>${t(lit ? 'tree.candles.off' : 'tree.candles')}</button>
        </section>`;
    }

    /** What a projector does where it stands: the picture, and what is wrong with it. A ceiling piece without a ceiling says so. */
    #projection(it: Item, prop: Rows): TemplateResult | typeof nothing {
        const {doc} = this.editor.store, type = itemType(it.type), hints: [string, string][] = [];
        if (type?.mount === 'ceiling' && ceilingAt(doc, it.levelId, it) === null) hints.push(['no-ceiling', t('ui.insp.noCeiling')]);
        const b = beamOf(doc, it), s = b?.screen;
        if (b && s) {
            const out = beside(b), slack = 0.01;
            if (b.width > s.w + slack) hints.push(['too-wide', t('ui.insp.beam.wide', {by: fmtLength(b.width - s.w), at: fmtLength(throwOf(it) * s.w)})]);
            else if (out > slack) hints.push(['beside', t('ui.insp.beam.beside', {by: fmtLength(out)})]);
            if (b.skew > 2) hints.push(['skew', t('ui.insp.beam.skew', {angle: Math.round(b.skew)})]);
        }
        const fit = type?.mount === 'ceiling' && hints.length && b ? fitted(doc, it) : null;
        const row = (id: string, label: string, value: string) => html`<div class="fact"><span>${label}</span><span class="num" data-field=${id}>${value}</span></div>`;
        return html`
            ${hints.length ? html`<section data-section="hints">${hints.map(([id, text]) => html`<div class="hint" data-hint=${id}><i class="dot"></i>${text}</div>`)}
                ${fit ? html`<button class="btn outline" data-field="fit-screen" @click=${() => this.#apply(t('ui.insp.beam.fit'), d => {
                    const x = d.items[it.id]!;
                    Object.assign(x, roundPt(fit.p), {rotation: fit.rotation});
                    const top = ceilingAt(doc, it.levelId, fit.p);
                    if (top !== null) x.elevation = Math.round(Math.max(0, top - x.h) * 1e4) / 1e4;
                })}>${t('ui.insp.beam.fit')}</button>` : nothing}</section>` : nothing}
            ${type?.lens ? html`<section data-section="projection"><h4>${t('ui.insp.beam')}</h4>
                ${prop('throw')}
                ${b ? html`${row('beam-on', t('ui.insp.beam.on'), s ? doc.items[s.id]?.name ?? t('ui.insp.beam.screen') : t('ui.insp.beam.wall'))}
                    ${s ? nothing : row('beam-distance', t('ui.insp.beam.distance'), fmtLength(b.distance))}
                    ${row('beam-width', t('ui.insp.beam.width'), fmtLength(b.width))}
                    ${row('beam-height', t('ui.insp.beam.height'), fmtLength(b.height))}
                    ${row('beam-diagonal', t('ui.insp.beam.diagonal'), `${Math.round(Math.hypot(b.width, b.height) / 0.0254)}″`)}
                    ${s ? row('screen-width', t('ui.insp.beam.white'), fmtLength(s.w)) : nothing}`
                    : html`<div class="fact"><span>${t('ui.insp.beam.none')}</span></div>`}</section>` : nothing}`;
    }

    #zone(z: Zone, ref: EntityRef): TemplateResult {
        const p = z.polygon, side = (i: number) => ({x: p[(i + 1) % 4]!.x - p[i]!.x, y: p[(i + 1) % 4]!.y - p[i]!.y});
        const rect = p.length === 4 && !z.shape && [0, 1, 2, 3].every(i => Math.abs(side(i).x * side((i + 1) % 4).x + side(i).y * side((i + 1) % 4).y) < 1e-3);
        return html`
            <section><div class="fact"><span>${t('ui.insp.area')}</span><span class="num" data-field="area">${fmtArea(zoneArea(z))}</span></div>${this.#rows(ref)('slope')}${this.#rows(ref)('lie')}${this.#rows(ref)('bank')}${this.#rows(ref)('fall')}
                ${z.kind === 'paving' && !z.slope && this.#rows(ref)('fall') !== nothing ? html`<button class="btn outline" data-field="fall-away" ?disabled=${z.locked === true} @click=${() => this.#apply(t('ui.insp.fall'), d => setFall(d, z.id, FALL))}>${t('ui.insp.fall.away')}</button>` : nothing}
                ${z.slope ? html`<div class="pair long">${(['ramp.turn', 'ramp.across'] as const).map(x => html`<button class="btn outline" data-field=${x} ?disabled=${z.locked === true} @click=${() => this.editor.run(x)}>${t(x)}</button>`)}</div>` : nothing}</section>
            <section data-section="form">${(['raised', 'edging', 'edge-width', 'edge-height', 'path-ends', 'stepping', 'step-size', 'step-every', 'step-round'] as const).map(x => this.#rows(ref)(x))}${this.#bends(z, ref)}</section>
            ${this.#basin(z, ref)}${this.#banks(ref)}
            ${this.#measures(ref, [], {
                edges: true,
                // a rectangle has a width and a depth, once; any other outline its sides by number
                keep: m => !rect || !/^edge-[23]$/.test(m.id),
                name: m => {
                    const i = /^edge-(\d+)$/.exec(m.id)?.[1];
                    return i === undefined ? undefined : rect ? t(i === '0' ? 'ui.insp.width' : 'ui.insp.depth') : t('ui.insp.edge', {n: Number(i) + 1});
                },
            })}
            ${this.#planting(z, ref)}${this.#layers(z)}
            <section data-section="finishes"><h4>${t('ui.insp.finishes')}</h4>
                ${this.#rows(ref)('finish', {name: t(z.kind === 'meadow' || z.kind === 'soil' ? 'ui.insp.surface' : `ui.kind.${z.kind}`)})}${this.#rows(ref)('sides')}${this.#rows(ref)('border')}${this.#rows(ref)('basin')}
            </section>`;
    }

    /** What a pond or a pool is like under the water, what that holds, and the deck round it. */
    #basin(z: Zone, ref: EntityRef): TemplateResult | typeof nothing {
        const row = this.#rows(ref), sides = z.around ? [...z.polygon.keys()] : [];
        if (z.around) return html`<section data-section="surround"><h4>${t('ui.insp.surround')}</h4>${row('deck-width')}${sides.map(i => row(`deck-width-${i}`))}</section>`;
        if (!isWater(z)) return nothing;
        const {doc} = this.editor.store, set = zoneSettings(doc, z.levelId).get(z.id), form = z.basin && set ? basinOf(z, zoneShape(z, set)) : null, sheet = z.kind === 'water' ? quantities(doc, {only: new Set([z.id])}).rows.find(r => r.unit === 'm²' && r.size) : undefined;
        const fact = (id: string, label: string, value: string): TemplateResult => html`<div class="fact"><span>${t(label)}</span><span class="num" data-field=${id}>${value}</span></div>`, volume = (v: number): string => `${v.toLocaleString(language(), {minimumFractionDigits: 1, maximumFractionDigits: 1})} m³`;
        return html`<section data-section="basin"><h4>${t(z.kind === 'pool' ? 'ui.insp.basin.pool' : 'ui.insp.basin')}</h4>
            ${(['basin-on', 'basin-depth', 'basin-deep', 'basin-entry', 'basin-at', 'basin-bench', 'basin-cover'] as const).map(x => row(x))}${(z.basin?.shelves ?? []).map((_, i) => html`${row(`shelf-${i}-width`)}${row(`shelf-${i}-depth`)}`)}
            ${form ? html`${fact('basin-volume', 'ui.insp.basin.volume', volume(form.volume))}${z.kind === 'water' ? fact('basin-deepest', 'ui.insp.basin.deepest', fmtLength(form.deepest)) : nothing}
                ${sheet ? fact('basin-liner', 'ui.insp.basin.liner', `${fmtArea(sheet.amount)}`) : fact('basin-liner', 'ui.insp.basin.lined', fmtArea(form.lined))}` : nothing}
            ${form?.left.length ? html`<p class="muted" data-field="basin-left">${t('ui.insp.basin.left')}</p>` : nothing}
            ${row('surround')}</section>`;
    }

    /** What a paved or gravelled area is built of, cut open: each layer as thick as it is when it lies there. */
    #layers(z: Zone): TemplateResult | typeof nothing {
        const layers = layersOf(z), all = layers.reduce((m, l) => m + l.thickness, 0), {doc} = this.editor.store;
        if (!layers.length || !(z.kind === 'paving' || z.kind === 'gravel' || z.kind === 'deck') || groundLevel(doc)?.id !== z.levelId) return nothing;
        const H = 92, k = H / Math.max(all, 0.01), at = (i: number): number => layers.slice(0, i).reduce((m, l) => m + l.thickness * k, 0);
        return html`<section data-section="layers"><h4>${t('ui.insp.layers')}</h4>
            ${z.kind === 'deck' ? nothing : this.#select(t('ui.insp.use'), z.use ?? 'walk', (['walk', 'drive'] as const).map(u => [u, t(`ui.insp.use.${u}`)] as const), (d, u) => { const x = d.zones[z.id]!; if (u === 'drive') x.use = 'drive'; else delete x.use; delete x.layers; }, 'use')}
            <div class="cut"><svg viewBox="0 0 56 ${H}" width="56" height=${H} aria-hidden="true">${layers.map((l, i) => svg`<rect class="lay ${l.what}" x="0" width="56" y=${at(i)} height=${Math.max(1, l.thickness * k)}></rect>${speckles(l.what, at(i), l.thickness * k)}`)}</svg>
                <div>${layers.map((l, i) => this.#num(tx(LAYER_NAMES[l.what]), l.thickness, 'm', (d, v) => { const x = d.zones[z.id]!; x.layers = layersOf(x).map((o, n) => (n === i ? {what: o.what, thickness: v} : {...o})); }, {id: `layer-${l.what}`, min: 0, max: 2, step: 0.01, decimals: 3}))}</div></div>
            <div class="fact"><span>${t('ui.insp.layers.total')}</span><span class="num" data-field="layers-total">${fmtLength(all)}</span></div>
            ${z.layers ? html`<button class="btn outline" data-field="layers-usual" ?disabled=${z.locked === true} @click=${() => this.#apply(t('ui.insp.layers.usual'), d => void delete d.zones[z.id]!.layers)}>${t('ui.insp.layers.usual')}</button>` : nothing}
        </section>`;
    }

    /** What stands in a bed, each species with its number and its share. */
    #planting(z: Zone, ref: EntityRef): TemplateResult | typeof nothing {
        if (!isPlantable(z)) return nothing;
        const row = this.#rows(ref), total = bedPlantsOf(this.editor.store.doc, z.id).reduce((n, g) => n + g.count, 0);
        return html`<section data-section="planting"><h4>${t('ui.insp.planting')}</h4>
            ${row('planting')}${(z.planting ?? []).map(p => row(`plant-${p.species}`))}${row('plant-add')}
            ${total ? html`<div class="fact"><span>${t('ui.insp.planting.total')}</span><span class="num" data-field="planting-total">${total.toLocaleString(language())}</span></div>
                <button class="btn outline" data-field="planting.resolve" ?disabled=${z.locked === true} @click=${() => this.editor.run('planting.resolve')}>${t('planting.resolve')}</button>` : nothing}
        </section>`;
    }

    #dormer(x: Dormer, ref: EntityRef): TemplateResult {
        const get = (d: HomeDoc) => d.dormers[x.id]!;
        const doc = this.editor.store.doc, roof = doc.roofs[x.roofId], level = roof && levelOf(doc, roof.levelId), places = dormerPlaces(doc, x.id), wins = dormerWindows(x);
        const frame = roof && level ? dormerFrame(x, roof, level.elevation) : null, row = this.#rows(ref), short = doorRoom(doc, x.id);
        return html`
            <section data-section="form">
                ${row('kind')}${row('frame')}
                ${short ? html`<div class="hint" data-hint="door-low"><i class="dot"></i>${t(x.kind === 'cut' ? 'ui.insp.dormer.low.cut' : 'dormer.door.low', {has: fmtLength(short.has), needs: fmtLength(short.needs)})}</div>
                    <button class="btn outline" data-field="raise" @click=${() => this.editor.run('dormer.raise')}><sh-icon name="dormer" size="16"></sh-icon>${x.kind === 'cut' ? t('ui.insp.dormer.deepen') : t('ui.insp.dormer.raise', {to: fmtLength(short.needs)})}</button>` : nothing}
                ${!this.editor.store.busy && this.editor.actions.get('dormer.door')?.enabled?.() ? html`<button class="btn outline" data-field="dormer-door" @click=${() => putDoor(this.editor, x.id)}><sh-icon name="opening" size="16"></sh-icon>${t('dormer.door')}</button>` : nothing}
                ${frame?.low ? html`<div class="hint" data-hint="dormer-low"><i class="dot"></i>${t('ui.insp.dormer.low', {height: fmtLength(Math.ceil(frame.minEave * 100) / 100)})}</div>` : nothing}
                ${frame?.over ? html`<div class="hint" data-hint="dormer-over"><i class="dot"></i>${t('ui.insp.dormer.over', {by: fmtLength(Math.max(0.01, frame.over))})}</div>` : nothing}
            </section>
            ${this.#measures(ref)}
            <section data-section="windows"><h4>${t(x.kind === 'cut' ? 'ui.insp.dormer.back' : 'ui.insp.dormer.windows')}</h4>
                ${row('window-count')}${wins.length ? html`<div class="fact"><span>${t('ui.insp.dormer.outside')}</span></div>` : nothing}
                ${wins.some(w => w.at !== undefined) ? html`<button class="btn outline" data-field="window-spread" @click=${() => this.#apply(t('ui.insp.dormer.spread'), d => spreadWindows(get(d)))}>
                    <sh-icon name="distribute-x" size="16"></sh-icon>${t('ui.insp.dormer.spread')}</button>` : nothing}
            </section>
            ${wins.map((w, i) => this.#dormerWindow(x, w, i, wins.length, places[i], row))}
            <section data-section="roof"><h4>${t(x.kind === 'cut' ? 'ui.insp.finishes' : 'ui.insp.dormer.roof')}</h4>
                ${['cheeks', 'foot', 'foot-width', 'foot-pitch', 'overhang', 'overhang-gable', 'fascia'].map(id => row(id))}
            </section>`;
    }
    /** One window of a dormer. `place`: what came of what was typed. */
    #dormerWindow(x: Dormer, w: DormerWindow, i: number, count: number, place: WindowPlace | undefined, row: Rows, alone = false): TemplateResult {
        const get = (d: HomeDoc) => dormerWindows(d.dormers[x.id]!)[i]!, no = i ? `-${i + 1}` : '', built = place?.built, face = w.shutter?.kind === 'hinged' ? dormerFace(this.editor.store.doc, x.id) : null, surface: EntityRef = {kind: 'dormer', id: x.id, part: `frame${windowSuffix(w)}`};
        return html`<section data-section="window${no}">${alone ? nothing : html`<h4>${count > 1 ? t('ui.insp.dormer.window', {n: i + 1}) : t('ui.insp.kind.window')}</h4>`}
                ${place?.limited ? html`<div class="hint" data-hint="window-limited${no}"><i class="dot"></i>${built
                    ? t('ui.insp.dormer.limited', {w: fmtLength(built.width), h: fmtLength(built.height), at: fmtLength(built.at), sill: fmtLength(built.sill)}) : t('ui.insp.dormer.noRoom')}</div>` : nothing}
                ${row(`window-door${no}`)}${row(`window-at${no}`, {name: t('ui.insp.dormer.at')})}${row(`window-width${no}`, {name: t('measure.width')})}${row(`window-height${no}`, {name: t('measure.height')})}${row(`window-sill${no}`, {name: t('ui.insp.dormer.sill')})}
                ${row(`window-sashes${no}`, {name: t('ui.insp.sashes')})}
                ${count > 1 || alone ? this.#finish(`window-frame${no}`, t('ui.insp.frame'), finishAt(this.editor.store.doc, surface) ?? undefined, putOn([surface]), 'joinery', undefined, undefined, offersFor('window')) : nothing}
                ${row(`shutter-kind${no}`, {name: t('ui.insp.shutter')})}${row(`shutter-style${no}`, {name: t('ui.insp.shutter.style')})}${row(`shutter-heart${no}`, {name: t('ui.insp.shutter.heart')})}${w.shutter ? html`${row(`shutter${no}`, {name: t('ui.insp.shutter.closed', {what: t(`ui.insp.shutter.${w.shutter.kind}`)})})}${row(`shutter-color${no}`, {name: t(`ui.insp.shutter.${w.shutter.kind}`)})}` : nothing}
                ${w.shutter?.kind === 'hinged' ? this.#heartHint(w.shutter, heartRoom(place)) : nothing}${w.shutter?.kind === 'hinged' && built && face && !shuttersFit(face, i)
                    ? html`<div class="hint" data-hint="shutter-meets"><i class="dot"></i>${t('ui.insp.shutter.meets.dormer')}</div>` : nothing}
                ${count > 1 && !alone ? html`<button class="btn outline" data-field="window-remove${no}" @click=${() => this.#apply(t('ui.insp.dormer.remove'), d => putDormerWindows(d.dormers[x.id]!, dormerWindows(d.dormers[x.id]!).filter((_, k) => k !== i)))}>
                    <sh-icon name="trash" size="16"></sh-icon>${t('ui.insp.dormer.remove')}</button>` : nothing}
            </section>${this.#panes(w, w.sashes, get, d => dormerWindows(d.dormers[x.id]!), no, t('ui.insp.dormer.alike'))}`;
    }
    /** Selected by itself: the same rows as in the panel of its dormer, which is one click away. */
    #windowAlone(ref: EntityRef): TemplateResult {
        const doc = this.editor.store.doc, x = windowInDormer(doc, ref.id);
        if (!x) return html``;
        const {dormer, window, index} = x;
        return html`${this.#dormerWindow(dormer, window, index, dormerWindows(dormer).length, dormerPlaces(doc, dormer.id)[index], this.#rows({kind: 'dormer', id: dormer.id}), true)}
            <section data-section="dormer"><button class="btn outline" data-field="to-dormer" @click=${() => this.editor.store.select([{kind: 'dormer', id: dormer.id}])}><sh-icon name="dormer" size="16"></sh-icon>${t('ui.insp.toDormer')}</button></section>`;
    }
    #roofWindow(x: RoofWindow, ref: EntityRef): TemplateResult {
        const doc = this.editor.store.doc, roof = doc.roofs[x.roofId], level = roof && levelOf(doc, roof.levelId), row = this.#rows(ref);
        return html`${roof && level && roofWindowFrame(x, roof, level.elevation)?.moved
            ? html`<section><div class="hint" data-hint="roofwindow-moved"><i class="dot"></i>${t('ui.insp.roofwindow.moved')}</div></section>` : nothing}
            <section data-section="form">${row('type')}${row('open')}${row('hinge')}${row('reveal')}</section>
            <section data-section="sizes"><h4>${t('ui.insp.roofwindow.sizes')}</h4><div class="chips">
                ${(x.type === 'hatch' ? ROOF_HATCH_SIZES : WINDOW_SIZES).map(([w, h]) => html`<button class="num" data-size-of="${Math.round(w * 100)}x${Math.round(h * 100)}" aria-pressed=${Math.abs(w - x.width) < 1e-3 && Math.abs(h - x.height) < 1e-3}
                    @click=${() => this.#apply(t('ui.insp.roofwindow.sizes'), d => void Object.assign(d.roofWindows[x.id]!, {width: w, height: h}))}>${Math.round(w * 100)} × ${Math.round(h * 100)}</button>`)}
            </div></section>
            ${this.#measures(ref)}
            <section data-section="finishes"><h4>${t('ui.insp.finishes')}</h4>${row('frame')}${row('shutter-color')}</section>`;
    }
    /** What came of the gap somebody asked for, and when it is too wide for a child. */
    #gapNotes(wanted: number | undefined, real: GapRange | null, child = true): TemplateResult {
        const [least, most] = real ?? [0, 0], near = (a: number, b: number) => Math.abs(a - b) < 5e-4;
        return html`${wanted !== undefined && real && !(near(least, wanted) && near(most, wanted)) ? html`<div class="fact"><span title=${t('ui.insp.barGap.why')}>${t('ui.insp.barGap.real')}</span>
                <span class="num" data-field="bar-gap-real">${near(least, most) ? nothing : `${fmtLength(least, 3)} – `}${fmtLength(most, 3)}</span></div>` : nothing}
            ${child && most > BAR_GAP.child + 5e-4 ? html`<div class="hint" data-hint="bar-gap"><i class="dot"></i>${t('ui.insp.barGap.child')}</div>` : nothing}`;
    }
    /** a height of the ground: the number first, and whether somebody measured it */
    #height(ref: EntityRef): TemplateResult {
        const row = this.#rows(ref);
        return html`${this.#measures(ref)}<section data-section="form">${row('level')}${row('bank')}${row('from')}</section>${this.#banks(ref)}`;
    }
    /** How large the banks around a level area are, and what is odd about them. */
    #banks(ref: EntityRef): TemplateResult | typeof nothing {
        const {doc} = this.editor.store, f = groundAt(doc)?.pads.get(ref.id), all = f?.banks.flat() ?? [];
        if (!f || !all.length) return nothing;
        const high = Math.max(...all.map(b => Math.abs(b.fall))), wide = Math.max(...all.map(b => dist(b.edge, b.foot))), rings = levelRooms(doc, groundLevel(doc)!.id).exteriors;
        if (high < 0.05) return nothing;
        // beside the house a terrace always has a bank that begins at the wall: only one that comes from further off is worth a word
        const house = all.some(b => rings.some(r => pointInPolygon(b.foot, r) && r.every((c, i) => nearestOnSegment(b.edge, c, r[(i + 1) % r.length]!).d > 0.5)));
        const over = Object.values(doc.zones).find(z => z.id !== ref.id && z.levelId === groundLevel(doc)!.id && !z.hidden && z.kind !== 'lawn' && z.kind !== 'meadow' && all.some(b => Math.abs(b.fall) > 0.1 && pointInPolygon(b.foot, z.polygon)));
        const hints = [f.pad.n < 1 ? t('ui.insp.bank.steep') : '', house ? t('ui.insp.bank.house') : '', over ? t('ui.insp.bank.over', {name: titleOf(doc, {kind: 'zone', id: over.id}).name}) : ''].filter(Boolean);
        return html`<section data-section="banks"><div class="fact"><span>${t('ui.insp.bank.size')}</span><span class="num" data-field="bank-size">${t('ui.insp.bank.sizes', {h: fmtLength(high), w: fmtLength(wide)})}</span></div>
            <button class="btn outline" data-field="hold" @click=${() => this.#hold(ref)}><sh-icon name="garden-wall" size="16"></sh-icon>${t('ui.insp.hold')}</button>
            ${hints.map(x => html`<div class="hint" data-hint="bank"><i class="dot"></i>${x}</div>`)}</section>`;
    }
    /** Walls at all its edges where earth would slide. */
    #hold(ref: EntityRef): void {
        let made: string[] = [];
        this.#apply(t('ui.insp.hold'), d => { made = holdEdges(d, ref.id); });
        if (made.length) this.editor.store.select(made.map(id => ({kind: 'barrier' as const, id})));
    }
    #line(l: Line, ref: EntityRef): TemplateResult {
        const row = this.#rows(ref), {doc} = this.editor.store, total = lineLength(l), last = l.points.length - 1;
        // one row for a level run, and none for what lies on the ground
        const told = (i: number): boolean => onGround(doc, l, i) || (i > 0 && !atThing(l, i - 1) && l.points[i - 1]!.z === l.points[i]!.z);
        const end = (which: 'from' | 'to') => html`<div class="fact"><span>${t(`ui.insp.line.${which}`)}</span><span data-field="end-${which}">${l[which] ? endName(doc, l[which]) : t('ui.insp.line.free')}</span>
            ${l[which] && l.kind !== 'radio' ? html`<button class="btn" data-field="off-${which}" @click=${() => this.#apply(t('ui.insp.line.off.step'), d => { delete d.lines[l.id]![which]; })}>${t('ui.insp.line.off')}</button>` : nothing}</div>`;
        return html`
            <section data-section="form">
                <div class="fact"><span>${t('ui.insp.line.medium')}</span><span data-field="medium">${tx(MEDIUM_NAMES[l.medium] ?? lineKindName(l))}</span></div>
                ${row('kind')}${row('role')}${row('laid')}${row('size')}${row('diameter')}${row('spacing')}
            </section>
            ${this.#measures(ref, [], {
                edges: true,
                // what is beside it stands at the line itself
                keep: m => !/^(side|under)-/.test(m.id) && !(m.id.startsWith('z-') && told(Number(m.id.slice(2)))),
                name: m => {
                    const [, what, i] = /^(edge|z)-(\d+)$/.exec(m.id) ?? [];
                    return what === 'edge' ? (last > 1 ? t('ui.insp.line.piece', {n: Number(i) + 1}) : undefined) : what === 'z' ? t('ui.insp.line.height', {n: Number(i) + 1}) : undefined;
                },
            })}
            <section data-section="ends" class="line-ends"><h4>${t('ui.insp.line.ends')}</h4>${end('from')}${end('to')}
                <div class="fact"><span>${t('ui.insp.total')}</span><span class="num" data-field="total">${fmtLength(total, decimalsOf(total))}</span></div></section>
            <section data-section="finishes">${row('color')}</section>`;
    }
    #barrier(x: Barrier, ref: EntityRef): TemplateResult {
        const row = this.#rows(ref), bars = barsOf(x);
        const total = x.points.reduce((s, q, i) => (i > 0 || x.closed ? s + Math.hypot(q.x - x.points.at(i - 1)!.x, q.y - x.points.at(i - 1)!.y) : s), 0);
        return html`
            <section data-section="form">
                ${row('kind')}${row('species')}${row('cut')}${row('style')}${row('thickness')}${row('plants')}${row('per-metre')}${row('batter')}${row('top')}${row('cap')}${row('bar-gap')}${bars ? this.#gapNotes(x.barGap, barrierGaps(x), bars !== 'pickets') : nothing}${this.#bends(x, ref)}
            </section>
            ${x.kind === 'wall' ? this.#wallFacts(x) : nothing}
            ${this.#measures(ref, [], {
                edges: true,
                name: m => {
                    const i = /^edge-(\d+)$/.exec(m.id)?.[1];
                    return i === undefined || x.points.length < 3 ? undefined : t('ui.insp.stretch', {n: Number(i) + 1});
                },
                after: x.points.length > 2 ? html`<div class="fact"><span>${t('ui.insp.total')}</span><span class="num" data-field="total">${fmtLength(total, decimalsOf(total))}</span></div>` : nothing,
            })}
            <section data-section="finishes"><h4>${t('ui.insp.finishes')}</h4>
                ${row('finish')}${row('cap-finish')}</section>`;
    }
    /** All corners round, or sharp again; each one alone has its radius among the measures, and a double click on it does the same. */
    #bends(e: Zone | Barrier, ref: EntityRef): TemplateResult | typeof nothing {
        const closed = 'polygon' in e || e.closed === true, nodes = nodesOf(e), inner = nodes.length - (closed && e.shape?.kind !== 'path' ? 0 : 2), round = nodes.some(n => n.radius);
        if (inner < 1) return nothing;
        const turn = (): void => this.#apply(t(round ? 'ui.insp.round.none' : 'ui.insp.round'), d => {
            const x = (ref.kind === 'zone' ? d.zones[ref.id] : d.barriers[ref.id])!;
            putNodes(x, nodesOf(x).map(({radius, ...n}) => (round ? n : {...n, radius: radius ?? 1})));
        });
        return html`<button class="btn outline" data-field="round" ?disabled=${e.locked === true} @click=${turn}>${t(round ? 'ui.insp.round.none' : 'ui.insp.round')}</button>
            ${e.shape && outlineOf(e.shape, closed).eased ? html`<div class="hint" data-hint="eased"><i class="dot"></i>${t('ui.insp.eased')}</div>` : nothing}`;
    }
    /** What a garden wall holds, and what one has to clear before building it. */
    #wallFacts(b: Barrier): TemplateResult {
        const {doc} = this.editor.store, runs = wallProfile(doc, b), held = heldBy(runs), [low, high] = visibleOf(runs), deep = held + b.height;
        const guarded = Object.values(doc.barriers).some(o => o.id !== b.id && !o.hidden && o.levelId === b.levelId && o.kind !== 'wall' && o.height >= 0.8 && b.points.some(p => offLine(p, o.points, o.closed === true) < 0.8));
        const hints = [deep >= 1 && held > 0.3 ? t('ui.insp.wall.static') : '', held >= 1 && b.height < 0.8 && !guarded ? t('ui.insp.wall.fall') : ''].filter(Boolean);
        return html`<section data-section="wall"><div class="fact"><span>${t('ui.insp.wall.seen')}</span><span class="num" data-field="seen">${high - low < 0.02 ? fmtLength(high) : `${fmtLength(low)} – ${fmtLength(high)}`}</span></div>
            ${held > 0.05 ? html`<div class="fact"><span>${t('ui.insp.wall.holds')}</span><span class="num" data-field="holds">${fmtLength(held)}</span></div>` : nothing}
            ${hints.map(x => html`<div class="hint" data-hint="wall"><i class="dot"></i>${x}</div>`)}</section>`;
    }
    /** Steps in the garden: their height is the ground's business, their number may be typed. */
    #gardenSteps(s: Stair, ref: EntityRef): TemplateResult {
        const {doc} = this.editor.store, row = this.#rows(ref), {facts, rise} = stairLayoutOf(doc, s), cm = (v: number) => `${(v * 100).toLocaleString(language(), {minimumFractionDigits: 1, maximumFractionDigits: 1})} cm`;
        const get = (d: HomeDoc) => d.stairs[s.id]!;
        return html`
            <section data-section="form">${row('garden')}${row('cheeks')}${row('railing')}${row('railing-kind')}</section>
            <section data-section="facts" class="facts ${facts.rating}">
                ${this.#num(t('ui.insp.steps'), facts.steps, '', (d, v) => void (get(d).steps = Math.round(v)), {min: 1, max: 200, step: 1, id: 'steps', count: true})}
                ${s.steps ? html`<button class="btn outline" data-field="steps-auto" ?disabled=${s.locked === true} @click=${() => this.#apply(t('ui.insp.steps'), d => void delete get(d).steps)}>${t('ui.insp.garden.auto')}</button>` : nothing}
                <div class="fact"><span>${t('ui.insp.garden.rise')}</span><span class="num" data-field="rise-all">${fmtLength(rise)}</span></div>
                <div class="fact"><span>${t('ui.insp.stair.rise')}</span><span class="num">${cm(facts.rise)}</span></div>
                <div class="fact"><span>${t('ui.insp.stair.going')}</span><span class="num">${cm(facts.going)}</span></div>
                <div class="fact"><span>${t('ui.insp.stair.rule')}</span><span class="num"><i class="dot ${facts.hints.includes('outside') ? 'warn' : ''}"></i>${cm(facts.rule)}</span></div>
                ${facts.hints.map(h => html`<div class="hint" data-hint="steps"><i class="dot"></i>${tx(stairHintText[h])}</div>`)}
            </section>
            ${this.#measures(ref, ['steps', 'rise'])}
            <section data-section="finishes"><h4>${t('ui.insp.finishes')}</h4>${row('treads')}${row('risers')}${row('structure')}</section>`;
    }

    #underlay(u: Underlay, ref: EntityRef): TemplateResult {
        const get = (d: HomeDoc) => d.underlays[u.id]!;
        const jobs = (['scale', 'straighten', 'place'] as const).filter(x => this.editor.actions.has(`underlay.${x}`));
        const row = this.#rows(ref);
        return html`
            <section data-section="align"><h4>${t('ui.insp.align')}</h4>
                <div class="jobs">${jobs.map(x => html`<button class="btn outline" data-field=${`underlay-${x}`} ?disabled=${u.hidden === true}
                    @click=${() => this.editor.run(`underlay.${x}`)}>${t(`underlay.${x}`)}</button>`)}</div></section>
            ${this.#measures(ref)}
            <section data-section="position">
                ${this.#num(t('ui.insp.rotation'), u.rotation, '°', (d, v) => void (get(d).rotation = ((v % 360) + 360) % 360), {step: 0.5, id: 'rotation'})}
                ${row('locked')}
            </section>
            <section data-section="options"><h4>${t('ui.insp.shown')}</h4>
                ${row('opacity')}${row('visible')}${row('in3d')}
            </section>`;
    }

    /** the name ready to be typed over */
    rename(): void {
        if (this.editor.store.selection.length !== 1) return;
        this.renaming = true;
        void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLInputElement>('header input.name')?.select());
    }
    /** A row that stands for a thing has that thing's menu. `take` is what a click on it does. */
    #rowMenu = (e: MouseEvent, take: () => void): void => {
        const {store} = this.editor;
        rowMenu(this.editor, () => store.selection.every(r => entityOf(store.doc, r)) ? menuOf(this.editor) : null, e, undefined, take);
    };

    #act(id: 'delete' | 'duplicate'): void {
        const {store} = this.editor;
        const one = store.selection.length === 1 ? store.selection[0]! : null;
        if (id === 'delete' && one?.kind === 'underlay') return this.editor.run('underlay.delete');
        if (this.editor.actions.has(`edit.${id}`)) return this.editor.run(`edit.${id}`);
        const refs = store.selection;
        if (id === 'delete') store.update(t('ui.insp.delete'), d => void remove(d, refs));
        else {
            let made: EntityRef[] = [];
            store.update(t('ui.insp.duplicate'), d => void (made = duplicate(d, refs)));
            if (made.length) store.select(made);
        }
    }
    #actions(canCopy = true) {
        const off = this.editor.actions.get('edit.hide');
        return html`${off && (off.enabled?.() ?? true) ? html`<button class="btn ${off.checked?.() ? 'on' : ''}" data-act="edit.hide" data-tip="${t(off.label)}  ${shortcutLabel(off.shortcut, language())}"
                aria-label=${t(off.label)} @click=${() => this.editor.run('edit.hide')}><sh-icon name=${off.icon ?? 'hide'}></sh-icon></button>` : nothing}
            ${canCopy ? html`<button class="btn" data-act="duplicate" title=${t('ui.insp.duplicate')} aria-label=${t('ui.insp.duplicate')} @click=${() => this.#act('duplicate')}><sh-icon name="copy"></sh-icon></button>` : nothing}
            <button class="btn" data-act="delete" title=${t('ui.insp.delete')} aria-label=${t('ui.insp.delete')} @click=${() => this.#act('delete')}><sh-icon name="trash"></sh-icon></button>`;
    }

    /** What is deactivated says so, and what that means; of several, how many are. */
    #offNote(sel: readonly EntityRef[]): TemplateResult | typeof nothing {
        const off = sel.filter(r => isOff(this.editor.store.doc, r));
        if (!off.length) return nothing;
        return html`<section data-section="off"><div class="off"><span><b>${off.length === sel.length ? t('ui.insp.off') : t('ui.insp.off.some', {n: off.length, of: sel.length})}</b> ${t('ui.insp.off.note')}</span>
            <button class="btn outline" data-act="activate" @click=${() => this.#apply(t('edit.activate'), d => void setOff(d, off, false))}><sh-icon name="eye" size="16"></sh-icon>${t('edit.activate')}</button></div></section>`;
    }

    /** Things lie on each other; the one that is covered is hard to point at. */
    #below(): TemplateResult | typeof nothing {
        const next = beneath(this.editor), name = next && titleOf(this.editor.store.doc, next).name;
        return next ? html`<section data-section="below"><button class="btn add" data-act="below" title=${name} @click=${() => this.editor.run('edit.below')}>
            <sh-icon name="below" size="16"></sh-icon>${t('edit.below')}<span class="muted">${name}</span></button></section>` : nothing;
    }

    /** Several things: what they are, what they share, and what can be done to all of them. */
    #many(sel: readonly EntityRef[]): TemplateResult {
        const {store} = this.editor, doc = store.doc;
        const kinds = new Map<string, number>();
        for (const r of sel) {
            const k = r.kind === 'opening' ? doc.openings[r.id]?.kind ?? 'opening' : r.kind;
            kinds.set(k, (kinds.get(k) ?? 0) + 1);
        }
        // of one kind only the rows have the names they have for one thing
        const only = kinds.size === 1 ? [...kinds.keys()][0] : null;
        const what = [...kinds].map(([k, n]) => counted(k, n)).join(', ');
        const items = sel.filter(r => r.kind === 'item').map(r => doc.items[r.id]).filter(x => x !== undefined);
        const surfaces = surfacesOf(doc, sel), groups = sharedProperties(doc, sel);
        // what can be done to all of them at once; actions about something else (a plan picture) are not for here
        const acts = [...this.editor.actions.values()].filter(a => a.group === 'object' && a.id.startsWith('edit.') && a.id !== 'edit.showAll' && a.id !== 'edit.hide' && !/^edit\.(align|distribute)\./.test(a.id));
        const lines = [ALIGN_EDGES.slice(0, 3).map(e => `edit.align.${e}`), ALIGN_EDGES.slice(3).map(e => `edit.align.${e}`), ['edit.distribute.x', 'edit.distribute.y']];
        const button = (a: Action) => html`<button class="btn ${a.checked?.() ? 'on' : ''}" data-act=${a.id}
            data-tip=${t(a.label)} aria-label=${t(a.label)} ?disabled=${!(a.enabled?.() ?? true)} @click=${() => this.editor.run(a.id)}>
            <sh-icon name=${a.icon && a.icon in ICONS ? a.icon : 'info'}></sh-icon></button>`;
        return html`
            <header><sh-icon class="big" name="select" size="24"></sh-icon>
                <div class="kind"><small>${t('ui.insp.many', {n: sel.length})}</small><div class="title" style="cursor: default" title=${what}>${what}</div></div>${this.#actions()}</header>
            <div class="scroll">
                ${this.#offNote(sel)}
                ${acts.length ? html`<section data-section="actions"><div class="acts">${acts.filter(a => turnable(sel) || !/^edit\.(mirror|rotate)/.test(a.id)).map(button)}</div></section>` : nothing}
                ${items.length > 1 ? html`<section data-section="align"><h4>${t('ui.insp.align')}</h4><div class="acts lines">
                    ${lines.map(ids => html`<span>${ids.map(id => this.editor.actions.get(id)).filter(a => a !== undefined).map(button)}</span>`)}</div></section>` : nothing}
                ${surfaces.length ? html`<section data-section="finishes"><h4>${t('ui.insp.finishes')}</h4>${surfaces.map(s => this.#surface(s))}</section>` : nothing}
                ${groups.map(g => html`<section data-section="shared" data-kind=${g.kind ?? 'all'}><h4>${g.kind ? counted(g.kind, g.total) : t('ui.insp.shared')}</h4>
                    ${g.rows.map(row => this.#row(row, {prefix: g.kind && g.kind !== only ? `${g.kind}-` : ''}))}</section>`)}
                ${surfaces.length || groups.length ? nothing : html`<section data-section="shared"><div class="empty">${t('ui.insp.shared.none')}</div></section>`}
            </div>`;
    }

    /** Everything in the house that is deactivated: in 3D it cannot be pointed at, and it may lie on another storey. */
    #offList(): TemplateResult | typeof nothing {
        const {store} = this.editor, {doc} = store;
        const list = (['item', 'zone', 'barrier', 'line'] as const).flatMap(kind => Object.values<Item | Zone | Barrier | Line>(doc[COLLECTION[kind]]).filter(e => e.hidden)
            .map(e => ({ref: {kind, id: e.id}, name: titleOf(doc, {kind, id: e.id}).name, on: e.levelId === store.levelId ? null : levelOf(doc, e.levelId),
                take: () => { store.setLevel(e.levelId); store.select([{kind, id: e.id}]); }})))
            .sort((a, b) => Number(a.on !== null) - Number(b.on !== null) || a.name.localeCompare(b.name, language(), {numeric: true}));
        if (!list.length) return nothing;
        return html`<section data-section="off-list"><h4>${t('ui.insp.off')} (${list.length})</h4>
            ${list.map(({ref, name, on, take}) => html`<div class="plan"><button class="room" data-off=${ref.id} @click=${take} @contextmenu=${(e: MouseEvent) => this.#rowMenu(e, take)}
                    @pointerenter=${() => store.setHover(ref)} @pointerleave=${() => store.setHover(null)}><span>${name}</span>${on ? html`<span class="muted">${on.name}</span>` : nothing}</button>
                <button class="btn" data-on=${ref.id} data-tip=${t('edit.activate')} aria-label="${t('edit.activate')}: ${name}" @click=${() => { store.setHover(null); this.#apply(t('edit.activate'), d => void setOff(d, [ref], false)); }}>
                    <sh-icon name="eye-off" size="16"></sh-icon></button></div>`)}
            <button class="btn add" data-act="edit.showAll" @click=${() => this.editor.run('edit.showAll')}><sh-icon name="eye" size="16"></sh-icon>${t('edit.showAll')}</button></section>`;
    }

    #overview(): TemplateResult {
        const {store} = this.editor;
        const doc = store.doc, level = levelOf(doc, store.levelId), fixed = this.editor.lock === 'all';
        if (!level) return html``;
        const plans = onLevel(doc.underlays, level.id);
        const rooms = onLevel(doc.rooms, level.id).map(r => ({r, f: roomFacts(doc, r.id)})).sort((a, b) => a.r.name.localeCompare(b.r.name, language(), {numeric: true}));
        const {area: total, livingArea: living} = storeyArea(doc, level.id);
        // a roof inside or under another one is hard to point at; here every one can be taken
        // … and the main roof sits on the storey above: from down here it is over one's head all the same, so it is listed too
        const above = doc.levels.filter(l => l.elevation > level.elevation).map(l => l.id);
        const roofs = Object.values(doc.roofs).filter(r => r.levelId === level.id || above.includes(r.levelId))
            .map(r => ({r, a: area(r.footprint), on: r.levelId === level.id ? null : levelOf(doc, r.levelId)})).sort((a, b) => b.a - a.a);
        return html`
            <header><sh-icon class="big" name="layers" size="24"></sh-icon><div class="kind"><small>${t('ui.insp.storey')}</small><b>${level.name}</b></div></header>
            ${fixed ? html`<div class="fixed"><sh-icon name="lock" size="16"></sh-icon><span>${t(this.editor.looksBack ? 'asis.refused' : 'lock.refused.all')}</span><button class="btn outline" id="unlock" @click=${() => this.editor.setLock('off')}>${t(this.editor.looksBack ? 'asis.correct' : 'lock.open')}</button></div>` : nothing}
            <div class="scroll"><div class="all" ?inert=${fixed}>
                <section>
                    ${this.#num(t('ui.level.height'), level.height, 'm', (d, v) => setLevelHeight(d, level.id, v), {min: 1.5, max: 6, id: 'level-height'})}
                </section>
                <section data-section="rooms"><h4>${t('ui.insp.rooms')}</h4>
                    ${rooms.length === 0 ? html`<div class="empty">${t('ui.insp.norooms')}</div>` : html`<div class="rooms">
                        ${rooms.map(({r, f}) => html`<button class="room" data-room=${r.id} @click=${() => store.select([{kind: 'room', id: r.id}])} @contextmenu=${(e: MouseEvent) => this.#rowMenu(e, () => store.select([{kind: 'room', id: r.id}]))}
                            @pointerenter=${() => store.setHover({kind: 'room', id: r.id})} @pointerleave=${() => store.setHover(null)}>
                            <span>${r.name}</span><span class="num muted">${fmtArea(f?.area ?? area(r.polygon))}</span></button>`)}
                        <div class="total"><span>${t('ui.insp.area')}</span><span class="num">${fmtArea(total)}</span></div>
                        ${Math.abs(living - total) > 0.005 && living > 0 ? html`<div class="total sub" title=${t('ui.living.rule')}><span>${t('ui.insp.living')}</span><span class="num">${fmtArea(living)}</span></div>` : nothing}</div>`}
                </section>
                ${roofs.length ? html`<section data-section="roofs"><h4>${t('ui.insp.roofs')}</h4><div class="rooms">
                    ${roofs.map(({r, on}) => {
                        const kind = roofKindOf(r);
                        const take = () => {
                            // to see and change it one has to be where it is, with the roof shown
                            if (!this.editor.settings.showRoof) this.editor.set({showRoof: true});
                            store.setLevel(r.levelId);
                            store.select([{kind: 'roof', id: r.id}]);
                        };
                        return html`<button class="room" data-roof-row=${r.id} @click=${take} @contextmenu=${(e: MouseEvent) => this.#rowMenu(e, take)}
                            @pointerenter=${() => store.setHover({kind: 'roof', id: r.id})} @pointerleave=${() => store.setHover(null)}>
                            <span>${r.name || (kind ? t(`ui.kind.roof-${kind}`) : t('ui.insp.roof.own'))}</span>${on ? html`<span class="muted">${on.name}</span>` : nothing}</button>`;
                    })}</div></section>` : nothing}
                ${plans.length || this.editor.actions.has('file.underlay') ? html`<section data-section="underlays"><h4>${t('ui.insp.underlays')}</h4>
                    ${plans.map(u => html`<div class="plan"><button class="room" data-underlay=${u.id} @click=${() => store.select([{kind: 'underlay', id: u.id}])} @contextmenu=${(e: MouseEvent) => this.#rowMenu(e, () => store.select([{kind: 'underlay', id: u.id}]))}>
                            <span class=${u.hidden ? 'muted' : ''}>${u.name ?? t('ui.insp.kind.underlay')}</span></button>
                        <button class="btn" aria-pressed=${!u.hidden} title=${t('ui.insp.visible')} aria-label=${t('ui.insp.visible')}
                            @click=${() => this.#apply(t('ui.insp.visible'), d => { const x = d.underlays[u.id]!; if (x.hidden) delete x.hidden; else x.hidden = true; })}>
                            <sh-icon name=${u.hidden ? 'eye-off' : 'eye'} size="16"></sh-icon></button></div>`)}
                    <button class="btn add" data-act="underlay" @click=${() => this.editor.run('file.underlay')}><sh-icon name="plus" size="16"></sh-icon>${t('file.underlay')}</button>
                </section>` : nothing}
                ${this.#offList()}
            </div></div>`;
    }

    override render() {
        const {store} = this.editor;
        const sel = store.selection;
        void language();
        if (sel.length === 0) return this.#overview();
        if (sel.length > 1) return this.#many(sel);
        const ref = sel[0]!;
        const e = entityOf(store.doc, ref);
        if (!e) return html``;
        const title = titleOf(store.doc, ref);
        const named = (e as {name?: string}).name ?? '';
        const autoRoom = ref.kind === 'room' && (e as Room).auto;
        const body = ref.kind === 'wall' ? this.#wall(e as Wall, ref) : ref.kind === 'opening' ? this.#opening(e as Opening, ref) : ref.kind === 'room' ? this.#room(e as Room, ref)
            : ref.kind === 'roof' ? this.#roof(e as Roof, ref) : ref.kind === 'stair' ? this.#stair(e as Stair, ref) : ref.kind === 'item' ? this.#item(e as Item, ref)
            : ref.kind === 'zone' ? this.#zone(e as Zone, ref) : ref.kind === 'dormer' ? this.#dormer(e as Dormer, ref) : ref.kind === 'dormerWindow' ? this.#windowAlone(ref) : ref.kind === 'roofWindow' ? this.#roofWindow(e as RoofWindow, ref) : ref.kind === 'barrier' ? this.#barrier(e as Barrier, ref)
            : ref.kind === 'underlay' ? this.#underlay(e as Underlay, ref) : ref.kind === 'line' ? this.#line(e as Line, ref) : ref.kind === 'spot' || ref.kind === 'landline' ? this.#height(ref) : this.#measures(ref);
        const rename = (ev: Event) => {
            const v = (ev.target as HTMLInputElement).value.trim();
            this.#apply(t('ui.insp.name'), d => {
                const x = entityOf(d, ref) as {name?: string} | undefined;
                if (!x) return;
                if (v) x.name = v;
                else if (ref.kind !== 'room') delete x.name;
            });
        };
        return html`
            <header data-kind=${ref.kind}><sh-icon class="big" name=${title.icon} size="24"></sh-icon>
                <div class="kind"><small>${title.kind}</small>
                    ${this.renaming
                        ? html`<input class="name" type="text" data-field="name" placeholder=${title.name} aria-label=${t('ui.insp.name')} .value=${named}
                            @change=${rename} @blur=${() => (this.renaming = false)}
                            @keydown=${(ev: KeyboardEvent) => (ev.key === 'Enter' || ev.key === 'Escape') && (ev.target as HTMLInputElement).blur()}>`
                        : ref.kind === 'dormerWindow' ? html`<span class="title">${title.name}</span>`
                        : html`<button class="title ${/\S{13}/.test(title.name) ? 'long' : ''}" data-field="name" title="${title.name} – ${t('ui.insp.rename')}" @click=${() => this.rename()}>${title.name}</button>`}</div>
                ${this.#actions(!autoRoom && ref.kind !== 'roof' && ref.kind !== 'underlay')}</header>
            <div class="scroll">
                ${this.#offNote(sel)}
                ${body}
                ${this.#below()}
            </div>`;
    }
}
customElements.define('sh-inspector', Inspector);
declare global { interface HTMLElementTagNameMap { 'sh-inspector': Inspector } }
