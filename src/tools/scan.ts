// A scan is laid onto the plan: pulled and turned, or by two points, each first where it is in the picture and then where it belongs.
import {byTwoPoints, findGround, scanOf} from '../app/scan.ts';
import {dist, rad} from '../geom/vec.ts';
import {t} from '../i18n/index.ts';
import type {Pt} from '../model/types.ts';
import {BaseTool} from './base.ts';
import type {OverlayShape, PlanPointer} from './types.ts';

export class ScanTool extends BaseTool {
    readonly id = 'scan';
    /** picture, place, picture, place */
    points: Pt[] | null = null;
    #pull: {from: Pt; x: number; y: number} | null = null;
    #last: Pt | null = null;
    /** how much the two measures differed when it was laid by two points */
    off: number | null = null;

    protected override start(): void {
        if (!scanOf(this.editor.store.doc)) return void queueMicrotask(() => { this.editor.setTool('select'); this.editor.run('scan.open'); });
        if (this.editor.settings.layout === '3d') this.editor.set({layout: '2d'});
        this.points = null;
        this.off = null;
        findGround(this.editor);
    }
    twoPoints(): void {
        this.points = this.points ? null : [];
        this.editor.emit('overlay');
    }
    get #picture() { const s = scanOf(this.editor.store.doc); return s ? this.editor.store.doc.underlays[s.underlay] ?? null : null; }

    down(e: PlanPointer): void {
        const u = this.#picture;
        if (e.button !== 0 || !u || e.view !== '2d') return;
        if (this.points) return;
        this.editor.store.begin(t('scan.move'));
        this.#pull = {from: e.p, x: u.x, y: u.y};
    }
    move(e: PlanPointer): void {
        const u = this.#picture;
        this.#last = e.p;
        if (!u) return;
        if (this.#pull) { const {from, x, y} = this.#pull; this.editor.store.preview(d => { Object.assign(d.underlays[u.id]!, {x: x + e.p.x - from.x, y: y + e.p.y - from.y}); }); } else this.editor.emit('overlay');
    }
    up(e: PlanPointer): void {
        const u = this.#picture, {store} = this.editor;
        if (this.#pull) {
            const still = dist(this.#pull.from, e.p) * e.pxPerM < 3;
            this.#pull = null;
            if (still) store.cancel(); else store.commit();
            return findGround(this.editor);
        }
        if (!this.points || !u || e.button !== 0 || e.view !== '2d') return;
        this.points = [...this.points, e.p];
        if (this.points.length === 4) {
            const [a, b, c, d] = this.points as [Pt, Pt, Pt, Pt];
            this.points = null;
            if (dist(a, c) > 0.3 && dist(b, d) > 0.3) {
                const {place, off} = byTwoPoints(u, [a, c], [b, d]);
                this.off = off;
                store.update(t('scan.points'), x => { Object.assign(x.underlays[u.id]!, place); });
                findGround(this.editor);
            }
        }
        this.editor.emit('overlay');
    }
    override cancel(): boolean {
        if (this.#pull) { this.#pull = null; this.editor.store.cancel(); return true; }
        if (!this.points) return false;
        if (this.points.length) this.points = this.points.slice(0, -1); else this.points = null;
        this.editor.emit('overlay');
        return true;
    }
    override hint(): string {
        return t(this.points ? `tool.scan.hint${this.points.length + 1}` : 'tool.scan.hint');
    }
    protected override reset(): void {
        this.#pull = null;
        this.points = null;
    }
    override overlay(): OverlayShape[] {
        const s = scanOf(this.editor.store.doc), u = this.#picture;
        if (!s || !u) return [];
        const c = Math.cos(rad(u.rotation)), n = Math.sin(rad(u.rotation)), corner = (x: number, y: number): Pt => ({x: u.x + x * c - y * n, y: u.y + x * n + y * c}), w = u.width / 2, h = u.height / 2, out: OverlayShape[] = [{type: 'line', closed: true, dash: true, points: [corner(-w, -h), corner(w, -h), corner(w, h), corner(-w, h)], style: 'guide'}];
        if (this.points) {
            const [a, b, d] = this.points;
            if (a && (b ?? this.#last)) out.push({type: 'line', points: [a, (b ?? this.#last)!], style: 'guide', dash: true});
            if (d && this.#last) out.push({type: 'line', points: [d, this.#last], style: 'guide', dash: true});
            for (const [i, p] of this.points.entries()) out.push({type: 'point', p, mark: i % 2 ? 'cross' : 'ring', style: 'accent'});
            return out;
        }
        // what will be taken, while nothing moves
        if (s.ground && !s.busy && !this.#pull) {
            for (const g of s.ground.holes) out.push({type: 'area', points: [{x: g.x, y: g.y}, {x: g.x + g.w, y: g.y}, {x: g.x + g.w, y: g.y + 0.25}, {x: g.x, y: g.y + 0.25}], style: 'danger'});
            for (const p of s.ground.spots) out.push({type: 'point', p, style: 'accent'});
        }
        return out;
    }
}
