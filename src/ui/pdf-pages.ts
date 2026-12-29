// A PDF with several pages: which one is the plan? Small pictures of the pages, one click.
import {css, html, nothing} from 'lit';
import {LitElement} from 'lit';
import type {Pdf} from '../io/pdf.ts';
import {t} from '../i18n/index.ts';
import {controls} from './base.ts';
import './icons.ts';

const THUMB = 440;

export class PdfPages extends LitElement {
    static override styles = [controls, css`
        dialog { width: min(760px, calc(100vw - 48px)); max-height: min(720px, calc(100vh - 48px)); padding: 0; border: 1px solid var(--sh-border); border-radius: var(--sh-radius-lg);
            background: var(--sh-surface); color: var(--sh-text); box-shadow: var(--sh-shadow-3); overflow: hidden; }
        dialog[open] { display: flex; flex-direction: column; }
        dialog::backdrop { background: var(--sh-scrim); }
        header { display: flex; align-items: center; gap: var(--sh-space-2); padding: var(--sh-space-3) var(--sh-space-3) var(--sh-space-3) var(--sh-space-4); border-bottom: 1px solid var(--sh-border); }
        header div { flex: 1; min-width: 0; }
        h2 { margin: 0; font: 600 var(--sh-font-xl) / 1.3 var(--sh-font); }
        small { display: block; color: var(--sh-text-muted); font-size: var(--sh-font-sm); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .pages { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: var(--sh-space-3); padding: var(--sh-space-4); overflow-y: auto; }
        .page { display: flex; flex-direction: column; align-items: center; gap: var(--sh-space-2); padding: var(--sh-space-2); border: 1px solid transparent; border-radius: var(--sh-radius-md); }
        .page:hover { background: var(--sh-hover); border-color: var(--sh-border); }
        .sheet { height: 170px; width: 100%; display: grid; place-items: center; }
        canvas { max-width: 100%; max-height: 170px; box-shadow: var(--sh-shadow-1); border-radius: var(--sh-radius-xs); }
        canvas:not([data-drawn]) { visibility: hidden; }
    `];
    pdf!: Pdf;
    file = '';
    done: (page: number | null) => void = () => {};
    #seen: IntersectionObserver | null = null;
    #queue: HTMLCanvasElement[] = [];
    #busy = false;
    #over = false;

    override firstUpdated(): void {
        this.renderRoot.querySelector('dialog')!.showModal();
        // a set of plans can have a hundred sheets: only what is looked at is drawn, one after the other
        this.#seen = new IntersectionObserver(list => {
            for (const x of list) if (x.isIntersecting) {
                this.#seen!.unobserve(x.target);
                this.#queue.push((x.target as HTMLElement).querySelector('canvas')!);
            }
            void this.#draw();
        }, {root: this.renderRoot.querySelector('.pages'), rootMargin: '200px'});
        for (const p of this.renderRoot.querySelectorAll('.page')) this.#seen.observe(p);
    }
    async #draw(): Promise<void> {
        if (this.#busy) return;
        this.#busy = true;
        for (let c = this.#queue.shift(); c && !this.#over; c = this.#queue.shift()) {
            await this.pdf.draw(Number(c.dataset['page']), c, THUMB).catch(() => undefined);
            c.dataset['drawn'] = '';
        }
        this.#busy = false;
    }
    #finish(page: number | null): void {
        if (this.#over) return;
        this.#over = true;
        this.#seen?.disconnect();
        this.done(page);
    }

    override render() {
        if (!this.pdf) return nothing;
        // the keys of the shell must not work behind it
        return html`<dialog aria-label=${t('underlay.pages')} @close=${() => this.#finish(null)} @keydown=${(e: Event) => e.stopPropagation()}
            @click=${(e: MouseEvent) => e.target === e.currentTarget && this.#finish(null)}>
            <header><div><h2>${t('underlay.pages')}</h2><small>${this.file}</small></div>
                <button class="btn" title=${t('underlay.cancel')} aria-label=${t('underlay.cancel')} @click=${() => this.#finish(null)}><sh-icon name="close"></sh-icon></button></header>
            <div class="pages">${Array.from({length: this.pdf.pages}, (_, i) => html`<button class="page" data-page=${i + 1} @click=${() => this.#finish(i + 1)}>
                <span class="sheet"><canvas data-page=${i + 1}></canvas></span><span>${t('underlay.page', {n: i + 1})}</span></button>`)}</div>
        </dialog>`;
    }
}
if (!customElements.get('sh-pdf-pages')) customElements.define('sh-pdf-pages', PdfPages);

/** null: none, the user has thought better of it */
export function choosePage(file: string, pdf: Pdf): Promise<number | null> {
    return new Promise(done => {
        const el = new PdfPages();
        el.pdf = pdf;
        el.file = file;
        el.done = page => {
            el.remove();
            done(page);
        };
        document.body.append(el);
    });
}
