// The panels around the drawing, on the screen: the edges one pulls, the tabs, the handle on every panel with its menu, and what is to
// be seen while one is carried. Where everything stands is worked out in dock.ts; the shell draws the panels themselves.
import {css, html, nothing} from 'lit';
import type {TemplateResult} from 'lit';
import {repeat} from 'lit/directives/repeat.js';
import {t} from '../i18n/index.ts';
import {PHONE, dismissable, getPrefs, setPrefs} from './base.ts';
import {activate, arrange, groupOf, looksSame, move, readLayout, resized, targetAt, usualLayout, type Arrangement, type Layout, type PanelId, type Rect, type Seam, type Target} from './dock.ts';

/** --sh-rail, wherever there are panels to arrange */
export const RAIL_WIDTH = 68;
/** how far the pointer goes before a press on a title becomes carrying it */
const THRESHOLD = 6;

export interface DockHost {
    requestUpdate(): void;
    root(): ParentNode;
    name(id: PanelId): string;
    icon(id: PanelId): string;
    close(id: PanelId): void;
}

export const dockStyles = css`
    .pane { border: 0 solid var(--sh-border); }
    .pane.left { border-right-width: 1px; } .pane.right { border-left-width: 1px; } .pane.bottom { border-top-width: 1px; }
    .pane.left.next, .pane.right.next { border-top-width: 1px; } .pane.bottom.next { border-left-width: 1px; }
    /* a line without a width; what one gets hold of lies over the drawing rather than over a panel's scroll bar */
    .grip { position: absolute; z-index: 8; cursor: col-resize; touch-action: none; --before: 3px; --after: 3px; }
    .grip.flat { cursor: row-resize; }
    .grip.before { --before: 9px; } .grip.after { --after: 9px; } .grip.none { --before: 2px; --after: 9px; }
    .grip::before { content: ''; position: absolute; inset: 0 -1px; background: var(--sh-primary); opacity: 0; transition: opacity var(--sh-duration) var(--sh-ease); }
    .grip.flat::before { inset: -1px 0; }
    .grip::after { content: ''; position: absolute; inset: 0 calc(-1 * var(--after)) 0 calc(-1 * var(--before)); }
    .grip.flat::after { inset: calc(-1 * var(--before)) 0 calc(-1 * var(--after)); }
    .grip:hover::before, .grip.drag::before, .grip:focus-visible::before { opacity: 1; }
    .grip:focus-visible { box-shadow: none; }
    .grip:focus-visible::before { inset: 0 -2px; }
    .grip.flat:focus-visible::before { inset: -2px 0; }
    @media (pointer: coarse) { .grip.before { --before: 22px; } .grip.after, .grip.none { --after: 22px; } }
    .panetabs { position: absolute; display: flex; gap: 2px; padding: 3px 3px 0; background: var(--sh-surface-sub); border: 0 solid var(--sh-border); }
    .panetabs button { flex: 0 1 auto; min-width: 0; padding: 0 var(--sh-space-3); border-radius: var(--sh-radius-sm) var(--sh-radius-sm) 0 0; color: var(--sh-text-muted); overflow: hidden;
        text-overflow: ellipsis; white-space: nowrap; font-size: var(--sh-font-sm); touch-action: none; }
    .panetabs button:hover { background: var(--sh-hover); }
    .panetabs button[aria-selected='true'] { background: var(--sh-surface); color: var(--sh-text); font-weight: 500; box-shadow: inset 0 2px var(--sh-primary); }
    .panetabs button:focus-visible { box-shadow: var(--sh-focus); }
    .knob { position: absolute; z-index: 9; width: 44px; height: 12px; margin-left: -22px; }
    .knob > button { display: flex; align-items: center; justify-content: center; gap: 3px; width: 100%; height: 100%; border-radius: 0 0 6px 6px; cursor: grab; touch-action: none; }
    .knob > button i { width: 4px; height: 4px; border-radius: 50%; background: var(--sh-text-muted); opacity: 0.55; }
    .knob > button:hover, .knob > button[aria-expanded='true'] { background: var(--sh-hover); }
    .knob > button:hover i, .knob > button[aria-expanded='true'] i { background: var(--sh-primary); opacity: 1; }
    @media (pointer: coarse) { .knob > button::after { content: ''; position: absolute; inset: 0 -14px -10px; } }
    .knob .menu { left: 50%; translate: -50% 0; z-index: 41; }
    .drop { position: absolute; z-index: 40; pointer-events: none; background: color-mix(in srgb, var(--sh-primary) 18%, transparent); border: 2px solid var(--sh-primary); border-radius: var(--sh-radius-md);
        transition: left var(--sh-duration) var(--sh-ease), top var(--sh-duration) var(--sh-ease), width var(--sh-duration) var(--sh-ease), height var(--sh-duration) var(--sh-ease); }
    .ghost { position: absolute; z-index: 41; pointer-events: none; display: flex; align-items: center; gap: var(--sh-space-2); padding: var(--sh-space-1) var(--sh-space-3); background: var(--sh-surface);
        border: 1px solid var(--sh-border-strong); border-radius: var(--sh-radius-md); box-shadow: var(--sh-shadow-2); font-weight: 500; white-space: nowrap; }
    .main.carrying, .main.carrying * { cursor: grabbing; user-select: none; }
`;

export class Docking {
    readonly #host: DockHost;
    #open: readonly PanelId[] = [];
    #room = {w: 1200, h: 700};
    #now: Arrangement = arrange(usualLayout(), new Set(), {}, {}, this.#room);
    /** the edge that is being pulled: where the pointer took it, how large it was and is, and how wide everything stood */
    #pull: {seam: Seam; from: number; now: number; widths: ReadonlyMap<PanelId, number>} | null = null;
    /** the panel in the hand; `on`: far enough from where it was taken */
    #carry: {id: PanelId; pointer: number; x: number; y: number; on: boolean; at: {x: number; y: number}; target: Target | null} | null = null;
    #menu: PanelId | null = null;
    #offMenu: (() => void) | null = null;
    #offCarry: (() => void) | null = null;
    #sizes: ResizeObserver | null = null;
    #main: HTMLElement | null = null;

    constructor(host: DockHost) {
        this.#host = host;
    }

    get layout(): Layout {
        return readLayout(getPrefs().dock);
    }
    get changed(): boolean {
        const {dock, dockSizes, widths} = getPrefs();
        return !!dock || Object.keys(dockSizes ?? {}).length > 0 || Object.keys(widths ?? {}).length > 0;
    }
    reset(): void {
        setPrefs({dock: null, dockSizes: {}, widths: {}});
    }
    /** `main`: the tool rail, the drawing and the panels */
    watch(main: HTMLElement): void {
        if (this.#main === main && this.#sizes) return;
        this.#main = main;
        this.#sizes?.disconnect();
        this.#sizes = new ResizeObserver(([e]) => {
            const {width, height} = e!.contentRect, room = {w: Math.max(0, Math.round(width) - RAIL_WIDTH), h: Math.round(height)};
            if (room.w === this.#room.w && room.h === this.#room.h) return;
            this.#room = room;
            this.#host.requestUpdate();
        });
        this.#sizes.observe(main);
    }
    dispose(): void {
        this.#sizes?.disconnect();
        this.#sizes = null;
        this.#drop(false);
        this.#closeMenu();
    }

    /** Works out where everything stands; `open` are the panels there are now. */
    update(open: readonly PanelId[]): void {
        this.#open = open;
        if (this.#menu && !open.includes(this.#menu)) this.#closeMenu();
        if (this.#carry && !open.includes(this.#carry.id)) this.#drop(false);
        this.#now = this.#arrange(this.layout);
    }
    #arrange(layout: Layout): Arrangement {
        const {widths, dockSizes} = getPrefs(), pull = this.#pull, open = new Set(this.#open);
        if (!pull) return arrange(layout, open, widths ?? {}, dockSizes ?? {}, this.#room);
        // while one is pulled the others keep still
        const held = new Map(pull.widths);
        if (pull.seam.kind === 'width') for (const id of pull.seam.panels) held.set(id, pull.now);
        return arrange(layout, open, widths ?? {}, resized(dockSizes ?? {}, pull.seam, pull.now), this.#room, held);
    }

    /** Brings a panel to the front of its tabs; false if it was there already. */
    front(id: PanelId): boolean {
        if (PHONE?.matches) return false;
        const layout = this.layout, g = groupOf(layout, id), there = g.tabs.filter(x => this.#open.includes(x));
        const shown = there.includes(g.active) ? g.active : there[0];
        if (g.active !== id) setPrefs({dock: activate(layout, id)});
        return shown !== undefined && shown !== id;
    }

    // ---- where things stand
    static #box = (r: Rect): string => `left: ${r.x + RAIL_WIDTH}px; top: ${r.y}px; width: ${r.w}px; height: ${r.h}px;`;
    stage(): string {
        return `position: absolute; ${Docking.#box(this.#now.stage)}`;
    }
    pane(id: PanelId): {cls: string; style: string} {
        const p = this.#now.places.get(id);
        if (!p) return {cls: '', style: ''};
        const {x, w} = p.rect, free = this.#room.w - x;
        // what the panel opens beside itself goes to its left; at the left edge of the window there is no room, and it goes to its right
        const beside = x + RAIL_WIDTH >= 320 ? free + 8 : Math.max(8, free - w - 312);
        return {
            cls: `pane ${p.area}${p.next ? ' next' : ''}`,
            style: `position: absolute; ${Docking.#box(p.rect)} --sh-panel: ${w}px; --sh-beside: ${beside}px;${p.shown ? '' : ' visibility: hidden;'}`,
        };
    }

    // ---- edges
    #keep(seam: Seam, now: number | null): void {
        if (seam.kind !== 'width') return setPrefs({dockSizes: resized(getPrefs().dockSizes ?? {}, seam, now)});
        const widths = {...getPrefs().widths};
        for (const id of seam.panels) {
            if (now === null) delete widths[id];
            else widths[id] = now;
        }
        setPrefs({widths});
    }
    #seam(e: Event): Seam | undefined {
        const key = (e.currentTarget as HTMLElement).dataset['key'];
        return this.#now.seams.find(s => s.key === key);
    }
    readonly #onGrip = (e: PointerEvent): void => {
        const pull = this.#pull;
        if (e.type === 'pointerdown') {
            const seam = this.#seam(e);
            if (e.button !== 0 || !seam) return;
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            const widths = new Map([...this.#now.places].filter(([, p]) => p.area !== 'bottom').map(([id, p]) => [id, p.rect.w]));
            this.#pull = {seam, from: seam.axis === 'x' ? e.clientX : e.clientY, now: seam.now, widths};
        } else if (!pull) return;
        else if (e.type === 'pointermove') {
            const {seam} = pull, by = seam.way * ((seam.axis === 'x' ? e.clientX : e.clientY) - pull.from);
            pull.now = Math.round(Math.min(seam.max, Math.max(seam.min, seam.now + by)));
        } else {
            this.#pull = null;
            // a click is no choice: the first half of a double click must not fix the width the window happens to allow
            if (e.type === 'pointerup' && pull.now !== pull.seam.now) this.#keep(pull.seam, pull.now);
        }
        this.#host.requestUpdate();
    };
    readonly #onGripKey = (e: KeyboardEvent): void => {
        const seam = this.#seam(e);
        if (!seam) return;
        const step = (e.shiftKey ? 64 : 16) * seam.way, [more, less] = seam.axis === 'x' ? ['ArrowRight', 'ArrowLeft'] : ['ArrowDown', 'ArrowUp'];
        const to = {[more!]: seam.now + step, [less!]: seam.now - step, Home: seam.min, End: seam.max, Enter: null}[e.key];
        if (to === undefined) return;
        // the arrows would push what is selected as well
        e.preventDefault();
        e.stopPropagation();
        this.#keep(seam, to === null ? null : Math.min(seam.max, Math.max(seam.min, to)));
    };
    #grips(): unknown {
        return repeat(this.#now.seams, s => s.key, s => {
            const what = s.panels.map(id => this.#host.name(id)).join(', '), flat = s.axis === 'y';
            return html`<div class="grip ${flat ? 'flat' : ''} ${s.drawing} ${this.#pull?.seam.key === s.key ? 'drag' : ''}" data-key=${s.key} data-side=${s.kind === 'width' ? s.panels[0]! : s.key} style=${Docking.#box(s.rect)}
                role="separator" tabindex="0" aria-orientation=${flat ? 'horizontal' : 'vertical'} aria-label=${t(flat ? 'ui.height' : 'ui.width', {what})} aria-controls=${s.panels.map(id => `panel-${id}`).join(' ')}
                title=${t(flat ? 'ui.height.tip' : 'ui.width.tip')} aria-valuenow=${s.now} aria-valuemin=${s.min} aria-valuemax=${s.max} aria-valuetext="${s.now} px"
                @pointerdown=${this.#onGrip} @pointermove=${this.#onGrip} @pointerup=${this.#onGrip} @pointercancel=${this.#onGrip} @mousedown=${(e: Event) => e.preventDefault()}
                @dblclick=${(e: Event) => { const seam = this.#seam(e); if (seam) this.#keep(seam, null); }} @keydown=${this.#onGripKey}></div>`;
        });
    }

    // ---- carrying a panel
    /** Takes hold of a panel: at its handle, its tab, or the empty part of its title. */
    readonly take = (e: PointerEvent, id: PanelId, title = false): void => {
        if (e.button !== 0 || PHONE?.matches || this.#carry) return;
        if (title) {
            // a finger on the title scrolls or taps; the handle is there for it
            if (e.pointerType === 'touch') return;
            const path = e.composedPath(), to = path.indexOf(e.currentTarget!), inside = path.slice(0, to).filter(x => x instanceof HTMLElement);
            if (!inside.some(x => x.localName === 'header') || inside.some(x => x.matches('button, input, select, textarea, a, label, [contenteditable]'))) return;
        }
        this.#carry = {id, pointer: e.pointerId, x: e.clientX, y: e.clientY, on: false, at: {x: 0, y: 0}, target: null};
        const go = (m: PointerEvent): void => this.#onCarry(m), end = (m: PointerEvent): void => { if (m.pointerId === this.#carry?.pointer) this.#drop(m.type === 'pointerup'); };
        const key = (k: KeyboardEvent): void => {
            if (k.key !== 'Escape' || !this.#carry?.on) return;
            k.preventDefault();
            k.stopPropagation();
            this.#drop(false);
        };
        const away = (): void => this.#drop(false);
        window.addEventListener('pointermove', go, true);
        window.addEventListener('pointerup', end, true);
        window.addEventListener('pointercancel', end, true);
        window.addEventListener('keydown', key, true);
        window.addEventListener('blur', away);
        this.#offCarry = () => {
            window.removeEventListener('pointermove', go, true);
            window.removeEventListener('pointerup', end, true);
            window.removeEventListener('pointercancel', end, true);
            window.removeEventListener('keydown', key, true);
            window.removeEventListener('blur', away);
        };
    };
    #onCarry(e: PointerEvent): void {
        const c = this.#carry, main = this.#host.root().querySelector<HTMLElement>('.main');
        if (!c || !main || e.pointerId !== c.pointer) return;
        if (!c.on) {
            if (Math.hypot(e.clientX - c.x, e.clientY - c.y) < THRESHOLD) return;
            c.on = true;
            this.#closeMenu();
            getSelection()?.removeAllRanges();
            // what it is carried over shall not take it for a pointer of its own
            try { main.setPointerCapture(c.pointer); } catch { /* it has just been lifted */ }
        }
        const r = main.getBoundingClientRect();
        c.at = {x: e.clientX - r.left - RAIL_WIDTH, y: e.clientY - r.top};
        c.target = targetAt(this.#now, c.id, c.at);
        this.#host.requestUpdate();
    }
    #drop(place: boolean): void {
        const c = this.#carry;
        this.#offCarry?.();
        this.#offCarry = null;
        this.#carry = null;
        if (!c?.on) return;
        if (place && c.target) this.#move(c.id, c.target);
        this.#host.requestUpdate();
    }
    #move(id: PanelId, target: Target): void {
        const next = move(this.layout, id, target);
        if (next) setPrefs({dock: next});
    }
    /** What it would look like, or null if nothing would change. */
    #after(id: PanelId, target: Target): Arrangement | null {
        const next = move(this.layout, id, target), then = next && this.#arrange(next);
        return then && !looksSame(then, this.#now) ? then : null;
    }
    #carrying(): unknown {
        const c = this.#carry;
        if (!c?.on) return nothing;
        const then = c.target && this.#after(c.id, c.target), rect = then?.places.get(c.id)?.rect, bar = then?.tabs.find(x => x.ids.includes(c.id))?.rect;
        return html`${rect ? html`<div class="drop" style=${Docking.#box(bar ? {...rect, y: bar.y, h: rect.h + bar.h} : rect)}></div>` : nothing}
            <div class="ghost" style="left: ${c.at.x + RAIL_WIDTH + 14}px; top: ${c.at.y + 10}px"><sh-icon name=${this.#host.icon(c.id)} size="16"></sh-icon>${this.#host.name(c.id)}</div>`;
    }

    // ---- tabs
    #show(id: PanelId): void {
        setPrefs({dock: activate(this.layout, id)});
    }
    #onTabKey(e: KeyboardEvent, ids: readonly PanelId[], id: PanelId): void {
        const to = {ArrowRight: 1, ArrowLeft: -1}[e.key];
        if (!to) return;
        e.preventDefault();
        e.stopPropagation();
        const next = ids[(ids.indexOf(id) + to + ids.length) % ids.length]!;
        this.#show(next);
        (e.currentTarget as HTMLElement).parentElement?.querySelector<HTMLElement>(`[data-tab=${next}]`)?.focus();
    }
    #tabs(): unknown {
        return this.#now.tabs.map(g => html`<div class="panetabs pane ${g.area} ${g.next ? 'next' : ''}" role="tablist" aria-label=${t('dock.panels')} style=${Docking.#box(g.rect)}>
            ${g.ids.map(id => html`<button role="tab" data-tab=${id} aria-selected=${id === g.active} aria-controls="panel-${id}" tabindex=${id === g.active ? 0 : -1}
                @pointerdown=${(e: PointerEvent) => this.take(e, id)} @click=${() => this.#show(id)} @keydown=${(e: KeyboardEvent) => this.#onTabKey(e, g.ids, id)}>${this.#host.name(id)}</button>`)}</div>`);
    }

    // ---- the handle and its menu: every way of moving also without dragging
    #closeMenu(): void {
        this.#offMenu?.();
        this.#offMenu = null;
        if (!this.#menu) return;
        this.#menu = null;
        this.#host.requestUpdate();
    }
    #toggleMenu(id: PanelId, e: Event): void {
        const was = this.#menu, knob = e.currentTarget as HTMLElement;
        this.#closeMenu();
        if (was === id) return;
        this.#menu = id;
        const off = dismissable(knob.parentElement!, () => {
            this.#closeMenu();
            knob.focus();
        });
        this.#offMenu = off;
        this.#host.requestUpdate();
        // opened with the keyboard it goes on with the keyboard
        requestAnimationFrame(() => knob.parentElement?.querySelector<HTMLElement>('.menu .item')?.focus({preventScroll: true}));
    }
    readonly #onMenuKey = (e: KeyboardEvent): void => {
        if (e.key === 'Escape' || e.key === 'Tab') return;
        e.stopPropagation();
        const items = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('.item')], at = items.indexOf((e.target as HTMLElement).closest<HTMLElement>('.item')!);
        const to = {ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1}[e.key];
        if (to === undefined) return;
        e.preventDefault();
        items[(to + items.length) % items.length]!.focus();
    };
    #ways(id: PanelId): {label: string; target: Target}[] {
        const {places} = this.#now, area = places.get(id)!.area, ways: {label: string; target: Target}[] = [];
        for (const a of ['left', 'right'] as const) if (area !== a) ways.push({label: t(`dock.${a}`), target: {area: a}});
        if (area !== 'bottom') ways.push({label: t('dock.bottom'), target: {area: 'bottom', at: 'end'}});
        for (const [to, p] of places) {
            if (to === id) continue;
            const what = this.#host.name(to);
            for (const how of ['tab', 'above', 'below', 'before', 'after'] as const) {
                if (how === 'above' || how === 'below' ? p.area === 'bottom' : how !== 'tab' && p.area !== area) continue;
                ways.push({label: t(`dock.${how}`, {what}), target: {to, how}});
            }
        }
        return ways.filter(w => this.#after(id, w.target));
    }
    /** The handle in the middle of a panel's upper edge. */
    knob(id: PanelId): TemplateResult | typeof nothing {
        const p = this.#now.places.get(id);
        if (!p?.shown || PHONE?.matches) return nothing;
        const what = this.#host.name(id), open = this.#menu === id, {x, y, w} = p.rect;
        return html`<div class="knob" data-knob=${id} style="left: ${x + w / 2 + RAIL_WIDTH}px; top: ${y}px">
            <button aria-label=${t('dock.handle', {what})} title=${t('dock.handle.tip')} aria-haspopup="menu" aria-expanded=${open} @pointerdown=${(e: PointerEvent) => this.take(e, id)}
                @click=${(e: Event) => this.#toggleMenu(id, e)}><i></i><i></i><i></i></button>
            ${open ? this.#menuOf(id, y) : nothing}</div>`;
    }
    #menuOf(id: PanelId, y: number): TemplateResult {
        const ways = this.#ways(id), run = (fn: () => void) => () => {
            const knob = this.#host.root().querySelector<HTMLElement>(`[data-knob=${id}] > button`);
            this.#closeMenu();
            fn();
            knob?.focus();
        };
        // near the lower edge it moves up until all of it is to be seen
        const high = (ways.length + 1 + (this.changed ? 1 : 0)) * 36 + 30, top = Math.min(14, this.#room.h - y - high - 8);
        const line = (label: string, fn: () => void, key: string) => html`<button class="item" role="menuitem" data-way=${key} @click=${run(fn)}>${label}</button>`;
        return html`<div class="menu" role="menu" aria-label=${t('dock.handle', {what: this.#host.name(id)})} style="top: ${top}px" @keydown=${this.#onMenuKey}>
            ${ways.map(w => line(w.label, () => this.#move(id, w.target), 'to' in w.target ? `${w.target.how}-${w.target.to}` : w.target.area))}
            <hr>${this.changed ? line(t('dock.reset'), () => this.reset(), 'reset') : nothing}${line(t('ui.close'), () => this.#host.close(id), 'close')}</div>`;
    }

    /** What lies over the panels; after them in the page. */
    render(): unknown {
        return html`${this.#tabs()}${this.#grips()}${this.#carrying()}`;
    }
    get carrying(): boolean {
        return this.#carry?.on ?? false;
    }
}
