// The figure that is dragged from its button onto a floor: a ring shows where one would stand, letting go puts one there.
import type {Editor} from '../app/editor.ts';
import {t} from '../i18n/index.ts';
import type {Pt} from '../model/types.ts';
import type {OverlayShape, PlanPointer, Tool} from './types.ts';

export class WalkInTool implements Tool {
    readonly id = 'walkin';
    readonly looks = true;
    readonly cursor = 'copy';
    #editor: Editor | null = null;
    #p: Pt | null = null;

    activate(editor: Editor): void {
        this.#editor = editor;
        this.#p = null;
    }
    deactivate(): void {
        this.#p = null;
    }
    move(e: PlanPointer): void {
        this.#p = {x: e.p.x, y: e.p.y};
    }
    up(e: PlanPointer): void {
        if (e.button === 0) this.#editor?.walk({p: {x: e.p.x, y: e.p.y}});
    }
    overlay(): OverlayShape[] {
        const p = this.#p;
        if (!p) return [];
        return [0.3, 0.05].map(r => ({
            type: 'line', closed: true, style: 'accent', points: Array.from({length: 24}, (_, i) => ({x: p.x + r * Math.cos(i * Math.PI / 12), y: p.y + r * Math.sin(i * Math.PI / 12)})),
        }));
    }
    hint(): string {
        return t('tool.walkin.hint');
    }
}
