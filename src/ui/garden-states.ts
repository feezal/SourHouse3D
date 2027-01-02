// Today's garden and the planned one: the commands, the line above the drawing with the switch between them, and the section through both grounds.
import {css, html, nothing, svg} from 'lit';
import type {Action, Editor} from '../app/editor.ts';
import {section} from '../geom/earthwork.ts';
import {fmtWhen, language, t} from '../i18n/index.ts';
import {dropAsIs, notCarried, recordAsIs, showAsIs} from '../model/commands/index.ts';
import type {HomeDoc} from '../model/types.ts';
import {ShElement, controls} from './base.ts';
import './icons.ts';
import {titleOf} from './titles.ts';

export type GardenView = 'today' | 'plan' | 'compare';
export const gardenView = (e: Editor): GardenView => (e.store.doc.asIs?.shows ? 'today' : e.settings.compare && e.store.doc.asIs ? 'compare' : 'plan');
export function lookAtGarden(editor: Editor, to: GardenView): void {
    const {store} = editor;
    if (!store.doc.asIs || to === gardenView(editor)) return;
    if (store.busy) store.cancel();
    editor.setTool('select');
    store.select([]);
    editor.set({compare: to === 'compare', correct: false});
    if (to === 'today' || store.doc.asIs.shows) store.update(t(to === 'today' ? 'asis.today' : 'asis.plan'), d => showAsIs(d, store.doc, to === 'today'));
}

export function gardenStateActions(editor: Editor): Action[] {
    const {store} = editor, has = () => store.doc.asIs !== undefined, action = (id: string, enabled: () => boolean, run: () => void, more: Partial<Action> = {}): Action =>
        ({id, label: id, words: 'asis.words', icon: 'swap-states', group: 'view', enabled, run, ...more});
    const record = (): void => {
        store.update(t('asis.record'), d => recordAsIs(d, store.doc));
        editor.notify(t('asis.recorded'), 'success');
    };
    return [
        action('asis.record', () => !has() && !store.busy, record, {changes: true}),
        // it replaces what may have been measured with care: that takes a second press
        action('asis.again', () => has() && !store.doc.asIs!.shows, () => editor.notify(t('asis.replaces'), 'info', {label: t('asis.replace'), run: record}), {changes: true}),
        action('asis.drop', has, () => { editor.set({compare: false, correct: false}); store.update(t('asis.drop'), d => dropAsIs(d, store.doc)); }, {changes: true}),
        ...(['today', 'plan', 'compare'] as const).map(v => action(`asis.${v}`, has, () => lookAtGarden(editor, v), {checked: () => has() && gardenView(editor) === v})),
        action('asis.correct', () => editor.looksBack, () => editor.set({correct: true})),
    ];
}

/** Above the drawing, as long as there are two states. */
export class GardenStates extends ShElement {
    protected override watch = ['settings', 'lang', 'store:doc', 'earth'] as const;
    static override styles = [controls, css`
        :host { display: block; min-width: 0; }
        .bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--sh-space-1) var(--sh-space-3); padding: var(--sh-space-1) var(--sh-space-3); background: var(--sh-surface);
            border-bottom: 1px solid var(--sh-border); font-size: var(--sh-font-sm); line-height: 1.4; }
        .bar.today { background: var(--sh-primary-soft); }
        .key { display: inline-flex; align-items: center; gap: var(--sh-space-1); color: var(--sh-text-muted); font-size: var(--sh-font-xs); white-space: nowrap; }
        .key i { width: 12px; height: 10px; border-radius: 2px; }
        .cut i { background: var(--sh-cut); } .fill i { background: var(--sh-fill); }
        .e1 { opacity: 0.25; } .e2 { opacity: 0.45; } .e3 { opacity: 0.7; }
        .key .gone { width: 18px; height: 0; border-radius: 0; border-top: 2px dashed var(--sh-danger); }
        .key .new { width: 18px; height: 0; border-radius: 0; border-top: 3px solid var(--sh-text); }
        .btn.outline { height: 28px; }
        @media (max-width: 720px) and (pointer: coarse) { .btn.outline { height: auto; } .seg { flex: 1 1 100%; } .seg button { flex: 1; } .key { display: none; } }
    `];
    /** the house as it was before the last change, to say what of a correction the plan does not take along */
    #before: HomeDoc | null = null;
    protected override changed(e: Parameters<ShElement['changed']>[0]): void {
        const {store} = this.editor;
        if (e === 'store:doc' && !store.busy) {
            const was = this.#before, now = store.doc;
            this.#before = now;
            const kept = was && was !== now ? notCarried(now, was) : [];
            if (kept.length) this.editor.notify(t('asis.kept', {names: kept.slice(0, 4).map(r => titleOf(now, r).name).join(', ')}));
        }
        super.changed(e);
    }
    override render() {
        const {doc} = this.editor.store;
        if (!doc.asIs) return nothing;
        const view = gardenView(this.editor), {correct} = this.editor.settings;
        return html`<div class="bar ${view}" role="group" aria-label=${t('asis.state')}>
            <div class="seg" role="radiogroup">${(['today', 'plan', 'compare'] as const).map(v => html`<button role="radio" data-view=${v} aria-checked=${view === v} @click=${() => this.editor.run(`asis.${v}`)}>${t(`asis.${v}`)}</button>`)}</div>
            ${view === 'today' ? html`<span>${t(correct ? 'asis.correcting' : 'asis.looking', {when: fmtWhen(doc.asIs.taken)})}</span>
                ${correct ? nothing : html`<button class="btn outline" data-act="asis.correct" @click=${() => this.editor.run('asis.correct')}>${t('asis.correct')}</button>`}` : nothing}
            ${view === 'compare' ? html`<span class="key cut">${t('asis.key.cut')}${[1, 2, 3, 4].map(n => html`<i class="e${n}"></i>`)}</span><span class="key fill">${t('asis.key.fill')}${[1, 2, 3, 4].map(n => html`<i class="e${n}"></i>`)}</span>
                <span class="key">${t('asis.key.steps')}</span><span class="key"><i class="gone"></i>${t('asis.key.goes')}</span><span class="key"><i class="new"></i>${t('asis.key.new')}</span>
                ${this.editor.earth ? nothing : html`<span class="key" role="status">${t('asis.counting')}</span>`}
                <button class="btn outline" data-act="tool.section" @click=${() => this.editor.run('tool.section')}>${t('tool.section')}</button>` : nothing}</div>`;
    }
}
customElements.define('sh-garden-states', GardenStates);

/** The ground cut open along a line: what is there today, and what is planned. */
export class GroundSection extends ShElement {
    protected override watch = ['tool', 'lang', 'store:doc', 'earth'] as const;
    static override styles = [controls, css`
        :host { position: absolute; left: var(--sh-space-3); right: var(--sh-space-3); bottom: var(--sh-space-3); z-index: 9; display: flex; justify-content: center; pointer-events: none; }
        .card { pointer-events: auto; width: min(680px, 100%); padding: var(--sh-space-2) var(--sh-space-3) var(--sh-space-3); }
        header { display: flex; align-items: center; gap: var(--sh-space-3); font-size: var(--sh-font-sm); }
        b { font-weight: 600; }
        header .note { flex: 1; color: var(--sh-text-muted); font-size: var(--sh-font-xs); }
        svg { display: block; width: 100%; height: auto; }
        text { font: 11px var(--sh-font); fill: var(--sh-text-muted); }
        .grid { stroke: var(--sh-border); stroke-width: 1; }
        .plan { fill: none; stroke: var(--sh-text); stroke-width: 2; }
        .today { fill: none; stroke: var(--sh-text-muted); stroke-width: 1.5; stroke-dasharray: 6 4; }
        .cut { fill: var(--sh-cut); opacity: 0.4; } .fill { fill: var(--sh-fill); opacity: 0.4; }
    `];
    #known: {doc: HomeDoc; line: unknown; cut: ReturnType<typeof section>} | null = null;
    #close(): void {
        this.editor.cutLine = null;
        if (this.editor.tool?.id === 'section') this.editor.setTool('select');
        this.requestUpdate();
    }
    override render() {
        const {store, cutLine: line, tool} = this.editor;
        if (!line || (tool?.id !== 'section' && tool?.id !== 'select')) return nothing;
        if (!this.#known || this.#known.line !== line || (this.#known.doc !== store.doc && !store.busy)) this.#known = {doc: store.doc, line, cut: section(store.doc, line.a, line.b)};
        const {cut} = this.#known;
        if (!cut) return nothing;
        const all = [...cut.plan, ...(cut.today ?? [])].map(p => p.z), low = Math.min(...all), high = Math.max(...all), W = 640, left = 44, kx = (W - left - 8) / cut.length;
        // small heights on a long line are drawn larger, and it says by how much
        const over = [1, 2, 5, 10].find(k => (high - low) * kx * k >= 60) ?? 10, ky = Math.min(kx * over, 150 / Math.max(0.05, high - low)), H = Math.max(40, (high - low) * ky) + 40, base = store.doc.site.groundElevation;
        const X = (s: number): string => (left + s * kx).toFixed(1), Y = (z: number): string => (14 + (high - z) * ky).toFixed(1), path = (ps: readonly {s: number; z: number}[]): string => ps.map((p, i) => `${i ? 'L' : 'M'}${X(p.s)} ${Y(p.z)}`).join('');
        const step = [0.1, 0.25, 0.5, 1, 2, 5].find(v => v * ky >= 22) ?? 10, marks = Array.from({length: Math.floor((high - base) / step) - Math.ceil((low - base) / step) + 1}, (_, i) => (Math.ceil((low - base) / step) + i) * step);
        const fmt = (v: number): string => v.toLocaleString(language(), {maximumFractionDigits: 2}), between = cut.today ? areas(cut.today, cut.plan) : [];
        return html`<div class="card" data-section="ground"><header><b>${t('tool.section')}</b><span class="note">${fmt(cut.length)} m${Math.abs(ky / kx - 1) < 0.02 ? nothing : ` · ${t('asis.section.over', {n: fmt(Math.round(ky / kx * 10) / 10)})}`}${cut.today ? ` · ${t('asis.section.lines')}` : ''}</span>
            <button class="btn sm" aria-label=${t('ui.close')} @click=${() => this.#close()}><sh-icon name="close" size="16"></sh-icon></button></header>
            <svg viewBox="0 0 ${W} ${H.toFixed(0)}" role="img" aria-label=${t('tool.section')}>
                ${marks.map(m => svg`<path class="grid" d=${`M${left} ${Y(base + m)}H${W - 8}`}></path><text x=${left - 6} y=${Number(Y(base + m)) + 4} text-anchor="end">${fmt(Math.round(m * 100) / 100)}</text>`)}
                ${between.map(a => svg`<path class=${a.fill ? 'fill' : 'cut'} d=${`${path(a.ring)}Z`}></path>`)}
                ${cut.today ? svg`<path class="today" d=${path(cut.today)}></path>` : nothing}<path class="plan" d=${path(cut.plan)}></path>
            </svg></div>`;
    }
}
/** What lies between two lines, in upright strips: one colour where the plan is higher, the other where it is lower. */
function areas(today: readonly {s: number; z: number}[], plan: readonly {s: number; z: number}[]): {fill: boolean; ring: {s: number; z: number}[]}[] {
    const ss = [...today, ...plan].map(p => p.s).toSorted((a, b) => a - b).filter((s, i, all) => !i || s - all[i - 1]! > 1e-4), out: {fill: boolean; ring: {s: number; z: number}[]}[] = [];
    const between = (ps: readonly {s: number; z: number}[], from: number, to: number): [number, number] | null => {
        const m = (from + to) / 2, i = ps.findIndex((p, k) => k + 1 < ps.length && p.s <= m && ps[k + 1]!.s >= m && ps[k + 1]!.s - p.s > 1e-9);
        if (i < 0) return null;
        const a = ps[i]!, b = ps[i + 1]!, at = (s: number): number => a.z + (b.z - a.z) * ((s - a.s) / (b.s - a.s));
        return [at(from), at(to)];
    };
    for (let i = 0; i + 1 < ss.length; i++) {
        const [a, b] = [ss[i]!, ss[i + 1]!], t0 = between(today, a, b), p0 = between(plan, a, b);
        if (!t0 || !p0 || (Math.abs(p0[0] - t0[0]) < 0.005 && Math.abs(p0[1] - t0[1]) < 0.005)) continue;
        const d0 = p0[0] - t0[0], d1 = p0[1] - t0[1], cross = d0 * d1 < 0 ? a + (b - a) * (d0 / (d0 - d1)) : null, mid = cross === null ? 0 : t0[0] + (t0[1] - t0[0]) * ((cross - a) / (b - a));
        if (cross === null) out.push({fill: d0 + d1 > 0, ring: [{s: a, z: t0[0]}, {s: b, z: t0[1]}, {s: b, z: p0[1]}, {s: a, z: p0[0]}]});
        else out.push({fill: d0 > 0, ring: [{s: a, z: t0[0]}, {s: cross, z: mid}, {s: a, z: p0[0]}]}, {fill: d1 > 0, ring: [{s: cross, z: mid}, {s: b, z: t0[1]}, {s: b, z: p0[1]}]});
    }
    return out;
}
customElements.define('sh-ground-section', GroundSection);
declare global { interface HTMLElementTagNameMap { 'sh-garden-states': GardenStates; 'sh-ground-section': GroundSection } }
