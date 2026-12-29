// Signing in at the server, where it asks for that: at the start by itself, later only when somebody wants to. The house and the
// conversation lie in the browser, so nobody loses anything by going to the provider's page and back, or by not going.
import {css, html, nothing} from 'lit';
import type {Editor} from '../app/editor.ts';
import {t} from '../i18n/index.ts';
import {findServer, knownServer, onServer, signInAddress, signOut} from '../io/server.ts';
import {session} from '../io/index.ts';
import {ShElement, controls} from './base.ts';

/** in this window it was tried already: a provider that sends one back at once must not make a circle */
const TRIED = 'sh.signin.tried';
/** somebody signed out here on purpose, and is not signed in again behind their back */
const LEFT = 'sh.signin.left';
const mark = (s: () => Storage, key: string, on?: boolean): boolean => {
    try {
        if (on === true) s().setItem(key, '1');
        if (on === false) s().removeItem(key);
        return s().getItem(key) !== null;
    } catch {
        // without storage there is no protection against the circle: then only by hand
        return true;
    }
};
const inWindow = (): Storage => sessionStorage, here = (): Storage => localStorage;

/** why it did not work, as the server says it in the address */
let trouble = '';

export async function signIn(editor: Editor): Promise<void> {
    editor.store.commit();
    // what does not get into the database in time goes into localStorage when the page leaves
    await Promise.race([session()?.save(), new Promise(go => setTimeout(go, 2000))]);
    mark(inWindow, TRIED, true);
    mark(here, LEFT, false);
    location.assign(signInAddress());
}
export async function leave(): Promise<void> {
    mark(here, LEFT, true);
    await signOut();
}
/** At the start of the page. */
export async function enter(editor: Editor): Promise<void> {
    const url = new URL(location.href);
    trouble = url.searchParams.get('login') ?? '';
    if (trouble) {
        url.searchParams.delete('login');
        history.replaceState(history.state, '', url);
    }
    const s = await findServer();
    if (!s?.login) return;
    if (s.user) mark(inWindow, TRIED, false);
    else if (!trouble && !mark(inWindow, TRIED) && !mark(here, LEFT)) await signIn(editor);
}

/** One quiet line under the bar while nobody is signed in. */
export class SignIn extends ShElement {
    static override styles = [controls, css`
        :host { display: block; min-width: 0; }
        div { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: var(--sh-space-1) var(--sh-space-3); padding: var(--sh-space-1) var(--sh-space-3); background: var(--sh-primary-soft);
            border-bottom: 1px solid var(--sh-border); color: var(--sh-text); font-size: var(--sh-font-sm); line-height: 1.4; }
    `];
    protected override watch = ['lang'] as const;
    #offServer: (() => void) | undefined;
    override connectedCallback(): void {
        super.connectedCallback();
        this.#offServer = onServer(() => this.requestUpdate());
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        this.#offServer?.();
    }
    override render() {
        const s = knownServer();
        if (!s?.login || s.user) return nothing;
        const why = ['denied', 'unavailable'].includes(trouble) ? trouble : trouble ? 'failed' : 'needed';
        return html`<div role="status"><span>${t(`sign.${why}`)}</span><button class="btn outline" id="sign-in" @click=${() => void signIn(this.editor)}>${t('sign.in')}</button></div>`;
    }
}
customElements.define('sh-sign-in', SignIn);
declare global { interface HTMLElementTagNameMap { 'sh-sign-in': SignIn } }
