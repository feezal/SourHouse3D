// Musical instruments for a music room: a drum kit, cello and double bass, trumpet and trombone, a didgeridoo, and a music stand to go with them.
// Generic designs in the measures such instruments have. An instrument is not stretched: it comes in the sizes it is made in, and its size
// in the room follows from how it is kept there.
import {lacquer, leather, metal, painted, plain, plastic, wood} from '../kit/index.ts';
import type {ItemSize, ItemType, ParamSpec, Params, SlotSpec, Text} from '../types.ts';
import {keptBrass} from '../music/brass.ts';
import type {BrassKind} from '../music/brass.ts';
import {KITS, drumKit} from '../music/drums.ts';
import {SIZES, keptFiddle, shapeOfFiddle} from '../music/fiddles.ts';
import {keptDidgeridoo, musicStand} from '../music/more.ts';

const slot = (id: string, de: string, en: string, finish: SlotSpec['finish']): SlotSpec => ({id, label: {de, en}, finish});
const flag = (id: string, de: string, en: string, def = false): ParamSpec => ({id, label: {de, en}, type: 'boolean', default: def});
const choice = (id: string, de: string, en: string, options: [string, string, string][]): ParamSpec =>
    ({id, label: {de, en}, type: 'select', default: options[0]![0], options: options.map(([value, d, e]) => ({value, label: {de: d, en: e}}))});
const fact = (id: string, de: string, en: string, value: Text) => ({id, label: {de, en}, value});
const cm = (v: number): Text => { const en = `${(v * 100).toFixed(0)} cm`; return {de: en, en}; };
/** what is fixed: its size follows from its parameters alone */
const FIXED = {mount: 'floor', category: 'media', resize: {w: false, d: false, h: false}, oneSize: true} as const;

/**
 * What each is as it comes, and the drum kit's other set: written down, so that nothing has to be built to start the program. They follow from the
 * shapes; a test builds them all and compares.
 */
const SIZE: Record<string, ItemSize> = {
    'drum-kit': {w: 1.727, d: 1.363, h: 1.275}, 'drum-kit-compact': {w: 1.547, d: 1.242, h: 1.08}, 'double-bass': {w: 0.668, d: 0.708, h: 1.896}, cello: {w: 0.452, d: 0.483, h: 1.359},
    trumpet: {w: 0.261, d: 0.269, h: 0.58}, trombone: {w: 0.517, d: 0.432, h: 1.209}, didgeridoo: {w: 0.26, d: 0.33, h: 1.334}, 'music-stand': {w: 0.5, d: 0.425, h: 1.324},
    'trumpet-wall': {w: 0.48, d: 0.15, h: 0.181}, 'trombone-wall': {w: 1.174, d: 0.227, h: 0.372}, 'didgeridoo-wall': {w: 1.32, d: 0.142, h: 0.16},
};

const KEYS = ['musik', 'musikinstrument', 'instrument', 'music', 'musical instrument'];
const STAND = slot('stand', 'Ständer', 'Stand', painted('#1d1e20')), PADS = slot('pads', 'Polster', 'Padding', plain('rubber', '#141415'));
const varnished = (color: string): SlotSpec['finish'] => ({material: 'wood', color, params: {species: 'maple', gloss: 'high'}});

function fiddleType(kind: 'cello' | 'bass', o: Pick<ItemType, 'id' | 'name' | 'keywords'>, varnish: string): ItemType {
    const of = (p: Params) => keptFiddle(kind, p), first = SIZES[kind][0]![0];
    return {
        ...FIXED, ...o, size: SIZE[o.id]!,
        params: [
            choice('kept', 'Abgestellt', 'Kept', [['stand', 'Im Ständer', 'In a stand'], ['wall', 'An die Wand gelehnt', 'Leaning on a wall'], ['side', 'Auf die Seite gelegt', 'Laid on its side']]),
            {id: 'size', label: {de: 'Größe', en: 'Size'}, type: 'select', default: first, options: SIZES[kind].map(([value]) => ({value, label: {de: value.replace('-', '/'), en: value.replace('-', '/')}}))},
            flag('bow', 'Bogen', 'Bow'),
        ],
        resized: (_s: ItemSize, _from: Params, to: Params) => of(to).fit.size,
        facts: (_s, p) => {
            const s = shapeOfFiddle(kind, p);
            return [fact('length', 'Länge', 'Length', cm(s.length)), fact('body', 'Korpus', 'Body', cm(s.f.body)), fact('scale', 'Mensur', 'String length', cm(s.f.string))];
        },
        slots: [
            slot('body', 'Korpus und Hals', 'Body and neck', varnished(varnish)), slot('fittings', 'Griffbrett und Wirbel', 'Fingerboard and pegs', plastic('#1a1614', 'satin')),
            slot('bridge', 'Steg', 'Bridge', wood('maple')), slot('strings', 'Saiten', 'Strings', metal('steel')), ...(kind === 'bass' ? [slot('brass', 'Mechaniken', 'Machine heads', metal('brass'))] : []),
            slot('bow', 'Bogen', 'Bow', varnished('#6b3a22')), STAND, PADS,
        ],
        build: (_s, p) => of(p).fit.parts, symbol: (_s, p) => of(p).symbol,
    };
}

const KEPT = choice('kept', 'Abgestellt', 'Kept', [['stand', 'Auf dem Ständer', 'On its stand'], ['lying', 'Hingelegt', 'Laid down']]);
const BRASS = slot('brass', 'Messing', 'Brass', metal('brass')), TRIM = slot('trim', 'Züge und Mundstück', 'Slides and mouthpiece', metal('chrome'));
const HOLDER = slot('stand', 'Halter', 'Holder', painted('#1d1e20'));
/** hung at a height one reaches, and looks at */
const ON_WALL = {mount: 'wall', snapBack: true, elevation: 1.5} as const;

function brassType(kind: BrassKind, wall: boolean, o: Pick<ItemType, 'id' | 'name' | 'keywords'>): ItemType {
    const of = (p: Params) => keptBrass(kind, p, wall);
    return {
        ...FIXED, ...(wall ? ON_WALL : {params: [KEPT], resized: (_s: ItemSize, _from: Params, to: Params) => of(to).fit.size}), ...o, size: SIZE[o.id]!,
        slots: [BRASS, {...TRIM, ...(kind === 'trumpet' ? {label: {de: 'Ventile und Mundstück', en: 'Valves and mouthpiece'}} : {})}, wall ? HOLDER : STAND, ...(wall ? [] : [PADS])],
        build: (_s, p) => of(p).fit.parts, symbol: (_s, p) => of(p).symbol,
    };
}
function didgeridooType(wall: boolean, o: Pick<ItemType, 'id' | 'name' | 'keywords'>): ItemType {
    const of = (p: Params) => keptDidgeridoo(p, wall);
    return {
        ...FIXED, ...(wall ? ON_WALL : {}), ...o, size: SIZE[o.id]!,
        params: [
            ...(wall ? [] : [choice('kept', 'Abgestellt', 'Kept', [['stand', 'Im Ständer', 'In a stand'], ['lying', 'Hingelegt', 'Laid down']])]),
            {id: 'length', label: {de: 'Länge', en: 'Length'}, type: 'number', default: 1.3, min: 1, max: 1.6, step: 0.05, unit: 'm'}, flag('bands', 'Farbbänder', 'Bands of colour', true),
        ],
        resized: (_s: ItemSize, _from: Params, to: Params) => of(to).fit.size,
        slots: [
            slot('wood', 'Holz', 'Wood', wood('teak')), slot('wax', 'Mundstück aus Wachs', 'Wax mouthpiece', plastic('#2b2119', 'matt')), slot('bands', 'Breite Bänder', 'Wide bands', plastic('#8a3a22', 'matt')),
            slot('lines', 'Schmale Bänder', 'Narrow bands', plastic('#e3d6b4', 'matt')), wall ? slot('stand', 'Halter', 'Holder', wood('oak')) : slot('stand', 'Ständer', 'Stand', wood('oak')),
        ],
        build: (_s, p) => of(p).fit.parts, symbol: (_s, p) => of(p).symbol,
    };
}
const SHELLS: [string, string, string][] = [['#7a1d22', 'Weinrot', 'Wine red'], ['#16171a', 'Schwarz', 'Black'], ['#e9e6dc', 'Weiß', 'White'], ['#1f3f6b', 'Blau', 'Blue'], ['#b5762c', 'Natur', 'Natural']];

export const music: ItemType[] = [
    {
        ...FIXED, id: 'drum-kit', name: {de: 'Schlagzeug', en: 'Drum kit'}, kinds: true,
        keywords: [...KEYS, 'drums', 'drumset', 'drum set', 'trommel', 'trommeln', 'schlagwerk', 'bassdrum', 'snare', 'becken', 'hi-hat', 'hihat', 'band', 'percussion', 'cymbals'],
        size: SIZE['drum-kit']!,
        sizes: [['standard', 'Standard, fünf Trommeln', 'Standard, five drums'], ['compact', 'Kompakt, vier Trommeln', 'Compact, four drums']].map(([kit, de, en]) => ({label: {de: de!, en: en!}, size: SIZE[kit === 'compact' ? 'drum-kit-compact' : 'drum-kit']!, params: {kit: kit!}})),
        params: [
            choice('kit', 'Set', 'Kit', [['standard', 'Standard: Bassdrum 22″, zwei Toms, Standtom, Crash und Ride', 'Standard: 22″ bass drum, two toms, floor tom, crash and ride'], ['compact', 'Kompakt: Bassdrum 18″, ein Tom, Standtom, ein Becken', 'Compact: 18″ bass drum, one tom, floor tom, one cymbal']]),
            flag('left', 'Für Linkshänder', 'Left-handed'), flag('sticks', 'Stöcke', 'Sticks', true),
        ],
        resized: (_s, _from, to) => drumKit(to).fit.size,
        facts: (_s, p) => {
            const k = KITS[String(p.kit)] ?? KITS.standard!, inches = (d: readonly number[]): string => `${d[0]}″ × ${d[1]}″`;
            return [fact('bass', 'Bassdrum', 'Bass drum', {de: inches(k.bass), en: inches(k.bass)}), fact('snare', 'Snare', 'Snare', {de: inches(k.snare), en: inches(k.snare)})];
        },
        slots: [
            slot('shell', 'Kessel', 'Shells', lacquer(SHELLS[0]![0], 'high')), slot('heads', 'Felle', 'Heads', plastic('#efece2', 'matt')), slot('hardware', 'Hardware', 'Hardware', metal('chrome')),
            slot('cymbals', 'Becken', 'Cymbals', metal('brass')), slot('seat', 'Hocker', 'Stool', leather('#19191b')), slot('sticks', 'Stöcke', 'Sticks', wood('maple')),
        ],
        build: (_s, p) => drumKit(p).fit.parts, symbol: (_s, p) => drumKit(p).symbol,
    },
    fiddleType('bass', {id: 'double-bass', name: {de: 'Kontrabass', en: 'Double bass'}, keywords: [...KEYS, 'bass', 'bassgeige', 'streichinstrument', 'streicher', 'upright bass', 'contrabass', 'string bass', 'strings', 'orchester', 'orchestra', 'jazz']}, '#8a4f26'),
    fiddleType('cello', {id: 'cello', name: {de: 'Cello', en: 'Cello'}, keywords: [...KEYS, 'violoncello', 'streichinstrument', 'streicher', 'strings', 'orchester', 'orchestra']}, '#8f4a22'),
    brassType('trumpet', false, {id: 'trumpet', name: {de: 'Trompete', en: 'Trumpet'}, keywords: [...KEYS, 'blechblasinstrument', 'blasinstrument', 'blech', 'bläser', 'blaeser', 'horn', 'brass', 'wind instrument']}),
    brassType('trombone', false, {id: 'trombone', name: {de: 'Posaune', en: 'Trombone'}, keywords: [...KEYS, 'zugposaune', 'tenorposaune', 'blechblasinstrument', 'blasinstrument', 'blech', 'bläser', 'blaeser', 'brass', 'wind instrument']}),
    didgeridooType(false, {id: 'didgeridoo', name: {de: 'Didgeridoo', en: 'Didgeridoo'}, keywords: [...KEYS, 'didjeridu', 'didge', 'blasinstrument', 'wind instrument']}),
    {
        ...FIXED, id: 'music-stand', name: {de: 'Notenständer', en: 'Music stand'}, keywords: [...KEYS, 'noten', 'notenstaender', 'notenpult', 'pult', 'notenblatt', 'sheet music', 'orchester', 'orchestra'],
        size: SIZE['music-stand']!,
        params: [{id: 'height', label: {de: 'Höhe der Ablage', en: 'Height of the ledge'}, type: 'number', default: 1, min: 0.6, max: 1.3, step: 0.05, unit: 'm'}, flag('sheets', 'Noten', 'Sheet music', true)],
        resized: (_s, _from, to) => musicStand(to).fit.size,
        slots: [slot('stand', 'Gestell', 'Frame', painted('#1d1e20')), slot('desk', 'Pult', 'Desk', painted('#1d1e20')), slot('sheets', 'Noten', 'Sheets', plain('paper', '#f4f1e8')), PADS],
        build: (_s, p) => musicStand(p).fit.parts, symbol: (_s, p) => musicStand(p).symbol,
    },
    brassType('trumpet', true, {id: 'trumpet-wall', name: {de: 'Trompete an der Wand', en: 'Trumpet on the wall'}, keywords: [...KEYS, 'wandhalter', 'blechblasinstrument', 'blasinstrument', 'deko', 'brass', 'wall hanger']}),
    brassType('trombone', true, {id: 'trombone-wall', name: {de: 'Posaune an der Wand', en: 'Trombone on the wall'}, keywords: [...KEYS, 'wandhalter', 'blechblasinstrument', 'blasinstrument', 'deko', 'brass', 'wall hanger']}),
    didgeridooType(true, {id: 'didgeridoo-wall', name: {de: 'Didgeridoo an der Wand', en: 'Didgeridoo on the wall'}, keywords: [...KEYS, 'didjeridu', 'didge', 'wandhalter', 'blasinstrument', 'deko', 'wall hanger']}),
];
