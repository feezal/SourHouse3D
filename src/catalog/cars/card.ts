// What the catalogue has to know of a car before its shape is there: name, measures, what can be chosen. The shapes (the
// tool and a table for each car) are heavy and fetched when the first car is asked for; until then a car is a plain block.
import type {Finish} from '../../model/types.ts';
import {Model, Plan, lacquer, metal, plain, plastic, rectPath} from '../kit/index.ts';
import type {ItemPart, ItemSize, ItemType, ParamSpec, PlanPath, SlotSpec, Text} from '../types.ts';
import type {CarSlot, WheelDesign} from './types.ts';

export interface Card {
    id: string;
    name: Text;
    keywords: string[];
    length: number;
    width: number;
    mirrors: number;
    height: number;
    wheelbase: number;
    /** how long a front door is */
    door: number;
    paint: string;
    wheels: WheelDesign;
    /** where the charging plug goes in: the place on the skin and the way it looks there, by the drive */
    ports: Record<'electric' | 'hybrid', readonly [x: number, y: number, z: number, nx: number, ny: number, nz: number]>;
    /** dark rims, bright strips, a fabric hood, no engine */
    marks?: ('dark' | 'chrome' | 'open' | 'electric')[];
}
export type Drive = 'fuel' | 'hybrid' | 'electric';
/** how far a front door opens */
export const OPEN = 65;
export const WHEELS: readonly {value: WheelDesign; label: Text}[] = [
    {value: 'twin', label: {de: 'Doppelspeichen', en: 'Twin spokes'}},
    {value: 'star', label: {de: 'Fünf Speichen', en: 'Five spokes'}},
    {value: 'multi', label: {de: 'Vielspeichen', en: 'Multi-spoke'}},
    {value: 'aero', label: {de: 'Aerofelgen', en: 'Aero wheels'}},
];
export const ROOF = 'roof';
const HOOD: ParamSpec = {id: ROOF, label: {de: 'Verdeck', en: 'Soft top'}, type: 'select', default: 'open', options: [{value: 'open', label: {de: 'offen', en: 'down'}}, {value: 'closed', label: {de: 'geschlossen', en: 'up'}}]};

export const DRIVE = 'drive';
export const DRIVES: ParamSpec = {id: DRIVE, label: {de: 'Antrieb', en: 'Drive'}, type: 'select', default: 'fuel', options: [
    {value: 'fuel', label: {de: 'Verbrenner', en: 'Engine'}}, {value: 'hybrid', label: {de: 'Plug-in-Hybrid', en: 'Plug-in hybrid'}}, {value: 'electric', label: {de: 'Elektro', en: 'Electric'}},
]};

const slots = (c: Card): SlotSpec[] => ([
    ['paint', 'Lack', 'Paint', {material: 'car-paint', color: c.paint}],
    ['glass', 'Scheiben', 'Windows', {material: 'glass', color: '#1c2a2e', params: {opacity: 0.5}}],
    ['trim', 'Anbauteile', 'Trim', plastic('#232528', 'matt')],
    ['bright', 'Zierleisten', 'Trim strips', c.marks?.includes('chrome') ? metal('chrome') : lacquer('#141516', 'high')],
    ['rims', 'Felgen', 'Rims', c.marks?.includes('dark') ? lacquer('#34373b', 'high') : metal('aluminium')],
    ['rubber', 'Reifen', 'Tyres', plain('rubber', '#242526')],
    ['seats', 'Sitze', 'Seats', {material: 'leather', color: '#3d3f43'}],
    ['lights', 'Scheinwerfer', 'Headlights', lacquer('#f3f6f8', 'high')],
    ['tail', 'Rückleuchten', 'Tail lights', lacquer('#a81b19', 'high')],
    ['plate', 'Kennzeichen', 'Number plate', plastic('#ecece8')],
    ...(c.marks?.includes('open') ? [['hood', 'Verdeck', 'Soft top', {material: 'fabric', color: '#1f2022'}]] : []),
] as [CarSlot, string, string, Finish][]).map(([id, de, en, finish]) => ({id, label: {de, en}, finish}));

const metres = (v: number): Text => ({de: `${v.toFixed(2).replace('.', ',')} m`, en: `${v.toFixed(2)} m`});

/** A block of the car's size on four wheels, and its outline: what is shown for the moment until the shape is there. */
function standIn(c: Card): {parts: ItemPart[]; paths: PlanPath[]} {
    const m = new Model(), r = 0.33, low = c.height * 0.6;
    m.slot('paint').box([0, 0.2, 0], [c.width, low - 0.2, c.length], {r: 0.12, seg: 2}).box([0, low - 0.05, -c.length * 0.08], [c.width * 0.86, c.height - low + 0.05, c.length * 0.52], {r: 0.14, seg: 2});
    for (const x of [-1, 1]) for (const z of [-1, 1]) m.slot('rubber').cylinder([x * (c.width / 2 - 0.12), r, z * c.wheelbase / 2 + 0.02 * c.length], r, 0.2, {roll: x * 90, seg: 16});
    return {parts: m.parts(), paths: new Plan().body(rectPath(-c.width / 2, -c.length / 2, c.width, c.length, 0.25)).paths};
}

/** The catalogue's entry of a car. `shape`: its real parts and plan; without it, `fetch` is asked to bring them, and a block stands in. */
export function carEntry(c: Card, shape?: {build(wheels: WheelDesign, open: boolean, drive: Drive): ItemPart[]; symbol(): PlanPath[]}, fetch?: () => Promise<void>): ItemType {
    const own: ItemSize = {w: c.mirrors, d: c.length, h: c.height}, open = Boolean(c.marks?.includes('open')), only = Boolean(c.marks?.includes('electric'));
    const driveOf = (p: Record<string, unknown>): Drive => (only ? 'electric' : p[DRIVE] === 'hybrid' || p[DRIVE] === 'electric' ? p[DRIVE] : 'fuel');
    let block: ReturnType<typeof standIn> | undefined;
    const wait = (): ReturnType<typeof standIn> => {
        void fetch?.();
        return block ??= standIn(c);
    };
    return {
        id: c.id, name: c.name, category: 'vehicles', mount: 'floor', keywords: ['auto', 'pkw', 'car', 'garage', 'stellplatz', ...c.keywords],
        size: own, min: own, max: own, resize: {w: false, d: false, h: false}, oneSize: true, slots: slots(c),
        params: [{id: 'wheels', label: {de: 'Felgen', en: 'Wheels'}, type: 'select', default: c.wheels, options: [...WHEELS]}, ...(open ? [HOOD] : []), ...(only ? [] : [DRIVES])],
        port: params => {
            const drive = driveOf(params);
            if (drive === 'fuel') return null;
            const [x, y, z, ...out] = c.ports[drive];
            return {at: [x, y, z], out, slot: 'paint'};
        },
        facts: () => [
            {id: 'width', label: {de: 'Breite ohne Spiegel', en: 'Width without mirrors'}, value: metres(c.width)},
            {id: 'doors', label: {de: 'Breite mit offenen Türen', en: 'Width with doors open'}, value: metres(c.width + 2 * c.door * Math.sin((OPEN * Math.PI) / 180))},
            {id: 'wheelbase', label: {de: 'Radstand', en: 'Wheelbase'}, value: metres(c.wheelbase)},
        ],
        build: (s, params) => {
            const built = shape ? shape.build(WHEELS.find(w => w.value === params['wheels'])?.value ?? c.wheels, open && params[ROOF] !== 'closed', driveOf(params)) : wait().parts;
            const k = [s.w / own.w, s.h / own.h, s.d / own.d];
            // only a file from elsewhere can ask for another size
            return k.every(v => Math.abs(v - 1) < 1e-6) ? built : built.map(p => ({...p, mesh: {...p.mesh, positions: p.mesh.positions.map((v, i) => v * k[i % 3]!)}}));
        },
        symbol: () => (shape ? shape.symbol() : wait().paths),
        ...(shape || !fetch ? {} : {load: fetch}),
    };
}
