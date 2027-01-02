// The editor: the store, the settings, the tools and the actions. Views and panels get this one object.
import type {PlantAge} from '../catalog/plants/ages.ts';
import {isLineShown, isShown} from '../catalog/fixed.ts';
import {techCategory} from '../catalog/groups.ts';
import {itemType} from '../catalog/index.ts';
import {CATEGORIES, categoryOf, hiddenLines, type TechCategory} from '../catalog/tech.ts';
import {restsOnRoof} from '../geom/on-roof.ts';
import {HouseBuilder} from '../build/house.ts';
import type {HouseModel} from '../build/types.ts';
import {pointInPolygon} from '../geom/vec.ts';
import {t, tx} from '../i18n/index.ts';
import {emptyHome} from '../model/doc.ts';
import {levelIdOf} from '../model/commands/edit.ts';
import {earthKnown, earthOf} from './earth.ts';
import type {EarthResult} from '../geom/earthwork.ts';
import {LOCKS, type Lock, isBuilt} from '../model/lock.ts';
import '../model/strings.ts';
import {Store} from '../model/store.ts';
import type {EntityRef, HomeDoc, Id, Item, Line, Pt} from '../model/types.ts';
import type {Hud, PlanPointer, Tool} from '../tools/types.ts';
import type {Mouse3dSettings, Push} from './mouse3d.ts';

export interface Settings {
    layout: '2d' | '3d' | 'split';
    theme: 'light' | 'dark' | 'auto';
    /** which storeys the 3D view shows: the current one (and what is below it), all, all lifted apart */
    levels: 'current' | 'all' | 'exploded';
    /** walls of the shown storey: whole; those between the camera and a room lowered, to 1.2 m (`half`) or nearly to the floor (`auto`); or all of them cut at 1.2 m */
    wallView: 'full' | 'half' | 'auto' | 'cut';
    /** 'sheer': its faces are see-through, their edges are drawn; the plan shows it like a whole one */
    showRoof: boolean | 'sheer';
    showCeilings: boolean;
    showFurniture: boolean;
    /** the categories of building services whose pipes and cables are shown: nobody wants to see them all the time */
    shownLines: readonly TechCategory[];
    /** the categories whose devices are hidden */
    hiddenTech: readonly TechCategory[];
    /** the flow view: this category stands out and everything else pales */
    flow: 'off' | TechCategory;
    showGrid: boolean;
    /** today's garden and the plan over each other: what goes, what is new, how much earth is dug off and filled up */
    compare: boolean;
    /** today's garden is on the screen, and it may be changed there */
    correct: boolean;
    /** plan exports show the whole plot, not only the house */
    exportGarden: boolean;
    /** 3D exports have the person's own pictures in them */
    exportPictures: boolean;
    /** the plan shows floors with their colour and joints */
    showFloors: boolean;
    showDimensions: boolean;
    /** the plan names the plants of the garden */
    showPlantNames: boolean;
    /** the plan shows the heights of the ground, its contour lines and where it falls */
    showTerrain: boolean;
    /** metres from one contour line to the next */
    contourStep: 0.1 | 0.25 | 0.5 | 1;
    /** the 3D view shows the garden as it is planted, or some years later */
    plantAge: PlantAge;
    snap: boolean;
    gridSize: number;
    /** hours, 0…24 */
    time: number;
    /** 1…365 */
    day: number;
    /** 3D camera */
    camera: 'orbit' | 'walk';
    quality: 'low' | 'medium' | 'high';
    /** What pointer and keys leave alone (model/lock.ts). As long as nobody has chosen, it goes by the device (`followDevice`). What holds just now is `Editor.lock`. */
    lock: Lock;
}

export const DEFAULT_SETTINGS: Settings = {
    layout: 'split', theme: 'auto', levels: 'current', wallView: 'auto', showRoof: true, showCeilings: false, showFurniture: true, shownLines: [], hiddenTech: [], flow: 'off', compare: false, correct: false,
    showGrid: true, exportGarden: true, exportPictures: true, showFloors: true, showDimensions: true, showPlantNames: false, showTerrain: true, contourStep: 0.25, plantAge: 'planted', snap: true, gridSize: 0.05, time: 14, day: 172, camera: 'orbit', quality: 'high', lock: 'off',
};

/** what the 3D view changes by itself to show what one works on */
const FOLLOWING = ['levels', 'showRoof'] as const;
export type KeptSettings = Partial<Settings> & {/** how versions before the three steps kept the lock */ locked?: boolean};
/** That everything is locked is explained to one who taps again and again, but not each time. Milliseconds. */
const EXPLAIN = 30_000;

/** Something the user can do: a toolbar button, a menu entry, a shortcut, a line in the command palette. */
export interface Action {
    id: string;
    /** i18n key */
    label: string;
    icon?: string;
    /** 'Ctrl+Z', 'W', 'Shift+R'… several: 'Delete|Backspace' */
    shortcut?: string;
    /** i18n key of other words one would search for */
    words?: string;
    group: 'file' | 'edit' | 'view' | 'tool' | 'level' | 'object' | 'help';
    /** Does it change the house? Where everything is locked it then says so instead. Left out: those of the groups 'edit' and 'object' do. */
    changes?: boolean;
    enabled?(): boolean;
    checked?(): boolean;
    /** `at`: the place that was meant, when it is run from a menu opened there */
    run(at?: PlanPointer): void | Promise<void>;
    /** a switch for a panel: opens it, and never puts it away */
    show?(): void;
}

export type EditorEvent = 'settings' | 'tool' | 'overlay' | 'model' | 'actions' | 'toast' | 'camera' | 'eye' | 'held' | 'cap' | 'earth';

export interface Toast { text: string; kind: 'info' | 'success' | 'error'; action?: Offer; /** a second way out */ other?: Offer }
export interface Offer { label: string; run(): void }

/** Is there nothing in it? */
const isBare = (d: HomeDoc): boolean => {
    for (const all of [d.walls, d.items, d.roofs, d.zones, d.stairs, d.barriers, d.lines, d.underlays]) for (const _ in all) return false;
    return true;
};

export class Editor {
    readonly store: Store;
    readonly actions = new Map<string, Action>();
    readonly tools = new Map<string, Tool>();
    #builder = new HouseBuilder();
    #settings: Settings;
    #tool: Tool | null = null;
    #asked: (() => Hud | null) | null = null;
    #listeners = new Set<(e: EditorEvent) => void>();
    /** what the user chose by hand: the view following the work leaves it alone */
    #chosen = new Set<keyof Settings>();
    /** how the storeys were shown before they were lifted apart, and whether by hand */
    #together: {levels: Settings['levels']; chosen: boolean} = {levels: 'current', chosen: false};
    /** the last toast, for the shell */
    toast: Toast | null = null;
    /** asks the 3D view (and the plan) to move there; set, then emitted as 'camera' */
    cameraRequest: {to: 'fit' | 'top' | 'selection' | 'north' | 'south' | 'east' | 'west' | 'room'; id?: Id; /** asked for by hand: asked twice in a row, the plan shows everything there is */ press?: boolean} | null = null;
    /** What floats over the views and asks not to be looked through (window coordinates): a view that has to show something shows it beside. `brief`: also what is open only for the moment. */
    readonly floating = new Set<(brief: boolean) => readonly DOMRect[]>();
    /** what the view has to say in the hint line, instead of the tool */
    viewHint: string | null = null;
    /** the last pointer position over a view, for the HUD and for pasting */
    lastPointer: PlanPointer | null = null;
    /** where something was last taken with a press: from there one goes on to what lies below it */
    lastPress: PlanPointer | null = null;

    /** The 3D view draws coarser while something moves, because the machine is slow; for the view menu. */
    eased = false;
    /** where the next walk begins: at a point of the current storey, or in a room or a part of the garden (`into`: its id), on whichever storey; read by the 3D view */
    walkAt: {p?: Pt; into?: Id} | null = null;
    /** who walks: where, which way and how wide they look (radians, across); null when nobody does. `steer` moves or turns them. */
    eye: {p: Pt; yaw: number; fov: number; steer(to: {p?: Pt; yaw?: number}): void} | null = null;
    setEye(eye: Editor['eye']): void {
        const a = this.eye;
        if (a === eye || (a && eye && a.p.x === eye.p.x && a.p.y === eye.p.y && a.yaw === eye.yaw && a.fov === eye.fov)) return;
        this.eye = eye;
        this.emit('eye');
    }
    /** How the cap of a 3D mouse is pushed just now, and which view that moves; null while it rests. The views read it with every picture; the event 'cap' only tells that it begins or ends, or that the device came or went. */
    cap: {push: Push; view: '2d' | '3d'; moves: Mouse3dSettings['moves']} | null = null;
    setCap(cap: Editor['cap']): void {
        const news = !cap !== !this.cap || cap?.view !== this.cap?.view;
        this.cap = cap;
        if (news) this.emit('cap');
    }
    /** Into the house on foot; without a place into the selected room or the biggest one, and out again when one is in it already. */
    walk(at?: {p?: Pt; into?: Id}): void {
        if (this.#settings.camera === 'walk' && !at) return this.set({camera: 'orbit'});
        const one = this.store.selection[0];
        this.walkAt = at ?? (one?.kind === 'room' ? {into: one.id} : null);
        this.set({camera: 'walk'});
    }
    /** Into a room, or onto a terrace, at eye level: from outside, from the plan, or from the room one is in. Its storey comes along. */
    stepInto(id: Id): void {
        const {doc, selection} = this.store, place = doc.rooms[id] ?? doc.zones[id];
        if (!place) return;
        // what is selected on another storey would keep its handles there
        const stays = selection.filter(r => levelIdOf(doc, r) === place.levelId);
        if (stays.length !== selection.length) this.store.select(stays);
        if (this.#settings.camera === 'walk') this.lookAt({to: 'room', id});
        else this.walk({into: id});
    }
    ease(on: boolean): void {
        if (on === this.eased) return;
        this.eased = on;
        this.emit('settings');
    }

    constructor(store: Store = new Store(emptyHome()), settings: Partial<Settings> = {}) {
        this.store = store;
        this.#settings = {...DEFAULT_SETTINGS, ...settings};
        this.#bare = isBare(store.doc);
        store.subscribe(e => {
            if (e === 'doc') {
                this.#lookForHouse();
                this.emit('model');
            }
            // whatever selects something by itself: where everything is locked nothing is in hand
            if (e === 'selection' && this.lock === 'all' && store.selection.length) return store.select([]);
            // picking a storey says that one wants to see it; storeys that come and go during a drag, or on another device, say nothing
            if (e === 'level' && !store.busy && !store.following) this.lookInto();
            if (e === 'selection' && !store.following) this.#follow(this.#shownBySelection());
            if (e === 'doc' || e === 'selection' || e === 'level') this.emit('overlay');
        });
    }

    /** The current storey, cut open, whatever was chosen before (storeys lifted apart stay so: there every storey can be seen). True when that opened the house. */
    lookInto(): boolean {
        // on foot one sees every storey anyway, and outside again it is as it was
        if (this.#settings.levels !== 'all' || this.#settings.camera === 'walk') return false;
        this.#chosen.delete('levels');
        this.#follow('storey');
        return this.#settings.levels !== 'all';
    }
    /** The whole house from outside, with its roof. A look at it, no decision: the view goes on following the work. */
    showWhole(): void {
        for (const k of FOLLOWING) this.#chosen.delete(k);
        this.#apply({levels: 'all', showRoof: true, camera: 'orbit'});
    }
    /** Another house has been opened: it is seen from outside with its roof, however the last one, or this one last time, was looked at. An empty lawn shows the storey one will draw on. */
    arrive(): void {
        const {walls, items, roofs, zones} = this.store.doc;
        if (this.#drawn) this.#relock(() => (this.#drawn = false));
        this.showWhole();
        if (this.#settings.flow !== 'off') this.#apply({flow: 'off'});
        if ([walls, items, roofs, zones].every(x => !Object.keys(x).length)) this.#apply({levels: 'current'});
    }
    /** Lifts the storeys apart, or puts them together again as they were before. */
    fan(): void {
        if (this.#settings.levels !== 'exploded') return this.set({levels: 'exploded', camera: 'orbit'});
        const {levels, chosen} = this.#together;
        if (!chosen) this.#chosen.delete('levels');
        this.#apply({levels, camera: 'orbit'});
    }
    /** The 3D view shows what one works on, unless the user has decided otherwise. */
    #follow(what: 'house' | 'storey' | undefined): void {
        if (!what || this.store.busy) return;
        const want: Partial<Settings> = what === 'house' ? {levels: 'all', showRoof: true} : {levels: 'current'};
        for (const k of Object.keys(want) as (keyof Settings)[]) if (this.#chosen.has(k) || want[k] === this.#settings[k]) delete want[k];
        if (Object.keys(want).length) this.#apply(want);
    }
    #shownBySelection(): 'house' | 'storey' | undefined {
        const {doc, levelId, selection} = this.store, one = selection[0];
        if (one?.kind === 'item' || one?.kind === 'stair') {
            const e = one.kind === 'item' ? doc.items[one.id] : doc.stairs[one.id];
            // panels on the roof are gone with it when one looks into the rooms
            if (one.kind === 'item' && itemType(doc.items[one.id]?.type ?? '')?.onRoof && restsOnRoof(doc, doc.items[one.id]!)) return 'house';
            // what stands in the garden is seen from outside as well
            return e && Object.values(doc.rooms).some(r => r.auto && r.levelId === e.levelId && pointInPolygon(e, r.polygon)) ? 'storey' : undefined;
        }
        if (one?.kind === 'room') return doc.rooms[one.id]?.auto ? 'storey' : undefined;
        const roof = one?.kind === 'roof' ? doc.roofs[one.id] : one?.kind === 'dormer' || one?.kind === 'dormerWindow' ? doc.roofs[doc.dormers[one.kind === 'dormer' ? one.id : one.id.slice(0, one.id.lastIndexOf(':'))]?.roofId ?? '']
            : undefined;
        if (one?.kind === 'roofWindow') return levelIdOf(doc, one) === levelId ? undefined : 'house';
        return roof && roof.levelId !== levelId ? 'house' : undefined;
    }

    /** The selected pieces and lines: they are seen whatever is switched off. */
    get inHand(): ReadonlySet<Id> {
        return new Set(this.store.selection.flatMap(r => (r.kind === 'item' || r.kind === 'line' ? [r.id] : [])));
    }
    /** The categories whose devices are not to be seen just now: the hidden ones, but never the one whose flow is looked at. */
    get techAway(): readonly TechCategory[] {
        const {hiddenTech, flow} = this.#settings;
        return hiddenTech.some(c => c === flow) ? hiddenTech.filter(c => c !== flow) : hiddenTech;
    }
    /** The same for pipes and cables. */
    get linesAway(): readonly TechCategory[] {
        return hiddenLines(this.#settings).filter(id => id !== this.#settings.flow);
    }
    /** A line of a category is about to be drawn or put down: all of them are shown, one draws and snaps to what one sees. null: a medium of a newer version, always shown. */
    showTech(category: TechCategory | null): void {
        const {shownLines} = this.#settings;
        if (category && !shownLines.includes(category)) this.set({shownLines: [...shownLines, category]});
    }
    /** A device of a category is taken in hand. */
    showDevices(category: TechCategory | null): void {
        if (!category || !this.#settings.hiddenTech.includes(category)) return;
        this.set({hiddenTech: this.#settings.hiddenTech.filter(c => c !== category)});
        this.notify(t('model.tech.back', {name: tx(CATEGORIES.find(c => c.id === category)!.name)}));
    }
    /** What the plan shows of the ground: metres between contour lines. */
    get terrainShown(): number | undefined {
        return this.#settings.showTerrain ? this.#settings.contourStep : undefined;
    }
    showsLine(l: Pick<Line, 'id' | 'medium'>): boolean {
        return isLineShown(l, this.linesAway, this.inHand);
    }
    /** Is a piece there to be seen and taken, or is it switched off with the furniture or with its category? */
    shows(i: Pick<Item, 'id' | 'type'>): boolean {
        const {showFurniture} = this.#settings, away = this.techAway;
        return (showFurniture && !away.length) || isShown(i, showFurniture, this.inHand, away);
    }
    /** Pieces and lines are taken in hand: nobody puts down what then vanishes. */
    welcome(pieces: readonly Pick<Item, 'id' | 'type'>[], lines: readonly Pick<Line, 'medium'>[] = []): void {
        if (this.#settings.hiddenTech.length) for (const c of new Set(pieces.map(i => techCategory(i.type)))) this.showDevices(c);
        for (const c of new Set(lines.map(l => categoryOf(l.medium)))) this.showTech(c);
        if (this.#settings.showFurniture || pieces.every(i => isShown(i, false))) return;
        this.set({showFurniture: true});
        this.notify(t('model.furniture.back'));
    }

    #wallInHand: Id | null = null;
    /** The wall a tool works on, which stays up in the 3D view however the others give way. */
    get wallInHand(): Id | null {
        return this.#wallInHand;
    }
    /** For a tool that lays something on a wall: that one stays up until another one, or null, is named. Another tool lets go of it. */
    holdWall(id: Id | null): void {
        if (id === this.#wallInHand) return;
        this.#wallInHand = id;
        this.emit('overlay');
    }

    /** nothing has been drawn or put there yet */
    #bare: boolean;
    /** The house was begun by hand on the empty lawn, and is still being drawn: nobody is shut out of it after the first wall. Ends with the next house, the next start, and when the lock is set. */
    #drawn = false;
    #lookForHouse(): void {
        const bare = isBare(this.store.doc);
        if (bare === this.#bare) return;
        this.#relock(() => {
            this.#bare = bare;
            this.#drawn = !bare && !!this.#tool && !this.#tool.looks;
        });
    }
    /** What is locked now. On an empty lawn there is nothing to lock. */
    get lock(): Lock {
        return this.looksBack ? 'all' : this.#bare || this.#drawn ? 'off' : this.#settings.lock;
    }
    /** Today's garden is only looked at: what one takes there by mistake would falsify what the plan is measured against. */
    get looksBack(): boolean {
        return this.store.doc.asIs?.shows === true && !this.#settings.correct;
    }
    get locked(): boolean {
        return this.lock !== 'off';
    }
    /** Is there anything to lock? */
    get lockable(): boolean {
        return !this.#bare;
    }
    /** The one question of the views and of whatever takes things by hand: is it locked? Tools that draw, and the brush, are taken on purpose and meet everything. */
    held(r: EntityRef | null | undefined): boolean {
        const {lock} = this;
        return !!r && lock !== 'off' && (this.#tool?.id ?? 'select') === 'select' && (lock === 'all' || isBuilt(this.store.doc, r));
    }
    /** By the person: from now on it stays as it is on this device. */
    setLock(to: Lock): void {
        // today's garden has a lock of its own
        if (this.looksBack && to === 'off') return this.set({correct: true});
        const was = this.lock;
        this.#chosen.add('lock');
        this.#relock(() => {
            this.#drawn = false;
            this.#settings = {...this.#settings, lock: to};
        });
        // what is kept may have changed although nothing is to be seen of it
        if (this.lock === was) this.emit('settings');
        else this.notify(t(to === 'off' ? `lock.undone.${was}` : `lock.done.${to}`));
    }
    /**
     * A phone is for looking and is easily touched by mistake: as long as nobody has chosen, everything is locked there and nothing elsewhere.
     * A window that becomes one while somebody works in it is left alone until the next start.
     */
    followDevice(phone: boolean): void {
        const working = this.#followed && (this.store.canUndo || this.store.busy || this.store.selection.length > 0 || (!!this.#tool && !this.#tool.looks && !this.#bare));
        this.#followed = true;
        if (this.#chosen.has('lock') || (phone && working)) return;
        this.#relock(() => (this.#settings = {...this.#settings, lock: phone ? 'all' : 'off'}));
    }
    /** the device has been looked at once; what can be undone then is from the last time */
    #followed = false;
    #relock(change: () => void): void {
        const was = this.lock;
        change();
        const now = this.lock;
        if (now === was) return;
        if (now !== 'off') {
            // no half-drawn wall stays in the hand, and nothing locked is left lit or with handles
            if (now === 'all' ? !this.#tool?.looks || this.#tool.id === 'select' : this.#tool?.builds || (this.#tool?.id === 'select' && this.store.busy)) this.setTool('select');
            const {doc, selection} = this.store, free = now === 'all' ? [] : selection.filter(r => !isBuilt(doc, r));
            if (free.length !== selection.length) this.store.select(free);
            this.store.setHover(null);
        }
        this.emit('settings');
    }
    /** Where everything is locked: says so and offers to unlock; `then` is done when that is taken. */
    refuse(then?: () => void): void {
        this.#explained = Date.now();
        if (this.looksBack) return this.notify(t('asis.refused'), 'info', {label: t('asis.correct'), run: () => { this.set({correct: true}); then?.(); }});
        this.notify(t('lock.refused.all'), 'info', {label: t('lock.open'), run: () => {
            this.setLock('off');
            then?.();
        }});
    }
    #explained = -Infinity;
    /** A click met nothing but what is locked: the lock shows that it is the reason, and in words now and then. */
    knock(): void {
        this.emit('held');
        if (this.lock === 'all' && Date.now() - this.#explained > EXPLAIN) this.refuse();
    }
    /** Would this command be refused where everything is locked? */
    changes(a: Pick<Action, 'group' | 'changes'>): boolean {
        return a.changes ?? (a.group === 'edit' || a.group === 'object');
    }

    subscribe(fn: (e: EditorEvent) => void): () => void {
        this.#listeners.add(fn);
        return () => this.#listeners.delete(fn);
    }
    emit(e: EditorEvent): void {
        for (const fn of Array.from(this.#listeners)) fn(e);
    }

    /** Cut and fill between today's garden and the plan, as far as it is known; 'earth' tells when it is. While something is pulled at it stays as it was. */
    get earth(): EarthResult | null {
        const {doc, busy} = this.store;
        if (!doc.asIs) return this.#earth = null;
        const now = earthKnown(doc);
        if (now !== undefined) return this.#earth = now;
        if (!busy) void earthOf(doc).then(() => { if (this.store.doc === doc) this.emit('earth'); });
        return this.#earth;
    }
    #earth: EarthResult | null = null;
    /** a line across the garden, for the section through both grounds */
    cutLine: {a: Pt; b: Pt} | null = null;

    /** The built house; only what changed is built again. */
    get model(): HouseModel {
        return this.#builder.build(this.store.doc);
    }
    rebuild(): void {
        this.#builder.invalidate();
        this.emit('model');
    }

    get settings(): Readonly<Settings> {
        return this.#settings;
    }
    /** What is worth keeping for the next start: all settings, but not which part of the house was looked at (`arrive`). */
    get keep(): KeptSettings {
        const kept: KeptSettings = {...this.#settings};
        for (const k of FOLLOWING) delete kept[k];
        // what nobody has chosen may be different tomorrow, on a phone for one
        if (!this.#chosen.has('lock')) delete kept.lock;
        // nobody wakes up in a room, or in a house that is pale
        delete kept.camera;
        delete kept.flow;
        delete kept.compare;
        delete kept.correct;
        delete kept.plantAge;
        return kept;
    }
    /** Takes `keep` back, from whichever version of the program. */
    restore(kept: KeptSettings): void {
        // older versions stored "not locked" for everybody: that was no choice
        const lock = LOCKS.find(x => x === kept.lock) ?? (kept.locked === true ? 'building' : null);
        if (lock) {
            this.#chosen.add('lock');
            this.#relock(() => (this.#settings = {...this.#settings, lock}));
        }
        const known = Object.entries(kept).filter(([k]) => k in DEFAULT_SETTINGS && k !== 'lock' && k !== 'camera' && k !== 'flow' && k !== 'compare' && k !== 'correct' && k !== 'plantAge' && !(FOLLOWING as readonly string[]).includes(k));
        if (!known.length) return;
        const {hiddenTech, shownLines, ...rest} = Object.fromEntries(known) as Partial<Settings>;
        const valid = (list: unknown): TechCategory[] => CATEGORIES.map(c => c.id).filter(id => Array.isArray(list) && list.includes(id));
        this.set({...rest, hiddenTech: valid(hiddenTech), shownLines: valid(shownLines)});
    }
    /** By the user, or in the user's name. */
    set(patch: Partial<Omit<Settings, 'lock'>>): void {
        if ('quality' in patch) this.eased = false;
        if (patch.levels === 'exploded' && this.#settings.levels !== 'exploded') this.#together = {levels: this.#settings.levels, chosen: this.#chosen.has('levels')};
        for (const k of FOLLOWING) if (k in patch) this.#chosen.add(k);
        const before = this.#settings.flow;
        this.#apply(patch);
        // who looks at what flows clicks on taps, and does not want to build a wall there
        if (before === 'off' && this.#settings.flow !== 'off' && this.#tool?.builds && this.#tool.id !== 'line') this.setTool('select');
    }
    #apply(patch: Partial<Settings>): void {
        this.#settings = {...this.#settings, ...patch};
        this.emit('settings');
    }

    registerTool(tool: Tool): void {
        this.tools.set(tool.id, tool);
    }
    get tool(): Tool | null {
        return this.#tool;
    }
    setTool(id: string, options?: unknown): void {
        const next = this.tools.get(id);
        if (!next) return;
        // on purpose or not, that is hard to tell where nothing is to be changed at all: it is asked
        if (this.lock === 'all' && !next.looks) return this.refuse(() => this.setTool(id, options));
        // who takes a tool for walls wants to build: that is no slip
        if (next.builds && this.lock === 'building') this.setLock('off');
        this.#asked = null;
        this.#tool?.deactivate?.();
        this.#wallInHand = null;
        this.#tool = next;
        // the light on what the last tool pointed at would stay on: most tools never touch it
        this.store.setHover(null);
        next.activate?.(this, options);
        this.#follow(next.shows);
        this.emit('tool');
        this.emit('overlay');
    }
    /** For the views. The tool is told, then everybody redraws the overlay. */
    pointer(type: 'down' | 'move' | 'up' | 'doubleClick', e: PlanPointer): void {
        this.lastPointer = e;
        if (type === 'down') {
            this.#asked = null;
            this.lastPress = e;
        }
        this.#tool?.[type]?.(e);
        this.emit('overlay');
    }
    /**
     * A view asks for a number that belongs to no tool (a dimension chain): its field stands before the tool's own until `ask(null)`, Esc,
     * another tool or the next press. The source is read anew each time; null from it ends the question.
     */
    ask(source: (() => Hud | null) | null): void {
        this.#asked = source;
        this.emit('overlay');
    }
    /** The fields at the pointer. */
    get hud(): Hud | null {
        const asked = this.#asked?.();
        if (asked) return asked;
        this.#asked = null;
        return this.#tool?.hud?.() ?? null;
    }
    /** Esc. */
    cancel(): void {
        if (this.#asked) this.#asked = null;
        else if (!this.#tool?.cancel?.()) {
            if (this.#tool && this.#tool.id !== 'select') this.setTool('select');
            // nothing was in the hand
            else if (this.#settings.flow !== 'off') this.set({flow: 'off'});
        }
        this.emit('overlay');
    }

    registerAction(...list: Action[]): void {
        for (const a of list) this.actions.set(a.id, a);
        this.emit('actions');
    }
    run(id: string, at?: PlanPointer): void {
        const a = this.actions.get(id);
        if (!a || !(a.enabled?.() ?? true)) return;
        if (this.lock === 'all' && this.changes(a)) return this.refuse();
        void a.run(at);
    }

    notify(text: string, kind: Toast['kind'] = 'info', action?: Offer, other?: Offer): void {
        this.toast = {text, kind, ...(action ? {action} : {}), ...(other ? {other} : {})};
        this.emit('toast');
    }
    lookAt(request: NonNullable<Editor['cameraRequest']>): void {
        this.cameraRequest = request;
        this.emit('camera');
    }
}
