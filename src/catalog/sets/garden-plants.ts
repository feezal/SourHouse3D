// Plants of the garden by species: what one asks a nursery for. A type for each kind of plant, a kind (ItemType.sizes) for each species; how they
// look is in catalog/plants. They are placed as they are planted, and the plan shows dashed how large they will be.
import type {Finish, Item} from '../../model/types.ts';
import {Plan, ellipsePath, rectPath, linePath} from '../kit/symbols.ts';
import {limb} from '../kit/plants.ts';
import {Model} from '../kit/index.ts';
import {MeshBuilder, type MeshData, type V3} from '../../geom/mesh.ts';
import {SLOTS, VARIANTS, choiceOf, isSquared, plantForm, sized, trunkOf, type PlantSlot} from '../plants/form.ts';
import {archAt} from '../plants/forms/climb.ts';
import {CUTS, SHAPES, SUPPORTS, isCut, speciesById, speciesOfType, type PlantType, type ShapeId, type Species} from '../plants/species.ts';
import type {ItemPart, ItemSize, ItemType, ParamSpec, Params, PlanPath, SlotSpec, Text} from '../types.ts';
import {crownSymbol} from './plants.ts';

const SHAPE_NAMES: Record<ShapeId, Text> = {
    usual: {de: 'Wie üblich', en: 'As usual'}, high: {de: 'Hochstamm', en: 'High trunk'}, half: {de: 'Halbstamm', en: 'Half trunk'}, multi: {de: 'Mehrstämmig', en: 'Several trunks'}, bush: {de: 'Busch', en: 'Bush'},
    globe: {de: 'Kugel', en: 'Ball'}, dome: {de: 'Halbkugel', en: 'Dome'}, cone: {de: 'Kegel', en: 'Cone'}, cube: {de: 'Quader', en: 'Block'}, pillar: {de: 'Säule', en: 'Column'}, spiral: {de: 'Spirale', en: 'Spiral'}, clouds: {de: 'Wolken', en: 'Clouds'},
    wall: {de: 'An der Wand', en: 'On the wall'}, trellis: {de: 'Am Rankgitter', en: 'On a trellis'}, arch: {de: 'Am Rosenbogen', en: 'Over an arch'},
    ball: {de: 'Kugel auf Stamm', en: 'Ball on a trunk'}, roof: {de: 'Dach', en: 'Roof'}, espalier: {de: 'Spalier', en: 'Espalier'}, pollard: {de: 'Kopfbaum', en: 'Pollard'}, box: {de: 'Kasten auf Stamm', en: 'Box on a trunk'},
};
const LIGHT: Record<Species['light'], Text> = {sun: {de: 'Sonne', en: 'Sun'}, half: {de: 'Halbschatten', en: 'Partial shade'}, shade: {de: 'auch Schatten', en: 'Shade too'}};
const LEAF_KIND: Partial<Record<PlantType, string>> = {'garden-conifer': 'needle'};
/** an espalier is this deep, in metres */
const ESPALIER = 0.35;

/** The species of a thing that is a plant of the garden. */
export const speciesOf = (i: Pick<Item, 'type' | 'params'>): Species | undefined => (i.type.startsWith('garden-') ? speciesById(i.params?.species) ?? speciesOfType(i.type as PlantType)[0] : undefined);
export const sizeOf = ([h, w]: readonly [number, number]): ItemSize => ({w, d: w, h});
export const grownSize = (s: Species): ItemSize => sizeOf(s.grown);
/** how far a climber stands out from what it climbs on, and an arch one walks through */
const CLIMBS = 0.35, ARCH: ItemSize = {w: 1.5, d: 0.6, h: 2.4};
const shaped = (s: ItemSize, species: Species, shape: unknown): ItemSize => (species.type === 'garden-climber' ? (shape === 'arch' ? ARCH : {...s, d: CLIMBS}) : shape === 'espalier' && species.usually !== 'espalier' ? {...s, d: Math.min(s.d, ESPALIER)} : s);

const same = (a: ItemSize, b: ItemSize): boolean => Math.abs(a.w - b.w) < 1e-3 && Math.abs(a.d - b.d) < 1e-3 && Math.abs(a.h - b.h) < 1e-3;
const m = (v: number): Text => ({de: `${v.toLocaleString('de', {maximumFractionDigits: 1})} m`, en: `${v.toLocaleString('en', {maximumFractionDigits: 1})} m`});
const both = (a: Text, by: string, b: Text): Text => ({de: a.de + by + b.de, en: a.en + by + b.en});
const MONTHS: Text = {de: 'Jan. Feb. März April Mai Juni Juli Aug. Sept. Okt. Nov. Dez.', en: 'Jan Feb Mar Apr May June July Aug Sept Oct Nov Dec'};
const month = (n: number): Text => ({de: MONTHS.de.split(' ')[n - 1]!, en: MONTHS.en.split(' ')[n - 1]!});

function hashOf(id: string): number {
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    h ^= h >>> 13;
    return Math.imul(h, 0x5bd1e995) >>> 0;
}
const SLOT_NAMES: Record<PlantSlot, Text> = {trunk: {de: 'Stamm', en: 'Trunk'}, leaves: {de: 'Laub', en: 'Leaves'}, blossom: {de: 'Blüten', en: 'Blossom'}, fruit: {de: 'Früchte', en: 'Fruit'}};
function wears(s: Species): Record<PlantSlot, Finish> {
    return {
        trunk: {material: 'bark', color: s.bark ?? '#6b5746'}, leaves: {material: 'foliage', color: s.leaf, params: {leaf: LEAF_KIND[s.type] ?? 'small'}},
        blossom: {material: 'paint', color: s.bloom?.color ?? '#f0ece2'}, fruit: {material: 'paint', color: s.fruit?.color ?? '#b9382c'},
    };
}

const FRAME: SlotSpec = {id: 'frame', label: {de: 'Gerüst', en: 'Frame'}, finish: {material: 'metal-painted', color: '#454b47'}};

/** Battens crosswise, in front of them the plant. */
function trellis({w, h, d}: ItemSize): MeshData {
    const m = new Model(), z = -d / 2 + 0.02, nx = Math.max(2, Math.round(w / 0.3)), ny = Math.max(2, Math.round(h / 0.3));
    for (let i = 0; i <= nx; i++) m.slot('frame').box([-w / 2 + 0.015 + ((w - 0.03) * i) / nx, 0, z], [0.03, h, 0.018], {r: 0});
    for (let i = 1; i <= ny; i++) m.slot('frame').box([0, (h * i) / ny - 0.1, z + 0.016], [w, 0.03, 0.014], {r: 0});
    return m.parts()[0]!.mesh;
}
/** Two bows with rungs between them. */
function archFrame({w, h, d}: ItemSize): MeshData {
    const b = new MeshBuilder(), in2 = 0.14, n = 18, at = (i: number, z: number): V3 => { const {at: [x, y]} = archAt(w - 2 * in2, h - in2, i / n); return [x, y, z]; };
    for (const z of [-d / 2 + 0.03, d / 2 - 0.03]) limb(b, Array.from({length: n + 1}, (_, i) => at(i, z)), 0.014, 0.014, 6);
    for (let i = 1; i < n; i++) limb(b, [at(i, -d / 2 + 0.03), at(i, d / 2 - 0.03)], 0.007, 0.007, 4);
    return b.build();
}
function climberSymbol({w, d}: ItemSize, arch: boolean): PlanPath[] {
    const plan = new Plan(), n = Math.max(2, Math.round(w / 0.45));
    if (arch) return plan.body(rectPath(0, 0, w, d)).line(...[-1, 1].map(k => rectPath(k * (w / 2 - 0.1), 0, 0.2, d)), linePath([-w / 2, -d / 2], [w / 2, d / 2]), linePath([-w / 2, d / 2], [w / 2, -d / 2])).paths;
    return plan.body(rectPath(0, 0, w, d, d * 0.45)).line(...Array.from({length: n}, (_, i) => ellipsePath(-w / 2 + (w * (i + 0.5)) / n, 0, (w / n) * 0.42, d * 0.36))).paths;
}

interface Kind { id: PlantType; name: Text; words: string[]; shapes: readonly ShapeId[]; /** new ones are in flower */ bloom: boolean; /** new ones are as large as they get: they are so within a few years */ large?: true; max: ItemSize }
function plantType(k: Kind): ItemType {
    const climbs = k.id === 'garden-climber', all = speciesOfType(k.id), first = all[0]!, of = (p: Params): Species => speciesById(p.species) ?? first;
    const params: ParamSpec[] = [
        {id: 'species', label: {de: 'Art', en: 'Species'}, type: 'select', default: first.id, options: all.map(s => ({value: s.id, label: s.name}))},
        ...(k.shapes.length > 1 ? [{id: 'shape', label: climbs ? {de: 'Wächst', en: 'Grows'} : {de: 'Wuchsform', en: 'Growth form'}, type: 'select' as const, default: k.shapes[0]!, options: k.shapes.map(value => ({value, label: SHAPE_NAMES[value]}))}] : []),
        ...(climbs || k.id === 'garden-perennial' ? [] : [{id: 'trunk', label: {de: 'Stamm (0 = üblich)', en: 'Trunk (0 = usual)'}, type: 'number' as const, default: 0, min: 0, max: 8, step: 0.1, unit: 'm' as const}]),
        {id: 'density', label: {de: 'Dichte', en: 'Density'}, type: 'number', default: 0.8, min: 0.3, max: 1, step: 0.1, unit: ''},
        {id: 'seed', label: {de: 'Wuchs', en: 'Individual'}, type: 'number', default: 0, min: 0, max: 99, step: 1, unit: ''},
        {id: 'bloom', label: {de: 'Blüht', en: 'In bloom'}, type: 'boolean', default: k.bloom},
        {id: 'fruit', label: {de: 'Früchte', en: 'Fruit'}, type: 'boolean', default: true},
    ];
    const fresh = (s: Species): ItemSize => shaped(sizeOf(k.large ? s.grown : s.planted), s, k.shapes[0]);
    const slots: SlotSpec[] = [...SLOTS.map(id => ({id, label: SLOT_NAMES[id], finish: wears(first)[id]})), ...(climbs ? [FRAME] : [])];
    return {
        id: k.id, name: k.name, category: 'plants', mount: 'floor', keywords: k.words, kinds: true, spread: true,
        size: fresh(first), sizes: all.map(s => ({label: s.name, size: fresh(s), params: {species: s.id, ...(k.bloom && !k.large && s.bloom && s.bloom.to < 4 ? {bloom: false} : {})}, words: `${s.words} ${s.botanical.toLowerCase()}`})),
        min: {w: 0.1, d: 0.05, h: 0.05}, max: k.max, params, slots, ...(climbs ? {snapBack: true} : {}),
        called: p => of(p).name,
        wears: p => wears(of(p)),
        stages(p) {
            const s = of(p), half: [number, number] = [Math.round((s.planted[0] + s.grown[0]) * 5) / 10, Math.round((s.planted[1] + s.grown[1]) * 5) / 10];
            return [{label: {de: 'Beim Pflanzen', en: 'When planted'}, size: sizeOf(s.planted)}, {label: {de: 'Halb gewachsen', en: 'Half grown'}, size: sizeOf(half)}, {label: {de: 'Ausgewachsen', en: 'Full grown'}, size: sizeOf(s.grown)}]
                .map(x => ({...x, size: shaped(x.size, s, p.shape)}));
        },
        own(size, p, id) {
            const h = hashOf(id), turned = Math.abs(size.w - size.d) < 1e-3 && !isSquared(of(p), p.shape as ShapeId);
            return {params: p.seed ? p : {...p, seed: 1 + (h >>> 9) % VARIANTS}, turn: turned ? h % 360 : 0};
        },
        resized(size, from, to) {
            const a = of(from), b = of(to);
            let s = size;
            // a size nobody typed is that of the species; one that was typed stays
            if (a !== b) for (const stage of ['planted', 'grown'] as const) if (same(size, shaped(sizeOf(a[stage]), a, from.shape))) s = sizeOf(b[stage]);
            if (climbs) return to.shape === from.shape ? s : to.shape === 'arch' ? ARCH : from.shape === 'arch' ? shaped(sizeOf(b.grown), b, to.shape) : s;
            if (to.shape === 'espalier' && from.shape !== 'espalier') s = {...s, d: Math.min(s.d, ESPALIER)};
            else if (from.shape === 'espalier' && to.shape !== 'espalier' && s.d <= ESPALIER + 1e-3) s = {...s, d: s.w};
            return s;
        },
        silent(p) {
            const s = of(p), out: string[] = [];
            if (!s.bloom) out.push('bloom', 'blossom');
            else if (!p.bloom) out.push('blossom');
            if (!s.fruit || (s.bloom && p.bloom)) out.push('fruit');
            if ((!('crown' in s.habit) && p.shape === 'usual') || isCut(p.shape as ShapeId)) out.push('trunk');
            if (climbs && p.shape === 'wall') out.push('frame');
            return out;
        },
        facts(size, p) {
            const s = of(p), trunk = trunkOf(s, (p.shape as ShapeId) ?? 'usual', size.h, Number(p.trunk ?? 0));
            return [
                {id: 'botanical', label: {de: 'Botanisch', en: 'Botanical'}, value: {de: s.botanical, en: s.botanical}},
                ...(climbs ? [] : [{id: 'grown', label: {de: 'Ausgewachsen, H × B', en: 'Full grown, H × W'}, value: both(m(s.grown[0]), ' × ', m(s.grown[1]))},
                    {id: 'years', label: {de: 'Erreicht in etwa', en: 'Reached in about'}, value: s.years === 1 ? {de: '1 Jahr', en: '1 year'} : {de: `${s.years} Jahren`, en: `${s.years} years`}}]),
                ...(s.perM2 ? [{id: 'per-m2', label: {de: 'Im Beet', en: 'In a bed'}, value: {de: `${s.perM2.toLocaleString('de')} je m²`, en: `${s.perM2} a m²`}}] : []),
                ...(isCut(p.shape as ShapeId) && !s.clips ? [{id: 'clips', label: {de: 'Formschnitt', en: 'Topiary'}, value: {de: 'verträgt die Art schlecht', en: 'this species bears it badly'}}] : []),
                ...(trunk > 0.25 ? [{id: 'trunk-height', label: {de: 'Stamm bis zu den Ästen', en: 'Trunk up to the boughs'}, value: m(Math.round(trunk * 10) / 10)}] : []),
                {id: 'light', label: {de: 'Standort', en: 'Place'}, value: LIGHT[s.light]},
                ...(s.bloom ? [{id: 'blooms', label: {de: 'Blüte', en: 'Flowers'}, value: s.bloom.from === s.bloom.to ? month(s.bloom.from) : both(month(s.bloom.from), '–', month(s.bloom.to))}] : []),
                ...(s.evergreen ? [{id: 'evergreen', label: {de: 'Laub', en: 'Leaves'}, value: {de: 'immergrün', en: 'evergreen'}}] : []),
                ...(s.poisonous ? [{id: 'poisonous', label: {de: 'Vorsicht', en: 'Careful'}, value: {de: 'giftig', en: 'poisonous'}}] : []),
            ];
        },
        build(size, p): ItemPart[] {
            const choice = choiceOf(of(p), size.h, p, size);
            return [...(climbs && p.shape !== 'wall' ? [{slot: 'frame', mesh: p.shape === 'arch' ? archFrame(size) : trellis(size)}] : []), ...plantForm(choice, 'file').map(({slot, mesh, sheet}) => ({slot, mesh: sized(mesh, size), plant: {choice, slot, size}, ...(sheet ? {doubleSided: true} : {})}))];
        },
        symbol(size, p): PlanPath[] {
            const s = of(p), to = shaped(grownSize(s), s, p.shape), squared = isSquared(s, p.shape as ShapeId), plan = new Plan(), {w, d} = size;
            if (climbs) return climberSymbol(size, p.shape === 'arch');
            const grown = to.w > w * 1.05 ? new Plan().dash(squared ? rectPath(0, 0, to.w, to.d) : ellipsePath(0, 0, to.w / 2, to.d / 2)).paths : [];
            if (squared) plan.body(rectPath(0, 0, w, d, Math.min(w, d) * 0.12)).line(linePath([-w / 2, 0], [w / 2, 0]), ellipsePath(0, 0, Math.min(w, d) * 0.06));
            const own = squared ? plan.paths : crownSymbol(size, {seed: Number(p.seed || 1)}, k.id === 'garden-conifer' ? {spiky: true, lobes: 15, branches: 7} : k.id !== 'garden-tree' ? {lobes: 9, branches: 4} : {});
            return [...own, ...grown];
        },
    };
}

export const gardenPlants: ItemType[] = [
    plantType({id: 'garden-tree', name: {de: 'Laubbaum', en: 'Broadleaf tree'}, words: ['baum', 'laubbaum', 'tree'], shapes: SHAPES, bloom: false, max: {w: 30, d: 30, h: 40}}),
    plantType({id: 'garden-conifer', name: {de: 'Nadelbaum', en: 'Conifer'}, words: ['nadelbaum', 'nadelgehölz', 'konifere', 'immergrün', 'conifer', 'evergreen'], shapes: ['usual', 'high', 'ball', 'box', ...CUTS], bloom: false, max: {w: 20, d: 20, h: 40}}),
    plantType({id: 'garden-shrub', name: {de: 'Strauch', en: 'Shrub'}, words: ['busch', 'strauch', 'shrub', 'bush'], shapes: ['usual', ...CUTS, 'ball', 'high', 'half', 'espalier'], bloom: true, max: {w: 10, d: 10, h: 10}}),
    plantType({id: 'garden-perennial', name: {de: 'Staude', en: 'Perennial'}, words: [], shapes: ['usual'], bloom: true, large: true, max: {w: 4, d: 4, h: 6}}),
    plantType({id: 'garden-climber', name: {de: 'Kletterpflanze', en: 'Climber'}, words: ['kletterpflanze', 'rankpflanze', 'rosenbogen', 'rankgitter', 'spalier', 'climber', 'trellis', 'arch'], shapes: SUPPORTS, bloom: true, large: true, max: {w: 12, d: 4, h: 12}}),
];
