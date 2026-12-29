// A house in one drag: outer walls, storeys, roof. The height of the eaves says how many storeys there are.
import {groundLevel} from '../geom/outside.ts';
import {t} from '../i18n/index.ts';
import type {Recipe} from '../model/store.ts';
import type {Id} from '../model/types.ts';
import {addHouseBlock, shapeForHeight, type BlockOptions} from './commands.ts';
import {RectTool, planRect, type Rect} from './rect.ts';
import {storeys} from './shape.ts';
import type {HudField} from './types.ts';

/** ground floor and an attic with a knee wall: the first house has a sloped room at once */
const EAVES = 3.55;
const STOREY = 2.75;

export class HouseTool extends RectTool {
    readonly id = 'house';
    readonly builds = true;
    readonly shows = 'house';
    protected override dockTo(): Id | null { return groundLevel(this.editor.store.doc)?.id ?? null; }
    protected readonly step = 'tool.house.step';
    #eaves = EAVES;
    #typed = false;
    #roof: Id | null = null;

    protected override start(): void {
        this.#eaves = EAVES;
        this.#typed = false;
    }

    #height(r: Rect): number {
        if (this.#typed) return this.#eaves;
        // a small block beside a house is an annexe, not a second house
        const biggest = Math.max(0, ...Object.values(this.editor.store.doc.roofs).filter(x => x.id !== this.#roof).map(x => {
            const xs = x.footprint.map(p => p.x), ys = x.footprint.map(p => p.y);
            return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
        }));
        return r.w * r.d < biggest * 0.4 ? 2.5 : this.#eaves;
    }

    protected recipe(r: Rect): Recipe {
        const shape = shapeForHeight(this.#height(r)), options = this.options as BlockOptions | undefined;
        return d => {
            this.#roof = addHouseBlock(d, planRect(r), {...shape, ...options}).roof;
        };
    }

    protected override finished(): void {
        const id = this.#roof, first = Object.keys(this.editor.store.doc.roofs).length === 1;
        this.#roof = null;
        // drawn in 3D the first house stands right before one's nose: step back and see it whole
        const back = first && this.last?.view === '3d';
        // straight on to pulling it into shape
        queueMicrotask(() => {
            this.editor.setTool('select');
            if (id && this.editor.store.doc.roofs[id]) this.editor.store.select([{kind: 'roof', id}]);
            if (back) this.editor.lookAt({to: 'fit'});
        });
    }

    override key(e: KeyboardEvent): boolean {
        if (this.from && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
            this.setExtra('eaves', this.#eaves + (e.key === 'ArrowUp' ? STOREY : -STOREY));
            this.update();
            return true;
        }
        return super.key(e);
    }

    protected override extraFields(): HudField[] {
        return [{id: 'eaves', label: t('hud.eaves'), value: this.rect ? this.#height(this.rect) : this.#eaves, unit: 'm', fixed: this.#typed}];
    }
    protected override setExtra(_id: string, v: number): void {
        this.#eaves = Math.min(20, Math.max(2.5, v));
        this.#typed = true;
    }
    protected override note(): string {
        if (!this.rect) return '';
        return `${t('hud.outer')} · ${storeys(shapeForHeight(this.#height(this.rect)))}`;
    }
}
