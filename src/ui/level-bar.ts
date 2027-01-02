// The storeys as a small section through the house: the roof on top, the storeys stacked, the ground as a line.
// Beside it slides out what is on a storey: its rooms, one click shows each obliquely from above. It comes when the pointer rests on a storey,
// and with a click (or a tap, or the left arrow key) on the current one, then together with the storey's measures.
// Beside the button for the building services slides out in the same way what there is of them, category by category.
import {css, html, nothing} from 'lit';
import {CATEGORIES, signOf, type TechCategory} from '../catalog/tech.ts';
import {fmtArea, language, t, tx} from '../i18n/index.ts';
import {LOCK_ICONS, goToStorey} from '../model/actions.ts';
import {setLevelHeight} from '../model/commands/index.ts';
import type {Id, Level} from '../model/types.ts';
import {addLevelHere, nextRoof, removeLevelHere, sees3d, seesWhole} from './actions.ts';
import {PHONE, ShElement, controls, dismissable, getPrefs, setPrefs, shortcutLabel} from './base.ts';
import {carry} from './carry.ts';
import {rowMenu} from './context-menu.ts';
import {menuOf} from './menus.ts';
import {placeAt, placesOn, showPlace, type Place} from './places.ts';
import {amounts, isNone, linesSeen, linesText, thingsText, toggleAllLines, toggleFlow, toggleLines, toggleThings} from './tech-view.ts';
import {GAP, above, opensTo, placed, readSpot, spotAt, type Size, type Spot} from './spot.ts';
import './icons.ts';
import './number-field.ts';

/** The pointer rests before the rooms come, and may cut a corner before they go; from one storey to the next it is quicker. Milliseconds. */
const REST = 220, OVER = 110, LEAVE = 280;
/** between the card and the edge of the drawing */
const EDGE = GAP;
/** how much space the card wants */
const CARD = 292;
/** what slides out beside the building services; storeys have ids of their own */
const TECH = '#tech';
const PRESSED = {all: 'true', some: 'mixed', none: 'false'} as const;
const USUAL: Spot = {from: 'right', x: EDGE, edge: 'top', y: EDGE};

/** "Erdgeschoss" → "EG", "1. Obergeschoss" → "1.OG", "Keller" → "KG", "Level 2" → "L2", anything else → its first letters. */
export function levelCode(name: string): string {
    const n = name.trim();
    const m = /^(\d+)\.?\s*(.*)$/.exec(n);
    const word = (m ? m[2]! : n).toLowerCase();
    const known: [RegExp, string][] = [
        [/^erd/, 'EG'], [/^ober/, 'OG'], [/^dach/, 'DG'], [/^keller|^unter/, 'KG'],
        // an English name gets an English short name
        [/^ground/, 'GF'], [/^upper|^first/, '1F'], [/^attic|^loft/, 'Attic'], [/^basement|^cellar/, 'B'],
        [/^garage/, 'GA'], [/^spitz/, 'SB'],
    ];
    // told apart by a number at the end, as Sweet Home 3D names them
    const own = known.find(([re]) => re.test(word))?.[1], last = /^\D*\D(\d+)$/.exec(n)?.[1];
    if (last) return `${own ?? n[0]!.toUpperCase()}${last}`;
    const code = own ?? (/^[A-ZÄÖÜ]{2,3}$/.test(n) ? n : n.slice(0, 2).toUpperCase());
    return m && m[2] ? `${m[1]}.${code}` : code || '–';
}

/** What slides out of a button of the bar: the rooms of a storey, the building services, nothing. */
const cardOf = (x: HTMLElement): string | null => x.dataset['level'] ?? (x.classList.contains('tech') ? TECH : null);

export class LevelBar extends ShElement {
    static override properties = {open: {state: true}, peek: {state: true}};
    static override styles = [controls, css`
        :host { position: absolute; left: 0; top: 0; z-index: 5; display: flex; flex-direction: column; align-items: stretch; box-sizing: border-box;
            width: 52px; padding: var(--sh-space-1); background: var(--sh-glass); backdrop-filter: blur(12px); border: 1px solid var(--sh-border);
            border-radius: var(--sh-radius-lg); box-shadow: var(--sh-shadow-1); }
        :host([folded]) { flex-direction: row; align-items: center; width: auto; max-width: 200px; }
        :host([carried]) { box-shadow: var(--sh-shadow-3); z-index: 6; }
        .mover, .roof, .add, .walls, .furnished, .tech, .whole, .fan, .lock, .fold { flex: none; }
        .mover { position: relative; height: 12px; display: flex; align-items: center; justify-content: center; gap: 3px; border-radius: var(--sh-radius-sm); cursor: grab; touch-action: none; }
        .mover::after { content: ''; position: absolute; inset: -5px -5px 0; }
        .mover i { width: 4px; height: 4px; border-radius: 50%; background: var(--sh-text-muted); opacity: 0.55; }
        .mover:hover { background: var(--sh-hover); }
        .mover:hover i, .mover:focus-visible i, :host([carried]) .mover i { background: var(--sh-primary); opacity: 1; }
        :host([carried]) .mover { cursor: grabbing; }
        :host([folded]) .mover { width: 14px; height: 28px; flex-direction: column; }
        :host([folded]) .mover::after { inset: -5px 0 -5px -5px; }
        .levels { display: flex; flex-direction: column; flex: 0 1 auto; min-height: 36px; padding-top: 1px; overflow: hidden auto; scrollbar-width: none; }
        .levels > * { flex: none; }
        .fold { height: 22px; margin-top: var(--sh-space-1); display: grid; place-items: center; border-radius: var(--sh-radius-md); color: var(--sh-text-muted); }
        .fold:hover { background: var(--sh-hover); color: var(--sh-text); }
        .now { flex: 0 1 auto; min-width: 0; height: 28px; display: flex; align-items: center; gap: var(--sh-space-1); padding: 0 var(--sh-space-1) 0 var(--sh-space-2); border-radius: var(--sh-radius-md); font: 600 var(--sh-font-sm) / 1.3 var(--sh-font); }
        .now:hover { background: var(--sh-hover); }
        .now span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .now sh-icon { flex: none; color: var(--sh-text-muted); }
        :host([folded]) .lock, :host([folded]) .furnished, :host([folded]) .tech { flex: none; width: 28px; margin: 0; }
        :host([folded]) .furnished + .tech, :host([folded]) .furnished + .lock, :host([folded]) .tech + .lock { margin-left: var(--sh-space-1); }
        .roof { height: 26px; display: grid; place-items: center; border-radius: var(--sh-radius-md); color: var(--sh-text); --sh-icon-accent: var(--sh-primary); }
        .roof:hover { background: var(--sh-hover); }
        .roof[aria-pressed='false'] { color: var(--sh-text-muted); opacity: 0.5; --sh-icon-accent: currentColor; }
        .roof[aria-pressed='mixed'] svg { stroke-dasharray: 2.5 3; }
        .roof[aria-pressed='mixed'] svg .fill { fill: var(--sh-icon-accent); opacity: 0.16; stroke: none; }
        .roof svg .fill { fill: none; stroke: none; }
        .roof svg { width: 36px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linejoin: round; stroke-linecap: round; }
        .roof svg .a { stroke: var(--sh-icon-accent); }
        .level { position: relative; height: 34px; border-radius: var(--sh-radius-sm); font: 600 var(--sh-font-sm) / 1 var(--sh-font); letter-spacing: 0.02em;
            color: var(--sh-text-muted); border: 1px solid var(--sh-border-strong); margin-top: -1px; display: grid; place-items: center;
            transition: background var(--sh-duration) var(--sh-ease), color var(--sh-duration) var(--sh-ease); }
        .level:hover { background: var(--sh-hover); color: var(--sh-text); }
        .level[aria-checked='true'] { background: var(--sh-primary-fill); border-color: var(--sh-primary-fill); color: var(--sh-on-primary); z-index: 1; }
        .whole, .fan { height: 28px; display: grid; place-items: center; border-radius: var(--sh-radius-md); color: var(--sh-text-muted); }
        .whole { margin-top: var(--sh-space-1); }
        .whole:hover, .fan:hover { background: var(--sh-hover); color: var(--sh-text); }
        .whole[aria-pressed='true'], .fan[aria-pressed='true'] { background: var(--sh-primary-soft); color: var(--sh-primary-text); }
        .walls, .furnished, .tech, .lock { position: relative; height: 28px; margin-top: var(--sh-space-1); display: grid; place-items: center; border-radius: var(--sh-radius-md); color: var(--sh-text-muted); }
        .walls { color: var(--sh-text); --sh-icon-accent: var(--sh-primary); }
        .walls:hover, .furnished:hover, .tech:hover, .lock:hover { background: var(--sh-hover); color: var(--sh-text); }
        /* what is easily forgotten and then puzzles: empty rooms, a house that cannot be changed */
        .furnished[aria-pressed='true'], .lock[aria-pressed='true'] { background: var(--sh-primary-fill); color: var(--sh-on-primary); }
        /* not that loud: they are shown because somebody wanted to see them */
        .tech[aria-pressed='mixed'], .tech[aria-pressed='true'], .tech.flows { background: var(--sh-primary-soft); color: var(--sh-primary-text); }
        /* there are some in the house, and none is to be seen */
        .tech .dot { position: absolute; right: 7px; top: 5px; width: 6px; height: 6px; border-radius: 50%; background: var(--sh-primary); }
        /* a click went through the locked building: here is why nothing came of it */
        .lock.nudge { animation: nudge 420ms var(--sh-ease); }
        @keyframes nudge { 25% { transform: translateX(-4px); } 50% { transform: translateX(4px); } 75% { transform: translateX(-2px); } }
        @media (prefers-reduced-motion: reduce) { .lock.nudge { animation: none; } }
        .ground { height: 5px; margin: 0 -1px; border-top: 1.5px solid var(--sh-text);
            background: repeating-linear-gradient(135deg, var(--sh-text-muted) 0 1px, transparent 1px 5px); opacity: 0.7; }
        .add { height: 20px; display: grid; place-items: center; color: var(--sh-text-muted); border-radius: var(--sh-radius-sm); opacity: 0;
            transition: opacity var(--sh-duration) var(--sh-ease); }
        :host(:hover) .add, .add:focus-visible, :host([open]) .add { opacity: 1; }
        .add:hover { background: var(--sh-hover); color: var(--sh-primary-text); }
        @media (max-width: 720px) and (pointer: coarse) {
            .roof, .level, .walls, .furnished, .tech, .whole, .fan, .lock, .add, .fold { height: var(--sh-control-lg); }
            /* as large as a thumb without making the bar longer: it reaches beyond its edge */
            .mover { height: var(--sh-control-lg); margin: -12px 0 -8px; }
            .mover::after { content: none; }
            :host([folded]) .mover { width: var(--sh-control-lg); height: var(--sh-control-lg); margin: 0 -4px 0 -8px; }
            :host([folded]) .lock, :host([folded]) .furnished, :host([folded]) .tech { width: var(--sh-control-lg); }
            :host([folded]) { max-width: 260px; }
            .now { height: var(--sh-control-lg); }
            /* where it gets too tall everything gives a little, and the storeys scroll; no button is pushed out of the bar */
            .levels { min-height: 44px; }
            .roof, .add, .walls, .furnished, .tech, .whole, .fan, .lock, .fold { flex: 0 1 auto; min-height: 24px; }
            /* nothing hovers here */
            .add { opacity: 1; }
        }
        /* a small phone: the switches stay as large as a thumb, what is rarely pressed gives way, so that the bar ends above the buttons of the view */
        @media (max-width: 720px) and (max-height: 780px) and (pointer: coarse) { .add { height: 24px; } .fold { height: 28px; } .roof { height: 32px; } }
        /* a phone lying on its side: a new storey also comes from the storey's own card and from the menus, the switches do not */
        @media (max-height: 480px) and (pointer: coarse) {
            .add { display: none; }
            .walls, .furnished, .tech, .whole, .lock, .fold { margin-top: 0; }
            .roof, .walls, .furnished, .tech, .whole, .fan, .lock, .fold { min-height: 19px; }
        }
        /* there is something to slide out here */
        .level[aria-haspopup] .hint, .tech .hint { position: absolute; left: 0; top: 50%; margin-top: -6px; opacity: 0.7; }
        .card { position: absolute; right: calc(100% + 8px); width: 272px; max-width: calc(100vw - 124px); padding: var(--sh-space-3); display: flex; flex-direction: column; gap: var(--sh-space-2);
            animation: slide var(--sh-duration) var(--sh-ease); }
        @keyframes slide { from { opacity: 0; transform: translateX(8px); } }
        :host([right]) .card { right: auto; left: calc(100% + 8px); animation-name: slide-right; }
        :host([right]) .level[aria-haspopup] .hint, :host([right]) .tech .hint { left: auto; right: 0; }
        @keyframes slide-right { from { opacity: 0; transform: translateX(-8px); } }
        .card > * { flex: none; }
        .title { display: flex; justify-content: space-between; align-items: center; gap: var(--sh-space-2); min-height: var(--sh-control-md); padding: 0 var(--sh-space-2); border: 1px solid transparent; }
        .title b { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .places { flex: 0 1 auto; min-height: 66px; margin: 0 calc(-1 * var(--sh-space-1)); overscroll-behavior: contain; }
        .places.few { min-height: 0; }
        .place { display: flex; align-items: center; gap: var(--sh-space-2); width: 100%; min-height: 30px; padding: 0 var(--sh-space-2); border-radius: var(--sh-radius-sm); text-align: left; }
        .place sh-icon { color: var(--sh-text-muted); --sh-icon-accent: var(--sh-primary); opacity: 0.6; }
        .place .grow { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .place:hover, .place:focus-visible { background: var(--sh-hover); }
        .place:focus-visible { box-shadow: inset 0 0 0 2px var(--sh-primary); }
        .place[aria-current] { background: var(--sh-primary-soft); color: var(--sh-primary-text); font-weight: 600; }
        .place[aria-current] sh-icon { color: inherit; opacity: 1; }
        .place[aria-current] .num { color: inherit; font-weight: 400; }
        .outside { padding: var(--sh-space-2) var(--sh-space-2) var(--sh-space-1); color: var(--sh-text-muted); font-size: var(--sh-font-xs); }
        .none { padding: 0 var(--sh-space-2); color: var(--sh-text-muted); }
        @media (max-width: 720px) and (pointer: coarse) { .place { min-height: var(--sh-touch); font-size: var(--sh-font-lg); } .places { min-height: 110px; } }
        /* a category: its name, its pipes and cables, its devices, its flow view */
        .kinds { flex: 0 1 auto; margin: 0 calc(-1 * var(--sh-space-1)); overscroll-behavior: contain; }
        .kinds, .heads { --cols: minmax(0, 1fr) 82px 58px 54px; }
        .heads { display: grid; grid-template-columns: var(--cols); gap: 2px; padding: 0 0 0 var(--sh-space-1); margin: 0 calc(-1 * var(--sh-space-1)); color: var(--sh-text-muted); font-size: var(--sh-font-xs); }
        .heads span { padding-left: 6px; }
        .kind { display: grid; grid-template-columns: var(--cols); align-items: center; gap: 2px; padding-left: var(--sh-space-1); }
        .kind b { font-weight: 500; line-height: 1.2; hyphens: auto; overflow-wrap: break-word; padding-left: 6px; }
        .kind.bare b { color: var(--sh-text-muted); }
        .kind button { min-height: 40px; min-width: 0; border-radius: var(--sh-radius-md); }
        .kind button:focus-visible, .title .all:focus-visible { box-shadow: inset 0 0 0 2px var(--sh-primary); }
        .kind button:disabled { opacity: 0.4; }
        .eye { display: flex; align-items: center; gap: 5px; padding: 0 6px; color: var(--sh-text); font-size: var(--sh-font-sm); white-space: nowrap; }
        .eye sh-icon { flex: none; color: var(--c); }
        .eye[aria-pressed='false'], .eye[aria-pressed='false'] sh-icon, .eye:disabled sh-icon { color: var(--sh-text-muted); }
        .eye:hover:not(:disabled) { background: var(--sh-hover); }
        .flow { display: grid; place-items: center; }
        .flow span { padding: 4px 8px; border: 1px solid var(--sh-border); border-radius: var(--sh-radius-full); font-size: var(--sh-font-sm); color: var(--sh-text-muted); }
        .flow:hover:not(:disabled, [aria-pressed='true']) span { background: var(--sh-hover); color: var(--sh-text); }
        .flow[aria-pressed='true'] span { background: var(--sh-primary-fill); border-color: transparent; color: var(--sh-on-primary); }
        .title .all { flex: none; display: flex; align-items: center; gap: 5px; height: 28px; padding: 0 var(--sh-space-2); margin-right: calc(-1 * var(--sh-space-1)); border: 1px solid var(--sh-border); border-radius: var(--sh-radius-full);
            color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
        .title .all:hover { background: var(--sh-hover); color: var(--sh-text); }
        .title .all[aria-pressed='true'] { background: var(--sh-primary-soft); border-color: transparent; color: var(--sh-primary-text); }
        .about { padding: 0 var(--sh-space-2) var(--sh-space-1); color: var(--sh-text-muted); font-size: var(--sh-font-xs); }
        .card.techs { width: 316px; }
        @media (max-width: 720px) and (pointer: coarse) {
            .card.techs { padding: var(--sh-space-2); }
            .kinds, .heads { --cols: minmax(0, 1fr) 66px 44px 48px; }
            .heads span { padding-left: 4px; }
            .kind b { padding-left: 2px; font-size: var(--sh-font-sm); }
            .kind button { min-height: var(--sh-touch); }
            .eye { padding: 0 4px; gap: 4px; }
            .flow span { padding: 4px 6px; }
            .title .all { height: 40px; }
        }
        .pop .row { display: flex; gap: var(--sh-space-1); }
        .pop .row .btn { flex: 1; }
        .pop .meta { display: flex; justify-content: space-between; color: var(--sh-text-muted); font-size: var(--sh-font-sm); padding: 0 var(--sh-space-1); }
        .danger:hover:not(:disabled) { color: var(--sh-danger); }
    `];
    protected override watch = ['store:doc', 'store:level', 'settings', 'lang', 'prefs', 'held', 'eye', 'camera'] as const;
    /** the card with the current storey's measures was asked for */
    declare open: boolean;
    /** the storey whose rooms are shown because the pointer rests there, or `TECH` */
    declare peek: Id | null;
    #timer: ReturnType<typeof setTimeout> | undefined;
    /** the room somebody walks in */
    #here: Id | null = null;
    /** the room last looked at from here, as long as the camera has not been asked elsewhere */
    #shown: Id | null = null;
    protected override changed(e: string): void {
        if (e === 'eye') {
            const {eye, store} = this.editor, here = eye && placeAt(store.doc, store.levelId, eye.p);
            if (here === this.#here) return;
            this.#here = here;
            // nobody sees it: the next opening draws it anyway
            return this.open || this.peek ? this.requestUpdate() : undefined;
        }
        if (e === 'camera' || e === 'store:level') {
            const {cameraRequest: q, settings} = this.editor;
            this.#shown = e === 'camera' && q?.to === 'room' && settings.camera === 'orbit' ? q.id ?? null : null;
        }
        if (e !== 'held') return this.requestUpdate();
        const at = this.renderRoot.querySelector<HTMLElement>('.lock');
        at?.classList.remove('nudge');
        void at?.offsetWidth;
        at?.classList.add('nudge');
    }
    #off: (() => void) | null = null;
    /** The row of storeys, and its list while that stays open. */
    #covers = (brief: boolean): DOMRect[] => {
        const card = brief && (this.open || this.peek) ? this.renderRoot.querySelector('.card') : null;
        return [this.getBoundingClientRect(), ...(card ? [card.getBoundingClientRect()] : [])];
    };

    constructor() {
        super();
        this.open = false;
        this.peek = null;
    }
    override connectedCallback(): void {
        super.connectedCallback();
        this.editor?.floating.add(this.#covers);
        this.addEventListener('pointerleave', this.#away);
        this.addEventListener('keydown', this.#key);
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        this.#sizes?.disconnect();
        this.#offCarry?.();
        this.editor?.floating.delete(this.#covers);
        clearTimeout(this.#timer);
        this.#off?.();
        this.#off = null;
        this.removeEventListener('pointerleave', this.#away);
        this.removeEventListener('keydown', this.#key);
    }
    protected override firstUpdated(): void {
        // from one row to the next the host itself hears nothing
        (this.renderRoot as ShadowRoot).addEventListener('pointerover', e => this.#over(e as PointerEvent));
    }
    /** What the pointer rests on. A finger does not hover, and whoever passes by with something in the hand wants nothing here. */
    #over = (e: PointerEvent) => {
        if (e.pointerType !== 'mouse' || e.buttons) return;
        clearTimeout(this.#timer);
        const path = e.composedPath(), at = path.find((x): x is HTMLElement => x instanceof HTMLElement && cardOf(x) !== null);
        const inside = path.some(x => x instanceof HTMLElement && x.classList.contains('card'));
        if (this.open || inside) return;
        const id = at ? cardOf(at) : null;
        if (id === this.peek) return;
        this.#timer = setTimeout(() => (this.peek = id), !this.peek ? REST : id ? OVER : LEAVE);
    };
    #away = (e: PointerEvent) => {
        if (e.pointerType !== 'mouse') return;
        clearTimeout(this.#timer);
        if (this.peek) this.#timer = setTimeout(() => (this.peek = null), LEAVE);
    };
    // --- where it stands -----------------------------------------------------------------------------------------
    /** in the hand, at this place */
    #held: Spot | null = null;
    #offCarry: (() => void) | null = null;
    #sizes: ResizeObserver | null = null;
    /** the drawing, without what a phone's sheet covers of it */
    #room(): Size {
        const stage = this.offsetParent, r = stage!.getBoundingClientRect(), over = [...this.editor.floating].filter(f => f !== this.#covers).flatMap(f => f(true));
        return above({w: r.width, h: r.height}, over.map(o => ({x: o.x - r.x, y: o.y - r.y, w: o.width, h: o.height})));
    }
    /** Puts it where it belongs, all of it inside the drawing; to be called when something about that has changed. */
    settle(): void {
        // put away with the drawing
        if (!this.offsetParent) return;
        const room = this.#room();
        this.style.maxHeight = `${Math.max(120, room.h - 2 * EDGE)}px`;
        const size = {w: this.offsetWidth, h: this.offsetHeight}, at = placed(this.#held ?? readSpot(getPrefs().levelBar) ?? USUAL, size, room);
        this.style.left = `${at.x}px`;
        this.style.top = `${at.y}px`;
        this.#turn(opensTo(at.x, size, room, CARD) === 'right');
        this.#place();
    }
    /** to the right of it opens what else opens to its left */
    #right = false;
    #turn(right: boolean): void {
        if (right === this.#right) return;
        this.#right = right;
        this.toggleAttribute('right', right);
        this.requestUpdate();
    }
    #take = (e: PointerEvent): void => {
        if (e.button !== 0 || this.#held) return;
        const r = this.getBoundingClientRect(), dx = e.clientX - r.x, dy = e.clientY - r.y, grip = e.currentTarget as HTMLElement;
        this.#offCarry = carry(e, {
            start: () => {
                this.#close();
                this.toggleAttribute('carried', true);
                // what it is carried over shall not take it for a pointer of its own
                try { grip.setPointerCapture(e.pointerId); } catch { /* it has just been lifted */ }
            },
            move: m => {
                const stage = this.offsetParent?.getBoundingClientRect();
                if (!stage) return;
                this.#held = spotAt(m.clientX - dx - stage.x, m.clientY - dy - stage.y, {w: this.offsetWidth, h: this.offsetHeight}, this.#room());
                this.settle();
            },
            end: (put, carried) => {
                const held = this.#held;
                this.#held = this.#offCarry = null;
                if (!carried) return;
                this.toggleAttribute('carried', false);
                // on a phone it would lie in the middle of the little there is to see
                if (put && held) setPrefs({levelBar: PHONE?.matches ? {...held, x: EDGE} : held});
                this.settle();
            },
        });
    };
    #gripKey = (e: KeyboardEvent): void => {
        const by = e.shiftKey ? 64 : 16, step = {ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by]}[e.key];
        if ((!step && e.key !== 'Enter') || e.ctrlKey || e.metaKey || e.altKey) return;
        // the arrows would push what is selected as well
        e.preventDefault();
        e.stopPropagation();
        if (!step) return setPrefs({levelBar: null});
        const room = this.#room(), size = {w: this.offsetWidth, h: this.offsetHeight}, x = this.offsetLeft + step[0]!, y = this.offsetTop + step[1]!;
        const to = spotAt(x, y, size, room, PHONE?.matches), at = placed(to, size, room);
        // out of the reach of the edge it has just left
        if (at.x === this.offsetLeft && step[0]) to.x += by;
        if (at.y === this.offsetTop && step[1]) to.y += by;
        setPrefs({levelBar: to});
    };
    #fold(on: boolean, e?: MouseEvent): void {
        this.#close();
        setPrefs({levelBarFolded: on});
        // with the keys one goes on where one was
        if (e?.detail === 0) void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(on ? '.now' : '.fold')?.focus());
    }

    /** The card stands beside its storey, and inside the drawing whatever is in it. */
    protected override updated(): void {
        if (!this.#sizes && this.offsetParent) {
            this.#sizes = new ResizeObserver(() => this.settle());
            this.#sizes.observe(this.offsetParent);
            this.#sizes.observe(this);
        }
        this.settle();
        // the field of the height grows a moment later, before anything is painted
        void this.renderRoot.querySelector('sh-number')?.updateComplete.then(() => this.#place());
    }
    #place(): void {
        const card = this.renderRoot.querySelector<HTMLElement>('.card'), id = card?.dataset['of'], stage = this.offsetParent;
        const at = this.#opener(id);
        if (!card || !at || !stage) return;
        const room = stage.clientHeight - 2 * EDGE;
        card.style.maxHeight = `${room}px`;
        card.style.top = `${Math.max(EDGE - this.offsetTop, Math.min(at.offsetTop - (id === TECH ? 0 : at.parentElement?.scrollTop ?? 0) - EDGE, room + EDGE - this.offsetTop - card.offsetHeight))}px`;
    }
    #look(place: Place, e: MouseEvent): void {
        const store = this.editor.store, mouse = (e as PointerEvent).pointerType === 'mouse', at = store.doc.rooms[place.id] ?? store.doc.zones[place.id];
        store.setHover(null);
        // the pointer lies on the list still: the next room is one click away. Under a finger it would cover what one came to see
        this.#close();
        this.peek = mouse && at ? at.levelId : null;
        // with the keys one goes on from the storey
        if (e.detail === 0) this.#level(at?.levelId)?.focus();
        else (e.currentTarget as HTMLElement).blur();
        showPlace(this.editor, place.id);
    }
    #rows(): HTMLElement[] {
        return [...this.renderRoot.querySelectorAll<HTMLElement>('.place, .kind button:enabled')];
    }
    #intoRows(): void {
        void this.updateComplete.then(() => (this.#rows().find(x => x.hasAttribute('aria-current')) ?? this.#rows()[0] ?? this.renderRoot.querySelector<HTMLElement>('.all'))?.focus());
    }
    #level(id: Id | undefined): HTMLElement | undefined {
        return [...this.renderRoot.querySelectorAll<HTMLElement>('.level')].find(x => x.dataset['level'] === id);
    }
    /** What a card slides out of. */
    #opener(id: string | undefined): HTMLElement | undefined {
        return id === TECH ? this.renderRoot.querySelector<HTMLElement>('.tech') ?? undefined : this.#level(id);
    }
    /** ← from a storey into its rooms, ↑ ↓ among them, → back; the other way round where they open to the right. */
    #key(e: KeyboardEvent): void {
        const at = e.composedPath()[0] as HTMLElement, level = cardOf(at), kind = at.closest('.kind');
        const [into, out] = this.#right ? ['ArrowRight', 'ArrowLeft'] : ['ArrowLeft', 'ArrowRight'];
        if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
        if (level !== null && e.key === into) {
            clearTimeout(this.#timer);
            if (!this.open) {
                this.peek = level;
                this.#keep();
            }
            this.#intoRows();
        } else if (kind && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
            // what lies side by side is gone through side by side, and only then back to the bar
            const row = [...kind.querySelectorAll<HTMLButtonElement>('button:enabled')], next = row[row.indexOf(at as HTMLButtonElement) + (e.key === 'ArrowRight' ? 1 : -1)];
            if (next) next.focus();
            else if (e.key === out) this.#back();
        } else if (kind && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            const same = [...this.renderRoot.querySelectorAll<HTMLButtonElement>(`.kind button.${at.dataset['col']}:enabled`)];
            same[(same.indexOf(at as HTMLButtonElement) + (e.key === 'ArrowDown' ? 1 : -1) + same.length) % same.length]?.focus();
        } else if (at.classList.contains('place') && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            const all = this.#rows();
            all[(all.indexOf(at) + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
        } else if ((at.classList.contains('place') || at.classList.contains('all')) && e.key === out) this.#back();
        else return;
        // on a walk the arrows are for the feet
        e.preventDefault();
        e.stopPropagation();
    }
    /** From the card to what it has come out of. */
    #back(): void {
        this.#opener(this.renderRoot.querySelector<HTMLElement>('.card')?.dataset['of'])?.focus();
        if (!this.open) this.#close();
    }
    /** The card of the current storey with its name ready to be typed over. */
    rename(): void {
        if (getPrefs().levelBarFolded) this.#fold(false);
        if (!this.open) this.#show();
        void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLInputElement>('#level-name')?.select());
    }
    #show(): void {
        clearTimeout(this.#timer);
        this.peek = null;
        this.open = true;
        this.toggleAttribute('open', true);
        this.#keep();
    }
    /** Asked for, not only passed by: it stays until a press somewhere else or Esc, and the keys are its own, on a walk too. */
    #keep(): void {
        this.#off ??= dismissable(this, this.#close);
        this.toggleAttribute('data-keys', true);
    }
    #menu(level: Level, e: MouseEvent): void {
        const {store} = this.editor;
        rowMenu(this.editor, () => {
            if (!store.doc.levels.some(l => l.id === level.id)) return null;
            return menuOf(this.editor, undefined, 'storey');
        }, e, undefined, () => store.levelId === level.id || goToStorey(store, level.id));
    }
    #close = () => {
        this.#off?.();
        this.#off = null;
        clearTimeout(this.#timer);
        this.open = false;
        this.peek = null;
        this.toggleAttribute('open', false);
        this.toggleAttribute('data-keys', false);
    };
    #press(level: Level, e: MouseEvent): void {
        const {store} = this.editor;
        if (store.levelId !== level.id) {
            // its rooms stay where the pointer has brought them
            const {peek} = this;
            this.#close();
            if (peek === level.id) this.peek = peek;
            return goToStorey(store, level.id);
        }
        // the house was closed: the click opened it. The next one asks for the storey's measures
        const opened = this.editor.lookInto();
        if (this.open || (opened && sees3d(this.editor))) return this.#close();
        this.#show();
        if (e.detail === 0) this.#intoRows();
    }
    #rename(level: Level, e: Event): void {
        const name = (e.target as HTMLInputElement).value.trim();
        if (name && name !== level.name) this.editor.store.update(t('ui.level.rename'), d => void (d.levels.find(l => l.id === level.id)!.name = name));
    }

    #pressTech(e: MouseEvent): void {
        const {settings} = this.editor, {pointerType} = e as PointerEvent;
        // a finger cannot rest on it: it opens the card, and everything else is in there
        if (e.detail && pointerType && pointerType !== 'mouse') {
            const there = this.peek === TECH;
            this.#close();
            if (there) return;
            this.peek = TECH;
            return this.#keep();
        }
        if (e.detail) (e.currentTarget as HTMLElement).blur();
        // folded, the button may be there because of the flow view alone: that is what it ends
        if (getPrefs().levelBarFolded && settings.flow !== 'off' && !settings.shownLines.length) return this.editor.set({flow: 'off'});
        toggleAllLines(this.editor);
    }
    #kinds() {
        const {store, settings: {shownLines, hiddenTech, flow}} = this.editor, has = amounts(store.doc), seen = linesSeen(this.editor, has), bare = [...has.values()].every(isNone);
        const eye = (col: 'lines' | 'things', id: TechCategory, on: boolean, n: number, text: string, run: typeof toggleLines) => html`<button class="eye ${col}" data-col=${col} aria-pressed=${on} ?disabled=${!n}
            aria-label="${t(`ui.tech.${col}.${id}`)}${n ? `, ${text}` : ''}" @click=${() => run(this.editor, id)}>${n ? html`<sh-icon name=${on ? 'eye' : 'eye-off'} size="16"></sh-icon><span class="num">${col === 'lines' ? text : n}</span>` : '–'}</button>`;
        return html`<div class="card techs" role="group" aria-label=${t('ui.tech')} data-of=${TECH}>
            <div class="title"><b>${t('ui.tech')}</b><button class="all" aria-pressed=${PRESSED[seen]} data-tip="${t('ui.tech.lines')}  ${shortcutLabel('Shift+T', language())}" data-tip-side="up"
                @click=${() => toggleAllLines(this.editor)}><sh-icon name=${seen === 'none' ? 'eye-off' : 'eye'} size="16"></sh-icon>${t('ui.tech.lines.all')}</button></div>
            ${bare ? html`<div class="about">${t('ui.tech.none')}</div>` : html`<div class="heads" aria-hidden="true"><i></i><span>${t('ui.tech.lines.head')}</span><span>${t('ui.tech.things.head')}</span><i></i></div>`}
            <div class="kinds scroll" lang=${language()}>${CATEGORIES.map(({id, name}) => {
                const a = has.get(id)!, none = isNone(a);
                return html`<div class="kind ${none ? 'bare' : ''}" data-tech=${id} style="--c: var(--sh-medium-${signOf(id)})"><b>${tx(name)}</b>
                    ${eye('lines', id, shownLines.includes(id), a.lines, linesText(a), toggleLines)}${eye('things', id, !hiddenTech.includes(id), a.things, thingsText(a.things), toggleThings)}
                    <button class="flow" data-col="flow" aria-pressed=${flow === id} aria-label=${t(`ui.flow.${id}`)} data-tip=${t('ui.flow.tip', {name: tx(name)})} data-tip-side="up" ?disabled=${none && flow !== id}
                        @click=${() => {
                            toggleFlow(this.editor, id);
                            // on a phone it lies over the house one now wants to look at
                            if (PHONE?.matches) this.#close();
                        }}><span>${t('ui.flow.short')}</span></button></div>`;
            })}</div></div>`;
    }

    #places(level: Level) {
        const {store, settings} = this.editor, all = placesOn(store.doc, level.id), walking = settings.camera === 'walk';
        if (!all.length) return html`<div class="none">${t('ui.insp.norooms')}</div>`;
        const here = (x: Place) => x.id === (walking ? this.#here : this.#shown);
        const light = (x: Place | null) => {
            // from outside one sees which room is meant, where its storey is shown
            const kind = x && (store.doc.rooms[x.id] ? 'room' : 'zone');
            store.setHover(x && kind && !walking && level.id === store.levelId ? {kind, id: x.id} : null);
        };
        return html`<div class="places scroll ${all.length < 3 ? 'few' : ''}">${all.map((x, i) => html`
            ${x.outside && !all[i - 1]?.outside && i > 0 ? html`<div class="outside">${t('ui.level.outside')}</div>` : nothing}
            <button class="place" data-place=${x.id} aria-current=${here(x) ? (walking ? 'location' : 'true') : nothing} @click=${(e: MouseEvent) => this.#look(x, e)}
                @pointerenter=${() => light(x)} @pointerleave=${() => light(null)}>
                ${walking && here(x) ? html`<sh-icon name="walk" size="16"></sh-icon>` : nothing}<span class="grow">${x.name}</span><span class="num muted">${fmtArea(x.area)}</span></button>`)}</div>`;
    }

    override render() {
        const {store, settings} = this.editor;
        const levels = [...store.doc.levels].reverse();
        const current = levels.find(l => l.id === store.levelId);
        const lang = language(), d = store.doc, whole = seesWhole(this.editor);
        const built = [d.walls, d.roofs, d.items].some(x => Object.keys(x).length > 0);
        const shown = this.open ? current : levels.find(l => l.id === this.peek);
        const {eye} = this.editor;
        this.#here = eye && placeAt(d, store.levelId, eye.p);
        const fmt = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toLocaleString(lang, {minimumFractionDigits: 2, maximumFractionDigits: 2})} m`;
        const side = this.#right ? 'right' : 'left', folded = getPrefs().levelBarFolded;
        this.toggleAttribute('folded', folded);
        // the arrows are its own, on a walk too
        const grip = html`<button class="mover" data-keys aria-label=${t('ui.level.bar.grip')} data-tip=${t('ui.level.bar.grip.tip')} data-tip-side=${side} @pointerdown=${this.#take} @keydown=${this.#gripKey}
            @dblclick=${() => setPrefs({levelBar: null})}><i></i><i></i><i></i></button>`;
        const held = this.editor.lock, fixed = held === 'all';
        const lock = html`<button class="lock" data-lock=${held} aria-pressed=${held !== 'off'} aria-label="${t('lock.name')}: ${t(`lock.step.${held}`)}" data-tip="${t(`lock.now.${held}`)}  ${shortcutLabel('Ctrl+Shift+L', lang)}" data-tip-side=${side}
                @click=${() => { this.#close(); this.editor.run('building.lock'); }}><sh-icon name=${LOCK_ICONS[held]} size="18"></sh-icon></button>`;
        const away = !settings.showFurniture;
        const furnished = html`<button class="furnished" aria-pressed=${away} aria-label=${t('ui.level.furniture.off')} data-tip=${t('ui.level.furniture.off')} data-tip-side=${side}
                @click=${(e: MouseEvent) => {
                    // on a walk the next space bar is not for the button
                    if (e.detail) (e.currentTarget as HTMLElement).blur();
                    this.editor.set({showFurniture: away});
                }}><sh-icon name="item" size="18"></sh-icon></button>`;
        const {hiddenTech, flow} = settings, has = amounts(store.doc), seen = linesSeen(this.editor, has), slid = this.peek === TECH && !this.open;
        const count = [...has.values()].reduce((n, a) => n + a.lines, 0), waiting = count > 0 && seen === 'none' && flow === 'off';
        const tech = html`<button class="tech ${flow === 'off' ? '' : 'flows'}" aria-pressed=${PRESSED[seen]} aria-label=${waiting ? t('ui.tech.lines.away', {n: count}) : t('ui.tech.lines')} aria-haspopup="true" aria-expanded=${slid}
                @click=${(e: MouseEvent) => this.#pressTech(e)}><sh-icon class="hint" name="chevron-${side}" size="12"></sh-icon><sh-icon name="pipes" size="18"></sh-icon>${waiting ? html`<i class="dot"></i>` : nothing}</button>`;
        if (folded) return html`${grip}<button class="now" aria-expanded="false" aria-label=${t('ui.level.bar.current', {name: current?.name ?? ''})} data-tip=${t('ui.level.bar.unfold')} data-tip-side=${side}
            @click=${(e: MouseEvent) => this.#fold(false, e)}><span>${current?.name}</span><sh-icon name="chevron-down" size="14"></sh-icon></button>${away ? furnished : nothing}${(count && seen !== 'none') || hiddenTech.length || flow !== 'off' || slid ? html`${tech}${slid ? this.#kinds() : nothing}` : nothing}${held === 'off' ? nothing : lock}`;
        return html`${grip}
            <button class="roof" aria-pressed=${settings.showRoof === 'sheer' ? 'mixed' : settings.showRoof} data-tip="${t(`ui.level.roof.now.${settings.showRoof}`)}  ${shortcutLabel('Shift+D', lang)}" data-tip-side=${side} aria-label=${t('ui.level.roof')}
                @click=${() => this.editor.set({showRoof: nextRoof(settings.showRoof)})}>
                <svg viewBox="0 0 36 16"><path class="fill" d="M6 13.500L18 3l12 10.500z"/><path class="a" d="M1.5 13.500h4.500L18 3l12 10.500h4.500"/></svg></button>
            ${fixed ? nothing : html`<button class="add" id="add-above" data-tip=${t('ui.level.above')} data-tip-side=${side} aria-label=${t('ui.level.above')} @click=${() => addLevelHere(this.editor, 'above')}>
                <sh-icon name="plus" size="16"></sh-icon></button>`}
            <div class="levels" role="radiogroup" aria-label=${t('ui.view.levels')}>
            ${levels.map((l, i) => html`
                ${i > 0 && l.elevation < -0.01 && levels[i - 1]!.elevation >= -0.01 ? html`<div class="ground"></div>` : nothing}
                <button class="level" role="radio" data-level=${l.id} aria-checked=${l.id === store.levelId} aria-label="${l.name}, ${fmt(l.elevation)}" aria-haspopup=${l.id === store.levelId ? 'dialog' : nothing} aria-expanded=${l.id === shown?.id}
                    @click=${(e: MouseEvent) => this.#press(l, e)} @contextmenu=${(e: MouseEvent) => this.#menu(l, e)}>${l.id === store.levelId ? html`<sh-icon class="hint" name="chevron-${side}" size="12"></sh-icon>` : nothing}${levelCode(l.name)}</button>
                ${i === levels.length - 1 && l.elevation >= -0.01 ? html`<div class="ground"></div>` : nothing}`)}
            </div>
            ${fixed ? nothing : html`<button class="add" id="add-below" data-tip=${t('ui.level.below')} data-tip-side=${side} aria-label=${t('ui.level.below')} @click=${() => addLevelHere(this.editor, 'below')}>
                <sh-icon name="plus" size="16"></sh-icon></button>`}
            ${built ? html`<button class="walls" data-walls=${settings.wallView} aria-label="${t('ui.view.walls')}: ${t(`ui.view.walls.${settings.wallView}`)}" data-tip="${t(`ui.level.walls.now.${settings.wallView}`)}  ${shortcutLabel('Shift+W', lang)}" data-tip-side=${side}
                @click=${(e: MouseEvent) => {
                    if (e.detail) (e.currentTarget as HTMLElement).blur();
                    this.editor.run('view.walls');
                }}><sh-icon name="walls-${settings.wallView}" size="20"></sh-icon></button>` : nothing}
            ${built || away ? furnished : nothing}
            ${built || count || hiddenTech.length || flow !== 'off' ? tech : nothing}
            ${built ? html`<button class="whole" aria-pressed=${whole} aria-label=${t('ui.view.whole')} data-tip="${t('ui.view.whole')}  ${shortcutLabel('Shift+Home', lang)}" data-tip-side=${side}
                @click=${() => { this.#close(); this.editor.run('view.whole'); }}><sh-icon name="whole" size="20"></sh-icon></button>` : nothing}
            ${levels.length > 1 ? html`<button class="fan" aria-pressed=${settings.levels === 'exploded'} aria-label=${t('ui.level.fan')} data-tip=${t(settings.levels === 'exploded' ? 'ui.level.fan.off' : 'ui.level.fan')} data-tip-side=${side}
                @click=${() => this.editor.fan()}><sh-icon name="layers" size="18"></sh-icon></button>` : nothing}
            ${built || held !== 'off' ? lock : nothing}
            <button class="fold" aria-expanded="true" aria-label=${t('ui.level.bar.fold')} data-tip=${t('ui.level.bar.fold')} data-tip-side=${side} @click=${(e: MouseEvent) => this.#fold(true, e)}><sh-icon name="chevron-up" size="14"></sh-icon></button>
            ${slid ? this.#kinds() : nothing}
            ${shown && (!this.open || fixed) ? html`<div class="card" role="group" aria-label=${t('ui.level.rooms', {name: shown.name})} data-of=${shown.id}>
                <div class="title"><b>${shown.name}</b><span class="num muted">${fmt(shown.elevation)}</span></div>${this.#places(shown)}</div>` : nothing}
            ${this.open && current && !fixed ? html`<div class="pop card" role="dialog" aria-label=${current.name} data-of=${current.id}>
                <input type="text" id="level-name" aria-label=${t('ui.level.rename')} .value=${current.name} @change=${(e: Event) => this.#rename(current, e)}
                    @keydown=${(e: KeyboardEvent) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}>
                ${this.#places(current)}
                <sh-number wide id="level-height" label=${t('ui.level.height')} unit="m" min="1.5" max="6" .value=${current.height}
                    @sh-begin=${() => store.begin(t('ui.level.height'))}
                    @sh-preview=${(e: CustomEvent<number>) => store.preview(d => setLevelHeight(d, current.id, e.detail))}
                    @sh-commit=${(e: CustomEvent<number>) => {
                        if (store.busy) { store.preview(d => setLevelHeight(d, current.id, e.detail)); store.commit(); }
                        else store.update(t('ui.level.height'), d => setLevelHeight(d, current.id, e.detail));
                    }}
                    @sh-cancel=${() => store.cancel()}></sh-number>
                <div class="meta"><span>${t('ui.level.elevation')}</span><span class="num">${fmt(current.elevation)}</span></div>
                <div class="row">
                    <button class="btn outline" @click=${() => addLevelHere(this.editor, 'above')}><sh-icon name="chevron-up" size="16"></sh-icon>${t('ui.level.add')}</button>
                    <button class="btn danger" title=${t('ui.level.delete')} aria-label=${t('ui.level.delete')} style="flex: none" ?disabled=${store.doc.levels.length < 2}
                        @click=${() => { this.#close(); removeLevelHere(this.editor); }}><sh-icon name="trash"></sh-icon></button>
                </div>
            </div>` : nothing}`;
    }
}
customElements.define('sh-level-bar', LevelBar);
declare global { interface HTMLElementTagNameMap { 'sh-level-bar': LevelBar } }
