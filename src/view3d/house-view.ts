// The 3D view: brings scene, light, camera, tools and overlay together. Draws only when something has changed.
import {LitElement, css, html, nothing, render, svg} from 'lit';
import {Box3, Color, LinearSRGBColorSpace, Matrix4, Plane, type Material, type Mesh, type PerspectiveCamera, type Ray, Vector3} from 'three';
import type {Editor, EditorEvent, Settings} from '../app/editor.ts';
import {isCalm, onMotion, Pace} from '../app/motion.ts';
import {driveOf, stepsOf} from '../app/mouse3d.ts';
import {itemType} from '../catalog/index.ts';
import {MEDIA, categoryOf, signOf} from '../catalog/tech.ts';
import {archOf} from '../geom/lines.ts';
import {DEG, pointInPolygon} from '../geom/vec.ts';
import {onLanguage, t} from '../i18n/index.ts';
import {levelOf} from '../model/doc.ts';
import type {EntityRef, HomeDoc, Id, LineMedium, Pt} from '../model/types.ts';
import type {HouseModel, Part} from '../build/types.ts';
import type {StoreEvent} from '../model/store.ts';
import type {MenuAsk, OverlayShape, PlanPointer} from '../tools/types.ts';
import {DRAG_TYPE} from '../plan2d/plan-view.ts';
import {Cinema} from './cinema.ts';
import {cornersOf, CameraRig, type Pose} from './camera.ts';
import {groundAt, groundUnderRay} from '../geom/terrain.ts';
import {drape, drapeOf, type Drape} from './drape.ts';
import {groundRoofs} from '../geom/ground-roofs.ts';
import {groundHoles} from '../geom/outside.ts';
import {roofLinesOn} from '../geom/roof-lines.ts';
import {WindowLight} from './daylight.ts';
import {onPictures} from '../io/pictures.ts';
import {CompareView} from './compare.ts';
import {FLOW_LAYER, FlowLines} from './flow.ts';
import {Moving} from './moving.ts';
import {flowOf, neighboursOf} from '../geom/flow.ts';
import {FloorPictures} from './floor-pictures.ts';
import {Lamps} from './lamps.ts';
import {ContactShade} from './contact.ts';
import {Mirrors} from './mirrors.ts';
import {MaterialLibrary} from './materials.ts';
import type {PlacedChip} from '../tools/chips.ts';
import {drawOverlay, Projector, targetAt, type Target} from './overlay.ts';
import {HouseScene, isHouse, type Hit} from './scene.ts';
import {freePart, overviewOf} from './overview.ts';
import {Picture, type PictureOptions} from './picture.ts';
import {halton, Stage} from './stage.ts';
import './strings.ts';
import {Telly} from './telly.ts';
import {Walker} from './walk.ts';
import {Warming} from './warm.ts';
import {WEAK} from '../app/weak.ts';

type Mode = 'none' | 'tool' | 'maybe' | 'turn' | 'pan' | 'touch' | 'look';
interface Press { id: number; x: number; y: number; button: number; pointer: PlanPointer }

/** From where a picture is taken: somebody's eyes, or the whole house from one direction. Angles in radians, as the camera has them. */
export type Shot = {eye: [x: number, y: number, z: number]; yaw: number; pitch: number; fov: number} | {yaw: number; pitch: number};

const UP = new Vector3(0, 1, 0);
/** white on a screen or a cloth, beside the white of a wall by day */
const WHITE = 0.85;
/** how many frames the picture at rest is made of; the first, live one counts for several so that nothing jumps */
/** so long nothing has to move before the picture is refined (ms) */
const REST = 140;
/** what may be used of a frame before the rest waits for the next one (ms) */
const FRAME = 12;
/** pictures that take longer are too slow to follow a hand (ms) */
const SLOW = 42;
/** the storeys fanned out are looked at from the side: from above the upper one hides the gap */
const FANNED = -0.36;
const REFINE = {low: 0, medium: 24, high: 64}, HEAD = 6;
const SKY_SHARE = 0.4;
/** to a room and from one to the next (ms) */
const TRAVEL = 700;
/** how far the house goes to the colour of the paper in a flow view */
const PALE = 0.62;
/** this near (px) a line of the roof is meant; what is small keeps a click on itself */
const ROOF_LINE = 6, KEEPS = new Set(['item', 'opening', 'dormer', 'dormerWindow', 'roofWindow']);
/** what a roof takes with it when it goes up with the storey under it */
const ON_LID: ReadonlySet<EntityRef['kind']> = new Set(['roof', 'dormer', 'dormerWindow', 'roofWindow']);

export class HouseView extends LitElement {
    static override properties = {editor: {attribute: false}};
    static override styles = css`
        :host { display: block; position: relative; overflow: hidden; touch-action: none; user-select: none; outline: none; background: var(--sh-canvas); }
        canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
        svg.overlay { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
        .compass { position: absolute; left: var(--sh-space-4); bottom: var(--sh-space-4); width: 64px; height: 64px; cursor: pointer; }
        .compass .disc { fill: var(--sh-surface); opacity: 0.82; }
        .compass .side circle, .compass .top { fill: transparent; }
        .compass .side:hover circle { fill: var(--sh-primary-soft); }
        .compass .top:hover { fill: var(--sh-primary-soft); }
        .compass text { fill: var(--sh-text-muted); font: 500 11px var(--sh-font); text-anchor: middle; dominant-baseline: central; }
        .compass .north text { fill: var(--sh-text); font-weight: 700; }
        .compass .side:hover text { fill: var(--sh-primary); }
        .compass .needle { fill: var(--sh-danger); }
        .compass .tail { fill: var(--sh-border-strong); }
        sh-sun { position: absolute; left: calc(var(--sh-space-4) + 64px + var(--sh-space-2)); bottom: calc(var(--sh-space-4) + 12px); }
        .feet { position: absolute; display: flex; gap: var(--sh-space-2); left: calc(var(--sh-space-4) + 64px + 40px + 2 * var(--sh-space-2)); bottom: calc(var(--sh-space-4) + 12px); }
        @media (max-width: 720px) {
            .feet { flex-direction: column-reverse; }
        }
        .walk, .home { height: 40px; min-width: 40px; box-sizing: border-box;
            display: inline-flex; align-items: center; justify-content: center; gap: var(--sh-space-2); border-radius: var(--sh-radius-full); cursor: pointer; outline: none;
            background: var(--sh-surface); color: var(--sh-text); border: 1px solid var(--sh-border); box-shadow: var(--sh-shadow-1); font: 500 var(--sh-font-sm) var(--sh-font); white-space: nowrap; }
        .walk:hover, .home:hover { background: linear-gradient(var(--sh-primary-soft), var(--sh-primary-soft)) var(--sh-surface); color: var(--sh-primary-text); }
        .home { width: 40px; }
        .walk:focus-visible, .home:focus-visible { box-shadow: var(--sh-focus); }
        .walk[aria-pressed='true'], .walk[aria-pressed='true']:hover { padding: 0 var(--sh-space-4) 0 var(--sh-space-3); background: var(--sh-primary-fill); border-color: var(--sh-primary-fill); color: var(--sh-on-primary); }
        .line, .dim { fill: none; stroke-width: 1.5px; stroke-linejoin: round; stroke-linecap: round; stroke: var(--c); }
        .line.dash { stroke-dasharray: 5 4; }
        .line.accent, .line.preview { stroke-width: 2px; }
        .dim { stroke-width: 1px; }
        .dim.help { opacity: 0.5; }
        .dim.tick { stroke-width: 1.5px; }
        .area { fill: var(--c); fill-opacity: 0.16; fill-rule: evenodd; stroke: none; }
        .mark { fill: var(--sh-surface); stroke: var(--c); stroke-width: 2px; }
        .mark.open { fill: none; }
        .label rect { fill: var(--sh-surface); stroke: var(--sh-border); }
        .label text { fill: var(--sh-text); font: 500 var(--sh-font-sm) var(--sh-font); font-variant-numeric: tabular-nums; text-anchor: middle; dominant-baseline: central; }
        .label.button rect { stroke: var(--c); }
        .label.button text { fill: var(--c); }
        .label.hot rect { fill: var(--sh-primary-fill); stroke: var(--sh-primary-fill); }
        .label.hot text { fill: var(--sh-on-primary); }
        .handle > rect, .handle > circle { fill: var(--sh-surface); stroke: var(--c); stroke-width: 1.5px; filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.25)); }
        .handle .ink { fill: none; stroke: var(--c); stroke-width: 1.5px; stroke-linecap: round; stroke-linejoin: round; }
        .handle.hot > rect, .handle.hot > circle { fill: var(--sh-primary-fill); stroke: var(--sh-primary-fill); }
        .handle.open > circle { fill: var(--c); }
        .handle.hot .ink, .handle.open .ink { stroke: var(--sh-on-primary); }
        .preview, .accent, .measure, .handle { --c: var(--sh-primary); }
        .guide { --c: var(--sh-guide); }
        .muted { --c: var(--sh-text-muted); }
        .danger { --c: var(--sh-danger); }
    `;
    declare editor: Editor;

    rig = new CameraRig();
    #stage: Stage | null = null;
    #picture: Picture | null = null;
    #house: HouseScene | null = null;
    #materials: MaterialLibrary | null = null;
    #lamps: Lamps | null = null;
    #windows: WindowLight | null = null;
    #mirrors = new Mirrors();
    #contact = new ContactShade();
    #pictures: FloorPictures | null = null;
    #cinema = new Cinema();
    #telly: Telly | null = null;
    #walker: Walker | null = null;
    /** the layout from which one went for a walk, when it had no 3D view */
    #planned: Settings['layout'] | null = null;
    #offs: (() => void)[] = [];
    #frame = 0;
    #last = 0;
    #width = 0;
    #height = 0;
    /** nobody has moved the camera yet: it keeps the whole house in view by itself */
    #untouched = true;
    #levels: Settings['levels'] = 'current';
    #housed = false;
    #framed = '';
    #docId = '';
    /** the house was changed on another device, or in another window, since it was opened */
    #elsewhere = false;
    #levelElevation = 0;
    #lightStale = true;
    #mode: Mode = 'none';
    #press: Press | null = null;
    #touches = new Map<number, {x: number; y: number}>();
    #move: PointerEvent | null = null;
    #targets: Target[] = [];
    #hot: string | null = null;
    /** the numbers of the selected thing as they stand, and the pointer they come to */
    #chips: PlacedChip[] = [];
    #near: {x: number; y: number} | null = null;
    /** where one would walk to */
    #ring: Vector3 | null = null;
    #space = false;
    #wheel = {t: 0, at: new Vector3()};
    #touch = false;
    /** the picture on the screen no longer shows the scene as it is */
    #stale = true;
    #warming: Warming | null = null;
    #refined = 0;
    /** when the picture was last another one */
    #stirred = 0;
    #restTimer: ReturnType<typeof setTimeout> | undefined;
    #before = 0;
    /** milliseconds from one moving picture to the next */
    #pace = 16;
    #seen = new Matrix4();
    #marks = true;
    #colors = {selected: new Color(), hovered: new Color()};
    /** of the flow view: the media as light, the paper the house pales to as the screen has it */
    #inks = {medium: Object.fromEntries(MEDIA.map(m => [m, new Color()])) as Record<LineMedium, Color>, paper: new Color()};
    #compare = new CompareView();
    #flows = new FlowLines(this.#inks);
    /** what runs through them and out of the sprinklers, and its clock: it stands as soon as nothing runs */
    #moving = new Moving(this.#inks, WEAK);
    #clock = new Pace(WEAK ? 10 : 20, () => this.#stream());
    /** what stands out in the picture that is on the screen */
    #flowing: Mesh[] = [];

    override render() {
        return html`<canvas></canvas><svg class="overlay"></svg>
            ${this.#compass()}
            ${this.editor ? html`<sh-sun .editor=${this.editor} @pointerenter=${() => this.editor.store.setHover(null)} @pointermove=${(e: Event) => e.stopPropagation()}
                @pointerdown=${(e: Event) => e.stopPropagation()} @pointerup=${(e: Event) => e.stopPropagation()} @dblclick=${(e: Event) => e.stopPropagation()} @wheel=${(e: Event) => e.stopPropagation()}></sh-sun>
                ${this.#walkButton()}` : nothing}
            ${this.editor ? html`<sh-hud .editor=${this.editor} view="3d"></sh-hud>` : nothing}`;
    }

    #compass() {
        const side = (key: 'north' | 'east' | 'south' | 'west', letter: string, turn: number) => svg`<g class="side ${key}" role="button" tabindex="-1" transform="rotate(${turn})"
            @click=${() => this.editor.lookAt({to: key})}><title>${t(`view3d.${key}`)}</title><circle cy="-21" r="9"/>
            <text class="upright" y="-21" data-turn=${turn}>${t(`view3d.${letter}`)}</text></g>`;
        return html`<svg class="compass" viewBox="-32 -32 64 64" aria-label=${t('view3d.compass')} @pointerdown=${(e: Event) => e.stopPropagation()} @dblclick=${(e: Event) => e.stopPropagation()}>
            <circle class="disc" r="31"/><g class="rose">${side('north', 'n', 0)}${side('east', 'e', 90)}${side('south', 's', 180)}${side('west', 'w', 270)}
                <path class="needle" d="M0 -10L3.4 0H-3.4Z"/><path class="tail" d="M0 10L3.4 0H-3.4Z"/></g>
            <circle class="top" r="10" role="button" tabindex="-1" @click=${() => this.editor.lookAt({to: 'top'})}><title>${t('view3d.top')}</title></circle></svg>`;
    }

    /** In and out on foot; the figure can also be put down on a floor, as on the maps one knows. Not a <button>: Firefox does not let one drag those. */
    #walkButton() {
        const on = this.editor.settings.camera === 'walk', go = (e: Event) => {
            // the next space bar is not for the button
            (e.currentTarget as HTMLElement).blur();
            this.editor.walk();
        };
        const home = (e: Event) => {
            (e.currentTarget as HTMLElement).blur();
            this.#walker!.visit();
            this.invalidate();
        };
        const stop = (e: Event) => e.stopPropagation();
        return html`<div class="feet"><div class="walk" role="button" tabindex="0" aria-pressed=${on} aria-label=${t(on ? 'view3d.walk.leave' : 'view3d.walk')} draggable=${on ? 'false' : 'true'}
            data-tip=${on ? `${t('view3d.walk.leave')}  Esc` : `${t('view3d.walk.tip')}  N`} data-tip-side="up"
            @pointerenter=${() => this.editor.store.setHover(null)} @pointermove=${stop} @pointerdown=${stop} @pointerup=${stop} @dblclick=${stop} @click=${go}
            @keydown=${(e: KeyboardEvent) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                e.stopPropagation();
                go(e);
            }}
            @dragstart=${(e: DragEvent) => {
                e.dataTransfer?.setData(DRAG_TYPE, 'walk');
                if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copy';
                e.dataTransfer?.setDragImage(e.currentTarget as HTMLElement, 20, 44);
                this.editor.setTool('walkin');
            }}
            @dragend=${() => {
                if (this.editor.tool?.id === 'walkin') this.editor.setTool('select');
            }}><sh-icon name="walk"></sh-icon>${on ? html`<span>${t('view3d.walk.leave')}</span>` : nothing}</div>
            ${on ? html`<div class="home" role="button" tabindex="0" aria-label=${t('view3d.walk.home')} data-tip=${t('view3d.walk.home.tip')} data-tip-side="up"
                @pointermove=${stop} @pointerdown=${stop} @pointerup=${stop} @dblclick=${stop} @click=${home} @keydown=${(e: KeyboardEvent) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return;
                    e.preventDefault();
                    e.stopPropagation();
                    home(e);
                }}><sh-icon name="house"></sh-icon></div>` : nothing}</div>`;
    }

    override firstUpdated(): void {
        const canvas = this.renderRoot.querySelector('canvas')!;
        this.tabIndex = -1;
        this.#stage = new Stage(canvas);
        this.#picture = new Picture(this.#stage.renderer);
        this.#warming = new Warming(this.#stage.renderer);
        this.#materials = new MaterialLibrary(() => {
            this.#warming!.cold = true;
            this.#outdated();
        }, WEAK ? 128 : 256, WEAK ? {
            upload: t => this.#stage!.renderer.initTexture(t),
            worn: () => {
                const all = new Set<Material>();
                this.#stage!.scene.traverse(o => {
                    for (const m of [(o as Mesh).material ?? []].flat()) all.add(m);
                });
                return all;
            },
        } : null);
        this.#materials.anisotropy = Math.min(16, this.#stage.renderer.capabilities.getMaxAnisotropy());
        this.#stage.renderer.domElement.addEventListener('webglcontextrestored', () => {
            this.#materials?.reload();
            // the light from all around and the pits in the lawn were painted by the card itself
            this.#stage?.reload();
            this.#lightStale = true;
            this.#outdated();
        });
        this.#house = new HouseScene(this.editor, this.#materials);
        this.#telly = new Telly(this.#materials.own);
        this.#materials.own.onFilm = () => this.#film();
        // a lamp that is hidden with the furniture goes on lighting its room, or that would be black in the evening; a fire, a candle or a screen nobody sees does not
        const lit = (id: Id): boolean => {
            const type = itemType(this.editor.store.doc.items[id]?.type ?? '');
            return this.#house!.there(id) || (!!type && ['lighting', 'kitchen', 'bath'].includes(type.category) && !type.device);
        };
        this.#lamps = new Lamps(this.editor, () => (this.#house?.model ?? this.editor.model).lights.filter(l => l.ref.kind !== 'item' || lit(l.ref.id)));
        this.#house.lamps = (ref, thick) => this.#lamps!.glow(ref, thick);
        this.#windows = new WindowLight(this.editor, this.#house, this.#stage.renderer.capabilities.maxTextures);
        this.#pictures = new FloorPictures(() => this.#outdated(), this.#materials.anisotropy);
        this.#stage.scene.add(this.#house.root, this.#lamps.group, this.#windows.group, this.#mirrors.group, this.#contact.plane, this.#pictures.group, this.#cinema.group, this.#flows.group, this.#moving.group, this.#compare.group);
        this.#walker = new Walker(this.editor, this.rig, this.#house);
        this.#levelElevation = this.#floor();
        this.#listen();
        this.invalidate();
    }
    override connectedCallback(): void {
        super.connectedCallback();
        if (this.#stage) {
            this.#listen();
            this.invalidate();
        }
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        for (const off of this.#offs.splice(0)) off();
        cancelAnimationFrame(this.#frame);
        clearTimeout(this.#restTimer);
        clearTimeout(this.#dozing);
        clearTimeout(this.#filming);
        this.#clock.run(false);
        this.#frame = 0;
    }

    #listen(): void {
        const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
            this.addEventListener(type, fn as EventListener, o);
            this.#offs.push(() => this.removeEventListener(type, fn as EventListener, o));
        };
        const win = <K extends keyof WindowEventMap>(type: K, fn: (e: WindowEventMap[K]) => void) => {
            window.addEventListener(type, fn);
            this.#offs.push(() => window.removeEventListener(type, fn));
        };
        on('pointerdown', e => this.#down(e));
        on('pointermove', e => this.#moved(e));
        on('pointerup', e => this.#up(e));
        on('pointercancel', e => this.#up(e));
        on('pointerleave', () => {
            this.#move = null;
            if (this.#mode !== 'none') return;
            this.#pointed = null;
            this.#hot = null;
            this.#near = this.#ring = null;
            this.editor.store.setHover(null);
            this.invalidate();
        });
        on('wheel', e => this.#wheeled(e), {passive: false});
        on('dblclick', e => this.editor.pointer('doubleClick', this.#pointer(e)));
        on('dragover', e => this.#dragged(e, false));
        on('drop', e => this.#dragged(e, true));
        // the browser's own menu stays where something is typed; ours comes when the button is let go and it was no turn
        on('contextmenu', e => {
            if (!(e.composedPath()[0] instanceof HTMLInputElement)) e.preventDefault();
        });
        win('keydown', e => {
            if (e.code === 'Space') this.#space = true;
        });
        win('keyup', e => {
            if (e.code === 'Space') this.#space = false;
        });
        win('blur', () => {
            this.#space = false;
            this.#walker!.releaseAll();
        });
        // before the shortcuts of the shell: while walking, W is not "wall"
        const keys = (down: boolean) => (e: KeyboardEvent) => {
            if (!this.#walker!.active) return;
            const at = e.composedPath()[0];
            if (at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement || at instanceof HTMLSelectElement) return;
            // a list that is open and has the focus keeps the arrows and Esc
            if (/^(Arrow|Escape$)/.test(e.key) && e.composedPath().some(x => x instanceof HTMLElement && x.hasAttribute('data-keys'))) return;
            if (down && e.key === 'Escape') this.editor.set({camera: 'orbit'});
            else if (!this.#walker!.key(e, down)) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            this.invalidate();
        };
        for (const [type, fn] of [['keydown', keys(true)], ['keyup', keys(false)]] as const) {
            window.addEventListener(type, fn, true);
            this.#offs.push(() => window.removeEventListener(type, fn, true));
        }
        this.#offs.push(onLanguage(() => this.requestUpdate()), onPictures(() => this.invalidate()), onMotion(() => {
            if (this.#telly!.calm()) this.#stale = true;
            this.#looked = false;
            this.invalidate();
        }));
        const back = (): void => { if (!document.hidden) this.#film(); };
        document.addEventListener('visibilitychange', back);
        this.#offs.push(() => document.removeEventListener('visibilitychange', back));
        const theme = new MutationObserver(() => this.#readColors());
        theme.observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
        this.#offs.push(() => theme.disconnect());
        this.#readColors();
        const calm = matchMedia('(prefers-reduced-motion: reduce)');
        this.rig.reduced = calm.matches;
        const size = new ResizeObserver(() => this.#resize());
        size.observe(this);
        this.#offs.push(() => size.disconnect(), this.editor.subscribe(e => this.#editorEvent(e)), this.editor.store.subscribe(e => this.#storeEvent(e)));
        this.#resize();
    }

    /** The picture without lines and outlines, as fine as it gets; default: as big as on the screen. */
    async screenshot(width = 0, height = 0): Promise<Blob | null> {
        const c = this.#stage!.renderer.domElement;
        this.#draw(performance.now());
        const blob = this.#capture(Math.round(width || c.width), Math.round(height || c.height), 64, 'image/png');
        this.#resize();
        return blob;
    }

    /** somebody wants a picture from there: the camera is lent out for one task */
    #shot = false;
    /**
     * The house as it stands, by day, from any place, without moving the person's own camera. Null while they walk through it
     * themselves: two pairs of eyes do not fit into one camera.
     */
    async photograph(shot: Shot, w: number, h: number): Promise<Blob | null> {
        const rig = this.rig, house = this.#house, free = () => this.#stage && !this.#walker!.active && !this.editor.store.busy;
        if (!house || !free()) return null;
        house.sync();
        // new finishes are painted by a worker; until then they are plain
        for (const until = performance.now() + 6000; this.#materials!.busy && performance.now() < until;) await new Promise(go => setTimeout(go, 60));
        if (!free()) return null;
        const was = {position: rig.position.clone(), yaw: rig.yaw, pitch: rig.pitch, focus: rig.focus, fov: rig.camera.fov, aspect: rig.camera.aspect, reduced: rig.reduced};
        const pose = (p: Pose, focus: number, fov: number, aspect: number): void => {
            rig.position.copy(p.position);
            Object.assign(rig, {yaw: p.yaw, pitch: p.pitch, focus});
            rig.camera.fov = fov;
            rig.resize(aspect);
            rig.apply();
        };
        this.#shot = house.whole = rig.reduced = this.#lightStale = true;
        // it goes to the model, and the person's own pictures do not
        this.#materials!.own.hidden = true;
        try {
            // first: what is measured below is what is to be seen
            house.applyVisibility();
            pose(was, was.focus, 'eye' in shot ? shot.fov : 38, w / h);
            if ('eye' in shot) pose({position: new Vector3(...shot.eye), yaw: shot.yaw, pitch: shot.pitch}, 3, shot.fov, w / h);
            else {
                const {pose: p, focus} = rig.frame(this.#whole(), shot.yaw, shot.pitch, 0.86);
                pose(p, focus, 38, w / h);
            }
            // the view may be hidden behind the plan
            this.#width = w;
            this.#height = h;
            // the first one lets walls, roof and light arrive, the second one sees them there
            this.#draw(performance.now());
            this.#draw(performance.now());
            return this.#capture(w, h, WEAK ? 8 : 16, 'image/jpeg', 4000);
        } finally {
            this.#shot = house.whole = false;
            this.#lightStale = true;
            this.#materials!.own.hidden = false;
            pose(was, was.focus, was.fov, was.aspect);
            house.applyVisibility();
            this.#resize();
            rig.reduced = was.reduced;
        }
    }

    /** `most`: milliseconds after which it is fine enough. Null when the card gave up meanwhile. */
    #capture(w: number, h: number, samples: number, type: string, most = Infinity): Promise<Blob | null> {
        const stage = this.#stage!, picture = this.#picture!, cam = this.rig.camera, r = stage.renderer;
        const aspect = cam.aspect, light = stage.daylight;
        r.setPixelRatio(1);
        r.setSize(w, h, false);
        picture.resize(w, h);
        this.rig.resize(w / h);
        const o = {corners: 'deep' as const, glow: 0.35 * light.dark, exposure: this.#exposure(), toe: 1 - light.dark, flow: this.#standOut(cam, this.#exposure())};
        const gl = r.getContext(), pixel = new Uint8Array(4), from = performance.now();
        for (let i = 0; i < samples && (i === 0 || performance.now() - from < most); i++) {
            stage.refine(i, SKY_SHARE);
            this.#windows!.refine(i);
            cam.setViewOffset(w, h, halton(i, 2) - 0.5, halton(i, 3) - 0.5, w, h);
            picture.add(stage.scene, cam, {...o, weight: 1 / (i + 1), turn: (i * 0.618034) % 1});
            // Waits until it is painted. Without a graphics card one takes a second, and Chromium ends the process that paints when too much of it is waiting: the picture would be empty
            r.setRenderTarget(null);
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        }
        cam.clearViewOffset();
        picture.show(this.#colors.selected, this.#colors.hovered, null, false);
        this.#pour(o.exposure);
        // in the same task, before the browser clears the canvas
        const blob = gl.isContextLost() ? Promise.resolve(null) : new Promise<Blob | null>(go => r.domElement.toBlob(go, type, 0.85));
        stage.live();
        this.#windows!.live();
        this.rig.resize(aspect);
        return blob;
    }

    /** Eyes that have been in a room for a moment see it brighter. */
    #exposure(): number {
        const {exposure, dark} = this.#stage!.daylight;
        return exposure * (1 + 0.75 * this.#windows!.inside * (1 - dark));
    }

    /** The flow view as the picture needs it; null: there is none. */
    #standOut(cam: PerspectiveCamera, exposure: number): PictureOptions['flow'] {
        const {flow} = this.#house!;
        this.#flowing = flow ? this.#house!.flowing() : [];
        if (!flow) return null;
        this.#flows.look(cam.projectionMatrix.elements[5]!, this.#height, exposure);
        // the outlines are mixed as the screen has them
        this.#picture!.flowing = this.#inks.medium[signOf(flow)].clone().convertLinearToSRGB();
        return {things: this.#flowing, layer: FLOW_LAYER, paper: this.#inks.paper.clone().convertLinearToSRGB(), pale: PALE};
    }

    #outdated(): void {
        this.#stale = true;
        this.invalidate();
    }
    /** The outlines are mixed in after the conversion to sRGB, so the token's numbers are used as they are. */
    #readColors(): void {
        const get = (name: string, to: Color) => to.setStyle(getComputedStyle(this).getPropertyValue(name).trim() || '#0284c7', LinearSRGBColorSpace);
        get('--sh-primary', this.#colors.selected);
        get('--sh-primary', this.#colors.hovered);
        const css = getComputedStyle(this);
        for (const m of MEDIA) this.#inks.medium[m].setStyle(css.getPropertyValue(`--sh-medium-${m}`).trim() || '#808080');
        this.#inks.paper.setStyle(css.getPropertyValue('--sh-canvas').trim() || '#ffffff');
        this.#flows.paint();
        this.#moving.paint();
        this.#outdated();
        this.invalidate();
    }

    // --- what happens elsewhere ----------------------------------------------------------------------------------
    #editorEvent(e: EditorEvent): void {
        // our own news
        if (e === 'eye') return;
        // while it is pushed every picture asks for the next one
        if (e === 'cap' && !this.editor.cap) return;
        if (e === 'camera') this.#request();
        if (e === 'settings') {
            const walk = this.editor.settings.camera === 'walk', w = this.#walker!;
            if (walk !== w.active) {
                if (walk) {
                    if (this.editor.tool?.id !== 'select') this.editor.setTool('select');
                    this.editor.store.setHover(null);
                    w.enter(this.editor.walkAt);
                    this.editor.walkAt = null;
                    // only the plan is shown: one goes to where there is something to see, and back afterwards
                    if (!this.offsetWidth) {
                        this.#planned = this.editor.settings.layout;
                        this.editor.set({layout: '3d'});
                    }
                } else {
                    w.leave();
                    const back = this.#planned;
                    this.#planned = null;
                    if (back && this.editor.settings.layout === '3d') this.editor.set({layout: back});
                }
                this.#open();
                this.#untouched = false;
                this.requestUpdate();
            } else if (walk && this.editor.settings.layout === '2d') {
                // nobody walks where nothing is shown
                this.#planned = null;
                this.editor.set({camera: 'orbit'});
                return;
            }
            this.#lightStale = true;
            this.#house!.applyVisibility();
            this.#house!.changed = true;
        }
        if (e === 'tool') {
            // whoever takes a tool wants to build, and that is done from outside
            if (this.#walker!.active && this.editor.tool && this.editor.tool.id !== 'select') this.editor.set({camera: 'orbit'});
            this.#house!.applyVisibility();
            this.#showCursor();
        }
        this.invalidate();
    }
    #storeEvent(e: StoreEvent): void {
        if (e === 'level') {
            this.#house!.applyVisibility();
            this.#house!.changed = true;
            this.#leaveHome();
            const now = this.#floor(), d = now - this.#levelElevation;
            this.#levelElevation = now;
            const w = this.#walker!;
            if (w.active && w.levelId !== this.editor.store.levelId) w.visit();
            if (d && this.editor.settings.camera === 'orbit') {
                const r = this.rig;
                r.fly({position: r.position.clone().add(new Vector3(0, d, 0)), yaw: r.yaw, pitch: r.pitch}, r.focus, 250);
            }
        }
        if (e === 'selection') this.#house!.applyVisibility();
        if (e === 'doc') {
            this.#lightStale = true;
            if (this.editor.store.following) this.#elsewhere = true;
            // what was in the hand is let go
            if (!this.editor.store.busy) this.#house!.applyVisibility();
        }
        this.#marks = true;
        this.invalidate();
    }
    #floor(): number {
        const s = this.editor.store;
        return s.doc.levels.find(l => l.id === s.levelId)?.elevation ?? 0;
    }
    /** the current floor where it is drawn (lifted in the exploded view), or would be if its storey were lifted like the thing in hand */
    #base(): number {
        return this.#floor() + this.#lift();
    }
    /** how a tool that works on roofs finds the one under the pointer lifted */
    #lid: number | null = null;
    /** the same of the piece under the pointer of a thing that is cut, and of the one that is being pulled at */
    #pulls: number | null = null;
    #grip: number | null = null;
    /** How much higher than it is everything is drawn that the tool in hand deals with: pointer, handles and measures go by it. */
    #lift(): number {
        const house = this.#house, {store, tool} = this.editor;
        if (!house) return 0;
        if (tool && tool.id !== 'select') return (tool.onRoofs ? this.#lid : null) ?? house.lift(store.levelId);
        // what is selected may belong to another storey, or be on a roof that went up with one
        const all = new Set(store.selection.map(r => house.liftOf(r)));
        return all.size === 1 ? [...all][0]! : house.lift(store.levelId);
    }
    /** What is in hand when it is cut while the storeys are apart, a roof or a dormer: its pieces are drawn at different heights. */
    #cut(): EntityRef | null {
        const {store: {selection: [one, ...more]}, tool} = this.editor;
        return one && !more.length && (!tool || tool.id === 'select') && this.#house?.cutsOf(one).length ? one : null;
    }

    // --- camera --------------------------------------------------------------------------------------------------
    #box(refs?: readonly EntityRef[]): Box3 {
        const b = this.#house!.bounds(refs);
        if (b.isEmpty()) {
            const y = this.#floor();
            b.set(new Vector3(-6, y, -5), new Vector3(6, y + 2.5, 5));
        }
        return b;
    }
    /** From outside, roof on, one looks at the house in its garden; cut open, at the rooms. */
    #withPlot(): boolean {
        const {levels, showRoof} = this.editor.settings, d = this.editor.store.doc;
        return levels === 'all' && showRoof && (Object.keys(d.zones).length > 0 || groundRoofs(d).size > 0 || Object.values(d.barriers).some(b => b.kind === 'hedge' || b.kind === 'fence') || Object.values(d.lines).some(l => l.medium === 'garden'));
    }
    /** `margin` for `#whole()`: a hedge may come nearer to the edge than a wall */
    #margin(): number {
        return this.#withPlot() ? 0.9 : 0.8;
    }
    #whole(): readonly Vector3[] {
        const all = this.#house!.outline(this.#withPlot());
        return all.length ? all : cornersOf(this.#box());
    }
    #request(): void {
        const q = this.editor.cameraRequest;
        if (!q || !this.#house) return;
        if (this.#walker!.active) {
            if (q.to === 'room') this.#walker!.visit(q.id);
            this.invalidate();
            return;
        }
        this.#house.sync();
        this.#untouched = false;
        this.#leaveHome();
        this.#waiting = false;
        const r = this.rig, north = this.editor.store.doc.site.north * DEG;
        const go = (box: Box3 | readonly Vector3[], yaw: number, pitch: number, margin?: number) => {
            const {pose, focus} = r.frame(box, yaw, pitch, margin);
            r.fly(pose, focus);
        };
        const sloped = Math.min(-0.42, Math.max(-1.05, r.pitch));
        const fanned = this.editor.settings.levels === 'exploded';
        switch (q.to) {
            case 'fit': this.#home = true; go(this.#whole(), r.yaw, fanned ? FANNED : sloped, this.#margin()); break;
            case 'top': this.#home = true; go(this.#whole(), 0, -Math.PI / 2, this.#margin()); break;
            // the side that is looked AT: "north" shows the north face
            case 'north': go(this.#whole(), north + Math.PI, -0.3, this.#margin()); break;
            case 'east': go(this.#whole(), north - Math.PI / 2, -0.3, this.#margin()); break;
            case 'south': go(this.#whole(), north, -0.3, this.#margin()); break;
            case 'west': go(this.#whole(), north + Math.PI / 2, -0.3, this.#margin()); break;
            case 'selection': {
                const sel = this.editor.store.selection;
                // a plan picture belongs to the plan: the house stays in view
                if (sel.length && sel.every(r => r.kind === 'underlay')) break;
                go(this.#box(sel.length ? sel : undefined).expandByScalar(sel.length ? 0.4 : 0), r.yaw, sloped, 0.7);
                break;
            }
            case 'room': {
                // still behind the plan: how large the picture is, is known when it is shown
                this.#waiting = !this.#width;
                if (this.#width && q.id) this.#overview(q.id);
                break;
            }
        }
        this.invalidate();
    }

    /** a room was asked for while the view was not on the screen */
    #waiting = false;
    /** The room one looks at: one turns around it, until the camera is taken somewhere else. */
    #around: {id: Id; at: Vector3; outline: readonly Pt[]; /** nobody has moved the camera since */ still: boolean} | null = null;
    /** Obliquely from above, where most of a room is seen. */
    #overview(id: Id, ms = TRAVEL): void {
        const sight = this.#house!.sight(id), r = this.rig;
        if (!sight) return;
        const own = this.getBoundingClientRect(), over = [...this.editor.floating].flatMap(f => f(true));
        // compass, sun and the figure
        for (const x of this.renderRoot.querySelectorAll('.compass, sh-sun, .feet')) over.push(x.getBoundingClientRect());
        const v = overviewOf(sight, {tan: Math.tan(r.camera.fov * DEG / 2), aspect: r.camera.aspect, free: freePart(own, over)}, r.heading.yaw);
        r.fly({position: new Vector3(v.eye.x, v.eye.y, v.eye.z), yaw: v.yaw, pitch: v.pitch}, v.focus, ms);
        const at = new Vector3(v.target.x, v.target.y, v.target.z);
        this.#around = {id, at, outline: sight.outline, still: true};
    }

    // --- pointer -------------------------------------------------------------------------------------------------
    #local(e: {clientX: number; clientY: number}): {x: number; y: number} {
        const r = this.getBoundingClientRect();
        return {x: e.clientX - r.left, y: e.clientY - r.top};
    }
    /** the view before the storeys were fanned out, as long as nobody has moved the camera since */
    #unfanned: {pose: Pose; focus: number} | null = null;
    /** the whole house was asked for, and nobody has moved the camera since: it stays whole when the pane becomes narrower */
    #home = false;
    #leaveHome(): void {
        this.#unfanned = null;
        this.#home = false;
        this.#around = null;
    }
    #lastRay: Ray | null = null;
    #ray(e: {clientX: number; clientY: number}): Ray {
        // shown again a moment ago: a quick hand presses before the observer has said how large the view is
        if (!this.#width) this.#resize();
        // put away in the middle of a drag (the layout changed): the hand is still heard, but there is no picture it could point into
        if (!this.#width && this.#lastRay) return this.#lastRay.clone();
        const {x, y} = this.#local(e);
        return this.#lastRay = this.rig.ray((x / (this.#width || 1)) * 2 - 1, 1 - (y / (this.#height || 1)) * 2);
    }
    /** What the pointer rests on: the house, else the ground, else a point in the middle distance. */
    #under(e: {clientX: number; clientY: number}): Vector3 {
        const ray = this.#ray(e);
        const hit = this.#house!.pick(ray);
        if (hit) return hit.point;
        const p = ray.intersectPlane(new Plane(UP, -this.#base()), new Vector3());
        const far = Math.max(25, this.rig.focus * 2.5);
        return p && p.distanceTo(this.rig.position) < far ? p : ray.at(Math.min(far, this.rig.focus), new Vector3());
    }
    /** What a turn goes around: the point of the house in the hand; begun beside the house, the house, or it would swing out of the picture. */
    #pivot(e: {clientX: number; clientY: number}): Vector3 {
        const house = this.#house!, at = this.#under(e), box = house.core();
        if (box.isEmpty() || box.clone().expandByScalar(0.3).containsPoint(at)) return at;
        const seen = (p: Vector3): Vector3 | null => {
            const q = p.clone().project(this.rig.camera);
            return Math.abs(q.x) < 0.95 && Math.abs(q.y) < 0.95 && q.z < 1 ? q : null;
        };
        // close to a wall the nearest place of the house, farther out more and more its middle
        const near = box.clampPoint(at, new Vector3()), pivot = near.lerp(box.getCenter(new Vector3()), Math.min(1, near.distanceTo(at) / 4));
        if (seen(pivot)) return pivot;
        // only a part of the house is in the picture: what of it is nearest to the pointer
        const own = this.#local(e), x0 = own.x / this.#width * 2 - 1, y0 = 1 - own.y / this.#height * 2;
        let best: Vector3 | null = null, d = Infinity;
        for (let i = 0; i < 48; i++) {
            const x = -0.875 + (i % 8) * 0.25, y = -0.85 + Math.floor(i / 8) * 0.34, away = Math.hypot((x - x0) * this.rig.camera.aspect, y - y0);
            if (away >= d) continue;
            const hit = house.pick(this.rig.ray(x, y));
            if (!hit || !isHouse(hit.part)) continue;
            best = hit.point;
            d = away;
        }
        return best ?? at;
    }
    /** What is at a place of the screen, for whoever brings something from outside the program. */
    at(e: MouseEvent): PlanPointer {
        return this.#pointer(e);
    }
    #pointer(e: MouseEvent): PlanPointer {
        const ray = this.#ray(e), {x, y} = this.#local(e);
        this.#near = {x, y};
        let hit = this.#house!.pickFlowing(ray) ?? this.#house!.pick(ray);
        this.#lid = hit && (ON_LID.has(hit.ref.kind) || hit.part.role === 'roof') ? hit.lift : this.editor.tool?.onRoofs && this.editor.settings.showRoof === 'sheer' ? this.#house!.lidAt(ray) : null;
        // of a thing that is cut the piece counts that the hand is on, and it keeps that as long as it pulls
        const cut = this.#cut(), target = targetAt(this.#targets, x, y), on = cut && (target ? this.#lift() + (target.lift ?? 0) : hit?.ref.kind === cut.kind && hit.ref.id === cut.id ? hit.lift : null);
        const up = (this.#mode === 'tool' ? this.#grip : null) ?? on ?? this.#lift(), base = this.#floor() + up;
        this.#pulls = on;
        let q = ray.intersectPlane(new Plane(UP, -base), new Vector3());
        // towards the horizon the floor runs away: hold it at a distance one can still work with
        const far = Math.max(60, this.rig.focus * 4);
        if (!q || q.distanceTo(ray.origin) > far) q = ray.at(far, new Vector3()).setY(base);
        const over = up ? null : this.#drape();
        if (over && !over.inside({x: q.x, y: q.z})) {
            // outside one points at the ground as it lies, not at the level of the floor
            const g = groundUnderRay(over.ground, this.editor.store.doc.site.groundElevation, ray.origin.toArray(), ray.direction.toArray());
            if (g && !over.inside(g) && Math.hypot(g.x - ray.origin.x, g.y - ray.origin.z) < far) q = new Vector3(g.x, over.ground.height(g), g.y);
        }
        const top = this.#lineAt(ray, x, y, hit) ?? (hit && KEEPS.has(hit.ref.kind) ? null : this.#roofLine(ray, x, y, hit?.point)) ?? hit?.ref ?? null;
        const {editor} = this, held = editor.held(top) ? top : null;
        // a locked building lets the pointer through where one sees through it, and nowhere else: what stands behind a wall was not meant
        if (held && editor.held(hit?.ref)) hit = this.#through(ray);
        const first = held ? hit?.ref ?? null : top;
        return {
            p: {x: q.x, y: q.z}, hit: first, held, under: () => first ? [first, ...this.#house!.pickAll(ray).filter(r => r.id !== first.id && !editor.held(r))] : [], ...(hit ? {world: [hit.point.x, hit.point.y - hit.lift, hit.point.z]} : {}),
            // tools know nothing of lifted storeys: they get the ray that meets things where they are
            ray: {origin: [ray.origin.x, ray.origin.y - up, ray.origin.z], dir: ray.direction.toArray()},
            handle: target?.id ?? null, view: '3d', pxPerM: this.rig.pxPerM(q, this.#height),
            clientX: e.clientX, clientY: e.clientY, shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey, button: Math.max(0, e.button), ...((e as Partial<PointerEvent>).pointerType === 'touch' ? {touch: true} : {}),
        };
    }

    /** How far the pointer is from a stretch in the picture, pixels; Infinity where it lies behind the eye or further than `far`. */
    #besides(ray: Ray, a: Vector3, b: Vector3, far: number, x: number, y: number): number {
        const p = new Vector3();
        // where the ray comes nearest to it, and how far apart the two are in the picture
        ray.distanceSqToSegment(a, b, undefined, p);
        if (p.clone().sub(ray.origin).dot(ray.direction) <= 0 || p.distanceTo(ray.origin) > far) return Infinity;
        p.project(this.rig.camera);
        return Math.hypot((p.x + 1) / 2 * this.#width - x, (1 - p.y) / 2 * this.#height - y);
    }
    /** The pipe or cable the pointer is on. It is thinner than a hand is steady, so it is taken beside itself too, but not through what covers it. */
    #lineAt(ray: Ray, x: number, y: number, hit: Hit | null): EntityRef | null {
        const {lines} = this.editor.store.doc;
        if (this.#walker!.active || this.#press || (this.editor.tool && this.editor.tool.id !== 'select')) return null;
        const seen = hit ? hit.point.distanceTo(ray.origin) : Infinity, {flow} = this.#house!, a = new Vector3(), b = new Vector3();
        let best: EntityRef | null = null, near = ROOF_LINE;
        for (const l of Object.values(lines)) {
            const ref = {kind: 'line', id: l.id} as const, open = !!flow && categoryOf(l.medium) === flow;
            // in a flow view it is seen through the house, and only a thing that is seen in the same way is before it
            const far = open && !(hit?.ref.kind === 'item' && this.#house!.flows(hit.ref.id)) ? Infinity : seen;
            if (l.hidden || !(open ? this.#flows.meshOf(l.id) : this.#house!.meshesOf(ref).some(m => m.visible && m.parent?.visible))) continue;
            const base = (levelOf(this.editor.store.doc, l.levelId)?.elevation ?? 0) + this.#house!.liftOf(ref);
            const points = l.kind === 'radio' ? archOf(l) : l.points;
            for (let i = 0; i + 1 < points.length; i++) {
                const p = points[i]!, q = points[i + 1]!;
                const d = this.#besides(ray, a.set(p.x, base + p.z, p.y), b.set(q.x, base + q.z, q.y), far + l.diameter, x, y);
                if (d < near) { near = d; best = ref; }
            }
        }
        return best;
    }

    /** The roof whose eave, verge or ridge the pointer is on: like in the plan the line wins over the wall or the roof behind it. */
    #roofLine(ray: Ray, x: number, y: number, hit: Vector3 | undefined): EntityRef | null {
        if (this.#walker!.active || this.#press || (this.editor.tool && this.editor.tool.id !== 'select')) return null;
        const doc = this.editor.store.doc, a = new Vector3(), b = new Vector3();
        // a line that lies behind something is not seen; the boards at the eaves may be a little in front of it
        const far = hit ? hit.distanceTo(ray.origin) + 0.3 : Infinity;
        let best: Id | null = null, near = ROOF_LINE;
        for (const level of doc.levels) {
            const shown = new Map<Id, boolean>();
            for (const l of roofLinesOn(doc, level.id)) {
                if (!shown.has(l.roofId)) shown.set(l.roofId, !doc.roofs[l.roofId]?.hidden && this.#house!.meshesOf({kind: 'roof', id: l.roofId}).length > 0);
                if (!shown.get(l.roofId)) continue;
                const ref = {kind: 'roof', id: l.roofId} as const, rise = l.zb - l.za;
                // lifted apart, a verge or a hip goes on in the next storey
                const at = [0, ...(Math.abs(rise) < 1e-6 ? [] : this.#house!.cutsOf(ref).map(h => (h - l.za) / rise).filter(t => t > 0 && t < 1).sort((t, u) => t - u)), 1];
                for (let i = 0; i + 1 < at.length; i++) {
                    const mid = l.za + rise * (at[i]! + at[i + 1]!) / 2, lift = this.#house!.liftOf(ref, mid);
                    if (mid > this.#house!.endOf(ref)) continue;
                    a.set(l.a.x, l.za + lift, l.a.y);
                    b.set(l.b.x, l.zb + lift, l.b.y);
                    const from = a.clone();
                    a.lerp(b, at[i]!);
                    b.lerpVectors(from, b, at[i + 1]!);
                    const d = this.#besides(ray, a, b, far, x, y);
                    if (d <= near) {
                        near = d;
                        best = l.roofId;
                    }
                }
            }
        }
        return best ? {kind: 'roof', id: best} : null;
    }

    #down(e: PointerEvent): void {
        this.#pointed = e;
        // in the field at the pointer the button is the browser's
        if (e.button === 2 && e.composedPath()[0] instanceof HTMLInputElement) return;
        this.focus({preventScroll: true});
        this.#touch = e.pointerType === 'touch';
        this.setPointerCapture(e.pointerId);
        if (this.#touch) {
            this.#touches.set(e.pointerId, {x: e.clientX, y: e.clientY});
            if (this.#touches.size === 2 && !this.#walker!.active) return this.#pinchStart();
            if (this.#touches.size > 1) return;
        } else if (this.#mode !== 'none') return;
        this.#flushMove();
        // a hand on the picture holds the camera where it is
        if (this.#around) this.rig.stop();
        const pointer = this.#pointer(e);
        this.#press = {id: e.pointerId, x: e.clientX, y: e.clientY, button: e.button, pointer};
        if (this.#walker!.active) this.#mode = 'look';
        else if (e.button === 1 || (e.button === 0 && this.#space) || (e.button === 2 && e.shiftKey)) {
            this.#untouched = false;
            this.#leaveHome();
            this.rig.startPan(this.#under(e));
            this.#mode = 'pan';
        } else if (e.button === 2) this.#mode = 'maybe';
        else if (e.button === 0) {
            if (this.#belongsToTool(pointer)) {
                this.#mode = 'tool';
                this.#grip = this.#pulls;
                this.rig.stop();
                this.editor.pointer('down', pointer);
            } else this.#mode = 'maybe';
        }
        this.#showCursor();
    }
    /** With the select tool a drag on something not selected turns the house; a click still selects.
     *  Furniture too: a furnished house is full of it, and who wants to look around must not push the kitchen through the wall. */
    #belongsToTool(p: PlanPointer): boolean {
        if (this.editor.lock === 'all' && this.editor.tool?.looks && this.editor.tool.id === 'select') return false;
        if (p.handle || this.editor.tool?.id !== 'select') return !!this.editor.tool;
        // Shift + drag beside the house: a frame to select with
        if (!p.hit) return p.shift;
        return this.editor.store.isSelected(p.hit.kind, p.hit.id);
    }
    #startTurn(e: {clientX: number; clientY: number}): void {
        const room = this.#around;
        this.#untouched = false;
        this.#leaveHome();
        this.rig.startTurn(room?.at ?? this.#pivot(e));
        this.#around = room && {...room, still: false};
        this.#mode = 'turn';
    }

    #moved(e: PointerEvent): void {
        this.#pointed = e;
        if (this.#touches.has(e.pointerId)) this.#touches.set(e.pointerId, {x: e.clientX, y: e.clientY});
        if (this.#mode === 'touch') {
            this.#pinch();
            return;
        }
        if (this.#press && e.pointerId !== this.#press.id) return;
        const s = this.#press;
        if (s && this.#mode === 'maybe') {
            if (Math.hypot(e.clientX - s.x, e.clientY - s.y) < (this.#touch ? 8 : 4)) return;
            this.#startTurn({clientX: s.x, clientY: s.y});
            // the right button is there for turning: it loses nothing of the way
            if (s.button !== 2) {
                s.x = e.clientX;
                s.y = e.clientY;
            }
            this.#showCursor();
        }
        if (s && this.#mode === 'look') {
            this.#walker!.look(e.clientX - s.x, e.clientY - s.y);
            s.x = e.clientX;
            s.y = e.clientY;
        } else if (s && this.#mode === 'turn') {
            this.rig.turn(e.clientX - s.x, e.clientY - s.y);
            s.x = e.clientX;
            s.y = e.clientY;
        } else if (s && this.#mode === 'pan') this.rig.pan(this.#ray(e));
        // everything else waits for the next frame: a mouse reports far more often than there are pictures
        else this.#move = e;
        this.invalidate();
    }
    #flushMove(): void {
        const e = this.#move;
        this.#move = null;
        if (!e) return;
        if (this.#walker!.active) {
            // nothing can be selected here, so nothing lights up: a ring says where a click would lead
            const to = this.#foot(e);
            this.#ring = to?.floor ? to.p : null;
            return;
        }
        const p = this.#pointer(e);
        if (this.#hot !== p.handle) {
            this.#hot = p.handle;
            this.#showCursor();
        }
        // a tool that draws says itself what matters under the pointer
        const id = this.editor.tool?.id;
        if (!id || id === 'select') this.editor.store.setHover(p.handle ? null : p.hit);
        this.editor.pointer('move', p);
    }
    /** A piece from the catalogue: the dragging panel has set the tool, here it gets the same events as from the mouse. */
    #dragged(e: DragEvent, drop: boolean): void {
        if (!e.dataTransfer?.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        this.#move = null;
        const p = {...this.#pointer(e), button: 0};
        this.editor.pointer('move', p);
        if (drop) {
            this.editor.pointer('down', p);
            this.editor.pointer('up', p);
            this.focus({preventScroll: true});
        }
        this.invalidate();
    }
    #up(e: PointerEvent): void {
        this.#touches.delete(e.pointerId);
        if (this.#mode === 'touch') {
            this.rig.endPan();
            if (!this.#touches.size) this.#mode = 'none';
            this.invalidate();
            return;
        }
        const s = this.#press;
        if (!s || s.id !== e.pointerId) return;
        this.#flushMove();
        const mode = this.#mode;
        this.#press = null;
        this.#mode = 'none';
        if (mode === 'look') {
            const a = s.pointer, still = Math.hypot(e.clientX - a.clientX, e.clientY - a.clientY) < 5;
            const to = still && s.button === 0 ? this.#foot(e) : null;
            if (to) this.#walker!.click(to.p, to.normal, to.floor, to.part);
        } else if (mode === 'turn') this.rig.endTurn();
        else if (mode === 'pan') this.rig.endPan();
        else if (mode === 'maybe' && s.button === 2) {
            if (e.type === 'pointerup') this.#askMenu(e);
        }
        else if (mode === 'maybe') {
            this.editor.pointer('down', s.pointer);
            this.editor.pointer('up', {...this.#pointer(e), button: s.button});
        } else if (mode === 'tool') this.editor.pointer('up', {...this.#pointer(e), button: s.button});
        this.#showCursor();
        this.invalidate();
    }

    #askMenu(e: PointerEvent): void {
        const pointer = this.#pointer(e);
        this.dispatchEvent(new CustomEvent<MenuAsk>('sh-menu', {detail: {pointer, own: pointer.handle !== null}, bubbles: true, composed: true}));
    }
    /** Where these things are on the screen, client pixels; null when they are not in the picture. */
    placeOf(refs: readonly EntityRef[]): {x: number; y: number} | null {
        const box = this.#house?.bounds(refs);
        if (!box || box.isEmpty() || !this.#width) return null;
        const p = box.getCenter(new Vector3()).project(this.rig.camera), r = this.getBoundingClientRect();
        return Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || p.z > 1 ? null : {x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height};
    }

    /** how low the eye may go: to the ground below it */
    #lowest(flat: number): number {
        const {doc} = this.editor.store, floor = this.#floor(), ground = floor < flat - 0.5 ? null : groundAt(doc), {x, z} = this.rig.position;
        return ground ? ground.height({x, y: z}) : Math.min(flat, floor);
    }

    /** Where a click leads: to the floor under the pointer, or up to what stands there. */
    #foot(e: {clientX: number; clientY: number}): {p: Vector3; floor: boolean; part?: Part; normal: Vector3} | null {
        // one means what one sees through a window, not its pane or its post
        const ray = this.#ray(e), hit = this.#house!.pick(ray, undefined, this.#opaque());
        if (hit) return {p: hit.point, normal: hit.normal, part: hit.part, floor: ['floor', 'stair', 'zone', 'slab'].includes(hit.part.role) && hit.point.y < this.rig.position.y};
        const {doc} = this.editor.store, {groundElevation: flat} = doc.site, sloping = groundAt(doc);
        if (sloping) {
            const g = groundUnderRay(sloping, flat, ray.origin.toArray(), ray.direction.toArray()), at = g && new Vector3(g.x, sloping.height(g), g.y);
            return at && at.distanceTo(ray.origin) < 60 ? {p: at, normal: UP, floor: true} : null;
        }
        const p = ray.intersectPlane(new Plane(UP, -flat), new Vector3());
        return p && p.distanceTo(ray.origin) < 60 ? {p, normal: UP, floor: true} : null;
    }

    #glazed: {model: HouseModel | null; ids: ReadonlySet<Id>} = {model: null, ids: new Set()};
    /** Not the panes, frames and leaves of what has glass in it. */
    #opaque(): (p: Part) => boolean {
        const {model} = this.#house!;
        if (this.#glazed.model !== model) this.#glazed = {model, ids: new Set(model?.parts.filter(p => p.role === 'glass' && p.ref.kind === 'opening').map(p => p.ref.id))};
        const {ids} = this.#glazed;
        return p => !(p.ref.kind === 'opening' && ids.has(p.ref.id) && ['glass', 'frame', 'leaf'].includes(p.role));
    }
    /** What stands behind the glass of the locked building; null: something of it that one cannot see through. */
    #through(ray: Ray): Hit | null {
        const {editor} = this, opaque = this.#opaque(), hit = this.#house!.pick(ray, undefined, p => opaque(p) && !(p.role === 'glass' && editor.held(p.ref)));
        return hit && !editor.held(hit.ref) ? hit : null;
    }

    #two = {x: 0, y: 0, d: 1, a: 0};
    #fingers() {
        const [a, b] = [...this.#touches.values()];
        return {x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2, d: Math.max(20, Math.hypot(b!.x - a!.x, b!.y - a!.y)), a: Math.atan2(b!.y - a!.y, b!.x - a!.x)};
    }
    #pinchStart(): void {
        if (this.#mode === 'tool') this.editor.tool?.cancel?.();
        this.#press = null;
        this.#move = null;
        this.#mode = 'touch';
        this.#two = this.#fingers();
        this.rig.startPan(this.#under({clientX: this.#two.x, clientY: this.#two.y}));
    }
    #pinch(): void {
        if (this.#touches.size < 2) return;
        this.#untouched = false;
        this.#leaveHome();
        const f = this.#fingers(), o = this.#two;
        this.rig.pan(this.#ray({clientX: f.x, clientY: f.y}));
        this.rig.pinch(Math.log(f.d / o.d), Math.atan2(Math.sin(f.a - o.a), Math.cos(f.a - o.a)));
        this.#two = f;
        this.invalidate();
    }

    #wheeled(e: WheelEvent): void {
        e.preventDefault();
        const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1;
        const d = Math.max(-240, Math.min(240, e.deltaY * unit));
        if (this.#walker!.active) {
            this.#walker!.step(-Math.sign(d) * 0.7);
            this.invalidate();
            return;
        }
        const now = performance.now(), room = this.#around;
        this.#untouched = false;
        this.#leaveHome();
        // one turn of the wheel keeps its point, even while the house moves under the pointer
        if (now - this.#wheel.t > 220) {
            const at = this.#under(e);
            this.#wheel.at = room && !pointInPolygon({x: at.x, y: at.z}, room.outline) ? room.at.clone() : at;
        }
        this.#around = room && {...room, still: false};
        this.#wheel.t = now;
        this.rig.zoom(-d * (e.ctrlKey ? 0.012 : 0.0019), this.#wheel.at);
        this.invalidate();
    }
    /** where the pointer was last, as long as it is over the view */
    #pointed: PointerEvent | null = null;
    /** when the cap of a 3D mouse was last followed, and what the house turns around meanwhile */
    #cap = {t: 0, pivot: null as Vector3 | null, turned: false};
    /** The camera goes on as the cap is pushed. True as long as it is. */
    #byCap(t: number): boolean {
        const own = this.#cap, cap = this.editor.cap, push = cap?.view === '3d' ? cap.push : null, w = this.#walker!, rig = this.rig;
        w.drive(push && w.active ? stepsOf(push) : null);
        if (!cap || !push || w.active) {
            this.#cap = {t: 0, pivot: null, turned: false};
            return push !== null;
        }
        // a slow machine draws fewer pictures and gets just as far; after a long pause nothing jumps
        const dt = own.t ? Math.min(0.25, Math.max(0, (t - own.t) / 1000)) : 1 / 60, turned = !!(push.turn || push.tilt);
        own.t = t;
        const seen = (p: Vector3): boolean => {
            const q = p.clone().project(rig.camera);
            return Math.abs(q.x) < 0.95 && Math.abs(q.y) < 0.95 && q.z < 1;
        };
        const room = this.#around && seen(this.#around.at) ? this.#around : null;
        if (room) own.pivot = room.at.clone();
        // what is in the middle of the picture, or the house beside it: kept while one turns, or the house would swim
        else if (!own.pivot || (turned && !own.turned) || !seen(own.pivot)) {
            const r = this.getBoundingClientRect();
            own.pivot = this.#pivot({clientX: r.left + r.width / 2, clientY: r.top + r.height / 2});
        }
        own.turned = turned;
        if (!rig.drive(driveOf(push, cap.moves), own.pivot, dt)) return true;
        this.#untouched = false;
        this.#leaveHome();
        this.#around = room && {...room, still: false};
        // the other hand keeps what it holds: the ground under the pointer, or what a tool draws or pulls there
        const e = this.#pointed, tool = this.editor.tool?.id;
        if (e && this.#mode === 'pan') rig.pan(this.#ray(e));
        else if (e && e.pointerType !== 'touch' && (this.#mode === 'tool' || (this.#mode === 'none' && tool && tool !== 'select'))) this.#move ??= e;
        rig.apply();
        return true;
    }
    #showCursor(): void {
        const target = this.#hot ? this.#targets.find(t => t.id === this.#hot) : null;
        this.style.cursor = this.#mode === 'turn' || this.#mode === 'pan' ? 'grabbing' : target ? (target.button ? 'pointer' : 'grab') : (this.editor.tool?.cursor ?? 'default');
    }

    // --- drawing -------------------------------------------------------------------------------------------------
    /** How wide the camera sees. On foot at least 70° to the sides, or a narrow pane is a tube. */
    #open(): void {
        const c = this.rig.camera, fov = !this.#walker!.active ? 38 : Math.min(95, Math.max(62, 2 / DEG * Math.atan(Math.tan(35 * DEG) / c.aspect)));
        if (Math.abs(c.fov - fov) < 1e-3) return;
        c.fov = fov;
        c.updateProjectionMatrix();
    }
    /** Roughly what this view holds on the graphics card (MB): the pictures of the finishes, and what is drawn into. */
    get holds(): number {
        if (!this.#stage) return 0;
        const {width, height} = this.#picture!.size, {sun} = this.#stage;
        // the scene with four samples of 12 bytes, resolved, summed up and marked: about 100 bytes for each pixel
        return (this.#materials!.bytes + width * height * (this.#house!.flow ? 160 : 100) + (sun.shadow.map ? sun.shadow.mapSize.width ** 2 * 8 : 0)) / 1e6;
    }
    #dozing: ReturnType<typeof setTimeout> | undefined;
    /** A phone shows the chat or the plan, and needs the memory: what is there only for the next picture is given back, and made again with it. */
    #doze(): void {
        if (this.#width || !this.#stage) return;
        const r = this.#stage.renderer;
        r.setPixelRatio(1);
        r.setSize(4, 4, false);
        this.#picture!.resize(4, 4);
        this.#stage.rest();
        this.#lamps!.rest();
        this.#mirrors.rest();
    }
    #resize(): void {
        const w = this.clientWidth, h = this.clientHeight;
        if (!this.#stage) return;
        // hidden behind the plan: nothing is drawn, everything is kept, also the height: a drag that ends now still asks for pixels per metre
        clearTimeout(this.#dozing);
        if (!w || !h) {
            if (WEAK) this.#dozing = setTimeout(() => this.#doze(), 10_000);
            this.#width = 0;
            this.#clock.run(false);
            cancelAnimationFrame(this.#frame);
            this.#frame = 0;
            return;
        }
        this.#width = w;
        this.#height = h;
        this.#stage.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
        this.#stage.renderer.setSize(w, h, false);
        const c = this.#stage.renderer.domElement;
        this.#coarse = false;
        this.#picture!.resize(c.width, c.height);
        this.#stale = true;
        const other = Math.abs(this.rig.camera.aspect - w / h) > 0.001;
        this.rig.resize(w / h);
        this.#open();
        if (other && !this.#walker!.active && (this.#home || (this.#untouched && this.#housed))) {
            const {yaw, pitch} = this.rig.heading, {pose, focus} = this.rig.frame(this.#whole(), yaw, pitch, this.#margin());
            this.rig.fly(pose, focus, 0);
        }
        if (this.#waiting) this.#request();
        else if (other && !this.#walker!.active && this.#around?.still) this.#overview(this.#around.id, 0);
        // at once: waiting for the next frame would show an empty canvas
        this.#draw(performance.now());
    }
    invalidate(): void {
        if (this.#frame || !this.#stage || !this.#width) return;
        this.#frame = requestAnimationFrame(t => {
            this.#frame = 0;
            this.#draw(t);
        });
    }

    /** what has been built but not shown yet, and what each step of getting there took lately (ms) */
    #built: {doc: HomeDoc; model: HouseModel} | null = null;
    #drawnDoc: HomeDoc | null = null;
    #ready = false;
    #took = {build: 0, sync: 0, draw: 0};
    /**
     * How long the frames after a picture take shows what it costs the graphics card, which nobody else tells. `rest`: frames
     * still to be watched, `worst`: the longest of them, `usual`: over the last pictures (one hiccup is none), `until`: before that the plan has the machine for itself.
     */
    #cost = {rest: 0, worst: 0, usual: 16, until: 0, at: 0};
    /** drawn coarser while something moves, because this machine is too slow for the whole picture */
    #coarse = false;
    /**
     * Something is pulled in the plan: that has to follow the hand at every frame, this picture may come after it. Building,
     * taking over and drawing are spread over frames as far as there is time in them. True when it is time to draw.
     */
    #inSteps(t: number): boolean {
        const {store} = this.editor, house = this.#house!;
        let first = true;
        const c = this.#cost, gap = t - c.at;
        c.at = t;
        if (c.rest > 0 && gap < 1000) {
            c.worst = Math.max(c.worst, gap);
            if (--c.rest === 0) {
                c.usual += (Math.min(c.worst, 100) - c.usual) * 0.08;
                c.until = c.usual > SLOW ? t + 2 * c.worst : 0;
                if (c.usual > SLOW) this.editor.ease(true);
            }
        }
        const wait = t < c.until || (c.rest > 0 && c.usual > SLOW);
        // what has been taken over is shown before the next one is begun
        if (this.#ready) return !wait;
        const step = (name: 'build' | 'sync', work: () => void): boolean => {
            const from = performance.now();
            if (!first && from - t + this.#took[name] > FRAME) return false;
            work();
            this.#took[name] += (performance.now() - from - this.#took[name]) * 0.3;
            first = false;
            return true;
        };
        if (!this.#built && this.#drawnDoc !== store.doc && !step('build', () => { this.#built = {doc: store.doc, model: this.editor.model}; })) return false;
        const built = this.#built;
        if (built && !step('sync', () => {
            house.sync(false, built.model, built.doc);
            this.#built = null;
            this.#drawnDoc = built.doc;
            this.#ready = true;
        })) return false;
        return !wait && (first || performance.now() - t + this.#took.draw <= FRAME);
    }

    /** how far a house that is being opened has come: built, taken over, drawn */
    #opened = {id: '', steps: 0};
    /** A house that is opened is built, taken over and drawn in frames of their own, so that the page never stands still for all three. */
    #opens(): boolean {
        const {id} = this.editor.store.doc, o = this.#opened;
        if (o.id !== id) Object.assign(o, {id, steps: 0});
        if (o.steps > 2) return false;
        // the first frame belongs to the page around it
        if (o.steps === 1) void this.editor.model;
        else if (o.steps === 2) this.#house!.sync();
        o.steps++;
        return true;
    }

    #scale(coarse: boolean): void {
        const c = this.#stage!.renderer.domElement;
        this.#coarse = coarse;
        this.#picture!.resize(...([c.width, c.height].map(v => (coarse ? Math.ceil(v * 0.6) : v)) as [number, number]));
        this.#marks = true;
    }

    #draw(t: number): void {
        const stage = this.#stage!, house = this.#house!, s = this.editor.settings;
        if (!this.#width) return;
        const dt = Math.min(0.05, Math.max(0.001, (t - this.#last) / 1000));
        this.#last = t;
        const pushed = !this.#shot && this.#byCap(t);
        this.#flushMove();
        if (!this.#shot && this.#opens()) return this.invalidate();
        const apart = this.editor.store.busy && this.editor.lastPointer?.view === '2d';
        if (!apart) {
            house.sync();
            this.#built = null;
            this.#drawnDoc = this.editor.store.doc;
        }
        else if (!this.#inSteps(t)) return this.invalidate();
        this.#ready = false;
        const began = performance.now();
        this.drawn.whole++;
        stage.setQuality(s.quality);
        const site = this.editor.store.doc.site;
        if (this.#lightStale) {
            this.#lightStale = false;
            if (stage.setTime(site, s.day, this.#shot ? 13 : s.time, this.#materials!)) house.changed = true;
            if (this.#lamps!.setDark(stage.daylight.dark)) house.relight();
        }
        if (!this.#shot) this.#firstLook();
        // fanned out, the house is twice as high and only from the side the storeys stand apart; afterwards back to where one was
        if (s.levels !== this.#levels) {
            this.#levels = s.levels;
            const r = this.rig, back = this.#unfanned;
            if (s.levels === 'exploded' && !this.#untouched && !this.#walker!.active) {
                const from = {position: r.position.clone(), yaw: r.yaw, pitch: r.pitch}, focus = r.focus;
                this.editor.lookAt({to: 'fit'});
                this.#unfanned = {pose: from, focus};
            } else {
                this.#unfanned = null;
                if (back && !this.#walker!.active) r.fly(back.pose, back.focus);
            }
        }
        if (!this.#walker!.active) this.rig.floor = this.#lowest(site.groundElevation) + 0.25;
        let busy = pushed;
        if (!this.#shot && this.rig.update(dt)) busy = true;
        if (this.#walker!.active && this.#walker!.update(dt)) busy = true;
        if (house.openDoors(this.#walker!.active ? this.#walker!.feet : null, this.#walker!.going, dt, this.rig.reduced)) busy = true;
        this.rig.apply();
        const {position, yaw, camera} = this.rig;
        this.editor.setEye(this.#walker!.active ? {p: {x: position.x, y: position.z}, yaw, fov: 2 * Math.atan(Math.tan(camera.fov * DEG / 2) * camera.aspect), steer: this.#steer} : null);
        house.enter(this.rig.position);
        if (house.aimWalls(this.rig.position)) busy = true;
        if (house.animate(dt, this.rig.reduced)) busy = true;
        const walking = this.#walker!.active || this.#shot, windows = this.#windows!;
        if (windows.adapt(walking || house.within ? this.rig.position : null, dt, this.rig.reduced)) {
            busy = true;
            this.#stale = true;
        }
        stage.indoors = windows.inside > 0.5;
        if (windows.place(this.rig.position, stage.daylight.skyColor, stage.daylight.dark, house.changed)) this.#stale = true;
        if (this.#pictures!.sync(this.editor.store.doc, id => house.shows(id), id => house.lift(id))) this.#stale = true;
        if (this.#cinema.sync(this.editor.store.doc, walking, WHITE / this.#exposure(), id => house.shows(id), id => house.lift(id), id => house.there(id))) this.#stale = true;
        // what is under the ground is looked at as if the ground were lower: a little under the floor, however low the lawn is
        const lowest = s.levels === 'exploded' ? Math.min(...this.editor.store.doc.levels.map(l => l.elevation)) : s.levels === 'current' ? this.#floor() : 0;
        const sunk = !walking && lowest < site.groundElevation - 0.5;
        if (stage.shape(sunk ? null : groundAt(this.editor.store.doc), site.groundElevation)) busy = this.#stale = true;
        if (stage.sink(sunk ? lowest + Math.max(-0.25, Math.min(0, site.groundElevation)) : site.groundElevation, dt, this.rig.reduced)) {
            busy = true;
            house.changed = true;
        }
        if (house.changed) {
            house.changed = false;
            house.arrange();
            this.#stale = true;
            stage.fitSun(house.bounds());
            // what is dug into the ground is not in the way of a lawn that lies under the storey
            stage.dig(house.below(site.groundElevation - 0.5), sunk ? [] : groundHoles(this.editor.store.doc));
            this.#placeLamps(true);
            this.#mirrors.find(house.mirrors());
            this.#telly!.find(house.screens());
            if (this.#contact.plane.visible) this.#contact.keep(house.standing(this.#standsOn()).key);
        }
        if (s.quality !== 'high' && this.#contact.keep('')) this.#stale = true;
        const {width, height} = stage.renderer.domElement, kept = WEAK && this.#shot;
        if (this.#mirrors.place(this.rig.position, s.quality, kept ? {width: this.#width, height: this.#height, kept} : {width, height, kept})) this.#stale = true;
        const cam = this.rig.camera;
        const near = Math.min(1, Math.max(0.04, this.rig.focus * 0.01));
        if (Math.abs(cam.near - near) / near > 0.2) {
            cam.near = near;
            cam.updateProjectionMatrix();
            this.#stale = true;
        }
        if (!this.#seen.equals(cam.matrixWorld)) {
            this.#seen.copy(cam.matrixWorld);
            this.#stale = true;
        }
        // a garden full of plants grows in over some pictures; a photograph waits for all of them
        if (this.#stale && house.look(cam, this.#shot ? Infinity : 8)) this.#again = busy = true;
        stage.dressGround(site, this.#materials!);
        const tool = this.editor.tool?.id, from = this.editor.lastPointer;
        const drawing = s.showGrid && s.camera === 'orbit' && !!tool && tool !== 'select' && from?.view === '3d';
        // before the first wall the lawn carries the plan's squares: here one can draw
        const lawn = s.showGrid && s.camera === 'orbit' && !drawing && !house.model?.parts.length;
        if (stage.showGrid(lawn ? new Vector3(0, site.groundElevation, 0) : drawing ? new Vector3(from.p.x, this.#base(), from.p.y) : null, lawn ? 30 : Math.max(4, this.rig.focus * 0.8), lawn ? 0 : from?.pxPerM ?? 0, lawn)) this.#stale = true;
        const compares = s.compare && !!this.editor.store.doc.asIs;
        if (this.#compare.sync(this.editor.store.doc, compares, compares ? this.editor.earth : null, this.editor.store.busy)) this.#stale = true;
        const flow = house.flow;
        const shows = (id: Id): boolean => house.shows(id), lift = (id: Id): number => house.lift(id), laid = this.#flows.sync(this.editor.store.doc, flow, shows, lift, flow ? flowOf(this.editor.store.doc).lines : undefined);
        if (laid) this.#stale = true;
        if (this.#moving.sync(this.editor.store.doc, flow, this.#flows, laid, isCalm(), shows, lift)) this.#stale = true;
        this.#clock.run(this.#moving.moves);
        const picture = this.#picture!, light = stage.daylight;
        // on a slow machine the moving picture does without the corners' shade; at rest it comes back
        const pace = t - this.#before, steady = this.#stirred === this.#before && !apart;
        this.#before = t;
        if (this.#stale && steady && (pushed || this.#mode !== 'none' || this.#walker!.active) && pace < 1000) this.#pace += (Math.min(pace, 250) - this.#pace) * 0.1;
        if (apart) Object.assign(this.#cost, {rest: 3, worst: 0});
        // not while a house is being opened: that is slow everywhere
        else if (this.#stale && steady && (pushed || this.#mode !== 'none') && this.#pace > SLOW) this.editor.ease(true);
        const slow = this.#pace > 34;
        const corners = s.quality === 'low' || (slow && this.#stale) ? 'none' : s.quality === 'high' ? 'deep' : 'soft';
        const o: PictureOptions = {corners, glow: 0.35 * light.dark, exposure: this.#exposure(), toe: 1 - light.dark, weight: 1, turn: 0, flow: this.#standOut(cam, this.#exposure())};
        this.#materials!.own.power = WHITE / o.exposure;
        const telly = this.#telly!, calm = !this.#stale && t - this.#stirred > REST;
        if (this.#stale) this.#looked = false;
        if (telly.any && !this.#looked) {
            this.#looked = calm;
            telly.look(cam, this.#height, calm ? house : null);
        }
        if (telly.playing && (this.#stale || this.#looked) && telly.turn(t) === 'whole') this.#again = true;
        if (this.#again) this.#stale = true;
        this.#again = false;
        const still = !this.#stale && t - this.#stirred > REST;
        if (this.editor.eased && this.#stale && !this.#coarse) this.#scale(true);
        else if (this.#coarse && still) {
            this.#scale(false);
            // it was only for a while: other programs were busy
            if (Math.max(this.#pace, this.#cost.usual) < 22) this.editor.ease(false);
            this.#stale = true;
        }
        if (this.#stale) this.#stirred = t;
        // the last picture stays until the driver has the programs for the next one
        if (this.#stale && !this.#shot && this.#warming!.waits(stage.scene, cam, picture.target, t)) return this.invalidate();
        // refining has light of its own; begun between two steps of a drag it would cost more than the drag
        const resting = t - this.#stirred > REST;
        if (this.#stale) {
            this.#stale = false;
            this.#marks = true;
            if (this.#refined) {
                stage.live();
                windows.live();
            }
            this.#refined = 0;
            picture.add(stage.scene, cam, o);
        } else if (this.#refined === 0 && this.#placeLamps(false)) {
            // the camera has come to rest somewhere else: other lamps are near now
            picture.add(stage.scene, cam, o);
        } else if (resting && this.#refined < REFINE[s.quality]) {
            if (this.#refined === 0 && s.quality === 'high') this.#contact.make(stage.renderer, house.standing(this.#standsOn()));
            const i = this.#refined++, {width, height} = picture.size;
            stage.refine(i, s.quality === 'high' ? (this.#walker!.active ? 0.15 : SKY_SHARE) : 0);
            windows.refine(i);
            cam.setViewOffset(width, height, halton(i, 2) - 0.5, halton(i, 3) - 0.5, width, height);
            picture.add(stage.scene, cam, {...o, weight: 1 / (HEAD + i + 1), turn: (i * 0.618034) % 1});
            cam.clearViewOffset();
        }
        if (this.#marks) {
            this.#marks = false;
            const st = this.editor.store, walks = this.#walker!.active, of = (r: EntityRef): Mesh[] => { const m = r.kind === 'line' && this.#flows.meshOf(r.id); return m ? [m] : house.meshesOf(r); };
            const sel = walks ? [] : st.selection.flatMap(of), hov = !walks && st.hover && !st.isSelected(st.hover.kind, st.hover.id) ? of(st.hover) : [], asked = flow && !walks && st.selection.length === 1 && st.selection[0]!.kind === 'item' ? st.selection[0]!.id : null;
            // what hangs on the thing in hand, and the lines there
            if (asked) for (const x of neighboursOf(st.doc, asked)) if (categoryOf(x.medium) === flow) hov.push(...of({kind: 'item', id: x.thing}), ...x.lines.flatMap(id => of({kind: 'line', id})));
            picture.mark(stage.scene, cam, sel, hov, st.hover?.kind === 'roof', this.#flowing);
        }
        this.#shown = o;
        this.#show();
        this.#overlay();
        if (busy || (apart && this.#drawnDoc !== this.editor.store.doc) || (resting && this.#refined < REFINE[s.quality])) this.invalidate();
        else if (!resting) {
            clearTimeout(this.#restTimer);
            this.#restTimer = setTimeout(() => this.invalidate(), REST + 20);
        }
        this.#film();
        this.#took.draw += (performance.now() - began - this.#took.draw) * 0.3;
    }
    /** what the picture on the screen was made with */
    #shown: PictureOptions | null = null;
    /** somebody has asked what is between the camera and the screens since it moved */
    #looked = false;
    /** the house has to be drawn once more, though nothing in it has changed but a screen behind glass */
    #again = false;
    #filming: ReturnType<typeof setTimeout> | undefined;
    /** how often something was drawn, and how often of these only the screens: for the tests */
    readonly drawn = {whole: 0, screens: 0, runs: 0};
    /** of the flow view, for the tests */
    get streams(): Moving['facts'] & {moves: boolean} {
        return {...this.#moving.facts, moves: this.#moving.moves};
    }
    /** bytes of moving pictures in the page's memory */
    get filmBytes(): number {
        return this.#materials?.own.moving ?? 0;
    }
    #show(): void {
        const o = this.#shown!, lit = this.#looked && !o.flow ? this.#telly!.lit(WHITE / o.exposure) : [];
        this.#picture!.show(this.#colors.selected, this.#colors.hovered, null, true, lit.length ? {lit, camera: this.rig.camera, o} : undefined);
        this.#pour(o.exposure);
    }
    /** What runs, over the picture that is there. */
    #pour(exposure: number): void {
        const picture = this.#picture!, moving = this.#moving, r = this.#stage!.renderer, {camera} = this.rig;
        if (moving.empty || !this.#house!.flow) return;
        moving.look(camera, this.rig.focus, picture.depth, r.domElement, r.getPixelRatio(), exposure);
        moving.at(performance.now() / 1000);
        moving.draw(r, camera);
    }
    /** The next picture of what runs: the house itself is not drawn again for it. */
    #stream(): void {
        if (this.#frame || !this.#width || !this.#shown || !this.isConnected) return;
        this.drawn.runs++;
        this.#show();
    }
    /** Waits for the next picture of a film, if there is one that somebody sees. */
    #film(): void {
        clearTimeout(this.#filming);
        this.#filming = undefined;
        // while something is drawn anyway the films go on with it
        if (this.#frame || !this.#width || document.hidden || !this.#looked || !this.#telly?.playing) return;
        const wait = this.#telly.wait(performance.now());
        if (wait < Infinity) this.#filming = setTimeout(() => requestAnimationFrame(t => this.#turn(t)), Math.max(0, wait - 8));
    }
    #turn(t: number): void {
        if (this.#frame || !this.#width || !this.#shown || !this.isConnected) return;
        const other = this.#telly!.turn(t);
        if (other === 'whole') {
            this.#again = true;
            return this.#draw(t);
        }
        if (other) {
            this.drawn.screens++;
            this.#show();
        }
        this.#film();
    }
    /** At the lawn where the house will stand, or at the house that was opened; never while somebody is building. */
    #firstLook(): void {
        const st = this.editor.store;
        if (st.doc.id !== this.#docId) {
            this.#docId = st.doc.id;
            this.#warming!.cold = true;
            this.#untouched = true;
            this.#framed = '';
            this.#housed = false;
            this.#elsewhere = false;
        }
        const changed = st.canUndo || this.#elsewhere;
        if (!this.#untouched || st.busy) return;
        // a house that grows by commands or on the plan stays in the picture; what is drawn here does not move the ground under the pointer
        if (changed && this.#framed && (this.editor.lastPointer?.view === '3d' || !Object.keys(st.doc.rooms).length)) return;
        const whole = this.#whole(), {min, max} = new Box3().setFromPoints([...whole]);
        const key = [...min, ...max, this.rig.camera.aspect].map(v => v.toFixed(2)).join();
        if (key === this.#framed) return;
        const grown = changed && !!this.#framed, first = grown && !this.#housed;
        this.#framed = key;
        this.#housed = Object.keys(st.doc.rooms).length > 0;
        if (grown && !first && this.rig.sees(whole)) return;
        // an empty lawn with some sky above it is an invitation, a green rectangle is not
        const {pose, focus} = this.rig.frame(whole, -0.55, !this.editor.model.parts.length ? -0.15 : this.editor.settings.levels === 'exploded' ? FANNED : -0.62, this.#margin());
        this.rig.fly(pose, focus, grown ? 450 : 0);
    }
    /** the storey one looks into */
    #standsOn(): Id {
        return (this.#walker!.active && this.#walker!.levelId) || this.editor.store.levelId;
    }
    /** The walker on the plan was moved or turned. */
    #steer = (to: {p?: Pt; yaw?: number}): void => {
        if (!this.#walker!.active) return;
        if (to.p) this.#walker!.place(to.p);
        if (to.yaw !== undefined) this.#walker!.face(to.yaw);
        this.invalidate();
    };
    #placeLamps(changed: boolean): boolean {
        const h = this.#house!, {settings} = this.editor, lamps = this.#lamps!;
        const at = this.rig.position.clone();
        // from outside the windows on this side count, else what is looked at
        if (settings.levels !== 'all' || settings.camera === 'walk') at.addScaledVector(this.rig.forward(), this.rig.focus);
        const lit = () => [...lamps.windows, '', ...lamps.blocks].join(), before = lit();
        const other = lamps.place(at, ref => h.liftOf(ref), id => h.shows(id), changed, () => h.panes());
        if (lit() !== before) h.relight();
        return other;
    }
    /** outlines and corners lie on the ground where it slopes; storeys that are lifted apart have no ground */
    #drape(): Drape | null {
        return this.#lift() ? null : drapeOf(this.editor.store.doc, this.editor.store.levelId);
    }
    #overlay(): void {
        const el = this.renderRoot.querySelector<SVGSVGElement>('svg.overlay')!;
        const walk = this.#walker!.active, ring = walk && this.#mode === 'none' ? this.#ring : null;
        const shapes: OverlayShape[] = ring ? [0.2, 0.035].map(r => ({
            type: 'line', closed: true, style: 'accent', elevation: ring.y + 0.01 - this.#base(),
            points: Array.from({length: 24}, (_, i) => ({x: ring.x + r * Math.cos(i * Math.PI / 12), y: ring.z + r * Math.sin(i * Math.PI / 12)})),
        })) : walk ? [] : (this.editor.tool?.overlay?.() ?? []).filter(s => s.view !== '2d');
        const turn = this.editor.store.doc.site.north - this.rig.yaw / DEG;
        this.renderRoot.querySelector('.rose')?.setAttribute('transform', `rotate(${turn.toFixed(1)})`);
        for (const x of this.renderRoot.querySelectorAll<SVGElement>('.upright')) x.setAttribute('transform', `rotate(${(-turn - Number(x.dataset.turn)).toFixed(1)} 0 -21)`);
        const cut = walk ? null : this.#cut(), floor = this.#floor(), up = this.#lift();
        const pr = new Projector(this.rig.camera, this.#width, this.#height, floor + up, cut && (e => this.#house!.liftOf(cut, floor + e) - up));
        const over = walk ? null : this.#drape();
        const {content, targets, chips} = drawOverlay(over ? drape(shapes, over) : shapes, pr, this.#hot, this.#touch, {
            pointer: this.#near, subject: shapes.length ? this.editor.tool?.subject?.() ?? null : null, before: this.#chips,
        });
        this.#targets = targets;
        this.#chips = chips;
        render(svg`${content}`, el as unknown as HTMLElement);
    }
}
customElements.define('sh-view3d', HouseView);
declare global { interface HTMLElementTagNameMap { 'sh-view3d': HouseView } }
