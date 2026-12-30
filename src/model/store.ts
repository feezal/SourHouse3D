// The open document, its history and the selection. Views subscribe; every change goes through `update`.
import {produce, setAutoFreeze} from 'immer';
import {COLLECTION, windowInDormer} from './doc.ts';
import type {EntityRef, HomeDoc, Id, RefKind, RefMap} from './types.ts';

setAutoFreeze(true);

export type Recipe = (draft: HomeDoc) => void;
/** Runs after a recipe on the same draft (rooms from walls, orphans removed…). `before` is the document before it. */
export type Reconciler = (draft: HomeDoc, before: HomeDoc) => void;

/** A state the way back leads to, and what was done to it. */
export interface Step {
    doc: HomeDoc;
    label: string;
}

export interface StoreState {
    doc: HomeDoc;
    levelId: Id;
    selection: readonly EntityRef[];
    hover: EntityRef | null;
}

export type StoreEvent = 'doc' | 'selection' | 'hover' | 'level' | 'history';

const LIMIT = 300;

/** Where in `next` a number is none (NaN, Infinity); null: nowhere. Looks only at what is not shared with `was`, so a drag pays for what it drags. */
function unsound(next: unknown, was: unknown, path = ''): string | null {
    if (typeof next === 'number') return Number.isFinite(next) ? null : `${path} = ${next}`;
    if (next === was || typeof next !== 'object' || next === null) return null;
    const old = (typeof was === 'object' && was !== null ? was : {}) as Record<string, unknown>;
    for (const [k, v] of Object.entries(next)) {
        const found = unsound(v, old[k], path ? `${path}.${k}` : k);
        if (found) return found;
    }
    return null;
}

export class Store {
    #doc: HomeDoc;
    #levelId: Id;
    #selection: readonly EntityRef[] = [];
    #hover: EntityRef | null = null;
    #undo: Step[] = [];
    #redo: Step[] = [];
    #open: Step | null = null;
    #listeners = new Set<(e: StoreEvent) => void>();
    #reconcilers: Reconciler[] = [];
    #following = false;

    constructor(doc: HomeDoc) {
        this.#doc = doc;
        this.#levelId = Store.#startLevel(doc);
    }

    static #startLevel(doc: HomeDoc): Id {
        return (doc.levels.find(l => l.elevation >= -0.01) ?? doc.levels[0])?.id ?? '';
    }

    get doc(): HomeDoc {
        return this.#doc;
    }
    get levelId(): Id {
        return this.#levelId;
    }
    get selection(): readonly EntityRef[] {
        return this.#selection;
    }
    get hover(): EntityRef | null {
        return this.#hover;
    }
    get canUndo(): boolean {
        return this.#undo.length > 0;
    }
    get canRedo(): boolean {
        return this.#redo.length > 0;
    }
    get undoLabel(): string | undefined {
        return this.#undo.at(-1)?.label;
    }
    get redoLabel(): string | undefined {
        return this.#redo.at(-1)?.label;
    }
    /** The last steps, the youngest at the end, also the one being made: to be kept with the document. */
    steps(n: number): readonly Step[] {
        return (this.#open && this.#open.doc !== this.#doc ? [...this.#undo, this.#open] : this.#undo).slice(-n);
    }
    /** Inside `follow`: what is told now was done somewhere else, and says nothing about what somebody wants to see here. */
    get following(): boolean {
        return this.#following;
    }
    /** inside begin()…commit() */
    get busy(): boolean {
        return this.#open !== null;
    }

    subscribe(fn: (e: StoreEvent) => void): () => void {
        this.#listeners.add(fn);
        return () => this.#listeners.delete(fn);
    }
    #emit(e: StoreEvent): void {
        for (const fn of Array.from(this.#listeners)) fn(e);
    }

    addReconciler(fn: Reconciler): void {
        this.#reconcilers.push(fn);
    }

    /** One undoable step — or, between begin() and commit(), a part of it. */
    update(label: string, recipe: Recipe): void {
        const before = this.#doc;
        const next = this.#sound(label, this.#apply(before, recipe), before);
        if (next === before) return;
        if (!this.#open) this.#push({doc: before, label});
        this.#doc = next;
        this.#prune();
        this.#emit('doc');
        this.#emit('history');
    }

    #apply(base: HomeDoc, recipe: Recipe): HomeDoc {
        return produce(base, draft => {
            recipe(draft as HomeDoc);
            for (const fn of this.#reconcilers) fn(draft as HomeDoc, base);
        });
    }

    /** What a recipe would make of a document, rooms and all, without touching the open one: for whoever tries several things first. */
    derive(base: HomeDoc, recipe: Recipe): HomeDoc {
        const next = this.#apply(base, recipe), wrong = unsound(next, base);
        if (wrong) throw new Error(`no number: ${wrong}`);
        return next;
    }
    /**
     * The last door before the house is kept: a number that is none would cost its owner the wall or the roof it belongs to, because that is
     * left out when the house is opened again. The change is refused and the document stays as it was; the error is loud, for the fault is
     * where the number was made.
     */
    #sound(label: string, next: HomeDoc, before: HomeDoc): HomeDoc {
        const wrong = unsound(next, before);
        if (!wrong) return next;
        console.error(`"${label}" refused, no number: ${wrong}`);
        return before;
    }
    /** Takes over what was made with `derive`, as one step. */
    adopt(label: string, next: HomeDoc): void {
        this.update(label, d => {
            const now = this.#doc as unknown as Record<string, unknown>, to = d as unknown as Record<string, unknown>;
            for (const [k, v] of Object.entries(next)) if (now[k] !== v) to[k] = v;
        });
    }

    #push(e: Step): void {
        this.#undo.push(e);
        if (this.#undo.length > LIMIT) this.#undo.shift();
        this.#redo = [];
    }

    /** Start a drag: all updates until commit() are one step. */
    begin(label: string): void {
        if (this.#open) this.commit();
        this.#open = {doc: this.#doc, label};
    }
    /** During a drag: apply the recipe to the document as it was at begin(), dropping what the drag did so far. */
    preview(recipe: Recipe): void {
        // undone, or another house was opened, while the hand is still moving: what it does now belongs to no step and could not be undone
        if (!this.#open) return;
        const next = this.#sound(this.#open.label, this.#apply(this.#open.doc, recipe), this.#doc);
        if (next === this.#doc) return;
        this.#doc = next;
        this.#prune();
        this.#emit('doc');
    }
    commit(): void {
        const open = this.#open;
        this.#open = null;
        if (open && open.doc !== this.#doc) this.#push(open);
        this.#emit('history');
    }
    cancel(): void {
        const open = this.#open;
        this.#open = null;
        if (open && open.doc !== this.#doc) {
            this.#doc = open.doc;
            this.#prune();
            this.#emit('doc');
        }
        this.#emit('history');
    }

    undo(): void {
        if (this.#open) return this.cancel();
        const e = this.#undo.pop();
        if (!e) return;
        this.#redo.push({doc: this.#doc, label: e.label});
        this.#doc = e.doc;
        this.#prune();
        this.#emit('doc');
        this.#emit('history');
    }
    redo(): void {
        if (this.#open) return;
        const e = this.#redo.pop();
        if (!e) return;
        this.#undo.push({doc: this.#doc, label: e.label});
        this.#doc = e.doc;
        this.#prune();
        this.#emit('doc');
        this.#emit('history');
    }

    #replace(doc: HomeDoc, steps: readonly Step[]): void {
        this.#open = null;
        this.#undo = [...steps];
        this.#redo = [];
        this.#doc = produce(doc, draft => {
            for (const fn of this.#reconcilers) fn(draft as HomeDoc, doc);
        });
    }
    /**
     * The same house as somebody else has changed it, on another device or in another window: storey and selection stay, as far as they still
     * exist. The history starts over, because its steps would take back what the others have done.
     */
    follow(doc: HomeDoc): void {
        this.#following = true;
        try {
            this.#replace(doc, []);
            this.#prune();
            this.#emit('doc');
            this.#emit('history');
        } finally {
            this.#following = false;
        }
    }
    /** Another document (new, opened). The history starts over, or goes on with the steps that were kept with it. */
    load(doc: HomeDoc, steps: readonly Step[] = []): void {
        this.#replace(doc, steps);
        this.#levelId = Store.#startLevel(this.#doc);
        this.#selection = [];
        this.#hover = null;
        this.#emit('doc');
        this.#emit('level');
        this.#emit('selection');
        this.#emit('history');
    }

    setLevel(id: Id): void {
        if (id === this.#levelId || !this.#doc.levels.some(l => l.id === id)) return;
        this.#levelId = id;
        this.#emit('level');
    }

    select(refs: readonly EntityRef[]): void {
        // a tool selects what it has just drawn, which may have been refused or merged away: nobody may ask for what is not there
        const there = refs.filter(r => entityOf(this.#doc, r));
        if (there.length === 0 && this.#selection.length === 0) return;
        this.#selection = there.length === refs.length ? refs : there;
        this.#emit('selection');
    }
    toggleSelect(ref: EntityRef): void {
        const rest = this.#selection.filter(r => r.kind !== ref.kind || r.id !== ref.id);
        this.select(rest.length === this.#selection.length ? [...rest, ref] : rest);
    }
    isSelected(kind: EntityRef['kind'], id: Id): boolean {
        return this.#selection.some(r => r.kind === kind && r.id === id);
    }
    setHover(ref: EntityRef | null): void {
        const h = this.#hover;
        if (h === ref || (h && ref && h.kind === ref.kind && h.id === ref.id && h.part === ref.part)) return;
        this.#hover = ref;
        this.#emit('hover');
    }

    /** Drop references to what no longer exists. */
    #prune(): void {
        if (!this.#doc.levels.some(l => l.id === this.#levelId)) {
            this.#levelId = Store.#startLevel(this.#doc);
            this.#emit('level');
        }
        const alive = this.#selection.filter(r => entityOf(this.#doc, r));
        if (alive.length !== this.#selection.length) {
            this.#selection = alive;
            this.#emit('selection');
        }
        if (this.#hover && !entityOf(this.#doc, this.#hover)) {
            this.#hover = null;
            this.#emit('hover');
        }
    }
}

/** What a reference means. A window of a dormer is only to be read: it is changed in its dormer. */
export function entityOf<K extends RefKind>(doc: HomeDoc, ref: {kind: K; id: Id}): RefMap[K] | undefined {
    const {kind, id}: {kind: RefKind; id: Id} = ref;
    if (kind !== 'dormerWindow') return (doc[COLLECTION[kind]] as Record<Id, unknown>)[id] as RefMap[K] | undefined;
    const x = windowInDormer(doc, id);
    if (!x) return undefined;
    const {locked, hidden} = x.dormer;
    return {...x.window, id, dormerId: x.dormer.id, ...(locked ? {locked} : {}), ...(hidden ? {hidden} : {})} as RefMap[K];
}
