// Choosing a finish while the house shows it: everything tried on the same things is one undo step, whoever offers the choice.
import type {Editor} from '../app/editor.ts';
import {language, t} from '../i18n/index.ts';
import {paintAll, surfacesOf, wearing, sharedFinish} from '../model/commands/index.ts';
import type {FinishPatch, SharedFinish, Surface} from '../model/commands/index.ts';
import {materialDef} from '../materials/index.ts';
import type {EntityRef, Finish, HomeDoc} from '../model/types.ts';
import {paintWith} from './start.ts';

/** Writes what was chosen; with a `patch` only that was changed. `before`: the document at the beginning of the step. */
export type Put = (d: HomeDoc, f: Finish, patch: FinishPatch | undefined, before: HomeDoc) => void;
export const putOn = (refs: readonly EntityRef[]): Put => (d, f, patch, before) => paintAll(d, before, refs, f, patch);

export class Painting {
    readonly #editor: Editor;
    readonly #put: Put;
    /** the step that is open is this one, not somebody else's */
    #mine = false;
    #before: HomeDoc;
    /** changes since the beginning, as long as no whole finish was chosen: each preview starts from there again */
    #patch: FinishPatch | undefined;
    #whole = false;
    #more: ((d: HomeDoc) => void)[] = [];
    #off: () => void;
    last: Finish | undefined;

    constructor(editor: Editor, put: Put) {
        this.#editor = editor;
        this.#put = put;
        this.#before = editor.store.doc;
        // commit, cancel and undo all say so: the step is over, the next choice begins a new one
        this.#off = editor.store.subscribe(e => { if (e === 'history') this.#mine = false; });
        this.#begin();
    }
    #begin(): void {
        const {store} = this.#editor;
        store.begin(t('ui.insp.change', {what: t('ui.insp.finishes')}));
        this.#mine = true;
        this.#before = store.doc;
        this.#patch = undefined;
        this.#whole = false;
        this.#more = [];
    }
    choose(f: Finish, patch?: FinishPatch): void {
        if (!this.#mine) this.#begin();
        if (!patch) this.#whole = true;
        else if (!this.#whole) this.#patch = {...this.#patch, ...patch, ...(patch.params ? {params: {...this.#patch?.params, ...patch.params}} : {})};
        this.last = f;
        this.#more = [];
        this.#show();
    }
    /** The same on other things too, in the same step. */
    also(put: (d: HomeDoc) => void): void {
        if (!this.#mine) this.#begin();
        this.#more.push(put);
        this.#show();
    }
    #show(): void {
        const f = this.last, patch = this.#whole ? undefined : this.#patch;
        this.#editor.store.preview(d => {
            if (f) this.#put(d, f, patch, this.#before);
            for (const more of this.#more) more(d);
        });
    }
    end(): void {
        this.#off();
        if (this.#mine) this.#editor.store.commit();
        this.#mine = false;
    }
}

/** Which of the selected surfaces a material is meant for: the first that is made of such things, else the first. */
export const surfaceFor = (list: readonly Surface[], finish: Finish): Surface | undefined => {
    const {uses} = materialDef(finish.material);
    return list.find(s => uses.includes(s.use)) ?? list[0];
};
/** Several things selected that can be painted: then a finish that is chosen anywhere is chosen for them. */
export const surfacesSelected = (editor: Editor): Surface[] => (editor.store.selection.length > 1 ? surfacesOf(editor.store.doc, editor.store.selection) : []);
/** A finish named once (in the command palette): onto what is selected, and into the hand. */
export function chooseFinish(editor: Editor, f: Finish): void {
    paintWith(editor, f);
    const s = surfaceFor(surfacesSelected(editor), f);
    if (!s) return;
    const painting = new Painting(editor, putOn(s.refs));
    painting.choose(f);
    painting.end();
}
export const wornBy = (doc: HomeDoc, s: Surface): SharedFinish => sharedFinish(wearing(doc, s.refs));

/** How many of what: "4 Wände", "1 Raum". */
export const counted = (kind: string, n: number): string =>
    // German nouns keep their capital; an English list reads in lower case ("1 wall, 1 item, 1 door")
    `${n} ${n === 1 ? t(language() === 'en' ? `ui.insp.one.${kind}` : `ui.insp.kind.${kind}`) : t(`ui.insp.kinds.${kind}`)}`;
/** "Beide Seiten · 4 Wände", "Außenseiten · 3 von 4". */
export const surfaceLabel = (s: Surface): string =>
    `${t(`ui.insp.surface.${s.id}`)} · ${s.count < s.total ? t('ui.insp.nOf', {n: s.count, of: s.total}) : counted(s.kind, s.count)}`;
