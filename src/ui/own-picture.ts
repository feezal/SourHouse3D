// In the inspector of a picture: a picture of the person's own instead of the motif, and which part of it is seen.
import {css, html, nothing} from 'lit';
import type {TemplateResult} from 'lit';
import {cropOf, fittedSize, shownPictures} from '../catalog/hang.ts';
import {itemType, resolveParams} from '../catalog/index.ts';
import type {Frame, ItemType} from '../catalog/types.ts';
import {language, t} from '../i18n/index.ts';
import {onAssets} from '../io/assets.ts';
import {onPictures, small} from '../io/pictures.ts';
import {PICTURE_TYPES, SCREEN_TYPES} from '../io/read-picture.ts';
import {adjustPicture, hangPicture, takeDownPicture} from '../model/commands/index.ts';
import type {HungPicture, Id, Item} from '../model/types.ts';
import {ShElement, controls, getPrefs} from './base.ts';
import {isCalm, onMotion, playAnyway, plays} from '../app/motion.ts';
import {chooseFrame, hangFiles, hangFromClipboard, hanging, onHanging, switchOn} from './hang-pictures.ts';
import {formatValue} from './parse.ts';

const FINGER = typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)') : null;
/** how many pictures of the house are offered again */
const OFFERED = 12;

export class OwnPicturePanel extends ShElement {
    static override properties = {item: {}, over: {state: true}};
    static override styles = [controls, css`
        :host { display: flex; flex-direction: column; gap: var(--sh-space-2); padding: var(--sh-space-2) var(--sh-space-3) var(--sh-space-3); border-top: 1px solid var(--sh-border); position: relative; }
        :host([over])::after { content: ''; position: absolute; inset: 4px; border: 2px dashed var(--sh-primary); border-radius: var(--sh-radius-md); background: var(--sh-primary-soft); pointer-events: none; }
        h4 { margin: var(--sh-space-1) 0 0; font: 500 var(--sh-font-xs) / 1.4 var(--sh-font); color: var(--sh-text-muted); }
        p { margin: 0; color: var(--sh-text-muted); font-size: var(--sh-font-sm); line-height: 1.35; }
        .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; }
        .acts { display: flex; flex-wrap: wrap; gap: var(--sh-space-1); }
        .acts .btn { flex: 1 1 auto; }
        .crop { position: relative; align-self: center; max-width: 100%; overflow: hidden; border-radius: var(--sh-radius-xs); box-shadow: 0 0 0 1px var(--sh-border-strong); background: var(--sh-surface-sub) center / contain no-repeat; }
        .crop.moves { cursor: grab; touch-action: none; }
        .crop.moves:active { cursor: grabbing; }
        .crop:focus-visible { box-shadow: var(--sh-focus); }
        .wall { position: relative; align-self: center; width: 200px; }
        .wall button { position: absolute; border-radius: var(--sh-radius-xs); border: 1px solid var(--sh-border-strong); background: var(--sh-surface-sub) center / cover no-repeat; }
        .wall button[aria-checked='true'] { box-shadow: 0 0 0 2px var(--sh-primary); }
        .row { display: flex; align-items: center; gap: var(--sh-space-2); min-height: var(--sh-control-md); }
        .row span { color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
        .row input { flex: 1; min-width: 0; accent-color: var(--sh-primary-fill); }
        .fit { display: flex; flex-direction: column; gap: var(--sh-space-1); }
        .fit .btn { justify-content: space-between; }
        .fit .btn span { color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
        .again { display: flex; flex-wrap: wrap; gap: var(--sh-space-1); }
        .again button { width: 40px; height: 40px; border-radius: var(--sh-radius-sm); border: 1px solid var(--sh-border); background: var(--sh-surface-sub) center / cover no-repeat; }
        .again button:hover { border-color: var(--sh-primary); }
        @media (pointer: coarse) { .btn { min-height: var(--sh-touch); } .again button { width: var(--sh-touch); height: var(--sh-touch); } }
    `];
    declare item: Id;
    declare over: boolean;
    protected override watch = ['store:doc', 'lang', 'prefs'] as const;
    #offs: (() => void)[] = [];
    constructor() {
        super();
        this.item = '';
        this.over = false;
        this.addEventListener('dragover', this.#drag);
        this.addEventListener('drop', this.#drag);
        this.addEventListener('dragleave', () => { this.over = false; });
    }
    override connectedCallback(): void {
        super.connectedCallback();
        const again = () => this.requestUpdate();
        this.#offs = [onHanging(again), onPictures(again), onAssets(again), onMotion(again)];
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        for (const off of this.#offs.splice(0)) off();
        this.#let();
    }
    protected override updated(): void {
        this.toggleAttribute('over', this.over);
    }

    #drag = (e: DragEvent): void => {
        if (!e.dataTransfer?.types.includes('Files')) return;
        // the window would lay it under the storey as a plan
        e.preventDefault();
        e.stopPropagation();
        this.over = e.type === 'dragover';
        if (e.type === 'drop') void hangFiles(this.editor, this.item, [...e.dataTransfer.files], this.#frame);
    };
    get #frame(): number {
        return hanging.item === this.item ? hanging.frame : 0;
    }
    #pick(id: string): void {
        this.renderRoot.querySelector<HTMLInputElement>(`#${id}`)!.click();
    }
    #picked = (e: Event): void => {
        const i = e.target as HTMLInputElement;
        void hangFiles(this.editor, this.item, [...i.files ?? []], this.#frame);
        i.value = '';
    };

    // --- the part that is seen: one step until it is let go
    #moving = false;
    #adjust(how: Partial<HungPicture>): void {
        const {store} = this.editor, {item} = this, frame = this.#frame;
        if (!this.#moving) store.begin(t('picture.crop.step'));
        this.#moving = true;
        store.preview(d => adjustPicture(d, item, frame, how));
    }
    #let(): void {
        if (!this.#moving) return;
        this.#moving = false;
        this.editor.store.commit();
    }
    #grab(e: PointerEvent, p: HungPicture, c: ReturnType<typeof cropOf>): void {
        if (e.button !== 0) return;
        const el = e.currentTarget as HTMLElement, box = el.getBoundingClientRect(), from = {x: p.x ?? 0.5, y: p.y ?? 0.5}, u = c.u1 - c.u0, v = c.v1 - c.v0;
        el.setPointerCapture(e.pointerId);
        // the picture goes with the hand: a whole box is as much of the picture as is seen
        const by = (d: number, size: number, seen: number, at: number): number => (seen > 0.9999 ? at : Math.min(1, Math.max(0, at - (d / size) * seen / (1 - seen))));
        const move = (m: PointerEvent): void => this.#adjust({x: by(m.clientX - e.clientX, box.width, u, from.x), y: by(m.clientY - e.clientY, box.height, v, from.y)});
        const up = (): void => {
            el.removeEventListener('pointermove', move);
            this.#let();
        };
        el.addEventListener('pointermove', move);
        for (const type of ['pointerup', 'pointercancel']) el.addEventListener(type, up, {once: true});
    }
    #nudge(e: KeyboardEvent, p: HungPicture): void {
        const by = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key];
        if (!by) return;
        // the arrows move the piece otherwise
        e.preventDefault();
        e.stopPropagation();
        const to = (v: number | undefined, d: number): number => Math.min(1, Math.max(0, (v ?? 0.5) + d * 0.05));
        this.#adjust({x: to(p.x, by[0]!), y: to(p.y, by[1]!)});
        this.#let();
    }

    override render() {
        const {doc} = this.editor.store, it = doc.items[this.item], type = it && itemType(it.type);
        if (!it || !type?.frames) return nothing;
        const params = resolveParams(type, it.params), frames = type.frames(it, params);
        // a ledge with nothing on it
        if (!frames.length) return nothing;
        const at = Math.min(this.#frame, frames.length - 1), frame = frames[at]!, p = it.pictures?.[at], asset = p && doc.assets[p.asset];
        const others = [...shownPictures({items: doc.items, underlays: {}})].filter(id => id !== p?.asset && doc.assets[id]?.pixels).slice(0, OFFERED), finger = FINGER?.matches ?? false;
        const heic = finger ? '' : ',.heic,.heif', many = frames.length > 1;
        return html`<h4>${t('picture.own')}</h4>
            ${many ? this.#wall(it, frames, at) : nothing}
            ${p && asset?.pixels ? this.#hung(it, type, params, frame, p, asset.pixels, asset.name, many) : nothing}
            ${hanging.reading ? html`<p role="status">${t('picture.reading')}</p>` : nothing}
            <div class="acts">
                <button class="btn outline" id="own-choose" @click=${() => this.#pick('own-files')}><sh-icon name="photo" size="16"></sh-icon>${t(p ? 'picture.replace' : 'picture.choose')}</button>
                ${finger ? html`<button class="btn outline" id="own-shoot" @click=${() => this.#pick('own-camera')}><sh-icon name="camera" size="16"></sh-icon>${t('picture.shoot')}</button>` : nothing}
                ${'clipboard' in navigator && 'read' in navigator.clipboard ? html`<button class="btn outline" id="own-paste" @click=${() => void hangFromClipboard(this.editor, it.id)}>${t('picture.paste')}</button>` : nothing}
                ${p ? html`<button class="btn outline" id="own-remove" @click=${() => this.editor.store.update(t('picture.remove.step'), d => takeDownPicture(d, it.id, at))}>${t('picture.remove')}</button>` : nothing}
            </div>
            ${type.display && !p ? html`<p>${t(finger ? 'picture.screen.gif' : 'picture.screen.byMouse')}</p>` : p || finger ? nothing : html`<p>${t(many ? 'picture.byMouse.many' : 'picture.byMouse')}</p>`}
            ${others.length ? html`<h4>${t('picture.again')}</h4><div class="again">${others.map(id => html`<button title=${doc.assets[id]!.name} aria-label=${doc.assets[id]!.name} style=${back(id)}
                @click=${() => this.editor.store.update(t('picture.step'), d => {
                    hangPicture(d, it.id, at, doc.assets[id]!);
                    if (type.display) switchOn(d, it.id);
                })}></button>`)}</div>` : nothing}
            <input id="own-files" type="file" accept=${(type.display ? SCREEN_TYPES : PICTURE_TYPES) + heic} ?multiple=${many} hidden @change=${this.#picked}>
            <input id="own-camera" type="file" accept="image/jpeg" capture="environment" hidden @change=${this.#picked}>`;
    }
    /** The frames as they hang, to choose one. */
    #wall(it: Item, frames: Frame[], at: number): TemplateResult {
        // on a ledge they stand higher than the piece itself
        const pc = (v: number, of: number) => `${(v / of) * 100}%`, high = Math.max(it.h, ...frames.map(f => f.y + f.h));
        return html`<div class="wall" role="radiogroup" aria-label=${t('picture.frames')} style="aspect-ratio: ${it.w} / ${high}">${frames.map((f, i) => {
            const own = it.pictures?.[i]?.asset, x = it.mirrored ? -f.x : f.x;
            return html`<button role="radio" aria-checked=${i === at} aria-label=${t('picture.frame', {n: i + 1})} title=${t('picture.frame', {n: i + 1})} @click=${() => chooseFrame(it.id, i)}
                style="left: ${pc(x - f.w / 2 + it.w / 2, it.w)}; top: ${pc(high - f.y - f.h, high)}; width: ${pc(f.w, it.w)}; height: ${pc(f.h, high)}; ${own ? back(own) : ''}"></button>`;
        })}</div>`;
    }
    #hung(it: Item, type: ItemType, params: Record<string, number | string | boolean>, frame: Frame, p: HungPicture, [w, h]: [number, number], name: string, many: boolean): TemplateResult {
        const {field} = frame, c = cropOf({...p, width: w, height: h}, field), u = c.u1 - c.u0, v = c.v1 - c.v0, moves = !p.whole && (u < 0.999 || v < 0.999);
        const ratio = w / h, off = Math.abs(field.w / field.h / ratio - 1) > 0.005;
        // CSS counts the position of a background the same way: 0 % one end, 100 % the other
        const look = `aspect-ratio: ${field.w} / ${field.h}; width: min(100%, ${Math.round(170 * field.w / field.h)}px); ${back(p.asset)}; ${p.whole ? '' : `background-size: ${100 / u}% ${100 / v}%; background-position: ${(p.x ?? 0.5) * 100}% ${(p.y ?? 0.5) * 100}%`}`;
        const unit = getPrefs().unit, measure = (m: number) => formatValue(m, 'm', unit, language());
        const fits = many || !off || type.display ? [] : (['w', 'h'] as const).flatMap(keep => {
            const size = fittedSize(type, {w: it.w, d: it.d, h: it.h}, params, ratio, keep);
            return size ? [{keep, size}] : [];
        });
        return html`<div class="crop ${moves ? 'moves' : ''}" id="own-crop" style=${look} role="img" aria-label=${moves ? `${name}. ${t('picture.crop.hint')}` : name} tabindex=${moves ? 0 : nothing}
                @pointerdown=${(e: PointerEvent) => moves && this.#grab(e, p, c)} @keydown=${(e: KeyboardEvent) => moves && this.#nudge(e, p)}></div>
            <p class="name" title=${name}>${name}</p>
            <div class="seg fill" role="radiogroup" aria-label=${t(type.display ? 'picture.screen.how' : 'picture.how')}>${([false, true] as const).map(whole => html`<button role="radio" data-value=${whole ? 'whole' : 'fill'} aria-checked=${Boolean(p.whole) === whole}
                @click=${() => this.editor.store.update(t('picture.crop.step'), d => adjustPicture(d, it.id, this.#frame, {whole}))}>${t(whole ? 'picture.whole' : type.display ? 'picture.screen.fill' : 'picture.fill')}</button>`)}</div>
            ${p.whole ? nothing : html`<div class="row"><span>${t('picture.zoom')}</span><input id="own-zoom" type="range" min="1" max="4" step="0.01" aria-label=${t('picture.zoom')} .value=${String(p.zoom ?? 1)}
                @input=${(e: Event) => this.#adjust({zoom: Number((e.target as HTMLInputElement).value)})} @change=${() => this.#let()}></div>`}
            ${moves ? html`<p>${t('picture.crop.hint')}</p>` : nothing}
            ${type.display && it.light?.on && isCalm() && this.editor.store.doc.assets[p.asset]?.format === 'gif' ? html`<p>${t('picture.calm')}</p>
                <button class="btn outline" id="own-play" aria-pressed=${plays(p.asset)} @click=${() => playAnyway(p.asset, !plays(p.asset))}>${t(plays(p.asset) ? 'picture.calm.stop' : 'picture.calm.play')}</button>` : nothing}
            ${fits.length ? html`<div class="fit"><h4>${t('picture.fit')}</h4>${fits.map(({keep, size}) => html`<button class="btn outline" data-keep=${keep}
                @click=${() => this.editor.store.update(t('picture.fit.step'), d => {
                    Object.assign(d.items[it.id]!, size);
                    adjustPicture(d, it.id, this.#frame, {x: 0.5, y: 0.5, zoom: 1});
                })}><span>${t(keep === 'w' ? 'picture.fit.w' : 'picture.fit.h')}</span><b class="num">${measure(size.w)} × ${measure(size.h)} ${unit}</b></button>`)}</div>` : nothing}`;
    }
}
const back = (id: Id): string => {
    const url = small(id);
    return url ? `background-image: url(${url})` : '';
};
customElements.define('sh-own-picture', OwnPicturePanel);
declare global {
    interface HTMLElementTagNameMap { 'sh-own-picture': OwnPicturePanel }
}
