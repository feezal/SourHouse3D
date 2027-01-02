// A path is a line with a width: one clicks where it goes, and it swings through its corners by itself. Beginning or ending at a door it opens there.
import {outlineOf} from '../geom/shape.ts';
import {t} from '../i18n/index.ts';
import type {Recipe} from '../model/store.ts';
import type {Id, Pt} from '../model/types.ts';
import {doorAt, layPath, PATH, type PathLook} from './commands.ts';
import {OutlineTool} from './outline.ts';
import type {HudField, OverlayShape} from './types.ts';

/** how wide the water of a stream is */
const STREAM = 0.5;
interface Options { kind?: 'paving' | 'gravel' | 'water'; stepping?: boolean; stream?: boolean; name?: string }

export class PathTool extends OutlineTool {
    readonly id = 'path';
    readonly builds = true;
    readonly shows = 'house';
    protected override readonly open = true;
    protected override get outside(): boolean { return true; }
    protected readonly prefix = 'zone';
    #width: number | undefined;
    #radius: number = PATH.radius;
    #step: number = PATH.step;

    get #options(): Options { return (this.options ?? {}) as Options; }
    get #look(): PathLook {
        const o = this.#options, width = this.#width ?? (o.stepping ? PATH.slab : o.stream ? STREAM : PATH.width);
        return {kind: o.kind ?? 'paving', width, radius: this.#radius, ...(o.stepping ? {stepping: {size: width, step: this.#step}} : {}), ...(o.stream ? {stream: true} : {})};
    }
    protected override start(): void {
        this.#width = undefined;
        this.#radius = PATH.radius;
        this.#step = PATH.step;
    }
    protected override done(id: Id): void {
        this.selectNew({kind: 'zone', id});
    }
    protected recipe(points: Pt[]): Recipe {
        const id = this.newId, levelId = this.levelId, look = this.#look, {name} = this.#options;
        return d => layPath(d, levelId, id, points, look, name);
    }
    protected override fields(): HudField[] {
        if (!this.points.length) return [];
        return [
            {id: 'width', label: t(this.#options.stepping ? 'tool.path.size' : 'hud.width'), value: this.#look.width, unit: 'm', fixed: this.#width !== undefined},
            {id: 'radius', label: t('tool.path.radius'), value: this.#radius, unit: 'm', fixed: this.#radius !== PATH.radius},
            ...(this.#options.stepping ? [{id: 'step', label: t('tool.path.step'), value: this.#step, unit: 'm' as const, fixed: this.#step !== PATH.step}] : []),
        ];
    }
    protected override setField(id: string, v: number): void {
        if (id === 'width') this.#width = Math.max(0.1, v);
        else if (id === 'radius') this.#radius = Math.max(0, v);
        else if (id === 'step') this.#step = Math.max(0.2, v);
    }
    protected override note(): string {
        const zone = this.editor.store.doc.zones[this.newId], end = this.snap && !this.#options.stepping ? doorAt(this.editor.store.doc, this.levelId, this.snap.p) : null;
        return zone?.shape && outlineOf(zone.shape).eased ? t('tool.path.eased') : end ? t('tool.path.door') : '';
    }
    override overlay(): OverlayShape[] {
        const at = this.snap ? doorAt(this.editor.store.doc, this.levelId, this.snap.p) : null;
        return [...super.overlay(), ...(at ? [{type: 'point' as const, p: at.p, mark: 'dot' as const, style: 'guide' as const}] : [])];
    }
    override hint(): string {
        return t(this.points.length ? 'tool.path.hint2' : 'tool.path.hint');
    }
}
