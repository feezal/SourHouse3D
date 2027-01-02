// The places one can look at with one click, or step into: the rooms of a storey, and the parts of the garden and the terraces that have a name.
// The storey bar and the command palette take them from here.
import type {Editor} from '../app/editor.ts';
import {groundRoofs} from '../geom/ground-roofs.ts';
import {isIndoors, isPlainName, levelRooms, roomFacts} from '../geom/rooms.ts';
import {area, centroid, nearestOnSegment, pointInPolygon} from '../geom/vec.ts';
import {groundLevel} from '../geom/terrain.ts';
import {language, t} from '../i18n/index.ts';
import {goToStorey} from '../model/actions.ts';
import type {HomeDoc, Id, Pt} from '../model/types.ts';
import {sees3d} from './actions.ts';
import {titleOf} from './titles.ts';

export interface Place { id: Id; name: string; /** m² */ area: number; outside: boolean }

/** What is smaller is a shaft or a gap between two walls, unless somebody gave it a name; and lower than this nobody gets in. */
const SMALL = 1.5, TINY = 0.4, LOW = 1.2;

/** Inside first, then outside, each by name as the inspector lists them. */
export function placesOn(doc: HomeDoc, levelId: Id): Place[] {
    const rooms = Object.values(doc.rooms).filter(r => r.levelId === levelId && !r.hidden).flatMap((r): Place[] => {
        const f = roomFacts(doc, r.id), size = f?.area ?? area(r.polygon);
        if (size < (isPlainName(r.name) ? SMALL : TINY) || (f && f.heightMax < LOW)) return [];
        return [{id: r.id, name: r.name, area: size, outside: !isIndoors(doc, r)}];
    });
    const garden = Object.values(doc.zones).filter(z => z.levelId === levelId && !z.hidden && z.name?.trim() && z.kind !== 'water' && z.kind !== 'pool')
        .map((z): Place => ({id: z.id, name: z.name!, area: area(z.polygon), outside: true}));
    return [...rooms, ...garden].sort((a, b) => Number(a.outside) - Number(b.outside) || a.name.localeCompare(b.name, language(), {numeric: true}));
}
/** Which of them somebody stands in; of several the smallest, a terrace before the garden around it. */
export function placeAt(doc: HomeDoc, levelId: Id, p: Pt): Id | null {
    const around = placesOn(doc, levelId).filter(x => pointInPolygon(p, (doc.rooms[x.id] ?? doc.zones[x.id])!.polygon));
    return around.sort((a, b) => Number(a.outside) - Number(b.outside) || a.area - b.area)[0]?.id ?? null;
}

/** One place from obliquely above, in 3D, its storey cut open: from the plan, from outside, from another storey or from a walk. */
export function showPlace(editor: Editor, id: Id): void {
    const {store} = editor, {doc} = store, place = doc.rooms[id] ?? doc.zones[id];
    if (!place) return;
    if (editor.settings.camera === 'walk') editor.set({camera: 'orbit'});
    // whoever works on the roof has it closed
    if (/roof|dormer/.test(editor.tool?.id ?? '')) editor.setTool('select');
    if (editor.settings.levels === 'exploded') editor.fan();
    if (!sees3d(editor)) editor.set({layout: '3d'});
    if (place.levelId !== store.levelId) goToStorey(store, place.levelId);
    const ground = groundRoofs(doc), {selection} = store, open = selection.filter(r => r.kind !== 'dormer' && r.kind !== 'roofWindow' && (r.kind !== 'roof' || ground.has(r.id)));
    if (open.length !== selection.length) store.select(open);
    editor.lookInto();
    editor.lookAt({to: 'room', id});
}

/** A place in the garden in words: in what it lies, and how far from the house on which side of the plan. */
export function whereIs(doc: HomeDoc, p: Pt): string {
    const level = groundLevel(doc), zone = Object.values(doc.zones).findLast(z => !z.hidden && pointInPolygon(p, z.polygon)), inside = zone ? titleOf(doc, {kind: 'zone', id: zone.id}).name : null;
    let near: {d: number; q: Pt; c: Pt} | null = null;
    for (const ring of level ? levelRooms(doc, level.id).exteriors : []) ring.forEach((a, i) => {
        const n = nearestOnSegment(p, a, ring[(i + 1) % ring.length]!);
        if (!near || n.d < near.d) near = {d: n.d, q: n.p, c: centroid(ring)};
    });
    const house = near as {d: number; q: Pt; c: Pt} | null;
    if (!house) return inside ?? t('quantities.measure.ground');
    const x = p.x - house.q.x, y = p.y - house.q.y, side = [Math.abs(y) > 0.4 * house.d && (y < 0 ? 'up' : 'down'), Math.abs(x) > 0.4 * house.d && (x < 0 ? 'left' : 'right')].filter(Boolean).join('');
    return `${inside ?? t('quantities.measure.ground')}, ${t(house.d < 0.3 ? 'quantities.measure.atHouse' : `quantities.measure.${side || 'down'}`, {d: house.d.toLocaleString(language(), {maximumFractionDigits: 1})})}`;
}
