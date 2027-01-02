// The 2D plan: <sh-plan>. Draws the current level, moves around in it, tells the tools what the pointer does.
import {LitElement, css, html, svg, unsafeCSS} from 'lit';
import type {Editor} from '../app/editor.ts';
import {fmtLength, onLanguage, t} from '../i18n/index.ts';
import {otherEnd, type End} from '../model/commands/index.ts';
import {reachOf} from '../catalog/tech.ts';
import {boundsOf, type Bounds} from '../geom/vec.ts';
import {freeOf} from '../geom/free.ts';
import type {EntityRef, HomeDoc, Id, Pt} from '../model/types.ts';
import type {Hud, MenuAsk, PlanPointer} from '../tools/types.ts';
import {onPictures, picture} from '../io/pictures.ts';
import './loupe.ts';
import './walk-eye.ts';
import {chains, dimensionLine, measureOf, type PlanDimension, type PlanMeasure} from './dimensions.ts';
import type {PlacedChip} from '../tools/chips.ts';
import {covered, overlaySvg, targetAt, type Target} from './overlay.ts';
import {FONT, SCREEN, planCss, washScreen} from './palette.ts';
import {layingDefs} from './patterns.ts';
import {pick, pickAll} from './pick.ts';
import {contentSeen} from './plan-bounds.ts';
import {OVER, UNDER, planScene, shapeOf, type Layer, type PlanNode, type Scene} from './scene.ts';
import {comparing} from '../app/comparing.ts';
import {arrowsSvg, paceOf, PERIOD} from './runs.ts';
import {n, n2} from './svg.ts';
import {dimensionsSvg, textsSvg, type Ruler} from './text.ts';
import {isCalm, onMotion, Pace} from '../app/motion.ts';
import {slideOf} from '../app/mouse3d.ts';
import {WEAK} from '../app/weak.ts';
import {between, extent, fitted, holding, MIN_SCALE, niceStep, panned, shows, toPlan, toScreen, zoomed, type Insets, type Seen, type Viewport} from './viewport.ts';
import './strings.ts';

/** The MIME type that marks a drag from the catalogue. */
export const DRAG_TYPE = 'application/x-sourhouse-item';
const NS = 'http://www.w3.org/2000/svg';
/** what these tools draw stays in the picture */
const DRAWS = new Set(['wall', 'house', 'room', 'zone', 'barrier', 'line', 'terrace']);
/** these work on roofs, whose lines are then all drawn */
const ROOFS = new Set(['roof', 'dormer', 'roofwindow', 'terrace']);
/** the pointer pushes against the edge, pixels: at the very rim or beyond it, not somewhere near it */
const EDGE = 2;
/** what is drawn with the button down ends this far inside, so that its line and its measure stay in sight */
const RIM = 6;
/** once the pointer has rested there this long, ms, the ground comes in at an even pace: metres a second, but no faster than these pixels */
const REST = 300, PACE = 1.5, PACE_PX = 140;
/** the view follows within this time, ms */
const GLIDE = 180;
/** the garden comes into the picture as long as the house stays this large, pixels per metre */
const PLOT_FROM = 35;
/** a finger covers more than the tip of a mouse pointer */
const TOLERANCE = {mouse: 6, pen: 10, touch: 16} as const;

interface Push { frame: number; since: number; at: number; runs: boolean; from: Pt }

export class PlanView extends LitElement {
    static override properties = {editor: {attribute: false}};
    static override styles = [css`
        :host { display: block; position: relative; overflow: hidden; background: var(--sh-canvas); outline: none; user-select: none; -webkit-user-select: none; }
        svg.sheet { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; }
        .grid path { fill: none; shape-rendering: crispEdges; stroke-width: 1px; }
        .grid .minor { stroke: color-mix(in srgb, var(--sh-text) 5%, transparent); }
        .grid .major { stroke: color-mix(in srgb, var(--sh-text) 11%, transparent); }
        .hover path { fill: none; stroke: var(--sh-primary); stroke-width: 1.5px; opacity: .75; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
        .chosen path { fill: var(--sh-primary-soft); fill-rule: evenodd; stroke: var(--sh-primary); stroke-width: 2px; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
        .chosen path.strong { fill: color-mix(in srgb, var(--sh-primary) 45%, transparent); }
        .chosen path.open, .hover path.open { fill: none; stroke-width: 3px; }

        /* the lines of the picture on the floors, its paper not over them; dark: the lines light on dark paper */
        .plan-picture { mix-blend-mode: var(--sh-picture-blend); filter: var(--sh-picture-filter); }
        .overlay text { font: 500 12px var(--sh-font); fill: var(--c); text-anchor: middle; font-variant-numeric: tabular-nums; paint-order: stroke; stroke: var(--sh-surface); stroke-width: 3px; stroke-linejoin: round; }
        .texts.back .chains { opacity: .35; }
        /* the flow view: one layer stands out, everything else is there only to say where */
        .sheet.flows .world.p > g:not(.l-flow), .sheet.flows .texts > g:not([data-key^='line:']) { opacity: .3; }
        .sheet.flows .l-flow .line { stroke-width: 3px; }
        .sheet.flows .l-flow .line-rim { stroke-width: 6px; stroke-opacity: 1; }
        /* what runs: a wider bed, and light marks with a tail that go along it; --run is moved on by the view */
        .world .run, .world .rain, .world .run-bed { fill: none; stroke-linecap: round; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
        .world .run-bed { stroke-width: 6px; }
        .world .run { --len: 11px; stroke: var(--sh-surface); stroke-width: 2.2px; stroke-opacity: .32; stroke-dasharray: var(--len) calc(26px - var(--len)); stroke-dashoffset: calc(var(--len) - var(--run, 0px)); }
        .world .run.fast { stroke-dashoffset: calc(var(--len) - var(--fast, 0px)); }
        .world .run.body { --len: 6px; stroke-opacity: .5; }
        .world .run.head { --len: 1.5px; stroke-width: 3px; stroke-opacity: 1; }
        .world .run.radio { stroke: var(--sh-medium-data); stroke-width: 3px; }
        .world .run.radio.tail, .world .run.radio.body { stroke: none; }
        .world .run.radio.head { stroke-width: 6px; }
        .world .soaked { stroke: var(--sh-medium-water); stroke-opacity: .22; stroke-width: .3px; stroke-linecap: round; stroke-linejoin: round; }
        .world .rain { stroke: var(--sh-medium-water); stroke-width: 2.6px; stroke-opacity: .75; stroke-dasharray: .01px 26px; stroke-dashoffset: calc(-1 * var(--run, 0px) - var(--at, 0px)); }
        .r1 { --at: 11px; } .r2 { --at: 4px; } .r3 { --at: 19px; } .r4 { --at: 8px; } .r5 { --at: 23px; } .r6 { --at: 15px; }
        .sheet.calm .run, .sheet.calm .rain { display: none; }
        .arrows path { fill: var(--sh-surface); stroke: var(--sh-text); stroke-width: 1px; stroke-linejoin: round; }
        .sheet.flows .world .flow-edge.near { fill: var(--sh-primary-soft); stroke: var(--sh-primary); stroke-width: 3px; }
        .sheet.flows .world .line-near { stroke: var(--sh-primary); stroke-opacity: .55; stroke-width: 13px; fill: none; }
        .overlay path { fill: none; }
        .measure .world path { fill: color-mix(in srgb, var(--sh-primary) 28%, transparent); stroke: var(--sh-primary); stroke-width: 1px; vector-effect: non-scaling-stroke; }
        .measure .world path.moves { fill: color-mix(in srgb, var(--sh-primary) 70%, transparent); stroke-width: 2px; }
        .measure .span { stroke: var(--sh-primary); stroke-width: 2px; }
        .measure .arrow { fill: var(--sh-primary); }
        .measure text { font: 500 12px var(--sh-font); text-anchor: middle; font-variant-numeric: tabular-nums; }
        .measure .o-button.hot text { fill: var(--sh-surface); }
        .o-preview, .o-accent, .o-measure { --c: var(--sh-primary); }
        .o-guide { --c: var(--sh-guide); }
        .o-muted { --c: var(--sh-text-muted); }
        .o-danger { --c: var(--sh-danger); }
        .o-line, .dim-line, .dim-tick { stroke: var(--c); stroke-width: 1.5px; stroke-linejoin: round; stroke-linecap: round; }
        .o-line.o-guide, .o-line.o-muted, .dim-line { stroke-width: 1px; }
        .dashed { stroke-dasharray: 5 4; }
        .overlay .o-area { fill: color-mix(in srgb, var(--c) 14%, transparent); stroke: var(--c); stroke-width: 1.5px; }
        .o-dot { fill: var(--c); stroke: var(--sh-surface); stroke-width: 1.5px; }
        .o-ring { fill: var(--sh-surface); stroke: var(--c); stroke-width: 2.5px; }
        .overlay .o-mark { stroke: var(--c); stroke-width: 1.75px; }
        .o-label rect { fill: var(--c); }
        .overlay .o-label text, .overlay .o-button.hot text { fill: var(--sh-surface); stroke: none; }
        .o-button rect { fill: var(--sh-surface); stroke: color-mix(in srgb, var(--c) 45%, transparent); }
        .overlay .o-button text { stroke: none; }
        .o-button.hot rect { fill: var(--c); stroke: var(--c); }
        .o-handle > rect, .o-handle > circle { fill: var(--sh-surface); stroke: var(--c); stroke-width: 1.75px; }
        .o-handle .glyph { stroke: var(--c); stroke-width: 1.4px; stroke-linecap: round; stroke-linejoin: round; }
        .o-handle.hot > rect, .o-handle.hot > circle { fill: var(--c); }
        .overlay .o-handle.hot .glyph, .overlay .o-handle.open .glyph { stroke: var(--sh-surface); }
        .o-handle.open > circle { fill: var(--c); }

        .furniture { position: absolute; left: var(--sh-space-3); bottom: var(--sh-space-3); display: flex; align-items: flex-end; gap: var(--sh-space-3); pointer-events: none; color: var(--sh-text-muted); font-size: var(--sh-font-xs); font-variant-numeric: tabular-nums; }
        .bar { height: 5px; border: 1px solid currentColor; border-top: none; margin-top: 2px; }
        .compass { width: 32px; height: 32px; }
        .compass circle { fill: none; stroke: currentColor; opacity: .5; }
        .compass path { fill: currentColor; }
        .compass text { fill: currentColor; font: 600 8px var(--sh-font); text-anchor: middle; }
    `, unsafeCSS(planCss(SCREEN, 1, true))];
    declare editor: Editor;

    #view: Viewport = {x: -8, y: -6, scale: 60};
    #size = {w: 0, h: 0};
    #shown = false;
    #scene: Scene = {nodes: [], texts: [], dimensions: [], layings: []};
    /** where the texts were written; moving the plan only moves them */
    #written: Viewport | null = null;
    #drawn = new Map<string, {el: SVGGElement; svg: string}>();
    #targets: Target[] = [];
    #hot: string | null = null;
    /** the numbers of the selected thing, whether some wait for the pointer, and where that is */
    #chips: PlacedChip[] = [];
    #waiting = false;
    #near: Pt | null = null;
    /** the numbers of the chains, where they stand in `#written` */
    #numbers: Target[] = [];
    /** the number under the pointer, the one that was pressed, and the one that is being typed */
    #number: string | null = null;
    #taken: string | null = null;
    #typing: {key: string; end: End} | null = null;
    #dirty = new Set<'view' | 'scene' | 'marks' | 'overlay'>();
    #frame = 0;
    #off: (() => void)[] = [];
    #resize = new ResizeObserver(() => this.#measure());
    /** nobody has moved the plan yet: it may still fit itself to what is there */
    #untouched = true;
    #docId = '';
    /** the marks of what runs, moved on slowly as long as there are any */
    #pace = new Pace(WEAK ? 10 : 20, now => this.#run(now));

    // ---- life -----------------------------------------------------------------------------------------------------

    override connectedCallback(): void {
        super.connectedCallback();
        this.tabIndex = -1;
        this.#resize.observe(this);
        window.addEventListener('keydown', this.#onKey);
        window.addEventListener('keyup', this.#onKey);
        this.#off.push(onLanguage(() => { this.requestUpdate(); this.#mark('scene', 'overlay'); }));
        this.#off.push(onPictures(() => this.#mark('scene')));
        this.#off.push(onMotion(() => this.#mark('scene')));
        if (this.hasUpdated) this.#listen();
        // the tools bring it; the plan works without
        void customElements.whenDefined('sh-hud').then(() => this.requestUpdate());
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        this.#resize.disconnect();
        window.removeEventListener('keydown', this.#onKey);
        window.removeEventListener('keyup', this.#onKey);
        for (const f of this.#off.splice(0)) f();
        this.#pace.run(false);
        cancelAnimationFrame(this.#frame);
        cancelAnimationFrame(this.#slide);
        this.#frame = this.#slide = 0;
        this.#stop();
        if (this.#push) cancelAnimationFrame(this.#push.frame);
        this.#push = null;
    }
    protected override firstUpdated(): void {
        const sheet = this.#sheet;
        sheet.addEventListener('wheel', this.#onWheel, {passive: false});
        this.#listen();
        this.#measure();
    }
    #listen(): void {
        const ed = this.editor;
        this.#off.push(
            ed.subscribe(e => {
                if (e === 'overlay') this.#mark('overlay');
                else if (e === 'tool') { this.#leaveHome(); this.#putDown = this.#gaveWay && (!ed.tool || ed.tool.id === 'select'); this.#mark('overlay'); this.#cursor(); this.#paints(); this.#roofsInHand(); }
                else if (e === 'settings') this.#mark('scene', 'overlay', 'view');
                else if (e === 'earth') { if (ed.settings.compare) this.#mark('scene'); this.#mark('overlay'); }
                else if (e === 'camera') this.#camera();
                else if (e === 'cap') this.#byCap();
            }),
            ed.store.subscribe(e => {
                if (e === 'doc' || e === 'level') this.#mark('scene', 'marks', 'overlay');
                else if (e === 'selection' || e === 'hover') {
                    this.#mark('marks');
                    if (e === 'selection') {
                        this.#roofsInHand();
                        if ([...this.#senders].join() !== this.#sendersDrawn) this.#mark('scene');
                        // what is in hand is drawn although it is switched off
                        if (!ed.settings.showFurniture || ed.techAway.length || ed.linesAway.length || ed.settings.flow !== 'off') this.#mark('scene');
                    }
                    // the panel points at one of the selected thing's numbers
                    const line = ed.store.hover?.kind === 'line';
                    if (this.#chips.length || line || this.#onLine) this.#mark('overlay');
                    this.#onLine = line;
                }
                // a drag has ended: the names may look for a better place
                else if (e === 'history') this.#mark('scene');
            }),
        );
        this.#mark('scene', 'marks', 'overlay', 'view');
    }
    get #sheet(): SVGSVGElement {
        return this.renderRoot.querySelector('svg.sheet')!;
    }
    #measure(): void {
        const r = this.getBoundingClientRect();
        // not shown (3D only): nothing is drawn, what changes meanwhile is made up for afterwards
        this.#shown = r.width >= 1 && r.height >= 1;
        this.#paced();
        if (!this.#shown) return;
        if (this.#dirty.size) this.#mark();
        if (r.width === this.#size.w && r.height === this.#size.h) return;
        const old = this.#size;
        this.#size = {w: r.width, h: r.height};
        this.#stop();
        if (this.#untouched || !old.w) return void this.fit();
        // the middle stays the middle, and what was in the picture stays in it
        this.#view = panned(this.#view, (r.width - old.w) / 2, (r.height - old.h) / 2);
        const kept = this.#kept();
        if (kept.length && !shows(this.#view, kept, this.#size)) this.#view = holding(this.#view, kept, this.#size, this.#insets);
        this.#mark('view');
    }

    // ---- drawing --------------------------------------------------------------------------------------------------

    #mark(...what: ('view' | 'scene' | 'marks' | 'overlay')[]): void {
        for (const w of what) this.#dirty.add(w);
        if (!this.#frame && this.hasUpdated && this.#shown) this.#frame = requestAnimationFrame(() => this.#draw());
    }
    /** With a material in hand the floors say what they are made of, at every size, and which one is meant. */
    #painting = false;
    #paints(): void {
        const painting = this.editor.tool?.id === 'paint';
        if (painting === this.#painting) return;
        this.#painting = painting;
        this.#mark('scene', 'marks');
    }
    /** Whose roof lines are wanted: those of the roof in hand, of all of them while a tool works on roofs. */
    get #roofs(): 'all' | ReadonlySet<Id> {
        const {store, tool} = this.editor, {doc} = store;
        if (tool && ROOFS.has(tool.id)) return 'all';
        return new Set(store.selection.flatMap(r => (r.kind === 'roof' ? [r.id] : r.kind === 'dormer' || r.kind === 'dormerWindow' ? [doc.dormers[r.kind === 'dormer' ? r.id : r.id.slice(0, r.id.lastIndexOf(':'))]?.roofId ?? ''] : r.kind === 'roofWindow' ? [doc.roofWindows[r.id]?.roofId ?? ''] : [])));
    }
    /** Of the selected things those that send: how far is on the plan. */
    get #senders(): ReadonlySet<Id> {
        const {selection, doc} = this.editor.store;
        return new Set(selection.flatMap(r => (r.kind === 'item' && doc.items[r.id] && reachOf(doc.items[r.id]!) !== null ? [r.id] : [])));
    }
    #sendersDrawn = '';
    #roofsDrawn = '';
    #roofsInHand(): void {
        const now = this.#roofs, key = now === 'all' ? now : [...now].join();
        if (key === this.#roofsDrawn) return;
        this.#roofsDrawn = key;
        this.#mark('scene');
    }
    /** in the flow view the one thing in hand shows what hangs on it */
    get #asked(): Id | null {
        const [one, more] = this.editor.store.selection;
        return one?.kind === 'item' && !more ? one.id : null;
    }
    get #options() {
        const s = this.editor.settings, {techAway: hiddenTech, linesAway: hiddenLines} = this.editor;
        const keep = this.editor.store.busy ? new Map(this.#scene.texts.map(x => [x.key, x.p])) : undefined;
        return {
            selected: this.#senders, furniture: s.showFurniture, plantNames: s.showPlantNames, ...(s.showTerrain ? {terrain: s.contourStep} : {}), compare: comparing(this.editor), hiddenTech, hiddenLines, flow: s.flow === 'off' ? null : s.flow, asked: s.flow === 'off' ? null : this.#asked, roof: s.showRoof !== false, roofsInHand: this.#roofs, below: true, off: true, floors: s.showFloors || this.#painting, dimensions: s.showDimensions, wash: washScreen, picture: (id: Id) => picture(id)?.url ?? null,
            ...(keep ? {keep} : {}), ...(s.showFurniture && !hiddenTech.length && !hiddenLines.length ? {} : {held: this.editor.inHand}),
        };
    }

    #draw(): void {
        this.#frame = 0;
        const dirty = new Set(this.#dirty), {store} = this.editor;
        this.#dirty.clear();
        if (dirty.has('scene')) {
            this.#sendersDrawn = [...this.#senders].join();
            this.#scene = planScene(store.doc, store.levelId, this.#options);
            this.#patch(this.#scene.nodes);
            this.#sheet.classList.toggle('flows', this.editor.settings.flow !== 'off');
            this.#sheet.classList.toggle('calm', isCalm());
            this.#paced();
            if (this.#docId !== store.doc.id) { this.#docId = store.doc.id; this.#first = !Object.keys(store.doc.walls).length; this.fit(); dirty.add('view'); }
        }
        if (dirty.has('scene') || dirty.has('overlay')) this.#follow(dirty.has('scene'));
        const v = this.#view, root = this.renderRoot;
        if (dirty.has('view')) {
            const m = `translate(${n2(-v.x * v.scale)} ${n2(-v.y * v.scale)}) scale(${v.scale})`;
            for (const g of root.querySelectorAll('.world')) g.setAttribute('transform', m);
            this.#grid();
            this.requestUpdate();
        }
        if (dirty.has('scene') || v.scale !== this.#written?.scale) {
            this.#set('.layings', layingDefs(this.#scene.layings, v.scale, 0.7 / v.scale, SCREEN, this.#painting ? 1 : Math.min(1, Math.max(0, (v.scale - 60) / 30))));
            const chain = dimensionsSvg(this.#scene.dimensions, v);
            this.#numbers = chain.targets;
            this.#set('.texts', `<g class="chains">${chain.svg}</g>` + textsSvg(this.#scene.texts, v, ruler));
            this.#set('.arrows', this.#scene.runs && isCalm() ? arrowsSvg(this.#scene.runs, v) : '');
            this.#written = v;
        }
        const w = this.#written!;
        for (const g of root.querySelectorAll('.texts, .arrows')) g.setAttribute('transform', `translate(${n2((w.x - v.x) * v.scale)} ${n2((w.y - v.y) * v.scale)})`);
        if (dirty.has('marks')) {
            this.#set('.chosen', store.selection.map(r => this.#shape(r)).join(''));
            const h = store.hover;
            this.#set('.hover', h && (this.#painting || (h.kind !== 'room' && h.kind !== 'zone')) && !store.isSelected(h.kind, h.id) ? this.#shape(h) : '');
        }
        if (dirty.has('overlay') || dirty.has('view')) {
            const o = overlaySvg((this.editor.tool?.overlay?.() ?? []).filter(s => s.view !== '3d'), v, this.#hot, {
                size: this.#size, pointer: this.#near, subject: this.editor.tool?.subject?.()?.outline ?? null, before: this.#chips,
            });
            this.#targets = o.targets;
            this.#chips = o.chips;
            this.#waiting = o.waiting;
            // the measures of the thing in hand before those of the house
            root.querySelector('.texts')!.classList.toggle('back', o.chips.length > 0);
            this.#set('.overlay', o.svg);
        }
        if (dirty.has('overlay') || dirty.has('view') || dirty.has('scene')) this.#set('.measure', this.#measureSvg(v));
        // a name that a measure lies on steps back as long as it does
        if (dirty.has('overlay') || dirty.has('scene') || dirty.has('view')) for (const x of this.#scene.texts) {
            const el = root.querySelector<SVGGElement>(`.texts > g[data-key="${CSS.escape(x.key)}"]`);
            if (el) el.style.opacity = this.#targets.length && covered(this.#targets, toScreen(v, x.p), 24, 14) ? '0.12' : '';
        }
    }
    /** Nothing that runs, or nobody who sees it: then the page rests. */
    #paced(): void {
        this.#pace.run(this.#shown && !!this.#scene.runs && !isCalm());
    }
    #run(now: number): void {
        const at = (speed: number): string => `${n2((now * speed) % PERIOD)}px`, {style} = this.#sheet;
        style.setProperty('--run', at(paceOf('garden')));
        style.setProperty('--fast', at(paceOf('power')));
    }
    #shape(r: EntityRef): string {
        const s = shapeOf(this.editor.store.doc, this.editor.store.levelId, r);
        return s ? `<path class="${s.open ? 'open' : r.kind === 'wall' ? 'strong' : ''}" d="${s.d}"/>` : '';
    }
    #set(selector: string, markup: string): void {
        const el = this.renderRoot.querySelector(selector) as (Element & {drawn?: string}) | null;
        if (!el || el.drawn === markup) return;
        el.drawn = markup;
        el.innerHTML = markup;
    }
    /** Only what changed touches the DOM: a dragged chair must not redraw the house. */
    #patch(nodes: readonly PlanNode[]): void {
        const gone = new Set(this.#drawn.keys()), last = new Map<Layer, Element | null>();
        for (const x of nodes) {
            const key = `${x.layer}|${x.key}`;
            let d = this.#drawn.get(key);
            const layer = this.renderRoot.querySelector(`.l-${x.layer}`)!;
            if (!d) this.#drawn.set(key, (d = {el: document.createElementNS(NS, 'g'), svg: ''}));
            gone.delete(key);
            if (d.svg !== x.svg) { redraw(d.el, x.svg); d.svg = x.svg; }
            const before = last.get(x.layer);
            const place = before ? before.nextElementSibling : layer.firstElementChild;
            if (place !== d.el) layer.insertBefore(d.el, place);
            last.set(x.layer, d.el);
        }
        for (const key of gone) { this.#drawn.get(key)!.el.remove(); this.#drawn.delete(key); }
    }
    #grid(): void {
        const v = this.#view, {w, h} = this.#size;
        if (!this.editor.settings.showGrid) return this.#set('.grid', '');
        const minor = niceStep(v.scale, 12), major = niceStep(v.scale, 60);
        const lines = (step: number, skip: number): string => {
            let d = '';
            const over = (k: number): boolean => skip > 0 && Math.abs(k * step / skip - Math.round((k * step) / skip)) < 1e-6;
            for (let k = Math.ceil(v.x / step); (k * step - v.x) * v.scale <= w; k++) if (!over(k)) d += `M${Math.round((k * step - v.x) * v.scale) + 0.5} 0V${Math.ceil(h)}`;
            for (let k = Math.ceil(v.y / step); (k * step - v.y) * v.scale <= h; k++) if (!over(k)) d += `M0 ${Math.round((k * step - v.y) * v.scale) + 0.5}H${Math.ceil(w)}`;
            return d;
        };
        this.#set('.grid', `<path class="minor" d="${lines(minor, major)}"/><path class="major" d="${lines(major, 0)}"/>`);
    }

    override render() {
        const step = niceStep(this.#view.scale, 60), north = this.editor.store.doc.site.north;
        return html`
            <svg class="sheet" role="img" aria-label=${t('plan.label')}
                @pointerdown=${this.#onDown} @pointermove=${this.#onMove} @pointerup=${this.#onUp} @pointercancel=${this.#onCancel}
                @dragenter=${this.#onDrag} @dragover=${this.#onDrag} @drop=${this.#onDrop}
                @pointerleave=${this.#onLeave} @dblclick=${this.#onDouble} @contextmenu=${this.#onMenu}>
                <defs class="layings"></defs>
                <g class="world p">${UNDER.map(l => svg`<g class="l-${l}"></g>`)}</g>
                <g class="grid"></g>
                <g class="world p">${OVER.map(l => svg`<g class="l-${l}"></g>`)}</g>
                <g class="arrows"></g>
                <g class="world hover"></g>
                <g class="world chosen"></g>
                <g class="texts t"></g>
                <g class="measure"></g>
                <g class="overlay"></g>
            </svg>
            ${customElements.get('sh-hud') ? html`<sh-hud .editor=${this.editor} view="2d"></sh-hud>` : ''}
            <sh-loupe .editor=${this.editor}></sh-loupe>
            <sh-walk-eye .editor=${this.editor} .view=${this.#view}></sh-walk-eye>
            <div class="furniture" part="furniture">
                <svg class="compass" viewBox="-16 -16 32 32"><g transform="rotate(${n(north)})"><circle r="9"/><path d="M0 -9L4 6L0 3L-4 6Z"/><text y="-10.5">${t('plan.north')}</text></g></svg>
                <div>${step < 0.01 ? `${n(step * 1000)} mm` : step < 1 ? `${n(step * 100)} cm` : fmtLength(step, 0)}<div class="bar" style="width:${n2(step * this.#view.scale)}px"></div></div>
            </div>`;
    }

    // ---- the numbers of the drawing -------------------------------------------------------------------------------

    /** As the document is now: the drawing may be a frame behind. */
    #dimension(key: string): {x: PlanDimension; m: PlanMeasure} | null {
        const {doc, levelId} = this.editor.store, own = key.startsWith('dimension:') ? doc.dimensions[key.slice(10)] : undefined;
        const x = own ? dimensionLine(own) : chains(doc, levelId).find(q => q.key === key), m = x && measureOf(doc, x);
        return x && m ? {x, m} : null;
    }
    #numberAt(s: Pt, extra: number): Target | null {
        const w = this.#written, v = this.#view, tool = this.editor.tool?.id;
        // whoever draws wants the point, not the number
        if (!w || w.scale !== v.scale || (tool && tool !== 'select') || this.editor.store.busy) return null;
        const hit = targetAt(this.#numbers, {x: s.x + (v.x - w.x) * v.scale, y: s.y + (v.y - w.y) * v.scale}, extra);
        // the chains measure the building
        if (hit && this.editor.locked && (this.editor.lock === 'all' || !hit.id.startsWith('dimension:'))) return null;
        return hit && this.#dimension(hit.id) ? hit : null;
    }
    #type(key: string): void {
        const at = this.#numbers.find(q => q.id === key), dim = this.#dimension(key), first = dim?.m.ends[0], w = this.#written;
        if (!at || !first || !w) return;
        const typing = this.#typing = {key, end: first};
        const {left, top} = this.getBoundingClientRect(), v = this.#view;
        // beyond the line, which with its arrow stays in sight
        const from = at.line ?? at.p, {out} = dim.x;
        const place = {x: left + from.x + (w.x - v.x) * v.scale + out.x * 118, y: top + from.y + (w.y - v.y) * v.scale + out.y * 40};
        const over = (): void => { this.editor.ask(null); };
        this.editor.ask((): Hud | null => {
            const now = this.#dimension(key);
            if (!now) return null;
            const {x, m} = now, level = Math.abs(x.b.x - x.a.x) >= Math.abs(x.b.y - x.a.y);
            const name = (e: End): string => {
                const d = level ? x.b.x - x.a.x : x.b.y - x.a.y, high = (e === 'b') === d > 0;
                return t(`plan.measure.${level ? (high ? 'right' : 'left') : high ? 'down' : 'up'}`);
            };
            const moves = t('plan.measure.moves', {end: name(typing.end)}), more = m.ends.length > 1;
            return {
                fields: [{id: key, label: t('plan.measure'), value: m.value, unit: 'm'}], edit: key, at: place,
                note: `${moves[0]!.toUpperCase()}${moves.slice(1)}${more ? ` · ${t('plan.measure.swap', {end: name(otherEnd(typing.end))})}` : ''}`,
                set: (_id, value) => this.editor.store.update(t('plan.measure.set'), d => m.set(d, value, typing.end)),
                done: over, cancel: over,
                ...(more ? {swap: () => { typing.end = otherEnd(typing.end); }} : {}),
            };
        });
    }
    /** What a number belongs to: both ends light up under the pointer; while it is typed, the one that moves, with an arrow. */
    #measureSvg(v: Viewport): string {
        if (this.#typing && this.editor.hud?.edit !== this.#typing.key) this.#typing = null;
        const key = this.#typing?.key ?? this.#number, now = key ? this.#dimension(key) : null;
        const at = now && this.#numbers.find(q => q.id === key), w = this.#written;
        if (!now || !at || !w) return '';
        const {doc, levelId} = this.editor.store, end = this.#typing?.end;
        const shapes = (['a', 'b'] as const).map(e => now.m.refs(e).map(r => `<path class="${end === e ? 'moves' : ''}" d="${shapeOf(doc, levelId, r)?.d ?? ''}"/>`).join('')).join('');
        let s = `<g class="world" transform="translate(${n2(-v.x * v.scale)} ${n2(-v.y * v.scale)}) scale(${v.scale})">${shapes}</g>`;
        const shift = {x: (w.x - v.x) * v.scale, y: (w.y - v.y) * v.scale};
        const {x} = now, long = Math.hypot(x.b.x - x.a.x, x.b.y - x.a.y) * v.scale, turn = (Math.atan2(x.b.y - x.a.y, x.b.x - x.a.x) * 180) / Math.PI;
        const line = at.line ?? at.p;
        s += `<g transform="translate(${n2(line.x + shift.x)} ${n2(line.y + shift.y)}) rotate(${n2(turn)})"><path class="span" d="M${n2(-long / 2)} 0H${n2(long / 2)}"/>${
            end ? `<path class="arrow" transform="translate(${n2(((end === 'b' ? 1 : -1) * long) / 2)} 0)${end === 'b' ? '' : ' scale(-1)'}" d="M14 0L3 -6V6Z"/>` : ''}</g>`;
        if (!end) s += `<g class="o-button o-accent hot" transform="translate(${n2(at.p.x + shift.x)} ${n2(at.p.y + shift.y)}) rotate(${n2(at.angle)})"><rect x="${n2(-at.rx)}" y="-10" width="${n2(2 * at.rx)}" height="20" rx="4"/><text y="4">${x.text}</text></g>`;
        return s;
    }

    // ---- moving around --------------------------------------------------------------------------------------------

    get viewport(): Readonly<Viewport> {
        return this.#view;
    }
    /** Plan metres → client pixels, for whoever stands something over the plan. */
    clientOf(p: Pt): {x: number; y: number} {
        const r = this.getBoundingClientRect(), s = toScreen(this.#view, p);
        return {x: r.left + s.x, y: r.top + s.y};
    }
    /** The view is moved by hand (or by whoever knows better): from now on it does not fit itself to a resize. */
    setViewport(v: Viewport): void {
        this.#stop();
        this.#before = null;
        this.#leaveHome();
        this.#untouched = false;
        this.#view = v;
        this.#look();
        this.#mark('view');
    }
    /** Moved by a 3D mouse, picture by picture, while the plan is there alone. */
    #slide = 0;
    #byCap(): void {
        if (this.#slide || this.editor.cap?.view !== '2d') return;
        let last = performance.now();
        const step = (): void => {
            this.#slide = 0;
            const {cap} = this.editor, now = performance.now(), dt = Math.min(0.25, (now - last) / 1000), {w, h} = this.#size;
            if (cap?.view !== '2d' || !this.isConnected) return;
            last = now;
            // a glide somewhere is let to its end
            if (this.#shown && !this.#gliding) {
                const s = slideOf(cap.push, cap.moves), px = Math.max(w, h) * dt;
                this.setViewport(zoomed(panned(this.#view, s.x * px, s.y * px), {x: w / 2, y: h / 2}, Math.exp(s.zoom * dt)));
                this.#again();
            }
            this.#slide = requestAnimationFrame(step);
        };
        this.#slide = requestAnimationFrame(step);
    }
    /** Show all of the level, or a piece of empty ground that a house fits on. False when there is nothing to show. */
    fit(): boolean {
        if (!this.#size.w) return false;
        this.#stop();
        const all = this.#best();
        this.#view = all ?? this.#ground;
        this.#untouched = true;
        this.#gaveWay = false;
        this.#sees = 'all';
        this.#ignored.clear();
        this.#mark('view');
        return Boolean(all);
    }
    /** One rule for every layout: the whole plot when the house stays large enough in it, else the house with its chains. */
    #best(max?: number): Viewport | null {
        const c = this.#content();
        if (!c) return null;
        const plot = fitted(c.plot, this.#size, this.#insets, max);
        return plot.scale >= PLOT_FROM ? plot : fitted(c.all, this.#size, this.#insets, max);
    }
    get #ground(): Viewport {
        const {w, h} = this.#size, scale = Math.min(60, Math.max(30, w / 17));
        return {x: -w / 2 / scale, y: -h / 2 / scale, scale};
    }
    /** Free of the edges, the compass at the bottom and the storey bar, wherever it stands. */
    get #insets(): Insets {
        const more = 6 + (this.editor.settings.showDimensions ? 0 : 40), own = this.getBoundingClientRect(), free = freeOf(own, [...this.editor.floating].flatMap(f => f(false)));
        return {left: free.left - own.left + more, top: free.top - own.top + more, right: own.right - free.right + more, bottom: Math.max(38, own.bottom - free.bottom) + more};
    }
    #content(): ReturnType<typeof contentSeen> {
        const {doc, levelId} = this.editor.store, s = this.editor.settings;
        return contentSeen(doc, levelId, s.showDimensions, s.showRoof !== false, s.showFurniture, true, {hiddenTech: this.editor.techAway, hiddenLines: this.editor.linesAway});
    }
    #camera(): void {
        const q = this.editor.cameraRequest, {doc, levelId, selection} = this.editor.store;
        if (!q || !this.#size.w) return;
        const pressed = q.press ? this.#pressedHome : null;
        this.#leaveHome();
        if (q.to === 'fit' || q.to === 'top') {
            const c = q.press && this.#shown ? this.#content() : null, near = this.#best(), all = c && fitted(c.plot, this.#size, this.#insets);
            // the garden is larger than the picture the rule gives
            if (near && all && near.scale > all.scale * 1.01) {
                this.#pressedHome = pressed === 'house' ? 'all' : 'house';
                this.#say(t(`plan.home.${pressed === 'house' ? 'back' : 'more'}`));
                if (pressed === 'house') {
                    this.#untouched = false;
                    this.#look(all);
                    return this.#glide(all);
                }
            }
            this.#untouched = true;
            this.#gaveWay = false;
            this.#sees = 'all';
            this.#glide(this.#best() ?? this.#ground);
            return;
        }
        const pts: Pt[] = [];
        if (q.to === 'room' && q.id) pts.push(...((doc.rooms[q.id] ?? doc.zones[q.id])?.polygon ?? []));
        if (q.to === 'selection') for (const s of selection) pts.push(...pointsOf(doc, levelId, s));
        if (!pts.length) return;
        // a sheet has its own margin
        const m = q.to === 'selection' && selection.every(s => s.kind === 'underlay') ? 16 : 120;
        const view = fitted(pts.map(p => ({p})), this.#size, {left: m, top: m, right: m, bottom: m});
        this.#untouched = false;
        this.#look(view);
        this.#glide(view);
    }

    // ---- the view follows the work --------------------------------------------------------------------------------

    /** how much of the house is in the picture since the view was last moved by hand: that much stays in it */
    #sees: 'all' | 'house' | null = 'all';
    /** the view has made itself smaller for a tool; and that tool has just been put down */
    /** the pointer was on a pipe or a cable: its heights are told */
    #onLine = false;
    #gaveWay = false;
    #putDown = false;
    /** no wall yet: the first house is shown whole */
    #first = true;
    /** the outline that was last looked after */
    #house = '';
    #outline: Bounds | null = null;
    /** the view as it was when the hand came down, and whether it has given way since */
    #before: {doc: HomeDoc; view: Viewport; gaveWay: boolean; moved: boolean} | null = null;
    /** points of what is being drawn that the user has moved out of the picture */
    #ignored = new Set<string>();
    /** what the last press of Home has shown, as long as nothing else has happened */
    #pressedHome: 'house' | 'all' | null = null;
    #gliding: {from: Viewport; to: Viewport; since: number; frame: number} | null = null;

    #leaveHome(): void {
        this.#pressedHome = null;
        this.#say(null);
    }
    #say(hint: string | null): void {
        if (this.editor.viewHint === hint) return;
        this.editor.viewHint = hint;
        this.editor.emit('overlay');
    }
    #look(v = this.#view): void {
        const c = this.#content();
        this.#sees = !c || shows(v, c.all, this.#size) ? 'all' : shows(v, c.house, this.#size) ? 'house' : null;
        this.#ignored = new Set(this.#drawing().filter(p => !shows(v, [{p}], this.#size)).map(keyOf));
    }
    #kept(): Seen[] {
        return this.#sees ? (this.#content()?.[this.#sees] ?? []) : [];
    }
    /** What a tool draws right now. */
    #drawing(): Pt[] {
        const {tool, store} = this.editor;
        if (!store.busy || !tool || !DRAWS.has(tool.id)) return [];
        return (tool.overlay?.() ?? []).flatMap(s => ((s.type === 'line' || s.type === 'area') && s.style === 'accent' ? s.points : []));
    }
    /** A typed length, a moved wall, a storey: what was in the picture stays in it. The view is only ever made smaller, never larger. */
    #follow(changed: boolean): void {
        if (!this.#size.w) return;
        const {store, tool} = this.editor, {levelId} = store, v = this.#gliding?.to ?? this.#view;
        if (store.busy) {
            const at = this.#event && this.#held(this.#event), middle = toPlan(v, {x: this.#size.w / 2, y: this.#size.h / 2});
            // What hangs on the pointer goes where the pointer goes: a corner beside it, and of the others the side they share with it.
            // Else the view would run after the pointer, and the pointer's corner after the view.
            const pts = this.#drawing().filter(p => !this.#ignored.has(keyOf(p))).flatMap(p => {
                const s = toScreen(this.#view, p), nearX = at && Math.abs(s.x - at.x) < 48, nearY = at && Math.abs(s.y - at.y) < 48;
                return nearX && nearY ? [] : [{p: {x: nearX ? middle.x : p.x, y: nearY ? middle.y : p.y}}];
            });
            if (pts.length && !shows(v, pts, this.#size, 4)) {
                this.#giveWay();
                this.#glide(holding(v, pts, this.#size, {left: 56, top: 56, right: 56, bottom: 56}));
            }
            return;
        }
        const before = this.#before;
        if (before?.moved && store.doc === before.doc) {
            // called off: as if nothing had been
            this.#before = null;
            this.#gaveWay = before.gaveWay;
            this.#putDown = false;
            return this.#glide(before.view);
        }
        if (this.#pressed) return;
        this.#before = null;
        const back = this.#putDown;
        this.#putDown = false;
        if (!changed && !back) return;
        const c = this.#content();
        if (!c) return;
        if (this.#first && (!tool || tool.id === 'select') && Object.keys(store.doc.walls).length > 2) {
            this.#first = false;
            // who has chosen the view keeps it, as long as the house is in it
            if (this.#untouched) return this.#home();
        }
        // it gave way for the work; that is done, and nobody has chosen a view since
        if (back && this.#untouched) return this.#home();
        // only the house itself moves the view: a window that adds a row to the chains must not pull the wall from under the hand
        const walls = `${levelId} ${c.house.map(q => keyOf(q.p)).join()}`, same = walls === this.#house;
        this.#house = walls;
        const now = boundsOf(c.house.map(q => q.p))!, was = this.#outline, grown = {x: 0, y: 0};
        this.#outline = now;
        if (was) {
            const more = (lo: number, hi: number): number => (lo > 1e-4 === hi > 1e-4 ? 0 : hi > 1e-4 ? 1 : -1);
            grown.x = more(was.minX - now.minX, now.maxX - was.maxX);
            grown.y = more(was.minY - now.minY, now.maxY - was.maxY);
        }
        const kept = same ? [] : this.#kept();
        if (kept.length && !shows(v, kept, this.#size)) {
            this.#gaveWay = true;
            this.#glide(this.#beside(v, c, grown) ?? holding(v, kept, this.#size, this.#insets));
        }
        else if (this.#sees !== 'all' && shows(v, c.all, this.#size)) this.#sees = 'all';
    }
    /** The house still fits, only not with the chains on every side: moved until those at the side that grew are seen, and not made smaller. */
    #beside(v: Viewport, c: NonNullable<ReturnType<typeof contentSeen>>, grown: Pt): Viewport | null {
        const {w, h} = this.#size, m = 16, room = this.#insets;
        const all = extent(c.all, v.scale), house = extent(c.house, v.scale), x = v.x * v.scale, y = v.y * v.scale;
        const along = (lo: number, hi: number, inLo: number, inHi: number, from: number, size: number, a: number, b: number, way: number): number | null => {
            if (inHi - inLo > size - 2 * m) return null;
            const left = lo - from - a, right = hi - from - size + b;
            // it fits as a whole, or it does not and one side has to do
            const want = hi - lo <= size - a - b ? (left < 0 ? left : right > 0 ? right : 0) : way > 0 ? Math.max(0, right) : way < 0 ? Math.min(0, left) : 0;
            return Math.min(inLo - from - m, Math.max(inHi - from - size + m, want));
        };
        const dx = along(all.minX, all.maxX, house.minX, house.maxX, x, w, room.left, room.right, grown.x);
        const dy = along(all.minY, all.maxY, house.minY, house.maxY, y, h, room.top, room.bottom, grown.y);
        return dx === null || dy === null ? null : panned(v, -dx, -dy);
    }
    /** The view is about to change for what the hand does. */
    #giveWay(): void {
        if (this.#before) this.#before.moved = true;
        this.#gaveWay = true;
    }
    #home(): void {
        let to = this.#best(90);
        const {doc, levelId, selection} = this.editor.store;
        // what has just been made stays in the picture too
        const made = selection.flatMap(r => pointsOf(doc, levelId, r)).map(p => ({p}));
        if (to && made.length && !shows(to, made, this.#size)) to = holding(to, [...(this.#content()?.all ?? []), ...made], this.#size, this.#insets);
        this.#gaveWay = false;
        this.#sees = 'all';
        if (to) this.#glide(to);
    }
    #glide(to: Viewport): void {
        const from = this.#view;
        const far = Math.max(Math.abs(from.x - to.x), Math.abs(from.y - to.y)) * to.scale + Math.abs(from.scale / to.scale - 1) * 1000;
        if (far < 0.5) return this.#stop();
        if (matchMedia('(prefers-reduced-motion: reduce)').matches || !this.#shown) {
            this.#stop();
            this.#view = to;
            return this.#mark('view');
        }
        if (this.#gliding) cancelAnimationFrame(this.#gliding.frame);
        const g = this.#gliding = {from, to, since: performance.now(), frame: 0};
        const step = (): void => {
            const k = Math.min(1, (performance.now() - g.since) / GLIDE);
            this.#view = k < 1 ? between(from, to, 1 - (1 - k) ** 3) : to;
            this.#mark('view');
            if (k < 1) g.frame = requestAnimationFrame(step);
            else {
                this.#gliding = null;
                this.#again();
            }
        };
        g.frame = requestAnimationFrame(step);
    }
    #stop(): void {
        if (this.#gliding) cancelAnimationFrame(this.#gliding.frame);
        this.#gliding = null;
    }
    /** The plan has moved under the pointer: the tool hears where it is now. */
    #event: PointerEvent | null = null;
    #again(): void {
        if (this.#event && this.editor.store.busy && (this.#pressed || this.#inside)) this.editor.pointer('move', this.#pointer(this.#event, 'move'));
    }

    /** While something is dragged or drawn and the pointer leans on the edge, more ground comes in there, slowly and evenly; the other side stays. */
    #push: Push | null = null;
    /** what was taken at the edge is not pushed by that */
    #begun = false;
    /** to which side the pointer leans on the edge */
    #edge(): Pt {
        if (!this.#event) return {x: 0, y: 0};
        const {x, y} = this.#at(this.#event), {w, h} = this.#size;
        const side = (v: number, size: number): number => (v < EDGE ? -1 : v >= size - EDGE ? 1 : 0);
        return {x: side(x, w), y: side(y, h)};
    }
    #pushes(): boolean {
        const {x, y} = this.#edge();
        if (!x && !y) { this.#begun = false; return false; }
        if (!this.editor.store.busy || this.#begun) return false;
        // a number is being typed, or has been: that is what holds now, not the pointer
        if (this.editor.hud?.fields.some(f => f.fixed) || this.renderRoot.querySelector('sh-hud')?.shadowRoot?.querySelector('input')) return false;
        return this.#pressed || (this.#inside && this.#drawing().length > 0);
    }
    #atEdge(): void {
        const now = performance.now(), here = this.#event ? this.#at(this.#event) : {x: 0, y: 0};
        if (this.#push) {
            // on the way to the other view or the toolbar one passes the edge too: it begins where the pointer comes to rest
            if (!this.#push.runs && Math.hypot(here.x - this.#push.from.x, here.y - this.#push.from.y) > 6) { this.#push.since = now; this.#push.from = here; }
            return;
        }
        if (!this.#pushes()) return;
        const push: Push = {frame: 0, since: now, at: now, runs: false, from: here};
        this.#push = push;
        const step = (): void => {
            if (!this.#pushes()) { this.#push = null; return; }
            const t0 = performance.now(), dt = Math.min(0.05, (t0 - push.at) / 1000);
            push.at = t0;
            if (t0 - push.since > REST) {
                push.runs = true;
                const side = this.#edge(), v = this.#view, {w, h} = this.#size, held = this.#held(this.#event!);
                const go = Math.min(PACE, PACE_PX / v.scale) * dt;
                // how far the pointer is from the side that stays: from that the scale at which it stands on ground `go` further out
                const far = side.x && side.y ? Math.max(w, h) : side.x ? w : h, scale = 1 / (1 / v.scale + go / far);
                this.#stop();
                this.#giveWay();
                this.#view = this.#sees && scale > MIN_SCALE * 4 ? zoomed(v, {x: side.x < 0 ? w : side.x > 0 ? 0 : held.x, y: side.y < 0 ? h : side.y > 0 ? 0 : held.y}, scale / v.scale)
                    : panned(v, -side.x * go * v.scale, -side.y * go * v.scale);
                this.#mark('view');
                this.#again();
            }
            push.frame = requestAnimationFrame(step);
        };
        push.frame = requestAnimationFrame(step);
    }

    // ---- pointer --------------------------------------------------------------------------------------------------

    #space = false;
    #inside = false;
    /** `press`: where nothing can be taken the plan is what one pulls at; without a pull it was a click */
    #pan: {id: number; x: number; y: number; moved: boolean; press?: PointerEvent} | null = null;
    /** fingers on the glass, client positions */
    #touches = new Map<number, Pt>();
    #pinch = false;
    /** a finger that may still become a pinch: the tool hears of it a moment later */
    #pending: {e: PointerEvent; timer: number} | null = null;
    #pressed = false;
    #wheel = {at: 0, mouse: true};

    #at(e: {clientX: number; clientY: number}): Pt {
        const r = this.getBoundingClientRect();
        return {x: e.clientX - r.left, y: e.clientY - r.top};
    }
    /** Where the pointer holds what it drags: it may leave the plan, the thing does not. */
    #held(e: {clientX: number; clientY: number}): Pt {
        const s = this.#at(e), {w, h} = this.#size;
        if (!this.#pressed || this.#begun || !this.editor.store.busy) return s;
        return {x: Math.max(RIM, Math.min(w - RIM, s.x)), y: Math.max(RIM, Math.min(h - RIM, s.y))};
    }
    #pointer(e: MouseEvent, type: 'down' | 'move' | 'up' | 'doubleClick'): PlanPointer {
        const s = this.#at(e), p = toPlan(this.#view, this.#held(e)), {store} = this.editor;
        const kind = ((e as PointerEvent).pointerType || 'mouse') as keyof typeof TOLERANCE;
        // while something is dragged, the handle under the pointer is the one that was taken
        this.#near = s;
        if (this.#waiting && !this.#pressed) this.#mark('overlay');
        const target = this.#pressed && type === 'move' ? null : targetAt(this.#targets, s, kind === 'touch' ? 10 : 0);
        const hot = this.#pressed && type !== 'down' ? this.#hot : (target?.id ?? null);
        if (hot !== this.#hot) { this.#hot = hot; this.#mark('overlay'); }
        const number = target || this.#pressed ? null : this.#numberAt(s, kind === 'touch' ? 10 : 0);
        if ((number?.id ?? null) !== this.#number) { this.#number = number?.id ?? null; this.#mark('overlay'); }
        this.#cursorOf(target ?? number);
        const o = {
            tolerance: (TOLERANCE[kind] ?? 6) / this.#view.scale, furniture: this.editor.settings.showFurniture, hiddenTech: this.editor.techAway, hiddenLines: this.editor.linesAway, terrain: !!this.editor.terrainShown,
            roof: this.editor.settings.showRoof !== false, roofsInHand: this.#roofs, selection: store.selection,
        };
        const top = pick(store.doc, store.levelId, p, o);
        // everything lies open on a plan: what is locked lets the pointer through to what stands below its lines
        const held = this.editor.held(top) ? top : null, free = () => pickAll(store.doc, store.levelId, p, o).filter(r => !this.editor.held(r));
        return {
            p, handle: hot ?? this.#number, view: '2d', pxPerM: this.#view.scale, clientX: e.clientX, clientY: e.clientY,
            shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey, button: e.button, ...((e as Partial<PointerEvent>).pointerType === 'touch' ? {touch: true} : {}),
            hit: held ? free()[0] ?? null : top, held, under: free,
        };
    }
    #send(type: 'down' | 'move' | 'up' | 'doubleClick', e: MouseEvent): void {
        const q = this.#pointer(e, type);
        // a press on a number of the drawing is the plan's own business
        if (type === 'down' && e.button === 0 && this.#number) this.#taken = this.#number;
        if (this.#taken || (type === 'doubleClick' && this.#number)) {
            this.editor.lastPointer = q;
            if (type === 'up') {
                if (this.#taken === this.#number) this.#type(this.#taken!);
                this.#taken = null;
            }
            return;
        }
        this.#event = e as PointerEvent;
        if (type === 'down') {
            this.#leaveHome();
            this.#pressed = true;
            const {x, y} = this.#edge();
            this.#begun = x !== 0 || y !== 0;
            if (!this.editor.store.busy) this.#before = {doc: this.editor.store.doc, view: this.#gliding?.to ?? this.#view, gaveWay: this.#gaveWay, moved: false};
        }
        if (type === 'up') { this.#pressed = false; this.#mark('scene'); }
        const tool = this.editor.tool?.id;
        if (type === 'move' && !this.#pressed && (!tool || tool === 'select')) this.editor.store.setHover(q.handle ? null : q.hit);
        // a name there was no room for is said by the pointer
        const over = q.hit ?? q.held, room = type === 'move' && !this.#pressed && !q.handle && over?.kind === 'room' ? over.id : '';
        const name = room ? this.renderRoot.querySelector<SVGGElement>(`.texts > g[data-key="room:${CSS.escape(room)}"]`)?.dataset['cut'] ?? '' : '';
        if (this.title !== name) this.title = name;
        this.editor.pointer(type, q);
        this.#atEdge();
    }
    #flush(): void {
        if (!this.#pending) return;
        clearTimeout(this.#pending.timer);
        const {e} = this.#pending;
        this.#pending = null;
        this.#send('down', e);
    }

    /** Everything is locked, and nothing else is in hand either. */
    get #onlyLooks(): boolean {
        return this.editor.lock === 'all' && (this.editor.tool?.id ?? 'select') === 'select';
    }

    #onDown = (e: PointerEvent): void => {
        this.focus({preventScroll: true});
        this.#sheet.setPointerCapture(e.pointerId);
        if (e.pointerType === 'touch') {
            this.#touches.set(e.pointerId, this.#at(e));
            if (this.#touches.size === 2) {
                this.#pan = null;
                if (this.#pending) { clearTimeout(this.#pending.timer); this.#pending = null; }
                else if (this.#pressed) { this.#pressed = false; this.editor.cancel(); }
                this.#pinch = true;
            } else if (this.#touches.size === 1 && !this.#pinch && this.#onlyLooks) this.#pan = {id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, press: e};
            else if (this.#touches.size === 1 && !this.#pinch) this.#pending = {e, timer: window.setTimeout(() => this.#flush(), 110)};
            return;
        }
        if (e.button === 1 || e.button === 2 || (e.button === 0 && this.#space)) {
            if (e.button !== 2) e.preventDefault();
            this.#pan = {id: e.pointerId, x: e.clientX, y: e.clientY, moved: false};
            this.#cursor();
            return;
        }
        if (e.button === 0 && this.#onlyLooks) this.#pan = {id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, press: e};
        else if (e.button === 0) this.#send('down', e);
    };
    #onMove = (e: PointerEvent): void => {
        this.#inside = true;
        if (e.pointerType === 'touch') {
            const old = this.#touches.get(e.pointerId);
            if (!old) return;
            const now = this.#at(e);
            if (this.#pinch) {
                const other = [...this.#touches].find(([id]) => id !== e.pointerId)?.[1];
                this.#touches.set(e.pointerId, now);
                if (!other) return;
                const d0 = Math.hypot(old.x - other.x, old.y - other.y), d1 = Math.hypot(now.x - other.x, now.y - other.y);
                const m0 = {x: (old.x + other.x) / 2, y: (old.y + other.y) / 2}, m1 = {x: (now.x + other.x) / 2, y: (now.y + other.y) / 2};
                this.setViewport(zoomed(panned(this.#view, m1.x - m0.x, m1.y - m0.y), m1, d0 > 10 ? d1 / d0 : 1));
                return;
            }
            if (this.#pending) {
                const s = this.#at(this.#pending.e);
                if (Math.hypot(now.x - s.x, now.y - s.y) < 6) return;
                this.#flush();
            }
            this.#touches.set(e.pointerId, now);
        }
        if (this.#pan?.id === e.pointerId) {
            const dx = e.clientX - this.#pan.x, dy = e.clientY - this.#pan.y;
            if (!this.#pan.moved && Math.hypot(dx, dy) < (e.pointerType === 'touch' ? 8 : 3)) return;
            this.#pan = {id: e.pointerId, x: e.clientX, y: e.clientY, moved: true};
            this.#cursor();
            this.setViewport(panned(this.#view, dx, dy));
            return;
        }
        this.#send('move', e);
    };
    #onUp = (e: PointerEvent): void => {
        if (e.pointerType === 'touch') {
            this.#touches.delete(e.pointerId);
            if (this.#pinch) {
                if (!this.#touches.size) this.#pinch = false;
                return;
            }
            this.#flush();
        }
        if (this.#pan?.id === e.pointerId) {
            const {moved, press} = this.#pan;
            this.#pan = null;
            this.#cursor();
            if (moved) return;
            if (press) {
                this.#send('down', press);
                this.#send('up', e);
            } else if (e.button === 2) this.#askMenu(e);
            return;
        }
        if (this.#pressed || this.#taken) this.#send('up', e);
    };
    #onCancel = (e: PointerEvent): void => {
        this.#touches.delete(e.pointerId);
        if (!this.#touches.size) this.#pinch = false;
        if (this.#pending) { clearTimeout(this.#pending.timer); this.#pending = null; }
        this.#pan = null;
        this.#taken = null;
        if (this.#pressed) { this.#pressed = false; this.editor.cancel(); }
    };
    #onLeave = (): void => {
        this.#inside = false;
        if (this.#pressed) return;
        this.editor.store.setHover(null);
        this.#near = null;
        if (this.#hot || this.#number || this.#waiting) { this.#hot = this.#number = null; this.#mark('overlay'); }
    };
    #onDouble = (e: MouseEvent): void => this.#send('doubleClick', e);
    /**
     * Something of the catalogue is dragged in: whoever starts the drag chooses the tool that places it and marks the
     * drag with DRAG_TYPE. The tool then sees the pointer move and, at the drop, a click.
     */
    #onDrag = (e: DragEvent): void => {
        if (!e.dataTransfer?.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        if (e.type === 'dragover') this.#send('move', e);
    };
    #onDrop = (e: DragEvent): void => {
        if (!e.dataTransfer?.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        this.#send('down', e);
        this.#send('up', e);
    };
    /** The browser's own menu never comes here. Ours waits for the button to be let go: only then it was no drag, and the systems disagree on when they ask. */
    #onMenu = (e: MouseEvent): void => e.preventDefault();
    #askMenu(e: PointerEvent): void {
        const pointer = this.#pointer(e, 'up');
        this.dispatchEvent(new CustomEvent<MenuAsk>('sh-menu', {detail: {pointer, own: this.#hot !== null}, bubbles: true, composed: true}));
    }
    /** What is at a place of the screen, as in the 3D view. */
    at(e: MouseEvent): PlanPointer {
        return this.#pointer(e, 'move');
    }
    /** Where these things are on the screen, client pixels; null when they are not in the picture. */
    placeOf(refs: readonly EntityRef[]): Pt | null {
        const box = boundsOf(refs.flatMap(r => pointsOf(this.editor.store.doc, this.editor.store.levelId, r)));
        if (!box || !this.#shown) return null;
        const p = toScreen(this.#view, {x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2}), r = this.getBoundingClientRect();
        return p.x < 0 || p.y < 0 || p.x > r.width || p.y > r.height ? null : {x: r.left + p.x, y: r.top + p.y};
    }

    #onWheel = (e: WheelEvent): void => {
        e.preventDefault();
        const at = this.#at(e);
        if (e.ctrlKey || e.metaKey) return this.setViewport(zoomed(this.#view, at, Math.exp(-e.deltaY * (Math.abs(e.deltaY) >= 50 ? 0.002 : 0.01))));
        // A trackpad scrolls in small, uneven steps and in both directions; a wheel in notches. Decided once per gesture.
        if (e.timeStamp - this.#wheel.at > 200) {
            const notch = (e as WheelEvent & {wheelDeltaY?: number}).wheelDeltaY ?? 0;
            this.#wheel.mouse = e.deltaMode !== 0 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 50 && (notch === 0 || notch % 120 === 0));
        }
        this.#wheel.at = e.timeStamp;
        if (!this.#wheel.mouse) return this.setViewport(panned(this.#view, -e.deltaX, -e.deltaY));
        if (e.shiftKey) return this.setViewport(panned(this.#view, -(e.deltaX || e.deltaY), 0));
        const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
        this.setViewport(zoomed(this.#view, at, Math.exp(-Math.max(-240, Math.min(240, dy)) * 0.0018)));
    };
    #onKey = (e: KeyboardEvent): void => {
        if (e.code !== 'Space') return;
        const el = e.composedPath()[0];
        if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable)) return;
        const on = e.type === 'keydown' && (this.#inside || this.#space);
        if (on) e.preventDefault();
        if (on !== this.#space) { this.#space = on; this.#cursor(); }
    };
    #cursorOf(target: Target | null): void {
        const c = this.#pan && !(this.#pan.press && !this.#pan.moved) ? 'grabbing' : this.#space ? 'grab' : (target?.cursor ?? (this.#pressed ? this.style.cursor : this.editor.tool?.cursor) ?? 'default');
        if (this.style.cursor !== c) this.style.cursor = c;
    }
    #cursor(): void {
        this.#cursorOf(this.#targets.find(x => x.id === this.#hot) ?? null);
    }
}

/** A picture that only moves or fades keeps its element: a new one would be decoded again, at every step of a drag. */
function redraw(g: SVGGElement, svg: string): void {
    const old = g.querySelector('image');
    g.innerHTML = svg;
    const now = old && g.querySelector('image');
    if (!old || !now || old.getAttribute('href') !== now.getAttribute('href')) return;
    for (const a of now.attributes) old.setAttribute(a.name, a.value);
    now.replaceWith(old);
}

const widths = new Map<string, number>();
let pen: CanvasRenderingContext2D | null = null;
/** Names are broken and cut by the width they really have here. */
const ruler: Ruler = (text, bold) => {
    const key = `${bold} ${text}`;
    let w = widths.get(key);
    if (w === undefined) {
        pen ??= document.createElement('canvas').getContext('2d')!;
        pen.font = `${bold ? '600 ' : ''}100px ${FONT}`;
        widths.set(key, (w = pen.measureText(text).width / 100));
    }
    return w;
};
const keyOf = (p: Pt): string => `${p.x.toFixed(4)} ${p.y.toFixed(4)}`;

function pointsOf(doc: HomeDoc, levelId: Id, r: EntityRef): Pt[] {
    const d = shapeOf(doc, levelId, r)?.d ?? '';
    return [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map(m => ({x: Number(m[1]), y: Number(m[2])}));
}
customElements.define('sh-plan', PlanView);
declare global { interface HTMLElementTagNameMap { 'sh-plan': PlanView } }
