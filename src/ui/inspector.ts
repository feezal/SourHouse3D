// The inspector: what is selected, with its measures as fields (the same list the views show as clickable dimensions),
// its options and its finishes. With nothing selected it shows the storey and its rooms.
import {css, html, nothing} from 'lit';
import type {TemplateResult} from 'lit';
import {itemType, resolveParams} from '../catalog/index.ts';
import type {ItemType, ParamSpec} from '../catalog/types.ts';
import {beamOf, beside, fitted, throwOf} from '../catalog/projection.ts';
import {ceilingAt, roofTrouble} from '../geom/on-roof.ts';
import {dormerFrame, dormerPitch, roofWindowFrame} from '../geom/roof.ts';
import {countsAsLiving, floorsOver, isBelowStorey, roomFacts, storeyArea} from '../geom/rooms.ts';
import {add, area, leftOf, mul, pointInPolygon, roundPt} from '../geom/vec.ts';
import {fmtArea, fmtLength, language, t, tx} from '../i18n/index.ts';
import {materialDef} from '../materials/index.ts';
import type {MaterialUse} from '../materials/types.ts';
import type {Action} from '../app/editor.ts';
import {ALIGN_EDGES, axisAt, axisLength, duplicate, facesOfRooms, finishAt, hiddenWindows, isOff, isRailingModel, measuresOf, outerSide, outsideOf, paintAll, plainWalls, railingFromModel, remove, removeUnderlay, roofKindOf, setLevelHeight, setOff, setOpeningType, setPitch, setRoofKind, setThickness, sideParam, surfacesOf} from '../model/commands/index.ts';
import {BARRIER_STYLES, barrierGaps, barsOf} from '../build/barriers.ts';
import {stairGaps} from '../build/stairs.ts';
import {openingSpecs, sashesOf} from '../geom/openings.ts';
import {BAR_GAP, type GapRange} from '../geom/bars.ts';
import {BARRIER_DEFAULTS} from '../geom/outside.ts';
import {isCovered} from '../geom/overlap.ts';
import {needsShaft} from '../geom/shafts.ts';
import {betterSteps, betterStepsFor, flipStair, stairFactsOf, stairHintText, stairPreset, stairPresets, stairStrip, stripStair, turnEnds, type StairEnd, type StairStrip} from '../geom/stairs.ts';
import type {Measure, SharedFinish, Surface} from '../model/commands/index.ts';
import {COLLECTION, floorToFloor, levelOf, onLevel} from '../model/doc.ts';
import {entityOf} from '../model/store.ts';
import type {Barrier, Dormer, EntityRef, Finish, HomeDoc, Item, Opening, OpeningType, Roof, RoofWindow, Room, Stair, Underlay, Wall, Zone} from '../model/types.ts';
import {ShElement, controls, dismissable, getPrefs, rememberFinish, shortcutLabel} from './base.ts';
import {formatValue, unitLabel} from './parse.ts';
import {onSwatches, swatchStyle} from './material-picker.ts';
import type {FinishEvent} from './material-picker.ts';
import {Painting, counted, putOn, surfaceLabel, wornBy} from './painting.ts';
import type {Put} from './painting.ts';
import {ICONS} from './icons.ts';
import './material-picker.ts';
import './number-field.ts';
import './own-picture.ts';

type Recipe = (d: HomeDoc) => void;
type Side = 'left' | 'right';
const finishKey = (side: Side) => (side === 'left' ? 'finishLeft' : 'finishRight');

const DOORS: OpeningType[] = ['door', 'door-front', 'door-double', 'door-sliding', 'door-glass', 'door-garage', 'passage'];
const WINDOWS: OpeningType[] = ['window', 'window-fixed', 'window-round', 'terrace', 'terrace-sliding'];
const SAME: ReadonlySet<string> = new Set();
/** Two decimals, three when the length has a millimetre. */
const decimalsOf = (m: number): number => (Math.abs(m * 100 - Math.round(m * 100)) > 1e-6 ? 3 : 2);
const COMPASS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
const ROOFS = ['gable', 'hip', 'halfhip', 'pyramid', 'shed', 'mansard', 'flat'] as const;

export class Inspector extends ShElement {
    static override properties = {picking: {state: true}, renaming: {state: true}};
    static override styles = [controls, css`
        :host { display: flex; flex-direction: column; width: var(--sh-panel); min-height: 0; background: var(--sh-surface); border-left: 1px solid var(--sh-border); position: relative; }
        .scroll { flex: 1; }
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
        .color { width: 28px; height: 28px; border-radius: 50%; border: 1px solid var(--sh-border-strong); position: relative; overflow: hidden; flex: none; }
        .color input { position: absolute; inset: -4px; width: 40px; height: 40px; opacity: 0; cursor: pointer; }
        .chips { display: flex; flex-wrap: wrap; gap: var(--sh-space-1); }
        .chips button { height: 24px; padding: 0 var(--sh-space-2); border-radius: var(--sh-radius-full); border: 1px solid var(--sh-border); font-size: var(--sh-font-xs); }
        .chips button:hover { background: var(--sh-hover); }
        .chips button[aria-pressed='true'] { background: var(--sh-primary-soft); border-color: transparent; color: var(--sh-primary-text); }
        .pair { display: grid; grid-template-columns: 1fr 1fr; gap: var(--sh-space-1); }
        .pair .btn { padding: 0 var(--sh-space-2); min-width: 0; }
        .rooms { display: flex; flex-direction: column; }
        .room { display: flex; justify-content: space-between; gap: var(--sh-space-2); height: var(--sh-control-md); align-items: center; padding: 0 var(--sh-space-2); border-radius: var(--sh-radius-md); text-align: left; }
        .room:hover { background: var(--sh-hover); }
        .room span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .plan { display: flex; align-items: center; }
        .plan .room { flex: 1; min-width: 0; }
        .plan .btn[aria-pressed] { background: none; color: var(--sh-text-muted); }
        .add { align-self: flex-start; color: var(--sh-primary-text); }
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
        .fact { display: flex; justify-content: space-between; padding: 0 var(--sh-space-2); min-height: 24px; align-items: center; }
        .fact span:first-child { color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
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
        .acts.lines { gap: 2px var(--sh-space-2); flex-wrap: nowrap; }
        .acts.lines .btn { min-width: 30px; padding: 0 5px; }
        .row.slide input { flex: 1; min-width: 0; accent-color: var(--sh-primary-fill); }
        .row.slide .pct { width: 44px; text-align: right; font-size: var(--sh-font-sm); }
        .acts.lines span { display: flex; gap: 2px; }
        .picker { position: fixed; right: var(--sh-beside, calc(var(--sh-panel) + 8px)); width: 304px; height: min(620px, calc(100vh - 96px)); z-index: 40; display: flex; flex-direction: column;
            overflow: hidden; animation: pop var(--sh-duration) var(--sh-ease); }
        .picker sh-material-picker { flex: 1; min-height: 0; }
        header input.name { height: 24px; margin: 0 0 0 -5px; padding: 0 4px; width: calc(100% + 5px); background: none; font: 600 var(--sh-font-lg) / 1.3 var(--sh-font);
            border-radius: var(--sh-radius-sm); text-overflow: ellipsis; }
        header .title { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; text-align: left; width: calc(100% + 5px);
            margin-left: -5px; padding: 1px 4px; border-radius: var(--sh-radius-sm); font: 600 var(--sh-font-lg) / 1.3 var(--sh-font); cursor: text; overflow-wrap: anywhere; }
        header .title:hover { background: var(--sh-hover); }
        header input.name::placeholder { color: var(--sh-text); opacity: 1; }
        header input.name:focus::placeholder { color: var(--sh-text-muted); }
        header input.name:hover { background: var(--sh-hover); border-color: transparent; }
    `];
    protected override watch = ['store:doc', 'store:selection', 'store:level', 'lang', 'prefs', 'actions'] as const;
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
    protected override changed(e: string): void {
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
            {id: m.id, ...(m.kind === 'count' ? {step: 1, min: 1, count: true} : {}), ...(m.unit === 'm' && m.kind !== 'count' ? {min: m.distance ? undefined : 0.01, decimals} : {}),
                // the views light the chip of the measure the pointer is on
                hover: {...ref, part: `measure:${m.id}`},
                // a measure that does not fit is taken as far as it goes: say so, briefly
                after: typed => {
                    const now = measuresOf(this.editor.store.doc, ref).find(x => x.id === m.id)?.value;
                    if (now !== undefined && Math.abs(now - typed) > 5e-4) {
                        this.editor.notify(t('ui.insp.clamped', {value: `${formatValue(now, m.unit, getPrefs().unit, language())} ${unitLabel(m.unit, getPrefs().unit)}`.trim()}));
                    }
                }});
    }
    #toggle(label: string, on: boolean, set: (d: HomeDoc, on: boolean) => void, id = label): TemplateResult {
        return html`<div class="row"><span>${label}</span><button class="switch" role="switch" data-field=${id} aria-label=${label} aria-checked=${on}
            @click=${() => this.#apply(label, d => set(d, !on))}></button></div>`;
    }
    #seg<T extends string | number>(label: string, value: T | undefined, options: readonly (readonly [T, string])[], set: (d: HomeDoc, v: T) => void): TemplateResult {
        return html`<div class="row"><span>${label}</span><div class="seg" role="radiogroup" aria-label=${label}>
            ${options.map(([v, name]) => html`<button role="radio" aria-checked=${v === value} @click=${() => this.#apply(label, d => set(d, v))}>${name}</button>`)}</div></div>`;
    }
    #select<T extends string>(label: string, value: T, options: readonly (readonly [T, string])[], set: (d: HomeDoc, v: T) => void): TemplateResult {
        return html`<div class="row ${options.some(o => o[1].length > 16) ? 'stack' : ''}"><span>${label}</span><select aria-label=${label} @change=${(e: Event) => {
            const v = (e.target as HTMLSelectElement).value as T;
            this.#apply(label, d => set(d, v));
        }}>${options.map(([v, name]) => html`<option value=${v} ?selected=${v === value}>${name}</option>`)}</select></div>`;
    }
    #color(label: string, value: string | undefined, fallback: string, set: (d: HomeDoc, v: string) => void): TemplateResult {
        return html`<div class="row"><span>${label}</span><label class="color" style="background: ${value ?? fallback}">
            <input type="color" aria-label=${label} .value=${value ?? fallback}
                @input=${(e: Event) => {
                    const v = (e.target as HTMLInputElement).value;
                    this.#slide(label, d => set(d, v));
                }}
                @change=${() => this.#slid()}></label></div>`;
    }

    // ---------------------------------------------------------------- finishes
    #finish(key: string, label: string, worn: Finish | SharedFinish | undefined, put: Put, use: MaterialUse, room?: (d: HomeDoc, f: Finish) => void, all = t('ui.materials.room')): TemplateResult {
        const {finish, differs}: SharedFinish = worn && 'differs' in worn ? worn : {finish: worn ?? {material: 'paint'}, differs: SAME};
        const open = this.picking?.key === key, mixed = differs.size > 0;
        // of different things it says what they have in common, and that the rest differs
        const name = finish ? tx(materialDef(finish.material).name) : '';
        return html`<button class="fin ${open ? 'on' : ''}" data-finish=${key} aria-expanded=${open} @click=${(e: Event) => this.#openPicker(key, e, put, room)}>
            <i class=${mixed ? 'mixed' : ''} style=${mixed || !finish ? nothing : swatchStyle(finish)}></i>
            <span class="what"><small>${label}</small><span>${mixed ? (name ? `${name}, ${t('ui.insp.mixed')}` : t('ui.insp.mixed')) : name}</span></span>
            <sh-icon name="chevron-right" size="16"></sh-icon></button>
            ${open ? html`<div class="picker card" style="top: ${this.picking!.top}px; ${this.picking!.left === null ? '' : `left: ${this.picking!.left}px; right: auto`}">
                <sh-material-picker .finish=${finish} .differs=${differs} use=${use} ?room=${!!room && !!finish} all=${all}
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
        return html`${this.#measures(ref)}
            <section>${this.#toggle(t('ui.insp.toRoof'), w.toRoof !== false, (d, on) => void (d.walls[w.id]!.toRoof = on ? undefined : false), 'toRoof')}</section>
            <section data-section="finishes"><h4>${t('ui.insp.finishes')}</h4>${fin('left')}${fin('right')}${both ? this.#finish('both', t('ui.insp.surface.both'), wornBy(doc, both), putOn(both.refs), 'wall') : nothing}</section>`;
    }

    #opening(o: Opening, ref: EntityRef): TemplateResult {
        const get = (d: HomeDoc) => d.openings[o.id]!;
        const spec = openingSpecs[o.type];
        const types = [...DOORS, ...WINDOWS].map(x => [x, tx(openingSpecs[x].name)] as const);
        const shutter = o.shutter?.kind ?? 'none';
        const cm = (v: number) => (v * 100).toLocaleString(language(), {maximumFractionDigits: 1});
        const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;
        const fit = this.editor.model.fitted.get(o.id);
        const hint = fit === null ? t('ui.insp.offWall') : fit ? t('ui.insp.tooHigh', {h: fmtLength(fit.sill + fit.height)}) : isCovered(this.editor.store.doc, o) ? t('ui.insp.covered') : '';
        return html`
            ${hint ? html`<section data-section="hints"><div class="hint"><i class="dot"></i>${hint}</div></section>` : nothing}
            ${spec.sizes.length > 1 ? html`<section data-section="sizes"><h4>${t('ui.insp.sizes')}</h4><div class="chips">
                ${spec.sizes.map(([w, h]) => html`<button class="num" aria-pressed=${near(w, o.width) && near(h, o.height)}
                    @click=${() => this.#apply(t('ui.insp.sizes'), d => {
                        // through the measures, so the wall's rules about what fits hold for a preset too
                        measuresOf(d, ref).find(m => m.id === 'width')?.set(d, w);
                        measuresOf(d, ref).find(m => m.id === 'height')?.set(d, h);
                    })}>${cm(w)} × ${cm(h)}</button>`)}</div></section>` : nothing}
            ${this.#measures(ref)}
            ${spec.kind === 'window' ? this.#panes(o, sashesOf(o), get, d => Object.values(d.openings).filter(x => x.type === o.type && sashesOf(x) === sashesOf(o) && !x.locked)) : nothing}
            <section data-section="options"><h4>${t('ui.insp.options')}</h4>
                ${this.#select(t('ui.insp.type'), o.type, types, (d, v) => setOpeningType(d, o.id, v))}
                ${spec.sashRange[1] > spec.sashRange[0] ? this.#num(t('ui.insp.sashes'), sashesOf(o), '', (d, v) => void (get(d).sashes = Math.round(v)),
                    {min: spec.sashRange[0], max: spec.sashRange[1], step: 1, id: 'sashes', count: true}) : nothing}
                ${spec.flips ? html`<div class="pair">
                    <button class="btn outline" data-field="flipHinge" @click=${() => this.#apply(t('ui.insp.flipHinge'), d => void (get(d).flipHinge = !get(d).flipHinge))}><sh-icon name="flip" size="16"></sh-icon>${t('ui.insp.flipHinge')}</button>
                    <button class="btn outline" data-field="flipSide" @click=${() => this.#apply(t("ui.insp.flipSide"), d => void (get(d).flipSide = !get(d).flipSide))}><sh-icon name="flip" size="16" style="transform: rotate(90deg)"></sh-icon>${t("ui.insp.flipSide")}</button></div>` : nothing}
                ${spec.sashes > 0 ? this.#num(t('ui.insp.open'), Math.round((o.open ?? 0) * 100), '%', (d, v) => void (get(d).open = v / 100), {min: 0, max: 100, step: 5, id: 'open'}) : nothing}
                ${spec.shutter ? html`
                    ${this.#select(t('ui.insp.shutter'), shutter, (['none', 'roller', 'venetian', 'awning'] as const).map(x => [x, t(`ui.insp.shutter.${x}`)] as const), (d, v) => {
                        if (v === 'none') delete get(d).shutter;
                        else get(d).shutter = {...get(d).shutter, kind: v};
                    })}
                    ${o.shutter ? this.#num(t('ui.insp.shutter.closed', {what: t(`ui.insp.shutter.${o.shutter.kind}`)}), Math.round((o.shutter.closed ?? 0) * 100), '%', (d, v) => void (get(d).shutter!.closed = v / 100), {min: 0, max: 100, step: 10, id: 'shutter'}) : nothing}` : nothing}
                ${spec.boards ? this.#toggle(t('ui.insp.boards'), o.boards !== false, (d, on) => void (get(d).boards = on), 'boards') : nothing}
                ${needsShaft(this.editor.store.doc, o) ? this.#toggle(t('ui.insp.shaft'), o.shaft !== false, (d, on) => { if (on) delete get(d).shaft; else get(d).shaft = false; }, 'shaft') : nothing}
            </section>
            ${o.type === 'passage' ? nothing : html`<section data-section="finishes"><h4>${t('ui.insp.finishes')}</h4>
                ${this.#color(t('ui.insp.frame'), o.frameColor, spec.frameColor, (d, v) => void (get(d).frameColor = v))}
                ${spec.kind === 'window' && o.type !== 'terrace' ? nothing : this.#color(t('ui.insp.leaf'), o.leafColor, spec.leafColor, (d, v) => void (get(d).leafColor = v))}
            </section>`}`;
    }

    /** Glazing bars, said as the panes they make in each sash. `alike`: the windows that can take them over. */
    #panes(w: {panes?: [number, number]}, sashes: number, get: (d: HomeDoc) => {panes?: [number, number]}, alike?: (d: HomeDoc) => {panes?: [number, number]}[]): TemplateResult {
        const [x, y] = w.panes ?? [1, 1];
        const put = (to: {panes?: [number, number]}, nx: number, ny: number): void => {
            if (nx > 1 || ny > 1) to.panes = [nx, ny];
            else delete to.panes;
        };
        const of = (o: {panes?: [number, number]}, i: 0 | 1): number => o.panes?.[i] ?? 1, same = (o: {panes?: [number, number]}): boolean => of(o, 0) === x && of(o, 1) === y;
        const field = {min: 1, max: 8, step: 1, count: true};
        return html`<section data-section="panes"><h4>${t('ui.insp.panes')}</h4>
            <div class="chips">${([[1, 1], [1, 2], [1, 3], [2, 2], [2, 3], [2, 4]] as const).map(([nx, ny]) => html`<button class="num" data-panes="${nx}x${ny}" aria-pressed=${x === nx && y === ny}
                title=${nx * ny > 1 ? t('ui.insp.panes.preset', {x: nx, y: ny}) : ''} @click=${() => this.#apply(t('ui.insp.panes'), d => put(get(d), nx, ny))}>${nx * ny > 1 ? `${nx} × ${ny}` : t('ui.insp.panes.none')}</button>`)}</div>
            ${this.#num(t('ui.insp.panes.x'), x, '', (d, v) => put(get(d), Math.round(v), of(get(d), 1)), {...field, id: 'panes-x'})}
            ${this.#num(t('ui.insp.panes.y'), y, '', (d, v) => put(get(d), of(get(d), 0), Math.round(v)), {...field, id: 'panes-y'})}
            ${sashes > 1 && x * y > 1 ? html`<div class="fact"><span>${t('ui.insp.panes.total', {n: sashes})}</span><span class="num" data-field="panes-total">${sashes * x * y}</span></div>` : nothing}
            ${alike?.(this.editor.store.doc).some(o => !same(o)) ? html`<button class="btn outline" data-field="panes-all"
                @click=${() => this.#apply(t('ui.insp.panes'), d => { for (const o of alike(d)) put(o, x, y); })}>${t('ui.insp.panes.all')}</button>` : nothing}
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
                ${sloped ? html`<div class="fact" title=${t('ui.living.rule')}><span>${t('ui.insp.living')}</span><span class="num" data-field="living">${fmtArea(facts.livingArea)}</span></div>
                    <div class="fact"><span>${t('ui.insp.heights')}</span><span class="num">${facts.heightMin.toLocaleString(language(), {minimumFractionDigits: 2, maximumFractionDigits: 2})} – ${fmtLength(facts.heightMax)}</span></div>` : nothing}
            </section>
            ${this.#measures(ref)}
            <section data-section="finishes"><h4>${t('ui.insp.finishes')}</h4>
                ${this.#finish('floor', t('ui.insp.floor'), r.floor, (d, f) => void (get(d).floor = f), 'floor')}
                ${walls ? this.#finish('walls', t('ui.insp.walls'), wornBy(doc, walls), putOn(walls.refs), 'wall') : nothing}
                ${this.#finish('ceiling', t('ui.insp.ceiling'), r.ceiling, (d, f) => void (get(d).ceiling = f), 'ceiling')}
            </section>
            <section>
                ${isBelowStorey(r, floorsOver(doc, r.levelId)) ? nothing : this.#toggle(t('ui.insp.openCeiling'), r.openCeiling === true, (d, on) => void (get(d).openCeiling = on), 'openCeiling')}
                ${this.#toggle(t('ui.insp.livingArea'), countsAsLiving(doc, r), (d, on) => void (get(d).livingArea = on), 'livingArea')}
            </section>`;
    }

    #roof(r: Roof, ref: EntityRef): TemplateResult {
        const get = (d: HomeDoc) => d.roofs[r.id]!;
        const kinds = (['slope', 'gable', 'halfhip'] as const).map(x => [x, t(`ui.insp.edge.${x}`)] as const);
        const kind = roofKindOf(r);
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
                ${this.#finish('covering', t('ui.insp.covering'), r.covering, (d, f) => void (get(d).covering = f), 'roof')}
                ${this.#finish('lining', t('ui.insp.lining'), r.lining, (d, f) => void (get(d).lining = f), 'ceiling')}
                ${this.#num(t('ui.insp.roofThickness'), r.thickness, 'm', (d, v) => void (get(d).thickness = v), {min: 0.05, max: 0.8, id: 'thickness'})}
                ${this.#toggle(t('ui.insp.gutters'), r.gutters !== false, (d, on) => void (get(d).gutters = on), 'gutters')}
            </section>`;
    }

    /** How one gets on or off a stair that fills a rectangle; it stays where it is. */
    #stairEnd(end: 'bottom' | 'top', now: StairStrip, get: (d: HomeDoc) => Stair): TemplateResult {
        const label = t(`ui.insp.stair.${end}`);
        return html`<div class="row stack" data-field="stair-${end}"><span>${label}</span><div class="seg fill" role="radiogroup" aria-label=${label} data-tip=${t('ui.insp.stair.sides')}>
            ${(['left', 'straight', 'right'] as const).map(x => html`<button role="radio" data-end=${x} aria-checked=${now[end] === x} @click=${() => this.#apply(label, d => {
                const strip = stairStrip(get(d));
                if (strip) Object.assign(get(d), stripStair(turnEnds(strip, {[end]: x})));
            })}>${t(`ui.insp.stair.${end}.${x}`)}</button>`)}</div></div>`;
    }
    #stair(s: Stair, ref: EntityRef): TemplateResult {
        const get = (d: HomeDoc) => d.stairs[s.id]!;
        const doc = this.editor.store.doc, lang = language();
        const facts = stairFactsOf(doc, s), better = betterSteps(doc, s), strip = stairStrip(s);
        // its size is the user's own: other steps share it out anew
        const sized = s.preset === 'custom' || s.preset === 'winder-ends';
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
                ${strip ? html`${this.#stairEnd('bottom', strip, get)}${this.#stairEnd('top', strip, get)}` : nothing}
                ${stairPreset(s.preset)?.mirrors !== false ? html`<button class="btn outline" data-field="mirror" @click=${() => this.#apply(t('ui.insp.stair.mirror'),
                    d => void Object.assign(get(d), flipStair(s)))}><sh-icon name="flip" size="16"></sh-icon>${t('ui.insp.stair.mirror')}</button>` : nothing}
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
                ${this.#seg(t('ui.insp.stairStyle'), s.style, (['closed', 'open', 'solid'] as const).map(x => [x, t(`ui.insp.stair.${x}`)] as const), (d, v) => void (get(d).style = v))}
                ${this.#select(t('ui.insp.railing'), s.railing, (['none', 'left', 'right', 'both'] as const).map(x => [x, t(`ui.insp.railing.${x}`)] as const), (d, v) => void (get(d).railing = v))}
                ${s.railing === 'none' ? nothing : this.#gap(t('ui.insp.barGap'), s.barGap, stairGaps(doc, s), (d, v) => void (get(d).barGap = v))}
            </section>
            <section data-section="finishes"><h4>${t('ui.insp.finishes')}</h4>
                ${this.#finish('treads', t('ui.insp.treads'), s.treads, (d, f) => void (get(d).treads = f), 'floor')}
                ${s.style === 'open' ? nothing : this.#finish('risers', t('ui.insp.risers'), s.risers ?? s.treads, (d, f) => void (get(d).risers = f), 'floor')}
            </section>`;
    }

    /** The ready-made sizes of a piece: a few as chips, many as one choice per dimension (a shelf comes in 34). */
    #sizes(it: Item, sizes: NonNullable<ItemType['sizes']>): TemplateResult {
        const get = (d: HomeDoc) => d.items[it.id]!;
        const cm = (v: number) => Math.round(v * 100);
        const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;
        const take = (s: (typeof sizes)[number]) => this.#apply(t('ui.insp.sizes'), d => {
            this.#resize(get(d), s.size);
            if (s.params) get(d).params = {...get(d).params, ...s.params};
        });
        if (sizes.length <= 8) {
            return html`<section data-section="sizes"><h4>${t('ui.insp.sizes')}</h4><div class="chips">
                ${sizes.map(s => html`<button class="num" title="${cm(s.size.w)} × ${cm(s.size.d)} × ${cm(s.size.h)}"
                    aria-pressed=${near(s.size.w, it.w) && near(s.size.d, it.d) && near(s.size.h, it.h)} @click=${() => take(s)}>${s.label}</button>`)}
            </div></section>`;
        }
        const dims = [['w', 'ui.insp.width'], ['d', 'ui.insp.depth'], ['h', 'ui.insp.height']] as const;
        // choosing one dimension takes the ready-made size that has it and is nearest in the other two
        const choose = (dim: 'w' | 'd' | 'h', v: number) => {
            const fits = sizes.filter(s => near(s.size[dim], v));
            const far = (s: (typeof sizes)[number]) => dims.reduce((n, [k]) => n + Math.abs(s.size[k] - it[k]), 0);
            const best = fits.sort((a, b) => far(a) - far(b))[0];
            if (best) take(best);
        };
        return html`<section data-section="sizes"><h4>${t('ui.insp.sizes')}</h4><div class="dims">
            ${dims.map(([k, label]) => {
                const values = [...new Set(sizes.map(s => cm(s.size[k])))].sort((a, b) => a - b);
                const now = cm(it[k]);
                return html`<label><span>${t(label)}</span><select class="num" data-size=${k} aria-label=${t(label)} ?disabled=${values.length < 2}
                    @change=${(e: Event) => choose(k, Number((e.target as HTMLSelectElement).value) / 100)}>
                    ${values.includes(now) ? nothing : html`<option selected disabled>${now}</option>`}
                    ${values.map(v => html`<option value=${v} ?selected=${v === now}>${v}</option>`)}</select></label>`;
            })}</div></section>`;
    }

    /** Another size from the catalogue: what hangs from its top keeps that in its place. */
    #resize(x: Item, size: {w: number; d: number; h: number}): void {
        if (itemType(x.type)?.hangs) x.elevation = Math.round(Math.max(0, x.elevation + x.h - size.h) * 1e4) / 1e4;
        Object.assign(x, size);
    }
    #paramRow(p: ParamSpec, value: number | string | boolean, set: (d: HomeDoc, v: number | string | boolean) => void): TemplateResult {
        if (p.type === 'number' && !p.unit && p.max - p.min <= 1) {
            // a share between nothing and all: pulled, not typed
            const label = tx(p.label);
            return html`<div class="row slide"><span>${label}</span><input type="range" data-field=${p.id} aria-label=${label} min=${p.min} max=${p.max} step=${p.step} .value=${String(value)}
                @input=${(e: Event) => {
                    const v = Number((e.target as HTMLInputElement).value);
                    this.#slide(t('ui.insp.change', {what: label}), d => set(d, v));
                }} @change=${() => this.#slid()}><span class="num pct">${Math.round(((Number(value) - p.min) / (p.max - p.min)) * 100)} %</span></div>`;
        }
        if (p.type === 'number') {
            return this.#num(tx(p.label), Number(value), p.unit ?? '', set, {min: p.min, max: p.max, step: p.step, id: p.id, count: !p.unit && Number.isInteger(p.step) && p.max - p.min <= 60});
        }
        if (p.type === 'boolean') return this.#toggle(tx(p.label), value === true, set, p.id);
        return this.#select(tx(p.label), String(value), p.options.map(o => [o.value, tx(o.label)] as const), set);
    }
    #item(it: Item, ref: EntityRef): TemplateResult {
        const get = (d: HomeDoc) => d.items[it.id]!;
        const type = itemType(it.type);
        const params = type ? resolveParams(type, it.params) : {};
        const has = measuresOf(this.editor.store.doc, ref).some(m => m.id === 'rotation');
        // a tree's gap to a house wall metres away says nothing
        const outdoors = type?.category === 'plants' || type?.category === 'outdoor';
        const trouble = type?.onRoof ? roofTrouble(this.editor.store.doc, it) : null, facts = type?.facts?.(it, params) ?? [];
        // a projector's throw ratio stands with its picture
        // with pictures of one's own in all frames nothing of the motif is left to choose
        const motif = type?.frames && type.frames(it, params).every((_, i) => it.pictures?.[i]) ? type.onlyMotif ?? [] : [];
        const options = (type?.params ?? []).filter(p => !(type!.lens && p.id === 'throw') && !motif.includes(p.id));
        const covers = hiddenWindows(this.editor.store.doc, it).length;
        const setParam = (id: string) => (d: HomeDoc, v: number | string | boolean) => {
            const x = get(d), from = resolveParams(type!, x.params);
            if (type!.resized) this.#resize(x, type!.resized({w: x.w, d: x.d, h: x.h}, from, {...from, [id]: v}));
            x.params = {...x.params, [id]: v};
        };
        return html`
            ${this.#projection(it, params, setParam)}
            ${trouble ? html`<section data-section="hints"><div class="hint" data-hint=${`roof-${trouble}`}><i class="dot"></i>${t(`ui.insp.roof.${trouble}`)}</div></section>` : nothing}
            ${covers ? html`<section data-section="hints"><div class="hint" data-hint="covers"><i class="dot"></i>${t(covers > 1 ? 'ui.insp.covers.many' : 'ui.insp.covers', {n: covers})}</div></section>` : nothing}
            ${isRailingModel(it) ? html`<section data-section="railing"><div class="hint muted" data-hint="railing-model">${t('ui.insp.railingModel')}</div>
                <button class="btn outline" data-field="own-railing" @click=${() => {
                    let to: EntityRef | null = null;
                    this.#apply(t('ui.insp.railingModel.do'), d => void (to = railingFromModel(d, it.id)));
                    if (to) this.editor.store.select([to]);
                }}><sh-icon name="railing" size="16"></sh-icon>${t('ui.insp.railingModel.do')}</button></section>` : nothing}
            ${type?.frames ? html`<sh-own-picture .editor=${this.editor} .item=${it.id}></sh-own-picture>` : nothing}
            ${type?.sizes?.length ? this.#sizes(it, type.sizes) : nothing}
            ${this.#measures(ref, [], outdoors ? {keep: m => !m.id.startsWith('dist-') || m.value < 2} : {})}
            <section data-section="position">
                ${has ? nothing : this.#num(t('ui.insp.rotation'), it.rotation, '°', (d, v) => void (get(d).rotation = ((v % 360) + 360) % 360), {step: 15, id: 'rotation'})}
                ${sideParam(it.type) && !it.mirrored ? nothing : this.#toggle(t('ui.insp.mirrored'), it.mirrored === true, (d, on) => void (get(d).mirrored = on), 'mirrored')}
                ${type?.light ? this.#toggle(t('ui.insp.light'), it.light?.on !== false, (d, on) => void (get(d).light = {...get(d).light, on}), 'light') : nothing}
            </section>
            ${options.length ? html`<section data-section="options"><h4>${t('ui.insp.options')}</h4>
                ${options.map(p => this.#paramRow(p, params[p.id] ?? p.default, setParam(p.id)))}
                ${facts.map(f => html`<div class="fact"><span>${tx(f.label)}</span><span class="num" data-field=${f.id}>${tx(f.value)}</span></div>`)}</section>` : nothing}
            ${type?.slots.length ? html`<section data-section="finishes"><h4>${t('ui.insp.finishes')}</h4>
                ${type.slots.filter(s => !motif.includes(s.id)).map(s => this.#finish(`slot-${s.id}`, tx(s.label), it.finishes?.[s.id] ?? s.finish, (d, f) => void (get(d).finishes = {...get(d).finishes, [s.id]: f}), 'furniture'))}
            </section>` : nothing}`;
    }

    /** What a projector does where it stands: the picture, and what is wrong with it. A ceiling piece without a ceiling says so. */
    #projection(it: Item, params: Record<string, number | string | boolean>, setParam: (id: string) => (d: HomeDoc, v: number | string | boolean) => void): TemplateResult | typeof nothing {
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
                ${type.params!.filter(p => p.id === 'throw').map(p => this.#paramRow(p, params[p.id] ?? p.default, setParam(p.id)))}
                ${b ? html`${row('beam-on', t('ui.insp.beam.on'), s ? doc.items[s.id]?.name ?? t('ui.insp.beam.screen') : t('ui.insp.beam.wall'))}
                    ${s ? nothing : row('beam-distance', t('ui.insp.beam.distance'), fmtLength(b.distance))}
                    ${row('beam-width', t('ui.insp.beam.width'), fmtLength(b.width))}
                    ${row('beam-height', t('ui.insp.beam.height'), fmtLength(b.height))}
                    ${row('beam-diagonal', t('ui.insp.beam.diagonal'), `${Math.round(Math.hypot(b.width, b.height) / 0.0254)}″`)}
                    ${s ? row('screen-width', t('ui.insp.beam.white'), fmtLength(s.w)) : nothing}`
                    : html`<div class="fact"><span>${t('ui.insp.beam.none')}</span></div>`}</section>` : nothing}`;
    }

    #zone(z: Zone, ref: EntityRef): TemplateResult {
        const kinds = (['lawn', 'meadow', 'soil', 'flowerbed', 'paving', 'gravel', 'deck', 'water', 'pool'] as const);
        const p = z.polygon, side = (i: number) => ({x: p[(i + 1) % 4]!.x - p[i]!.x, y: p[(i + 1) % 4]!.y - p[i]!.y});
        const rect = p.length === 4 && [0, 1, 2, 3].every(i => Math.abs(side(i).x * side((i + 1) % 4).x + side(i).y * side((i + 1) % 4).y) < 1e-3);
        return html`
            <section><div class="fact"><span>${t('ui.insp.area')}</span><span class="num" data-field="area">${fmtArea(area(z.polygon))}</span></div></section>
            ${this.#measures(ref, [], {
                edges: true,
                // a rectangle has a width and a depth, once; any other outline its sides by number
                keep: m => !rect || !/^edge-[23]$/.test(m.id),
                name: m => {
                    const i = /^edge-(\d+)$/.exec(m.id)?.[1];
                    return i === undefined ? undefined : rect ? t(i === '0' ? 'ui.insp.width' : 'ui.insp.depth') : t('ui.insp.edge', {n: Number(i) + 1});
                },
            })}
            <section data-section="finishes"><h4>${t('ui.insp.finishes')}</h4>
                ${this.#finish('finish', t(kinds.includes(z.kind) && ['lawn', 'paving', 'gravel', 'deck', 'flowerbed', 'water', 'pool'].includes(z.kind) ? `ui.kind.${z.kind}` : 'ui.insp.surface'),
                    z.finish, (d, f) => void (d.zones[z.id]!.finish = f), 'outdoor')}
            </section>`;
    }

    #dormer(x: Dormer, ref: EntityRef): TemplateResult {
        const get = (d: HomeDoc) => d.dormers[x.id]!;
        const doc = this.editor.store.doc, roof = doc.roofs[x.roofId], level = roof && levelOf(doc, roof.levelId);
        const frame = roof && level ? dormerFrame(x, roof, level.elevation) : null;
        return html`
            <section data-section="form">
                ${this.#select(t('ui.insp.type'), x.kind, (['gable', 'shed', 'flat', 'hip'] as const).map(k => [k, t(`ui.insp.dormer.${k}`)] as const), (d, v) => {
                    const y = get(d), upright = (k: Dormer['kind']) => k === 'gable' || k === 'hip';
                    // the pitch of a gable on a lean-to roof would never meet the slope
                    if (!(upright(y.kind) && upright(v))) y.pitch = dormerPitch(v, d.roofs[y.roofId]?.edges[y.edge]?.pitch ?? 38);
                    y.kind = v;
                })}
                ${x.window ? this.#color(t('ui.insp.frame'), x.window.frameColor, '#f4f4f2', (d, v) => void (get(d).window!.frameColor = v)) : nothing}
                ${frame?.low ? html`<div class="hint" data-hint="dormer-low"><i class="dot"></i>${t('ui.insp.dormer.low', {height: fmtLength(Math.ceil(frame.minEave * 100) / 100)})}</div>` : nothing}
                ${frame?.over ? html`<div class="hint" data-hint="dormer-over"><i class="dot"></i>${t('ui.insp.dormer.over', {by: fmtLength(Math.max(0.01, frame.over))})}</div>` : nothing}
            </section>
            ${this.#measures(ref)}
            ${x.window ? html`<section data-section="window"><h4>${t('ui.insp.kind.window')}</h4>
                ${this.#num(t('measure.width'), x.window.width, 'm', (d, v) => void (get(d).window!.width = v), {min: 0.3, max: x.width, id: 'window-width'})}
                ${this.#num(t('measure.height'), x.window.height, 'm', (d, v) => void (get(d).window!.height = v), {min: 0.3, id: 'window-height'})}
            </section>${this.#panes(x.window, x.window.sashes, d => get(d).window!)}` : nothing}`;
    }
    #roofWindow(x: RoofWindow, ref: EntityRef): TemplateResult {
        const doc = this.editor.store.doc, roof = doc.roofs[x.roofId], level = roof && levelOf(doc, roof.levelId);
        return html`${roof && level && roofWindowFrame(x, roof, level.elevation)?.moved
            ? html`<section><div class="hint" data-hint="roofwindow-moved"><i class="dot"></i>${t('ui.insp.roofwindow.moved')}</div></section>` : nothing}
            ${this.#measures(ref)}`;
    }
    /** The clear gap between bars: as wide as it is as long as nobody has said how wide it may be, then that, and what came of it. */
    #gap(label: string, wanted: number | undefined, real: GapRange | null, set: (d: HomeDoc, v: number) => void, child = true): TemplateResult {
        const [least, most] = real ?? [0, 0], near = (a: number, b: number) => Math.abs(a - b) < 5e-4;
        return html`${this.#num(label, wanted ?? Math.round(most * 1e3) / 1e3, 'm', set, {min: BAR_GAP.min, max: BAR_GAP.max, step: 0.01, id: 'bar-gap', decimals: 3})}
            ${wanted !== undefined && real && !(near(least, wanted) && near(most, wanted)) ? html`<div class="fact"><span title=${t('ui.insp.barGap.why')}>${t('ui.insp.barGap.real')}</span>
                <span class="num" data-field="bar-gap-real">${near(least, most) ? nothing : `${fmtLength(least, 3)} – `}${fmtLength(most, 3)}</span></div>` : nothing}
            ${child && most > BAR_GAP.child + 5e-4 ? html`<div class="hint" data-hint="bar-gap"><i class="dot"></i>${t('ui.insp.barGap.child')}</div>` : nothing}`;
    }
    #barrier(x: Barrier, ref: EntityRef): TemplateResult {
        const get = (d: HomeDoc) => d.barriers[x.id]!;
        const styles = BARRIER_STYLES[x.kind], bars = barsOf(x);
        const total = x.points.reduce((s, q, i) => (i > 0 || x.closed ? s + Math.hypot(q.x - x.points.at(i - 1)!.x, q.y - x.points.at(i - 1)!.y) : s), 0);
        return html`
            <section data-section="form">
                ${this.#select(t('ui.insp.type'), x.kind, (['fence', 'hedge', 'railing', 'glass'] as const).map(k => [k, t(`ui.kind.${k}`)] as const), (d, v) => {
                    // another kind starts as a new one of that kind would: its look and its material do not carry over
                    const b = get(d), to = BARRIER_DEFAULTS[v];
                    b.kind = v;
                    b.style = to.style;
                    b.finish = {...to.finish};
                    delete b.barGap;
                })}
                ${styles.length > 1 ? this.#select(t('ui.insp.style'), x.style ?? styles[0]!.id, styles.map(s => [s.id, tx(s.name)] as const), (d, v) => void (get(d).style = v)) : nothing}
                ${bars ? this.#gap(t(bars === 'pickets' ? 'ui.insp.barGap.pickets' : 'ui.insp.barGap'), x.barGap, barrierGaps(x), (d, v) => void (get(d).barGap = v), bars !== 'pickets') : nothing}
            </section>
            ${this.#measures(ref, [], {
                edges: true,
                name: m => {
                    const i = /^edge-(\d+)$/.exec(m.id)?.[1];
                    return i === undefined || x.points.length < 3 ? undefined : t('ui.insp.stretch', {n: Number(i) + 1});
                },
                after: x.points.length > 2 ? html`<div class="fact"><span>${t('ui.insp.total')}</span><span class="num" data-field="total">${fmtLength(total, decimalsOf(total))}</span></div>` : nothing,
            })}
            <section data-section="finishes"><h4>${t('ui.insp.finishes')}</h4>
                ${this.#finish('finish', t('ui.insp.material'), x.finish ?? BARRIER_DEFAULTS[x.kind].finish, (d, f) => void (get(d).finish = f), 'outdoor')}</section>`;
    }

    #underlay(u: Underlay, ref: EntityRef): TemplateResult {
        const get = (d: HomeDoc) => d.underlays[u.id]!;
        const jobs = (['scale', 'straighten', 'place'] as const).filter(x => this.editor.actions.has(`underlay.${x}`));
        const flag = (key: 'locked' | 'hidden' | 'in3d', on: boolean) => (d: HomeDoc) => {
            if (on) get(d)[key] = true;
            else delete get(d)[key];
        };
        return html`
            <section data-section="align"><h4>${t('ui.insp.align')}</h4>
                <div class="jobs">${jobs.map(x => html`<button class="btn outline" data-field=${`underlay-${x}`} ?disabled=${u.hidden === true}
                    @click=${() => this.editor.run(`underlay.${x}`)}>${t(`underlay.${x}`)}</button>`)}</div></section>
            ${this.#measures(ref)}
            <section data-section="position">
                ${this.#num(t('ui.insp.rotation'), u.rotation, '°', (d, v) => void (get(d).rotation = ((v % 360) + 360) % 360), {step: 0.5, id: 'rotation'})}
                ${this.#toggle(t('ui.insp.locked'), u.locked === true, (d, on) => flag('locked', on)(d), 'locked')}
            </section>
            <section data-section="options"><h4>${t('ui.insp.shown')}</h4>
                ${this.#num(t('ui.insp.opacity'), Math.round(u.opacity * 100), '%', (d, v) => void (get(d).opacity = v / 100), {min: 5, max: 100, step: 5, id: 'opacity'})}
                ${this.#toggle(t('ui.insp.visible'), !u.hidden, (d, on) => flag('hidden', !on)(d), 'visible')}
                ${this.#toggle(t('ui.insp.in3d'), u.in3d === true, (d, on) => flag('in3d', on)(d), 'in3d')}
            </section>`;
    }

    #title(ref: EntityRef, e: {name?: string}): {icon: string; kind: string; name: string} {
        const doc = this.editor.store.doc;
        switch (ref.kind) {
            case 'opening': {
                const o = doc.openings[ref.id]!;
                return {icon: o.kind === 'window' ? 'window' : 'opening', kind: t(`ui.insp.kind.${o.kind}`), name: e.name ?? t(o.type === 'window' ? 'ui.insp.kind.window' : `ui.kind.${o.type}`)};
            }
            case 'item': {
                const type = itemType(doc.items[ref.id]!.type);
                return {icon: type?.category === 'plants' ? 'tree' : type?.category === 'lighting' ? 'sun' : 'item', kind: type ? t(`ui.cat.${type.category}`) : t('ui.insp.kind.item'), name: e.name ?? (type ? tx(type.name) : t('ui.insp.kind.item'))};
            }
            case 'zone': return {icon: 'outside', kind: t('ui.insp.kind.zone'), name: e.name ?? t(`ui.kind.${doc.zones[ref.id]!.kind}`)};
            case 'barrier': return {icon: 'fence', kind: t('ui.insp.kind.barrier'), name: e.name ?? t(`ui.kind.${doc.barriers[ref.id]!.kind}`)};
            case 'wall': {
                const w = doc.walls[ref.id]!, walls = plainWalls(doc, w.levelId);
                const outer = outerSide(walls, walls.find(x => x.id === w.id) ?? w);
                const sort = outer ? 'wall-outer' : w.thickness < 0.13 ? 'wall-inner' : w.thickness > 0.2 ? 'wall-24' : 'wall-175';
                const cm = (w.thickness * 100).toLocaleString(language(), {maximumFractionDigits: 1});
                return {icon: 'wall', kind: t('ui.insp.kind.wall'), name: e.name ?? `${t(`ui.kind.${sort}`)} ${cm}`};
            }
            default: {
                const icon = {wall: 'wall', room: 'room', roof: 'roof', dormer: 'dormer', roofWindow: 'roofwindow', stair: 'stair', dimension: 'measure', underlay: 'plan'}[ref.kind];
                return {icon, kind: t(`ui.insp.kind.${ref.kind}`), name: e.name ?? t(`ui.insp.kind.${ref.kind}`)};
            }
        }
    }

    #act(id: 'delete' | 'duplicate'): void {
        const {store} = this.editor;
        const one = store.selection.length === 1 ? store.selection[0]! : null;
        // it is locked against slips of the hand; this button is none
        if (id === 'delete' && one?.kind === 'underlay') return store.update(t('ui.insp.delete'), d => removeUnderlay(d, one.id));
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

    /** Several things: what they are, what they share, and what can be done to all of them. */
    #many(sel: readonly EntityRef[]): TemplateResult {
        const {store} = this.editor, doc = store.doc;
        const kinds = new Map<string, number>();
        for (const r of sel) {
            const k = r.kind === 'opening' ? doc.openings[r.id]?.kind ?? 'opening' : r.kind;
            kinds.set(k, (kinds.get(k) ?? 0) + 1);
        }
        const what = [...kinds].map(([k, n]) => counted(k, n)).join(', ');
        const items = sel.filter(r => r.kind === 'item').map(r => doc.items[r.id]).filter(x => x !== undefined);
        const walls = sel.filter(r => r.kind === 'wall').map(r => doc.walls[r.id]).filter(x => x !== undefined);
        // one value when all agree; an empty field with a dash when they differ — typing sets all
        const shared = <T,>(list: readonly T[], get: (x: T) => number): number | undefined => (list.every(x => Math.abs(get(x) - get(list[0]!)) < 1e-6) ? get(list[0]!) : undefined);
        const field = <T extends {id: string}>(label: string, id: string, list: readonly T[], get: (x: T) => number, set: (d: HomeDoc, id: string, v: number) => void, unit: 'm' | '°' = 'm') =>
            this.#num(label, shared(list, get), unit, (d, v) => list.forEach(x => set(d, x.id, v)), {id, placeholder: '—', ...(unit === '°' ? {step: 15} : {min: 0})});
        const level = levelOf(doc, store.levelId);
        // mirroring and turning are for things that stand freely; a wall or a door among them and they would not all follow
        const turnable = sel.every(r => r.kind === 'item' || r.kind === 'stair' || r.kind === 'zone' || r.kind === 'barrier');
        const sharing = (items.length > 1 && items.length === sel.length) || (walls.length > 1 && walls.length === sel.length);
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
                ${acts.length ? html`<section data-section="actions"><div class="acts">${acts.filter(a => turnable || !/^edit\.(mirror|rotate)/.test(a.id)).map(button)}</div></section>` : nothing}
                ${items.length > 1 ? html`<section data-section="align"><h4>${t('ui.insp.align')}</h4><div class="acts lines">
                    ${lines.map(ids => html`<span>${ids.map(id => this.editor.actions.get(id)).filter(a => a !== undefined).map(button)}</span>`)}</div></section>` : nothing}
                ${this.#manyFinishes(sel)}
                ${items.length > 1 && items.length === sel.length ? html`<section data-section="shared"><h4>${t('ui.insp.shared')}</h4>
                    ${field(t('ui.insp.height'), 'h', items, x => x.h, (d, id, v) => void (d.items[id]!.h = Math.max(0.01, v)))}
                    ${field(t('ui.insp.elevation'), 'elevation', items, x => x.elevation, (d, id, v) => void (d.items[id]!.elevation = v))}
                    ${field(t('ui.insp.rotation'), 'rotation', items, x => x.rotation, (d, id, v) => void (d.items[id]!.rotation = ((v % 360) + 360) % 360), '°')}
                </section>` : nothing}
                ${walls.length > 1 && walls.length === sel.length ? html`<section data-section="shared"><h4>${t('ui.insp.shared')}</h4>
                    ${field(t('ui.insp.thickness'), 'thickness', walls, x => x.thickness, (d, id, v) => setThickness(d, id, v))}
                    ${field(t('ui.insp.height'), 'height', walls, x => x.height ?? level?.height ?? 2.5, (d, id, v) => void (d.walls[id]!.height = Math.max(0.05, v)))}
                </section>` : nothing}
                ${sharing ? nothing : html`<section data-section="shared"><div class="empty">${t('ui.insp.shared.none')}</div></section>`}
            </div>`;
    }

    /** The walls and rooms among them: one row for each kind of surface, the most likely one first. */
    #manyFinishes(sel: readonly EntityRef[]): TemplateResult | typeof nothing {
        const rows = surfacesOf(this.editor.store.doc, sel);
        return rows.length ? html`<section data-section="finishes"><h4>${t('ui.insp.finishes')}</h4>${rows.map(s => this.#surface(s))}</section>` : nothing;
    }

    /** Everything in the house that is deactivated: in 3D it cannot be pointed at, and it may lie on another storey. */
    #offList(): TemplateResult | typeof nothing {
        const {store} = this.editor, {doc} = store;
        const list = (['item', 'zone', 'barrier'] as const).flatMap(kind => Object.values<Item | Zone | Barrier>(doc[COLLECTION[kind]]).filter(e => e.hidden)
            .map(e => ({ref: {kind, id: e.id}, name: this.#title({kind, id: e.id}, e).name, on: e.levelId === store.levelId ? null : levelOf(doc, e.levelId)})))
            .sort((a, b) => Number(a.on !== null) - Number(b.on !== null) || a.name.localeCompare(b.name, language(), {numeric: true}));
        if (!list.length) return nothing;
        return html`<section data-section="off-list"><h4>${t('ui.insp.off')} (${list.length})</h4>
            ${list.map(({ref, name, on}) => html`<div class="plan"><button class="room" data-off=${ref.id} @click=${() => { store.setLevel(entityOf(doc, ref)!.levelId); store.select([ref]); }}
                    @pointerenter=${() => store.setHover(ref)} @pointerleave=${() => store.setHover(null)}><span>${name}</span>${on ? html`<span class="muted">${on.name}</span>` : nothing}</button>
                <button class="btn" data-on=${ref.id} data-tip=${t('edit.activate')} aria-label="${t('edit.activate')}: ${name}" @click=${() => { store.setHover(null); this.#apply(t('edit.activate'), d => void setOff(d, [ref], false)); }}>
                    <sh-icon name="eye-off" size="16"></sh-icon></button></div>`)}
            <button class="btn add" data-act="edit.showAll" @click=${() => this.editor.run('edit.showAll')}><sh-icon name="eye" size="16"></sh-icon>${t('edit.showAll')}</button></section>`;
    }

    #overview(): TemplateResult {
        const {store} = this.editor;
        const doc = store.doc, level = levelOf(doc, store.levelId);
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
            <div class="scroll">
                <section>
                    ${this.#num(t('ui.level.height'), level.height, 'm', (d, v) => setLevelHeight(d, level.id, v), {min: 1.5, max: 6, id: 'level-height'})}
                </section>
                <section data-section="rooms"><h4>${t('ui.insp.rooms')}</h4>
                    ${rooms.length === 0 ? html`<div class="empty">${t('ui.insp.norooms')}</div>` : html`<div class="rooms">
                        ${rooms.map(({r, f}) => html`<button class="room" data-room=${r.id} @click=${() => store.select([{kind: 'room', id: r.id}])}
                            @pointerenter=${() => store.setHover({kind: 'room', id: r.id})} @pointerleave=${() => store.setHover(null)}>
                            <span>${r.name}</span><span class="num muted">${fmtArea(f?.area ?? area(r.polygon))}</span></button>`)}
                        <div class="total"><span>${t('ui.insp.area')}</span><span class="num">${fmtArea(total)}</span></div>
                        ${Math.abs(living - total) > 0.005 && living > 0 ? html`<div class="total sub" title=${t('ui.living.rule')}><span>${t('ui.insp.living')}</span><span class="num">${fmtArea(living)}</span></div>` : nothing}</div>`}
                </section>
                ${roofs.length ? html`<section data-section="roofs"><h4>${t('ui.insp.roofs')}</h4><div class="rooms">
                    ${roofs.map(({r, on}) => {
                        const kind = roofKindOf(r);
                        return html`<button class="room" data-roof-row=${r.id} @click=${() => {
                                // to see and change it one has to be where it is, with the roof shown
                                if (!this.editor.settings.showRoof) this.editor.set({showRoof: true});
                                store.setLevel(r.levelId);
                                store.select([{kind: 'roof', id: r.id}]);
                            }}
                            @pointerenter=${() => store.setHover({kind: 'roof', id: r.id})} @pointerleave=${() => store.setHover(null)}>
                            <span>${r.name || (kind ? t(`ui.kind.roof-${kind}`) : t('ui.insp.roof.own'))}</span>${on ? html`<span class="muted">${on.name}</span>` : nothing}</button>`;
                    })}</div></section>` : nothing}
                ${plans.length || this.editor.actions.has('file.underlay') ? html`<section data-section="underlays"><h4>${t('ui.insp.underlays')}</h4>
                    ${plans.map(u => html`<div class="plan"><button class="room" data-underlay=${u.id} @click=${() => store.select([{kind: 'underlay', id: u.id}])}>
                            <span class=${u.hidden ? 'muted' : ''}>${u.name ?? t('ui.insp.kind.underlay')}</span></button>
                        <button class="btn" aria-pressed=${!u.hidden} title=${t('ui.insp.visible')} aria-label=${t('ui.insp.visible')}
                            @click=${() => this.#apply(t('ui.insp.visible'), d => { const x = d.underlays[u.id]!; if (x.hidden) delete x.hidden; else x.hidden = true; })}>
                            <sh-icon name=${u.hidden ? 'eye-off' : 'eye'} size="16"></sh-icon></button></div>`)}
                    <button class="btn add" data-act="underlay" @click=${() => this.editor.run('file.underlay')}><sh-icon name="plus" size="16"></sh-icon>${t('file.underlay')}</button>
                </section>` : nothing}
                ${this.#offList()}
            </div>`;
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
        const title = this.#title(ref, e as {name?: string});
        const named = (e as {name?: string}).name ?? '';
        const autoRoom = ref.kind === 'room' && (e as Room).auto;
        const body = ref.kind === 'wall' ? this.#wall(e as Wall, ref) : ref.kind === 'opening' ? this.#opening(e as Opening, ref) : ref.kind === 'room' ? this.#room(e as Room, ref)
            : ref.kind === 'roof' ? this.#roof(e as Roof, ref) : ref.kind === 'stair' ? this.#stair(e as Stair, ref) : ref.kind === 'item' ? this.#item(e as Item, ref)
            : ref.kind === 'zone' ? this.#zone(e as Zone, ref) : ref.kind === 'dormer' ? this.#dormer(e as Dormer, ref) : ref.kind === 'roofWindow' ? this.#roofWindow(e as RoofWindow, ref) : ref.kind === 'barrier' ? this.#barrier(e as Barrier, ref)
            : ref.kind === 'underlay' ? this.#underlay(e as Underlay, ref) : this.#measures(ref);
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
                        : html`<button class="title" data-field="name" title="${title.name} – ${t('ui.insp.rename')}" @click=${() => {
                            this.renaming = true;
                            void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLInputElement>('header input.name')?.select());
                        }}>${title.name}</button>`}</div>
                ${this.#actions(!autoRoom && ref.kind !== 'roof' && ref.kind !== 'underlay')}</header>
            <div class="scroll">
                ${this.#offNote(sel)}
                ${body}
            </div>`;
    }
}
customElements.define('sh-inspector', Inspector);
declare global { interface HTMLElementTagNameMap { 'sh-inspector': Inspector } }
