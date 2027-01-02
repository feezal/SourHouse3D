// The house as a whole: blocks with storeys and a roof, adding and removing storeys, their heights.
import {cross, dist, dot, leftOf, mul, add, norm, r4, rad, roundPt, signedArea, sub} from '../../geom/vec.ts';
import {lowEdges, roofPreset, type RoofKind, type RoofPresetOptions} from '../../geom/roof.ts';
import {t} from '../../i18n/index.ts';
import {DEFAULTS, floorToFloor, newId, newLevel} from '../doc.ts';
import type {HomeDoc, Id, Level, Pt, Roof, Wall} from '../types.ts';
import {bodyWalls, type BodyWall} from './body.ts';
import {axisSegments, enclosed, outerWalls, plainWalls} from './lines.ts';
import {addRectangle, rectPoints, type Rect} from './walls.ts';
import '../strings.ts';

/** The usual name of the storey at a place in the stack: cellar, ground floor, 1st floor… */
export function levelName(doc: HomeDoc, elevation: number, attic = false): string {
    if (attic) return t('level.attic');
    if (elevation < -0.5) {
        const n = doc.levels.filter(l => l.elevation < -0.5 && l.elevation > elevation + 0.01).length;
        return n === 0 ? t('level.cellar') : t('level.cellar.n', {n: n + 1});
    }
    const n = doc.levels.filter(l => l.elevation > -0.5 && l.elevation < elevation - 0.01).length;
    return n === 0 ? t('level.ground') : n === 1 ? t('level.upper') : t('level.upper.n', {n});
}

export interface HouseShape {
    /** storeys with full walls */
    full: number;
    /** knee wall of an attic above them, null = the roof sits on the last full storey */
    knee: number | null;
}
/**
 * The storeys that belong to a height of the eaves above the ground floor (pulling the eaves up): between a bungalow (2.50 m) and an
 * attic with a knee wall of 0.30…1.80 m there is nothing useful, so the nearer of the two is taken.
 */
export function shapeForHeight(height: number, clear: number = DEFAULTS.levelHeight, slab: number = DEFAULTS.slab, floors: readonly number[] = []): HouseShape {
    // storeys that are there keep their floors, further ones are stacked on top
    const floor = (n: number): number => floors[n] ?? (n === 0 ? 0 : floor(n - 1) + clear + slab);
    let best: HouseShape = {full: 1, knee: null}, miss = Infinity;
    for (let n = 1; n <= 12; n++) {
        const flat = Math.abs(height - (floor(n - 1) + clear));
        if (flat < miss) [best, miss] = [{full: n, knee: null}, flat];
        const knee = Math.min(1.8, Math.max(0.3, height - floor(n))), attic = Math.abs(height - floor(n) - knee);
        if (attic < miss) [best, miss] = [{full: n, knee: r4(knee)}, attic];
    }
    return best;
}

export interface BlockOptions extends Partial<HouseShape> {
    thickness?: number;
    /** the storey it stands on; default: the ground floor */
    levelId?: Id;
    roof?: RoofKind | 'none';
    pitch?: number;
    overhang?: number;
    overhangGable?: number;
}
export interface BlockResult { levels: Id[]; walls: Id[]; shared: Id[]; roof: Id | null }

/**
 * A house body in one gesture: `rect` is its OUTSIDE. Writes ordinary walls, storeys and a roof. Against a house that is already
 * there it docks: the wall between is shared, nothing is built inside, the roof runs into the other one.
 */
/** The edge of a new footprint that stands against the house: a little further out one is inside it. −1: it stands alone. */
export function dockedEdge(walls: readonly Wall[], footprint: readonly Pt[], thickness: number = DEFAULTS.outerWallThickness): number {
    const segments = axisSegments(walls), side = signedArea(footprint) > 0 ? 1 : -1;
    return footprint.findIndex((p, k) => {
        const q = footprint[(k + 1) % footprint.length]!;
        return enclosed(add(mul(add(p, q), 0.5), mul(leftOf(norm(sub(q, p))), side * (thickness + 0.05))), segments);
    });
}
/** How a roof stands that is docked to a wall: its gable faces away from the house, a lean-to falls away from it. */
export function dockedOptions(docked: number): RoofPresetOptions {
    return docked < 0 ? {} : {gables: [docked, (docked + 2) % 4], eaveEdge: (docked + 2) % 4};
}

export function addHouseBlock(draft: HomeDoc, rect: Rect, opts: BlockOptions = {}): BlockResult {
    const {thickness = DEFAULTS.outerWallThickness, full = 1, knee = 0.75, roof: kind = 'gable'} = opts;
    const out: BlockResult = {levels: [], walls: [], shared: [], roof: null};
    let i = Math.max(0, draft.levels.findIndex(l => (opts.levelId ? l.id === opts.levelId : l.elevation >= -0.01)));
    for (let k = 0; k < full + (knee === null ? 0 : 1); k++, i++) {
        if (!draft.levels[i]) {
            const below = draft.levels[i - 1];
            const elevation = below ? r4(below.elevation + below.height + DEFAULTS.slab) : 0;
            draft.levels.push(newLevel(levelName(draft, elevation, k === full), elevation));
        }
        out.levels.push(draft.levels[i]!.id);
    }
    const top = draft.levels[i - 1]!;
    const c = rectPoints(rect);
    let docked = -1;
    for (const id of out.levels) {
        const before = plainWalls(draft, id);
        const r = addRectangle(draft, id, rect, {thickness, line: 'outside', outsideOnly: true});
        out.walls.push(...r.walls);
        out.shared.push(...r.shared);
        if (before.length === 0 || docked >= 0) continue;
        docked = dockedEdge(before, c, thickness);
    }
    if (kind === 'none') return out;
    const id = newId('roof'), eave = r4(knee ?? top.height);
    let footprint = c.map(roundPt);
    const options: RoofPresetOptions = {...(opts.pitch === undefined ? {} : {pitch: opts.pitch}), ...dockedOptions(docked)};
    const shape = roofPreset(kind, footprint, options);
    if (docked >= 0 && kind === 'hip') shape.edges[docked] = {...shape.edges[docked]!, type: 'gable'};
    if (docked >= 0 && kind !== 'flat' && kind !== 'shed') footprint = runInto(draft, footprint, docked, shape.edges, eave, top.id);
    draft.roofs[id] = {
        id, levelId: top.id, footprint, ...shape, eave, thickness: 0.28,
        overhang: opts.overhang ?? 0.5, overhangGable: opts.overhangGable ?? 0.3, covering: {...DEFAULTS.roof}, gutters: true,
    };
    out.roof = id;
    return out;
}

/** What the form of a roof looks like from its edges; null when it is a mixture. */
export function roofKindOf(roof: Roof): RoofKind | null {
    if (roof.flatTop !== undefined && roof.flatTop < 0.01) return 'flat';
    if (roof.mansard) return 'mansard';
    const n = (type: Roof['edges'][number]['type']) => roof.edges.filter(e => e.type === type).length;
    if (n('halfhip')) return n('gable') ? null : 'halfhip';
    if ((n('slope') === 1 && roof.edges.length > 2) || lowEdges(roof).length) return 'shed';
    if (n('gable')) return 'gable';
    const now = JSON.stringify(roof.edges.map(e => e.pitch.toFixed(3)));
    const tent = roofPreset('pyramid', roof.footprint, {pitch: Math.max(...roof.edges.map(e => e.pitch))}).edges;
    return new Set(roof.edges.map(e => e.pitch.toFixed(3))).size > 1 && now === JSON.stringify(tent.map(e => e.pitch.toFixed(3))) ? 'pyramid' : 'hip';
}

/** Another form for the same roof: footprint, eaves, covering, dormers stay, and between pitched forms the pitch and the ridge's direction too. */
export function setRoofKind(draft: HomeDoc, roofId: Id, kind: RoofKind, opts: RoofPresetOptions = {}): void {
    const roof = draft.roofs[roofId];
    if (!roof || roof.locked) return;
    const pitched = (k: RoofKind | null) => k === null || k === 'gable' || k === 'hip' || k === 'halfhip';
    const footprint = roof.footprint.map(p => ({x: p.x, y: p.y}));
    const slope = roof.edges.find(e => e.type === 'slope'), ends = roof.edges.flatMap((e, i) => (e.type === 'slope' ? [] : [i]));
    const was = roofKindOf(roof), keep: RoofPresetOptions = {};
    if (pitched(was)) {
        if (pitched(kind) && slope) keep.pitch = slope.pitch;
        if (ends.length) keep.gables = ends;
    }
    Object.assign(roof, roofPreset(kind, footprint, {...keep, ...opts}));
}

/** Lengthens the docked end of a footprint until its ridge meets the slope of the roof next to it. */
export function runInto(draft: HomeDoc, footprint: Pt[], docked: number, edges: Roof['edges'], eave: number, levelId: Id): Pt[] {
    const p = footprint[docked]!, q = footprint[(docked + 1) % 4]!;
    const d = norm(sub(q, p)), n = leftOf(d), mid = mul(add(p, q), 0.5);
    const side = edges[(docked + 1) % 4]!;
    const ridge = eave + (side.type === 'slope' ? (dist(p, q) / 2) * Math.tan(rad(side.pitch)) : 0);
    for (const r of Object.values(draft.roofs)) {
        if (r.levelId !== levelId) continue;
        for (let i = 0; i < r.footprint.length; i++) {
            const a = r.footprint[i]!, b = r.footprint[(i + 1) % r.footprint.length]!, e = r.edges[i];
            const ed = norm(sub(b, a));
            if (e?.type !== 'slope' || Math.abs(cross(ed, d)) > 0.01 || Math.abs(dot(sub(a, mid), n)) > 0.4) continue;
            const depth = Math.max(...r.footprint.map(v => dot(sub(v, mid), n)));
            const need = (ridge - r.eave) / Math.tan(rad(e.pitch));
            const run = Math.max(0, Math.min(need, depth / 2));
            return footprint.map((v, k) => (k === docked || k === (docked + 1) % 4 ? roundPt(add(v, mul(n, run))) : v));
        }
    }
    return footprint;
}

export interface AddLevelOptions {
    /** default: the current top storey for 'above', the lowest for 'below' */
    of?: Id;
    name?: string;
    height?: number;
    slab?: number;
    /** default true */
    copyWalls?: boolean;
    /** the storey is made for this roof: it goes up, and what it covers gets walls */
    roof?: Id;
}

/** A new storey with the outside walls of the one next to it. What is above moves up, and so does the roof. */
export function addLevel(draft: HomeDoc, where: 'above' | 'below', opts: AddLevelOptions = {}): Id {
    const i = opts.of ? draft.levels.findIndex(l => l.id === opts.of) : where === 'above' ? draft.levels.length - 1 : 0;
    const ref = draft.levels[i];
    const height = opts.height ?? DEFAULTS.levelHeight, slab = opts.slab ?? DEFAULTS.slab;
    if (!ref) {
        const l = newLevel(opts.name ?? levelName(draft, 0), 0, height, slab);
        draft.levels.push(l);
        return l.id;
    }
    let level: Level;
    const down = r4(ref.elevation - ref.slab - height);
    // between two storeys the upper one gives the outline; otherwise the body of the house does: an annexe of one storey stays one
    const over = where === 'above' ? draft.levels[i + 1] : undefined, between = over ? bodyWalls(draft, over.id, {all: true}) : [];
    const pattern = between.length ? between : bodyWalls(draft, ref.id, {buried: where === 'below' && down < -0.01, ...(opts.roof ? {roof: opts.roof} : {})});
    if (where === 'above') {
        const elevation = r4(ref.elevation + ref.height + slab), above = draft.levels[i + 1];
        const lift = above ? r4(elevation + height + above.slab - above.elevation) : 0;
        for (const l of draft.levels.slice(i + 1)) l.elevation = r4(l.elevation + lift);
        level = newLevel(opts.name ?? levelName(draft, elevation), elevation, height, slab);
        draft.levels.splice(i + 1, 0, level);
        if (!above) for (const r of Object.values(draft.roofs)) if (r.levelId === ref.id && (r.id === opts.roof || carriesRoof(pattern, r))) r.levelId = level.id;
    } else {
        // the storeys below go further down; what is above the ground stays where it is
        const elevation = down, below = draft.levels[i - 1];
        const drop = below ? r4(below.elevation + below.height + slab - elevation) : 0;
        for (const l of draft.levels.slice(0, i)) l.elevation = r4(l.elevation - drop);
        level = newLevel(opts.name ?? levelName(draft, elevation), elevation, height, slab);
        draft.levels.splice(i, 0, level);
    }
    if (opts.copyWalls ?? true) for (const w of pattern) {
        const id = newId('wall');
        draft.walls[id] = {...w, id, levelId: level.id};
    }
    return level.id;
}
/** Does the roof sit on walls that are copied upwards? A roof over a garage, a porch or a carport stays where it is. */
function carriesRoof(walls: readonly BodyWall[], roof: Roof): boolean {
    const segments = axisSegments(walls);
    const c = roof.footprint.reduce(add, {x: 0, y: 0});
    return enclosed(mul(c, 1 / roof.footprint.length), segments);
}

/** Removes a storey and everything on it; what is above comes down. The last one stays. */
export function removeLevel(draft: HomeDoc, levelId: Id): boolean {
    const i = draft.levels.findIndex(l => l.id === levelId);
    const level = draft.levels[i];
    if (!level || draft.levels.length < 2) return false;
    const below = draft.levels[i - 1], drop = floorToFloor(draft, levelId);
    // the roof of the top storey goes down with it instead of being lost
    if (below && i === draft.levels.length - 1) for (const r of Object.values(draft.roofs)) if (r.levelId === levelId) {
        r.levelId = below.id;
        r.eave = r4(Math.max(r.eave, below.height));
    }
    // a cellar leaves nothing above it hanging: only storeys above the ground come down
    const down = level.elevation >= -0.01;
    if (down) for (const l of draft.levels.slice(i + 1)) l.elevation = r4(l.elevation - drop);
    else for (const l of draft.levels.slice(0, i)) l.elevation = r4(l.elevation + drop);
    for (const [id, w] of Object.entries(draft.walls)) {
        if (w.levelId !== levelId) continue;
        for (const [k, o] of Object.entries(draft.openings)) if (o.wallId === id) delete draft.openings[k];
        delete draft.walls[id];
    }
    for (const [id, r] of Object.entries(draft.roofs)) if (r.levelId === levelId) dropRoof(draft, id);
    for (const rec of [draft.rooms, draft.stairs, draft.items, draft.zones, draft.barriers, draft.lines, draft.dimensions, draft.underlays]) {
        for (const [id, e] of Object.entries(rec)) if (e.levelId === levelId) delete rec[id];
    }
    draft.levels.splice(i, 1);
    return true;
}
export function dropRoof(draft: HomeDoc, roofId: Id): void {
    for (const rec of [draft.dormers, draft.roofWindows]) for (const [id, x] of Object.entries(rec)) if (x.roofId === roofId) delete rec[id];
    delete draft.roofs[roofId];
}

/** What would be lost with a storey: everything on it but the outside walls. */
export function contentsOf(doc: HomeDoc, levelId: Id): number {
    const walls = plainWalls(doc, levelId), outer = new Set(outerWalls(walls).map(w => w.id)), ids = new Set(walls.map(w => w.id));
    const roofs = new Set(Object.values(doc.roofs).filter(r => r.levelId === levelId).map(r => r.id));
    return walls.filter(w => !outer.has(w.id)).length
        + Object.values(doc.openings).filter(o => ids.has(o.wallId)).length
        + [doc.items, doc.stairs, doc.zones, doc.barriers, doc.lines].reduce((n, rec) => n + Object.values(rec).filter(e => e.levelId === levelId).length, 0)
        + [doc.dormers, doc.roofWindows].reduce((n, rec) => n + Object.values(rec).filter(e => roofs.has(e.roofId)).length, 0);
}

/**
 * Pulls the eaves of a roof to a height above the ground floor. Between a knee wall and the next full storey, storeys come and go;
 * one that has anything in it is not taken away: `stoppedBy` then says how many things are there.
 */
export function setEavesHeight(draft: HomeDoc, roofId: Id, height: number): HouseShape & {stoppedBy: number} {
    const roof = draft.roofs[roofId], none = {full: 0, knee: null, stoppedBy: 0};
    const ground = Math.max(0, draft.levels.findIndex(l => l.elevation >= -0.01));
    let i = draft.levels.findIndex(l => l.id === roof?.levelId);
    if (!roof || roof.locked || i < ground || !Number.isFinite(height)) return none;
    const base = draft.levels[ground]!.elevation, attic = t('level.attic');
    let shape = shapeForHeight(height, DEFAULTS.levelHeight, DEFAULTS.slab, draft.levels.slice(ground, i + 1).map(l => l.elevation - base));
    const count = () => shape.full + (shape.knee === null ? 0 : 1);
    let stoppedBy = 0;
    while (i - ground + 1 > count()) {
        stoppedBy = contentsOf(draft, roof.levelId);
        // storeys above the roof (another part of the house is higher) hold it too
        if (stoppedBy > 0 || i < draft.levels.length - 1) break;
        removeLevel(draft, roof.levelId);
        i--;
    }
    if (i - ground + 1 > count()) shape = i === ground ? {full: 1, knee: null} : {full: i - ground, knee: 0.3};
    while (i - ground + 1 < count()) {
        const old = draft.levels[i]!;
        if (old.name === attic) old.name = levelName(draft, old.elevation);
        const above = draft.levels[i + 1];
        if (above) roof.levelId = above.id;
        else roof.levelId = addLevel(draft, 'above', {of: old.id, roof: roofId});
        i++;
    }
    const level = draft.levels[i]!;
    if (shape.knee === null && level.name === attic) level.name = levelName(draft, level.elevation);
    if (shape.knee !== null && i > ground && level.name === levelName(draft, level.elevation)) level.name = attic;
    roof.eave = r4(shape.knee ?? level.height);
    return {...shape, stoppedBy};
}

/** The clear height. Storeys above move, and what hangs on the ceiling, and a roof that sits on this storey's full walls. */
export function setLevelHeight(draft: HomeDoc, levelId: Id, height: number): void {
    const i = draft.levels.findIndex(l => l.id === levelId), level = draft.levels[i];
    if (!level || !Number.isFinite(height)) return;
    const old = level.height, next = r4(Math.max(0.5, height)), diff = next - old;
    level.height = next;
    for (const l of draft.levels.slice(i + 1)) l.elevation = r4(l.elevation + diff);
    for (const r of Object.values(draft.roofs)) if (r.levelId === levelId && r.eave >= old - 0.01) r.eave = r4(r.eave + diff);
    for (const it of Object.values(draft.items)) {
        if (it.levelId === levelId && it.elevation > 0.5 && Math.abs(it.elevation + it.h - old) < 0.03) it.elevation = r4(it.elevation + diff);
    }
}
/** The same from floor to floor. */
export function setFloorToFloor(draft: HomeDoc, levelId: Id, height: number): void {
    const level = draft.levels.find(l => l.id === levelId);
    if (level) setLevelHeight(draft, levelId, level.height + height - floorToFloor(draft, levelId));
}
