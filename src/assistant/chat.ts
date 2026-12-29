// The conversation: what the person said, what came back, the steps in between, and the loop that carries them out.
import type {Editor} from '../app/editor.ts';
import type {HomeDoc, Id} from '../model/types.ts';
import {levelOf} from '../model/doc.ts';
import {said, selectionText} from './describe.ts';
import {systemText} from './knowledge.ts';
import type {Photo} from './photos.ts';
import {ProviderError, type Content, type Hearing, type Provider, type Result, type Session, type Trouble, type Usage} from './provider.ts';
import {Refs} from './refs.ts';
import {readHouse, TOOLS, useTool, type Photograph, type Workplace} from './tools.ts';

export type StepState = 'coming' | 'running' | 'done' | 'partly' | 'failed';
export type Piece =
    | {kind: 'text'; text: string}
    | {kind: 'note'; text: string}
    | {kind: 'step'; id: string; tool: string; /** the model's own words for it, if it has any */ summary: string; state: StepState; picture?: string};
export type End = 'done' | 'stopped' | 'cut' | 'full' | 'refused' | 'long' | Trouble;

export interface Mine { who: 'me'; id: number; text: string; photos: {id: string; name: string; thumb: string}[] }
export interface Answer {
    who: 'it';
    id: number;
    pieces: Piece[];
    /** undefined while it is going on */
    end?: End;
    /** what the provider said, for the curious */
    detail?: string;
    /** steps in the house, and the document after the last one */
    steps: number;
    after: HomeDoc | null;
    undone: boolean;
    usage: Usage;
}
export type Entry = Mine | Answer;

/** more rounds than any house needs; it is there so that a model that goes in circles does not do it on the person's bill */
const ROUNDS = 60;
const NOTHING: Usage = {in: 0, out: 0, read: 0, write: 0};
const sum = (a: Usage, b: Usage): Usage => ({in: a.in + b.in, out: a.out + b.out, read: a.read + b.read, write: a.write + b.write});

export class Chat {
    entries: Entry[] = [];
    usage: Usage = NOTHING;
    readonly photos = new Map<string, Photo>();
    #editor: Editor;
    #provider: Provider;
    #photograph: Photograph;
    #session: Session | null = null;
    #refs = new Refs();
    #running: AbortController | null = null;
    #count = 0;
    /** the house as the model knows it */
    #known: HomeDoc | null = null;
    #docId: Id;
    #listeners = new Set<() => void>();
    #off: () => void;

    constructor(editor: Editor, provider: Provider, photograph: Photograph) {
        this.#editor = editor;
        this.#provider = provider;
        this.#photograph = photograph;
        this.#docId = editor.store.doc.id;
        this.#off = editor.store.subscribe(e => {
            // another house: what was said was not about this one
            if (e === 'doc' && editor.store.doc.id !== this.#docId) this.reset();
            else if (e === 'doc' || e === 'history') this.#tell();
        });
    }
    dispose(): void {
        this.stop();
        this.#off();
    }
    subscribe(fn: () => void): () => void {
        this.#listeners.add(fn);
        return () => this.#listeners.delete(fn);
    }
    #tell(): void {
        for (const fn of this.#listeners) fn();
    }

    get busy(): boolean {
        return this.#running !== null;
    }
    stop(): void {
        this.#running?.abort();
    }
    /** A new conversation. */
    reset(): void {
        this.stop();
        this.#running = null;
        this.#session = null;
        this.#refs = new Refs();
        this.#known = null;
        this.#docId = this.#editor.store.doc.id;
        this.entries = [];
        this.usage = NOTHING;
        this.photos.clear();
        this.#tell();
    }

    /** The steps of an answer can be taken back together as long as nothing else has happened since. */
    canUndo(a: Answer): boolean {
        return a.end !== undefined && a.steps > 0 && !a.undone && a.after === this.#editor.store.doc && this.#editor.store.canUndo && !this.#editor.store.busy;
    }
    undo(a: Answer): void {
        if (!this.canUndo(a)) return;
        for (let i = 0; i < a.steps && this.#editor.store.canUndo; i++) this.#editor.store.undo();
        a.undone = true;
        this.#tell();
    }

    async send(text: string, photos: readonly Photo[] = []): Promise<void> {
        if (this.#running) return;
        const run = this.#running = new AbortController(), {store} = this.#editor;
        const answer: Answer = {who: 'it', id: ++this.#count, pieces: [], steps: 0, after: null, undone: false, usage: NOTHING};
        this.entries = [...this.entries, {who: 'me', id: ++this.#count, text, photos: photos.map(({id, name, thumb}) => ({id, name, thumb}))}, answer];
        for (const p of photos) this.photos.set(p.id, p);
        const session = this.#session ??= this.#provider.open({system: systemText(), tools: TOOLS}), mark = session.mark();
        const place: Workplace = {editor: this.#editor, refs: this.#refs, levelId: store.levelId, photos: this.photos, photograph: this.#photograph};
        this.#tell();
        try {
            session.say(this.#words(text, photos, place));
            answer.end = await this.#loop(session, place, answer, run.signal);
            // what was not answered is not dragged along: it would be refused again with every word that follows
            if (answer.end === 'refused') this.#forget(session, mark);
        } catch (e) {
            if (run.signal.aborted) answer.end = 'stopped';
            else {
                answer.end = e instanceof ProviderError ? e.why : 'other';
                answer.detail = e instanceof Error ? e.message : String(e);
                if (!(e instanceof ProviderError)) console.error('assistant', e);
                this.#forget(session, mark);
            }
        }
        for (const p of answer.pieces) if (p.kind === 'step' && (p.state === 'coming' || p.state === 'running')) p.state = 'failed';
        if (this.#running === run) this.#running = null;
        this.#tell();
    }
    #forget(session: Session, mark: number): void {
        session.back(mark);
        // the house may have been changed in the part that is forgotten
        this.#known = null;
    }

    /** What the person says, with what they see while they say it. */
    #words(text: string, photos: readonly Photo[], place: Workplace): Content[] {
        const {store} = this.#editor, doc = store.doc, out: Content[] = [];
        for (const p of photos) {
            out.push({kind: 'text', text: `${p.id} ${said(p.name)}${p.kind === 'picture' ? ` ${p.width}×${p.height}` : ' (PDF)'}:`});
            out.push(p.kind === 'pdf' ? {kind: 'pdf', data: p.data, name: p.id} : {kind: 'picture', data: p.data});
        }
        const state: string[] = [];
        if (!this.#known) state.push(readHouse(place));
        else if (this.#known !== doc) state.push('The person has changed the house since your last step. Use read_house before you rely on anything you remember.');
        const level = levelOf(doc, store.levelId);
        state.push(`On the screen: storey ${this.#refs.name('level', store.levelId)} ${said(level?.name ?? '')}.`);
        if (store.selection.length) state.push(`Selected ("this"): ${selectionText(doc, this.#refs, store.selection)}.`);
        this.#known = doc;
        out.push({kind: 'text', text: `<state>\n${state.join('\n')}\n</state>`});
        out.push({kind: 'text', text: text.trim() || 'Build what is in the pictures.'});
        return out;
    }

    async #loop(session: Session, place: Workplace, answer: Answer, signal: AbortSignal): Promise<End> {
        for (let round = 0; round < ROUNDS; round++) {
            const from = answer.pieces.length, turn = await session.turn(this.#hearing(answer, from, signal), signal);
            answer.usage = sum(answer.usage, turn.usage);
            this.usage = sum(this.usage, turn.usage);
            this.#tell();
            if (turn.stop === 'refused' || turn.stop === 'full' || turn.stop === 'done') return turn.stop;
            if (!turn.calls.length) return 'cut';
            const results: Result[] = [];
            for (const c of turn.calls) {
                const step = answer.pieces.find(p => p.kind === 'step' && p.id === c.id) as Extract<Piece, {kind: 'step'}> | undefined;
                const say = (state: StepState): void => {
                    if (step) step.state = state;
                    this.#tell();
                };
                // every call gets its answer, also the ones that are not carried out any more: without it the conversation could not go on
                if (signal.aborted || turn.stop === 'cut') {
                    results.push({id: c.id, failed: true, content: [{kind: 'text', text: signal.aborted ? 'Not done: the person has stopped you.' : 'Not done: this was cut off because it was too long. Ask for less at once.'}]});
                    say('failed');
                    continue;
                }
                say('running');
                // so that the row is on the screen before the work begins
                await new Promise(go => setTimeout(go, 0));
                try {
                    const before = this.#editor.store.doc, done = await useTool(c.name, c.input, place);
                    if (done.made) {
                        // the person has done something in between: then the steps are no longer in one row
                        answer.steps = answer.after && answer.after !== before ? 1 : answer.steps + 1;
                        answer.after = this.#known = done.made;
                    }
                    if (step && done.picture) step.picture = done.picture;
                    results.push({id: c.id, failed: done.failed, content: done.content});
                    say(done.failed ? 'failed' : done.partly ? 'partly' : 'done');
                } catch (e) {
                    console.error('assistant: tool failed', c.name, e);
                    results.push({id: c.id, failed: true, content: [{kind: 'text', text: 'the program could not do this'}]});
                    say('failed');
                }
            }
            session.answer(results);
            if (signal.aborted) return 'stopped';
        }
        return 'long';
    }

    #hearing(answer: Answer, from: number, signal: AbortSignal): Hearing {
        const add = (p: Piece): void => void answer.pieces.push(p);
        const heard = (): boolean => !signal.aborted;
        return {
            text: delta => {
                if (!heard()) return;
                const last = answer.pieces.at(-1);
                if (last?.kind === 'text' && answer.pieces.length > from) last.text += delta;
                else add({kind: 'text', text: delta});
                this.#tell();
            },
            note: text => {
                if (!heard()) return;
                add({kind: 'note', text});
                this.#tell();
            },
            call: (id, name, soFar) => {
                if (!heard()) return;
                const known = answer.pieces.find(p => p.kind === 'step' && p.id === id) as Extract<Piece, {kind: 'step'}> | undefined;
                const summary = (soFar as {summary?: unknown} | null)?.summary, words = typeof summary === 'string' ? summary : '';
                if (!known) add({kind: 'step', id, tool: name, summary: words, state: 'coming'});
                else if (known.summary === words) return;
                else known.summary = words;
                this.#tell();
            },
            again: () => {
                answer.pieces.length = from;
                this.#tell();
            },
        };
    }
}
