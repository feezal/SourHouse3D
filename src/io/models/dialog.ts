// "Models": what is installed, a package before it is taken, the instructions for an AI, and a package made of the models of this house.
import {css, html, nothing, type TemplateResult} from 'lit';
import {itemType, registerItemType, unregisterItemType} from '../../catalog/index.ts';
import {isInstalled} from '../../catalog/installed.ts';
import {language, t, tx} from '../../i18n/index.ts';
import type {Asset} from '../../model/types.ts';
import {packageName, versionOf} from '../../packages/file.ts';
import {EXTENSION, LIMITS, UNKNOWN, type ModelDef, type PackageDef} from '../../packages/format.ts';
import {isGlb, packLone} from '../../packages/lone.ts';
import {GlbError} from '../../packages/glb.ts';
import type {Problem} from '../../packages/read.ts';
import {typeOf} from '../../packages/type.ts';
import {ShElement, controls} from '../../ui/base.ts';
import '../../ui/catalog-panel.ts';
import '../../ui/icons.ts';
import {placeItem} from '../../ui/start.ts';
import {writePackage} from '../../packages/file.ts';
import {download, pickFile} from '../files.ts';
import {contentId} from '../content-id.ts';
import {typeId} from '../sh3d-import/item-type.ts';
import type {CheckedPackage} from '../sh3d-import/worker.ts';
import {check} from './check.ts';
import {canGive, packAssets, type About} from './gifts.ts';
import type {Offer} from './index.ts';
import {sharing} from './shared.ts';
import {installed, installedRow, onInstalled, packageFile, stepTo, take, takeAway, type Row} from './store.ts';

type View = 'list' | 'guide' | 'paste' | 'offer' | 'give';
const MIME = 'application/octet-stream';
const LICENSES: [id: string, label: string][] = [['CC0-1.0', 'models.give.cc0'], ['CC-BY-4.0', 'models.give.by'], ['CC-BY-SA-4.0', 'models.give.bysa'], ['All rights reserved', 'models.give.none']];
const remembered = (): string => {
    try {
        return localStorage.getItem('sh.author') ?? '';
    } catch {
        return '';
    }
};

export class ModelsDialog extends ShElement {
    static override properties = {view: {state: true}, seen: {state: true}, busy: {state: true}, removing: {state: true}, guide: {state: true}, chosen: {state: true}};
    static override styles = [controls, css`
        dialog { width: min(760px, calc(100vw - 32px)); height: min(640px, calc(100vh - 48px)); padding: 0; color: inherit; overflow: hidden; }
        dialog[open] { display: flex; flex-direction: column; animation: pop var(--sh-duration) var(--sh-ease); box-shadow: var(--sh-shadow-3); }
        dialog::backdrop { background: var(--sh-scrim); }
        header { display: flex; align-items: center; gap: var(--sh-space-2); padding: var(--sh-space-3) var(--sh-space-3) var(--sh-space-3) var(--sh-space-5); border-bottom: 1px solid var(--sh-border); }
        header.sub { padding-left: var(--sh-space-3); }
        h2 { margin: 0; font: 600 var(--sh-font-xl) / 1.2 var(--sh-font); flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        h2:focus-visible { box-shadow: none; }
        h3 { margin: var(--sh-space-5) 0 var(--sh-space-2); font: 600 var(--sh-font-lg) / 1.3 var(--sh-font); }
        p { margin: 0 0 var(--sh-space-3); line-height: 1.45; max-width: 62ch; }
        .body { flex: 1; min-height: 0; padding: var(--sh-space-4) var(--sh-space-5) var(--sh-space-5); display: flex; flex-direction: column; }
        .body > * { flex: none; }
        .muted { color: var(--sh-text-muted); }
        .ways { display: flex; flex-wrap: wrap; gap: var(--sh-space-2); }
        .pack { display: grid; grid-template-columns: 76px minmax(0, 1fr) auto; align-items: center; gap: var(--sh-space-3); padding: var(--sh-space-2) 0; border-top: 1px solid var(--sh-border); }
        .pack:last-of-type { border-bottom: 1px solid var(--sh-border); }
        .pack b, .pack span { display: block; overflow-wrap: anywhere; }
        .pack b { font-weight: 600; }
        .pack span { color: var(--sh-text-muted); font-size: var(--sh-font-sm); line-height: 1.45; }
        .acts { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--sh-space-1); }
        .sure { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: var(--sh-space-2); }
        .sure p { flex: 1 1 260px; margin: 0; }
        .btn.danger { color: var(--sh-danger); font-weight: 500; }
        .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(132px, 1fr)); gap: var(--sh-space-3); margin: var(--sh-space-3) 0; }
        .piece { border: 1px solid var(--sh-border); border-radius: var(--sh-radius-md); padding: var(--sh-space-2); min-width: 0; }
        .piece sh-thumb { height: 110px; }
        .few { grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); }
        .few sh-thumb { height: 210px; }
        .piece b { display: block; font-weight: 500; line-height: 1.3; overflow-wrap: anywhere; }
        .piece span { color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
        label.piece { display: block; cursor: pointer; position: relative; }
        label.piece input { position: absolute; top: var(--sh-space-2); right: var(--sh-space-2); z-index: 1; width: 18px; height: 18px; margin: 0; accent-color: var(--sh-primary-fill); }
        label.piece:has(input:checked) { border-color: var(--sh-primary); }
        .note { padding: var(--sh-space-2) var(--sh-space-3); background: var(--sh-surface-sub); border-radius: var(--sh-radius-md); }
        ul.problems { margin: 0 0 var(--sh-space-3); padding: 0; list-style: none; font-size: var(--sh-font-sm); }
        ul.problems li { padding: var(--sh-space-2) 0; border-top: 1px solid var(--sh-border); line-height: 1.45; overflow-wrap: anywhere; }
        ul.problems code { font-size: var(--sh-font-sm); color: var(--sh-text-muted); display: block; }
        details { margin-bottom: var(--sh-space-3); }
        summary { cursor: pointer; padding: var(--sh-space-1) 0; color: var(--sh-text-muted); }
        textarea { flex: 1; min-height: 160px; width: 100%; box-sizing: border-box; resize: none; padding: var(--sh-space-3); font: var(--sh-font-sm) / 1.5 ui-monospace, monospace; color: inherit; background: var(--sh-surface-sub);
            border: 1px solid var(--sh-border-strong); border-radius: var(--sh-radius-md); }
        textarea:focus { outline: none; border-color: var(--sh-primary); }
        ol { margin: 0 0 var(--sh-space-4); padding-left: 1.4em; line-height: 1.5; }
        ol li { margin-bottom: var(--sh-space-2); }
        pre { margin: var(--sh-space-3) 0 0; padding: var(--sh-space-3); background: var(--sh-surface-sub); border-radius: var(--sh-radius-md); font: var(--sh-font-sm) / 1.5 ui-monospace, monospace; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
        .form { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: var(--sh-space-3); margin-bottom: var(--sh-space-3); }
        .form label { display: block; }
        .form label > span { display: block; margin-bottom: var(--sh-space-1); color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
        select { font: inherit; color: inherit; width: 100%; height: var(--sh-control-md); background: var(--sh-surface); border: 1px solid var(--sh-border-strong); border-radius: var(--sh-radius-md); padding: 0 var(--sh-space-2); }
        footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--sh-space-2); padding: var(--sh-space-3) var(--sh-space-5); border-top: 1px solid var(--sh-border); color: var(--sh-text-muted); }
        footer p { margin: 0; flex: 1 1 200px; font-size: var(--sh-font-sm); }
        @media (max-width: 720px) {
            dialog.card { width: 100vw; max-width: none; height: 100dvh; max-height: none; margin: 0; border: 0; border-radius: 0;
                padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
            header { padding: var(--sh-space-1) var(--sh-space-1) var(--sh-space-1) var(--sh-space-4); }
            header.sub { padding-left: var(--sh-space-1); }
            .body { padding: var(--sh-space-4); }
            .btn { min-height: var(--sh-touch); min-width: var(--sh-touch); }
            select { height: var(--sh-touch); }
            .pack { grid-template-columns: 64px minmax(0, 1fr); }
            .pack .acts { grid-column: 1 / -1; }
            summary { padding: var(--sh-space-3) 0; }
            footer { padding: var(--sh-space-3) var(--sh-space-4); }
            footer .btn { flex: 1; }
        }
    `];
    protected override watch = ['lang', 'model'] as const;
    declare view: View;
    /** the package that is looked at, null while it is checked */
    declare seen: CheckedPackage | null;
    declare busy: boolean;
    declare removing: string | null;
    declare guide: string;
    /** the models of this house that go into a package */
    declare chosen: ReadonlySet<string>;
    #offers: Offer[] = [];
    #off: (() => void)[] = [];

    constructor() {
        super();
        this.view = 'list';
        this.seen = null;
        this.busy = false;
        this.removing = null;
        this.guide = '';
        this.chosen = new Set();
    }
    override connectedCallback(): void {
        super.connectedCallback();
        this.#off = [onInstalled(() => this.requestUpdate())];
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        for (const f of this.#off) f();
        this.#letGo();
    }
    protected override firstUpdated(): void {
        this.renderRoot.querySelector('dialog')!.showModal();
    }
    #close = (): void => this.remove();

    /** One after the other, each looked at before it is taken. */
    offer(list: readonly Offer[]): void {
        const idle = !this.#offers.length;
        this.#offers.push(...list);
        if (idle && this.#offers.length) void this.#look();
    }
    async #look(): Promise<void> {
        const o = this.#offers[0];
        if (!o) {
            this.view = 'list';
            return;
        }
        this.view = 'offer';
        this.seen = null;
        let c: CheckedPackage;
        try {
            const bytes = isGlb(o.bytes) ? (({pack, files}) => writePackage(pack, files))(packLone(o.bytes, o.name.replace(/\.[^.]+$/, ''))) : o.bytes;
            c = bytes.length > LIMITS.file ? await check(bytes.slice(0, LIMITS.file + 1), language()) : await check(bytes, language(), o.text);
        } catch (e) {
            c = {pack: null, pieces: [], problems: [{path: '', wrong: e instanceof Error ? e.message : String(e), right: e instanceof GlbError ? e.right : 'a package that SourHouse3D can read', grave: true}]};
        }
        if (this.#offers[0] !== o || !this.isConnected) return;
        // their pictures are made from types; the catalogue offers only what is installed or in the house
        if (c.pack) for (const p of c.pieces) if (itemType(typeId(p.asset.id))?.pending ?? true) registerItemType(typeOf({asset: p.asset, pack: c.pack, model: p.model}, p.data ?? null));
        this.seen = c;
    }
    #letGo(): void {
        for (const p of this.seen?.pieces ?? []) if (!isInstalled(p.asset.id) && !this.editor.store.doc.assets[p.asset.id]) unregisterItemType(typeId(p.asset.id));
        this.seen = null;
    }
    #next(): void {
        this.#letGo();
        this.#offers.shift();
        void this.#look();
    }
    async #take(): Promise<void> {
        const c = this.seen;
        if (!c?.pack || this.busy) return;
        this.busy = true;
        const {editor} = this, kept = await take(editor, c), name = tx(packageName(c.pack)), one = c.pieces.length === 1 ? typeId(c.pieces[0]!.asset.id) : '';
        this.busy = false;
        const last = this.#offers.length === 1;
        this.#next();
        if (last && one) this.#close();
        editor.notify(t(kept ? 'models.done' : 'models.done.session', {name}), kept ? 'success' : 'error', one ? {label: t('models.place'), run: () => {
            this.#close();
            placeItem(editor, one);
        }} : undefined);
    }
    async #pick(): Promise<void> {
        const f = await pickFile(`${EXTENSION},.json,.glb,.zip`);
        if (f) this.offer([{name: f.name, bytes: new Uint8Array(await f.arrayBuffer())}]);
    }
    async #copy(text: string): Promise<void> {
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            // without https there is no clipboard API
            const box = Object.assign(document.createElement('textarea'), {value: text});
            box.style.cssText = 'position:fixed;opacity:0';
            this.renderRoot.querySelector('dialog')!.append(box);
            box.select();
            const ok = document.execCommand('copy');
            box.remove();
            if (!ok) return this.editor.notify(t('models.copy.failed'), 'error');
        }
        this.editor.notify(t('models.copied'), 'success');
    }

    #who = (p: PackageDef): string => [p.author === UNKNOWN ? t('models.unknown.author') : t('models.by', {author: p.author}), p.license === UNKNOWN ? t('models.unknown.license') : t('models.license', {license: p.license})].join(' · ');
    #head(title: string, back = true): TemplateResult {
        return html`<header class=${back ? 'sub' : ''}>${back ? html`<button class="btn" id="back" aria-label=${t('models.back')} @click=${() => (this.view = 'list')}><sh-icon name="back"></sh-icon></button>` : nothing}
            <h2 tabindex="-1" autofocus>${title}</h2>
            <button class="btn" aria-label=${t('ui.close')} @click=${this.#close}><sh-icon name="close"></sh-icon></button></header>`;
    }
    #thumb = (id: string) => {
        const x = itemType(typeId(id));
        return x ? html`<sh-thumb .type=${x}></sh-thumb>` : nothing;
    };

    #row(r: Row): TemplateResult {
        const name = tx(packageName(r.pack)), n = r.pack.models.length;
        return html`<div class="pack" data-id=${r.id}>${this.#thumb(r.assets[0]!.id)}
            <div><b>${name}</b><span>${[t(n === 1 ? 'models.count.one' : 'models.count', {n}), t('models.version', {v: versionOf(r.pack)})].join(' · ')}</span><span>${this.#who(r.pack)}</span></div>
            <div class="acts"><button class="btn text" data-do="pass" @click=${async () => {
                const b = await packageFile(r.id);
                if (b) download(`${r.id}${EXTENSION}`, new Blob([b], {type: MIME}));
            }}><sh-icon name="download" size="16"></sh-icon>${t('models.pass')}</button>
                <button class="btn text" data-do="remove" @click=${() => (this.removing = r.id)}><sh-icon name="trash" size="16"></sh-icon>${t('models.remove')}</button></div>
            ${this.removing === r.id ? html`<div class="sure" role="alertdialog" aria-label=${t('models.remove')}><p>${t(sharing() ? 'models.remove.sure.all' : 'models.remove.sure')}</p>
                <button class="btn outline" @click=${() => (this.removing = null)}>${t('models.keep')}</button>
                <button class="btn outline danger" data-do="sure" @click=${async () => {
                    this.removing = null;
                    await takeAway(this.editor, r.id);
                    this.editor.notify(t('models.removed', {name}));
                }}>${t('models.remove')}</button></div>` : nothing}</div>`;
    }
    #own = (): Asset[] => Object.values(this.editor.store.doc.assets).filter(a => !isInstalled(a.id) && canGive(a));

    #list(): TemplateResult {
        const all = installed(), own = this.#own();
        return html`${this.#head(t('models.title'), false)}<div class="body scroll">
            <p>${t('models.intro')}</p>
            <div class="ways"><button class="btn primary" id="pick" @click=${() => void this.#pick()}><sh-icon name="folder" size="16"></sh-icon>${t('models.pick')}</button>
                <button class="btn outline" id="paste" @click=${() => (this.view = 'paste')}><sh-icon name="paste" size="16"></sh-icon>${t('models.paste')}</button></div>
            <h3>${t('models.guide')}</h3>
            <p>${t('models.guide.teaser')}</p>
            <div class="ways"><button class="btn outline" id="guide" @click=${() => (this.view = 'guide')}><sh-icon name="assistant" size="16"></sh-icon>${t('models.guide.open')}</button></div>
            <h3>${t('models.installed')}</h3>
            ${all.length ? all.map(r => this.#row(r)) : html`<p class="muted">${t('models.none')}</p>`}
            ${own.length ? html`<h3>${t('models.own')}</h3><p>${t('models.own.hint')}</p>
                <div class="ways"><button class="btn outline" id="give" @click=${() => {
                    this.chosen = new Set(own.length === 1 ? [own[0]!.id] : []);
                    this.view = 'give';
                }}><sh-icon name="share" size="16"></sh-icon>${t('models.own.give')}</button></div>` : nothing}
            </div><footer><p>${t(sharing() ? 'models.where.server' : 'models.where.here')}</p></footer>`;
    }
    #paste(): TemplateResult {
        const go = (): void => {
            const {value} = this.renderRoot.querySelector('textarea')!;
            if (value.trim()) this.offer([{name: '', bytes: new TextEncoder().encode(value), text: true}]);
        };
        return html`${this.#head(t('models.paste.title'))}<div class="body"><p>${t('models.paste.hint')}</p>
            <textarea spellcheck="false" aria-label=${t('models.paste.title')} @paste=${() => setTimeout(go)}></textarea></div>
            <footer><button class="btn primary" id="look" @click=${go}>${t('models.paste.go')}</button></footer>`;
    }
    #guide(): TemplateResult {
        // the page an AI gets is only fetched when somebody opens this
        if (!this.guide) void import('../../../docs/models/for-ai.md?raw').then(m => (this.guide = m.default));
        return html`${this.#head(t('models.guide'))}<div class="body scroll">
            <ol><li>${t('models.guide.1')}</li><li>${t('models.guide.2')}</li><li>${t('models.guide.3')}</li></ol>
            <div class="ways"><button class="btn primary" id="copy-guide" ?disabled=${!this.guide} @click=${() => void this.#copy(this.guide)}><sh-icon name="copy" size="16"></sh-icon>${t('models.guide.copy')}</button>
                <button class="btn outline" id="paste" @click=${() => (this.view = 'paste')}><sh-icon name="paste" size="16"></sh-icon>${t('models.paste')}</button></div>
            <p class="muted" style="margin-top: var(--sh-space-4)">${t('models.guide.blender')}</p>
            <details><summary>${t('models.guide.read')}</summary><pre>${this.guide}</pre></details></div>`;
    }

    #problems = (list: readonly Problem[]) => html`<ul class="problems">${list.slice(0, 60).map(p => html`<li>${p.path ? html`<code>${p.path}</code>` : nothing}${p.wrong} → ${p.right}</li>`)}</ul>`;
    #offer(): TemplateResult {
        const c = this.seen, more = this.#offers.length > 1;
        if (!c) return html`${this.#head(t('models.title'), false)}<div class="body"><p role="status">${t('models.reading')}</p></div>`;
        const away = html`<button class="btn outline" id="cancel" @click=${() => this.#next()}>${t(more ? 'models.skip' : 'models.cancel')}</button>`;
        if (!c.pack) {
            const list = c.problems.filter(p => p.grave), text = c.problems.map(p => `${p.grave ? 'ERROR' : 'WARNING'} at ${p.path || 'the file'}: ${p.wrong}. Right: ${p.right}`).join('\n');
            return html`${this.#head(t('models.bad'), false)}<div class="body scroll"><p>${t('models.bad.hint')}</p>${this.#problems(list)}</div>
                <footer>${away}<button class="btn primary" id="copy-errors" @click=${() => void this.#copy(`The SourHouse3D model package has errors. Please correct them and give me the whole package again:\n${text}`)}>${t('models.copy.errors')}</button></footer>`;
        }
        const {pack} = c, step = stepTo(pack, contentId(c.file!)), was = installedRow(pack.id)?.pack, cm = (m: number) => Math.round(m * 1000) / 10;
        const other = was && was.author !== pack.author;
        return html`${this.#head(tx(packageName(pack)), false)}<div class="body scroll">
            <p>${[t('models.version', {v: versionOf(pack)}), this.#who(pack)].join(' · ')}${pack.note ? html`<br>${pack.note}` : nothing}</p>
            ${step === 'new' ? nothing : html`<p class="note" id="step" data-step=${step}>${t(`models.is.${step}`, {was: was ? versionOf(was) : ''})}${other ? ` ${t('models.is.other', {was: was.author, now: pack.author})}` : ''}</p>`}
            <div class="grid ${c.pieces.length < 3 ? 'few' : ''}">${c.pieces.map(p => {
                const [w, d, h] = p.asset.size!;
                return html`<div class="piece">${this.#thumb(p.asset.id)}<b>${tx(typeof p.model.name === 'string' ? {de: p.model.name, en: p.model.name} : p.model.name)}</b>
                    <span>${t('models.size', {w: cm(w), d: cm(d), h: cm(h)})}</span>${note(p.model)}</div>`;
            })}</div>
            ${c.pieces.filter(p => p.triangles > LIMITS.enough.glb).map(p => html`<p class="note">${t('models.heavy', {n: Math.round(p.triangles).toLocaleString(language())})}</p>`)}
            ${c.problems.length ? html`<details><summary>${t('models.hints', {n: c.problems.length})}</summary>${this.#problems(c.problems)}</details>` : nothing}</div>
            <footer>${away}<button class="btn primary" id="install" ?disabled=${this.busy || step === 'same'} @click=${() => void this.#take()}>${t(step === 'newer' ? 'models.update' : step === 'new' || step === 'same' ? 'models.install' : 'models.replace')}</button></footer>`;
    }

    async #make(install: boolean): Promise<void> {
        const field = (n: string): string => this.renderRoot.querySelector<HTMLInputElement | HTMLSelectElement>(`[name=${n}]`)!.value.trim();
        const list = this.#own().filter(a => this.chosen.has(a.id)), form = this.renderRoot.querySelector('form')!;
        if (!list.length || this.busy || !form.reportValidity()) return;
        const about: About = {name: field('name'), author: field('author'), license: field('license'), version: field('version')};
        this.busy = true;
        try {
            try {
                localStorage.setItem('sh.author', about.author);
            } catch { /* only a comfort */ }
            const {pack, bytes} = await packAssets(list, about);
            if (install) this.offer([{name: about.name, bytes}]);
            else {
                download(`${pack.id}${EXTENSION}`, new Blob([bytes], {type: MIME}));
                this.view = 'list';
            }
        } catch (e) {
            console.error(e);
            this.editor.notify(t('models.give.failed', {why: e instanceof Error ? e.message : String(e)}), 'error');
        } finally {
            this.busy = false;
        }
    }
    #give(): TemplateResult {
        const own = this.#own(), first = own.find(a => this.chosen.has(a.id)), said = [...new Set(own.filter(a => this.chosen.has(a.id) && (a.creator ?? a.license)).map(a => [a.creator, a.license].filter(Boolean).join(', ')))];
        return html`${this.#head(t('models.give.title'))}<div class="body scroll"><p>${t('models.give.rights')}</p>
            <form class="form" @submit=${(e: Event) => e.preventDefault()}>
                <label><span>${t('models.give.name')}</span><input type="text" name="name" required maxlength="60" pattern=".*[A-Za-z0-9].*" .defaultValue=${first?.name ?? ''}></label>
                <label><span>${t('models.give.author')}</span><input type="text" name="author" required maxlength="80" .defaultValue=${remembered()}></label>
                <label><span>${t('models.give.license')}</span><select name="license">${LICENSES.map(([id, label]) => html`<option value=${id}>${t(label)}</option>`)}</select></label>
                <label><span>${t('models.give.version')}</span><input type="text" name="version" required pattern="\\d{1,4}\\.\\d{1,4}\\.\\d{1,4}" .defaultValue=${'1.0.0'}></label></form>
            ${said.length ? html`<p class="note">${t('models.give.others', {who: said.join('; ')})}</p>` : nothing}
            <h3>${t('models.give.which')}</h3>
            <div class="grid">${own.map(a => html`<label class="piece" data-asset=${a.id}><input type="checkbox" .checked=${this.chosen.has(a.id)} @change=${() => {
                const s = new Set(this.chosen);
                if (!s.delete(a.id)) s.add(a.id);
                this.chosen = s;
            }}>${this.#thumb(a.id)}<b>${a.name}</b></label>`)}</div></div>
            <footer><button class="btn outline" id="save-package" ?disabled=${this.busy || !this.chosen.size} @click=${() => void this.#make(false)}>${t('models.pass')}</button>
                <button class="btn primary" id="everywhere" ?disabled=${this.busy || !this.chosen.size} @click=${() => void this.#make(true)}>${t('models.give.install')}</button></footer>`;
    }

    override render() {
        return html`<dialog class="card" aria-label=${t('models.title')} @close=${this.#close} @keydown=${(e: Event) => e.stopPropagation()}
            @pointerdown=${(e: PointerEvent) => {
                const r = (e.currentTarget as Element).getBoundingClientRect();
                if (e.target === e.currentTarget && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) this.#close();
            }}>
            ${this.view === 'guide' ? this.#guide() : this.view === 'paste' ? this.#paste() : this.view === 'offer' ? this.#offer() : this.view === 'give' ? this.#give() : this.#list()}</dialog>`;
    }
}
/** what its maker says about a piece */
const note = (m: ModelDef) => (m.note ? html`<br><span>${m.note}</span>` : nothing);
customElements.define('sh-models', ModelsDialog);
declare global { interface HTMLElementTagNameMap { 'sh-models': ModelsDialog } }
