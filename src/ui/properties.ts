// What can be edited about a thing, said once: the inspector reads it for one thing and for several, so whatever is added here is offered in
// both. With several things a row stands for all that have it: it shows a value only when they agree, and what is chosen goes to each of them.
// Sizes and options are asked for kind by kind, because the height of a wall and that of a cupboard are not one decision; what means the same
// everywhere (`anywhere`) is one row for all of them.
import {itemType, lacksLook, lightsOf, reshaped, resolveParams} from '../catalog/index.ts';
import {CANDLE_LIGHT, LOOK} from '../catalog/types.ts';
import type {ParamSpec, Text} from '../catalog/types.ts';
import {BARRIER_STYLES, barrierGaps, barsOf} from '../build/barriers.ts';
import {hatchFrame, hatchLid, ladderSides} from '../build/folding-stair.ts';
import {stairGaps} from '../build/stairs.ts';
import {foldStair, hatchOf, isFoldedOut, isFolding} from '../geom/folding-stair.ts';
import {BAR_GAP, type GapRange} from '../geom/bars.ts';
import {openingSpecs, sashesOf} from '../geom/openings.ts';
import {stemOf} from '../catalog/on-roofs.ts';
import {standsInRoof} from '../geom/on-roof.ts';
import {BARRIER_DEFAULTS} from '../geom/outside.ts';
import {MOST_WINDOWS, dormerPlaces, dormerWindows} from '../geom/dormer-windows.ts';
import {dormerPitch} from '../geom/roof.ts';
import {countsAsLiving, floorsOver, isBelowStorey} from '../geom/rooms.ts';
import {needsShaft} from '../geom/shafts.ts';
import {stairStrip, stripStair, turnEnds, type StairEnd} from '../geom/stairs.ts';
import {t, tx} from '../i18n/index.ts';
import {shutterColors} from '../materials/offers.ts';
import type {OfferSet} from '../materials/offers.ts';
import type {MaterialUse} from '../materials/types.ts';
import {finishAt, ownMeasuresOf, resizeItem, setOpeningType, setSloped, setWindowCount, sharedFinish, sideParam, usualFoot} from '../model/commands/index.ts';
import type {SharedFinish} from '../model/commands/index.ts';
import {openingSet, shutterColor} from '../model/coats.ts';
import {onLevel} from '../model/doc.ts';
import type {Dormer, DormerWindow, EntityRef, Finish, HomeDoc, OpeningType, RoofFoot, Shutter} from '../model/types.ts';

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

export const DOORS: readonly OpeningType[] = ['door', 'door-front', 'door-double', 'door-sliding', 'door-glass', 'door-garage', 'passage'];
export const WINDOWS: readonly OpeningType[] = ['window', 'window-fixed', 'window-round', 'terrace', 'terrace-sliding'];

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
    const slats = (s: Shutter | undefined, get: (d: HomeDoc) => {shutter?: Shutter}): void => {
        if (s) out.push({...field('shutter-color', `ui.insp.shutter.${s.kind}`, 'finishes'), type: 'color', value: shutterColor(s), swatches: shutterColors(s.kind), set: (d, v) => { const x = get(d).shutter; if (x) x.color = v; }});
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
            const get = (d: HomeDoc) => d.openings[id]!, spec = openingSpecs[o.type], kind = o.shutter?.kind ?? 'none';
            out.push({...field('type', 'ui.insp.type'), type: 'choice', value: o.type, options: [...DOORS, ...WINDOWS].map(x => [x, tx(openingSpecs[x].name)]), set: (d, v) => setOpeningType(d, id, v as OpeningType)});
            if (spec.sashRange[1] > spec.sashRange[0]) out.push({...field('sashes', 'ui.insp.sashes'), type: 'number', value: sashesOf(o), unit: '', min: spec.sashRange[0], max: spec.sashRange[1], step: 1, count: true,
                set: (d, v) => void (get(d).sashes = Math.round(v))});
            if (spec.sashes > 0) out.push({...field('open', 'ui.insp.open'), type: 'number', value: Math.round((o.open ?? 0) * 100), unit: '%', min: 0, max: 100, step: 5, set: (d, v) => void (get(d).open = v / 100)});
            if (spec.shutter) {
                out.push({...field('shutter-kind', 'ui.insp.shutter'), type: 'choice', value: kind, options: names('ui.insp.shutter', ['none', 'roller', 'venetian', 'awning']), set: (d, v) => {
                    if (v === 'none') delete get(d).shutter;
                    else get(d).shutter = {...get(d).shutter, kind: v as 'roller'};
                }});
                if (o.shutter) out.push({id: 'shutter', label: t('ui.insp.shutter.closed', {what: t(`ui.insp.shutter.${kind}`)}), group: 'options', type: 'number', value: Math.round((o.shutter.closed ?? 0) * 100), unit: '%', min: 0, max: 100, step: 10,
                    set: (d, v) => { const s = get(d).shutter; if (s) s.closed = v / 100; }});
            }
            if (spec.boards) out.push({...field('boards', 'ui.insp.boards'), type: 'toggle', value: o.boards !== false, set: (d, on) => void (get(d).boards = on)});
            if (needsShaft(doc, o)) out.push({...field('shaft', 'ui.insp.shaft'), type: 'toggle', value: o.shaft !== false, set: (d, on) => { if (on) delete get(d).shaft; else get(d).shaft = false; }});
            if (spec.kind === 'window') out.push(...panes(o.panes, d => get(d)));
            if (o.type === 'passage') break;
            coat('frame', 'ui.insp.frame', openingSet(o.type), {anywhere: true});
            // a pane that is fixed has no sash, a glass door no leaf but the glass
            if (!['window-fixed', 'window-round', 'door-glass'].includes(o.type)) coat('leaf', spec.kind === 'window' ? 'ui.insp.sash' : 'ui.insp.leaf', openingSet(o.type));
            if (!['window-fixed', 'window-round'].includes(o.type)) coat('handle', 'ui.insp.handle', 'handle');
            slats(o.shutter, get);
            break;
        }
        case 'room': {
            const r = doc.rooms[id];
            if (!r) break;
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
            if (lit.length) out.push({...field('light', 'ui.insp.light', 'measures'), type: 'toggle', value: it.light?.on ?? !type!.device, set: (d, on) => void (get(d).light = {...get(d).light, on})});
            // of other lamps the shade gives the colour; small lights on a tree are bought in one
            if (lit.length && type!.lamp) out.push({...field('light-color', 'ui.insp.lightColor'), type: 'color', value: it.light?.color ?? lit[0]!.color, swatches: SMALL_LIGHTS, set: (d, v) => void (get(d).light = {...get(d).light, on: get(d).light?.on ?? true, color: v})});
            // with pictures of one's own in all frames nothing of the motif is left to choose
            const motif = type?.frames && type.frames(it, params).every((_, i) => it.pictures?.[i]) ? type.onlyMotif ?? [] : [];
            for (const p of type?.params ?? []) {
                // columns and rows are edited in their picture; one look alone is no choice
                if (motif.includes(p.id) || p.type === 'grid' || (p.id === LOOK && p.type === 'select' && p.options.length < 2 && !params[LOOK])) continue;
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
            if (z && z.kind !== 'water' && z.kind !== 'pool') out.push({...field('slope', 'ui.insp.slope'), type: 'toggle', value: z.slope !== undefined, set: (d, on) => setSloped(d, id, on)});
            finish('', 'ui.insp.surface', 'outdoor');
            if (z?.slope) finish('sides', 'ui.insp.sides', 'outdoor');
            break;
        }
        case 'dormer': {
            const x = doc.dormers[id];
            if (!x) break;
            const get = (d: HomeDoc) => d.dormers[id]!;
            out.push({...field('kind', 'ui.insp.type'), type: 'choice', value: x.kind, options: names('ui.insp.dormer', ['gable', 'shed', 'flat', 'hip']), set: (d, v) => {
                const y = get(d), upright = (k: string) => k === 'gable' || k === 'hip';
                // the pitch of a gable on a lean-to roof would never meet the slope
                if (!(upright(y.kind) && upright(v))) y.pitch = dormerPitch(v as Dormer['kind'], d.roofs[y.roofId]?.edges[y.edge]?.pitch ?? 38);
                y.kind = v as Dormer['kind'];
            }});
            const wins = dormerWindows(x), places = dormerPlaces(doc, id);
            out.push({...field('window-count', 'ui.insp.dormer.count'), type: 'number', value: wins.length, unit: '', min: 0, max: MOST_WINDOWS, step: 1, count: true, set: (d, v) => setWindowCount(get(d), v)});
            const all: EntityRef = {kind: 'dormer', id, part: 'frame:*'}, worn = wins.length ? finishAt(doc, all) : null;
            if (worn) out.push({...field('frame', wins.length > 1 ? 'ui.insp.dormer.frames' : 'ui.insp.frame', 'finishes'), anywhere: true, type: 'finish', value: worn, use: 'joinery', surface: all, offers: 'window'});
            wins.forEach((win, i) => out.push(...dormerWindowRows(id, win, i, places[i]?.wish ?? {at: win.at ?? 0, sill: win.sill ?? 0}, x.width)));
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
            slats(x.shutter, d => d.roofWindows[id]!);
            break;
        }
        case 'barrier': {
            const b = doc.barriers[id];
            if (!b) break;
            const styles = BARRIER_STYLES[b.kind], bars = barsOf(b);
            out.push({...field('kind', 'ui.insp.type'), type: 'choice', value: b.kind, options: names('ui.kind', ['fence', 'hedge', 'railing', 'glass']), set: (d, v) => {
                // another kind starts as a new one of that kind would: its look and its material do not carry over
                const x = d.barriers[id]!, to = BARRIER_DEFAULTS[v as typeof b.kind];
                x.kind = v as typeof b.kind;
                x.style = to.style;
                x.finish = {...to.finish};
                delete x.barGap;
            }});
            if (styles.length > 1) out.push({...field('style', 'ui.insp.style'), type: 'choice', value: b.style ?? styles[0]!.id, options: styles.map(s => [s.id, tx(s.name)]), set: (d, v) => void (d.barriers[id]!.style = v)});
            if (bars) out.push(barGap(bars === 'pickets' ? 'ui.insp.barGap.pickets' : 'ui.insp.barGap', b.barGap, barrierGaps(b), (d, v) => void (d.barriers[id]!.barGap = v)));
            if (b.follows || onLevel(doc.zones, b.levelId).some(z => z.slope)) out.push({...field('follows', 'ui.insp.follows'), type: 'toggle', value: b.follows === true, set: (d, on) => { if (on) d.barriers[id]!.follows = true; else delete d.barriers[id]!.follows; }});
            out.push({...field('finish', 'ui.insp.material', 'finishes'), type: 'finish', value: b.finish ?? BARRIER_DEFAULTS[b.kind].finish, use: 'outdoor', surface: {kind: 'barrier', id}});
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
/** The flatter lower end of slopes: on or off, how wide, how steep. */
function footRows(foot: RoofFoot | undefined, usual: () => RoofFoot, get: (d: HomeDoc) => {foot?: RoofFoot}, most: number): Property[] {
    const rows: Property[] = [{...field('foot', 'ui.insp.foot'), type: 'toggle', value: foot !== undefined, set: (d, on) => { if (on) get(d).foot = usual(); else delete get(d).foot; }}];
    if (foot) rows.push({...field('foot-width', 'ui.insp.foot.width'), type: 'number', value: foot.width, unit: 'm', min: 0.05, max: most, set: (d, v) => { const f = get(d).foot; if (f) f.width = v; }},
        {...field('foot-pitch', 'ui.insp.foot.pitch'), type: 'number', value: foot.pitch, unit: '°', min: 1, max: 80, step: 1, set: (d, v) => { const f = get(d).foot; if (f) f.pitch = v; }});
    return rows;
}
/** One window of a dormer. The first keeps the plain names; the others carry their number, in the ids and in what several dormers are asked together. */
function dormerWindowRows(id: string, win: DormerWindow, i: number, wish: {at: number; sill: number}, front: number): Property[] {
    const get = (d: HomeDoc): DormerWindow => dormerWindows(d.dormers[id]!)[i]!, kind = win.shutter?.kind ?? 'none', r4 = (v: number) => Math.round(v * 1e4) / 1e4;
    const rows: Property[] = [
        {...field('window-at', 'ui.insp.dormer.at'), type: 'number', value: r4(wish.at), unit: 'm', set: (d, v) => void (get(d).at = v)},
        {...field('window-width', 'ui.insp.window.width'), type: 'number', value: win.width, unit: 'm', min: 0.3, max: front, set: (d, v) => void (get(d).width = v)},
        {...field('window-height', 'ui.insp.window.height'), type: 'number', value: win.height, unit: 'm', min: 0.3, set: (d, v) => void (get(d).height = v)},
        {...field('window-sill', 'ui.insp.dormer.sill'), type: 'number', value: r4(wish.sill), unit: 'm', set: (d, v) => void (get(d).sill = v)},
        {...field('window-sashes', 'ui.insp.sashes'), type: 'number', value: win.sashes, unit: '', min: 1, max: 6, step: 1, count: true, set: (d, v) => void (get(d).sashes = Math.round(v))},
        ...panes(win.panes, get),
        {...field('shutter-kind', 'ui.insp.shutter'), type: 'choice', value: kind, options: names('ui.insp.shutter', ['none', 'roller', 'venetian', 'awning']), set: (d, v) => {
            if (v === 'none') delete get(d).shutter;
            else get(d).shutter = {...get(d).shutter, kind: v as 'roller'};
        }},
    ];
    if (win.shutter) rows.push({id: 'shutter', label: t('ui.insp.shutter.closed', {what: t(`ui.insp.shutter.${kind}`)}), group: 'options', type: 'number', value: Math.round((win.shutter.closed ?? 0) * 100), unit: '%', min: 0, max: 100, step: 10,
        set: (d, v) => { const s = get(d).shutter; if (s) s.closed = v / 100; }},
    {...field('shutter-color', `ui.insp.shutter.${win.shutter.kind}`, 'finishes'), type: 'color', value: shutterColor(win.shutter), swatches: shutterColors(win.shutter.kind), set: (d, v) => { const s = get(d).shutter; if (s) s.color = v; }});
    return i === 0 ? rows : rows.map(p => ({...p, id: `${p.id}-${i + 1}`, label: `${t('ui.insp.dormer.window', {n: i + 1})}: ${p.label}`}));
}
/** Glazing bars, as the panes they make in each sash. */
function panes(now: [number, number] | undefined, get: (d: HomeDoc) => {panes?: [number, number]}): Property[] {
    const put = (i: 0 | 1) => (d: HomeDoc, v: number): void => {
        const x = get(d), next: [number, number] = [...(x.panes ?? [1, 1])];
        next[i] = Math.round(v);
        if (next[0] > 1 || next[1] > 1) x.panes = next;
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
