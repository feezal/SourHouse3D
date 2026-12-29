// The walker on the plan: where one stands and what one sees. The dot can be moved and the cone turned; the 3D view follows.
import {LitElement, css, html, nothing, svg} from 'lit';
import type {Editor} from '../app/editor.ts';
import {onLanguage, t} from '../i18n/index.ts';
import {type Viewport, toPlan, toScreen} from './viewport.ts';

const DOT = 9, FAR = 64;

export class WalkEye extends LitElement {
    static override properties = {editor: {attribute: false}, view: {attribute: false}};
    static override styles = css`
        :host { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
        svg { width: 100%; height: 100%; display: block; }
        .cone { fill: url(#sight); stroke: none; pointer-events: auto; cursor: grab; touch-action: none; }
        .edge { fill: none; stroke: var(--sh-primary); stroke-width: 1px; opacity: 0.55; }
        .dot { fill: var(--sh-primary-fill); stroke: var(--sh-surface); stroke-width: 2px; pointer-events: auto; cursor: move; touch-action: none; }
        .pupil { fill: var(--sh-surface); }
        stop { stop-color: var(--sh-primary); }
    `;
    declare editor: Editor;
    declare view: Viewport;
    #off: (() => void)[] = [];
    #drag: {what: 'p' | 'yaw'; id: number; dx: number; dy: number} | null = null;

    override connectedCallback(): void {
        super.connectedCallback();
        this.#off = [onLanguage(() => this.requestUpdate())];
        void this.updateComplete.then(() => {
            if (this.isConnected) this.#off.push(this.editor.subscribe(e => e === 'eye' && this.requestUpdate()));
        });
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        for (const f of this.#off.splice(0)) f();
    }

    #at(e: PointerEvent): {x: number; y: number} {
        const r = this.getBoundingClientRect();
        return {x: e.clientX - r.left, y: e.clientY - r.top};
    }
    #down(e: PointerEvent, what: 'p' | 'yaw'): void {
        const {eye} = this.editor;
        if (e.button || !eye) return;
        e.stopPropagation();
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
        const s = toScreen(this.view, eye.p), at = this.#at(e);
        this.#drag = {what, id: e.pointerId, dx: s.x - at.x, dy: s.y - at.y};
    }
    #move(e: PointerEvent): void {
        const d = this.#drag, {eye} = this.editor;
        if (!d || d.id !== e.pointerId || !eye) return;
        const at = this.#at(e);
        if (d.what === 'p') return eye.steer({p: toPlan(this.view, {x: at.x + d.dx, y: at.y + d.dy})});
        const s = toScreen(this.view, eye.p);
        if (Math.hypot(at.x - s.x, at.y - s.y) > DOT) eye.steer({yaw: Math.atan2(at.x - s.x, s.y - at.y)});
    }
    #up = (): void => {
        this.#drag = null;
    };

    override render() {
        const eye = this.editor?.eye;
        if (!eye || !this.view) return nothing;
        const s = toScreen(this.view, eye.p), half = Math.min(1.2, eye.fov / 2), x = FAR * Math.sin(half), y = -FAR * Math.cos(half);
        const sector = `M0 0L${-x} ${y}A${FAR} ${FAR} 0 0 1 ${x} ${y}Z`;
        const on = (what: 'p' | 'yaw') => (e: PointerEvent) => this.#down(e, what), move = (e: PointerEvent) => this.#move(e);
        return html`<svg aria-label=${t('plan.walker')}><defs><radialGradient id="sight" gradientUnits="userSpaceOnUse" cx="0" cy="0" r=${FAR}>
                <stop offset="0" stop-opacity="0.5"></stop><stop offset="1" stop-opacity="0.12"></stop></radialGradient></defs>
            <g class="walker" transform="translate(${s.x.toFixed(1)} ${s.y.toFixed(1)})">
                ${svg`<g transform="rotate(${(eye.yaw * 180 / Math.PI).toFixed(1)})">
                    <path class="cone" d=${sector} @pointerdown=${on('yaw')} @pointermove=${move} @pointerup=${this.#up} @pointercancel=${this.#up}><title>${t('plan.walker.turn')}</title></path>
                    <path class="edge" d="M${-x} ${y}L0 0L${x} ${y}"></path></g>
                <circle class="dot" r=${DOT} @pointerdown=${on('p')} @pointermove=${move} @pointerup=${this.#up} @pointercancel=${this.#up}><title>${t('plan.walker.move')}</title></circle>
                <circle class="pupil" r="3" pointer-events="none"></circle>`}</g></svg>`;
    }
}
if (!customElements.get('sh-walk-eye')) customElements.define('sh-walk-eye', WalkEye);
declare global { interface HTMLElementTagNameMap { 'sh-walk-eye': WalkEye } }
