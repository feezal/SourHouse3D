// What has to be ordered for the garden: everything that is drawn outside at ground level, counted and measured as it is built. Nothing here is
// stored. Areas lie in the slope, edgings end where something else begins, and what was deactivated is not in it. Pure.
import {basinOf} from './basin.ts';
import {groupOf} from '../catalog/groups.ts';
import {itemType} from '../catalog/index.ts';
import {speciesOf} from '../catalog/sets/garden-plants.ts';
import {lineSpec, DRIP_SPACING} from '../catalog/tech.ts';
import type {Text} from '../catalog/types.ts';
import {finishParams, materialDef} from '../materials/index.ts';
import {asIsOf, planOf} from '../model/commands/as-is.ts';
import type {Barrier, EdgingStyle, Finish, HomeDoc, Id, Pt, Stair, Zone} from '../model/types.ts';
import {intersectConvex, segmentInRegion} from './clip.ts';
import {compareStates, type Change} from './compare.ts';
import {balance, SOILS, soilOf, TOPSOIL_LOOSE, type EarthResult} from './earthwork.ts';
import {ASSUME, assumed, LAYER_NAMES, layersOf, type AssumeKey, type Assumption} from './layers.ts';
import {BARRIER_STYLES, capFinishOf, WALL_FINISH} from './garden-looks.ts';
import {wallBatter, wallCap, wallStyle, wallThickness, type WallStyle} from './garden-walls.ts';
import {materialOf} from './material.ts';
import {groundLevel, inHouse, offsetRing, rimOf, runsOf, zoneRings, zoneSettings, zoneShape, type ZoneSetting, type ZoneShape} from './outside.ts';
import {bedPlantsOf, hedgeLength, hedgePlants, hedgeSpecies, MIXED_HEDGE} from './planting.ts';
import {trianglesArea, type Triangles} from './region.ts';
import {levelRooms} from './rooms.ts';
import {slabsOf} from './shape.ts';
import {stairLayoutOf} from './stairs.ts';
import type {Ground} from './terrain.ts';
import {area, boundsOf, centroid, dist, dot, leftOf, lerp, norm, sub, type Bounds} from './vec.ts';
import {stepsAcross, wallProfile} from './wall-profile.ts';

export type QuantityGroup = 'earth' | 'earthparts' | 'paving' | 'base' | 'edging' | 'walls' | 'water' | 'plants' | 'demolition' | 'services';
/** 'm³ loose': dug up, as it lies on the lorry */
export type Unit = 'm²' | 'm³' | 'm³ loose' | 't' | 'm' | 'pcs';
export interface Quantity {
    group: QuantityGroup;
    key: string;
    what: Text;
    /** how large one piece, how thick a layer is */
    size?: Text;
    amount: number;
    unit: Unit;
    /** the same in another unit, as one orders it: gravel by weight */
    also?: {amount: number; unit: Unit};
    /** with the waste */
    order?: number;
    /** next to today's garden: what has to be done with it. Only where that was recorded */
    state?: Change;
    /** of something that was changed: how much there is today */
    was?: number;
    /** of earth: the share of it that lies on heights somebody guessed or nobody gave, and what that may make, ± */
    doubt?: {share: number; plus: number};
    note?: Text;
    /** what it looks like, for a sample of colour */
    finish?: Finish;
    /** the things it was counted from */
    ids: Id[];
}
export interface Quantities { rows: Quantity[]; /** what the numbers of these rows rest on */ assumed: (Assumption & {key: AssumeKey; own: boolean})[] }

export const QUANTITY_GROUPS: {id: QuantityGroup; name: Text}[] = [
    {id: 'earth', name: {de: 'Erdarbeiten', en: 'Earthworks'}}, {id: 'earthparts', name: {de: 'Erdarbeiten je Fläche', en: 'Earthworks by area'}},
    {id: 'paving', name: {de: 'Beläge', en: 'Paving'}}, {id: 'base', name: {de: 'Unterbau', en: 'Base courses'}}, {id: 'edging', name: {de: 'Einfassung', en: 'Edging'}},
    {id: 'walls', name: {de: 'Mauern, Stufen, Zäune', en: 'Walls, steps, fences'}}, {id: 'water', name: {de: 'Wasser', en: 'Water'}}, {id: 'plants', name: {de: 'Pflanzen', en: 'Plants'}},
    {id: 'demolition', name: {de: 'Abbruch und Rückbau', en: 'Demolition'}}, {id: 'services', name: {de: 'Haustechnik', en: 'Building services'}},
];
const EDGING_NAMES: Record<EdgingStyle | 'plain', Text> = {
    plain: {de: 'Rand', en: 'Border'}, kerb: {de: 'Kantensteine', en: 'Kerb stones'}, steel: {de: 'Stahlband', en: 'Steel strip'}, setts: {de: 'Pflasterzeile', en: 'Row of setts'}, clinker: {de: 'Klinker', en: 'Clinker'},
    sleepers: {de: 'Holzschwellen', en: 'Timber sleepers'}, boards: {de: 'Holzbretter', en: 'Wooden boards'}, stones: {de: 'Findlinge', en: 'Boulders'}, gabion: {de: 'Gabionen', en: 'Gabions'},
};
const STEP_NAMES: Record<NonNullable<Stair['garden']>, Text> = {block: {de: 'Blockstufen', en: 'Block steps'}, slab: {de: 'Legstufen', en: 'Slab steps'}, riser: {de: 'Stellstufen', en: 'Upright riser stones'}, sleeper: {de: 'Stufen aus Holzschwellen', en: 'Sleeper steps'}};
const CAP_NAMES: Record<Exclude<NonNullable<Barrier['cap']>, 'none'>, Text> = {rough: {de: 'Decksteine', en: 'Cap stones'}, stone: {de: 'Abdeckplatten', en: 'Cap slabs'}, brick: {de: 'Rollschicht', en: 'Bricks on edge'}, wood: {de: 'Sitzauflage aus Holz', en: 'Wooden seat top'}};
/** held in concrete; the others stand on crushed stone or in the earth */
const IN_CONCRETE: ReadonlySet<string> = new Set<EdgingStyle>(['kerb', 'setts', 'clinker']);
const ON_STONE: ReadonlySet<WallStyle> = new Set<WallStyle>(['dry', 'gabion', 'sleepers']);

/** A length as it is written on a building site: 40, 12,5, 0,5 */
const num = (v: number, lang: 'de' | 'en', digits = 1): string => { const s = String(Number(v.toFixed(digits))); return lang === 'de' ? s.replace('.', ',') : s; };
const both = (f: (lang: 'de' | 'en') => string): Text => ({de: f('de'), en: f('en')});
const cm = (...sides: number[]): Text => both(l => `${sides.map(v => num(v * 100, l)).join(' × ')} cm`);

/** What a surface is called in the list: the ready-made look if it is one, else the material. */
export function finishName(f: Finish): Text {
    const def = materialDef(f.material), own = finishParams(f);
    const preset = def.presets?.find(p => (p.color === undefined ? !f.color || f.color === def.color : p.color === f.color) && Object.entries(p.params ?? {}).every(([k, v]) => own[k] === v));
    return preset?.name ?? def.name;
}
/** The format of a slab, where the material has one. */
function format(f: Finish): Text | undefined {
    // some names say it already
    if (finishName(f).de.includes('×')) return undefined;
    const p = finishParams(f), w = p['width'], h = p['height'], s = p['size'];
    return typeof w === 'number' && typeof h === 'number' ? cm(w, h) : typeof s === 'number' && s >= 0.04 ? cm(s, s) : undefined;
}

interface OnGround { plan: number; slope: number; /** ∫ of the ground's elevation over the area */ under: number }
type Tri = {ring: [Pt, Pt, Pt]; z: [number, number, number]; box: Bounds};
const trisOf = new WeakMap<Ground, Tri[]>();
/** What an area is on a ground that is not flat, face by face; beyond the ground that was made it is level. */
export function onGround(t: Triangles, g: Ground): OnGround {
    let all = trisOf.get(g);
    if (!all) {
        const {points, tris} = g.surface;
        all = [];
        for (let i = 0; i < tris.length; i += 3) { const ring = [points[tris[i]!]!, points[tris[i + 1]!]!, points[tris[i + 2]!]!] as const; all.push({ring: [...ring], z: [ring[0].z, ring[1].z, ring[2].z], box: boundsOf(ring)!}); }
        trisOf.set(g, all);
    }
    const out = {plan: trianglesArea(t), slope: 0, under: 0}, far = g.height({x: 1e6, y: 1e6});
    let met = 0;
    for (let i = 0; i < t.tris.length; i += 3) {
        const own = [t.points[t.tris[i]!]!, t.points[t.tris[i + 1]!]!, t.points[t.tris[i + 2]!]!], box = boundsOf(own)!;
        for (const f of all) {
            if (f.box.minX >= box.maxX || f.box.maxX <= box.minX || f.box.minY >= box.maxY || f.box.maxY <= box.minY) continue;
            const piece = intersectConvex(own, f.ring), m = piece ? area(piece) : 0;
            if (!piece || m < 1e-9) continue;
            const [p, q, r] = f.ring, d = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x), a = ((f.z[1] - f.z[0]) * (r.y - p.y) - (f.z[2] - f.z[0]) * (q.y - p.y)) / d, b = ((f.z[2] - f.z[0]) * (q.x - p.x) - (f.z[1] - f.z[0]) * (r.x - p.x)) / d, c = centroid(piece);
            met += m;
            out.slope += m * Math.hypot(1, a, b);
            out.under += m * (f.z[0] + a * (c.x - p.x) + b * (c.y - p.y));
        }
    }
    const rest = Math.max(0, out.plan - met);
    return {plan: out.plan, slope: out.slope + rest, under: out.under + rest * far};
}
/** How large the surface of an area is, measured along it. */
function surfaceArea(s: ZoneShape, t: Triangles = s.surface): number {
    if (s.lies) return onGround(t, s.lies).slope;
    return trianglesArea(t) * (s.plane ? Math.hypot(1, s.plane.a, s.plane.b) : 1);
}
/** Metres of a closed line that lie in none of these rings. */
function freeLength(ring: readonly Pt[], within: readonly (readonly Pt[])[], height: (p: Pt) => number): number {
    const around = within.map(r => ({r, box: boundsOf(r)!}));
    let sum = 0;
    for (const [i, a] of ring.entries()) {
        const b = ring[(i + 1) % ring.length]!, box = boundsOf([a, b])!, gone: [number, number][] = [];
        for (const {r, box: o} of around) if (o.minX <= box.maxX && box.minX <= o.maxX && o.minY <= box.maxY && box.minY <= o.maxY) gone.push(...segmentInRegion(a, b, r));
        let at = 0;
        const free: [number, number][] = [];
        for (const [from, to] of gone.toSorted((x, y) => x[0] - y[0])) { if (from > at) free.push([at, from]); at = Math.max(at, to); }
        if (at < 1) free.push([at, 1]);
        for (const [from, to] of free) { const p = lerp(a, b, from), q = lerp(a, b, to); sum += Math.hypot(dist(p, q), height(q) - height(p)); }
    }
    return sum;
}
/** The sheet that goes into a hole: the smallest rectangle around it, deeper twice and with a margin. */
function sheet(ring: readonly Pt[], depth: number, margin: number): [number, number] {
    let best: [number, number] = [Infinity, Infinity];
    for (const [i, a] of ring.entries()) {
        const u = norm(sub(ring[(i + 1) % ring.length]!, a)), v = leftOf(u);
        if (!u.x && !u.y) continue;
        const xs = ring.map(p => dot(p, u)), ys = ring.map(p => dot(p, v)), w = Math.max(...xs) - Math.min(...xs), d = Math.max(...ys) - Math.min(...ys);
        if (w * d < best[0] * best[1]) best = [Math.max(w, d), Math.min(w, d)];
    }
    return [best[0] + 2 * depth + 2 * margin, best[1] + 2 * depth + 2 * margin];
}

export const STATE_NAMES: Record<Change, Text> = {new: {de: 'Neu', en: 'New'}, changed: {de: 'Geändert', en: 'Changed'}, stays: {de: 'Bleibt', en: 'Stays'}, goes: {de: 'Entfällt', en: 'Goes'}};
const STATES: readonly Change[] = ['new', 'changed', 'stays', 'goes'];

export interface CountOptions { /** only these things */ only?: ReadonlySet<Id>; /** what earthwork() found, which takes longer than all the rest and so comes from a worker */ earth?: EarthResult | null }
/** What the planned garden takes. Where today's was recorded each row says whether that is new, and what goes is a group of its own. */
export function quantities(shown: HomeDoc, {only, earth}: CountOptions = {}): Quantities {
    const doc = planOf(shown), today = asIsOf(shown), states = compareStates(shown), used = new Set<AssumeKey>();
    const all = count(doc, only, used, id => states?.get(id)?.change), rows = [...all.values()];
    if (today && states) {
        const gone = new Set([...states.values()].filter(c => (c.change === 'goes' || c.change === 'changed') && (!only || only.has(c.id))).map(c => c.id));
        for (const [key, r] of gone.size ? count(today, gone, new Set(), () => undefined) : []) {
            if (r.group === 'services') continue;
            const now = all.get(`${key}|changed`);
            if (now) { now.was = r.amount; continue; }
            rows.push({...r, group: 'demolition', key: `${QUANTITY_GROUPS.findIndex(g => g.id === r.group)} ${r.key}`, state: 'goes'});
        }
    }
    if (earth) rows.push(...earthRows(doc, today, earth, rows, only));
    const order: QuantityGroup[] = QUANTITY_GROUPS.map(g => g.id), there = rows.filter(r => r.amount > 1e-4);
    for (const r of there) if ((r.group === 'paving' || r.group === 'edging') && r.unit !== 'pcs' && r.state !== 'stays') { used.add('waste'); r.order = r.amount * (1 + assumed(doc, 'waste') / 100); }
    const at = (r: Quantity): number => (r.state ? STATES.indexOf(r.state) : 0);
    return {
        rows: there.toSorted((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || at(a) - at(b) || (a.key < b.key ? -1 : 1)),
        assumed: (Object.keys(ASSUME) as AssumeKey[]).filter(k => used.has(k)).map(key => ({...ASSUME[key], key, value: assumed(doc, key), own: doc.site.assume?.[key] !== undefined})),
    };
}

/** What an area is called in the list: as somebody named it, or after what it is. */
function areaName(z: Zone | undefined): Text {
    if (z?.name) return {de: z.name, en: z.name};
    const grown: Partial<Record<Zone['kind'], Text>> = {lawn: {de: 'Rasen', en: 'Lawn'}, meadow: {de: 'Blumenwiese', en: 'Flower meadow'}, soil: {de: 'Beet', en: 'Bed'}, flowerbed: {de: 'Beet', en: 'Bed'}, water: {de: 'Teich', en: 'Pond'}, pool: {de: 'Pool', en: 'Pool'}};
    return !z ? {de: 'Gelände daneben', en: 'Ground beside them'} : grown[z.kind] ?? finishName(z.finish);
}
function earthRows(doc: HomeDoc, today: HomeDoc | null, e: EarthResult, rows: readonly Quantity[], only?: ReadonlySet<Id>): Quantity[] {
    const out: Quantity[] = [], soil = soilOf(doc), loose = SOILS[soil.kind].loose, named = SOILS[soil.kind].name, moved = e.topsoilCut + e.topsoilFill + e.cut + e.fill;
    const row = (group: 'earth' | 'earthparts', key: string, what: Text, amount: number, factor: number | null, of: {area: number; guessed: number; doubt: number}, ids: Id[], note?: Text): void => {
        if (amount < 5e-3) return;
        const share = of.area ? of.guessed / of.area : 0, unsure: Text | null = of.doubt > 5e-3 ? both(l => `± ${num(of.doubt, l, 1)} m³${share > 0.005 ? ` (${Math.round(share * 100)} % ${l === 'de' ? 'geschätzt' : 'estimated'})` : ''}`) : null;
        const all = [note, {de: 'fest', en: 'firm'}, unsure].filter(Boolean) as Text[];
        out.push({group, key, what, amount, unit: 'm³', ...(factor ? {also: {amount: amount * factor, unit: 'm³ loose'}} : {}), note: both(l => all.map(x => x[l]).join(', ')), doubt: {share, plus: of.doubt}, ids});
    };
    if (moved > 5e-3 && !only) {
        // how much topsoil comes off is a matter of its depth and the area, not of the heights
        const sure = {area: 0, guessed: 0, doubt: 0}, ids = e.parts.flatMap(p => p.id ?? []), trench = rows.filter(r => r.group === 'base' && (r.key === '5 footing' || r.key === '6 haunch' || r.key === '7 bedding') && r.unit === 'm³' && (r.state === 'new' || r.state === 'changed')).reduce((m, r) => m + r.amount, 0);
        const top = balance(e.topsoilCut, e.topsoilFill, TOPSOIL_LOOSE), sub = balance(e.cut + trench, e.fill, loose), de = named.de, en = named.en;
        row('earth', '0', {de: 'Oberboden abtragen', en: 'Strip topsoil'}, top.cut, TOPSOIL_LOOSE, sure, ids, both(l => `${num(soil.topsoil * 100, l)} cm ${l === 'de' ? 'dick' : 'deep'}${doc.site.soil ? '' : l === 'de' ? ' angenommen' : ' assumed'}`));
        row('earth', '1', {de: 'Oberboden wieder auftragen', en: 'Put topsoil back'}, top.fill, null, sure, ids);
        row('earth', '2', {de: `Aushub: ${de}`, en: `Dig out: ${en}`}, e.cut, loose, e, ids);
        row('earth', '3', {de: 'Aushub für Fundamente und Einfassungen', en: 'Dig out for footings and edgings'}, trench, loose, sure, [], {de: 'nach den Annahmen', en: 'from the assumptions'});
        row('earth', '4', {de: 'Auffüllen', en: 'Fill up'}, sub.fill, null, e, ids);
        row('earth', '5', {de: 'Davon mit eigenem Aushub', en: 'Of that with what was dug out'}, sub.here, null, sure, []);
        row('earth', '6', {de: 'Oberboden abfahren', en: 'Carry topsoil away'}, top.away, TOPSOIL_LOOSE, sure, []);
        row('earth', '7', {de: `Abfahren: ${de}`, en: `Carry away: ${en}`}, sub.away, loose, e, []);
        row('earth', '8', {de: 'Oberboden anliefern', en: 'Bring topsoil'}, top.brought, TOPSOIL_LOOSE, sure, []);
        row('earth', '9', {de: 'Füllboden anliefern', en: 'Bring soil to fill up'}, sub.brought, loose, e, []);
    }
    for (const [i, p] of e.parts.entries()) {
        if (only && !(p.id && only.has(p.id))) continue;
        const z = p.id ? doc.zones[p.id] ?? today?.zones[p.id] : undefined, other = p.id && !z ? (doc.barriers[p.id] ?? today?.barriers[p.id] ? {de: 'Mauer', en: 'Wall'} : {de: 'Gartenstufen', en: 'Garden steps'}) : null;
        const name = other ?? areaName(z), at = String(i).padStart(3, '0'), ids = p.id ? [p.id] : [];
        row('earthparts', `${at} 0`, both(l => `${name[l]}: ${l === 'de' ? 'Abtrag' : 'cut'}`), p.cut + p.topsoilCut, null, p, ids);
        row('earthparts', `${at} 1`, both(l => `${name[l]}: ${l === 'de' ? 'Auftrag' : 'fill'}`), p.fill + p.topsoilFill, null, p, ids);
    }
    return out;
}

/** One state of the garden. `used` collects what was assumed for it. */
function count(doc: HomeDoc, only: ReadonlySet<Id> | undefined, used: Set<AssumeKey>, stateOf: (id: Id) => Change | undefined): Map<string, Quantity> {
    const level = groundLevel(doc), rows = new Map<string, Quantity>();
    const use = (k: AssumeKey): number => { used.add(k); return assumed(doc, k); };
    const mine = (id: Id): boolean => !only || only.has(id);
    const put = (q: Omit<Quantity, 'ids'>, id: Id): void => {
        const state = q.group === 'services' ? undefined : stateOf(id), key = `${q.group}|${q.key}${state ? `|${state}` : ''}`, was = rows.get(key);
        if (!was) { rows.set(key, {...q, ...(q.also ? {also: {...q.also}} : {}), ...(state ? {state} : {}), ids: [id]}); return; }
        was.amount += q.amount;
        if (was.also && q.also) was.also.amount += q.also.amount;
        if (!was.ids.includes(id)) was.ids.push(id);
    };
    const density: Record<'grit' | 'gravel' | 'ballast' | 'topsoil', AssumeKey> = {grit: 'tGrit', gravel: 'tGravel', ballast: 'tBallast', topsoil: 'tTopsoil'};
    const fill = (what: keyof typeof density, name: Text, size: Text | undefined, key: string, volume: number, id: Id, note: Text = {de: 'eingebaut und verdichtet', en: 'in place and compacted'}): void => {
        if (volume > 1e-6) put({group: 'base', key, what: name, ...(size ? {size} : {}), amount: volume, unit: 'm³', also: {amount: volume * use(density[what]), unit: 't'}, note}, id);
    };
    const look = (f: Finish): string => JSON.stringify([f.material, f.color ?? '', f.params ?? {}]);

    if (level) {
        const settings = zoneSettings(doc, level.id), house = levelRooms(doc, level.id).exteriors.map(r => offsetRing(r, 0.02));
        for (const [id, set] of settings) if (mine(id)) zone(doc.zones[id]!, set, house);
        const cuts = stepsAcross(doc, level.id), outside = (p: Pt): boolean => !inHouse(p, house);
        for (const b of Object.values(doc.barriers)) if (!b.hidden && b.levelId === level.id && mine(b.id) && b.points.length > 1 && outside(lerp(b.points[0]!, b.points[1]!, 0.5))) barrier(b, cuts);
        for (const s of Object.values(doc.stairs)) if (s.garden && !s.hidden && s.levelId === level.id && mine(s.id)) steps(s);
        for (const i of Object.values(doc.items)) {
            if (i.hidden || i.levelId !== level.id || !mine(i.id) || !outside(i)) continue;
            const type = itemType(i.type), own = speciesOf(i), plant = type && ['trees', 'shrubs'].includes(groupOf(type).id);
            if (!type || (!own && !plant)) continue;
            // as high as one sees it: what one buys is the nurseryman's size next to it
            const high = Math.round(i.h * 4) / 4 || 0.25;
            put({group: 'plants', key: `2 ${own?.id ?? i.type} ${high}`, what: own?.name ?? type.name, size: both(l => `${l === 'de' ? 'Höhe' : 'height'} ${num(high, l, 2)} m`), amount: 1, unit: 'pcs', ...(own ? {note: {de: own.botanical, en: own.botanical}} : {})}, i.id);
        }
    }
    services();

    return rows;

    function zone(z: Zone, set: ZoneSetting, house: readonly (readonly Pt[])[]): void {
        const s = zoneShape(z, set);
        if (!s.ground) return;
        const pieces = slabsOf(z), name = finishName(z.finish), size = format(z.finish), colour = look(z.finish);
        if (pieces.length) {
            put({group: 'paving', key: `3 step ${colour} ${z.stepping!.size}`, what: both(l => `${l === 'de' ? 'Trittplatten' : 'Stepping stones'}, ${materialDef(z.finish.material).name[l]}`), size: z.stepping!.round ? both(l => `Ø ${num(z.stepping!.size * 100, l)} cm`) : cm(z.stepping!.size, z.stepping!.size), amount: pieces.length, unit: 'pcs', finish: z.finish}, z.id);
            return;
        }
        if (z.stepping) return;
        const m2 = surfaceArea(s), cut = [...house, ...set.above.map(a => offsetRing(zoneRings(a).outer, -0.01)), ...(set.pits ?? [])];
        const climb = (p: Pt): number => (s.lies ? s.lies.height(p) : s.plane ? s.plane.a * p.x + s.plane.b * p.y : 0);
        if (z.kind === 'paving' || z.kind === 'deck' || z.kind === 'gravel') {
            put({group: 'paving', key: `${z.kind === 'paving' ? 0 : 1} ${colour}`, what: name, ...(size ? {size} : {}), amount: m2, unit: 'm²', finish: z.finish}, z.id);
            for (const [i, l] of layersOf(z).entries()) if (l.what !== 'slab' && l.thickness > 0) fill(l.what, LAYER_NAMES[l.what], cm(l.thickness), `${i} ${l.what} ${l.thickness.toFixed(3)}`, m2 * l.thickness, z.id);
        } else if (z.stream) put({group: 'water', key: `stream ${z.id}`, what: both(l => `${z.name ?? (l === 'de' ? 'Bachlauf' : 'Stream')}: ${l === 'de' ? 'Folie und Vlies' : 'liner and fleece'}`), amount: (trianglesArea(s.surface) + (s.rim ? trianglesArea(s.rim) : 0)) * 1.1, unit: 'm²', note: {de: 'mit 10 % für die Ränder', en: 'with 10 % for the edges'}}, z.id);
        else if (z.kind === 'pool' || z.kind === 'water') water(z, s);
        else {
            const grown = bedPlantsOf(doc, z.id), what: Text = z.kind === 'lawn' ? {de: 'Rasen', en: 'Lawn'} : z.kind === 'meadow' ? {de: 'Blumenwiese', en: 'Flower meadow'} : {de: 'Beetfläche', en: 'Bed area'};
            put({group: 'plants', key: `0 ${z.kind === 'soil' || z.kind === 'flowerbed' ? 'bed' : z.kind}`, what, amount: m2, unit: 'm²'}, z.id);
            for (const g of grown) if (g.count) put({group: 'plants', key: `1 ${g.species.id}`, what: g.species.name, size: {de: 'im Beet', en: 'in a bed'}, amount: g.count, unit: 'pcs', note: {de: g.species.botanical, en: g.species.botanical}}, z.id);
            for (const [i, l] of layersOf(z).entries()) if (l.what !== 'slab' && l.thickness > 0) fill(l.what, LAYER_NAMES[l.what], cm(l.thickness), `${i} ${l.what} ${l.thickness.toFixed(3)}`, m2 * l.thickness, z.id);
        }
        const rim = rimOf(z);
        if (!rim || !z.border) return;
        const metres = freeLength(z.polygon, cut, climb), style = z.edging ?? 'plain', edge = EDGING_NAMES[style], made = finishName(rim.finish);
        const what = style === 'plain' ? both(l => `${edge[l]}: ${made[l]}`) : edge;
        if (z.raised) {
            put({group: 'walls', key: `3 raised ${style} ${rim.width} ${(z.height + rim.height).toFixed(3)} ${look(rim.finish)}`, what: both(l => `${l === 'de' ? 'Hochbeet' : 'Raised bed'}: ${what[l]}`), size: both(l => `${num(rim.width * 100, l)} cm ${l === 'de' ? 'dick' : 'thick'}, ${num((z.height + rim.height) * 100, l)} cm ${l === 'de' ? 'hoch' : 'high'}`), amount: metres, unit: 'm', finish: rim.finish}, z.id);
            const inside = trianglesArea(s.surface), g = set.terrain, under = g ? onGround(s.surface, g).under : inside * doc.site.groundElevation;
            fill('topsoil', {de: 'Erde für Hochbeete', en: 'Soil for raised beds'}, undefined, '8 raised', inside * s.top - under, z.id, {de: 'gesetzt', en: 'settled'});
            return;
        }
        put({group: 'edging', key: `${style} ${rim.width} ${look(rim.finish)}`, what, size: both(l => `${num(rim.width * 100, l)} cm ${l === 'de' ? 'breit' : 'wide'}`), amount: metres, unit: 'm', finish: rim.finish}, z.id);
        if (IN_CONCRETE.has(style) && metres > 0) put({group: 'base', key: '6 haunch', what: {de: 'Beton für Einfassungen', en: 'Concrete for edgings'}, amount: metres * use('haunch'), unit: 'm³'}, z.id);
    }
    function water(z: Zone, s: ZoneShape): void {
        const pool = z.kind === 'pool', form = basinOf(z, s), depth = form ? form.deepest : use(pool ? 'poolDepth' : 'pondDepth'), m2 = trianglesArea(s.surface), guessed: Text = form ? {de: `tiefste Stelle ${num(depth, 'de', 2)} m`, en: `${num(depth, 'en', 2)} m at the deepest`} : {de: `aus der angenommenen Tiefe von ${num(depth, 'de', 2)} m`, en: `from the assumed depth of ${num(depth, 'en', 2)} m`};
        const ring = zoneRings(z).inner, round = ring.reduce((m, p, i) => m + dist(p, ring[(i + 1) % ring.length]!), 0), name: Text = pool ? {de: 'Pool', en: 'Pool'} : {de: 'Teich', en: 'Pond'};
        const row = (key: string, what: Text, amount: number, unit: Unit, more: Partial<Quantity> = {}): void => put({group: 'water', key: `${z.kind} ${z.id} ${key}`, what, amount, unit, ...more}, z.id);
        row('0', both(l => `${z.name ?? name[l]}: ${l === 'de' ? 'Wasserfläche' : 'water surface'}`), m2, 'm²');
        row('1', both(l => `${z.name ?? name[l]}: ${l === 'de' ? 'Wasser' : 'water'}`), form ? form.volume : m2 * depth, 'm³', {note: guessed});
        if (pool) row('2', both(l => `${z.name ?? name[l]}: ${l === 'de' ? 'Boden und Wände' : 'floor and walls'}`), form ? form.lined : m2 + round * depth, 'm²', {note: guessed});
        else { const [a, b] = sheet(ring, depth, use('liner')); row('2', both(l => `${z.name ?? name[l]}: ${l === 'de' ? 'Folie und Vlies' : 'liner and fleece'}`), a * b, 'm²', {size: both(l => `${num(a, l, 2)} × ${num(b, l, 2)} m`), note: guessed}); }
    }
    function barrier(b: Barrier, cuts: readonly (readonly Pt[])[]): void {
        const named = BARRIER_STYLES[b.kind].find(x => x.id === (b.kind === 'wall' ? wallStyle(b) : b.style)) ?? BARRIER_STYLES[b.kind][0]!;
        if (b.kind === 'hedge') {
            const n = hedgePlants(b), sp = hedgeSpecies(b), metres = hedgeLength(b), note = (botanical?: string): Text => both(l => `${botanical ? `${botanical}, ` : ''}${num(metres, l, 2)} m ${l === 'de' ? 'Hecke' : 'of hedge'}, ${num(b.height, l, 2)} m ${l === 'de' ? 'hoch' : 'high'}`);
            if (n) put({group: 'plants', key: `1h ${b.id}`, what: b.species === MIXED_HEDGE ? {de: 'Sträucher für eine gemischte Hecke', en: 'Shrubs for a mixed hedge'} : both(l => `${sp[0]!.name[l]} ${l === 'de' ? 'als Hecke' : 'as a hedge'}`), amount: n, unit: 'pcs', note: note(sp.length === 1 ? sp[0]!.botanical : undefined)}, b.id);
            else put({group: 'plants', key: `1h ${b.height}`, what: {de: 'Hecke', en: 'Hedge'}, size: both(l => `${num(b.height, l, 2)} m ${l === 'de' ? 'hoch' : 'high'}`), amount: metres, unit: 'm'}, b.id);
            return;
        }
        if (b.kind !== 'wall') {
            put({group: 'walls', key: `5 ${b.kind} ${named.id} ${b.height} ${look(b.finish ?? {material: ''})}`, what: named.name, size: both(l => `${num(b.height, l, 2)} m ${l === 'de' ? 'hoch' : 'high'}`), amount: runsOf(b).reduce((m, r) => m + r.length, 0), unit: 'm', ...(b.finish ? {finish: b.finish} : {})}, b.id);
            return;
        }
        const style = wallStyle(b), thick = wallThickness(b), lean = wallBatter(b), finish = b.finish ?? WALL_FINISH[style];
        let face = 0, volume = 0, length = 0;
        for (const r of wallProfile(doc, b, cuts)) for (const [i, q] of r.stations.entries()) {
            const p = r.stations[i - 1];
            if (!p) continue;
            const high = (x: typeof q): number => Math.max(0, x.top - Math.min(x.left, x.right)), l = q.s - p.s, a = high(p), c = high(q), m = (a + c) / 2;
            length += l;
            face += l * m;
            // it gets thinner upwards by `lean` a metre; the mean of h² over a straight piece is (a² + ac + c²) / 3
            volume += l * (thick * m - (lean * (a * a + a * c + c * c)) / 6);
        }
        if (length < 1e-6) return;
        const heavy = style === 'dry' || style === 'natural' ? 'tStone' : style === 'gabion' ? 'tGabion' : null;
        put({group: 'walls', key: `0 ${style} ${thick} ${look(finish)}`, what: both(l => (style === 'gabion' || style === 'palisade' || style === 'sleepers' || style === 'clinker' || style === 'plaster' ? `${l === 'de' ? 'Mauer' : 'Wall'}: ${named.name[l]}` : named.name[l])), size: both(l => `${num(thick * 100, l)} cm ${l === 'de' ? 'dick' : 'thick'}`), amount: face, unit: 'm²',
            also: heavy ? {amount: volume * use(heavy), unit: 't'} : style === 'blocks' || style === 'clinker' || style === 'plaster' ? {amount: volume, unit: 'm³'} : {amount: length, unit: 'm'}, note: {de: 'Ansicht über dem tieferen Gelände', en: 'face above the lower ground'}, finish}, b.id);
        const cap = wallCap(b);
        if (cap !== 'none') put({group: 'walls', key: `1 ${cap} ${look(capFinishOf(b))}`, what: CAP_NAMES[cap], amount: length, unit: 'm', finish: capFinishOf(b)}, b.id);
        if (ON_STONE.has(style)) fill('ballast', {de: 'Schotter unter Mauern', en: 'Crushed stone under walls'}, undefined, '7 bedding', length * (thick + 0.2) * use('bedding'), b.id);
        else put({group: 'base', key: '5 footing', what: {de: 'Beton für Mauerfundamente', en: 'Concrete for wall footings'}, amount: length * (thick + 0.1) * use('footing'), unit: 'm³', note: {de: 'Annahme, ersetzt keine Statik', en: 'assumed, no structural design'}}, b.id);
    }
    function steps(s: Stair): void {
        const l = stairLayoutOf(doc, s), kind = s.garden!, each = Math.round(l.facts.rise * 200) / 200, going = Math.round(l.facts.going * 200) / 200;
        const at = {block: [s.width, going, each], slab: [s.width, going + 0.02, 0.06], riser: [s.width, 0.07, each + 0.2], sleeper: [s.width, 0.14, each + 0.2]}[kind];
        put({group: 'walls', key: `2 ${kind} ${at.join(' ')} ${look(s.treads)}`, what: STEP_NAMES[kind], size: cm(...at), amount: l.facts.steps, unit: 'pcs', finish: s.treads}, s.id);
        if (s.cheeks) put({group: 'walls', key: '2c', what: {de: 'Wangen der Gartenstufen', en: 'Cheek walls of garden steps'}, amount: [l.left, l.right].reduce((m, side) => m + side.reduce((n, p, i) => (i ? n + dist(p, side[i - 1]!) : n), 0), 0), unit: 'm'}, s.id);
        fill('ballast', {de: 'Schotter unter Gartenstufen', en: 'Crushed stone under garden steps'}, undefined, '7 steps', area(l.outline) * use('stepBase'), s.id);
    }
    function services(): void {
        const of = (v: {id: Id; hidden?: boolean}): boolean => !v.hidden && mine(v.id), part = {lines: Object.fromEntries(Object.entries(doc.lines).filter(([, v]) => of(v))), items: Object.fromEntries(Object.entries(doc.items).filter(([, v]) => of(v)))};
        const list = materialOf(part);
        for (const [i, l] of list.lines.entries()) {
            const ids = Object.values(part.lines).filter(x => x.medium === l.medium && x.kind === l.kind && x.diameter === l.diameter && (x.kind === 'drip' ? x.spacing ?? DRIP_SPACING : undefined) === l.spacing).map(x => x.id);
            rows.set(`services|0 ${String(i).padStart(4, '0')}`, {group: 'services', key: `0 ${String(i).padStart(4, '0')}`, what: lineSpec(l).name, size: both(g => `Ø ${num(l.diameter * 1000, g)} mm`), amount: l.metres, unit: 'm', ids});
        }
        for (const x of list.things) rows.set(`services|1 ${x.type}`, {group: 'services', key: `1 ${x.type}`, what: itemType(x.type)!.name, amount: x.count, unit: 'pcs', ids: Object.values(part.items).filter(i => i.type === x.type).map(i => i.id)});
    }
}

/** What may be added up in a group: areas of paving, metres of edging, and the weight that has to be brought. Only where there is more than one row of it. */
export function sumsOf(rows: readonly Quantity[]): {unit: Unit; amount: number; order?: number}[] {
    const out = new Map<Unit, {unit: Unit; amount: number; order?: number; n: number}>();
    // what stays is there already
    for (const r of rows) if (r.state !== 'stays') for (const x of [{unit: r.unit, amount: r.amount, order: r.order}, ...(r.also ? [{...r.also, order: undefined}] : [])]) {
        const s = out.get(x.unit) ?? {unit: x.unit, amount: 0, n: 0};
        s.amount += x.amount;
        if (x.order !== undefined) s.order = (s.order ?? 0) + x.order;
        s.n++;
        out.set(x.unit, s);
    }
    const group = rows[0]?.group, fits: Partial<Record<QuantityGroup, readonly Unit[]>> = {paving: ['m²'], base: ['t'], edging: ['m'], plants: ['pcs']};
    return [...out.values()].filter(s => s.n > 1 && group && fits[group]?.includes(s.unit)).map(({unit, amount, order}) => ({unit, amount, ...(order === undefined ? {} : {order})}));
}
