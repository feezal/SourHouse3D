// The places one can look at with one click, or step into: the rooms of a storey, and the parts of the garden and the terraces that have a name.
// The storey bar and the command palette take them from here.
import type {Editor} from '../app/editor.ts';
import {groundRoofs} from '../geom/ground-roofs.ts';
import {isIndoors, roomFacts} from '../geom/rooms.ts';
import {area, pointInPolygon} from '../geom/vec.ts';
import {language} from '../i18n/index.ts';
import {goToStorey} from '../model/actions.ts';
import type {HomeDoc, Id, Pt} from '../model/types.ts';
import {sees3d} from './actions.ts';

export interface Place { id: Id; name: string; /** m² */ area: number; outside: boolean }

/** a name nobody gave (geom/rooms.ts `newName`), in either language */
const NUMBERED = /^(Raum|Room) \d+$/;
/** What is smaller is a shaft or a gap between two walls, unless somebody gave it a name; and lower than this nobody gets in. */
const SMALL = 1.5, TINY = 0.4, LOW = 1.2;

/** Inside first, then outside, each by name as the inspector lists them. */
export function placesOn(doc: HomeDoc, levelId: Id): Place[] {
    const rooms = Object.values(doc.rooms).filter(r => r.levelId === levelId && !r.hidden).flatMap((r): Place[] => {
        const f = roomFacts(doc, r.id), size = f?.area ?? area(r.polygon);
        if (size < (NUMBERED.test(r.name.trim()) ? SMALL : TINY) || (f && f.heightMax < LOW)) return [];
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
