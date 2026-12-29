// A magnifier beside the pointer: the plan pictures around one point, larger, with a cross on the point itself.
import {LitElement, css, html, nothing, svg} from 'lit';
import type {Editor} from '../app/editor.ts';
import {onPictures, picture} from '../io/pictures.ts';
import {onLevel} from '../model/doc.ts';

const SIZE = 156, AWAY = 26, ZOOM = 4;

export class PlanLoupe extends LitElement {
    static override properties = {editor: {attribute: false}};
    static override styles = css`
        :host { position: fixed; left: 0; top: 0; z-index: 19; pointer-events: none; }
        svg { display: block; width: ${SIZE}px; height: ${SIZE}px; border-radius: var(--sh-radius-full); background: var(--sh-surface);
            box-shadow: var(--sh-shadow-2), 0 0 0 1px var(--sh-border-strong); overflow: hidden; }
        image { filter: var(--sh-picture-filter); }
        path { fill: none; stroke: var(--sh-primary); stroke-width: 1.25px; }
        .halo { stroke: var(--sh-surface); stroke-width: 3px; opacity: 0.7; }
    `;
    declare editor: Editor;
    #off: (() => void)[] = [];

    override connectedCallback(): void {
        super.connectedCallback();
        this.#off = [onPictures(() => this.requestUpdate())];
        void this.updateComplete.then(() => {
            if (this.isConnected) this.#off.push(this.editor.subscribe(e => (e === 'overlay' || e === 'tool') && this.requestUpdate()));
        });
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        for (const f of this.#off.splice(0)) f();
    }

    override render() {
        const {editor} = this, at = editor?.lastPointer, p = at?.view === '2d' ? editor.tool?.loupe?.() : null;
        if (!at || !p) return nothing;
        const seen = onLevel(editor.store.doc.underlays, editor.store.levelId).filter(u => !u.hidden)
            .flatMap(u => { const x = picture(u.assetId); return x ? [{u, x}] : []; });
        if (!seen.length) return nothing;
        // larger than on the plan; the picture's own pixels are the limit in both directions
        const pixels = Math.max(...seen.map(({u, x}) => x.w / u.width));
        const scale = Math.min(12 * pixels, Math.max(1.5 * pixels, at.pxPerM * ZOOM)), r = SIZE / 2;
        const h = `M0 ${r}H${r - 6}M${r + 6} ${r}H${SIZE}M${r} 0V${r - 6}M${r} ${r + 6}V${SIZE}`, dot = `M${r - 0.5} ${r}h1`;
        // up and to the left of the pointer: the other side belongs to the tool's fields, and a finger covers what is below it
        const edge = ((this.getRootNode() as ShadowRoot).host?.getBoundingClientRect().left ?? 0) + 8;
        const left = at.clientX - AWAY - SIZE < edge ? at.clientX + AWAY : at.clientX - AWAY - SIZE;
        const top = Math.max(8, at.clientY - AWAY - SIZE);
        this.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
        return html`<svg viewBox="0 0 ${SIZE} ${SIZE}">
            <g transform="translate(${r} ${r}) scale(${scale}) translate(${-p.x} ${-p.y})">${seen.map(({u, x}) => svg`<image href=${x.url} preserveAspectRatio="none"
                x=${u.x - u.width / 2} y=${u.y - u.height / 2} width=${u.width} height=${u.height} transform="rotate(${u.rotation} ${u.x} ${u.y})"></image>`)}</g>
            <path class="halo" d=${h}></path><path d=${h + dot}></path></svg>`;
    }
}
if (!customElements.get('sh-loupe')) customElements.define('sh-loupe', PlanLoupe);
declare global { interface HTMLElementTagNameMap { 'sh-loupe': PlanLoupe } }
