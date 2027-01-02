// What the assistant can do to a house: a list of operations, each checked and carried out on its own, through the same commands the
// tools use. Works on a document of its own (`Bench`); the caller takes the result over as one undo step.
//
// The model speaks in plan coordinates and in sides of the plan (top, right, bottom, left); left and right of a wall, edge numbers and
// positions along an axis are worked out here, because that is where a model that cannot see goes wrong.
import {basinOf} from '../geom/basin.ts';
import {isWater} from '../geom/zone-rings.ts';
import {zoneSettings, zoneShape} from '../geom/outside.ts';
import {deckOfPool, setBasin, setBasinPart, setDeckWidth, surroundPool} from '../model/commands/water.ts';
import {HEDGE_SPECIES, MIXED_HEDGE, NEW_HEDGE} from '../geom/planting.ts';
import {MIXES} from '../catalog/plants/low.ts';
import {isPlantable, resolvePlanting, setHedgeSpecies} from '../model/commands/planting.ts';
import {hedgeKind, hedgeText, IN_BEDS, plantingOf, plantingText} from './planting.ts';
import {footOf, hangs} from '../geom/hanging.ts';
import {overRoof} from '../geom/roofline.ts';
import {BARRIER_STYLES, barsOf} from '../build/barriers.ts';
import {downpipes} from '../build/roofs.ts';
import {findItems} from '../catalog/search.ts';
import {kindsOf} from '../catalog/spread.ts';
import {allItemTypes, freshOf, itemType, lightsOf, resolveParams, reshaped} from '../catalog/index.ts';
import {plugsOf} from '../catalog/charging.ts';
import {LINE_KINDS, MEDIA, sunkBy} from '../catalog/tech.ts';
import {readGrid, strangeSizes, withSize} from '../catalog/grid.ts';
import type {GridKind} from '../catalog/grid.ts';
import type {GridParam, ItemType, ParamSpec, Params} from '../catalog/types.ts';
import {newFaults, type CoverFault} from '../geom/roof-rest.ts';
import {intersectConvex, positive} from '../geom/clip.ts';
import {ceilingAt, onRoof, standsInRoof} from '../geom/on-roof.ts';
import {underEave} from '../catalog/eaves.ts';
import {intoWater} from '../catalog/at-water.ts';
import {intoRoof, stemOf} from '../catalog/on-roofs.ts';
import {onRamp} from '../geom/foot-lines.ts';
import {isSloped, putHeights} from '../geom/slope.ts';
import {BLOCK_SIZES, blockGrid, evenSizes} from '../geom/glass-blocks.ts';
import {openingDefaults, openingPlace, openingSpecs, sashRangeOf, sashesOf} from '../geom/openings.ts';
import {shutterBlock} from '../geom/shutter-room.ts';
import {slideBlock, type SlideBlock} from '../geom/slide-room.ts';
import {SLIDE_LEAVES, SLIDE_RUNS} from '../geom/sliding.ts';
import {LEAST_HEART} from '../geom/shutters.ts';
import {BAR_GAP} from '../geom/bars.ts';
import {BARRIER_DEFAULTS, ZONE_DEFAULTS, groundLevel, standingHeight} from '../geom/outside.ts';
import {MOST_WINDOWS, dormerFace, dormerWindows, shuttersFit} from '../geom/dormer-windows.ts';
import {CUT_DEPTH, CUT_FRONT, dormerDefaults, dormerPitch, roofCover, roofPreset, roofWindowDefaults, roofWindowFrame, slopeSpan, type RoofKind} from '../geom/roof.ts';
import {atHatch, clearOf, fitReach, FOLDING, foldStair, hatchPlace, isFolding, newFolding, reachFor} from '../geom/folding-stair.ts';
import {roofCuts, windowStorey} from '../geom/roof-storeys.ts';
import {region, trianglesArea} from '../geom/region.ts';
import {isOpenAbove, isPlainName, levelRooms} from '../geom/rooms.ts';
import {betterStepsFor, mirrorSegments, stairFactsOf, stairHintText, stairLayoutOf, stairPreset, stairPresets, stairStrip, stripLeast, stripStair, type StairEnd} from '../geom/stairs.ts';
import {replaced} from '../tools/replace.ts';
import {add, area, boundsOf, centroid, cross, dist, dot, leftOf, mul, nearestOnSegment, norm, pointInPolygon, r4, rad, rotate, roundPt, signedArea, sub} from '../geom/vec.ts';
import {pathPolygons} from '../io/sh3d-import/path.ts';
import {allMaterials, hasMaterial, materialDef} from '../materials/index.ts';
import {directionOf, likelySlope} from '../model/commands/slopes.ts';
import {
    addHouseBlock, recordAsIs, addLandline, addSpot, seatZone, slopedPlot, addLevel, addRectangle, addWallChain, assetsOf, axisLength, canBeOff, clearParts, dropRoof, faceSpan, hangOnRoof, hiddenWindows, itemCorners, liftWindows, moveWallLine, outerSide, paintSurface, partsOn, PARTS, plainWalls, putDormerWindows, remove, removeLevel, resizeItem, ridersOf,
    modelStair, roofToStorey, newCut, raiseForDoor, setDormerKind, terraceOfCut, withDoor, setEavesHeight, setLevelHeight, setOff, setOpeningType, setSlide, setPitch, setRidge, setRoofKind, setRoomSize, setThickness, setWallLength, setWindowCount, setBase, splitWall, stairBehind, usualFoot, stairsFromModels, takeOver, takeStairLook, wallsCollide, type Converted, type Part,
    PATH, setEdging, setRaised, type Edging} from '../model/commands/index.ts';
import {putShape} from '../geom/shape.ts';
import {EDGINGS} from '../geom/garden-looks.ts';
import {COLLECTION, DEFAULTS, floorToFloor, levelAbove, levelOf, newId, onLevel} from '../model/doc.ts';
import type {OfferSet} from '../materials/offers.ts';
import {beforeEdge, gardenSteps, holdEdges} from '../model/commands/garden.ts';
import {STEP_FINISH} from '../geom/garden-looks.ts';
import {wallThickness} from '../geom/garden-walls.ts';
import {asShutter, coatOf, openingSet} from '../model/coats.ts';
import {NOTES, setNote} from '../model/notes.ts';
import type {Recipe} from '../model/store.ts';
import type {Barrier, BlockSize, Coat, Dormer, DormerWindow, EntityKind, EntityRef, Finish, HeightFrom, HomeDoc, Id, Item, Opening, OpeningType, Pt, Roof, RoofFoot, RoofWindow, Room, Shutter, ShutterStyle, Slide, Stair, StairPreset, Wall, Zone, ZoneKind} from '../model/types.ts';
import {areaText, at, atticStairText, dormerWindowsText, facing, finishText, gatesText, modelNamed, n, plugsText, portsText, roofWindowText, said, slopeText, surfacesText, typeName} from './describe.ts';
import {changeLine, layLine, leftLoose, linesAt, sortsText, type LineFields} from './lines.ts';
import {layTerrace, oldRoof, takeAway, terraceText, type TerraceWish} from './terraces.ts';
import {Problem, type Other, type Refs} from './refs.ts';
import {bool, fault, int, list, num, obj, oneOf, str, type Schema} from './schema.ts';

type Args = Record<string, unknown>;
export type Derive = (base: HomeDoc, recipe: Recipe) => HomeDoc;

/** Another house to copy from, as it was read for this list of operations. `missing`: models and pictures whose bytes cannot be had */
export interface Source { other: Other; doc: HomeDoc; missing: readonly Id[] }

/** The document while a list of operations is carried out. */
export class Bench {
    doc: HomeDoc;
    readonly refs: Refs;
    /** the storey that is meant when none is named */
    readonly levelId: Id;
    readonly #derive: Derive;
    notes: string[] = [];
    /** what of the operation could not be done, and why */
    left = '';
    /** operations used seldom whose fields were given wrong: the answer then brings their description along */
    readonly misread = new Set<string>();
    /** the storeys that were worked on, for the view to go there */
    readonly touched = new Set<Id>();
    /** the lines that were laid or changed: the person is to see them */
    readonly laid = new Set<Id>();
    /** the other house of this name; throws a Problem when there is none */
    readonly source: (house: string) => Source;
    constructor(doc: HomeDoc, levelId: Id, refs: Refs, derive: Derive, source: (house: string) => Source = () => { throw new Problem('other houses cannot be read here'); }) {
        this.source = source;
        this.doc = doc;
        this.levelId = levelId;
        this.refs = refs;
        this.#derive = derive;
    }
    change(recipe: Recipe): void {
        this.doc = this.#derive(this.doc, recipe);
    }
    note(text: string): void {
        this.notes.push(text);
    }
}

// ---- pieces of the schemas ----------------------------------------------------------------------------------------------

const SIDES = ['top', 'right', 'bottom', 'left'] as const;
type Side = (typeof SIDES)[number];
const DIR: Record<Side, Pt> = {top: {x: 0, y: -1}, right: {x: 1, y: 0}, bottom: {x: 0, y: 1}, left: {x: -1, y: 0}};
const POINT: Schema = list(num(), '[x, y] in plan metres', 2, 2);
const COLOR = str('#rrggbb');
const PARAMS: Schema = {type: 'object', description: 'only the parameters listed for it', additionalProperties: true};
const FINISH: Schema = obj({
    material: str('id from the material list'), color: COLOR, preset: str('a preset of the material'), params: PARAMS, rotation: num('laying direction in degrees'),
}, ['material'], 'a surface');
/** of a slot of a thing: it has a material of its own, so one may be left out */
const SLOT_FINISH: Schema = {...FINISH, required: []};
const LEVEL = str();
const AS = str();
const ONLY = bool('the finish ends where the room does that seen_from is in, also when the wall runs on: it is divided there');
const THROUGH = bool('it keeps its height and stands out of the roof (fire wall, parapet)');
const BARS = num('widest clear gap between two bars, rails or pickets, at most 0.12 where children are', BAR_GAP.min, BAR_GAP.max);
const SHUTTER = oneOf(['none', 'roller', 'venetian', 'awning', 'hinged'], 'hinged: Klappläden');
/** What hangs before a window; the last four only hinged ones have. */
const SHADE: Record<string, Schema> = {
    shutter: SHUTTER, shutter_color: COLOR, shutter_closed: num('0 open … 1 shut', 0, 1),
    shutter_finish: FINISH, shutter_style: oneOf(['panel', 'louvre', 'boards', 'heart'], 'panel: louvres over panels'), heart: num('its height, default 0.1', LEAST_HEART, 0.5), shutter_leaves: int('', 1, 2),
};
function shadeIn(was: Shutter | undefined, a: Args): Shutter | undefined {
    if (a['shutter'] === 'none') return undefined;
    const out = has(a, 'shutter') ? asShutter(was, a['shutter'] as Shutter['kind']) : was && {...was}, said = Object.keys(SHADE).filter(k => k !== 'shutter' && has(a, k));
    if (!out) {
        if (said.length) throw new Problem(`${said.join(', ')} without a shutter`);
        return undefined;
    }
    const wood = said.filter(k => k !== 'shutter_color' && k !== 'shutter_closed');
    if (wood.length && out.kind !== 'hinged') throw new Problem(`only hinged shutters have ${wood.join(', ')}`);
    if (has(a, 'shutter_closed')) out.closed = a['shutter_closed'] as number;
    if (has(a, 'shutter_color')) out.color = color(a['shutter_color'], 'shutter_color');
    if (has(a, 'shutter_finish')) out.color = coatOf(finishIn(a['shutter_finish']), 'shutter');
    if (has(a, 'shutter_style')) out.style = a['shutter_style'] as ShutterStyle;
    if (has(a, 'heart')) out.heart = r4(a['heart'] as number);
    if (a['shutter_leaves'] === 1) out.leaves = 1;
    else if (has(a, 'shutter_leaves')) delete out.leaves;
    return out;
}

/** The side of an outline that points most nearly this way, as a direction to rise in: a drive is rarely quite square to the paper. */
const upTo = (points: readonly Pt[], dir: Pt): number => directionOf(points.map((p, i) => norm(sub(points[(i + 1) % points.length]!, p))).flatMap(u => [u, {x: -u.x, y: -u.y}, leftOf(u), mul(leftOf(u), -1)]).reduce((a, u) => (dot(u, dir) > dot(a, dir) + 1e-6 ? u : a)));
const p2 = (v: unknown): Pt => roundPt({x: (v as number[])[0]!, y: (v as number[])[1]!});
const has = (a: Args, k: string): boolean => a[k] !== undefined;
const color = (v: unknown, what = 'color'): string => {
    if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) throw new Problem(`${what}: expected #rrggbb, got ${JSON.stringify(v)}`);
    return v.toLowerCase();
};
function levelIn(b: Bench, a: Args): Id {
    const id = has(a, 'level') ? b.refs.level(b.doc, a['level'] as string) : b.levelId;
    b.touched.add(id);
    return id;
}

function paramsIn(specs: readonly (ParamSpec | GridParam)[], given: Args, what: string, contents: GridKind['contents'] = []): Record<string, number | string | boolean> {
    const out: Record<string, number | string | boolean> = {};
    for (const [k, raw] of Object.entries(given)) {
        const s = specs.find(x => x.id === k);
        // a choice among sizes is a list of words for us, and a number for who reads 60/120/240
        const v = s?.type === 'select' && typeof raw === 'number' ? String(raw) : raw;
        if (!s) throw new Problem(`${what} has no parameter "${k}"; it has ${specs.map(x => x.id).join(', ') || 'none'}`);
        if (s.type === 'grid') {
            if (!readGrid(v, contents)) throw new Problem(`${k}: that is no structure. Column widths in mm, then " / " and each row from the top, its height and one cell per column, e.g. "${s.default}"; a cell is - or one of ${contents.map(c => c.id).join(', ')}`);
            out[k] = v as string;
            continue;
        }
        const f = fault(v, s.type === 'number' ? num('', s.min, s.max) : s.type === 'boolean' ? bool() : oneOf(s.options.map(o => o.value)), k);
        if (f) throw new Problem(f);
        out[k] = v as number | string | boolean;
    }
    return out;
}
export function finishIn(v: unknown): Finish {
    const a = v as Args, id = a['material'] as string;
    if (!hasMaterial(id)) {
        const near = allMaterials().filter(m => m.id.includes(id.split('-')[0]!) || m.category === id).map(m => m.id);
        throw new Problem(`there is no material "${id}"${near.length ? `; similar: ${near.join(', ')}` : '; take one from the material list'}`);
    }
    const m = materialDef(id), preset = has(a, 'preset') ? m.presets?.find(x => x.id === a['preset']) : undefined;
    if (has(a, 'preset') && !preset) throw new Problem(`${id} has no preset "${String(a['preset'])}"; it has ${m.presets?.map(x => x.id).join(', ') || 'none'}`);
    const params = {...preset?.params, ...paramsIn(m.params ?? [], (a['params'] ?? {}) as Args, id)};
    const tint = has(a, 'color') ? color(a['color']) : preset?.color;
    return {
        material: id, ...(tint && m.tintable ? {color: tint} : {}), ...(Object.keys(params).length ? {params} : {}),
        ...(has(a, 'rotation') ? {rotation: a['rotation'] as number} : {}),
    };
}
/** Of a frame, a railing…: `frame` is a finish, `frame_color` a colour alone. */
const coatIn = (a: Args, k: string, set: OfferSet): Coat | undefined => (has(a, k) ? coatOf(finishIn(a[k]), set) : has(a, `${k}_color`) ? color(a[`${k}_color`], `${k}_color`) : undefined);
const finishOr = (a: Args, k: string): Finish | undefined => (has(a, k) ? finishIn(a[k]) : undefined);

// ---- finding things -----------------------------------------------------------------------------------------------------

/** The wall whose body or axis is nearest to a point, and how far along it that is. */
function wallNear(doc: HomeDoc, levelId: Id, p: Pt, reach = 0.6): {wall: Wall; pos: number} {
    let best: {wall: Wall; pos: number; d: number} | null = null;
    for (const w of plainWalls(doc, levelId)) {
        const q = nearestOnSegment(p, w.a, w.b), d = Math.max(0, q.d - w.thickness / 2);
        if (d <= reach && (!best || d < best.d - 1e-6)) best = {wall: doc.walls[w.id]!, pos: q.t * dist(w.a, w.b), d};
    }
    if (!best) throw new Problem(`there is no wall near ${at(p)} on this storey`);
    return best;
}
function roomAt(doc: HomeDoc, levelId: Id, p: Pt): Room | undefined {
    const all = onLevel(doc.rooms, levelId).filter(r => pointInPolygon(p, r.polygon) && !r.holes?.some(h => pointInPolygon(p, h)));
    return all.find(r => r.auto) ?? all[0];
}
/** A room by its short name, its name, or a point in it. */
function roomIn(b: Bench, a: Args): Room {
    if (has(a, 'room')) {
        const s = a['room'] as string, same = Object.values(b.doc.rooms).filter(r => r.name.toLowerCase() === s.toLowerCase());
        const here = same.find(r => r.levelId === levelIn(b, a)) ?? same[0];
        return here ?? b.doc.rooms[b.refs.get(b.doc, 'room', s)]!;
    }
    if (!has(a, 'at')) throw new Problem('say which room: `room`, or `at` with a point in it');
    const r = roomAt(b.doc, levelIn(b, a), p2(a['at']));
    if (!r) throw new Problem(`${at(p2(a['at']))} is in no room; a room needs closed walls around it`);
    return r;
}
/** The wall faces that look into a room: which wall, which side of it, and where that is as seen from the room. */
function facesOf(b: Bench, room: Room): {id: Id; part: 'left' | 'right'; out: Pt; alone: boolean; pieces: {u0: number; u1: number}[]}[] {
    const found = levelRooms(b.doc, room.levelId), c = centroid(room.polygon), size = area(room.polygon);
    const miss = found.rooms.map(r => dist(centroid(r.polygon), c) + Math.abs(area(r.polygon) - size)), index = miss.indexOf(Math.min(...miss));
    const out: ReturnType<typeof facesOf> = [];
    for (const [id, pieces] of found.stretches) for (const part of ['left', 'right'] as const) {
        const w = b.doc.walls[id]!;
        if (!pieces.some(s => s[part] === index) || (hangs(w) && overRoof(b.doc, w, part))) continue;
        const left = leftOf(norm(sub(w.b, w.a)));
        out.push({id, part, out: part === 'left' ? mul(left, -1) : left, alone: pieces.every(s => s[part] === index || s[part] < 0), pieces: pieces.filter(s => s[part] === index)});
    }
    return out;
}
function paintRoom(b: Bench, room: Room, f: Finish, side?: Side): void {
    const faces = facesOf(b, room).filter(x => !side || dot(x.out, DIR[side]) > 0.7);
    if (!faces.length) throw new Problem(`${b.refs.name('room', room.id)} has no wall at its ${side ?? 'outline'}`);
    b.change(d => {
        for (const x of faces) d.walls[x.id]![x.part === 'left' ? 'finishLeft' : 'finishRight'] = structuredClone(f);
    });
    const shared = faces.filter(x => !x.alone).map(x => b.refs.name('wall', x.id));
    if (shared.length) b.note(`${shared.join(', ')} runs on into another room, which got the same finish on that side; paint with seen_from and only_this_room keeps to one`);
}

/**
 * One side of a wall. With `only` just the pieces of it that look into the room `from` lies in: where another room begins, or the outside, the wall is
 * divided, as "Wand teilen" does it. What got the finish may be a new wall then, so the answer names them.
 */
function paintWall(b: Bench, id: Id, side: 'left' | 'right', f: Finish, from: Pt, only: boolean): string {
    const w = b.doc.walls[id]!, name = b.refs.name('wall', id), field = side === 'right' ? 'finishRight' : 'finishLeft';
    /** the wall and what is cut off it, from a to b: where each begins */
    const parts: {id: Id; at: number}[] = [{id, at: 0}];
    let mine: readonly {u0: number; u1: number}[] = [{u0: 0, u1: Infinity}];
    if (only) {
        const room = roomAt(b.doc, w.levelId, from), face = room?.auto ? facesOf(b, room).find(x => x.id === id && x.part === side) : undefined, L = axisLength(w);
        if (!room?.auto) throw new Problem(`only_this_room: ${at(from)} is in no room between walls`);
        if (!face) throw new Problem(`only_this_room: ${name} does not stand at ${b.refs.name('room', room.id)}, where ${at(from)} is`);
        mine = face.pieces;
        const cuts = mine.flatMap(p => [p.u0, p.u1]).filter((u, _, all) => u > 0.05 && u < L - 0.05 && all.filter(v => Math.abs(v - u) < 1e-6).length === 1);
        if (cuts.length) b.change(d => {
            // from the far end on: the part before a cut keeps its measures
            for (const u of cuts.toSorted((p, q) => q - p)) {
                const two = splitWall(d, id, u);
                if (!two) throw new Problem(`${name} cannot be divided where the room ends: ${w.locked ? 'it is locked' : w.sagitta ? 'it is curved' : 'a door or window is there'}`);
                parts.splice(1, 0, {id: two[1], at: u});
            }
        });
    }
    const painted = parts.filter((p, i) => { const mid = (p.at + (parts[i + 1]?.at ?? axisLength(w))) / 2; return mine.some(q => mid > q.u0 && mid < q.u1); });
    b.change(d => { for (const p of painted) d.walls[p.id]![field] = structuredClone(f); });
    return parts.length < 2 ? '' : `; divided where the room ends: ${parts.map(p => extent(b, b.doc.walls[p.id]!)).join(', ')}; painted: ${painted.map(p => b.refs.name('wall', p.id)).join(', ')}`;
}
/** Which side of a wall a point is on. */
const sideAt = (w: Wall, p: Pt): 'left' | 'right' => (cross(sub(w.b, w.a), sub(p, w.a)) > 0 ? 'right' : 'left');

// ---- things -------------------------------------------------------------------------------------------------------------

function itemTypeIn(id: string): ItemType {
    const t = itemType(id) ?? modelNamed(id);
    if (!t) {
        // each word by itself, by the search of the catalogue: "pillar" leads to the block, "garden-seat" to benches and chairs
        const words = id.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2), found = words.flatMap(w => findItems(allItemTypes(), {text: w}, 'en').slice(0, 8));
        const near = [...new Set(found.toSorted((a, b) => a.score - b.score).map(h => typeName(h.type.id)))].slice(0, 12);
        throw new Problem(`there is no "${id}" in the catalogue; ${near.length ? `similar: ${near.join(', ')}` : 'take an id from the list'}`);
    }
    return t;
}
function rotationIn(v: unknown): number {
    const s = v as string;
    // the front looks down the plan at 0 and turns clockwise
    const known = ({bottom: 0, left: 90, top: 180, right: 270} as Record<string, number>)[s];
    if (known !== undefined) return known;
    const deg = Number(s);
    if (s.trim() === '' || !Number.isFinite(deg)) throw new Problem(`facing: expected top, right, bottom, left or degrees (0 = the front looks to the bottom of the plan, clockwise), got "${s}"`);
    return ((deg % 360) + 360) % 360;
}
/** The faces of walls one can put a back against, seen from p: a room's outline, outside the outer faces. `into`: away from the wall. */
function backs(doc: HomeDoc, levelId: Id, p: Pt): {a: Pt; b: Pt; into: Pt}[] {
    const room = roomAt(doc, levelId, p);
    if (room?.auto) return [room.polygon, ...(room.holes ?? [])].flatMap((ring, k) => {
        // clockwise on the plan: the outside is on the left; around a hole it is the other way round
        const s = (signedArea(ring) > 0 ? 1 : -1) * (k === 0 ? 1 : -1);
        return ring.map((a, i) => {
            const e = ring[(i + 1) % ring.length]!;
            return {a, b: e, into: mul(leftOf(norm(sub(e, a))), -s)};
        });
    });
    const walls = plainWalls(doc, levelId);
    return walls.flatMap(w => {
        const l = leftOf(norm(sub(w.b, w.a))), left = dot(sub(p, w.a), l) > 0, f = faceSpan(walls, w, left ? 'left' : 'right');
        return [{a: f.a, b: f.b, into: left ? l : mul(l, -1)}];
    });
}
interface Spot { p: Pt; rotation: number }
function against(b: Bench, levelId: Id, p: Pt, side: Side | 'nearest', w: number, d: number, gap: number): Spot {
    let best: {spot: Spot; far: number; tight: boolean} | null = null;
    for (const f of backs(b.doc, levelId, p)) {
        const u = norm(sub(f.b, f.a)), L = dist(f.a, f.b), t = dot(sub(p, f.a), u), far = dot(sub(p, f.a), f.into);
        if (L < 0.05 || far < -0.6 || t < -0.05 || t > L + 0.05 || (side !== 'nearest' && dot(f.into, DIR[side]) > -0.7)) continue;
        const pos = L >= w ? Math.min(L - w / 2, Math.max(w / 2, t)) : L / 2;
        if (best && best.far <= far) continue;
        best = {far, tight: L < w - 1e-3, spot: {p: roundPt(add(add(f.a, mul(u, pos)), mul(f.into, d / 2 + gap))), rotation: r4(((Math.atan2(-f.into.x, f.into.y) * 180) / Math.PI + 360) % 360)}};
    }
    if (!best) throw new Problem(`from ${at(p)} there is no wall ${side === 'nearest' ? 'near' : `towards the ${side} of the plan`} to stand against; give \`facing\` instead, or another point`);
    if (best.tight) b.note(`the wall piece there is shorter than the ${n(w)} m of this thing`);
    return best.spot;
}

/** On foot one needs 0.40 m, two radii of who walks; below this it is a squeeze. */
const WALK = {needs: 0.4, squeeze: 0.6};
const narrow = (free: number): string => free < WALK.needs ? `nobody gets through there any more (${n(Math.round(free * 100) / 100)} free, ${n(WALK.needs)} needed)` : `only ${n(Math.round(free * 100) / 100)} is left to walk through`;
/** How much of a doorway the things right before and behind it leave free, and which ones they are; null where it is enough. */
function doorway(b: Bench, o: Opening, w: Wall): {free: number; by: Id[]} | null {
    if (o.kind === 'window' && !o.type.startsWith('terrace')) return null;
    const pl = openingPlace(o, w), half = pl.width / 2, u = norm(sub(pl.at(half, 0), pl.at(-half, 0))), from = w.thickness / 2;
    let worst: {free: number; by: Id[]} | null = null;
    for (const side of [1, -1]) {
        const strip = positive([pl.at(-half, side * from), pl.at(half, side * from), pl.at(half, side * (from + WALK.needs)), pl.at(-half, side * (from + WALK.needs))]), by: Id[] = [], taken: [number, number][] = [];
        for (const i of onLevel(b.doc.items, w.levelId)) {
            const type = itemType(i.type);
            // one steps over a threshold or a doormat and walks under a lamp
            if (i.hidden || i.elevation + i.h < 0.2 || i.elevation > 1.8 || type?.shelter) continue;
            const both = intersectConvex(itemCorners(i), strip);
            if (!both || area(both) < 1e-3) continue;
            const along = both.map(p => dot(sub(p, pl.p), u));
            taken.push([Math.min(...along), Math.max(...along)]);
            by.push(i.id);
        }
        let free = 0, at = -half;
        for (const [x, y] of [...taken.toSorted((p, q) => p[0] - q[0]), [half, half] as const]) {
            free = Math.max(free, x - at);
            at = Math.max(at, y);
        }
        if (by.length && free < WALK.squeeze && (!worst || free < worst.free)) worst = {free, by};
    }
    return worst;
}
/** What one would see at once: it stands in another thing, in a wall, before a door or a window. */
function troubles(b: Bench, item: Item): void {
    const doc = b.doc, me = itemCorners(item), type = itemType(item.type), flat = (i: Item) => i.h < 0.06;
    const seat = (i: Item) => /chair|stool|bench/.test(i.type), table = (i: Item) => /table|desk|island/.test(i.type);
    for (const o of onLevel(doc.items, item.levelId)) {
        if (o.id === item.id || o.hidden || item.hidden || flat(o) || flat(item) || Math.min(o.elevation + o.h, item.elevation + item.h) - Math.max(o.elevation, item.elevation) < 0.02) continue;
        if ((seat(o) && table(item)) || (seat(item) && table(o))) continue;
        // under a pavilion or a tent is where the tables of a party stand
        if (type?.shelter || itemType(o.type)?.shelter) continue;
        if (!belongs(o, item) && shared(o, item) > 0.12) b.note(`it stands in ${b.refs.name('item', o.id)} ${typeName(o.type)}`);
    }
    // a chimney is built in or at a wall, and up in the roof no wall is in its way
    if (type?.mount === 'floor' && !type.inRoof && !type.onRoof && !flat(item)) for (const w of plainWalls(doc, item.levelId)) {
        // a slab laid over the walls stands in none of them
        if (item.elevation > (w.height ?? levelOf(doc, w.levelId)!.height) - 0.01 && (w.ownHeight || roofCover(doc, w.levelId).at(item) === null)) continue;
        const u = norm(sub(w.b, w.a)), l = mul(leftOf(u), w.thickness / 2 - 0.02);
        const both = intersectConvex(me, positive([add(w.a, l), add(w.b, l), sub(w.b, l), sub(w.a, l)]));
        if (both && area(both) > 0.02) b.note(`it stands in the wall ${b.refs.name('wall', w.id)}`);
    }
    if (item.elevation < 1.8 && !flat(item) && !type?.shelter) for (const o of Object.values(doc.openings)) {
        const w = doc.walls[o.wallId];
        if (!w || w.levelId !== item.levelId || o.kind === 'window' && !o.type.startsWith('terrace')) continue;
        const pl = openingPlace(o, w), reach = w.thickness / 2 + 0.5, h = pl.width / 2 - 0.03;
        const both = intersectConvex(me, positive([pl.at(-h, reach), pl.at(h, reach), pl.at(h, -reach), pl.at(-h, -reach)]));
        if (!both || area(both) <= 0.02) continue;
        const way = doorway(b, o, w);
        b.note(`it stands in front of the ${o.type} ${b.refs.name('opening', o.id)}${way?.by.includes(item.id) ? `, ${narrow(way.free)}` : ''}`);
    }
    if (plugsOf(doc).get(item.id)?.some(p => p.trouble)) b.note(plugsText(doc, item.id, b.refs));
    const dark = hiddenWindows(doc, item);
    if (dark.length) b.note(`it covers the window ${dark.map(id => b.refs.name('opening', id)).join(', ')}`);
}

const ITEM: Record<string, Schema> = {
    at: POINT, back_to: oneOf([...SIDES, 'nearest'], 'push its back against the wall on that side of the room, seen from `at`; it then stands exactly against the wall and looks into the room'),
    facing: str('where its front looks when it stands free: top, right, bottom, left, or degrees'),
    gap: num('distance to the wall behind it', 0, 5), on: str('the thing it stands on (a lamp on a table)'),
    elevation: num('height of its bottom above the floor, when it is not the usual one', -5, 20),
    above_roof: num('chimney, tv-aerial: its top ends so far above the roof at its place. It then begins inside the roof, or at `elevation` (0: it comes up through the storey), and its height follows', 0.05, 12),
    w: num('width, left to right', 0.005, 30), d: num('depth, back to front', 0.005, 30), h: num('height', 0.005, 20),
    mirrored: bool(), species: str('garden-tree, -conifer, -shrub: from `find_items`'), params: PARAMS, light: bool('lamps, televisions and monitors: switched on'), light_name: str('trees with candles, cameras with a light: what that lamp of their own is called; default "Licht" and its name'), name: str(),
    finishes: {type: 'object', description: 'finish per slot of the type; the slot "all" is the whole piece; without `material` a slot keeps its own and is only coloured', additionalProperties: SLOT_FINISH},
};
function finishesIn(type: ItemType, v: unknown): Record<string, Finish> {
    const out: Record<string, Finish> = {}, given = Object.entries((v ?? {}) as Args), own = (slot: string) => type.slots.some(s => s.id === slot);
    // the whole piece first, so that a surface named beside it keeps what is said for it; panes stay panes
    const solid = type.slots.filter(s => s.finish.material !== 'glass'), every = own('all') ? undefined : given.find(([slot]) => slot === 'all');
    // only a colour was said: the slot keeps the material it is made of
    const withOwn = (slot: string, f: unknown): unknown => ((f as Args | null)?.['material'] === undefined ? {...(f as Args), material: type.slots.find(s => s.id === slot)!.finish.material} : f);
    if (every) for (const s of solid.length ? solid : type.slots) out[s.id] = finishIn(withOwn(s.id, every[1]));
    for (const [slot, f] of given) {
        if (slot === 'all' && every) continue;
        if (!own(slot)) throw new Problem(`${typeName(type.id)} has no slot "${slot}"; it has ${surfacesText(type, true) || type.slots.map(s => s.id).join(', ')}, or "all"`);
        out[slot] = finishIn(withOwn(slot, f));
    }
    return out;
}
/** The outline of a thing on the plan, as its symbol shows it: a corner sofa leaves its corner free. */
function footprint(i: Item): Pt[][] {
    const type = itemType(i.type), at = (p: Pt): Pt => add(i, rotate({x: i.mirrored ? -p.x : p.x, y: p.y}, i.rotation));
    const bodies = type?.symbol?.({w: i.w, d: i.d, h: i.h}, resolveParams(type, i.params)).filter(p => p.style === 'body').flatMap(p => pathPolygons(p.d)).filter(r => r.length > 2) ?? [];
    return bodies.length ? bodies.map(r => r.map(at)) : [itemCorners(i)];
}
/** The area two things share on the plan, as a share of the smaller one. */
function shared(a: Item, b: Item): number {
    const box = intersectConvex(itemCorners(a), itemCorners(b));
    if (!box || area(box) < 1e-6) return 0;
    const A = footprint(a), B = footprint(b), groups = [...A, ...B].map(r => [r]);
    const size = (from: number, to: number) => trianglesArea(region(groups, i => i.slice(from, to).includes(true)));
    const both = trianglesArea(region(groups, i => i.slice(0, A.length).includes(true) && i.slice(A.length).includes(true)));
    return both / Math.max(1e-6, Math.min(size(0, A.length), size(A.length, groups.length)));
}
/** In a plant, on a tree and behind a curtain is where things are meant to be. */
function belongs(a: Item, b: Item): boolean {
    const curtain = (i: Item) => i.type === 'curtain' || (i.type.startsWith('asset:') && /curtain|drape|vorhang|gardine/i.test(itemType(i.type)?.name.en ?? ''));
    const plant = (i: Item) => itemType(i.type)?.category === 'plants', volume = (i: Item) => i.w * i.d * i.h;
    return curtain(a) || curtain(b) || (plant(a) && volume(b) < volume(a)) || (plant(b) && volume(a) < volume(b));
}
/** Measures, looks and place of a thing, new or changed. */
/** The species as its type knows it, also when it was named as people name it. */
function speciesIn(type: ItemType, v: string): Params {
    const kinds = kindsOf(type), found = kinds.find(k => k.kind === v) ?? findItems([type], {text: v}, 'en').filter(h => h.score < 3)[0]?.type;
    if (!type.spread) throw new Problem(`${typeName(type.id)} has no species`);
    if (found?.kind === undefined) {
        const near = findItems(allItemTypes().filter(t => t.spread), {text: v}, 'en').slice(0, 6).map(h => `${h.type.id} ${h.type.kind!}`);
        throw new Problem(`${typeName(type.id)} has no species "${v}"; ${near.length ? `there is ${near.join(', ')}` : 'look with find_items'}`);
    }
    return found.fresh!.params;
}
function shapeItem(b: Bench, item: Item, given: Args, fresh: boolean): Item {
    const type = itemTypeIn(item.type), out: Item = {...item};
    const a = has(given, 'species') ? {...given, params: {...speciesIn(type, given['species'] as string), ...(given['params'] as Args | undefined)}} : given;
    if (has(a, 'params')) {
        const was = resolveParams(type, item.params), next = {...was, ...paramsIn(type.params ?? [], a['params'] as Args, type.id, type.grid?.contents)}, now = reshaped(type, {w: out.w, d: out.d, h: out.h}, was, next);
        const strange = type.grid && strangeSizes(type, now.params);
        if (strange) throw new Problem(`the structure has sizes this look does not come in: ${strange}`);
        out.params = now.params;
        if (type.backStays && !fresh) resizeItem(out, now.size);
        else Object.assign(out, now.size);
    }
    for (const k of ['w', 'd', 'h'] as const) if (has(a, k)) {
        if (type.oneSize) {
            if (Math.abs((a[k] as number) - out[k]) > 5e-4) b.note(`${k} LEFT OUT: ${typeName(type.id)} comes in one size only, ${n(out.w)}×${n(out.d)}×${n(out.h)}`);
            continue;
        }
        if (type.grid) {
            const wanted = r4(a[k] as number), now = withSize(type, {w: out.w, d: out.d, h: out.h}, resolveParams(type, out.params), k, wanted);
            if ('near' in now) b.note(`${k} ${n(wanted)} cannot be made of its parts and stays ${n(out[k])}; the nearest are ${now.near.map(n).join(' and ')}`);
            else {
                out.params = now.params;
                Object.assign(out, now.size);
            }
            continue;
        }
        const v = out[k] = r4(a[k] as number), min = type.min?.[k] ?? 0, max = type.max?.[k] ?? Infinity;
        if (v < min - 1e-6 || v > max + 1e-6) b.note(`${k} ${n(v)} is outside what ${typeName(type.id)} is made for (${max === Infinity ? `at least ${n(min)}` : min ? `${n(min)}–${n(max)}` : `at most ${n(max)}`}); it may look wrong`);
    }
    const fin = finishesIn(type, a['finishes']);
    if (Object.keys(fin).length) out.finishes = {...item.finishes, ...fin};
    if (has(a, 'mirrored')) out.mirrored = a['mirrored'] as boolean;
    if (has(a, 'name')) out.name = a['name'] as string;
    if (has(a, 'light_name')) {
        if (!type.lamp) throw new Problem(`${type.id} has no lamp of its own name; use name`);
        out.lightName = a['light_name'] as string;
    }
    if (has(a, 'light')) {
        if (!lightsOf(type, out, out.params).length) throw new Problem(`${type.id} is no lamp${type.lamp ? `; it takes params: {${type.lamp.id}: 20}` : ''}`);
        out.light = {...item.light, on: a['light'] as boolean};
    }
    const base = has(a, 'on') ? b.doc.items[b.refs.get(b.doc, 'item', a['on'] as string)]! : undefined;
    if (base) out.levelId = base.levelId;
    const p = has(a, 'at') ? p2(a['at']) : base ? {x: base.x, y: base.y} : {x: out.x, y: out.y};
    const side = (a['back_to'] ?? (fresh && !has(a, 'facing') && type.mount === 'wall' ? 'nearest' : undefined)) as Side | 'nearest' | undefined;
    const spot = side ? against(b, out.levelId, p, side, out.w, out.d, (a['gap'] as number | undefined) ?? 0) : {p, rotation: has(a, 'facing') ? rotationIn(a['facing']) : base && fresh ? base.rotation : item.rotation};
    Object.assign(out, {x: spot.p.x, y: spot.p.y, rotation: spot.rotation});
    const moved = fresh || has(a, 'at') || has(a, 'back_to') || has(a, 'on');
    if (base && !has(a, 'elevation') && !footprint(base).some(r => pointInPolygon(out, r))) {
        const c = boundsOf(itemCorners(base))!;
        b.note(`its middle ${at(out)} is not over ${b.refs.name('item', base.id)}, which takes ${at({x: c.minX, y: c.minY})}–${at({x: c.maxX, y: c.maxY})}: it hangs in the air beside it`);
    }
    if (has(a, 'elevation')) out.elevation = r4(a['elevation'] as number);
    else if (base) out.elevation = r4(base.elevation + base.h * (itemType(base.type)?.surface ?? 1));
    else if (type.mount === 'ceiling' && (moved || has(a, 'h'))) out.elevation = r4(Math.max(0, (ceilingAt(b.doc, out.levelId, out) ?? levelOf(b.doc, out.levelId)!.height) - out.h));
    else if (fresh) out.elevation = sunkBy(type) ? r4(standingHeight(b.doc, out.levelId, out) - sunkBy(type)) : type.elevation ?? standingHeight(b.doc, out.levelId, out);
    if (has(a, 'above_roof') && !type.inRoof) b.note(`above_roof LEFT OUT: ${typeName(type.id)} does not come out of a roof; give elevation`);
    // a new chimney comes out of the roof over it unless its height is given
    else if (type.inRoof && (has(a, 'above_roof') || (fresh && !base && !has(a, 'elevation') && !has(a, 'h')))) {
        const into = intoRoof(b.doc, out, a['above_roof'] as number | undefined, has(a, 'elevation') ? out.elevation : undefined);
        if (into) Object.assign(out, into);
        else b.note(`${has(a, 'above_roof') ? 'above_roof LEFT OUT: ' : ''}no roof is over ${at(out)}, it stands on the floor of its storey`);
    }
    // skimmer and inlet go into the edge of the pool they were put at, a submersible pump to the bottom of its tank
    const wet = moved && !base && !has(a, 'elevation') ? intoWater(b.doc, out) : null;
    if (wet) Object.assign(out, wet);
    // under a low eave a new awning begins below it, unless its height is given
    const low = fresh && !base && !has(a, 'elevation') && !has(a, 'h') ? underEave(b.doc, out) : null;
    if (low) {
        Object.assign(out, low);
        b.note(`the eave is low there: it hangs below it, ${n(out.h)} high with its front edge at ${n(out.elevation)}`);
    }
    if (type.onRoof && moved) {
        const on = onRoof(b.doc, out, out);
        if (on) Object.assign(out, {levelId: on.levelId, x: r4(on.p.x), y: r4(on.p.y), rotation: on.rotation, d: r4(on.d), h: r4(on.h), elevation: r4(on.elevation)});
        else b.note('there is no roof at that place, it stands on the ground');
    }
    return out;
}
/** A chimney: how it stands in its roof, in the words of `above_roof`. */
function inRoofText(doc: HomeDoc, i: Item): string {
    if (!itemType(i.type)?.inRoof) return '';
    const s = standsInRoof(doc, stemOf(i));
    return s ? `, bottom at ${n(i.elevation)}, comes out of the roof and ends ${n(Math.round((s.top - s.high) * 1000) / 1000)} above it` : `, bottom at ${n(i.elevation)}, does not come out of a roof`;
}
/** What stands on a thing keeps its place on it when that is moved, turned or gets another height. */
function follow(was: Item, now: Item, riders: readonly Item[]): Item[] {
    const top = (i: Item) => i.elevation + i.h * (itemType(i.type)?.surface ?? 1), turn = now.rotation - was.rotation, up = top(now) - top(was);
    if (was.levelId === now.levelId && dist(was, now) < 1e-6 && Math.abs(turn) < 1e-6 && Math.abs(up) < 1e-6) return [];
    return riders.map(r => ({...r, ...roundPt(add(now, rotate(sub(r, was), turn))), levelId: now.levelId, rotation: r4((((r.rotation + turn) % 360) + 360) % 360), elevation: r4(r.elevation + up)}));
}
function putItem(b: Bench, item: Item, along: readonly Item[] = []): void {
    b.change(d => { for (const i of [item, ...along]) d.items[i.id] = i; });
    if (along.length) b.note(`what stands on it came along: ${along.map(i => b.refs.name('item', i.id)).join(', ')}`);
    troubles(b, item);
}

// ---- openings -----------------------------------------------------------------------------------------------------------

const OPENING_TYPE = oneOf(Object.keys(openingSpecs));
const OPENING: Record<string, Schema> = {
    width: num('', 0.2, 12), height: num('', 0.2, 8), sill: num('height of its lower edge above the floor', 0, 12), sashes: int('leaves', 1, 6),
    panes: list(int('', 1, 12), 'glazing bars: panes [across, up] in each sash; [1,1] = none', 2, 2),
    blocks: obj({size: oneOf(Object.keys(BLOCK_SIZES), 'cm'), pattern: oneOf(['clear', 'wavy', 'frosted']), color: COLOR, joints: COLOR}, [], 'only window-blocks: glass blocks (Glasbausteine) in mortar, nothing to open; their number follows from width and height'),
    slide: obj({run: oneOf(SLIDE_RUNS), leaf: oneOf(SLIDE_LEAVES), telescope: {type: 'boolean'}}, [], 'only door-sliding. rail, barn, covered: on the wall; pocket: into it; niche: 2–3 leaves on tracks, a wardrobe front. loft: steel bars by panes. telescope (covered, pocket): leaves behind each other'),
    opens_towards: POINT, hinge_near: {...POINT, description: 'a sliding door opens to there'},
    frame: FINISH, leaf: FINISH, handle: FINISH, frame_color: COLOR, leaf_color: COLOR, handle_color: COLOR, ...SHADE, open: num('how far it is shown open', 0, 1), name: str(),
};
function shapeOpening(b: Bench, o: Opening, a: Args): Opening {
    const out = {...o}, w = b.doc.walls[o.wallId]!, spec = openingSpecs[o.type], v = norm(sub(w.b, w.a));
    for (const k of ['width', 'height', 'sill', 'open'] as const) if (has(a, k)) out[k] = r4(a[k] as number);
    if (has(a, 'slide')) {
        if (o.type !== 'door-sliding') throw new Problem(`a ${o.type} has no slide; the type is door-sliding`);
        setSlide(out, a['slide'] as Slide);
    }
    if (has(a, 'sashes')) {
        out.sashes = a['sashes'] as number;
        if (sashesOf(out) !== out.sashes) throw new Problem(`a ${o.type}${out.slide?.run ? ` (${out.slide.run})` : ''} has ${sashRangeOf(out).join(' to ')} sashes`);
    }
    if (has(a, 'panes')) {
        const [x, y] = a['panes'] as [number, number];
        if (x * y > 1) out.panes = [x, y];
        else delete out.panes;
    }
    if (has(a, 'blocks')) {
        if (o.type !== 'window-blocks') throw new Problem(`a ${o.type} has no blocks; the type is window-blocks`);
        const {size, pattern, color: glass, joints} = a['blocks'] as Record<string, string | undefined>;
        out.blocks = {
            ...o.blocks, ...(size ? {size: size as BlockSize} : {}), ...(pattern ? {pattern: pattern as 'wavy'} : {}),
            ...(glass ? {color: color(glass, 'blocks.color')} : {}), ...(joints ? {joints: color(joints, 'blocks.joints')} : {}),
        };
    }
    if (o.type === 'window-blocks') {
        const none = ['panes', 'frame', 'leaf', 'handle', 'frame_color', 'leaf_color', 'handle_color', 'open'].find(k => has(a, k));
        if (none) throw new Problem(`window-blocks have no ${none}; use blocks`);
    }
    if (has(a, 'opens_towards')) out.flipSide = cross(v, sub(p2(a['opens_towards']), w.a)) > 0;
    if (has(a, 'hinge_near')) out.flipHinge = dot(v, sub(p2(a['hinge_near']), w.a)) < o.pos;
    const set = openingSet(o.type), frame = coatIn(a, 'frame', set), leaf = coatIn(a, 'leaf', set), handle = coatIn(a, 'handle', 'handle');
    if (frame) out.frameColor = frame;
    if (leaf) out.leafColor = leaf;
    if (handle) out.handleColor = handle;
    if (!spec.shutter && Object.keys(SHADE).some(k => has(a, k) && a[k] !== 'none')) throw new Problem(`a ${o.type} takes no shutter`);
    const shade = shadeIn(o.shutter, a);
    if (shade) out.shutter = shade;
    else delete out.shutter;
    if (has(a, 'name')) out.name = a['name'] as string;
    return out;
}
/** How many blocks there are, and at which size they would come out even. */
function blocksText(o: Opening): string {
    if (o.type !== 'window-blocks') return '';
    const {across, up} = blockGrid(o), even = across.fit === 'even' && up.fit === 'even' ? undefined : evenSizes(o)[0];
    return `, ${across.count}×${up.count} blocks${even ? ` (more mortar at the edges; even would be ${n(even.width)}×${n(even.height)})` : ''}`;
}
function putOpening(b: Bench, o: Opening): void {
    const w = b.doc.walls[o.wallId]!, L = axisLength(w), others = Object.values(b.doc.openings).filter(x => x.wallId === w.id && x.id !== o.id);
    if (o.width > L) throw new Problem(`${n(o.width)} m do not fit into the wall ${b.refs.name('wall', w.id)}, which is ${n(L)} m long`);
    const pos = Math.min(L - o.width / 2, Math.max(o.width / 2, o.pos));
    const hit = others.filter(x => Math.abs(x.pos - pos) < (x.width + o.width) / 2 - 1e-4 && x.sill < o.sill + o.height - 1e-4 && o.sill < x.sill + x.height - 1e-4);
    if (hit.length) throw new Problem(`it would lie over ${hit.map(x => `${b.refs.name('opening', x.id)} (${x.type}, ${n(x.width)} wide at ${at(openingPlace(x, w).p)})`).join(', ')}`);
    if (Math.abs(pos - o.pos) > 0.005) b.note(`moved by ${n(Math.abs(pos - o.pos))} m to stay in its wall`);
    const top = o.sill + o.height, high = w.height ?? levelOf(b.doc, w.levelId)!.height;
    if (top > high + 1e-3 && w.toRoof === false) b.note(`its top (${n(top)}) is above the wall (${n(high)})`);
    b.change(d => { d.openings[o.id] = {...o, pos: r4(pos)}; });
    const meets = shutterBlock(b.doc, b.doc.openings[o.id]!);
    if (meets) b.note(`open, its shutters meet ${meets.by === 'thing' ? b.refs.name('item', meets.id) : MEETS[meets.by]}`);
    const stops = slideBlock(b.doc, b.doc.openings[o.id]!);
    if (stops) b.note(slideNote(b, stops));
    const way = doorway(b, b.doc.openings[o.id]!, w);
    if (way) b.note(`${way.by.map(id => `${b.refs.name('item', id)} ${typeName(b.doc.items[id]!.type)}`).join(', ')} before it: ${narrow(way.free)}`);
}
function slideNote(b: Bench, s: SlideBlock): string {
    const what = s.pocket ? 'its pocket' : 'open, it';
    if (s.by === 'thin') return `a pocket needs a wall ${n(s.need)} thick, this one is ${n(s.has)}`;
    if (s.by === 'ceiling') return `its rail needs ${n(s.need)} above the opening, there are ${n(s.has)}`;
    if ('need' in s) return `${what} needs ${n(s.need)} of wall beside it, there are ${n(s.has)} to the ${s.by === 'opening' ? 'next opening' : 'end'}; hinge_near turns its direction`;
    return `${what} runs into ${s.by === 'thing' ? b.refs.name('item', s.id) : {leaf: 'the sliding door beside it', roof: 'the roof', curve: 'the curved wall'}[s.by]}`;
}
const MEETS = {opening: 'the opening beside it', shutter: 'the shutters beside it', corner: 'the end of the wall', roof: 'the roof'} as const;

// ---- roofs --------------------------------------------------------------------------------------------------------------

const KINDS: readonly RoofKind[] = ['gable', 'hip', 'halfhip', 'pyramid', 'shed', 'mansard', 'flat'];
const FOOT: Record<string, Schema> = {foot_width: num('flared foot: over this width inwards from the eave the slopes bend down to foot_pitch, so a gable curves outwards below; 0 = none', 0, 5), foot_pitch: num('at the eave, flatter than pitch', 1, 80)};
function footIn(a: Args, was: RoofFoot | undefined, pitch: number, usual: number): RoofFoot | undefined {
    if (!has(a, 'foot_width') && !has(a, 'foot_pitch')) return was;
    if (a['foot_width'] === 0) return undefined;
    const base = was ?? usualFoot(pitch, usual), foot = {width: (a['foot_width'] as number | undefined) ?? base.width, pitch: (a['foot_pitch'] as number | undefined) ?? base.pitch};
    if (foot.pitch >= pitch) throw new Problem(`foot_pitch has to be flatter than the pitch of ${n(pitch)}°`);
    return foot;
}
const ROOF: Record<string, Schema> = {
    kind: oneOf(KINDS), pitch: num('degrees', 0, 80), ridge: oneOf(['horizontal', 'vertical'], 'direction of the ridge on the plan'), low_side: oneOf(SIDES, 'shed roof: the side of the eave'),
    overhang: num('at the eaves', 0, 4), overhang_gable: num('', 0, 4), covering: FINISH, lining: FINISH, trim: FINISH, trim_color: COLOR, gutters: bool(), downpipes: bool('off unless asked for'),
    snow_guards: oneOf(['none', 'lattice', 'tubes'], 'none unless asked for or seen'), thickness: num('', 0.05, 1), ...FOOT,
};
/** The narrowest strip a roof is made over, and the least it covers: 0.05 m, a few square decimetres. */
const ROOF_LEAST = {width: 0.05, area: 0.03};
/** What is wrong with the outline of a roof, and what would do; null when one can be built on it. */
function outlineFault(outline: readonly Pt[]): string | null {
    const pts = outline.filter((p, i) => dist(p, outline[(i + 1) % outline.length]!) > 1e-4), size = area(pts), N = pts.length;
    if (N < 3) return 'they are fewer than three different places; a roof needs an outline around an area';
    for (let i = 0; i < N; i++) for (let j = i + 2; j < N; j++) {
        if (i === 0 && j === N - 1) continue;
        const a = pts[i]!, c = pts[(i + 1) % N]!, p = pts[j]!, q = pts[(j + 1) % N]!, side = (u: Pt, v: Pt, w: Pt) => cross(sub(v, u), sub(w, u));
        if (side(a, c, p) * side(a, c, q) < -1e-12 && side(p, q, a) * side(p, q, c) < -1e-12) return `the line ${at(a)}–${at(c)} crosses ${at(p)}–${at(q)}; give them in the order around the outline`;
    }
    const long = Math.max(...pts.map((p, i) => dist(p, pts[(i + 1) % N]!))), narrow = size / long;
    if (size >= ROOF_LEAST.area && narrow >= ROOF_LEAST.width) return null;
    return `they enclose ${n(Math.round(size * 1e4) / 1e4)} m², ${n(r4(narrow))} m wide; a roof needs at least ${n(ROOF_LEAST.area)} m² and a width of ${n(ROOF_LEAST.width)} m`;
}
/** The footprint edge on a side of the plan; the nearest one to a point if there is one. */
function edgeOf(footprint: readonly Pt[], side: Side | undefined, p?: Pt): number | null {
    const s = signedArea(footprint) > 0 ? 1 : -1;
    let best = -1, least = Infinity;
    footprint.forEach((a, i) => {
        const e = footprint[(i + 1) % footprint.length]!, out = mul(leftOf(norm(sub(e, a))), s);
        if (side && dot(out, DIR[side]) < 0.7) return;
        const miss = p ? nearestOnSegment(p, a, e).d : -dist(a, e);
        if (miss < least) [best, least] = [i, miss];
    });
    return best < 0 ? null : best;
}
function shapeRoof(b: Bench, id: Id, a: Args): void {
    const roof = b.doc.roofs[id]!, trim = coatIn(a, 'trim', 'fascia'), covering = finishOr(a, 'covering'), lining = finishOr(a, 'lining');
    b.change(d => {
        const r = d.roofs[id]!;
        if (has(a, 'kind') || has(a, 'ridge') || has(a, 'low_side')) {
            const low = has(a, 'low_side') ? edgeOf(roof.footprint, a['low_side'] as Side) : null, kind = (a['kind'] as RoofKind | undefined) ?? 'gable';
            const o = {...(has(a, 'pitch') ? {pitch: a['pitch'] as number} : {}), ...(low === null ? {} : {eaveEdge: low})};
            if (has(a, 'ridge')) Object.assign(r, roofPreset(kind, roof.footprint, {...o, ridge: a['ridge'] === 'horizontal' ? 'x' : 'y'}));
            else setRoofKind(d, id, kind, o);
        } else if (has(a, 'pitch')) setPitch(d, id, a['pitch'] as number);
        if (has(a, 'overhang')) r.overhang = r4(a['overhang'] as number);
        if (has(a, 'overhang_gable')) r.overhangGable = r4(a['overhang_gable'] as number);
        if (has(a, 'thickness')) r.thickness = r4(a['thickness'] as number);
        if (covering) r.covering = covering;
        if (lining) r.lining = lining;
        if (trim) r.fasciaColor = trim;
        const foot = footIn(a, r.foot && {...r.foot}, Math.max(10, ...r.edges.filter(e => e.type !== 'gable').map(e => e.pitch)), 0.8);
        if (foot) r.foot = foot;
        else delete r.foot;
        if (has(a, 'gutters')) r.gutters = a['gutters'] as boolean;
        if (has(a, 'downpipes')) { if (a['downpipes']) r.downpipes = true; else delete r.downpipes; }
        if (has(a, 'snow_guards')) { if (a['snow_guards'] === 'none') delete r.snowGuards; else r.snowGuards = a['snow_guards'] as 'lattice'; }
    });
    if (a['downpipes'] === true) {
        if (b.doc.roofs[id]!.gutters === false) b.note('downpipes are only there with gutters, and this roof has none');
        else if (!downpipes(b.doc).has(id)) b.note('no downpipe is drawn: no outer wall goes down to the ground or a roof below the eaves of this roof');
    }
}
const DORMER_WINDOW = obj({
    door: bool(), at: num('from the middle of the front, positive to the right seen from outside; default: spread evenly', -10, 10), width: num('', 0.3, 10), height: num('', 0.3, 6),
    sill: num('lower edge above the floor; without sill and head it hangs under the eave', 0, 12), head: num('or its upper edge; in a gable it may be above the eave', 0.3, 14), sashes: int('', 1, 6), panes: OPENING['panes']!,
    frame: FINISH, frame_color: COLOR, ...SHADE,
});
const RAISE = bool('too low for its door, its front goes up (a cut goes deeper); pitches stay');
const DORMER: Record<string, Schema> = {
    kind: oneOf(['gable', 'shed', 'flat', 'hip', 'cut'], 'cut: a loggia cut into the slope, with floor, side walls and a door at its back'), depth: num('of a cut', 0.6, 10), width: num('', 0.6, 20), setback: num('front wall behind the outer wall', 0, 10), front_height: num('of its eave above the floor', 0.5, 10), pitch: num('', 0, 70),
    door: bool('its first window becomes one'), raise_front: RAISE,
    windows: list(DORMER_WINDOW, 'several, plaster between them', 0, MOST_WINDOWS), window_count: int('so many alike, spread evenly', 0, MOST_WINDOWS),
    window_width: num('', 0.2, 10), window_height: num('', 0.2, 4), window_sashes: int('', 1, 6), window_panes: OPENING['panes']!, frame: FINISH, frame_color: COLOR, shutter: SHUTTER,
    covering: FINISH, cheeks: FINISH, trim: FINISH, trim_color: COLOR, overhang: num('at its eaves', 0, 2), overhang_front: num('', 0, 2), ...FOOT,
};
/** What is said of one window; the rest of it stays. */
function windowIn(was: DormerWindow, a: Args): DormerWindow {
    const w = {...was}, frame = coatIn(a, 'frame', 'window');
    for (const k of ['at', 'width', 'height', 'sill'] as const) if (has(a, k)) w[k] = r4(a[k] as number);
    if (has(a, 'head')) {
        // both edges said: the height follows
        if (has(a, 'sill')) {
            if (has(a, 'height') && Math.abs((a['sill'] as number) + (a['height'] as number) - (a['head'] as number)) > 1e-3) throw new Problem('of sill, height and head only two can be given');
            w.height = r4((a['head'] as number) - (a['sill'] as number));
            if (w.height < 0.2) throw new Problem('head has to be above sill');
        } else w.sill = r4((a['head'] as number) - w.height);
    }
    if (has(a, 'sashes')) w.sashes = a['sashes'] as number;
    if (has(a, 'panes')) {
        const [x, y] = a['panes'] as [number, number];
        if (x * y > 1) w.panes = [x, y];
        else delete w.panes;
    }
    if (frame) w.frameColor = frame;
    const shade = shadeIn(w.shutter, a);
    if (shade) w.shutter = shade;
    else delete w.shutter;
    return w;
}
/** What a cut brings with it. */
function cutText(b: Bench, id: Id): string {
    const d = b.doc.dormers[id], room = d?.kind === 'cut' ? terraceOfCut(b.doc, id) : undefined;
    return d && room ? `, ${n(d.depth ?? CUT_DEPTH)} deep, its floor is ${b.refs.name('room', room.id)}${terraceText(b.doc, room, b.refs).replace(/^;[^,]*/, '')}` : '';
}
/** A dormer with everything that is said of it, new or changed. */
function shapeDormer(b: Bench, was: Dormer, a: Args): void {
    const d = structuredClone(was), trim = coatIn(a, 'trim', 'fascia'), covering = finishOr(a, 'covering'), cheeks = finishOr(a, 'cheeks');
    if (has(a, 'kind')) d.kind = a['kind'] as Dormer['kind'];
    if (has(a, 'depth')) { if (d.kind !== 'cut') throw new Problem('only a cut has a depth'); d.depth = r4(a['depth'] as number); }
    for (const [k, to] of [['width', 'width'], ['setback', 'setback'], ['front_height', 'eave'], ['pitch', 'pitch'], ['overhang', 'overhang'], ['overhang_front', 'overhangGable']] as const) if (has(a, k)) d[to] = r4(a[k] as number);
    // windows with a sill of their own go up and down with the front
    if (has(a, 'front_height')) liftWindows(d, d.eave - was.eave);
    if (covering) d.covering = covering;
    if (cheeks) d.cheeks = cheeks;
    if (trim) d.fasciaColor = trim;
    const foot = footIn(a, d.foot, d.pitch, r4(Math.round(d.width * 25) / 100));
    if (foot) d.foot = foot;
    else delete d.foot;
    if (foot && d.kind !== 'gable' && d.kind !== 'hip') b.note('only a gable or hip dormer shows a flared foot');
    const given = a['windows'] as Args[] | undefined;
    if (given && has(a, 'window_count') && a['window_count'] !== given.length) throw new Problem('window_count and windows say different numbers');
    if (given || has(a, 'window_count')) setWindowCount(d, given ? given.length : a['window_count'] as number);
    if (has(a, 'door')) putDormerWindows(d, withDoor(d, a['door'] as boolean));
    given?.forEach((w, i) => { if (has(w, 'door')) putDormerWindows(d, withDoor(d, w['door'] as boolean, i)); });
    const all = {
        ...Object.fromEntries((['width', 'height', 'sashes', 'panes'] as const).flatMap(k => (has(a, `window_${k}`) ? [[k, a[`window_${k}`]]] : []))),
        ...Object.fromEntries((['frame', 'frame_color', 'shutter'] as const).flatMap(k => (has(a, k) ? [[k, a[k]]] : []))),
    };
    putDormerWindows(d, dormerWindows(d).map((w, i) => {
        const own = given?.[i] ?? {}, plain = {...all};
        // a colour of its own is not covered by the finish that all get
        if (has(own, 'frame') || has(own, 'frame_color')) for (const k of ['frame', 'frame_color']) delete plain[k];
        return windowIn(w, {...plain, ...own});
    }));
    b.change(doc => { doc.dormers[d.id] = d; if (a['raise_front']) raiseForDoor(doc, d.id); });
    if (d.kind === 'cut' && d.setback < CUT_FRONT) b.note(`a cut begins at least ${n(CUT_FRONT)} behind the outside of the wall: it is built there`);
    const face = dormerWindows(d).some(w => w.shutter?.kind === 'hinged') ? dormerFace(b.doc, d.id) : null;
    if (face?.places.some((p, i) => p.window.shutter?.kind === 'hinged' && !shuttersFit(face, i))) b.note('open, hinged shutters have no room on this dormer');
}
const ROOF_WINDOW: Record<string, Schema> = {
    kind: oneOf(['window', 'hatch'], 'hatch: small, of sheet metal, for a cold attic (Dachluke)'), width: num('', 0.3, 3), height: num('along the slope', 0.3, 4),
    level: str('the storey it lights'), sill: num('lower edge above the floor of that storey', 0, 8), open: num('0 shut to 1 open', 0, 1),
    hinge: oneOf(['top', 'left', 'right'], 'of a hatch, seen from inside'), reveal: oneOf(['square', 'flared', 'plumb'], 'default square to the slope; flared: level above, plumb below'),
    frame: FINISH, frame_color: COLOR,
};
function shapeRoofWindow(b: Bench, was: RoofWindow, a: Args, fresh: boolean): void {
    const x = structuredClone(was), roof = b.doc.roofs[x.roofId]!, own = levelOf(b.doc, roof.levelId)!.elevation, kind = a['kind'], hinge = a['hinge'], reveal = a['reveal'], frame = coatIn(a, 'frame', 'roof-window');
    const floor = has(a, 'level') ? r4(levelOf(b.doc, levelIn(b, a))!.elevation - own) : fresh ? 0 : windowStorey(b.doc, was)?.up ?? 0;
    for (const k of ['width', 'height', 'open'] as const) if (has(a, k)) x[k] = r4(a[k] as number);
    if (has(a, 'sill')) x.sill = r4((a['sill'] as number) + floor);
    else if (floor > 0 && fresh) x.sill = r4(floor + 0.9);
    if (kind === 'hatch') x.type = 'hatch';
    else if (kind) { delete x.type; delete x.hinge; }
    if (hinge && x.type !== 'hatch') b.note('only a hatch has a hinge to choose');
    else if (hinge === 'top') delete x.hinge;
    else if (hinge) x.hinge = hinge as 'left';
    if (reveal === 'plumb') delete x.reveal;
    else if (reveal) x.reveal = reveal as 'square';
    if (frame) x.frameColor = frame;
    b.change(d => { d.roofWindows[x.id] = x; });
    if (roofWindowFrame(x, roof, own)?.moved) b.note('at this height the slope has no room for it; it is shown at the nearest place on it');
}

const ATTIC_STAIR: Record<string, Schema> = {
    at: {...POINT, description: 'the middle of the hatch'}, ladder_towards: str('where the ladder comes down to: top, right, bottom, left, or degrees clockwise from the top'),
    length: num('of the hatch, default 1.2', 0.4, 4), width: num('of the hatch, default 0.7', 0.3, 3), angle: num('of the ladder, default 66', 45, 80), reach: num('instead of angle: from its foot to the hinge', 0.4, 5), open: bool('folded out, as a new one is'),
    handrail: oneOf(['none', 'left', 'right', 'both']), guard: bool('railing round the hatch above'), treads: FINISH, structure: FINISH, lid: FINISH, frame: FINISH,
};
function shapeAtticStair(b: Bench, was: Stair, a: Args): void {
    const x = structuredClone(was), clear = clearOf(b.doc, x.levelId), place = hatchPlace(x), towards = a['ladder_towards'];
    // a side is where the front of a thing would look; the stair turns to where one goes up, away from the foot
    if (has(a, 'ladder_towards')) place.rotation = rotationIn(towards) + (Number.isFinite(Number(towards)) ? 180 : 0);
    if (has(a, 'at')) place.c = p2(a['at']);
    for (const k of ['length', 'width'] as const) if (has(a, k)) place[k] = a[k] as number;
    if (has(a, 'angle')) place.reach = reachFor(a['angle'] as number, clear);
    else if (has(a, 'reach')) place.reach = fitReach(a['reach'] as number, clear);
    Object.assign(x, atHatch(place, x.hatch));
    const hatch = x.hatch!, treads = finishOr(a, 'treads'), structure = finishOr(a, 'structure'), lid = finishOr(a, 'lid'), frame = finishOr(a, 'frame');
    if (has(a, 'open')) foldStair(x, a['open'] as boolean);
    Object.assign(x.hatch ?? hatch, lid ? {lid} : {}, frame ? {frame} : {}, a['guard'] ? {guard: true} : {});
    if (a['guard'] === false) delete x.hatch!.guard;
    if (has(a, 'handrail')) x.railing = a['handrail'] as Stair['railing'];
    if (treads) x.treads = treads;
    if (structure) x.structure = structure;
    b.change(d => { d.stairs[x.id] = x; });
    for (const h of stairFactsOf(b.doc, x).hints) b.note(stairHintText[h].en);
}
/** The slope a dormer or a roof window goes into: the one over the place. */
function slopeAt(b: Bench, a: Args): {roofId: Id; edge: number; along: number} {
    const p = p2(a['at']), all = has(a, 'roof') ? [b.doc.roofs[b.refs.get(b.doc, 'roof', a['roof'] as string)]!] : Object.values(b.doc.roofs).filter(r => pointInPolygon(p, r.footprint));
    let best: {roofId: Id; edge: number; along: number; far: number} | null = null, high = -Infinity;
    for (const r of all) {
        const own = lowestSlope(r, p), z = (levelOf(b.doc, r.levelId)?.elevation ?? 0) + r.eave + (own?.far ?? 0);
        // where roofs run into each other the higher one is the roof
        if (own && z > high) [best, high] = [own, z];
    }
    if (!best) throw new Problem(`there is no slope of a roof over ${at(p)}`);
    return best;
}
function lowestSlope(r: Roof, p: Pt): {roofId: Id; edge: number; along: number; far: number} | null {
    let best: {roofId: Id; edge: number; along: number; far: number} | null = null;
    r.edges.forEach((e, i) => {
        const q = r.footprint[i]!, u = norm(sub(r.footprint[(i + 1) % r.footprint.length]!, q)), along = dot(sub(p, q), u), {from, to} = slopeSpan(r, i);
        // the plane that is lowest there is the one that is the roof
        const far = Math.abs(cross(u, sub(p, q))) * Math.tan(rad(e.pitch));
        if (e.type === 'slope' && e.pitch > 3 && along >= from && along <= to && (!best || far < best.far)) best = {roofId: r.id, edge: i, along, far};
    });
    return best;
}

const LINE: Record<string, Schema> = {
    kind: oneOf(LINE_KINDS, 'default: the first of its medium'), from: str('i3, or with one of its ports i3/out1; or a line it branches off'), to: str(),
    points: list(list(num(), '', 2, 3), '[x, y] or [x, y, height], the way between from and to', 1, 200), height: num('it runs at', -5, 20), laid: oneOf(['on', 'in'], 'on or in the walls'),
    diameter: num('', 0.002, 0.5), color: COLOR, spacing: num('drip: between two emitters', 0.05, 2), role: oneOf(['flow', 'return'], 'heat'), name: str(),
};
const lineFields = (a: Args): LineFields => ({...a, ...(has(a, 'color') ? {color: color(a['color'])} : {})}) as LineFields;

// ---- the operations -----------------------------------------------------------------------------------------------------

interface Operation { about: string; fields: Record<string, Schema>; need: string[]; /** has the fields of that one too: they are told to the model only there */ like?: string; /** used seldom: what it is for, in a few words. The instructions have only that, the rest is had with `details` op:<name> */ rare?: string; /** what came of it, for the model */ run(b: Bench, a: Args): string }

const called = (b: Bench, a: Args, kind: Parameters<Refs['name']>[0], id: Id): string => {
    if (has(a, 'as')) b.refs.alias(a['as'] as string, kind, id);
    return b.refs.name(kind, id);
};
const names = (b: Bench, kind: Parameters<Refs['name']>[0], ids: readonly Id[]): string => ids.map(id => b.refs.name(kind, id)).join(', ');
const extent = (b: Bench, w: Wall): string => `${b.refs.name('wall', w.id)} ${at(w.a)}→${at(w.b)}`;

export const OPERATIONS: Record<string, Operation> = {
    house: {
        about: 'A whole house body on a rectangle: outer walls, storeys, roof. The rectangle is the OUTSIDE. Against a house that is there it becomes an annexe, garage or porch that shares its wall.',
        fields: {
            x: num('left edge'), y: num('top edge'), width: num('along x', 0.5, 200), depth: num('along y', 0.5, 200), storeys: int('full storeys', 1, 10),
            attic_knee: num('makes an attic storey above them with this knee wall', 0, 2.4), wall_thickness: num('default 0.365', 0.05, 1), roof: oneOf(['none', ...KINDS]), pitch: ROOF['pitch']!,
            ridge: ROOF['ridge']!, overhang: ROOF['overhang']!, overhang_gable: ROOF['overhang_gable']!, covering: FINISH, facade: FINISH, level: str('the storey it stands on; default: ground floor'), as: AS,
        },
        need: ['x', 'y', 'width', 'depth'],
        run(b, a) {
            const kind = (a['roof'] ?? 'gable') as RoofKind | 'none', covering = finishOr(a, 'covering'), facade = finishOr(a, 'facade');
            let r!: ReturnType<typeof addHouseBlock>;
            b.change(d => {
                r = addHouseBlock(d, {x: a['x'] as number, y: a['y'] as number, w: a['width'] as number, h: a['depth'] as number}, {
                    full: (a['storeys'] as number | undefined) ?? 1, knee: (a['attic_knee'] as number | undefined) ?? null, roof: kind,
                    ...(has(a, 'wall_thickness') ? {thickness: a['wall_thickness'] as number} : {}), ...(has(a, 'pitch') ? {pitch: a['pitch'] as number} : {}),
                    ...(has(a, 'overhang') ? {overhang: a['overhang'] as number} : {}), ...(has(a, 'overhang_gable') ? {overhangGable: a['overhang_gable'] as number} : {}),
                    ...(has(a, 'level') ? {levelId: b.refs.level(b.doc, a['level'] as string)} : {}),
                });
            });
            if (!r.walls.length) throw new Problem('there are walls at all those places already');
            if (r.roof && (has(a, 'ridge') || covering)) shapeRoof(b, r.roof, {...(has(a, 'ridge') ? {kind, ridge: a['ridge'], ...(has(a, 'pitch') ? {pitch: a['pitch']} : {})} : {}), ...(covering ? {covering: a['covering']} : {})});
            if (facade) b.change(d => paintOutside(d, r.levels, facade, new Set(r.walls)));
            if (r.roof) called(b, a, 'roof', r.roof);
            return `storeys ${names(b, 'level', r.levels)}; walls ${r.walls.map(id => extent(b, b.doc.walls[id]!)).join(', ')}${r.roof ? `; roof ${b.refs.name('roof', r.roof)}` : ''}`;
        },
    },
    walls: {
        about: 'Walls along points, joined to what they touch. For a house of any outline: closed, line "outside", thickness 0.365. For partitions: line "axis" and the ends on other walls.',
        fields: {
            points: list(POINT, '', 2, 80), closed: bool('back to the first point'), line: oneOf(['axis', 'outside', 'inside'], 'what the points are; outside and inside only for a closed outline'),
            thickness: num('default 0.115', 0.03, 1.5), height: num('only when it is not the usual one: a low wall. A roof over it cuts it', 0.05, 12), through_roof: THROUGH, level: LEVEL, as: str('several walls get 1, 2, … at its end, in the order of the points'),
        },
        need: ['points'],
        run(b, a) {
            let pts = (a['points'] as unknown[]).map(p2);
            const line = (a['line'] ?? 'axis') as string, levelId = levelIn(b, a);
            if (line !== 'axis' && a['closed'] !== true) throw new Problem('line "outside" or "inside" needs closed: true');
            // clockwise on the plan: then the left faces are the outside
            const turned = signedArea(pts) < 0;
            // the first point stays the first, so that the walls come in the order of the points or just the other way round
            if (turned) pts = a['closed'] === true ? [pts[0]!, ...pts.slice(1).toReversed()] : pts.toReversed();
            let r!: ReturnType<typeof addWallChain>;
            b.change(d => {
                r = addWallChain(d, levelId, pts, {
                    closed: a['closed'] === true, line: line === 'axis' ? 'axis' : line === 'outside' ? 'left' : 'right', ...(has(a, 'thickness') ? {thickness: a['thickness'] as number} : {}),
                    ...(has(a, 'height') ? {height: a['height'] as number} : {}), ...(a['through_roof'] === true ? {toRoof: false} : has(a, 'height') ? {ownHeight: true} : {}),
                });
            });
            if (!r.walls.length) throw new Problem(r.shared.length ? `there are walls at all those places already: ${names(b, 'wall', r.shared)}` : 'these points lie too near to each other for a wall');
            const made = turned ? r.walls.toReversed() : r.walls, own = has(a, 'as') ? made.map((_, i) => `${a['as'] as string}${made.length > 1 ? i + 1 : ''}`) : [];
            own.forEach((name, i) => b.refs.alias(name, 'wall', made[i]!));
            return `walls ${made.map((id, i) => `${own[i] ? `${own[i]} = ` : ''}${extent(b, b.doc.walls[id]!)}`).join(', ')}${roomsText(b, levelId)}`;
        },
    },
    room: {
        about: 'A rectangular room; the rectangle is its CLEAR INSIDE. Sides that lie in existing walls use those.',
        fields: {x: num('left'), y: num('top'), width: num('', 0.3, 100), depth: num('', 0.3, 100), thickness: num('of new walls, default 0.115', 0.03, 1.5), name: str(), floor: FINISH, ceiling: FINISH, walls: FINISH, level: LEVEL, as: AS},
        need: ['x', 'y', 'width', 'depth'],
        run(b, a) {
            const [x, y, w, h] = ['x', 'y', 'width', 'depth'].map(k => a[k] as number) as [number, number, number, number], levelId = levelIn(b, a);
            b.change(d => void addRectangle(d, levelId, {x, y, w, h}, has(a, 'thickness') ? {thickness: a['thickness'] as number} : {}));
            const r = roomAt(b.doc, levelId, {x: x + w / 2, y: y + h / 2});
            if (!r) throw new Problem('no closed room came of it');
            called(b, a, 'room', r.id);
            return dressRoom(b, r, a);
        },
    },
    set_room: {
        about: 'Name, floor, ceiling, wall finish or clear size of a room. Accent walls go in accents.',
        fields: {
            room: str('short name or name'), at: POINT, level: LEVEL, name: str(), floor: FINISH, ceiling: FINISH, walls: FINISH,
            accents: list(obj({side: oneOf(SIDES), finish: FINISH}, ['side', 'finish']), 'single walls, by the side of the room they are on'),
            open_ceiling: bool('open up to the roof'), width: num('clear width along x; the wall moves and what hangs on it follows', 0.3, 100), depth: num('the same along y', 0.3, 100),
        },
        need: [],
        run: (b, a) => dressRoom(b, roomIn(b, a), a),
    },
    facade: {
        about: 'The outside of all outer walls (of one storey if one is named).',
        fields: {finish: FINISH, level: str('only this storey')}, need: ['finish'],
        run(b, a) {
            const f = finishIn(a['finish']), levels = has(a, 'level') ? [b.refs.level(b.doc, a['level'] as string)] : b.doc.levels.map(l => l.id);
            b.change(d => paintOutside(d, levels, f));
            return `facade ${finishText(f)}`;
        },
    },
    set_wall: {
        about: 'Thickness, height, lower edge, clear length or place of a wall, or the finish of one side. Moving a wall takes everything joined to it along.',
        fields: {
            wall: str(), thickness: num('', 0.03, 1.5), height: num('a roof over it cuts it', 0.05, 12), through_roof: THROUGH, usual_height: bool('gives up a height of its own: up to the ceiling, an outer wall up to the roof'), base: num('lower edge above the floor, where the wall begins; free below', 0, 12), base_to: num('the same at the other end if it slopes', 0, 12),
            base_on_roof: bool('lower edge along the roof beside it'), length: num('clear length', 0.1, 200), move_towards: oneOf(SIDES), move_by: num('metres', 0, 100),
            finish: FINISH, seen_from: POINT, only_this_room: ONLY,
        },
        need: ['wall'],
        run(b, a) {
            const id = b.refs.get(b.doc, 'wall', a['wall'] as string), w = b.doc.walls[id]!, f = finishOr(a, 'finish');
            if (a['usual_height'] === true && (has(a, 'height') || a['through_roof'] === true)) throw new Problem('usual_height goes neither with height nor with through_roof');
            if (a['only_this_room'] === true && !f) throw new Problem('only_this_room goes with finish and seen_from');
            if (f && !has(a, 'seen_from')) throw new Problem('finish needs seen_from: a point on the side of the wall that is meant');
            if (has(a, 'move_by') !== has(a, 'move_towards')) throw new Problem('move_towards and move_by go together');
            b.change(d => {
                if (has(a, 'thickness')) setThickness(d, id, a['thickness'] as number);
                const x = d.walls[id]!;
                if (a['usual_height'] === true) for (const k of ['height', 'heightB', 'toRoof', 'ownHeight'] as const) delete x[k];
                if (has(a, 'height') || has(a, 'through_roof')) {
                    delete x.toRoof;
                    delete x.ownHeight;
                    if (has(a, 'height')) x.height = a['height'] as number;
                    if (a['through_roof'] === true) x.toRoof = false;
                    else if (x.height !== undefined) x.ownHeight = true;
                }
                if (has(a, 'base') || has(a, 'base_to')) setBase(d, id, {...(has(a, 'base') ? {a: a['base'] as number} : {}), ...(has(a, 'base_to') ? {b: a['base_to'] as number} : {})});
                if (a['base_on_roof'] === true && !hangOnRoof(d, id)) throw new Problem('no roof lies beside this wall, or nothing of the wall is over it');
                if (has(a, 'length')) setWallLength(d, id, a['length'] as number);
                if (has(a, 'move_by')) {
                    const k = dot(leftOf(norm(sub(w.b, w.a))), DIR[a['move_towards'] as Side]);
                    if (Math.abs(k) < 0.7) throw new Problem(`${a['wall'] as string} runs that way; it can be moved square to itself only`);
                    const r = moveWallLine(d, [id], (a['move_by'] as number) * Math.sign(k));
                    if (r.clamped) b.note(`it could only be moved by ${n(Math.abs(r.delta))}`);
                }
            });
            const divided = f ? paintWall(b, id, sideAt(w, p2(a['seen_from'])), f, p2(a['seen_from']), a['only_this_room'] === true) : '';
            return `${extent(b, b.doc.walls[id]!)}, thickness ${n(b.doc.walls[id]!.thickness)}${hangs(b.doc.walls[id]!) ? `, lower edge ${footOf(b.doc.walls[id]!).map(n).join('→')}` : ''}${divided}`;
        },
    },
    storey: {
        about: 'A new storey above or below the others, with the outer walls of the one next to it.',
        fields: {where: oneOf(['above', 'below']), of: str('next to this storey; default: the top or the lowest one'), name: str(), height: num('clear height, default 2.5', 1, 12), copy_walls: bool('default true'), as: AS}, need: ['where'],
        run(b, a) {
            let id!: Id;
            b.change(d => {
                id = addLevel(d, a['where'] as 'above' | 'below', {
                    ...(has(a, 'of') ? {of: b.refs.level(b.doc, a['of'] as string)} : {}), ...(has(a, 'name') ? {name: a['name'] as string} : {}), ...(has(a, 'height') ? {height: a['height'] as number} : {}),
                    ...(has(a, 'copy_walls') ? {copyWalls: a['copy_walls'] as boolean} : {}),
                });
            });
            const l = levelOf(b.doc, id)!;
            return `${called(b, a, 'level', id)} ${said(l.name)}, floor at ${n(l.elevation)}${roomsText(b, id)}`;
        },
    },
    set_storey: {
        about: 'Name or clear height of a storey.', fields: {level: str(), name: str(), height: num('', 1, 12)}, need: ['level'],
        run(b, a) {
            const id = b.refs.level(b.doc, a['level'] as string);
            b.change(d => {
                if (has(a, 'name')) d.levels.find(l => l.id === id)!.name = a['name'] as string;
                if (has(a, 'height')) setLevelHeight(d, id, a['height'] as number);
            });
            const l = levelOf(b.doc, id)!;
            return `${b.refs.name('level', id)} ${said(l.name)} clear height ${n(l.height)}`;
        },
    },
    opening: {
        about: 'A door, window or passage in the wall nearest to `at` (its middle). Size, sill and sashes default to what is usual for the type; windows and outer doors open inwards by themselves.',
        fields: {type: OPENING_TYPE, at: POINT, level: LEVEL, ...OPENING, as: AS}, need: ['type', 'at'],
        run(b, a) {
            const type = a['type'] as OpeningType, levelId = levelIn(b, a), {wall, pos} = wallNear(b.doc, levelId, p2(a['at']));
            const outer = outerSide(plainWalls(b.doc, levelId), wall), id = newId('opening');
            const o = shapeOpening(b, {id, wallId: wall.id, ...openingDefaults(type), pos, ...(outer === 'left' ? {flipSide: true} : {})}, a);
            // without a wish it slides to where there is room
            if (type === 'door-sliding' && !has(a, 'hinge_near') && slideBlock(b.doc, o) && !slideBlock(b.doc, {...o, flipHinge: true})) o.flipHinge = true;
            putOpening(b, o);
            return `${called(b, a, 'opening', id)} ${type} ${n(o.width)}×${n(o.height)}${blocksText(o)} in ${b.refs.name('wall', wall.id)} at ${at(openingPlace(b.doc.openings[id]!, wall).p)}`;
        },
    },
    set_opening: {
        about: 'Changes a door or window.', fields: {opening: str(), type: OPENING_TYPE, at: {...POINT, description: 'its new middle, in the same wall'}, ...OPENING}, need: ['opening'], like: 'opening',
        run(b, a) {
            const id = b.refs.get(b.doc, 'opening', a['opening'] as string);
            if (has(a, 'type')) b.change(d => setOpeningType(d, id, a['type'] as OpeningType));
            const o = b.doc.openings[id]!, w = b.doc.walls[o.wallId]!;
            const pos = has(a, 'at') ? nearestOnSegment(p2(a['at']), w.a, w.b).t * dist(w.a, w.b) : o.pos;
            putOpening(b, shapeOpening(b, {...o, pos}, a));
            const now = b.doc.openings[id]!;
            return `${b.refs.name('opening', id)} ${now.type} ${n(now.width)}×${n(now.height)} sill ${n(now.sill)}${blocksText(now)}`;
        },
    },
    roof: {
        about: 'A roof on a storey: over its outer walls, or over `points`. The house operation makes one already.',
        fields: {level: str('the storey it covers; default: the top one'), points: list(POINT, 'outline of the walls below, without the overhang', 3, 40), eave: num('height of its underside at the walls above the floor of the storey; default: the clear height (a knee wall is less)', 0, 12), replaces: list(str(), 'pieces (roofs, blocks, railings) of an old roof that go; points then default to what they covered', 1, 200), ...ROOF, as: AS}, need: ['kind'],
        run(b, a) {
            const old = has(a, 'replaces') ? oldRoof(b, a['replaces'] as string[]) : null, levelId = has(a, 'level') ? b.refs.level(b.doc, a['level'] as string) : old?.levelId ?? b.doc.levels.at(-1)!.id, id = newId('roof');
            if (old && !old.outline && !has(a, 'points')) throw new Problem('the pieces lie apart and no outer walls say what they cover; give points');
            const outline = has(a, 'points') ? (a['points'] as unknown[]).map(p2) : old ? old.outline! : levelRooms(b.doc, levelId).exteriors.toSorted((x, y) => area(y) - area(x))[0];
            // what was found by itself may be a shaft between two walls; what somebody gave is meant, also a strip beside a dormer
            if (!has(a, 'points') && (!outline || area(outline) < 0.5)) throw new Problem(`there are no closed outer walls on ${b.refs.name('level', levelId)}${outline ? `, only a gap of ${n(area(outline))} m² between walls` : ''}; give points`);
            const wrong = outlineFault(outline!);
            if (wrong) throw new Problem(`points: ${wrong}`);
            if (old) takeAway(b, old.refs, outline!, levelId);
            const fp = signedArea(outline!) < 0 ? outline!.toReversed() : [...outline!], kind = a['kind'] as RoofKind, height = levelOf(b.doc, levelId)!.height;
            b.change(d => {
                d.roofs[id] = {
                    id, levelId, footprint: fp.map(roundPt), ...roofPreset(kind, fp, has(a, 'pitch') ? {pitch: a['pitch'] as number} : {}), eave: r4((a['eave'] as number | undefined) ?? height),
                    thickness: 0.28, overhang: 0.5, overhangGable: 0.3, covering: {...DEFAULTS.roof}, gutters: true,
                };
            });
            shapeRoof(b, id, a);
            return `${called(b, a, 'roof', id)} ${kind}${old ? ` over ${fp.map(at).join(' ')} in place of ${old.refs.length} pieces` : ''}`;
        },
    },
    roof_terrace: {
        rare: 'a walkable terrace on a roof, pitched or flat, or changes one',
        about: 'A walkable terrace on a roof, or changes one (`terrace`). A pitched roof becomes flat under it, the rest keeps its slope; railing, upstand and threshold come by themselves: never piece it together from roofs, blocks and fences.',
        fields: {
            roof: str(), at: POINT, terrace: str(), points: list(POINT, 'for a part of the roof', 3, 40), short_of: oneOf(SIDES, 'or: it stops short of this side,'), beside: str('beside this dormer\'s door, opening or wall'), length: num('or so long', 0.5, 100),
            guard: oneOf(['railing', 'glass', 'parapet', 'none']), guard_height: num('', 0.3, 3), guard_finish: FINISH, floor: FINISH, build_up: num('', 0, 1),
            door_in: list(str(), 'dormers that get a door to it', 1, 20), raise_front: RAISE, name: str(), as: AS,
        },
        need: [],
        run(b, a) {
            const guardFinish = finishOr(a, 'guard_finish'), floor = finishOr(a, 'floor');
            const r = layTerrace(b, {...a, ...(has(a, 'at') ? {at: p2(a['at'])} : {}), ...(has(a, 'points') ? {points: (a['points'] as unknown[]).map(p2)} : {}), ...(guardFinish ? {guard_finish: guardFinish} : {}), ...(floor ? {floor} : {})} as TerraceWish);
            b.touched.add(b.doc.rooms[r.id]!.levelId);
            return `${called(b, a, 'room', r.id)} ${r.text}`;
        },
    },
    set_roof: {
        about: 'Changes a roof.', fields: {roof: str(), ...ROOF, level: str('the storey whose outer walls carry it and go up to it; the roof itself stays as high as it is'), eave: num('height of its underside at the walls above the floor of its storey', 0, 12), eaves_above_ground_floor: num('pulls the eaves to this height; storeys come and go with it', 1, 40), ridge_height: num('above the floor of its storey', 0.5, 40)}, need: ['roof'],
        run(b, a) {
            const id = b.refs.get(b.doc, 'roof', a['roof'] as string);
            if (has(a, 'eaves_above_ground_floor')) b.change(d => {
                const r = setEavesHeight(d, id, a['eaves_above_ground_floor'] as number);
                if (r.stoppedBy) b.note(`a storey stays because ${r.stoppedBy} things are on it`);
            });
            if (has(a, 'level')) b.change(d => roofToStorey(d, id, b.refs.level(b.doc, a['level'] as string)));
            shapeRoof(b, id, a);
            b.change(d => {
                if (has(a, 'eave')) {
                    d.roofs[id]!.eave = r4(a['eave'] as number);
                    delete d.roofs[id]!.kneeInside;
                }
                if (has(a, 'ridge_height')) setRidge(d, id, a['ridge_height'] as number);
            });
            const r = b.doc.roofs[id]!;
            return `${b.refs.name('roof', id)} eave ${n(r.eave)}, pitch ${[...new Set(r.edges.filter(e => e.type !== 'gable').map(e => n(e.pitch)))].join('/')}`;
        },
    },
    dormer: {
        about: 'A dormer on the slope over `at`, with one window under its eave unless `windows` or window_count say otherwise. The window_… fields hold for all `windows` that say nothing of their own.',
        fields: {at: POINT, roof: str(), ...DORMER, as: AS},
        need: ['at'],
        run(b, a) {
            const s = slopeAt(b, a), cut = a['kind'] === 'cut', roof = b.doc.roofs[s.roofId]!, id = newId('dormer');
            const base = cut ? newCut(b.doc, roof, s.edge, s.along, {width: a['width'] as number | undefined, setback: a['setback'] as number | undefined, depth: a['depth'] as number | undefined, id}) : dormerDefaults(roof, s.edge, s.along, (a['kind'] ?? 'gable') as 'gable');
            if (!base) throw new Problem(`no ${cut ? 'cut' : 'dormer'} fits there`);
            const width = (a['width'] as number | undefined) ?? base.width;
            const window = cut ? base.window! : {...base.window!, width: Math.max(0.3, r4(width - 0.5)), sashes: width > 2 ? 2 : base.window!.sashes};
            shapeDormer(b, {...base, id, width, window}, a);
            return `${called(b, a, 'dormer', id)} ${n(width)} wide${cutText(b, id)}${dormerWindowsText(b.doc, id)}`;
        },
    },
    set_dormer: {
        about: 'Changes a dormer that is there; what is left out stays. `windows` is the whole list in its order: {} leaves one as it is, a shorter list takes the last away.',
        fields: {dormer: str(), at: {...POINT, description: 'a point over the slope it moves along or to'}, ...DORMER}, need: ['dormer'], like: 'dormer',
        run(b, a) {
            const id = b.refs.get(b.doc, 'dormer', a['dormer'] as string), x = b.doc.dormers[id]!;
            const kind = a['kind'] as Dormer['kind'] | undefined, upright = (k: string) => k === 'gable' || k === 'hip';
            // to a cut and back more changes than the name
            const other = kind && kind !== x.kind && [kind, x.kind].includes('cut');
            if (other) b.change(d => setDormerKind(d, id, kind));
            shapeDormer(b, other ? b.doc.dormers[id]! : {
                ...x, ...(has(a, 'at') ? slopeAt(b, {at: a['at']}) : {}),
                // a gable's pitch on a lean-to roof would never meet the slope
                ...(kind && upright(kind) !== upright(x.kind) ? {pitch: dormerPitch(kind, b.doc.roofs[x.roofId]!.edges[x.edge]!.pitch)} : {}),
            }, a);
            const now = b.doc.dormers[id]!;
            return `${b.refs.name('dormer', id)} ${now.kind} ${n(now.width)} wide${now.kind === 'cut' ? cutText(b, id) : `, front ${n(now.eave)} high`}${dormerWindowsText(b.doc, id)}`;
        },
    },
    roof_window: {
        about: 'A window in the slope over `at`.', fields: {at: POINT, roof: str(), ...ROOF_WINDOW, as: AS}, need: ['at'],
        run(b, a) {
            const s = slopeAt(b, a), hatch = a['kind'] === 'hatch', id = newId('roofWindow'), base = roofWindowDefaults(b.doc.roofs[s.roofId]!, s.edge, s.along);
            if (!base) throw new Problem('no window fits there');
            const here = (roofCuts(b.doc).get(s.roofId) ?? []).some(c => c.levelId === b.levelId);
            shapeRoofWindow(b, {...base, id, ...(hatch ? {width: 0.45, height: 0.73} : {})}, here ? {level: b.refs.name('level', b.levelId), ...a} : a, true);
            return `${called(b, a, 'roofWindow', id)} ${roofWindowText(b.doc, b.doc.roofWindows[id]!, b.refs)}`;
        },
    },
    set_roof_window: {
        about: 'Changes one that is there.', fields: {window: str(), at: POINT, ...ROOF_WINDOW}, need: ['window'], like: 'roof_window',
        run(b, a) {
            const id = b.refs.get(b.doc, 'roofWindow', a['window'] as string), x = b.doc.roofWindows[id]!;
            shapeRoofWindow(b, {...x, ...(has(a, 'at') ? slopeAt(b, {at: a['at']}) : {})}, a, false);
            return `${b.refs.name('roofWindow', id)} ${roofWindowText(b.doc, b.doc.roofWindows[id]!, b.refs)}`;
        },
    },
    attic_stair: {
        rare: 'a folding attic stair (Bodentreppe) with its hatch',
        about: 'A folding attic stair (Bodentreppe, Klapptreppe): a hatch in the ceiling of `level`, lid and ladder. It cuts the floor above by itself.',
        fields: {...ATTIC_STAIR, level: LEVEL, as: AS}, need: ['at', 'ladder_towards'],
        run(b, a) {
            const levelId = levelIn(b, a), id = newId('stair');
            shapeAtticStair(b, newFolding(id, levelId, {c: p2(a['at']), rotation: 0, length: FOLDING.length, width: FOLDING.width, reach: reachFor(FOLDING.angle, clearOf(b.doc, levelId))}), a);
            return `${called(b, a, 'stair', id)} ${atticStairText(b.doc, b.doc.stairs[id]!)}`;
        },
    },
    set_attic_stair: {
        rare: 'changes or folds up one that is there',
        about: 'Changes one that is there; open: false folds it up into the ceiling.',
        fields: {stair: str(), ...ATTIC_STAIR}, need: ['stair'], like: 'attic_stair',
        run(b, a) {
            const id = b.refs.get(b.doc, 'stair', a['stair'] as string), s = b.doc.stairs[id]!;
            if (!isFolding(s)) throw new Problem(`${a['stair'] as string} is no folding attic stair`);
            shapeAtticStair(b, s, a);
            return `${b.refs.name('stair', id)} ${atticStairText(b.doc, b.doc.stairs[id]!)}`;
        },
    },
    stair: {
        about: 'A stair up to the next storey. `at` is the middle of the front edge of its first step. It cuts its hole by itself; the length follows from the height. The folding one up to a cold attic: attic_stair.',
        fields: {
            at: POINT, up_towards: str('where one walks on the first steps: top, right, bottom, left, or degrees clockwise from the top'), shape: oneOf(stairPresets.map(s => s.id)), turns: oneOf(['right', 'left'], 'for shapes with a turn'),
            enter: oneOf(['left', 'straight', 'right'], 'winder-ends (a plain rectangle, winders at its ends): over which side of the rectangle one gets on, seen going up along it'),
            leave: oneOf(['left', 'straight', 'right'], 'the same for getting off at the top'), length: num('of the rectangle of winder-ends or straight', 0.5, 20),
            width: num('', 0.5, 5), steps: int('risers', 2, 60), style: oneOf(['closed', 'open', 'solid'], 'with risers, open between the treads, or a solid block'), railing: oneOf(['none', 'left', 'right', 'both']), handrail: bool('only a handrail, as on a wall, no bars'),
            treads: FINISH, risers: FINISH, structure: FINISH, railing_finish: FINISH, railing_color: COLOR, bar_gap: BARS, level: LEVEL, as: AS,
        },
        need: ['at', 'up_towards'],
        run(b, a) {
            const levelId = levelIn(b, a), preset = stairPreset((a['shape'] ?? 'straight') as StairPreset)!, rise = floorToFloor(b.doc, levelId), p = p2(a['at']), id = newId('stair');
            const width = (a['width'] as number | undefined) ?? preset.width, risers = finishOr(a, 'risers'), structure = finishOr(a, 'structure');
            const rail = has(a, 'railing_finish') ? coatOf(finishIn(a['railing_finish']), 'railing') : has(a, 'railing_color') ? color(a['railing_color'], 'railing_color') : undefined;
            // the rectangle's own words; its first step stays where it was asked for
            const ends = (s: Stair): Stair => {
                const strip = stairStrip(s);
                if (!strip) return s;
                const next = {...strip, bottom: (a['enter'] ?? strip.bottom) as StairEnd, top: (a['leave'] ?? strip.top) as StairEnd, length: (a['length'] as number | undefined) ?? strip.length};
                const {segments, preset: form} = stripStair(next);
                return {...s, segments, preset: form};
            };
            const make = (steps?: number): Stair => {
                const segments = preset.segments(rise, width, steps);
                return ends({
                    id, levelId, x: p.x, y: p.y, rotation: (rotationIn(a['up_towards']) + (Number.isFinite(Number(a['up_towards'])) ? 0 : 180)) % 360, preset: preset.id, width, segments: a['turns'] === 'left' ? mirrorSegments(segments) : segments,
                    style: (a['style'] ?? 'closed') as Stair['style'], railing: (a['railing'] ?? 'both') as Stair['railing'], treads: finishOr(a, 'treads') ?? {material: 'parquet'},
                    ...(risers ? {risers} : {}), ...(structure ? {structure} : {}), ...(rail ? {railingColor: rail} : {}), ...(has(a, 'bar_gap') ? {barGap: a['bar_gap'] as number} : {}), ...(a['handrail'] ? {handrail: true} : {}), ...(steps ? {steps} : {}),
                });
            };
            const first = make(a['steps'] as number | undefined), better = has(a, 'steps') ? null : betterStepsFor(first, rise), s = better === null ? first : make(better);
            b.change(d => { d.stairs[id] = s; });
            const box = boundsOf(stairLayoutOf(b.doc, s).outline)!, f = stairFactsOf(b.doc, s);
            if (!levelAbove(b.doc, levelId)) b.note('there is no storey above it yet');
            for (const h of f.hints) b.note(stairHintText[h].en);
            const strip = stairStrip(s);
            if (!strip && (has(a, 'enter') || has(a, 'leave') || has(a, 'length'))) b.note('enter, leave and length are only for winder-ends and straight');
            else if (strip && has(a, 'length') && strip.length > (a['length'] as number) + 1e-3) b.note(`its turns need a rectangle of at least ${n(stripLeast(strip))}`);
            const room = roomAt(b.doc, levelId, p);
            if (room && !stairLayoutOf(b.doc, s).outline.every(q => pointInPolygon(add(q, mul(norm(sub(centroid(room.polygon), q)), 0.03)), room.polygon))) b.note('it goes through a wall of the room it begins in');
            return `${called(b, a, 'stair', id)} takes ${at({x: box.minX, y: box.minY})}–${at({x: box.maxX, y: box.maxY})}`;
        },
    },
    item: {
        about: 'A thing from the catalogue. Against a wall: `at` roughly where and `back_to`. Free: `at` and `facing`. On another thing: `on`.',
        fields: {type: str('id from the catalogue'), level: LEVEL, ...ITEM, as: AS}, need: ['type'],
        run(b, a) {
            const type = itemTypeIn(a['type'] as string), id = newId('item');
            if (!has(a, 'at') && !has(a, 'on')) throw new Problem('say where: `at`, or `on` another thing');
            const it = shapeItem(b, {id, levelId: levelIn(b, a), type: type.id, x: 0, y: 0, elevation: 0, rotation: 0, ...structuredClone(freshOf(type).size), ...(type.fresh ? {params: {...type.fresh.params}} : {})}, a, true);
            const first = !Object.values(b.doc.items).some(i => i.type === type.id), surfaces = first ? surfacesText(type) : '';
            putItem(b, it);
            return `${called(b, a, 'item', id)} ${typeName(type.id)} at ${at(it)} faces ${facing(it.rotation)}, ${n(it.w)}×${n(it.d)}×${n(it.h)}${inRoofText(b.doc, b.doc.items[id]!)}${surfaces ? `; its surfaces: ${surfaces}` : ''}${portsText(it) ? `; ports ${portsText(it)}` : ''}${gatesText(it, a['params'])}`;
        },
    },
    set_item: {
        about: 'Moves or changes a thing. With `type` another piece takes its place and stays the same thing: name, place and links are kept, size and finishes are the new ones.', fields: {item: str(), type: str('id from the catalogue, to replace it'), ...ITEM}, need: ['item'],
        run(b, a) {
            const itemId = b.refs.get(b.doc, 'item', a['item'] as string), other = has(a, 'type') ? itemTypeIn(a['type'] as string).id : null;
            if (other !== null && other !== b.doc.items[itemId]!.type) {
                const changed = replaced(b.doc, [itemId], other);
                b.change(d => { for (const i of changed) d.items[i.id] = i; });
            }
            const was = b.doc.items[itemId]!, riders = ridersOf(b.doc, was), it = shapeItem(b, was, a, false);
            putItem(b, it, riders.length ? follow(was, it, riders) : []);
            linesAt(b, was);
            return `${b.refs.name('item', it.id)} at ${at(it)} faces ${facing(it.rotation)}, ${n(it.w)}×${n(it.d)}×${n(it.h)}${inRoofText(b.doc, b.doc.items[it.id]!)}${gatesText(it, a['params'])}`;
        },
    },
    line: {
        rare: 'a pipe, hose or cable from thing to thing or along points, in the house and the garden',
        about: `A pipe, hose or cable. With \`from\` and \`to\` it finds its way by itself, along the walls or on the ground outside, and is connected; \`points\` lead it another way or end it at no thing. The sorts with diameter and height: ${sortsText()}.`,
        fields: {medium: oneOf(MEDIA), ...LINE, level: LEVEL, as: AS}, need: ['medium'],
        run(b, a) {
            const {ids, text} = layLine(b, lineFields(a) as LineFields & {medium: (typeof MEDIA)[number]}, has(a, 'level') ? levelIn(b, a) : undefined);
            called(b, a, 'line', ids[0]!);
            return text;
        },
    },
    set_line: {
        rare: 'changes one',
        about: 'Changes a line. Another end lays it anew unless `points` are given; "none" takes it off its thing.', fields: {line: str(), ...LINE}, need: ['line'], like: 'line',
        run: (b, a) => changeLine(b, b.refs.get(b.doc, 'line', a['line'] as string), lineFields(a)),
    },
    ground: {
        about: 'An area outside: lawn, terrace, path, bed, water. Later ones lie on top.',
        fields: {kind: oneOf(Object.keys(ZONE_DEFAULTS)), points: list(POINT, 'with `width` the middle of a path', 2, 80), width: num('of a path', 0.2, 20), radius: num('rounds the corners', 0, 50), edging: oneOf(Object.keys(EDGINGS)), raised: bool('raised bed'), stepping: bool('path of single slabs'), drive: bool('paving for cars'), finish: FINISH, height: num('of its surface', -3, 5), high: num('ramp: height of its upper end, `height` is the lower', -3, 5), up: oneOf(SIDES), name: str(), planting: str('bed: see plant'), lie: oneOf(['level', 'follow']), bank: num('1 : bank', 0.2, 20), as: AS}, need: ['kind', 'points'],
        run(b, a) {
            const kind = a['kind'] as ZoneKind, id = newId('zone'), levelId = groundLevel(b.doc)?.id ?? b.levelId, f = finishOr(a, 'finish'), planting = has(a, 'planting') ? plantingOf(a['planting'] as string) : undefined;
            if (planting?.length && !isPlantable({kind})) throw new Problem(`nothing grows in ${kind}: take flowerbed, soil, gravel or water`);
            if (!has(a, 'width') && (a['points'] as unknown[]).length < 3) throw new Problem('an area needs three corners; a path needs `width`');
            b.change(d => {
                d.zones[id] = {id, levelId, kind, polygon: (a['points'] as unknown[]).map(p2), ...structuredClone(ZONE_DEFAULTS[kind]), ...(f ? {finish: f} : {}), ...(has(a, 'height') ? {height: a['height'] as number} : {}), ...(has(a, 'name') ? {name: a['name'] as string} : {})};
                const z = d.zones[id]!, radius = has(a, 'radius') ? a['radius'] as number : 0, nodes = z.polygon.map(p => ({...p, ...(radius ? {radius} : {})}));
                if (has(a, 'width')) putShape(z, {kind: 'path', nodes, width: a['width'] as number});
                else if (radius) putShape(z, {kind: 'outline', nodes});
                if (a['stepping'] && has(a, 'width')) { z.stepping = {size: a['width'] as number, step: PATH.step}; delete z.border; }
                if (has(a, 'width') && kind === 'water') { z.stream = true; z.height = 0.02; setEdging(z, 'stones'); }
                if (a['raised'] && (kind === 'flowerbed' || kind === 'soil')) setRaised(d, id, true);
                if (a['drive']) z.use = 'drive';
                if (has(a, 'edging')) setEdging(z, a['edging'] as Edging);
                if (has(a, 'height')) z.height = a['height'] as number;
                if (planting?.length) z.planting = planting;
                if (has(a, 'lie') && !has(a, 'high')) z.lie = a['lie'] as 'level' | 'follow';
                if (has(a, 'bank')) z.bank = a['bank'] as number;
                // a height that was given is one over the ground at the house
                if (!has(a, 'height') && !has(a, 'high')) seatZone(d, id);
                if (!has(a, 'high') || kind === 'water' || kind === 'pool') return;
                z.slope = {rotation: has(a, 'up') ? upTo(z.polygon, DIR[a['up'] as Side]) : likelySlope(d, levelId, z.polygon), high: 0};
                putHeights(z as typeof z & {slope: NonNullable<Zone['slope']>}, (a['height'] as number | undefined) ?? 0, a['high'] as number);
            });
            const z = b.doc.zones[id]!;
            return `${called(b, a, 'zone', id)} ${kind}${isSloped(z) ? slopeText(z) : ''}`;
        },
    },
    water: {
        rare: 'what a pond or pool is like under the water (zones, depths, steps, ladder, bench, cover), and a deck round it; a stream is ground water with width',
        about: 'Of a pond or pool that ground has made. Pond: `shelves` from the edge inwards, the last goes to the middle; usual: marsh 0.4 wide 0.15 deep, shallow 0.6/0.4, deep 0.9. Pool: `depth`, `deep` at the far end from the way in. `deck` goes along with the water. quantities then knows volume and liner.',
        fields: {target: str(), shelves: list(list(num(), '[width, depth]', 2, 2), '', 1, 8), flat: bool('a flat floor again'), depth: num('pool', 0.2, 5), deep: num('pool', 0.2, 5), entry: oneOf(['none', 'corner', 'full', 'roman', 'ladder']), bench: bool(), cover: num('pool: 0 to 1', 0, 1), lining: FINISH, deck: oneOf(['none', 'deck', 'paving']), deck_widths: list(num(), 'one for all sides, or one for each side of the outline', 1, 8)}, need: ['target'],
        run(b, a) {
            const id = b.refs.get(b.doc, 'zone', a['target'] as string), z = b.doc.zones[id]!, pool = z.kind === 'pool', f = finishOr(a, 'lining');
            if (!isWater(z)) throw new Problem(`${String(a['target'])} is no pond or pool`);
            if (has(a, 'shelves') && pool) throw new Problem('a pool has depth and deep, a pond has shelves');
            if (!pool && ['depth', 'deep', 'entry', 'bench', 'cover'].some(k => has(a, k))) throw new Problem('a pond has shelves; depth, deep, entry, bench and cover are for a pool');
            b.change(d => {
                const x = d.zones[id]!;
                if (a['flat']) setBasin(x, false);
                if (has(a, 'shelves')) setBasinPart(x, 'shelves', (a['shelves'] as [number, number][]).map(([width, depth]) => ({width, depth: Math.max(0.02, depth)})));
                for (const k of ['depth', 'deep'] as const) if (has(a, k)) setBasinPart(x, k, a[k] as number);
                if (has(a, 'entry')) setBasinPart(x, 'entry', a['entry'] === 'none' ? undefined : a['entry'] as 'corner');
                if (has(a, 'bench')) setBasinPart(x, 'bench', a['bench'] ? true : undefined);
                if (has(a, 'cover')) setBasinPart(x, 'cover', (a['cover'] as number) || undefined);
                if (f) setBasinPart(x, 'lining', f);
                if (has(a, 'deck')) surroundPool(d, id, a['deck'] === 'none' ? null : a['deck'] as 'deck', (a['deck_widths'] as number[] | undefined) ?? undefined);
                else if (has(a, 'deck_widths')) { const deck = deckOfPool(d, id); if (!deck) throw new Problem('there is no deck yet: say `deck` as well'); (a['deck_widths'] as number[]).forEach((w, i, all) => setDeckWidth(d, deck.id, all.length > 1 ? i : null, w)); }
            });
            const now = b.doc.zones[id]!, set = zoneSettings(b.doc, now.levelId).get(id), form = now.basin && set ? basinOf(now, zoneShape(now, set)) : null, deck = deckOfPool(b.doc, id);
            return `${form ? `${Math.round(form.volume * 10) / 10} m³ of water, ${Math.round(form.deepest * 100) / 100} m at the deepest${form.left.length ? '; too narrow for all shelves: the deeper ones are left out' : ''}${now.basin!.entry && !form.ladder && !form.steps ? '; no place for that way in' : ''}` : 'flat floor'}${deck ? `; deck ${b.refs.name('zone', deck.id)}` : ''}`;
        },
    },
    garden_steps: {
        rare: 'steps in the garden, from below to above; their height follows from the ground',
        about: 'Steps outside between two places. How high they climb and how many there are follows from the ground or terrace at both ends. They go through a garden wall by themselves.',
        fields: {from: POINT, to: POINT, kind: oneOf(['block', 'slab', 'riser', 'sleeper'], 'stone blocks; slabs on a base; upright stones or timbers with gravel behind'), width: num('', 0.3, 10), steps: int('', 1, 200), cheeks: bool('a low wall on either side'), finish: FINISH, as: AS}, need: ['from', 'to'],
        run(b, a) {
            const levelId = groundLevel(b.doc)?.id ?? b.levelId, id = newId('stair'), garden = (a['kind'] ?? 'block') as NonNullable<Stair['garden']>, p = p2(a['from']), q = p2(a['to']);
            if (dist(p, q) < 0.25) throw new Problem('the two ends are at the same place');
            const s = gardenSteps(b.doc, levelId, id, p, q, {garden, width: (a['width'] as number | undefined) ?? 1.2, treads: finishOr(a, 'finish') ?? STEP_FINISH[garden].treads, ...(has(a, 'steps') ? {steps: a['steps'] as number} : {}), ...(a['cheeks'] ? {cheeks: true as const} : {})});
            b.change(d => { d.stairs[id] = s; });
            const {facts, rise} = stairLayoutOf(b.doc, b.doc.stairs[id]!);
            for (const h of facts.hints) b.note(stairHintText[h].en);
            return `${called(b, a, 'stair', id)} ${facts.steps} steps, ${n(rise)} m high, ${n(facts.rise)} by ${n(facts.going)}`;
        },
    },
    hold_slope: {
        rare: 'garden walls at all edges of a terrace or plateau where the ground is higher or lower',
        about: 'Puts garden walls at the edges of a level area where there is a bank now. `style` as in fence.',
        fields: {target: str('the area or plateau'), style: oneOf(BARRIER_STYLES.wall.map(s => s.id)), finish: FINISH}, need: ['target'],
        run(b, a) {
            const r = b.refs.find(b.doc, a['target'] as string), f = finishOr(a, 'finish');
            let made: Id[] = [];
            b.change(d => { made = holdEdges(d, r.id, {style: (a['style'] as string | undefined) ?? 'dry', ...(f ? {finish: f} : {})}); });
            if (!made.length) throw new Problem('there is no bank at its edges');
            return made.map(id => b.refs.name('barrier', id)).join(', ');
        },
    },
    fence: {
        about: 'A fence, hedge, railing, glass balustrade or garden wall along points. A wall holds the slope: no bank where it stands; its height counts over the ground behind it.',
        fields: {kind: oneOf(Object.keys(BARRIER_DEFAULTS)), points: list(POINT, '', 2, 80), closed: bool(), height: num('', 0.1, 6), style: str(`${Object.entries(BARRIER_STYLES).map(([k, v]) => `${k}: ${v.map(s => s.id).join(', ')}`).join('; ')}`), bar_gap: BARS, finish: FINISH, level: str('default: on the ground outside'), species: str('hedge: see plant'), thickness: num('wall', 0.06, 2), cap: oneOf(['none', 'rough', 'stone', 'brick', 'wood'], 'wall'), as: AS}, need: ['kind', 'points'],
        run(b, a) {
            const kind = a['kind'] as Barrier['kind'], id = newId('barrier'), own = BARRIER_DEFAULTS[kind], f = finishOr(a, 'finish'), ground = !has(a, 'level');
            const style = (a['style'] as string | undefined) ?? own.style;
            if (!BARRIER_STYLES[kind].some(s => s.id === style)) throw new Problem(`a ${kind} has the styles ${BARRIER_STYLES[kind].map(s => s.id).join(', ')}`);
            if (has(a, 'bar_gap') && !barsOf({kind, style})) throw new Problem(`a ${kind} of the style ${style} has no bars`);
            const species = kind === 'hedge' ? hedgeKind((a['species'] as string | undefined) ?? NEW_HEDGE) : '';
            if (kind !== 'hedge' && has(a, 'species')) throw new Problem('only a hedge has a species');
            const levelId = ground ? groundLevel(b.doc)?.id ?? b.levelId : levelIn(b, a), floor = levelOf(b.doc, levelId)!.elevation;
            b.change(d => {
                d.barriers[id] = {id, levelId, kind, points: (a['points'] as unknown[]).map(p2), ...(a['closed'] ? {closed: true} : {}), height: (a['height'] as number | undefined) ?? own.height, elevation: ground ? r4(d.site.groundElevation - floor) : 0, ...(onRamp(d, levelId, {points: (a['points'] as unknown[]).map(p2), closed: a['closed'] === true}) ? {follows: true} : {}), style, ...(has(a, 'bar_gap') ? {barGap: a['bar_gap'] as number} : {}), finish: f ?? {...own.finish}};
                if (kind === 'wall') {
                    const w = d.barriers[id]!;
                    if (!f) delete w.finish;
                    if (has(a, 'thickness')) w.thickness = a['thickness'] as number;
                    if (has(a, 'cap')) w.cap = a['cap'] as NonNullable<Barrier['cap']>;
                    w.points = beforeEdge(b.doc, levelId, w.points, w.closed === true, wallThickness(w) / 2);
                }
                // a colour that was asked for is the green of a hedge of no species
                if (species && (!f || has(a, 'species'))) setHedgeSpecies(d.barriers[id]!, species);
            });
            return `${called(b, a, 'barrier', id)} ${kind}${hedgeText(b.doc.barriers[id]!)}`;
        },
    },
    stair_from_model: {
        rare: 'makes an imported stair a real one',
        about: 'Makes a real stair, whose steps, width, form and railing can be set, of an imported stair that is still furniture. It stays where it is. `like`: a stair whose look (build, finishes, railing) it takes; without it keeps that of its model.',
        fields: {targets: list(str('an imported stair'), '', 1, 20), like: str('a stair, or an imported one')}, need: ['targets'],
        run(b, a) {
            const find = (s: string) => b.refs.find(b.doc, s) as EntityRef, like = has(a, 'like') ? find(a['like'] as string) : null;
            if (like && !stairBehind(b.doc, like)) throw new Problem(`${a['like'] as string} is no stair`);
            const ids = (a['targets'] as string[]).map(s => {
                const r = find(s), m = r.kind === 'item' ? modelStair(b.doc, r.id) : 'treads';
                if (typeof m !== 'string') return m;
                const why = {treads: 'no regular steps can be made out in it', form: 'its form cannot be built as a stair here', model: 'its model is not loaded', raised: 'it does not stand on the floor of its storey', locked: 'it is locked'}[m];
                throw new Problem(`${s} cannot be made a stair: ${why}`);
            });
            let done: Converted[] = [];
            b.change(d => void (done = stairsFromModels(d, ids.map(m => ({item: m.item, like})))));
            for (const m of ids) if (!m.sure) b.note('its form is not certain: compare it with what was there');
            return done.map(c => {
                const s = b.doc.stairs[c.to.id]!, floor = c.told.find(x => x.what === 'floor'), short = c.told.find(x => x.what === 'short');
                return `${b.refs.name('stair', s.id)} ${s.preset}, ${s.steps ?? ''} risers${floor ? `, reaches the floor above now (${n(floor.to)} high instead of ${n(floor.from)})` : ''}${short ? `, does not reach the floor above (${n(short.rise)} of ${n(short.floor)})` : ''}`;
            }).join('; ');
        },
    },
    stair_look: {
        rare: 'gives a stair the look of another',
        about: 'Gives a stair the look of another one: its build, finishes and railing. Form, size and place stay.', fields: {target: str('a stair'), like: str('another stair, or an imported one')}, need: ['target', 'like'],
        run(b, a) {
            const r = b.refs.find(b.doc, a['target'] as string) as EntityRef, like = b.refs.find(b.doc, a['like'] as string) as EntityRef;
            if (r.kind !== 'stair') throw new Problem(`${a['target'] as string} is no stair`);
            if (!stairBehind(b.doc, like)) throw new Problem(`${a['like'] as string} is no stair`);
            b.change(d => takeStairLook(d, r.id, like));
            return `${a['target'] as string} looks like ${a['like'] as string}`;
        },
    },
    plant: {
        rare: 'plants a bed, or changes the species, cut and width of a hedge; also one that is there',
        about: 'Plants a bed (ground: flowerbed, soil, gravel, water) or says what a hedge is made of. How many plants that makes stands in the answer. Single plants are things: `item`.',
        fields: {
            target: str('a hedge or a bed'),
            planting: str(`bed: a mix (${MIXES.map(m => m.id).join(', ')}), or species with their share of the area: "lavender 40, catmint 60"; "none" takes them out. Species: ${IN_BEDS.map(s => s.id).join(', ')}; ground cover and low shrubs too`),
            species: str(`hedge: ${HEDGE_SPECIES.map(s => s.id).join(', ')}, ${MIXED_HEDGE} (flowering shrubs, never cut)`),
            cut: oneOf(['box', 'trapeze', 'round', 'waves', 'loose'], 'hedge; loose: grows freely'), thickness: num('of the hedge', 0.15, 4), per_metre: num('plants a metre of the hedge', 0.3, 12), height: num('of the hedge', 0.1, 6),
            resolve: bool('bed: make each plant a thing of its own'),
        }, need: ['target'],
        run(b, a) {
            const r = b.refs.find(b.doc, a['target'] as string), hedge = r.kind === 'barrier' && b.doc.barriers[r.id]?.kind === 'hedge', z = r.kind === 'zone' ? b.doc.zones[r.id] : undefined;
            if (hedge) {
                const species = has(a, 'species') ? hedgeKind(a['species'] as string) : '';
                if (!species && !b.doc.barriers[r.id]!.species) throw new Problem('this hedge has no species yet: say one');
                b.change(d => {
                    const x = d.barriers[r.id]!;
                    if (species) setHedgeSpecies(x, species);
                    if (has(a, 'cut')) x.cut = a['cut'] as NonNullable<Barrier['cut']>;
                    if (has(a, 'thickness')) x.thickness = a['thickness'] as number;
                    if (has(a, 'per_metre')) x.perMetre = a['per_metre'] as number;
                    if (has(a, 'height')) x.height = a['height'] as number;
                });
                return `${b.refs.name(r.kind, r.id)} hedge${hedgeText(b.doc.barriers[r.id]!)}`;
            }
            if (!z || !isPlantable(z)) throw new Problem(`${String(a['target'])} is neither a hedge nor a bed`);
            if (has(a, 'planting')) {
                const planting = plantingOf(a['planting'] as string);
                b.change(d => { const x = d.zones[r.id]!; if (planting.length) x.planting = planting; else delete x.planting; });
            }
            const text = plantingText(b.doc, r.id);
            if (a['resolve'] !== true) return `${b.refs.name(r.kind, r.id)}${text || ' has no plants'}`;
            let made = 0;
            b.change(d => { made = resolvePlanting(d, r.id).length; });
            return `${made} single plants stand in ${b.refs.name(r.kind, r.id)}`;
        },
    },
    terrain: {
        rare: 'heights of the ground outside: a sloping plot, a height at a place, contour lines, edges',
        about: 'Heights of the ground outside, absolute like the floors. Between them it slopes evenly; fences, areas and plants go along. "plateau" is a level area or hollow (one z) with banks 1 : `bank` round it; paving, decks, water and pools of `ground` lie level like that by themselves, the rest follows, unless `lie` says otherwise. "tilt" slopes the whole plot from the first point to the second by `fall`.',
        fields: {kind: oneOf(['height', 'contour', 'edge', 'plateau', 'tilt']), points: list(list(num(), '[x, y, z]; the same z all along a contour; tilt: two points [x, y]', 2, 3), '', 1, 80), closed: bool(), bank: num('plateau', 0.2, 20), fall: num('tilt: how much lower the second point lies', -20, 20),
            from: {...oneOf(['measured', 'estimated']), description: 'measured only when the person said so or a drawing has the number'}, target: str('a height or line that is there: its new points instead'), as: AS}, need: ['kind', 'points', 'from'],
        run(b, a) {
            const from = a['from'] as HeightFrom, kind = a['kind'] as string, all = (a['points'] as number[][]).map(p => ({...p2(p), z: p[2]}));
            if (kind === 'tilt') {
                const [p, q] = all;
                if (!p || !q || dist(p, q) < 0.5 || !has(a, 'fall')) throw new Problem('tilt takes two points apart from each other, and fall');
                const ids: Id[] = [];
                b.change(d => { for (const x of slopedPlot(b.doc, p, q, a['fall'] as number)) ids.push(addSpot(d, x.at, x.z, from)); });
                return `the plot slopes: ${ids.map(id => b.refs.name('spot', id)).join(', ')}`;
            }
            const points = all.map(p => { if (p.z === undefined) throw new Problem('each point needs its z'); return {x: p.x, y: p.y, z: p.z}; });
            if ((kind === 'contour' || kind === 'plateau') && points.some(p => p.z !== points[0]!.z)) throw new Problem(`a ${kind} has one z; with different ones it is an edge`);
            if (kind !== 'height' && points.length < 2) throw new Problem(`${kind} needs two points or more`);
            const old = has(a, 'target') ? b.refs.find(b.doc, a['target'] as string) : null;
            if (old && old.kind !== (kind === 'height' ? 'spot' : 'landline')) throw new Problem(`${String(a['target'])} is not a ${kind}`);
            const ids: Id[] = [];
            b.change(d => {
                if (kind === 'height') for (const p of old ? points.slice(0, 1) : points) ids.push(addSpot(d, p, p.z, from, old?.id));
                else if (old) { Object.assign(d.landlines[old.id]!, {points: points.map(p => ({...p, z: r4(p.z)})), from}); ids.push(old.id); }
                else ids.push(addLandline(d, points, kind === 'plateau' || a['closed'] === true, from));
                if (kind === 'plateau') Object.assign(d.landlines[ids[0]!]!, {level: true, ...(has(a, 'bank') ? {bank: a['bank'] as number} : {})});
            });
            return kind === 'height' ? ids.map(id => b.refs.name('spot', id)).join(', ') : called(b, a, 'landline', ids[0]!);
        },
    },
    today: {
        rare: 'record the garden as drawn now as today\'s, before a new one is planned; quantities then also has the earth to move and what goes',
        about: 'Only when the person asks for it, and once the garden is drawn as it is today. From then on changes are the plan.', fields: {}, need: [],
        run(b) {
            if (b.doc.asIs) throw new Problem('today\'s garden is recorded already; to replace it is for the person: "Bestand neu festhalten"');
            b.change(d => recordAsIs(d, b.doc));
            return 'recorded; from now on the garden drawn is the plan';
        },
    },
    bar_gap: {
        rare: 'the gap between the bars of a railing, picket fence or stair railing',
        about: 'Changes the gap between the bars of a railing, a picket fence or the railing of a stair.',
        fields: {target: str('a railing, fence or stair'), gap: BARS}, need: ['target', 'gap'],
        run(b, a) {
            const r = b.refs.find(b.doc, a['target'] as string), x = r.kind === 'barrier' ? b.doc.barriers[r.id] : undefined, s = r.kind === 'stair' ? b.doc.stairs[r.id] : undefined;
            if (!(x ? barsOf(x) : s && s.railing !== 'none' && !s.handrail)) throw new Problem(`${String(a['target'])} has no bars`);
            b.change(d => { (r.kind === 'stair' ? d.stairs[r.id]! : d.barriers[r.id]!).barGap = a['gap'] as number; });
            return `${b.refs.name(r.kind, r.id)} has gaps of at most ${n(a['gap'] as number)}`;
        },
    },
    copy_from: {
        rare: 'copies a storey, parts of it or things from another house',
        about: 'Copies from another house of the person, exactly as it is there: a storey or parts of it (`from`), or single `things`. Walls bring their doors, windows, room names and floors, a roof its dormers and windows. '
            + 'Into the storey `to`, or a new one beside it (`new_storey`), which gets its name and heights from there.',
        fields: {
            house: str('H1 or its name'), from: str('the storey there: short name or name'), parts: list(oneOf(PARTS), 'only these; default: all of them', 1, PARTS.length), things: list(str(), 'instead of from: H1:st1, H1:i4, …', 1, 300),
            to: str('storey of the open house; default: the one on the screen'), new_storey: oneOf(['above', 'below'], 'make a new storey next to `to`'), name: str('of the new storey'),
            replace: bool('first take away what is of the same kinds on the storey it goes to'), heights: bool('the storey `to` also gets the clear height from there'), move: list(num(), '[x, y] in metres: put it down so far beside its place there', 2, 2),
        },
        need: ['house'],
        run: (b, a) => copyFrom(b, a),
    },
    paint: {
        about: 'Finish of a stair, roof, dormer, roof window, ground area or fence that is there, or of one side of a wall (seen_from). (Things: set_item finishes. Doors and windows: set_opening frame, leaf. Rooms: set_room. Outside: facade.)',
        fields: {target: str(), surface: oneOf(['treads', 'risers', 'structure', 'railing', 'covering', 'lining', 'trim', 'cheeks', 'frame', 'lid'], 'of a stair (lid and frame: of an attic stair), roof (trim: verge and eaves boards), dormer or roof window'), finish: FINISH, seen_from: POINT, only_this_room: {...ONLY, description: 'as in set_wall'}}, need: ['target', 'finish'],
        run(b, a) {
            const r = b.refs.find(b.doc, a['target'] as string), f = finishIn(a['finish']), part = a['surface'] as string | undefined;
            if (r.kind === 'wall') {
                if (!has(a, 'seen_from')) throw new Problem('a wall needs seen_from: a point on the side of it that is meant');
                return `${a['target'] as string} ${finishText(f)}${paintWall(b, r.id, sideAt(b.doc.walls[r.id]!, p2(a['seen_from'])), f, p2(a['seen_from']), a['only_this_room'] === true)}`;
            }
            const fields: Record<string, string[]> = {stair: ['treads', 'risers', 'structure', 'railing'], roof: ['covering', 'lining', 'trim'], dormer: ['covering', 'cheeks', 'trim', 'frame'], roofWindow: ['frame'], zone: ['finish'], barrier: ['finish']};
            const may = r.kind === 'stair' && isFolding(b.doc.stairs[r.id]!) ? ['treads', 'structure', 'railing', 'lid', 'frame'] : fields[r.kind];
            if (!may) throw new Problem(`a ${r.kind} is not painted with this operation`);
            const field = may.length === 1 ? may[0]! : part ?? may[0]!;
            if (!may.includes(field)) throw new Problem(`a ${r.kind} has the surfaces ${may.join(', ')}`);
            b.change(d => {
                if (!paintSurface(d, {kind: r.kind as EntityKind, id: r.id, part: field === 'trim' ? 'fascia' : field === 'frame' && r.kind === 'dormer' ? 'frame:*' : field}, f)) throw new Problem(`${a['target'] as string} has no ${field}`);
            });
            return `${a['target'] as string} ${finishText(f)}`;
        },
    },
    set_active: {
        rare: 'deactivates things, lines, ground areas and fences (they stay on the plan, and are built nowhere), or activates them again',
        about: 'Deactivates things, lines, ground areas and fences, or activates them again. Deactivated ones stay on the plan and keep all their values, but are not in 3D, not in pictures and in nobody\'s way. For trying the house without them; `remove` takes them away for good.',
        fields: {targets: list(str(), '', 1, 200), active: bool()}, need: ['targets', 'active'],
        run(b, a) {
            const all = (a['targets'] as string[]).map(s => ({s, r: b.refs.find(b.doc, s)})), on = a['active'] as boolean;
            const not = on ? undefined : all.find(({r}) => r.kind === 'level' || !canBeOff(b.doc, r as EntityRef));
            if (not) throw new Problem(`${not.s} cannot be deactivated: only things, lines, ground areas and fences can, and no imported stair`);
            let count = 0;
            b.change(d => void (count = setOff(d, all.flatMap(({r}) => (r.kind === 'level' ? [] : [r as EntityRef])), !on)));
            return `${count} ${on ? 'activated' : 'deactivated'}`;
        },
    },
    remove: {
        about: 'Takes things away: anything with a short name. Rooms go with their walls.', fields: {targets: list(str(), '', 1, 200)}, need: ['targets'],
        run(b, a) {
            const before = b.doc, all = (a['targets'] as string[]).map(s => b.refs.find(b.doc, s)), room = all.find(r => r.kind === 'room' && b.doc.rooms[r.id]?.auto);
            if (room) throw new Problem('a room between walls is there as long as its walls are; remove walls instead');
            let count = 0;
            b.change(d => {
                for (const r of all) {
                    if (r.kind === 'level') {
                        if (!removeLevel(d, r.id)) throw new Problem('the last storey stays');
                        count++;
                    } else if (r.kind === 'roof') {
                        dropRoof(d, r.id);
                        count++;
                    } else count += remove(d, [r]);
                }
            });
            if (count < all.length) b.note(`${all.length - count} of them stayed: locked, or gone with the others already`);
            leftLoose(b, before);
            return `${count} removed`;
        },
    },
    note: {
        about: 'Writes a note that stays with the house, for later conversations. With `note` the text takes the place of that one; without `text` it is taken away.',
        fields: {note: str('n1, n2, …: one that is there'), text: str(`one fact, at most ${NOTES.longest} characters, in the language of the person`)}, need: [],
        run(b, a) {
            const id = a['note'] as string | undefined, text = (a['text'] as string | undefined) ?? '';
            if (id === undefined && !text.trim()) throw new Problem('say what to write down: text');
            if (id !== undefined && !b.doc.notes?.some(x => x.id === id)) throw new Problem(`there is no note "${id}"; there are ${b.doc.notes?.map(x => x.id).join(', ') || 'none'}`);
            if (id === undefined && (b.doc.notes?.length ?? 0) >= NOTES.most) throw new Problem(`there are ${NOTES.most} notes already, which is all there is room for: put two into one, or take away what is settled`);
            if (text.trim().length > NOTES.longest) throw new Problem(`that is ${text.trim().length} characters, at most ${NOTES.longest}: say it shorter, or make two of it`);
            let name = '';
            b.change(d => { name = setNote(d, text, id) ?? ''; });
            return text.trim() ? `${name} written down` : `${name} taken away`;
        },
    },
    site: {
        about: 'Name of the house, direction of north, what the ground around it is.', fields: {name: str(), north: num('degrees clockwise from the top of the plan', -360, 360), ground: FINISH, ground_elevation: num('of the ground outside against the ground floor', -5, 2)}, need: [],
        run(b, a) {
            const f = finishOr(a, 'ground');
            b.change(d => {
                if (has(a, 'name')) d.name = a['name'] as string;
                if (has(a, 'north')) d.site.north = (((a['north'] as number) % 360) + 360) % 360;
                if (has(a, 'ground_elevation')) d.site.groundElevation = r4(a['ground_elevation'] as number);
                if (f) d.site.ground = f;
            });
            return 'done';
        },
    },
};

function copyFrom(b: Bench, a: Args): string {
    const {other, doc: there, missing} = b.source(a['house'] as string), {refs: names} = other, move = has(a, 'move') ? p2(a['move']) : {x: 0, y: 0};
    if (has(a, 'from') === has(a, 'things')) throw new Problem('say either `from` (a storey there) or `things` (short names of single things there)');
    const parts = (has(a, 'parts') ? [...new Set(a['parts'] as Part[])] : has(a, 'from') ? [...PARTS] : []), from = has(a, 'from') ? names.level(there, a['from'] as string) : null;
    let refs: EntityRef[];
    if (from) refs = partsOn(there, from, parts);
    else {
        if (has(a, 'parts') || has(a, 'heights') || has(a, 'new_storey') || has(a, 'replace')) throw new Problem('parts, heights, new_storey and replace go with `from`, not with `things`');
        refs = (a['things'] as string[]).map((s): EntityRef => {
            const r = names.find(there, s);
            if (r.kind === 'level') throw new Problem(`${s} is a storey: use \`from\``);
            if (r.kind === 'room') throw new Problem(`${s} is a room; rooms come with their walls`);
            if (r.kind === 'opening' || r.kind === 'dormer' || r.kind === 'roofWindow') throw new Problem(`${s} sits in a ${r.kind === 'opening' ? 'wall' : 'roof'} there and comes with it; to have it alone use ${r.kind === 'opening' ? 'opening' : r.kind === 'dormer' ? 'dormer' : 'roof_window'} with its measures`);
            return r;
        });
    }
    if (!refs.length) throw new Problem(`there is none of that on ${from ? names.name('level', from) : 'it'}`);
    const to = has(a, 'to') ? b.refs.level(b.doc, a['to'] as string) : b.levelId, side = a['new_storey'] as 'above' | 'below' | undefined, model = from ? levelOf(there, from)! : null;
    const roofs = refs.filter(r => r.kind === 'roof').length;
    if (!side && a['replace'] !== true && wallsCollide(b.doc, to, there, refs, move)) throw new Problem(`there are walls in the same place on ${b.refs.name('level', to)} already. Use replace: true to put these there instead, move, new_storey, or parts without walls`);
    const under: Id[] = [];
    // what that house has nothing of is no reason to clear it here: a storey without a garden does not take this one's away
    const cleared = from && !side && a['replace'] === true ? parts.filter(p => partsOn(there, from, [p]).length) : [], gone = partsOn(b.doc, to, cleared).filter(r => r.kind !== 'room').length;
    let target = to, stay = 0, now = new Map<Id, Id>();
    b.change(d => {
        if (side) {
            const was = Object.values(d.roofs).map(r => ({id: r.id, levelId: r.levelId}));
            target = addLevel(d, side, {of: to, name: (a['name'] as string | undefined) ?? model!.name, height: model!.height, slab: model!.slab, copyWalls: false});
            // a new storey takes the roof below it up; this one brings its own, so that of the garage stays on the garage and the one in its place has to go
            if (roofs) for (const {id, levelId} of was) if (d.roofs[id]!.levelId !== levelId) {
                d.roofs[id]!.levelId = levelId;
                const c = add(centroid(d.roofs[id]!.footprint), mul(move, -1));
                if (!refs.some(r => r.kind === 'roof' && pointInPolygon(c, there.roofs[r.id]!.footprint))) continue;
                if (a['replace'] === true) dropRoof(d, id);
                else under.push(id);
            }
        } else if (a['heights'] === true) setLevelHeight(d, to, model!.height);
        if (cleared.length) stay = clearParts(d, target, cleared);
    });
    // apart from the clearing: the rooms that were there are gone when the new ones are found
    b.change(d => { now = takeOver(d, there, refs, target, move); });
    b.touched.add(target);
    const l = levelOf(b.doc, target)!;
    if (gone - stay > 0) b.note(`${gone - stay} things of these kinds were taken away there first: ${cleared.join(', ')}`);
    if (stay) b.note(`${stay} locked things of the storey stayed`);
    if (model && !side && Math.abs(model.height - l.height) > 1e-4) b.note(`the clear height is ${n(l.height)} here and ${n(model.height)} there; heights: true takes it over`);
    if (roofs && onLevel(b.doc.roofs, target).length > roofs) b.note('there was a roof on this storey already and now there are two; replace: true takes the old one away');
    if (under.length) b.note(`the old roof ${under.map(id => b.refs.name('roof', id)).join(', ')} is still there under the new storey; replace: true would have taken it away`);
    const lost = assetsOf(there, refs.flatMap(r => (r.kind === 'item' ? [r.id] : []))).filter(x => missing.includes(x.id));
    if (lost.length) b.note(`${lost.length} imported models or pictures cannot be had just now; their places are there and stay empty. Tell the person`);
    const loose = refs.flatMap(r => {
        const was = r.kind === 'line' ? there.lines[r.id] : undefined, l = was && b.doc.lines[now.get(r.id) ?? ''];
        return l && ((was.from && !l.from) || (was.to && !l.to)) ? [b.refs.name('line', l.id)] : [];
    });
    if (loose.length) b.note(`what ${loose.join(', ')} hung on there was not copied with it: name those things too, or connect the ends with set_line`);
    const renamed = [...now].flatMap(([old, id]) => {
        const kind = entityKind(there, old);
        return kind && Object.hasOwn(b.doc[COLLECTION[kind]], id) ? [`${names.name(kind, old)}→${b.refs.name(kind, id)}`] : [];
    });
    return `${renamed.length} things copied into ${b.refs.name('level', target)} ${said(l.name)}, floor at ${n(l.elevation)}, clear height ${n(l.height)}: ${renamed.slice(0, 250).join(', ')}${renamed.length > 250 ? ', … (read_house names the rest)' : ''}`;
}
const entityKind = (doc: HomeDoc, id: Id): EntityKind | undefined => (Object.keys(COLLECTION) as EntityKind[]).find(k => Object.hasOwn(doc[COLLECTION[k]], id));

/** Rooms are found between the walls, so an operation can open one without a word about it, and floor, ceiling and name are gone. Returns what is new. */
function roomsChanged(b: Bench, before: HomeDoc, text: string): string {
    if (before.rooms === b.doc.rooms) return '';
    const now = Object.values(b.doc.rooms).filter(r => r.auto), named = (r: Room) => `${b.refs.name('room', r.id)} ${said(r.name)}`;
    for (const old of Object.values(before.rooms)) {
        if (!old.auto || b.doc.rooms[old.id] || !levelOf(b.doc, old.levelId)) continue;
        const over = now.find(r => r.levelId === old.levelId && trianglesArea(region([[old.polygon], [r.polygon]], i => i[0]! && i[1]!)) > area(old.polygon) / 2);
        // another one was put in its place
        if (over && !before.rooms[over.id]) continue;
        b.refs.opened.unshift(old);
        b.refs.opened.splice(20);
        b.note(`the room ${named(old)} ${over ? `is one with ${named(over)} now` : 'is not closed any more'}: its floor, ceiling and name are gone`);
    }
    const made = now.filter(r => !before.rooms[r.id]), back = made.filter(r => asBefore(b, r)).map(r => b.doc.rooms[r.id]!);
    const again = back.length ? `; closed again, with name, floor and ceiling as before: ${back.map(named).join(', ')}` : '';
    const fresh = made.filter(r => !back.some(x => x.id === r.id) && !new RegExp(`\\b${b.refs.name('room', r.id)}\\b`).test(text));
    return again + (fresh.length ? `; new room ${fresh.map(r => `${named(r)} around ${at(roundPt(centroid(r.polygon)))} ${areaText(b.doc, r)}`).join(', ')}` : '');
}
/** A room that was open for a step or two gets back what it had, unless this step gave it something else. */
function asBefore(b: Bench, room: Room): boolean {
    const both = (r: Room) => trianglesArea(region([[room.polygon], [r.polygon]], i => i[0]! && i[1]!));
    const i = b.refs.opened.findIndex(r => r.levelId === room.levelId && !b.doc.rooms[r.id] && both(r) > 0.8 * Math.max(area(r.polygon), area(room.polygon))), was = b.refs.opened[i];
    if (!was || !isPlainName(room.name)) return false;
    b.refs.opened.splice(i, 1);
    b.change(d => {
        const r = d.rooms[room.id]!;
        if (!Object.values(d.rooms).some(x => x.levelId === r.levelId && x.name === was.name)) r.name = was.name;
        Object.assign(r, structuredClone({floor: was.floor, ceiling: was.ceiling, ...(was.openCeiling ? {openCeiling: true} : {})}));
    });
    return true;
}
/** What has become wrong with the roofs, in one short piece for each roof or kind, and the operation that mends it. */
function coverTexts(b: Bench, faults: readonly CoverFault[]): string[] {
    const out: string[] = [], m = (v: number) => n(Math.round(v * 1000) / 1000), some = (names: string[]) => names.slice(0, 8).join(', ') + (names.length > 8 ? ` and ${names.length - 8} more` : '');
    const wall = (id: Id) => b.refs.name('wall', id), roof = (id: Id) => b.refs.name('roof', id), levelOfWall = (id: Id) => b.refs.name('level', b.doc.walls[id]!.levelId);
    const floats = faults.filter(f => f.kind === 'floats'), through = faults.filter(f => f.kind === 'through'), open = faults.filter(f => f.kind === 'open');
    for (const roofId of new Set(floats.map(f => f.roofId))) {
        const mine = floats.filter(f => f.roofId === roofId).map(f => f.rest), own = mine.filter(r => r.own), low = mine.filter(r => !r.own), gap = Math.min(...mine.map(r => r.gap)), most = Math.max(...mine.map(r => r.most));
        const mend = [...(own.length ? [`set_wall usual_height takes ${low.length ? some(own.map(r => wall(r.wallId))) : 'them'} up to it`] : []), ...(low.length ? [`set_roof level ${levelOfWall(low[0]!.wallId)} takes ${own.length ? 'the others' : 'them'} up to it`] : [])];
        out.push(`${roof(roofId)} does not rest on its walls: a gap of ${most - gap > 0.01 ? `up to ${m(most)}` : m(gap)} above ${some(mine.map(r => wall(r.wallId)))}, which ${mine.length > 1 ? 'end' : 'ends'} at ${m(mine[0]!.top)} above the floor of ${levelOfWall(mine[0]!.wallId)}; ${mend.join(', ')}`);
    }
    for (const f of through.slice(0, 6)) out.push(`${wall(f.wallId)} stands ${m(f.by)} out of the roof at ${at(roundPt(f.at))}${f.roofId && b.doc.walls[f.wallId]!.toRoof !== false ? `; set_roof ${roof(f.roofId)} level ${levelOfWall(f.wallId)} lets it cut the walls` : ''}`);
    for (const f of faults) {
        if (f.kind === 'flat') out.push(`${roof(f.roofId)} has level pieces where its slopes do not meet; set_roof kind gives it whole slopes`);
        else if (f.kind === 'lid') out.push(`${b.refs.name('item', f.itemId)} lies ${m(f.gap)} above ${wall(f.wallId)}, which ends at ${m(f.top)}`);
        else if (f.kind === 'beside') out.push(f.pitch ? `${roof(f.roofId)} has a pitch of ${n(f.pitch[0])}, ${roof(f.otherId)} beside it ${n(f.pitch[1])}` : `${roof(f.roofId)} and ${roof(f.otherId)} beside it do not line up: a step of ${m(f.step!)}`);
    }
    if (open.length) out.push(`neither roof nor storey is over ${some(open.map(f => `${b.refs.name('room', f.roomId)} ${said(b.doc.rooms[f.roomId]!.name)}`))} any more`);
    return out;
}
function roomsText(b: Bench, levelId: Id): string {
    const rooms = onLevel(b.doc.rooms, levelId);
    return rooms.length ? `; rooms now ${rooms.map(r => `${b.refs.name('room', r.id)} ${said(r.name)} around ${at(roundPt(centroid(r.polygon)))} ${areaText(b.doc, r)}`).join(', ')}` : '; no closed room yet';
}
function paintOutside(d: HomeDoc, levels: readonly Id[], f: Finish, only?: ReadonlySet<Id>): void {
    for (const levelId of levels) {
        const walls = plainWalls(d, levelId);
        for (const w of walls) {
            const side = only && !only.has(w.id) ? null : outerSide(walls, w);
            if (side) d.walls[w.id]![side === 'left' ? 'finishLeft' : 'finishRight'] = structuredClone(f);
        }
    }
}
function dressRoom(b: Bench, room: Room, a: Args): string {
    const floor = finishOr(a, 'floor'), ceiling = finishOr(a, 'ceiling'), walls = finishOr(a, 'walls');
    const accents = ((a['accents'] ?? []) as {side: Side; finish: unknown}[]).map(x => ({side: x.side, finish: finishIn(x.finish)}));
    b.change(d => {
        const r = d.rooms[room.id]!;
        if (has(a, 'name')) r.name = a['name'] as string;
        if (floor) r.floor = floor;
        if (ceiling) r.ceiling = ceiling;
        if (has(a, 'open_ceiling')) r.openCeiling = a['open_ceiling'] as boolean;
    });
    if (walls) paintRoom(b, room, walls);
    for (const x of accents) paintRoom(b, room, x.finish, x.side);
    // of the room operation these two are the room that has just been made
    if (!has(a, 'x')) b.change(d => {
        if (has(a, 'width')) setRoomSize(d, room.id, 'w', a['width'] as number);
        if (has(a, 'depth')) setRoomSize(d, room.id, 'd', a['depth'] as number);
    });
    const now = b.doc.rooms[room.id];
    if (now && a['open_ceiling'] === true && !isOpenAbove(b.doc, now)) b.note('a storey lies over it: its floor is the ceiling here. A room can only be open where the roof is above it');
    if (!now) return 'the room is gone';
    return `${b.refs.name('room', now.id)} ${said(now.name)} ${areaText(b.doc, now)} ${now.polygon.map(at).join(' ')}`;
}

// ---- carrying them out --------------------------------------------------------------------------------------------------

export const operationSchema = (op: string): Schema => {
    const o = OPERATIONS[op]!;
    return obj({op: oneOf([op], o.about), ...o.fields}, ['op', ...o.need]);
};

/** What belongs together: a thing whose new place cannot be had stays where it is and is not put half way. */
const TOGETHER = [['at', 'back_to', 'facing', 'gap', 'on', 'elevation'], ['finish', 'seen_from', 'only_this_room'], ['points', 'from', 'to']];
/** The fields of an operation as the pieces that can be done without each other. */
function piecesOf(a: Args, need: readonly string[]): {name: string; add: Args}[] {
    const free = Object.keys(a).filter(k => k !== 'op' && !need.includes(k)), out: ReturnType<typeof piecesOf> = [];
    for (const keys of TOGETHER.map(g => free.filter(k => g.includes(k)))) if (keys.length) out.push({name: keys.join(', '), add: Object.fromEntries(keys.map(k => [k, a[k]]))});
    for (const k of free) {
        const v = a[k];
        if (TOGETHER.some(g => g.includes(k))) continue;
        if ((k === 'finishes' || k === 'params') && v && typeof v === 'object') for (const [x, f] of Object.entries(v)) out.push({name: `${k}.${x}`, add: {[k]: {[x]: f}}});
        else out.push({name: k, add: {[k]: v}});
    }
    return out;
}
const joined = (a: Args, add: Args): Args => ({...a, ...Object.fromEntries(Object.entries(add).map(([k, v]) => [k, k === 'finishes' || k === 'params' ? {...(a[k] as Args | undefined), ...(v as Args)} : v]))});

const KIND_OF: Record<Schema['type'], string> = {array: 'a list', object: 'an object', string: 'a text', number: 'a number', integer: 'a whole number', boolean: 'true or false'};
/** What an operation cannot do without and has not been given. Says what it takes: "is missing" alone makes a small model try the same again. */
function lacks(op: string, a: Args): string | null {
    const {fields, need} = OPERATIONS[op]!, gone = need.filter(k => a[k] === undefined);
    if (!gone.length) return null;
    const free = Object.keys(fields).filter(k => !need.includes(k));
    return `${gone.join(', ')}: is missing; ${op} needs ${need.map(k => `${k} (${fields[k]!.description?.startsWith('[x, y]') ? '[x, y]' : KIND_OF[fields[k]!.type]})`).join(', ')}${free.length ? ` and may have ${free.join(', ')}` : ''}`;
}
function runChecked(b: Bench, op: string, a: Args): string {
    const f = lacks(op, a) ?? fault(a, operationSchema(op));
    if (f) {
        if (OPERATIONS[op]!.rare) b.misread.add(op);
        throw new Problem(f);
    }
    return OPERATIONS[op]!.run(b, a);
}
/** One wrong field is no reason to lose the others: does what can be done and says what was left out. */
function runParts(b: Bench, op: string, raw: Args, before: HomeDoc, first: Problem): string {
    if (lacks(op, raw)) throw first;
    const {fields, need: must} = OPERATIONS[op]!, need = [...must, 'level', ...(op === 'item' ? ['at', 'on', 'back_to', 'facing', 'gap', 'as'] : op === 'set_room' ? ['room', 'at'] : [])].filter(k => Object.hasOwn(fields, k));
    const attempt = (a: Args): string => {
        b.doc = before;
        b.notes = [];
        return runChecked(b, op, a);
    };
    let done: Args = {op, ...Object.fromEntries(Object.entries(raw).filter(([k]) => need.includes(k)))}, kept = 0;
    // without them nothing can be done at all; that is then what there is to say
    if (op === 'item') attempt(done);
    let open = piecesOf(raw, need);
    if (!open.length) throw first;
    let why = new Map<string, string>();
    // a piece may need another one that comes after it (the colour of a shutter)
    for (let more = true; more;) {
        more = false;
        why = new Map();
        for (const x of open) {
            try {
                attempt(joined(done, x.add));
                done = joined(done, x.add);
                kept++;
                more = true;
                open = open.filter(o => o !== x);
            } catch (e) {
                if (!(e instanceof Problem)) throw e;
                why.set(x.name, e.message);
            }
        }
        if (!why.size) break;
    }
    const left = [...why].map(([name, text]) => `${name}: ${text}`).join('; ');
    if (!kept && op !== 'item') throw new Problem(left);
    const text = attempt(done);
    b.left = left;
    return text;
}

/** The operations that change one thing, and the field that names it: a list of names there means the same for each. */
export const MANY: Readonly<Record<string, string>> = {set_item: 'item', set_opening: 'opening', set_room: 'room', set_wall: 'wall', set_dormer: 'dormer', set_line: 'line', paint: 'target'};
/** Those that place something at a point, and can do it several times in a row. */
export const REPEAT: readonly string[] = ['item', 'opening', 'roof_window', 'dormer'];
const REPEATED = obj({times: int('', 2, 40), step: POINT}, ['times', 'step']);
/** One operation may stand for several: written once by the model, carried out and answered one by one. */
function spread(raw: unknown): unknown[] {
    const a = raw as Args | null, op = a?.['op'];
    if (typeof a !== 'object' || a === null || typeof op !== 'string') return [raw];
    const field = Object.hasOwn(MANY, op) ? MANY[op]! : '', names = a[field];
    if (Array.isArray(names) && names.length > 0 && names.length <= 200) return names.map((x: unknown) => ({...a, [field]: x}));
    const {repeat, ...one} = a;
    // anything wrong with it is said by the check of the operation, which does not know the field
    if (!REPEAT.includes(op) || repeat === undefined || fault(repeat, REPEATED) || fault(a['at'], POINT)) return [raw];
    const {times, step} = repeat as {times: number; step: [number, number]}, [x, y] = a['at'] as [number, number];
    return Array.from({length: times}, (_, k) => ({...one, at: [r4(x + k * step[0]), r4(y + k * step[1])], ...(typeof a['as'] === 'string' ? {as: `${a['as']}${k + 1}`} : {})}));
}

/** `cut`: how many of those done were done only in part */
export interface Carried { done: number; failed: number; cut: number; lines: string[] }
/** One after the other. What cannot be done leaves no trace and does not stop the others. */
export function carryOut(b: Bench, operations: readonly unknown[]): Carried {
    const out: Carried = {done: 0, failed: 0, cut: 0, lines: []}, start = b.doc, did: {line: number; text: string; left: string; notes: string[]; doc: HomeDoc}[] = [];
    for (const {raw, nr} of operations.flatMap((x, i) => spread(x).map((one, k, all) => ({raw: one, nr: all.length > 1 ? `${i + 1}.${k + 1}` : `${i + 1}`})))) {
        const before = b.doc, op = (raw as {op?: unknown} | null)?.op;
        b.notes = [];
        b.left = '';
        try {
            if (typeof op !== 'string' || !Object.hasOwn(OPERATIONS, op)) throw new Problem(`there is no operation "${String(op)}"; there are ${Object.keys(OPERATIONS).join(', ')}`);
            let text: string;
            try {
                text = runChecked(b, op, raw as Args);
            } catch (e) {
                if (!(e instanceof Problem) || (op !== 'item' && !op.startsWith('set_'))) throw e;
                text = runParts(b, op, raw as Args, before, e);
            }
            text += roomsChanged(b, before, text);
            out.done++;
            if (b.left) out.cut++;
            did.push({line: out.lines.push('') - 1, text: `${nr} ${op}: ${text}`, left: b.left, notes: b.notes, doc: b.doc});
        } catch (e) {
            b.doc = before;
            out.failed++;
            // an error of ours is no reason to lose the rest; the model tries it another way
            out.lines.push(`${nr} ${typeof op === 'string' ? op : '?'}: NOT DONE — ${e instanceof Problem ? e.message : 'the program could not carry this out with these values'}`);
            if (!(e instanceof Problem)) console.error('assistant: operation failed', op, e);
        }
    }
    // looked at when all is done: a roof may float until the next operation brings its walls
    const wrong = newFaults(start, did.map(d => d.doc));
    did.forEach((d, i) => {
        const notes = [...d.notes, ...coverTexts(b, wrong.filter(w => w.step === i).map(w => w.fault))];
        out.lines[d.line] = `${d.text}${d.left ? ` — LEFT OUT ${d.left}` : ''}${notes.length ? ` — NOTE: ${notes.join('; ')}` : ''}`;
    });
    return out;
}
