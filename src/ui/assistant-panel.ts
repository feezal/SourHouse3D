// The assistant beside the house: what was said, what it does, a field to write in, and the few things to set.
import {css, html, nothing, type TemplateResult} from 'lit';
import type {PropertyValues} from 'lit';
import {fmtWhen, language, t} from '../i18n/index.ts';
import type {Answer, Chat, Mine, Piece} from '../assistant/chat.ts';
import {ACCEPT, MAX_FILES, PhotoError, readPhoto} from '../assistant/photos.ts';
import {WAYS, type Way} from '../assistant/recap.ts';
import {findServer, knownServer, letIn, onServer, removeKey, storeKey, storeLimit, Unreachable, type Server} from '../io/server.ts';
import {session} from '../io/index.ts';
import {signIn} from './sign-in.ts';
import {EFFORTS, MODELS, readSettings, spentHere, writeSettings, type AssistantSettings} from '../assistant/settings.ts';
import '../assistant/strings.ts';
import {NOTES, setNote} from '../model/notes.ts';
import {ShElement, controls, dismissable} from './base.ts';
import {HOLD, holding} from './hold.ts';
import {near} from './near-pictures.ts';
import './icons.ts';
import './open-house.ts';

/** the field grows with its text by itself; Safari has learnt that late */
const GROWS = typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content');

/** `photos`: it begins with choosing them */
const TRIES = [{id: 'room', photos: true}, {id: 'house', photos: true}, {id: 'plan', photos: true}, {id: 'words', photos: false}] as const;

/** Bold, lists and paragraphs, as text nodes: what a model writes is never read as markup. */
function prose(text: string): TemplateResult[] {
    const bold = (s: string) => s.split(/\*\*(.+?)\*\*/).map((x, i) => (i % 2 ? html`<b>${x}</b>` : x));
    return text.split(/\n{2,}/).filter(p => p.trim()).map(p => {
        const lines = p.split('\n').map(l => l.replace(/^#+\s+/, ''));
        return html`<p>${lines.map((l, i) => {
            const item = /^\s*[-*•]\s+(.*)$/.exec(l);
            return item ? html`<span class="li">${bold(item[1]!)}</span>` : html`${i ? html`<br>` : nothing}${bold(l)}`;
        })}</p>`;
    });
}

export class AssistantPanel extends ShElement {
    static override properties = {chat: {attribute: false}, phone: {type: Boolean, reflect: true}, reading: {state: true}, setup: {state: true}, faults: {state: true}, settings: {state: true}, large: {state: true}, over: {state: true}, stopping: {state: true}, server: {state: true}, keying: {state: true}, pop: {state: true}, jotting: {state: true}, unset: {state: true}};
    static override styles = [controls, css`
        :host { display: flex; flex-direction: column; width: var(--sh-panel); flex: none; min-height: 0; background: var(--sh-surface); border-left: 1px solid var(--sh-border); position: relative; }
        header { display: flex; align-items: center; gap: var(--sh-space-1); padding: var(--sh-space-2) var(--sh-space-2) var(--sh-space-2) var(--sh-space-4); border-bottom: 1px solid var(--sh-border); }
        h2 { margin: 0; flex: 1; font: 600 var(--sh-font-lg) / 1 var(--sh-font); }
        .talk { flex: 1; min-height: 0; padding: var(--sh-space-4); display: flex; flex-direction: column; gap: var(--sh-space-3); font-size: var(--sh-font-lg); line-height: 1.5; overflow-wrap: anywhere; }
        .me { align-self: flex-end; max-width: 88%; display: flex; flex-direction: column; align-items: flex-end; gap: var(--sh-space-1); }
        .me .by { color: var(--sh-text-muted); }
        .elsewhere .spin { flex: none; }
        .elsewhere { display: flex; padding: 0 var(--sh-space-1) var(--sh-space-2); align-items: center; gap: var(--sh-space-2); color: var(--sh-text-muted); font-size: var(--sh-font-sm); line-height: 1.4; }
        .me .bubble { background: var(--sh-hover); border-radius: var(--sh-radius-lg); padding: var(--sh-space-2) var(--sh-space-3); white-space: pre-wrap; }
        .thumbs { display: flex; flex-wrap: wrap; gap: var(--sh-space-1); }
        .thumb { position: relative; width: 56px; height: 56px; border-radius: var(--sh-radius-md); border: 1px solid var(--sh-border); overflow: hidden; display: grid; place-items: center; background: var(--sh-surface-sub);
            color: var(--sh-text-muted); font-size: var(--sh-font-xs); }
        .thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .thumb button { position: absolute; right: 2px; top: 2px; width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center; background: var(--sh-surface); color: var(--sh-text); box-shadow: var(--sh-shadow-1); }
        .it { display: flex; flex-direction: column; gap: var(--sh-space-2); }
        .it p { margin: 0; }
        .it p + p { margin-top: var(--sh-space-2); }
        .li { display: block; padding-left: var(--sh-space-4); position: relative; }
        .li::before { content: '•'; position: absolute; left: var(--sh-space-1); color: var(--sh-text-muted); }
        .note { color: var(--sh-text-muted); font-size: var(--sh-font-md); }
        .step { display: flex; align-items: flex-start; gap: var(--sh-space-2); color: var(--sh-text-muted); font-size: var(--sh-font-md); line-height: 20px; }
        .step .mark { width: 16px; height: 20px; display: grid; place-items: center; flex: none; }
        .step.done .mark { color: var(--sh-success); }
        .step.partly .mark { color: var(--sh-warn); }
        .step.failed .mark { color: var(--sh-text-muted); }
        .step .built { color: var(--sh-text); }
        .step small { display: block; font-size: var(--sh-font-sm); }
        .shot { display: block; margin-top: var(--sh-space-1); border-radius: var(--sh-radius-md); overflow: hidden; border: 1px solid var(--sh-border); }
        .shot img { display: block; height: 84px; }
        .shot.large img { height: auto; width: 100%; }
        .spin { width: 12px; height: 12px; border-radius: 50%; border: 2px solid var(--sh-border-strong); border-top-color: var(--sh-primary); animation: spin 800ms linear infinite; }
        @keyframes spin { to { transform: rotate(360deg); } }
        @media (prefers-reduced-motion: reduce) { .spin { animation-duration: 4s; } }
        .end { color: var(--sh-text-muted); font-size: var(--sh-font-md); }
        .end.bad { color: var(--sh-danger); }
        details { font-size: var(--sh-font-sm); color: var(--sh-text-muted); }
        summary { cursor: pointer; }
        .take, .go { align-self: flex-start; font-size: var(--sh-font-md); height: var(--sh-control-md); }
        .intro { margin: auto 0; display: flex; flex-direction: column; gap: var(--sh-space-3); }
        .intro p { margin: 0; }
        .past { display: flex; flex-direction: column; align-items: flex-start; gap: var(--sh-space-2); padding: var(--sh-space-3); border-radius: var(--sh-radius-md); background: var(--sh-primary-soft); }
        .kept { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sh-space-2); margin-bottom: var(--sh-space-2); padding: var(--sh-space-2) var(--sh-space-3); border-radius: var(--sh-radius-md);
            background: var(--sh-primary-soft); font-size: var(--sh-font-md); line-height: 1.4; }
        .kept p { margin: 0; flex: 1 1 100%; }
        .kept .btn { height: var(--sh-control-md); font-size: var(--sh-font-md); }
        :host([phone]) .kept .btn { height: var(--sh-touch); }
        .pause { display: flex; flex-direction: column; gap: var(--sh-space-1); margin-bottom: var(--sh-space-2); padding: var(--sh-space-3); border: 1px solid var(--sh-border); border-radius: var(--sh-radius-lg);
            background: var(--sh-surface-sub); font-size: var(--sh-font-md); line-height: 1.4; }
        .pause p { margin: 0 0 var(--sh-space-1); }
        .way { display: grid; grid-template-columns: 1fr auto; align-items: center; column-gap: var(--sh-space-2); width: 100%; min-height: var(--sh-control-md); padding: var(--sh-space-1) var(--sh-space-2); text-align: left;
            border: 1px solid transparent; border-radius: var(--sh-radius-md); }
        .way:hover { background: var(--sh-hover); }
        .way[aria-pressed='true'] { border-color: var(--sh-primary); background: var(--sh-primary-soft); }
        .way .num { color: var(--sh-text-muted); }
        .way small { grid-column: 1 / -1; color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
        :host([phone]) .way { min-height: var(--sh-touch); font-size: var(--sh-font-lg); }
        .begins { display: flex; align-items: center; gap: var(--sh-space-2); color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
        .begins::before, .begins::after { content: ''; flex: 1; border-top: 1px solid var(--sh-border); }
        .recap summary { text-align: center; }
        .recap div { margin-top: var(--sh-space-2); padding: var(--sh-space-2) var(--sh-space-3); max-height: 240px; overflow: auto; white-space: pre-wrap; background: var(--sh-surface-sub); border-radius: var(--sh-radius-md); }
        :host([phone]) .recap summary { min-height: var(--sh-touch); line-height: var(--sh-touch); }
        .spent { color: var(--sh-text-muted); font-size: var(--sh-font-xs); }
        .past small { color: var(--sh-text-muted); font-size: var(--sh-font-sm); line-height: 1.4; }
        .tries { display: flex; flex-direction: column; gap: var(--sh-space-1); }
        .tries .btn { justify-content: flex-start; height: var(--sh-control-lg); font-size: var(--sh-font-lg); }
        .tries sh-icon { color: var(--sh-text-muted); }
        /* where there is little height, as over a phone's keyboard, everything in it gives way but the row with the button that sends */
        footer { flex: 0 1 auto; min-height: 0; display: flex; flex-direction: column; padding: var(--sh-space-2) var(--sh-space-3) var(--sh-space-3); }
        footer .above { flex: 0 1 auto; min-height: 0; }
        footer .bar, footer .fine { flex: none; }
        footer .thumbs { flex: 0 1 auto; min-height: 0; overflow-y: auto; }
        .box { position: relative; border: 1px solid var(--sh-border-strong); border-radius: var(--sh-radius-lg); background: var(--sh-surface); padding: var(--sh-space-2); display: flex; flex-direction: column; gap: var(--sh-space-2);
            flex: 0 3 auto; min-height: 0; }
        .box:focus-within { border-color: var(--sh-primary); }
        textarea { font: 400 var(--sh-font-lg) / 1.45 var(--sh-font); color: inherit; background: none; border: 0; resize: none; padding: var(--sh-space-1); width: 100%; min-height: 48px; max-height: 180px; field-sizing: content; flex: 0 1 auto; box-sizing: border-box; }
        textarea:focus-visible { box-shadow: none; }
        textarea::placeholder { color: var(--sh-text-muted); }
        .bar { display: flex; align-items: center; gap: var(--sh-space-1); }
        .ways { display: flex; gap: var(--sh-space-1); flex: 1; min-width: 0; }
        #model { min-width: 0; gap: var(--sh-space-1); padding: 0 var(--sh-space-2); font-size: var(--sh-font-sm); color: var(--sh-text-muted); }
        #model span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .ring { width: 20px; height: 20px; transform: rotate(-90deg); fill: none; stroke: var(--sh-border-strong); stroke-width: 3; }
        .ring .share { stroke: var(--sh-primary); }
        .pop { position: absolute; left: -1px; right: -1px; bottom: calc(100% + var(--sh-space-1)); z-index: 3; display: flex; flex-direction: column; gap: var(--sh-space-2); padding: var(--sh-space-3); max-height: 60vh; overflow: auto;
            background: var(--sh-surface); border: 1px solid var(--sh-border); border-radius: var(--sh-radius-lg); box-shadow: var(--sh-shadow-2); font-size: var(--sh-font-md); line-height: 1.4; }
        .pop p { margin: 0; color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
        .pop dl { display: grid; grid-template-columns: 1fr auto; gap: var(--sh-space-1) var(--sh-space-2); margin: 0; }
        .pop dd { margin: 0; }
        .notes { flex: none; border-bottom: 1px solid var(--sh-border); font-size: var(--sh-font-md); }
        .notes summary { padding: var(--sh-space-2) var(--sh-space-4); }
        .notes .list { display: flex; flex-direction: column; gap: var(--sh-space-2); max-height: 40vh; padding: 0 var(--sh-space-3) var(--sh-space-3); }
        .notes .list > * { flex: none; }
        .notes p { margin: 0 var(--sh-space-1); font-size: var(--sh-font-sm); line-height: 1.4; }
        .jot { display: flex; align-items: flex-start; }
        .jot textarea { min-height: var(--sh-control-md); font-size: var(--sh-font-md); color: var(--sh-text); border: 1px solid var(--sh-border); border-radius: var(--sh-radius-md); padding: var(--sh-space-1) var(--sh-space-2); }
        .jot textarea:focus { border-color: var(--sh-primary); }
        .setup .limits label { font-weight: 400; margin-top: var(--sh-space-2); }
        .bar .btn.primary { padding: 0; width: var(--sh-control-md); }
        #stop { position: relative; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
        .fill { position: absolute; inset: -5px; width: calc(100% + 10px); height: calc(100% + 10px); transform: rotate(-90deg); fill: none; stroke: var(--sh-primary); stroke-width: 3; opacity: 0; pointer-events: none; }
        .fill circle { stroke-dasharray: 100; stroke-dashoffset: 100; }
        #stop[data-held] .fill { opacity: 1; }
        /* it says how long there is still to hold, so it runs where motion is reduced too */
        #stop[data-held] .fill circle { stroke-dashoffset: 0; transition: stroke-dashoffset var(--hold) linear; }
        .fine { display: flex; justify-content: space-between; gap: var(--sh-space-2); color: var(--sh-text-muted); font-size: var(--sh-font-xs); padding: var(--sh-space-2) var(--sh-space-1) 0; }
        .light { padding: 0 var(--sh-space-1) var(--sh-space-2); color: var(--sh-text-muted); font-size: var(--sh-font-sm); line-height: 1.4; }
        .fault { color: var(--sh-danger); font-size: var(--sh-font-sm); }
        .drop { position: absolute; inset: var(--sh-space-2); border: 2px dashed var(--sh-primary); border-radius: var(--sh-radius-lg); background: var(--sh-primary-soft); pointer-events: none; z-index: 2; }
        .setup { flex: 1; min-height: 0; padding: var(--sh-space-4); display: flex; flex-direction: column; gap: var(--sh-space-4); line-height: 1.5; }
        .setup > * { flex: none; }
        .setup p { margin: 0; }
        .setup label, .setup .label { display: block; font-weight: 600; margin-bottom: var(--sh-space-1); }
        .setup input { font: inherit; color: inherit; height: var(--sh-control-md); width: 100%; padding: 0 var(--sh-space-2); background: var(--sh-surface-sub); border: 1px solid var(--sh-border-strong); border-radius: var(--sh-radius-md); }
        .setup input:focus { border-color: var(--sh-primary); box-shadow: none; }
        .setup .links { display: flex; flex-direction: column; align-items: flex-start; gap: var(--sh-space-1); margin-top: var(--sh-space-1); }
        a, .link { color: var(--sh-primary-text); text-decoration: none; }
        a:hover, .link:hover { text-decoration: underline; }
        .model { display: grid; grid-template-columns: 1fr auto; text-align: left; width: 100%; padding: var(--sh-space-2) var(--sh-space-3); border: 1px solid var(--sh-border); border-radius: var(--sh-radius-md); margin-top: var(--sh-space-1); }
        .model:hover { background: var(--sh-hover); }
        .model[aria-checked='true'] { border-color: var(--sh-primary); background: var(--sh-primary-soft); }
        .model small { grid-column: 1 / -1; color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
        .setup .sure { margin-top: var(--sh-space-1); color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
        .pair { display: flex; flex-wrap: wrap; gap: var(--sh-space-2); margin-top: var(--sh-space-2); }
        .move { padding: var(--sh-space-3); margin-bottom: var(--sh-space-2); border-radius: var(--sh-radius-md); background: var(--sh-primary-soft); }
        .move p { margin: 0; }
        .private { font-size: var(--sh-font-sm); color: var(--sh-text-muted); display: flex; flex-direction: column; gap: var(--sh-space-2); }
        .private .label { color: var(--sh-text); margin: 0; }
        /* a phone: the whole screen, for thumbs */
        :host([phone]) { flex: 1; width: auto; min-width: 0; border: 0; }
        :host([phone]) header { padding: var(--sh-space-1) var(--sh-space-1) var(--sh-space-1) var(--sh-space-2); }
        :host([phone]) h2 { font-size: var(--sh-font-xl); }
        :host([phone]) .btn { min-height: var(--sh-touch); min-width: var(--sh-touch); }
        :host([phone]) .bar .btn.primary { width: var(--sh-touch); border-radius: var(--sh-radius-full); }
        :host([phone]) .bar .btn.text { border-radius: var(--sh-radius-full); }
        :host([phone]) .notes summary { min-height: var(--sh-touch); padding-block: 0; line-height: var(--sh-touch); }
        :host([phone]) .jot textarea { min-height: var(--sh-touch); font-size: var(--sh-font-xl); }
        :host([phone]) .talk, :host([phone]) .setup { font-size: var(--sh-font-xl); overscroll-behavior: contain; }
        :host([phone]) .note, :host([phone]) .step, :host([phone]) .end, :host([phone]) .take { font-size: var(--sh-font-lg); }
        :host([phone]) .shot img { height: 132px; }
        :host([phone]) .shot.large img { height: auto; }
        :host([phone]) .thumb { width: 72px; height: 72px; flex: none; }
        /* one row to push along, or many photos would take the whole screen */
        :host([phone]) footer .thumbs { flex: none; flex-wrap: nowrap; overflow-x: auto; overflow-y: hidden; }
        :host([phone]) .thumb button { right: 0; top: 0; width: var(--sh-control-lg); height: var(--sh-control-lg); background: none; box-shadow: none; }
        :host([phone]) .thumb button sh-icon { background: var(--sh-surface); border-radius: 50%; padding: 2px; --s: 20px !important; box-shadow: var(--sh-shadow-1); }
        :host([phone]) textarea { min-height: 28px; max-height: 30vh; }
        :host([phone]) footer { padding: var(--sh-space-1) var(--sh-space-2) var(--sh-space-2); }
        :host([phone]) .setup input, :host([phone]) .setup .seg button { height: var(--sh-touch); }
        :host([phone]) .setup .links { gap: 0; }
        :host([phone]) .setup .links > * { min-height: var(--sh-control-lg); display: inline-flex; align-items: center; }
    `];
    protected override watch = ['lang'] as const;
    declare chat: Chat;
    /** it has a phone's screen to itself; the shell says so */
    declare phone: boolean;
    /** pictures being opened */
    declare reading: number;
    declare setup: boolean;
    declare faults: string[];
    declare settings: AssistantSettings;
    /** undefined while nobody knows whether there is one */
    declare server: Server | null | undefined;
    /** the key on the server: another one is being typed, removal is being asked about, it is on its way, it was refused */
    declare keying: '' | 'other' | 'drop' | 'busy' | 'failed';
    /** what stands open above the field */
    declare pop: '' | 'model' | 'size';
    /** a new note is being written */
    declare jotting: boolean;
    /** why an amount was not taken */
    declare unset: '' | 'wrong' | 'failed';
    declare large: string | null;
    declare over: boolean;
    /** the stop button: it is being held, or was only tapped and says how it wants to be used */
    declare stopping: '' | 'held' | 'short';
    #hinted: ReturnType<typeof setTimeout> | undefined;
    #hold = holding({
        tell: on => { this.stopping = on ? 'held' : ''; },
        done: () => this.chat.stop(),
        short: () => {
            this.stopping = 'short';
            clearTimeout(this.#hinted);
            this.#hinted = setTimeout(() => { if (this.stopping === 'short') this.stopping = ''; }, 3000);
        },
    });
    #off: (() => void) | null = null;
    #offServer: (() => void) | undefined;
    /** stays at the end of the conversation unless somebody has scrolled up */
    #follow = true;

    constructor() {
        super();
        this.settings = readSettings();
        this.server = knownServer();
        this.keying = '';
        this.pop = '';
        this.jotting = false;
        this.unset = '';
        this.setup = !this.#ready && this.server !== undefined;
        this.phone = false;
        this.reading = 0;
        this.faults = [];
        this.large = null;
        this.over = false;
        this.stopping = '';
    }
    protected override willUpdate(changed: PropertyValues): void {
        super.willUpdate(changed);
        if (changed.has('chat')) this.#listen();
        if (this.setup) this.pop = '';
    }
    override connectedCallback(): void {
        super.connectedCallback();
        document.addEventListener('visibilitychange', this.#keep);
        if (this.chat) this.#listen();
        this.#offServer = onServer(() => (this.server = knownServer()));
        void this.#find(this.server !== undefined);
    }
    /** there is a key, wherever it lies */
    get #ready(): boolean {
        return Boolean(this.server?.key || this.settings.key);
    }
    async #find(anew = false): Promise<void> {
        const first = this.server === undefined;
        this.server = await findServer(anew);
        if (first && !this.#ready) this.setup = true;
    }
    /** what the refusal is about */
    #refused = 'ai.key.failed';
    async #atServer(work: () => Promise<Server | null>, key = ''): Promise<void> {
        this.keying = 'busy';
        try {
            this.server = await work();
            this.keying = '';
            // one copy is enough, and here it could be read
            if (this.server?.key) this.#set({key: ''});
        } catch (e) {
            this.#refused = e instanceof Unreachable ? 'ai.key.failed.away' : key && !key.startsWith('sk-ant-') ? 'ai.key.failed.shape' : 'ai.key.failed';
            this.keying = 'failed';
        }
    }
    #store(key: string): void {
        if (key && this.keying !== 'busy') void this.#atServer(() => storeKey(key), key);
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        this.#off?.();
        this.#off = null;
        this.#offServer?.();
        this.#offPop?.();
        this.pop = '';
        document.removeEventListener('visibilitychange', this.#keep);
        this.#keep();
    }
    #later: ReturnType<typeof setTimeout> | undefined;
    /** what is written stays, whatever becomes of the page */
    #keep = () => {
        clearTimeout(this.#later);
        this.chat?.keepDraft();
    };
    #listen(): void {
        this.#off?.();
        const house = () => session()?.projectId;
        let was = house();
        this.#off = this.chat.subscribe(() => {
            // a new house begins with its conversation, not with the settings that happened to be open
            if (house() !== was && this.#ready) this.setup = false;
            was = house();
            this.requestUpdate();
        });
    }
    protected override firstUpdated(): void {
        // on a phone the keyboard comes when it is wanted
        if (!this.phone) this.focusField();
    }
    #offPop: (() => void) | undefined;
    protected override updated(changed: PropertyValues): void {
        if (changed.has('pop')) {
            this.#offPop?.();
            const box = this.renderRoot.querySelector('.box');
            this.#offPop = this.pop && box ? dismissable(box, () => (this.pop = '')) : undefined;
        }
        const field = this.#field();
        if (field && !GROWS) {
            field.style.height = 'auto';
            field.style.height = `${field.scrollHeight}px`;
        }
        const talk = this.renderRoot.querySelector('.talk');
        if (talk && this.#follow && this.chat.entries.length) talk.scrollTop = talk.scrollHeight;
    }
    focusField(): void {
        this.renderRoot.querySelector<HTMLElement>('#write, #key')?.focus();
    }
    #field(): HTMLTextAreaElement | null {
        // by its name: the notes on the house are text fields too, and stand above it
        return this.renderRoot.querySelector('#write');
    }

    // --- photos --------------------------------------------------------------------------------------------------
    async #add(files: Iterable<File>): Promise<void> {
        this.faults = [];
        const {chat} = this, list = [...files];
        this.reading += list.length;
        // one after the other: several large ones at once are more than a phone has room for
        for (const [i, f] of list.entries()) {
            if (chat.draft.photos.length >= MAX_FILES) {
                this.reading -= list.length - i;
                this.faults = [...this.faults, t('ai.photo.many', {n: MAX_FILES})];
                break;
            }
            try {
                const p = await readPhoto(f, '');
                chat.draft.photos = [...chat.draft.photos, {...p, id: chat.nextPhoto()}];
                chat.keepDraft();
            } catch (e) {
                if (!(e instanceof PhotoError)) console.error(e);
                this.faults = [...this.faults, t(`ai.photo.${e instanceof PhotoError ? e.why : 'broken'}`, {name: f.name})];
            }
            this.reading--;
        }
    }
    #drag = (e: DragEvent) => {
        if (!e.dataTransfer?.types.includes('Files')) return;
        // the window opens dropped files as projects and plans; here they are for the assistant
        e.preventDefault();
        e.stopPropagation();
        this.over = e.type === 'dragover' || e.type === 'dragenter';
        if (e.type === 'drop' && !this.setup) void this.#add([...e.dataTransfer.files]);
    };
    #paste = (e: ClipboardEvent) => {
        const files = [...e.clipboardData?.files ?? []];
        if (!files.length) return;
        e.preventDefault();
        void this.#add(files);
    };

    // --- talking -------------------------------------------------------------------------------------------------
    #send(way: Way = this.chat.way): void {
        const field = this.#field(), text = field?.value.trim() ?? '';
        if (this.chat.busy || this.chat.elsewhere || this.reading || (!text && !this.chat.draft.photos.length)) return;
        if (!this.#ready) {
            if (this.server === undefined) void this.#find().then(() => { if (this.#ready) this.#send(); });
            else this.setup = true;
            return;
        }
        clearTimeout(this.#later);
        if (this.phone) field?.blur();
        this.faults = [];
        this.#follow = true;
        void this.chat.send(text, this.chat.draft.photos, way);
    }
    #try(id: string, photos: boolean): void {
        this.chat.draft.text = t(`ai.try.${id}.text`);
        this.#keep();
        if (!this.phone) this.#field()?.focus();
        if (photos && !this.chat.draft.photos.length) this.#pick();
        this.requestUpdate();
    }
    #pick(from: 'files' | 'camera' = 'files'): void {
        // the page may be gone when the camera closes
        this.#keep();
        this.renderRoot.querySelector<HTMLInputElement>(`#${from}`)!.click();
    }
    #set(patch: Partial<AssistantSettings>): void {
        this.settings = writeSettings(patch);
    }

    #cost(): string {
        const sum = this.chat.usage.usd;
        return sum ? t('ai.cost', {sum: this.#money(sum)}) : '';
    }
    #money = (usd: number): string => usd.toLocaleString(language(), {minimumFractionDigits: 2, maximumFractionDigits: 2});
    /** what an answer cost and how long it took: a line for the curious */
    #spent(a: Answer) {
        const s = Math.round((a.ms ?? 0) / 1000), took = a.ms === undefined ? '' : s < 60 ? `${s}\u00a0s` : `${Math.floor(s / 60)}\u00a0min ${s % 60}\u00a0s`;
        const text = [a.usage.usd ? t('ai.about', {sum: this.#money(a.usage.usd)}) : '', took].filter(Boolean).join(' · ');
        return a.end && a.usage.usd ? html`<div class="spent num" title=${t('ai.answer.tip')}>${text}</div>` : nothing;
    }
    /** Why an answer took so long, or something in it is there twice. */
    #anewed(a: Answer) {
        const n = a.end && a.end !== 'lost' ? a.breaks?.filter(b => b.why === 'anew').length ?? 0 : 0;
        return n ? html`<div class="spent anew">${n === 1 ? t('ai.anew.one') : t('ai.anew.more', {n})}</div>` : nothing;
    }
    /** The conversation has been left for a while: one click says how it goes on, and writing on without one takes the first way. */
    #pause() {
        const {chat} = this, {pause} = chat;
        if (!pause || !this.#ready) return nothing;
        const stay = pause.why === 'asked' && !pause.cold, choose = (way: Way): void => {
            if (stay && way === 'all') return chat.choose('all');
            chat.way = way;
            if (chat.draft.text.trim() || chat.draft.photos.length) return this.#send(way);
            if (!this.phone) this.focusField();
            this.requestUpdate();
        };
        return html`<div class="pause" role="group" aria-labelledby="pause"><p id="pause" role="status">${t(pause.why === 'time' ? 'ai.pause' : `ai.pause.${pause.why}`)}</p>
            ${WAYS.map(w => html`<button class="way" data-way=${w} aria-pressed=${chat.way === w} @click=${() => choose(w)}>
                <span>${t(`ai.pause.${stay && w === 'all' ? 'stay' : w}`)}</span><span class="num" title=${t('ai.pause.tip')}>${t('ai.about', {sum: this.#money(pause.costs[w])})}</span>
                ${chat.way === w ? html`<small>${t(`ai.pause.${stay && w === 'all' ? 'stay' : w}.more`)}</small>` : nothing}</button>`)}</div>`;
    }

    #toggle(pop: 'model' | 'size'): void {
        this.pop = this.pop === pop ? '' : pop;
    }
    /** Which model answers and how thoroughly: the same as in the settings, where one needs it. */
    #model() {
        const s = this.settings, name = MODELS.find(m => m.id === s.model)!.name.replace('Claude ', ''), effort = t(`ai.setup.effort.${s.effort}`), what = t('ai.model', {what: `${name}, ${effort}`});
        return html`<button class="btn text" id="model" aria-haspopup="dialog" aria-expanded=${this.pop === 'model'} aria-label=${what} data-tip=${what} @click=${() => this.#toggle('model')}><span>${this.phone || s.effort === 'medium' ? name : `${name} · ${effort}`}</span><sh-icon name="chevron-down" size="16"></sh-icon></button>`;
    }
    #efforts() {
        return html`<div class="seg fill" role="radiogroup" aria-label=${t('ai.setup.effort')}>${EFFORTS.map(x => html`<button role="radio" data-effort=${x} aria-checked=${this.settings.effort === x} @click=${() => this.#set({effort: x})}>${t(`ai.setup.effort.${x}`)}</button>`)}</div>`;
    }
    #ring() {
        const n = this.chat.size, {room} = MODELS.find(m => m.id === this.settings.model)!, share = Math.min(100, (100 * n) / room), said = t('ai.size', {share: share < 1 ? '<\u00a01' : Math.round(share)});
        // a trace of it shows from the first answer on
        return n ? html`<button class="btn" id="size" aria-haspopup="dialog" aria-expanded=${this.pop === 'size'} aria-label=${said} data-tip=${said} data-tip-side="end" @click=${() => this.#toggle('size')}>
            <svg class="ring" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5"></circle><circle class="share" cx="10" cy="10" r="7.5" pathLength="100" stroke-dasharray="${Math.max(3, share)} 100"></circle></svg></button>` : nothing;
    }
    #pop() {
        const {chat} = this;
        if (this.pop === 'model') return html`<div class="pop" role="dialog" aria-label=${t('ai.setup.model')}>
            <div role="radiogroup" aria-label=${t('ai.setup.model')}>${MODELS.map(m => html`<button class="model" role="radio" data-model=${m.id} aria-checked=${this.settings.model === m.id} @click=${() => this.#set({model: m.id})}><span>${m.name}</span><small>${t(`ai.setup.${m.id}`)}</small></button>`)}</div>
            ${this.#efforts()}
            ${chat.entries.length ? html`<p>${t('ai.setup.next')}</p>` : nothing}</div>`;
        if (this.pop !== 'size') return nothing;
        const n = chat.size, w = chat.weight, count = (x: number): string => x.toLocaleString(language(), {maximumSignificantDigits: 3}), {room} = MODELS.find(m => m.id === this.settings.model)!;
        return html`<div class="pop" role="dialog" aria-label=${t('ai.size.of', {n: count(n), room: count(room)})}>
            <b class="num">${t('ai.size.of', {n: count(n), room: count(room)})}</b>
            <dl>${w ? html`<dt>${t('ai.size.next')}</dt><dd class="num" id="next-costs">${t('ai.about', {sum: this.#money(w.costs.all)})}</dd>` : nothing}
                ${chat.usage.usd ? html`<dt>${t('ai.size.sofar')}</dt><dd class="num">${t('ai.about', {sum: this.#money(chat.usage.usd)})}</dd>` : nothing}</dl>
            <p>${t('ai.size.why')}</p>
            ${w ? (['recap', 'new'] as const).map(way => html`<button class="btn outline" data-begin=${way} @click=${() => { this.pop = ''; chat.choose(way); }}>${t(`ai.pause.${way}`)}</button>`) : nothing}</div>`;
    }

    /** What is to be remembered about the house, for the assistant and for the person. */
    #notes() {
        const {store} = this.editor, all = store.doc.notes ?? [], full = all.length >= NOTES.most;
        const write = (text: string, id?: string): void => {
            if (id === undefined ? text.trim() : all.find(n => n.id === id)?.text !== text) store.update(t('ai.notes.step'), d => void setNote(d, text, id));
        };
        const value = (e: Event): string => (e.target as HTMLTextAreaElement).value, enter = (e: KeyboardEvent): void => {
            if (e.key !== 'Enter' || e.isComposing) return;
            e.preventDefault();
            (e.target as HTMLElement).blur();
        };
        return html`<details class="notes"><summary>${t('ai.notes')}${all.length ? html` <span class="num">(${all.length})</span>` : nothing}</summary>
            <div class="list scroll"><p>${t('ai.notes.why')}</p>
                ${all.map((n, i) => html`<div class="jot"><textarea rows="1" maxlength=${NOTES.longest} data-note=${n.id} aria-label=${t('ai.notes.one', {n: i + 1})} .value=${n.text} @keydown=${enter} @change=${(e: Event) => write(value(e), n.id)}></textarea>
                    <button class="btn" aria-label=${t('ai.notes.drop', {n: i + 1})} @click=${() => write('', n.id)}><sh-icon name="close" size="16"></sh-icon></button></div>`)}
                ${this.jotting && !full ? html`<div class="jot"><textarea rows="1" maxlength=${NOTES.longest} id="new-note" aria-label=${t('ai.notes.new')} placeholder=${t('ai.notes.new')} @keydown=${enter} @blur=${(e: Event) => { this.jotting = false; write(value(e)); }}></textarea></div>` : nothing}
                ${full ? html`<p>${t('ai.notes.full', {n: NOTES.most})}</p>` : this.jotting ? nothing : html`<button class="btn outline" id="add-note" @click=${() => { this.jotting = true; void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>('#new-note')?.focus()); }}>${t('ai.notes.add')}</button>`}
            </div></details>`;
    }

    /** Where to stop: in a month, and within one answer. */
    #limits() {
        const s = this.settings, {server} = this, all = server?.key ? server.spent : undefined;
        if (server?.key && !letIn(server)) return nothing;
        const month = all ? all.limit : s.month, shown = (usd: number): string => (usd ? usd.toLocaleString(language(), {minimumFractionDigits: usd % 1 ? 2 : 0, maximumFractionDigits: 2, useGrouping: false}) : '');
        const taken = (e: Event, take: (usd: number) => void): void => {
            const text = (e.target as HTMLInputElement).value.replace(/[\s$]/g, '').replace(',', '.'), usd = Number(text);
            this.unset = '';
            if (!Number.isFinite(usd) || usd < 0 || usd > 100_000) this.unset = 'wrong';
            else take(Math.round(usd * 100) / 100);
        };
        const field = (id: string, usd: number, take: (usd: number) => void) => html`<input id=${id} inputmode="decimal" autocomplete="off" placeholder=${t('ai.limit.none')} .value=${shown(usd)} @change=${(e: Event) => taken(e, take)}>`;
        return html`<div class="limits"><span class="label">${t('ai.limit')}</span>
            <label for="limit-month">${t('ai.limit.month')}</label>
            ${field('limit-month', month, usd => (all ? void storeLimit(usd).then(x => { this.server = x; }, () => (this.unset = 'failed')) : this.#set({month: usd})))}
            <p class="sure">${t(all ? 'ai.limit.month.all' : 'ai.limit.month.here', {sum: this.#money(all ? all.usd : spentHere())})}</p>
            <label for="limit-ask">${t('ai.limit.ask')}</label>${field('limit-ask', s.ask, ask => this.#set({ask}))}
            <p class="sure">${t('ai.limit.ask.more')}</p>
            ${this.unset ? html`<div class="fault" role="alert">${t(`ai.limit.${this.unset}`)}</div>` : nothing}
            <p class="sure">${t('ai.limit.honest')}</p>
            <div class="links"><a href="https://platform.claude.com/settings/limits" target="_blank" rel="noopener noreferrer">${t('ai.limit.console')}</a></div></div>`;
    }

    #mine(e: Mine) {
        const {begins} = e;
        return html`${begins ? html`<div class="begins ${begins.way}"><span>${t(`ai.begins.${begins.way}`)}</span></div>
            ${begins.text ? html`<details class="recap"><summary>${t('ai.begins.show')}</summary><div>${begins.text}</div></details>` : nothing}` : nothing}
            <div class="me">
            ${e.photos.length ? html`<div class="thumbs">${e.photos.map(p => html`<div class="thumb" title=${p.name}>${p.thumb ? html`<img src=${p.thumb} alt=${p.name}>` : 'PDF'}</div>`)}</div>` : nothing}
            ${e.by && e.by !== this.server?.user?.name ? html`<small class="by">${e.by}</small>` : nothing}
            ${e.text ? html`<div class="bubble">${e.text}</div>` : nothing}</div>`;
    }
    #piece(p: Piece) {
        if (p.kind === 'text') return html`<div class="text">${prose(p.text)}</div>`;
        if (p.kind === 'note') return html`<div class="note">${p.text}</div>`;
        const going = p.state === 'coming' || p.state === 'running', known = ['read_house', 'list_houses', 'change_house', 'look', 'zoom_photo', 'details', 'find_items', 'quantities'].includes(p.tool);
        // what was looked at in another house stands there by name: nobody shall wonder what was read
        const {about} = p, other = about ? t(`ai.other.${about.what}${about.storey ? '.storey' : ''}`, {name: about.name ?? '', storey: about.storey ?? ''}) : '';
        const large = this.large === p.id;
        return html`<div class="step ${p.state}">
            <span class="mark">${going ? html`<span class="spin"></span>` : html`<sh-icon name=${p.state === 'failed' ? 'close' : p.state === 'partly' ? 'info' : 'check'} size="16"></sh-icon>`}</span>
            <div><span class=${p.tool === 'change_house' ? 'built' : ''}>${p.summary || other || (known ? t(`ai.step.${p.tool}`) : p.tool)}</span>
                ${p.summary && other ? html`<small class="other">${other}</small>` : nothing}
                ${p.state === 'partly' || (p.state === 'failed' && !['none', 'away', 'gone'].includes(about?.what ?? '')) ? html`<small>${t(`ai.step.${p.state}`)}</small>` : nothing}
                ${p.picture ? html`<button class="shot ${large ? 'large' : ''}" aria-label=${t('ai.step.picture')} aria-expanded=${large} @click=${() => (this.large = large ? null : p.id)}><img ${near(p.picture, large)} alt=""></button>` : nothing}
            </div></div>`;
    }
    #answer(a: Answer) {
        const goOn = this.chat.canResume(a), last = a.pieces.at(-1), quiet = !a.end && !(last?.kind === 'step' && (last.state === 'coming' || last.state === 'running')) && last?.kind !== 'text';
        return html`<div class="it">
            ${a.pieces.map(p => this.#piece(p))}
            ${quiet ? html`<div class="step"><span class="mark"><span class="spin"></span></span>${t('ai.thinks')}</div>` : nothing}
            ${a.end && a.end !== 'done' ? html`<div class="end ${['stopped', 'cut', 'full', 'long', 'lost', 'spent', 'limit'].includes(a.end) ? '' : 'bad'}" role="alert">${t(`ai.end.${a.end === 'lost' && a.breaks?.at(-1)?.why === 'anew' ? 'anew' : a.end}`, {sum: this.#money(a.usage.usd ?? 0)})}</div>` : nothing}
            ${a.end === 'full' && !this.chat.elsewhere ? html`<button class="btn outline take" @click=${this.#anew}>${t('ai.new')}</button>` : nothing}
            ${a.end === 'key' || a.end === 'model' || a.end === 'limit' ? html`<button class="btn outline take" @click=${() => this.#openSetup()}>${t('ai.settings')}</button>` : nothing}
            ${a.end === 'login' && !letIn(this.server) ? html`<button class="btn primary go" id="sign-again" @click=${() => void signIn(this.editor)}>${t('sign.in')}</button>` : goOn ? html`<button class="btn primary go" @click=${() => { this.#follow = true; void this.chat.resume(a); }}><sh-icon name="redo" size="16"></sh-icon>${t('ai.resume')}</button>` : nothing}
            ${this.phone && a.end && a.steps && !a.undone ? html`<button class="btn outline go show" @click=${() => this.dispatchEvent(new CustomEvent('sh-show', {bubbles: true, composed: true, detail: this.chat.canUndo(a) ? a.steps : 0}))}><sh-icon name="cube" size="16"></sh-icon>${t('ai.show')}</button>` : nothing}
            ${a.detail ? html`<details><summary>${t('ai.detail')}</summary>${a.detail}</details>` : nothing}
            ${a.undone ? html`<div class="end">${t('ai.undone')}</div>` : this.chat.canUndo(a) ? html`<button class="btn outline take undo" @click=${() => this.chat.undo(a)}><sh-icon name="undo" size="16"></sh-icon>${t('ai.undo')}</button>` : nothing}
            ${this.#anewed(a)}
            ${this.#spent(a)}
        </div>`;
    }

    #openSetup(): void {
        this.setup = true;
        this.keying = '';
        // another device may have changed it
        if (this.server) void this.#find(true);
    }
    #get = () => html`<a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener noreferrer">${t('ai.setup.get')}</a>`;
    #ownKey() {
        const s = this.settings;
        return html`<div><label for="key">${t('ai.setup.key')}</label>
            <input id="key" type="password" autocomplete="off" spellcheck="false" placeholder="sk-ant-…" .value=${s.key}
                @input=${(e: Event) => this.#set({key: (e.target as HTMLInputElement).value.trim()})}
                @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' && this.settings.key) this.#leaveSetup(); }}>
            <div class="links">${this.#get()}
                ${s.key ? html`<button class="link" id="remove-key" @click=${() => this.#set({key: ''})}>${t('ai.setup.remove')}</button>` : nothing}</div></div>`;
    }
    #serverKey(server: Server) {
        if (!letIn(server)) return html`<div class="move"><p>${t('ai.key.sign')}</p><div class="pair"><button class="btn primary" id="sign" @click=${() => void signIn(this.editor)}>${t('sign.in')}</button></div></div>`;
        const mine = this.settings.key, busy = this.keying === 'busy', typed = () => this.renderRoot.querySelector<HTMLInputElement>('#key')?.value.trim() ?? '';
        const fault = this.keying === 'failed' ? html`<div class="fault" role="alert">${t(this.#refused)}</div>` : nothing;
        if (server.key && this.keying !== 'other' && this.keying !== 'failed') return html`<div><span class="label">${t('ai.setup.key')}</span>
            <p id="key-there">${t('ai.key.there', {ends: server.ends})}</p>
            ${server.by ? html`<p class="sure" id="key-by">${t('ai.key.by', {by: server.by, at: new Date(server.at).toLocaleDateString(language(), {dateStyle: 'medium'})})}</p>` : nothing}
            ${this.keying === 'drop' ? html`<p class="sure">${t('ai.key.drop.sure')}</p>
                <div class="pair"><button class="btn outline" id="drop-yes" @click=${() => void this.#atServer(removeKey)}>${t('ai.key.drop.yes')}</button>
                    <button class="btn" @click=${() => (this.keying = '')}>${t('ai.key.cancel')}</button></div>`
                : html`<div class="links"><button class="link" id="other-key" ?disabled=${busy} @click=${() => (this.keying = 'other')}>${t('ai.key.other')}</button>
                    <button class="link" id="drop-key" ?disabled=${busy} @click=${() => (this.keying = 'drop')}>${t('ai.key.drop')}</button></div>`}
            ${mine ? html`<p class="sure">${t('ai.key.old')} <button class="link" id="old-key" @click=${() => this.#set({key: ''})}>${t('ai.key.old.remove')}</button></p>` : nothing}</div>`;
        return html`${mine && !server.key ? this.#move() : nothing}
            <div><label for="key">${t(mine && !server.key ? 'ai.key.other' : 'ai.setup.key')}</label>
                <input id="key" type="password" autocomplete="off" spellcheck="false" placeholder="sk-ant-…" @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter') this.#store(typed()); }}>
                <p class="sure">${t('ai.key.none')}</p>${fault}
                <div class="pair"><button class="btn outline" id="store-key" ?disabled=${busy} @click=${() => this.#store(typed())}>${t('ai.key.store')}</button>
                    ${server.key ? html`<button class="btn" @click=${() => (this.keying = '')}>${t('ai.key.cancel')}</button>` : nothing}</div>
                <div class="links">${this.#get()}</div></div>`;
    }
    /** the key is in this browser, and there is a better place for it */
    #move() {
        return html`<div class="move"><p>${t('ai.key.move')}</p>
            <div class="pair"><button class="btn primary" id="move-key" ?disabled=${this.keying === 'busy'} @click=${() => this.#store(this.settings.key)}>${t('ai.key.store')}</button>
                ${this.setup ? nothing : html`<button class="btn" id="keep-here" @click=${() => this.#set({here: true})}>${t('ai.key.later')}</button>`}</div>
            ${this.keying === 'failed' && !this.setup ? html`<div class="fault" role="alert">${t(this.#refused)}</div>` : nothing}</div>`;
    }
    #setup() {
        const s = this.settings;
        return html`<div class="setup scroll">
            ${this.phone && this.chat.entries.length && !this.chat.elsewhere ? html`<div>${this.#new()}<p class="sure">${t(this.#shared ? 'ai.new.tip.all' : 'ai.new.tip')}</p></div>` : nothing}
            <p>${t('ai.setup.why')}</p>
            ${this.editor.actions.has('file.programs') ? html`<button class="link" id="own-program" @click=${() => this.editor.run('file.programs')}>${t('mcp.instead')}</button>` : nothing}
            ${this.server ? this.#serverKey(this.server) : this.#ownKey()}
            <div role="radiogroup" aria-label=${t('ai.setup.model')}><span class="label">${t('ai.setup.model')}</span>
                ${MODELS.map(m => html`<button class="model" role="radio" data-model=${m.id} aria-checked=${s.model === m.id} @click=${() => this.#set({model: m.id})}>
                    <span>${m.name}</span><small>${t(`ai.setup.${m.id}`)}<br>${t('ai.setup.price', {in: m.price.in.toLocaleString(language()), out: m.price.out.toLocaleString(language())})}</small></button>`)}</div>
            <div><span class="label">${t('ai.setup.effort')}</span>
                ${this.#efforts()}
                ${this.chat.entries.length ? html`<p class="muted" style="margin-top: var(--sh-space-2)">${t('ai.setup.next')}</p>` : nothing}</div>
            ${this.#limits()}
            <button class="btn primary" id="start" ?disabled=${!this.#ready} @click=${() => this.#leaveSetup()}>${t(this.chat.entries.length ? 'ai.back' : 'ai.setup.start')}</button>
            <div class="private"><span class="label">${t('ai.setup.private')}</span>
                ${(this.server && !(s.key && !this.server.key) ? ['sent.server', 'others', this.server.login ? 'key.login' : 'key.server', this.server.projects ? 'there' : 'here', 'kept'] : ['sent', 'others', 'key', 'here', 'kept']).map(x => html`<p>${t(`ai.setup.private.${x}`)}</p>`)}</div>
        </div>`;
    }
    #leaveSetup(): void {
        this.setup = false;
        if (!this.phone) void this.updateComplete.then(() => this.focusField());
    }

    get #shared(): boolean {
        return Boolean(this.server?.projects);
    }
    #anew = () => {
        this.chat.reset();
        this.setup = !this.#ready;
    };
    /** On a phone it stands in the settings: in the header it would be a thumb's width beside two others. */
    #new() {
        return this.chat.entries.length && !this.chat.elsewhere ? html`<button class="btn outline" id="new" data-tip=${t(this.#shared ? 'ai.new.tip.all' : 'ai.new.tip')} data-tip-side="end" @click=${this.#anew}>${t('ai.new')}</button>` : nothing;
    }
    /** what became of the conversation that was here */
    #past() {
        const {chat} = this, by = chat.endedBy;
        if (chat.canBringBack) return html`<div class="past" role="status"><p>${t(this.#shared ? 'ai.ended.all' : 'ai.ended')}</p>
            <button class="btn outline" id="bring-back" @click=${() => { this.#follow = true; void chat.bringBack(); }}><sh-icon name="undo" size="16"></sh-icon>${t('ai.ended.back')}</button>
            <small>${t('ai.ended.until')}</small></div>`;
        return by === null ? nothing : html`<div class="past" role="status"><p>${by && by !== this.server?.user?.name ? t('ai.gone.by', {by}) : t('ai.gone')}</p></div>`;
    }

    /** what is not kept yet, and what was set aside */
    #kept() {
        const {chat} = this, still = chat.busy || chat.elsewhere !== null;
        return html`${chat.unkept ? html`<div class="kept unkept" role="status"><p>${t(`ai.unkept.${chat.unkept}`)}</p>
            <button class="btn outline" id="keep-now" @click=${() => void chat.keepNow()}>${t('ai.unkept.now')}</button></div>` : nothing}
            ${chat.aside ? html`<div class="kept aside" role="status"><p>${t('ai.aside', {at: fmtWhen(chat.aside.at)})}</p>
            <button class="btn outline" id="swap" data-tip=${t('ai.aside.tip')} ?disabled=${still} @click=${() => { this.#follow = true; void chat.swap(); }}>${t('ai.aside.back')}</button>
            <button class="btn" id="forget" @click=${() => void chat.forgetAside()}>${t('ai.aside.drop')}</button></div>` : nothing}`;
    }

    #talk() {
        const {chat} = this, {photos, text} = chat.draft;
        return html`${this.#notes()}
            <div class="talk scroll" aria-live="polite" @scroll=${(e: Event) => { const x = e.target as HTMLElement; this.#follow = x.scrollHeight - x.scrollTop - x.clientHeight < 40; }}>
                ${chat.entries.length ? chat.entries.map(e => (e.who === 'me' ? this.#mine(e) : this.#answer(e))) : html`<div class="intro">
                    ${this.#past()}
                    <p>${t('ai.empty')}</p>
                    <div class="tries">${TRIES.map(x => html`<button class="btn outline" data-try=${x.id} @click=${() => this.#try(x.id, x.photos)}>
                        <sh-icon name=${x.photos ? 'photo' : 'edit'} size="16"></sh-icon>${t(`ai.try.${x.id}`)}</button>`)}</div>
                    <p class="note">${t(!this.server?.projects ? 'ai.empty.once' : this.server.login ? 'ai.empty.there.login' : 'ai.empty.there')}</p></div>`}
            </div>
            <footer><div class="above scroll">
                ${letIn(this.server) && !this.server.key && this.settings.key && !this.settings.here ? this.#move() : nothing}
                ${chat.elsewhere ? html`<div class="elsewhere" role="status"><span class="spin"></span>${t('ai.elsewhere', {who: [chat.elsewhere.by, chat.elsewhere.kind].filter(Boolean).join(', ')})}</div>` : nothing}
                ${chat.quiet ? html`<div class="light" role="status">${t('ai.light')}</div>` : nothing}
                ${this.#kept()}
                ${this.#pause()}
                ${this.faults.map(f => html`<div class="fault" role="alert">${f}</div>`)}</div>
                <div class="box">${this.#pop()}
                    ${photos.length || this.reading ? html`<div class="thumbs">${photos.map(p => html`<div class="thumb" title=${p.name}>${p.thumb ? html`<img src=${p.thumb} alt=${p.name}>` : 'PDF'}
                        <button aria-label=${t('ai.detach', {name: p.name})} @click=${() => { chat.draft.photos = chat.draft.photos.filter(x => x !== p); this.#keep(); this.requestUpdate(); }}><sh-icon name="close" size="16"></sh-icon></button></div>`)}
                        ${Array.from({length: this.reading}, () => html`<div class="thumb" role="status" aria-label=${t('ai.reading')}><span class="spin"></span></div>`)}</div>` : nothing}
                    <textarea id="write" rows=${this.phone ? 1 : 2} .value=${text} aria-label=${t('ai.write')} placeholder=${t('ai.write')} @input=${(e: Event) => { chat.draft.text = (e.target as HTMLTextAreaElement).value; clearTimeout(this.#later); this.#later = setTimeout(this.#keep, 400); this.requestUpdate(); }} @paste=${this.#paste}
                        @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !this.phone) { e.preventDefault(); this.#send(); } }}></textarea>
                    <div class="bar">
                        <div class="ways">${this.phone ? html`<button class="btn text" id="shoot" @click=${() => this.#pick('camera')}><sh-icon name="camera"></sh-icon>${t('ai.camera')}</button>` : nothing}
                        <button class="btn" id="attach" data-tip=${t('ai.attach')} aria-label=${t('ai.attach')} @click=${() => this.#pick()}><sh-icon name="photo"></sh-icon></button>${this.#ready ? this.#model() : nothing}</div>
                        ${this.#ring()}
                        ${chat.busy ? html`<button class="btn primary" id="stop" data-tip=${t('ai.stop.hold')} data-tip-side="end" aria-label=${t('ai.stop')} ?data-held=${this.stopping === 'held'} style="--hold: ${HOLD}ms"
                            @pointerdown=${this.#hold.down} @click=${this.#hold.click} @contextmenu=${(e: Event) => { e.preventDefault(); e.stopPropagation(); }}><sh-icon name="stop" size="16"></sh-icon>
                            <svg class="fill" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24" pathLength="100"></circle></svg></button>`
                            : html`<button class="btn primary" id="send" data-tip=${t('ai.send')} data-tip-side="end" aria-label=${t('ai.send')} ?disabled=${chat.elsewhere !== null || this.reading > 0 || (!photos.length && !text.trim())} @click=${() => this.#send()}><sh-icon name="send"></sh-icon></button>`}
                    </div>
                </div>
                <div class="fine"><span role="status">${this.stopping && chat.busy ? html`<b>${t('ai.stop.hold')}</b>` : t('ai.hint')}</span><span class="num" data-tip=${t('ai.cost.tip')} data-tip-side="end">${this.#cost()}</span></div>
                <input id="files" type="file" multiple accept=${ACCEPT} hidden @change=${(e: Event) => { const i = e.target as HTMLInputElement; void this.#add([...i.files ?? []]); i.value = ''; }}>
                <input id="camera" type="file" accept="image/jpeg" capture="environment" hidden @change=${(e: Event) => { const i = e.target as HTMLInputElement; void this.#add([...i.files ?? []]); i.value = ''; }}>
            </footer>`;
    }

    override render() {
        if (!this.chat) return nothing;
        return html`<div style="display: contents" @dragenter=${this.#drag} @dragover=${this.#drag} @dragleave=${this.#drag} @drop=${this.#drag}>
            <header>${this.phone ? html`<sh-open-house .editor=${this.editor}></sh-open-house><span style="flex: 1"></span>` : html`<h2>${t('ai.name')}</h2>`}
                ${this.phone && this.editor.actions.get('file.share')?.enabled?.() ? html`<button class="btn" id="pass" aria-label=${t('file.share')} @click=${() => this.editor.run('file.share')}><sh-icon name="share"></sh-icon></button>` : nothing}
                ${this.phone ? nothing : this.#new()}
                <button class="btn" id="setup" data-tip=${t(this.setup && this.#ready ? 'ai.back' : 'ai.settings')} aria-label=${t('ai.settings')} aria-pressed=${this.setup} @click=${() => (this.setup ? (this.setup = false) : this.#openSetup())}><sh-icon name="gear"></sh-icon></button>
                ${this.phone ? nothing : html`<button class="btn" id="close" data-tip=${t('ui.close')} data-tip-side="end" aria-label=${t('ui.close')} @click=${() => this.dispatchEvent(new CustomEvent('sh-assistant', {bubbles: true, composed: true}))}><sh-icon name="close"></sh-icon></button>`}</header>
            ${this.setup ? this.#setup() : this.#talk()}
            ${this.over && !this.setup ? html`<div class="drop"></div>` : nothing}</div>`;
    }
}
customElements.define('sh-assistant-panel', AssistantPanel);
declare global { interface HTMLElementTagNameMap { 'sh-assistant-panel': AssistantPanel } }
