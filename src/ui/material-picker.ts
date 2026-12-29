// Choosing a finish: the material as a tile painted at real scale, its ready-made variants, colours and laying.
// Used as a popover of the inspector and as the side panel of the paint tool.
import {LitElement, css, html, nothing} from 'lit';
import type {ParamSpec} from '../catalog/types.ts';
import {language, onLanguage, t, tx} from '../i18n/index.ts';
import {allMaterials, carriedColor, finishLook, finishParams, materialDef} from '../materials/index.ts';
import type {Offer} from '../materials/offers.ts';
import type {MaterialDef, MaterialUse} from '../materials/types.ts';
import {patchFinish} from '../model/commands/index.ts';
import type {FinishPatch} from '../model/commands/index.ts';
import type {Finish} from '../model/types.ts';
import {controls, getPrefs, onPrefs, sameFinish} from './base.ts';
import './icons.ts';
import './number-field.ts';

const urls = new Map<string, string>();
const queue: {key: string; finish: Finish; metres: number; px: number}[] = [];
const waiting = new Set<() => void>();
let scheduled = false;

function paintSwatch(finish: Finish, metres: number, px: number): string {
    try {
        const r = materialDef(finish.material).paint!(finish, px / metres);
        const tile = document.createElement('canvas');
        tile.width = r.width;
        tile.height = r.height;
        tile.getContext('2d', {willReadFrequently: true})!.putImageData(new ImageData(new Uint8ClampedArray(r.color), r.width, r.height), 0, 0);
        const out = document.createElement('canvas');
        out.width = out.height = px;
        // on the CPU: reading a picture back from the GPU waits for everything that is being drawn there
        const g = out.getContext('2d', {willReadFrequently: true})!;
        g.fillStyle = g.createPattern(tile, 'repeat')!;
        g.fillRect(0, 0, px, px);
        return out.toDataURL('image/jpeg', 0.85);
    } catch (e) {
        console.error(`swatch of ${finish.material}`, e);
        return '';
    }
}
/** Something is being pulled: selecting it opens the inspector, but its pictures can wait until the hand is still. */
let held = false;
if (typeof window !== 'undefined') {
    window.addEventListener('pointerdown', () => { held = true; }, {capture: true});
    for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, () => { held = false; }, {capture: true});
}

/** A few pictures per idle moment, so opening the picker never waits for them. */
function work(deadline?: IdleDeadline): void {
    scheduled = false;
    if (held) {
        scheduled = true;
        setTimeout(work, 150);
        return;
    }
    const until = performance.now() + 12;
    let n = 0;
    while (queue.length && (n === 0 || (deadline ? deadline.timeRemaining() > 4 : performance.now() < until))) {
        const job = queue.shift()!;
        urls.set(job.key, paintSwatch(job.finish, job.metres, job.px));
        n++;
    }
    if (n) for (const fn of waiting) fn();
    if (queue.length) schedule();
}
function schedule(): void {
    if (scheduled) return;
    scheduled = true;
    if (typeof requestIdleCallback === 'function') requestIdleCallback(work, {timeout: 300});
    else setTimeout(work, 30);
}
/** Called when more pictures are ready. */
export function onSwatches(fn: () => void): () => void {
    waiting.add(fn);
    return () => waiting.delete(fn);
}
/**
 * A square picture of the finish, `metres` wide — or null while it is not painted yet (it is then queued; `onSwatches`
 * tells when to draw again) and for plain colours, which need none.
 */
export function swatchUrl(finish: Finish, metres = 1.5, px = 96): string | null {
    const def = materialDef(finish.material);
    if (!def.paint || typeof document === 'undefined') return null;
    const key = `${JSON.stringify(finish)}|${metres}|${px}`;
    const known = urls.get(key);
    if (known !== undefined) return known || null;
    if (!queue.some(j => j.key === key)) queue.push({key, finish, metres, px});
    schedule();
    return null;
}

/** The CSS background of a finish: its picture, else its colour. */
export function swatchStyle(finish: Finish, metres?: number): string {
    const url = swatchUrl(finish, metres);
    return `background-color: ${finishLook(finish).color};${url ? ` background-image: url(${url}); background-size: cover;` : ''}`;
}

/** `sh-finish`: the finish that was chosen; `patch` when only something about it was changed, so that several things keep what they differ in. */
export class FinishEvent extends CustomEvent<Finish> {
    readonly patch: FinishPatch | undefined;
    constructor(finish: Finish, patch?: FinishPatch) {
        super('sh-finish', {detail: finish, bubbles: true, composed: true});
        this.patch = patch;
    }
}
const NONE: ReadonlySet<string> = new Set();

/**
 * Event `sh-finish` (FinishEvent) on every change; `sh-room` when "whole room" is pressed. For several things that do not look alike `finish` holds
 * what they agree on (nothing at all when it is not even the material) and `differs` names the rest; that is shown as different.
 */
export class MaterialPicker extends LitElement {
    static override properties = {
        finish: {attribute: false}, differs: {attribute: false}, offers: {attribute: false}, use: {}, uses: {type: Boolean}, room: {type: Boolean}, all: {}, category: {state: true}, query: {state: true},
    };
    static override styles = [controls, css`
        :host { display: flex; flex-direction: column; min-height: 0; }
        .top { padding: var(--sh-space-3) var(--sh-space-3) var(--sh-space-2); display: flex; flex-direction: column; gap: var(--sh-space-2); }
        .cats { display: flex; flex-wrap: wrap; gap: 2px var(--sh-space-1); }
        .cat { height: 24px; padding: 0 var(--sh-space-2); border-radius: var(--sh-radius-full); color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
        .cat:hover { background: var(--sh-hover); color: var(--sh-text); }
        .cat[aria-checked='true'] { background: var(--sh-primary-soft); color: var(--sh-primary-text); }
        .body { flex: 1 1 0; min-height: 96px; padding: 0 var(--sh-space-3) var(--sh-space-3); }
        .body h4:first-child { margin-top: 0; }
        .detail { flex: 0 1 auto; max-height: 62%; padding: var(--sh-space-2) var(--sh-space-3) var(--sh-space-3); border-top: 1px solid var(--sh-border); background: var(--sh-surface-sub); }
        .detail select, .detail sh-number { --sh-surface-sub: var(--sh-surface); }
        .which { display: flex; align-items: center; gap: var(--sh-space-2); }
        .which i { width: 20px; height: 20px; border-radius: var(--sh-radius-sm); border: 1px solid var(--sh-border-strong); }
        .which b { font-weight: 600; }
        .which i.mixed { border-style: dashed; background: linear-gradient(135deg, transparent 47%, var(--sh-border-strong) 47% 53%, transparent 53%); }
        .switch[aria-checked='mixed']::after { transform: translateX(7px); }
        h4 { margin: var(--sh-space-3) 0 var(--sh-space-1); font: 500 var(--sh-font-xs) / 1.4 var(--sh-font); color: var(--sh-text-muted); }
        .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(56px, 1fr)); gap: var(--sh-space-2) var(--sh-space-1); }
        /* room for the ring of the chosen one */
        .offers { padding-top: 4px; }
        @media (max-width: 720px) { .detail { max-height: 40%; } }
        .mat { display: flex; flex-direction: column; align-items: center; gap: var(--sh-space-1); font-size: var(--sh-font-xs); line-height: 1.2; text-align: center;
            color: var(--sh-text-muted); padding: 2px 0; border-radius: var(--sh-radius-md); min-width: 0; }
        .mat i { width: 52px; height: 52px; border-radius: var(--sh-radius-md); border: 1px solid var(--sh-border); display: block;
            transition: transform var(--sh-duration) var(--sh-ease), box-shadow var(--sh-duration) var(--sh-ease); }
        .mat span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
        .mat:hover i { transform: translateY(-1px); box-shadow: var(--sh-shadow-1); }
        .mat:hover { color: var(--sh-text); }
        .mat[aria-checked='true'] i { box-shadow: 0 0 0 2px var(--sh-surface), 0 0 0 4px var(--sh-primary); }
        .mat[aria-checked='true'] { color: var(--sh-text); }
        .dots { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
        .dot { width: 24px; height: 24px; border-radius: 50%; border: 1px solid var(--sh-border-strong); transition: transform var(--sh-duration) var(--sh-ease); }
        .dot:hover { transform: scale(1.12); }
        .dot[aria-checked='true'] { box-shadow: 0 0 0 2px var(--sh-surface), 0 0 0 4px var(--sh-primary); }
        .own { position: relative; display: grid; place-items: center; color: var(--sh-text-muted); background: var(--sh-surface-sub); }
        .own input { position: absolute; inset: 0; opacity: 0; cursor: pointer; width: 100%; height: 100%; }
        .hex { width: 92px; height: var(--sh-control-sm); font-family: var(--sh-font-mono); font-size: var(--sh-font-sm); margin-left: auto; }
        .params { display: flex; flex-direction: column; gap: var(--sh-space-1); }
        .prow { display: flex; align-items: center; justify-content: space-between; gap: var(--sh-space-2); min-height: var(--sh-control-md); }
        .prow > span { color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
        select { font: inherit; color: inherit; height: var(--sh-control-md); border: 1px solid transparent; border-radius: var(--sh-radius-md); background: var(--sh-surface-sub);
            padding: 0 var(--sh-space-2); max-width: 170px; }
        select:hover { border-color: var(--sh-border-strong); }
        .foot { display: flex; gap: var(--sh-space-2); padding: var(--sh-space-2) var(--sh-space-3); border-top: 1px solid var(--sh-border); }
        .foot .btn { flex: 1; }
        .empty { padding: var(--sh-space-5) 0; color: var(--sh-text-muted); text-align: center; }
        .switch { width: 32px; height: 18px; border-radius: 9px; background: var(--sh-border-strong); position: relative; transition: background var(--sh-duration) var(--sh-ease); flex: none; }
        .switch::after { content: ''; position: absolute; left: 2px; top: 2px; width: 14px; height: 14px; border-radius: 50%; background: var(--sh-surface); transition: transform var(--sh-duration) var(--sh-ease); }
        .switch[aria-checked='true'] { background: var(--sh-primary-fill); }
        .switch[aria-checked='true']::after { transform: translateX(14px); }
    `];
    declare finish: Finish | undefined;
    /** 'color', 'rotation', ids of parameters */
    declare differs: ReadonlySet<string>;
    /** ready-made finishes for the thing it was opened for, by name, before everything else */
    declare offers: readonly Offer[];
    /** which materials come first */
    declare use: MaterialUse | '';
    /** offer every use as a chip (the paint panel) instead of the one it was opened for */
    declare uses: boolean;
    /** offer "whole room" */
    declare room: boolean;
    /** what that button says ("Ganzer Raum", "Ganze Fassade") */
    declare all: string;
    declare category: MaterialUse | 'all';
    declare query: string;
    #off: (() => void)[] = [];
    #touched = false;

    constructor() {
        super();
        this.use = '';
        this.differs = NONE;
        this.offers = [];
        this.room = false;
        this.all = '';
        this.uses = false;
        this.category = 'all';
        this.query = '';
    }
    override connectedCallback(): void {
        super.connectedCallback();
        this.#off = [onLanguage(() => this.requestUpdate()), onPrefs(() => this.requestUpdate()), onSwatches(() => this.requestUpdate())];
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        for (const off of this.#off) off();
    }

    #emit(finish: Finish, patch?: FinishPatch): void {
        this.finish = finish;
        this.differs = patch ? new Set([...this.differs].filter(k => !(k in patch) && !(k in (patch.params ?? {})))) : NONE;
        this.dispatchEvent(new FinishEvent(finish, patch));
    }
    #material(def: MaterialDef): void {
        if (this.finish?.material === def.id) return;
        // the laying never goes along
        const color = this.finish && carriedColor(this.finish, def);
        this.#emit({material: def.id, ...(color ? {color} : {})});
    }
    #patch(patch: FinishPatch): void {
        if (this.finish) this.#emit(patchFinish(this.finish, patch), patch);
    }
    #param(id: string, value: number | string | boolean): void {
        this.#patch({params: {[id]: value}});
    }

    #paramRow(p: ParamSpec, value: number | string | boolean) {
        const open = this.differs.has(p.id), dash = open ? t('ui.insp.mixed') : '';
        // a joint is said in millimetres: in metres "3" would be cut down to the widest one without a word
        if (p.type === 'number' && p.unit === 'm' && p.max <= 0.03) {
            const set = (e: CustomEvent<number>) => this.#param(p.id, Math.round(e.detail * 10) / 1e4);
            return html`<sh-number wide data-field=${p.id} label=${tx(p.label)} unit="mm" .value=${open ? undefined : Number(value) * 1000} placeholder=${dash} .min=${p.min * 1000} .max=${p.max * 1000} .step=${p.step * 1000}
                @sh-preview=${set} @sh-commit=${set}></sh-number>`;
        }
        if (p.type === 'number') {
            return html`<sh-number wide label=${tx(p.label)} unit=${p.unit ?? ''} .value=${open ? undefined : Number(value)} placeholder=${dash} .min=${p.min} .max=${p.max} .step=${p.step}
                @sh-preview=${(e: CustomEvent<number>) => this.#param(p.id, e.detail)} @sh-commit=${(e: CustomEvent<number>) => this.#param(p.id, e.detail)}></sh-number>`;
        }
        if (p.type === 'boolean') {
            return html`<div class="prow"><span>${tx(p.label)}</span>
                <button class="switch" role="switch" aria-label=${tx(p.label)} aria-checked=${open ? 'mixed' : value === true} @click=${() => this.#param(p.id, open || value !== true)}></button></div>`;
        }
        // options whose value is a colour are picked by eye
        if (p.options.every(o => /^#[0-9a-f]{6}$/i.test(o.value))) {
            return html`<div class="prow"><span>${tx(p.label)}</span><div class="dots">${p.options.map(o => html`<button class="dot" role="radio" title=${tx(o.label)}
                aria-label=${tx(o.label)} aria-checked=${!open && value === o.value} style="background: ${o.value}" @click=${() => this.#param(p.id, o.value)}></button>`)}</div></div>`;
        }
        return html`<div class="prow"><span>${tx(p.label)}</span><select aria-label=${tx(p.label)} @change=${(e: Event) => this.#param(p.id, (e.target as HTMLSelectElement).value)}>
            ${open ? html`<option value="" selected disabled>${dash}</option>` : nothing}
            ${p.options.map(o => html`<option value=${o.value} ?selected=${!open && value === o.value}>${tx(o.label)}</option>`)}</select></div>`;
    }

    override render() {
        const all = allMaterials();
        const lang = language();
        const def = this.finish ? materialDef(this.finish.material) : undefined;
        const q = this.query.trim().toLowerCase();
        const USES: MaterialUse[] = ['wall', 'floor', 'ceiling', 'facade', 'roof', 'joinery', 'furniture', 'outdoor'];
        const chips = (this.uses ? USES : this.use ? [this.use as MaterialUse] : []).filter(u => all.some(m => m.uses.includes(u)));
        // opened for a floor it shows floors; "all" is one press away
        const category = this.#touched ? this.category : chips.includes(this.use as MaterialUse) ? this.use as MaterialUse : 'all';
        const list = q
            ? all.filter(m => `${m.name.de} ${m.name.en} ${m.keywords?.join(' ') ?? ''}`.toLowerCase().includes(q))
            : category === 'all' ? all : all.filter(m => m.uses.includes(category));
        const cats = [...new Set(list.map(m => m.category))];
        const choose = (c: MaterialUse | 'all') => {
            this.#touched = true;
            this.category = c;
            this.query = '';
        };
        const params = this.finish && def ? finishParams(this.finish) : {};
        // not even the material is the same: a colour is still what most people come for, so it is offered as paint
        const paint = !this.finish && this.differs.size ? list.find(m => m.tintable && m.swatches?.length && (m.category === 'paint' || m.category === 'plaster')) : undefined;
        const tint = def ?? paint, open = !this.finish || this.differs.has('color');
        const color = this.finish ? finishLook(this.finish).color : '#ffffff';
        const dye = (c: string) => (paint ? this.#emit({material: paint.id, color: c}) : this.#patch({color: c}));
        const recent = getPrefs().recentFinishes;
        return html`
            <div class="top">
                <input type="search" placeholder=${t('ui.materials.search')} .value=${this.query} @input=${(e: InputEvent) => (this.query = (e.target as HTMLInputElement).value)}>
                <div class="cats" role="radiogroup">
                    ${chips.map(u => html`<button class="cat" role="radio" data-use=${u} aria-checked=${category === u && !q} @click=${() => choose(u)}>${t(`ui.use.${u}`)}</button>`)}
                    <button class="cat" role="radio" data-use="all" aria-checked=${category === 'all' && !q} @click=${() => choose('all')}>${t('ui.mat.all')}</button>
                </div>
            </div>
            <div class="body scroll">
                ${all.length === 0 ? html`<div class="empty">${t('ui.materials.none')}</div>` : nothing}
                ${this.offers.length && !q && category === this.use ? html`<div class="grid offers" role="radiogroup" aria-label=${t('ui.materials.offers')}>
                    ${this.offers.map(o => html`<button class="mat" role="radio" data-offer=${o.id} aria-checked=${!this.differs.size && sameFinish(o.finish, this.finish)} title=${tx(o.name)} @click=${() => this.#emit(o.finish)}>
                        <i style=${swatchStyle(o.finish, 0.6)}></i><span>${tx(o.name)}</span></button>`)}</div><h4>${t('ui.materials.more')}</h4>` : nothing}
                ${recent.length && !q ? html`<div class="dots" style="margin-bottom: var(--sh-space-3)" aria-label=${t('ui.catalog.recent')}>
                    ${recent.map(f => html`<button class="dot" data-recent=${f.material} title=${tx(materialDef(f.material).name)} aria-label=${tx(materialDef(f.material).name)}
                        aria-checked=${!this.differs.size && sameFinish(f, this.finish)} style=${swatchStyle(f)} @click=${() => this.#emit(f)}></button>`)}</div>` : nothing}
                ${cats.map(c => html`${cats.length > 1 ? html`<h4>${t(`ui.mat.${c}`)}</h4>` : nothing}<div class="grid" role="radiogroup">
                    ${list.filter(m => m.category === c).map(m => html`<button class="mat" role="radio" data-material=${m.id} aria-checked=${def?.id === m.id} title=${m.name[lang]} @click=${() => this.#material(m)}>
                        <i style=${swatchStyle(def?.id === m.id && this.finish && !this.differs.size ? this.finish : {material: m.id})}></i><span>${m.name[lang]}</span></button>`)}
                </div>`)}
            </div>
            ${tint && (tint.presets?.length || tint.tintable || tint.params?.length) ? html`<div class="detail scroll">
                <div class="which"><i class=${this.differs.size ? 'mixed' : ''} style=${this.differs.size ? nothing : swatchStyle(this.finish!)}></i><b>${tint.name[lang]}</b></div>
                ${def?.params?.length ? html`<h4>${t('ui.materials.options')}</h4><div class="params">
                    ${def.params.map(p => this.#paramRow(p, params[p.id] ?? p.default))}
                    ${def.paint ? html`<div class="prow"><span>${t('ui.materials.direction')}</span><div class="seg" role="radiogroup">
                        ${[0, 45, 90].map(r => html`<button role="radio" aria-checked=${!this.differs.has('rotation') && (this.finish?.rotation ?? 0) === r} @click=${() => this.#patch({rotation: r || undefined})}>${r}°</button>`)}</div></div>` : nothing}
                </div>` : nothing}
                ${def?.presets?.length ? html`<h4>${t('ui.materials.variants')}</h4><div class="grid" role="radiogroup">
                    ${def.presets.map(p => {
                        const f: Finish = {material: def.id, ...(p.color ? {color: p.color} : {}), ...(p.params ? {params: p.params} : {})};
                        return html`<button class="mat" role="radio" data-preset=${p.id} aria-checked=${!this.differs.size && sameFinish(f, this.finish)} title=${tx(p.name)} @click=${() => this.#emit(f)}>
                            <i style=${swatchStyle(f)}></i><span>${tx(p.name)}</span></button>`;
                    })}</div>` : nothing}
                ${tint.tintable ? html`<h4>${t('ui.materials.colors')}</h4><div class="dots" role="radiogroup">
                    ${(tint.swatches ?? []).map(s => html`<button class="dot" role="radio" title=${s.name ? tx(s.name) : s.color} aria-label=${s.name ? tx(s.name) : s.color}
                        aria-checked=${!open && this.finish?.color?.toLowerCase() === s.color.toLowerCase()} style="background: ${s.color}" @click=${() => dye(s.color)}></button>`)}
                    <label class="dot own" title=${t('ui.materials.custom')}><sh-icon name="plus" size="16"></sh-icon>
                        <input type="color" aria-label=${t('ui.materials.custom')} .value=${color} @input=${(e: Event) => dye((e.target as HTMLInputElement).value)}></label>
                    <input class="hex" type="text" spellcheck="false" aria-label="Hex" .value=${open ? '' : color} placeholder=${open ? t('ui.insp.mixed') : ''}
                        @change=${(e: Event) => { const v = (e.target as HTMLInputElement).value.trim(); if (/^#[0-9a-f]{6}$/i.test(v)) dye(v.toLowerCase()); }}>
                </div>` : nothing}
            </div>` : nothing}
            ${this.room ? html`<div class="foot"><button class="btn outline" id="whole-room" @click=${() => this.dispatchEvent(new CustomEvent('sh-room', {bubbles: true, composed: true}))}>
                ${this.all || t('ui.materials.room')}</button></div>` : nothing}`;
    }
}
customElements.define('sh-material-picker', MaterialPicker);
declare global { interface HTMLElementTagNameMap { 'sh-material-picker': MaterialPicker } }
