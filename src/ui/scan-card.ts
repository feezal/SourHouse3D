// What was found in the scan, before any of it is taken: how many heights, how well they fit, and where nothing was scanned.
import {css, html, nothing} from 'lit';
import {findGround, scanOf} from '../app/scan.ts';
import {dropScan, takeHeights} from '../io/scan-files.ts';
import {language, t} from '../i18n/index.ts';
import {besideScan} from '../model/commands/index.ts';
import type {ScanTool} from '../tools/scan.ts';
import {ShElement, controls} from './base.ts';
import './icons.ts';
import './number-field.ts';

export class ScanCard extends ShElement {
    protected override watch = ['tool', 'lang', 'store:doc', 'overlay'] as const;
    static override styles = [controls, css`
        :host { position: absolute; left: var(--sh-space-3); right: var(--sh-space-3); bottom: var(--sh-space-3); z-index: 9; display: flex; justify-content: center; pointer-events: none; }
        .card { pointer-events: auto; width: min(520px, 100%); box-sizing: border-box; padding: var(--sh-space-2) var(--sh-space-3) var(--sh-space-3); display: grid; gap: var(--sh-space-2); font-size: var(--sh-font-sm); }
        header { display: flex; align-items: center; justify-content: space-between; gap: var(--sh-space-3); }
        b { font-weight: 600; } p { margin: 0; line-height: 1.45; } .muted { color: var(--sh-text-muted); }
        i { display: inline-block; width: 12px; height: 8px; border-radius: 2px; background: var(--sh-danger); opacity: 0.5; margin-right: 4px; }
        .fields { display: grid; grid-template-columns: 1fr 1fr auto; gap: var(--sh-space-2); align-items: end; }
        .fields label { display: block; font-size: var(--sh-font-xs); color: var(--sh-text-muted); margin-bottom: 2px; }
        .keep { display: flex; align-items: center; gap: var(--sh-space-2); }
        header .btn { flex: none; }
        footer { display: flex; gap: var(--sh-space-2); justify-content: flex-end; }
        @media (max-width: 720px) { .fields { grid-template-columns: 1fr 1fr; } .fields .btn { grid-column: 1 / -1; } }
    `];
    #keep = true;
    override render() {
        const {store, tool} = this.editor, scan = scanOf(store.doc), u = scan && store.doc.underlays[scan.underlay];
        if (!scan || !u || tool?.id !== 'scan') return nothing;
        const {ground: g, busy} = scan, hand = tool as unknown as ScanTool, f = (v: number, digits = 0): string => v.toLocaleString(language(), {maximumFractionDigits: digits}), bad = g && g.spots.length > 0 && g.off > 0.1;
        // out of the way while one points at the plan below it
        if (hand.points) return html`<div class="card" data-card="scan"><header><span role="status">${t(`tool.scan.hint${hand.points.length + 1}`)}</span><button class="btn outline" data-act="points" aria-pressed="true" @click=${() => hand.twoPoints()}>${t('underlay.cancel')}</button></header></div>`;
        const goes = g ? besideScan(store.doc, g.spots).length : 0;
        return html`<div class="card" data-card="scan" aria-busy=${busy}><header><b>${t('tool.scan')}</b><span class="muted">${scan.name} · ${f(scan.w, 1)} × ${f(scan.h, 1)} m</span></header>
            <p role="status" data-facts>${!g ? t(busy ? 'scan.searching' : 'scan.nothing') : g.spots.length ? html`${t('scan.facts', {n: f(g.spots.length), area: f(g.area), off: f(Math.max(1, Math.round(g.off * 100)))})}${g.missing >= 1 ? html`<br><i></i>${t('scan.missing', {area: f(g.missing), part: f(g.missing / Math.max(1, g.area) * 100)})}` : nothing}` : t('scan.nothing')}</p>
            ${g?.spots.length ? html`<p class="muted">${t(`scan.by.${g.by}`)}${hand.off === null || Math.abs(hand.off) < 0.005 ? '' : ` ${t('scan.apart', {off: f(Math.abs(hand.off) * 100)})}`}${goes ? ` ${t('scan.goes', {n: goes})}` : ''}${bad ? ` ${t('scan.rough')}` : ''}</p>` : nothing}
            <div class="fields"><div><label>${t('scan.turn')}</label><sh-number wide data-field="turn" label="" unit="°" aria-label=${t('scan.turn')} .value=${u.rotation} .step=${1} .decimals=${1} @sh-commit=${(e: CustomEvent<number>) => store.update(t('scan.points'), d => { d.underlays[u.id]!.rotation = ((e.detail % 360) + 360) % 360; })}></sh-number></div>
                <div><label>${t('scan.lift')}</label><sh-number wide data-field="lift" label="" unit="m" aria-label=${t('scan.lift')} .value=${scan.lift} .min=${-20} .max=${20} .step=${0.01} @sh-commit=${(e: CustomEvent<number>) => { scan.lift = e.detail; findGround(this.editor); this.requestUpdate(); }}></sh-number></div>
                <button class="btn outline" data-act="points" aria-pressed="false" @click=${() => hand.twoPoints()}>${t('scan.two')}</button></div>
            <label class="keep"><input type="checkbox" data-field="keep" .checked=${this.#keep} @change=${(e: Event) => (this.#keep = (e.target as HTMLInputElement).checked)}>${t('scan.keep')}</label>
            <footer><button class="btn" data-act="cancel" @click=${() => dropScan(this.editor)}>${t('underlay.cancel')}</button><button class="btn primary" data-act="take" ?disabled=${busy || !g?.spots.length} @click=${() => takeHeights(this.editor, this.#keep)}>${t('scan.take')}</button></footer></div>`;
    }
}
customElements.define('sh-scan-card', ScanCard);
declare global { interface HTMLElementTagNameMap { 'sh-scan-card': ScanCard } }
