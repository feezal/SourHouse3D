// The first moment: no dialog, one sentence over the empty lawn and a few quiet ways in.
import {css, html, nothing} from 'lit';
import {t} from '../i18n/index.ts';
import {sync} from '../io/index.ts';
import {ShElement, controls} from './base.ts';

export class Welcome extends ShElement {
    static override styles = [controls, css`
        :host { position: absolute; left: calc(var(--mid, 0.5) * 100%); top: 7vh; transform: translateX(-50%); z-index: 4; display: flex; flex-direction: column; align-items: center;
            pointer-events: none; text-align: center; padding: var(--sh-space-5) var(--sh-space-4) var(--sh-space-3); width: max-content; max-width: min(calc(100% - 32px), max(260px, calc(var(--room, 1) * 100% - 48px)));
            background: var(--sh-surface); border: 1px solid var(--sh-border); border-radius: var(--sh-radius-lg); box-shadow: var(--sh-shadow-2); }
        h1 { margin: 0; font: 600 26px / 1.15 var(--sh-font); letter-spacing: -0.02em; color: var(--sh-text); }
        p { margin: var(--sh-space-2) 0 var(--sh-space-4); max-width: 400px; color: var(--sh-text-muted); font-size: var(--sh-font-lg); line-height: 1.45; }
        .ways { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 var(--sh-space-1); margin-top: var(--sh-space-2); }
        .first { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--sh-space-2); }
        .first .btn { pointer-events: auto; }
        /* only the buttons catch the pointer: the first drag may well begin on the card that asks for it */
        .ways .btn { pointer-events: auto; padding: 0 var(--sh-space-2); color: var(--sh-text-muted); font-size: var(--sh-font-sm); height: var(--sh-control-sm); }
        .ways .btn:hover { color: var(--sh-text); }
        /* on a phone the storeys stand beside it, not on it */
        @media (max-width: 720px) { :host { left: var(--sh-space-2); right: 72px; width: auto; max-width: 400px; transform: none; padding-inline: var(--sh-space-2); } h1 { font-size: 22px; } }
    `];
    protected override watch = ['lang', 'actions'] as const;

    #off: (() => void) | undefined;
    override connectedCallback(): void {
        super.connectedCallback();
        this.#off = sync()?.subscribe(() => this.requestUpdate());
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        this.#off?.();
    }

    override render() {
        // somebody who comes for the first time finds what the others have built
        const houses = sync()?.remotes.filter(r => !r.deleted).length ?? 0;
        const has = (id: string) => this.editor.actions.has(id);
        return html`
            <h1>${t('ui.welcome.title')}</h1>
            <p>${t('ui.welcome.sub')}</p>
            <div class="first"><button class="btn primary" id="demo" @click=${() => this.editor.run('file.demo')}>${t('ui.welcome.demo')}</button>
                ${has('view.assistant') ? html`<button class="btn outline" id="assistant" @click=${() => this.editor.run('view.assistant')}>${t('ui.welcome.assistant')}</button>` : nothing}</div>
            <div class="ways">
                ${houses ? html`<button class="btn" id="houses" @click=${() => this.editor.run('file.projects')}>${t('ui.welcome.houses', {count: houses})}</button>` : nothing}
                ${has('file.underlay') ? html`<button class="btn" id="underlay" @click=${() => this.editor.run('file.underlay')}>${t('ui.welcome.underlay')}</button>` : nothing}
                ${has('file.open') ? html`<button class="btn" id="open" @click=${() => this.editor.run('file.open')}>${t('ui.welcome.open')}</button>` : nothing}
                ${has('file.import.sh3d') ? html`<button class="btn" id="sh3d" @click=${() => this.editor.run('file.import.sh3d')}>${t('ui.welcome.sh3d')}</button>` : nothing}
            </div>`;
    }
}
customElements.define('sh-welcome', Welcome);
declare global { interface HTMLElementTagNameMap { 'sh-welcome': Welcome } }
