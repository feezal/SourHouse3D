// In the inspector of a piece somebody else made: who that was, a newer version if one is installed, and the way to have it in every house.
import {css, html, nothing} from 'lit';
import {isInstalled, newerOf} from '../catalog/installed.ts';
import {t} from '../i18n/index.ts';
import {giveModel} from '../io/models/index.ts';
import type {Id} from '../model/types.ts';
import {ShElement, controls} from './base.ts';

export class OwnModel extends ShElement {
    static override properties = {item: {}};
    static override styles = [controls, css`
        :host { display: flex; flex-direction: column; gap: var(--sh-space-2); padding: var(--sh-space-2) var(--sh-space-3) var(--sh-space-3); border-top: 1px solid var(--sh-border); }
        p { margin: 0; color: var(--sh-text-muted); font-size: var(--sh-font-sm); line-height: 1.4; overflow-wrap: anywhere; }
    `];
    protected override watch = ['model', 'lang'] as const;
    declare item: Id;

    override render() {
        const {store} = this.editor, it = store.doc.items[this.item], asset = it && store.doc.assets[it.type.replace(/^asset:/, '')];
        if (!it || !asset) return nothing;
        const newer = newerOf(store.doc, it.type), about = [asset.creator && t('models.by', {author: asset.creator}), asset.license && t('models.license', {license: asset.license})].filter(Boolean).join(' · ');
        return html`${about ? html`<p id="about">${about}</p>` : nothing}
            ${newer ? html`<p>${t('models.newer')}</p><button class="btn outline" id="take-newer" @click=${() => store.update(t('models.newer.take'), d => void (d.items[it.id]!.type = newer.id))}>${t('models.newer.take')}</button>` : nothing}
            ${newer || isInstalled(asset.id) ? nothing : html`<p>${t('models.everywhere')}</p><button class="btn outline" id="give" @click=${() => void giveModel(this.editor, asset.id)}>${t('models.give.install')} …</button>`}`;
    }
}
customElements.define('sh-own-model', OwnModel);
declare global { interface HTMLElementTagNameMap { 'sh-own-model': OwnModel } }
