// What the tool rail offers: few tools, each with its kinds. The options are what `editor.setTool(id, options)` gets.
import {t} from '../i18n/index.ts';
import type {OpeningOptions} from '../tools/opening.ts';

export interface Kind {
    id: string;
    icon: string;
    /** i18n key */
    label: string;
    tool: string;
    /** an option `name` is an i18n key: the thing is called so in the user's language when it is made */
    options?: Record<string, unknown>;
    /** opens the catalogue at this group (catalog/groups.ts) instead of starting a tool */
    category?: string;
    /** opens this side panel instead */
    opens?: 'quantities';
    /** i18n key: what the name does not say by itself */
    about?: string;
    /** i18n key: what else one may search for */
    words?: string;
    /** a measure shown under the name */
    metres?: number;
}
export interface KindGroup {
    /** i18n key */
    label: string;
    kinds: Kind[];
}
export interface RailTool {
    id: string;
    icon: string;
    label: string;
    /** where the rail has no room for the label */
    short?: string;
    /** the tools this entry stands for; the first is the default */
    tools: string[];
    groups?: KindGroup[];
    /** opens a side panel instead of a flyout */
    panel?: 'catalog' | 'materials';
    /** the action that carries its shortcut */
    action: string;
}

const k = (id: string, tool: string, options?: Record<string, unknown>, more: Partial<Kind> = {}): Kind =>
    ({id, icon: id, label: `ui.kind.${id}`, tool, ...(options ? {options} : {}), ...more});
const slides = (id: string, options: OpeningOptions = {}): Kind => k(id, 'opening', {type: 'door-sliding', ...options}, {about: `ui.kind.${id}.about`, words: `ui.kind.${id}.words`});

export const RAIL: RailTool[] = [
    {id: 'select', icon: 'select', label: 'ui.tool.select', tools: ['select'], action: 'tool.select'},
    {id: 'house', icon: 'house', label: 'ui.tool.house', tools: ['house'], action: 'tool.house'},
    {
        id: 'wall', icon: 'wall', label: 'ui.tool.wall', tools: ['wall', 'split'], action: 'tool.wall',
        groups: [{
            label: 'ui.group.thickness',
            kinds: [
                k('wall-outer', 'wall', {thickness: 0.365}, {metres: 0.365}),
                k('wall-24', 'wall', {thickness: 0.24}, {metres: 0.24, icon: 'wall-mid'}),
                k('wall-175', 'wall', {thickness: 0.175}, {metres: 0.175, icon: 'wall-mid'}),
                k('wall-inner', 'wall', {thickness: 0.115}, {metres: 0.115}),
                k('split', 'split'),
            ],
        }],
    },
    {
        id: 'room', icon: 'room', label: 'ui.tool.room', tools: ['room'], action: 'tool.room',
        groups: [{label: 'ui.group.shape', kinds: [k('room-rect', 'room', {shape: 'rect'}), k('room-poly', 'room', {shape: 'polygon'})]}],
    },
    {
        id: 'opening', icon: 'opening', label: 'ui.tool.opening', short: 'ui.tool.opening.short', tools: ['opening'], action: 'tool.opening',
        groups: [
            {
                label: 'ui.group.doors',
                kinds: [
                    k('door', 'opening', {type: 'door'}), k('door-front', 'opening', {type: 'door-front'}),
                    k('door-double', 'opening', {type: 'door-double'}),
                    k('door-glass', 'opening', {type: 'door-glass'}), k('passage', 'opening', {type: 'passage'}),
                    k('door-garage', 'opening', {type: 'door-garage'}),
                ],
            },
            {
                label: 'ui.group.sliding',
                kinds: [
                    slides('door-sliding'), slides('door-barn', {width: 1.01, slide: {run: 'barn', leaf: 'boards'}}), slides('door-pocket', {slide: {run: 'pocket'}}),
                    slides('door-loft', {width: 1.01, slide: {leaf: 'loft'}, handleColor: '#2b2d2f'}), slides('door-telescope', {width: 2.51, height: 2.135, sashes: 3, slide: {run: 'covered', telescope: true}}),
                    slides('door-niche', {width: 2.01, height: 2.135, sashes: 2, slide: {run: 'niche'}}),
                ],
            },
            {
                label: 'ui.group.windows',
                kinds: [
                    k('window-1', 'opening', {type: 'window', sashes: 1}), k('window-2', 'opening', {type: 'window', sashes: 2}),
                    k('window-3', 'opening', {type: 'window', sashes: 3}),
                    k('window-bars-1', 'opening', {type: 'window', sashes: 1, width: 1.01, panes: [2, 3]}), k('window-bars-2', 'opening', {type: 'window', sashes: 2, panes: [1, 3]}),
                    k('window-bars-3', 'opening', {type: 'window', sashes: 3, width: 1.76, panes: [1, 3]}), k('window-fixed', 'opening', {type: 'window-fixed'}),
                    k('window-round', 'opening', {type: 'window-round'}), k('window-blocks', 'opening', {type: 'window-blocks'}), k('terrace', 'opening', {type: 'terrace'}),
                    k('terrace-sliding', 'opening', {type: 'terrace-sliding'}),
                ],
            },
        ],
    },
    {
        id: 'roof', icon: 'roof', label: 'ui.tool.roof', tools: ['roof', 'dormer', 'roofwindow', 'terrace'], action: 'tool.roof',
        groups: [
            {
                label: 'ui.group.roofs',
                kinds: ['gable', 'hip', 'halfhip', 'pyramid', 'shed', 'mansard', 'flat'].map(x => k(`roof-${x}`, 'roof', {preset: x})),
            },
            {label: 'ui.group.onroof', kinds: [k('dormer', 'dormer', {kind: 'gable'}), k('roofwindow', 'roofwindow'), k('roofhatch', 'roofwindow', {type: 'hatch'}, {about: 'ui.kind.roofhatch.about'}),
                k('roof-terrace', 'terrace', undefined, {about: 'ui.kind.roof-terrace.about', words: 'terrace.words'}), k('roof-cut', 'dormer', {kind: 'cut'}, {about: 'ui.kind.roof-cut.about', words: 'terrace.words'})]},
            {label: 'ui.group.catalog', kinds: [k('on-house', 'item', undefined, {icon: 'house', category: 'roof-facade'})]},
        ],
    },
    {
        id: 'stair', icon: 'stair', label: 'ui.tool.stair', tools: ['stair'], action: 'tool.stair',
        groups: [{
            label: 'ui.group.stairs',
            kinds: [
                k('stair-straight', 'stair', {preset: 'straight'}),
                k('stair-quarter-winder', 'stair', {preset: 'quarter-winder'}, {icon: 'stair-quarter'}),
                k('stair-quarter-landing', 'stair', {preset: 'quarter-landing'}, {icon: 'stair-landing'}),
                k('stair-winder-ends', 'stair', {preset: 'winder-ends'}, {about: 'ui.kind.stair-winder-ends.about'}),
                k('stair-half-winder', 'stair', {preset: 'half-winder'}, {icon: 'stair-half'}),
                k('stair-half-landing', 'stair', {preset: 'half-landing'}, {icon: 'stair-u'}),
                k('stair-spiral', 'stair', {preset: 'spiral'}),
                k('stair-folding', 'stair', {preset: 'folding'}, {about: 'ui.kind.stair-folding.about'}),
            ],
        }],
    },
    {id: 'item', icon: 'item', label: 'ui.tool.item', tools: ['item'], panel: 'catalog', action: 'tool.item'},
    {id: 'paint', icon: 'paint', label: 'ui.tool.paint', tools: ['paint'], panel: 'materials', action: 'tool.paint'},
    {
        id: 'outside', icon: 'outside', label: 'ui.tool.outside', tools: ['zone', 'path', 'ramp', 'barrier', 'steps', 'terrain', 'scan'], action: 'tool.zone',
        groups: [
            {
                label: 'ui.group.areas',
                // a terrace is the first thing one lays out; it starts as slabs and is a paved area like any other afterwards
                kinds: [k('terrace-area', 'zone', {kind: 'paving', name: 'ui.kind.terrace-area'}, {icon: 'deck'}),
                    ...['lawn', 'meadow', 'flowerbed', 'soil', 'paving', 'gravel', 'deck', 'water', 'pool'].map(x => k(x, 'zone', {kind: x})), k('stream', 'path', {kind: 'water', stream: true, name: 'ui.kind.stream'}, {icon: 'water', about: 'ui.kind.stream.about'}), k('ramp', 'ramp', undefined, {about: 'ui.kind.ramp.about'})],
            },
            {
                label: 'ui.group.paths',
                kinds: [k('garden-path', 'path', {kind: 'paving', name: 'ui.kind.garden-path'}, {about: 'ui.kind.garden-path.about'}), k('gravel-path', 'path', {kind: 'gravel', name: 'ui.kind.gravel-path'}, {icon: 'garden-path'}),
                    k('stepping-stones', 'path', {kind: 'paving', stepping: true, name: 'ui.kind.stepping-stones'}, {about: 'ui.kind.stepping-stones.about'})],
            },
            {
                label: 'ui.group.raised',
                kinds: [k('raised-bed', 'zone', {kind: 'flowerbed', raised: true, name: 'ui.insp.raised'}), k('raised-bed-angle', 'zone', {kind: 'flowerbed', raised: true, form: 'angle', name: 'ui.insp.raised'}), k('raised-bed-round', 'zone', {kind: 'flowerbed', raised: true, form: 'round', name: 'ui.insp.raised'})],
            },
            {label: 'ui.group.terrain', kinds: ([['height-spot', 'spot'], ['contour', 'contour'], ['land-pad', 'pad'], ['land-edge', 'edge'], ['land-tilt', 'tilt']] as const).map(([id, mode]) => k(id, 'terrain', {mode}, {about: `ui.kind.${id}.about`, words: `ui.kind.${id}.words`})).concat(k('land-scan', 'scan', undefined, {about: 'ui.kind.land-scan.about', words: 'ui.kind.land-scan.words'}))},
            {label: 'ui.group.masonry', kinds: [k('garden-wall', 'barrier', {kind: 'wall', style: 'dry'}, {about: 'ui.kind.garden-wall.about'}), k('seat-wall', 'barrier', {kind: 'wall', style: 'blocks', cap: 'wood', thickness: 0.4, height: 0.45}, {about: 'ui.kind.seat-wall.about'}),
                k('garden-steps', 'steps', undefined, {about: 'ui.kind.garden-steps.about'})]},
            {label: 'ui.group.borders', kinds: ['fence', 'hedge', 'railing', 'glass'].map(x => k(x, 'barrier', {kind: x}))},
            {label: 'ui.group.catalog', kinds: [k('plants', 'item', undefined, {icon: 'tree', category: 'trees'}), k('garden-things', 'item', undefined, {icon: 'item', category: 'garden-furniture'}),
                k('refuse', 'item', undefined, {icon: 'trash', category: 'refuse'}), k('quantities', 'select', undefined, {icon: 'list', label: 'quantities.title', opens: 'quantities', about: 'ui.kind.quantities.about'})]},
        ],
    },
    {
        id: 'line', icon: 'pipes', label: 'ui.tool.line', tools: ['line'], action: 'tool.line',
        groups: [
            {label: 'ui.group.line.garden', kinds: [k('line-hose', 'line', {medium: 'garden', kind: 'hose'}), k('line-drip', 'line', {medium: 'garden', kind: 'drip'}), k('line-buried', 'line', {medium: 'garden', kind: 'pipe'})]},
            {label: 'ui.group.line.water', kinds: [k('line-water', 'line', {medium: 'water', kind: 'pipe'})]},
            {label: 'ui.group.line.power', kinds: [k('line-power', 'line', {medium: 'power', kind: 'cable'})]},
            {label: 'ui.group.line.data', kinds: [k('line-data', 'line', {medium: 'data', kind: 'cable'}), k('line-radio', 'line', {medium: 'data', kind: 'radio'})]},
            {label: 'ui.group.line.heating', kinds: [k('line-gas', 'line', {medium: 'gas', kind: 'pipe'}), k('line-flow', 'line', {medium: 'heat', kind: 'pipe', role: 'flow'}), k('line-return', 'line', {medium: 'heat', kind: 'pipe', role: 'return'})]},
            {label: 'ui.group.line.air', kinds: [k('line-duct', 'line', {medium: 'air', kind: 'duct'})]},
        ],
    },
    {id: 'measure', icon: 'measure', label: 'ui.tool.measure', tools: ['measure'], action: 'tool.measure'},
];

/** What the tool gets for a kind: its options, a name among them in the user's language. */
export function optionsOf(kind: Kind): Record<string, unknown> | undefined {
    const name = kind.options?.['name'];
    return typeof name === 'string' ? {...kind.options, name: t(name)} : kind.options;
}

/**
 * The kind of a rail entry that matches the running tool and its options, if any. A named kind wins over the plain one of
 * the same sort, and one that says more over one that says less: a window with glazing bars is a window too.
 */
export function kindOf(entry: RailTool, toolId: string, options: unknown): Kind | undefined {
    const all = entry.groups?.flatMap(g => g.kinds) ?? [];
    const o = (options ?? {}) as Record<string, unknown>;
    const fits = (x: Kind) => x.tool === toolId && Object.entries(optionsOf(x) ?? {}).every(([key, v]) => o[key] === v);
    const says = (x: Kind) => Object.keys(x.options ?? {}).length, fitting = all.filter(fits).toSorted((p, q) => says(q) - says(p));
    return fitting.find(x => ('name' in (x.options ?? {})) === (o['name'] !== undefined)) ?? fitting[0] ?? all.find(x => x.tool === toolId);
}
