// What can be edited about a thing, said once: the inspector reads it for one thing and for several, so whatever is added here is offered in
// both. With several things a row stands for all that have it: it shows a value only when they agree, and what is chosen goes to each of them.
// Sizes and options are asked for kind by kind, because the height of a wall and that of a cupboard are not one decision; what means the same
// everywhere (`anywhere`) is one row for all of them.
import {entryAt, entryPlaces, POOL_DEPTH} from '../geom/basin.ts';
import {isWater} from '../geom/zone-rings.ts';
import {add, centroid, mul} from '../geom/vec.ts';
import {deckOfPool, setBasin, setBasinPart, setDeckWidth, surroundPool} from '../model/commands/water.ts';
import type {Basin} from '../model/types.ts';
import {itemType, lacksLook, lightsOf, reshaped, resolveParams} from '../catalog/index.ts';
import {CANDLE_LIGHT, LOOK} from '../catalog/types.ts';
import type {ParamSpec, Text} from '../catalog/types.ts';
import {MIXES} from '../catalog/plants/low.ts';
import {SPECIES} from '../catalog/plants/species.ts';
import {HEDGE_SPECIES, MIXED_HEDGE, NEW_HEDGE, bedPlantsOf, hedgeCut, hedgeLength, hedgePerMetre, hedgePlants, hedgeSpecies, hedgeThickness, mixOfPlanting, sharesOf} from '../geom/planting.ts';
import {addToBed, isPlantable, setHedgeSpecies, setMix, setShare} from '../model/commands/planting.ts';
import {BARRIER_STYLES, barrierGaps, barsOf} from '../build/barriers.ts';
import {hatchFrame, hatchLid, ladderSides} from '../build/folding-stair.ts';
import {stairGaps} from '../build/stairs.ts';
import {foldStair, hatchOf, isFoldedOut, isFolding} from '../geom/folding-stair.ts';
import {laidOf, type Laid} from '../geom/line-faces.ts';
import {DRIP_SPACING, LINE_SPECS, lineSpec} from '../catalog/tech.ts';
import {CHEEK_FINISH, STEP_FINISH, WALL_FINISH, capFinishOf} from '../geom/garden-looks.ts';
import {wallBatter, wallCap, wallStyle, wallThickness} from '../geom/garden-walls.ts';
import {r4} from '../geom/vec.ts';
import {BAR_GAP, type GapRange} from '../geom/bars.ts';
import {BLOCK_SIZES, blockSizeOf} from '../geom/glass-blocks.ts';
import {openingSpecs, sashRangeOf, sashesOf, slidePanes} from '../geom/openings.ts';
import {stemOf} from '../catalog/on-roofs.ts';
import {standsInRoof} from '../geom/on-roof.ts';
import {BARRIER_DEFAULTS} from '../geom/outside.ts';
import {type DormerFace, MOST_WINDOWS, dormerFace, dormerWindows, heartRoom, shuttersFit, windowSuffix} from '../geom/dormer-windows.ts';
import {dormerPitch} from '../geom/roof.ts';
import {LEAST_BUILD, deckOf, guardHeight} from '../geom/terraces.ts';
import {countsAsLiving, floorsOver, isBelowStorey} from '../geom/rooms.ts';
import {needsShaft} from '../geom/shafts.ts';
import {HEART, LEAST_HEART, SHUTTER_STYLES, heartOf, hingedShutters} from '../geom/shutters.ts';
import {LOFT_PANES, SLIDE_LEAVES, SLIDE_RUNS, type SlideLeaf, type SlideRun, slideOf} from '../geom/sliding.ts';
import {stairStrip, stripStair, turnEnds, type StairEnd} from '../geom/stairs.ts';
import {language, t, tx} from '../i18n/index.ts';
import {shutterColors} from '../materials/offers.ts';
import type {OfferSet} from '../materials/offers.ts';
import type {MaterialUse} from '../materials/types.ts';
import {groundLevel, hasTerrain} from '../geom/terrain.ts';
import {putShape} from '../geom/shape.ts';
import {BANK, liesLevel} from '../geom/zone-rings.ts';
import {slopeFrame} from '../geom/slope.ts';
import {edgingOf, PATH, setEdging, setRaised, type Edging, finishAt, isContour, setFall, setLie, ownMeasuresOf, resizeItem, setLaid, setOpeningType, setSlide, setSloped, setWindowCount, guardFinish, setDormerDoor, setDormerKind, setGuard, sharedFinish, sideParam, usualFoot} from '../model/commands/index.ts';
import type {SharedFinish} from '../model/commands/index.ts';
import {GLASS_BLOCK, asShutter, blockCoats, openingSet, shutterColor} from '../model/coats.ts';
import {DEFAULTS, onLevel} from '../model/doc.ts';
import type {BlockSize, Dormer, DormerWindow, EntityRef, Finish, HomeDoc, OpeningType, RoofFoot, Shutter, ShutterStyle, Stair} from '../model/types.ts';

interface Common {
    /** the same property has the same id wherever it occurs; also the `data-field` of its row */
    id: string;
    label: string;
    group: 'measures' | 'options' | 'finishes';
    /** means the same for whatever has it: one row for all kinds together */
    anywhere?: boolean;
    /** only offered with several things selected: a single one has another place for it (its measures) */
    many?: boolean;
}
export type Choice = readonly [value: string, name: string];
export interface NumberProperty extends Common {
    type: 'number';
    value: number;
    unit: 'm' | '°' | '%' | '';
    min?: number | undefined;
    max?: number | undefined;
    step?: number;
    decimals?: number;
    /** a number of things: − and + */
    count?: boolean;
    /** a share between nothing and all: pulled, not typed */
    share?: boolean;
    set(d: HomeDoc, v: number): void;
}
export interface ToggleProperty extends Common { type: 'toggle'; value: boolean; set(d: HomeDoc, on: boolean): void }
export interface ChoiceProperty extends Common { type: 'choice'; value: string; options: readonly Choice[]; /** few and short: side by side */ row?: boolean; set(d: HomeDoc, v: string): void }
/** where there is only a colour, no material; `swatches`: the usual ones */
export interface ColorProperty extends Common { type: 'color'; value: string; swatches: readonly {name: Text; color: string}[]; set(d: HomeDoc, v: string): void }
/** `surface`: the part of the thing that wears it, for paintSurface and finishAt; `offers`: what such a thing is usually made of, shown first */
export interface FinishProperty extends Common { type: 'finish'; value: Finish; use: MaterialUse; surface: EntityRef; offers?: OfferSet }
export type Property = NumberProperty | ToggleProperty | ChoiceProperty | ColorProperty | FinishProperty;

/** the colours a string of small lights comes in */
const SMALL_LIGHTS: ColorProperty['swatches'] = [
    {name: {de: 'Kerzenlicht', en: 'Candlelight'}, color: CANDLE_LIGHT}, {name: {de: 'Warmweiß', en: 'Warm white'}, color: '#ffd9a0'}, {name: {de: 'Kaltweiß', en: 'Cool white'}, color: '#dfe9ff'},
    {name: {de: 'Rot', en: 'Red'}, color: '#ff3b2f'}, {name: {de: 'Grün', en: 'Green'}, color: '#4fd35a'}, {name: {de: 'Blau', en: 'Blue'}, color: '#4a7dff'},
];

/** Glass blocks: the glass, and the mortar between them. */
const BLOCK_GLASS: ColorProperty['swatches'] = [
    {name: {de: 'Klar', en: 'Clear'}, color: GLASS_BLOCK.color}, {name: {de: 'Weiß', en: 'White'}, color: '#eef2f1'}, {name: {de: 'Grünlich', en: 'Greenish'}, color: '#9fcdb0'},
    {name: {de: 'Bläulich', en: 'Bluish'}, color: '#a3c6da'}, {name: {de: 'Bronze', en: 'Bronze'}, color: '#b9966c'}, {name: {de: 'Grau', en: 'Grey'}, color: '#8f999c'},
];
const BLOCK_JOINTS: ColorProperty['swatches'] = [
    {name: {de: 'Hellgrau', en: 'Light grey'}, color: GLASS_BLOCK.joints}, {name: {de: 'Weiß', en: 'White'}, color: '#f0eeea'}, {name: {de: 'Zementgrau', en: 'Cement grey'}, color: '#9a9995'},
    {name: {de: 'Anthrazit', en: 'Anthracite'}, color: '#4a4c4e'}, {name: {de: 'Beige', en: 'Beige'}, color: '#d6c8ab'},
];

/** Copper is bare; as a colour it reads so. */
const COPPER_LOOK = '#b87350';
const LINE_COLORS: ColorProperty['swatches'] = [
    {name: {de: 'Grau', en: 'Grey'}, color: '#8d9094'}, {name: {de: 'Weiß', en: 'White'}, color: '#e9eaeb'}, {name: {de: 'Schwarz', en: 'Black'}, color: '#2a2b2d'}, {name: {de: 'Grün', en: 'Green'}, color: '#3f7f46'},
    {name: {de: 'Blau', en: 'Blue'}, color: '#2f6fb0'}, {name: {de: 'Rot', en: 'Red'}, color: '#b5382e'}, {name: {de: 'Orange', en: 'Orange'}, color: '#e08a1e'}, {name: {de: 'Gelb', en: 'Yellow'}, color: '#e0b400'},
];

export const DOORS: readonly OpeningType[] = ['door', 'door-front', 'door-double', 'door-sliding', 'door-glass', 'door-garage', 'passage'];
export const WINDOWS: readonly OpeningType[] = ['window', 'window-fixed', 'window-round', 'window-blocks', 'terrace', 'terrace-sliding'];

/** The measures of its own that several things of a kind can share. Lengths of walls and sides of outlines are each one's own business. */
const MEASURES: Partial<Record<EntityRef['kind'], readonly string[]>> = {
    wall: ['thickness', 'height', 'base'], opening: ['width', 'height', 'sill'], item: ['width', 'depth', 'height', 'elevation', 'rotation'], stair: ['width', 'rise'],
    roof: ['pitch', 'knee', 'eave', 'overhang', 'overhang-gable'], dormer: ['width', 'eave', 'setback', 'pitch'], roofWindow: ['width', 'height', 'sill'],
    zone: ['height', 'high', 'rise', 'cross'], barrier: ['height'], underlay: ['width'],
};

type Value = number | string | boolean;
const field = (id: string, label: string, group: Common['group'] = 'options') => ({id, label: t(label), group});
const names = (prefix: string, ids: readonly string[]): Choice[] => ids.map(x => [x, t(`${prefix}.${x}`)]);

/** All there is to edit about one thing, but for what only makes sense for a single one (its place, its sides, its form). */
export function propertiesOf(doc: HomeDoc, ref: EntityRef): Property[] {
    const {id} = ref, shared = MEASURES[ref.kind], out: Property[] = [];
    if (shared) for (const m of ownMeasuresOf(doc, ref)) {
        if (!shared.includes(m.id)) continue;
        out.push({id: m.id, label: t(m.label), group: 'measures', many: true, type: 'number', value: m.value, unit: m.unit, set: m.set,
            ...(m.unit === 'm' ? {min: ['sill', 'base', 'elevation', 'overhang', 'overhang-gable', 'setback', 'knee', 'eave'].includes(m.id) || ref.kind === 'zone' ? undefined : 0.01} : {}), ...(m.id === 'rotation' ? {step: 15} : {})});
    }
    const finish = (part: string, label: string, use: MaterialUse, name = t(label)): void => {
        const surface: EntityRef = {kind: ref.kind, id, part}, value = finishAt(doc, surface);
        if (value) out.push({id: part || 'finish', label: name, group: 'finishes', type: 'finish', value, use, surface});
    };
    /** a frame, a leaf, a railing: `id` is also the name of the part */
    const coat = (id_: string, label: string, offers: OfferSet, more: {id?: string; anywhere?: boolean} = {}): void => {
        const surface: EntityRef = {kind: ref.kind, id, part: id_}, value = finishAt(doc, surface);
        if (value) out.push({...field(id_, label, 'finishes'), ...more, type: 'finish', value, use: 'joinery', surface, offers});
    };
    switch (ref.kind) {
        case 'wall': {
            const w = doc.walls[id];
            if (w) out.push({...field('toRoof', 'ui.insp.toRoof'), type: 'toggle', value: w.toRoof !== false && !w.ownHeight, set: (d, on) => { const x = d.walls[id]!; delete x.ownHeight; if (on) delete x.toRoof; else x.toRoof = false; }});
            break;
        }
        case 'opening': {
            const o = doc.openings[id];
            if (!o) break;
            const get = (d: HomeDoc) => d.openings[id]!, spec = openingSpecs[o.type];
            out.push({...field('type', 'ui.insp.type'), type: 'choice', value: o.type, options: [...DOORS, ...WINDOWS].map(x => [x, tx(openingSpecs[x].name)]), set: (d, v) => setOpeningType(d, id, v as OpeningType)});
            const slide = o.type === 'door-sliding' ? slideOf(o) : null, [least, most] = sashRangeOf(o);
            if (slide) out.push(
                // a straight leaf does not go into a wall that is bent
                {...field('slide-run', 'ui.insp.slide.run'), type: 'choice', value: slide.run, options: names('ui.insp.slide.run', SLIDE_RUNS.filter(r => r !== 'pocket' || slide.run === r || !doc.walls[o.wallId]?.sagitta)), set: (d, v) => setSlide(get(d), {run: v as SlideRun})},
                {...field('slide-leaf', 'ui.insp.slide.leaf'), type: 'choice', value: slide.leaf, options: names('ui.insp.slide.leaf', SLIDE_LEAVES), set: (d, v) => setSlide(get(d), {leaf: v as SlideLeaf})});
            if (most > least) out.push({...field('sashes', 'ui.insp.sashes'), type: 'number', value: sashesOf(o), unit: '', min: least, max: most, step: 1, count: true,
                set: (d, v) => void (get(d).sashes = Math.round(v))});
            if (slide && (slide.run === 'covered' || slide.run === 'pocket') && sashesOf(o) === 2) out.push({...field('slide-way', 'ui.insp.slide.way'), type: 'choice', value: slide.telescope ? 'behind' : 'apart', options: names('ui.insp.slide.way', ['apart', 'behind']), set: (d, v) => setSlide(get(d), {telescope: v === 'behind'})});
            if (spec.sashes > 0) out.push({...field('open', 'ui.insp.open'), type: 'number', value: Math.round((o.open ?? 0) * 100), unit: '%', min: 0, max: 100, step: 5, set: (d, v) => void (get(d).open = v / 100)});
            if (spec.shutter) {
                const wall = doc.walls[o.wallId], hinged = wall && hingedShutters(o, wall);
                out.push(...shutterRows(o.shutter, get, {most: hinged ? heartOf(hinged).most : undefined}));
            }
            if (o.type === 'window-blocks') out.push(
                {...field('block-size', 'ui.insp.blocks.size'), type: 'choice', value: blockSizeOf(o), options: names('ui.insp.blocks', Object.keys(BLOCK_SIZES)), set: (d, v) => void (get(d).blocks = {...get(d).blocks, size: v as BlockSize})},
                {...field('block-pattern', 'ui.insp.blocks.pattern'), type: 'choice', row: true, value: o.blocks?.pattern ?? 'wavy', options: names('ui.insp.blocks', ['clear', 'wavy', 'frosted']), set: (d, v) => void (get(d).blocks = {...get(d).blocks, pattern: v as 'wavy'})});
            if (spec.boards) out.push({...field('boards', 'ui.insp.boards'), type: 'toggle', value: spec.bare ? o.boards === true : o.boards !== false, set: (d, on) => void (get(d).boards = on)});
            if (needsShaft(doc, o)) out.push({...field('shaft', 'ui.insp.shaft'), type: 'toggle', value: o.shaft !== false, set: (d, on) => { if (on) delete get(d).shaft; else get(d).shaft = false; }});
            if (spec.kind === 'window' && o.type !== 'window-blocks') out.push(...panes(o.panes, d => get(d)));
            if (slide?.leaf === 'loft') out.push(...panes(slidePanes(o), d => get(d), LOFT_PANES).map(p => ({...p, many: false})));
            if (o.type === 'passage') break;
            if (o.type === 'window-blocks') {
                const {glass, joints} = blockCoats(o);
                out.push({...field('block-color', 'ui.insp.blocks.color', 'finishes'), type: 'color', value: glass.color!, swatches: BLOCK_GLASS, set: (d, v) => void (get(d).blocks = {...get(d).blocks, color: v})},
                    {...field('block-joints', 'ui.insp.blocks.joints', 'finishes'), type: 'color', value: joints.color!, swatches: BLOCK_JOINTS, set: (d, v) => void (get(d).blocks = {...get(d).blocks, joints: v})});
                break;
            }
            coat('frame', 'ui.insp.frame', openingSet(o.type), {anywhere: true});
            // a pane that is fixed has no sash, a glass door no leaf but the glass
            if (!['window-fixed', 'window-round', 'door-glass'].includes(o.type)) coat('leaf', spec.kind === 'window' ? 'ui.insp.sash' : 'ui.insp.leaf', openingSet(o.type));
            if (!['window-fixed', 'window-round'].includes(o.type)) coat('handle', 'ui.insp.handle', 'handle');
            out.push(...shutterLook(o.shutter, get, doc, {kind: 'opening', id, part: 'shutter'}));
            break;
        }
        case 'room': {
            const r = doc.rooms[id];
            if (!r) break;
            if (r.terrace) {
                const g = r.terrace.guard, kind = g?.kind ?? 'railing', deck = deckOf(doc, r), styles = kind === 'railing' || kind === 'glass' ? BARRIER_STYLES[kind] : [];
                out.push({...field('guard', 'ui.insp.terrace.guard'), type: 'choice', value: kind, options: names('ui.insp.terrace.guard', ['railing', 'glass', 'parapet', 'none']), set: (d, v) => setGuard(d, id, {kind: v as 'railing'})});
                if (styles.length > 1) out.push({...field('guard-style', 'ui.insp.style'), type: 'choice', value: g?.style ?? BARRIER_DEFAULTS[kind as 'railing'].style ?? styles[0]!.id, options: styles.map(s => [s.id, tx(s.name)]), set: (d, v) => setGuard(d, id, {style: v})});
                if (kind !== 'none') out.push({...field('guard-height', 'ui.insp.terrace.height'), type: 'number', value: guardHeight(g), unit: 'm', min: 0.3, max: 3, set: (d, v) => setGuard(d, id, {height: v})},
                    {...field('guard-finish', 'ui.insp.terrace.guard', 'finishes'), type: 'finish', value: guardFinish(g), use: kind === 'parapet' ? 'facade' : 'outdoor', surface: {kind: 'room', id, part: 'guard'}});
                if (deck) out.push({...field('buildUp', 'ui.insp.terrace.buildUp'), type: 'number', value: Math.round(deck.buildUp * 1e4) / 1e4, unit: 'm', min: r.terrace.roofId ? LEAST_BUILD : 0, max: 1, step: 0.01, set: (d, v) => void (d.rooms[id]!.terrace!.buildUp = r4(v))});
                break;
            }
            // under another storey there always is a ceiling
            if (!isBelowStorey(r, floorsOver(doc, r.levelId))) out.push({...field('openCeiling', 'ui.insp.openCeiling'), type: 'toggle', value: r.openCeiling === true, set: (d, on) => void (d.rooms[id]!.openCeiling = on)});
            out.push({...field('livingArea', 'ui.insp.livingArea'), type: 'toggle', value: countsAsLiving(doc, r), set: (d, on) => void (d.rooms[id]!.livingArea = on)});
            break;
        }
        case 'roof': {
            const r = doc.roofs[id];
            if (!r) break;
            finish('covering', 'ui.insp.covering', 'roof');
            const lining: EntityRef = {kind: 'roof', id, part: 'lining'};
            out.push({...field('lining', 'ui.insp.lining', 'finishes'), type: 'finish', value: r.lining ?? {material: 'paint'}, use: 'ceiling', surface: lining},
                {...field('thickness', 'ui.insp.roofThickness', 'finishes'), type: 'number', value: r.thickness, unit: 'm', min: 0.05, max: 0.8, set: (d, v) => void (d.roofs[id]!.thickness = v)},
                {...field('gutters', 'ui.insp.gutters', 'finishes'), type: 'toggle', value: r.gutters !== false, set: (d, on) => void (d.roofs[id]!.gutters = on)});
            if (r.gutters !== false) out.push({...field('downpipes', 'ui.insp.downpipes', 'finishes'), type: 'toggle', value: r.downpipes === true, set: (d, on) => { if (on) d.roofs[id]!.downpipes = true; else delete d.roofs[id]!.downpipes; }});
            out.push({...field('snowGuards', 'ui.insp.snowGuards', 'finishes'), type: 'choice', row: true, value: r.snowGuards ?? 'none', options: names('ui.insp.snowGuards', ['none', 'lattice', 'tubes']),
                set: (d, v) => { if (v === 'none') delete d.roofs[id]!.snowGuards; else d.roofs[id]!.snowGuards = v as 'lattice'; }});
            coat('fascia', 'ui.insp.fascia', 'fascia');
            // a mansard has a break of its own, and a flat roof no slope
            if (!r.mansard && r.flatTop !== 0) out.push(...footRows(r.foot, () => usualFoot(Math.max(...r.edges.filter(e => e.type !== 'gable').map(e => e.pitch), 10), 0.8), d => d.roofs[id]!, 3));
            break;
        }
        case 'stair': {
            const s = doc.stairs[id];
            if (!s) break;
            if (isFolding(s)) {
                const hatch = (d: HomeDoc) => (d.stairs[id]!.hatch ??= {...hatchOf(d.stairs[id]!)}), part = (p: 'treads' | 'structure' | 'lid' | 'frame', label: string, value: Finish) =>
                    out.push({...field(p, label, 'finishes'), type: 'finish', value, use: 'joinery', surface: {kind: 'stair', id, part: p}});
                // a single one has a button for it
                out.push({...field('out', 'ui.insp.folding.out'), many: true, type: 'toggle', value: isFoldedOut(s), set: (d, on) => foldStair(d.stairs[id]!, on)},
                    {...field('railing', 'ui.insp.folding.handrail'), type: 'choice', value: s.railing, options: names('ui.insp.railing', ['none', 'left', 'right', 'both']), set: (d, v) => void (d.stairs[id]!.railing = v as 'none')},
                    {...field('guard', 'ui.insp.folding.guard'), type: 'toggle', value: s.hatch?.guard === true, set: (d, on) => { if (on) hatch(d).guard = true; else delete hatch(d).guard; }});
                part('treads', 'ui.insp.folding.wood', s.treads);
                part('structure', 'ui.insp.folding.sides', ladderSides(s));
                part('lid', 'ui.insp.folding.lid', hatchLid(s));
                part('frame', 'ui.insp.folding.frame', hatchFrame(s));
                if (s.railing !== 'none' || s.hatch?.guard) coat('railing', 'ui.insp.folding.rail', 'railing', {id: 'railing-finish'});
                break;
            }
            if (s.garden) {
                const at = (d: HomeDoc) => d.stairs[id]!;
                out.push({...field('garden', 'ui.insp.garden.build'), type: 'choice', value: s.garden, options: names('ui.insp.garden', ['block', 'slab', 'riser', 'sleeper']), set: (d, v) => { const g = v as NonNullable<Stair['garden']>; at(d).garden = g; at(d).treads = structuredClone(STEP_FINISH[g].treads); delete at(d).risers; }},
                    {...field('cheeks', 'ui.insp.garden.cheeks'), type: 'toggle', value: s.cheeks === true, set: (d, on) => { if (on) at(d).cheeks = true; else delete at(d).cheeks; }},
                    {...field('railing', 'ui.insp.railing'), type: 'choice', value: s.railing, options: names('ui.insp.railing', ['none', 'left', 'right', 'both']), set: (d, v) => void (at(d).railing = v as Stair['railing'])});
                if (s.railing !== 'none') out.push({...field('railing-kind', 'ui.insp.railingKind'), type: 'choice', value: s.handrail ? 'handrail' : 'bars', options: names('ui.insp.railingKind', ['bars', 'handrail']), set: (d, v) => { if (v === 'handrail') at(d).handrail = true; else delete at(d).handrail; }});
                out.push({...field('treads', 'ui.insp.treads', 'finishes'), type: 'finish', value: s.treads, use: 'outdoor', surface: {kind: 'stair', id, part: 'treads'}});
                if (s.garden !== 'block') out.push({...field('risers', 'ui.insp.garden.fill', 'finishes'), type: 'finish', value: s.risers ?? STEP_FINISH[s.garden].risers, use: 'outdoor', surface: {kind: 'stair', id, part: 'risers'}});
                if (s.cheeks) out.push({...field('structure', 'ui.insp.garden.cheeks', 'finishes'), type: 'finish', value: s.structure ?? CHEEK_FINISH, use: 'outdoor', surface: {kind: 'stair', id, part: 'structure'}});
                break;
            }
            out.push({...field('style', 'ui.insp.stairStyle'), type: 'choice', row: true, value: s.style, options: names('ui.insp.stair', ['closed', 'open', 'solid']), set: (d, v) => void (d.stairs[id]!.style = v as 'closed')},
                {...field('railing', 'ui.insp.railing'), type: 'choice', value: s.railing, options: names('ui.insp.railing', ['none', 'left', 'right', 'both']), set: (d, v) => void (d.stairs[id]!.railing = v as 'none')});
            // a single one has buttons for them beside its form
            const strip = stairStrip(s);
            if (strip) for (const end of ['bottom', 'top'] as const) out.push({...field(`stair-${end}`, `ui.insp.stair.${end}`), many: true, type: 'choice', value: strip[end],
                options: names(`ui.insp.stair.${end}`, ['left', 'straight', 'right']), set: (d, v) => setStairEnd(d, id, end, v as StairEnd)});
            if (s.railing !== 'none') out.push({...field('railing-kind', 'ui.insp.railingKind'), type: 'choice', value: s.handrail ? 'handrail' : 'bars', options: names('ui.insp.railingKind', ['bars', 'handrail']), set: (d, v) => {
                if (v === 'handrail') d.stairs[id]!.handrail = true;
                else delete d.stairs[id]!.handrail;
            }});
            if (s.railing !== 'none' && !s.handrail) out.push(barGap('ui.insp.barGap', s.barGap, stairGaps(doc, s), (d, v) => void (d.stairs[id]!.barGap = v)));
            finish('treads', 'ui.insp.treads', 'floor');
            if (s.style !== 'open') finish('risers', 'ui.insp.risers', 'floor');
            // `railing` is on which side there is one
            if (s.railing !== 'none') coat('railing', 'ui.insp.railing', 'railing', {id: 'railing-finish'});
            break;
        }
        case 'item': {
            const it = doc.items[id], type = it && itemType(it.type);
            if (!it) break;
            const get = (d: HomeDoc) => d.items[id]!, params = type ? resolveParams(type, it.params) : {};
            if (!sideParam(it.type) || it.mirrored) out.push({...field('mirrored', 'ui.insp.mirrored', 'measures'), type: 'toggle', value: it.mirrored === true, set: (d, on) => void (get(d).mirrored = on)});
            // a chimney: how far it ends above the roof is the measure people know; typing it changes its height, the foot stays
            const stack = type?.inRoof ? standsInRoof(doc, stemOf(it)) : null;
            if (stack) {
                const above = Math.round((stack.top - stack.high) * 1e4) / 1e4;
                out.push({...field('aboveRoof', 'ui.insp.aboveRoof', 'measures'), type: 'number', value: above, unit: 'm', min: 0.05, max: 12, set: (d, v) => void (get(d).h = Math.round((get(d).h + v - above) * 1e4) / 1e4)});
            }
            const lit = lightsOf(type, it, it.params);
            if (lit.length) out.push({...field('light', type!.display ? 'ui.insp.screenOn' : 'ui.insp.light', 'measures'), type: 'toggle', value: it.light?.on ?? !type!.device, set: (d, on) => void (get(d).light = {...get(d).light, on})});
            // of other lamps the shade gives the colour; small lights on a tree are bought in one
            if (lit.length && type!.lamp) out.push({...field('light-color', 'ui.insp.lightColor'), type: 'color', value: it.light?.color ?? lit[0]!.color, swatches: SMALL_LIGHTS, set: (d, v) => void (get(d).light = {...get(d).light, on: get(d).light?.on ?? true, color: v})});
            // with pictures of one's own in all frames nothing of the motif is left to choose
            const motif = type?.frames && type.frames(it, params).every((_, i) => it.pictures?.[i]) ? type.onlyMotif ?? [] : [], silent = type?.silent?.(params) ?? [];
            for (const p of type?.params ?? []) {
                // columns and rows are edited in their picture; one look alone is no choice
                if (motif.includes(p.id) || silent.includes(p.id) || p.type === 'grid' || (p.id === LOOK && p.type === 'select' && p.options.length < 2 && !params[LOOK])) continue;
                const missing = p.id === LOOK && lacksLook(type!, params) ? [[String(params[LOOK]), t('ui.insp.look.missing')] as const] : [];
                const row = paramProperty(p, params[p.id] ?? p.default, (d, v) => {
                    const x = get(d), from = resolveParams(type!, x.params), now = reshaped(type!, {w: x.w, d: x.d, h: x.h}, from, {...from, [p.id]: v});
                    resizeItem(x, now.size);
                    x.params = type!.grid ? now.params : {...x.params, [p.id]: v};
                });
                out.push(row.type === 'choice' ? {...row, options: [...row.options, ...missing]} : row);
            }
            for (const s of type?.slots ?? []) if (!motif.includes(s.id) && !(type!.lamp?.slots.includes(s.id) && !lit.length)) finish(s.id, '', 'furniture', tx(s.label));
            break;
        }
        case 'zone': {
            const z = doc.zones[id];
            if (z && z.kind !== 'water' && z.kind !== 'pool') out.push({...field('slope', 'ui.insp.slope'), type: 'toggle', value: z.slope !== undefined && z.lie !== 'level', set: (d, on) => { if (d.zones[id]!.lie === 'level') { setFall(d, id, 0); delete d.zones[id]!.lie; } setSloped(d, id, on); }});
            const hilly = z && hasTerrain(doc) && groundLevel(doc)?.id === z.levelId, ramp = z?.slope && z.lie !== 'level';
            if (z && hilly && !ramp) out.push({...field('lie', 'ui.insp.lie'), type: 'choice', value: liesLevel(z) ? 'level' : 'follow', options: names('ui.insp.lie', ['level', 'follow']), set: (d, v) => setLie(d, id, v as 'level')});
            if (z && hilly && !ramp && liesLevel(z)) out.push(bankRow(field('bank', 'ui.insp.bank'), z.bank, (d, v) => void (d.zones[id]!.bank = v)));
            if (z?.kind === 'paving' && !ramp && (!hilly || liesLevel(z))) out.push({...field('fall', 'ui.insp.fall'), type: 'number', value: z.slope ? Math.round(((z.slope.high - z.height) / slopeFrame(z as typeof z & {slope: NonNullable<typeof z.slope>}).length) * 1000) / 10 : 0, unit: '%', min: 0, max: 10, step: 0.5, set: (d, v) => setFall(d, id, v / 100)});
            finish('', 'ui.insp.surface', 'outdoor');
            if (z && isWater(z)) {
                const b = z.basin, at = (d: HomeDoc) => d.zones[id]!, num = (key: keyof Basin, label: string, value: number, more: {min: number; max: number; step?: number}, set: (d: HomeDoc, v: number) => void): void => void out.push({...field(`basin-${String(key)}`, label), type: 'number', value, unit: 'm', ...more, set});
                if (z.kind === 'pool') {
                    num('depth', 'ui.insp.basin.depth', b?.depth ?? POOL_DEPTH, {min: 0.2, max: 5, step: 0.05}, (d, v) => setBasinPart(at(d), 'depth', v));
                    num('deep', 'ui.insp.basin.deep', b?.deep ?? b?.depth ?? POOL_DEPTH, {min: 0.2, max: 5, step: 0.05}, (d, v) => setBasinPart(at(d), 'deep', v));
                    out.push({...field('basin-entry', 'ui.insp.basin.entry'), type: 'choice', value: b?.entry ?? 'none', options: names('ui.insp.basin.entry', ['none', 'corner', 'full', 'roman', 'ladder']), set: (d, v) => setBasinPart(at(d), 'entry', v === 'none' ? undefined : v as NonNullable<Basin['entry']>)});
                    const places = b?.entry ? entryPlaces(z, b.entry).slice(0, 12) : [], mid = centroid(z.polygon);
                    if (places.length > 1) out.push({...field('basin-at', 'ui.insp.basin.at'), type: 'choice', value: String(entryAt(z)?.index ?? ''), options: places.map((p): Choice => [String(p.index), t(`ui.insp.basin.at.${(Math.round(Math.atan2(p.at.y - mid.y, p.at.x - mid.x) / (Math.PI / 4)) + 8) % 8}`)]), set: (d, v) => setBasinPart(at(d), 'at', Number(v))});
                    out.push({...field('basin-bench', 'ui.insp.basin.bench'), type: 'toggle', value: b?.bench === true, set: (d, on) => setBasinPart(at(d), 'bench', on ? true : undefined)},
                        {...field('basin-cover', 'ui.insp.basin.cover'), type: 'number', value: Math.round((b?.cover ?? 0) * 100), unit: '%', min: 0, max: 100, step: 10, set: (d, v) => setBasinPart(at(d), 'cover', v > 0 ? v / 100 : undefined)});
                    const deck = deckOfPool(doc, id);
                    out.push({...field('surround', 'ui.insp.surround'), type: 'choice', value: deck ? deck.kind === 'deck' ? 'deck' : 'paving' : 'none', options: names('ui.insp.surround', ['none', 'deck', 'paving']), set: (d, v) => void surroundPool(d, id, v === 'none' ? null : v as 'deck')});
                } else {
                    out.push({...field('basin-on', 'ui.insp.basin.shelves'), type: 'toggle', value: b !== undefined, set: (d, on) => setBasin(at(d), on)});
                    (b?.shelves ?? []).forEach((s, i, all) => {
                        const names = ['marsh', 'shallow', 'middle'], name = t(`ui.insp.basin.${all.length === 3 ? names[i] : 'shelf'}`, {n: i + 1});
                        out.push({...field(`shelf-${i}-depth`, 'ui.insp.basin.shelf.depth'), label: t('ui.insp.basin.shelf.depth', {name}), type: 'number', value: s.depth, unit: 'm', min: 0.02, max: 5, step: 0.05, set: (d, v) => void (at(d).basin!.shelves![i]!.depth = v)});
                        if (i < all.length - 1) out.push({...field(`shelf-${i}-width`, 'ui.insp.basin.shelf.width'), label: t('ui.insp.basin.shelf.width', {name}), type: 'number', value: s.width, unit: 'm', min: 0, max: 10, step: 0.05, set: (d, v) => void (at(d).basin!.shelves![i]!.width = v)});
                    });
                }
                if (b) finish('basin', 'ui.insp.basin.lining', 'outdoor');
            }
            if (z?.around) {
                const w = z.around.widths, mid = centroid(z.polygon), n = z.polygon.length;
                out.push({...field('deck-width', 'ui.insp.surround.width'), type: 'number', value: w[0] ?? 0, unit: 'm', min: 0, max: 20, step: 0.1, set: (d, v) => setDeckWidth(d, id, null, v)});
                if (w.length === n && n <= 8) w.forEach((x, i) => { const m = mul(add(z.polygon[i]!, z.polygon[(i + 1) % n]!), 0.5); out.push({...field(`deck-width-${i}`, 'ui.insp.surround.side'), label: t('ui.insp.surround.side', {side: t(`ui.insp.basin.at.${(Math.round(Math.atan2(m.y - mid.y, m.x - mid.x) / (Math.PI / 4)) + 8) % 8}`)}), type: 'number', value: x, unit: 'm', min: 0, max: 20, step: 0.1, set: (d, v) => setDeckWidth(d, id, i, v)}); });
            }
            if (z?.slope) finish('sides', 'ui.insp.sides', 'outdoor');
            if (z && (z.kind === 'flowerbed' || z.kind === 'soil')) out.push({...field('raised', 'ui.insp.raised'), type: 'toggle', value: z.raised === true, set: (d, on) => setRaised(d, id, on)});
            if (z && !z.stepping) {
                out.push({...field('edging', z.raised ? 'ui.insp.edging.raised' : z.kind === 'pool' ? 'ui.insp.edging.pool' : 'ui.insp.edging'), type: 'choice', value: edgingOf(z), options: names('ui.insp.edging', [...(z.raised ? [] : ['none']), 'plain', ...EDGING_STYLES]), set: (d, v) => setEdging(d.zones[id]!, v as Edging)});
                if (z.border) {
                    const rim = (d: HomeDoc) => d.zones[id]!.border!;
                    out.push({...field('edge-width', 'ui.insp.edging.width'), type: 'number', value: z.border.width, unit: 'm', min: 0.01, max: 1, set: (d, v) => void (rim(d).width = v)},
                        {...field('edge-height', 'ui.insp.edging.height'), type: 'number', value: z.border.height, unit: 'm', min: 0, max: 1, set: (d, v) => void (rim(d).height = v)});
                    finish('border', 'ui.insp.edging', 'outdoor');
                }
            }
            if (z?.shape?.kind === 'path') out.push({...field('path-ends', 'ui.insp.path.round'), type: 'toggle', value: z.shape.ends === 'round', set: (d, on) => { const x = d.zones[id]!; if (x.shape?.kind !== 'path') return; const {ends: _, ...shape} = x.shape; putShape(x, {...shape, ...(on ? {ends: 'round'} : {})}); }},
                {...field('stepping', 'ui.insp.stepping'), type: 'toggle', value: z.stepping !== undefined, set: (d, on) => { const x = d.zones[id]!; if (on) { x.stepping = {size: PATH.slab, step: PATH.step}; delete x.border; delete x.edging; } else delete x.stepping; }});
            if (z?.stepping) out.push({...field('step-size', 'ui.insp.stepping.size'), type: 'number', value: z.stepping.size, unit: 'm', min: 0.15, max: 1.5, set: (d, v) => void (d.zones[id]!.stepping!.size = v)},
                {...field('step-every', 'ui.insp.stepping.step'), type: 'number', value: z.stepping.step, unit: 'm', min: 0.2, max: 2, set: (d, v) => void (d.zones[id]!.stepping!.step = v)},
                {...field('step-round', 'ui.insp.stepping.round'), type: 'toggle', value: z.stepping.round === true, set: (d, on) => { const x = d.zones[id]!.stepping!; if (on) x.round = true; else delete x.round; }});
            if (z && isPlantable(z)) {
                const shares = sharesOf(z.planting), groups = bedPlantsOf(doc, id), at = (d: HomeDoc) => d.zones[id]!, mix = shares.length ? mixOfPlanting(z.planting) ?? 'own' : 'none';
                out.push({...field('planting', 'ui.insp.planting'), type: 'choice', value: mix, options: [['none', t('ui.insp.planting.none')], ...MIXES.map((m): Choice => [m.id, tx(m.name)]), ...(mix === 'own' ? [['own', t('ui.insp.planting.own')] as const] : [])], set: (d, v) => setMix(at(d), v)});
                shares.forEach((p, i) => out.push({...field(`plant-${p.species}`, 'ui.insp.planting'), label: `${tx(p.kind.name)}, ${groups[i]?.count ?? 0}`, type: 'number', value: Math.round(p.share * 100), unit: '%', min: 0, max: 100, step: 5, set: (d, v) => setShare(at(d), p.species, v / 100)}));
                out.push({...field('plant-add', 'ui.insp.planting.add'), type: 'choice', value: '', options: [['', '…'], ...SPECIES.filter(s => s.perM2 && !shares.some(p => p.species === s.id)).map((s): Choice => [s.id, tx(s.name)]).toSorted((p, q) => p[1].localeCompare(q[1]))], set: (d, v) => addToBed(at(d), v)});
            }
            break;
        }
        case 'dormer': {
            const x = doc.dormers[id];
            if (!x) break;
            const get = (d: HomeDoc) => d.dormers[id]!;
            out.push({...field('kind', 'ui.insp.type'), type: 'choice', value: x.kind, options: names('ui.insp.dormer', ['gable', 'shed', 'flat', 'hip', 'cut']), set: (d, v) => {
                if (v === 'cut' || x.kind === 'cut') return void setDormerKind(d, id, v as Dormer['kind']);
                const y = get(d), upright = (k: string) => k === 'gable' || k === 'hip';
                // the pitch of a gable on a lean-to roof would never meet the slope
                if (!(upright(y.kind) && upright(v))) y.pitch = dormerPitch(v as Dormer['kind'], d.roofs[y.roofId]?.edges[y.edge]?.pitch ?? 38);
                y.kind = v as Dormer['kind'];
            }});
            const wins = dormerWindows(x), face = dormerFace(doc, id);
            out.push({...field('window-count', 'ui.insp.dormer.count'), type: 'number', value: wins.length, unit: '', min: 0, max: MOST_WINDOWS, step: 1, count: true, set: (d, v) => setWindowCount(get(d), v)});
            const all: EntityRef = {kind: 'dormer', id, part: 'frame:*'}, worn = wins.length ? finishAt(doc, all) : null;
            if (worn) out.push({...field('frame', wins.length > 1 ? 'ui.insp.dormer.frames' : 'ui.insp.frame', 'finishes'), anywhere: true, type: 'finish', value: worn, use: 'joinery', surface: all, offers: 'window'});
            wins.forEach((win, i) => out.push(...dormerWindowRows(doc, id, win, i, face, x.width)));
            out.push({...field('cheeks', 'ui.insp.dormer.cheeks', 'finishes'), type: 'finish', value: x.cheeks ?? DEFAULTS.wallOutside, use: 'facade', surface: {kind: 'dormer', id, part: 'cheeks'}});
            if (x.kind === 'cut') break;
            coat('fascia', 'ui.insp.fascia', 'fascia');
            out.push({...field('overhang', 'ui.insp.overhang'), type: 'number', value: x.overhang ?? 0.12, unit: 'm', min: 0, max: 2, set: (d, v) => void (get(d).overhang = v)},
                {...field('overhang-gable', 'ui.insp.overhangGable'), type: 'number', value: x.overhangGable ?? 0.15, unit: 'm', min: 0, max: 2, set: (d, v) => void (get(d).overhangGable = v)});
            if (x.kind === 'gable' || x.kind === 'hip') out.push(...footRows(x.foot, () => usualFoot(x.pitch, Math.round(x.width * 25) / 100), get, x.width * 0.4));
            break;
        }
        case 'roofWindow': {
            const x = doc.roofWindows[id];
            if (!x) break;
            const get = (d: HomeDoc) => d.roofWindows[id]!, hatch = x.type === 'hatch';
            out.push({...field('type', 'ui.insp.type'), type: 'choice', value: x.type ?? 'window', options: [['window', t('ui.kind.roofwindow')], ['hatch', t('ui.kind.roofhatch')]], set: (d, v) => {
                if (v === 'hatch') get(d).type = 'hatch';
                else { delete get(d).type; delete get(d).hinge; }
            }}, {...field('open', 'ui.insp.open'), type: 'number', value: Math.round((x.open ?? 0) * 100), unit: '%', min: 0, max: 100, step: 5, set: (d, v) => void (get(d).open = v / 100)});
            if (hatch) out.push({...field('hinge', 'ui.insp.roofwindow.hinge'), type: 'choice', row: true, value: x.hinge ?? 'top', options: names('ui.insp.roofwindow.hinge', ['left', 'top', 'right']), set: (d, v) => {
                if (v === 'top') delete get(d).hinge;
                else get(d).hinge = v as 'left';
            }});
            out.push({...field('reveal', 'ui.insp.roofwindow.reveal'), type: 'choice', value: x.reveal ?? 'plumb', options: names('ui.insp.roofwindow.reveal', ['square', 'flared', 'plumb']), set: (d, v) => {
                if (v === 'plumb') delete get(d).reveal;
                else get(d).reveal = v as 'square';
            }});
            coat('frame', 'ui.insp.frame', 'roof-window', {anywhere: true});
            out.push(...shutterLook(x.shutter, d => d.roofWindows[id]!));
            break;
        }
        case 'line': {
            const l = doc.lines[id];
            if (!l || l.kind === 'radio') break;
            const sorts = LINE_SPECS.filter(s => s.medium === l.medium && s.kind !== 'radio'), {diameters, finish: worn} = lineSpec(l), mm = (d: number): string => `${(r4(d) * 1000).toLocaleString(language(), {maximumFractionDigits: 1})} mm`;
            if (sorts.length > 1) out.push({...field('kind', 'ui.insp.line.kind'), type: 'choice', value: l.kind, options: sorts.map(s => [s.kind, tx(s.name)]), set: (d, v) => {
                const x = d.lines[id]!;
                x.kind = v as typeof l.kind;
                // another kind comes in sizes of its own
                x.diameter = lineSpec(x).diameters[0]!;
                delete x.color;
                if (v !== 'drip') delete x.spacing;
            }});
            if (l.medium === 'heat') out.push({...field('role', 'ui.insp.line.role'), type: 'choice', row: true, value: l.role ?? 'none', options: names('ui.insp.line.role', ['flow', 'return', 'none']), set: (d, v) => {
                if (v === 'none') delete d.lines[id]!.role;
                else d.lines[id]!.role = v as 'flow';
            }});
            const laid = laidOf(doc, l);
            if (laid) out.push({...field('laid', 'ui.insp.line.laid'), type: 'choice', row: true, value: laid, options: [['on', t('tool.line.on')], ['in', t('tool.line.in')]], set: (d, v) => setLaid(d, id, v as Laid)});
            if (diameters.length > 1) out.push({...field('size', 'ui.insp.line.size'), type: 'choice', row: diameters.length < 4, value: String(l.diameter),
                options: (diameters.includes(l.diameter) ? [...diameters] : [...diameters, l.diameter]).toSorted((p, q) => p - q).map(v => [String(v), mm(v)]), set: (d, v) => void (d.lines[id]!.diameter = Number(v))});
            out.push({...field('diameter', 'ui.insp.line.diameter'), type: 'number', value: l.diameter, unit: 'm', min: 0.002, max: 0.5, step: 0.001, decimals: 4, set: (d, v) => void (d.lines[id]!.diameter = r4(v))});
            if (l.kind === 'drip') out.push({...field('spacing', 'ui.insp.line.spacing'), type: 'number', value: l.spacing ?? DRIP_SPACING, unit: 'm', min: 0.05, max: 2, step: 0.05, set: (d, v) => void (d.lines[id]!.spacing = r4(v))});
            out.push({...field('color', 'ui.insp.line.color', 'finishes'), type: 'color', value: l.color ?? worn?.color ?? COPPER_LOOK, swatches: LINE_COLORS, set: (d, v) => void (d.lines[id]!.color = v)});
            break;
        }
        case 'barrier': {
            const b = doc.barriers[id];
            if (!b) break;
            const styles = BARRIER_STYLES[b.kind], bars = barsOf(b);
            out.push({...field('kind', 'ui.insp.type'), type: 'choice', value: b.kind, options: names('ui.kind', ['fence', 'hedge', 'railing', 'glass', 'wall']), set: (d, v) => {
                // another kind starts as a new one of that kind would: its look and its material do not carry over
                const x = d.barriers[id]!, to = BARRIER_DEFAULTS[v as typeof b.kind];
                x.kind = v as typeof b.kind;
                setHedgeSpecies(x, '');
                x.style = to.style;
                x.finish = {...to.finish};
                delete x.barGap; delete x.cap; delete x.capFinish; delete x.batter; delete x.top; delete x.thickness;
                if (v === 'wall') { delete x.finish; x.height = to.height; }
                if (v === 'hedge') setHedgeSpecies(x, NEW_HEDGE);
            }});
            const grown = hedgeSpecies(b), at = (d: HomeDoc) => d.barriers[id]!;
            if (b.kind === 'hedge') {
                out.push({...field('species', 'ui.insp.hedge.species'), type: 'choice', value: grown.length ? b.species! : '', options: [['', t('ui.insp.hedge.none')], ...HEDGE_SPECIES.map((s): Choice => [s.id, tx(s.name)]).toSorted((p, q) => p[1].localeCompare(q[1])), [MIXED_HEDGE, t('ui.insp.hedge.mixed')]], set: (d, v) => {
                    setHedgeSpecies(at(d), v);
                    if (!v) Object.assign(at(d), structuredClone({style: BARRIER_DEFAULTS.hedge.style, finish: BARRIER_DEFAULTS.hedge.finish}));
                }});
                if (grown.length) {
                    const length = hedgeLength(b);
                    if (b.species !== MIXED_HEDGE) out.push({...field('cut', 'ui.insp.hedge.cut'), type: 'choice', value: hedgeCut(b), options: names('ui.insp.hedge.cut', ['box', 'trapeze', 'round', 'waves', 'loose']), set: (d, v) => { if (v === 'box') delete at(d).cut; else at(d).cut = v as 'round'; }});
                    out.push({...field('thickness', 'ui.insp.hedge.thickness'), type: 'number', value: hedgeThickness(b), unit: 'm', min: 0.1, max: 5, step: 0.05, set: (d, v) => void (at(d).thickness = v)},
                        {...field('plants', 'ui.insp.hedge.plants'), type: 'number', value: hedgePlants(b), unit: '', min: 1, max: 9999, step: 1, count: true, set: (d, v) => void (at(d).perMetre = Math.max(1, v) / Math.max(0.01, length))},
                        {...field('per-metre', 'ui.insp.hedge.perMetre'), type: 'number', value: Math.round(hedgePerMetre(b) * 100) / 100, unit: '', min: 0.2, max: 20, step: 0.5, decimals: 2, set: (d, v) => void (at(d).perMetre = v)});
                }
            }
            if (styles.length > 1 && !grown.length) out.push({...field('style', 'ui.insp.style'), type: 'choice', value: b.style ?? styles[0]!.id, options: styles.map(s => [s.id, tx(s.name)]), set: (d, v) => {
                at(d).style = v;
                // a dry wall is thicker than concrete blocks, and its stone is another: what nobody chose is the usual again
                if (b.kind === 'wall') { delete at(d).finish; delete at(d).thickness; delete at(d).batter; if (at(d).cap !== 'wood') { delete at(d).cap; delete at(d).capFinish; } }
            }});
            if (b.kind === 'wall') {
                out.push({...field('thickness', 'ui.insp.wall.thickness'), type: 'number', value: wallThickness(b), unit: 'm', min: 0.06, max: 2, step: 0.01, set: (d, v) => void (at(d).thickness = v)},
                    {...field('batter', 'ui.insp.wall.batter'), type: 'number', value: Math.round(wallBatter(b) * 1000) / 10, unit: '%', min: 0, max: 30, step: 1, set: (d, v) => void (at(d).batter = v / 100)},
                    {...field('top', 'ui.insp.wall.top'), type: 'choice', value: b.top ?? 'follow', options: names('ui.insp.wall.top', ['follow', 'level', 'steps']), set: (d, v) => { if (v === 'follow') delete at(d).top; else at(d).top = v as 'level'; }},
                    {...field('cap', 'ui.insp.wall.cap'), type: 'choice', value: wallCap(b), options: names('ui.insp.wall.cap', ['none', 'rough', 'stone', 'brick', 'wood']), set: (d, v) => { at(d).cap = v as 'none'; delete at(d).capFinish; }});
            }
            if (bars) out.push(barGap(bars === 'pickets' ? 'ui.insp.barGap.pickets' : 'ui.insp.barGap', b.barGap, barrierGaps(b), (d, v) => void (d.barriers[id]!.barGap = v)));
            if (b.follows || onLevel(doc.zones, b.levelId).some(z => z.slope)) out.push({...field('follows', 'ui.insp.follows'), type: 'toggle', value: b.follows === true, set: (d, on) => { if (on) d.barriers[id]!.follows = true; else delete d.barriers[id]!.follows; }});
            out.push({...field('finish', 'ui.insp.material', 'finishes'), type: 'finish', value: b.finish ?? (grown.length ? {material: 'foliage', color: grown[0]!.leaf} : b.kind === 'wall' ? WALL_FINISH[wallStyle(b)] : BARRIER_DEFAULTS[b.kind].finish), use: 'outdoor', surface: {kind: 'barrier', id}});
            if (b.kind === 'wall' && (wallCap(b) === 'stone' || wallCap(b) === 'wood')) out.push({...field('cap-finish', 'ui.insp.wall.capFinish', 'finishes'), type: 'finish', value: b.capFinish ?? capFinishOf(b), use: 'outdoor', surface: {kind: 'barrier', id, part: 'cap'}});
            break;
        }
        case 'spot': case 'landline': {
            const x = ref.kind === 'spot' ? doc.spots[id] : doc.landlines[id];
            if (!x) break;
            const l = ref.kind === 'landline' ? doc.landlines[id] : undefined;
            if (l?.closed && isContour(l)) {
                out.push({...field('level', 'ui.insp.level'), type: 'toggle', value: l.level === true, set: (d, on) => { if (on) d.landlines[id]!.level = true; else delete d.landlines[id]!.level; }});
                if (l.level) out.push(bankRow(field('bank', 'ui.insp.bank'), l.bank, (d, v) => void (d.landlines[id]!.bank = v)));
            }
            out.push({...field('from', 'ui.insp.height.from'), type: 'choice', row: true, value: x.from, options: names('ui.insp.height.from', x.from === 'scan' ? ['measured', 'scan', 'estimated'] : ['measured', 'estimated']), set: (d, v) => void ((ref.kind === 'spot' ? d.spots[id] : d.landlines[id])!.from = v as typeof x.from)});
            break;
        }
        case 'underlay': {
            const u = doc.underlays[id];
            if (!u) break;
            const flag = (key: 'locked' | 'hidden' | 'in3d') => (d: HomeDoc, on: boolean): void => { if (on) d.underlays[id]![key] = true; else delete d.underlays[id]![key]; };
            out.push({...field('opacity', 'ui.insp.opacity'), type: 'number', value: Math.round(u.opacity * 100), unit: '%', min: 5, max: 100, step: 5, set: (d, v) => void (d.underlays[id]!.opacity = v / 100)},
                {...field('visible', 'ui.insp.visible'), type: 'toggle', value: !u.hidden, set: (d, on) => flag('hidden')(d, !on)},
                {...field('in3d', 'ui.insp.in3d'), type: 'toggle', value: u.in3d === true, set: flag('in3d')}, {...field('locked', 'ui.insp.locked', 'measures'), type: 'toggle', value: u.locked === true, set: flag('locked')});
            break;
        }
    }
    return out;
}
/** How one gets on or off a stair that fills a rectangle; it stays where it is. */
export function setStairEnd(d: HomeDoc, id: string, end: 'bottom' | 'top', to: StairEnd): void {
    const stair = d.stairs[id], strip = stair && stairStrip(stair);
    if (strip) Object.assign(stair, stripStair(turnEnds(strip, {[end]: to})));
}
/** The clear gap between bars: as wide as it is as long as nobody has said how wide it may be, then that. */
const barGap = (label: string, wanted: number | undefined, real: GapRange | null, set: NumberProperty['set']): NumberProperty =>
    ({...field('bar-gap', label), type: 'number', value: wanted ?? Math.round((real?.[1] ?? 0) * 1e3) / 1e3, unit: 'm', min: BAR_GAP.min, max: BAR_GAP.max, step: 0.01, decimals: 3, set});
/** how far a bank goes out for each metre it falls */
const EDGING_STYLES: readonly Edging[] = ['kerb', 'steel', 'setts', 'clinker', 'sleepers', 'boards', 'stones', 'gabion'];
const bankRow = (at: ReturnType<typeof field>, bank: number | undefined, set: NumberProperty['set']): NumberProperty => ({...at, type: 'number', value: bank ?? BANK, unit: '', min: 0.2, max: 20, step: 0.5, decimals: 2, set});
/** The flatter lower end of slopes: on or off, how wide, how steep. */
function footRows(foot: RoofFoot | undefined, usual: () => RoofFoot, get: (d: HomeDoc) => {foot?: RoofFoot}, most: number): Property[] {
    const rows: Property[] = [{...field('foot', 'ui.insp.foot'), type: 'toggle', value: foot !== undefined, set: (d, on) => { if (on) get(d).foot = usual(); else delete get(d).foot; }}];
    if (foot) rows.push({...field('foot-width', 'ui.insp.foot.width'), type: 'number', value: foot.width, unit: 'm', min: 0.05, max: most, set: (d, v) => { const f = get(d).foot; if (f) f.width = v; }},
        {...field('foot-pitch', 'ui.insp.foot.pitch'), type: 'number', value: foot.pitch, unit: '°', min: 1, max: 80, step: 1, set: (d, v) => { const f = get(d).foot; if (f) f.pitch = v; }});
    return rows;
}
/** One window of a dormer. The first keeps the plain names; the others carry their number, in the ids and in what several dormers are asked together. */
function dormerWindowRows(doc: HomeDoc, id: string, win: DormerWindow, i: number, face: DormerFace | null, front: number): Property[] {
    const get = (d: HomeDoc): DormerWindow => dormerWindows(d.dormers[id]!)[i]!, place = face?.places[i], wish = place?.wish ?? {at: win.at ?? 0, sill: win.sill ?? 0}, r4 = (v: number) => Math.round(v * 1e4) / 1e4;
    const rows: Property[] = [
        {...field('window-door', 'ui.insp.dormer.door'), type: 'toggle', value: win.door === true, set: (d, on) => setDormerDoor(d, id, on, i)},
        {...field('window-at', 'ui.insp.dormer.at'), type: 'number', value: r4(wish.at), unit: 'm', set: (d, v) => void (get(d).at = v)},
        {...field('window-width', 'ui.insp.window.width'), type: 'number', value: win.width, unit: 'm', min: 0.3, max: front, set: (d, v) => void (get(d).width = v)},
        {...field('window-height', 'ui.insp.window.height'), type: 'number', value: win.height, unit: 'm', min: 0.3, set: (d, v) => void (get(d).height = v)},
        {...field('window-sill', 'ui.insp.dormer.sill'), type: 'number', value: r4(wish.sill), unit: 'm', set: (d, v) => void (get(d).sill = v)},
        {...field('window-sashes', 'ui.insp.sashes'), type: 'number', value: win.sashes, unit: '', min: 1, max: 6, step: 1, count: true, set: (d, v) => void (get(d).sashes = Math.round(v))},
        ...panes(win.panes, get),
        ...shutterRows(win.shutter, get, {hinged: face !== null && shuttersFit(face, i), single: false, most: heartRoom(place)}),
        ...shutterLook(win.shutter, get, doc, {kind: 'dormer', id, part: `shutter${windowSuffix(win)}`}),
    ];
    return i === 0 ? rows : rows.map(p => ({...p, id: `${p.id}-${i + 1}`, label: `${t('ui.insp.dormer.window', {n: i + 1})}: ${p.label}`}));
}
type Shaded = (d: HomeDoc) => {shutter?: Shutter};
/**
 * What is before a window and how it is made. `hinged` false: there is no room for open leaves beside it; `single` false: always a pair;
 * `most`: as high as a heart can be there.
 */
function shutterRows(s: Shutter | undefined, get: Shaded, o: {hinged?: boolean; single?: boolean; most?: number | undefined}): Property[] {
    const kinds = ['none', 'roller', 'venetian', 'awning', ...(o.hinged === false && s?.kind !== 'hinged' ? [] : ['hinged'])];
    const rows: Property[] = [{...field('shutter-kind', 'ui.insp.shutter'), type: 'choice', value: s?.kind ?? 'none', options: names('ui.insp.shutter', kinds), set: (d, v) => {
        if (v === 'none') delete get(d).shutter;
        else get(d).shutter = asShutter(get(d).shutter, v as Shutter['kind']);
    }}];
    if (!s) return rows;
    const change = (f: (x: Shutter) => void) => (d: HomeDoc): void => { const x = get(d).shutter; if (x) f(x); };
    if (s.kind === 'hinged') {
        rows.push({...field('shutter-style', 'ui.insp.shutter.style'), type: 'choice', value: s.style ?? 'panel', options: names('ui.insp.shutter.style', SHUTTER_STYLES), set: (d, v) => change(x => { x.style = v as ShutterStyle; })(d)});
        if (s.style === 'heart') rows.push({...field('shutter-heart', 'ui.insp.shutter.heart'), type: 'number', value: s.heart ?? HEART, unit: 'm', min: LEAST_HEART, ...(o.most === undefined ? {} : {max: Math.max(LEAST_HEART, Math.floor(o.most * 1000) / 1000)}), step: 0.01,
            set: (d, v) => change(x => { x.heart = v; })(d)});
        if (o.single !== false) rows.push({...field('shutter-leaves', 'ui.insp.shutter.leaves'), type: 'choice', row: true, value: String(s.leaves ?? 2), options: names('ui.insp.shutter.leaves', ['2', '1']), set: (d, v) => change(x => { if (v === '1') x.leaves = 1; else delete x.leaves; })(d)});
    }
    rows.push({id: 'shutter', label: t('ui.insp.shutter.closed', {what: t(`ui.insp.shutter.${s.kind}`)}), group: 'options', type: 'number', value: Math.round((s.closed ?? 0) * 100), unit: '%', min: 0, max: 100, step: 10, set: (d, v) => change(x => { x.closed = v / 100; })(d)});
    return rows;
}
/** What it wears: slats and cloth a colour, wooden leaves whatever joinery does. */
function shutterLook(s: Shutter | undefined, get: Shaded, doc?: HomeDoc, surface?: EntityRef): Property[] {
    if (!s) return [];
    const row = field('shutter-color', `ui.insp.shutter.${s.kind}`, 'finishes');
    if (s.kind !== 'hinged') return [{...row, type: 'color', value: shutterColor(s), swatches: shutterColors(s.kind), set: (d, v) => { const x = get(d).shutter; if (x) x.color = v; }}];
    const value = doc && surface ? finishAt(doc, surface) : null;
    return value ? [{...row, type: 'finish', value, use: 'joinery', surface: surface!, offers: 'shutter'}] : [];
}
/** Glazing bars, as the panes they make in each sash. */
function panes(now: [number, number] | undefined, get: (d: HomeDoc) => {panes?: [number, number]}, usual: [number, number] = [1, 1]): Property[] {
    const put = (i: 0 | 1) => (d: HomeDoc, v: number): void => {
        const x = get(d), next: [number, number] = [...(x.panes ?? usual)];
        next[i] = Math.round(v);
        if (next[0] !== usual[0] || next[1] !== usual[1]) x.panes = next;
        else delete x.panes;
    };
    const count = {type: 'number', unit: '', min: 1, max: 8, step: 1, count: true, many: true} as const;
    return [{...field('panes-x', 'ui.insp.panes.x'), ...count, value: now?.[0] ?? 1, set: put(0)}, {...field('panes-y', 'ui.insp.panes.y'), ...count, value: now?.[1] ?? 1, set: put(1)}];
}
function paramProperty(p: ParamSpec, value: Value, set: (d: HomeDoc, v: Value) => void): Property {
    const base = {id: p.id, label: tx(p.label), group: 'options' as const, set};
    if (p.type === 'number') return {...base, type: 'number', value: Number(value), unit: p.unit ?? '', min: p.min, max: p.max, step: p.step, count: !p.unit && Number.isInteger(p.step) && p.max - p.min <= 60, share: !p.unit && p.max - p.min <= 1};
    if (p.type === 'boolean') return {...base, type: 'toggle', value: value === true};
    return {...base, type: 'choice', value: String(value), options: p.options.map(o => [o.value, tx(o.label)])};
}

// ---------------------------------------------------------------- several things

/** One row for several things. `of`: those that have the property; the others are left alone. */
export interface Shared {
    /** like the property of the first one: type, name, unit; its value counts only when `same` */
    like: Property;
    of: Property[];
    /** they agree: `like.value` may be shown */
    same: boolean;
    /** how many things the row could have been about: "3 von 5" */
    total: number;
    /** a finish: what they agree on */
    finish?: SharedFinish;
}
export interface SharedGroup {
    /** what is counted in the heading: 'wall', 'door', 'window', 'item'…; null: various kinds together */
    kind: string | null;
    total: number;
    rows: Shared[];
}

/** One thing's own property as a row. */
export const aloneRow = (p: Property): Shared => ({like: p, of: [p], total: 1, same: true, ...(p.type === 'finish' ? {finish: {finish: p.value, differs: new Set<string>()}} : {})});

const kindOf = (doc: HomeDoc, r: EntityRef): string => (r.kind === 'opening' ? doc.openings[r.id]?.kind ?? 'opening' : r.kind);
/** the same question: asked with the same words, in the same unit */
const keyOf = (p: Property): string => `${p.type} ${p.id} ${p.label} ${p.type === 'number' ? p.unit : ''}`;
const alike = (a: Property, b: Property): boolean => a.type === 'number' ? Math.abs(a.value - (b as NumberProperty).value) < 1e-6 : a.type === 'color' ? a.value.toLowerCase() === (b as ColorProperty).value.toLowerCase() : a.value === b.value;

function rowsOf(things: readonly Property[][]): Shared[] {
    const found = new Map<string, Property[]>();
    for (const list of things) for (const p of list) {
        const key = keyOf(p), all = found.get(key);
        if (all) all.push(p);
        else found.set(key, [p]);
    }
    const out: Shared[] = [];
    for (const of of found.values()) {
        let like = of[0]!;
        if (of.length < 2) continue;
        if (like.type === 'number') {
            // the field takes what any of them can take; each keeps to its own limits
            const all = of as NumberProperty[], some = (k: 'min' | 'max') => all.map(p => p[k]);
            const min = some('min').includes(undefined) ? undefined : Math.min(...some('min') as number[]), max = some('max').includes(undefined) ? undefined : Math.max(...some('max') as number[]);
            like = {...like, min, max};
        } else if (like.type === 'choice') {
            const all = of as ChoiceProperty[], options = like.options.filter(([v]) => all.every(p => p.options.some(o => o[0] === v)));
            if (options.length < 2) continue;
            like = {...like, options};
        }
        const finish = like.type === 'finish' ? sharedFinish((of as FinishProperty[]).map(p => p.value)) : undefined;
        out.push({like, of, total: things.length, same: finish ? finish.differs.size === 0 : of.every(p => alike(p, like)), ...(finish ? {finish} : {})});
    }
    return out;
}

/**
 * What at least two of the selected things have in common. First what means the same for all kinds, then kind by kind; of kinds that are
 * there only once, what they share among each other.
 */
export function sharedProperties(doc: HomeDoc, sel: readonly EntityRef[]): SharedGroup[] {
    const kinds = new Map<string, Property[][]>(), anywhere: Property[][] = [];
    for (const r of sel) {
        const list = propertiesOf(doc, r), kind = kindOf(doc, r), own = kinds.get(kind) ?? [];
        kinds.set(kind, own);
        own.push(list);
        anywhere.push(list.filter(p => p.anywhere));
    }
    // of one kind alone it is a property like any other
    const mixed = kinds.size > 1, mine = (list: Property[]) => (mixed ? list.filter(p => !p.anywhere) : list);
    const groups: SharedGroup[] = mixed ? [{kind: null, total: sel.length, rows: rowsOf(anywhere)}] : [];
    const single: Property[][] = [];
    for (const [kind, things] of kinds) {
        if (things.length > 1) groups.push({kind, total: things.length, rows: rowsOf(things.map(mine))});
        else single.push(mine(things[0]!));
    }
    // "type" of a stair and of a door are not one question even when they are asked with the same word: only what is measured or switched
    if (single.length > 1) groups.push({kind: null, total: single.length, rows: rowsOf(single.map(list => list.filter(p => p.type === 'number' || p.type === 'toggle')))});
    return groups.filter(g => g.rows.length > 0);
}

/** Sets it for all that have it, each within its own limits. */
export function setShared(d: HomeDoc, row: Shared, value: Value): void {
    for (const p of row.of) {
        if (p.type === 'number') p.set(d, Math.min(p.max ?? Infinity, Math.max(p.min ?? -Infinity, Number(value))));
        else if (p.type !== 'finish') (p.set as (d: HomeDoc, v: Value) => void)(d, value);
    }
}
/** How many of them could not take the number that was given. */
export function shortOf(doc: HomeDoc, sel: readonly EntityRef[], row: Shared, value: number): number {
    const key = keyOf(row.like), now = sel.flatMap(r => propertiesOf(doc, r)).filter(p => keyOf(p) === key);
    // a full turn is no turn
    if (row.like.id === 'rotation') return 0;
    return now.filter(p => p.type === 'number' && Math.abs(p.value - value) > 5e-4).length;
}
